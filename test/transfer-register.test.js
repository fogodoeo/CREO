'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {registeredFixture,ok}=require('../tools/transfer-cycle-fixture.cjs');
const {fixture,item}=require('../tools/national-settlement-fixture.cjs');
const seller={permitNumber:'제 2026-0001호',name:'가상 양도처',phone:'0212347890',address:'가상시 샘플로 25'};
const buyer={name:'가상 실명',phone:'01000000009',address:'가상시 양수로 16'};
const b='/buyer-shipping',v='/vendor-checkout',register='/transfer-register';
const submission=(state,options={})=>({action:'save',requestId:randomUUID(),target:'missing',profile:buyer,remember:true,
 shareConfirmed:true,sharingVersion:state.sharingVersion,expectedRevision:state.revision,...options});
const publish=(state,options={})=>({action:'register',permitStatus:'held',requestId:randomUUID(),preferences:seller,
 expectedRevision:state.revision,registrationVersion:state.registrationVersion,provisionNotice:state.provisionNotice,...options});
async function clab(t){
 const f=await registeredFixture({auctionId:'clab-1217'});t.after(f.close);
 await f.settings();
 const link=await f.launch(),sale=await f.sell(link);
 const vendor={event:f.event,code:link.code},customer={code:sale.buyerCode};
 const pref=body=>f.request('POST',v+'/transfer-profile',{...vendor,...body});
 const read=body=>f.request('POST',b+register,{action:'read',...customer,...body});
 const own=()=>f.call(f.owner,'POST','/api/platform'+v+register,{...vendor,action:'read'});
 const document=(who,params)=>f.call(who,'GET','/api/platform'+(params===vendor?v:b)+'/transfer?'+new URLSearchParams({...params,itemId:sale.itemId})).then(ok);
 return {...f,...sale,vendor,customer,pref,read,own,document};
}

