'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {createVendorDirectory}=require('../vendor-directory');
const National=require('../national-broadcast'),{makeCatalog}=require('../promo-partners');
const ROOT='national-cre',DATE='2026-10-26',TARGET=ROOT+'-20261026',SOUTH=ROOT+'-20261028';
async function setup(t){
 const f=await createFixture();t.after(f.close);f.advance(30*86400000);
 await f.repository.upsertRecord(ROOT,'setting',{id:'national-cycle-config',mode:National.MODE});
 f.admin=(method,path,body)=>f.call(f.client(),method,'/api/platform'+path,body,{'x-creo-admin':f.secret});
 f.read=async()=>(await f.admin('GET','/channels/'+ROOT+'/broadcast-bookings')).json();
 f.prepare=date=>f.admin('POST','/national-rounds',{action:'prepare',date});
 for(const date of [DATE,'2026-10-28'])assert.equal((await f.prepare(date)).status,200);
 f.owner=await f.login('01000000001');
 const created=await f.post(f.owner,'register',{name:'가상 참여 업체',region:'대구·경북',phone:'01000000001',requestId:randomUUID()});
 assert.equal(created.status,200,created.body);f.id=created.json().id;
 f.directory=createVendorDirectory(f.repository);f.profile=await f.directory.profileFor(ROOT,f.id);
 f.token=(await f.post(f.owner,'select',{id:f.id})).json().token;
 f.book=body=>f.call(f.owner,'POST','/api/platform/vendor-bookings',{token:f.token,event:ROOT,requestId:randomUUID(),...body});
 f.view=async()=>(await f.call(f.owner,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({token:f.token,event:ROOT}))).json();
 f.body=async(enabled,region=3)=>({type:'participation',vendorId:f.id,enabled,region,expectedVersion:(await f.read()).version,requestId:randomUUID()});
 f.change=body=>f.admin('POST','/channels/'+ROOT+'/broadcast-bookings',body);
 return f;
}
const ownCatalog=async f=>makeCatalog(await f.directory.list(ROOT)).items.filter(v=>v.vendorId===f.id);

test('explicit off/on keeps remembered region, account and one identity while promo, entry and prepared rounds agree across restart',async t=>{
 const f=await setup(t),profileId=f.profile.id;
 const beforeNotices=await f.repository.listRecords(ROOT,'notification');
 const body=await f.body(false),replies=await Promise.all([f.change(body),f.change(body)]);
 assert.ok(replies.every(r=>r.status===200),replies.map(r=>r.body).join('\n'));
 assert.equal(replies.filter(r=>r.json().duplicate).length,1);
 assert.deepEqual(replies[0].json().vendors.find(v=>v.id===f.id).participation,{enabled:false,region:3});
 assert.equal((await f.directory.find(ROOT,f.id)).active,true);
 assert.equal((await f.directory.find(TARGET,f.id)).active,false);
 assert.deepEqual(await ownCatalog(f),[]);
 const promo=(await f.admin('GET','/promo-center?month=2026-10')).json();
 assert.equal(promo.vendors.some(v=>v.id===f.id),false);
 assert.ok((await f.view()).dates.every(d=>d.maxQuantityAvailable===0&&d.panelLimit===0));
 const meta=(await f.admin('GET','/operator-vendors')).json().participation;
 assert.deepEqual(meta.vendors.find(v=>v.id===f.id),{id:f.id,enabled:false,region:3});
 f.restart();assert.equal((await f.change(body)).json().duplicate,true);
 assert.equal((await f.prepare(DATE)).status,200);assert.equal((await f.directory.find(TARGET,f.id)).active,false);
 assert.equal((await f.change(await f.body(true))).status,200);
 assert.equal((await f.directory.find(TARGET,f.id)).active,true);assert.equal((await ownCatalog(f))[0].region,3);
 assert.equal((await f.directory.profileFor(TARGET,f.id)).id,profileId);
 assert.equal((await f.directory.read()).profiles.filter(p=>p.id===profileId).length,1);
 assert.deepEqual(await f.repository.listRecords(ROOT,'notification'),beforeNotices);
});

