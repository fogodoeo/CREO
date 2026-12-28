'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {createFixture}=require('../tools/vendor-portal-preview.cjs'),{createVendorEntries}=require('../vendor-entries'),{REGIONS,regionAt,regionIndex,regionForVendor}=require('../national-broadcast');
async function fixture(t,name='서울 테스트',region='서울',days=9){
 const f=await createFixture();t.after(f.close);f.advance(days*86400000);
 const admin={'x-creo-admin':f.secret};
 let r=await f.call(f.client(),'PUT','/api/platform/channels/national-cre/national-cycle-config',{mode:'regional-cycle-v1'},admin);assert.equal(r.status,200,r.body);
 const client=await f.login('01000000001'),registered=await f.post(client,'register',{name,region,phone:'01000000001'}),vendorId=registered.json().id;
 const vendor=await f.repository.getRecord('national-cre','vendor',vendorId);await f.repository.upsertRecord('national-cre','vendor',{...vendor,bankName:'가상은행',bankAccount:'000000',bankHolder:'테스트'});
 const token=(await f.post(client,'select',{id:vendorId})).json().token;
 const get=()=>f.call(client,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({token,event:'national-cre'}));
 const command=(body)=>f.call(client,'POST','/api/platform/vendor-bookings',{requestId:randomUUID(),...body,token,event:'national-cre'});
 const view=(await get()).json();assert.equal(view.mode,'regional-cycle-v1');
 return {...f,admin,client,vendorId,token,get,command,view};
}
test('five-region rotation has a fixed first broadcast and covers month/year boundaries',()=>{
 assert.deepEqual(REGIONS,['서울·인천','경기','전라·충청','대구·경북','부산·울산·경남']);
 assert.equal(regionAt('2026-10-12'),null);assert.equal(regionAt('2026-10-14'),0);assert.equal(regionAt('2026-10-19'),1);assert.equal(regionAt('2026-10-26'),3);assert.equal(regionAt('2026-11-02'),0);assert.equal(regionAt('2026-02-30'),null);
 assert.equal(regionAt('2027-01-04'),0);assert.equal(regionAt('9999-12-29'),1);
});
const firstCycle=['2026-10-14','2026-10-19','2026-10-21','2026-10-26','2026-10-28'];
const novemberCycle=['2026-11-09','2026-11-11','2026-11-16','2026-11-18','2026-11-23'];
async function assignPanel(f,date,quantity=2){
 const route='/api/platform/channels/national-cre/broadcast-bookings';
 const expectedVersion=(await f.call(f.client,'GET',route,null,f.admin)).json().version;
 const result=await f.call(f.client,'POST',route,{type:'panel-assignment',date,vendorId:f.vendorId,quantity,requestId:randomUUID(),expectedVersion},f.admin);
 assert.equal(result.status,200,result.body);
}
test('ordinary participation never grants a panel slot, even for the matching region',async t=>{
 const f=await fixture(t),date=firstCycle[0];
 const find=async d=>(await f.get()).json().dates.find(row=>row.date===d);
 const add=d=>f.command({type:'save-panels',date:d,entries:[{entry:{id:randomUUID()},expectedVersion:0}]});
 assert.equal((await find(date)).panelLimit,0);
 assert.equal((await find(date)).panelAssigned,false);
 assert.equal((await f.command({type:'reserve',date,quantity:4})).status,200);
 assert.equal((await add(date)).status,403);
 await assignPanel(f,date,1);
 f.restart();
 assert.equal((await find(date)).panelAssigned,true);
 assert.equal((await find(date)).panelLimit,1);
 assert.equal((await add(firstCycle[1])).status,403);
 await assignPanel(f,date,0);
 assert.equal((await find(date)).panelAssigned,false);
 assert.equal((await add(date)).status,403);
 await assignPanel(f,date,1);
 assert.equal((await add(date)).status,200);
 const route='/api/platform/channels/national-cre/broadcast-bookings';
 const expectedVersion=(await f.call(f.client,'GET',route,null,f.admin)).json().version;
 const removal=await f.call(f.client,'POST',route,{type:'panel-assignment',date,vendorId:f.vendorId,quantity:0,requestId:randomUUID(),expectedVersion},f.admin);
 assert.equal(removal.status,409);
 assert.equal((await find(date)).panelLimit,1);
 assert.equal((await f.get()).json().entryState.entries.filter(e=>e.auctionKind==='event').length,1);
});
const season3Cycle=['2026-11-25','2026-11-30','2026-12-02','2026-12-07','2026-12-09'];
const season4Dates=['2027-01-04','2027-01-06','2027-01-11','2027-01-13','2027-01-18'],season5Start='2027-01-20';
const announcedDates=[...firstCycle,...novemberCycle,...season3Cycle,'2026-12-23',...season4Dates,season5Start];

const grandDate='2026-12-23';
async function grandFixture(t,region='경기'){
 const f=await fixture(t,'대자랑 '+region,region);
 f.advance(Date.parse('2026-12-18T12:00:00+09:00')-Date.parse(f.view.now));
 const client=await f.login('01000000001'),token=(await f.post(client,'select',{id:f.vendorId})).json().token;
 const get=async()=>(await f.call(client,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({token,event:'national-cre'}))).json();
 const command=body=>f.call(client,'POST','/api/platform/vendor-bookings',{requestId:randomUUID(),...body,token,event:'national-cre'});
 const route='/api/platform/channels/national-cre/broadcast-bookings';
 const review=async()=>(await f.call(client,'GET',route,null,f.admin)).json();
 const adminCommand=async body=>f.call(client,'POST',route,{requestId:randomUUID(),date:grandDate,expectedVersion:(await review()).version,...body},f.admin);
 return {...f,get,command,review,adminCommand};
}

test('the nationwide special accepts all five regions and vendors without a region, retaining exclusions',async t=>{
 const N=require('../national-broadcast'),Tasks=require('../public/vendor-task-state');
 const vendors=[...REGIONS,'',N.EXCLUDED_REGION].map((broadcastRegion,i)=>({id:'v'+i,broadcastRegion}));
 vendors.push({id:'inactive',active:false},{id:'deleted',deletedAt:'2026-12-12'},{id:'disabled',broadcastRegion:'경기'});
 const state={participation:{disabled:{enabled:false,region:1}}};
 assert.equal(N.regionAt(grandDate),null);
 assert.deepEqual(vendors.filter(v=>N.participatesOn(v,state,grandDate)).map(v=>v.id),['v0','v1','v2','v3','v4','v5']);
 assert.deepEqual(N.regionEntryPolicy(state,null,vendors,grandDate),{regionVendorCount:6,vendorEntryLimit:1});
 assert.equal(N.participatesOn(vendors[5],state,'2026-12-09'),false);
 for(const region of REGIONS){
  const f=await grandFixture(t,region),view=await f.get(),date=view.dates.find(d=>d.date===grandDate);
  assert.equal(date.regionName,'전국 크레 대자랑');assert.equal(date.vendorEntryLimit,1);
  assert.equal(date.maxQuantityAvailable,1);assert.equal(date.panelLimit,0);
  assert.equal(Tasks.broadcastNeedsAction(date,null,view.now),true);
  const card=Tasks.vendorBroadcasts(view).find(d=>d.date===grandDate);
  assert.equal(card.canStart,true);assert.equal(card.entryLimit,1);
  assert.equal((await f.command({type:'reserve',date:grandDate,quantity:1})).status,200);
 }
});

test('grand round preparation keeps the live channel, allows one submission after reload, rejects duplicates and extra panels',async t=>{
 const f=await grandFixture(t,'부산·울산·경남'),date=grandDate,root='national-cre',id='national-cre-20261223';
 const active=await f.repository.getActiveChannel(),notices=await f.repository.listRecords(root,'notification');
 const prepare=()=>f.call(f.client,'POST','/api/platform/national-rounds',{action:'prepare',date},f.admin);
 const opened=await prepare();assert.equal(opened.status,200,opened.body);
 assert.equal(await f.repository.getActiveChannel(),active);
 const channel=(await f.repository.getCatalog()).channels.find(c=>c.id===id);
 assert.equal(channel.status,'draft');assert.match(channel.name,/전국 크레 대자랑/);
 assert.equal(channel.broadcastDefaults.page3Title,'전국 크레 대자랑');
 assert.equal((await f.repository.getRecord(id,'broadcast','state')).notice,'전국 크레 대자랑');
 assert.equal((await f.repository.getRecord(id,'vendor',f.vendorId)).active,true);
 assert.deepEqual(await f.repository.listRecords(root,'notification'),notices);
 for(const type of ['panel-assignment','guest-assignment']){
  const response=await f.adminCommand({type,vendorId:f.vendorId,quantity:4});assert.equal(response.status,422,response.body);
 }
 assert.equal((await f.command({type:'save-panels',date,entries:[{entry:{id:randomUUID()}}]})).status,403);
 for(const quantity of [0,2,4])assert.equal((await f.command({type:'reserve',date,quantity})).status,422);
 const reserve={type:'reserve',date,quantity:1,requestId:randomUUID()};
 const race=await Promise.all([f.command(reserve),f.command(reserve)]);
 for(const r of race)assert.equal(r.status,200,r.body);
 assert.equal((await f.command({...reserve,requestId:randomUUID()})).status,409);
 const view=await f.get();assert.equal(view.reservations.length,1);
 const r=view.reservations[0];assert.equal(r.entryIds.length,1);assert.equal(r.registrationComplete,false);
 const item={sex:'unknown',weight:'6',hatchDate:'2026-05-01',auctionKind:'event'};
 const row={slot:0,expectedVersion:0,entry:item},batch={type:'save-entries',id:r.id,entries:[row],submit:true,requestId:randomUUID()};
 assert.equal((await f.command({...batch,entries:[row,{...row,slot:1}]})).status,422);
 assert.equal((await f.command({type:'save-entry',id:r.id,...row,slot:1})).status,403);
 const setPause=paused=>f.adminCommand({type:'session',settings:{maxQuantity:null,paused,responseHours:24}});
 assert.equal((await setPause(true)).status,200);
 assert.equal((await f.command(batch)).status,409);
 assert.equal((await f.command({type:'save-entry',id:r.id,...row})).status,409);
 assert.equal((await setPause(false)).status,200);
 const saved=await f.command(batch);assert.equal(saved.status,200,saved.body);
 f.restart();const retry=await f.command(batch);assert.equal(retry.status,200,retry.body);
 const reloaded=await f.get();assert.equal(reloaded.entryState.entries.length,1);
 assert.equal(reloaded.entryState.entries[0].auctionKind,'regular');
 assert.equal(reloaded.reservations[0].registrationComplete,true);
 assert.equal(reloaded.pendingCount,0);
 assert.equal(require('../public/vendor-task-state').vendorBroadcasts(reloaded).find(d=>d.date===date).complete,true);
 const session=(await f.review()).sessions.find(s=>s.date===date);
 assert.equal(session.confirmedQuantity,1);assert.equal(session.reservations[0].registrationComplete,true);
 assert.equal((await prepare()).status,200);assert.equal((await f.repository.listRecords(id,'vendor')).filter(v=>v.id===f.vendorId).length,1);
 f.advance(6*86400000);assert.equal((await f.command({...reserve,requestId:randomUUID()})).status,409);
});


test('national note limits return HTTP 400 for single, batch and panel entry paths without partial saves',async t=>{
 const f=await fixture(t),reserved=await f.command({type:'reserve',date:firstCycle[0],quantity:4});
 assert.equal(reserved.status,200,reserved.body);const r=reserved.json().reservations[0];
 await assignPanel(f,firstCycle[0]);
 const single=await f.command({type:'save-entry',id:r.id,slot:0,expectedVersion:0,entry:{note:'🦎'.repeat(41)}});
 assert.equal(single.status,400,single.body);assert.match(single.json().error,/40자/);
 const batch=await f.command({type:'save-entries',id:r.id,entries:[{slot:0,expectedVersion:0,entry:{note:'정상'}},{slot:1,expectedVersion:0,entry:{note:'일\n이\n삼\n사'}}]});
 assert.equal(batch.status,400,batch.body);assert.match(batch.json().error,/개체 2/);assert.equal((await f.get()).json().entryState.entries.length,0);
 const panel=await f.command({type:'save-panels',date:firstCycle[0],entries:[{entry:{id:randomUUID(),note:'가'.repeat(41)},expectedVersion:0}]});
 assert.equal(panel.status,400,panel.body);assert.equal((await f.get()).json().entryState.entries.length,0);
 const valid=await f.command({type:'save-entry',id:r.id,slot:0,expectedVersion:0,entry:{note:'🦎'.repeat(38)+'\n끝'}});assert.equal(valid.status,200,valid.body);
 assert.equal(valid.json().entryState.entries[0].note,'🦎'.repeat(38)+'\n끝');
});

