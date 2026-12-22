'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const {
    CREWART_ROULETTE_OUTCOMES,
    chooseCrewartRouletteMultiplier,
    createPlatformApi,
    crewartAssignmentWeights,
    floorContribution
} = require('../platform-api');
const { normalizeChannel } = require('../platform-core');
const { createCrewartHouseService } = require('../crewart-house-service');
const {CheckoutNotificationService} = require('../checkout-notifications');

test('P4 settings have independent CAS, preserve auction state and survive stale generic editor saves',async()=>{
 const repository=new MemoryRepository(),api=createPlatformApi({repository}),base='/api/platform/channels/alpha',path=base+'/broadcast-background-settings';
 await repository.upsertRecord('alpha','item',{id:'p4-live',name:'A01',status:'live'});
 await repository.upsertRecord('alpha','broadcast',{id:'state',mode:'live',activeItemId:'p4-live',page:2,hostName1:'진행자',layoutPlacements:{}});
 const items=JSON.stringify(await repository.listRecords('alpha','item'));
 assert.equal((await call(api,'GET',path,null,'')).status,401);
 assert.equal((await call(api,'PUT',path,{settings:{page4GuestsOn:true},expectedVersion:0},'')).status,401);
 const initial=(await call(api,'GET',path)).json();assert.equal(initial.version,0);assert.equal(initial.settings.page4CenterX,50);assert.equal(initial.settings.page4GuestsOn,false);
 assert.deepEqual(initial.settings.page4Placements.guests,{x:50,y:6,width:90,fontScale:1});
 assert.equal((await call(api,'PUT',path,{settings:{page4GuestsOn:true}})).status,422);
 const changed=await call(api,'PUT',path,{expectedVersion:0,settings:{page4BackgroundOn:false,page4GuestsOn:true,page4GuestNames:'첫 업체\n둘째 업체',page4CenterWidth:500,page4FontScale:0.1,mode:'sold',activeItemId:'bad'}});
 assert.equal(changed.status,200);assert.equal(changed.json().version,1);assert.equal(changed.json().settings.page4CenterWidth,60);assert.equal(changed.json().settings.page4FontScale,0.5);
 assert.equal((await call(api,'PUT',path,{expectedVersion:0,settings:{page4GuestsOn:false}})).status,409);
 await call(api,'PUT',base+'/broadcast-state',{page2NoteOn:false,page4GuestsOn:false,page4GuestNames:'stale',page4Version:0});
 const saved=(await call(api,'GET',path)).json();assert.equal(saved.version,1);assert.equal(saved.settings.page4GuestsOn,true);assert.equal(saved.settings.page4GuestNames,'첫 업체\n둘째 업체');
 const state=await repository.getRecord('alpha','broadcast','state');assert.equal(state.mode,'live');assert.equal(state.activeItemId,'p4-live');assert.equal(state.page,2);assert.equal(state.hostName1,'진행자');assert.equal(state.page2NoteOn,false);
 const restarted=createPlatformApi({repository});assert.deepEqual((await call(restarted,'GET',path)).json(),saved);
 const placementSave=await call(api,'PUT',path,{expectedVersion:1,settings:{page4Placements:{brand:{x:12,y:20,width:22,fontScale:1.4},region:{x:72,y:25,width:20,fontScale:.8},guests:{x:50,y:4,width:70,fontScale:1.1},unknown:{x:100}}}});
 assert.equal(placementSave.status,200);const placed=placementSave.json();assert.equal(placed.version,2);assert.deepEqual(Object.keys(placed.settings.page4Placements),['brand','region','guests']);assert.equal(placed.settings.page4Placements.region.x,72);
 await call(api,'PUT',base+'/broadcast-state',{page4Placements:{guests:{x:1,y:99}}});const reloaded=(await call(api,'GET',path)).json();assert.deepEqual(reloaded.settings,placed.settings);assert.equal(reloaded.version,placed.version);
 const publicState=(await call(api,'GET',base+'/broadcast?page=1',null,'')).json().state;assert.equal(publicState.page4GuestNames,saved.settings.page4GuestNames);
 assert.equal((await call(api,'GET','/api/platform/channels/beta/broadcast-background-settings')).json().version,0);
 assert.equal(JSON.stringify(await repository.listRecords('alpha','item')),items);assert.equal((await repository.listRecords('alpha','notification')).length,0);
});

test('P4 logo catalog is read-only, channel-scoped and never publishes private vendor fields',async()=>{
 const repository=new MemoryRepository(),api=createPlatformApi({repository}),base='/api/platform/channels/alpha';
 await repository.upsertRecord('alpha','vendor',{id:'p4-company',name:'참가 업체',active:true,logoUrl:'/company.webp',phone:'01012345678',businessRegistrationNumber:'1234567890',bankAccount:'private-account'});
 await repository.upsertRecord('alpha','vendor',{id:'p4-away',name:'불참 업체',active:false,logoUrl:'/away.webp'});
 await repository.upsertRecord('beta','vendor',{id:'p4-other',name:'다른 방송',active:true,logoUrl:'/other.webp'});
 const before=JSON.stringify(await repository.listRecords('alpha','vendor'));
 const admin=(await call(api,'GET',base+'/broadcast-background-settings')).json(),publicData=(await call(api,'GET',base+'/broadcast?page=1',null,'')).json();
 assert.deepEqual(admin.page4Vendors,[{id:'p4-company',name:'참가 업체',logoUrl:'/company.webp'}]);assert.deepEqual(publicData.page4Vendors,admin.page4Vendors);
 assert.doesNotMatch(JSON.stringify(publicData.page4Vendors),/01012345678|1234567890|private-account|p4-away|p4-other/);
 assert.equal(JSON.stringify(await repository.listRecords('alpha','vendor')),before);assert.equal((await repository.listRecords('alpha','notification')).length,0);
});

test('number label planning is admin-only, independent of entries, immutable and isolated from auction data',async()=>{
 const repository=new MemoryRepository(),api=createPlatformApi({repository});
 const path='/api/platform/channels/alpha/number-label-plans';
 const body={date:'2026-10-26',requestId:'number-label-test-0001',title:'현장 번호',parts:[{name:'1부',prefix:'A',start:1,vendors:[{company:'새 업체',count:2}]}]};
 await repository.upsertRecord('alpha','item',{id:'live',name:'A01',status:'live'});
 await repository.upsertRecord('alpha','vendor',{id:'v',name:'업체',phone:'01012345678'});
 const before=await repository.listRecords('alpha','item');
 assert.equal((await call(api,'POST',path,body,'')).status,401);
 assert.equal((await call(api,'GET',path+'?date=2026-10-26',null,'')).status,401);
 assert.equal((await call(api,'POST',path,body)).status,200);
 const read=(await call(api,'GET',path+'?date=2026-10-26')).json();assert.equal(read.plans[0].labels.length,2);assert.doesNotMatch(JSON.stringify(read),/01012345678/);
 assert.equal((await call(api,'POST',path,body)).json().plan.id,read.plans[0].id);
 assert.equal((await call(api,'GET',path+'?date=2026-10-28')).json().plans.length,0);
 assert.equal((await call(api,'GET','/api/platform/channels/beta/number-label-plans?date=2026-10-26')).json().plans.length,0);
 assert.equal((await call(api,'GET',path)).status,422);
 assert.deepEqual(await repository.listRecords('alpha','item'),before);assert.equal((await repository.listRecords('alpha','notification')).length,0);
});

test('number label import lists only this round participants and exposes names only',async()=>{
 const repository=new MemoryRepository();
 await repository.saveCatalog([{id:'national-cre',name:'전크자',status:'active'},{id:'national-cre-20261026',name:'경북',status:'active',nationalRound:{parentId:'national-cre',date:'2026-10-26'}}].map(normalizeChannel));
 await repository.upsertRecord('national-cre','vendor',{id:'a',name:'경북업체',broadcastRegion:'대구·경북',phone:'01012345678'});
 await repository.upsertRecord('national-cre','vendor',{id:'b',name:'경남업체',broadcastRegion:'부산·울산·경남'});
 await repository.upsertRecord('national-cre','setting',{id:'national-cycle-config',mode:'regional-cycle-v1'});
 await repository.upsertRecord('national-cre-20261026','vendor',{id:'a',name:'경북업체'});
 await repository.upsertRecord('national-cre-20261026','vendor',{id:'x',name:'비활성',active:false});
 const api=createPlatformApi({repository}),get=async(c,d)=>(await call(api,'GET','/api/platform/channels/'+c+'/number-label-plans?date='+d)).json();
 const child=await get('national-cre-20261026','2026-10-26');assert.deepEqual(child.roundVendors,[{name:'경북업체'}]);assert.equal(child.vendors.length,2);assert.doesNotMatch(JSON.stringify(child),/01012345678/);
 assert.deepEqual((await get('national-cre','2026-10-26')).roundVendors,[{name:'경북업체'}]);
 assert.deepEqual((await get('national-cre','2026-10-28')).roundVendors,[{name:'경남업체'}]);
});

test('retired countdown display accepts old clients without storage, revisions or auction locks',async()=>{
 const repository=new MemoryRepository(),api=createPlatformApi({repository});
 const path='/api/platform/channels/alpha';
 const item={id:'count-item',name:'A01',status:'live'};
 const state={id:'state',mode:'live',activeItemId:item.id};
 await repository.upsertRecord('alpha','item',item);await repository.upsertRecord('alpha','broadcast',state);
 const before=JSON.stringify([...repository.records]);
 const signal={sessionId:'test-desktop-123456',sequence:1,itemId:item.id,running:true};
 assert.equal((await call(api,'PUT',path+'/countdown-display',signal,'')).status,401);
 const read=async()=>(await call(api,'GET',path+'/broadcast?page=2',null,'')).json();
 const revision=(await read()).revision;
 const getRecord=repository.getRecord.bind(repository);
 repository.getRecord=async()=>{throw Error('retired heartbeat must not read auction state');};
 for(const channel of ['alpha','beta']){
  const replies=await Promise.all([signal,signal,{...signal,sequence:3,running:false},{...signal,sequence:2}].map(body=>call(api,'PUT','/api/platform/channels/'+channel+'/countdown-display',body)));
  for(const reply of replies){assert.equal(reply.status,200);assert.deepEqual(reply.json(),{disabled:true});}
 }
 repository.getRecord=getRecord;
 assert.equal((await read()).state.countdownDisplay,null);
 assert.equal((await read()).revision,revision);
 assert.equal(JSON.stringify([...repository.records]),before);
 const restarted=createPlatformApi({repository});
 assert.equal((await call(restarted,'GET',path+'/broadcast?page=2',null,'')).json().state.countdownDisplay,null);
 const html=require('node:fs').readFileSync(require.resolve('../public/auction-live.html'),'utf8');
 assert.doesNotMatch(html,/broadcast-countdown\.(?:js|css)|CreoBroadcastCountdown/);
});

test('explicit countdown start notice is admin-only, ephemeral and leaves auction records unchanged',async()=>{
 const repository=new MemoryRepository();let now=1000;const api=createPlatformApi({repository,bookingNow:()=>now});
 const path='/api/platform/channels/alpha',item={id:'start-item',name:'A01',status:'live'};
 await repository.upsertRecord('alpha','item',item);
 await repository.upsertRecord('alpha','broadcast',{id:'state',mode:'live',activeItemId:item.id});
 const before=JSON.stringify([...repository.records]);
 const signal={notice:'start',sessionId:'desktop-start-123456',sequence:1,itemId:item.id,running:true};
 const read=async(page=2)=>(await call(api,'GET',path+'/broadcast?page='+page,null,'')).json();
 const revision=(await read()).revision;
 assert.equal((await call(api,'PUT',path+'/countdown-display',signal,'')).status,401);
 const replies=await Promise.all([signal,signal].map(body=>call(api,'PUT',path+'/countdown-display',body)));
 assert.deepEqual(replies.map(r=>r.json().duplicate),[false,true]);
 const publicData=await read();assert.ok(publicData.revision>revision);assert.ok(publicData.state.countdownStart.eventId);
 assert.doesNotMatch(JSON.stringify(publicData.state.countdownStart),/desktop-start|sessionId|sequence/);
 assert.equal((await read(1)).state.countdownStart,null);assert.equal((await read(3)).state.countdownStart,null);
 assert.equal((await call(api,'GET','/api/platform/channels/beta/broadcast?page=2',null,'')).json().state.countdownStart,null);
 now+=3001;assert.equal((await read()).state.countdownStart,null);
 await call(api,'PUT',path+'/countdown-display',signal);assert.equal((await read()).state.countdownStart,null);
 await call(api,'PUT',path+'/countdown-display',{...signal,sequence:3,running:false});
 assert.equal((await call(api,'PUT',path+'/countdown-display',{...signal,sequence:2})).json().duplicate,true);
 const expiredRevision=(await read()).revision;
 for(const sequence of [4,5,6]){
  const resumed=(await call(api,'PUT',path+'/countdown-display',{...signal,sequence})).json();
  assert.equal(resumed.changed,false);
  const next=await read();assert.equal(next.state.countdownStart,null);assert.equal(next.revision,expiredRevision);
 }
 assert.equal(JSON.stringify([...repository.records]),before);
 const restarted=createPlatformApi({repository});assert.equal((await call(restarted,'GET',path+'/broadcast?page=2',null,'')).json().state.countdownStart,null);
});

test('Grand Palace P2 keeps an item-scoped closing rim beyond the one-shot notice and tears it down before a rapid reopen',async()=>{
 const repository=new MemoryRepository();let now=1000;
 repository.catalog.channels[0].broadcastTheme='material-grand-palace';
 const api=createPlatformApi({repository,bookingNow:()=>now});
 const path='/api/platform/channels/alpha';
 const item={id:'draw-34',lotNumber:34,name:'A34',status:'live'};
 await repository.upsertRecord('alpha','item',item);
 await repository.upsertRecord('alpha','broadcast',{id:'state',mode:'live',activeItemId:item.id});
 const before=JSON.stringify([...repository.records]);
 const send=(sequence,running=true,patch={})=>call(api,'PUT',path+'/countdown-display',{
  notice:'start',sessionId:'test-publisher-20261223',sequence,itemId:item.id,running,...patch
 });
 const read=async(page=2,server=api)=>(await call(server,'GET',path+'/broadcast?page='+page,null,'')).json();
 const transition=async(status,mode)=>{
  const res=await call(api,'PUT',path+'/auction-transition',{itemId:item.id,status,mode});
  assert.equal(res.status,200,res.body);
 };
 assert.equal((await read()).state.countdownClosingItemId,null);
 const [first,dup]=await Promise.all([send(1),send(1)]);
 assert.equal(first.json().changed,true);assert.equal(dup.json().duplicate,true);
 const initial=await read();
 assert.equal(initial.state.countdownClosingItemId,item.id);
 assert.ok(initial.state.countdownStart.eventId);
 assert.doesNotMatch(JSON.stringify(initial),/test-publisher-20261223/);
 for(const page of [1,3,0])assert.equal((await read(page)).state.countdownClosingItemId,null);
 now+=9500;
 for(const seq of [2,3,4])assert.equal((await send(seq)).json().changed,false);
 const extended=await read();assert.equal(extended.revision,initial.revision);
 assert.equal(extended.state.countdownClosingItemId,item.id);assert.equal(extended.state.countdownStart,null);
 assert.equal((await send(4,false)).json().duplicate,true);
 assert.equal((await send(5,false,{phase:'locked'})).json().changed,false);
 assert.equal((await read()).state.countdownClosingItemId,item.id);
 assert.equal((await send(6,false,{phase:'cancelled'})).json().changed,true);
 assert.equal((await read()).state.countdownClosingItemId,null);
 assert.equal((await send(7)).json().changed,true);
 assert.equal((await read()).state.countdownStart,null);
 assert.equal((await read(2,createPlatformApi({repository}))).state.countdownClosingItemId,null);
 assert.equal(JSON.stringify([...repository.records]),before);
 await transition('passed','standby');await transition('live','live');
 assert.equal((await read()).state.countdownClosingItemId,null);
 assert.equal((await send(6)).json().duplicate,true);
 assert.equal((await send(8)).json().changed,true);
 const second=await read();assert.notEqual(second.state.countdownStart.eventId,initial.state.countdownStart.eventId);
 assert.equal((await send(9,true,{itemId:'draw-33'})).status,409);
 assert.equal((await read()).state.countdownClosingItemId,item.id);
});

test('gala accepts verified legacy packets without re-reading items and persists only the P2 switch',async()=>{
 const repository=new MemoryRepository();
 repository.catalog.channels[0].broadcastTheme='material-grand-palace';
 const api=createPlatformApi({repository,bookingNow:()=>1500});
 const path='/api/platform/channels/alpha',lot={id:'draw-17',name:'A17',status:'live'};
 await repository.upsertRecord('alpha','item',lot);
 await repository.upsertRecord('alpha','broadcast',{id:'state',mode:'live',activeItemId:lot.id,page2ParentsOn:false});
 const before=JSON.stringify([...repository.records]);
 const signal={sessionId:'legacy-publisher-12345',sequence:1,itemId:lot.id,running:true};
 const send=async(patch={})=>(await call(api,'PUT',path+'/countdown-display',{...signal,...patch})).json();
 const read=async(server=api)=>(await call(server,'GET',path+'/broadcast?page=2',null,'')).json();
 assert.deepEqual(await send(),{disabled:true});
 const initial=await read();
 assert.equal(initial.state.page2ClosingOn,true);
 assert.equal((await call(api,'PUT',path+'/countdown-display',signal,'')).status,401);
 assert.deepEqual(await send({itemId:'draw-16'}),{disabled:true});
 assert.deepEqual(await send({notice:'unknown'}),{disabled:true});
 assert.equal((await read()).revision,initial.revision);
 const getRecord=repository.getRecord;
 repository.getRecord=()=>{throw new Error('legacy updates must use only the cached lot');};
 try{
  assert.equal((await send()).changed,true);
  assert.equal((await send()).duplicate,true);
  for(let sequence=2;sequence<=20;sequence++)assert.equal((await send({sequence})).changed,false);
  assert.equal((await send({sequence:21,running:false})).changed,false);
 }finally{repository.getRecord=getRecord;}
 const live=await read();
 assert.equal(live.revision,initial.revision+1);
 assert.equal(live.state.countdownClosingItemId,lot.id);
 assert.ok(live.state.countdownStart.eventId);
 assert.equal(JSON.stringify([...repository.records]),before);
 const edit=async on=>{
  const res=await call(api,'PUT',path+'/broadcast-state',{page2ClosingOn:on});
  assert.equal(res.status,200,res.body);
  const {state}=await read();
  assert.equal(state.page2ClosingOn,on);assert.equal(state.page2ParentsOn,false);
  assert.equal(state.countdownClosingItemId,lot.id);
  assert.equal(state.countdownStart.eventId,live.state.countdownStart.eventId);
 };
 await edit(false);
 const restarted=await read(createPlatformApi({repository}));
 assert.equal(restarted.state.page2ClosingOn,false);
 assert.equal(restarted.state.countdownClosingItemId,null);
 await edit(true);
 assert.deepEqual(await repository.getRecord('alpha','item',lot.id),{...lot,channelId:'alpha'});
});

test('broadcast pricing updates are channel scoped, survive restart and never change auction or notices',async()=>{
 const repository=new MemoryRepository();let api=createPlatformApi({repository});
 const path='/api/platform/channels/alpha';
 await repository.upsertRecord('alpha','item',{id:'pricing-item',name:'A11',status:'live',startPrice:50000,note:'SPT 아잔틱 · PCR',attributes:{bid_log:[{name:'가상 입찰자',amount:10}]}});
 await repository.upsertRecord('alpha','broadcast',{id:'state',mode:'live',activeItemId:'pricing-item'});
 const item=structuredClone(await repository.getRecord('alpha','item','pricing-item'));
 const state=structuredClone(await repository.getRecord('alpha','broadcast','state'));
 const read=async()=> (await call(api,'GET',path+'/broadcast?page=2',null,'')).json();
 const first=await read();assert.equal(first.pricing.bidUnitManwon,0);
 assert.equal((await call(api,'PUT',path+'/broadcast-config',{patch:{auction_bid_unit_manwon:'5'}},'')).status,401);
 const writes=await Promise.all([
  call(api,'PUT',path+'/broadcast-config',{patch:{auction_bid_unit_manwon:'5'}}),
  call(api,'PUT',path+'/broadcast-config',{patch:{unrelated:'keep',private_fixture:'never publish'}})
 ]);assert.ok(writes.every(r=>r.status===200));
 assert.equal((await read()).pricing.bidUnitManwon,5);assert.ok((await read()).revision>first.revision);
 api=createPlatformApi({repository});
 const restarted=await read();assert.deepEqual(restarted.pricing,{bidUnitManwon:5});assert.doesNotMatch(JSON.stringify(restarted),/never publish/);
 assert.equal((await call(api,'GET','/api/platform/channels/beta/broadcast?page=2',null,'')).json().pricing.bidUnitManwon,0);
 for(const value of ['10','0','not-a-number','-5']){
  for(let i=0;i<2;i++)assert.equal((await call(api,'PUT',path+'/broadcast-config',{patch:{auction_bid_unit_manwon:value}})).status,200);
  assert.equal((await read()).pricing.bidUnitManwon,value==='10'?10:0);
 }
 assert.equal((await call(api,'GET',path+'/broadcast-config')).json().config.unrelated,'keep');
 assert.deepEqual(await repository.getRecord('alpha','item','pricing-item'),item);
 assert.deepEqual(await repository.getRecord('alpha','broadcast','state'),state);
 assert.equal((await repository.listRecords('alpha','notification')).length,0);
});

test('P2 text sizing persists through partial saves and restart without moving the live auction',async()=>{
 const repository=new MemoryRepository();let api=createPlatformApi({repository});
 await repository.upsertRecord('alpha','item',{id:'current',name:'A01',status:'live',attributes:{bid_log:[{name:'가상 입찰자',amount:12}]}});
 await repository.upsertRecord('alpha','broadcast',{id:'state',mode:'live',activeItemId:'current',page2Ticker:'기존 자막'});
 const item=structuredClone(await repository.getRecord('alpha','item','current'));
 const box={x:4,y:78,width:73,height:9,fontScale:1.5,opacity:100,visible:true};
 const placements={'p2-info':{...box,autoWidth:true},'p2-bidders':{...box,autoWidth:false},'p2-photo':{...box,autoWidth:true},'p2-price':{...box,autoWidth:'false'}};
 const url='/api/platform/channels/alpha';
 assert.equal((await call(api,'PUT',url+'/broadcast-state',{layoutPlacements:placements},'')).status,401);
 for(let i=0;i<2;i++)assert.equal((await call(api,'PUT',url+'/broadcast-state',{layoutPlacements:placements})).status,200);
 await call(api,'PUT',url+'/broadcast-state',{page2NoteOn:false});
 api=createPlatformApi({repository});
 const data=(await call(api,'GET',url+'/broadcast?page=2',null,'')).json();
 assert.deepEqual(data.state.layoutPlacements['p2-info'],{...box,autoWidth:true});
 assert.deepEqual(data.state.layoutPlacements['p2-bidders'],{...box,autoWidth:false});
 assert.deepEqual(data.state.layoutPlacements['p2-photo'],box);
 assert.deepEqual(data.state.layoutPlacements['p2-price'],box);
 assert.equal(data.state.mode,'live');assert.equal(data.state.activeItemId,'current');assert.equal(data.state.page2Ticker,'기존 자막');
 assert.deepEqual(await repository.getRecord('alpha','item','current'),item);
 assert.equal((await call(api,'GET','/api/platform/channels/beta/broadcast?page=2',null,'')).json().state.layoutPlacements?.['p2-info'],undefined);
});

test('a stale settings screen saves its changed text after the auction advances without replaying the old item',async()=>{
 const repository=new MemoryRepository();let api=createPlatformApi({repository});
 const path='/api/platform/channels/alpha';
 for(const [index,id] of ['first','second'].entries())await repository.upsertRecord('alpha','item',{id,name:id,lotNumber:index+1,status:'waiting'});
 await repository.upsertRecord('alpha','broadcast',{id:'state',mode:'live',activeItemId:'first',hostName1:'원래 진행자',page2Ticker:'원래 자막'});
 const oldState=(await call(api,'GET',path+'/broadcast?page=2',null,'')).json().state;
 const draft=require('../public/studio-settings-draft').create({fields:['hostName1','page2Ticker'],write:async patch=>{const response=await call(api,'PUT',path+'/broadcast-state',patch);assert.equal(response.status,200);return response.json()}});
 draft.receive(oldState);draft.capture({...oldState,hostName1:'새 진행자'});
 const transition=await call(api,'PUT',path+'/auction-transition',{itemId:'second',mode:'live',status:'live'});assert.equal(transition.status,200,JSON.stringify(transition.json()));
 const items=structuredClone(await repository.listRecords('alpha','item'));
 await Promise.all([draft.save(),call(api,'PUT',path+'/broadcast-state',{page2Ticker:'다른 화면의 새 자막'})]);
 await draft.save();api=createPlatformApi({repository});
 const saved=(await call(api,'GET',path+'/broadcast?page=2',null,'')).json();
 assert.equal(saved.state.activeItemId,'second');assert.equal(saved.state.mode,'live');assert.equal(saved.state.hostName1,'새 진행자');assert.equal(saved.state.page2Ticker,'다른 화면의 새 자막');
 assert.deepEqual(await repository.listRecords('alpha','item'),items);assert.equal((await repository.listRecords('alpha','notification')).length,0);
 assert.notEqual((await call(api,'GET','/api/platform/channels/beta/broadcast?page=2',null,'')).json().state.hostName1,'새 진행자');
});

test('broadcast projects submitted hatch dates through refresh, next item, channel switch and restart without writing records', async () => {
    const repository = new MemoryRepository();
    await repository.upsertRecord('alpha', 'item', { id:'dated', name:'A01', status:'live', attributes:{checklist:'gender:F|weight:28', entry_traits:{hatchDate:'2026-07-14'}} });
    await repository.upsertRecord('alpha', 'item', { id:'plain', name:'A02', status:'waiting', attributes:{checklist:'gender:M|weight:20'} });
    await repository.upsertRecord('beta', 'item', { id:'dated', name:'B01', status:'live', attributes:{entry_traits:{hatchDate:'2025-12-18'}} });
    for (const channel of ['alpha', 'beta']) await repository.upsertRecord(channel, 'broadcast', {id:'state', mode:'live', activeItemId:'dated'});
    let api = createPlatformApi({repository});
    const read = async (channel = 'alpha') => {
        const response = await call(api, 'GET', `/api/platform/channels/${channel}/broadcast?page=2`, null, '');
        assert.equal(response.status, 200, response.body);
        return response.json();
    };
    const source = structuredClone([...repository.records]);
    const first = await read();
    assert.match(first.items[0].attributes.checklist, /birth:26\.07\.14/);
    for (const result of await Promise.all([read(), read()])) assert.deepEqual(result.items, first.items);
    assert.match((await read('beta')).items[0].attributes.checklist, /birth:25\.12\.18/);
    assert.deepEqual([...repository.records], source);
    const edit = await call(api, 'PUT', '/api/platform/channels/alpha/items/dated', {record:{name:'A01',lotNumber:1,status:'live',attributes:{checklist:'gender:F|weight:28',entry_traits:{hatchDate:'2026-07-15'}}}});
    assert.equal(edit.status, 200, edit.body);
    const updated = await read();
    assert.ok(updated.revision > first.revision);
    assert.match(updated.items[0].attributes.checklist, /birth:26\.07\.15/);
    assert.doesNotMatch(updated.items[0].attributes.checklist, /26\.07\.14/);
    api = createPlatformApi({repository});
    assert.match((await read()).items[0].attributes.checklist, /birth:26\.07\.15/);
    const next = await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-state', {mode:'live',activeItemId:'plain'});
    assert.equal(next.status, 200, next.body);
    const plain = await read();
    assert.equal(plain.state.activeItemId, 'plain');
    assert.doesNotMatch(plain.items.find(item => item.id === plain.state.activeItemId).attributes.checklist, /birth:/);
    assert.match((await read('beta')).items[0].attributes.checklist, /birth:25\.12\.18/);
    assert.equal((await repository.listRecords('alpha', 'notification')).length, 0);
});

test('new channels persist the selected theme and common layout without copying another auction',async(t)=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const {SQLitePlatformRepository}=require('../sqlite-platform-repository');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'creo-theme-channel-'));
 const options={dbPath:path.join(directory,'platform.sqlite'),adminSecret:'secret',startWorker:false};
 let repository=new SQLitePlatformRepository(options),api=createPlatformApi({repository});
 t.after(()=>{repository.close();fs.rmSync(directory,{recursive:true,force:true});});
 await repository.saveCatalog([normalizeChannel({id:'alpha',name:'알파',status:'active'})]);await repository.setActiveChannel('alpha');
 await repository.upsertRecord('alpha','item',{id:'old',name:'이전 경매',status:'sold',soldPrice:90000});
 const source=await repository.getRecord('alpha','item','old');
 const body={channel:{id:'new-pixel',name:'신규 픽셀',status:'active',broadcastTheme:'pixel',theme:require('../public/broadcast-palette').presets[0].theme},expectedVersion:(await repository.getCatalog()).version};
 assert.equal((await call(api,'POST','/api/platform/channels',body,'')).status,401);
 const created=await call(api,'POST','/api/platform/channels',body);assert.equal(created.status,201);
 assert.equal(created.json().channel.broadcastDefaults.layoutPreset,'standard-v1');
 assert.notEqual((await call(api,'POST','/api/platform/channels',body)).status,201);
 assert.equal((await repository.getCatalog()).channels.filter(c=>c.id==='new-pixel').length,1);
 assert.deepEqual(await repository.listRecords('new-pixel','item'),[]);
 const url='/api/platform/channels/new-pixel';
 const layout={'p2-waiting':{x:28,y:26,width:35,height:38,fontScale:1,opacity:80,visible:true}};
 assert.equal((await call(api,'PUT',url+'/broadcast-state',{layoutPlacements:layout,hostName1:'새 진행자',page2NoteOn:false})).status,200);
 await call(api,'PUT',url+'/broadcast-state',{page2Ticker:'새 자막'});
 repository.close();repository=new SQLitePlatformRepository(options);api=createPlatformApi({repository});
 const data=(await call(api,'GET',url+'/broadcast?page=2',null,'')).json();
 assert.equal(data.channel.broadcastTheme,'pixel');assert.equal(data.state.mode,'standby');assert.equal(data.items.length,0);
 assert.deepEqual(data.state.layoutPlacements['p2-waiting'],layout['p2-waiting']);
 assert.ok(data.state.layoutPlacements['p1-host-1']);assert.ok(data.state.layoutPlacements['p3-board']);
 assert.equal(data.state.page3BuyerRankingOn,true);assert.equal(data.state.page3VendorRankingOn,true);
 assert.equal(data.state.hostName1,'새 진행자');assert.equal(data.state.page2Ticker,'새 자막');
 assert.equal(data.state.page2NoteOn,false,'note visibility survives a partial save and SQLite restart');
 await call(api,'PUT',url+'/broadcast-state',{layoutPlacements:{}});
 const reset=(await call(api,'GET',url+'/broadcast?page=2',null,'')).json();
 assert.deepEqual(reset.state.layoutPlacements['p2-waiting'],require('../public/broadcast-profiles').STANDARD_LAYOUT['p2-waiting']);
 assert.equal(reset.state.hostName1,'새 진행자');
 const version=(await repository.getCatalog()).version;
 assert.equal((await call(api,'PUT',url,{channel:{broadcastTheme:'base'},expectedVersion:version})).status,200);
 assert.equal((await call(api,'PUT',url,{channel:{broadcastTheme:'pixel'},expectedVersion:version})).status,409);
 assert.equal((await call(api,'GET',url)).json().channel.broadcastTheme,'base');
 assert.deepEqual(await repository.getRecord('alpha','item','old'),source);
});

test('theme and palette save independently, survive restart, and do not touch live records or another channel',async()=>{
 const repository=new MemoryRepository();let api=createPlatformApi({repository});
 await repository.upsertRecord('alpha','item',{id:'live',status:'live',attributes:{bid_log:[{name:'입찰자',amount:3}]}});
 await repository.upsertRecord('alpha','broadcast',{id:'state',activeItemId:'live',mode:'live',layoutPlacements:{'p2-info':{x:20,width:65}}});
 const records=structuredClone([...repository.records]),beta=structuredClone(repository.catalog.channels[1]);
 const path='/api/platform/channels/alpha';
 assert.equal((await call(api,'PUT',path,{channel:{broadcastTheme:'pixel'}},'')).status,401);
 assert.equal((await call(api,'PUT',path,{channel:{broadcastTheme:'pixel'}})).status,200);
 const palette={primary:'#315fbb',secondary:'#8eb3ff',accent:'#dfebff'};
 assert.equal((await call(api,'PUT',path,{channel:{theme:palette}})).status,200);
 api=createPlatformApi({repository});
 const output=(await call(api,'GET',path+'/broadcast?page=2',null,'')).json();
 assert.equal(output.channel.broadcastTheme,'pixel');assert.equal(output.channel.theme.primary,palette.primary);
 assert.deepEqual([...repository.records],records);assert.deepEqual(repository.catalog.channels[1],beta);
 assert.equal((await call(api,'PUT',path,{channel:{broadcastTheme:'base'}})).status,200);
 assert.equal((await call(api,'GET',path)).json().channel.theme.primary,palette.primary);
});

