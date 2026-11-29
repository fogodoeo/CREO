'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,ROOT,DATE,TARGET}=require('../tools/national-intake-fixture.cjs');
const {createVendorDirectory}=require('../vendor-directory');
test('empty round links eligible and confirmed vendors before approval, preserving intake and photos across repeat/restart',async t=>{
 const f=await fixture();t.after(f.close);
 for(const [id,region,active] of [['eligible','전라·충청',true],['other','경기',true],['inactive','전라·충청',false]])await f.repository.upsertRecord(ROOT,'vendor',{id,name:id,broadcastRegion:region,active});
 const directory=createVendorDirectory(f.repository),profile=await directory.profileFor(ROOT,f.vendorId);
 await require('../vendor-entries').createVendorEntries(f.repository).addMedia({profile,channel:{id:ROOT},vendor:{id:f.vendorId}},{id:'00000000-0000-4000-8000-000000000123',url:'/assets/isolated-parent.webp',thumbnailUrl:'/assets/isolated-thumb.webp',size:100,thumbnailSize:50});
 const ownerKey='vendor_entries_v1::'+profile.id;
 const intakeBefore=await f.repository.getRowsByKeys([ownerKey]),bookingBefore=await f.repository.getRecord(ROOT,'setting','national-broadcasts');
 assert.equal(intakeBefore.length,1);assert.match(intakeBefore[0].value,/isolated-parent/);
 const result=await Promise.all([f.prepare(),f.prepare()]);assert.deepEqual(result.map(r=>r.status),[200,200]);
 assert.equal(result.filter(r=>r.json().duplicate).length,1);assert.equal(result[0].json().imported,0);
 assert.deepEqual((await directory.list(TARGET)).map(v=>v.id).sort(),[f.vendorId,'eligible'].sort());
 assert.equal((await directory.profileFor(TARGET,'eligible')).home.channelId,ROOT);
 assert.deepEqual(await f.repository.listRecords(TARGET,'item'),[]);
 assert.deepEqual(await f.repository.getRowsByKeys([ownerKey]),intakeBefore);
 assert.deepEqual(await f.repository.getRecord(ROOT,'setting','national-broadcasts'),bookingBefore);
 const read=await f.booking(null,TARGET);assert.equal(read.status,200,read.body);assert.equal(read.json().channel.id,ROOT);
 assert.equal(read.json().reservations[0].entries.filter(e=>e.status==='submitted').length,4);
 f.restart();assert.equal((await f.prepare()).json().duplicate,true);
 const entry=await f.call(f.owner,'GET','/api/platform/vendor-entries?'+new URLSearchParams({token:f.token,event:TARGET}));
 assert.equal(entry.status,200,entry.body);assert.equal(entry.json().state.channelId,TARGET);assert.equal(entry.json().state.bookingSummary.channelId,ROOT);
 assert.equal(entry.json().state.bookingSummary.mode,'regional-cycle-v1');
 const duplicateDraft=await f.call(f.owner,'POST','/api/platform/vendor-entries',{token:f.token,event:TARGET,type:'save',entry:{id:require('node:crypto').randomUUID()},requestId:require('node:crypto').randomUUID()});assert.equal(duplicateDraft.status,409);
 assert.deepEqual(await f.repository.getRowsByKeys([ownerKey]),intakeBefore);
 await f.repository.upsertRecord(ROOT,'vendor',{id:'late',name:'가상 늦은 등록',broadcastRegion:'전라·충청'});
 assert.equal((await f.prepare()).status,200);assert.ok(await directory.find(TARGET,'late'));
 const foreign=await f.call(f.owner,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({token:f.token,event:'creyon'}));assert.equal(foreign.status,401);
});
test('vendor-only preparation fails atomically and keeps a confirmed vendor after an operator region override',async t=>{
 const f=await fixture();t.after(f.close);
 const bookings=await f.repository.getRecord(ROOT,'setting','national-broadcasts');
 await f.repository.upsertRecord(ROOT,'setting',{...bookings,id:'national-broadcasts',regions:{...bookings.regions,[f.vendorId]:1}});
 const directory=createVendorDirectory(f.repository),before=await directory.read(),catalog=await f.repository.getCatalog();
 const cas=f.repository.compareAndSwapRows.bind(f.repository);f.repository.compareAndSwapRows=async()=>false;
 assert.equal((await f.prepare()).status,409);assert.deepEqual(await directory.read(),before);assert.deepEqual(await f.repository.getCatalog(),catalog);assert.deepEqual(await directory.list(TARGET),[]);
 f.repository.compareAndSwapRows=cas;assert.equal((await f.prepare()).status,200);assert.ok(await directory.find(TARGET,f.vendorId));
 const targetLink=await f.request('POST','/channels/'+TARGET+'/vendor-checkout-link',{vendorId:f.vendorId});assert.equal(targetLink.status,200,targetLink.body);
 const checkout=await f.call(f.client(),'GET','/api/platform/vendor-checkout?'+new URLSearchParams({code:targetLink.json().code,event:TARGET}));
 assert.equal(checkout.status,200,checkout.body);assert.equal(checkout.json().channel.id,TARGET);assert.equal(checkout.json().bookingSummary.channelId,ROOT);
 const booked=await f.call(f.client(),'GET','/api/platform/vendor-bookings?'+new URLSearchParams({code:targetLink.json().code,event:TARGET}));
 assert.equal(booked.status,200,booked.body);assert.equal(booked.json().reservations[0].date,DATE);
});
test('round vendor identifier collision cannot grant another company access',async t=>{
 const f=await fixture();t.after(f.close);await f.prepare();
 const directory=createVendorDirectory(f.repository),doc=await directory.read(),own=doc.profiles.find(p=>p.members.some(m=>m.channelId===ROOT&&m.vendorId===f.vendorId));
 own.members=own.members.filter(m=>m.channelId!==TARGET);
 doc.profiles.push({id:'isolated-other-owner',revision:1,info:{name:'다른 회사'},members:[{channelId:TARGET,vendorId:f.vendorId}]});
 await f.repository.upsertRows([{key:'vendor_directory_v1',value:JSON.stringify(doc)}]);
 assert.equal((await f.prepare()).status,409);assert.deepEqual(await directory.read(),doc);
 const denied=await f.booking(null,TARGET);assert.equal(denied.status,401);
});