test('operator guest assignment opens four regular slots for one date without changing region or sending a notice',async t=>{
 const f=await fixture(t,'경기 특별 참여','경기'),date=firstCycle[0],route='/api/platform/channels/national-cre/broadcast-bookings';
 const prepare=await f.call(f.client,'POST','/api/platform/national-rounds',{action:'prepare',date},f.admin);assert.equal(prepare.status,200,prepare.body);
 const read=async()=>(await f.call(f.client,'GET',route,null,f.admin)).json();
 const before=(await f.get()).json(),notices=await f.repository.listRecords('national-cre','notification');
 const body={type:'guest-assignment',date,vendorId:f.vendorId,quantity:4,expectedVersion:(await read()).version,requestId:randomUUID()};
 assert.equal((await f.command(body)).status,403);
 const replies=await Promise.all([1,2].map(()=>f.call(f.client,'POST',route,body,f.admin)));
 for(const r of replies)assert.equal(r.status,200,r.body);
 assert.equal(replies.filter(r=>r.json().duplicate).length,1);
 assert.equal((await f.call(f.client,'POST',route,{...body,requestId:randomUUID()},f.admin)).status,409);
 f.restart();assert.equal((await f.call(f.client,'POST',route,body,f.admin)).json().duplicate,true);
 let view=(await f.get()).json();assert.equal(view.vendor.region,'경기');
 const reservation=view.reservations.find(r=>r.date===date);
 assert.equal(view.reservations.length,1);assert.equal(reservation.guest,true);assert.equal(reservation.entryIds.length,4);assert.equal(new Set(reservation.entryIds).size,4);
 assert.equal(view.dates.find(d=>d.date===firstCycle[1]).maxQuantityAvailable,before.dates.find(d=>d.date===firstCycle[1]).maxQuantityAvailable);
 assert.equal(view.dates.find(d=>d.date===date).regionVendorCount,1);
 assert.ok(require('../public/vendor-task-state').vendorBroadcasts(view).some(d=>d.date===date&&d.reservation));
 const directory=require('../vendor-directory').createVendorDirectory(f.repository);
 assert.equal((await directory.profileFor('national-cre',f.vendorId)).id,(await directory.profileFor('national-cre-20261014',f.vendorId)).id);
 assert.equal((await directory.find('national-cre',f.vendorId)).broadcastRegion,'경기');
 assert.deepEqual(await f.repository.listRecords('national-cre','notification'),notices);
 const save={type:'save-entry',id:reservation.id,slot:0,entry:{weight:'5'},expectedVersion:0,requestId:randomUUID()};
 assert.equal((await f.command(save)).status,200);f.restart();view=(await f.get()).json();
 assert.equal(view.reservations[0].entries[0].auctionKind,'regular');assert.equal(view.reservations[0].entries[0].weight,'5');
 const duplicate=await f.call(f.client,'POST',route,{...body,expectedVersion:(await read()).version,requestId:randomUUID()},f.admin);assert.equal(duplicate.status,409);
});

test('guest assignment respects exclusions, capacity, pauses, stale writes, and date boundaries',async t=>{
 const f=await fixture(t,'경기 특별 참여','경기'),route='/api/platform/channels/national-cre/broadcast-bookings',date=firstCycle[0];
 const read=async()=>(await f.call(f.client,'GET',route,null,f.admin)).json();
 const assign=async more=>f.call(f.client,'POST',route,{type:'guest-assignment',date,vendorId:f.vendorId,quantity:4,expectedVersion:(await read()).version,requestId:randomUUID(),...more},f.admin);
 for(const more of [{date:'2026-10-15'},{date:'2026-11-02'},{date:'2026-09-23'},{vendorId:'missing'},{quantity:1},{quantity:100},{expectedVersion:-1}])assert.notEqual((await assign(more)).status,200);
 assert.equal((await assign({date:'2026-10-28'})).status,200);
 const setting=async settings=>f.call(f.client,'POST',route,{type:'session',date,settings:{maxQuantity:null,responseHours:24,...settings},expectedVersion:(await read()).version,requestId:randomUUID()},f.admin);
 assert.equal((await setting({paused:true})).status,200);assert.equal((await assign({})).status,409);
 assert.equal((await setting({paused:false,maxQuantity:4})).status,200);
 assert.equal((await assign({})).status,200);
 const client=await f.login('01000000002'),v=(await f.post(client,'register',{name:'두 번째 특별 참여',region:'경기',phone:'01000000002'})).json();
 assert.equal((await assign({vendorId:v.id})).status,409);
 const vendor=await f.repository.getRecord('national-cre','vendor',v.id);
 await f.repository.upsertRecord('national-cre','vendor',{...vendor,active:false});
 assert.equal((await assign({vendorId:v.id})).status,422);
});

test('guest assignment storage conflict leaves no reservation or partial round membership',async t=>{
 const f=await fixture(t,'경기 특별 참여','경기'),date=firstCycle[0],route='/api/platform/channels/national-cre/broadcast-bookings';
 assert.equal((await f.call(f.client,'POST','/api/platform/national-rounds',{action:'prepare',date},f.admin)).status,200);
 const directory=require('../vendor-directory').createVendorDirectory(f.repository),before=await directory.read();
 const state=(await f.call(f.client,'GET',route,null,f.admin)).json();
 const cas=f.repository.compareAndSwapRows.bind(f.repository);f.repository.compareAndSwapRows=async()=>false;
 const result=await f.call(f.client,'POST',route,{type:'guest-assignment',date,vendorId:f.vendorId,quantity:4,expectedVersion:state.version,requestId:randomUUID()},f.admin);
 assert.equal(result.status,409);f.repository.compareAndSwapRows=cas;f.restart();
 assert.deepEqual(await directory.read(),before);assert.equal((await f.get()).json().reservations.length,0);
 assert.equal(await directory.profileFor('national-cre-20261014',f.vendorId),null);
});

test('season 3 restarts in Seoul on November 25 without changing earlier seasons',()=>{
 assert.deepEqual(firstCycle.map(regionAt),[0,1,2,3,4]);
 assert.deepEqual(novemberCycle.map(regionAt),[0,1,2,3,4]);
 assert.deepEqual(season3Cycle.map(regionAt),[0,1,2,3,4]);
 assert.equal(regionAt('2026-12-14'),0);
});
test('season 4 and the season 5 premiere open only the announced regional dates, skips RTB and isolates the gala and later weeks',async t=>{
 const National=require('../national-broadcast'),Tasks=require('../public/vendor-task-state'),Rounds=require('../operation-rounds');
 assert.deepEqual(season4Dates.map(National.sessionName),REGIONS);
 assert.deepEqual([season5Start,'2027-01-25','2027-01-27','2027-02-01','2027-02-03'].map(regionAt),[0,1,2,3,4]);
 assert.equal(National.seasonForDate('2027-01-19'),null);
 assert.equal(regionAt('2027-01-05'),null);
 assert.equal(National.entryCountFor(grandDate),1);
 const january=[...season4Dates,season5Start];
 for(const [index,date] of january.entries()){
  const i=index%5,region=i===0?'인천':REGIONS[i],season=index===5?5:4;
  const f=await fixture(t,'시즌'+season+' '+region,region),id='national-cre-'+date.replaceAll('-','');
  f.advance(Date.parse(season4Dates[i]+'T00:00:00+09:00')-8*86400000-Date.parse(f.view.now));
  let client=await f.login('01000000001'),token=(await f.post(client,'select',{id:f.vendorId})).json().token;
  const get=async()=>(await f.call(client,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({token,event:'national-cre'}))).json();
  const reserve=(day,requestId=randomUUID())=>f.call(client,'POST','/api/platform/vendor-bookings',{type:'reserve',date:day,quantity:4,requestId,token,event:'national-cre'});
  const view=await get(),future=view.dates.filter(d=>d.date>grandDate);
  const mine=[season4Dates[i]];
  assert.deepEqual(future.map(d=>d.date),january);
  assert.deepEqual(future.filter(d=>d.maxQuantityAvailable===4).map(d=>d.date),mine);
  assert.deepEqual(Tasks.vendorBroadcasts(view).filter(d=>!d.past).map(d=>d.date),mine);
  for(const blocked of [season4Dates[(i+1)%5],'2027-01-05','2027-01-19','2027-01-25'])assert.equal((await reserve(blocked)).status,409);
  const before=await f.repository.getActiveChannel(),prepare=()=>f.call(client,'POST','/api/platform/national-rounds',{action:'prepare',date},f.admin);
  assert.equal((await prepare()).status,200);
  if(date===season5Start){
   assert.equal((await reserve(date)).status,409);
   f.advance(Date.parse('2027-01-11T23:59:59.999+09:00')-Date.parse(view.now));
   const renewed=await f.login('01000000001'),key=(await f.post(renewed,'select',{id:f.vendorId})).json().token;
   token=key;client=renewed;
   const waiting=await get();
   assert.equal(waiting.dates.find(d=>d.date===date).opensOn,'2027-01-12');
   assert.deepEqual(Tasks.vendorBroadcasts(waiting).filter(d=>!d.past),[]);
   assert.equal((await reserve(date)).status,409);
   f.advance(1);f.restart();
   assert.deepEqual(Tasks.vendorBroadcasts(await get()).filter(d=>!d.past).map(d=>d.date),[season5Start]);
  }
  const requestId=randomUUID();
  const first=await reserve(date,requestId);assert.equal(first.status,200,first.body);
  f.restart();
  assert.equal((await reserve(date,requestId)).json().duplicate,true);
  const saved=(await get()).reservations.filter(r=>r.date===date);
  assert.equal(saved.length,1);assert.equal(saved[0].entryIds.length,4);
  assert.equal((await prepare()).status,200);
  assert.equal(await f.repository.getActiveChannel(),before);
  const channels=(await f.repository.getCatalog()).channels.filter(c=>c.id===id);
  assert.equal(channels.length,1);const [channel]=channels;
  assert.equal(channel.status,'draft');
  assert.equal(channel.name,`전국크레자랑 시즌${season} · ${date.slice(5).replace('-','/')} ${REGIONS[i]}`);
  assert.equal(Rounds.displayName(channel,date),`${date.replaceAll('-','.')} 시즌${season} ${REGIONS[i]}편`);
  const onAir=await f.repository.getRecord(id,'broadcast','state');
  assert.equal(onAir.mode,'standby');assert.equal(onAir.notice,`전국크레자랑 시즌${season} · ${REGIONS[i]} 편`);
  assert.equal((await f.repository.getRecord(id,'vendor',f.vendorId)).name,'시즌'+season+' '+region);
 }
});
test('preparing a future regional round publishes that date alone, including panel slots and later participation',async t=>{
 const f=await fixture(t,'전라 테스트','전라·충청',117),date='2027-01-27',child='national-cre-20270127',route='/api/platform/channels/national-cre/broadcast-bookings';
 f.advance(Date.parse("2027-01-18T23:59:59.999+09:00")-Date.parse(f.view.now));
 const prepare=()=>f.call(f.client,'POST','/api/platform/national-rounds',{action:'prepare',date},f.admin);
 const admin=async()=>(await f.call(f.client,'GET',route,null,f.admin)).json();
 const reserve=(requestId=randomUUID())=>f.command({type:'reserve',date,quantity:4,requestId});
 const active=await f.repository.getActiveChannel();
 assert.equal(f.view.dates.some(r=>r.date===date),false);
 assert.equal((await reserve()).status,409);
 assert.deepEqual(['2027-01-11','2027-01-13','2027-01-18'].map(regionAt),[2,3,4]);
 for(const response of await Promise.all([prepare(),prepare()]))assert.equal(response.status,200,response.body);
 f.restart();
 const dates=(await f.get()).json().dates;
 assert.equal(dates.some(d=>d.date==='2027-02-01'),false);
 assert.equal(dates.filter(d=>d.date===date).length,1);
 assert.equal(dates.find(d=>d.date===date).maxQuantityAvailable,0);
 assert.equal(dates.find(d=>d.date===date).opensOn,'2027-01-19');
 assert.equal((await reserve()).status,409);
 assert.equal(dates.find(d=>d.date===date).previewChannelId,child);
 assert.equal((await admin()).sessions.filter(d=>d.date===date).length,1);
 assert.equal(await f.repository.getActiveChannel(),active);
 const other=await f.login('01000000002');
 const id=(await f.post(other,'register',{name:'경기 테스트 패널',region:'경기',phone:'01000000002'})).json().id;
 const assigned=await f.call(f.client,'POST',route,{type:'panel-assignment',date,vendorId:id,quantity:1,expectedVersion:(await admin()).version,requestId:randomUUID()},f.admin);
 assert.equal(assigned.status,200,assigned.body);
 assert.ok(await f.repository.getRecord(child,'vendor',id));
 const otherToken=(await f.post(other,'select',{id})).json().token;
 const panel=body=>f.call(other,'POST','/api/platform/vendor-bookings',{requestId:randomUUID(),date,token:otherToken,event:'national-cre',...body});
 assert.equal((await panel({type:'reserve',quantity:4})).status,409);
 const tooSoon=await panel({type:'save-panels',entries:[{entry:{id:randomUUID()},expectedVersion:0}]});
 assert.equal(tooSoon.status,409);
 f.advance(1);f.restart();
 assert.equal((await f.get()).json().dates.find(d=>d.date===date).maxQuantityAvailable,4);
 const panelSave=await panel({type:'save-panels',entries:[{entry:{id:randomUUID()},expectedVersion:0}]});
 assert.equal(panelSave.status,200,panelSave.body);
 const panelCard=async()=>{
  const view=(await f.call(other,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({token:otherToken,event:'national-cre'}))).json();
  return require('../public/vendor-task-state').vendorBroadcasts(view).find(d=>d.date===date);
 };
 const task=await panelCard();
 assert.equal(task.panelOnly,true);
 assert.equal(task.canStart,true);
 assert.equal(task.hasDraft,true);
 assert.equal(task.entryLimit,1);
 const requestId=randomUUID();
 assert.equal((await reserve(requestId)).status,200);
 const calendar=await f.repository.getCatalog();
 await f.repository.saveCatalog(calendar.channels.map(c=>c.id===child?{...c,status:'paused'}:c),calendar.version);
 f.restart();
 const paused=(await f.get()).json(),r=paused.reservations.find(r=>r.date===date);
 assert.equal(r.session.paused,true);
 assert.equal((await panelCard()).canStart,false);
 assert.equal((await reserve(requestId)).json().duplicate,true);
 assert.equal((await f.command({type:'save-entry',id:r.id,slot:0,expectedVersion:0,entry:{}})).status,409);
 assert.notEqual((await panel({type:'save-panels',entries:[{entry:{id:randomUUID()},expectedVersion:0}]})).status,200);
});