test('broadcast summary options and parent placement survive partial saves and restart without changing auction state',async()=>{
 const repository=new MemoryRepository(),options={repository,adminSessionSecret:'summary-state-test'};let api=createPlatformApi(options);
 const path='/api/platform/channels/alpha/broadcast-state',body={page3On:true,page3VendorRankingOn:false,page3BuyerRankingOn:true,page3RankingInterval:17,page2ParentsOn:false,layoutPlacements:{'p2-parents':{x:79,y:46,width:17,height:40,opacity:70}}};
 assert.equal((await call(api,'PUT',path,body,'')).status,401);
 assert.equal((await call(api,'PUT',path,body)).status,200);
 assert.equal((await call(api,'PUT',path,body)).status,200);
 await call(api,'PUT',path,{hostName1:'진행자'});api=createPlatformApi(options);
 const broadcast=(await call(api,'GET','/api/platform/channels/alpha/broadcast?page=3',null,'')).json();
 assert.equal(broadcast.state.page3BuyerRankingOn,true);assert.equal(broadcast.state.page3VendorRankingOn,false);assert.equal(broadcast.state.page3RankingInterval,17);
 assert.equal(broadcast.state.page2ParentsOn,false);assert.equal(broadcast.state.layoutPlacements['p2-parents'].opacity,70);
 assert.equal(broadcast.state.mode,'standby');assert.equal(broadcast.items.length,0);
 assert.equal(await repository.getRecord('beta','broadcast','state'),null);
 await call(api,'PUT',path,{page3RankingInterval:999});assert.equal((await repository.getRecord('alpha','broadcast','state')).page3RankingInterval,60);
});
test('independent P2 vendor logo settings normalize defaults, blank values and zero without changing identity visibility',async()=>{
 const repository=new MemoryRepository(),api=createPlatformApi({repository}),path='/api/platform/channels/alpha/broadcast-state';
 const original=(await call(api,'PUT',path,{})).json().state;
 assert.equal(original.page2VendorLogoOn,true);assert.equal(original.page2VendorLogoOpacity,100);
 assert.equal((await call(api,'PUT',path,{page2VendorLogoOn:false,page2VendorLogoOpacity:0},'')).status,401);
 const hidden=(await call(api,'PUT',path,{page2InfoOn:false,page2VendorTagOn:false,page2VendorLogoOn:false,page2VendorLogoOpacity:0})).json().state;
 assert.equal(hidden.page2VendorLogoOn,false);assert.equal(hidden.page2VendorLogoOpacity,0);
 for(const [input,expected] of [[0,0],['0',0],[17,17],[100,100],[-5,0],[150,100],['',100],[null,100],['invalid',100]]){
  const response=await call(api,'PUT',path,{page2VendorLogoOpacity:input});assert.equal(response.status,200);const state=response.json().state;
  assert.equal(state.page2VendorLogoOpacity,expected);assert.equal(state.page2VendorLogoOn,false);assert.equal(state.page2InfoOn,false);assert.equal(state.page2VendorTagOn,false);
 }
 const visible=(await call(api,'PUT',path,{page2VendorLogoOn:true,page2VendorLogoOpacity:0})).json().state;
 assert.equal(visible.page2VendorLogoOn,true);assert.equal(visible.page2VendorLogoOpacity,0);assert.equal(visible.page2InfoOn,false);assert.equal(visible.page2VendorTagOn,false);
 for(const [input,expected] of [[false,false],['false',false],[0,false],['0',false],[true,true],['true',true],['',true],[null,true]]){const next=(await call(api,'PUT',path,{page2VendorLogoOn:input})).json().state;assert.equal(next.page2VendorLogoOn,expected);assert.equal(next.page2VendorLogoOpacity,0);}
 assert.equal(await repository.getRecord('beta','broadcast','state'),null);
});

test('P2 logo settings preserve live state and layer opacity through concurrent patches, failed saves and restart',async()=>{
 const repository=new MemoryRepository();let api=createPlatformApi({repository});const path='/api/platform/channels/alpha/broadcast-state';
 const item={id:'logo-live',name:'A01',status:'live',attributes:{bid_log:[{name:'가상입찰자',amount:10}]}};await repository.upsertRecord('alpha','item',item);
 const placement={x:84,y:40,width:12,height:20,fontScale:1,opacity:35,visible:true};
 await call(api,'PUT',path,{mode:'live',page:2,activeItemId:item.id,page2InfoOn:false,page2VendorTagOn:false,page2VendorLogoOn:true,layoutPlacements:{'p2-vendor-logo':placement}});
 const responses=await Promise.all([call(api,'PUT',path,{page2VendorLogoOn:false,page2VendorLogoOpacity:0}),call(api,'PUT',path,{page2Ticker:'별도 자막'}),call(api,'PUT',path,{page2VendorLogoOn:false,page2VendorLogoOpacity:0})]);
 assert.ok(responses.every(r=>r.status===200));const saved=await repository.getRecord('alpha','broadcast','state');
 assert.equal(saved.page2VendorLogoOn,false);assert.equal(saved.page2VendorLogoOpacity,0);assert.equal(saved.page2Ticker,'별도 자막');assert.deepEqual(saved.layoutPlacements['p2-vendor-logo'],placement);
 const write=repository.upsertRecord.bind(repository);repository.upsertRecord=async(channel,type,record)=>{if(channel==='alpha'&&type==='broadcast')throw Error('isolated logo save failure');return write(channel,type,record);};
 assert.equal((await call(api,'PUT',path,{page2VendorLogoOn:true,page2VendorLogoOpacity:90})).status,500);assert.deepEqual(await repository.getRecord('alpha','broadcast','state'),saved);repository.upsertRecord=write;
 api=createPlatformApi({repository});const reloaded=(await call(api,'GET','/api/platform/channels/alpha/broadcast?page=2',null,'')).json().state;
 assert.equal(reloaded.page2VendorLogoOn,false);assert.equal(reloaded.page2VendorLogoOpacity,0);assert.equal(reloaded.mode,'live');assert.equal(reloaded.page,2);assert.equal(reloaded.activeItemId,item.id);assert.deepEqual(reloaded.layoutPlacements['p2-vendor-logo'],placement);
 const p4='/api/platform/channels/alpha/broadcast-background-settings';assert.equal((await call(api,'PUT',p4,{expectedVersion:0,settings:{page4BrandOn:false}})).status,200);assert.equal((await call(api,'PUT',p4,{expectedVersion:0,settings:{page4BrandOn:true}})).status,409);
 const after=await repository.getRecord('alpha','broadcast','state');assert.equal(after.page2VendorLogoOn,false);assert.equal(after.page2VendorLogoOpacity,0);assert.deepEqual(after.layoutPlacements['p2-vendor-logo'],placement);
 assert.deepEqual(await repository.getRecord('alpha','item',item.id),{...item,channelId:'alpha'});assert.equal((await repository.listRecords('alpha','notification')).length,0);assert.equal(await repository.getRecord('beta','broadcast','state'),null);
});

test('note visibility saves are isolated, idempotent, and never advance or rewrite a live auction',async()=>{
 const repository=new MemoryRepository();let api=createPlatformApi({repository});
 const item={id:'running-note',status:'live',name:'A01',note:'원본 비고',attributes:{bid_log:[{name:'입찰자',amount:10}]}};
 await repository.upsertRecord('alpha','item',item);
 await repository.upsertRecord('alpha','broadcast',{id:'state',mode:'live',activeItemId:item.id,page2InfoOn:true});
 const original=structuredClone(await repository.getRecord('alpha','item',item.id));
 const path='/api/platform/channels/alpha/broadcast-state';
 assert.equal((await call(api,'PUT',path,{page2NoteOn:false},'')).status,401);
 for(const r of await Promise.all([call(api,'PUT',path,{page2NoteOn:false}),call(api,'PUT',path,{page2NoteOn:false})]))assert.equal(r.status,200);
 await call(api,'PUT',path,{page2Ticker:'새 자막'});api=createPlatformApi({repository});
 const state=(await call(api,'GET','/api/platform/channels/alpha/broadcast?page=2',null,'')).json().state;
 assert.equal(state.page2NoteOn,false);assert.equal(state.page2InfoOn,true);assert.equal(state.mode,'live');assert.equal(state.activeItemId,item.id);
 assert.deepEqual(await repository.getRecord('alpha','item',item.id),original);
 assert.equal(await repository.getRecord('beta','broadcast','state'),null);
 assert.equal((await call(api,'PUT',path,{page2NoteOn:true})).json().state.page2NoteOn,true);
});

test('console and parent placements retain independent size and opacity across save, duplicate and restart',async()=>{
 const repository=new MemoryRepository(),options={repository,adminSessionSecret:'console-layout-test'};let api=createPlatformApi(options);
 const item={id:'running',status:'live',attributes:{bid_log:[{name:'입찰자',amount:3}]}};
 await repository.upsertRecord('alpha','item',item);
 const originalItem=structuredClone(await repository.getRecord('alpha','item',item.id));
 const path='/api/platform/channels/alpha/broadcast-state';
 const box=(width,height,opacity)=>({x:12,y:40,width,height,fontScale:1,opacity,visible:true});
 const layoutPlacements={'p2-parents':box(17.5,33.3,70),'p1-frame':box(100,100,100),'p2-frame':box(100,100,40),'p3-frame':{...box(100,100,0),visible:false}};
 const payload={activeItemId:item.id,mode:'live',layoutPlacements};
 assert.equal((await call(api,'PUT',path,payload,'')).status,401);
 for(let i=0;i<2;i++)assert.equal((await call(api,'PUT',path,payload)).status,200);
 await call(api,'PUT',path,{hostName1:'진행자'});api=createPlatformApi(options);
 const state=(await call(api,'GET','/api/platform/channels/alpha/broadcast?page=2',null,'')).json().state;
 assert.deepEqual(state.layoutPlacements,layoutPlacements);
 assert.equal(state.activeItemId,item.id);assert.equal(state.mode,'live');
 assert.deepEqual(await repository.getRecord('alpha','item',item.id),originalItem);
 assert.equal(await repository.getRecord('beta','broadcast','state'),null);
});

test('public buyer rank identities separate matching names, preserve explicit winners, and stay private across channels',async()=>{
 const repository=new MemoryRepository(),options={repository,adminSessionSecret:'summary-identity-test'};let api=createPlatformApi(options);
 const item={status:'sold',soldPrice:30000,winnerAlias:'동명',winnerName:'동명',winnerPhone:'01011112222'};
 await repository.upsertRecord('alpha','item',{...item,id:'one'});await repository.upsertRecord('alpha','item',{...item,id:'two'});
 await repository.upsertRecord('alpha','item',{...item,id:'three',winnerPhone:'01033334444'});
 await repository.upsertRecord('beta','item',{...item,id:'one'});
 await repository.upsertRecord('alpha','item',{id:'manual',status:'sold',soldPrice:10000,winnerAlias:'지정 낙찰자',attributes:{bid_log:[{name:'다른 입찰자',phone:'01055556666',amount:2}]}});
 const read=async channel=>(await call(api,'GET','/api/platform/channels/'+channel+'/broadcast?page=3',null,'')).json();
 const data=await read('alpha'),byId=new Map(data.items.map(i=>[i.id,i]));
 assert.equal(byId.get('one').winnerPublicKey,byId.get('two').winnerPublicKey);assert.notEqual(byId.get('one').winnerPublicKey,byId.get('three').winnerPublicKey);
 assert.equal(byId.get('manual').winnerAlias,'지정 낙찰자');assert.doesNotMatch(JSON.stringify(data),/01011112222|01033334444|01055556666/);
 assert.notEqual((await read('beta')).items[0].winnerPublicKey,byId.get('one').winnerPublicKey);
 api=createPlatformApi(options);assert.equal((await read('alpha')).items.find(i=>i.id==='one').winnerPublicKey,byId.get('one').winnerPublicKey);
});

test('RTB projections include a fourth buyer, replace a displaced bid and never persist on pass, restart or sale',async()=>{
 const repository=new MemoryRepository(),id='rtb-20261215';
 await repository.saveCatalog([...repository.catalog.channels,normalizeChannel({id,name:id,status:'active',broadcastTheme:'material-rtb-signal'})]);
 const options={repository,adminSessionSecret:'rtb-projection-test'};
 let api=createPlatformApi(options);
 const read=async(page=2)=>{
  const res=await call(api,'GET','/api/platform/channels/'+id+'/broadcast?page='+page,null,'');
  assert.equal(res.status,200,res.body);return res.json();
 };
 const names=['하늘','바다','달빛','새벽'];
 const phone=i=>'0101111222'+i;
 const add=(key,record)=>repository.upsertRecord(id,'item',{id:key,name:key,...record});
 for(const [i,name] of names.entries())await add('A'+i,{status:'sold',winnerName:name,winnerPhone:phone(i),soldPrice:(5-i)*100000});
 const mode=mode=>repository.upsertRecord(id,'broadcast',{id:'state',mode,activeItemId:'B1'});
 const update=(bidLog,extra={})=>add('B1',{status:'live',bidLog,...extra});
 const base=names.slice(0,3).map((name,i)=>({name,total:(5-i)*100000}));
 const a={name:'새벽 / '+phone(3),bidder_key:'private-example',amount:39};
 const b={name:'달빛 / '+phone(2),amount_won:410000,amount:1};
 await mode('live');await update([a,{name:'낮은 입찰',amount:1}]);
 const unchanged=JSON.stringify([...repository.records]);
 const [first,duplicate,third]=await Promise.all([read(),read(),read(3)]);
 assert.deepEqual(first.buyerLeaders.amount,[{name:'새벽',total:590000,provisional:true},...base.slice(0,2)]);
 assert.deepEqual(first.buyerLeaders,duplicate.buyerLeaders);
 assert.doesNotMatch(JSON.stringify(first),/private-example|0101111222/);
 assert.equal(third.buyerLeaders,undefined);
 assert.deepEqual(require('../public/broadcast-summary').rankings(third.items,'buyer',id).map(r=>r.total),[500000,400000,300000,200000]);
 assert.equal(JSON.stringify([...repository.records]),unchanged);
 api=createPlatformApi(options);
 await update([a,b,b,a],{winnerPhone:phone(0)});
 assert.deepEqual((await read()).buyerLeaders.amount,[{name:'달빛',total:710000,provisional:true},...base.slice(0,2)]);
 await update([a]);assert.deepEqual((await read()).buyerLeaders,first.buyerLeaders);
 await update([a],{attributes:{checklist:'sale_mode:quiz'}});assert.deepEqual((await read()).buyerLeaders.amount,base);
 await update([{name:'무효',amount:'bad'}]);assert.deepEqual((await read()).buyerLeaders.amount,base);
 await update([a],{status:'passed'});assert.deepEqual((await read()).buyerLeaders.amount,base);
 await update([a]);await mode('standby');assert.deepEqual((await read()).buyerLeaders.amount,base);
 await mode('live');await update([a],{status:'sold',winnerName:'새벽',winnerPhone:phone(3),soldPrice:390000});
 const final=[{name:'새벽',total:590000},...base.slice(0,2)];
 assert.deepEqual((await read()).buyerLeaders.amount,final);
 await mode('sold');assert.deepEqual((await read()).buyerLeaders.amount,final);
});

test('RTB P2 returns a single bounded projection for rapidly rotating leaders and 100-bid windows',async t=>{
 const repository=new MemoryRepository(),id='rtb-20261215';
 await repository.saveCatalog([...repository.catalog.channels,normalizeChannel({id,name:id,status:'active',broadcastTheme:'material-rtb-signal'})]);
 const api=createPlatformApi({repository,adminSessionSecret:'rtb-burst-test'});
 const names=['여름','미리내','달빛','시냇물','구름','푸른숲','초록','가을'];
 for(let n=0;n<80;n++){
  const name=names[n%8];
  await repository.upsertRecord(id,'item',{id:'A'+n,name:'A'+n,status:'sold',soldPrice:100000,winnerName:name,
   bidLog:[{name,amount:10}]});
 }
 await repository.upsertRecord(id,'broadcast',{id:'state',mode:'live',activeItemId:'B1'});
 const samples=[],repeats=Number(process.env.RTB_API_CHECKS)||12;
 for(let n=0;n<repeats;n++){
  const bidLog=Array.from({length:100},(_,i)=>({name:names[(i+n)%8],amount:n+i+1}));
  await repository.upsertRecord(id,'item',{id:'B1',name:'B1',status:'live',bidLog});
  const start=performance.now();
  const res=await call(api,'GET','/api/platform/channels/'+id+'/broadcast?page=2',null,'');
  samples.push(performance.now()-start);
  assert.equal(res.status,200,res.body);
  const data=res.json(),rows=data.buyerLeaders.amount;
  assert.equal(data.items.length,1);assert.equal(data.items[0].bidLog.length,100);
  assert.equal(rows.length,3);assert.equal(rows.filter(r=>r.provisional).length,1);
  assert.deepEqual(rows[0],{name:bidLog.at(-1).name,total:1000000+(100+n)*10000,provisional:true});
  assert.ok(rows.slice(1).every(row=>row.total===1000000));
 }
 if(process.env.RTB_API_CHECKS){
  samples.sort((a,b)=>a-b);
  t.diagnostic(JSON.stringify({requests:repeats,p95:samples[Math.ceil(repeats*.95)-1],max:samples.at(-1)}));
 }
});

test('C-LAB throne P2 returns only two confirmed top threes with P3 identity and round scope', async () => {
    const repository = new MemoryRepository(), id = 'clab-1220', other = 'clab-1210';
    const theme = 'material-clab-throne', date = '2026-12-20';
    await repository.saveCatalog([...repository.catalog.channels, ...[id, other].map(channelId =>
        normalizeChannel({ id: channelId, name: channelId, status:'active', broadcastTheme:theme,
            shippingDefaults:{deliverySchedule:{auctionDate:date}} }))]);
    const options = {repository,adminSessionSecret:'isolated-throne-p2'};
    let api = createPlatformApi(options);
    const read = async (page=2,channel=id) => {
        const res=await call(api,'GET','/api/platform/channels/'+channel+'/broadcast'+(page?'?page='+page:''),null,'');
        assert.equal(res.status,200,res.body);
        return res.json();
    };
    const add=(lot,winnerName,soldPrice,patch={})=>repository.upsertRecord(id,'item',
        {id:lot,name:lot,status:'sold',winnerName,soldPrice,attributes:{broadcastDate:date},...patch});
    const first={winnerPhone:'01011112222'},namesake={winnerPhone:'01033334444'};
    await add('A01','동명',300000,{...first,vendorId:'one'});
    await add('B01','동명',240000,{...first,vendorId:'two'});
    await add('A02','동명',480000,namesake);
    await add('A03','',515000,{winnerAlias:'private-key',attributes:{
        bid_log:[{bidder_key:'private-key',name:'별빛 01055556666',amount:51.5}]}});
    for(const lot of ['A04','A05','A06'])await add(lot,'다온',100000);
    for(const lot of ['B02','B03'])await add(lot,'수림',110000);
    await add('zero','수림',0);
    for(const [lot,patch] of Object.entries({
        prior:{auctionArchiveId:'old'},date:{attributes:{broadcastDate:'2026-12-10'}},
        moved:{attributes:{roundTargetChannelId:other}},held:{participationHold:true},
        passed:{status:'passed'},cancelled:{status:'cancelled'},waiting:{status:'waiting'}
    }))await add(lot,'제외 대상',9900000,patch);
    await add('live','진행 중',9900000,{status:'live',bidLog:[{name:'가상 입찰자',amount:990}]});
    await repository.upsertRecord(id,'broadcast',{id:'state',mode:'live',activeItemId:'live'});
    const empty={amount:[],count:[]};
    assert.deepEqual((await read(2,other)).buyerLeaders,empty);
    await repository.upsertRecord(other,'item',{id:'A01',status:'sold',winnerName:'타 방송',soldPrice:4000000});
    const before=JSON.stringify([...repository.records]);
    const expected={
        amount:[{name:'동명',total:540000},{name:'별빛',total:515000},{name:'동명',total:480000}],
        count:[{name:'다온',count:3},{name:'동명',count:2},{name:'수림',count:2}]
    };
    const [p2,repeat,p3]=await Promise.all([read(),read(),read(3)]);
    assert.deepEqual(p2.items.map(item=>item.id),['live']);
    assert.deepEqual(p2.buyerLeaders,expected);
    assert.deepEqual(repeat.buyerLeaders,expected);
    const board=require('../public/broadcast-summary').buyerLeaders(p3.items,id);
    assert.deepEqual(board.amount.map(({name,total})=>({name,total})),expected.amount);
    assert.deepEqual(board.count.map(({name,count})=>({name,count})),expected.count);
    assert.doesNotMatch(JSON.stringify(p2.buyerLeaders),/private-key|buyer_|010\d{8}|provisional|타 방송|제외 대상/);
    for(const page of [p3,await read(1),await read(0),await read(2,'alpha')])assert.equal(page.buyerLeaders,undefined);
    api=createPlatformApi(options);
    assert.deepEqual((await read()).buyerLeaders,expected);
    assert.equal(JSON.stringify([...repository.records]),before);
    await add('B01','동명',240000,{...first,status:'live'});
    const reopened=(await read()).buyerLeaders;
    assert.equal(reopened.amount[0].name,'별빛');
    assert.deepEqual(reopened.count[1],{name:'수림',count:2});
    await add('B01','동명',240000,first);
    assert.deepEqual((await read()).buyerLeaders,expected);
});

test('RTB P2 ranks current-round winners by total with P3 identity, without expanding the active item payload', async () => {
    const repository = new MemoryRepository(), theme = 'material-rtb-signal';
    const id = 'rtb-20261215', sibling = 'rtb-20261222';
    await repository.saveCatalog([...repository.catalog.channels, ...[id, sibling].map(channelId =>
        normalizeChannel({ id: channelId, name: channelId, status: 'active', broadcastTheme: theme }))]);
    const options = { repository, adminSessionSecret: 'rtb-summary-test' };
    let api = createPlatformApi(options);
    const read = async (channelId = id, page = 2) => {
        const res = await call(api, 'GET', '/api/platform/channels/' + channelId + '/broadcast?page=' + page, null, '');
        assert.equal(res.status, 200, res.body);
        return res.json();
    };
    const add = (key, winnerName, soldPrice, extra = {}) => repository.upsertRecord(id, 'item',
        { id: key, name: key, status: 'sold', soldPrice, winnerName, ...extra });
    const first = { winnerPhone: '01011112222' };
    await add('A01', '동명', 300000, { ...first, vendorId: 'a' });
    await add('B01', '동명', 240000, { ...first, vendorId: 'b' });
    await add('A02', '동명', 390000, { winnerPhone: '01033334444' });
    await add('A03', '', 410000, { winnerAlias:'private-key', attributes: {
        bid_log: [{ name: '별빛 01055556666', bidder_key: 'private-key', amount: 41 }] } });
    await add('A04', '다음', 380000);
    await add('A05', '', 900000, { winnerAlias:'unpublished-key', attributes: {
        bid_log: [{ bidder_key:'unpublished-key', amount:90 }] } });
    await add('A06', '보류', 900000, { participationHold:true });
    await add('A07', '이전', 900000, { auctionArchiveId:'prior' });
    await add('A08', '유찰', 900000, { status:'passed' });
    await add('A09', '취소', 900000, { status:'cancelled' });
    await add('A10', '진행', 900000, { status:'live' });
    await add('A11', '', 900000, { attributes:{bid_log:[{name:'미확정 입찰자',amount:90}]} });
    await repository.upsertRecord(sibling, 'item', {id:'A01', winnerName:'다른 방송', status:'sold', soldPrice:2000000});
    const before = JSON.stringify([...repository.records]);
    const expected = [{name:'동명',total:540000},{name:'별빛',total:410000},{name:'동명',total:390000}];
    const [current, duplicate, p3] = await Promise.all([read(), read(), read(id, 3)]);
    assert.deepEqual(current.items.map(i => i.id), ['A10']);
    assert.deepEqual(current.buyerLeaders, {amount:expected});
    assert.deepEqual(duplicate.buyerLeaders, current.buyerLeaders);
    assert.deepEqual(require('../public/broadcast-summary').buyerLeaders(p3.items, id).amount.map(({name,total}) => ({name,total})), expected);
    assert.doesNotMatch(JSON.stringify(current), /private-key|unpublished-key|010\d{8}|다른 방송/);
    assert.equal(p3.buyerLeaders, undefined);
    assert.equal((await read(id, 1)).buyerLeaders, undefined);
    assert.equal((await read('alpha')).buyerLeaders, undefined);
    assert.deepEqual((await read(sibling)).buyerLeaders, {amount:[{name:'다른 방송',total:2000000}]});
    api = createPlatformApi(options);
    assert.deepEqual((await read()).buyerLeaders, current.buyerLeaders);
    assert.equal(JSON.stringify([...repository.records]), before);
    await add('B01', '동명', 240000, { ...first, status:'live' });
    assert.deepEqual((await read()).buyerLeaders.amount, [...expected.slice(1),{name:'다음',total:380000}]);
    await add('B01', '동명', 240000, first);
    assert.deepEqual((await read()).buyerLeaders.amount, expected);
    await repository.upsertRecord(sibling, 'item', {id:'A01',status:'cancelled',soldPrice:2000000});
    assert.deepEqual((await read(sibling)).buyerLeaders, {amount:[]});
});

test('public broadcast strips attached phones from live bids and sold names while retaining private records',async()=>{
 const repository=new MemoryRepository();
 const raw='가상업체 광주01012345678';
 const item={id:'attached-phone',lotNumber:1,name:'B01',status:'sold',soldPrice:350000,winnerName:raw,winnerAlias:raw,winnerPhone:'01012345678',attributes:{bid_log:JSON.stringify([{name:raw,bidder_key:'private-band-key',amount:35,time:'22:30'}])}};
 await repository.upsertRecord('alpha','item',item);
 await repository.upsertRecord('alpha','broadcast',{id:'state',activeItemId:item.id,mode:'sold',page:2});
 for(let repeat=0;repeat<2;repeat++){
  const api=createPlatformApi({repository}),response=await call(api,'GET','/api/platform/channels/alpha/broadcast?page=2',null,'');
  assert.equal(response.status,200);const data=response.json(),display=data.items.find(i=>i.id===item.id);
  assert.equal(display.bidLog[0].name,'가상업체 광주');assert.equal(display.winnerAlias,'가상업체 광주');
  assert.doesNotMatch(JSON.stringify(data),/01012345678|private-band-key/);
  assert.deepEqual(await repository.getRecord('alpha','item',item.id),{...item,channelId:'alpha'});
 }
});

test('public P2 hides written-out contacts in bid profiles, regions and RTB sold totals while preserving identities',async()=>{
 const repository=new MemoryRepository(), id='rtb-20261215';
 await repository.saveCatalog([...repository.catalog.channels,normalizeChannel({id,name:id,status:'active',broadcastTheme:'material-rtb-signal'})]);
 const names=['구미//가상//010둘둘0','[시험] 별빛 / 보령 / 0000 1111','가상.구미.공일공다섯여섯일곱여덟0000'];
 for(const [index,name] of names.entries()){
  const item={id:'lot'+index,lotNumber:index+1,name:'A0'+(index+1),status:'sold',soldPrice:100000*(index+1),
   winnerAlias:'internal-'+index,attributes:{bid_log:[{name,region:index===1?'보령':'구미//010둘둘0',bidder_key:'internal-'+index,amount:10*(index+1)}]}};
  await repository.upsertRecord(id,'item',item);
 }
 await repository.upsertRecord(id,'broadcast',{id:'state',activeItemId:'lot0',mode:'sold',page:2});
 const before=JSON.stringify([...repository.records]);
 const read=async page=>{
  const response=await call(createPlatformApi({repository,adminSessionSecret:'private-test'}),'GET','/api/platform/channels/'+id+'/broadcast?page='+page,null,'');
  assert.equal(response.status,200);
  assert.doesNotMatch(JSON.stringify(response.json()),/010둘|공일공|다섯여섯|0000 1111|internal-/);
  return response.json();
 };
 const [p2,p3,reload]=await Promise.all([read(2),read(3),read(2)]);
 assert.equal(p2.items[0].winnerAlias,'가상 구미');
 assert.equal(p2.items[0].bidLog[0].region,'구미');
 assert.deepEqual(p2.buyerLeaders.amount,[{name:'가상 구미',total:300000},{name:'[시험] 별빛 보령',total:200000},{name:'가상 구미',total:100000}]);
 assert.deepEqual(reload.buyerLeaders,p2.buyerLeaders);
 assert.equal(new Set(p3.items.map(i=>i.winnerPublicKey)).size,3);
 assert.equal(JSON.stringify([...repository.records]),before);
});

test('organizer link is durable, channel scoped and cannot grant auction or vendor management access',async()=>{
 const repository=new MemoryRepository(),route='/api/platform/channels/alpha/organizer-link';
 let api=createPlatformApi({repository});
 assert.equal((await call(api,'POST',route,{},'')).status,401);
 const links=await Promise.all([call(api,'POST',route,{}),call(api,'POST',route,{})]);
 assert.ok(links.every(r=>r.status===200));assert.equal(links[0].json().url,links[1].json().url);
 const code=new URL(links[0].json().url).pathname.split('/').at(-1),headers={'x-creo-organizer':code};
 assert.equal(code.length,24);assert.equal((await repository.listRecords('alpha','vendor')).length,0);
 api=createPlatformApi({repository});
 const access=await call(api,'POST','/api/platform/organizer-access',{code},'');assert.equal(access.status,200);assert.equal(access.json().channel.id,'alpha');
 const settlement='/api/platform/channels/alpha/organizer-shipping';
 assert.equal((await call(api,'GET',settlement,null,'',headers)).status,200);
 assert.equal((await call(api,'GET',settlement.replace('alpha','beta'),null,'',headers)).status,401);
 for(const path of ['/api/platform/channels/alpha/workspace','/api/platform/channels/alpha/organizer-link'])assert.equal((await call(api,'GET',path,null,'',headers)).status,401);
 assert.equal((await call(api,'POST','/api/platform/channels/alpha/items',{record:{name:'blocked'}},'',headers)).status,401);
 assert.equal((await call(api,'POST',route,{},'',headers)).status,401);
 const saved=await call(api,'PUT',settlement,{bankName:'은행',bankAccount:'1234567',bankHolder:'주관사',notificationPhone:'01011112222'},'',headers);
 assert.equal(saved.status,200,saved.body);
 assert.equal((await call(api,'PUT',settlement,{bankName:'은행',bankAccount:'9999999',bankHolder:'주관사'},'',headers)).status,409);
 const row=(await repository.getRowsByKeys(['creo_organizer_access::alpha']))[0];
 await repository.upsertRows([{key:row.key,value:JSON.stringify({...JSON.parse(row.value),expiresAt:0})}]);
 assert.equal((await call(api,'GET',settlement,null,'',headers)).status,401);
 assert.equal((await call(api,'POST','/api/platform/organizer-access',{code},'')).status,401);
});

test('organizer credentials can review only their channel receipts; vendor credentials are rejected',async()=>{
 const f=await shippingRemittanceFixture();
 await call(f.api,'POST','/api/platform/vendor-checkout/report-shipping',f.body,'');
 const link=(await call(f.api,'POST','/api/platform/channels/alpha/organizer-link',{})).json();
 const code=new URL(link.url).pathname.split('/').at(-1),headers={'x-creo-organizer':code};
 const payload=(await call(f.api,'GET',f.route,null,'',headers)).json(),v=payload.vendors.find(v=>v.vendorId==='v');
 const review={vendorId:'v',reportId:v.pendingReport.id,expectedAmount:19000,action:'confirmed'};
 assert.equal((await call(f.api,'POST',f.route+'/review',review,'',{'x-creo-organizer':f.code})).status,401);
 assert.equal((await call(f.api,'POST',f.route.replace('alpha','beta')+'/review',review,'',headers)).status,401);
 assert.equal((await call(f.api,'POST',f.route+'/review',review,'',headers)).status,200);
 assert.equal((await call(f.api,'POST',f.route+'/review',review,'',headers)).json().duplicate,true);
});

test('organizer link storage failure does not issue a usable link and can be retried',async()=>{
 const repository=new MemoryRepository(),api=createPlatformApi({repository,logger:{error(){}}});
 const write=repository.upsertRows.bind(repository);repository.upsertRows=async()=>{throw Error('storage failure')};
 const path='/api/platform/channels/alpha/organizer-link';
 assert.equal((await call(api,'POST',path,{})).status,500);
 repository.upsertRows=write;assert.equal((await call(api,'GET',path)).json().url,'');
 assert.equal((await call(api,'POST',path,{})).status,200);
});

test('organizer shows a vendor with only unregistered destinations even when shipping fees are zero',async()=>{
 const repository=new MemoryRepository();
 await repository.upsertRecord('alpha','vendor',{id:'missing-v',name:'미입력 업체'});
 await repository.upsertRecord('alpha','item',{id:'missing-i',name:'B03',vendorId:'missing-v',status:'sold',lotNumber:6,winnerPhone:'01012345678'});
 await repository.upsertRecord('beta','item',{id:'other-i',name:'다른 채널',vendorId:'missing-v',status:'sold'});
 const api=createPlatformApi({repository});
 const route='/api/platform/channels/alpha/organizer-shipping';
 assert.equal((await call(api,'GET',route,null,'')).status,401);
 let v=(await call(api,'GET',route)).json().vendors[0];
 assert.equal(v.totalAmount,0);assert.equal(v.itemCount,0);
 assert.deepEqual(v.missingDestinationItems,[{id:'missing-i',name:'B03',lotNumber:6}]);
 await repository.upsertRecord('alpha','shipment',{id:'s',itemId:'missing-i',vendorId:'missing-v',method:'pickup',address:'서울 직수령',cost:0});
 v=(await call(createPlatformApi({repository}),'GET',route)).json().vendors[0];
 assert.deepEqual(v.missingDestinationItems,[]);assert.equal(v.totalAmount,0);
});

async function shippingRemittanceFixture(){
 const repository=new MemoryRepository();
 await repository.upsertRecord('alpha','vendor',{id:'v',name:'아주긴업체이름'.repeat(10),phone:'01011112222'});
 await repository.upsertRecord('alpha','vendor',{id:'other',name:'다른업체'});
 await repository.upsertRecord('alpha','item',{id:'i',vendorId:'v',name:'A01',lotNumber:1,status:'sold',soldPrice:100000,winnerPhone:'01012345678'});
 await repository.upsertRecord('alpha','shipment',{id:'s',itemId:'i',vendorId:'v',method:'delivery',address:'가상 거점',cost:19000,paymentStatus:'paid'});
 const sends=[];
 const notificationService=new CheckoutNotificationService({repository,provider:{readiness:()=>({ready:true,missing:[]}),async send(record){sends.push(record);return {messageId:'fake'}}}});
 const options={repository,notificationService,adminSessionSecret:'remittance-test',logger:{error(){},warn(){}}};
 let api=createPlatformApi(options);
 const route='/api/platform/channels/alpha/organizer-shipping';
 const saved=await call(api,'PUT',route,{bankName:'은행',bankAccount:'1234567',bankHolder:'주관사',notificationPhone:'01022223333'});
 assert.equal(saved.status,200,saved.body);
 const link=await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'v'});
 const code=link.json().code;
 const body={code,requestId:'remit-first',expectedAmount:19000,expectedBankUpdatedAt:saved.json().bank.updatedAt};
 return {repository,options,api,route,code,body,sends,notificationService};
}

