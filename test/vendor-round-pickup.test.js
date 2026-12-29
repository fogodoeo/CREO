'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {registeredFixture,ok}=require('../tools/transfer-cycle-fixture.cjs');
const {createRoundPickup}=require('../vendor-round-pickup');
const {broadcastCalendar}=require('../broadcast-calendar');
const ROOT='national-cre',day='2027-01-04',later='2027-01-06',address='가상시 매장로 10, 1층';
const show=(id,date)=>({id,name:'비공개 상호',status:'active',dataAdapter:'platform',
 shippingDefaults:{deliverySchedule:{auctionDate:date},pickupLocations:['임시수령처']}});
const regional=(date,props)=>({...show(ROOT+'-'+date.replaceAll('-',''),date),nationalRound:{parentId:ROOT,date},...props});
const now=()=>Date.parse('2026-12-28T10:00:00Z');
test('buyer calendar uses the public Korean date, deduplicates confirmed shows and isolates private records',()=>{
 const root=show(ROOT);
 const channels=[root,regional(day),regional(later),show('rtb-20261215','2027-01-05'),show('rtb','2027-01-05'),
   show('clab-20270120','2027-01-20'),show('rtb-preview','2027-01-07'),show('personal',day),
   show('rtb-20270501','2027-02-31'),show('clab-private',day),show('clab-20261201','2026-12-01'),
   regional('2027-01-27',{status:'draft'}),regional('2027-01-11',{status:'draft'}),regional('2027-01-13',{status:'archived'}),regional('2027-01-18',{features:{broadcast:false}})];
 const result=broadcastCalendar({channels},now()),events=result.events;
 assert.equal(result.today,'2026-12-28');
 assert.deepEqual(events.map(r=>[r.date,r.brand,r.time]),[[day,'national','밤 8시'],['2027-01-05','rtb','밤 8시'],[later,'national','밤 8시'],['2027-01-11','national','밤 8시'],['2027-01-20','clab',''],['2027-01-20','national','밤 8시']]);
 assert.equal(events[1].poster,'/promo-assets/rtb/rtb-20270105.jpg');
 assert.equal(events[1].campaign,undefined);
 assert.match(events[0].edition,/서울.*인천/);assert.match(events[2].edition,/경기/);
 assert.doesNotMatch(JSON.stringify(events),/비공개|임시수령처|personal|vendor|channelId|directory|profile|permit|code|token|address|instagram/i);
 assert.deepEqual(broadcastCalendar({channels:[root,regional(day,{status:'draft'})]},now()).events.map(r=>r.date),[day,later,'2027-01-11','2027-01-13','2027-01-18','2027-01-20']);
 assert.deepEqual(broadcastCalendar({channels},Date.parse('2027-01-04T15:00:00Z')).events.map(r=>r.date),['2027-01-05',later,'2027-01-11','2027-01-20','2027-01-20']);
 assert.equal(events.at(-1).edition,'시즌5 서울·인천편');
 assert.deepEqual(broadcastCalendar({channels:[show('test',day),{...root,status:'paused'}]},now()).events,[]);
});
function fixture(){
 const store=new Map(),notified=[],vendors=[{id:'s',name:'서울게코',broadcastRegion:'서울',directoryId:'linked'},
   {id:'b',name:'경기게코',broadcastRegion:'경기',directoryId:'other'}];
 const root=show(ROOT),round=regional(day),other=regional(later),catalog={channels:[root,round,other]};
 const repository={
   getRowsByKeys:async keys=>keys.filter(k=>store.has(k)).map(key=>({key,value:store.get(key)})),
   compareAndSwapRows:async(key,before,[row])=>{if((store.get(key)??null)!==before)return false;store.set(key,row.value);return true},
   listRecords:async()=>[]
 };
 const create=()=>createRoundPickup({directory:{list:async()=>vendors},booking:{cycle:{read:async()=>({state:{}})}},
   repository,now,isSold:i=>i.status==='sold',loadCatalog:async()=>catalog,withLock:async(key,fn)=>{
    assert.equal(key,'channel:'+round.id);return fn();
   },touch:id=>notified.push(id)});
 const service=create(),context={channel:root,catalog,vendor:vendors[0]},lookup=async()=>context;
 const op=(input={},suggest=async()=>({store:true,source:'매장 주소',address}))=>service.manage(lookup,{date:day,action:'read',...input},{suggest});
 const save=(revision,enabled=true,where=address)=>op({action:'save',revision,enabled,address:where});
 return {store,create,service,context,catalog,round,other,vendors,op,save,notified,repository};
}
test('off by default, suggestion is private, explicit opt-in is date-scoped, stable after restart, late edits cannot overwrite',async()=>{
 const f=fixture(),{op,save,round,other}=f;
 assert.deepEqual(await op({action:'status'}),{date:day,enabled:false,revision:0,locked:false});
 assert.equal((await op()).suggestion,address);assert.equal(f.store.size,0);
 assert.deepEqual(await f.service.merge(round,[]),[]);
 await assert.rejects(op({date:later}),{status:403});
 await assert.rejects(save(0,true,'x'),{status:422});
 const a=await save(0);assert.equal(a.revision,1);assert.equal(a.enabled,true);
 const [first]=await f.create().merge(round,[]);
 assert.equal(first.pickupAddress,address);assert.match(first.id,/^pickup-[a-f0-9-]{36}$/);
 assert.doesNotMatch(JSON.stringify(first),/linked|storeAddress|owner|directoryId|revision/);
 assert.deepEqual(await f.service.merge(other,[]),[]);
 assert.deepEqual(await f.service.merge(round,[],{round:{key:'date:'+later}}),[]);
 assert.deepEqual(await f.service.merge(round,[],{round:{archiveId:'prior'}}),[]);
 assert.equal((await save(0)).revision,1);
 await assert.rejects(save(0,false),{status:409});
 await save(1,true,'임시시 배송길 18');
 const [next]=await f.service.merge(round,[]);assert.notEqual(first.id,next.id);
 assert.equal((await op()).address,'임시시 배송길 18');assert.equal((await op()).storeAddress,address);
 await save(2,false);assert.deepEqual(await f.service.merge(round,[]),[]);
 assert.deepEqual(f.notified,[round.id,round.id,round.id]);
 assert.equal((await op()).suggestion,address);
 assert.doesNotMatch([...f.store.values()][0],/임시시|가상시/);
});
test('registered shop wins over previous address, stale roles, explicit overrides, reassignment and corrupted settings fail closed',async()=>{
 const {service,context,round,other,op,save,vendors,store,catalog}=fixture();
 await save(0,true,'예전시 체험로 15');
 const historical=[...store.values()][0].replaceAll(day,'2026-11-25');
 store.set('creo_store_pickup::national-cre::2026-11-25',historical);await save(1,false);
 assert.equal((await op()).suggestion,address);
 assert.equal((await op({},async()=>null)).suggestion,'예전시 체험로 15');
 assert.equal((await op({},async()=>({store:false,address:'개인주소 12'}))).source,'이전 직수령 주소');
 const before={...context,vendor:vendors[0]},after={...context,vendor:vendors[1]};let reads=0;
 await assert.rejects(service.manage(async()=>++reads===1?before:after,{action:'save',date:day,revision:2,enabled:true,address}),{status:403});
 const results=await Promise.allSettled([save(2),save(2,true,'동시로 111')]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const fixed=[{id:'pickup-1',type:'pickup',label:vendors[0].name}];
 assert.equal((await service.merge(round,fixed)).length,1);
 round.shippingDefaults.disabledPickupLocations=[vendors[0].name];assert.deepEqual(await service.merge(round,[]),[]);
 round.shippingDefaults.disabledPickupLocations=[];vendors[0].active=false;
 assert.deepEqual(await service.merge(round,fixed),[]);assert.deepEqual(await service.merge(other,fixed),fixed);
 store.set('creo_store_pickup::national-cre::'+day,'malformed');
 assert.deepEqual(await service.merge(round,fixed,{catalog}),[]);assert.deepEqual(await service.merge(other,fixed),fixed);
});
test('vendor and admin address settings roundtrip through a real local auction; selected destination and original price survive',async t=>{
 const f=await registeredFixture({auctionId:'rtb-20270105',apiOptions:{bookingNow:now}});t.after(f.close);await f.settings();
 const access=await f.launch(),event=f.event,date='2027-01-05',api='/vendor-checkout/store-pickup';
 const catalog=await f.repository.getCatalog();
 await f.repository.saveCatalog(catalog.channels.map(c=>c.id===event?{...c,shippingDefaults:{...c.shippingDefaults,deliverySchedule:{auctionDate:date}}}:c));
 const send=opts=>f.request('POST',api,{code:access.code,event,date,action:'read',...opts});
 const operator=opts=>f.admin('POST','/round-pickup',{event,date,action:'read',...opts});
 assert.notEqual((await f.request('POST','/round-pickup',{date,event,action:'read'})).status,200);
 assert.notEqual((await send({code:'invalid'})).status,200);
 assert.notEqual((await send({date:day})).status,200);
 const view=ok(await send({}));assert.equal(view.enabled,false);
 assert.doesNotMatch(JSON.stringify(view),/가상시 양도로|가상은행|01000000008/);
 const saved=ok(await send({action:'save',enabled:true,address,revision:0}));
 assert.equal(saved.revision,1);
 const adminEntry=(await operator({})).shops.find(r=>r.vendorId===access.vendorId);
 assert.equal(adminEntry.address,address);
 assert.deepEqual((await operator({action:'locations'})).locations,['가상 행사장',adminEntry.label]);
 await operator({action:'save',vendorId:access.vendorId,revision:1,enabled:false});
 assert.equal(ok(await send({action:'status'})).enabled,false);
 ok(await send({action:'save',enabled:true,address,revision:2}));
 const {buyerCode}=await f.sell(access,{morph:'',note:'아잔틱',morphSelection:{version:1,combos:[],traits:{아잔틱:'',초초:''},omitted:true}});
 const read=async()=>ok(await f.request('GET','/buyer-shipping?code='+encodeURIComponent(buyerCode)));
 const buyer=await read(),place=buyer.destinations.find(r=>r.pickupAddress===address);
 assert.ok(place);assert.ok(buyer.broadcastCalendar.events.some(e=>e.brand==='rtb'&&e.date===date));
 assert.equal(ok(await send({action:'status'})).locked,true);
 assert.equal((await send({action:'save',enabled:false,revision:3})).status,409);
 const submit=async(dest)=>f.request('POST','/buyer-shipping',{requestId:randomUUID(),code:buyerCode,paymentMethod:'bank_transfer',destinationId:dest});
 await operator({action:'save',vendorId:access.vendorId,revision:3,enabled:true,address:'다른시 열린길 125'});
 assert.notEqual((await submit(place.id)).status,200);
 const fresh=(await read()).destinations.find(r=>r.pickupAddress==='다른시 열린길 125');
 const result=ok(await submit(fresh.id));assert.equal(result.selection.destinationId,fresh.id);
 assert.equal(result.totals.shippingAmount,0);
 const change=await f.request('POST','/round-pickup',{event,date,action:'save',vendorId:access.vendorId,revision:4,enabled:false},true);
 assert.equal(change.status,409);assert.match(change.body,/낙찰자/);
 f.restart();
 assert.equal((await read()).selection.destinationId,fresh.id);
 assert.equal((await read()).destinations.find(r=>r.id===fresh.id).pickupAddress,'다른시 열린길 125');
});

test('a reviewed permit suggests only the shop address to its owner without activating pickup or publishing reporting overrides',async t=>{
 const f=await registeredFixture({auctionId:'rtb-20270105',apiOptions:{bookingNow:now}});
 t.after(f.close);await f.settings();
 const access=await f.launch(),event=f.event,date='2027-01-05';
 const catalog=await f.repository.getCatalog();
 await f.repository.saveCatalog(catalog.channels.map(c=>c.id===event?{...c,shippingDefaults:{...c.shippingDefaults,deliverySchedule:{auctionDate:date}}}:c));
 const form=data=>f.ownerPost('transfer-profile',data);
 const first=await form({action:'read'});
 const permitProfile={name:'공개 매장',permitNumber:'제2027-88호',phone:'0530000001',address:'가상시 영업장길 12'};
 const privateDetails={name:'개별 신고인',address:'가상시 비공개로 20',phone:'01000000077'};
 const request=(api,who,action='read')=>f.call(who,'POST','/api/platform/vendor-checkout/'+api,{event,date,code:access.code,action}).then(ok);
 const previous=await form({action:'register',permitStatus:'held',requestId:randomUUID(),provisionNotice:first.provisionNotice,
  expectedRevision:first.revision,registrationVersion:first.registrationVersion,preferences:permitProfile});
 assert.equal(previous.nationalOnly,true);
 assert.deepEqual((await request('promo-kit',f.owner)).permits,[]);
 const register={action:'register',permitStatus:'held',requestId:randomUUID(),provisionNotice:previous.provisionNotice,
  expectedRevision:previous.revision,registrationVersion:previous.registrationVersion,permitProfile,
  preferences:privateDetails,promotionNotice:previous.promotionNotice,
  inquiryChoice:{mode:'custom',directoryRevision:previous.inquirySettings.directoryRevision,phone:'010-0000-0066'}};
 const saved=await form(register);
 const owner=await request('store-pickup',f.owner);
 assert.equal(owner.enabled,false);assert.equal(owner.address,'');
 assert.equal(owner.source,'영업장 주소');assert.equal(owner.suggestion,permitProfile.address);
 assert.equal(owner.storeAddress,permitProfile.address);
 assert.doesNotMatch(JSON.stringify(owner),/비공개로|개별 신고인|01000000077/);
 assert.doesNotMatch(JSON.stringify(await request('store-pickup',f.client())),/영업장길|비공개로/);
 const brief=await request('store-pickup',f.owner,'status');
 assert.equal(brief.enabled,false);assert.equal(brief.revision,0);
 assert.doesNotMatch(JSON.stringify(brief),/영업장길|비공개로/);
 const promo=await request('promo-kit',f.owner);
 assert.deepEqual(promo.permits,[{...permitProfile,phone:'053-000-0001'}]);
 assert.doesNotMatch(JSON.stringify(promo),/비공개로|개별 신고인|01000000077/);
 const {buyerCode}=await f.sell(access,{morph:'',note:'아잔틱',morphSelection:{version:1,combos:[],traits:{아잔틱:'',초초:''},omitted:true}});
 const contacts=async()=>ok(await f.request('GET','/buyer-shipping?code='+encodeURIComponent(buyerCode)));
 const winner=await contacts();
 assert.equal(winner.items[0].inquiry.phone,'01000000066');
 assert.doesNotMatch(JSON.stringify(winner),/가상시 영업장길|비공개로|개별 신고인|01000000077/);
 const report=ok(await f.request('POST','/buyer-shipping/transfer-register',{code:buyerCode,action:'read'}));
 assert.deepEqual(report.rows[0].vendor,{...privateDetails,permitNumber:permitProfile.permitNumber});
 await form({...register,expectedRevision:saved.revision,registrationVersion:saved.registrationVersion,requestId:randomUUID(),
  inquiryChoice:{directoryRevision:saved.inquirySettings.directoryRevision,mode:'private'}});
 assert.ok(!(await contacts()).items[0].inquiry?.phone);
 assert.equal((await f.profile()).phone,'01000000004');
});
