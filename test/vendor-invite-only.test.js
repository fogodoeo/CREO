'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {normalizeChannel}=require('../platform-core');

async function fixture(t){
 const f=await createFixture();t.after(f.close);
 const channels=['rtb-test','open-test'].map(id=>normalizeChannel({id,name:id,status:'active',dataAdapter:'platform',vendorAccessMode:id==='rtb-test'?'invite-only':'open',shippingDefaults:{deliverySchedule:{auctionDate:'2026-12-15'}}}));
 await f.repository.saveCatalog([...(await f.repository.getCatalog()).channels,...channels]);
 for(const c of channels)await f.repository.upsertRecord(c.id,'setting',{id:'entry-policy',open:true,revision:1});
 await f.repository.upsertRecord('rtb-test','vendor',{id:'invited',name:'초대된 테스트 업체',phone:'01000000001',inquiryPhone:'01000000002',active:true});
 await f.repository.upsertRecord('rtb-test','vendor',{id:'blank',name:'번호 없는 테스트 업체',phone:'',active:true});
 await f.repository.upsertRecord('rtb-test','vendor',{id:'inactive',name:'비활성 테스트 업체',phone:'01000000002',active:false});
 await f.repository.upsertRecord('open-test','vendor',{id:'other',name:'초대된 테스트 업체',phone:'01000000002',active:true});
 const invited=await f.login('01000000001'),other=await f.login('01000000002');
 const get=(route,client=other)=>f.call(client,'GET','/api/platform/vendor-access/'+route);
 const admin=(method,path,body)=>f.call(f.client(),method,'/api/platform/'+path,body,{'x-creo-admin':f.secret});
 return {...f,invited,other,get,admin};
}

test('invite-only auctions stay out of new participation and search while exact invited numbers retain their work card and entries',async t=>{
 const f=await fixture(t),before=await f.repository.listRecords('rtb-test','vendor');
 for(const client of [f.invited,f.other]){
  assert.deepEqual((await f.get('auctions',client)).json().auctions.map(row=>row.id),['open-test','national-cre']);
  assert.equal((await f.get('auction-companies?channel=rtb-test',client)).status,409);
  assert.deepEqual((await f.get('search?q='+encodeURIComponent('초대된 테스트 업체'),client)).json().companies,[]);
  for(const details of [{vendorId:'blank'},{name:'무단 신규 테스트 업체'}]){
   const response=await f.post(client,'auction-join',{channelId:'rtb-test',...details,requestId:randomUUID(),consent:true});
   assert.equal(response.status,409,response.body);
  }
 }
 assert.deepEqual(await f.repository.listRecords('rtb-test','vendor'),before);
 assert.deepEqual((await f.refresh(f.invited)).json().participations.map(row=>row.channelId),['rtb-test']);
 assert.deepEqual((await f.refresh(f.other)).json().participations.map(row=>row.channelId),['open-test']);
 assert.ok((await f.get('work',f.invited)).json().rows.some(row=>row.channelId==='rtb-test'));
 assert.ok((await f.get('work',f.other)).json().rows.every(row=>row.channelId!=='rtb-test'));
 for(const vendorId of ['invited','blank','inactive'])assert.equal((await f.post(f.other,'select',{channelId:'rtb-test',vendorId})).status,403);
 assert.equal((await f.call(f.other,'GET','/api/platform/vendor-entries?event=rtb-test')).status,401);
 const otherToken=(await f.post(f.other,'select',{channelId:'open-test',vendorId:'other'})).json().token;
 assert.equal((await f.call(f.other,'GET','/api/platform/vendor-entries?event=rtb-test&token='+otherToken)).status,401);
 const selected=await f.post(f.invited,'select',{channelId:'rtb-test',vendorId:'invited'});assert.equal(selected.status,200,selected.body);
 const entries=await f.call(f.invited,'GET','/api/platform/vendor-entries?event=rtb-test&token='+selected.json().token);
 assert.equal(entries.status,200,entries.body);assert.deepEqual(entries.json().state.events.map(event=>[event.id,event.entriesOpen]),[['rtb-test',true]]);
});

test('a stale open registration is denied after invite-only change; partial edits and restart keep the policy',async t=>{
 const f=await fixture(t),channelPath='channels/open-test';
 assert.equal((await f.get('auction-companies?channel=open-test')).status,200);
 let saved=await f.admin('PUT',channelPath,{channel:{vendorAccessMode:'invite-only'}});assert.equal(saved.status,200,saved.body);
 const before=await f.repository.listRecords('open-test','vendor');
 const responses=await Promise.all(Array.from({length:3},()=>f.post(f.other,'auction-join',{channelId:'open-test',name:'새 테스트 업체',consent:true,requestId:randomUUID()})));
 assert.ok(responses.every(response=>response.status===409));
 assert.deepEqual(await f.repository.listRecords('open-test','vendor'),before);
 saved=await f.admin('PUT',channelPath,{channel:{name:'이름만 바꾼 테스트 경매'}});assert.equal(saved.status,200,saved.body);
 assert.equal((await f.repository.getCatalog()).channels.find(c=>c.id==='open-test').vendorAccessMode,'invite-only');
 assert.equal((await f.admin('PUT',channelPath,{channel:{vendorAccessMode:'invalid'}})).status,422);
 f.restart();
 assert.ok((await f.get('auctions')).json().auctions.every(row=>row.id!=='open-test'));
 assert.equal((await f.post(f.other,'select',{channelId:'open-test',vendorId:'other'})).status,200);
 assert.equal((await f.repository.getCatalog()).channels.find(c=>c.id==='open-test').vendorAccessMode,'invite-only');
});

test('invited participant access still revokes on representative changes, inactivity and logout',async t=>{
 const f=await fixture(t),selected=await f.post(f.invited,'select',{channelId:'rtb-test',vendorId:'invited'}),token=selected.json().token;
 const path='/api/platform/vendor-checkout?event=rtb-test&token='+token;
 assert.equal((await f.call(f.invited,'GET',path)).status,200);
 const original=await f.repository.getRecord('rtb-test','vendor','invited');
 await f.repository.upsertRecord('rtb-test','vendor',{...original,phone:'01000000003'});
 assert.equal((await f.call(f.invited,'GET',path)).status,401);
 await f.repository.upsertRecord('rtb-test','vendor',{...original,active:false});
 assert.equal((await f.call(f.invited,'GET',path)).status,401);
 await f.repository.upsertRecord('rtb-test','vendor',original);
 assert.equal((await f.call(f.invited,'GET',path)).status,200);
 await f.post(f.invited,'logout',{});assert.equal((await f.call(f.invited,'GET',path)).status,401);
});