test('shipping remittance is vendor scoped, atomic, durable, duplicate safe and sends one organizer Alimtalk',async()=>{
 const f=await shippingRemittanceFixture();let {api}=f;
 const endpoint='/api/platform/vendor-checkout/report-shipping';
 assert.equal((await call(api,'POST',endpoint,{...f.body,code:'bad'},'')).status,401);
 assert.equal((await call(api,'POST',endpoint,{...f.body,expectedAmount:18000},'')).status,409);
 const results=await Promise.all([call(api,'POST',endpoint,{...f.body,vendorId:'other',channelId:'beta'},''),call(api,'POST',endpoint,{...f.body,requestId:'remit-second'},'')]);
 for(const r of results)assert.equal(r.status,200,r.body);
 assert.equal(results.filter(r=>r.json().duplicate).length,1);
 let state=(await call(api,'GET',f.route)).json(),v=state.vendors.find(v=>v.vendorId==='v');
 assert.equal(v.pendingReport.amount,19000);assert.equal(v.receivedAmount,0);assert.equal(v.remainingAmount,19000);
 assert.equal(state.carriers.reduce((n,c)=>n+c.totalAmount,0),19000);
 assert.equal(v.shippingFeeItems.reduce((n,i)=>n+i.amount,0),v.totalAmount);
 assert.deepEqual(v.shippingFeeItems.map(i=>i.name),['A01']);
 const notifications=await f.repository.listRecords('alpha','notification');assert.equal(notifications.length,1);
 assert.equal(notifications[0].recipientPhone,'01022223333');assert.equal(notifications[0].transport,'alimtalk');assert.ok(Buffer.byteLength(notifications[0].fallbackText,'utf8')<=90);
 assert.equal(notifications[0].variables['#{입금금액}'],'19,000');
 assert.equal(notifications[0].variables['#{업체명}'],'아주긴업체이름'.repeat(10));
 const organizer = require('../organizer-access').createOrganizerAccess(f.repository);
 const [organizerCode,reportRef]=notifications[0].variables['#{주관사접속코드}'].split('#');
 assert.equal((await organizer.resolve(organizerCode)).channelId,'alpha');
 assert.equal((await organizer.issue('alpha')).code,organizerCode);
 assert.equal(reportRef,require('../organizer-report-link').reference(v.pendingReport.id));
 assert.ok(notifications[0].fallbackText.includes('/o/'+organizerCode+'#'+reportRef));
 assert.equal((await f.repository.listRecords('beta','notification')).length,0);
 await f.notificationService.flushChannel('alpha',20);await f.notificationService.flushChannel('alpha',20);assert.equal(f.sends.length,1);
 api=createPlatformApi(f.options);
 const vendor=(await call(api,'GET','/api/platform/vendor-checkout?code='+f.code,null,'')).json();
 assert.equal(vendor.shippingSettlement.bank.notificationPhone,undefined);assert.equal(vendor.shippingSettlement.vendors.length,1);
 assert.equal(vendor.shippingSettlement.vendors[0].pendingReport.amount,19000);
 const review={vendorId:'v',reportId:v.pendingReport.id,action:'confirmed',expectedAmount:19000};
 assert.equal((await call(api,'POST',f.route+'/review',review,'')).status,401);
 assert.equal((await call(api,'POST',f.route+'/review',{...review,expectedAmount:19001})).status,409);
 for(const r of await Promise.all([call(api,'POST',f.route+'/review',review),call(api,'POST',f.route+'/review',review)]))assert.equal(r.status,200,r.body);
 state=(await call(createPlatformApi(f.options),'GET',f.route)).json();v=state.vendors.find(v=>v.vendorId==='v');
 assert.equal(v.receivedAmount,19000);assert.equal(v.remainingAmount,0);assert.equal(v.pendingReport,null);
 assert.equal(state.carriers.reduce((n,c)=>n+c.totalAmount,0),19000);
 assert.equal((await call(api,'POST',f.route+'/review',{...review,action:'rejected'})).status,409);
 assert.equal((await call(api,'POST',endpoint,f.body,'')).json().duplicate,true);
});

test('shipping report failure saves neither ledger nor notification; amount changes retain reported snapshot',async()=>{
 const f=await shippingRemittanceFixture(),endpoint='/api/platform/vendor-checkout/report-shipping';
 const save=f.repository.upsertRows.bind(f.repository);f.repository.upsertRows=async()=>{throw Error('disk unavailable')};
 assert.equal((await call(f.api,'POST',endpoint,f.body,'')).status,500);
 assert.equal((await f.repository.listRecords('alpha','notification')).length,0);
 f.repository.upsertRows=save;
 assert.equal((await call(f.api,'POST',endpoint,f.body,'')).status,200);
 await f.repository.upsertRecord('alpha','shipment',{id:'s',itemId:'i',vendorId:'v',method:'delivery',cost:26000,paymentStatus:'pending'});
 let state=(await call(f.api,'GET',f.route)).json(),v=state.vendors.find(v=>v.vendorId==='v');
 assert.equal(v.pendingReport.amount,19000);assert.equal(v.remainingAmount,26000);
 await call(f.api,'POST',f.route+'/review',{vendorId:'v',reportId:v.pendingReport.id,expectedAmount:19000,action:'confirmed'});
 assert.equal((await call(f.api,'POST',endpoint,{...f.body,requestId:'remit-extra',expectedAmount:7000},'')).status,409,'a later charge must be fully ready before another whole-balance report');
 await f.repository.upsertRecord('alpha','shipment',{id:'s',itemId:'i',vendorId:'v',method:'delivery',address:'가상 변경 거점',cost:26000,paymentStatus:'paid'});
 assert.equal((await call(f.api,'POST',endpoint,{...f.body,requestId:'remit-extra',expectedAmount:7000},'')).status,200);
 state=(await call(f.api,'GET',f.route)).json();v=state.vendors.find(v=>v.vendorId==='v');assert.equal(v.pendingReport.amount,7000);
 await call(f.api,'POST',f.route+'/review',{vendorId:'v',reportId:v.pendingReport.id,expectedAmount:7000,action:'rejected'});
 assert.equal((await call(f.api,'POST',endpoint,{...f.body,requestId:'remit-again',expectedAmount:7000},'')).status,200);
 assert.equal((await f.repository.listRecords('alpha','notification')).length,3);
});

test('organizer bank is admin-only, channel-scoped, persisted and rejects stale edits', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({repository});
    const route='/api/platform/channels/alpha/organizer-shipping';
    assert.equal((await call(api,'GET',route,null,'')).status,401);
    assert.equal((await call(api,'PUT',route,{bankName:'은행',bankAccount:'1234567',bankHolder:'주관사'},'')).status,401);
    const saved=await call(api,'PUT',route,{bankName:'은행',bankAccount:'1234567',bankHolder:'주관사'});
    assert.equal(saved.status,200);
    const fresh=await call(createPlatformApi({repository}),'GET',route);
    assert.equal(fresh.json().bank.bankAccount,'1234567');
    assert.equal((await call(api,'PUT',route,{bankName:'은행',bankAccount:'9999999',bankHolder:'주관사'})).status,409);
    const publicChannel=await call(api,'GET','/api/platform/channels/alpha',null,'');
    assert.equal(JSON.stringify(publicChannel.body).includes('1234567'),false);
});

test('stale full-item writes and transitions cannot restore an earlier sale', async () => {
    const repository = new MemoryRepository();
    await repository.upsertRecord('alpha', 'item', { id: 'one', lotNumber: 1, name: 'current', status: 'waiting', updatedAt: 'new', soldPrice: 0 });
    const api = createPlatformApi({ repository });
    for (let n = 0; n < 2; n++) {
        const edit = await call(api, 'PUT', '/api/platform/channels/alpha/items/one', { record: { updatedAt: 'old', status: 'sold', soldPrice: 200000, name: 'previous' } });
        assert.equal(edit.status, 409);
        const transition = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', { itemId: 'one', status: 'sold', expectedUpdatedAt: 'old', item: { soldPrice: 200000 } });
        assert.equal(transition.status, 409);
    }
    const saved = await repository.getRecord('alpha', 'item', 'one');
    assert.equal(saved.status, 'waiting');
    assert.equal(saved.soldPrice, 0);
    assert.equal(saved.name, 'current');
});

test('broadcast reads wait for an auction transition and carry a restart identity', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository });
    assert.equal((await call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'one', lotNumber: 1, name: 'one' } })).status, 201);
    let release, entered;
    const gate = new Promise(r => { release = r; });
    const started = new Promise(r => { entered = r; });
    const original = repository.upsertRecord.bind(repository);
    repository.upsertRecord = async (channel, kind, record) => {
        const result = await original(channel, kind, record);
        if (kind === 'item' && record.status === 'live') { entered(); await gate; }
        return result;
    };
    const transition = call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', { itemId: 'one', status: 'live' });
    await Promise.race([started, transition.then(r => { throw new Error(`transition ended before gate: ${r.status} ${r.body}`); })]);
    let completed = false;
    const read = call(api, 'GET', '/api/platform/channels/alpha/broadcast?page=2', null, '').then(r => { completed = true; return r; });
    await new Promise(setImmediate);
    assert.equal(completed, false);
    release();
    assert.equal((await transition).status, 200);
    const payload = (await read).json();
    assert.equal(payload.state.activeItemId, 'one');
    assert.equal(payload.state.mode, 'live');
    assert.equal(payload.items[0].status, 'live');
    assert.ok(payload.broadcastEpoch);
    const restarted = (await call(createPlatformApi({ repository }), 'GET', '/api/platform/channels/alpha/broadcast?page=2', null, '')).json();
    assert.notEqual(restarted.broadcastEpoch, payload.broadcastEpoch);
    assert.equal(restarted.state.activeItemId, 'one');
});

for (const enableDelivery of [false, true]) test(`checkout practice persists and ${enableDelivery ? 'delivers only to the test phone' : 'suppresses notifications'}`, async () => {
 const repository=new MemoryRepository();
 await repository.upsertRecord('alpha','vendor',{id:'v',name:'업체',phone:'01011112222'});
 const sends=[];const options={repository,adminSessionSecret:'test-checkout',notificationService:{async enqueue(channelId,event){sends.push({channelId,...event});return{record:{status:'queued'},duplicate:false}}}};
 let api=createPlatformApi(options);
 const path='/api/platform/channels/alpha/checkout-test';
 assert.equal((await call(api,'POST',path,{vendorId:'v'},'')).status,401);
 const results=await Promise.all([call(api,'POST',path,{vendorId:'v'}),call(api,'POST',path,{vendorId:'v'})]);
 for(const r of results)assert.equal(r.status,200,r.body);
 const result=results[0].json();assert.equal(results[1].json().channelId,result.channelId);
 options.checkoutTestDeliveryChannels=enableDelivery?result.channelId:'checkout-test-0000000000000000,alpha';
 api=createPlatformApi(options);
 // Even an edited practice contact must not change the fixed notification recipient.
 const testVendor=await repository.getRecord(result.channelId,'vendor','test-vendor');
 await repository.upsertRecord(result.channelId,'vendor',{...testVendor,phone:'01099998888'});
 assert.equal((await repository.listRecords(result.channelId,'item')).length,1);
 assert.equal((await repository.listRecords('alpha','item')).length,0);
 const code=new URL(result.buyerUrl).pathname.split('/').at(-1),vendorCode=new URL(result.vendorUrl).pathname.split('/').at(-1);
 const initial=await call(api,'GET','/api/platform/buyer-shipping?code='+code,null,'');assert.equal(initial.status,200,initial.body);assert.equal(initial.json().testDeliveryEnabled,enableDelivery);
 const destinationId=initial.json().destinations.find(d=>d.type==='pickup').id;
 const saved=await call(api,'POST','/api/platform/buyer-shipping',{code,requestId:'test-save',destinationId,payments:[{vendorKey:'test-vendor',method:'bank_transfer'}]},'');assert.equal(saved.status,200,saved.body);
 const report=await call(api,'POST','/api/platform/buyer-shipping/report-payment',{code,vendorKey:'test-vendor',requestId:'test-report'},'');assert.equal(report.status,200,report.body);
 api=createPlatformApi(options);
 const seller=await call(api,'GET','/api/platform/vendor-checkout?code='+vendorCode,null,'');assert.equal(seller.status,200,seller.body);assert.equal(seller.json().buyers[0].payment.status,'bank_transfer_reported');
 const confirmBody={code:vendorCode,buyerId:seller.json().buyers[0].id,requestId:'test-confirm'};
 for(let n=0;n<2;n++){const confirmed=await call(api,'POST','/api/platform/vendor-checkout/confirm-payment',confirmBody,'');assert.equal(confirmed.status,200,confirmed.body)}
 const paid=await call(api,'GET','/api/platform/buyer-shipping?code='+code,null,'');assert.equal(paid.json().payment.status,'paid');
 assert.equal(sends.length,enableDelivery?3:0);
 if(enableDelivery){assert.deepEqual(sends.map(e=>e.templateKey),['vendor_payment_method_registered','vendor_payment_reported','buyer_payment_confirmed']);assert.ok(sends.every(e=>e.recipientPhone==='01049278600'&&e.channelId===result.channelId));}
 assert.equal((await repository.listRecords('alpha','shipment')).length,0);
 const listed=await call(api,'GET','/api/platform/channels?includeArchived=1');assert.ok(!listed.json().channels.some(c=>c.id===result.channelId));
});

test('individual host widths survive save, duplicate save, restart and public broadcast', async () => {
    const repository=new MemoryRepository();
    let api=createPlatformApi({repository});
    const layoutPlacements=Object.fromEntries([1,2,3].map(n=>[`p1-host-${n}`,{x:n*15,y:70,width:8+n,height:8,fontScale:1,opacity:100,visible:true}]));
    for(let n=0;n<2;n++){
        const saved=await call(api,'PUT','/api/platform/channels/alpha/broadcast-state',{layoutPlacements,page3ResultBackgroundOpacity:0});
        assert.equal(saved.status,200,saved.body);
        assert.deepEqual(saved.json().state.layoutPlacements,layoutPlacements);
    }
    api=createPlatformApi({repository});
    const partial=await call(api,'PUT','/api/platform/channels/alpha/broadcast-state',{page1HostsOn:true});
    assert.equal(partial.status,200,partial.body);
    const broadcast=await call(api,'GET','/api/platform/channels/alpha/broadcast?page=1',null,'');
    assert.deepEqual(broadcast.json().state.layoutPlacements,layoutPlacements);
    assert.equal(broadcast.json().state.page3ResultBackgroundOpacity,0);
    const other=await call(api,'GET','/api/platform/channels/beta/broadcast?page=1',null,'');
    assert.equal(other.json().state.layoutPlacements?.['p1-host-1'],undefined);
});

test('P1 and P2 brand placements preserve independent opacity and visibility across restart', async () => {
    const repository=new MemoryRepository();let api=createPlatformApi({repository});
    const layoutPlacements={
        'p1-brand':{x:81,y:4,width:12,height:20,fontScale:1,opacity:35,visible:true},
        'p2-brand':{x:90,y:78,width:6,height:12,fontScale:1,opacity:0,visible:false}
    };
    for(let i=0;i<2;i++){
        const saved=await call(api,'PUT','/api/platform/channels/alpha/broadcast-state',{layoutPlacements});
        assert.equal(saved.status,200,saved.body);assert.deepEqual(saved.json().state.layoutPlacements,layoutPlacements);
    }
    api=createPlatformApi({repository});
    for(const page of [1,2]){
        const shown=await call(api,'GET',`/api/platform/channels/alpha/broadcast?page=${page}`,null,'');
        assert.deepEqual(shown.json().state.layoutPlacements,layoutPlacements);
    }
    const other=await call(api,'GET','/api/platform/channels/beta/broadcast?page=1',null,'');
    assert.equal(other.json().state.layoutPlacements?.['p1-brand'],undefined);
});

test('vendor rate persists across saves and restart and reaches public P3 without private fields', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0].groups = [{id:'a',name:'팀'}];
    repository.catalog.channels[0].scoreboards = [{id:'team',dimension:'group',metric:'vendorContribution',unit:'원'}];
    let api = createPlatformApi({ repository });
    const record={id:'member',name:'팀원',groupId:'a',contributionRate:0.5,logoUrl:'/logo.png',phone:'01012345678'};
    const saved=await call(api,'POST','/api/platform/channels/alpha/vendors',{record});
    assert.equal(saved.status,201,saved.body);
    for(let i=0;i<2;i++){
        const updated=await call(api,'PUT','/api/platform/channels/alpha/vendors/member',{record});
        assert.equal(updated.status,200,updated.body);
    }
    await repository.upsertRecord('alpha','item',{id:'sale',vendorId:'member',status:'sold',soldPrice:100000});
    api=createPlatformApi({repository});
    const broadcast=await call(api,'GET','/api/platform/channels/alpha/broadcast?page=3',null,'');
    assert.equal(broadcast.status,200,broadcast.body);
    assert.equal(broadcast.json().items[0].vendorContributionRate,0.5);
    assert.equal(broadcast.json().items[0].vendorLogoUrl,'/logo.png');
    assert.doesNotMatch(broadcast.body,/01012345678/);
    const ranks=await call(api,'GET','/api/platform/channels/alpha/rankings',null,'');
    assert.equal(ranks.json().scoreboards[0].rows[0].total,10);
    const other=await call(api,'GET','/api/platform/channels/beta/broadcast?page=3',null,'');
    assert.equal(other.json().items.length,0);
});

test('channel shipping options enforce carriers, retain quotes, and isolate buyers after restart', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0].shippingDefaults = { pickupLocations: ['공개 지점', '비공개 지점'], disabledPickupLocations: ['비공개 지점'], enabledCarriers: ['dodosi'], dodosiAdditionalFee: 3000 };
    await repository.upsertRows([{key:'shipping_rate_dodosi',value:JSON.stringify({items:[{route:'부산',region:'부산',shop:'테스트샵',price:16000}]})}]);
    await repository.upsertRecord('alpha','vendor',{id:'v',name:'업체',paymentMethods:['card']});
    for (let i=1;i<=2;i++) await repository.upsertRecord('alpha','item',{id:'i'+i,name:'A0'+i,lotNumber:i,vendorId:'v',status:'sold',soldPrice:100000,winnerName:'테스트',winnerPhone:'01012345678'});
    let api=createPlatformApi({repository,adminSessionSecret:'shipping-options-test'});
    const link=await call(api,'POST','/api/platform/channels/alpha/buyer-shipping-link',{itemId:'i1'});
    assert.equal(link.status,200,link.body);
    const code=new URL(link.json().url).pathname.split('/').at(-1);
    const endpoint='/api/platform/buyer-shipping';
    const read=()=>call(api,'GET',endpoint+'?code='+code,null,'');
    const initial=(await read()).json();
    assert.deepEqual(initial.destinations.map(row=>row.id),['pickup-1','dodosi']);
    assert.equal(initial.carriers.dodosi.regions[0].shops[0].baseCost,16000);
    const body={code,requestId:'shipping-options-save',destinationId:'dodosi',pargeRegion:'부산',pargeShop:'부산 - 테스트샵',payments:[{vendorKey:'v',method:'card'}]};
    for (const destinationId of ['parge','pickup-2']) {
        const denied=await call(api,'POST',endpoint,{...body,destinationId},'');
        assert.equal(denied.status,422,denied.body);
    }
    const results=await Promise.all([call(api,'POST',endpoint,body,''),call(api,'POST',endpoint,body,'')]);
    for(const result of results)assert.equal(result.status,200,result.body);
    const rows=await repository.listRecords('alpha','shipment');
    assert.equal(rows.length,2);
    assert.equal(rows.reduce((sum,row)=>sum+row.cost,0),19000);
    assert.ok(rows.every(row=>row.carrier==='도도시'));
    assert.equal((await repository.listRecords('beta','shipment')).length,0);
    repository.catalog.channels[0].shippingDefaults.dodosiAdditionalFee=9000;
    api=createPlatformApi({repository,adminSessionSecret:'shipping-options-test'});
    const restored=(await read()).json();
    assert.equal(restored.vendors[0].totals.shippingAmount,19000);
});

test('vendor link permits first account registration only and ignores target spoofing', async () => {
    const repository=new MemoryRepository();
    await repository.upsertRecord('alpha','vendor',{id:'v1',name:'업체1'});
    await repository.upsertRecord('alpha','vendor',{id:'v2',name:'업체2'});
    const api=createPlatformApi({repository,adminSessionSecret:'vendor-settings-test'});
    const link=await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'v1'});
    assert.equal(link.status,200,link.body);
    const code=link.json().code;
    const body={code,vendorId:'v2',channelId:'beta',phone:'01012345678',bankName:'테스트은행',bankAccount:'123-456-789',bankHolder:'테스트',cardEnabled:true};
    const endpoint='/api/platform/vendor-checkout/settings';
    const results=await Promise.all([call(api,'POST',endpoint,body,''),call(api,'POST',endpoint,{...body,bankAccount:'999-999-999'},'')]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    assert.equal((await repository.getRecord('alpha','vendor','v1')).bankAccount,'123-456-789');
    assert.equal((await repository.getRecord('alpha','vendor','v2')).bankAccount,undefined);
    assert.equal((await repository.listRecords('beta','vendor')).length,0);
    const repeat=await call(api,'POST',endpoint,body,'');assert.equal(repeat.status,200,repeat.body);
    assert.equal(repeat.json().vendor.bankRegistered,true);
    const restarted=createPlatformApi({repository,adminSessionSecret:'vendor-settings-test'});
    const blocked=await call(restarted,'POST',endpoint,{...body,bankAccount:'111-111-111'},'');assert.equal(blocked.status,409);
    const invalid=await call(api,'POST',endpoint,{...body,code:'invalid'},'');assert.equal(invalid.status,401);
});

test('common vendor portal reuses identity without sharing transactions or unrelated vendors', async () => {
 const repository=new MemoryRepository();
 const api=createPlatformApi({repository,adminSessionSecret:'common-vendor-test'});
 await repository.upsertRecord('alpha','vendor',{id:'one',name:'같은 이름',phone:'01012345678'});
 await repository.upsertRecord('beta','vendor',{id:'unrelated',name:'같은 이름'});
 const oldLink=await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'one'});
 const registered=await call(api,'POST','/api/platform/channels/alpha/vendor-directory',{vendorId:'one'});
 assert.equal(registered.status,200,registered.body);const profileId=registered.json().result.id;
 const attached=await call(api,'POST','/api/platform/channels/beta/vendor-directory',{profileId});
 assert.equal(attached.status,200,attached.body);const vendorId=attached.json().result.vendorId;
 const again=await call(api,'POST','/api/platform/channels/beta/vendor-directory',{profileId});assert.equal(again.json().result.vendorId,vendorId);
 assert.equal((await repository.listRecords('beta','vendor')).length,2);
 const newLink=await call(api,'POST','/api/platform/channels/beta/vendor-checkout-link',{vendorId});
 assert.equal(newLink.json().url,oldLink.json().url);
 const code=oldLink.json().code;
 await repository.upsertRecord('alpha','item',{id:'sale-a',lotNumber:1,name:'A01',vendorId:'one',status:'sold',soldPrice:100000,winnerPhone:'01011112222'});
 await repository.upsertRecord('beta','item',{id:'sale-b',lotNumber:1,name:'B01',vendorId,status:'sold',soldPrice:200000,winnerPhone:'01011112222'});
 const selected=await call(api,'GET','/api/platform/vendor-checkout?code='+code+'&event=beta',null,'');
 assert.equal(selected.status,200,selected.body);assert.equal(selected.json().vendor.id,vendorId);assert.equal(selected.json().events.length,2);
 assert.deepEqual(selected.json().buyers.flatMap(b=>b.items.map(i=>i.name)),['B01']);
 const denied=await call(api,'GET','/api/platform/vendor-checkout?code='+code+'&event=unknown',null,'');assert.equal(denied.status,401);
 const settings={code,event:'beta',directoryRevision:selected.json().vendor.directoryRevision,phone:'01087654321',bankName:'은행',bankAccount:'123-456-789',bankHolder:'업체',cardEnabled:true};
 const saved=await call(api,'POST','/api/platform/vendor-checkout/settings',settings,'');assert.equal(saved.status,200,saved.body);
 const alpha=await call(api,'GET','/api/platform/vendor-checkout?code='+code,null,'');assert.equal(alpha.json().vendor.phone,'01087654321');
 assert.equal((await repository.getRecord('beta','vendor','unrelated')).phone,undefined);
 repository.catalog.channels[0].status='archived';
 const archive=await call(api,'GET','/api/platform/vendor-checkout?code='+code+'&event=alpha',null,'');assert.equal(archive.status,200);
 const blocked=await call(api,'POST','/api/platform/vendor-checkout/card-link',{code,event:'alpha',buyerId:'x',cardPaymentUrl:'https://example.com',requestId:'long-request'},'');assert.equal(blocked.status,404);
 const restarted=createPlatformApi({repository,adminSessionSecret:'common-vendor-test'});
 const restored=await call(restarted,'GET','/api/platform/vendor-checkout?code='+code+'&event=beta',null,'');assert.equal(restored.json().vendor.bankAccount,'123-456-789');
});

test('operator links existing participation without changing old links or leaking same-name vendor sales',async()=>{
 const repository=new MemoryRepository();
 repository.catalog.channels[0].createdAt='2026-09-01T00:00:00Z';repository.catalog.channels[1].createdAt='2026-09-14T00:00:00Z';
 let api=createPlatformApi({repository,adminSessionSecret:'participation-link-test'});
 for(const [channel,id] of [['alpha','old'],['alpha','unrelated'],['beta','new']])await repository.upsertRecord(channel,'vendor',{id,name:'같은 지점명'});
 const old=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'old'})).json();
 const current=(await call(api,'POST','/api/platform/channels/beta/vendor-checkout-link',{vendorId:'new'})).json();
 const source=(await call(api,'POST','/api/platform/channels/beta/vendor-directory',{vendorId:'new'})).json().result;
 const target=(await call(api,'POST','/api/platform/channels/alpha/vendor-directory',{vendorId:'old'})).json().result;
 const unrelated=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'unrelated'})).json();
 await repository.upsertRecord('alpha','item',{id:'old-sale',name:'이전 출품',vendorId:'old',status:'sold',lotNumber:1,soldPrice:350000,winnerPhone:'01011112222'});
 await repository.upsertRecord('alpha','item',{id:'other-sale',name:'다른 업체 출품',vendorId:'unrelated',status:'sold',lotNumber:2,soldPrice:500000,winnerPhone:'01011112222'});
 const path='/api/platform/channels/alpha/vendor-directory',body={profileId:source.id,existingVendorId:'old',expectedRevision:source.revision,expectedTargetProfileId:target.id};
 assert.equal((await call(api,'POST',path,body,'')).status,401);
 assert.equal((await call(api,'GET','/api/platform/vendor-checkout?code='+current.code+'&event=alpha',null,'')).status,401);
 const results=await Promise.all([call(api,'POST',path,body),call(api,'POST',path,body)]);
 assert.ok(results.every(r=>r.status===200),results.map(r=>r.body).join('\n'));
 assert.equal(results.filter(r=>r.json().result.duplicate).length,1);
 api=createPlatformApi({repository,adminSessionSecret:'participation-link-test'});
 for(const link of [old,current]){
  const latest=await call(api,'GET','/api/platform/vendor-checkout?code='+link.code,null,'');
  assert.equal(latest.status,200,latest.body);assert.equal(latest.json().vendor.id,'new');
  assert.deepEqual(new Set(latest.json().events.map(e=>e.id)),new Set(['alpha','beta']));
  const previous=await call(api,'GET','/api/platform/vendor-checkout?code='+link.code+'&event=alpha',null,'');
  assert.deepEqual(previous.json().buyers.flatMap(b=>b.items.map(i=>i.name)),['이전 출품']);
  const entries=await call(api,'GET','/api/platform/vendor-entries?code='+link.code+'&event=alpha',null,'');
  assert.equal(entries.status,200,entries.body);assert.equal(entries.json().state.ownerId,source.id);
 }
 assert.equal((await call(api,'GET','/api/platform/vendor-checkout?code='+unrelated.code+'&event=beta',null,'')).status,401);
 assert.equal((await repository.listRecords('alpha','vendor')).length,2);
 assert.equal((await repository.getRecord('alpha','item','old-sale')).soldPrice,350000);
});

test('participation linking waits for an in-flight owner write and rejects newly saved media',async()=>{
 const repository=new MemoryRepository(),api=createPlatformApi({repository,adminSessionSecret:'link-owner-lock'});
 const {createVendorEntries}=require('../vendor-entries');
 const service=createVendorEntries(repository);
 for(const [channel,id] of [['alpha','old'],['beta','new']])await repository.upsertRecord(channel,'vendor',{id,name:'업체'});
 const target=(await call(api,'POST','/api/platform/channels/alpha/vendor-directory',{vendorId:'old'})).json().result;
 const source=(await call(api,'POST','/api/platform/channels/beta/vendor-directory',{vendorId:'new'})).json().result;
 let release,started;const startedPromise=new Promise(r=>started=r),gate=new Promise(r=>release=r);
 const mediaWrite=service.withOwnerLock(target.id,async()=>{
  started();await gate;
  await repository.upsertRows([{key:'vendor_entries_v1::'+target.id,value:JSON.stringify({schema:1,ownerId:target.id,entries:[],parents:[],parentHistory:[],media:[{id:'in-flight-photo'}],requests:[]})}]);
 });
 await startedPromise;
 let settled=false,readTarget;const targetRead=new Promise(r=>readTarget=r),getRows=repository.getRowsByKeys.bind(repository);
 repository.getRowsByKeys=async keys=>{const result=await getRows(keys);if(keys.includes('vendor_directory_v1'))readTarget();return result;};
 const linking=call(api,'POST','/api/platform/channels/alpha/vendor-directory',{profileId:source.id,existingVendorId:'old',expectedRevision:source.revision,expectedTargetProfileId:target.id}).then(result=>{settled=true;return result});
 try{await targetRead;await new Promise(setImmediate);assert.equal(settled,false,'link must wait for the existing owner write');}
 finally{release();}
 await mediaWrite;
 const result=await linking;assert.equal(result.status,409,result.body);
 const {createVendorDirectory}=require('../vendor-directory');
 assert.equal((await createVendorDirectory(repository).profileFor('alpha','old')).id,target.id);
});

class MemoryRepository {
    constructor() {
        this.catalog = { version: 1, channels: [normalizeChannel({ id: 'alpha', name: '알파', status: 'active' }), normalizeChannel({ id: 'beta', name: '베타', status: 'active' })] };
        this.records = new Map();
        this.active = 'alpha';
        this.catalogReads = 0;
    }
    key(channel, type, id) { return `${channel}:${type}:${id}`; }
    async verifyAdmin(value) { return value === 'secret'; }
    async getCatalog() { this.catalogReads += 1; return structuredClone(this.catalog); }
    async saveCatalog(channels) { this.catalog = { version: this.catalog.version + 1, channels: structuredClone(channels) }; return this.getCatalog(); }
    async listRecords(channel, type) { return [...this.records.entries()].filter(([key]) => key.startsWith(`${channel}:${type}:`)).map(([, value]) => structuredClone(value)); }
    async getRecord(channel, type, id) { return structuredClone(this.records.get(this.key(channel, type, id)) || null); }
    async upsertRecord(channel, type, value) { const record = { ...value, channelId: channel }; this.records.set(this.key(channel, type, value.id), record); return structuredClone(record); }
    async deleteRecord(channel, type, id) { this.records.delete(this.key(channel, type, id)); }
    async getRowsByKeys(keys) { return keys.map(key => this.records.get(`config:${key}`)).filter(Boolean).map(row => ({ ...row })); }
    async upsertRows(rows) { for (const row of rows) { this.records.set(`config:${row.key}`, { ...row }); const parts=row.key.split('::'); if(parts[0]==='creo_v2'&&parts.length===4){const record=JSON.parse(row.value);this.records.set(this.key(parts[1],parts[2],record.id),{...record,channelId:parts[1]});} } }
    async health() { return { ok: true }; }
    async getActiveChannel() { return this.active; }
    async setActiveChannel(value) { this.active = value; return value; }
}

test('P2 carries both public sire photos and drops the second on removal',async()=>{
    const repository=new MemoryRepository(),api=createPlatformApi({repository,adminSessionSecret:'isolated-public-sire'});
    await repository.upsertRecord('alpha','vendor',{id:'v1',name:'테스트'});
    const sire={role:'sire',name:'부개체',media:[{url:'/assets/sire-first.webp'},{url:'/assets/sire-second.webp'}]};
    const item={id:'public-entry',vendorId:'v1',name:'A01',status:'live',lotNumber:1,attributes:{parents:[sire]}};
    await repository.upsertRecord('alpha','item',item);
    await call(api,'PUT','/api/platform/channels/alpha/broadcast-state',{mode:'live',activeItemId:item.id});
    const broadcast=async()=>{
        const res=await call(api,'GET','/api/platform/channels/alpha/broadcast?page=2',null,'');
        assert.equal(res.status,200);assert.match(res.body,/sire-first\.webp/);
        return res.body;
    };
    assert.match(await broadcast(),/sire-second\.webp/);
    await repository.upsertRecord('alpha','item',{...item,attributes:{parents:[{...sire,media:sire.media.slice(0,1)}]}});
    assert.doesNotMatch(await broadcast(),/sire-second\.webp/);
});