test('regional cards, normal slots and panels use midnight in Korea, including an open form across midnight',async t=>{
 const f=await fixture(t),tasks=require('../public/vendor-task-state'),date='2027-01-04';
 f.advance(Date.parse('2027-01-04T23:59:59.999+09:00')-Date.parse(f.view.now));
 await assignPanel(f,date);
 const c=await f.login('01000000001'),token=(await f.post(c,'select',{id:f.vendorId})).json().token;
 const get=async()=>(await f.call(c,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({token,event:'national-cre'}))).json();
 const command=body=>f.call(c,'POST','/api/platform/vendor-bookings',{requestId:randomUUID(),...body,token,event:'national-cre'});
 const view=await get(),d=view.dates.find(d=>d.date===date);
 assert.equal(tasks.broadcastNeedsAction(d,null,view.now),true);
 assert.equal(view.dates.find(b=>b.date===season5Start).opensOn,'2027-01-12');
 const answer=await command({type:'reserve',date,quantity:4});
 assert.equal(answer.status,200,answer.body);
 const r=answer.json().reservations.find(r=>r.date===date);
 assert.equal(answer.json().pendingCount,1);
 const entry={sex:'male',weight:'20',hatchDate:'2026-10-01'};
 const save={type:'save-entries',id:r.id,submit:true,entries:[{slot:0,expectedVersion:0,entry}]};
 assert.equal((await command(save)).status,200);
 const edit={...save,requestId:randomUUID(),entries:[{slot:0,expectedVersion:1,replaceSubmitted:true,entry:{...entry,weight:'23'}}]};
 assert.equal((await command(edit)).status,200);
 const panel={type:'save-panels',date,requestId:randomUUID(),submit:true,entries:[{expectedVersion:0,entry:{...entry,id:randomUUID()}}]};
 assert.equal((await command(panel)).status,200);
 f.advance(1);f.restart();
 const after=await get();
 assert.equal(after.pendingCount,0);
 assert.equal(tasks.broadcastNeedsAction(d,r,after.now),false);
 assert.equal(tasks.vendorBroadcasts(after).find(b=>b.date===date).past,true);
 assert.deepEqual(tasks.vendorBroadcasts(after).filter(b=>!b.past).map(b=>b.date),[]);
 for(const accepted of [edit,panel])assert.equal((await command(accepted)).json().duplicate,true);
 for(const change of [{...edit,requestId:randomUUID(),entries:[{...edit.entries[0],expectedVersion:2}]},
  {type:'save-entry',id:r.id,slot:1,expectedVersion:0,entry},
  {type:'save-panels',date,entries:[{expectedVersion:0,entry:{id:randomUUID()}}]}]){
  const reply=await command(change);assert.equal(reply.status,409,reply.body);
 }
 assert.equal((await get()).reservations.find(x=>x.id===r.id).entries[0].weight,'23');
});

test('a manually closed regional session blocks normal changes as well as panel changes',async t=>{
 const f=await fixture(t),date=firstCycle[0],route='/api/platform/channels/national-cre/broadcast-bookings';
 await assignPanel(f,date);
 const reserve=async()=>(await f.command({type:'reserve',date,quantity:4}));
 await f.repository.upsertRecord('national-cre','setting',{id:'entry-policy',open:false,revision:2});
 assert.equal((await reserve()).status,409);
 assert.equal((await f.get()).json().dates.find(d=>d.date===date).maxQuantityAvailable,0);
 await f.repository.upsertRecord('national-cre','setting',{id:'entry-policy',open:true,revision:3});
 const reserved=(await reserve()).json(),id=reserved.reservations[0].id;
 const post=await f.call(f.client,'POST',route,{date,type:'session',settings:{maxQuantity:null,paused:true,responseHours:24},expectedVersion:reserved.version,requestId:randomUUID()},f.admin);
 assert.equal(post.status,200,post.body);
 for(const update of [{type:'save-entry',id,slot:0,entry:{},expectedVersion:0},
  {type:'save-entries',id,entries:[{slot:0,entry:{},expectedVersion:0}]},
  {type:'save-panels',date,entries:[{entry:{id:randomUUID()},expectedVersion:0}]}]){
  const reply=await f.command(update);assert.equal(reply.status,409,reply.body);
 }
 assert.equal((await f.get()).json().entryState.entries.length,0);
});

test('national region directory retains inactive vendor with explicit status',async t=>{
 const f=await fixture(t);
 const vendor=await f.repository.getRecord('national-cre','vendor',f.vendorId);
 await f.repository.upsertRecord('national-cre','vendor',{...vendor,active:false});
 const result=await f.call(f.client,'GET','/api/platform/channels/national-cre/broadcast-bookings',null,f.admin);
 assert.equal(result.status,200,result.body);
 const listed=result.json().vendors.find(v=>v.id===f.vendorId);
 assert.equal(listed.active,false);assert.equal(listed.region,0);
});

test('announced regional broadcasts open immediately, including more than two weeks ahead',async t=>{
 assert.deepEqual(novemberCycle.map(regionAt),[0,1,2,3,4]);
 for(const [index,region] of REGIONS.entries()){
  const f=await fixture(t,'11월 신청 테스트',region),date=novemberCycle[index];
  assert.ok(Date.parse(date+'T00:00:00+09:00')-Date.parse(f.view.now)>14*86400000);
  const {get,command}=f,view=(await get()).json();
  assert.deepEqual(view.dates.map(d=>d.date),announcedDates);
  assert.equal(view.dates.find(d=>d.date===date).maxQuantityAvailable,4);
  const wrong=novemberCycle[(index+4)%5];
  assert.equal((await command({type:'reserve',date:wrong,quantity:4})).status,409);
  const body={type:'reserve',date,quantity:4,requestId:randomUUID()};
  const results=await Promise.all([command(body),command(body)]);
  for(const r of results)assert.equal(r.status,200,r.body);
  f.restart();assert.equal((await command(body)).json().duplicate,true);
  const saved=(await get()).json().reservations.filter(r=>r.date===date);
  assert.equal(saved.length,1);assert.equal(saved[0].region,index);assert.equal(saved[0].entryIds.length,4);
  const prepared=await f.call(f.client,'POST','/api/platform/national-rounds',{action:'prepare',date},f.admin);
  assert.equal(prepared.status,200,prepared.body);
  const channel=(await f.repository.getCatalog()).channels.find(c=>c.id==='national-cre-'+date.replaceAll('-',''));
  assert.equal(channel.name,`전국크레자랑 · ${date.slice(5).replace('-','/')} ${region}`);
 }
});

test('a dated panel assignment preserves ordinary participation and enforces one separate entry across retries and restart',async t=>{
 const f=await fixture(t),date=firstCycle[3],route='/api/platform/channels/national-cre/broadcast-bookings';
 const r=(await f.command({type:'reserve',date:firstCycle[0],quantity:4})).json().reservations[0];
 const catalog=await f.repository.getCatalog(),root=catalog.channels.find(c=>c.id==='national-cre'),childId='national-cre-20261026';
 await f.repository.saveCatalog([...catalog.channels,{...root,id:childId,name:'격리 대구 경북편',nationalRound:{parentId:root.id,date,regionName:'대구·경북'}}]);f.restart();
 const read=async()=>(await f.call(f.client,'GET',route,null,f.admin)).json();
 const body={type:'panel-assignment',date,vendorId:f.vendorId,quantity:1,expectedVersion:(await read()).version,requestId:randomUUID()};
 assert.equal((await f.command(body)).status,403);
 const results=await Promise.all([1,2].map(()=>f.call(f.client,'POST',route,body,f.admin)));
 for(const res of results)assert.equal(res.status,200,res.body);
 assert.equal(results.filter(res=>res.json().duplicate).length,1);
 assert.equal((await f.call(f.client,'POST',route,{...body,requestId:randomUUID()},f.admin)).status,409);
 f.restart();let view=(await f.get()).json();
 assert.equal(view.vendor.region,'서울·인천');assert.equal(view.dates.find(d=>d.date===date).panelLimit,1);
 assert.equal(view.dates.find(d=>d.date===date).maxQuantityAvailable,0);
 assert.equal(view.reservations[0].entryIds.length,4);
 assert.equal((await f.repository.getRecord(childId,'vendor',f.vendorId)).broadcastRegion,'서울·인천');
 assert.ok(require('../public/vendor-task-state').vendorBroadcasts(view).some(d=>d.date===date));
 const create=id=>({type:'save-panels',date,entries:[{entry:{id},expectedVersion:0}],requestId:randomUUID()});
 const competing=await Promise.all([f.command(create(randomUUID())),f.command(create(randomUUID()))]);
 assert.deepEqual(competing.map(r=>r.status).sort(),[200,409]);
 view=(await f.get()).json();const panel=view.entryState.entries.find(e=>e.broadcastDate===date);
 assert.equal(panel.auctionKind,'event');assert.equal(panel.status,'draft');
 assert.equal((await f.command({type:'save-entry',id:r.id,slot:0,entry:{weight:'3',auctionKind:'event'},expectedVersion:0})).status,200);
 assert.equal((await f.get()).json().reservations[0].entries[0].auctionKind,'regular');
 const denied=await f.call(f.client,'POST',route,{...body,quantity:0,expectedVersion:(await read()).version,requestId:randomUUID()},f.admin);assert.equal(denied.status,409);
 const edit={type:'save-panels',date,entries:[{entry:{id:panel.id,weight:'5'},expectedVersion:1}],requestId:randomUUID()};
 assert.equal((await f.command(edit)).status,200);f.restart();assert.equal((await f.command(edit)).json().duplicate,true);
 const otherDate=await f.command({...create(randomUUID()),date:firstCycle[4]});assert.equal(otherDate.status,403);
 f.advance(25*86400000);assert.equal((await f.command({...edit,requestId:randomUUID(),entries:[{entry:{id:panel.id,weight:'8'},expectedVersion:2}]})).status,409);
});

test('panel assignment storage failure leaves assignment unchanged',async t=>{
 const f=await fixture(t),route='/api/platform/channels/national-cre/broadcast-bookings',before=(await f.call(f.client,'GET',route,null,f.admin)).json();
 const cas=f.repository.compareAndSwapRows.bind(f.repository);f.repository.compareAndSwapRows=async()=>false;
 const res=await f.call(f.client,'POST',route,{type:'panel-assignment',date:firstCycle[3],vendorId:f.vendorId,quantity:1,expectedVersion:before.version,requestId:randomUUID()},f.admin);
 assert.equal(res.status,409);f.repository.compareAndSwapRows=cas;
 const after=(await f.call(f.client,'GET',route,null,f.admin)).json();assert.deepEqual(after.panels,before.panels);assert.equal(after.version,before.version);
});