test('owner registration follows a linked auction automatically, without disclosing an older draft or a different contact',async t=>{
 const f=await registeredFixture();t.after(f.close);
 await f.settings();
 const before=await f.ownerPost('transfer-profile');
 assert.equal(before.registeredForSales,false);
 const link=await f.launch(),sale=await f.sell(link);
 const read=async()=>ok(await f.request('POST',b+register,{code:sale.buyerCode,action:'read'}));
 assert.equal((await read()).rows[0].vendor,null);
 const current=await f.ownerPost('transfer-profile',publish(before));
 assert.equal(current.registeredForSales,true);
 const ready=await read();
 assert.deepEqual(ready.rows[0].vendor,seller);
 assert.deepEqual(ok(await f.request('GET',b+'/transfer?'+new URLSearchParams({code:sale.buyerCode,itemId:sale.itemId}))).counterparty,seller);
 await f.ownerPost('transfer-profile',publish(current,{preferences:{...seller,phone:'01000000005'}}));
 assert.equal((await f.request('POST',b+register,{code:sale.buyerCode,...submission(ready)})).status,409);
 assert.equal((await read()).rows[0].vendor.phone,'01000000005');
 f.restart();
 assert.equal((await read()).rows[0].vendor.phone,'01000000005');
});
test('a CLAB link is scoped to its own event even when a linked company has registered for other shows',async t=>{
 const f=await clab(t);
 await f.ownerPost('transfer-profile',publish(await f.ownerPost('transfer-profile')));
 assert.equal(ok(await f.read()).rows[0].vendor,null);
 const event={...seller,name:'가상 회차 업체'};
 ok(await f.pref(publish(ok(await f.pref()),{preferences:event})));
 assert.deepEqual(ok(await f.read()).rows[0].vendor,event);
 assert.deepEqual((await f.ownerPost('transfer-profile')).profile,seller);
});
test('every CLAB registration provides only the four approved business fields to the actual buyer, for both checkout and PDF',async t=>{
 const f=await clab(t);
 const before=ok(await f.pref());
 assert.equal(before.registeredForSales,false);
 assert.equal(ok(await f.read()).rows[0].vendor,null);
 assert.equal((await f.pref(publish(before,{provisionNotice:''}))).status,409);
 assert.equal((await f.pref(publish(before,{preferences:{...seller,address:' '}}))).status,422);
 const form=publish(before);
 const results=await Promise.all([f.pref(form),f.pref(form)]);
 assert.deepEqual(results.map(r=>ok(r).duplicate).sort(),[false,true]);
 const response=await f.read(),state=ok(response);
 assert.deepEqual(state.rows[0].vendor,seller);
 assert.equal(state.profile.phone,'01000000002');
 assert.equal(state.profile.address,'');
 assert.doesNotMatch(response.body,/양도로 10|01000000008|signature|가상은행|ink::/);
 assert.deepEqual((await f.document(f.client(),f.customer)).counterparty,seller);
 assert.equal((await f.request('POST',v+register,{...f.vendor,action:'read'})).status,403);
 assert.equal((await f.request('POST',v+register,{...f.vendor,...submission(state)})).status,403);
 const saved=ok(await f.read(submission(state)));
 assert.equal(saved.remember,true);
 assert.deepEqual(ok(await f.own()).rows[0].buyer,buyer);
 const vendorDoc=await f.document(f.owner,f.vendor);
 assert.deepEqual(vendorDoc.counterparty,buyer);
 assert.equal(vendorDoc.ready,true);
 assert.equal(vendorDoc.signature,'');
 const buyerDoc=await f.document(f.client(),f.customer);
 assert.equal(buyerDoc.ready,true);
 assert.deepEqual(buyerDoc.profile,buyer);
 assert.deepEqual(buyerDoc.counterparty,seller);
 const modified={...seller,address:'가상시 바뀐 주소 7'};
 ok(await f.pref(publish(ok(await f.pref()),{preferences:modified})));
 assert.deepEqual(ok(await f.read()).rows[0].vendor,seller);
 assert.deepEqual((await f.document(f.client(),f.customer)).counterparty,seller);
 f.restart();
 assert.deepEqual(ok(await f.own()).rows[0].buyer,buyer);
 const forget={action:'forget',requestId:randomUUID(),expectedRevision:saved.revision,confirmForget:true};
 assert.equal(ok(await f.read(forget)).reusableUntil,null);
 assert.equal(ok(await f.read(forget)).duplicate,true);
 assert.deepEqual(ok(await f.own()).rows[0].buyer,buyer);
 assert.deepEqual(ok(await f.read()).rows[0].vendor,seller);
});
test('a sale without an exchange loses its live grant on withdrawal, revocation or a replacement buyer',async t=>{
 const f=await clab(t);
 const current=ok(await f.pref(publish(ok(await f.pref()))));
 const view=ok(await f.read());
 assert.equal(current.registeredForSales,true);
 const again=ok(await f.read());
 assert.deepEqual(again.rows[0].vendor,seller);
 ok(await f.pref({action:'forget',requestId:randomUUID(),expectedRevision:current.revision,confirmForget:true}));
 assert.equal(ok(await f.read()).rows[0].vendor,null);
 assert.equal((await f.read(submission(view))).status,409);
 assert.equal((await f.read({code:'no-such-buyer'})).status,401);
 const lot=await f.repository.getRecord(f.event,'item',f.itemId);
 await f.repository.upsertRecord(f.event,'item',{...lot,status:'unsold'});
 assert.notEqual((await f.read()).status,200);
 await f.repository.upsertRecord(f.event,'item',{...lot,winnerPhone:'01011110000',buyerSaleId:randomUUID()});
 assert.notEqual((await f.read()).status,200);
});
test('one buyer submission is atomic, idempotent across restart, and missing-only leaves older lots intact',async t=>{
 const f=await fixture();t.after(f.close);
 const send=body=>f.request('POST',b+register,{action:'read',code:f.code,...body},false);
 const form=ok(await send());
 assert.deepEqual(form.rows.map(r=>r.name),['A01','A02','B03']);
 assert.equal(form.rows.every(r=>r.buyer===null&&r.vendor===null),true);
 const payload=submission(form);
 for(const patch of [{shareConfirmed:false},{sharingVersion:'tampered'},{expectedRevision:40},{target:'unchecked'},{remember:'true'}])
  assert.ok([409,422].includes((await send({...payload,...patch})).status));
 const raw=f.repository.upsertRows.bind(f.repository);
 let attempts=0;
 f.repository.upsertRows=async rows=>{
  if(rows.some(row=>row.key.includes('transfer-documents::sale-party::'))){
   assert.equal(rows.filter(row=>row.key.includes('sale-party::')).length,3);
   assert.doesNotMatch(JSON.stringify(rows),/양수로|가상 실명|01000000009/);
   attempts++;
   throw new Error('isolated test');
  }
  return raw(rows);
 };
 assert.equal((await send(payload)).status,500);
 assert.equal(attempts,1);
 f.repository.upsertRows=raw;
 assert.equal(ok(await send()).revision,0);
 assert.equal(ok(await send()).rows.every(r=>!r.buyer),true);
 const results=await Promise.all([send(payload),send(payload)]);
 assert.deepEqual(results.map(r=>ok(r).duplicate).sort(),[false,true]);
 f.restart();
 assert.equal(ok(await send(payload)).duplicate,true);
 assert.equal((await send({...payload,profile:seller})).status,409);
 const current=ok(await send());
 assert.equal(current.rows.every(row=>row.buyer.address===buyer.address),true);
 assert.equal(current.revision,1);
 const next={...buyer,address:'가상시 다른 주소'};
 await f.repository.upsertRecord('national-cre','item',item('a04'));
 assert.equal((await send(submission(current,{target:'all'}))).status,409);
 const extra=ok(await send());
 assert.equal(extra.rows.length,4);
 assert.equal(extra.rows.find(row=>row.id==='a04').buyer,null);
 const updated=ok(await send(submission(extra,{profile:next,remember:false})));
 assert.deepEqual(updated.rows.find(row=>row.id==='a04').buyer,next);
 assert.deepEqual(updated.rows.find(row=>row.id==='b03').buyer,buyer);
 assert.deepEqual(updated.profile,buyer);
 const revised=ok(await send(submission(updated,{target:'all',profile:next})));
 assert.equal(revised.rows.every(r=>r.buyer.address===next.address),true);
 for(const id of ['a01','a02','b03','a04']){
  const s=ok(await f.request('GET',b+'/transfer?'+new URLSearchParams({code:f.code,itemId:id}),null,false));
  assert.deepEqual(s.profile,next);
  assert.equal(s.profileSaved,true);
 }
});
test('adding a signature to a quick registration cannot overwrite another address at the same seller',async t=>{
 const f=await fixture();t.after(f.close);
 const send=body=>f.request('POST',b+register,{action:'read',code:f.code,...body},false).then(ok);
 await send(submission(await send()));
 await f.repository.upsertRecord('national-cre','item',item('a04'));
 const other={...buyer,address:'가상시 개별 주소'};
 await send(submission(await send(),{profile:other,remember:false}));
 const read=itemId=>f.request('GET',b+'/transfer?'+new URLSearchParams({code:f.code,itemId}),null,false).then(ok);
 const first=await read('a01');
 const signature='data:image/png;base64,'+(await require('sharp')({create:{width:300,height:120,channels:4,background:'#222'}}).png().toBuffer()).toString('base64');
 const post=overrides=>f.request('POST',b+'/transfer',{code:f.code,itemId:'a01',action:'profile',requestId:randomUUID(),
  profile:buyer,signature,shareConfirmed:true,sharingVersion:first.sharing.version,sourceVersion:first.sourceVersion,
  signatureOnly:true,remember:true,expectedRevision:first.profileRevision,...overrides},false);
 assert.equal((await post({profile:other})).status,409);
 assert.equal((await post({sourceVersion:'stale'})).status,409);
 const signed=ok(await post());
 assert.ok(signed.signature);
 assert.equal((await read('a02')).signature,signed.signature);
 const independent=await read('a04');
 assert.equal(independent.signature,'');
 assert.deepEqual(independent.profile,other);
 assert.equal(JSON.stringify(await send()).includes('base64'),false);
});
test('a replaced sale, cross-site call or stale second device cannot receive the prior buyer approval',async t=>{
 const f=await fixture();t.after(f.close);
 const send=body=>f.request('POST',b+register,{action:'read',code:f.code,...body},false);
 const first=ok(await send());
 const blocked=await f.call(f.client(),'POST','/api/platform'+b+register,{code:f.code,action:'read'},{'sec-fetch-site':'cross-site'});
 assert.equal(blocked.status,403);
 const competing=await Promise.all([send(submission(first)),send(submission(first,{profile:seller}))]);
 assert.deepEqual(competing.map(x=>x.status).sort(),[200,409]);
 const confirmed=ok(await send());
 await f.repository.upsertRecord('national-cre','item',item('a02','v1',{buyerSaleId:randomUUID()}));
 const after=ok(await send());
 assert.equal(after.rows.find(r=>r.id==='a02').buyer,null);
 assert.equal(after.rows.filter(r=>r.buyer).length,2);
 assert.equal((await send(submission(confirmed,{target:'all'}))).status,409);
});