test('private parent photos stay out of every public page and only reach the correct buyer checkout after restart',async()=>{
    const repository=new MemoryRepository(),options={repository,adminSessionSecret:'isolated-private-parents'};
    let api=createPlatformApi(options);
    await repository.upsertRecord('alpha','vendor',{id:'v1',name:'테스트'});
    const item={id:'private-entry',vendorId:'v1',name:'A01',status:'live',lotNumber:1,attributes:{
        winnerOnlyPhotos:['sire'],photo_sire:'/assets/restricted-legacy.webp',parents:[
            {role:'sire',name:'부개체',media:[{url:'/assets/restricted.webp',thumbnailUrl:'/assets/restricted-small.webp'},
                                             {url:'/assets/restricted-two.webp',thumbnailUrl:'/assets/restricted-two-small.webp'}]},
            {role:'dam',name:'모개체',media:[{url:'/assets/visible.webp'}]}
        ]}};
    await repository.upsertRecord('alpha','item',item);
    await call(api,'PUT','/api/platform/channels/alpha/broadcast-state',{mode:'live',activeItemId:item.id});
    const check=async()=>{
        for(const suffix of ['','?page=1','?page=2','?page=3']){
            const response=await call(api,'GET','/api/platform/channels/alpha/broadcast'+suffix,null,'');
            assert.equal(response.status,200);assert.doesNotMatch(response.body,/restricted/);
            if(suffix==='?page=2')assert.match(response.body,/visible\.webp/);
        }
    };
    await check();
    const sold={...item,status:'sold',soldPrice:10000,winnerName:'가상 낙찰자',winnerPhone:'01012345678'};
    await repository.upsertRecord('alpha','item',sold);
    await repository.upsertRecord('alpha','item',{...sold,id:'other',name:'A02',lotNumber:2,winnerPhone:'01099998888',attributes:{}});
    await call(api,'PUT','/api/platform/channels/alpha/broadcast-state',{mode:'sold',activeItemId:item.id});
    api=createPlatformApi(options);await check();
    async function buyer(itemId){
        const {code}=(await call(api,'POST','/api/platform/channels/alpha/buyer-shipping-link',{itemId})).json();
        const response=await call(api,'GET','/api/platform/buyer-shipping?code='+code,null,'');
        assert.equal(response.status,200);return response.body;
    }
    const mine=await buyer(item.id);
    assert.match(mine,/restricted\.webp/);
    assert.match(mine,/restricted-two\.webp/);
    assert.doesNotMatch(await buyer('other'),/restricted/);
});

test('checkout media is identical for buyer and selling vendor, isolated by buyer and channel, and survives restart', async () => {
    const repository = new MemoryRepository();
    for (const id of ['v1','v2']) await repository.upsertRecord('alpha','vendor',{id,name:id});
    const sold={status:'sold',soldPrice:100000,winnerName:'가상 구매자',winnerPhone:'01012345678'};
    await repository.upsertRecord('alpha','item',{...sold,id:'own',lotNumber:1,name:'A01',vendorId:'v1',photoUrl:'/assets/own.webp',attributes:{photo_sire:'/assets/sire.webp',bid_log:'PRIVATE_BID_LOG',winner_phone:'PRIVATE_CONTACT'}});
    await repository.upsertRecord('alpha','item',{...sold,id:'plain',lotNumber:2,name:'A02',vendorId:'v1'});
    await repository.upsertRecord('alpha','item',{...sold,id:'other-vendor',lotNumber:3,name:'B01',vendorId:'v2',photoUrl:'/assets/other-vendor.webp'});
    await repository.upsertRecord('alpha','item',{...sold,id:'other-buyer',lotNumber:4,name:'A03',vendorId:'v1',winnerPhone:'01099998888',photoUrl:'/assets/other-buyer.webp'});
    await repository.upsertRecord('beta','item',{...sold,id:'own',lotNumber:1,name:'Other auction',vendorId:'v1',photoUrl:'/assets/other-channel.webp'});
    const options={repository,adminSessionSecret:'isolated-checkout-media-test'};
    let api=createPlatformApi(options);
    const code=(await call(api,'POST','/api/platform/channels/alpha/buyer-shipping-link',{itemId:'own'})).json().code;
    const vendorCode=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'v1'})).json().code;
    const read=async()=>{
        const buyerResponse=await call(api,'GET','/api/platform/buyer-shipping?code='+code,null,'');
        const vendorResponse=await call(api,'GET','/api/platform/vendor-checkout?code='+vendorCode,null,'');
        assert.equal(buyerResponse.status,200,buyerResponse.body);assert.equal(vendorResponse.status,200,vendorResponse.body);
        assert.doesNotMatch(buyerResponse.body,/other-buyer\.webp|other-channel\.webp|PRIVATE_BID_LOG|PRIVATE_CONTACT|01099998888/);
        assert.doesNotMatch(vendorResponse.body,/other-channel\.webp|other-vendor\.webp|PRIVATE_BID_LOG|PRIVATE_CONTACT/);
        const buyer=buyerResponse.json(),vendor=vendorResponse.json();
        const own=buyer.items.find(item=>item.id==='own');
        const fromVendor=vendor.buyers.flatMap(row=>row.items).find(item=>item.id==='own');
        assert.deepEqual(fromVendor.media,own.media);assert.deepEqual(fromVendor.parents,own.parents);
        assert.deepEqual(buyer.vendors[0].items[0].media,own.media);
        assert.equal(buyer.items.find(item=>item.id==='plain').media,undefined);
        return own;
    };
    assert.equal((await read()).parents[0].media[0].url,'/assets/sire.webp');
    const own=await repository.getRecord('alpha','item','own');
    await repository.upsertRecord('alpha','item',{...own,attributes:{...own.attributes,photo_sire:'/assets/sire-updated.webp'}});
    api=createPlatformApi(options);
    assert.equal((await read()).parents[0].media[0].url,'/assets/sire-updated.webp');
    assert.equal((await call(api,'GET','/api/platform/buyer-shipping?code='+vendorCode,null,'')).status,401);
    assert.equal((await call(api,'GET','/api/platform/vendor-checkout?code='+code,null,'')).status,401);
});

test('archived pending checkout remains scoped through restart; pause and expiry still block writes', async () => {
    let identityLookups=0;
    const repository=new MemoryRepository(),options={repository,adminSessionSecret:'isolated-archive-checkout',bandMembership:{async resolveMemberIdentity(){identityLookups++;return {phone:'01012345678'}}}};
    await repository.upsertRecord('alpha','vendor',{id:'v',name:'가상 업체',bankName:'은행',bankAccount:'PRIVATE_OLD_ACCOUNT',bankHolder:'예금주'});
    await repository.upsertRecord('alpha','item',{id:'own',name:'A01',lotNumber:1,status:'sold',vendorId:'v',soldPrice:100000,winnerName:'가상 구매자',winnerPhone:'01012345678',photoUrl:'/assets/own.webp'});
    await repository.upsertRecord('beta','item',{id:'unrelated',name:'다른 경매',status:'sold',winnerPhone:'01012345678'});
    let api=createPlatformApi(options);
    const issued=await call(api,'POST','/api/platform/channels/alpha/buyer-shipping-link',{itemId:'own'});
    assert.equal(issued.status,200,issued.body);const {code}=issued.json();
    await repository.upsertRecord('alpha','item',{id:'ambiguous-history',name:'Old owner unknown',status:'sold',vendorId:'v',winnerName:'Reused nickname',photoUrl:'/assets/not-proven-owned.webp'});
    // Archive before information was registered: history must still be readable.
    repository.catalog.channels[0].status='archived';
    api=createPlatformApi(options);
    const before=JSON.stringify([...repository.records]);
    const page=await call(api,'GET','/api/platform/buyer-shipping?code='+code+'&channel=beta',null,'');
    assert.equal(page.status,200,page.body);const data=page.json();
    assert.equal(data.channel.id,'alpha');assert.equal(data.readOnly,false);
    assert.deepEqual(data.items.map(item=>item.id),['own']);
    assert.equal(identityLookups,0,'historical ownership cannot fall back to current membership or nickname');
    assert.equal(data.items[0].media[0].url,'/assets/own.webp');
    assert.equal(data.canEditDestination,true);assert.equal(data.canRequestChange,false);
    assert.equal(data.savedDestination,null);assert.ok(data.vendors[0].paymentMethods.includes('bank_transfer'));
    assert.equal(data.vendors[0].payment.canChangeMethod,true);assert.match(page.body,/PRIVATE_OLD_ACCOUNT/);
    repository.catalog.channels[0].status='paused';
    for(const endpoint of ['/buyer-shipping','/buyer-delivery','/buyer-shipping/change-request','/buyer-shipping/report-payment']){
        const results=await Promise.all([1,2].map(()=>call(api,'POST','/api/platform'+endpoint,{code,destinationId:'pickup-1',vendorKey:'v',requestId:'archive-write-denied',payments:[{vendorKey:'v',method:'bank_transfer'}]},'')));
        assert.ok(results.every(result=>result.status===401||result.status===409),endpoint);
    }
    assert.equal(JSON.stringify([...repository.records]),before,'reading or rejected writes must not alter records or enqueue notices');
    repository.catalog.channels[0].status='active';api=createPlatformApi(options);
    assert.equal((await call(api,'GET','/api/platform/buyer-shipping?code='+code,null,'')).json().readOnly,false);
    for(const status of ['paused','draft']){
        repository.catalog.channels[0].status=status;api=createPlatformApi(options);
        assert.equal((await call(api,'GET','/api/platform/buyer-shipping?code='+code,null,'')).status,401);
    }
    repository.catalog.channels[0].status='archived';api=createPlatformApi(options);
    const key='buyer_shipping_short_v2_'+code,row=(await repository.getRowsByKeys([key]))[0];
    await repository.upsertRows([{key,value:JSON.stringify({...JSON.parse(row.value),expiresAt:Date.now()-1})}]);
    assert.equal((await call(api,'GET','/api/platform/buyer-shipping?code='+code,null,'')).status,401);
});

test('pausing between buyer request validation and mutation prevents stale checkout saves', async () => {
    const repository=new MemoryRepository();
    await repository.upsertRecord('alpha','vendor',{id:'v',name:'가상 업체'});
    await repository.upsertRecord('alpha','item',{id:'own',lotNumber:1,name:'A01',status:'sold',vendorId:'v',soldPrice:100000,winnerPhone:'01012345678'});
    const api=createPlatformApi({repository});
    const code=(await call(api,'POST','/api/platform/channels/alpha/buyer-shipping-link',{itemId:'own'})).json().code;
    const read=repository.getCatalog.bind(repository);let reads=0;
    repository.getCatalog=async()=>{const snapshot=await read();if(++reads===1)repository.catalog.channels[0].status='paused';return snapshot;};
    const result=await call(api,'POST','/api/platform/buyer-shipping',{code,destinationId:'pickup-1',requestId:'stale-save-request',payments:[{vendorKey:'v',method:'bank_transfer'}]},'');
    assert.equal(result.status,409,result.body);
    assert.deepEqual(await repository.listRecords('alpha','shipment'),[]);
    assert.deepEqual(await repository.listRecords('alpha','notification'),[]);
});

test('vendor entry API owns drafts, gates intake and submission, and operator approval links durable parent updates to checkout', async () => {
    const repository=new MemoryRepository(),uid=()=>require('node:crypto').randomUUID();
    repository.catalog.channels[0].groups=[{id:'entry-team',name:'예시 팀'}];
    await repository.upsertRecord('alpha','vendor',{id:'v',name:'출품 업체',phone:'01012345678',bankName:'은행',bankAccount:'12345',bankHolder:'예금주',groupId:'entry-team',teamName:'예시 팀'});
    await repository.upsertRecord('alpha','vendor',{id:'other',name:'다른 업체'});
    const options={repository,adminSessionSecret:'entry-integration-test'};let api=createPlatformApi(options);
    const vendorCode=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'v'})).json().code;
    const otherCode=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'other'})).json().code;
    const readPath='/api/platform/vendor-entries?code='+vendorCode;
    assert.equal((await call(api,'GET','/api/platform/vendor-entries',null,'')).status,401);
    let first=await call(api,'GET',readPath,null,'');assert.equal(first.status,200,first.body);assert.equal(first.json().state.events[0].entriesOpen,false);
    const entry={id:uid(),morph:'릴리화이트',sex:'female',weight:'28',photoIds:[]};
    const send=(body,code=vendorCode)=>call(api,'POST','/api/platform/vendor-entries',{code,requestId:uid(),...body},'');
    assert.equal((await send({type:'save',entry})).status,409);
    const policy='/api/platform/channels/alpha/entry-policy';assert.equal((await call(api,'PUT',policy,{open:true,expectedRevision:0},'')).status,401);
    assert.equal((await call(api,'PUT',policy,{open:true,expectedRevision:0})).status,200);
    assert.equal((await call(api,'PUT',policy,{open:false,expectedRevision:0})).status,409);
    const parentId=uid(),mediaId=uid(),profile=await require('../vendor-directory').createVendorDirectory(repository).profileFor('alpha','v');
    const trustedContext={channel:repository.catalog.channels[0],catalog:repository.catalog,vendor:await repository.getRecord('alpha','vendor','v'),profile};
    await require('../vendor-entries').createVendorEntries(repository).addMedia(trustedContext,{id:mediaId,url:'/assets/sire-first.webp',thumbnailUrl:'/assets/sire-small.webp',size:200,thumbnailSize:100});
    const parent={id:parentId,name:'처음 부모',sex:'male',photoId:mediaId};
    assert.equal((await send({type:'parent',parent})).status,200);entry.sireId=parentId;
    const submit=await send({type:'submit',entry,vendorId:'other'});assert.equal(submit.status,200,submit.body);
    assert.equal(submit.json().state.entries[0].channelVendorId,'v');
    assert.deepEqual(await repository.listRecords('alpha','item'),[]);
    assert.equal((await call(api,'GET','/api/platform/vendor-entries?code='+otherCode,null,'')).json().state.entries.length,0);
    assert.equal((await send({type:'save',entry,expectedVersion:1},otherCode)).status,422,'foreign parent is never accepted');
    assert.equal((await send({type:'approve',id:entry.id,expectedVersion:1,lot:'A01',order:1})).status,403);
    const review='/api/platform/channels/alpha/entries/review',body={type:'approve',vendorId:'v',id:entry.id,expectedVersion:1,requestId:uid(),lot:'A01',order:1,startPrice:30000};
    assert.equal((await call(api,'POST',review,body,'')).status,401);
    const approved=await Promise.all([call(api,'POST',review,body),call(api,'POST',review,body)]);
    for(const result of approved)assert.equal(result.status,200,result.body);
    assert.deepEqual(approved.map(row=>row.json().duplicate).sort(),[false,true]);
    assert.equal((await call(api,'GET','/api/platform/channels/alpha/entries',null,'')).status,401);
    const reviewState=(await call(api,'GET','/api/platform/channels/alpha/entries')).json();
    assert.equal(reviewState.groups.find(group=>group.vendor.id==='v').entries[0].status,'approved');
    assert.deepEqual(reviewState.groups.find(group=>group.vendor.id==='v').vendor,{id:'v',name:'출품 업체',groupId:'entry-team',teamName:'예시 팀'},'operator team defaults survive the vendor entry summary');
    assert.equal(reviewState.channel.status,'active');
    const allocatedItem=await repository.getRecord('alpha','item',approved[0].json().itemId);
    assert.deepEqual(reviewState.allocation,[{id:approved[0].json().itemId,entryId:entry.id,code:'A01',order:1,startPrice:30000,groupId:'entry-team',teamName:'예시 팀',status:'waiting',updatedAt:allocatedItem.updatedAt}]);
    const item=(await repository.listRecords('alpha','item'))[0];await repository.upsertRecord('alpha','item',{...item,status:'sold',soldPrice:80000,winnerPhone:'01022223333',winnerName:'가상 낙찰자'});
    const buyerCode=(await call(api,'POST','/api/platform/channels/alpha/buyer-shipping-link',{itemId:item.id})).json().code;
    const before=(await call(api,'GET','/api/platform/buyer-shipping?code='+buyerCode,null,'')).json(),sale=JSON.stringify(await repository.getRecord('alpha','item',item.id));
    assert.equal(before.items[0].parents[0].name,'처음 부모');
    await call(api,'PUT','/api/platform/channels/alpha/broadcast-state',{mode:'sold',activeItemId:item.id});
    const broadcastBefore=(await call(api,'GET','/api/platform/channels/alpha/broadcast',null,'')).json().items.find(row=>row.id===item.id);
    assert.equal(broadcastBefore.attributes.photo_sire_name,'처음 부모');assert.equal(broadcastBefore.attributes.photo_sire,'/assets/sire-first.webp');
    assert.equal((await send({type:'parent',parent:{...parent,name:'수정한 부모'},expectedVersion:1})).status,200);
    api=createPlatformApi(options);
    const after=(await call(api,'GET','/api/platform/buyer-shipping?code='+buyerCode,null,'')).json();
    assert.equal(after.items[0].parents[0].name,'수정한 부모');assert.equal(after.editVersion,before.editVersion);
    const broadcastAfter=(await call(api,'GET','/api/platform/channels/alpha/broadcast',null,'')).json().items.find(row=>row.id===item.id);
    assert.equal(broadcastAfter.attributes.photo_sire_name,'수정한 부모');assert.equal(broadcastAfter.attributes.photo_sire,'/assets/sire-first.webp');
    assert.equal(JSON.stringify(await repository.getRecord('alpha','item',item.id)),sale,'parent edits preserve sold facts and payment version');
    const vendor=(await call(api,'GET','/api/platform/vendor-checkout?code='+vendorCode,null,'')).json();assert.equal(vendor.buyers[0].items[0].parents[0].name,'수정한 부모');
    assert.equal((await call(api,'GET','/api/platform/vendor-entries?code='+buyerCode,null,'')).status,401);
});

test('entry photo upload is authenticated, durable and private through approval and buyer checkout',async t=>{
    const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),uid=()=>require('node:crypto').randomUUID();
    const {EntryPhotoStorage}=require('../entry-photo-storage');
    const directory=await fs.mkdtemp(path.join(os.tmpdir(),'entry-api-photo-'));
    t.after(async()=>{assert.equal(path.dirname(directory),os.tmpdir());assert.ok(path.basename(directory).startsWith('entry-api-photo-'));await fs.rm(directory,{recursive:true,force:true});});
    const repository=new MemoryRepository(),storage=new EntryPhotoStorage({localDir:directory,secret:'photo-test'});
    const options={repository,adminSessionSecret:'photo-api',entryPhotoStorage:storage,logger:{error(){}}};let api=createPlatformApi(options);
    for(const id of ['v','other'])await repository.upsertRecord('alpha','vendor',{id,name:id,phone:'01012345678',bankName:'은행',bankAccount:'12345',bankHolder:'예금주'});
    const code=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'v'})).json().code;
    const other=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'other'})).json().code;
    const image=(await require('sharp')({create:{width:64,height:48,channels:3,background:'#1378ed'}}).png().toBuffer()).toString('base64');
    const route='/api/platform/vendor-entries/photos',body={code,id:uid(),image};
    assert.equal((await call(api,'POST',route,{...body,code:'wrong'},'')).status,401);
    assert.equal((await call(api,'POST',route,{...body,id:'../bad'},'')).status,422);
    assert.equal((await call(api,'POST',route,{...body,image:'no-image'},'')).status,422);
    assert.equal((await call(api,'POST',route,{...body,image:'x'.repeat(600001)},'')).status,413);
    const first=await call(api,'POST',route,{...body,vendorId:'other',channelId:'beta',url:'https://evil.test'},'');assert.equal(first.status,200,first.body);
    const visible=first.json().media;assert.ok(visible.url.includes('signature='));
    const imageResponse=await call(api,'GET',visible.url,null,'');assert.equal(imageResponse.status,200);
    assert.equal((await call(api,'GET',visible.url.split('?')[0],null,'')).status,404);
    assert.equal((await call(api,'GET','/api/platform/vendor-entries?code='+other,null,'')).json().state.media.length,0);
    api=createPlatformApi({...options,entryPhotoStorage:new EntryPhotoStorage({localDir:directory,secret:'photo-test'})});
    const again=await call(api,'POST',route,body,'');assert.equal(again.status,200,again.body);
    let state=(await call(api,'GET','/api/platform/vendor-entries?code='+code,null,'')).json().state;
    assert.equal(state.media.length,1);assert.equal(state.ownerId,(await require('../vendor-directory').createVendorDirectory(repository).profileFor('alpha','v')).id);
    const alternate=(await require('sharp')({create:{width:64,height:48,channels:3,background:'#ff0000'}}).png().toBuffer()).toString('base64');
    assert.equal((await call(api,'POST',route,{...body,image:alternate},'')).status,409);
    await call(api,'PUT','/api/platform/channels/alpha/entry-policy',{open:true,expectedRevision:0});
    const entry={id:uid(),morph:'릴리화이트',photoIds:[body.id]},send=data=>call(api,'POST','/api/platform/vendor-entries',{code,requestId:uid(),...data},'');
    assert.equal((await send({type:'submit',entry})).status,200);
    const approval=await call(api,'POST','/api/platform/channels/alpha/entries/review',{type:'approve',vendorId:'v',id:entry.id,expectedVersion:1,lot:'A01',order:1,requestId:uid()});assert.equal(approval.status,200,approval.body);
    let item=await repository.getRecord('alpha','item',approval.json().itemId);
    assert.ok(item.attributes.media[0].url.startsWith('/__entry_photo__/'));assert.ok(!JSON.stringify(item).includes('signature='));
    assert.equal((await call(api,'GET','/api/platform/channels/alpha/broadcast',null,'')).json().items[0].photoUrl,'');
    await call(api,'PUT','/api/platform/channels/alpha/broadcast-state',{mode:'live',activeItemId:item.id});
    const activePhoto=(await call(api,'GET','/api/platform/channels/alpha/broadcast?page=2',null,'')).json().items[0].photoUrl;
    assert.equal(activePhoto,'','vendor submission photos stay off the public camera feed');
    assert.equal((await call(api,'GET',visible.url,null,'')).status,200,'the author can still use the review photo');
    assert.equal((await call(api,'GET','/api/platform/channels/alpha/broadcast?page=3',null,'')).json().items[0].photoUrl,'');
    await repository.upsertRecord('alpha','item',{...item,status:'sold',soldPrice:80000,winnerName:'가상 구매자',winnerPhone:'01022223333'});
    const buyer=(await call(api,'POST','/api/platform/channels/alpha/buyer-shipping-link',{itemId:item.id})).json().code;
    const checkout=(await call(api,'GET','/api/platform/buyer-shipping?code='+buyer,null,'')).json();
    assert.ok(checkout.items[0].media[0].url.includes('signature='));
    assert.equal((await call(api,'GET',checkout.items[0].media[0].url,null,'')).status,200);
    assert.equal((await call(api,'POST',route,{...body,code:buyer,id:uid()},'')).status,401);
    assert.equal((await repository.listRecords('alpha','notification')).length,0);
    repository.catalog.channels[0].status='archived';
    assert.equal((await call(api,'POST',route,{...body,id:uid()},'')).status,409);
});

test('entry photo storage failure never blocks an auction write and retry registers one photo',async()=>{
    const uid=()=>require('node:crypto').randomUUID(),repository=new MemoryRepository();
    let release,started;const gate=new Promise(r=>release=r),seen=new Promise(r=>started=r);
    let fail=true;
    const {EntryPhotoStorage}=require('../entry-photo-storage');
    const storage=new EntryPhotoStorage({supabaseUrl:'https://fake.supabase.co',serviceKey:'fake',secret:'fake',fetchFn:async()=>{throw Error('no remote requests');}});
    storage.ensureReady=async()=>{};
    storage.persist=async()=>{started();await gate;if(fail)throw Object.assign(Error('synthetic storage failure'),{status:503});};
    let secondStarted,processed=0;const secondSeen=new Promise(r=>secondStarted=r),processPhoto=require('../entry-photo-codec').createEntryPhotoProcessor();
    const api=createPlatformApi({repository,entryPhotoStorage:storage,entryPhotoProcessor:async image=>{processed++;if(processed===2)secondStarted();return processPhoto(image);},logger:{error(){}}});
    await repository.upsertRecord('alpha','vendor',{id:'v',name:'가상 업체'});
    const code=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'v'})).json().code;
    const image=(await require('sharp')({create:{width:20,height:20,channels:3,background:'#fff'}}).png().toBuffer()).toString('base64');
    const body={code,id:uid(),image},route='/api/platform/vendor-entries/photos';
    const upload=call(api,'POST',route,body,'');await seen;
    const second=call(api,'POST',route,{...body,id:uid()},'');await secondSeen;
    assert.equal((await call(api,'POST',route,{...body,id:uid()},'')).status,429,'queued uploads are bounded while Storage is slow');
    try{
        const update=await Promise.race([call(api,'POST','/api/platform/channels/alpha/items',{record:{id:'during-photo',name:'B01',lotNumber:1}}),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('auction blocked by photo upload')),1000);timer.unref();})]);
        assert.equal(update.status,201,update.body);
    }finally{release();}
    assert.equal((await upload).status,503);
    assert.equal((await second).status,503);
    assert.equal((await call(api,'GET','/api/platform/vendor-entries?code='+code,null,'')).json().state.media.length,0);
    fail=false;assert.equal((await call(api,'POST',route,body,'')).status,200);
    assert.equal((await call(api,'POST',route,body,'')).status,200);
    assert.equal((await call(api,'GET','/api/platform/vendor-entries?code='+code,null,'')).json().state.media.length,1);
});

test('entry photo upload rechecks auction access after processing before registering files',async()=>{
    const repository=new MemoryRepository(),uid=()=>require('node:crypto').randomUUID();
    let release,started;const gate=new Promise(r=>release=r),seen=new Promise(r=>started=r);let writes=0;
    const {EntryPhotoStorage}=require('../entry-photo-storage');
    const storage=new EntryPhotoStorage({supabaseUrl:'https://fake.supabase.co',serviceKey:'fake',secret:'fake'});
    storage.ensureReady=async()=>{};storage.persist=async()=>{writes++;};
    const transform=require('../entry-photo-codec').createEntryPhotoProcessor();
    const api=createPlatformApi({repository,entryPhotoStorage:storage,entryPhotoProcessor:async image=>{started();await gate;return transform(image);},logger:{error(){}}});
    await repository.upsertRecord('alpha','vendor',{id:'v',name:'가상 업체'});
    const code=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'v'})).json().code;
    await call(api,'GET','/api/platform/vendor-entries?code='+code,null,'');
    const image=(await require('sharp')({create:{width:20,height:20,channels:3,background:'#fff'}}).png().toBuffer()).toString('base64');
    const upload=call(api,'POST','/api/platform/vendor-entries/photos',{code,id:uid(),image},'');await seen;
    repository.catalog.channels[0].status='archived';release();
    assert.equal((await upload).status,409);assert.equal(writes,0);
});

test('Feedle import endpoints require a participating vendor and open intake before any external read',async()=>{
    const repository=new MemoryRepository(),reads=[];
    const importer={async metadata(url){reads.push(['metadata',url]);return {sourceId:'source-test',morph:'가상 모프'};},async image(url){reads.push(['image',url]);return {type:'image/png',buffer:Buffer.from('isolated image')};}};
    const api=createPlatformApi({repository,feedleImporter:importer,logger:{error(){}}});
    await repository.upsertRecord('alpha','vendor',{id:'v',name:'업체'});
    const code=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId:'v'})).json().code;
    const route='/api/platform/vendor-entries/feedle',body={code,url:'https://www.feedle.me/pet/example'};
    assert.equal((await call(api,'POST',route,{...body,code:'bad'},'')).status,401);
    assert.equal((await call(api,'POST',route,body,'')).status,409);assert.equal(reads.length,0);
    await call(api,'PUT','/api/platform/channels/alpha/entry-policy',{open:true,expectedRevision:0});
    assert.equal((await call(api,'POST',route,{...body,event:'beta'},'')).status,401);
    assert.equal((await call(api,'POST',route,body,'')).json().morph,'가상 모프');
    assert.equal((await call(api,'POST',route+'-image',body,'')).status,200);
    repository.catalog.channels[0].status='archived';
    assert.equal((await call(api,'POST',route,body,'')).status,409);assert.equal(reads.length,2);
    assert.equal((await repository.listRecords('alpha','item')).length,0);
    assert.equal((await repository.listRecords('alpha','notification')).length,0);
});

test('operator entry approvals from different vendors serialize duplicate auction ordering',async()=>{
    const repository=new MemoryRepository(),uid=()=>require('node:crypto').randomUUID(),api=createPlatformApi({repository});
    await call(api,'PUT','/api/platform/channels/alpha/entry-policy',{open:true,expectedRevision:0});
    const bodies=[];
    for(const vendorId of ['one','two']){
        await repository.upsertRecord('alpha','vendor',{id:vendorId,name:vendorId,phone:'01012345678',bankName:'은행',bankAccount:'12345',bankHolder:'예금주'});
        const code=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId})).json().code,id=uid();
        const submitted=await call(api,'POST','/api/platform/vendor-entries',{code,type:'submit',entry:{id,morph:'모프'},requestId:uid()},'');assert.equal(submitted.status,200,submitted.body);
        bodies.push({vendorId,type:'approve',id,expectedVersion:1,lot:vendorId==='one'?'A01':'B01',order:1,requestId:uid()});
    }
    const secondApi=createPlatformApi({repository});
    const results=await Promise.all(bodies.map((body,index)=>call(index?secondApi:api,'POST','/api/platform/channels/alpha/entries/review',body)));
    assert.deepEqual(results.map(row=>row.status).sort(),[200,409]);assert.equal((await repository.listRecords('alpha','item')).length,1);
});

test('batch approval API requires operator access and serializes numbering across API instances',async()=>{
    const repository=new MemoryRepository(),uid=()=>require('node:crypto').randomUUID(),api=createPlatformApi({repository}),otherApi=createPlatformApi({repository});
    const route='/api/platform/channels/alpha/entries/batch',batches=[];
    await call(api,'PUT','/api/platform/channels/alpha/entry-policy',{open:true,expectedRevision:0});
    for(const vendorId of ['one','two']){
        await repository.upsertRecord('alpha','vendor',{id:vendorId,name:vendorId,phone:'01000000000',bankName:'은행',bankAccount:'000',bankHolder:'예금주'});
        const code=(await call(api,'POST','/api/platform/channels/alpha/vendor-checkout-link',{vendorId})).json().code,entries=[];
        for(let n=0;n<2;n++){
            const id=uid(),submitted=await call(api,'POST','/api/platform/vendor-entries',{code,type:'submit',entry:{id,sex:'female',weight:'10'},requestId:uid()},'');
            assert.equal(submitted.status,200,submitted.body);entries.push({id,vendorId,expectedVersion:1});
        }
        batches.push({type:'approve-many',part:'1부',requestId:uid(),entries});
    }
    assert.equal((await call(api,'POST',route,batches[0],'')).status,401);
    assert.equal((await repository.listRecords('alpha','item')).length,0);
    const results=await Promise.all(batches.map((body,index)=>call(index?otherApi:api,'POST',route,body)));
    assert.ok(results.every(result=>result.status===200),results.map(r=>r.body).join('\n'));
    const items=await repository.listRecords('alpha','item');assert.equal(items.length,4);
    assert.deepEqual(items.map(i=>i.name).sort(),['A01','A02','A03','A04']);
    assert.equal(new Set(items.map(i=>i.lotNumber)).size,4);
    assert.equal((await call(otherApi,'POST',route,batches[0])).json().duplicate,true);
    const state=(await call(api,'GET','/api/platform/channels/alpha/entries')).json();
    const arranged=await call(api,'POST',route,{type:'arrange',part:'1부',requestId:uid(),items:state.allocation.map(i=>({id:i.id,updatedAt:i.updatedAt}))});
    assert.equal(arranged.status,200,arranged.body);
    assert.equal((await repository.listRecords('beta','item')).length,0);
    assert.equal((await repository.listRecords('alpha','notification')).length,0);
});

test('shared banner selection is atomic, durable, channel-local and absent from P3', async () => {
    const repository=new MemoryRepository();
    await repository.upsertRecord('alpha','asset',{id:'old',kind:'banner',page:'all',name:'기존',imageUrl:'/old.png',active:true});
    let api=createPlatformApi({repository,logger:{error(){}}});
    const library='/api/platform/banner-library';
    assert.equal((await call(api,'POST',library+'/import',{},'')).status,401);
    for(let i=0;i<2;i++)assert.equal((await call(api,'POST',library+'/import',{})).status,200);
    const old=(await call(api,'GET',library)).json().banners;
    assert.equal(old.length,1);
    assert.equal(await repository.getRecord('beta','broadcast','state'),null);
    const added=await call(api,'POST',library,{record:{name:'새 배너',imageUrl:'/new.png'}});
    assert.equal(added.status,201,added.body);
    const newId=added.json().record.id,oldId=old[0].id;
    const retries=await Promise.all(Array.from({length:2},()=>call(api,'POST',library,{record:{name:'새 배너',imageUrl:'/new.png'}})));
    for(const retry of retries){assert.equal(retry.status,201,retry.body);assert.equal(retry.json().record.id,newId);}
    assert.equal((await call(api,'GET',library)).json().banners.length,2);
    const select=(channel,id,selected)=>call(api,'PUT',`/api/platform/channels/${channel}/banner-selection`,{id,selected});
    const read=(channel,page=1)=>call(api,'GET',`/api/platform/channels/${channel}/broadcast?page=${page}`,null,'');
    assert.deepEqual((await read('alpha')).json().assets.map(a=>a.id),[oldId]);
    const concurrent=await Promise.all([select('beta',newId,true),select('beta',oldId,true)]);
    for(const result of concurrent)assert.equal(result.status,200,result.body);
    assert.equal((await select('beta',newId,true)).status,200);
    assert.equal((await select('beta','invalid',true)).status,422);
    const stale=await call(api,'PUT','/api/platform/channels/beta/broadcast-state',{selectedBannerIds:[],bannerSelectionConfigured:false,page1BannerOn:false,page3BannerOn:true,page3BannerUrl:'/bad.png',layoutPlacements:{'p3-banner':{x:0,y:0,width:100,height:10}}});
    assert.equal(stale.status,200,stale.body);
    api=createPlatformApi({repository});
    const restored=(await read('beta')).json();
    assert.deepEqual(restored.state.selectedBannerIds.sort(),[newId,oldId].sort());
    assert.equal(restored.state.page1BannerOn,true);
    assert.equal(restored.state.layoutPlacements['p3-banner'],undefined);
    const p3=(await read('beta',3)).json();
    assert.equal(p3.state.page3BannerOn,false);assert.equal(p3.state.page3BannerUrl,'');assert.equal(p3.assets.length,0);
    await select('beta',newId,false);await select('beta',oldId,false);
    await call(api,'POST',library+'/import',{});
    assert.equal((await read('beta')).json().assets.length,0);
    assert.equal((await read('alpha')).json().assets.length,1);
    assert.equal((await call(api,'GET',library)).json().banners.length,2);
    const before=await repository.getRecord('alpha','broadcast','state');
    const write=repository.upsertRecord.bind(repository);
    repository.upsertRecord=async()=>{throw Error('storage unavailable')};
    assert.equal((await select('alpha',oldId,false)).status,500);
    repository.upsertRecord=write;
    assert.deepEqual(await repository.getRecord('alpha','broadcast','state'),before);
});