test('panels are separate from four ordinary slots and retain fee exemption through approval, sale and renumber',async t=>{
 const f=await fixture(t),r=(await f.command({type:'reserve',date:firstCycle[0],quantity:4})).json().reservations[0];
 await assignPanel(f,firstCycle[0]);
 const ordinary=await f.command({type:'save-entry',id:r.id,slot:0,submit:true,expectedVersion:0,entry:{auctionKind:'event',sex:'unknown',weight:'3',hatchDate:'2026-09-01'}});
 assert.equal(ordinary.status,200,ordinary.body);assert.equal(ordinary.json().reservations[0].entries[0].auctionKind,'regular');
 const id=randomUUID(),body={type:'save-panels',date:firstCycle[0],submit:true,entries:[{entry:{id,sex:'female',weight:'30',hatchDate:'2025-09-01'},parents:{sire:{name:'패널 부개체'}},expectedVersion:0}],requestId:randomUUID()};
 const results=await Promise.all([f.command(body),f.command(body)]);for(const res of results)assert.equal(res.status,200,res.body);
 assert.equal(results.filter(res=>res.json().duplicate).length,1);
 const view=(await f.get()).json(),e=view.entryState.entries.find(e=>e.id===id);
 assert.equal(e.auctionKind,'event');assert.equal(e.submission.auctionKind,'event');assert.equal(view.reservations[0].entryIds.length,4);assert.equal(view.reservations[0].completed,1);
 const policy={enabled:true,entryFee:10000,ratePercent:10};
 const catalog=await f.repository.getCatalog();await f.repository.saveCatalog(catalog.channels.map(c=>c.id==='national-cre'?{...c,vendorSettlement:policy}:c));
 const review=await f.call(f.client,'POST','/api/platform/channels/national-cre/entries/review',{type:'approve',requestId:randomUUID(),vendorId:f.vendorId,id,expectedVersion:e.version,lot:'A05',order:5,startPrice:0},f.admin);assert.equal(review.status,200,review.body);
 const item=(await f.repository.listRecords('national-cre','item'))[0];assert.equal(item.attributes.auctionKind,'event');assert.equal(item.attributes.parents[0].name,'패널 부개체');
 const settlement=require('../auction-settlement');for(const status of ['waiting','live','sold','passed']){
  const fees=settlement.summarize([{...item,status,soldPrice:1000000}],[],[{id:f.vendorId}],{vendorSettlement:policy})[0];assert.equal(fees.feeAmount,0);assert.equal(fees.entryFeeAmount,0);assert.equal(fees.commissionAmount,0);
 }
 const fees=settlement.summarize([{...item,attributes:{...item.attributes,auctionKind:'regular'},status:'sold',soldPrice:1000000}],[],[{id:f.vendorId}],{vendorSettlement:policy})[0];assert.equal(fees.feeAmount,110000);
 const mixed=settlement.summarize([{...item,status:'sold',soldPrice:1000000},{...item,id:'ordinary-item',attributes:{...item.attributes,auctionKind:'regular'},status:'sold',soldPrice:1000000}],[],[{id:f.vendorId}],{vendorSettlement:policy})[0];
 assert.equal(mixed.entryFeeAmount,10000);assert.equal(mixed.commissionAmount,100000);assert.equal(mixed.feeAmount,110000);
 const approved=(await f.get()).json().entryState.entries.find(e=>e.id===id);
 const renumber=await f.call(f.client,'POST','/api/platform/channels/national-cre/entries/review',{type:'renumber',requestId:randomUUID(),vendorId:f.vendorId,id,expectedVersion:approved.version,expectedUpdatedAt:item.updatedAt,lot:'B01',order:10,startPrice:0},f.admin);assert.equal(renumber.status,200,renumber.body);
 assert.equal((await f.repository.listRecords('national-cre','item'))[0].attributes.auctionKind,'event');
 assert.equal((await f.get()).json().entryState.auctionItems[0].auctionKind,'event');
 assert.equal((await f.command({type:'delete-panel',date:firstCycle[0],entryId:id,expectedVersion:approved.version+1})).status,409);
 f.advance(13*86400000);f.restart();const replay=await f.command(body);assert.equal(replay.status,200,replay.body);assert.equal(replay.json().duplicate,true);
 assert.equal((await f.command({...body,requestId:randomUUID()})).status,409);
});

test('panel batch rejects foreign dates, ordinary IDs, malformed rows and stale writes; failure is atomic',async t=>{
 const f=await fixture(t),r=(await f.command({type:'reserve',date:firstCycle[0],quantity:4})).json().reservations[0];
 await assignPanel(f,firstCycle[0]);
 await f.command({type:'save-entry',id:r.id,slot:0,expectedVersion:0,entry:{weight:'3'}});
 const id=randomUUID(),body={type:'save-panels',date:firstCycle[0],entries:[{entry:{id,weight:'12'},expectedVersion:0}]};
 assert.equal((await f.command({...body,date:firstCycle[1]})).status,403);
 assert.equal((await f.command({...body,entries:[null]})).status,422);
 assert.equal((await f.command({...body,entries:[{entry:{id:r.entryIds[0]},expectedVersion:1}]})).status,403);
 const before=(await f.get()).json().entryState.entries;
 const bad=await f.command({...body,submit:true,entries:[{entry:{id,sex:'male',weight:'12',hatchDate:'2025-01-01'},expectedVersion:0},{entry:{id:randomUUID(),weight:'2'},expectedVersion:0}]});assert.equal(bad.status,422);assert.deepEqual((await f.get()).json().entryState.entries,before);
 const persist=f.repository.upsertRows.bind(f.repository);f.repository.upsertRows=async rows=>{if(rows.some(r=>r.key.startsWith('vendor_entries_v1::')))throw Error('isolated persistence failure');return persist(rows)};
 assert.equal((await f.command(body)).status,500);f.repository.upsertRows=persist;assert.deepEqual((await f.get()).json().entryState.entries,before);
 assert.equal((await f.command(body)).status,200);
 const edits=await Promise.all(['13','14'].map(weight=>f.command({...body,entries:[{entry:{id,weight},expectedVersion:1}]})));assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);
 const latest=(await f.get()).json().entryState.entries.find(e=>e.id===id);assert.equal(latest.version,2);assert.equal(latest.auctionKind,'event');
 assert.equal((await f.command({type:'delete-panel',date:firstCycle[0],entryId:r.entryIds[0],expectedVersion:1})).status,403);
 const deletion={type:'delete-panel',date:firstCycle[0],entryId:id,expectedVersion:2,requestId:randomUUID()};
 const removed=await f.command(deletion);assert.equal(removed.status,200,removed.body);f.restart();assert.equal((await f.command(deletion)).json().duplicate,true);
 assert.equal((await f.command({...body,entries:[{entry:{id},expectedVersion:3}]})).status,409);
 assert.equal((await f.get()).json().reservations[0].entries[0].weight,'3');
});

test('panel approvals never complete ordinary registration tasks',()=>{
 const task=require('../public/vendor-task-state'),date={date:firstCycle[0],regionName:'서울·인천',maxQuantityAvailable:4};
 const base={now:'2026-10-02T00:00:00.000Z',dates:[date],vendor:{region:'서울·인천'},reservations:[],entryState:{parents:[],auctionItems:Array.from({length:4},(_,i)=>({id:String(i),date:date.date,auctionKind:'event'}))}};
 const view=task.vendorBroadcasts(base)[0];assert.equal(view.assigned,false);assert.equal(view.complete,false);assert.equal(view.canStart,true);
});

test('mixed bulk approval keeps ordinary A numbers and assigns consecutive E numbers only to panel entries',async t=>{
 const f=await fixture(t),date=firstCycle[0],r=(await f.command({type:'reserve',date,quantity:4})).json().reservations[0],facts={sex:'unknown',weight:'3',hatchDate:'2026-09-01'};
 await assignPanel(f,date);
 assert.equal((await f.command({type:'save-entry',id:r.id,slot:0,submit:true,expectedVersion:0,entry:facts})).status,200);
 const ids=[randomUUID(),randomUUID()];assert.equal((await f.command({type:'save-panels',date,submit:true,entries:ids.map(id=>({entry:{id,...facts},expectedVersion:0}))})).status,200);
 const entries=(await f.get()).json().entryState.entries;
 const body={type:'approve-many',part:'1부',requestId:randomUUID(),entries:entries.map(e=>({id:e.id,vendorId:f.vendorId,expectedVersion:e.version}))};
 const result=await f.call(f.client,'POST','/api/platform/channels/national-cre/entries/batch',body,f.admin);assert.equal(result.status,200,result.body);
 const items=await f.repository.listRecords('national-cre','item');
 assert.deepEqual(items.filter(i=>i.attributes.auctionKind==='event').map(i=>i.attributes.displayNumber).sort(),['E01','E02']);
 assert.equal(items.find(i=>i.attributes.auctionKind!=='event').attributes.displayNumber,'A01');
 f.restart();assert.equal((await f.call(f.client,'POST','/api/platform/channels/national-cre/entries/batch',body,f.admin)).status,200);assert.equal((await f.repository.listRecords('national-cre','item')).length,3);
});
test('past broadcast entries are read-only while committed single and batch retries survive the date boundary and restart',async t=>{
 const f=await fixture(t),r=(await f.command({type:'reserve',date:'2026-10-14',quantity:4})).json().reservations[0];
 const single={type:'save-entry',id:r.id,slot:0,expectedVersion:0,entry:{weight:'3'},requestId:randomUUID()},batch={type:'save-entries',id:r.id,entries:[{slot:1,expectedVersion:0,entry:{weight:'4'}}],requestId:randomUUID()};
 assert.equal((await f.command(single)).status,200);assert.equal((await f.command(batch)).status,200);
 const before=(await f.get()).json().entryState.entries;
 f.advance(13*86400000);f.restart();
 for(const body of [single,batch]){const retry=await f.command(body);assert.equal(retry.status,200,retry.body);assert.equal(retry.json().duplicate,true);assert.equal((await f.command({...body,requestId:randomUUID()})).status,409);}
 assert.equal((await f.command({type:'reopen-entry',id:r.id,slot:0,expectedVersion:1})).status,409);
 assert.deepEqual((await f.get()).json().entryState.entries,before);
});
test('announced dates include both cycles, and each region can still reserve its first broadcast',async t=>{
 for(const [index,region] of REGIONS.entries()){
  const f=await fixture(t,'첫 순회 테스트',region);f.advance(12*86400000);
  const view=(await f.get()).json();
  assert.deepEqual(view.dates.map(d=>d.date),announcedDates);
  assert.deepEqual(view.dates.map(d=>d.regionName),[...REGIONS,...REGIONS,...REGIONS,'전국 크레 대자랑',...REGIONS,'서울·인천']);
  const own=view.dates[index];assert.equal(own.maxQuantityAvailable,4);
  const body={type:'reserve',date:own.date,quantity:4,requestId:randomUUID()};
  const reserved=await f.command(body);assert.equal(reserved.status,200,reserved.body);
  f.restart();assert.equal((await f.command(body)).json().duplicate,true);
  assert.deepEqual((await f.get()).json().dates.map(d=>d.date),announcedDates);
 }
});
test('unannounced November 2 requests stay closed within the old two-week window, on the day and after restart without writes',async t=>{
 const f=await fixture(t);f.advance(18*86400000);
 const before=await f.repository.getRecord('national-cre','setting','national-broadcasts');
 const body={type:'reserve',date:'2026-11-02',quantity:4,requestId:randomUUID()};
 for(const advance of [0,13*86400000,63*86400000]){
  f.advance(advance);f.restart();
  const client=await f.login('01000000001'),token=(await f.post(client,'select',{id:f.vendorId})).json().token;
  const send=input=>f.call(client,'POST','/api/platform/vendor-bookings',{...input,token,event:'national-cre'});
  const notices=await f.repository.listRecords('national-cre','notification');
  const replies=await Promise.all([send(body),send(body),send({...body,requestId:randomUUID()})]);
  for(const result of replies){assert.equal(result.status,409,result.body);assert.match(result.json().error,/아직 신청을 받지 않는/);}
  const view=await f.call(client,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({token,event:'national-cre'}));
  assert.deepEqual(view.json().dates.map(d=>d.date),announcedDates);
  assert.deepEqual(await f.repository.getRecord('national-cre','setting','national-broadcasts'),before);
  assert.deepEqual(await f.repository.listRecords('national-cre','notification'),notices);
 }
});
test('existing later bookings remain accessible to their owner and operator, without opening dates for other vendors',async t=>{
 const f=await fixture(t),reserved=(await f.command({type:'reserve',date:firstCycle[0],quantity:4})).json().reservations[0];
 const stored=await f.repository.getRecord('national-cre','setting','national-broadcasts');
 stored.reservations[0].date='2026-11-02';
 stored.reservations.push({...stored.reservations[0],id:randomUUID(),vendorId:'another-vendor',date:'2026-11-09',region:2,entryIds:Array.from({length:4},randomUUID)});
 await f.repository.upsertRecord('national-cre','setting',{...stored,id:'national-broadcasts'});
 const before=await f.repository.getRecord('national-cre','setting','national-broadcasts');
 for(let pass=0;pass<2;pass++){
  if(pass)f.restart();
  const view=(await f.get()).json();assert.deepEqual(view.dates.map(d=>d.date),[...announcedDates,'2026-11-02'].sort());
  assert.equal(view.dates.find(d=>d.date==='2026-11-02').maxQuantityAvailable,0);assert.deepEqual(view.reservations[0].entryIds,reserved.entryIds);
  const operator=(await f.call(f.client,'GET','/api/platform/channels/national-cre/broadcast-bookings',null,f.admin)).json();
  assert.deepEqual(operator.sessions.map(s=>s.date),[...announcedDates,'2026-11-02'].sort());
 }
 assert.deepEqual(await f.repository.getRecord('national-cre','setting','national-broadcasts'),before);
 const saved=await f.command({type:'save-entry',id:reserved.id,slot:0,expectedVersion:0,entry:{sex:'unknown',weight:'3',hatchDate:'2026-09-01',note:'기존 접수 보존'}});
 assert.equal(saved.status,200,saved.body);assert.equal(saved.json().reservations[0].entries[0].note,'기존 접수 보존');
 assert.equal((await f.command({type:'reserve',date:'2026-11-02',quantity:4})).status,409);
});
test('the vendor broadcast list supersedes three submissions, locks unused slots, and allows a fourth on-site item without a submission',async t=>{
 const f=await fixture(t),date=firstCycle[0],root='national-cre';
 const r=(await f.command({type:'reserve',date,quantity:4})).json().reservations[0];
 const entry={sex:'unknown',weight:'5',hatchDate:'2026-09-01'};
 const submit={type:'save-entries',id:r.id,requestId:randomUUID(),submit:true,entries:[0,1,2].map(slot=>({slot,expectedVersion:0,entry}))};
 const saved=await f.command(submit);assert.equal(saved.status,200,saved.body);
 const batch=saved.json().entryState.entries.map(e=>e.id);
 const item=n=>({id:'on-site-'+n,name:'A0'+n,lotNumber:n,vendorId:f.vendorId,status:'waiting',startPrice:120000,
  attributes:{broadcastDate:date,entry_traits:{sex:'male',weight:'5',hatchDate:'2026-01-01'},winnerOnlyPhotos:['dam']}});
 await f.repository.upsertRecord(root,'item',{...item(9),vendorId:'other'});
 await f.repository.upsertRecord(root,'item',{...item(7),attributes:{broadcastDate:firstCycle[1]}});
 await f.repository.upsertRecord(root,'item',{...item(8),attributes:{broadcastDate:date,auctionKind:'event'}});
 assert.equal((await f.get()).json().pendingCount,1);
 await f.repository.upsertRecord(root,'item',item(1));
 const late={type:'save-entry',id:r.id,slot:3,submit:true,expectedVersion:0,entry};
 assert.equal((await f.command(late)).status,409);
 assert.equal((await f.command({...submit,requestId:randomUUID(),entries:[{slot:3,expectedVersion:0,entry}]})).status,409);
 assert.equal((await f.command(submit)).json().duplicate,true);
 for(const n of [4,2,3])await f.repository.upsertRecord(root,'item',item(n));
 const view=(await f.get()).json();
 assert.equal(view.pendingCount,0);assert.equal(view.reservations[0].registrationComplete,true);
 assert.deepEqual(view.entryState.entries.map(e=>e.id),batch);
 const items=view.entryState.auctionItems.filter(i=>i.date===date&&i.auctionKind==='regular');
 assert.deepEqual(items.map(i=>i.displayNumber),['A01','A02','A03','A04']);
 const fourth=items[3];assert.ok(fourth.correction);
 const change={type:'correct-assigned',itemId:fourth.id,itemChannelId:root,entryId:fourth.correction.entryId,
  revisions:fourth.correction.revisions,expectedVersion:fourth.correction.version,expectedUpdatedAt:fourth.updatedAt,
  changes:{weight:'13.4',note:'현장 추가'},requestId:randomUUID()};
 const fix=await f.command(change);assert.equal(fix.status,200,fix.body);
 const get=()=>f.repository.getRecord(root,'item',fourth.id);
 const applied=await get();
 assert.equal(applied.attributes.entry_traits.weight,'13.4');assert.equal(applied.note,'현장 추가');
 assert.equal(applied.startPrice,120000);assert.equal(applied.attributes.vendor_entry,undefined);
 assert.deepEqual(applied.attributes.winnerOnlyPhotos,['dam']);
 const fresh=fix.json().entryState.auctionItems.find(x=>x.id===fourth.id);
 const dad=await f.command({type:'parent-photos',side:'sire',name:'아빠',itemId:fourth.id,
  expectedUpdatedAt:fresh.updatedAt,referenceVersion:fresh.correction.references.sire});
 assert.equal(dad.status,200,dad.body);assert.equal((await get()).attributes.parents[0].name,'아빠');
 assert.equal((await f.command({...change,changes:{weight:'7'},requestId:randomUUID()})).status,409);
 f.restart();assert.equal((await f.command(change)).json().duplicate,true);
 assert.equal((await f.command(late)).status,409);
 assert.equal((await f.get()).json().entryState.entries.length,3);
 assert.equal((await f.repository.getRecord(root,'item','on-site-1')).note,undefined);
});

