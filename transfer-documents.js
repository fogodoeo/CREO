'use strict';
const crypto=require('node:crypto');
const {saleIdentity}=require('./buyer-collection');
const ROOT='creo_v2::transfer-documents::';
const fail=(message,status=422)=>Object.assign(new Error(message),{status});
const partyFields=['name','phone','address'];
const cleanField=value=>typeof value==='string'?value.replace(/\s+/g,' ').trim():'';
const cleanPhone=value=>cleanField(value).replace(/[\s()-]/g,'').replace(/^\+82/,'0');
function text(value,max,label){
 const s=cleanField(value);
 if(!s||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(s)||Array.from(s).length>max)throw fail(`${label}을 확인해 주세요.`);
 return s;
}
function party(value={}){
 if(!value||typeof value.phone!=='string')throw fail('연락처를 확인해 주세요.');
 const name=text(value.name,30,'이름 또는 상호'),address=text(value.address,100,'주소'),phone=cleanPhone(value.phone);
 if(!/^0\d{8,10}$/.test(phone))throw fail('연락처를 확인해 주세요.');return {name,phone,address};
}
function complete(value){try{party(value);return true;}catch{return false;}}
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
 async function read(name){const row=(await repository.getRowsByKeys([name])).find(r=>r.key===name);if(!row)return null;try{const x=JSON.parse(row.value),dec=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(x.iv,'base64url'));dec.setAAD(Buffer.from(name));dec.setAuthTag(Buffer.from(x.tag,'base64url'));return JSON.parse(Buffer.concat([dec.update(Buffer.from(x.data,'base64url')),dec.final()]).toString('utf8'));}catch{throw fail('문서 정보를 읽지 못했어요. 운영자에게 확인해 주세요.',503);}}
 async function lock(name,action){const previous=locks.get(name)||Promise.resolve();let release;const pending=new Promise(r=>release=r);locks.set(name,pending);await previous;try{return await action();}finally{release();if(locks.get(name)===pending)locks.delete(name);}}
 function assert(context){
  if(!['buyer','vendor'].includes(context.role)||!context.buyerSubject||!context.vendorSubject||context.buyerSubject===context.vendorSubject||!context.identity||!context.channelId||!context.item?.id)throw fail('개체 접근 권한을 확인해 주세요.',403);
  if(context.readOnly&&context.role!=='buyer')throw fail('이 보관 개체의 접근 권한을 확인해 주세요.',403);
  if(!context.readOnly&&context.item.status!=='sold')throw fail('현재 낙찰된 개체만 문서를 작성할 수 있어요.',409);
 }
 const subject=c=>c.role==='buyer'?c.buyerSubject:c.vendorSubject;
 // Legacy items acquire a sale ID atomically with the first valid write.
 // Validate the reviewed source against its pre-write identity.
 const frozenContext=c=>c.pendingSale?{...c,identity:c.pendingSale.identity,pendingSale:null}:c;
 const saleRows=c=>c.pendingSale?[c.pendingSale.row]:[];
 const persist=(context,rows)=>context.commitRows?context.commitRows(rows):repository.upsertRows(rows);
 function registration(context,stored){
  if(!context.registeredProfile)return null;
  const {name,phone,address}=context.registeredProfile;
  const registeredProfile={name:cleanField(name),phone:cleanPhone(phone),address:cleanField(address)};
  const registrationVersion=digest(JSON.stringify(['vendor-registration',context.vendorSubject,registeredProfile]));
  const profileOverrides=partyFields.filter(field=>stored?.overrides?.includes(field));
  const profile={};
  for(const field of partyFields){
   const saved=stored?.party?.[field]||'';
   profile[field]=profileOverrides.includes(field)?saved:registeredProfile[field]||saved;
  }
  const registrationChanged=!!stored&&partyFields.some(field=>stored.party[field]!==profile[field]);
  return {registeredProfile,registrationVersion,profileOverrides,profile,registrationChanged};
 }
 const itemInfo=c=>({id:c.item.id,name:c.item.name||'개체',vendorName:c.vendorName||'',morph:c.item.category||c.item.traits?.morph||''});
 async function readDocument(context,revision=null){
  const name=documentKey(context.identity,context.role);
  const document=await read(revision===null?name:name+'::revision::'+revision);
  if(!document)return null;
  if(document.identity!==context.identity||document.item?.channelId!==context.channelId||document.item.id!==context.item.id||
     document.buyerSubject!==context.buyerSubject||document.vendorSubject!==context.vendorSubject||
     (revision!==null&&document.revision!==revision)||!document.signatures?.[context.role])throw fail('현재 거래의 문서가 아니에요.',403);
  return document;
 }
 async function state(context){
  assert(context);
  if(context.readOnly){
   const document=await readDocument(context);
   if(!document)throw fail('이 보관 개체의 작성된 PDF가 없어요.',404);
   return {document,sourceVersion:''};
  }
  const [buyer,vendor,document]=await Promise.all([read(profileKey(context.buyerSubject)),read(profileKey(context.vendorSubject)),readDocument(context)]);
  const revisions={buyer:buyer?.revision||0,vendor:vendor?.revision||0,document:document?.revision||0};
  const business=registration(context,vendor);
  const source=[context.channelId,context.identity,context.role,context.buyerSubject,context.vendorSubject,itemInfo(context),revisions,business?.registrationVersion];
  return {buyer,vendor,document,business,sourceVersion:digest(JSON.stringify(source))};
 }
 async function view(context){
  const s=await state(context),own=context.role==='buyer'?s.buyer:s.vendor,other=context.role==='buyer'?s.vendor:s.buyer;
  const snapshot=context.readOnly?s.document:null;
  // Registration is a private suggestion for its owner. Buyers only see
  // confirmed form fields, never pending changes or directory metadata.
  const business=context.role==='vendor'?s.business:null;
  const profile=snapshot?.parties[context.role]||business?.profile||own?.party||context.defaults||{name:'',phone:'',address:''};
  const profileSaved=!!(snapshot||own)&&!business?.registrationChanged;
  const counterparty=snapshot?.parties[context.role==='buyer'?'vendor':'buyer']||
   (context.role==='buyer'&&s.business?.registrationChanged?null:other?.party||null);
  return {role:context.role,item:itemInfo(context),...business,profile,counterparty,signature:snapshot?.signatures[context.role]||own?.signature||'',
   profileRevision:own?.revision||0,profileSaved,sourceVersion:s.sourceVersion,
   ready:profileSaved&&complete(profile)&&complete(counterparty),readOnly:context.readOnly===true,
   document:s.document?{revision:s.document.revision,date:s.document.date,createdAt:s.document.createdAt,parties:s.document.parties,scientificName:s.document.scientificName,purpose:s.document.purpose,reason:s.document.reason}:null};
 }
 function request(body){if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(body.requestId))throw fail('저장 요청을 다시 확인해 주세요.');return body.requestId;}
 async function save(context,body){
  assert(context);if(context.readOnly)throw fail('보관된 문서는 수정할 수 없어요.',409);
  const id=request(body),value=party(body.profile),sign=body.signature===undefined?undefined:await signature(body.signature);
  const name=profileKey(subject(context)),receipt=ROOT+'receipt::'+digest(subject(context)+':profile:'+id);
  const version=context.role==='vendor'?body.registrationVersion:undefined;
  const signatureHash=digest(JSON.stringify(version===undefined?[value,sign]:[value,sign,version]));
  return lock(name,async()=>{
   const [stored,old]=await Promise.all([read(name),read(receipt),readDocument(context)]);
   if(old){if(old.signature!==signatureHash)throw fail('같은 요청으로 다른 정보를 저장할 수 없어요.',409);return {...await view(context),duplicate:true};}
   if(body.expectedRevision!==(stored?.revision||0))throw fail('저장된 정보가 바뀌었어요. 다시 불러온 뒤 수정해 주세요.',409);
   const business=context.role==='vendor'?registration(context,stored):null;
   // Old clients had no registration token. Once the owner has reviewed
   // this source, an old form must not replace it with stale overrides.
   if((version!==undefined||stored?.registrationVersion)&&version!==business?.registrationVersion)throw fail('업체 정보가 바뀌었어요. 다시 불러온 뒤 확인해 주세요.',409);
   await require('./transfer-pdf').validateParty(value,context.role);
   const next={revision:(stored?.revision||0)+1,party:value,signature:sign===undefined?stored?.signature||'':sign,updatedAt:now()};
   if(business&&version)next.registrationVersion=version;
   // Missing registration fields are fallbacks. An explicit edit to a
   // populated field stays local to transfer forms until restored.
   if(business)next.overrides=partyFields.filter(field=>business.registeredProfile[field]
    ?value[field]!==business.registeredProfile[field]:business.profileOverrides.includes(field));
   await persist(context,[...saleRows(context),seal(name,next),seal(receipt,{signature:signatureHash,createdAt:now()})]);
   return {...await view(frozenContext(context)),duplicate:false};
  });
 }
 async function create(context,body){
  assert(context);if(context.readOnly)throw fail('보관된 문서는 수정할 수 없어요.',409);
  const frozen=frozenContext(context),name=documentKey(frozen.identity,context.role);
  const id=request(body),details={date:date(body.date),scientificName:text(body.scientificName,70,'학명'),purpose:text(body.purpose,20,'용도'),reason:text(body.reason,30,'양도사유')},signatureHash=digest(JSON.stringify([details,body.sourceVersion,body.useSignature])),receipt=ROOT+'receipt::'+digest(subject(context)+':document:'+frozen.identity+':'+id);
  if(details.scientificName!=='Correlophus ciliatus')throw fail('현재 문서는 크레스티드게코용이에요. 종을 확인해 주세요.');
  // Profile locks are consistently sorted; a document captures both parties at
  // one version and later profile edits never rewrite that historical snapshot.
  const names=[profileKey(context.buyerSubject),profileKey(context.vendorSubject)].sort();
  return lock(names[0],()=>lock(names[1],()=>lock(name,async()=>{
   const old=await read(receipt);
   if(old){
    if(old.signature!==signatureHash)throw fail('같은 요청으로 다른 문서를 만들 수 없어요.',409);
    const current=await view(frozen);
    if(!current.document||(!old.revision&&current.document.revision!==1))throw fail('이전에 작성한 문서를 다시 확인해 주세요.',409);
    return {...current,duplicate:true,issuedRevision:old.revision||1};
   }
   const s=await state(context);if(body.sourceVersion!==s.sourceVersion)throw fail('문서 정보가 바뀌었어요. 다시 확인한 뒤 다운로드해 주세요.',409);
   if(s.business?.registrationChanged)throw fail('양도인이 변경된 업체 정보를 확인한 뒤 작성할 수 있어요.',409);
   if(!complete(s.buyer?.party)||!complete(s.vendor?.party))throw fail('양도인과 양수인의 이름·연락처·주소 등록이 필요해요.');
   const owner=context.role==='buyer'?s.buyer:s.vendor;if(body.useSignature!==true||!owner.signature)throw fail('본인 서명을 등록하고 이번 문서에 사용할 서명을 확인해 주세요.');
   // Each declarant approves and signs a separate immutable snapshot. Never
   // transfer the other party's signature onto a newly generated document.
   const signatures={[context.role]:owner.signature};
   const record={schema:1,identity:frozen.identity,buyerSubject:context.buyerSubject,vendorSubject:context.vendorSubject,revision:(s.document?.revision||0)+1,item:{id:context.item.id,name:context.item.name||'개체',channelId:context.channelId},parties:{buyer:s.buyer.party,vendor:s.vendor.party},signatures,...details,quantity:1,createdAt:now()};
   // Validate the actual PDF before persisting a downloadable document.
   await renderPdf({...record,role:context.role});
   await persist(context,[...saleRows(context),seal(name,record),seal(name+'::revision::'+record.revision,record),seal(receipt,{signature:signatureHash,revision:record.revision,createdAt:now()})]);
   return {...await view(frozen),duplicate:false,issuedRevision:record.revision};
  })));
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
 return {view,save,create,pdf,archivedContext,identity:saleIdentity};
}
module.exports={createTransferDocuments,party,complete};