test('shared banner archive is admin-only, invalidates output and does not resurrect on import', async()=>{
 const repository=new MemoryRepository(),api=createPlatformApi({repository}),base='/api/platform/banner-library';
 const record=(await call(api,'POST',base,{record:{name:'old',imageUrl:'/old.mp4'}})).json().record;
 const route=base+'/'+record.id+'/archive';
 await call(api,'PUT','/api/platform/channels/alpha/banner-selection',{id:record.id,selected:true});
 const read=async()=>(await call(api,'GET','/api/platform/channels/alpha/broadcast?page=1',null,'')).json();
 const before=await read();assert.equal(before.assets.length,1);
 assert.equal((await call(api,'PUT',route,{archived:true},'')).status,401);
 assert.equal((await call(api,'PUT',route,{archived:'true'})).status,422);
 const writes=await Promise.all([call(api,'PUT',route,{archived:true}),call(api,'PUT',route,{archived:true})]);
 assert.ok(writes.every(r=>r.status===200));
 const after=await read();assert.equal(after.assets.length,0);assert.notEqual(after.revision,before.revision);
 assert.equal((await call(api,'GET',base)).json().banners.length,0);
 assert.equal((await call(api,'GET',base+'?includeArchived=1')).json().banners.length,1);
 await call(api,'POST',base+'/import',{});assert.equal((await read()).assets.length,0);
 assert.equal((await call(api,'PUT','/api/platform/channels/alpha/banner-selection',{id:record.id,selected:true})).status,422);
 assert.equal((await call(api,'PUT',route,{archived:false})).status,200);
 assert.equal((await read()).assets.length,1);
});

test('explicit draft SMS sale test never switches the operating channel', async () => {
    for (const allowed of [false, true]) {
        const repository = new MemoryRepository();
        repository.catalog.channels[1].status = 'draft';
        await repository.upsertRecord('beta', 'item', { id: 'test', name: 'A01', lotNumber: 1, status: 'waiting' });
        const api = createPlatformApi({ repository, notificationService: { provider: { testMode: allowed } } });
        const response = await call(api, 'PUT', '/api/platform/channels/beta/auction-transition', {
            notificationTest: true, itemId: 'test', status: 'sold', item: { soldPrice: 100000 }
        });
        assert.equal(response.status, allowed ? 200 : 409, response.body);
        assert.equal(repository.active, 'alpha');
    }
});

test('payment report freezes its items when another auction is won before confirmation', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0].shippingDefaults = { pickupLocations: ['테스트 수령'] };
    await repository.upsertRecord('alpha', 'vendor', { id: 'v', name: '업체', bankName: '은행', bankAccount: '123', bankHolder: '업체' });
    const item = { id: 'first', name: 'A01', lotNumber: 1, vendorId: 'v', vendorName: '업체', status: 'sold', soldPrice: 100000, winnerName: '테스트', winnerPhone: '01012345678' };
    await repository.upsertRecord('alpha', 'item', item);
    const api = createPlatformApi({ repository });
    const link = await call(api, 'POST', '/api/platform/channels/alpha/buyer-shipping-link', { itemId: 'first' });
    const code = link.json().code;
    const saved = await call(api, 'POST', '/api/platform/buyer-shipping', { code, requestId: 'save-initial', destinationId: 'pickup-1', payments: [{ vendorKey: 'v', method: 'bank_transfer' }] }, '');
    assert.equal(saved.status, 200, saved.body);
    const report = await call(api, 'POST', '/api/platform/buyer-shipping/report-payment', { code, vendorKey: 'v', requestId: 'report-initial' }, '');
    assert.equal(report.status, 200, report.body);
    const repeated = await call(api, 'POST', '/api/platform/buyer-shipping/report-payment', { code, vendorKey: 'v', requestId: 'report-second-id' }, '');
    assert.equal(repeated.json().duplicate, true);
    await repository.upsertRecord('alpha', 'item', { ...item, id: 'second', name: 'A02', lotNumber: 2 });
    const vendorLink = await call(api, 'POST', '/api/platform/channels/alpha/vendor-checkout-link', { vendorId: 'v' });
    const vendorCode = new URL(vendorLink.json().url).pathname.split('/').at(-1);
    const vendorBefore = await call(api, 'GET', '/api/platform/vendor-checkout?code='+vendorCode, null, '');
    assert.equal(vendorBefore.json().buyers[0].payment.additionalDue, 200000);
    assert.equal(vendorBefore.json().buyers[0].payment.confirmationDue, 100000);
    const confirm = await call(api, 'POST', '/api/platform/channels/alpha/buyer-shipping-payment', { itemId: 'first', requestId: 'confirm-initial' });
    assert.equal(confirm.status, 200, confirm.body);
    const shipments = await repository.listRecords('alpha', 'shipment');
    assert.equal(shipments.filter(s => s.paymentStatus === 'paid').length, 1);
    assert.equal(shipments[0].paymentConfirmedAmount, 100000);
    const after = await call(api, 'GET', `/api/platform/buyer-shipping?code=${code}`, null, '');
    assert.equal(after.json().payment.additionalDue, 100000);
});

test('payment report rejects unsaved additional wins before writing any shipment', async () => {
 const repository=new MemoryRepository();repository.catalog.channels[0].shippingDefaults={pickupLocations:['테스트']};
 await repository.upsertRecord('alpha','vendor',{id:'v',name:'업체',bankName:'은행',bankAccount:'12345',bankHolder:'업체'});
 const item={id:'first',name:'A01',lotNumber:1,vendorId:'v',vendorName:'업체',status:'sold',soldPrice:100000,winnerName:'테스트',winnerPhone:'01012345678'};
 await repository.upsertRecord('alpha','item',item);const api=createPlatformApi({repository});
 const link=await call(api,'POST','/api/platform/channels/alpha/buyer-shipping-link',{itemId:'first'});const code=link.json().code;
 const saved=await call(api,'POST','/api/platform/buyer-shipping',{code,requestId:'save-initial',destinationId:'pickup-1',payments:[{vendorKey:'v',method:'bank_transfer'}]},'');assert.equal(saved.status,200,saved.body);
 const before=JSON.stringify(await repository.listRecords('alpha','shipment'));
 await repository.upsertRecord('alpha','item',{...item,id:'second',lotNumber:2});
 for(const requestId of ['report-first','report-retry']){const result=await call(api,'POST','/api/platform/buyer-shipping/report-payment',{code,vendorKey:'v',requestId},'');assert.equal(result.status,409,result.body);assert.equal(JSON.stringify(await repository.listRecords('alpha','shipment')),before)}
 const resaved=await call(api,'POST','/api/platform/buyer-shipping',{code,requestId:'save-additional',destinationId:'pickup-1',payments:[{vendorKey:'v',method:'bank_transfer'}]},'');assert.equal(resaved.status,200,resaved.body);
 const reported=await call(api,'POST','/api/platform/buyer-shipping/report-payment',{code,vendorKey:'v',requestId:'report-complete'},'');assert.equal(reported.status,200,reported.body);assert.equal(reported.json().vendors[0].payment.confirmationDue,200000);
});

test('shipping rate refresh persists the collected public data before replying', async () => {
    const repository = new MemoryRepository();
    const payload = { updated: '2026-08-19', source: 'test', data: { 수도권: [{ shop: '테스트 거점', cost: 19000 }] } };
    const api = createPlatformApi({
        repository,
        logger: { error() {} },
        refreshShippingRateFn: async (company, options) => {
            assert.equal(company, '파르게');
            assert.equal(options.force, true);
            return { company, count: 1, payload, cached: false };
        }
    });

    const response = await call(api, 'POST', '/api/platform/shipping-rates/refresh', { company: '파르게', force: true });
    assert.equal(response.status, 200);
    assert.equal(response.json().persisted, true);
    assert.deepEqual(JSON.parse(repository.records.get('config:shipping_rate_parge').value), payload);
    assert.ok(repository.records.get('config:runtime_config_version').value);
    const read=await call(api,'GET','/api/platform/shipping-rates?company='+encodeURIComponent('파르게'),null,'');
    assert.equal(read.status,200);assert.deepEqual(read.json().payload,payload);
});

test('shared shipping data read and workbook writes use one store and preserve data on failures',async()=>{
 const repository=new MemoryRepository();let api=createPlatformApi({repository,logger:{error(){}},refreshShippingRateFn:async()=>{throw Error('provider unavailable')}});
 const path='/api/platform/shipping-rates',query=path+'?company='+encodeURIComponent('파르게');
 const payload={data:{서울:[{shop:'신규 지점',cost:12000,day:'수',privateField:'ignore'}]},privateField:'ignore'};
 assert.equal((await call(api,'PUT',path,{company:'파르게',payload},'')).status,401);
 for(const r of await Promise.all([call(api,'PUT',path,{company:'파르게',payload}),call(api,'PUT',path,{company:'파르게',payload})]))assert.equal(r.status,200);
 const before=(await call(api,'GET',query,null,'')).json();assert.equal(before.payload.data.서울[0].cost,12000);assert.doesNotMatch(JSON.stringify(before),/privateField|ignore/);
 assert.equal((await call(api,'PUT',path,{company:'파르게',payload:{data:{서울:[{shop:'오류',cost:-1}]}}})).status,422);
 assert.equal((await call(api,'POST',path+'/refresh',{company:'파르게',force:true})).status,500);
 api=createPlatformApi({repository});assert.deepEqual((await call(api,'GET',query,null,'')).json(),before);
 assert.equal((await call(api,'GET',path+'?company=invalid',null,'')).status,422);
});

test('buyer shipping link isolates one buyer, saves idempotently, confirms payment, and detects later combined wins', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        shippingDefaults: {
            pickupLocations: ['대구 크레오', '대구 크레용 본점'],
            pargeAdditionalFee: 7000,
            pargeJejuAdditionalFee: 4000
        }
    });
    await repository.upsertRows([{
        key: 'shipping_rate_parge',
        value: JSON.stringify({ data: { 수도권: [{ shop: '테스트 파르게', cost: 19000 }] } })
    }]);
    await repository.upsertRecord('alpha', 'vendor', {
        id: 'vendor-one', name: '라이언게코', bankName: '테스트은행', bankAccount: '123-456', bankHolder: '라이언게코'
    });
    await repository.upsertRecord('alpha', 'vendor', {
        id: 'vendor-two', name: '다른업체', bankName: '테스트은행', bankAccount: '789-012', bankHolder: '다른업체'
    });
    await repository.upsertRecord('alpha', 'item', {
        id: 'item-a', lotNumber: 1, name: 'A01', vendorId: 'vendor-one', vendorName: '라이언게코', status: 'sold', soldPrice: 100000,
        winnerName: '테스트구매자', winnerPhone: '01012345678'
    });
    await repository.upsertRecord('alpha', 'item', {
        id: 'item-b', lotNumber: 2, name: 'A02', vendorId: 'vendor-one', vendorName: '라이언게코', status: 'sold', soldPrice: 200000,
        winnerName: '테스트구매자', winnerPhone: '01012345678'
    });
    await repository.upsertRecord('alpha', 'item', {
        id: 'private-other-buyer', lotNumber: 3, name: '비공개', vendorId: 'vendor-one', vendorName: '라이언게코', status: 'sold', soldPrice: 900000,
        winnerName: '다른구매자', winnerPhone: '01099998888'
    });
    await repository.upsertRecord('alpha', 'item', {
        id: 'private-other-vendor', lotNumber: 4, name: '다른업체개체', vendorId: 'vendor-two', vendorName: '다른업체', status: 'sold', soldPrice: 800000,
        winnerName: '테스트구매자', winnerPhone: '01012345678'
    });
    const secret = 'stable-buyer-link-test-secret';
    const api = createPlatformApi({ repository, adminSessionSecret: secret, logger: { error() {}, warn() {} } });

    const [link, repeatedLink] = await Promise.all([
        call(api, 'POST', '/api/platform/channels/alpha/buyer-shipping-link', { itemId: 'item-a' }),
        call(api, 'POST', '/api/platform/channels/alpha/buyer-shipping-link', { itemId: 'item-a' })
    ]);
    assert.equal(link.status, 200, link.body);
    assert.equal(repeatedLink.status, 200, repeatedLink.body);
    assert.equal(repeatedLink.json().url, link.json().url);
    assert.equal(link.json().phone, '01012345678');
    assert.doesNotMatch(link.json().url, /01012345678/);
    assert.equal(link.json().messageMode, 'initial');
    assert.equal(link.json().itemSummary, 'A01·A02·다른업체개체');
    assert.match(link.json().message, /^테스트구매자님, 라이언게코 A01·A02·다른업체개체 낙찰 감사합니다\./);
    assert.match(link.json().message, /배송지와 결제 방법은 아래 링크에서 선택/);
    assert.match(link.json().message, /통화가 어렵습니다\. 결제 후 문자/);
    assert.ok(link.json().message.endsWith(link.json().url));
    const shortUrl = new URL(link.json().url);
    const code = shortUrl.pathname.split('/').at(-1);
    assert.equal(shortUrl.pathname, `/d/${code}`);
    assert.match(code, /^[A-Za-z0-9_-]{11}$/);
    assert.equal(shortUrl.search, '');
    assert.ok(repository.records.get(`config:buyer_shipping_short_v2_${code}`));

    const initial = await call(api, 'GET', `/api/platform/buyer-shipping?code=${encodeURIComponent(code)}`, null, '');
    assert.equal(initial.status, 200, initial.body);
    assert.deepEqual(initial.json().items.map((item) => item.id), ['item-a', 'item-b', 'private-other-vendor']);
    assert.deepEqual(initial.json().vendors.map((vendor) => vendor.name), ['라이언게코', '다른업체']);
    assert.deepEqual(initial.json().destinations.map((entry) => entry.label), ['대구 크레오', '대구 크레용 본점', '파르게 배송']);
    assert.equal(initial.json().totals.auctionAmount, 1100000);
    assert.equal(initial.json().buyer.phoneLast4, '5678');
    assert.equal(initial.json().revision, 0);
    assert.doesNotMatch(initial.body, /01012345678|01099998888|private-other-buyer/);

    const deliveryInitial = await call(api, 'GET', `/api/platform/buyer-delivery?code=${encodeURIComponent(code)}`, null, '');
    assert.equal(deliveryInitial.status, 200, deliveryInitial.body);
    assert.deepEqual(deliveryInitial.json().items.map((item) => item.id), ['item-a', 'item-b', 'private-other-vendor']);
    assert.equal(deliveryInitial.json().vendors, undefined);
    assert.equal(deliveryInitial.json().payment, undefined);
    assert.equal(deliveryInitial.json().totals, undefined);
    assert.doesNotMatch(deliveryInitial.body, /bankAccount|accountNumber|cardPaymentUrl|paymentMethod|01012345678/);

    const deliveryBody = { code, requestId: 'buyer-delivery-request-1', destinationId: 'pickup-1' };
    const [deliverySavedA, deliverySavedB] = await Promise.all([
        call(api, 'POST', '/api/platform/buyer-delivery', deliveryBody, ''),
        call(api, 'POST', '/api/platform/buyer-delivery', deliveryBody, '')
    ]);
    assert.equal(deliverySavedA.status, 200, deliverySavedA.body);
    assert.equal(deliverySavedB.status, 200, deliverySavedB.body);
    assert.deepEqual([deliverySavedA.json().duplicate, deliverySavedB.json().duplicate].sort(), [false, true]);
    assert.equal(deliverySavedA.json().selection.destinationId, 'pickup-1');
    const afterDelivery = await call(api, 'GET', `/api/platform/buyer-shipping?code=${encodeURIComponent(code)}`, null, '');
    assert.equal(afterDelivery.json().selection.destinationId, 'pickup-1');
    assert.ok(afterDelivery.json().vendors.every((vendor) => vendor.payment.method === ''));

    const requestId = 'buyer-save-request-1';
    const saveBody = {
        code, requestId, destinationId: 'parge', pargeRegion: '수도권', pargeShop: '테스트 파르게',
        payments: [
            { vendorKey: 'vendor-one', method: 'bank_transfer' },
            { vendorKey: 'vendor-two', method: 'bank_transfer' }
        ]
    };
    const [savedA, savedB] = await Promise.all([
        call(api, 'POST', '/api/platform/buyer-shipping', saveBody, ''),
        call(api, 'POST', '/api/platform/buyer-shipping', saveBody, '')
    ]);
    assert.equal(savedA.status, 200, savedA.body);
    assert.equal(savedB.status, 200, savedB.body);
    assert.deepEqual([savedA.json().duplicate, savedB.json().duplicate].sort(), [false, true]);
    assert.equal(savedA.json().totals.shippingAmount, 33000);
    assert.equal(savedA.json().totals.totalAmount, 1133000);
    assert.equal(savedA.json().payment.status, 'in_progress');
    assert.ok(savedA.json().revision > initial.json().revision);
    const savedPulse = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    assert.equal(savedPulse.json().checkoutRevision, savedA.json().revision);
    assert.equal((await repository.listRecords('alpha', 'shipment')).length, 3);

    const confirmRequestId = 'payment-confirm-request-1';
    const confirmed = await call(api, 'POST', '/api/platform/channels/alpha/buyer-shipping-payment', { itemId: 'item-a', requestId: confirmRequestId });
    const confirmedAgain = await call(api, 'POST', '/api/platform/channels/alpha/buyer-shipping-payment', { itemId: 'item-a', requestId: confirmRequestId });
    assert.equal(confirmed.status, 200, confirmed.body);
    assert.equal(confirmed.json().payment.status, 'in_progress');
    assert.equal(confirmed.json().payment.confirmedAmount, 326000);
    assert.ok(confirmed.json().revision > savedA.json().revision);
    assert.equal(confirmedAgain.json().duplicate, true);

    const restartedApi = createPlatformApi({ repository, adminSessionSecret: secret, logger: { error() {}, warn() {} } });
    const afterRestart = await call(restartedApi, 'GET', `/api/platform/buyer-shipping?code=${encodeURIComponent(code)}`, null, '');
    assert.equal(afterRestart.status, 200, afterRestart.body);
    assert.equal(afterRestart.json().payment.status, 'in_progress');

    const secondVendorConfirmed = await call(restartedApi, 'POST', '/api/platform/channels/alpha/buyer-shipping-payment', {
        itemId: 'private-other-vendor', requestId: 'payment-confirm-vendor-two'
    });
    assert.equal(secondVendorConfirmed.status, 200, secondVendorConfirmed.body);
    assert.equal(secondVendorConfirmed.json().payment.status, 'paid');

    const changedPickup = await call(restartedApi, 'POST', '/api/platform/buyer-shipping', {
        code, requestId: 'buyer-change-to-pickup', destinationId: 'pickup-2', payments: [
            { vendorKey: 'vendor-one', method: 'card' }, { vendorKey: 'vendor-two', method: 'card' }
        ]
    }, '');
    assert.equal(changedPickup.status, 409, 'Paid checkout cannot be changed directly');

    const changedBackToParge = await call(restartedApi, 'POST', '/api/platform/buyer-shipping', {
        code, requestId: 'buyer-change-back-to-parge', destinationId: 'parge', pargeRegion: '수도권',
        pargeShop: '테스트 파르게', payments: [
            { vendorKey: 'vendor-one', method: 'bank_transfer' }, { vendorKey: 'vendor-two', method: 'bank_transfer' }
        ]
    }, '');
    assert.equal(changedBackToParge.status, 200, changedBackToParge.body);
    assert.equal(changedBackToParge.json().selection.destinationId, 'parge');
    assert.deepEqual(changedBackToParge.json().selection.payments.map((entry) => entry.method), ['bank_transfer', 'bank_transfer']);
    assert.equal(changedBackToParge.json().totals.shippingAmount, 33000);

    await repository.upsertRecord('alpha', 'item', {
        id: 'item-c', lotNumber: 5, name: 'A03', vendorId: 'vendor-one', vendorName: '라이언게코', status: 'sold', soldPrice: 50000,
        winnerName: '테스트구매자', winnerPhone: '01012345678'
    });
    const withLaterWin = await call(restartedApi, 'GET', `/api/platform/buyer-shipping?code=${encodeURIComponent(code)}`, null, '');
    assert.equal(withLaterWin.json().items.length, 4);
    assert.equal(withLaterWin.json().totals.shippingAmount, 40000);
    assert.equal(withLaterWin.json().totals.totalAmount, 1190000);
    assert.equal(withLaterWin.json().payment.status, 'additional_payment');
    assert.equal(withLaterWin.json().payment.additionalDue, 57000);
    assert.deepEqual(withLaterWin.json().items.map((item) => [item.id, item.paymentStatus]), [
        ['item-a', 'paid'], ['item-b', 'paid'], ['private-other-vendor', 'paid'], ['item-c', '']
    ]);
    const additionalLink = await call(restartedApi, 'POST', '/api/platform/channels/alpha/buyer-shipping-link', { itemId: 'item-a' });
    assert.equal(additionalLink.status, 200, additionalLink.body);
    assert.equal(additionalLink.json().messageMode, 'additional');
    assert.equal(additionalLink.json().itemSummary, 'A03');
    assert.match(additionalLink.json().message, /^테스트구매자님, 라이언게코 A03 추가 낙찰 감사합니다\./);
    assert.match(additionalLink.json().message, /기존 결제 완료: A01·A02/);
    assert.match(additionalLink.json().message, /추가 결제 금액: 57,000원/);
    assert.ok(additionalLink.json().message.endsWith(additionalLink.json().url));

    const additionalSave = await call(restartedApi, 'POST', '/api/platform/buyer-shipping', {
        code, requestId: 'buyer-save-additional-win', destinationId: 'parge', pargeRegion: '수도권',
        pargeShop: '테스트 파르게', payments: [
            { vendorKey: 'vendor-one', method: 'bank_transfer' }, { vendorKey: 'vendor-two', method: 'bank_transfer' }
        ]
    }, '');
    assert.equal(additionalSave.status, 200, additionalSave.body);
    assert.equal(additionalSave.json().payment.status, 'additional_payment');
    assert.equal(additionalSave.json().payment.additionalDue, 57000);
    const shipmentPaymentStates = Object.fromEntries((await repository.listRecords('alpha', 'shipment'))
        .map((shipment) => [shipment.itemId, shipment.paymentStatus]));
    assert.deepEqual(shipmentPaymentStates, {
        'item-a': 'paid', 'item-b': 'paid', 'private-other-vendor': 'paid', 'item-c': 'additional_payment'
    });

    const additionalConfirmed = await call(restartedApi, 'POST', '/api/platform/channels/alpha/buyer-shipping-payment', {
        itemId: 'item-c', requestId: 'payment-confirm-additional-win'
    });
    assert.equal(additionalConfirmed.status, 200, additionalConfirmed.body);
    assert.equal(additionalConfirmed.json().payment.status, 'paid');
    assert.deepEqual(additionalConfirmed.json().items.map((item) => item.paymentStatus), ['paid', 'paid', 'paid', 'paid']);
    const paidLink = await call(restartedApi, 'POST', '/api/platform/channels/alpha/buyer-shipping-link', { itemId: 'item-c' });
    assert.equal(paidLink.status, 200, paidLink.body);
    assert.equal(paidLink.json().messageMode, 'paid');
    assert.match(paidLink.json().message, /A01·A02·다른업체개체·A03 결제 완료 내역입니다\./);

    const badCode = await call(restartedApi, 'GET', `/api/platform/buyer-shipping?code=${encodeURIComponent(`${code}x`)}`, null, '');
    assert.equal(badCode.status, 401);
    const shortLinkRow = repository.records.get(`config:buyer_shipping_short_v2_${code}`);
    shortLinkRow.value = JSON.stringify({ ...JSON.parse(shortLinkRow.value), expiresAt: Date.now() - 1 });
    const expiredCode = await call(restartedApi, 'GET', `/api/platform/buyer-shipping?code=${encodeURIComponent(code)}`, null, '');
    assert.equal(expiredCode.status, 401);
    assert.equal((await repository.listRecords('alpha', 'shipment')).length, 4);
});

test('external card notice skips duplicate notification and vendor confirms without buyer report', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        shippingDefaults: { pickupLocations: ['대구 크레오'], pargeAdditionalFee: 7000, pargeJejuAdditionalFee: 4000 }
    });
    await repository.upsertRecord('alpha', 'vendor', {
        id: 'vendor-card', name: '카드업체', phone: '01077778888', paymentMethods: ['bank_transfer', 'card']
    });
    await repository.upsertRecord('alpha', 'item', {
        id: 'card-item', lotNumber: 1, name: 'A01', vendorId: 'vendor-card', vendorName: '카드업체',
        status: 'sold', soldPrice: 150000, winnerName: '구매자', winnerPhone: '01012345678'
    });
    const secret = 'vendor-card-flow-secret';
    const cardEvents = new Map();
    const notificationService = { async enqueue(channelId, event) {
        const duplicate = cardEvents.has(event.eventKey);
        cardEvents.set(event.eventKey, event);
        return { duplicate, record: { status: 'queued' } };
    } };
    const api = createPlatformApi({ repository, notificationService, adminSessionSecret: secret, logger: { error() {}, warn() {} } });
    const buyerLink = await call(api, 'POST', '/api/platform/channels/alpha/buyer-shipping-link', { itemId: 'card-item' });
    const buyerCode = new URL(buyerLink.json().url).pathname.split('/').at(-1);
    const saved = await call(api, 'POST', '/api/platform/buyer-shipping', {
        code: buyerCode,
        requestId: 'buyer-card-choice-1',
        destinationId: 'pickup-1',
        payments: [{ vendorKey: 'vendor-card', method: 'card' }]
    }, '');
    assert.equal(saved.status, 200, saved.body);
    assert.equal(saved.json().vendors[0].payment.status, 'card_link_pending');
    assert.equal(saved.json().vendors[0].contact.phone, '01077778888');
    assert.equal([...cardEvents.values()][0].templateKey, 'vendor_payment_method_registered');
    assert.equal([...cardEvents.values()][0].variables.구매자명, '구매자');
    const repeatedChoice = await call(api, 'POST', '/api/platform/buyer-shipping', {
        code: buyerCode, requestId: 'buyer-card-choice-2', destinationId: 'pickup-1',
        payments: [{ vendorKey: 'vendor-card', method: 'card' }]
    }, '');
    assert.equal(repeatedChoice.status, 200, repeatedChoice.body);
    assert.equal(cardEvents.size, 1);

    const vendorLink = await call(api, 'POST', '/api/platform/channels/alpha/vendor-checkout-link', { vendorId: 'vendor-card' });
    assert.equal(vendorLink.status, 200, vendorLink.body);
    assert.doesNotMatch(vendorLink.json().url, /01012345678/);
    const vendorCode = new URL(vendorLink.json().url).pathname.split('/').at(-1);
    const vendorInitial = await call(api, 'GET', `/api/platform/vendor-checkout?code=${vendorCode}`, null, '');
    assert.equal(vendorInitial.status, 200, vendorInitial.body);
    assert.equal(vendorInitial.json().buyers[0].phone, '01012345678');
    assert.equal(vendorInitial.json().buyers[0].payment.status, 'card_link_pending');
    const vendorInitialRevision = vendorInitial.json().revision;
    const buyerId = vendorInitial.json().buyers[0].id;
    const vendorStatus = await call(api, 'GET', `/api/platform/vendor-status?code=${vendorCode}`, null, '');
    assert.equal(vendorStatus.status, 200, vendorStatus.body);
    assert.equal(vendorStatus.json().buyers[0].phoneLast4, '5678');
    assert.equal(vendorStatus.json().buyers[0].progress.status, 'information_registered');
    assert.equal(vendorStatus.json().buyers[0].payment, undefined);
    assert.doesNotMatch(vendorStatus.body, /01012345678|cardPaymentUrl|paymentMethod|accountNumber/);

    const body = { code: vendorCode, buyerId, cardNoticeMethod: 'external', requestId: 'external-notice-1', expectedAmount: 150000 };
    const [one, two] = await Promise.all([call(api,'POST','/api/platform/vendor-checkout/card-link',body,''),call(api,'POST','/api/platform/vendor-checkout/card-link',body,'')]);
    assert.equal(one.status,200,one.body);assert.equal(two.status,200,two.body);
    assert.equal(one.json().notification.skipped,true);
    assert.equal(one.json().buyers[0].payment.cardNoticeMethod,'external');
    assert.equal(one.json().buyers[0].payment.status,'card_payment_pending');
    assert.equal(cardEvents.size,1);
    const restarted=createPlatformApi({repository,notificationService,adminSessionSecret:secret});
    const ready=(await call(restarted,'GET',`/api/platform/buyer-shipping?code=${buyerCode}`,null,'')).json();
    assert.equal(ready.vendors[0].payment.cardNoticeMethod,'external');
    assert.equal(ready.vendors[0].payment.cardPaymentUrl,'');
    const stale=await call(restarted,'POST','/api/platform/vendor-checkout/confirm-payment',{code:vendorCode,buyerId,requestId:'stale-amount-test',expectedAmount:1},'');
    assert.equal(stale.status,409);
    const confirmation={code:vendorCode,buyerId,requestId:'external-confirm-1',expectedAmount:150000};
    for(let i=0;i<2;i++){
        const result=await call(restarted,'POST','/api/platform/vendor-checkout/confirm-payment',confirmation,'');
        assert.equal(result.status,200,result.body);assert.equal(result.json().buyers[0].payment.status,'paid');
    }
    assert.equal([...cardEvents.values()].filter(e=>e.templateKey==='buyer_payment_confirmed').length,1);
    assert.equal([...cardEvents.values()].filter(e=>e.templateKey==='buyer_card_link_ready'||e.templateKey==='vendor_payment_reported').length,0);
});

test('vendor checkout link handles card URL, buyer report, confirmation, duplicate input, and restart', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        shippingDefaults: { pickupLocations: ['대구 크레오'], pargeAdditionalFee: 7000, pargeJejuAdditionalFee: 4000 }
    });
    await repository.upsertRecord('alpha', 'vendor', {
        id: 'vendor-card', name: '카드업체', phone: '01077778888', paymentMethods: ['bank_transfer', 'card']
    });
    await repository.upsertRecord('alpha', 'item', {
        id: 'card-item', lotNumber: 1, name: 'A01', vendorId: 'vendor-card', vendorName: '카드업체',
        status: 'sold', soldPrice: 150000, winnerName: '구매자', winnerPhone: '01012345678'
    });
    const secret = 'vendor-card-flow-secret';
    const cardEvents = new Map();
    const notificationService = { async enqueue(channelId, event) {
        const duplicate = cardEvents.has(event.eventKey);
        cardEvents.set(event.eventKey, event);
        return { duplicate, record: { status: 'queued' } };
    } };
    const api = createPlatformApi({ repository, notificationService, adminSessionSecret: secret, logger: { error() {}, warn() {} } });
    const buyerLink = await call(api, 'POST', '/api/platform/channels/alpha/buyer-shipping-link', { itemId: 'card-item' });
    const buyerCode = new URL(buyerLink.json().url).pathname.split('/').at(-1);
    const saved = await call(api, 'POST', '/api/platform/buyer-shipping', {
        code: buyerCode,
        requestId: 'buyer-card-choice-1',
        destinationId: 'pickup-1',
        payments: [{ vendorKey: 'vendor-card', method: 'card' }]
    }, '');
    assert.equal(saved.status, 200, saved.body);
    assert.equal(saved.json().vendors[0].payment.status, 'card_link_pending');
    assert.equal(saved.json().vendors[0].contact.phone, '01077778888');
    assert.equal([...cardEvents.values()][0].templateKey, 'vendor_payment_method_registered');
    assert.equal([...cardEvents.values()][0].variables.구매자명, '구매자');
    const repeatedChoice = await call(api, 'POST', '/api/platform/buyer-shipping', {
        code: buyerCode, requestId: 'buyer-card-choice-2', destinationId: 'pickup-1',
        payments: [{ vendorKey: 'vendor-card', method: 'card' }]
    }, '');
    assert.equal(repeatedChoice.status, 200, repeatedChoice.body);
    assert.equal(cardEvents.size, 1);

    const vendorLink = await call(api, 'POST', '/api/platform/channels/alpha/vendor-checkout-link', { vendorId: 'vendor-card' });
    assert.equal(vendorLink.status, 200, vendorLink.body);
    assert.doesNotMatch(vendorLink.json().url, /01012345678/);
    const vendorCode = new URL(vendorLink.json().url).pathname.split('/').at(-1);
    const vendorInitial = await call(api, 'GET', `/api/platform/vendor-checkout?code=${vendorCode}`, null, '');
    assert.equal(vendorInitial.status, 200, vendorInitial.body);
    assert.equal(vendorInitial.json().buyers[0].phone, '01012345678');
    assert.equal(vendorInitial.json().buyers[0].payment.status, 'card_link_pending');
    const vendorInitialRevision = vendorInitial.json().revision;
    const buyerId = vendorInitial.json().buyers[0].id;
    const vendorStatus = await call(api, 'GET', `/api/platform/vendor-status?code=${vendorCode}`, null, '');
    assert.equal(vendorStatus.status, 200, vendorStatus.body);
    assert.equal(vendorStatus.json().buyers[0].phoneLast4, '5678');
    assert.equal(vendorStatus.json().buyers[0].progress.status, 'information_registered');
    assert.equal(vendorStatus.json().buyers[0].payment, undefined);
    assert.doesNotMatch(vendorStatus.body, /01012345678|cardPaymentUrl|paymentMethod|accountNumber/);

    const rejectedUrl = await call(api, 'POST', '/api/platform/vendor-checkout/card-link', {
        code: vendorCode, buyerId, cardPaymentUrl: 'http://localhost/pay', requestId: 'card-link-invalid'
    }, '');
    assert.equal(rejectedUrl.status, 422);

    const cardBody = {
        code: vendorCode,
        buyerId,
        cardPaymentUrl: 'https://pay.example.com/orders/abc',
        requestId: 'card-link-request-1'
    };
    const [cardSaved, cardDuplicate] = await Promise.all([
        call(api, 'POST', '/api/platform/vendor-checkout/card-link', cardBody, ''),
        call(api, 'POST', '/api/platform/vendor-checkout/card-link', cardBody, '')
    ]);
    assert.equal(cardSaved.status, 200, cardSaved.body);
    assert.equal(cardDuplicate.status, 200, cardDuplicate.body);
    assert.deepEqual([cardSaved.json().duplicate, cardDuplicate.json().duplicate].sort(), [false, true]);
    assert.equal(cardSaved.json().buyers[0].payment.status, 'card_payment_pending');
    const cardNotices = [...cardEvents.values()].filter(e => e.templateKey === 'buyer_card_link_ready');
    assert.equal(cardNotices.length, 1);
    assert.equal(cardNotices[0].transport, 'alimtalk');
    assert.equal(cardNotices[0].allowSmsFallback, false);
    assert.equal(cardNotices[0].failureSmsFallback, true);
    assert.ok(cardNotices[0].variables.개체명);
    assert.match(cardNotices[0].variables.낙찰금액, /원$/);
    assert.ok(cardSaved.json().revision > vendorInitialRevision);

    const buyerReady = await call(api, 'GET', `/api/platform/buyer-shipping?code=${buyerCode}`, null, '');
    assert.equal(buyerReady.json().vendors[0].payment.cardPaymentUrl, 'https://pay.example.com/orders/abc');
    assert.equal(buyerReady.json().vendors[0].contact.phone, '01077778888');
    const reportBody = { code: buyerCode, vendorKey: 'vendor-card', requestId: 'buyer-payment-report-1' };
    const [reported, reportedAgain] = await Promise.all([
        call(api, 'POST', '/api/platform/buyer-shipping/report-payment', reportBody, ''),
        call(api, 'POST', '/api/platform/buyer-shipping/report-payment', reportBody, '')
    ]);
    assert.equal(reported.status, 200, reported.body);
    assert.equal(reportedAgain.status, 200, reportedAgain.body);
    assert.deepEqual([reported.json().duplicate, reportedAgain.json().duplicate].sort(), [false, true]);
    assert.equal(reported.json().vendors[0].payment.status, 'card_payment_reported');
    assert.equal([...cardEvents.values()].filter(e => e.templateKey === 'vendor_payment_reported').length, 1);
    assert.equal([...cardEvents.values()].find(e => e.templateKey === 'vendor_payment_reported').transport, 'alimtalk');

    const restarted = createPlatformApi({ repository, notificationService, adminSessionSecret: secret, logger: { error() {}, warn() {} } });
    const confirmBody = { code: vendorCode, buyerId, requestId: 'vendor-payment-confirm-1' };
    const confirmed = await call(restarted, 'POST', '/api/platform/vendor-checkout/confirm-payment', confirmBody, '');
    const confirmedAgain = await call(restarted, 'POST', '/api/platform/vendor-checkout/confirm-payment', confirmBody, '');
    assert.equal(confirmed.status, 200, confirmed.body);
    assert.equal(confirmed.json().buyers[0].payment.status, 'paid');
    assert.equal(confirmedAgain.json().duplicate, true);
    const buyerPaid = await call(restarted, 'GET', `/api/platform/buyer-shipping?code=${buyerCode}`, null, '');
    assert.equal(buyerPaid.json().payment.status, 'paid');
    const confirmations = [...cardEvents.values()].filter(e => e.templateKey === 'buyer_payment_confirmed');
    assert.equal(confirmations.length, 1);
    assert.equal(confirmations[0].transport, 'alimtalk');
    assert.equal(confirmations[0].recipientRole, 'buyer');
});