test('imported lots without a reservation retain their calendar entry without reopening applications',async t=>{
 const f=await fixture(t);
 await f.repository.upsertRecord('national-cre','item',{id:'later-import',name:'A01',lotNumber:1,vendorId:f.vendorId,status:'waiting',startPrice:0,attributes:{broadcastDate:'2026-11-02'}});
 const view=(await f.get()).json();
 assert.deepEqual(view.dates.map(d=>d.date),[...announcedDates,'2026-11-02'].sort());
 assert.equal(view.dates.find(d=>d.date==='2026-11-02').maxQuantityAvailable,0);assert.equal(view.entryState.auctionItems[0].id,'later-import');
});
test('vendor parent photos update imported lots after the entry deadline and refresh the broadcast pulse',async t=>{
 const f=await fixture(t),view=(await f.get()).json(),ownerId=view.entryState.ownerId,photoId=randomUUID();
 const channel={id:'national-cre',status:'active'},context={channel,vendor:{id:f.vendorId},profile:{id:ownerId,members:[{channelId:'national-cre',vendorId:f.vendorId}]},catalog:{channels:[channel]}};
 await createVendorEntries(f.repository).addMedia(context,{id:photoId,url:'/assets/test-parent.webp',thumbnailUrl:'/assets/test-parent-small.webp',size:200,thumbnailSize:50});
 const item={id:'imported-lot',name:'A01',lotNumber:1,vendorId:f.vendorId,status:'waiting',startPrice:0,attributes:{broadcastDate:'2026-10-14',entry_traits:{sex:'male',weight:'5',hatchDate:'2026-01-01'}}};
 await f.repository.upsertRecord('national-cre','item',item);await f.repository.upsertRecord('national-cre','item',{...item,id:'other-vendor',lotNumber:2,vendorId:'foreign'});
 f.advance(12*86400000);
 const current=(await f.get()).json().entryState.auctionItems;assert.equal(current.length,1);assert.equal(current[0].id,item.id);
 const pulse=()=>f.call(f.client,'GET','/api/platform/channels/national-cre/broadcast-pulse');const before=(await pulse()).json().revision;
 const saved=await f.command({type:'parent-photos',itemId:item.id,side:'sire',name:'헐크',photoId,expectedUpdatedAt:current[0].updatedAt});assert.equal(saved.status,200,saved.body);
 assert.equal(saved.json().entryState.auctionItems[0].parents[0].media[0].url,'/assets/test-parent.webp');assert.ok((await pulse()).json().revision>before);
 assert.deepEqual((await f.repository.getRecord('national-cre','item',item.id)).attributes.entry_traits,item.attributes.entry_traits);
 const denied=await f.command({type:'parent-photos',itemId:'other-vendor',side:'sire',photoId,expectedUpdatedAt:current[0].updatedAt});assert.equal(denied.status,403);
 f.restart();assert.equal((await f.get()).json().entryState.auctionItems[0].parentPhotoIds.sire,photoId);assert.equal((await f.get()).json().entryState.auctionItems[0].parents[0].name,'헐크');
});
test('every region always allows four entries regardless of company count or region overrides',()=>{
 const {regionEntryPolicy}=require('../national-broadcast');
 for(let region=0;region<5;region++){
  const vendors=Array.from({length:8},(_,i)=>({id:'v'+i,broadcastRegion:REGIONS[region],phone:'01000000001'}));
  const policy=list=>regionEntryPolicy({regions:{}},region,list);
  for(const count of [0,1,3,8,9,12])assert.equal(policy(Array.from({length:count},(_,i)=>({id:'count-'+i,broadcastRegion:REGIONS[region]}))).vendorEntryLimit,4);
  assert.deepEqual(policy(vendors),{regionVendorCount:8,vendorEntryLimit:4});
  assert.equal(policy([...vendors,vendors[0],{id:'inactive',active:false,broadcastRegion:REGIONS[region]},{id:'deleted',deletedAt:'2026-10-01',broadcastRegion:REGIONS[region]},{id:'unknown'},{id:'other',broadcastRegion:REGIONS[(region+1)%5]}]).vendorEntryLimit,4);
  const ninth={id:'ninth',broadcastRegion:REGIONS[(region+1)%5]};
  assert.deepEqual(regionEntryPolicy({regions:{ninth:region}},region,[...vendors,ninth]),{regionVendorCount:9,vendorEntryLimit:4});
  assert.equal(policy([...vendors,{...ninth,broadcastRegion:REGIONS[region]}]).vendorEntryLimit,4);
 }
});
async function addRegionalCompanies(f,count){
 for(let i=1;i<=count;i++){
  const result=await f.call(f.client,'POST','/api/platform/national-vendor-directory',{id:'regional-extra-'+i,name:'권역 테스트 '+i,region:'서울·인천',loginPhone:'0101000'+String(i).padStart(4,'0'),revision:0},f.admin);
  assert.equal(result.status,200,result.body);
 }
}
test('nine preregistered teams cap new reservations at four, with durable concurrent retry and isolated regions',async t=>{
 const f=await fixture(t);await addRegionalCompanies(f,8);
 const view=(await f.get()).json(),date=view.dates[0];
 assert.equal(date.regionVendorCount,9);assert.equal(date.vendorEntryLimit,4);assert.equal(date.maxQuantityAvailable,4);
 assert.equal(view.dates.find(d=>d.region===1).vendorEntryLimit,4);
 assert.equal((await f.command({type:'reserve',date:date.date,quantity:5})).status,422);
 const body={type:'reserve',date:date.date,quantity:4,requestId:randomUUID()},replies=await Promise.all([f.command(body),f.command(body)]);
 assert.ok(replies.every(r=>r.status===200));assert.equal(replies.filter(r=>r.json().duplicate).length,1);
 const r=replies[0].json().reservations[0];assert.equal(r.entryLimit,4);assert.equal(r.entryIds.length,4);
 f.restart();assert.equal((await f.command(body)).json().duplicate,true);assert.equal((await f.get()).json().dates[0].vendorEntryLimit,4);
 const notices=await f.repository.listRecords('national-cre','notification');assert.equal(notices.filter(n=>n.templateKey==='broadcast_booking_updated').length,1);
 const operator=(await f.call(f.client,'GET','/api/platform/channels/national-cre/broadcast-bookings',null,f.admin)).json();assert.equal(operator.sessions[0].regionVendorCount,9);assert.equal(operator.sessions[0].vendorEntryLimit,4);
});
async function legacyFiveBooking(f,fifthStatus){
 const reserved=await f.command({type:'reserve',date:'2026-10-14',quantity:4});assert.equal(reserved.status,200,reserved.body);
 const state=await f.repository.getRecord('national-cre','setting','national-broadcasts'),r=state.reservations[0];r.quantity=5;r.entryIds.push(randomUUID());
 await f.repository.upsertRecord('national-cre','setting',{...state,id:'national-broadcasts'});
 if(fifthStatus){
  const view=(await f.get()).json(),channel=require('../platform-core').normalizeChannel({id:'national-cre',name:'전국크레자랑',status:'active',dataAdapter:'platform'});
  const context={profile:{id:view.entryState.ownerId,members:[{channelId:channel.id,vendorId:f.vendorId}]},channel,vendor:await f.repository.getRecord('national-cre','vendor',f.vendorId),catalog:{channels:[channel]},nationalBroadcast:{id:r.id,date:r.date,slot:4,today:'2026-10-02'}};
  await createVendorEntries(f.repository).command(context,{type:fifthStatus==='submitted'?'submit':'save',entry:{id:r.entryIds[4],sex:'male',weight:'8',hatchDate:'2026-09-01',note:'보관할 다섯 번째'},expectedVersion:0,requestId:randomUUID()});
 }
 return (await f.get()).json().reservations[0];
}
test('even one team limits existing five-slot bookings without deleting saved data or partially saving stale batches',async t=>{
 const f=await fixture(t),r=await legacyFiveBooking(f,'draft');
 const fifth={type:'save-entry',id:r.id,slot:4,expectedVersion:0,entry:{sex:'male',weight:'8',hatchDate:'2026-09-01',note:'보관할 다섯 번째'}};
 let current=(await f.get()).json().reservations[0];assert.equal(current.entryLimit,4);assert.equal(current.entries[4].note,fifth.entry.note);
 assert.equal((await f.command({...fifth,expectedVersion:1,submit:true})).status,409);
 const rows=[0,1,2,3,4].map(slot=>({slot,expectedVersion:slot===4?1:0,entry:{sex:'unknown',weight:'5',hatchDate:'2026-09-01'}}));
 assert.equal((await f.command({type:'save-entries',id:r.id,submit:true,entries:rows})).status,409);
 current=(await f.get()).json().reservations[0];assert.ok(current.entries.slice(0,4).every(e=>e===null));assert.equal(current.entries[4].version,1);
 const submitted=await f.command({type:'save-entries',id:r.id,submit:true,entries:rows.slice(0,4)});assert.equal(submitted.status,200,submitted.body);assert.equal(submitted.json().reservations[0].registrationComplete,true);
 f.restart();current=(await f.get()).json().reservations[0];assert.equal(current.completed,4);assert.equal(current.entries[4].note,fifth.entry.note);
});
test('an existing fifth submission remains visible for withdrawal and historical broadcasts keep their original limit',async t=>{
 const f=await fixture(t),r=await legacyFiveBooking(f,'submitted');
 const rows=[0,1,2,3].map(slot=>({slot,expectedVersion:0,entry:{sex:'unknown',weight:'5',hatchDate:'2026-09-01'}}));
 assert.equal((await f.command({type:'save-entries',id:r.id,submit:true,entries:rows})).status,200);
 let current=(await f.get()).json().reservations[0];assert.equal(current.completed,5);assert.equal(current.excessSubmitted,1);assert.equal(current.registrationComplete,false);
 const withdrawn=await f.command({type:'reopen-entry',id:r.id,slot:4,expectedVersion:current.entries[4].version});assert.equal(withdrawn.status,200,withdrawn.body);
 current=withdrawn.json().reservations[0];assert.equal(current.completed,4);assert.equal(current.excessSubmitted,0);assert.equal(current.registrationComplete,true);assert.equal(current.entries[4].status,'draft');
 f.advance(13*86400000);f.restart();current=(await f.get()).json().reservations[0];assert.equal(current.entryLimit,5);assert.equal(current.entries.length,5);
});
test('Seoul and Incheon aliases share the first cycle region while explicit Gyeonggi stays separate',()=>{
 for(const name of ['서울','인천','서울+인천','서울·인천']){assert.equal(regionIndex(name),0);assert.equal(regionForVendor({broadcastRegion:name}),0);}
 assert.equal(regionForVendor({bookingRegion:1}),0);
 assert.equal(regionForVendor({broadcastRegion:'경기',bookingRegion:1}),1);
 assert.deepEqual([0,1,2,3,4,5,6,7].map(bookingRegion=>regionForVendor({bookingRegion})),[0,0,1,1,2,2,3,4]);
 assert.equal(regionIndex('알 수 없음'),-1);assert.equal(regionForVendor({}),null);
});
test('a legacy Incheon vendor gets Seoul-Incheon eligibility and canonical company details after restart',async t=>{
 const f=await fixture(t,'인천 테스트','인천'),vendor=await f.repository.getRecord('national-cre','vendor',f.vendorId);
 await f.repository.upsertRecord('national-cre','vendor',{...vendor,broadcastRegion:'인천',bookingRegion:1});
 for(let pass=0;pass<2;pass++){
  if(pass)f.restart();
  const view=(await f.get()).json();assert.equal(view.vendor.region,'서울·인천');
  assert.equal(view.dates.find(d=>d.date==='2026-10-14').maxQuantityAvailable,4);
  assert.equal(view.dates.find(d=>d.date==='2026-10-19').maxQuantityAvailable,0);
  assert.equal((await f.refresh(f.client)).json().companies.find(c=>c.id===f.vendorId).region,'서울·인천');
  assert.equal((await f.post(f.client,'profile',{companyId:f.vendorId})).json().region,'서울·인천');
 }
});
test('moving a cancelled Gyeonggi booking back to Seoul-Incheon creates one active four-slot booking',async t=>{
 const f=await fixture(t,'이동 테스트','서울·인천'),route='/api/platform/channels/national-cre/broadcast-bookings';f.advance(3*86400000);
 const read=async()=>(await f.call(f.client,'GET',route,null,f.admin)).json();
 const write=body=>f.call(f.client,'POST',route,{requestId:randomUUID(),...body},f.admin);
 const first=(await f.command({type:'reserve',date:'2026-10-14',quantity:4})).json().reservations[0];
 assert.equal((await write({type:'cancel',id:first.id,expectedVersion:first.version})).status,200);
 assert.equal((await write({type:'region',vendorId:f.vendorId,region:1,expectedVersion:(await read()).version})).status,200);
 const second=(await f.command({type:'reserve',date:'2026-10-19',quantity:4})).json().reservations.find(r=>r.status==='confirmed');
 assert.equal((await write({type:'cancel',id:second.id,expectedVersion:second.version})).status,200);
 assert.equal((await write({type:'region',vendorId:f.vendorId,region:0,expectedVersion:(await read()).version})).status,200);
 const body={type:'reserve',date:'2026-10-14',quantity:4,requestId:randomUUID()};
 assert.equal((await f.command(body)).status,200);f.restart();assert.equal((await f.command(body)).json().duplicate,true);
 const view=(await f.get()).json(),active=view.reservations.filter(r=>r.status==='confirmed');
 assert.equal(view.vendor.region,'서울·인천');assert.deepEqual(active.map(r=>[r.date,r.quantity]),[['2026-10-14',4]]);
 assert.equal(new Set(active[0].entryIds).size,4);assert.equal(view.reservations.filter(r=>r.status==='cancelled').length,2);
 assert.equal((await f.post(f.client,'profile',{companyId:f.vendorId})).json().region,'서울·인천');
});
test('operator region correction is consistent in booking, company selection and profile after restart',async t=>{
 const f=await fixture(t,'권역 변경 테스트'),route='/api/platform/channels/national-cre/broadcast-bookings';
 f.advance(3*86400000);
 const adminRead=async()=>(await f.call(f.client,'GET',route,null,f.admin)).json();
 const adminWrite=body=>f.call(f.client,'POST',route,{requestId:randomUUID(),...body},f.admin);
 const reserved=(await f.command({type:'reserve',date:'2026-10-14',quantity:4})).json().reservations[0];
 assert.equal((await adminWrite({type:'region',vendorId:f.vendorId,region:1,expectedVersion:(await adminRead()).version})).status,409);
 assert.equal((await adminWrite({type:'cancel',id:reserved.id,expectedVersion:reserved.version})).status,200);
 assert.equal((await adminWrite({type:'region',vendorId:f.vendorId,region:1,expectedVersion:(await adminRead()).version})).status,200);
 const moved=await f.command({type:'reserve',date:'2026-10-19',quantity:4});assert.equal(moved.status,200,moved.body);
 for(let pass=0;pass<2;pass++){
  if(pass)f.restart();
  const view=(await f.get()).json();assert.equal(view.vendor.region,'경기');
  assert.deepEqual(view.reservations.filter(r=>r.status==='confirmed').map(r=>[r.date,r.quantity]),[['2026-10-19',4]]);
  assert.equal((await f.refresh(f.client)).json().companies.find(c=>c.id===f.vendorId).region,'경기');
  assert.equal((await f.post(f.client,'profile',{companyId:f.vendorId})).json().region,'경기');
  const directory=(await f.call(f.client,'GET','/api/platform/national-vendor-directory',null,f.admin)).json();
  assert.equal(directory.companies.find(c=>c.id===f.vendorId).region,'경기');
 }
 const other=await f.login('01000000002');
 assert.equal((await f.post(other,'register',{name:'권역 변경 테스트',region:'경기',phone:'01000000002'})).status,409);
 const originalRegion=await f.post(other,'register',{name:'권역 변경 테스트',region:'서울',phone:'01000000002'});
 assert.equal(originalRegion.status,200,originalRegion.body);
});
test('vendor location is scoped to the authorized vendor and viewing recommendations has no durable effect',async t=>{
 const f=await fixture(t,'다이노마켓'),directory=require('../vendor-directory').createVendorDirectory(f.repository),vendor=await directory.find('national-cre',f.vendorId),address='서울특별시 송파구 거마로9길 18-8';
 await directory.update('national-cre',{...vendor,address},vendor.directoryRevision);
 const initial=(await f.get()).json();
 assert.equal(initial.vendor.locality.city,'서울');assert.equal(initial.vendor.locality.district,'송파구');
 assert.equal(initial.vendor.address,undefined);assert.equal(initial.vendor.phone,undefined);
 const beforeNotifications=(await f.repository.listRecords('national-cre','notification')).length;
 const Origin=require('../public/broadcast-origin-core'),data=require('../public/broadcast-inbound-data.json');
 assert.equal(initial.vendor.name,'다이노마켓');assert.equal(Origin.options(data,'dodosi',initial.vendor).own.area,'서울[송파]');
 for(let i=0;i<2;i++){const view=(await f.get()).json();assert.equal(view.version,initial.version);assert.deepEqual(view.vendor.inboundOrigins,{});assert.deepEqual(view.reservations,initial.reservations);}
 assert.equal((await f.repository.listRecords('national-cre','notification')).length,beforeNotifications);
 f.restart();const reloaded=(await f.get()).json();assert.deepEqual(reloaded.vendor.locality,initial.vendor.locality);assert.equal(Origin.options(data,'dodosi',reloaded.vendor).selected,Origin.options(data,'dodosi',initial.vendor).selected);
});
test('reserve creates exactly four durable slots, duplicates and restart do not add slots or notifications',async t=>{
 const f=await fixture(t),requestId=randomUUID(),body={type:'reserve',date:'2026-10-14',quantity:4,requestId};
 assert.equal(f.view.dates[0].maxQuantity,null);
 for(const quantity of [0,1,3,5,6,8,4.5,'4'])assert.equal((await f.command({...body,requestId:randomUUID(),quantity})).status,422);
 assert.equal((await f.command({...body,date:'2026-10-19'})).status,409);
 const first=await f.command(body);assert.equal(first.status,200,first.body);const slots=first.json().reservations[0].entryIds;assert.equal(new Set(slots).size,4);
 const adminView=(await f.call(f.client,'GET','/api/platform/channels/national-cre/broadcast-bookings',undefined,f.admin)).json();assert.equal(adminView.sessions[0].reservations[0].completed,0);
 f.restart();const again=await f.command(body);assert.equal(again.status,200,again.body);assert.equal(again.json().duplicate,true);assert.deepEqual(again.json().reservations[0].entryIds,slots);
 assert.equal((await f.repository.listRecords('national-cre','notification')).filter(n=>n.templateKey==='broadcast_booking_updated').length,1);
});
test('regional cycle has no minimum total or default session cap; an optional cap can be cleared',async t=>{
 const f=await fixture(t),{createNationalBroadcast}=require('../national-broadcast'),channel={id:'national-cre',name:'전국크레자랑',dataAdapter:'platform',status:'active'};
 const {state}=await createNationalBroadcast(f.repository).read(channel);
 state.reservations=Array.from({length:26},(_,i)=>({id:randomUUID(),vendorId:'isolated-'+i,vendorName:'가상 업체',region:0,date:'2026-10-14',quantity:5,status:'confirmed',version:1,entryIds:Array.from({length:5},randomUUID)}));
 await f.repository.upsertRecord('national-cre','setting',{...state,id:'national-broadcasts'});
 const reserved=await f.command({type:'reserve',date:'2026-10-14',quantity:4});assert.equal(reserved.status,200,reserved.body);
 const adminView=(await f.call(f.client,'GET','/api/platform/channels/national-cre/broadcast-bookings',undefined,f.admin)).json();assert.equal(adminView.sessions[0].confirmedQuantity,108);assert.equal(adminView.sessions[0].shortfall,0);
 const session=adminView.sessions[1];
 const change=async(maxQuantity,version)=>f.call(f.client,'POST','/api/platform/channels/national-cre/broadcast-bookings',{type:'session',date:session.date,expectedVersion:version,settings:{...session,maxQuantity},requestId:randomUUID()},f.admin);
 const limited=await change(5,adminView.version);assert.equal(limited.status,200,limited.body);
 const unlimited=await change(null,limited.json().version);assert.equal(unlimited.status,200,unlimited.body);assert.equal(unlimited.json().sessions[1].maxQuantity,null);
});
test('entry and parent photos enter the existing approval queue; approval creates the ordinary auction item',async t=>{
 const f=await fixture(t),reserved=(await f.command({type:'reserve',date:'2026-10-14',quantity:4})).json(),r=reserved.reservations[0],ownerId=reserved.entryState.ownerId;
 const profile={id:ownerId,members:[{channelId:'national-cre',vendorId:f.vendorId}]},channel=require('../platform-core').normalizeChannel({id:'national-cre',name:'전국크레자랑',status:'active',dataAdapter:'platform'});
 const context={profile,channel,vendor:{id:f.vendorId},catalog:{channels:[channel]}},service=createVendorEntries(f.repository),photoId=randomUUID();
 await service.addMedia(context,{id:photoId,url:'/assets/father.webp',thumbnailUrl:'/assets/thumb.webp',size:100,thumbnailSize:50});
 const requestId=randomUUID(),body={type:'save-entry',id:r.id,slot:0,expectedVersion:0,submit:true,entry:{sex:'female',weight:'12.5',hatchDate:'2026-09-01',note:'자유 정보'},parents:{sire:{photoId}},requestId};
 const saved=await f.command(body);assert.equal(saved.status,200,saved.body);const e=saved.json().reservations[0].entries[0];assert.equal(e.status,'submitted');assert.equal(e.broadcastDate,'2026-10-14');
 assert.equal((await f.command(body)).json().duplicate,true);
 const queue=await f.call(f.client,'GET','/api/platform/channels/national-cre/entries',undefined,f.admin);assert.equal(queue.status,200,queue.body);assert.equal(queue.json().groups[0].entries[0].id,e.id);
 const review=await f.call(f.client,'POST','/api/platform/channels/national-cre/entries/review',{type:'approve',requestId:randomUUID(),vendorId:f.vendorId,id:e.id,expectedVersion:e.version,lot:'A01',order:1,startPrice:0},f.admin);assert.equal(review.status,200,review.body);
 const items=await f.repository.listRecords('national-cre','item');assert.equal(items.length,1);assert.equal(items[0].attributes.parents[0].media[0].url,'/assets/father.webp');
 assert.equal((await f.command({...body,requestId:randomUUID(),expectedVersion:e.version+1})).status,409);
 const direct=await f.call(f.client,'POST','/api/platform/vendor-entries',{type:'save',entry:{id:randomUUID()},requestId:randomUUID(),token:f.token,event:'national-cre'});assert.equal(direct.status,409);
});
test('national entry creation limits parent and sibling captions before saving any row',async t=>{
 const f=await fixture(t),r=(await f.command({type:'reserve',date:'2026-10-14',quantity:4})).json().reservations[0];
 const body={type:'save-entry',id:r.id,slot:0,expectedVersion:0,submit:true,entry:{sex:'female',weight:'12',hatchDate:'2026-09-01'}};
 const name='가나다라마바사아자차';
 for(const role of ['sire','dam','sibling']){
  const res=await f.command({...body,parents:{[role]:{name:name+'카'}}});
  assert.equal(res.status,422,res.body);assert.match(res.body,/10자/);
 }
 const res=await f.command({...body,parents:{sibling:{name}}});
 assert.equal(res.status,200,res.body);assert.equal(res.json().reservations[0].entries[0].submission.parents.find(p=>p.role==='sibling').name,name);
});
test('concurrent edits, invalid parents and failed persistence fail without partial submission; entry time is unrestricted',async t=>{
 const f=await fixture(t),r=(await f.command({type:'reserve',date:'2026-10-14',quantity:4})).json().reservations[0];
 const incomplete=await f.command({type:'save-entry',id:r.id,slot:1,expectedVersion:0,entry:{weight:'3.2'}});assert.equal(incomplete.status,200,incomplete.body);assert.equal(incomplete.json().reservations[0].entries[1].sex,'');assert.equal(incomplete.json().reservations[0].entries[1].code,'개체 2');
 const missingSex=await f.command({type:'save-entry',id:r.id,slot:1,expectedVersion:1,submit:true,entry:{weight:'3.2',hatchDate:'2026-09-01'}});assert.equal(missingSex.status,422);
 const base={type:'save-entry',id:r.id,slot:0,expectedVersion:0,submit:false,entry:{sex:'unknown',weight:'4.2',hatchDate:'2026-09-01'}};
 const results=await Promise.all([f.command(base),f.command({...base,entry:{...base.entry,weight:'5'}})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const current=(await f.get()).json().reservations[0].entries[0];
 const invalid=await f.command({...base,submit:true,expectedVersion:current.version,parents:{dam:{photoId:randomUUID()}}});assert.equal(invalid.status,422);assert.equal((await f.get()).json().reservations[0].entries[0].version,current.version);
 const future=await f.command({...base,submit:true,expectedVersion:current.version,entry:{...base.entry,hatchDate:'2027-01-01'}});assert.equal(future.status,422);
 const upsert=f.repository.upsertRows.bind(f.repository);f.repository.upsertRows=async rows=>{if(rows.some(r=>r.key.startsWith('vendor_entries_v1::')))throw Error('isolated failure');return upsert(rows)};
 assert.equal((await f.command({...base,submit:true,expectedVersion:current.version})).status,500);f.repository.upsertRows=upsert;
 assert.equal((await f.get()).json().reservations[0].entries[0].status,'draft');
 f.advance(12*86400000);assert.equal((await f.command({...base,expectedVersion:current.version})).status,200);
});
test('capacity is atomic across vendors; reserved slots are private and pickup survives restart',async t=>{
 const f=await fixture(t),initial=(await f.call(f.client,'GET','/api/platform/channels/national-cre/broadcast-bookings',undefined,f.admin)).json();
 const settings={...initial.sessions[0],maxQuantity:28};
 const configured=await f.call(f.client,'POST','/api/platform/channels/national-cre/broadcast-bookings',{type:'session',date:'2026-10-14',settings,expectedVersion:initial.version,requestId:randomUUID()},f.admin);assert.equal(configured.status,200,configured.body);
 const access=[{client:f.client,token:f.token}];
 for(let i=2;i<=8;i++){const number='0100000000'+i,c=await f.login(number),v=(await f.post(c,'register',{name:'격리 업체 '+i,region:'서울',phone:number})).json();access.push({client:c,token:(await f.post(c,'select',{id:v.id})).json().token})}
 const responses=await Promise.all(access.map(a=>f.call(a.client,'POST','/api/platform/vendor-bookings',{type:'reserve',date:'2026-10-14',quantity:4,requestId:randomUUID(),token:a.token,event:'national-cre'})));
 assert.equal(responses.filter(r=>r.status===200).length,7);assert.equal(responses.filter(r=>r.status===409).length,1);
 const mine=(await f.get()).json().reservations[0],other=access[1];
 const cross=await f.call(other.client,'POST','/api/platform/vendor-bookings',{type:'save-entry',id:mine.id,slot:0,expectedVersion:0,entry:{},token:other.token,event:'national-cre',requestId:randomUUID()});assert.equal(cross.status,403);
 assert.equal((await f.command({type:'save-entry',id:mine.id,slot:5,expectedVersion:0,entry:{}})).status,403);
 const marked=await f.command({type:'pickup',id:mine.id,expectedVersion:mine.version,pickup:true});assert.equal(marked.status,200,marked.body);
 f.restart();assert.equal((await f.get()).json().reservations[0].pickup,true);
 const view=(await f.call(f.client,'GET','/api/platform/channels/national-cre/broadcast-bookings',undefined,f.admin)).json();assert.equal(view.sessions[0].confirmedQuantity,28);assert.equal(view.sessions[0].regions[0].available,0);
});

test('four entries submit together, preserve the fifth slot and retry without duplicate entries',async t=>{
 const f=await fixture(t),r=await legacyFiveBooking(f);
 const body={type:'save-entries',id:r.id,requestId:randomUUID(),submit:true,entries:Array.from({length:4},(_,slot)=>({slot,expectedVersion:0,entry:{sex:'female',weight:String(slot+5),hatchDate:'2026-09-01',note:'일괄 '+slot}}))};
 const response=await f.command(body);assert.equal(response.status,200,response.body);
 assert.equal(response.json().reservations[0].completed,4);assert.equal(response.json().reservations[0].entries[4],null);
 assert.equal(response.json().reservations[0].registrationComplete,true);assert.equal(response.json().pendingCount,0);
 const admin=(await f.call(f.client,'GET','/api/platform/channels/national-cre/broadcast-bookings',null,f.admin)).json().sessions[0].reservations[0];
 assert.equal(admin.completed,4);assert.equal(admin.registrationComplete,true);
 const ids=response.json().reservations[0].entries.slice(0,4).map(e=>e.id);assert.deepEqual(ids,r.entryIds.slice(0,4));
 f.advance(86400000);f.restart();const duplicate=await f.command(body);assert.equal(duplicate.status,200,duplicate.body);assert.equal(duplicate.json().duplicate,true);
 assert.equal(duplicate.json().reservations[0].registrationComplete,true);assert.equal(duplicate.json().pendingCount,0);
 assert.equal((await f.command({...body,entries:body.entries.slice(0,3)})).status,409);
 const last=await f.command({...body,requestId:randomUUID(),entries:[{...body.entries[0],slot:4}]});assert.equal(last.status,409,last.body);
 assert.equal((await f.get()).json().reservations[0].registrationComplete,true);
});

test('four-place reservations fit the remaining capacity, survive retry, and cannot submit a fifth slot',async t=>{
 const f=await fixture(t),route='/api/platform/channels/national-cre/broadcast-bookings';
 const initial=(await f.call(f.client,'GET',route,null,f.admin)).json();
 assert.equal((await f.call(f.client,'POST',route,{type:'session',date:'2026-10-14',settings:{...initial.sessions[0],maxQuantity:9},expectedVersion:initial.version,requestId:randomUUID()},f.admin)).status,200);
 const first=await f.command({type:'reserve',date:'2026-10-14',quantity:4});assert.equal(first.status,200,first.body);
 const other=await f.login('01000000002'),company=(await f.post(other,'register',{name:'네 마리 업체',region:'서울',phone:'01000000002'})).json();
 const token=(await f.post(other,'select',{id:company.id})).json().token;
 const command=body=>f.call(other,'POST','/api/platform/vendor-bookings',{event:'national-cre',token,requestId:randomUUID(),...body});
 const view=(await f.call(other,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({event:'national-cre',token}))).json();assert.equal(view.dates[0].maxQuantityAvailable,4);
 assert.equal((await command({type:'reserve',date:'2026-10-14',quantity:5})).status,422);
 const body={type:'reserve',date:'2026-10-14',quantity:4,requestId:randomUUID()},responses=await Promise.all([command(body),command(body)]);
 assert.ok(responses.every(r=>r.status===200));assert.equal(responses.filter(r=>r.json().duplicate).length,1);
 const r=responses[0].json().reservations[0];assert.equal(r.quantity,4);assert.equal(r.entryIds.length,4);
 assert.equal((await command({type:'save-entry',id:r.id,slot:4,expectedVersion:0,entry:{}})).status,403);
 assert.equal((await command({type:'save-entries',id:r.id,entries:[{slot:4,expectedVersion:0,entry:{}}]})).status,422);
 f.restart();assert.equal((await command(body)).json().duplicate,true);
 const current=(await f.call(f.client,'GET',route,null,f.admin)).json();assert.equal(current.sessions[0].confirmedQuantity,8);assert.equal(current.sessions[0].regions[0].available,0);
 assert.equal((await f.call(f.client,'POST',route,{type:'session',date:'2026-10-14',settings:{...current.sessions[0],maxQuantity:7},expectedVersion:current.version,requestId:randomUUID()},f.admin)).status,422);
});

test('three submissions remain incomplete and the fourth completes an existing five-slot reservation',async t=>{
 const f=await fixture(t),r=await legacyFiveBooking(f);
 const entry={sex:'unknown',weight:'5',hatchDate:'2026-09-01'};
 const first=await f.command({type:'save-entries',id:r.id,submit:true,entries:[0,1,2].map(slot=>({slot,expectedVersion:0,entry}))});
 assert.equal(first.status,200,first.body);assert.equal(first.json().reservations[0].registrationComplete,false);assert.equal(first.json().pendingCount,1);
 const fourth=await f.command({type:'save-entry',id:r.id,slot:3,submit:true,expectedVersion:0,entry});
 assert.equal(fourth.status,200,fourth.body);assert.equal(fourth.json().reservations[0].registrationComplete,true);assert.equal(fourth.json().pendingCount,0);
 const current=fourth.json().reservations[0],pickup=await f.command({type:'pickup',id:r.id,expectedVersion:current.version,pickup:true});assert.equal(pickup.status,200,pickup.body);
 f.restart();const reloaded=(await f.get()).json().reservations[0];assert.equal(reloaded.registrationComplete,true);assert.equal(reloaded.pickup,true);
});

test('batch validation and storage failure leave every entry unchanged; retry is durable',async t=>{
 const f=await fixture(t),view=(await f.command({type:'reserve',date:'2026-10-14',quantity:4})).json(),r=view.reservations[0];
 const body={type:'save-entries',id:r.id,requestId:randomUUID(),submit:true,entries:Array.from({length:4},(_,slot)=>({slot,expectedVersion:0,entry:{sex:'unknown',weight:'5',hatchDate:'2026-09-01'}}))};
 const invalid=structuredClone(body);invalid.entries[3].entry.sex='';const bad=await f.command(invalid);assert.equal(bad.status,422,bad.body);assert.match(bad.json().error,/개체 4/);assert.equal((await f.get()).json().reservations[0].completed,0);
 assert.ok((await f.get()).json().reservations[0].entries.every(e=>e===null));
 const upsert=f.repository.upsertRows.bind(f.repository);f.repository.upsertRows=async rows=>{if(rows.some(r=>r.key.startsWith('vendor_entries_v1::')))throw Error('isolated write failure');return upsert(rows);};
 assert.equal((await f.command(body)).status,500);f.repository.upsertRows=upsert;
 assert.ok((await f.get()).json().reservations[0].entries.every(e=>e===null));
 assert.equal((await f.command(body)).status,200);f.restart();assert.equal((await f.get()).json().reservations[0].completed,4);
});

test('batch conflicts, duplicate slots and unowned reservations cannot partially overwrite entries; later edits remain available',async t=>{
 const f=await fixture(t),r=(await f.command({type:'reserve',date:'2026-10-14',quantity:4})).json().reservations[0];
 const body={type:'save-entries',id:r.id,submit:false,entries:Array.from({length:4},(_,slot)=>({slot,expectedVersion:0,entry:{sex:'male',weight:'5',hatchDate:'2026-09-01'}}))};
 assert.equal((await f.command({...body,entries:[body.entries[0],body.entries[0]]})).status,422);
 assert.equal((await f.command({...body,id:randomUUID()})).status,403);
 const results=await Promise.all([f.command(body),f.command({...body,entries:body.entries.map(e=>({...e,entry:{...e.entry,weight:'9'}}))})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const rows=(await f.get()).json().reservations[0].entries;assert.equal(new Set(rows.map(e=>e.weight)).size,1);assert.ok(rows.every(e=>e.version===1));
 f.advance(12*86400000);assert.equal((await f.command({...body,entries:body.entries.map(e=>({...e,expectedVersion:1}))})).status,200);
 assert.ok((await f.get()).json().reservations[0].entries.every(e=>e.version===2));
});

test('legacy time cutoffs no longer block national intake; manual pause, region and past-date boundaries remain',async t=>{
 const f=await fixture(t,'경기 테스트','경기'),route='/api/platform/channels/national-cre/broadcast-bookings';
 let view=(await f.call(f.client,'GET',route,null,f.admin)).json();
 const settings={...view.sessions.find(s=>s.date==='2026-10-19'),closesAt:'2026-10-16T11:00:00.000Z',entriesDueAt:'2026-10-18T11:00:00.000Z',selfUntil:'2026-10-16T11:00:00.000Z'};
 assert.equal((await f.call(f.client,'POST',route,{type:'session',date:'2026-10-19',settings,expectedVersion:view.version,requestId:randomUUID()},f.admin)).status,200);
 const raw=await f.repository.getRecord('national-cre','setting','national-broadcasts');raw.sessions['2026-10-19']={...settings};await f.repository.upsertRecord('national-cre','setting',{...raw,id:'national-broadcasts'});
 f.advance(Date.parse('2026-10-19T10:00:00.000Z')-Date.parse(f.view.now));f.restart();
 const next=(await f.get()).json(),date=next.dates.find(d=>d.date==='2026-10-19');assert.equal(date.maxQuantityAvailable,4);assert.equal(date.closesAt,null);assert.equal(date.entriesDueAt,null);
 assert.equal((await f.command({type:'reserve',date:'2026-10-14',quantity:4})).status,409);
 assert.equal((await f.command({type:'reserve',date:'2026-10-21',quantity:4})).status,409);
 view=(await f.call(f.client,'GET',route,null,f.admin)).json();
 assert.equal((await f.call(f.client,'POST',route,{type:'session',date:date.date,settings:{...date,paused:true},expectedVersion:view.version,requestId:randomUUID()},f.admin)).status,200);
 assert.equal((await f.command({type:'reserve',date:date.date,quantity:4})).status,409);
 view=(await f.call(f.client,'GET',route,null,f.admin)).json();
 assert.equal((await f.call(f.client,'POST',route,{type:'session',date:date.date,settings:{...date,paused:false},expectedVersion:view.version,requestId:randomUUID()},f.admin)).status,200);
 const reserved=await f.command({type:'reserve',date:date.date,quantity:4});assert.equal(reserved.status,200,reserved.body);
 const r=reserved.json().reservations[0],body={type:'save-entries',id:r.id,submit:true,requestId:randomUUID(),entries:[0,1,2,3].map(slot=>({slot,expectedVersion:0,entry:{sex:'male',weight:'5',hatchDate:'2026-01-01'},parents:{sire:{name:'헐크 '+slot},dam:{name:'리즈 '+slot}}}))};
 const submitted=await f.command(body);assert.equal(submitted.status,200,submitted.body);assert.equal(submitted.json().reservations[0].completed,4);assert.equal(submitted.json().entryState.parents.length,8);
 f.restart();assert.equal((await f.command(body)).json().duplicate,true);
 const e=(await f.get()).json().reservations[0].entries[0],reopen=await f.command({type:'reopen-entry',id:r.id,slot:0,expectedVersion:e.version});assert.equal(reopen.status,200,reopen.body);
 const edit=await f.command({type:'save-entry',id:r.id,slot:0,submit:true,expectedVersion:reopen.json().reservations[0].entries[0].version,entry:body.entries[0].entry,parents:{sire:{photoId:''}}});assert.equal(edit.status,200,edit.body);
 const submittedEntry=edit.json().reservations[0].entries[0];assert.equal(submittedEntry.submission.parents.find(p=>p.role==='sire').name,'헐크 0');assert.equal(submittedEntry.submission.parents.find(p=>p.role==='dam').name,'리즈 0');
 const approved=await f.call(f.client,'POST','/api/platform/channels/national-cre/entries/review',{type:'approve',requestId:randomUUID(),vendorId:f.vendorId,id:submittedEntry.id,expectedVersion:submittedEntry.version,lot:'A01',order:1,startPrice:0},f.admin);assert.equal(approved.status,200,approved.body);
 const item=(await f.repository.listRecords('national-cre','item'))[0];assert.equal(item.attributes.parents.find(p=>p.role==='sire').name,'헐크 0');assert.equal(item.attributes.parents.find(p=>p.role==='sire').media.length,0);
});

test('inbound origin preferences persist per vendor, reject stale writes and never reserve transport',async t=>{
 const f=await fixture(t),data=require('../public/broadcast-inbound-data.json'),origin=data.dodosi.origins.find(o=>o.region==='서울·인천'),body={type:'inbound-origin',carrier:'dodosi',originId:origin.id,expectedVersion:f.view.version,requestId:randomUUID()};
 const saved=await f.command(body);assert.equal(saved.status,200,saved.body);assert.equal(saved.json().vendor.inboundOrigins.dodosi,origin.id);assert.equal(saved.json().reservations.length,0);
 f.restart();const duplicate=await f.command(body);assert.equal(duplicate.status,200,duplicate.body);assert.equal(duplicate.json().duplicate,true);
 assert.equal((await f.command({...body,requestId:randomUUID(),originId:''})).status,409);
 const other=await f.login('01000000002'),company=(await f.post(other,'register',{name:'독립 업체',region:'서울',phone:'01000000002'})).json(),token=(await f.post(other,'select',{id:company.id})).json().token;
 const separate=(await f.call(other,'GET','/api/platform/vendor-bookings?'+new URLSearchParams({token,event:'national-cre'}))).json();assert.deepEqual(separate.vendor.inboundOrigins,{});
 const current=(await f.get()).json();
 assert.equal((await f.command({...body,requestId:randomUUID(),expectedVersion:current.version,originId:'unknown-shop'})).status,422);
 const results=await Promise.all([f.command({...body,requestId:randomUUID(),expectedVersion:current.version,originId:''}),f.command({...body,requestId:randomUUID(),expectedVersion:current.version,carrier:'parge',originId:'parge-capital'})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 assert.equal((await f.repository.listRecords('national-cre','notification')).filter(n=>n.templateKey==='broadcast_booking_updated').length,0);
});

test('the intake destination stays Hiding Place across origin changes, pickup and restart',async t=>{
 const f=await fixture(t),expected={dodosi:'[대구/동구] 하이딩플레이스'},phones={};
 assert.equal(f.view.dodosiInboundDestination,'하이딩플레이스');
 assert.deepEqual(f.view.inboundCarriers,['dodosi']);
 for(let i=0;i<2;i++){const view=(await f.get()).json();assert.deepEqual(view.inboundDestinations,expected);assert.deepEqual(view.inboundDestinationPhones,phones);assert.equal(view.version,f.view.version);assert.equal(view.reservations.length,0);}
 const reserved=await f.command({type:'reserve',date:'2026-10-14',quantity:4,inboundDestinations:{parge:'다른 곳',dodosi:'다른 곳'}});assert.equal(reserved.status,200,reserved.body);
 const r=reserved.json().reservations[0];assert.deepEqual(reserved.json().inboundDestinations,expected);
 const origin=require('../public/broadcast-inbound-data.json').dodosi.origins.find(o=>o.region==='경기'&&!o.issue);
 const changed=await f.command({type:'inbound-origin',carrier:'dodosi',originId:origin.id,expectedVersion:reserved.json().version});assert.equal(changed.status,200,changed.body);assert.deepEqual(changed.json().inboundDestinations,expected);
 const pickup={type:'pickup',id:r.id,pickup:true,expectedVersion:r.version,requestId:randomUUID()};assert.equal((await f.command(pickup)).status,200);
 f.restart();const again=await f.command(pickup);assert.equal(again.status,200,again.body);assert.equal(again.json().duplicate,true);assert.deepEqual(again.json().inboundDestinations,expected);assert.deepEqual(again.json().inboundDestinationPhones,phones);assert.equal(again.json().reservations[0].pickup,true);
});
test('a nearby departure shop may cross the broadcast-region boundary without changing eligibility',async t=>{
 const f=await fixture(t),data=require('../public/broadcast-inbound-data.json'),shop=data.dodosi.origins.find(o=>o.area==='하남');
 const response=await f.command({type:'inbound-origin',carrier:'dodosi',originId:shop.id,expectedVersion:f.view.version});assert.equal(response.status,200,response.body);
 const view=response.json();assert.equal(view.vendor.region,'서울·인천');assert.equal(view.vendor.inboundOrigins.dodosi,shop.id);
 assert.equal(view.dates.find(d=>d.date==='2026-10-19').maxQuantityAvailable,0);assert.equal(view.dates.find(d=>d.date==='2026-10-14').maxQuantityAvailable,4);
 const plan=require('../public/broadcast-inbound-core').forVendor(data,'dodosi','서울',shop.id,'2026-10-14','2026-10-05',{anyRegion:true});assert.equal(plan.origin.id,shop.id);assert.notEqual(plan.status,'review');
});
test('failed inbound preference persistence leaves the previous choice and permits a safe retry',async t=>{
 const f=await fixture(t),body={type:'inbound-origin',carrier:'parge',originId:'parge-capital',expectedVersion:f.view.version,requestId:randomUUID()};
 const cas=f.repository.compareAndSwapRows.bind(f.repository);f.repository.compareAndSwapRows=async()=>{throw Error('isolated persistence failure');};
 assert.equal((await f.command(body)).status,500);f.repository.compareAndSwapRows=cas;
 assert.deepEqual((await f.get()).json().vendor.inboundOrigins,{});
 assert.equal((await f.command(body)).status,200);f.restart();assert.equal((await f.get()).json().vendor.inboundOrigins.parge,'parge-capital');
});

test('batch photos remain associated with their row and invalid media rolls back every row',async t=>{
 const f=await fixture(t),view=(await f.command({type:'reserve',date:'2026-10-14',quantity:4})).json(),r=view.reservations[0];
 const channel={id:'national-cre',name:'전국크레자랑',status:'active',dataAdapter:'platform'},context={profile:{id:view.entryState.ownerId,members:[{channelId:channel.id,vendorId:f.vendorId}]},channel,vendor:{id:f.vendorId},catalog:{channels:[channel]}};
 const service=createVendorEntries(f.repository),animal=randomUUID(),parent=randomUUID(),sibling=randomUUID();
 for(const id of [animal,parent,sibling])await service.addMedia(context,{id,url:'/assets/'+id+'.webp',thumbnailUrl:'/assets/'+id+'-thumb.webp',size:100,thumbnailSize:50});
 const body={type:'save-entries',id:r.id,submit:true,entries:[0,1].map(slot=>({slot,expectedVersion:0,entry:{sex:'unknown',weight:'8',hatchDate:'2026-09-01',photoIds:slot===0?[animal]:[]},parents:{sire:{photoId:slot===0?parent:randomUUID()}}}))};
 assert.equal((await f.command(body)).status,422);assert.ok((await f.get()).json().reservations[0].entries.every(e=>e===null));
 body.entries[1].parents={sibling:{photoId:sibling,name:'동배 참고'}};const saved=await f.command(body);assert.equal(saved.status,200,saved.body);
 const result=saved.json(),rows=result.reservations[0].entries;assert.deepEqual(rows[0].photoIds,[animal]);assert.deepEqual(rows[1].photoIds,[]);
 assert.equal(result.entryState.parents.find(p=>p.id===rows[0].sireId).photoId,parent);assert.ok(!rows[1].sireId);
 assert.equal(result.entryState.parents.find(p=>p.id===rows[1].siblingId).photoId,sibling);
 assert.equal(result.entryState.parents.find(p=>p.id===rows[1].siblingId).sex,'unknown');
 f.restart();const restored=(await f.get()).json();assert.equal(restored.entryState.parents.find(p=>p.id===rows[1].siblingId).name,'동배 참고');
 const queue=(await f.call(f.client,'GET','/api/platform/channels/national-cre/entries',undefined,f.admin)).json();assert.equal(queue.groups[0].entries.length,2);
});

test('explicit parent selection distinguishes matching photos and name-only records, preserves originals and rejects stale choices',async t=>{
 const f=await fixture(t),view=(await f.command({type:'reserve',date:'2026-10-14',quantity:4})).json(),r=view.reservations[0];
 const channel={id:'national-cre',name:'전국크레자랑',status:'active',dataAdapter:'platform'};
 const context={profile:{id:view.entryState.ownerId,members:[{channelId:channel.id,vendorId:f.vendorId}]},channel,vendor:{id:f.vendorId},catalog:{channels:[channel]}};
 const service=createVendorEntries(f.repository),photoId=randomUUID();
 await service.addMedia(context,{id:photoId,url:'/assets/sire.webp',thumbnailUrl:'/assets/thumb.webp',size:100,thumbnailSize:50});
 const save=async(parent,expectedVersion=0)=>service.command(context,{type:'parent',requestId:randomUUID(),parent,expectedVersion});
 const one={id:randomUUID(),sex:'male',name:'크림',morph:'릴리',photoId};
 const two={...one,id:randomUUID(),morph:'레드'};
 const mom={id:randomUUID(),sex:'female',name:'봄이',morph:'핑크'};
 for(const p of [one,two,mom])await save(p);
 const pick=p=>({name:p.name,photoId:p.photoId||'',selectedParentId:p.id,selectedParentVersion:1});
 const body={type:'save-entry',id:r.id,slot:0,submit:true,expectedVersion:0,entry:{sex:'female',weight:'12',hatchDate:'2026-09-01'}};
 const first={...body,requestId:randomUUID(),parents:{sire:{...pick(two),morph:'위조'},dam:pick(mom)}};
 const ok=await f.command(first);assert.equal(ok.status,200,ok.body);
 assert.equal((await f.command(first)).json().duplicate,true);
 const entry=ok.json().reservations[0].entries[0];
 assert.equal(entry.sireId,two.id);assert.equal(entry.damId,mom.id);
 assert.equal(entry.submission.parents.find(p=>p.role==='sire').morph,'레드');
 assert.equal(ok.json().entryState.parents.length,3);
 const change=sire=>f.command({...body,slot:1,parents:{sire}});
 assert.equal((await change(pick(mom))).status,422);
 assert.equal((await change({...pick(one),selectedParentId:randomUUID()})).status,422);
 await save({...one,name:'크림2'},1);
 assert.equal((await change(pick(one))).status,409);
 const edited=await change({...pick(two),name:'다른 이름'});
 assert.equal(edited.status,200,edited.body);
 assert.notEqual(edited.json().reservations[0].entries[1].sireId,two.id);
 f.restart();
 const reopened=(await f.get()).json();
 assert.equal(reopened.entryState.parents.find(p=>p.id===two.id).name,'크림');
 assert.equal(reopened.reservations[0].entries[0].sireId,two.id);
 assert.equal(reopened.reservations[0].entries[0].damId,mom.id);
 assert.equal(reopened.reservations[0].entries[1].submission.parents[0].morph,'레드');
});