test('moving region suspends booked/submitted work without deleting it, and restores the same reservation and entry IDs',async t=>{
 const f=await setup(t),reserved=await f.book({type:'reserve',date:DATE,quantity:4});assert.equal(reserved.status,200,reserved.body);
 const reservation=reserved.json().reservations[0];
 assert.equal((await f.book({type:'save-entry',id:reservation.id,slot:0,entry:{weight:'8'},expectedVersion:0})).status,200);
 const source={id:'source-waiting',vendorId:f.id,name:'보관 출품',status:'waiting',attributes:{broadcastDate:DATE}};
 const target={id:'prepared-waiting',vendorId:f.id,name:'편성 출품',lotNumber:1,status:'waiting',attributes:{broadcastDate:DATE}};
 await f.repository.upsertRecord(ROOT,'item',source);await f.repository.upsertRecord(TARGET,'item',target);
 const oldRoot=await f.repository.listRecords(ROOT,'item'),oldTarget=await f.repository.listRecords(TARGET,'item');
 const oldEntry=(await f.view()).entryState.entries;
 const moved=await f.change(await f.body(true,4));assert.equal(moved.status,200,moved.body);
 assert.equal((await ownCatalog(f))[0].region,4);
 assert.equal((await f.directory.find(TARGET,f.id)).active,false);assert.equal((await f.directory.find(SOUTH,f.id)).active,true);
 const view=await f.view(),held=view.reservations.find(r=>r.id===reservation.id);
 assert.equal(view.pendingCount,0);
 assert.equal(held.status,'confirmed');assert.equal(held.participationBlocked,true);assert.equal(held.session.paused,true);
 assert.deepEqual(held.entryIds,reservation.entryIds);assert.deepEqual(view.entryState.entries,oldEntry);
 assert.equal((await f.book({type:'save-entry',id:reservation.id,slot:0,entry:{weight:'9'},expectedVersion:1})).status,403);
 assert.equal((await f.prepare(DATE)).status,200);
 assert.deepEqual(await f.repository.listRecords(ROOT,'item'),oldRoot);assert.deepEqual(await f.repository.listRecords(TARGET,'item'),oldTarget);
 assert.equal((await f.directory.find(TARGET,f.id)).active,false);
 const back=await f.change(await f.body(true,3));assert.equal(back.status,200,back.body);
 const restored=(await f.view()).reservations.find(r=>r.id===reservation.id);
 assert.equal(restored.participationBlocked,false);assert.deepEqual(restored.entryIds,reservation.entryIds);
 // The original IDs are available again. An operator-assigned lot still owns
 // this broadcast, so an unassigned draft must not create a duplicate.
 const locked=await f.book({type:'save-entry',id:reservation.id,slot:0,entry:{weight:'9'},expectedVersion:1});
 assert.equal(locked.status,409);assert.match(locked.body,/방송에 등록/);
 assert.deepEqual((await f.view()).entryState.entries,oldEntry);
 await f.repository.deleteRecord(ROOT,'item',source.id);
 await f.repository.deleteRecord(TARGET,'item',target.id);
 assert.equal((await f.book({type:'save-entry',id:reservation.id,slot:0,entry:{weight:'9'},expectedVersion:1})).status,200);
});

test('a prepared grand show follows region corrections without a new vendor, submission or duplicated side effect',async t=>{
 const f=await setup(t),date='2026-12-23',grand=ROOT+'-20261223';
 f.advance(55*86400000);
 f.owner=await f.login('01000000001');
 f.token=(await f.post(f.owner,'select',{id:f.id})).json().token;
 assert.equal((await f.change(await f.body(true,1))).status,200);
 assert.equal((await f.prepare(date)).status,200);
 const get=()=>f.repository.getRecord(grand,'vendor',f.id);
 const previous=await get();
 assert.equal(National.regionForVendor(previous),1);
 const reserved=await f.book({type:'reserve',date,quantity:1});
 assert.equal(reserved.status,200,reserved.body);
 const reservation=(await f.view()).reservations.find(r=>r.date===date);
 const saved=await f.book({type:'save-entry',id:reservation.id,slot:0,entry:{weight:'9',note:'가상 출품'}});
 assert.equal(saved.status,200,saved.body);
 const entries=(await f.view()).entryState.entries;
 const move=await f.body(true,0);
 const changed=await f.change(move);
 assert.equal(changed.status,200,changed.body);
 const updated=await get();
 assert.equal(updated.broadcastRegion,'서울·인천');
 assert.equal(National.regionForVendor(updated),0);
 assert.equal(updated.bookingRegion,0);
 assert.equal(updated.id,previous.id);
 assert.equal(updated.createdAt,previous.createdAt);
 assert.equal(updated.name,previous.name);
 assert.equal((await f.directory.profileFor(grand,f.id)).id,f.profile.id);
 assert.equal((await ownCatalog(f))[0].region,0);
 assert.deepEqual((await f.view()).entryState.entries,entries);
 assert.equal((await f.view()).reservations.find(r=>r.date===date).id,reservation.id);
 f.restart();
 assert.equal((await f.change(move)).json().duplicate,true);
 assert.deepEqual(await get(),updated);
 // An earlier release may have saved only the root. Re-applying the
 // correct selection must repair that stale copy before bidding starts.
 await f.repository.upsertRecord(grand,'vendor',previous);
 assert.equal((await f.change(await f.body(true,0))).status,200);
 assert.equal(National.regionForVendor(await get()),0);
 await f.repository.upsertRecord(grand,'broadcast',{id:'state',mode:'live'});
 const snapshot=await get();
 assert.equal((await f.change(await f.body(true,1))).status,200);
 assert.deepEqual(await get(),snapshot);
});