test('a sold transition queues buyer and vendor notices once without blocking the auction', async () => {
    const repository = new MemoryRepository();
    await repository.upsertRecord('alpha', 'vendor', {
        id: 'notice-vendor', name: '알림업체', phone: '01088887777', bankName: '테스트은행', bankAccount: '123-456', bankHolder: '알림업체'
    });
    await repository.upsertRecord('alpha', 'item', {
        id: 'notice-item', lotNumber: 1, name: 'A01', vendorId: 'notice-vendor', vendorName: '알림업체', status: 'waiting'
    });
    const queued = [];
    const api = createPlatformApi({
        repository,
        notificationService: {
            async enqueue(channelId, event) {
                queued.push({ channelId, event });
                if (event.recipientRole === 'vendor') throw new Error('temporary provider queue failure');
                return { duplicate: false, record: { status: 'pending' } };
            }
        },
        logger: { error() {}, warn() {} }
    });

    await call(api, 'GET', '/api/platform/channels', null, '');
    const pulseBefore = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    const requests = Array.from({ length: 3 }, () => call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'notice-item', status: 'sold', mode: 'sold', item: {
            soldPrice: 150000, winnerName: '테스트구매자', winnerPhone: '01012345678'
        }
    }));
    const responses = await Promise.all(requests);
    assert.ok(responses.every(response => response.status === 200), responses.map(response => response.body).join('\n'));
    assert.equal(queued.length, 2);
    assert.deepEqual(queued.map(entry => entry.event.recipientRole).sort(), ['buyer', 'vendor']);
    assert.deepEqual(queued.map(entry => entry.event.transport), ['alimtalk', 'alimtalk']);
    assert.equal(queued[0].channelId, 'alpha');
    assert.equal((await repository.getRecord('alpha', 'item', 'notice-item')).status, 'sold');
    const pulseAfterSale = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    assert.ok(
        pulseAfterSale.json().checkoutRevision > pulseBefore.json().checkoutRevision,
        `${JSON.stringify(pulseBefore.json())} -> ${JSON.stringify(pulseAfterSale.json())}`
    );

    const duplicate = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'notice-item', status: 'sold', mode: 'sold'
    });
    assert.equal(duplicate.status, 200, duplicate.body);
    assert.equal(queued.length, 2);
    const pulseAfterDuplicate = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    assert.equal(pulseAfterDuplicate.json().checkoutRevision, pulseAfterSale.json().checkoutRevision);
});

test('missing buyer phone does not suppress vendor sale notice, including duplicate requests and restart', async () => {
    const repository = new MemoryRepository();
    await repository.upsertRecord('alpha', 'vendor', {id:'v-phone', name:'판매업체', phone:'01088887777'});
    await repository.upsertRecord('alpha', 'item', {id:'no-phone', lotNumber:1, name:'A01', vendorId:'v-phone', vendorName:'판매업체', status:'waiting'});
    const queued=[];
    const options={repository, notificationService:{async enqueue(channelId,event){queued.push({channelId,event});return {record:{status:'queued'}};}}};
    let api=createPlatformApi(options);
    const path='/api/platform/channels/alpha/auction-transition';
    const body={itemId:'no-phone',status:'sold',mode:'sold',item:{soldPrice:30000,winnerName:'구매자'}};
    const responses=await Promise.all([call(api,'PUT',path,body),call(api,'PUT',path,body)]);
    for(const r of responses)assert.equal(r.status,200,r.body);
    assert.equal(queued.length,1);
    assert.equal(queued[0].event.templateKey,'vendor_win');
    assert.equal(queued[0].event.recipientPhone,'01088887777');
    assert.equal(queued[0].channelId,'alpha');
    assert.ok(responses.some(r=>r.json().notifications?.buyer?.skipped==='missing_phone'));
    api=createPlatformApi(options);
    assert.equal((await call(api,'PUT',path,body)).status,200);
    assert.equal(queued.length,1);
    assert.equal((await repository.getRecord('alpha','item','no-phone')).status,'sold');
});

test('deleting a selected lot clears the broadcast; live deletion is rejected', async () => {
    const repository=new MemoryRepository();
    await repository.upsertRecord('alpha','item',{id:'delete-me',lotNumber:1,name:'테스트',status:'live'});
    await repository.upsertRecord('alpha','broadcast',{id:'state',activeItemId:'delete-me',mode:'live',page:2});
    const api=createPlatformApi({repository});
    const path='/api/platform/channels/alpha/items/delete-me';
    assert.equal((await call(api,'DELETE',path)).status,409);
    assert.ok(await repository.getRecord('alpha','item','delete-me'));
    await repository.upsertRecord('alpha','item',{id:'delete-me',lotNumber:1,name:'테스트',status:'waiting'});
    await repository.upsertRecord('alpha','broadcast',{id:'state',activeItemId:'delete-me',mode:'standby',page:2});
    assert.equal((await call(api,'DELETE',path)).status,200);
    assert.equal((await repository.getRecord('alpha','broadcast','state')).activeItemId,'');
    assert.equal((await repository.getRecord('alpha','broadcast','state')).mode,'standby');
    assert.equal((await call(createPlatformApi({repository}),'DELETE',path)).status,200);
});

test('notification delivery status is admin-only, channel-scoped, and privacy-minimized', async () => {
    const repository = new MemoryRepository();
    const records = [{
        id: 'notice-one',
        templateKey: 'buyer_win_initial',
        transport: 'sms',
        recipientRole: 'buyer',
        recipientPhone: '01012345678',
        variables: { 구매자명: '노출되면 안 됨' },
        fallbackText: '비공개 결제 링크 https://secret.example.com',
        status: 'failed',
        attempts: 2,
        lastError: 'temporary provider error',
        createdAt: '2026-09-04T01:00:00.000Z',
        updatedAt: '2026-09-04T01:01:00.000Z'
    }];
    const notificationService = {
        async list(channelId, limit) {
            assert.equal(channelId, 'alpha');
            assert.equal(limit, 40);
            return records;
        },
        health() { return { provider: 'aligo', configured: false, smsConfigured: true }; }
    };
    const api = createPlatformApi({ repository, notificationService, logger: { error() {}, warn() {} } });

    const denied = await call(api, 'GET', '/api/platform/channels/alpha/notifications?limit=40', null, '');
    assert.equal(denied.status, 401);
    const response = await call(api, 'GET', '/api/platform/channels/alpha/notifications?limit=40');
    assert.equal(response.status, 200, response.body);
    assert.equal(response.json().channelId, 'alpha');
    assert.equal(response.json().delivery.provider, 'aligo');
    assert.equal(response.json().counts.failed, 1);
    assert.equal(response.json().notifications[0].recipientPhoneLast4, '5678');
    assert.equal(response.json().notifications[0].lastError, 'temporary provider error');
    assert.doesNotMatch(response.body, /01012345678|노출되면 안 됨|secret\.example\.com/);
});

test('BASIC sold transition assigns phone parity and rolls dice exactly once per lifecycle', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        broadcastProfile: 'basic-dice',
        groups: [{ id: 'odd', name: '홀팀' }, { id: 'even', name: '짝팀' }],
        scoreboards: [
            { id: 'sales', name: '낙찰', dimension: 'winnerGroup', metric: 'soldAmount' },
            { id: 'points', name: '기여도', dimension: 'winnerGroup', metric: 'points' }
        ],
        audienceCompetition: { enabled: true, assignment: 'phone-parity', metric: 'soldPrice', contribution: 'dice' }
    });
    let rolls = 0;
    const api = createPlatformApi({ repository, diceRoll: () => { rolls += 1; return 5; }, logger: { error() {}, warn() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: {
            id: 'basic_item', lotNumber: 1, name: '단일 업체 개체', vendorName: '단일 업체', status: 'waiting',
            attributes: { bid_log: JSON.stringify([{ name: '홀수낙찰자/12345679', bidder_key: 'winner', amount: 40 }]) }
        }
    });
    await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'basic_item', status: 'live', mode: 'live'
    });
    const liveBroadcast = await call(api, 'GET', '/api/platform/channels/alpha/broadcast?page=3', null, '');
    const liveBid = liveBroadcast.json().items[0].bidLog[0];
    assert.equal(liveBid.audience_group_key, 'odd');
    assert.equal(liveBid.audience_group_source, 'phone');
    assert.equal(liveBid.amount_won, 400000);
    const sold = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'basic_item', status: 'sold', mode: 'sold', item: { soldPrice: 40, winnerAlias: '홀수낙찰자/12345679' }
    });
    assert.equal(sold.status, 200, sold.body);
    assert.equal(sold.json().item.soldPrice, 40);
    assert.equal(sold.json().item.attributes.audience_group_key, 'odd');
    assert.equal(sold.json().item.attributes.audience_dice_face, 5);
    assert.equal(sold.json().item.attributes.audience_contribution_amount, 200);
    assert.equal(rolls, 1);
    const eventId = sold.json().item.attributes.audience_dice_event_id;

    const duplicate = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'basic_item', status: 'sold', mode: 'sold', item: { soldPrice: 40, winnerAlias: '홀수낙찰자/12345679' }
    });
    assert.equal(duplicate.json().item.attributes.audience_dice_event_id, eventId);
    assert.equal(rolls, 1);

    const restartedApi = createPlatformApi({ repository, diceRoll: () => { rolls += 1; return 6; }, logger: { error() {}, warn() {} } });
    const afterRestart = await call(restartedApi, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'basic_item', status: 'sold', mode: 'sold'
    });
    assert.equal(afterRestart.json().item.attributes.audience_dice_event_id, eventId);
    assert.equal(rolls, 1);

    await call(restartedApi, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'basic_item', status: 'live', mode: 'live', item: {
            attributes: { bid_log: JSON.stringify([{ name: '짝수낙찰자/12345678', bidder_key: 'winner-even', amount: 30 }]) }
        }
    });
    const resold = await call(restartedApi, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'basic_item', status: 'sold', mode: 'sold', item: { soldPrice: 30, winnerAlias: '짝수낙찰자/12345678' }
    });
    assert.equal(resold.json().item.attributes.audience_group_key, 'even');
    assert.equal(resold.json().item.attributes.audience_dice_face, 6);
    assert.equal(resold.json().item.attributes.audience_contribution_amount, 180);
    assert.notEqual(resold.json().item.attributes.audience_dice_event_id, eventId);
    assert.equal(rolls, 2);

    await call(restartedApi, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'basic_item', status: 'live', mode: 'live', item: {
            attributes: { bid_log: JSON.stringify([{ name: '리더', bidder_key: 'leader-stable-key', amount: 10 }]) }
        }
    });
    const fallbackSold = await call(restartedApi, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'basic_item', status: 'sold', mode: 'sold', item: { soldPrice: 10, winnerAlias: 'leader-stable-key' }
    });
    assert.ok(['odd', 'even'].includes(fallbackSold.json().item.attributes.audience_group_key));
    assert.equal(fallbackSold.json().item.attributes.audience_group_source, 'fallback');
    assert.equal(rolls, 3);
});

test('BASIC default dice roll uses the pre-sale contribution deficit without changing the sold lifecycle', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        broadcastProfile: 'basic-dice',
        groups: [{ id: 'odd', name: '홀팀' }, { id: 'even', name: '짝팀' }],
        scoreboards: [{ id: 'points', name: '기여도', dimension: 'winnerGroup', metric: 'points' }],
        audienceCompetition: { enabled: true, assignment: 'phone-parity', metric: 'soldPrice', contribution: 'dice' }
    });
    await repository.upsertRecord('alpha', 'item', {
        id: 'even_leader', lotNumber: 1, name: '기존 짝팀 낙찰', status: 'sold', soldPrice: 100,
        attributes: { audience_group_key: 'even', audience_contribution_amount: 100 }
    });
    const api = createPlatformApi({
        repository,
        diceRandomInt: (maximum) => Math.floor(maximum * 0.8),
        logger: { error() {}, warn() {} }
    });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: {
            id: 'odd_challenger', lotNumber: 2, name: '홀팀 도전자', status: 'waiting',
            attributes: { bid_log: JSON.stringify([{ name: '홀수낙찰자/12345679', bidder_key: 'odd-winner', amount: 40 }]) }
        }
    });
    await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'odd_challenger', status: 'live', mode: 'live'
    });
    const sold = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'odd_challenger', status: 'sold', mode: 'sold', item: { soldPrice: 40, winnerAlias: '홀수낙찰자/12345679' }
    });
    assert.equal(sold.status, 200, sold.body);
    assert.equal(sold.json().item.attributes.audience_group_key, 'odd');
    assert.equal(sold.json().item.attributes.audience_dice_face, 6);
    assert.equal(sold.json().item.attributes.audience_contribution_amount, 240);

    const duplicate = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'odd_challenger', status: 'sold', mode: 'sold'
    });
    assert.equal(duplicate.json().item.attributes.audience_dice_face, 6);
    assert.equal(duplicate.json().item.attributes.audience_contribution_amount, 240);
});

test('BASIC stores one shared ticker value when either P1 or P2 edits it', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        broadcastProfile: 'basic-dice'
    });
    const api = createPlatformApi({ repository, logger: { error() {}, warn() {} } });
    let response = await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-state', {
        page2Ticker: '두 화면 공통 안내', page2TickerInterval: 8
    });
    assert.equal(response.status, 200, response.body);
    assert.equal(response.json().state.page1Ticker, '두 화면 공통 안내');
    assert.equal(response.json().state.page2Ticker, '두 화면 공통 안내');
    assert.equal(response.json().state.page1TickerInterval, 8);
    assert.equal(response.json().state.page2TickerInterval, 8);

    response = await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-state', {
        page1Ticker: 'P1에서 다시 수정', page1TickerInterval: 6
    });
    assert.equal(response.json().state.page1Ticker, 'P1에서 다시 수정');
    assert.equal(response.json().state.page2Ticker, 'P1에서 다시 수정');
    assert.equal(response.json().state.page1TickerInterval, 6);
    assert.equal(response.json().state.page2TickerInterval, 6);
});

class ResponseCapture {
    writeHead(status, headers) { this.status = status; this.headers = headers; }
    end(body = '') { this.body = String(body); }
    json() { return JSON.parse(this.body || '{}'); }
}

function req(method, body, admin = 'secret', headers = {}) {
    const request = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    request.method = method;
    request.headers = { host: 'creo.test', ...headers, ...(admin ? { 'x-creo-admin': admin } : {}) };
    return request;
}

async function call(api, method, pathname, body, admin = 'secret', headers = {}) {
    const response = new ResponseCapture();
    await api.handle(req(method, body, admin, headers), response, new URL(`https://creo.test${pathname}`));
    return response;
}

test('CREWART weighted assignment excludes the leader and roulette follows the configured outcome table', () => {
    const weights = crewartAssignmentWeights([
        { status: 'sold', soldPrice: 100, attributes: { crewart_house_key: 'R' } },
        { status: 'sold', soldPrice: 80, attributes: { crewart_house_key: 'G' } },
        { status: 'sold', soldPrice: 50, attributes: { crewart_house_key: 'B' } },
        { status: 'sold', soldPrice: 10, attributes: { crewart_house_key: 'Y' } }
    ]);
    assert.deepEqual(weights, { R: 0, G: 10, B: 30, Y: 60 });
    assert.deepEqual(crewartAssignmentWeights([]), { R: 25, G: 25, B: 25, Y: 25 });
    assert.deepEqual(crewartAssignmentWeights([
        { status: 'live', attributes: { bid_log: JSON.stringify([{ amount: 10, crewart_house_key: 'R' }]) } },
        { status: 'sold', soldPrice: 80000, attributes: { crewart_house_key: 'G' } },
        { status: 'sold', soldPrice: 50000, attributes: { crewart_house_key: 'B' } },
        { status: 'sold', soldPrice: 10000, attributes: { crewart_house_key: 'Y' } }
    ]), { R: 0, G: 10, B: 30, Y: 60 });
    const expected = CREWART_ROULETTE_OUTCOMES.reduce(
        (sum, outcome) => sum + outcome.multiplier * outcome.weight / 100,
        0
    );
    assert.ok(Math.abs(expected - 1.925) < Number.EPSILON * 4);
    assert.deepEqual(CREWART_ROULETTE_OUTCOMES, [
        { multiplier: 0.25, weight: 10 },
        { multiplier: 0.5, weight: 20 },
        { multiplier: 2, weight: 40 },
        { multiplier: 3, weight: 20 },
        { multiplier: 4, weight: 10 }
    ]);
    assert.deepEqual(
        [0, 9, 10, 29, 30, 69, 70, 89, 90, 99].map((value) => chooseCrewartRouletteMultiplier(() => value)),
        [0.25, 0.25, 0.5, 0.5, 2, 2, 3, 3, 4, 4]
    );
    assert.equal(floorContribution(150000, 0.25), 30000);
    assert.equal(floorContribution(150000, 0.5), 70000);
});

test('admin login exchanges the password for an HttpOnly session and logout revokes it', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const requestHeaders = { 'x-forwarded-for': '203.0.113.8', 'x-forwarded-proto': 'https' };

    const rejected = await call(api, 'POST', '/api/platform/auth/login', { password: 'wrong' }, '', requestHeaders);
    assert.equal(rejected.status, 401);
    assert.equal(rejected.headers['Set-Cookie'], undefined);

    const login = await call(api, 'POST', '/api/platform/auth/login', { password: 'secret' }, '', requestHeaders);
    assert.equal(login.status, 200);
    assert.equal(login.json().authenticated, true);
    assert.match(login.headers['Set-Cookie'], /^creo_admin_session=/);
    assert.match(login.headers['Set-Cookie'], /HttpOnly/);
    assert.match(login.headers['Set-Cookie'], /SameSite=Strict/);
    assert.match(login.headers['Set-Cookie'], /Secure/);

    const cookie = login.headers['Set-Cookie'].split(';')[0];
    const sessionHeaders = { ...requestHeaders, cookie };
    const session = await call(api, 'GET', '/api/platform/admin-check', null, '', sessionHeaders);
    assert.equal(session.json().authenticated, true);
    const protectedChannels = await call(api, 'GET', '/api/platform/channels', null, '', sessionHeaders);
    assert.equal(protectedChannels.json().channels.length, 2);

    const logout = await call(api, 'POST', '/api/platform/auth/logout', {}, '', sessionHeaders);
    assert.equal(logout.status, 200);
    assert.match(logout.headers['Set-Cookie'], /Max-Age=0/);
    const expired = await call(api, 'GET', '/api/platform/admin-check', null, '', sessionHeaders);
    assert.equal(expired.json().authenticated, false);
});

test('operational channel lists hide archived channels unless the admin manager requests them', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[1].status = 'archived';
    const api = createPlatformApi({ repository, logger: { error() {} } });

    const operational = await call(api, 'GET', '/api/platform/channels');
    assert.deepEqual(operational.json().channels.map(channel => channel.id), ['alpha']);

    const manager = await call(api, 'GET', '/api/platform/channels?includeArchived=1');
    assert.deepEqual(manager.json().channels.map(channel => channel.id), ['alpha', 'beta']);

    const publicAttempt = await call(api, 'GET', '/api/platform/channels?includeArchived=1', null, '');
    assert.deepEqual(publicAttempt.json().channels.map(channel => channel.id), ['alpha']);
});

test('signed admin sessions survive an API restart but reject another secret or a tampered token', async () => {
    const repository = new MemoryRepository();
    const options = { repository, logger: { error() {} }, adminSessionSecret: 'stable-deploy-secret' };
    const firstApi = createPlatformApi(options);
    const headers = { 'x-forwarded-for': '203.0.113.10', 'x-forwarded-proto': 'https' };
    const login = await call(firstApi, 'POST', '/api/platform/auth/login', { password: 'secret' }, '', headers);
    const cookie = login.headers['Set-Cookie'].split(';')[0];

    const restartedApi = createPlatformApi(options);
    const restarted = await call(restartedApi, 'GET', '/api/platform/admin-check', null, '', { ...headers, cookie });
    assert.equal(restarted.json().authenticated, true);

    const otherApi = createPlatformApi({ ...options, adminSessionSecret: 'different-secret' });
    const rejected = await call(otherApi, 'GET', '/api/platform/admin-check', null, '', { ...headers, cookie });
    assert.equal(rejected.json().authenticated, false);

    const tamperedCookie = `${cookie.slice(0, -1)}${cookie.endsWith('a') ? 'b' : 'a'}`;
    const tampered = await call(restartedApi, 'GET', '/api/platform/admin-check', null, '', { ...headers, cookie: tamperedCookie });
    assert.equal(tampered.json().authenticated, false);
});

test('admin login throttles repeated incorrect passwords', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const headers = { 'x-forwarded-for': '203.0.113.9' };
    for (let index = 0; index < 6; index += 1) {
        const response = await call(api, 'POST', '/api/platform/auth/login', { password: 'wrong' }, '', headers);
        assert.equal(response.status, 401);
    }
    const blocked = await call(api, 'POST', '/api/platform/auth/login', { password: 'secret' }, '', headers);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers['Retry-After']) > 0);
});

test('vendor records with identical ids remain isolated by channel', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    let response = await call(api, 'POST', '/api/platform/channels/alpha/vendors', { record: { id: 'same', name: '알파 업체' } });
    assert.equal(response.status, 201);
    response = await call(api, 'POST', '/api/platform/channels/beta/vendors', { record: { id: 'same', name: '베타 업체' } });
    assert.equal(response.status, 201);
    const alpha = await call(api, 'GET', '/api/platform/channels/alpha/workspace');
    const beta = await call(api, 'GET', '/api/platform/channels/beta/workspace');
    assert.equal(alpha.json().vendors[0].name, '알파 업체');
    assert.equal(beta.json().vendors[0].name, '베타 업체');
});

test('pinball broadcast sessions are channel-isolated, persistent, and suppress duplicate commands', async () => {
    const repository = new MemoryRepository();
    const options = { repository, logger: { error() {} }, adminSessionSecret: 'pinball-test-secret' };
    const api = createPlatformApi(options);

    let response = await call(api, 'GET', '/api/platform/channels/alpha/pinball-session', null, '');
    assert.equal(response.status, 200);
    assert.equal(response.json().session.phase, 'idle');

    const prepareBody = {
        action: 'prepare', requestId: 'prepare_request_001', expectedRevision: 0,
        seed: 'stable-seed-001', entries: ['김상정*2', '배원직'],
        config: { eventTitle: '라이언게코', themePreset: 'ryangecko', defaultSpeed: 1.5, renderFps: 120, autoRecording: true }
    };
    const denied = await call(api, 'PUT', '/api/platform/channels/alpha/pinball-session', prepareBody, '');
    assert.equal(denied.status, 401);

    response = await call(api, 'PUT', '/api/platform/channels/alpha/pinball-session', prepareBody);
    assert.equal(response.status, 200);
    const prepared = response.json().session;
    assert.equal(prepared.phase, 'prepared');
    assert.equal(prepared.ballCount, 3);
    assert.equal(prepared.config.themePreset, 'ryangecko');
    assert.equal(prepared.config.renderFps, 120);
    assert.equal(prepared.config.autoRecording, false);
    assert.equal(prepared.revision, 1);

    const duplicate = await call(api, 'PUT', '/api/platform/channels/alpha/pinball-session', prepareBody);
    assert.equal(duplicate.status, 200);
    assert.equal(duplicate.json().duplicate, true);
    assert.equal(duplicate.json().session.runId, prepared.runId);
    assert.equal(duplicate.json().session.revision, 1);

    const beta = await call(api, 'GET', '/api/platform/channels/beta/pinball-session', null, '');
    assert.equal(beta.json().session.phase, 'idle');
    assert.deepEqual(beta.json().session.entries, []);

    const restartedApi = createPlatformApi(options);
    const afterRestart = await call(restartedApi, 'GET', '/api/platform/channels/alpha/pinball-session', null, '');
    assert.equal(afterRestart.json().session.runId, prepared.runId);
    assert.deepEqual(afterRestart.json().session.entries, ['김상정*2', '배원직']);
});

test('pinball lifecycle rejects stale concurrent changes and accepts an idempotent result', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const preparedResponse = await call(api, 'PUT', '/api/platform/channels/alpha/pinball-session', {
        action: 'prepare', requestId: 'prepare_lifecycle_001', expectedRevision: 0,
        seed: 'lifecycle-seed', entries: ['김상정*2', '배원직'], config: {}
    });
    const prepared = preparedResponse.json().session;

    const [first, stale] = await Promise.all([
        call(api, 'PUT', '/api/platform/channels/alpha/pinball-session', {
            action: 'start', requestId: 'start_lifecycle_001', expectedRevision: prepared.revision
        }),
        call(api, 'PUT', '/api/platform/channels/alpha/pinball-session', {
            action: 'prepare', requestId: 'prepare_lifecycle_002', expectedRevision: prepared.revision,
            seed: 'unsafe-overwrite', entries: ['다른 사람', '또 다른 사람'], config: {}
        })
    ]);
    assert.deepEqual([first.status, stale.status].sort(), [200, 409]);
    const running = (first.status === 200 ? first : stale).json().session;
    assert.equal(running.phase, 'running');

    const retry = await call(api, 'PUT', '/api/platform/channels/alpha/pinball-session', {
        action: 'start', requestId: 'start_lifecycle_001', expectedRevision: prepared.revision
    });
    assert.equal(retry.status, 200);
    assert.equal(retry.json().duplicate, true);
    assert.equal(retry.json().session.command.id, running.command.id);

    const invalidWinner = await call(api, 'POST', '/api/platform/channels/alpha/pinball-session/complete', {
        runId: running.runId, commandId: running.command.id, winner: '목록에 없음'
    }, '');
    assert.equal(invalidWinner.status, 422);

    const incompleteRanking = await call(api, 'POST', '/api/platform/channels/alpha/pinball-session/complete', {
        runId: running.runId, commandId: running.command.id, winner: '김상정',
        standings: [{ rank: 1, name: '김상정', finished: true }]
    }, '');
    assert.equal(incompleteRanking.status, 422);

    const completed = await call(api, 'POST', '/api/platform/channels/alpha/pinball-session/complete', {
        runId: running.runId, commandId: running.command.id, winner: '김상정',
        standings: [
            { rank: 1, name: '김상정', finished: true },
            { rank: 2, name: '배원직', finished: false },
            { rank: 3, name: '김상정', finished: false }
        ]
    }, '');
    assert.equal(completed.status, 200);
    assert.equal(completed.json().session.phase, 'complete');
    assert.equal(completed.json().session.result.winner, '김상정');
    assert.deepEqual(completed.json().session.result.standings.map((row) => row.rank), [1, 2, 3]);

    const duplicateCompletion = await call(api, 'POST', '/api/platform/channels/alpha/pinball-session/complete', {
        runId: running.runId, commandId: running.command.id, winner: '김상정',
        standings: completed.json().session.result.standings
    }, '');
    assert.equal(duplicateCompletion.status, 200);
    assert.equal(duplicateCompletion.json().duplicate, true);

    const nextRound = await call(api, 'PUT', '/api/platform/channels/alpha/pinball-session', {
        action: 'prepare', requestId: 'prepare_lifecycle_003', expectedRevision: completed.json().session.revision,
        seed: 'next-round', entries: ['새 참가자', '두 번째'], config: {}
    });
    assert.equal(nextRound.status, 200);
    assert.equal(nextRound.json().session.phase, 'prepared');
    assert.notEqual(nextRound.json().session.runId, running.runId);
    assert.equal(nextRound.json().session.result, null);
    assert.equal(nextRound.json().session.history[0].runId, running.runId);
    assert.equal(nextRound.json().session.history[0].standings.length, 3);
});

test('pinball last-five selection validates results, survives restart and excludes duplicate people', async () => {
    const repository=new MemoryRepository();
    const options={repository,logger:{error(){}}};
    let api=createPlatformApi(options);
    const path='/api/platform/channels/alpha/pinball-session';
    const names=['가 (1111)','나 (2222)','다 (3333)','라 (4444)','마 (5555)','바 (6666)'];
    const prepare={action:'prepare',requestId:'multi_prepare_001',expectedRevision:0,seed:'multi-seed',
        entries:[names[0]+'*2',...names.slice(1)],config:{winnerMode:'last',winnerCount:5,themePreset:'national'}};
    const prepared=(await call(api,'PUT',path,prepare)).json().session;
    assert.equal(prepared.config.winnerCount,5);
    assert.equal(prepared.config.themePreset,'national');
    assert.equal((await call(api,'PUT',path,prepare)).json().duplicate,true);
    const starts=await Promise.all([1,2].map(()=>call(api,'PUT',path,{action:'start',requestId:'multi_start_001',expectedRevision:1})));
    assert(starts.every(result=>result.status===200));
    const running=starts[0].json().session;
    api=createPlatformApi(options);
    assert.equal((await call(api,'GET',path,null,'')).json().session.phase,'running');
    const standings=[names[0],names[0],...names.slice(1)].map((name,i)=>({rank:i+1,name,finished:i<2}));
    const result={runId:running.runId,commandId:running.command.id,winner:names[1],winners:names.slice(1),standings};
    for(const patch of [
        {winners:[names[1],names[1],...names.slice(3)]},
        {winners:names.slice(1,5)},
        {standings:standings.map((row,i)=>i===0?{...row,name:names[1]}:row)},
        {standings:standings.map((row,i)=>({...row,finished:i===0||i===3}))},
    ]) assert.equal((await call(api,'POST',path+'/complete',{...result,...patch},'')).status,422);
    assert.equal((await call(api,'POST',path+'/complete',{...result,commandId:'stale-command'},'')).status,409);
    const replies=await Promise.all([1,2].map(()=>call(api,'POST',path+'/complete',result,'')));
    assert(replies.every(reply=>reply.status===200));
    assert.deepEqual(replies[0].json().session.result.winners,names.slice(1));
    assert.equal(replies[1].json().duplicate,true);
    api=createPlatformApi(options);
    const restored=(await call(api,'GET',path,null,'')).json().session;
    assert.deepEqual(restored.result.winners,names.slice(1));
    assert.equal(restored.history.length,1);
    assert.equal((await call(api,'GET',path.replace('alpha','beta'),null,'')).json().session.result,null);
    const next=await call(api,'PUT',path,{...prepare,expectedRevision:restored.revision,requestId:'multi_prepare_002'});
    assert.equal(next.json().session.result,null);
    assert.deepEqual(next.json().session.history[0].winners,names.slice(1));
    assert.equal((await call(api,'POST',path+'/complete',result,'')).status,409);
    assert.equal((await repository.listRecords('alpha','notification')).length,0);
});

test('pinball rejects impossible winner counts and validates first N distinct arrivals', async () => {
    const repository=new MemoryRepository(),api=createPlatformApi({repository,logger:{error(){}}});
    const path='/api/platform/channels/alpha/pinball-session';
    const prepare={action:'prepare',requestId:'first_multi_001',expectedRevision:0,seed:'first-seed',
        entries:['A*2','B','C'],config:{winnerMode:'first',winnerCount:4}};
    assert.equal((await call(api,'PUT',path,prepare)).status,422);
    assert.equal((await call(api,'PUT',path,{...prepare,config:{winnerMode:'last',winnerCount:3}})).status,422);
    assert.equal((await call(api,'PUT',path,{...prepare,config:{winnerMode:'first',winnerCount:2}})).status,200);
    const running=(await call(api,'PUT',path,{action:'start',requestId:'first_start_001',expectedRevision:1})).json().session;
    const result={runId:running.runId,commandId:running.command.id,winner:'A',winners:['A','B'],
        standings:['A','A','B','C'].map((name,i)=>({rank:i+1,name,finished:i<3}))};
    assert.equal((await call(api,'POST',path+'/complete',result,'')).status,200);
    assert.deepEqual((await call(api,'GET',path,null,'')).json().session.result.winners,['A','B']);
});

