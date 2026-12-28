'use strict';
const {ROOT,expiry}=require('./transfer-retention');

const notice='buyer-register-20261220-1y';
const same=(a,b)=>!!a&&!!b&&['name','phone','address'].every(k=>a[k]===b[k]);
const conflict=()=>Object.assign(new Error('낙찰 내역이나 신고 정보가 바뀌었어요. 다시 불러온 뒤 확인해 주세요.'),{status:409});

// A checkout register is a projection of the same sale parties used for PDF
// issuance. No second buyer database, PDF reads, signature images or polling.
function createRegister({readMany,digest,seal,now,lock,fail,party,assert,request,itemInfo,profileKey,shareKey,
 publicationKey,approvedSeller,registration,sharing,saleRows,frozenContext,forget,normalizeSignature}){
 function validate(contexts){
  if(!contexts.length)throw fail('이 회차에 신고 정보를 확인할 수 있는 낙찰 건이 없어요.',404);
  const first=contexts[0],ids=new Set();
  for(const c of contexts){
   assert(c);
   if(c.readOnly||c.channelId!==first.channelId||c.role!==first.role||ids.has(c.item.id)||
    (c.role==='buyer'?c.buyerSubject!==first.buyerSubject:c.vendorSubject!==first.vendorSubject||c.filingEpoch!==first.filingEpoch))
    throw fail('해당 회차의 거래만 확인할 수 있어요.',403);
   ids.add(c.item.id);
  }
  return first;
 }
 const keys=c=>[shareKey(c,'buyer'),shareKey(c,'vendor'),publicationKey(c)];
 async function snapshot(contexts,receipt){
  const first=validate(contexts),buyer=first.role==='buyer';
  const personalKey=buyer?profileKey(first.buyerSubject):null;
  const names=[...new Set([personalKey,receipt,...contexts.flatMap(keys)].filter(Boolean))];
  const values=new Map();
  for(let start=0;start<names.length;start+=80){
   const batch=names.slice(start,start+80),data=await readMany(batch);
   batch.forEach((key,i)=>values.set(key,data[i]));
  }
  const personal=values.get(personalKey),revision=personal?.revision||0;
  const entries=contexts.map(c=>{
   const [b,v,grant]=keys(c).map(k=>values.get(k));
   const seller=v||approvedSeller(c,grant);
   const changed=seller&&registration(c,seller)?.registrationChanged;
   return {c,buyer:b,vendor:seller,confirmed:v,row:{
    ...itemInfo(c),vendorId:c.item.vendorId,broadcastDate:c.broadcastDate||'',
    buyer:b?.party||null,vendor:changed?null:seller?.party||null,
    ...(buyer?{}:{buyerLabel:c.recipient})
   }};
  });
  const rows=entries.map(entry=>entry.row);
  const summary={role:first.role,rows};
  if(buyer){
   const already=rows.map(r=>r.buyer).filter(Boolean);
   const prior=already.length&&already.every(x=>same(x,already[0]))?already[0]:null;
   const profile=prior||personal?.party||first.defaults;
   // Fingerprint every recipient, lot and review version, including newly
   // registered information from another device. Never accept client lot IDs.
   const scope=entries.map(({c,buyer,vendor})=>[c.identity,sharing(c).version,buyer?.id,vendor?.id]).sort();
   Object.assign(summary,{profile,revision,sharingVersion:digest(JSON.stringify([notice,revision,scope])),
    remember:same(profile,personal?.party),reusableUntil:expiry(personalKey,personal),
    hasSignature:!!(same(profile,personal?.party)&&personal?.signature)||!!entries.length&&entries.every(e=>!!e.buyer?.ink&&same(profile,e.buyer.party)),
    ...(personal?.party&&!same(profile,personal.party)?{reusableProfile:personal.party}:{})});
  }
  return {summary,entries,personal,old:values.get(receipt)};
 }
 async function prepare(body,role){
  if(role!=='buyer')throw fail('낙찰자만 양수 정보를 등록할 수 있어요.',403);
  const id=request(body);
  if(body.action==='forget')return async contexts=>{
   const first=validate(contexts);
   if(first.role!=='buyer')throw fail('낙찰자 정보를 확인해 주세요.',403);
   const {duplicate}=await forget(first,body);
   return {...(await snapshot(contexts)).summary,duplicate};
  };
  if(body.action!=='save'||body.shareConfirmed!==true||typeof body.remember!=='boolean'||
    !['all','missing'].includes(body.target))throw fail('정보를 제공할 업체와 개체를 확인해 주세요.',422);
  const value=party(body.profile);
  await require('./transfer-pdf').validateParty(value,'buyer');
  const ink=body.signature===undefined?undefined:await normalizeSignature(body.signature);
  return async contexts=>{
   const first=validate(contexts);
   if(first.role!=='buyer')throw fail('낙찰자 정보를 확인해 주세요.',403);
   const key=profileKey(first.buyerSubject),receipt=ROOT+'receipt::'+digest(first.buyerSubject+':register:'+id);
   const signature=digest(JSON.stringify([first.channelId,body.sharingVersion,body.expectedRevision,body.target,body.remember,value,...(ink===undefined?[]:[digest(ink)])]));
   return lock(key,async()=>{
    const {summary,entries,personal,old}=await snapshot(contexts,receipt);
    const scope=digest(JSON.stringify(entries.map(({c})=>[frozenContext(c).identity,sharing(c).version]).sort()));
    if(old){
     if(old.signature!==signature||old.scope!==scope)throw conflict();
     return {...summary,duplicate:true};
    }
    if(body.sharingVersion!==summary.sharingVersion||body.expectedRevision!==summary.revision)throw conflict();
    const selected=entries.filter(e=>body.target==='all'||!e.buyer);
    if(!selected.length)throw conflict();
    const at=now(),revision=summary.revision+1;
    // A one-off registration must not replace an existing default or sign
    // anything. A previously saved signature never follows a different name.
    const next=body.remember?{revision,party:value,updatedAt:at,lastUsedAt:at,
     ...(ink!==undefined?{signature:ink}:same(value,personal?.party)&&personal?.signature?{signature:personal.signature}:{})}:{...personal,revision};
    const rows=[seal(key,next),seal(receipt,{signature,scope,createdAt:at})],updated=new Map();
    const inkKey=ink?ROOT+'ink::'+digest(JSON.stringify([first.buyerSubject,ink])):'';
    if(inkKey)rows.push(seal(inkKey,{signature:ink,lastUsedAt:at}));
    for(const entry of selected){
     const {c,buyer,vendor,confirmed}=entry,frozen=frozenContext(c);
     const share={id:digest(receipt+':'+frozen.identity),party:value,remember:body.remember,confirmedAt:at,
      notice,scopeVersion:body.sharingVersion,
      ...(inkKey?{ink:inkKey}:ink===undefined&&same(value,buyer?.party)&&buyer.ink?{ink:buyer.ink}:{})};
     // Preserve the approved seller at the moment of exchange. Subsequent
     // edits to the defaults cannot rewrite this transaction or any PDF.
     rows.push(...saleRows(c,entry,'buyer'),seal(shareKey(frozen,'buyer'),share));
     if(!c.pendingSale&&!confirmed&&vendor?.automatic)rows.push(seal(shareKey(frozen,'vendor'),{...vendor,confirmedAt:at}));
     updated.set(c.item.id,{...frozen,item:c.item});
    }
    // A linked seller may edit its registration from a different channel
    // while this buyer holds the auction lock. Re-read inside the directory
    // lock so a withdrawn or changed registration cannot be pinned by a race.
    await first.commitRows(rows,async()=>{
     if((await snapshot(contexts)).summary.sharingVersion!==summary.sharingVersion)throw conflict();
    });
    const after=contexts.map(c=>updated.get(c.item.id)||c);
    return {...(await snapshot(after)).summary,duplicate:false};
   });
  };
 }
 // Only the completion bit is needed on the home screen. Do not transmit
 // counterparties, addresses or saved signatures to paint a notification dot.
 async function status(contexts){
  if(validate(contexts).role!=='buyer')throw fail('낙찰자만 확인할 수 있어요.',403);
  for(let i=0;i<contexts.length;i+=80){
   const rows=await readMany(contexts.slice(i,i+80).map(c=>shareKey(c,'buyer')));
   if(rows.some(row=>!row?.party))return {registered:false};
  }
  return {registered:true};
 }
 return {view:async contexts=>(await snapshot(contexts)).summary,prepare,status};
}

module.exports={createRegister};
