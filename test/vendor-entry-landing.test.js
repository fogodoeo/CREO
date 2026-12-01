'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {normalizeChannel}=require('../platform-core');
const {createVendorDirectory}=require('../vendor-directory');

test('unscoped entry links prefer open intake today in Korea, while explicit events and settlement keep their targets',async t=>{
 let now=Date.parse('2026-11-30T15:01:00Z');
 const f=await createFixture({apiOptions:{bookingNow:()=>now}});t.after(f.close);
 const today='jjunine-20261201',future='rtb-20261215',catalog=await f.repository.getCatalog();
 await f.repository.saveCatalog([...catalog.channels,...[
  {id:today,date:'2026-12-01',createdAt:'2026-11-29T00:00:00Z'},
  {id:future,date:'2026-12-15',createdAt:'2026-11-30T00:00:00Z'}
 ].map(c=>normalizeChannel({id:c.id,name:c.id,status:'active',dataAdapter:'platform',createdAt:c.createdAt,shippingDefaults:{deliverySchedule:{auctionDate:c.date}}}))]);
 await f.repository.upsertRecord(today,'vendor',{id:'vendor',name:'테스트',phone:'01000000001',active:true});
 const directory=createVendorDirectory(f.repository),profile=await directory.enroll(today,'vendor');
 const shared=await directory.profileFor(today,'vendor');await directory.attach(shared.id,future);
 for(const channel of [today,future])await f.repository.upsertRecord(channel,'setting',{id:'entry-policy',open:true,revision:1});
 const link=await f.call(f.client(),'POST',`/api/platform/channels/${today}/vendor-checkout-link`,{vendorId:'vendor'},{'x-creo-admin':f.secret});
 assert.equal(link.status,200,link.body);const code=link.json().code;
 const read=async(path='vendor-entries',extra={})=>{const r=await f.call(f.client(),'GET','/api/platform/'+path+'?'+new URLSearchParams({code,...extra}));assert.equal(r.status,200,r.body);return r.json();};
 assert.equal((await read()).state.channelId,today);
 assert.equal((await read('vendor-entries',{event:future})).state.channelId,future);
 assert.equal((await read('vendor-checkout')).channel.id,future);
 const before=JSON.stringify(await f.repository.listRecords(today,'item'));
 f.restart();assert.equal((await read()).state.channelId,today);
 await f.repository.upsertRecord(today,'setting',{id:'entry-policy',open:true,closesAt:'2026-12-01T00:00:00+09:00',revision:2});
 assert.equal((await read()).state.channelId,future,'closed deadline does not select today');
 await f.repository.upsertRecord(today,'setting',{id:'entry-policy',open:false,revision:3});
 assert.equal((await read()).state.channelId,future);
 await f.repository.upsertRecord(today,'setting',{id:'entry-policy',open:true,revision:4});
 now=Date.parse('2026-11-30T14:59:00Z');assert.equal((await read()).state.channelId,future,'Korea date boundary');
 now=Date.parse('2026-12-01T15:00:00Z');assert.equal((await read()).state.channelId,future,'yesterday does not stay selected');
 assert.equal(JSON.stringify(await f.repository.listRecords(today,'item')),before,'landing never writes auction items');
});
test('a national short link starts on its broadcast page while ordinary auctions and explicit profile links keep their page',async t=>{
 const f=await createFixture();t.after(f.close);
 await f.repository.saveCatalog([...(await f.repository.getCatalog()).channels,normalizeChannel({id:'ordinary',name:'일반 경매',status:'active',dataAdapter:'platform'})]);
 const codes={};
 for(const channel of ['national-cre','ordinary']){
  await f.repository.upsertRecord(channel,'vendor',{id:'vendor',name:'테스트',active:true});
  const r=await f.call(f.client(),'POST',`/api/platform/channels/${channel}/vendor-checkout-link`,{vendorId:'vendor'},{'x-creo-admin':f.secret});assert.equal(r.status,200,r.body);codes[channel]=r.json().code;
 }
 assert.equal(await f.api.vendorEntryPage({code:codes['national-cre']}),'/vendor-entries.html');
 await f.repository.upsertRecord('national-cre','setting',{id:'national-cycle-config',mode:'regional-cycle-v1'});
 assert.equal(await f.api.vendorEntryPage({code:codes['national-cre']}),'/vendor-broadcast.html');
 assert.equal(await f.api.vendorEntryPage({code:codes.ordinary}),'/vendor-entries.html');
 assert.equal(await f.api.vendorEntryPage({code:codes['national-cre'],section:'profile'}),'/vendor-entries.html');
 assert.equal(await f.api.vendorEntryPage({code:codes['national-cre'],event:'ordinary'}),'/vendor-entries.html');
 assert.equal(await f.api.vendorEntryPage({code:'invalid-code'}),'/vendor-entries.html');
 f.restart();assert.equal(await f.api.vendorEntryPage({code:codes['national-cre']}),'/vendor-broadcast.html');
 const original=f.repository.getRowsByKeys;f.repository.getRowsByKeys=async()=>{throw Error('isolated failure');};
 assert.equal(await f.api.vendorEntryPage({code:codes['national-cre']}),'/vendor-entries.html');f.repository.getRowsByKeys=original;
 assert.equal((await f.repository.listRecords('national-cre','item')).length,0);
});
