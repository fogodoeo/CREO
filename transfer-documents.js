'use strict';
const crypto=require('node:crypto');
const {saleIdentity}=require('./buyer-collection');
const Retention=require('./transfer-retention');
const {ROOT}=Retention;
const fail=(message,status=422)=>Object.assign(new Error(message),{status});
const partyFields=['name','phone','address'];
const sellerFields=[...partyFields,'permitNumber'];
function permitNumber(value){
 // Permit formats vary by issuing authority. Keep district names, separators
 // and leading zeroes. Never derive this from the tax registration number.
 const n=cleanField(value).normalize('NFKC');
 if(!/^(?=.{3,60}$)(?=.*[0-9])[\p{L}0-9 .()·/–—-]+$/u.test(n)||!/[1-9]/.test(n))
  throw fail('허가증에 적힌 야생동물 영업허가번호를 확인해 주세요.');
 return n;
}
const cleanField=value=>typeof value==='string'?value.replace(/\s+/g,' ').trim():'';
const ContactNumber=require('./public/contact-number');
const cleanPhone=ContactNumber.normalize;
function text(value,max,label){
 const s=cleanField(value);
 if(!s||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(s)||Array.from(s).length>max)throw fail(`${label}을 확인해 주세요.`);
 return s;
}
function partyField(field,value){
 if(field==='phone'){
  const phone=cleanPhone(value);
  if(!ContactNumber.valid(phone))throw fail('지역번호를 포함한 연락처를 확인해 주세요.');
  return phone;
 }
 return field==='name'?text(value,30,'이름 또는 상호'):text(value,100,'주소');
}
function party(value={}){
 return Object.fromEntries(partyFields.map(field=>[field,partyField(field,value?.[field])]));
}
function complete(value){try{party(value);return true;}catch{return false;}}
function overridesFrom(input,held){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(field=>!(held?sellerFields:partyFields).includes(field)))
  throw fail('신고서에 따로 사용할 항목을 확인해 주세요.');
 const result=Object.fromEntries(partyFields.filter(field=>Object.hasOwn(input,field)).map(field=>[field,partyField(field,input[field])]));
 if(held)result.permitNumber=permitNumber(input.permitNumber);
 return result;
}
async function signature(value){
 if(value===null||value==='')return '';
 if(typeof value!=='string'||value.length>350000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw fail('서명 이미지를 다시 등록해 주세요.');
 const sharp=require('sharp'),bytes=Buffer.from(value.split(',')[1],'base64');
 try{
  const source=sharp(bytes,{limitInputPixels:1500000}),metadata=await source.metadata();if(metadata.format!=='png'||metadata.width<10||metadata.height<10)throw Error();
  const flat=source.clone().flatten({background:'#ffffff'}).removeAlpha().toColourspace('srgb'),raw=await flat.clone().raw().toBuffer({resolveWithObject:true}),{width,height,channels}=raw.info;
  let left=width,top=height,right=-1,bottom=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const offset=(y*width+x)*channels;if(Math.min(raw.data[offset],raw.data[offset+1],raw.data[offset+2])<220){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}}
  if(Math.max(right-left,bottom-top)<5)throw Error();left=Math.max(0,left-6);top=Math.max(0,top-6);right=Math.min(width-1,right+6);bottom=Math.min(height-1,bottom+6);
  const cropped=await flat.extract({left,top,width:right-left+1,height:bottom-top+1}).resize({width:600,height:180,fit:'inside',withoutEnlargement:true}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  // Transparent paper keeps the official form's signature label visible.
  for(let i=0;i<cropped.data.length;i+=4){cropped.data[i+3]=255-Math.min(cropped.data[i],cropped.data[i+1],cropped.data[i+2]);cropped.data[i]=cropped.data[i+1]=cropped.data[i+2]=0;}
  const result=await sharp(cropped.data,{raw:{width:cropped.info.width,height:cropped.info.height,channels:4}}).png().toBuffer();return 'data:image/png;base64,'+result.toString('base64');
 }catch{throw fail('빈 서명이거나 올바르지 않은 이미지예요. 다시 서명해 주세요.');}
}
function date(s){if(typeof s!=='string'||!/^20\d\d-\d\d-\d\d$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)throw fail('작성일을 확인해 주세요.');return s;}
function revisionNumber(value){
 if(value===undefined)return null;
 if(!/^[1-9]\d*$/.test(String(value))||!Number.isSafeInteger(Number(value)))throw fail('문서 버전을 확인해 주세요.');
 return Number(value);
}
const repositoryLocks=new WeakMap();
function createTransferDocuments({repository,secret,now=Date.now,renderPdf=record=>require('./transfer-pdf').render(record)}){
 const key=crypto.createHash('sha256').update('creo-transfer-v1:'+secret).digest();
 if(!repositoryLocks.has(repository))repositoryLocks.set(repository,new Map());
 const locks=repositoryLocks.get(repository);
 const digest=value=>crypto.createHmac('sha256',key).update(String(value)).digest('base64url');
 const profileKey=subject=>ROOT+'profile::'+digest(subject),documentKey=(identity,role)=>ROOT+'document::'+digest(identity+':'+role);
 const seal=(name,value)=>{const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(name));return {key:name,value:JSON.stringify({v:1,iv:iv.toString('base64url'),data:Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]).toString('base64url'),tag:cipher.getAuthTag().toString('base64url')})};};
 function openRow(row){
  if(!row)return null;
  try{
   const x=JSON.parse(row.value),dec=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(x.iv,'base64url'));
   dec.setAAD(Buffer.from(row.key));dec.setAuthTag(Buffer.from(x.tag,'base64url'));
   return JSON.parse(Buffer.concat([dec.update(Buffer.from(x.data,'base64url')),dec.final()]).toString('utf8'));
  }catch{throw fail('문서 정보를 읽지 못했어요. 운영자에게 확인해 주세요.',503);}
 }
 async function readMany(names){
  const rows=new Map((await repository.getRowsByKeys(names)).map(row=>[row.key,row]));
  const at=now();
  return names.map(name=>Retention.visible(name,openRow(rows.get(name)),at));
 }
 async function read(name){return (await readMany([name]))[0];}
 async function lock(name,action){const previous=locks.get(name)||Promise.resolve();let release;const pending=new Promise(r=>release=r);locks.set(name,pending);await previous;try{return await action();}finally{release();if(locks.get(name)===pending)locks.delete(name);}}
 function assert(context){
  if(!['buyer','vendor'].includes(context.role)||!context.buyerSubject||!context.vendorSubject||context.buyerSubject===context.vendorSubject||!context.identity||!context.channelId||!context.item?.id)throw fail('개체 접근 권한을 확인해 주세요.',403);
  if(context.readOnly&&context.role!=='buyer')throw fail('이 보관 개체의 접근 권한을 확인해 주세요.',403);
  if(!context.readOnly&&context.item.status!=='sold')throw fail('현재 낙찰된 개체만 문서를 작성할 수 있어요.',409);
 }
 // A change to the actual representative invalidates private defaults, ink
 // and unissued approvals. The buyer retains their own signed revisions.
 const vendorSigner=c=>c.filingEpoch?c.vendorSubject+':representative:'+c.filingEpoch:c.vendorSubject;
 const subject=c=>c.role==='buyer'?c.buyerSubject:vendorSigner(c);
 const ownDocumentKey=c=>documentKey(c.identity,c.role==='vendor'&&c.filingEpoch?'vendor:'+c.filingEpoch:c.role);
 // Legacy items acquire a sale ID atomically with the first valid write.
 // Validate the reviewed source against its pre-write identity.
 const roles=['buyer','vendor'];
 const opposite=role=>role==='buyer'?'vendor':'buyer';
 const notice='transfer-share-20261213-1y';
 const previousNotice='vendor-automatic-20261220-1y';
 const provisionNotice='vendor-permit-promo-20261222-1y';
 // Existing registrations allowed national campaign reuse only. A client
 // must echo the revised notice after displaying the general promotion terms.
 const promotionNotice='participating-broadcast-permits-20261229';
 const approvedGrant=grant=>!!grant?.party&&[provisionNotice,previousNotice].includes(grant.notice);
 // The publication is a separate encrypted projection of the approved
 // fields. A buyer never reads another person's defaults, signature or login.
 const publicationKey=c=>profileKey('approved-for-sales:'+vendorSigner(c.presetSubject
  ?{vendorSubject:c.presetSubject,filingEpoch:c.presetEpoch}:c));
 function approvedSeller(c,grant){
  if(!c.activeSale||!approvedGrant(grant))return null;
  if(!c.presetSubject&&c.broadcastDate&&c.broadcastDate<grant.since)return null;
  return {id:digest(JSON.stringify(['automatic',grant.id,c.identity])),automatic:true,
   notice:grant.notice,party:grant.party,confirmedAt:grant.updatedAt,overrides:partyFields};
 }
 const cleanupExpired=Retention.createCleanup({repository,now,openRow,seal,lock});
 const shareKey=(c,role,identity=c.identity)=>ROOT+'sale-party::'+digest(JSON.stringify([c.channelId,c.buyerSubject,vendorSigner(c),identity,role]));
 function sharing(context){
  const related=context.related||[{name:context.item.name||'개체',identity:context.identity}];
  if(!related.some(lot=>lot.identity===context.identity))throw fail('낙찰 내역을 다시 확인해 주세요.',409);
  const lots=[...new Map(related.map(lot=>[lot.review||lot.identity,lot.name])).entries()].sort(([a],[b])=>a.localeCompare(b));
  const recipient=cleanField(context.recipient)||(context.role==='buyer'?'출품업체':'해당 개체 낙찰자');
  const version=digest(JSON.stringify([notice,context.channelId,context.role,context.buyerSubject,vendorSigner(context),recipient,lots]));
  return {recipient,lots:lots.map(([,name])=>name).sort((a,b)=>a.localeCompare(b,'ko',{numeric:true})),version};
 }
 // A legacy lot obtains a permanent ID on the first successful write. Carry
 // only this lot's already authorized fields to that ID in the same commit.
 function frozenContext(c){
  if(!c.pendingSale)return c;
  const identity=c.pendingSale.identity;
  return {...c,identity,pendingSale:null,related:c.related?.map(lot=>lot.identity===c.identity?{...lot,identity}:lot)};
 }
 function saleRows(c,state,except){
  if(!c.pendingSale)return [];
  return [c.pendingSale.row,...roles.filter(role=>role!==except&&state[role])
   .map(role=>seal(shareKey(c,role,c.pendingSale.identity),state[role]))];
 }
 async function freezeShares(c,identity){
  const shares=await readMany(roles.map(role=>shareKey(c,role)));
  return roles.flatMap((role,index)=>shares[index]?[seal(shareKey(c,role,identity),shares[index])]:[]);
 }
 const persist=async(context,rows,validateSnapshot,inquiry)=>{
  if(context.commitRows)return context.commitRows(rows,validateSnapshot,inquiry);
  if(inquiry)throw fail('문의 전화 설정을 다시 확인해 주세요.',409);
  await validateSnapshot?.();
  return repository.upsertRows(rows);
 };
 function verifyPublication(c,s){
  if(!s.unpinned)return;
  return async()=>{
   const current=approvedSeller(c,await read(publicationKey(c)));
   if(current?.id!==s.vendor.id)throw fail('업체 신고 정보가 바뀌었어요. 다시 확인해 주세요.',409);
  };
 }
 function registration(context,stored,presetRevision=0){
  if(!context.registeredProfile)return null;
  const {name,phone,address}=context.registeredProfile;
  const registeredProfile={name:cleanField(name),phone:cleanPhone(phone),address:cleanField(address)};
  const registrationVersion=digest(JSON.stringify(['vendor-registration',vendorSigner(context),registeredProfile,
   ...(presetRevision?['clab',context.presetSubject,presetRevision]:[])]));
  const profileOverrides=partyFields.filter(field=>stored?.preferences
   ?Object.hasOwn(stored.preferences,field):stored?.overrides?.includes(field));
  const profile={};
  for(const field of partyFields){
   const saved=stored?.party?.[field]||'';
   profile[field]=profileOverrides.includes(field)?stored.preferences?.[field]||saved:registeredProfile[field]||saved;
  }
  const registrationChanged=!!stored?.party&&partyFields.some(field=>stored.party[field]!==profile[field]);
  return {registeredProfile,registrationVersion,profileOverrides,profile,registrationChanged};
 }
 // Pre-sale defaults live only in the encrypted transfer profile, never in
 // a company directory, notification destination, shipping label or public lot.
 // They do not grant a counterparty access to a new phone, address or signature.
 async function preparePreferences(body={},{staff=false}={}){
  // The role comes from the checked session, never from the request body.
  if(staff&&![undefined,'read','status','contact','register'].includes(body.action))
   throw fail('업체 대표만 자동 입력 정보를 관리할 수 있어요.',403);
  if(Object.hasOwn(body,'permitProfile')&&(body.action!=='register'||body.permitStatus!=='held'))
   throw fail('영업허가를 보유한 경우에만 허가 정보를 저장할 수 있어요.');
  if(Object.hasOwn(body,'promotionNotice')&&(!body.permitProfile||body.promotionNotice!==promotionNotice))
   throw fail('홍보 이미지 공개 안내를 다시 확인해 주세요.',409);
  if(body.signature!==undefined&&(staff||body.action!=='register'))throw fail('서명은 업체 대표가 직접 등록해 주세요.',403);
  let choice;
  if(Object.hasOwn(body,'inquiryChoice')){
   const raw=body.inquiryChoice;
   if(staff)throw fail('낙찰자 문의 전화는 업체 대표만 변경할 수 있어요.',403);
   if(body.action!=='register'||!['report','shared','private','permit','custom'].includes(raw?.mode)||
     !Number.isSafeInteger(raw.directoryRevision)||raw.directoryRevision<1)
    throw fail('문의 전화 설정을 확인해 주세요.');
   if(raw.mode==='permit'&&!body.permitProfile)throw fail('허가증 전화번호를 확인해 주세요.');
   if(raw.mode==='custom'&&(typeof raw.phone!=='string'||raw.phone.length>24))throw fail('문의 전화번호를 확인해 주세요.');
   choice={mode:raw.mode,directoryRevision:raw.directoryRevision,
    ...(raw.mode==='custom'?{phone:partyField('phone',raw.phone)}:{})};
  }
  let preferences,ink,permitProfile;
  if(body.action==='save'||body.action==='register'){
   // Old tabs can save private drafts only. Every completed registration
   // made in the new form publishes the reviewed values, with no on/off flag.
   if(body.action==='register'&&body.provisionNotice!==provisionNotice)throw fail('신고 정보 제공 안내를 다시 확인해 주세요.',409);
   if(body.action==='register'&&!['held','none'].includes(body.permitStatus))
    throw fail('야생동물 영업허가 보유 여부를 선택해 주세요.');
   if(Object.hasOwn(body,'permitProfile')){
    // The permit is an explicit, complete public record. Directory and
    // reporting defaults must never supply a missing public field.
    const license=overridesFrom(body.permitProfile,true);
    permitProfile={...party(license),permitNumber:license.permitNumber};
    await require('./transfer-pdf').validateParty(permitProfile,'vendor');
    const overrides=overridesFrom(body.preferences??{},false);
    // Pin even matching values. A change of the notification number must
    // not silently change an approved report or unpublish the permit.
    preferences={...permitProfile,...overrides};
   }else preferences=overridesFrom(body.preferences,body.action==='register'&&body.permitStatus==='held');
   await require('./transfer-pdf').validateParty(preferences,'vendor',{partial:true});
   if(body.signature!==undefined)ink=await signature(body.signature);
  }
  return context=>vendorPreferences(context,body,preferences,staff,ink,permitProfile,choice);
 }
 async function vendorPreferences(context,body,preferences,staff,ink,permitProfile,choice){
  if(context.role!=='vendor'||!context.vendorSubject||!context.registeredProfile||context.readOnly)
   throw fail('업체의 양도 신고 정보를 확인할 권한이 없어요.',403);
  if(choice&&!context.inquirySettings)throw fail('업체 대표 계정에서 문의 전화를 설정해 주세요.',403);
  if(body.promotionNotice&&(context.clabPreset||context.presetSubject))
   throw fail('회차 전용 정보는 홍보 이미지에 공개할 수 없어요.',403);
  if(ink!==undefined&&context.clabPreset)throw fail('대표 계정에서 서명해 주세요.',403);
  const name=profileKey(vendorSigner(context)),publication=publicationKey(context);
  function project(stored,grant){
   const {registeredProfile,registrationVersion,profile,profileOverrides}=registration(context,stored);
   const active=approvedGrant(grant);
   const permitStatus=active&&grant.notice===provisionNotice?grant.permitStatus||'':'';
   if(permitStatus==='held'&&grant.party.permitNumber)profile.permitNumber=grant.party.permitNumber;
   // Older approvals had one reviewed set of fields for both purposes.
   const license=permitStatus==='held'?(grant.permitProfile||grant.party):null;
   const changed=active&&sellerFields.some(k=>grant.party[k]!==profile[k]);
   const info={...(license?{permitProfile:{...license}}:{}),registeredProfile,registrationVersion,revision:stored?.revision||0,provisionNotice,registeredForSales:active,permitStatus,
    businessComplete:active&&!changed&&(permitStatus==='none'||permitStatus==='held'&&!!profile.permitNumber)};
   if(!context.clabPreset&&!context.presetSubject){
    info.promotionNotice=promotionNotice;
    if(license&&grant.promotionNotice!==promotionNotice)info.nationalOnly=true;
   }
   if(staff){
    // Employees see the company's last published values, never an owner's
    // personal signature, private draft or an unpublished sale override.
    const shared=active?party(grant.party):{...registeredProfile};
    if(permitStatus==='held')shared.permitNumber=grant.party.permitNumber;
    return {...info,profile:shared,canForget:false,
     profileOverrides:partyFields.filter(k=>shared[k]!==registeredProfile[k]||
      (active&&profileOverrides.includes(k)&&shared[k]===profile[k]))};
   }
   return {...info,...(context.inquirySettings?{inquirySettings:{...context.inquirySettings}}:{}),profile,profileOverrides,
    ...(!context.clabPreset?{canSign:true,hasSignature:!!stored?.signature&&partyFields.every(k=>stored.party?.[k]===profile[k])}:{}),
    ...(changed?{publishedProfile:grant.party}:{}),
    reusableUntil:Retention.expiry(name,stored),...(context.clabPreset?{clabPreset:true}:{})};
  }
  if(!body.action||body.action==='read')return project(...await readMany([name,publication]));
  if(body.action==='status'||body.action==='contact'){
   const {businessComplete,permitStatus,profile}=project(...await readMany([name,publication]));
   // Read a single reviewed number on demand. Do not put it in the profile
   // list, or present a changed draft as an already confirmed contact.
   if(body.action==='contact')return {businessComplete,permitStatus,phone:businessComplete?profile.phone:''};
   return {businessComplete,permitStatus};
  }
  if(body.action==='forget'){
   const result=await forget(context,body,publication);
   return {...project(result.value,await read(publication)),duplicate:result.duplicate};
  }
  if(!['save','register'].includes(body.action))throw fail('신고 정보 요청을 확인해 주세요.');
  const id=request(body);
  const receipt=ROOT+'receipt::'+digest(vendorSigner(context)+':defaults:'+id);
   const fingerprint=digest(JSON.stringify([body.registrationVersion,body.expectedRevision,preferences,body.action,body.provisionNotice,body.permitStatus,...(body.promotionNotice?[body.promotionNotice]:[]),...(choice?[choice]:[]),...(permitProfile?[permitProfile]:[]),...(ink===undefined?[]:[digest(ink)])]));
  return lock(name,async()=>{
   const [stored,old,grant]=await readMany([name,receipt,publication]);
   if(old){
    if(old.signature!==fingerprint)throw fail('같은 요청으로 다른 신고 정보를 저장할 수 없어요.',409);
    return {...project(stored,grant),duplicate:true};
   }
   const current=project(stored,grant);
   if(current.registrationVersion!==body.registrationVersion||current.revision!==body.expectedRevision)
    throw fail('업체 또는 신고 정보가 바뀌었어요. 다시 불러온 뒤 확인해 주세요.',409);
   if(body.action==='register'&&body.permitStatus==='held'&&grant?.permitProfile&&!permitProfile)
    throw fail('허가 정보와 양도인 정보를 구분해 저장하도록 새로고침해 주세요.',409);
   const at=now(),next={...stored,revision:current.revision+1,updatedAt:at,lastUsedAt:at,preferences,registrationVersion:current.registrationVersion};
   const rows=[],revision=(grant?.revision||0)+1;
   let approved=grant;
   if(body.action==='register'){
    // Do not fill a missing staff-supplied field from a private sale.
    const value=party(registration(context,staff?{preferences}:next).profile);
    if(body.permitStatus==='held')value.permitNumber=preferences.permitNumber;
    await require('./transfer-pdf').validateParty(value,'vendor');
    const same=grant?.notice===provisionNotice&&sellerFields.every(k=>grant.party?.[k]===value[k]);
    approved={revision,id:digest(receipt),notice:provisionNotice,permitStatus:body.permitStatus,party:value,...(permitProfile?{permitProfile}:{}),...(body.promotionNotice?{promotionNotice}:{}),updatedAt:at,lastUsedAt:at,
     since:same?grant.since:new Date(at+9*3600000).toISOString().slice(0,10)};
    // The private mark never goes into the publication, a staff response,
    // or a shared-link preset. A new signer needs to sign for themself.
    if(ink!==undefined){next.party=value;next.signature=ink}
    else if(stored?.signature&&partyFields.some(k=>stored.party?.[k]!==value[k]))delete next.signature;
    next.publicationAt=at;
    rows.push(seal(publication,approved));
   }
   let inquiry;
   if(choice){
    let phone='';
    if(choice.mode==='report')phone=approved.party.phone;
    if(choice.mode==='permit')phone=approved.permitProfile.phone;
    if(choice.mode==='shared')phone=partyField('phone',context.registeredProfile.phone);
    if(choice.mode==='custom')phone=choice.phone;
    inquiry={...choice,phone};
   }
   await persist(context,[...rows,seal(name,next),seal(receipt,{signature:fingerprint,createdAt:at})],undefined,inquiry);
   return {...project(next,approved),duplicate:false};
  });
 }
 // Both lists use the same published records. No private draft or sale lookup.
 async function publishedGrants(contexts){
  const keys=contexts.map(c=>publicationKey(c));
  const grants=[];
  for(let i=0;i<keys.length;i+=64)grants.push(...await readMany(keys.slice(i,i+64)));
  return grants;
 }
 async function operatorPermitStatuses(contexts){
  const grants=await publishedGrants(contexts);
  return grants.map((grant,i)=>{
   const c=contexts[i];
   if(c.presetSubject||c.clabPreset||!c.vendorSubject?.startsWith('vendor:')||
      !approvedGrant(grant)||grant.notice!==provisionNotice)return 'pending';
   if(grant.permitStatus==='none')return 'none';
   if(grant.permitStatus==='held'&&grant.party.permitNumber)return 'held';
   throw fail('영업허가 선택 내역을 확인할 수 없습니다.',503);
  });
 }
 // Read only the currently authorised four-field public projection. A sale,
 // personal draft, legacy grant or event-only CLAB link is never a source.
 async function promotionalPermits(contexts,{national=false}={}){
  const grants=await publishedGrants(contexts);
  return grants.map((grant,i)=>{
   const c=contexts[i];
   if(c.presetSubject||c.clabPreset||c.vendorSubject?.startsWith('clab-preset:')||
    grant?.notice!==provisionNotice||(!national&&grant.promotionNotice!==promotionNotice)||
    grant.permitStatus!=='held'||!grant.party?.permitNumber)return null;
   const {name,phone,address,permitNumber}=grant.permitProfile||grant.party;
   return {name,permitNumber,address,phone};
  });
 }
 const itemInfo=c=>({id:c.item.id,name:c.item.name||'개체',vendorName:c.vendorName||'',morph:c.item.category||c.item.traits?.morph||''});
 function verifyDocument(context,document,revision=null){
  if(!document)return null;
  if(document.identity!==context.identity||document.item?.channelId!==context.channelId||document.item.id!==context.item.id||
     document.buyerSubject!==context.buyerSubject||document.vendorSubject!==context.vendorSubject||
     (revision!==null&&document.revision!==revision)||!document.signatures?.[context.role])throw fail('현재 거래의 문서가 아니에요.',403);
  return document;
 }
 async function readDocument(context,revision=null){
  const name=ownDocumentKey(context);
  return verifyDocument(context,await read(revision===null?name:name+'::revision::'+revision),revision);
 }
 async function state(context){
  assert(context);
  if(context.readOnly){
   const document=await readDocument(context);
   if(!document)throw fail('이 보관 개체의 작성된 PDF가 없어요.',404);
   return {document,sourceVersion:''};
  }
  // Per-sale edits take priority over the registered seller details.
  const presetKey=context.role==='vendor'&&context.presetSubject
   ?profileKey(vendorSigner({vendorSubject:context.presetSubject,filingEpoch:context.presetEpoch})):null;
  const [personal,buyer,confirmed,saved,grant,eventDefault]=await readMany([profileKey(subject(context)),
   shareKey(context,'buyer'),shareKey(context,'vendor'),ownDocumentKey(context),publicationKey(context),...(presetKey?[presetKey]:[])]);
  const vendor=confirmed||approvedSeller(context,grant);
  const document=verifyDocument(context,saved),own=context.role==='buyer'?buyer:vendor;
  // Old draft fields are private. A new registration provides only approved
  // contact fields. Confirmed exchanges are independent of later edits.
  const preset=!vendor&&Object.keys(eventDefault?.preferences||{}).length?eventDefault:null;
  const business=registration(context,vendor||(context.role==='vendor'?preset||personal:null),preset?.revision);
  const ink=own?.ink?await read(own.ink):null;
  // A saved signature belongs to this signer alone. It is only proposed for
  // an identical profile, and still requires confirmation for each PDF.
  const reuseInk=!own?.ink&&!!personal?.signature&&(!own||((own.remember||own.automatic)&&
   partyFields.every(k=>own.party?.[k]===personal.party?.[k])));
  const ownSignature=ink?.signature||(reuseInk?personal.signature:'');
  // Changes to a reusable default for a different sale do not invalidate a
  // previously reviewed document. A change to either confirmed party does.
  const revisions={buyer:buyer?.id,vendor:vendor?.id,document:document?.revision||0,...(reuseInk?{ink:digest(ownSignature)}:{})};
  const source=[context.channelId,context.identity,context.role,context.buyerSubject,context.vendorSubject,itemInfo(context),revisions,business?.registrationVersion];
  return {personal,buyer,vendor,document,business,presetKey,preset,ownSignature,unpinned:!!vendor&&!confirmed,sourceVersion:digest(JSON.stringify(source))};
 }
 async function view(context){
  const s=await state(context),own=s[context.role],other=s[opposite(context.role)];
  const snapshot=context.readOnly?s.document:null;
  const business=context.role==='vendor'?s.business:null;
  const profile=snapshot?.parties[context.role]||business?.profile||own?.party||s.personal?.party||context.defaults||{name:'',phone:'',address:''};
  if(!snapshot&&business&&own?.party?.permitNumber)profile.permitNumber=own.party.permitNumber;
  const profileSaved=!!(snapshot||own?.party)&&!business?.registrationChanged;
  const counterparty=snapshot?.parties[opposite(context.role)]||
   (context.role==='buyer'&&s.business?.registrationChanged?null:other?.party||null);
  const reusable=context.role==='vendor'&&context.registeredProfile?registration(context,s.personal).profile:s.personal?.party;
  return {role:context.role,item:itemInfo(context),...business,profile,counterparty,signature:snapshot?.signatures[context.role]||s.ownSignature||'',
   profileRevision:s.personal?.revision||0,profileSaved,sourceVersion:s.sourceVersion,
   ...(!snapshot?{sharing:sharing(context),hasReusable:!!s.personal?.party,
    remember:!s.preset&&!!s.personal?.party&&(!own||(!!own.remember||!!own.automatic)&&partyFields.every(k=>profile[k]===reusable[k])&&s.ownSignature===(s.personal.signature||'')),
    reusableUntil:Retention.expiry(profileKey(subject(context)),s.personal),
    ...(own&&reusable&&partyFields.some(k=>profile[k]!==reusable[k])?{reusableProfile:reusable}:{})}:{}),
   ready:profileSaved&&complete(profile)&&complete(counterparty),readOnly:context.readOnly===true,
   document:s.document?{revision:s.document.revision,date:s.document.date,createdAt:s.document.createdAt,parties:s.document.parties,scientificName:s.document.scientificName,purpose:s.document.purpose,reason:s.document.reason}:null};
 }
 function request(body){if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(body.requestId))throw fail('저장 요청을 다시 확인해 주세요.');return body.requestId;}
 // Clear only the signer's optional cross-sale defaults. A receipt records
 // the revision, never the contact data or signature being removed.
 async function forget(context,body,publication){
  const id=request(body);
  if(body.confirmForget!==true||!Number.isSafeInteger(body.expectedRevision))throw fail('자동 입력 삭제를 확인해 주세요.');
  const name=profileKey(subject(context)),receipt=ROOT+'receipt::'+digest(subject(context)+':forget:'+id);
  return lock(name,async()=>{
   const [stored,old]=await readMany([name,receipt]);
   if(old?.revision===body.expectedRevision)return {value:stored,duplicate:true};
   if(old||!stored||stored.revision!==body.expectedRevision||Retention.expiry(name,stored)===null)
    throw fail('자동 입력 정보가 바뀌었어요. 다시 불러온 뒤 확인해 주세요.',409);
   const value=Retention.clearProfile(stored);
   const clear=publication?[seal(publication,{revision:value.revision})]:[];
   await persist(context,[...clear,seal(name,value),seal(receipt,{revision:stored.revision,createdAt:now()})]);
   return {value,duplicate:false};
  });
 }
 async function forgetDefaults(context,body){
  assert(context);
  if(context.readOnly)throw fail('보관된 문서는 수정할 수 없어요.',409);
  const {duplicate}=await forget(context,body,context.role==='vendor'&&!context.presetSubject?publicationKey(context):null);
  return {...await view(context),duplicate};
 }
 function vendorChoices(business,stored,value,restore=[]){
  if(!business)return {};
  if(!Array.isArray(restore)||restore.some(field=>!partyFields.includes(field)||value[field]!==business.registeredProfile[field]))
   throw fail('업체 정보에서 다시 가져올 항목을 확인해 주세요.');
  const overrides=partyFields.filter(field=>!restore.includes(field)&&(business.registeredProfile[field]
   ?value[field]!==business.registeredProfile[field]:business.profileOverrides.includes(field)));
  // A pinned field can temporarily equal the company default. An unrelated
  // signature edit must not silently re-link that number to notifications.
  if(stored?.preferences){
   for(const field of business.profileOverrides){
    if(!restore.includes(field)&&value[field]===business.profile[field]&&!overrides.includes(field))overrides.push(field);
   }
   return {overrides,preferences:Object.fromEntries(overrides.map(field=>[field,value[field]]))};
  }
  return {overrides};
 }
 async function save(context,body,finalize=commit=>commit(context)){
  assert(context);if(context.readOnly)throw fail('보관된 문서는 수정할 수 없어요.',409);
  const id=request(body),value=party(body.profile),sign=body.signature===undefined?undefined:await signature(body.signature);
  await require('./transfer-pdf').validateParty(value,context.role);
  return finalize(fresh=>saveProfile(fresh,body,id,value,sign));
 }
 async function saveProfile(context,body,id,value,sign){
  assert(context);if(context.readOnly)throw fail('보관된 문서는 수정할 수 없어요.',409);
  const name=profileKey(subject(context)),receipt=ROOT+'receipt::'+digest(subject(context)+':profile:'+id);
  const version=context.role==='vendor'?body.registrationVersion:undefined;
  const remember=body.remember??(!context.presetSubject&&(context.role==='vendor'||!context.requireReview));
  if(typeof remember!=='boolean')throw fail('자동 입력 여부를 확인해 주세요.');
  const signatureHash=digest(JSON.stringify([context.channelId,context.item.id,context.buyerSubject,context.vendorSubject,
   value,sign,version,body.sharingVersion,body.shareConfirmed,body.restoreFields,remember,body.expectedRevision,
   ...(body.signatureOnly===true?['signature',body.sourceVersion]:[])]));
  return lock(name,async()=>{
   const [s,old]=await Promise.all([state(context),read(receipt)]);
   if(old){
    if(old.signature!==signatureHash||old.identity!==context.identity)throw fail('같은 요청으로 다른 거래나 정보를 저장할 수 없어요.',409);
    return {...await view(context),duplicate:true};
   }
   const scope=sharing(context),stored=s.personal;
   if((context.requireReview||body.sharingVersion!==undefined)&&(body.shareConfirmed!==true||body.sharingVersion!==scope.version))
    throw fail('정보를 제공할 상대와 개체를 다시 확인해 주세요.',409);
   if(body.expectedRevision!==(stored?.revision||0))throw fail('저장된 정보가 바뀌었어요. 다시 불러온 뒤 수정해 주세요.',409);
   const business=context.role==='vendor'?s.business:null;
   const signatureOnly=body.signatureOnly===true,existing=s[context.role];
   if(signatureOnly&&(!sign||body.sourceVersion!==s.sourceVersion||business?.registrationChanged||
    !existing?.party||partyFields.some(k=>existing.party[k]!==value[k])))
    throw fail('등록한 신고 정보가 바뀌었어요. 다시 확인한 뒤 서명해 주세요.',409);
   if((version!==undefined||stored?.registrationVersion||context.requireReview&&business)&&version!==business?.registrationVersion)
    throw fail('업체 정보가 바뀌었어요. 다시 불러온 뒤 확인해 주세요.',409);
   const frozen=frozenContext(context),revision=(stored?.revision||0)+1,updatedAt=now();
   const ink=sign===undefined?s.ownSignature:sign;
   const choices=vendorChoices(business,s.preset||stored,value,body.restoreFields);
   // An unrelated one-off confirmation changes the optimistic revision,
   // never the reusable profile's content or last-use time.
   const next=remember?{revision,party:value,signature:ink,updatedAt,lastUsedAt:updatedAt,...choices,...(version?{registrationVersion:version}:{})}:
    {...stored,revision};
   // A signature or a per-sale phone edit must not drop the approved permit.
   // Neither side can introduce a new number through the per-sale form.
   const approvedPermit=context.role==='vendor'&&existing?.party?.name===value.name&&existing.party.permitNumber;
   const saleParty=approvedPermit?{...value,permitNumber:approvedPermit}:value;
   const share={id:digest(receipt),party:saleParty,remember,confirmedAt:updatedAt,notice,scopeVersion:scope.version,...choices};
   // One encrypted signature copy per confirmation, regardless of lot count.
   // Only its signer can resolve it. No address or phone is stored in the key.
   const rows=[...saleRows(context,s,context.role),seal(name,next)];
   const identities=signatureOnly?[frozen.identity]:[...new Set(frozen.related?.map(l=>l.identity)||[frozen.identity])];
   // Pin only the affected lots. An ink-only update must never overwrite a
   // different address on another lot belonging to the very same buyer.
   if(signatureOnly&&existing.overrides)share.overrides=existing.overrides;
   if(context.role==='buyer'&&s.unpinned){
    const others=identities.filter(id=>id!==frozen.identity);
    if(!context.pendingSale)rows.push(seal(shareKey(frozen,'vendor'),{...s.vendor,confirmedAt:updatedAt}));
    if(others.length){
     const names=others.map(id=>shareKey(frozen,'vendor',id));
     const pinned=await readMany(names);
     for(const [i,identity] of others.entries())if(!pinned[i])
      rows.push(seal(names[i],{...s.vendor,id:digest(JSON.stringify([s.vendor.id,identity])),confirmedAt:updatedAt}));
    }
   }
   if(s.preset&&partyFields.every(k=>value[k]===s.business.profile[k]))
    rows.push(seal(s.presetKey,{...s.preset,lastUsedAt:updatedAt}));
   if(ink){
    share.ink=ROOT+'ink::'+digest(JSON.stringify([subject(context),ink]));
    rows.push(seal(share.ink,{signature:ink,lastUsedAt:updatedAt}));
   }
   for(const identity of identities)
    rows.push(seal(shareKey(frozen,context.role,identity),share));
   rows.push(seal(receipt,{identity:frozen.identity,signature:signatureHash,createdAt:updatedAt}));
   await persist(context,rows,verifyPublication(context,s));
   return {...await view(frozen),duplicate:false};
  });
 }
 function issuanceRecord(context,s,body,details){
  if(body.sourceVersion!==s.sourceVersion)throw fail('문서 정보가 바뀌었어요. 다시 확인한 뒤 다운로드해 주세요.',409);
  if(s.business?.registrationChanged)throw fail('양도인이 변경된 업체 정보를 확인한 뒤 작성할 수 있어요.',409);
  if(!complete(s.buyer?.party)||!complete(s.vendor?.party))throw fail('양도인과 양수인의 이름·연락처·주소 등록이 필요해요.');
  if(body.useSignature!==true||!s.ownSignature)throw fail('본인 서명을 등록하고 이번 문서에 사용할 서명을 확인해 주세요.');
  return {
   schema:1,identity:context.identity,buyerSubject:context.buyerSubject,vendorSubject:context.vendorSubject,
   revision:(s.document?.revision||0)+1,item:{id:context.item.id,name:context.item.name||'개체',channelId:context.channelId},
   parties:{buyer:s.buyer.party,vendor:s.vendor.party},signatures:{[context.role]:s.ownSignature},
   ...details,quantity:1
  };
 }
 async function create(context,body,finalize=commit=>commit(context),refresh=()=>context){
  assert(context);
  if(context.readOnly)throw fail('보관된 문서는 수정할 수 없어요.',409);
  const id=request(body);
  const details={date:date(body.date),scientificName:text(body.scientificName,70,'학명'),
   purpose:text(body.purpose,20,'용도'),reason:text(body.reason,30,'양도사유')};
  if(details.scientificName!=='Correlophus ciliatus')throw fail('현재 문서는 크레스티드게코용이에요. 종을 확인해 주세요.');
  const signatureHash=digest(JSON.stringify([details,body.sourceVersion,body.useSignature]));
  const receiptKey=c=>ROOT+'receipt::'+digest(subject(c)+':document:'+c.identity+':'+id);
  // Only competing issuances for this one form wait for the render. Never
  // hold a live channel or either profile lock while working on a PDF.
  const issuing=ROOT+'issuing::'+digest(JSON.stringify([context.channelId,context.item.id,subject(context)]));
  return lock(issuing,async()=>{
   // A waiting duplicate may have observed a legacy sale before its first
   // issuance assigned the permanent ID used by the receipt.
   const current=await refresh();
   assert(current);
   if(current.readOnly)throw fail('보관된 문서는 수정할 수 없어요.',409);
   let validated;
   if(!await read(receiptKey(current))){
    validated=issuanceRecord(current,await state(current),body,details);
    await renderPdf({...validated,role:current.role});
   }
   // The API reacquires the channel and re-authorizes the exact sale here.
   // A duplicate may now have an identity frozen by the first request.
   return finalize(async fresh=>{
    assert(fresh);
    if(fresh.readOnly)throw fail('보관된 문서는 수정할 수 없어요.',409);
    const frozen=frozenContext(fresh),name=ownDocumentKey(frozen),receipt=receiptKey(frozen);
    const names=[profileKey(fresh.buyerSubject),profileKey(vendorSigner(fresh))].sort();
    return lock(names[0],()=>lock(names[1],()=>lock(name,async()=>{
     const old=await read(receipt);
     if(old){
      if(old.signature!==signatureHash)throw fail('같은 요청으로 다른 문서를 만들 수 없어요.',409);
      const current=await view(frozen);
      if(!current.document||(!old.revision&&current.document.revision!==1))throw fail('이전에 작성한 문서를 다시 확인해 주세요.',409);
      return {...current,duplicate:true,issuedRevision:old.revision||1};
     }
     const s=await state(fresh),checked=issuanceRecord(fresh,s,body,details);
     if(!validated||JSON.stringify(checked)!==JSON.stringify(validated))throw fail('거래 정보가 바뀌었어요. 다시 확인해 주세요.',409);
     const record={...checked,identity:frozen.identity,createdAt:now()};
     const own=s[fresh.role],renew=[];
     if(fresh.role==='buyer'&&s.unpinned&&!fresh.pendingSale)
      renew.push(seal(shareKey(frozen,'vendor'),{...s.vendor,confirmedAt:record.createdAt}));
     // Reissuing a form is an active use by its signer. Do not renew the
     // other person's data, or resurrect superseded/one-time defaults.
     const ink=own.ink||ROOT+'ink::'+digest(JSON.stringify([subject(fresh),s.ownSignature]));
     renew.push(seal(shareKey(frozen,fresh.role),{...own,ink,lastUsedAt:record.createdAt}));
     renew.push(seal(ink,{signature:s.ownSignature,lastUsedAt:record.createdAt}));
     if((own.remember||own.automatic)&&s.personal?.signature===s.ownSignature&&
        partyFields.every(k=>s.personal.party?.[k]===own.party[k]))
      renew.push(seal(profileKey(subject(fresh)),{...s.personal,lastUsedAt:record.createdAt}));
     await persist(fresh,[...saleRows(fresh,s,fresh.role),...renew,seal(name,record),seal(name+'::revision::'+record.revision,record),
      seal(receipt,{signature:signatureHash,revision:record.revision,createdAt:record.createdAt})],verifyPublication(fresh,s));
     return {...await view(frozen),duplicate:false,issuedRevision:record.revision};
    })));
   });
  });
 }
 async function pdf(context,revision){
  assert(context);
  const document=await readDocument(context,revisionNumber(revision));
  if(!document)throw fail('작성한 PDF를 찾을 수 없어요. 문서 정보를 다시 확인해 주세요.',404);
  const itemName=document.item.name.replace(/[\\/\p{Cc}\p{Cf}\p{Cs}]/gu,'_');
  return {bytes:await renderPdf({...document,role:context.role}),filename:`${context.role==='buyer'?'양수':'양도'}신고서_${itemName}.pdf`};
 }
 async function archivedContext(context){
  if(context.role!=='buyer')throw fail('이 보관 개체의 접근 권한을 확인해 주세요.',403);
  const document=await read(documentKey(context.identity,'buyer'));
  if(!document||document.buyerSubject!==context.buyerSubject||document.item?.channelId!==context.channelId||document.item.id!==context.item.id)throw fail('이 보관 개체의 작성된 PDF가 없어요.',404);
  return {...context,vendorSubject:document.vendorSubject,readOnly:true};
 }
 const register=require('./transfer-register').createRegister({readMany,digest,seal,now,lock,fail,party,assert,request,itemInfo,profileKey,shareKey,
  publicationKey,approvedSeller,registration,sharing,saleRows,frozenContext,forget,normalizeSignature:signature});
 return {view,save,create,pdf,preparePreferences,promotionalPermits,operatorPermitStatuses,forgetDefaults,freezeShares,archivedContext,cleanupExpired,identity:saleIdentity,register};
}
module.exports={createTransferDocuments,party,complete};