test('duplicating a legacy channel keeps its broadcast profile but starts on isolated platform data', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        dataAdapter: 'legacy-cdcup',
        broadcastProfile: 'cdcup-tournament',
        pages: { archives: '/legacy-archives.html' },
        legacy: { items: true, managementUrl: '/legacy.html', controlUrl: '/legacy-control.html' }
    });
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-state', {
        hostName1: '공통 진행자', page1Ticker: '복제 자막', activeItemId: 'source-live-item', mode: 'live',
        audienceSessionId: 'source-session', audienceSessionStatus: 'active', audienceSessionLockedAt: '2026-08-27T00:00:00.000Z',
        quizStatus: 'closed', quizWinner: '이전 당첨자', quizAnswer: '이전 정답',
        layoutPlacements: { 'p1-hosts': { x: 7, y: 9, width: 42, height: 18, fontScale: 1.2 } }
    });
    await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-config', { patch: { ticker: '복제 자막', bracket_full_show: '1' } });
    const response = await call(api, 'POST', '/api/platform/channels/alpha/duplicate', {
        channel: { id: 'alpha-copy', name: '알파 복제' },
        expectedVersion: repository.catalog.version
    });
    assert.equal(response.status, 201);
    assert.equal(response.json().channel.dataAdapter, 'platform');
    assert.equal(response.json().channel.broadcastProfile, 'cdcup-tournament');
    assert.deepEqual(response.json().channel.pages, {});
    assert.equal(response.json().channel.legacy.items, false);
    const workspace = await call(api, 'GET', '/api/platform/channels/alpha-copy/workspace');
    assert.deepEqual(workspace.json().items, []);
    assert.deepEqual(workspace.json().vendors, []);
    assert.equal(workspace.json().broadcast.hostName1, '');
    assert.equal(workspace.json().broadcast.page1Ticker, '');
    assert.equal(workspace.json().broadcast.layoutPlacements['p1-hosts'].x, 7);
    assert.equal(workspace.json().broadcast.activeItemId, '');
    assert.equal(workspace.json().broadcast.mode, 'standby');
    assert.equal(workspace.json().broadcast.audienceSessionId, '');
    assert.equal(workspace.json().broadcast.audienceSessionStatus, '');
    assert.equal(workspace.json().broadcast.quizStatus, 'ready');
    assert.equal(workspace.json().broadcast.quizWinner, '');
    const copiedConfig = await call(api, 'GET', '/api/platform/channels/alpha-copy/broadcast-config', null, '');
    assert.equal(copiedConfig.json().config.ticker, '복제 자막');
    assert.equal(copiedConfig.json().config.bracket_full_show, '1');
});

test('a newly created channel stays isolated through registration, layout, live auction, and broadcast reads', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const created = await call(api, 'POST', '/api/platform/channels', {
        channel: { id: 'new-auction', name: '신규 경매', shortName: '신규', status: 'active', dataAdapter: 'platform', broadcastProfile: 'standard' },
        expectedVersion: repository.catalog.version
    });
    assert.equal(created.status, 201, created.body);

    await call(api, 'POST', '/api/platform/channels/new-auction/vendors', {
        record: { id: 'new-vendor', name: '신규 업체' }
    });
    await call(api, 'POST', '/api/platform/channels/new-auction/items', {
        record: { id: 'shared-item', lotNumber: 1, name: '신규 채널 개체', vendorId: 'new-vendor', status: 'waiting' }
    });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'shared-item', lotNumber: 1, name: '기존 채널 개체', status: 'waiting' }
    });
    await call(api, 'PUT', '/api/platform/channels/new-auction/broadcast-config', {
        patch: { 'layout:p2': JSON.stringify({ slots: { 'p2-info': { x: 10, y: 12, width: 45, height: 24 } } }) }
    });
    await call(api, 'PUT', '/api/platform/channels/new-auction/broadcast-state', {
        page: 2, page2ProgressOn: true, page2Ticker: '신규 채널 자막',
        layoutPlacements: { 'p2-info': { x: 10, y: 12, width: 45, height: 24, fontScale: 1.2 } }
    });

    const switched = await call(api, 'PUT', '/api/platform/active-channel', {
        channelId: 'new-auction', expectedCurrentChannelId: 'alpha', confirmChannelId: 'new-auction'
    });
    assert.equal(switched.status, 200, switched.body);
    const live = await call(api, 'PUT', '/api/platform/channels/new-auction/auction-transition', {
        itemId: 'shared-item', status: 'live', mode: 'live', state: { page: 2 }
    });
    assert.equal(live.status, 200, live.body);

    const [workspace, broadcast, config, alphaWorkspace, catalog] = await Promise.all([
        call(api, 'GET', '/api/platform/channels/new-auction/workspace'),
        call(api, 'GET', '/api/platform/channels/new-auction/broadcast', null, ''),
        call(api, 'GET', '/api/platform/channels/new-auction/broadcast-config', null, ''),
        call(api, 'GET', '/api/platform/channels/alpha/workspace'),
        call(api, 'GET', '/api/platform/channels')
    ]);
    assert.deepEqual(workspace.json().vendors.map((row) => row.name), ['신규 업체']);
    assert.deepEqual(workspace.json().items.map((row) => row.name), ['신규 채널 개체']);
    assert.equal(workspace.json().broadcast.activeItemId, 'shared-item');
    assert.equal(broadcast.json().items[0].name, '신규 채널 개체');
    assert.equal(broadcast.json().state.page2Ticker, '신규 채널 자막');
    assert.deepEqual(broadcast.json().state.layoutPlacements['p2-info'], { x: 10, y: 12, width: 45, height: 24, fontScale: 1.2, opacity: 100, visible: true });
    assert.match(config.json().config['layout:p2'], /p2-info/);
    assert.equal(alphaWorkspace.json().items[0].name, '기존 채널 개체');
    assert.equal(alphaWorkspace.json().items[0].status, 'waiting');
    const newChannel = catalog.json().channels.find((channel) => channel.id === 'new-auction');
    assert.equal(newChannel.links.workspace, '/channel-workspace.html?channel=new-auction');
    assert.equal(newChannel.links.control, '/broadcast-studio.html?channel=new-auction');
    assert.equal(newChannel.links.shipping, '/shipping.html?channel=new-auction');
});

test('channel broadcast layout config is public-read, admin-write, isolated, and sanitized', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const denied = await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-config', { patch: { ticker: '거부' } }, '');
    assert.equal(denied.status, 401);
    let response = await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-config', {
        patch: { ticker: '알파 자막', bracket_full_show: 1, admin_pw: '노출 금지', 'bad key': '제외' }
    });
    assert.equal(response.status, 200);
    assert.equal(response.json().config.ticker, '알파 자막');
    assert.equal(response.json().config.bracket_full_show, '1');
    assert.equal(response.json().config.admin_pw, undefined);
    response = await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-config', { patch: { ticker: null } });
    assert.equal(response.json().config.ticker, undefined);
    const alpha = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-config', null, '');
    const beta = await call(api, 'GET', '/api/platform/channels/beta/broadcast-config', null, '');
    assert.equal(alpha.status, 200);
    assert.equal(alpha.json().config.bracket_full_show, '1');
    assert.deepEqual(beta.json().config, {});
});

test('an item cannot reference a vendor from another channel', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/vendors', { record: { id: 'alpha_vendor', name: '알파 업체' } });
    const response = await call(api, 'POST', '/api/platform/channels/beta/items', { record: { lotNumber: 1, name: '개체', vendorId: 'alpha_vendor' } });
    assert.equal(response.status, 422);
    assert.match(response.json().error, /등록되지 않은 업체/);
});

test('public broadcast payload excludes shipping and winner contacts', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await repository.upsertRecord('alpha', 'item', { id: 'item_1', lotNumber: 1, name: '개체', winnerPhone: '01000000000' });
    const response = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(response.status, 200);
    assert.equal(response.json().items[0].winnerPhone, undefined);
});

test('group assignments are channel-configured and enrich public scoreboard data', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const catalog = await repository.getCatalog();
    const alpha = normalizeChannel({ ...catalog.channels.find((channel) => channel.id === 'alpha'), groups: [{ id: 'red', name: 'RED', color: '#aa0000' }] });
    await repository.saveCatalog(catalog.channels.map((channel) => channel.id === 'alpha' ? alpha : channel));
    await call(api, 'POST', '/api/platform/channels/alpha/vendors', { record: { id: 'vendor_red', name: 'RED 업체', groupId: 'red' } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'item_red', lotNumber: 1, name: '개체', vendorId: 'vendor_red', soldPrice: 50000, status: 'sold', points: 5 } });
    const response = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(response.status, 200);
    assert.equal(response.json().items[0].groupId, 'red');
    assert.equal(response.json().items[0].points, 5);
});

test('separate rankings channel aggregates live data without archive duplication', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        scoreboards: [{ id: 'vendors', name: 'Vendor totals', dimension: 'vendor', metric: 'soldAmount', unit: 'KRW', topN: 8 }]
    });
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/vendors', { record: { id: 'alpha_vendor', name: 'Alpha vendor' } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'alpha_item', lotNumber: 1, name: 'Alpha item', vendorId: 'alpha_vendor', status: 'sold', soldPrice: 120000, winnerPhone: '01012345678' } });
    const response = await call(api, 'GET', '/api/platform/channels/alpha/rankings', null, '');
    assert.equal(response.status, 200);
    assert.equal(response.json().scoreboards[0].rows[0].total, 120000);
    assert.equal(JSON.stringify(response.json()).includes('01012345678'), false);
});

test('round archives preserve the episode snapshot and ranking detail per channel', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/vendors', { record: { id: 'alpha_vendor', name: 'alpha vendor' } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'alpha_item', lotNumber: 1, name: 'alpha item', vendorId: 'alpha_vendor', status: 'sold', soldPrice: 120000, winnerName: 'winner' } });
    await call(api, 'POST', '/api/platform/channels/beta/vendors', { record: { id: 'beta_vendor', name: 'beta vendor' } });
    await call(api, 'POST', '/api/platform/channels/beta/items', { record: { id: 'beta_item', lotNumber: 1, name: 'beta item', vendorId: 'beta_vendor', status: 'sold', soldPrice: 90000 } });

    let response = await call(api, 'POST', '/api/platform/channels/alpha/archives', { title: 'alpha round' });
    assert.equal(response.status, 201);
    assert.equal(response.json().archive.title, 'alpha round');
    const archiveId = response.json().archive.id;

    response = await call(api, 'GET', '/api/platform/channels/alpha/archives');
    assert.equal(response.json().archives.length, 1);
    const listed = response.json().archives[0];
    assert.equal(listed.itemCount, 1);
    assert.equal(listed.soldCount, 1);
    assert.equal(listed.totalSoldAmount, 120000);
    const stored = await repository.getRecord('alpha', 'archive', archiveId);
    assert.equal(stored.items.length, 1);
    assert.ok(Array.isArray(stored.scoreboards));
    const detail = await call(api, 'GET', `/api/platform/channels/alpha/archives/${archiveId}`);
    const archive = detail.json().archive;
    assert.equal(archive.items[0].name, 'alpha item');
    assert.ok(Array.isArray(archive.scoreboards));
    const beta = await call(api, 'GET', '/api/platform/channels/beta/archives');
    assert.equal(beta.json().archives.length, 0);
});
test('public broadcast hides a quiz answer until the operator closes the quiz', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-state', {
        page3On: true, quizOn: true, quizStatus: 'open', quizQuestion: '문제', quizAnswer: '비밀 정답'
    });
    let response = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(response.json().state.quizAnswer, '');
    await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-state', {
        page3On: true, quizOn: true, quizStatus: 'closed', quizQuestion: '문제', quizAnswer: '비밀 정답'
    });
    response = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(response.json().state.quizAnswer, '비밀 정답');
});

test('universal broadcast channel can only switch to a catalog channel', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    let response = await call(api, 'PUT', '/api/platform/active-channel', { channelId: 'beta' });
    assert.equal(response.status, 409);
    assert.equal(response.json().code, 'ACTIVE_CHANNEL_CHANGED');
    assert.equal(repository.active, 'alpha');
    response = await call(api, 'PUT', '/api/platform/active-channel', {
        channelId: 'beta', expectedCurrentChannelId: 'alpha', confirmChannelId: 'beta'
    });
    assert.equal(response.status, 200);
    assert.equal(repository.active, 'beta');
    response = await call(api, 'PUT', '/api/platform/active-channel', {
        channelId: 'alpha', expectedCurrentChannelId: 'alpha', confirmChannelId: 'alpha'
    });
    assert.equal(response.status, 409);
    assert.equal(response.json().code, 'ACTIVE_CHANNEL_CHANGED');
    assert.equal(repository.active, 'beta');
    response = await call(api, 'PUT', '/api/platform/active-channel', {
        channelId: 'missing', expectedCurrentChannelId: 'beta', confirmChannelId: 'missing'
    });
    assert.equal(response.status, 422);
    assert.equal(repository.active, 'beta');
});

test('active platform auction locks the global channel until the auction ends', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'item_live', lotNumber: 1, name: '진행 개체' }
    });
    let response = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'item_live', status: 'live', mode: 'live', state: { page: 2 }
    });
    assert.equal(response.status, 200);
    response = await call(api, 'PUT', '/api/platform/active-channel', {
        channelId: 'beta', expectedCurrentChannelId: 'alpha', confirmChannelId: 'beta'
    });
    assert.equal(response.status, 409);
    assert.equal(response.json().code, 'ACTIVE_AUCTION_LOCKED');
    assert.equal(repository.active, 'alpha');
    response = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'item_live', status: 'sold', mode: 'sold', item: { soldPrice: 100000 }
    });
    assert.equal(response.status, 200);
    response = await call(api, 'PUT', '/api/platform/active-channel', {
        channelId: 'beta', expectedCurrentChannelId: 'alpha', confirmChannelId: 'beta'
    });
    assert.equal(response.status, 200);
    assert.equal(repository.active, 'beta');
});

test('an operating channel can only be archived after its live auction has ended', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'item_live', lotNumber: 1, name: '진행 개체' }
    });
    await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'item_live', status: 'live', mode: 'live', state: { page: 2 }
    });

    let response = await call(api, 'PUT', '/api/platform/channels/alpha', {
        channel: { status: 'archived' }
    });
    assert.equal(response.status, 409);
    assert.equal(response.json().code, 'CHANNEL_LIVE');
    assert.equal((await repository.getCatalog()).channels.find((channel) => channel.id === 'alpha').status, 'active');

    response = await call(api, 'PUT', '/api/platform/channels/alpha', {
        channel: {
            features: {
                ...repository.catalog.channels[0].features,
                broadcast: false,
                quiz: false,
                sponsors: false,
                scoreboards: false,
                tournament: false
            }
        }
    });
    assert.equal(response.status, 409);
    assert.equal(response.json().code, 'CHANNEL_LIVE');

    await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'item_live', status: 'sold', mode: 'sold', item: { soldPrice: 100000 }
    });
    response = await call(api, 'PUT', '/api/platform/channels/alpha', {
        channel: { status: 'archived' }
    });
    assert.equal(response.status, 200);
    assert.equal(response.json().channel.status, 'archived');

    const operational = await call(api, 'GET', '/api/platform/channels');
    assert.deepEqual(operational.json().channels.map((channel) => channel.id), ['beta']);
    const active = await call(api, 'GET', '/api/platform/active-channel', null, '');
    assert.equal(active.json().channelId, 'beta');
});

test('simultaneous channel switches serialize and reject the stale operator', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    let markFirstEntered;
    let releaseFirst;
    const firstEntered = new Promise((resolve) => { markFirstEntered = resolve; });
    const firstRelease = new Promise((resolve) => { releaseFirst = resolve; });
    const setActiveChannel = repository.setActiveChannel.bind(repository);
    repository.setActiveChannel = async (value) => {
        if (value === 'beta') {
            markFirstEntered();
            await firstRelease;
        }
        return setActiveChannel(value);
    };
    const firstPromise = call(api, 'PUT', '/api/platform/active-channel', {
        channelId: 'beta', expectedCurrentChannelId: 'alpha', confirmChannelId: 'beta'
    });
    await firstEntered;
    const stalePromise = call(api, 'PUT', '/api/platform/active-channel', {
        channelId: 'alpha', expectedCurrentChannelId: 'alpha', confirmChannelId: 'alpha'
    });
    releaseFirst();
    const [first, stale] = await Promise.all([firstPromise, stalePromise]);
    assert.equal(first.status, 200);
    assert.equal(stale.status, 409);
    assert.equal(stale.json().code, 'ACTIVE_CHANNEL_CHANGED');
    assert.equal(repository.active, 'beta');
});

test('public active-channel lookup heals a stale deleted pointer', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels.push(normalizeChannel({ id: 'draft-copy', name: 'Draft copy', status: 'draft' }));
    repository.active = 'draft-copy';
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const response = await call(api, 'GET', '/api/platform/active-channel', null, '');
    assert.equal(response.status, 200);
    assert.equal(response.json().channelId, 'alpha');
    assert.equal(response.json().catalogVersion, repository.catalog.version);
    assert.equal(repository.active, 'alpha');
});

test('public active-channel lookup never promotes a draft or paused channel into live operation', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels = repository.catalog.channels.map((channel) => normalizeChannel({ ...channel, status: 'paused' }));
    repository.catalog.channels.push(normalizeChannel({ id: 'future-show', name: 'Future show', status: 'draft' }));
    repository.active = 'future-show';
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const response = await call(api, 'GET', '/api/platform/active-channel', null, '');
    assert.equal(response.status, 200);
    assert.equal(response.json().channelId, '');
    assert.equal(repository.active, 'future-show');
});

test('operator context binds the monitor to one authenticated active-channel contract', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'item_one', lotNumber: 1, name: '첫 개체' } });
    const rejected = await call(api, 'GET', '/api/platform/operator-context', null, '');
    assert.equal(rejected.status, 401);
    const response = await call(api, 'GET', '/api/platform/operator-context');
    assert.equal(response.status, 200);
    assert.equal(response.json().activeChannelId, 'alpha');
    assert.equal(response.json().adapter, 'platform');
    assert.equal(response.json().workspace.items[0].id, 'item_one');
});

test('auction transition keeps item status, active channel, and broadcast state in sync', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'item_one', lotNumber: 1, name: '첫 개체' } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'item_two', lotNumber: 2, name: '둘째 개체' } });

    let response = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'item_one', status: 'live', mode: 'live', state: { page: 2 }
    });
    assert.equal(response.status, 200);
    assert.equal(response.json().item.status, 'live');
    assert.equal(response.json().state.activeItemId, 'item_one');
    assert.equal(response.json().state.mode, 'live');

    response = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'item_two', status: 'live', mode: 'live', state: { page: 2 }
    });
    assert.equal(response.status, 200);
    assert.equal((await repository.getRecord('alpha', 'item', 'item_one')).status, 'waiting');
    assert.equal((await repository.getRecord('alpha', 'item', 'item_two')).status, 'live');

    response = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'item_two', status: 'sold', mode: 'sold', item: { soldPrice: 180000, winnerAlias: '낙찰자' }
    });
    assert.equal(response.status, 200);
    assert.equal(response.json().item.soldPrice, 180000);
    assert.equal(response.json().item.winnerAlias, '낙찰자');
    assert.equal(response.json().state.mode, 'sold');
    assert.equal(repository.active, 'alpha');

    response = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'item_two', status: 'waiting', mode: 'standby'
    });
    assert.equal(response.status, 200);
    assert.equal(response.json().item.status, 'waiting');
    assert.equal(response.json().state.mode, 'standby');

    response = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        mode: 'standby', state: { activeItemId: '' }
    });
    assert.equal(response.status, 200);
    assert.equal(response.json().state.activeItemId, '');
});

test('reopening a paid lot retires only that auction lifecycle shipment and rolls back on cleanup failure', async () => {
    const repository = new MemoryRepository();
    await repository.upsertRecord('alpha', 'item', {
        id: 'shared-lot', lotNumber: 1, name: 'A01', status: 'sold', soldPrice: 100000,
        winnerName: '이전낙찰자', winnerPhone: '01011112222',
        attributes: { bid_log: JSON.stringify([{ name: '이전낙찰자', amount: 10 }]) }
    });
    await repository.upsertRecord('alpha', 'shipment', {
        id: 'alpha-paid', itemId: 'shared-lot', status: 'complete', paymentStatus: 'paid',
        paymentConfirmedAmount: 100000, paymentConfirmedAt: '2026-08-30T00:00:00.000Z'
    });
    await repository.upsertRecord('beta', 'item', {
        id: 'shared-lot', lotNumber: 1, name: 'B01', status: 'sold', soldPrice: 200000
    });
    await repository.upsertRecord('beta', 'shipment', {
        id: 'beta-paid', itemId: 'shared-lot', status: 'complete', paymentStatus: 'paid'
    });
    const api = createPlatformApi({ repository, logger: { error() {} } });

    const reopened = await Promise.all([
        call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
            itemId: 'shared-lot', status: 'waiting', mode: 'standby'
        }),
        call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
            itemId: 'shared-lot', status: 'waiting', mode: 'standby'
        })
    ]);
    assert.deepEqual(reopened.map((response) => response.status), [200, 200]);
    assert.equal(reopened.reduce((total, response) => total + response.json().shipmentResetCount, 0), 1);
    assert.equal((await repository.listRecords('alpha', 'shipment')).length, 0);
    assert.equal((await repository.listRecords('beta', 'shipment')).length, 1);
    const resetItem = await repository.getRecord('alpha', 'item', 'shared-lot');
    assert.equal(resetItem.status, 'waiting');
    assert.equal(resetItem.soldPrice, 0);
    assert.equal(resetItem.winnerName, '');
    assert.equal(resetItem.winnerPhone, '');
    assert.equal(resetItem.attributes.bid_log, '[]');

    const restartedApi = createPlatformApi({ repository, logger: { error() {} } });
    const liveAfterRestart = await call(restartedApi, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'shared-lot', status: 'live', mode: 'live'
    });
    assert.equal(liveAfterRestart.status, 200, liveAfterRestart.body);
    assert.equal(liveAfterRestart.json().shipmentResetCount, 0);
    assert.equal((await repository.listRecords('alpha', 'shipment')).length, 0);

    const liveBidLog = JSON.stringify([{
        name: '현재입찰자', bidder_key: 'current-bidder', amount: 11,
        message_key: 'current-lifecycle-bid', bid_sequence: 1
    }]);
    await repository.upsertRecord('alpha', 'item', {
        ...(await repository.getRecord('alpha', 'item', 'shared-lot')),
        status: 'live', soldPrice: 100000, winnerName: '이전 낙찰자',
        winnerPhone: '01011112222', attributes: { bid_log: liveBidLog }
    });
    await repository.upsertRecord('alpha', 'shipment', {
        id: 'late-stale-payment', itemId: 'shared-lot', status: 'complete', paymentStatus: 'paid'
    });
    const repairedLiveItem = await call(restartedApi, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'shared-lot', status: 'live', mode: 'live'
    });
    assert.equal(repairedLiveItem.status, 200, repairedLiveItem.body);
    assert.equal(repairedLiveItem.json().shipmentResetCount, 1);
    assert.equal((await repository.listRecords('alpha', 'shipment')).length, 0);
    const repairedItem = await repository.getRecord('alpha', 'item', 'shared-lot');
    assert.equal(repairedItem.soldPrice, 0);
    assert.equal(repairedItem.winnerName, '');
    assert.equal(repairedItem.winnerPhone, '');
    assert.equal(repairedItem.attributes.bid_log, liveBidLog);

    await repository.upsertRecord('alpha', 'item', {
        ...(await repository.getRecord('alpha', 'item', 'shared-lot')),
        status: 'sold', soldPrice: 120000, winnerName: '새낙찰자', winnerPhone: '01033334444'
    });
    await repository.upsertRecord('alpha', 'shipment', {
        id: 'alpha-paid-again', itemId: 'shared-lot', status: 'complete', paymentStatus: 'paid',
        paymentConfirmedAmount: 120000, paymentConfirmedAt: '2026-08-30T01:00:00.000Z'
    });
    const originalDelete = repository.deleteRecord.bind(repository);
    let rejectCleanup = true;
    repository.deleteRecord = async (channelId, type, id) => {
        if (rejectCleanup && channelId === 'alpha' && type === 'shipment') throw new Error('simulated cleanup failure');
        return originalDelete(channelId, type, id);
    };
    const rejected = await call(restartedApi, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'shared-lot', status: 'waiting', mode: 'standby'
    });
    assert.equal(rejected.status, 500, rejected.body);
    assert.equal((await repository.getRecord('alpha', 'item', 'shared-lot')).status, 'sold');
    assert.equal((await repository.getRecord('alpha', 'shipment', 'alpha-paid-again')).paymentStatus, 'paid');

    rejectCleanup = false;
    const retried = await call(restartedApi, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'shared-lot', status: 'waiting', mode: 'standby'
    });
    assert.equal(retried.status, 200, retried.body);
    assert.equal(retried.json().shipmentResetCount, 1);
    assert.equal((await repository.listRecords('alpha', 'shipment')).length, 0);
});

test('audience competition freezes the winning viewer house when an item is sold', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        audienceCompetition: { enabled: true, assignment: 'survey-random', metric: 'soldPrice' },
        groups: [
            { id: 'group-red', name: 'RED', color: '#df5a4b' },
            { id: 'group-green', name: 'GREEN', color: '#5f9667' },
            { id: 'group-blue', name: 'BLUE', color: '#4f7fc8' },
            { id: 'group-yellow', name: 'YELLOW', color: '#d9a83e' }
        ]
    });
    const calls = [];
    const crewartHouseService = {
        async resolveWinnerAssignment(input) {
            calls.push(input);
            return { houseKey: 'B', source: 'survey' };
        }
    };
    const api = createPlatformApi({
        repository,
        crewartHouseService,
        bandMembership: { async resolveMemberSubject() { return 'member_linked_from_band'; } },
        logger: { error() {} }
    });
    const created = await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: {
            id: 'item_house', lotNumber: 1, name: '경매 개체', groupId: 'group-red',
            attributes: { bid_log: JSON.stringify([{ name: '배원직', bidder_key: 'band-user-1', amount: 10 }]) }
        }
    });
    assert.equal(created.status, 201, created.body);

    const response = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'item_house', status: 'sold', mode: 'sold',
        item: { soldPrice: 100000, winnerPhone: '01042150831', winnerAlias: '배원직' }
    });

    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].phone, '01042150831');
    assert.equal(calls[0].winnerAlias, '배원직');
    assert.equal(calls[0].memberKey, 'member_linked_from_band');
    assert.equal(response.json().item.attributes.crewart_house_key, 'B');
    assert.equal(response.json().item.attributes.crewart_house_source, 'survey');
    const broadcast = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(broadcast.json().items[0].attributes.crewart_house_key, 'B');
    assert.equal(broadcast.json().items[0].winnerPhone, undefined);
});

test('CREWART public broadcast adds only house colors to live bidders', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        audienceCompetition: { enabled: true, assignment: 'survey-random', metric: 'soldPrice' }
    });
    const calls = [];
    const memberLookups = [];
    const api = createPlatformApi({
        repository,
        crewartHouseService: {
            async resolveBidderAssignments(inputs) {
                calls.push(inputs);
                return [
                    { houseKey: 'B', source: 'survey' },
                    { houseKey: 'Y', source: 'random' }
                ];
            },
            async getSurveyAssignment(input) {
                return input.memberKey === 'member_from_phone' ? { houseKey: 'B', source: 'survey' } : null;
            }
        },
        bandMembership: {
            async resolveMemberSubject(input) {
                memberLookups.push(input);
                if (input.phone === '01011112222') return 'member_from_phone';
                return input.bandMemberKey === 'viewer-random' ? 'member_from_band_key' : '';
            }
        },
        logger: { error() {}, warn() {} }
    });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: {
            id: 'live_house_item', lotNumber: 1, name: '실시간 개체', status: 'waiting',
            attributes: { bid_log: JSON.stringify([
                { name: '설문참여자/서울/11112222', bidder_key: 'band-survey', amount: 30 },
                { name: '미참여자', bidder_key: 'viewer-random', amount: 28 }
            ]) }
        }
    });
    await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'live_house_item', status: 'live', mode: 'live', state: { page: 2 }
    });

    const response = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    const bids = response.json().items[0].bidLog;

    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0].phone, '01011112222');
    assert.equal(calls[0][1].memberKey, 'member_from_band_key');
    assert.deepEqual(memberLookups.map(input => input.bandMemberKey), ['viewer-random']);
    assert.deepEqual(bids.map(bid => [bid.crewart_house_key, bid.crewart_house_source]), [
        ['B', 'survey'], ['Y', 'random']
    ]);
    assert.equal(bids[0].crewart_assignment_pending, undefined);
    assert.equal(bids[1].crewart_assignment_pending, true);
    assert.ok(bids.every(bid => !('phone' in bid)));

    const audit = await call(api, 'GET', '/api/platform/channels/alpha/audience-assignment-audit');
    assert.equal(audit.status, 200, audit.body);
    const auditedSurveyBidder = audit.json().rows.find(row => row.name.includes('설문참여자'));
    assert.equal(auditedSurveyBidder.currentHouseKey, '');
    assert.equal(auditedSurveyBidder.surveyHouseKey, 'B');
    assert.equal(auditedSurveyBidder.matchedByMember, true);
    assert.ok(memberLookups.some(input => input.phone === '01011112222'));
});

test('page-scoped broadcast payloads keep PRISM overlays channel-local and compact', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await repository.upsertRecord('alpha', 'item', { id: 'waiting', lotNumber: 1, name: '대기', status: 'waiting', photoUrl: 'large.webp' });
    await repository.upsertRecord('alpha', 'item', { id: 'active', lotNumber: 2, name: '진행', status: 'live', bidLog: [{ name: '입찰자', amount: 3 }] });
    await repository.upsertRecord('alpha', 'item', { id: 'sold', lotNumber: 3, name: '낙찰', status: 'sold', soldPrice: 100000 });
    await repository.upsertRecord('beta', 'item', { id: 'foreign', lotNumber: 1, name: '다른 채널', status: 'sold', soldPrice: 999999 });
    await repository.upsertRecord('alpha', 'asset', { id: 'p1-banner', name: '1P 배너', kind: 'banner', page: '1', imageUrl: 'https://example.com/p1.mp4', active: true });
    await repository.upsertRecord('alpha', 'asset', { id: 'p3-banner', name: '3P 배너', kind: 'banner', page: '3', imageUrl: 'https://example.com/p3.mp4', active: true });
    await repository.upsertRecord('alpha', 'asset', { id: 'dice-1', name: '주사위 1', kind: 'dice', page: '3', targetName: '1', imageUrl: 'https://example.com/dice1.mp4', active: true });
    await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-state', { activeItemId: 'active', mode: 'live' });

    const pageOne = await call(api, 'GET', '/api/platform/channels/alpha/broadcast?page=1', null, '');
    const pageTwo = await call(api, 'GET', '/api/platform/channels/alpha/broadcast?page=2', null, '');
    const pageThree = await call(api, 'GET', '/api/platform/channels/alpha/broadcast?page=3', null, '');
    assert.deepEqual(pageOne.json().items, []);
    assert.deepEqual(pageOne.json().itemProgress, { current: 2, total: 3, completed: 1, remaining: 2 });
    assert.deepEqual(pageTwo.json().items.map((item) => item.id), ['active']);
    assert.deepEqual(pageTwo.json().itemProgress, { current: 2, total: 3, completed: 1, remaining: 2 });
    assert.deepEqual(pageThree.json().items.map((item) => item.id).sort(), ['active', 'sold']);
    assert.equal(JSON.stringify(pageThree.json()).includes('foreign'), false);
    assert.equal(JSON.stringify(pageThree.json()).includes('large.webp'), false);
    assert.deepEqual(pageThree.json().assets.map((asset) => asset.id).sort(), ['dice-1']);
});

test('CREWART operator can idempotently correct a wrongly randomized bidder house', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        audienceCompetition: { enabled: true, assignment: 'survey-random', metric: 'soldPrice' }
    });
    const crewartHouseService = createCrewartHouseService({
        repository,
        secret: 'platform-operator-override-secret-longer-than-thirty-two-characters',
        now: () => Date.parse('2026-08-23T11:20:00.000Z'),
        logger: { warn() {} }
    });
    const api = createPlatformApi({ repository, crewartHouseService, logger: { error() {}, warn() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'override-live', lotNumber: 2, name: 'A02' }
    });
    await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'override-live', status: 'live', mode: 'live', state: { page: 2 }
    });
    const bid = {
        name: '인천/박찬영/01053995774', bidder_key: 'raw-band-user-key', amount: 12,
        message_key: 'override-bid', bid_sequence: 12
    };
    const duplicateProfileBid = {
        ...bid,
        bidder_key: '인천/박찬영/01053995774',
        amount: 10,
        message_key: 'override-bid-profile',
        bid_sequence: 11
    };
    const assigned = await call(api, 'POST', '/api/platform/channels/alpha/audience-assignment', {
        itemId: 'override-live', ...bid
    });
    assert.equal(assigned.status, 200, assigned.body);
    const item = await repository.getRecord('alpha', 'item', 'override-live');
    await call(api, 'PUT', '/api/platform/channels/alpha/items/override-live', {
        record: { ...item, attributes: { ...(item.attributes || {}), bid_log: JSON.stringify([bid, duplicateProfileBid]) } }
    });

    const unauthorized = await call(api, 'POST', '/api/platform/channels/alpha/audience-assignment-override', {
        bidder_key: 'raw-band-user-key', houseKey: 'G'
    }, 'wrong');
    assert.equal(unauthorized.status, 401);

    const corrected = await call(api, 'POST', '/api/platform/channels/alpha/audience-assignment-override', {
        bidder_key: 'raw-band-user-key', houseKey: 'G'
    });
    const duplicate = await call(api, 'POST', '/api/platform/channels/alpha/audience-assignment-override', {
        bidder_key: 'raw-band-user-key', houseKey: 'G'
    });
    assert.equal(corrected.status, 200, corrected.body);
    assert.equal(corrected.json().houseKey, 'G');
    assert.equal(corrected.json().updatedItems, 1);
    assert.equal(duplicate.status, 200, duplicate.body);
    assert.equal(duplicate.json().duplicate, true);

    const broadcast = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(broadcast.json().items[0].bidLog[0].crewart_house_key, 'G');
    assert.equal(broadcast.json().items[0].bidLog[0].crewart_house_source, 'survey');
    assert.equal(broadcast.json().items[0].bidLog[1].crewart_house_key, 'G');
    assert.equal(broadcast.json().items[0].bidLog[1].crewart_house_source, 'survey');
    assert.equal(broadcast.json().audience.events[0].houseKey, 'G');
    assert.doesNotMatch(JSON.stringify(broadcast.json()), /01053995774|raw-band-user-key/);
});

