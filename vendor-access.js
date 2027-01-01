'use strict';
const {HATCH_LAB,GRAND,isPanelOnly}=require('./national-special');
const crypto=require('node:crypto');
const {orderedReads}=require('./ordered-reads');
const {channelKey}=require('./platform-core');
const {REGIONS,regionIndex,regionForVendor,participatesOn}=require('./national-broadcast');
const {profileStatus}=require('./vendor-profile-status');
const {normalizeBusinessRegistrationNumber}=require('./vendor-business-registration');
const Instagram=require('./public/ong/instagram');
const SeasonResponse=require('./vendor-season-response');
const {inquiryPhone}=require('./public/checkout-inquiry');
const ContactNumber=require('./public/contact-number');
const PREFIX='/api/platform/vendor-access',ROOT='creo_vendor_access_v1::',STATE=ROOT+'directory';
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const phone=value=>{const p=String(value||'').replace(/[\s-]/g,'').replace(/^(?:\+82|0082)0?/,'0');return /^010\d{8}$/.test(p)?p:'';};
const equal=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&crypto.timingSafeEqual(x,y);};
function inquirySettings(body,contact){
 const mode=body.inquiryPhoneMode;
 if(!['shared','separate'].includes(mode)||typeof body.inquiryPhone!=='string')throw fail('문의 번호 설정을 확인해 주세요.',422);
 const target=ContactNumber.normalize(body.inquiryPhone);
 if(mode==='separate'&&body.inquiryPhone.trim()&&!ContactNumber.valid(target))throw fail('지역번호를 포함한 문의 번호를 확인해 주세요.',422);
 return {inquiryPhoneMode:mode,inquiryPhone:mode==='shared'?contact:target};
}
function createVendorAccess({repository,secret,origin='https://creok.onrender.com',now=Date.now,smsProvider,buyerAccount,channelFor,vendorsFor,profileFor,transferPreferences,saveProfile,saveLogo,deletionContext,reviewDeletion,taskSummary,participationSummary,notificationService,existingVendorsFor,withOwnerSetup,withRegistration,auctionOnboarding,vendorOpenings}={}){
 const configured=String(secret||'').length>=32&&typeof repository.compareAndSwapRows==='function';
 const key=crypto.createHash('sha256').update('vendor-access:'+String(secret||'unconfigured')).digest();
 const digest=v=>crypto.createHmac('sha256',key).update(String(v)).digest('base64url');
 const random=()=>crypto.randomBytes(32).toString('base64url'),valid=v=>/^[\w-]{43}$/.test(String(v||''));
 function signAccess(payload){const data=Buffer.from(JSON.stringify({...payload,v:1,expiresAt:now()+30*86400000})).toString('base64url');return 'va1.'+data+'.'+digest('access:'+data);}
 function verifyToken(token){try{const [prefix,data,signature,extra]=String(token||'').split('.');if(!configured||prefix!=='va1'||extra||!data||data.length>2000||!equal(signature,digest('access:'+data)))return null;const payload=JSON.parse(Buffer.from(data,'base64url').toString());const allowed=payload.accessKind==='phone'?typeof existingVendorsFor==='function'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(payload.channelId)&&typeof payload.vendorKey==='string'&&payload.vendorKey.length<=80:payload.channelId==='national-cre';return payload.v===1&&allowed&&payload.expiresAt>now()&&valid(payload.accessActor)&&valid(payload.accessSession)?payload:null;}catch{return null;}}
 const secure=origin.startsWith('https:'),cookieName=secure?'__Host-creo_vendor':'creo_vendor_local',flowName=cookieName+'_flow';
 const cookie=(name,value,age)=>`${name}=${value}; Path=/; HttpOnly; SameSite=Lax${age===null?'':'; Max-Age='+age}${secure?'; Secure':''}`;
 const cookies=req=>Object.fromEntries(String(req.headers.cookie||'').split(';').map(s=>s.trim().split('=')));
 function seal(k,value){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(k));const data=Buffer.concat([c.update(JSON.stringify(value)),c.final()]);return JSON.stringify({iv:iv.toString('base64url'),tag:c.getAuthTag().toString('base64url'),data:data.toString('base64url')});}
 function unseal(k,value){try{const x=JSON.parse(value),d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(x.iv,'base64url'));d.setAAD(Buffer.from(k));d.setAuthTag(Buffer.from(x.tag,'base64url'));return JSON.parse(Buffer.concat([d.update(Buffer.from(x.data,'base64url')),d.final()]).toString());}catch{throw fail('접속 정보를 읽지 못했어요. 잠시 후 다시 시도해 주세요.',503);}}
 const row=(k,value)=>({key:k,value:seal(k,value)});
 async function read(k){const r=(await repository.getRowsByKeys([k])).find(r=>r.key===k);if(!r&&repository.mirror&&repository.lastMirrorError)throw fail('접속 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.',503);return {raw:r?.value??null,value:r?unseal(k,r.value):null};}
 const fresh=()=>({version:0,actors:[],companies:[],requests:[],rates:[]});
 const registration=work=>withRegistration?withRegistration(work):work(async()=>[]);
 async function mutate(work){
  if(!configured)throw fail('업체 접속 설정을 확인 중이에요.',503);
  for(let retry=0;retry<8;retry++){
   const {raw,value}=await read(STATE),state=value||fresh(),extra=[];
   const result=await work(state,extra);state.version++;
   if(await repository.compareAndSwapRows(STATE,raw,[row(STATE,state),...extra]))return result;
  }
  throw fail('다른 요청을 처리 중이에요. 다시 시도해 주세요.',409);
 }
 async function session(req){if(!configured)return null;const token=cookies(req)[cookieName];if(!valid(token))return null;const id=digest(token),s=(await read(ROOT+'session:'+id)).value;return s&&!s.revoked&&s.expiresAt>now()?{...s,id,csrfToken:digest('csrf:'+token)}:null;}
 async function requireSession(req){const s=await session(req);if(!s)throw fail('다시 로그인해 주세요.',401);return s;}
 function guard(req,csrf){if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site'||!equal(req.headers['x-vendor-csrf'],csrf))throw fail('페이지를 새로고침한 뒤 다시 시도해 주세요.',403);}
 const actorOf=(state,s)=>state.actors.find(a=>a.id===s.actorId);
 const member=(state,actorId,companyId)=>state.companies.find(c=>c.id===companyId&&!c.deletedAt&&c.members.some(m=>m.actorId===actorId));
 const membershipId=(company,m)=>digest('membership:'+company.id+':'+m.actorId+':'+(m.version||0));
 // Owner login credentials stay encrypted here, separate from editable trade contacts.
 const selfRegistrationAllowed=async()=> (await repository.getRecord('national-cre','setting','vendor-access-policy'))?.mode!=='preregistration-only-v1';
 const companyName=value=>String(value||'').normalize('NFKC').replace(/[\s\p{Cf}]/gu,'').toLocaleLowerCase('ko-KR');
 const companyRegion=(company,records)=>regionForVendor(records.find(v=>v.id===company.id))??company.region;
 async function activeVendor(id){return (await vendorsFor()).find(v=>v.id===id&&v.active!==false);}
 async function directory(){
  const state=(await read(STATE)).value||fresh();
  return {regions:REGIONS,companies:(await vendorsFor()).filter(v=>v.active!==false).map(v=>{
   const c=state.companies.find(c=>c.id===v.id);
   return {id:v.id,name:v.name,region:REGIONS[regionForVendor(v)]||'',registered:!!c,claimed:!!c?.ownerId,loginPhone:c?.loginPhone||'',revision:c?.revision||0,seasonResponse:SeasonResponse.summary(c,now())};
   }),ownerSetups:(state.ownerSetups||[]).filter(r=>r.status==='pending').map(({id,companyId,name,phone,companyName,region,createdAt})=>({id,companyId,name,phone,companyName,region,createdAt})),deletions:(state.deletions||[]).filter(r=>r.status==='pending').map(r=>({...r,name:state.companies.find(c=>c.id===r.companyId)?.name||'업체'}))};
 }
 async function preregister(body){
  const id=String(body.id||''),target=phone(body.loginPhone),region=regionIndex(body.region),name=String(body.name||'').trim();
  if(!/^[-a-zA-Z0-9_]{1,80}$/.test(id)||!target||region<0||!name||name.length>40)throw fail('업체명·지역·대표 로그인 번호를 확인해 주세요.',422);
  const existing=await repository.getRecord('national-cre','vendor',id);
  if(existing?.active===false)throw fail('사용 중지된 업체예요. 업체 관리에서 확인해 주세요.',409);
  const records=await vendorsFor();
  return registration(stage=>mutate(async(state,extra)=>{
   let c=state.companies.find(c=>c.id===id);
   if(c&&c.loginPhone===target&&c.region===region)return {id,duplicate:true};
   if(c?.ownerId)throw fail('이미 대표가 연결된 업체예요. 로그인 번호를 변경할 수 없어요.',409);
   if(c&&(body.revision!==c.revision||c.region!==region))throw fail('등록 정보가 변경됐어요. 새로고침해 주세요.',409);
   const normalized=companyName(name);
   if(!normalized)throw fail('업체명을 입력해 주세요.',422);
   if(!c&&(records.some(v=>v.id!==id&&regionForVendor(v)===region&&companyName(v.name)===normalized)||state.companies.some(v=>v.id!==id&&companyRegion(v,records)===region&&companyName(records.find(record=>record.id===v.id)?.name??v.name)===normalized)))throw fail('같은 지역에 같은 업체가 있어요. 기존 업체를 선택해 주세요.',409);
   if(!c){c={id,name:existing?.name||name,region,ownerId:'',members:[],createdAt:now(),revision:0};state.companies.push(c);}
   c.loginPhone=target;c.revision=(c.revision||0)+1;c.updatedAt=now();
   if(!existing){const vendor={id,name,phone:target,inquiryPhone:target,inquiryPhoneMode:'shared',active:true,broadcastRegion:REGIONS[region],bookingRegion:[0,3,4,6,7][region],paymentMethods:['bank_transfer','card'],cardPaymentEnabled:true,createdAt:new Date(now()).toISOString()};extra.push({key:channelKey('national-cre','vendor',id),value:JSON.stringify(vendor)},...await stage(vendor));}
   else if(!records.find(v=>v.id===id)?.broadcastRegion||regionForVendor(records.find(v=>v.id===id))!==region)extra.push({key:channelKey('national-cre','vendor',id),value:JSON.stringify({...existing,broadcastRegion:REGIONS[region],bookingRegion:[0,3,4,6,7][region]})});
   return {id};
  }));
 }
 async function claim(s,id){
  if(!phone(s.verifiedPhone)||!await activeVendor(id))throw fail('등록된 대표 번호로 로그인해 주세요.',403);
  return mutate(state=>{
   const c=state.companies.find(c=>c.id===id);
   if(!c)throw fail('업체를 다시 선택해 주세요.',404);
   if(c.ownerId&&member(state,s.actorId,id))return {id,duplicate:true};
   if(c.ownerId||c.loginPhone!==phone(s.verifiedPhone))throw fail('등록된 대표 번호와 달라요. 직원은 참여 요청을 보내 주세요.',403);
   c.ownerId=s.actorId;c.members=c.members.filter(m=>m.actorId!==s.actorId);c.members.push({actorId:s.actorId,name:'대표',version:random()});c.revision=(c.revision||0)+1;
   for(const r of state.requests)if(r.companyId===id&&r.actorId===s.actorId&&r.status==='pending'){r.status='approved';r.updatedAt=now();}
   return {id};
  });
 }
 async function actorFor(identity,verifiedPhone){
  return mutate(state=>{
   let actor=state.actors.find(a=>a.identities.includes(identity));
   if(!actor&&verifiedPhone)actor=state.actors.find(a=>a.phone===verifiedPhone);
   if(!actor){actor={id:random(),identities:[],phone:verifiedPhone||'',createdAt:now()};state.actors.push(actor);}
   if(!actor.identities.includes(identity))actor.identities.push(identity);
   // A changed Kakao phone never silently transfers another account's ownership.
   if(verifiedPhone&&!actor.phone&&!state.actors.some(a=>a.id!==actor.id&&a.phone===verifiedPhone))actor.phone=verifiedPhone;
   return actor;
  });
 }
 async function issueSession(req,res,actor,remember,verifiedPhone=''){
  const token=random(),stamp=now(),id=digest(token),previous=await session(req),rows=[row(ROOT+'session:'+id,{actorId:actor.id,verifiedPhone:phone(verifiedPhone),createdAt:stamp,expiresAt:stamp+(remember?30:1)*86400000,revoked:false})];
  if(previous)rows.push(row(ROOT+'session:'+previous.id,{...previous,revoked:true}));
  await repository.upsertRows(rows);
  json(res,200,{authenticated:true},{'Set-Cookie':[cookie(cookieName,token,remember?30*86400:null)]});
 }
 async function authorize(token){
  if(!token?.accessSession||!valid(token.accessSession))return null;
  const s=(await read(ROOT+'session:'+token.accessSession)).value;
  if(!s||s.revoked||s.expiresAt<=now()||s.actorId!==token.accessActor)return null;
  if(token.accessKind==='phone'){
   if(!phone(s.verifiedPhone)||!existingVendorsFor)return null;
   const matches=await existingVendorsFor(phone(s.verifiedPhone),token.channelId);
   return matches.some(m=>m.channelId===token.channelId&&m.vendorId===token.vendorKey)?{role:'owner',kind:'phone',actorId:s.actorId}:null;
  }
   if(token.channelId!=='national-cre')return null;
   const state=(await read(STATE)).value||fresh(),company=member(state,s.actorId,token.vendorKey);
   if(!company||!await activeVendor(company.id))return null;
   if((company.members.find(m=>m.actorId===s.actorId)?.version||0)!==(token.membershipVersion||0))return null;
   return {role:company.ownerId===s.actorId?'owner':'staff',actorId:s.actorId,companyId:company.id};
  }
  const ownerFingerprint=v=>digest(JSON.stringify([v.id,v.directoryId||'',v.name,phone(v.phone),regionForVendor(v),v.bankName||'',v.bankAccount||'',v.bankHolder||'']));
  function connectOwner(state,v,s,name='대표'){
   if(state.companies.some(c=>c.id===v.id))throw fail('업체 연결 상태가 변경됐어요. 목록을 다시 확인해 주세요.',409);
   const region=regionForVendor(v);if(!Number.isInteger(region)||region<0)throw fail('업체 지역을 운영자에게 확인해 주세요.',409);
   state.companies.push({id:v.id,name:v.name,region,loginPhone:s.verifiedPhone,ownerId:s.actorId,members:[{actorId:s.actorId,name}],revision:1,createdAt:now()});
   for(const r of state.ownerSetups||[])if(r.companyId===v.id&&r.status==='pending'){r.status=r.actorId===s.actorId?'approved':'superseded';r.updatedAt=now();}
   return {id:v.id,connected:true};
  }
  async function setupOwner(s,body){
   if(!phone(s.verifiedPhone))throw fail('대표로 사용할 전화번호를 먼저 인증해 주세요.',403);
   if(!withOwnerSetup)throw fail('대표 연결을 준비 중이에요. 잠시 후 다시 시도해 주세요.',503);
   const id=String(body.companyId||'');
   return withOwnerSetup(id,async(v,contactRows)=>{
    if(!v||v.active===false)throw fail('업체를 찾을 수 없어요. 목록을 다시 확인해 주세요.',404);
    return mutate((state,extra)=>{
     state.ownerSetups=state.ownerSetups||[];
     const c=state.companies.find(c=>c.id===id),old=state.ownerSetups.find(r=>r.id===body.requestId);
     if(body.action==='cancel'){
      const r=state.ownerSetups.find(r=>r.id===body.id&&r.actorId===s.actorId&&r.companyId===id);
      if(!r||!['pending','cancelled'].includes(r.status))throw fail('이미 처리된 요청이에요. 연결 상태를 다시 확인해 주세요.',409);
      r.status='cancelled';r.updatedAt=now();return {id:r.id,status:r.status};
     }
     if(c?.ownerId===s.actorId&&!c.deletedAt)return {id,connected:true,duplicate:true};
     if(c)throw fail('이미 대표 번호가 등록된 업체예요. 등록된 번호로 로그인해 주세요.',409);
     if(body.action!=='request'||body.consent!==true)throw fail('대표 번호 연결에 동의해 주세요.',422);
     if(!/^[a-f0-9-]{36}$/.test(body.requestId||''))throw fail('연결 화면을 다시 열어 주세요.',422);
     if(old){if(old.actorId!==s.actorId||old.companyId!==id||old.phone!==s.verifiedPhone)throw fail('요청 정보가 변경됐어요. 연결 화면을 다시 열어 주세요.',409);if(old.status!=='pending')return {id:old.id,status:old.status,duplicate:true};}
     // The first verified representative connects directly. Established login
     // numbers and owners remain protected by the company guard above.
     const result=connectOwner(state,v,s,String(old?.name||body.name||'대표').trim().slice(0,40)||'대표');
     if(!phone(v.phone))extra.push(...contactRows(s.verifiedPhone));
     return result;
    });
   });
  }
  async function reviewOwnerSetup(body){
   if(!withOwnerSetup)throw fail('대표 연결을 준비 중이에요.',503);
   const snapshot=(await read(STATE)).value||fresh(),request=(snapshot.ownerSetups||[]).find(r=>r.id===body.id);
   if(!request)throw fail('연결 요청을 찾을 수 없어요. 목록을 새로고침해 주세요.',404);
   return withOwnerSetup(request.companyId,async(v,contactRows)=>mutate((state,extra)=>{
    const r=(state.ownerSetups||[]).find(r=>r.id===body.id),status=body.action==='approve-owner-setup'?'approved':'rejected';
    if(r.status===status)return {status,duplicate:true};
    if(r.status!=='pending')throw fail('이미 처리된 요청이에요. 목록을 새로고침해 주세요.',409);
    if(status==='approved'){
     if(!v||v.active===false||ownerFingerprint(v)!==r.fingerprint)throw fail('업체 정보가 변경됐어요. 요청을 반려한 뒤 다시 신청하도록 안내해 주세요.',409);
     if(body.confirmCompanyId!==r.companyId||body.confirmPhone!==r.phone)throw fail('업체명과 연결할 번호를 다시 확인해 주세요.',422);
     connectOwner(state,v,{actorId:r.actorId,verifiedPhone:r.phone},r.name);
     if(!phone(v.phone))extra.push(...contactRows(r.phone));
    }
    r.status=status;r.updatedAt=now();return {status};
   }));
  }
 async function view(req,{includeWork=false,verifiedSession}={}){
  const s=verifiedSession||await session(req),state=s&&((await read(STATE)).value||fresh()),actor=s&&actorOf(state,s);
  const ready=Boolean(configured&&(existingVendorsFor||await channelFor()));
  const base={available:ready,preregisteredOnly:!await selfRegistrationAllowed(),channelLogin:!!existingVendorsFor,smsAvailable:ready&&smsProvider?.readiness('vendor_otp','sms').ready===true&&!smsProvider.testMode,kakaoAvailable:ready&&buyerAccount?.enabled===true,regions:REGIONS};
  if(!actor)return {...base,authenticated:false};
  const records=await vendorsFor(),companies=state.companies.filter(c=>!c.deletedAt&&(member(state,s.actorId,c.id)||(!c.ownerId&&phone(s.verifiedPhone)&&c.loginPhone===phone(s.verifiedPhone)))).map(c=>{const v=records.find(v=>v.id===c.id&&v.active!==false),canClaim=!c.ownerId&&!!phone(s.verifiedPhone)&&c.loginPhone===phone(s.verifiedPhone),role=canClaim||c.ownerId===actor.id?'owner':'staff';return v?{id:c.id,name:v.name,region:REGIONS[regionForVendor(v)]||'',role,canClaim,...profileStatus(v,role,state.requests.filter(r=>r.companyId===c.id&&r.status==='pending'))}:null;}).filter(Boolean);
  // Only a verified representative or existing member can see this shortcut.
  const panel=companies.find(c=>c.id===HATCH_LAB);
  if(panel)panel.panelPage='hatch-lab';
  const requests=await Promise.all(state.requests.filter(r=>r.actorId===actor.id&&r.status==='pending'&&records.some(v=>v.id===r.companyId&&v.active!==false)).map(async r=>({id:r.id,companyId:r.companyId,name:records.find(v=>v.id===r.companyId)?.name||'업체',status:r.status,notificationStatus:r.notificationId?(await repository.getRecord('national-cre','notification',r.notificationId))?.status||'configuration_pending':'configuration_pending'})));
  const participations=existingVendorsFor&&phone(s.verifiedPhone)?await existingVendorsFor(phone(s.verifiedPhone)):[];
   const requestResults=state.requests.filter(r=>r.actorId===actor.id&&['rejected','removed'].includes(r.status)&&!r.acknowledgedAt).slice(-20).reverse().map(r=>({id:r.id,name:records.find(v=>v.id===r.companyId)?.name||'업체',status:r.status}));
   requestResults.push(...(state.ownerSetups||[]).filter(r=>r.actorId===actor.id&&['rejected','superseded'].includes(r.status)&&!r.acknowledgedAt).slice(-20).reverse().map(r=>({id:r.id,name:r.companyName,status:r.status,kind:'owner-setup'})));
   const ownerSetups=(state.ownerSetups||[]).filter(r=>r.actorId===actor.id&&r.status==='pending').map(({id,companyId,companyName,phone})=>({id,companyId,companyName,phone}));
   const current={...base,authenticated:true,phone:s.verifiedPhone||actor.phone,phoneVerificationRequired:!!existingVendorsFor&&!phone(s.verifiedPhone),participations,csrfToken:s.csrfToken,companies,requests,requestResults,ownerSetups};
   if(includeWork&&phone(s.verifiedPhone))current.work=await workFor(current,s,state);
   return current;
 }
 async function workFor(current,s,seasonDirectory){
    const rows=[];
    // A read-only inbox. No claims, identity matching or registration as a side effect.
    // Failures remain visible on the affected card, never masquerading as completion.
    for(const c of current.companies||[]){
     let tasks={};
     if(!c.canClaim&&!c.setupRequired&&taskSummary)try{tasks=await taskSummary(c.id);}catch{tasks={unavailable:true};}
     const registered=member(seasonDirectory,s.actorId,c.id);
     // First login has no claimed profile yet. Show the actual assignment
     // without fetching sales, granting membership or creating a reservation.
     if(isPanelOnly(c.id)&&new Date(now()+9*3600000).toISOString().slice(0,10)<=GRAND.date){
      const schedule=await repository.getRecord(GRAND.familyId,'setting','national-broadcasts');
      if(schedule&&participatesOn(c,schedule,GRAND.date,{panel:true})){
       tasks.specialPanel=true;tasks.date=GRAND.date;tasks.name=GRAND.name;
      }
     }
     rows.push({kind:'national',companyId:c.id,name:'전국크레자랑',vendorName:c.name,region:c.region,setupRequired:c.setupRequired,canClaim:c.canClaim,...tasks,seasonResponse:registered?SeasonResponse.summary(registered,now(),registered.ownerId===s.actorId?'owner':'staff'):null});
    }
    const nationalIds=new Set((current.companies||[]).map(c=>c.id));
    const remaining=(current.participations||[]).filter(p=>!(p.nationalCompanyId&&nationalIds.has(p.nationalCompanyId)));
    rows.push(...await orderedReads(remaining,async p=>{
     let tasks={};try{tasks=participationSummary?await participationSummary(p):{};}catch{tasks={unavailable:true};}
     return {kind:'channel',channelId:p.channelId,vendorId:p.vendorId,name:p.channelName,vendorName:p.vendorName,...tasks};
    }));
    return {rows,now:new Date(now()).toISOString()};
 }
 async function proofFor(token,s,target,purpose){
  if(!valid(token))throw fail('연락처를 인증해 주세요.',422);
  const proof=(await read(ROOT+'proof:'+digest(token))).value;
  if(!proof||proof.expiresAt<=now()||proof.actorId!==s.actorId||proof.phone!==target||proof.purpose!==purpose)throw fail('연락처를 다시 인증해 주세요.',422);
  return proof;
 }
 async function beginOtp(req,body,s){
  const target=phone(body.phone),purpose=body.purpose||'login';
  if(!target||!['login','register','contact'].includes(purpose))throw fail('010으로 시작하는 휴대전화 번호를 입력해 주세요.',422);
  if(purpose!=='login'&&!s)throw fail('다시 로그인해 주세요.',401);
  if(!smsProvider?.readiness('vendor_otp','sms').ready||smsProvider.testMode)throw fail('문자 인증 설정을 확인 중이에요.',503);
  const flow=cookies(req)[flowName];if(!valid(flow))throw fail('페이지를 새로고침해 주세요.',403);
  const id=random(),code=String(crypto.randomInt(0,1000000)).padStart(6,'0'),stamp=now();
  await mutate((state,extra)=>{
   state.rates=state.rates.filter(r=>r.until>stamp);
   const budgets=[[digest('phone:'+target),5,3600000],[digest('peer:'+String(req.socket?.remoteAddress||'')),60,3600000],[digest('global'),500,86400000]];
   for(const [key,limit,duration]of budgets){let r=state.rates.find(r=>r.key===key);if(r&&(r.count>=limit||key===budgets[0][0]&&stamp-r.last<60000))throw fail('인증번호를 이미 요청했어요. 잠시 후 다시 받아 주세요.',429);if(!r){r={key,count:0,last:0,until:stamp+duration};state.rates.push(r);}r.count++;r.last=stamp;}
   extra.push(row(ROOT+'otp:'+digest(id),{phone:target,purpose,actorId:s?.actorId||'',binding:digest(flow),hash:digest(id+':'+code),expiresAt:stamp+180000,attempts:0,status:'sending'}));
  });
  try{
   await smsProvider.sendSms({id:'vendor-otp-'+digest(id),recipientPhone:target,fallbackText:`[옹동2] 인증번호 ${code} (3분 내 입력)`});
   const k=ROOT+'otp:'+digest(id),old=await read(k);await repository.compareAndSwapRows(k,old.raw,[row(k,{...old.value,status:'sent'})]);
  }catch{throw fail('인증 문자를 보내지 못했어요. 잠시 후 다시 요청해 주세요.',502);}
  return {challenge:id,expiresIn:180,retryAfter:60};
 }
 async function verifyOtp(req,body,s){
  if(!valid(body.challenge)||!/^\d{6}$/.test(String(body.code||'')))throw fail('6자리 인증번호를 입력해 주세요.',422);
  const k=ROOT+'otp:'+digest(body.challenge),{raw,value:p}=await read(k),flow=cookies(req)[flowName];
  if(!p||p.binding!==digest(flow)||p.expiresAt<=now()||p.attempts>=5||p.status!=='sent'||p.actorId!==(s?.actorId||''))throw fail('인증번호가 만료됐어요. 다시 받아 주세요.',422);
  const correct=equal(p.hash,digest(body.challenge+':'+body.code));
  if(!await repository.compareAndSwapRows(k,raw,[row(k,{...p,attempts:p.attempts+1,status:correct?'used':'sent'})]))throw fail('인증 요청을 처리 중이에요. 다시 시도해 주세요.',409);
  if(!correct)throw fail('인증번호를 확인해 주세요.',422);
  return p;
 }
 const headers={'Cache-Control':'no-store, private','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
 function json(res,status,body,extra={}){res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8',...extra});res.end(JSON.stringify(body));}
 async function bodyOf(req,limit=12000){const chunks=[];let size=0;for await(const b of req){size+=Buffer.byteLength(b);if(size>limit)throw fail('입력 내용이 너무 길어요.',413);chunks.push(Buffer.from(b));}try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}catch{throw fail('입력을 확인해 주세요.');}}
 async function handle(req,res,url){
  if(!url.pathname.startsWith(PREFIX+'/'))return false;
  const route=url.pathname.slice(PREFIX.length),method=req.method;
  try{
   if(!configured)throw fail('업체 접속 설정을 확인 중이에요.',503);
   if(route==='/session'&&method==='GET'){
    const flow=valid(cookies(req)[flowName])?cookies(req)[flowName]:random(),data=await view(req,{includeWork:url.searchParams.get('home')==='1'});
    json(res,200,{...data,...(!data.authenticated?{csrfToken:digest('flow:'+flow)}:{})},{'Set-Cookie':[cookie(flowName,flow,86400)]});return true;
   }
   const s=await session(req);
   if(route==='/entry-invitation'&&method==='GET'){
    if(!s||!phone(s.verifiedPhone))throw fail('전화번호 인증 후 다시 로그인해 주세요.',401);
    const channelId=url.searchParams.get('channel'),vendorId=url.searchParams.get('vendor');
    const slot=await vendorOpenings?.invitation?.(phone(s.verifiedPhone),channelId,vendorId);
    json(res,200,{slot:slot||null});return true;
   }
   if(['/auctions','/auction-companies'].includes(route)&&method==='GET'){
    if(!s||!phone(s.verifiedPhone))throw fail('전화번호 인증 후 다시 로그인해 주세요.',401);
    if(!auctionOnboarding)throw fail('참가 접수를 준비 중이에요.',503);
    json(res,200,route==='/auctions'?{auctions:await auctionOnboarding.auctions()}:{companies:await auctionOnboarding.companies(url.searchParams.get('channel'),phone(s.verifiedPhone))});return true;
   }
   if(route==='/work'&&method==='GET'){
    if(!s||!phone(s.verifiedPhone))throw fail('전화번호 인증 후 다시 로그인해 주세요.',401);
    const current=await view(req,{includeWork:true,verifiedSession:s});
    json(res,200,current.work||{rows:[],now:new Date(now()).toISOString()});return true;
   }
   if(route==='/tasks'&&method==='GET'){
    if(!s)throw fail('다시 로그인해 주세요.',401);
    const state=(await read(STATE)).value||fresh(),c=member(state,s.actorId,url.searchParams.get('company')),v=c&&await activeVendor(c.id);
    if(!v)throw fail('연결된 업체를 확인해 주세요.',403);
    const role=c.ownerId===s.actorId?'owner':'staff';
    json(res,200,{...profileStatus(v,role,state.requests.filter(r=>r.companyId===c.id&&r.status==='pending')),...(taskSummary?await taskSummary(c.id):{}),seasonResponse:SeasonResponse.summary(c,now(),role)});return true;
   }
   if(route==='/search'&&method==='GET'){
    if(!s)throw fail('먼저 로그인해 주세요.',401);
    const query=String(url.searchParams.get('q')||'').trim().slice(0,40),selectedId=url.searchParams.get('id'),state=(await read(STATE)).value||fresh();
    const selectedRegion=url.searchParams.get('region'),selectedIndex=regionIndex(selectedRegion);
    const list=(query||selectedIndex>=0||selectedId)?(await vendorsFor()).filter(v=>v.active!==false&&(!selectedId||v.id===selectedId)&&companyName(v.name).includes(companyName(query))&&(!selectedRegion||regionForVendor(v)===selectedIndex)).map(v=>{
     const c=state.companies.find(c=>c.id===v.id);
     return {id:v.id,name:v.name,region:REGIONS[regionForVendor(v)]||'',connected:!!member(state,s.actorId,v.id),canClaim:!!c&&!c.ownerId&&!!phone(s.verifiedPhone)&&c.loginPhone===phone(s.verifiedPhone),canJoin:!!c?.ownerId,ownerSetup:!c&&withOwnerSetup?'direct':''};
    }):[];
    if(url.searchParams.get('include')==='names'&&vendorOpenings&&phone(s.verifiedPhone)&&!selectedId&&!selectedRegion&&companyName(query)){
      const term=companyName(query);
      const [names,slots]=await Promise.all([vendorOpenings.names(term),
        term.length>=2?vendorOpenings.offers(phone(s.verifiedPhone),term):[]]);
      const rank=v=>companyName(v.name)===term?0:companyName(v.name).startsWith(term)?1:2;
      const choices=[...slots.map(slot=>({name:slot.name,slot})),...list,...names.filter(n=>!list.some(c=>companyName(c.name)===companyName(n.name)))];
      choices.sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name,'ko'));
      json(res,200,{companies:choices.slice(0,10)});return true;
    }
    json(res,200,{companies:list});return true;
   }
   if(method!=='POST')throw fail('요청을 찾을 수 없어요.',404);
   guard(req,s?.csrfToken||digest('flow:'+cookies(req)[flowName]));
   const body=await bodyOf(req,route==='/logo'&&s?7100000:route==='/transfer-profile'&&s?380000:12000);
   if(!existingVendorsFor&&!await channelFor())throw fail('접속을 준비 중이에요. 잠시 후 다시 시도해 주세요.',503);
   if(route==='/otp'){json(res,200,await beginOtp(req,body,s));return true;}
   if(route==='/verify'){
    const proof=await verifyOtp(req,body,s);
    if(proof.purpose==='login'){const actor=await actorFor('phone:'+digest(proof.phone),proof.phone);await issueSession(req,res,actor,body.remember===true,proof.phone);}
    else{const token=random();await repository.upsertRows([row(ROOT+'proof:'+digest(token),{phone:proof.phone,purpose:proof.purpose,actorId:s.actorId,expiresAt:now()+300000})]);json(res,200,{proof:token});}
    return true;
   }
   if(route==='/kakao'){
    const account=await buyerAccount?.session(req);if(!account)throw fail('카카오 로그인을 완료해 주세요.',401);
    const actor=await actorFor('kakao:'+account.accountId,phone(account.verifiedPhone));await issueSession(req,res,actor,body.remember===true,account.verifiedPhone);return true;
   }
   if(!s)throw fail('다시 로그인해 주세요.',401);
   if(route==='/opening-request'){
    if(!vendorOpenings||!phone(s.verifiedPhone))throw fail('전화번호 인증 후 다시 로그인해 주세요.',403);
    json(res,200,await vendorOpenings.request(body,phone(s.verifiedPhone)));return true;
   }
   if(route==='/auction-join'){
    if(!auctionOnboarding)throw fail('참가 접수를 준비 중이에요.',503);
    json(res,200,await auctionOnboarding.join(body,phone(s.verifiedPhone)));return true;
   }
   if(route==='/season-response'){
    const result=await mutate(async state=>{
     const c=member(state,s.actorId,body.companyId),v=c&&await activeVendor(c.id);
     if(!v||c.ownerId!==s.actorId||!phone(s.verifiedPhone))throw fail('업체 대표 계정으로 로그인해 주세요.',403);
     return SeasonResponse.update(c,body,now(),s.actorId);
    });
    json(res,200,result);return true;
   }
   if(route==='/owner-setup'){json(res,200,await setupOwner(s,body));return true;}
   if(route==='/logout'){await repository.upsertRows([row(ROOT+'session:'+s.id,{...s,revoked:true})]);json(res,200,{authenticated:false},{'Set-Cookie':[cookie(cookieName,'',0)]});return true;}
   if(route==='/register'){
    if(!await selfRegistrationAllowed())throw fail('사전 등록된 업체를 선택해 주세요.',403);
    const name=String(body.name||'').trim(),region=regionIndex(body.region),contact=phone(body.phone);
    if(!companyName(name)||name.length>40||region<0||!contact)throw fail('업체명·지역·연락처를 확인해 주세요.',422);
    const loginPhone=phone(s.verifiedPhone);
    if(!loginPhone)throw fail('대표로 사용할 전화번호를 먼저 인증해 주세요.',403);
    if(!await channelFor())throw fail('전국크레자랑 접속을 준비 중이에요. 잠시 후 다시 시도해 주세요.',503);
    const inquiry=body.inquiryPhoneMode===undefined&&body.inquiryPhone===undefined
     ?{inquiryPhoneMode:'shared',inquiryPhone:contact}:inquirySettings(body,contact);
    const fingerprint=digest(JSON.stringify([companyName(name),region,contact,loginPhone,
     ...(inquiry.inquiryPhoneMode==='separate'?['separate',inquiry.inquiryPhone]:[])]));
    const requestId=String(body.requestId||fingerprint);
    if(!/^[a-zA-Z0-9_-]{16,80}$/.test(requestId))throw fail('등록 화면을 다시 열어 주세요.',422);
    const state=(await read(STATE)).value||fresh(),actor=actorOf(state,s);if(!actor)throw fail('다시 로그인해 주세요.',401);
    const previous=state.companies.find(c=>c.ownerId===s.actorId&&c.registrationId===requestId);
    if(previous){if(previous.registrationFingerprint!==fingerprint)throw fail('등록 요청이 변경됐어요. 업체 선택에서 등록 결과를 확인해 주세요.',409);if(!await activeVendor(previous.id))throw fail('사용 중지된 업체예요. 운영자에게 문의해 주세요.',409);json(res,200,{id:previous.id,duplicate:true});return true;}
    if(loginPhone!==contact)await proofFor(body.proof,s,contact,'register');
    const records=await vendorsFor();
    const result=await registration(stage=>mutate(async(next,extra)=>{
     const existing=next.companies.find(c=>c.ownerId===s.actorId&&c.registrationId===requestId);
     if(existing){if(existing.registrationFingerprint!==fingerprint)throw fail('등록 요청이 변경됐어요. 업체 선택에서 등록 결과를 확인해 주세요.',409);return {id:existing.id,duplicate:true};}
     const duplicate=records.find(v=>regionForVendor(v)===region&&companyName(v.name)===companyName(name))||next.companies.find(c=>companyRegion(c,records)===region&&companyName(c.name)===companyName(name));
     if(duplicate)throw Object.assign(fail(duplicate.active===false?'사용 중지된 업체가 있어요. 운영자에게 문의해 주세요.':'이미 등록된 업체예요. 기존 업체를 선택해 주세요.',409),duplicate.active===false?{}:{existingCompany:{id:duplicate.id,name:duplicate.name,region:REGIONS[region]}});
     const id='va-'+crypto.randomUUID().replaceAll('-',''),company={id,name,region,ownerId:s.actorId,loginPhone,revision:1,registrationId:requestId,registrationFingerprint:fingerprint,members:[{actorId:s.actorId,name:'대표'}],createdAt:now()};next.companies.push(company);
     const vendor={id,name,phone:contact,...inquiry,active:true,bookingRegion:[0,3,4,6,7][region],broadcastRegion:REGIONS[region],paymentMethods:['bank_transfer','card'],cardPaymentEnabled:true,createdAt:new Date(now()).toISOString()};
     extra.push({key:channelKey('national-cre','vendor',id),value:JSON.stringify(vendor)},...await stage(vendor));return {id};
    }));json(res,200,result);return true;
   }
   if(route==='/select'){
    if(body.channelId){
     if(!existingVendorsFor||!phone(s.verifiedPhone))throw fail('업체에 등록된 번호로 다시 로그인해 주세요.',403);
     const matches=await existingVendorsFor(phone(s.verifiedPhone),body.channelId);
     const selected=matches.find(m=>m.channelId===body.channelId&&m.vendorId===body.vendorId);
     if(!selected)throw fail('연결된 채널을 다시 선택해 주세요.',403);
     const token=signAccess({channelId:selected.channelId,vendorKey:selected.vendorId,accessKind:'phone',accessActor:s.actorId,accessSession:s.id});
     json(res,200,{token,channelId:selected.channelId,vendorId:selected.vendorId});return true;
    }
    const state=(await read(STATE)).value||fresh(),company=member(state,s.actorId,body.id);if(!company||!await activeVendor(company.id))throw fail('연결된 업체를 선택해 주세요.',403);
    const token=signAccess({channelId:'national-cre',vendorKey:company.id,accessActor:s.actorId,accessSession:s.id,membershipVersion:company.members.find(m=>m.actorId===s.actorId)?.version||0});json(res,200,{token,companyId:company.id});return true;
   }
   if(route==='/claim'){json(res,200,await claim(s,body.id));return true;}
   if(route==='/join'){
    if(!await activeVendor(body.companyId))throw fail('업체를 다시 선택해 주세요.',404);
    const name=String(body.name||'').trim();if(!name||name.length>40)throw fail('대표가 알아볼 수 있는 이름을 입력해 주세요.',422);
    if(body.sharingConsent!==true)throw fail('업체 대표에게 이름·전화번호를 제공하는 데 동의해 주세요.',422);
    const result=await mutate(async(state,extra)=>{
     const company=state.companies.find(c=>c.id===body.companyId&&!c.deletedAt);if(!company)throw fail('업체를 다시 찾아 주세요.',404);
     if(member(state,s.actorId,company.id))return {connected:true};
     if(!company.ownerId)throw fail('대표가 먼저 로그인해야 해요. 대표에게 접속을 요청해 주세요.',409);
     const old=state.requests.find(r=>r.actorId===s.actorId&&r.status==='pending');if(old)return {id:old.id,duplicate:true};
     const recent=state.requests.filter(r=>r.actorId===s.actorId&&r.status!=='removed'&&r.createdAt>now()-86400000);
     if(recent.some(r=>r.companyId===company.id&&r.createdAt>now()-600000))throw fail('같은 업체에는 10분 뒤 다시 요청할 수 있어요.',429);
     if(recent.length>=5)throw fail('오늘 참여 요청을 여러 번 보냈어요. 내일 다시 요청해 주세요.',429);
     const item={id:crypto.randomUUID(),companyId:company.id,actorId:s.actorId,name,status:'pending',createdAt:now(),sharingConsent:{version:'2026-09-23',acceptedAt:now()}};state.requests.push(item);
     const owner=state.actors.find(a=>a.id===company.ownerId),recipient=company.loginPhone||owner?.phone;
     if(recipient&&notificationService?.prepare){const fallbackText='[옹동2] 직원 승인\n'+origin+'/vendor-access.html?review=1',smsFits=Buffer.byteLength(fallbackText)<=90;const prepared=await notificationService.prepare('national-cre',{templateKey:'vendor_join_requested',eventKey:'vendor-join:'+item.id,recipientRole:'vendor',recipientPhone:recipient,allowSmsFallback:smsFits,failureSmsFallback:smsFits,fallbackText,variables:{업체명:company.name,직원명:name,참여요청ID:item.id,접속주소:origin+'/vendor-access.html?section=profile&company='+company.id}});item.notificationId=prepared.record.id;if(!prepared.duplicate)extra.push({key:channelKey('national-cre','notification',prepared.record.id),value:JSON.stringify(prepared.record)});}
     return {id:item.id};
    });json(res,200,result);return true;
   }
   if(route==='/join-response'){
    const result=await mutate(state=>{
     const item=state.requests.find(r=>r.id===body.id),company=state.companies.find(c=>c.id===item?.companyId);
     if(!item||!company||company.deletedAt)throw fail('참여 요청을 찾을 수 없어요.',404);
     const cancel=body.action==='cancel';if(cancel?item.actorId!==s.actorId:company.ownerId!==s.actorId)throw fail('이 요청을 처리할 권한이 없어요.',403);
     if(!['cancel','approve','reject'].includes(body.action))throw fail('응답을 확인해 주세요.',422);
     const status={cancel:'cancelled',approve:'approved',reject:'rejected'}[body.action];if(item.status!=='pending'){if(item.status===status)return {duplicate:true};throw fail('이미 처리된 요청이에요.',409);}
     if(status==='approved'&&!member(state,item.actorId,company.id))company.members.push({actorId:item.actorId,name:item.name,version:random()});item.status=status;item.updatedAt=now();return {status};
    });json(res,200,result);return true;
   }
   if(route==='/request-result'){
    const result=await mutate(state=>{const item=[...state.requests,...(state.ownerSetups||[])].find(r=>r.id===body.id&&r.actorId===s.actorId&&['rejected','removed','superseded'].includes(r.status));if(!item)throw fail('처리 결과를 찾을 수 없어요.',404);item.acknowledgedAt=item.acknowledgedAt||now();return {acknowledged:true};});json(res,200,result);return true;
   }
   if(route==='/remove-member'){
    const result=await mutate(state=>{
     const c=member(state,s.actorId,body.companyId);if(!c||c.ownerId!==s.actorId)throw fail('업체 대표만 직원을 관리할 수 있어요.',403);
     if(!valid(body.memberId))throw fail('직원을 다시 선택해 주세요.',422);
     const m=c.members.find(m=>membershipId(c,m)===body.memberId);
     if(!m){if(state.requests.some(r=>r.companyId===c.id&&r.removedMembership===body.memberId))return {removed:true,duplicate:true};throw fail('직원 정보가 변경됐어요. 새로고침해 주세요.',409);}
     if(m.actorId===c.ownerId)throw fail('대표는 연결을 해제할 수 없어요.',422);
     c.members=c.members.filter(member=>member!==m);
     state.requests.push({id:crypto.randomUUID(),companyId:c.id,actorId:m.actorId,name:m.name,status:'removed',removedMembership:body.memberId,createdAt:now(),updatedAt:now()});
     return {removed:true};
    });json(res,200,result);return true;
   }
   if(route==='/deletion'){
    const result=await mutate(state=>{
     const c=member(state,s.actorId,body.companyId);if(!c||c.ownerId!==s.actorId)throw fail('업체 대표만 요청할 수 있어요.',403);
     state.deletions=state.deletions||[];
     const pending=state.deletions.find(r=>r.companyId===c.id&&r.status==='pending');
     if(body.action==='cancel'){const r=state.deletions.find(r=>r.id===body.id&&r.companyId===c.id);if(r?.status==='cancelled')return {duplicate:true};if(!r||r.status!=='pending')throw fail('이미 처리된 요청이에요.',409);r.status='cancelled';r.updatedAt=now();return {status:r.status};}
     if(body.action!=='request')throw fail('요청을 확인해 주세요.',422);
     if(pending)return {id:pending.id,duplicate:true};
     if(!/^[a-f0-9-]{36}$/.test(body.requestId||''))throw fail('요청을 다시 확인해 주세요.',422);
     const old=state.deletions.find(r=>r.id===body.requestId);if(old){if(old.companyId!==c.id)throw fail('요청을 다시 확인해 주세요.',409);return {id:old.id,status:old.status,duplicate:true};}
     const r={id:body.requestId,companyId:c.id,status:'pending',createdAt:now()};state.deletions.push(r);return {id:r.id,status:r.status};
    });json(res,200,result);return true;
   }
   if(route==='/transfer-profile'&&transferPreferences){
    // A request waiting for a lock must still belong to the same membership.
    // This also rejects removal followed by reapproval of the same employee.
    let membership;
    const authorize=async()=>{
     const current=await session(req);
     const state=(await read(STATE)).value||fresh();
     const c=current&&member(state,current.actorId,body.companyId);
     if(!current||current.id!==s.id||!c?.ownerId||!await activeVendor(c.id))
      throw fail('업체 대표와 승인된 직원만 신고 정보를 변경할 수 있어요.',403);
     const version=c.members.find(m=>m.actorId===current.actorId).version||0;
     if(membership&&(membership.version!==version||membership.ownerId!==c.ownerId))
      throw fail('업체 연결이 바뀌었어요. 업체 정보에서 다시 열어 주세요.',403);
     membership={version,ownerId:c.ownerId};
     return {companyId:c.id,actorId:current.actorId,role:c.ownerId===current.actorId?'owner':'staff'};
    };
    await authorize();
    await profileFor(body.companyId);
    json(res,200,await transferPreferences(body.companyId,body,authorize));
    return true;
   }
   if(route==='/profile'||route==='/logo'){
    const state=(await read(STATE)).value||fresh(),company=member(state,s.actorId,body.companyId);if(!company||!await activeVendor(company.id))throw fail('연결된 업체를 확인해 주세요.',403);
    const owner=company.ownerId===s.actorId,vendor=await profileFor(company.id);if(!vendor)throw fail('업체 정보를 찾을 수 없어요.',404);
    if(route==='/logo'){
     if(!owner)throw fail('업체 대표만 변경할 수 있어요.',403);
     if(body.revision!==vendor.directoryRevision)throw fail('업체 정보가 변경됐어요. 새로고침해 주세요.',409);
     const logoUrl=body.remove===true?'':await saveLogo(company.id,body.data);
     await saveProfile(company.id,{logoUrl},body.revision);json(res,200,{saved:true});return true;
    }
    if(body.action){
     if(!owner)throw fail('업체 대표만 변경할 수 있어요.',403);
     const changes={};
     if(body.action==='contact'){const target=phone(body.phone);if(!target)throw fail('연락처를 확인해 주세요.',422);await proofFor(body.proof,s,target,'contact');changes.phone=target;}
     else if(body.action==='bank'){for(const key of ['bankName','bankAccount','bankHolder'])changes[key]=String(body[key]||'').trim();if(!changes.bankName||changes.bankName.length>60||!changes.bankHolder||changes.bankHolder.length>40||!/^\d[\d -]{3,38}\d$/.test(changes.bankAccount))throw fail('은행·계좌번호·예금주를 확인해 주세요.',422);}
     else if(body.action==='instagram')changes.instagramId=Instagram.normalize(body.instagramId);
     else if(body.action==='address'){changes.address=String(body.address||'').trim();if(changes.address.length>240||/[\x00-\x1f\x7f]/.test(changes.address))throw fail('사업장 주소를 240자 이내로 입력해 주세요.',422);}
     else if(body.action==='inquiry')Object.assign(changes,inquirySettings(body,vendor.phone));
     else if(body.action==='business-registration'){changes.businessRegistrationNumber=normalizeBusinessRegistrationNumber(body.businessRegistrationNumber);}
     else throw fail('변경할 항목을 확인해 주세요.',422);
     if(body.action==='bank'&&body.instagramId!==undefined)changes.instagramId=Instagram.normalize(body.instagramId);
     await saveProfile(company.id,changes,body.revision);json(res,200,{saved:true});return true;
    }
    const requests=state.requests.filter(r=>r.companyId===company.id&&r.status==='pending');
    json(res,200,{id:vendor.id,name:vendor.name,region:REGIONS[regionForVendor(vendor)]||REGIONS[company.region],phone:vendor.phone,instagramId:vendor.instagramId||'',address:vendor.address||'',logoUrl:vendor.logoUrl||'',...profileStatus(vendor,owner?'owner':'staff',requests),seasonResponse:SeasonResponse.summary(company,now(),owner?'owner':'staff'),revision:vendor.directoryRevision||0,role:owner?'owner':'staff',...(owner?{inquiryPhone:inquiryPhone(vendor),inquiryPhoneMode:vendor.inquiryPhoneMode==='shared'?'shared':'separate',deletion:(state.deletions||[]).filter(r=>r.companyId===company.id).at(-1)||null,bankName:vendor.bankName||'',bankAccount:vendor.bankAccount||'',bankHolder:vendor.bankHolder||'',businessRegistrationNumber:vendor.businessRegistrationNumber||'',members:company.members.map(m=>({id:membershipId(company,m),name:m.name,owner:m.actorId===company.ownerId})),requests:requests.map(r=>({id:r.id,name:r.name,phone:state.actors.find(a=>a.id===r.actorId)?.phone||''}))}:{})});return true;
   }
   throw fail('요청을 찾을 수 없어요.',404);
  }catch(e){json(res,e.status||503,{error:e.status?e.message:'처리하지 못했어요. 잠시 후 다시 시도해 주세요.',...(e.existingCompany?{existingCompany:e.existingCompany}:{})});return true;}
 }
 async function assertNotification(notice){const state=(await read(STATE)).value||fresh(),id=notice.variables?.참여요청ID||notice.variables?.['#{참여요청ID}'],request=state.requests.find(r=>r.id===id),company=state.companies.find(c=>c.id===request?.companyId),owner=state.actors.find(a=>a.id===company?.ownerId);if(request?.status!=='pending'||company?.deletedAt||!await activeVendor(company?.id)||(company?.loginPhone||owner?.phone)!==notice.recipientPhone)throw Object.assign(fail('이미 처리된 참여 요청이에요.'),{code:'BUYER_LINK_INACTIVE'});}
 async function review(body){
  if(body.action==='change-owner-phone'){
   const id=String(body.companyId||''),target=phone(body.loginPhone),previous=phone(body.previousPhone);
   if(!target||!previous||!Number.isInteger(body.expectedRevision)||!/^[-\w]{16,80}$/.test(String(body.requestId||'')))throw fail('대표 번호 변경 정보를 확인해 주세요.',422);
   return mutate(async state=>{
    const duplicate=(state.ownerPhoneChanges||[]).find(r=>r.id===body.requestId);
    if(duplicate){
     if(duplicate.companyId!==id||duplicate.loginPhone!==target||duplicate.previousPhone!==previous)throw fail('이미 사용한 요청 번호예요.',409);
     return {id,loginPhone:target,revision:duplicate.revision,duplicate:true};
    }
    const vendor=await activeVendor(id),company=state.companies.find(c=>c.id===id&&!c.deletedAt);
    if(!vendor||!company)throw fail('등록된 업체를 찾을 수 없어요.',404);
    if(body.confirmName!==vendor.name||company.loginPhone!==previous||(company.revision||0)!==body.expectedRevision)throw fail('업체 정보가 변경됐어요. 다시 확인해 주세요.',409);
    if(previous===target)return {id,loginPhone:target,revision:company.revision,duplicate:true};
    // Rebind only this company. Never change an actor's verified identity or
    // revoke that actor's unrelated companies. The new phone must verify/claim.
    const oldOwner=company.ownerId;
    company.members=company.members.filter(m=>m.actorId!==oldOwner);
    // A replacement representative must never inherit the prior owner's
    // signature. Changing the inquiry or notification number does not rotate it.
    company.filingEpoch=random();
    company.ownerId='';company.loginPhone=target;company.revision=(company.revision||0)+1;company.updatedAt=now();
    for(const r of state.requests)if(r.companyId===id&&r.status==='pending'){r.status='cancelled';r.updatedAt=now();}
    for(const r of state.ownerSetups||[])if(r.companyId===id&&r.status==='pending'){r.status='superseded';r.updatedAt=now();}
    state.ownerPhoneChanges=state.ownerPhoneChanges||[];
    state.ownerPhoneChanges.push({id:body.requestId,companyId:id,previousPhone:previous,loginPhone:target,previousOwnerId:oldOwner,revision:company.revision,createdAt:now()});
    return {id,loginPhone:target,revision:company.revision,requiresClaim:true};
   });
  }
  if(['approve-owner-setup','reject-owner-setup'].includes(body.action))return reviewOwnerSetup(body);
  if(['inspect-company-deletion','admin-delete-company'].includes(body.action)){
   const id=String(body.companyId||''),snapshot=(await read(STATE)).value||fresh();
   const previous=(snapshot.deletions||[]).find(r=>r.id===body.requestId);
   if(body.action==='admin-delete-company'&&previous){
    if(previous.companyId!==id||previous.source!=='admin')throw fail('요청을 다시 확인해 주세요.',409);
    return {status:previous.status,duplicate:true};
   }
   const vendor=await activeVendor(id);
   if(!vendor)throw fail('업체를 찾을 수 없어요. 목록을 새로고침해 주세요.',404);
   if(body.action==='inspect-company-deletion')return {companyId:id,name:vendor.name,status:'pending',...await deletionContext(id)};
   if(!/^[\w-]{16,80}$/.test(String(body.requestId||''))||body.confirmName!==vendor.name)throw fail('삭제할 업체를 다시 확인해 주세요.',422);
   return reviewDeletion(id,true,async rows=>mutate((state,extra)=>{
    state.deletions=state.deletions||[];
    const duplicate=state.deletions.find(r=>r.id===body.requestId);
    if(duplicate){if(duplicate.companyId!==id||duplicate.source!=='admin')throw fail('요청을 다시 확인해 주세요.',409);return {status:duplicate.status,duplicate:true};}
    let company=state.companies.find(c=>c.id===id);
    if(company?.deletedAt)throw fail('이미 삭제된 업체예요.',409);
    if(!company){company={id,name:vendor.name,region:regionForVendor(vendor),members:[],ownerId:'',createdAt:now()};state.companies.push(company);}
    company.deletedAt=now();
    for(const r of state.deletions)if(r.companyId===id&&r.status==='pending'){r.status='approved';r.updatedAt=now();}
    for(const r of state.requests)if(r.companyId===id&&r.status==='pending'){r.status='cancelled';r.updatedAt=now();}
    state.deletions.push({id:body.requestId,companyId:id,source:'admin',status:'approved',createdAt:now(),updatedAt:now()});
    extra.push(...rows);return {status:'approved'};
   }));
  }
  const snapshot=(await read(STATE)).value||fresh(),r=(snapshot.deletions||[]).find(r=>r.id===body.id);
  if(!r)throw fail('삭제 요청을 찾을 수 없어요.',404);
  if(body.action==='inspect-deletion')return {...r,...await deletionContext(r.companyId)};
  if(!['approve-deletion','reject-deletion'].includes(body.action))throw fail('요청을 확인해 주세요.',422);
  const approved=body.action==='approve-deletion',note=String(body.note||'').trim().slice(0,300);
  if(!approved&&!note)throw fail('반려 사유를 입력해 주세요.',422);
  return reviewDeletion(r.companyId,approved,async rows=>mutate((state,extra)=>{
   const current=(state.deletions||[]).find(x=>x.id===r.id),company=state.companies.find(c=>c.id===r.companyId),status=approved?'approved':'rejected';
   if(current.status===status)return {duplicate:true,status};
   if(current.status!=='pending')throw fail('이미 처리된 요청이에요.',409);
   current.status=status;current.note=note;current.updatedAt=now();
   if(approved){company.deletedAt=now();for(const request of state.requests)if(request.companyId===company.id&&request.status==='pending'){request.status='cancelled';request.updatedAt=now();}extra.push(...rows);}
   return {status};
  }));
 }
 let cleanupCursor='',cleanupPending=null;
 async function cleanupExpired(){
  if(!configured||!repository.scanRowsByPrefix||!repository.deleteRow)return {enabled:false,scanned:0,removed:0};
  if(cleanupPending)return cleanupPending;
  cleanupPending=(async()=>{
   const page=await repository.scanRowsByPrefix(ROOT,{after:cleanupCursor,limit:25}),cutoff=now()-86400000;
   let scanned=0,removed=0,invalid=0;
   for(const candidate of page.rows){
    scanned++;
    if(!/^creo_vendor_access_v1::(?:otp|proof|session):[A-Za-z0-9_-]{43}$/.test(candidate.key))continue;
    let value;try{value=unseal(candidate.key,candidate.value);}catch{invalid++;continue;}
    if(!Number.isFinite(value.expiresAt)||value.expiresAt>cutoff)continue;
    const current=(await repository.getRowsByKeys([candidate.key]))[0];
    // Tokens are random and never renewed in place. Concurrent logout/OTP writes
    // can only preserve the original expiry; skip any record changed since the scan.
    if(!current||current.value!==candidate.value)continue;
    await repository.deleteRow(candidate.key);removed++;
    await new Promise(resolve=>setImmediate(resolve));
   }
   cleanupCursor=page.nextCursor||'';
   return {enabled:true,scanned,removed,invalid,more:Boolean(cleanupCursor)};
  })().finally(()=>{cleanupPending=null;});
  return cleanupPending;
 }
 async function authorizeCompany(req,companyId,{write=false}={}){
  const s=await requireSession(req);if(write)guard(req,s.csrfToken);
  const state=(await read(STATE)).value||fresh(),c=member(state,s.actorId,companyId),v=c&&await activeVendor(c.id);
  if(!v||!phone(s.verifiedPhone))throw fail('연결된 업체 계정으로 로그인해 주세요.',403);
  return {vendorId:v.id,actorId:s.actorId};
 }
 async function filingAuthority(companyId,caller) {
  // A sale/settlement code is not proof of a representative's identity.
  // Channel-only vendors use the same verified contact as the vendor portal.
  if(!companyId){
   if(!caller)return '';
   const {channelId,vendorId,contact,req,access}=caller;
   const number=phone(contact);
   if(!number)throw fail('업체 연락처가 비어 있어요. 운영자에게 대표 번호 등록을 요청해 주세요.',403);
   if(access?.kind==='phone'&&access.role==='owner')return '';
   const verified=req&&await session(req);
   if(!access&&phone(verified?.verifiedPhone)===number)return '';
   throw Object.assign(fail('업체 연락처로 로그인한 뒤 신고 정보를 확인해 주세요.',403),{filingLogin:{channelId,vendorId}});
  }
  const company=(await read(STATE)).value?.companies.find(c=>c.id===companyId);
  if(!company){
   // Keep old post-sale forms available for legacy unclaimed vendors.
   // A new reusable preset must wait for actual representative enrollment.
   if(caller?.preferences||caller?.presetSubject||caller?.register)throw Object.assign(fail('대표 번호를 연결한 뒤 신고 정보를 설정해 주세요.',403),{filingLogin:companyId});
   return '';
  }
  if(company.deletedAt)throw fail('업체 연결을 확인해 주세요.',403);
  if(caller){
   const {req,access}=caller;
   const actor=access?.actorId||((req&&await session(req))?.actorId);
    // Profile editing is distinct from signing, filing or exporting a sale.
    if(caller.preferences===true&&access?.role==='staff'&&access.companyId===companyId&&
       actor&&company.ownerId&&company.ownerId!==actor&&company.members.some(m=>m.actorId===actor))
     return company.filingEpoch||'';
   if(!actor||!company.ownerId||actor!==company.ownerId||access?.role==='staff')
    throw Object.assign(fail('양도 신고 정보와 서명은 업체 대표 계정으로 로그인한 뒤 확인해 주세요.',403),{filingLogin:companyId});
  }
  return company.filingEpoch||'';
 }
 // Resolve ownership once per set of public plates. Never pass portal
 // records, phone numbers or actor IDs to the promotion renderer.
 async function filingEpochs(){
  const companies=(await read(STATE)).value?.companies||[];
  return new Map(companies.filter(c=>c.ownerId&&!c.deletedAt).map(c=>[c.id,c.filingEpoch||'']));
 }
 return {handle,authorize,authorizeCompany,filingAuthority,filingEpochs,assertNotification,view,verifyToken,cleanupExpired,directory,preregister,review};
}
module.exports={createVendorAccess,phone};