test('explicit panel participation survives preparation in either order, concurrent retries and restart',async t=>{
 for(const prepareFirst of [true,false]){
  const f=await fixture();t.after(f.close);
  const date='2026-11-30',target=ROOT+'-20261130',directory=createVendorDirectory(f.repository);
  const prepare=()=>f.request('POST','/national-rounds',{action:'prepare',date});
  if(prepareFirst)assert.equal((await prepare()).status,200);
  const profile=await directory.profileFor(ROOT,f.vendorId),ownerKey='vendor_entries_v1::'+profile.id;
  const intakeBefore=await f.repository.getRowsByKeys([ownerKey]);
  const state=(await f.request('GET','/channels/'+ROOT+'/broadcast-bookings')).json();
  const assigned=await f.request('POST','/channels/'+ROOT+'/broadcast-bookings',{type:'panel-assignment',date,vendorId:f.vendorId,quantity:2,expectedVersion:state.version,requestId:require('node:crypto').randomUUID()});
  assert.equal(assigned.status,200,assigned.body);
  const bookingsBefore=await f.repository.getRecord(ROOT,'setting','national-broadcasts');
  for(const result of await Promise.all([prepare(),prepare()]))assert.equal(result.status,200,result.body);
  const vendor=await directory.find(target,f.vendorId);
  assert.ok(vendor,'Preparing must include the explicitly assigned out-of-region panel vendor');
  assert.equal(vendor.active,true,'Preparing must not release a panel with no approved items yet');
  assert.equal(vendor.nationalAssignmentReleasedAt,undefined);
  assert.equal((await directory.profileFor(target,f.vendorId)).id,profile.id);
  assert.equal((await directory.profileFor(ROOT,f.vendorId)).members.filter(m=>m.channelId===target).length,1);
  assert.deepEqual(await f.repository.listRecords(target,'item'),[]);
  assert.deepEqual(await f.repository.getRowsByKeys([ownerKey]),intakeBefore);
  assert.deepEqual(await f.repository.getRecord(ROOT,'setting','national-broadcasts'),bookingsBefore);
  f.restart();assert.equal((await prepare()).json().duplicate,true);
  assert.equal((await directory.find(target,f.vendorId)).active,true);
  const calendar=await f.booking(null,target);assert.equal(calendar.status,200,calendar.body);
  assert.equal(calendar.json().channel.id,ROOT);
  const session=calendar.json().dates.find(d=>d.date===date);assert.equal(session.panelAssigned,true);assert.equal(session.panelLimit,2);
 }
});

test('panel eligibility is date-specific, positive and cannot restore excluded vendors; normal regional participation remains',async t=>{
 const f=await fixture();t.after(f.close);
 const date='2026-11-30',target=ROOT+'-20261130',directory=createVendorDirectory(f.repository);
 const prepare=()=>f.request('POST','/national-rounds',{action:'prepare',date});
 for(const [id,region,active] of [['panel','전라·충청',true],['other-date','전라·충청',true],['zero','전라·충청',true],['excluded','전라·충청',true],['inactive','전라·충청',false],['regional','경기',true]]){
  await f.repository.upsertRecord(ROOT,'vendor',{id,name:id,broadcastRegion:region,active});
 }
 const state=await f.repository.getRecord(ROOT,'setting','national-broadcasts');
 await f.repository.upsertRecord(ROOT,'setting',{...state,id:'national-broadcasts',regions:{...state.regions,excluded:-1},panels:{[date]:{panel:2,zero:0,excluded:2,inactive:2,regional:0},'2026-12-02':{'other-date':2}}});
 assert.equal((await prepare()).status,200);
 assert.deepEqual((await directory.list(target)).map(v=>v.id).sort(),['panel','regional']);
 for(const id of ['other-date','zero','excluded','inactive'])assert.equal(await directory.profileFor(target,id),null);
 const saved=await f.repository.getRecord(ROOT,'setting','national-broadcasts');
 await f.repository.upsertRecord(ROOT,'setting',{...saved,id:'national-broadcasts',panels:{...saved.panels,[date]:{...saved.panels[date],panel:0}}});
 assert.equal((await prepare()).status,200);
 assert.equal((await directory.find(target,'panel')).active,false);
 assert.ok((await directory.find(target,'panel')).nationalAssignmentReleasedAt);
 assert.equal((await directory.find(target,'regional')).active,true);
});