const mark=async(color='#384763')=>'data:image/png;base64,'+(await require('sharp')({create:{width:340,height:130,channels:4,background:color}}).png().toBuffer()).toString('base64');
test('buyer signs from profile once, with only an eligibility bit on home and no signature in register summaries',async t=>{
 const f=await fixture();t.after(f.close);
 const send=body=>f.request('POST',b+register,{action:'read',code:f.code,...body},false);
 assert.deepEqual(ok(await send({action:'status'})),{registered:false});
 const form=ok(await send()),png=await mark(),payload=submission(form,{signature:png,remember:false});
 assert.ok((await send({...payload,signature:'broken'})).status>=400);
 assert.deepEqual(ok(await send({action:'status'})),{registered:false});
 const saved=ok(await send(payload));
 assert.equal(saved.hasSignature,true);
 assert.doesNotMatch(JSON.stringify(saved),/data:image|ink::/);
 assert.equal(ok(await send(payload)).duplicate,true);
 assert.equal((await send({...payload,signature:await mark('#000000')})).status,409);
 assert.deepEqual(ok(await send({action:'status'})),{registered:true});
 const read=id=>f.request('GET',b+'/transfer?'+new URLSearchParams({code:f.code,itemId:id}),null,false).then(ok);
 assert.ok((await read('a01')).signature);
 assert.equal((await read('a02')).signature,(await read('a01')).signature);
 await f.repository.upsertRecord('national-cre','item',item('a04'));
 assert.deepEqual(ok(await send({action:'status'})),{registered:false});
 assert.equal((await read('a04')).signature,'');
});
test('representative signature remains private through registration, read, sale and restart',async t=>{
 const f=await registeredFixture();t.after(f.close);await f.settings();
 const before=await f.ownerPost('transfer-profile');assert.equal(before.canSign,true);
 const payload=publish(before,{signature:await mark()});
 const result=await f.ownerPost('transfer-profile',payload);
 assert.equal(result.hasSignature,true);assert.doesNotMatch(JSON.stringify(result),/data:image|ink::/);
 assert.equal((await f.ownerPost('transfer-profile',payload)).duplicate,true);
 const link=await f.launch(),sale=await f.sell(link);
 const offered=ok(await f.request('POST',b+register,{code:sale.buyerCode,action:'read'}));
 assert.deepEqual(offered.rows[0].vendor,seller);assert.doesNotMatch(JSON.stringify(offered),/data:image|ink::/);
 f.restart();
 const fresh=await f.ownerPost('transfer-profile');assert.equal(fresh.hasSignature,true);
 const changed=await f.ownerPost('transfer-profile',publish(fresh,{preferences:{...seller,name:'새 대표'}}));
 assert.equal(changed.hasSignature,false);
});