test('past, live, sold, shipping and archived channels are untouched while future prepared membership changes',async t=>{
 for(const kind of ['past','live','sold','shipment','archived']){
  const f=await setup(t);
  if(kind==='past')f.advance(5*86400000);
  if(kind==='live')await f.repository.upsertRecord(TARGET,'broadcast',{id:'state',mode:'live'});
  if(kind==='sold')await f.repository.upsertRecord(TARGET,'item',{id:'sold',vendorId:f.id,status:'sold',soldPrice:123000});
  if(kind==='shipment')await f.repository.upsertRecord(TARGET,'shipment',{id:'ship',vendorId:f.id,paymentStatus:'paid'});
  if(kind==='archived'){const c=await f.repository.getCatalog();await f.repository.saveCatalog(c.channels.map(c=>c.id===TARGET?{...c,status:'archived'}:c));}
  const rows=await Promise.all(['vendor','item','shipment','broadcast'].map(type=>f.repository.listRecords(TARGET,type)));
  const response=await f.change(await f.body(false));assert.equal(response.status,200,response.body);
  for(const [i,type]of ['vendor','item','shipment','broadcast'].entries())assert.deepEqual(await f.repository.listRecords(TARGET,type),rows[i],kind+' '+type);
  assert.deepEqual(await ownCatalog(f),[]);
 }
});

test('failed multi-row save rolls back settings, identity and assignments; retry/restart and stale rivals remain safe',async t=>{
 const f=await setup(t),body=await f.body(true,4),before=await f.directory.read();
 const old=await f.repository.getRecord(ROOT,'setting','national-broadcasts');
 f.repository.db.exec("CREATE TRIGGER reject_participation BEFORE INSERT ON platform_kv WHEN NEW.key LIKE '%national-cre-20261028::vendor::%' BEGIN SELECT RAISE(ABORT,'isolated failure'); END");
 assert.equal((await f.change(body)).status,500);
 assert.deepEqual(await f.directory.read(),before);assert.deepEqual(await f.repository.getRecord(ROOT,'setting','national-broadcasts'),old);
 assert.equal((await f.directory.find(TARGET,f.id)).active,true);assert.equal(await f.directory.find(SOUTH,f.id),null);
 f.repository.db.exec('DROP TRIGGER reject_participation');f.restart();
 const replies=await Promise.all([f.change(body),f.change({...body,enabled:false,requestId:randomUUID()})]);
 assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
 assert.equal((await f.change(body)).json().duplicate,true);assert.equal((await ownCatalog(f))[0].region,4);
 assert.equal((await f.directory.profileFor(SOUTH,f.id)).id,f.profile.id);
});

test('participation is operator-only, validates region, preserves explicit account stops and supports legacy excluded vendors',async t=>{
 const f=await setup(t),body=await f.body(false);
 assert.equal((await f.book(body)).status,403);
 for(const more of [{enabled:'false'},{enabled:true,region:null},{region:5},{vendorId:'missing'}])assert.equal((await f.change({...body,...more,requestId:randomUUID()})).status,422);
 const legacy=await f.admin('POST','/channels/'+ROOT+'/broadcast-bookings',{type:'region',vendorId:f.id,region:-1,expectedVersion:(await f.read()).version,requestId:randomUUID()});
 assert.equal(legacy.status,200,legacy.body);assert.equal((await f.read()).vendors.find(v=>v.id===f.id).participation.enabled,false);
 assert.equal((await f.change(await f.body(true,3))).status,200);
 await f.directory.attach(f.profile.id,SOUTH);
 const profile=await f.directory.profileFor(ROOT,f.id),m=profile.members.find(m=>m.channelId===SOUTH),v=await f.repository.getRecord(SOUTH,'vendor',m.vendorId);
 await f.repository.upsertRecord(SOUTH,'vendor',{...v,active:false});
 assert.equal((await f.change(await f.body(true,4))).status,409);
 assert.equal((await f.directory.find(ROOT,f.id)).nationalParticipation.region,3);
});