test('CREWART live assignment backtest preserves cutoff, FIFO sequence, idempotency, privacy, and sold snapshots', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        audienceCompetition: { enabled: true, assignment: 'survey-random', metric: 'soldPrice' }
    });
    let serviceNow = Date.now() - 10_000;
    const crewartHouseService = createCrewartHouseService({
        repository,
        secret: 'platform-audience-backtest-secret-longer-than-thirty-two-characters',
        now: () => serviceNow,
        logger: { warn() {} }
    });
    await crewartHouseService.linkSurveyAssignment('member_survey-user', 'G', 'survey-before-broadcast');
    const api = createPlatformApi({
        repository,
        crewartHouseService,
        bandMembership: {
            async resolveMemberSubject(input) { return input.bandMemberKey ? `member_${input.bandMemberKey}` : ''; }
        },
        logger: { error() {}, warn() {} }
    });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'live_backtest', lotNumber: 1, name: '백테스트 개체' }
    });
    const started = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'live_backtest', status: 'live', mode: 'live', state: { page: 2 }
    });
    assert.equal(started.status, 200, started.body);
    assert.equal(started.json().state.audienceSessionStatus, 'active');
    assert.ok(started.json().state.audienceSessionId);
    assert.ok(started.json().state.audienceSessionLockedAt);

    const partialStateSave = await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-state', { page: 3 });
    assert.equal(partialStateSave.status, 200, partialStateSave.body);
    assert.equal(partialStateSave.json().state.audienceSessionId, started.json().state.audienceSessionId);
    assert.equal(partialStateSave.json().state.audienceSessionLockedAt, started.json().state.audienceSessionLockedAt);
    assert.equal(partialStateSave.json().state.audienceSessionStatus, 'active');

    serviceNow = Date.now();
    const surveyed = await call(api, 'POST', '/api/platform/channels/alpha/audience-assignment', {
        itemId: 'live_backtest', bidder_key: 'survey-user', name: '설문참여자/서울', amount: 3,
        message_key: 'message-survey', bid_sequence: 1
    });
    assert.equal(surveyed.status, 200, surveyed.body);
    assert.equal(surveyed.json().houseKey, 'G');
    assert.equal(surveyed.json().source, 'survey');
    assert.equal(surveyed.json().isNewRandom, false);

    serviceNow = Date.now() + 10_000;
    await crewartHouseService.linkSurveyAssignment('member_late-user', 'B', 'survey-after-broadcast');
    const late = await call(api, 'POST', '/api/platform/channels/alpha/audience-assignment', {
        itemId: 'live_backtest', bidder_key: 'late-user', name: '늦은설문/대구', amount: 4,
        message_key: 'message-late', bid_sequence: 2
    });
    assert.equal(late.json().source, 'random');
    assert.equal(late.json().isNewRandom, true);

    const burst = await Promise.all([1, 2, 3, 4].map(index => call(
        api,
        'POST',
        '/api/platform/channels/alpha/audience-assignment',
        {
            itemId: 'live_backtest', bidder_key: 'burst-user', name: '동시입찰자/부산/01012345678',
            amount: 4 + index, message_key: `message-burst-${index}`, bid_sequence: 10 + index
        }
    )));
    assert.ok(burst.every(response => response.status === 200));
    assert.equal(new Set(burst.map(response => response.json().houseKey)).size, 1);
    assert.equal(burst.filter(response => response.json().isNewRandom).length, 1);

    const current = await repository.getRecord('alpha', 'item', 'live_backtest');
    const updated = await call(api, 'PUT', '/api/platform/channels/alpha/items/live_backtest', {
        record: {
            ...current,
            attributes: {
                ...(current.attributes || {}),
                bid_log: JSON.stringify([{
                    name: '동시입찰자/부산/01012345678', bidder_key: 'burst-user', amount: 8,
                    message_key: 'message-burst-4', bid_sequence: 14
                }])
            }
        }
    });
    assert.equal(updated.status, 200, updated.body);
    const storedBid = JSON.parse(updated.json().record.attributes.bid_log)[0];
    assert.equal(storedBid.crewart_house_key, burst[0].json().houseKey);
    assert.equal(storedBid.crewart_house_source, 'random');

    const broadcast = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.deepEqual(broadcast.json().audience.events.map(event => event.sequence), [1, 2]);
    assert.equal(broadcast.json().audience.revealedBidderKeys.length, 2);
    assert.equal(broadcast.json().audience.events[0].name, '늦은설문/대구');
    assert.equal(broadcast.json().audience.events[1].name, '동시입찰자/부산');
    assert.doesNotMatch(JSON.stringify(broadcast.json()), /01012345678|burst-user|late-user/);
    assert.match(broadcast.json().items[0].bidLog[0].bidder_key, /^bidder_/);

    const sold = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'live_backtest', status: 'sold', mode: 'sold',
        item: { soldPrice: 80000, winnerAlias: '동시입찰자/부산/01012345678' }
    });
    assert.equal(sold.status, 200, sold.body);
    assert.equal(sold.json().item.attributes.crewart_house_key, burst[0].json().houseKey);
    assert.equal(sold.json().item.attributes.crewart_house_source, 'random');

    const reopened = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'live_backtest', status: 'live', mode: 'live'
    });
    assert.equal(reopened.json().item.attributes.crewart_house_key, '');
    assert.equal(reopened.json().item.attributes.crewart_house_source, '');
    assert.equal(reopened.json().state.audienceSessionId, started.json().state.audienceSessionId);

    const rejectedArchive = await call(api, 'POST', '/api/platform/channels/alpha/archives', { title: '진행 중 저장 시도' });
    assert.equal(rejectedArchive.status, 409, rejectedArchive.body);
    assert.equal(rejectedArchive.json().code, 'AUCTION_LIVE');
    assert.equal((await repository.getRecord('alpha', 'broadcast', 'state')).audienceSessionStatus, 'active');

    const ended = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'live_backtest', status: 'sold', mode: 'sold',
        item: { soldPrice: 80000, winnerAlias: '동시입찰자/부산/01012345678' }
    });
    assert.equal(ended.status, 200, ended.body);

    const archived = await call(api, 'POST', '/api/platform/channels/alpha/archives', { title: '방송 회차 종료' });
    assert.equal(archived.status, 201, archived.body);
    const closedState = await repository.getRecord('alpha', 'broadcast', 'state');
    assert.equal(closedState.audienceSessionStatus, 'closed');

    const lateArchivedBid = await call(api, 'POST', '/api/platform/channels/alpha/audience-assignment', {
        itemId: 'live_backtest', bidder_key: 'after-archive', name: '종료후입찰/서울', amount: 9,
        message_key: 'message-after-archive', bid_sequence: 99
    });
    assert.equal(lateArchivedBid.status, 409, lateArchivedBid.body);
    assert.equal(lateArchivedBid.json().code, 'AUDIENCE_SESSION_CLOSED');
    assert.equal((await repository.getRecord('alpha', 'broadcast', 'state')).audienceSessionStatus, 'closed');

    const nextSession = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'live_backtest', status: 'live', mode: 'live'
    });
    assert.equal(nextSession.status, 200, nextSession.body);
    assert.equal(nextSession.json().state.audienceSessionStatus, 'active');
    assert.notEqual(nextSession.json().state.audienceSessionId, started.json().state.audienceSessionId);
});

test('CREWART contribution roulette is winner-only, idempotent, persistent, and settlement-safe', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        audienceCompetition: { enabled: true, assignment: 'survey-random', metric: 'soldPrice' }
    });
    const crewartHouseService = createCrewartHouseService({
        repository,
        secret: 'platform-roulette-test-secret-longer-than-thirty-two-characters',
        logger: { warn() {} }
    });
    const api = createPlatformApi({ repository, crewartHouseService, logger: { error() {}, warn() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: {
            id: 'roulette_item', lotNumber: 1, name: '룰렛 개체', status: 'waiting',
            attributes: {
                bid_log: JSON.stringify([{
                    name: '직전낙찰자/대구', bidder_key: 'winner-user', amount: 15,
                    message_key: 'winning-bid', bid_sequence: 1,
                    crewart_house_key: 'R', crewart_house_source: 'survey'
                }])
            }
        }
    });
    await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'roulette_item', status: 'live', mode: 'live', state: { page: 2 }
    });
    const sold = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'roulette_item', status: 'sold', mode: 'sold',
        item: { soldPrice: 150000, winnerAlias: '직전낙찰자/대구' }
    });
    assert.equal(sold.status, 200, sold.body);
    assert.equal(sold.json().item.soldPrice, 150000);
    assert.equal(sold.json().item.attributes.crewart_contribution_amount, 150000);

    const rejected = await call(api, 'POST', '/api/platform/channels/alpha/audience-roulette', {
        itemId: 'roulette_item', bidder_key: 'another-user', message_key: 'wrong-command'
    });
    assert.equal(rejected.status, 403, rejected.body);

    const first = await call(api, 'POST', '/api/platform/channels/alpha/audience-roulette', {
        itemId: 'roulette_item', bidder_key: 'winner-user', message_key: 'roulette-command'
    });
    assert.equal(first.status, 201, first.body);
    assert.equal(first.json().duplicate, false);
    assert.equal(
        Date.parse(first.json().event.revealAt) - Date.parse(first.json().event.startedAt),
        4500
    );
    assert.ok([0.25, 0.5, 2, 3, 4].includes(first.json().event.multiplier));
    assert.equal(
        first.json().event.contributionAmount,
        floorContribution(150000, first.json().event.multiplier)
    );
    assert.equal(first.json().soldPrice, 150000);

    const duplicate = await call(api, 'POST', '/api/platform/channels/alpha/audience-roulette', {
        itemId: 'roulette_item', bidder_key: 'winner-user', message_key: 'another-command'
    });
    assert.equal(duplicate.status, 200, duplicate.body);
    assert.equal(duplicate.json().duplicate, true);
    assert.equal(duplicate.json().event.id, first.json().event.id);

    const anotherDuplicate = await call(api, 'POST', '/api/platform/channels/alpha/audience-roulette', {
        itemId: 'roulette_item', bidder_key: 'winner-user', message_key: 'third-command'
    });
    assert.equal(anotherDuplicate.status, 200, anotherDuplicate.body);
    assert.equal(anotherDuplicate.json().duplicate, true);
    assert.equal(anotherDuplicate.json().event.id, first.json().event.id);

    const stored = await repository.getRecord('alpha', 'item', 'roulette_item');
    assert.equal(stored.soldPrice, 150000);
    assert.equal(stored.attributes.crewart_contribution_base, 150000);
    assert.equal(stored.attributes.crewart_contribution_amount, first.json().event.contributionAmount);
    assert.equal(stored.attributes.crewart_roulette_status, 'completed');

    const broadcast = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(broadcast.json().audience.roulette.events.length, 1);
    assert.equal(broadcast.json().items[0].soldPrice, 150000);
    assert.equal(
        broadcast.json().items[0].attributes.crewart_contribution_amount,
        first.json().event.contributionAmount
    );

    const reopened = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'roulette_item', status: 'live', mode: 'live', state: { page: 2 }
    });
    assert.equal(reopened.status, 200, reopened.body);
    assert.equal(reopened.json().item.attributes.crewart_roulette_event_id, '');
    const resold = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'roulette_item', status: 'sold', mode: 'sold',
        item: {
            soldPrice: 150000,
            winnerAlias: '직전낙찰자/대구',
            attributes: {
                ...(reopened.json().item.attributes || {}),
                bid_log: JSON.stringify([{
                    name: '직전낙찰자/대구', bidder_key: 'winner-user', amount: 15,
                    message_key: 'winning-bid-next-lifecycle', bid_sequence: 2,
                    crewart_house_key: 'R', crewart_house_source: 'survey'
                }])
            }
        }
    });
    assert.equal(resold.status, 200, resold.body);
    const secondLifecycle = await call(api, 'POST', '/api/platform/channels/alpha/audience-roulette', {
        itemId: 'roulette_item', bidder_key: 'winner-user', message_key: 'roulette-command-next-lifecycle'
    });
    assert.equal(secondLifecycle.status, 201, secondLifecycle.body);
    assert.equal(secondLifecycle.json().duplicate, false);
    assert.notEqual(secondLifecycle.json().event.id, first.json().event.id);
    const secondLifecycleDuplicate = await call(api, 'POST', '/api/platform/channels/alpha/audience-roulette', {
        itemId: 'roulette_item', bidder_key: 'winner-user', message_key: 'roulette-command-next-lifecycle-duplicate'
    });
    assert.equal(secondLifecycleDuplicate.status, 200, secondLifecycleDuplicate.body);
    assert.equal(secondLifecycleDuplicate.json().duplicate, true);
    assert.equal(secondLifecycleDuplicate.json().event.id, secondLifecycle.json().event.id);

    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'next_item', lotNumber: 2, name: '다음 개체' }
    });
    await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'next_item', status: 'live', mode: 'live', state: { page: 2 }
    });
    const closed = await call(api, 'POST', '/api/platform/channels/alpha/audience-roulette', {
        itemId: 'roulette_item', bidder_key: 'winner-user', message_key: 'too-late'
    });
    assert.equal(closed.status, 409, closed.body);
    assert.equal(closed.json().code, 'ROULETTE_WINDOW_CLOSED');
});

test('CREWART assignment endpoint restores one reveal after broadcast enrichment wins the race', async () => {
    const repository = new MemoryRepository();
    repository.catalog.channels[0] = normalizeChannel({
        ...repository.catalog.channels[0],
        audienceCompetition: { enabled: true, assignment: 'survey-random', metric: 'soldPrice' }
    });
    const crewartHouseService = createCrewartHouseService({
        repository,
        secret: 'platform-audience-race-secret-longer-than-thirty-two-characters',
        logger: { warn() {} }
    });
    const api = createPlatformApi({ repository, crewartHouseService, logger: { error() {}, warn() {} } });
    await repository.upsertRecord('alpha', 'item', {
        id: 'race-live', lotNumber: 1, name: '배정 경합 테스트', status: 'live',
        attributes: {
            bid_log: JSON.stringify([{
                name: '경합 입찰자', bidder_key: 'race-user', amount: 7,
                message_key: 'race-message', bid_sequence: 77
            }])
        }
    });
    const started = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'race-live', status: 'live', mode: 'live', state: { page: 2 }
    });
    assert.equal(started.status, 200, started.body);

    await crewartHouseService.resolveWinnerAssignment({
        channelId: 'alpha',
        sessionId: started.json().state.audienceSessionId,
        lockedAt: started.json().state.audienceSessionLockedAt,
        winnerName: '경합 입찰자',
        winnerAlias: 'race-user',
        // Simulate a broadcast read warming the assignment before a real bid.
        assignmentSequence: 0
    });

    const enrichedFirst = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.match(enrichedFirst.json().items[0].bidLog[0].crewart_house_key, /^[RGBY]$/);
    assert.equal(enrichedFirst.json().items[0].bidLog[0].crewart_assignment_pending, true);
    assert.equal(enrichedFirst.json().audience.events.length, 0);

    const assignment = await call(api, 'POST', '/api/platform/channels/alpha/audience-assignment', {
        itemId: 'race-live', bidder_key: 'race-user', name: '경합 입찰자', amount: 7,
        message_key: 'race-message', bid_sequence: 77
    });
    assert.equal(assignment.status, 200, assignment.body);
    assert.equal(assignment.json().isNewRandom, true);

    await call(api, 'POST', '/api/platform/channels/alpha/audience-assignment', {
        itemId: 'race-live', bidder_key: 'race-user', name: '경합 입찰자', amount: 7,
        message_key: 'race-message', bid_sequence: 77
    });
    const broadcast = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(broadcast.json().audience.events.length, 1);
    assert.equal(broadcast.json().audience.revealedBidderKeys.length, 1);
    assert.equal(broadcast.json().audience.events[0].sequence, 1);
    assert.equal(broadcast.json().audience.events[0].houseKey, assignment.json().houseKey);
    assert.equal(broadcast.json().items[0].bidLog[0].crewart_assignment_pending, undefined);

    const audienceOnly = await call(api, 'GET', '/api/platform/channels/alpha/audience', null, '');
    assert.equal(audienceOnly.status, 200, audienceOnly.body);
    assert.equal(audienceOnly.json().audience.events.length, 1);
    assert.equal(audienceOnly.json().audience.events[0].houseKey, assignment.json().houseKey);
});

test('ordinary channels never assign an audience house during a sale', async () => {
    const repository = new MemoryRepository();
    let calls = 0;
    const api = createPlatformApi({
        repository,
        crewartHouseService: { async resolveWinnerAssignment() { calls += 1; return { houseKey: 'R', source: 'random' }; } },
        logger: { error() {} }
    });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'ordinary_item', lotNumber: 1, name: '일반 경매 개체' }
    });
    const response = await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'ordinary_item', status: 'sold', mode: 'sold', item: { soldPrice: 50000, winnerAlias: '낙찰자' }
    });
    assert.equal(response.status, 200);
    assert.equal(calls, 0);
    assert.equal(response.json().item.attributes?.crewart_house_key, undefined);
});

test('ordinary item edits cannot downgrade a live auction with stale cached status', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'item_one', lotNumber: 1, name: '첫 개체', status: 'waiting' }
    });
    await call(api, 'PUT', '/api/platform/channels/alpha/auction-transition', {
        itemId: 'item_one', status: 'live', mode: 'live', state: { page: 2 }
    });

    const response = await call(api, 'PUT', '/api/platform/channels/alpha/items/item_one', {
        record: { id: 'item_one', lotNumber: 1, name: '수정된 개체', status: 'waiting' }
    });

    assert.equal(response.status, 200);
    assert.equal(response.json().record.name, '수정된 개체');
    assert.equal(response.json().record.status, 'live');
    assert.equal((await repository.getRecord('alpha', 'item', 'item_one')).status, 'live');
});

test('auction transitions remain isolated when two channels reuse the same item id', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const catalog = await call(api, 'GET', '/api/platform/channels');
    const revision = catalog.json().revision;
    await call(api, 'PUT', '/api/platform/channels', {
        revision,
        channels: [
            ...catalog.json().channels,
            { id: 'beta', name: '두 번째 채널', dataAdapter: 'platform', status: 'ready' }
        ]
    });
    await call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'shared_item', lotNumber: 1, name: '알파 개체' } });
    await call(api, 'POST', '/api/platform/channels/beta/items', { record: { id: 'shared_item', lotNumber: 1, name: '베타 개체' } });

    let rejected = await call(api, 'PUT', '/api/platform/channels/beta/auction-transition', {
        itemId: 'shared_item', status: 'live', mode: 'live', state: { page: 2 }
    });
    assert.equal(rejected.status, 409);
    assert.equal(rejected.json().code, 'ACTIVE_CHANNEL_CHANGED');
    assert.equal((await repository.getRecord('beta', 'item', 'shared_item')).status, 'waiting');

    let switchResponse = await call(api, 'PUT', '/api/platform/active-channel', {
        channelId: 'beta', expectedCurrentChannelId: 'alpha', confirmChannelId: 'beta'
    });
    assert.equal(switchResponse.status, 200);

    const response = await call(api, 'PUT', '/api/platform/channels/beta/auction-transition', {
        itemId: 'shared_item', status: 'live', mode: 'live', state: { page: 2 }
    });
    assert.equal(response.status, 200);
    assert.equal((await repository.getRecord('beta', 'item', 'shared_item')).status, 'live');
    assert.equal((await repository.getRecord('alpha', 'item', 'shared_item')).status, 'waiting');
    assert.equal(repository.active, 'beta');
});

test('referenced vendors and items cannot be deleted out from under shipments', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/vendors', { record: { id: 'vendor_one', name: '업체' } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'item_one', lotNumber: 1, name: '개체', vendorId: 'vendor_one' } });
    await call(api, 'POST', '/api/platform/channels/alpha/shipments', { record: { id: 'ship_one', itemId: 'item_one', vendorId: 'vendor_one' } });
    const vendorDelete = await call(api, 'DELETE', '/api/platform/channels/alpha/vendors/vendor_one');
    const itemDelete = await call(api, 'DELETE', '/api/platform/channels/alpha/items/item_one');
    assert.equal(vendorDelete.status, 409);
    assert.equal(itemDelete.status, 409);
});

test('channel shipping can snapshot a legacy CDCUP item without weakening channel isolation', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const response = await call(api, 'POST', '/api/platform/channels/alpha/shipments', {
        record: { id: 'legacy_ship', itemId: 'legacy_17', itemName: '기존 개체', itemLotNumber: 17, itemVendorName: '기존 업체' }
    });
    assert.equal(response.status, 201);
    assert.equal(response.json().record.itemName, '기존 개체');
    assert.equal(response.json().record.itemLotNumber, 17);
    const beta = await call(api, 'GET', '/api/platform/channels/beta/workspace');
    assert.equal(beta.json().shipments.length, 0);
});

test('broadcast state stores independent 1P, 2P, and 3P overlay controls', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const response = await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-state', {
        activeItemId: 'item_1', mode: 'sold', page: 2,
        hostName1: '진행자', hostName3: '게스트', hostRole3: '전문가', page1TickerOn: false, page1BannerOn: true,
        page1Ticker: '첫 안내\n둘째 안내', page1TickerInterval: 7, page2TickerInterval: 9,
        page1BannerUrl: 'https://example.com/banner.png', page1HostsPosition: 'bottom-left',
        page1TickerPosition: 'top', page2SoldOn: true, page2PhotoPosition: 'middle-right',
        page2PricePosition: 'bottom-left', page2ProgressOn: false, page2VendorTagOn: true, page2BiddersOn: true,
        page2BiddersOpacity: 87, page2BiddersFontSize: 26, page2ItemFontSize: 44, page2BiddersPosition: 'middle-left', page3On: true, extraMode: 'team', page3Title: '팀별 낙찰금액',
        page3BoardPosition: 'right', page3QuizPosition: 'bottom',
        page3BannerOn: true, page3BannerUrl: 'https://example.com/page3.mp4',
        quizOn: true, quizStatus: 'open', quizQuestion: '첫 번째 문제',
        quizWinner: '참가자 A', quizAnswer: '정답',
        layoutPlacements: {
            'p1-hosts': { x: 9.5, y: 12, width: 42, height: 18, fontScale: 1.25, opacity: 72, visible: false },
            'p2-progress': { x: 4, y: 4, width: 18, height: 9, fontScale: 1.4 },
            'p3-effect': { x: -20, y: 120, width: 200, height: 1, fontScale: 9 },
            'p3-banner': { x: 12, y: 70, width: 30, height: 20, fontScale: 1 },
            'unknown-slot': { x: 10, y: 10, width: 10, height: 10 }
        },
        ignoredSecret: 'must-not-persist'
    });
    assert.equal(response.status, 200);
    const state = response.json().state;
    assert.equal(state.hostName1, '진행자');
    assert.equal(state.hostName3, '게스트');
    assert.equal(state.hostRole3, '전문가');
    assert.equal(state.page1TickerOn, false);
    assert.equal(state.page1Ticker, '첫 안내\n둘째 안내');
    assert.equal(state.page1TickerInterval, 7);
    assert.equal(state.page2TickerInterval, 9);
    assert.equal(state.page1BannerOn, true);
    assert.equal(state.page1HostsPosition, 'bottom-left');
    assert.equal(state.page1TickerPosition, 'top');
    assert.equal(state.page2SoldOn, true);
    assert.equal(state.page2PhotoPosition, 'middle-right');
    assert.equal(state.page2PricePosition, 'bottom-left');
    assert.equal(state.page2ProgressOn, false);
    assert.equal(state.page2VendorTagOn, true);
    assert.equal(state.page2BiddersOn, true);
    assert.equal(state.page2BiddersOpacity, 87);
    assert.equal(state.page2BiddersFontSize, 26);
    assert.equal(state.page2ItemFontSize, 44);
    assert.equal(state.page2BiddersPosition, 'middle-left');
    assert.equal(state.page3On, true);
    assert.equal(state.page3BoardPosition, 'right');
    assert.equal(state.page3QuizPosition, 'bottom');
    assert.equal(state.extraMode, 'team');
    assert.equal(state.quizOn, true);
    assert.equal(state.quizStatus, 'open');
    assert.equal(state.quizQuestion, '첫 번째 문제');
    assert.equal(state.quizWinner, '참가자 A');
    assert.equal(state.page3BannerOn, false);
    assert.equal(state.page3BannerUrl, '');
    assert.deepEqual(state.layoutPlacements['p1-hosts'], { x: 9.5, y: 12, width: 42, height: 18, fontScale: 1.25, opacity: 72, visible: false });
    assert.deepEqual(state.layoutPlacements['p2-progress'], { x: 4, y: 4, width: 18, height: 9, fontScale: 1.4, opacity: 100, visible: true });
    assert.deepEqual(state.layoutPlacements['p3-effect'], { x: 0, y: 96, width: 100, height: 4, fontScale: 2.5, opacity: 100, visible: true });
    assert.equal(state.layoutPlacements['p3-banner'], undefined);
    assert.equal(state.layoutPlacements['unknown-slot'], undefined);
    assert.equal(state.ignoredSecret, undefined);
});

test('350 ms broadcast pulse is memory-only and changes after a public mutation', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'GET', '/api/platform/channels', null, '');
    const beforeReads = repository.catalogReads;
    const initial = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    assert.equal(initial.status, 200);
    assert.equal(initial.json().revision, 0);
    assert.equal(repository.catalogReads, beforeReads);

    const unknown = await call(api, 'GET', '/api/platform/channels/not-a-channel/broadcast-pulse', null, '');
    assert.equal(unknown.status, 404);
    assert.equal(repository.catalogReads, beforeReads);

    await call(api, 'PUT', '/api/platform/channels/alpha/broadcast-state', {
        activeItemId: 'item_1', mode: 'live', page: 2
    });
    const afterMutationReads = repository.catalogReads;
    const pulse = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    assert.ok(pulse.json().revision > 0);
    assert.equal(pulse.json().checkoutRevision, 0);
    assert.equal(repository.catalogReads, afterMutationReads);

    const full = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(full.json().revision, pulse.json().revision);
    assert.equal(full.json().broadcastEpoch, pulse.json().broadcastEpoch);
    assert.ok(initial.json().broadcastEpoch);
    const reboot=createPlatformApi({repository});
    await call(reboot, 'GET', '/api/platform/channels', null, '');
    const reset=await call(reboot, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    assert.equal(reset.json().revision,initial.json().revision);
    assert.notEqual(reset.json().broadcastEpoch,initial.json().broadcastEpoch);
});

test('generic sold records invalidate checkout pages without polling every live bid', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'GET', '/api/platform/channels', null, '');

    const before = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    const waiting = await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'waiting-import', lotNumber: 1, name: 'A01', status: 'waiting' }
    });
    assert.equal(waiting.status, 201, waiting.body);
    const afterWaiting = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    assert.equal(afterWaiting.json().checkoutRevision, before.json().checkoutRevision);

    const live = await call(api, 'PUT', '/api/platform/channels/alpha/items/waiting-import', {
        record: { ...waiting.json().record, status: 'live', bidLog: [{ name: '입찰자', amount: 10000 }] }
    });
    assert.equal(live.status, 200, live.body);
    const afterLive = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    assert.equal(afterLive.json().checkoutRevision, before.json().checkoutRevision);

    const soldImport = await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: {
            id: 'sold-import', lotNumber: 2, name: 'A02', status: 'sold', soldPrice: 120000,
            winnerName: '테스트구매자', winnerPhone: '01012345678'
        }
    });
    assert.equal(soldImport.status, 201, soldImport.body);
    const afterSold = await call(api, 'GET', '/api/platform/channels/alpha/broadcast-pulse', null, '');
    assert.ok(afterSold.json().checkoutRevision > afterLive.json().checkoutRevision);
});

test('temporary channels can only be deleted when inactive and empty', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    let catalog = await repository.getCatalog();
    await repository.saveCatalog([...catalog.channels, normalizeChannel({ id: 'temporary', name: '임시', status: 'draft' })]);
    await call(api, 'POST', '/api/platform/channels/temporary/vendors', { record: { id: 'vendor_one', name: '업체' } });
    let response = await call(api, 'DELETE', '/api/platform/channels/temporary');
    assert.equal(response.status, 409);
    await call(api, 'DELETE', '/api/platform/channels/temporary/vendors/vendor_one');
    response = await call(api, 'DELETE', '/api/platform/channels/temporary');
    assert.equal(response.status, 200);
    assert.equal((await repository.getCatalog()).channels.some((channel) => channel.id === 'temporary'), false);
    response = await call(api, 'DELETE', '/api/platform/channels/alpha');
    assert.equal(response.status, 409);
});

test('simultaneous writes cannot create duplicate lot numbers in one channel', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const [first, second] = await Promise.all([
        call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'item_a', lotNumber: 7, name: '개체 A' } }),
        call(api, 'POST', '/api/platform/channels/alpha/items', { record: { id: 'item_b', lotNumber: 7, name: '개체 B' } })
    ]);
    assert.deepEqual([first.status, second.status].sort(), [201, 422]);
    assert.equal((await repository.listRecords('alpha', 'item')).length, 1);
});

test('monitor item creation fails closed when the active channel changes', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    const switched = await call(api, 'PUT', '/api/platform/active-channel', {
        channelId: 'beta', expectedCurrentChannelId: 'alpha', confirmChannelId: 'beta'
    });
    assert.equal(switched.status, 200, switched.body);
    const staleCreate = await call(api, 'POST', '/api/platform/channels/alpha/items', {
        requireActiveChannel: true,
        record: { id: 'stale_item', lotNumber: 9, name: '잘못된 채널 개체' }
    });
    assert.equal(staleCreate.status, 409, staleCreate.body);
    assert.equal(staleCreate.json().code, 'ACTIVE_CHANNEL_CHANGED');
    assert.equal((await repository.listRecords('alpha', 'item')).length, 0);
    const activeCreate = await call(api, 'POST', '/api/platform/channels/beta/items', {
        requireActiveChannel: true,
        record: { id: 'active_item', lotNumber: 9, name: '현재 채널 개체' }
    });
    assert.equal(activeCreate.status, 201, activeCreate.body);
});

test('monitor item creation allocates consecutive lot numbers inside the channel lock', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'existing_item', lotNumber: 4, name: '기존 개체' }
    });
    const [first, second] = await Promise.all([
        call(api, 'POST', '/api/platform/channels/alpha/items', {
            requireActiveChannel: true, allocateNextLot: true,
            record: { id: 'auto_item_a', lotNumber: 999, name: '자동 개체 A' }
        }),
        call(api, 'POST', '/api/platform/channels/alpha/items', {
            requireActiveChannel: true, allocateNextLot: true,
            record: { id: 'auto_item_b', lotNumber: 999, name: '자동 개체 B' }
        })
    ]);
    assert.equal(first.status, 201, first.body);
    assert.equal(second.status, 201, second.body);
    const lots = (await repository.listRecords('alpha', 'item'))
        .map((item) => item.lotNumber)
        .sort((a, b) => a - b);
    assert.deepEqual(lots, [4, 5, 6]);
});

test('brand assets are channel-scoped and only active assets reach the public overlay', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    let response = await call(api, 'POST', '/api/platform/channels/alpha/assets', {
        record: { id: 'banner_one', name: '메인 배너', kind: 'banner', page: '1', imageUrl: 'https://example.com/banner.webp', sortOrder: 2, active: true }
    });
    assert.equal(response.status, 201);
    response = await call(api, 'POST', '/api/platform/channels/alpha/assets', {
        record: { id: 'banner_off', name: '비활성 배너', kind: 'banner', page: 'all', imageUrl: 'https://example.com/off.webp', active: false }
    });
    assert.equal(response.status, 201);
    const alpha = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    const beta = await call(api, 'GET', '/api/platform/channels/beta/broadcast', null, '');
    assert.deepEqual(alpha.json().assets.map((asset) => asset.id), ['banner_one']);
    assert.equal(alpha.json().assets[0].imageUrl, 'https://example.com/banner.webp');
    assert.equal(beta.json().assets.length, 0);
});

test('vendor logos follow the vendor id into public item data without exposing vendor contacts', async () => {
    const repository = new MemoryRepository();
    const api = createPlatformApi({ repository, logger: { error() {} } });
    await call(api, 'POST', '/api/platform/channels/alpha/vendors', {
        record: { id: 'vendor_logo', name: '로고 업체', phone: '01012345678', logoUrl: 'https://example.com/vendor.webp' }
    });
    await call(api, 'POST', '/api/platform/channels/alpha/items', {
        record: { id: 'item_logo', lotNumber: 3, name: '테스트 개체', vendorId: 'vendor_logo' }
    });
    const response = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(response.json().items[0].vendorName, '로고 업체');
    assert.equal(response.json().items[0].vendorLogoUrl, 'https://example.com/vendor.webp');
    assert.equal(response.json().items[0].phone, undefined);
});

test('R2 public media mapping changes response URLs without rewriting auction records or exposing contacts', async () => {
    const repository = new MemoryRepository();
    const publicMedia = require('../public-media').createPublicMedia({ r2: {}, supabaseUrl: 'https://demo.supabase.co' });
    const api = createPlatformApi({ repository, mediaUrlReplacer: publicMedia.replacer });
    const source = 'https://demo.supabase.co/storage/v1/object/public/broadcast-assets/alpha/logo.webp';
    await repository.upsertRecord('alpha', 'vendor', { id: 'r2-vendor', name: '가상 업체', phone: '01000000001', logoUrl: source });
    await repository.upsertRecord('alpha', 'item', { id: 'r2-item', name: 'A01', vendorId: 'r2-vendor', lotNumber: 1, status: 'sold', soldPrice: 100000 });
    const response = await call(api, 'GET', '/api/platform/channels/alpha/broadcast', null, '');
    assert.equal(response.status, 200);
    assert.equal(response.json().items[0].vendorLogoUrl, '/api/media/public/broadcast-assets/alpha/logo.webp');
    assert.equal((await repository.getRecord('alpha', 'vendor', 'r2-vendor')).logoUrl, source);
    assert.equal((await repository.getRecord('alpha', 'item', 'r2-item')).soldPrice, 100000);
    assert.equal(JSON.stringify(response.json()).includes('01000000001'), false);
    assert.equal((await call(api, 'GET', '/api/platform/channels/beta/broadcast', null, '')).json().items.length, 0);
});