test('held waiting items remain in the ledger but cannot be selected, started or counted on public broadcast',async t=>{
 const f=await setup(t);
 await f.repository.upsertRecord(TARGET,'item',{id:'held',vendorId:f.id,name:'A01',lotNumber:1,status:'waiting',attributes:{broadcastDate:DATE}});
 const before=await f.repository.getRecord(TARGET,'item','held');
 const activate=await f.admin('POST','/national-rounds',{action:'activate',date:DATE,expectedActiveChannelId:await f.repository.getActiveChannel()});assert.equal(activate.status,200,activate.body);
 assert.equal((await f.change(await f.body(false))).status,200);
 const workspace=(await f.admin('GET','/channels/'+TARGET+'/workspace')).json();assert.equal(workspace.items.find(i=>i.id==='held').participationHold,true);
 const broadcast=await f.call(f.client(),'GET','/api/platform/channels/'+TARGET+'/broadcast');
 assert.equal(broadcast.status,200,broadcast.body);assert.equal(broadcast.json().itemProgress.total,0);assert.deepEqual(broadcast.json().items,[]);
 for(const [route,body]of [['broadcast-state',{activeItemId:'held'}],['auction-transition',{itemId:'held',status:'live'}],['auction-transition',{state:{activeItemId:'held'}}]]){
  const denied=await f.admin('PUT','/channels/'+TARGET+'/'+route,body);assert.equal(denied.status,409,denied.body);
 }
 assert.deepEqual(await f.repository.getRecord(TARGET,'item','held'),before);
 assert.equal((await f.change(await f.body(true))).status,200);
 const restored=(await f.call(f.client(),'GET','/api/platform/channels/'+TARGET+'/broadcast')).json();assert.equal(restored.itemProgress.total,1);
 assert.equal((await f.admin('PUT','/channels/'+TARGET+'/broadcast-state',{activeItemId:'held'})).status,200);
});

test('held submissions cannot bypass participation through individual/bulk approval or panel assignment',async t=>{
 const f=await setup(t),vendor=await f.directory.find(ROOT,f.id);
 await f.directory.update(ROOT,{...vendor,bankName:'가상은행',bankAccount:'000000',bankHolder:'가상업체'},vendor.directoryRevision);
 const reserved=await f.book({type:'reserve',date:DATE,quantity:4}),r=reserved.json().reservations[0];
 const submit=await f.book({type:'save-entry',id:r.id,slot:0,entry:{sex:'female',weight:'8',hatchDate:'2026-01-01'},expectedVersion:0,submit:true});assert.equal(submit.status,200,submit.body);
 const entry=submit.json().reservations[0].entries[0];
 assert.equal((await f.change(await f.body(false))).status,200);
 const common={vendorId:f.id,id:entry.id,expectedVersion:entry.version};
 const approve=()=>f.admin('POST','/channels/'+ROOT+'/entries/review',{...common,type:'approve',broadcastDate:DATE,lot:'A01',order:1,startPrice:0,requestId:randomUUID()});
 const denied=await approve();assert.equal(denied.status,409,denied.body);assert.match(denied.body,/참여/);
 const batch=await f.admin('POST','/channels/'+ROOT+'/entries/batch',{type:'approve-many',broadcastDate:DATE,part:'1부',entries:[common],requestId:randomUUID()});assert.equal(batch.status,409,batch.body);
 const panel=await f.admin('POST','/channels/'+ROOT+'/broadcast-bookings',{type:'panel-assignment',vendorId:f.id,date:DATE,quantity:100,expectedVersion:(await f.read()).version,requestId:randomUUID()});assert.equal(panel.status,409,panel.body);
 assert.deepEqual(await f.repository.listRecords(TARGET,'item'),[]);
 assert.equal((await f.view()).reservations[0].entries[0].status,'submitted');
 assert.equal((await f.change(await f.body(true))).status,200);const accepted=await approve();assert.equal(accepted.status,200,accepted.body);
});
