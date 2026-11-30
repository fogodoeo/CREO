'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixture,item}=require('../tools/national-settlement-fixture.cjs');
const {createVendorDirectory}=require('../vendor-directory');
const {copyItem,safeUnstarted}=require('../national-round-operations');
const ROOT='national-cre',TARGET='national-cre-20261021',DATE='2026-10-21';
const pending=(id,date=DATE)=>item(id,'v1',{status:'waiting',soldPrice:0,winnerName:'',winnerPhone:'',attributes:{broadcastDate:date,checklist:'weight:3|gender:',entry_traits:{weight:3},parents:[{side:'father',name:'가상 부개체'}],media:[{url:'https://example.invalid/photo.webp'}]}});
async function setup(t){const f=await fixture();t.after(()=>f.close());await createVendorDirectory(f.repository).enroll(ROOT,'v1');await f.repository.upsertRecord(ROOT,'item',pending('new01'));f.command=(action='prepare',more={})=>f.request('POST','/national-rounds',{action,date:DATE,...more});return f;}
const records=(f,ch,type='item')=>f.repository.listRecords(ch,type);
const bankKey=id=>`creo_organizer_shipping_bank::${id}`;
const organizerBank={bankName:'가상은행',bankAccount:'000-123-456',bankHolder:'가상 주관사',notificationPhone:'01000000009',updatedAt:'2026-10-01T00:00:00.000Z'};
const storedBank=async(f,id)=>JSON.parse((await f.repository.getRowsByKeys([bankKey(id)]))[0]?.value||'null');

test('prepare automatically snapshots organizer bank, including notification phone, without copying receipts',async t=>{
 const f=await setup(t);
 await f.repository.upsertRows([{key:bankKey(ROOT),value:JSON.stringify({...organizerBank,privateNote:'do not copy'})},{key:'creo_organizer_shipping_ledger::'+ROOT,value:JSON.stringify([{id:'old-receipt',vendorId:'v1',amount:1000,status:'confirmed'}])}]);
 const results=await Promise.all([f.command(),f.command()]);assert.ok(results.every(r=>r.status===200));
 const bank=await storedBank(f,TARGET);assert.deepEqual(bank,{...organizerBank,updatedAt:bank.updatedAt});assert.notEqual(bank.updatedAt,organizerBank.updatedAt);
 const response=await f.request('GET','/channels/'+TARGET+'/organizer-shipping');assert.equal(response.status,200,response.body);assert.deepEqual(response.json().bank,bank);
 const link=await f.request('POST','/channels/'+TARGET+'/vendor-checkout-link',{vendorId:'v1'});assert.equal(link.status,200,link.body);
 const vendor=await f.request('GET','/vendor-checkout?code='+link.json().code+'&event='+TARGET,null,false);assert.equal(vendor.status,200,vendor.body);
 const {notificationPhone,...publicBank}=bank;assert.deepEqual(vendor.json().shippingSettlement.bank,publicBank);assert.equal(vendor.json().shippingSettlement.notificationReady,true);
 assert.equal(response.json().vendors.reduce((n,v)=>n+v.receivedAmount,0),0);
 assert.deepEqual(await f.repository.getRowsByKeys(['creo_organizer_shipping_ledger::'+TARGET]),[]);
 assert.deepEqual(await records(f,TARGET,'notification'),[]);
 assert.deepEqual((await f.request('GET','/channels/creyon/organizer-shipping')).json().bank,{});
 f.restart();assert.deepEqual((await f.request('GET','/channels/'+TARGET+'/organizer-shipping')).json().bank,bank);
 await f.repository.upsertRows([{key:bankKey(ROOT),value:JSON.stringify({...organizerBank,bankAccount:'999-999'})}]);
 assert.equal((await f.command()).json().duplicate,true);assert.deepEqual(await storedBank(f,TARGET),bank);
});

test('prepare preserves explicit round bank and repairs a previously prepared round missing its account',async t=>{
 const f=await setup(t);assert.equal((await f.command()).status,200);assert.equal(await storedBank(f,TARGET),null);
 await f.repository.upsertRows([{key:bankKey(ROOT),value:JSON.stringify(organizerBank)}]);
 const repaired=await f.command();assert.equal(repaired.status,200,repaired.body);assert.equal(repaired.json().imported,0);assert.equal((await storedBank(f,TARGET)).bankAccount,organizerBank.bankAccount);
 const bank=await storedBank(f,TARGET);
 const override={...bank,bankAccount:'111-222-333',bankHolder:'회차 주관사',expectedUpdatedAt:bank.updatedAt};
 const saved=await f.request('PUT','/channels/'+TARGET+'/organizer-shipping',override);assert.equal(saved.status,200,saved.body);
 assert.equal((await f.command()).json().duplicate,true);assert.deepEqual(await storedBank(f,TARGET),saved.json().bank);
 assert.deepEqual(await storedBank(f,ROOT),organizerBank);
 const stale=await f.request('PUT','/channels/'+TARGET+'/organizer-shipping',override);assert.equal(stale.status,409);
});

test('organizer bank is committed atomically with round creation; failures never leave a partial account',async t=>{
 const f=await setup(t);await f.repository.upsertRows([{key:bankKey(ROOT),value:JSON.stringify(organizerBank)}]);
 const cas=f.repository.compareAndSwapRows.bind(f.repository);
 for(const conflict of [true,false]){
  f.repository.compareAndSwapRows=async()=>{if(conflict)return false;throw Error('isolated failure')};
  const response=await f.command();assert.equal(response.status,conflict?409:500);
  assert.equal(await storedBank(f,TARGET),null);assert.deepEqual(await records(f,TARGET),[]);
 }
 f.repository.compareAndSwapRows=cas;assert.equal((await f.command()).status,200);assert.equal((await storedBank(f,TARGET)).bankHolder,organizerBank.bankHolder);
});
test('prepare isolates date, money, notifications, draw and broadcasts; old buyer link still works',async t=>{
 const f=await setup(t),before=await f.read();assert.equal(before.status,200);
 await f.repository.upsertRecord(ROOT,'item',pending('later','2026-10-28'));
 await f.repository.upsertRecord(ROOT,'setting',{id:'pinball-session',winner:'old'});
 await f.repository.upsertRecord(ROOT,'broadcast',{id:'state',mode:'sold',activeItemId:'a01',layoutPreset:'national'});
 const old=(await records(f,ROOT)).filter(i=>i.status==='sold');
 const initialList=await f.request('GET','/national-rounds');assert.equal(initialList.json().rounds.find(r=>r.channelId===ROOT).itemCount,3);
 const r=await f.command();assert.equal(r.status,200,r.body);assert.equal(r.json().imported,1);
 const imported=await records(f,TARGET);assert.equal(imported.length,1);assert.equal(imported[0].attributes.entry_traits.weight,3);assert.equal(imported[0].attributes.parents[0].name,'가상 부개체');assert.equal(imported[0].winnerPhone,'');assert.equal(imported[0].soldPrice,0);
 assert.equal((await f.repository.getCatalog()).channels.find(c=>c.id===TARGET).nationalRound.date,DATE);
 assert.equal((await f.repository.getCatalog()).channels.find(c=>c.id===TARGET).shippingSupport.enabled,false);
 assert.equal((await f.repository.getCatalog()).channels.find(c=>c.id===TARGET).settlementDiscount.enabled,false);
 for(const type of ['shipment','notification'])assert.deepEqual(await records(f,TARGET,type),[]);
 assert.equal(await f.repository.getRecord(TARGET,'setting','pinball-session'),null);
 const broadcast=await f.repository.getRecord(TARGET,'broadcast','state');assert.equal(broadcast.mode,'standby');assert.equal(broadcast.activeItemId,'');
 assert.equal(await f.repository.getActiveChannel(),ROOT);assert.deepEqual((await records(f,ROOT)).filter(i=>i.status==='sold'),old);
 assert.deepEqual((await f.read()).json(),before.json());
 const directory=await createVendorDirectory(f.repository).profileFor(TARGET,'v1');assert.equal(directory.members.length,2);
});
test('concurrent repeated prepare imports once; retry after restart preserves local edits and appends new approvals',async t=>{
 const f=await setup(t),responses=await Promise.all([f.command(),f.command(),f.command()]);
 assert.deepEqual(responses.map(r=>r.status),[200,200,200]);assert.equal(responses.reduce((n,r)=>n+r.json().imported,0),1);
 const first=(await records(f,TARGET))[0];await f.repository.upsertRecord(TARGET,'item',{...first,name:'A09',note:'엑셀 비고',lotNumber:9});
 f.restart();assert.equal((await f.command()).json().duplicate,true);
 await f.repository.upsertRecord(ROOT,'item',pending('new02'));
 assert.equal((await f.command()).json().imported,1);const rows=await records(f,TARGET);assert.equal(rows.length,2);assert.equal(rows.find(i=>i.id===first.id).note,'엑셀 비고');assert.equal(rows.find(i=>i.id!==first.id).lotNumber,10);
});
test('new round inherits complete presentation and pricing without replaying the prior result or session',async t=>{
 const f=await setup(t),source={id:'state',mode:'sold',page:2,activeItemId:'a01',hostName1:'가상 진행자',page2ItemFontSize:27,page2BiddersFontSize:25,page2PhotoOn:false,page2PriceOn:false,page3BuyerRankingOn:true,page3ResultBackgroundOpacity:85,notice:'경기 편',noticeDetail:'10월 19일 월요일 밤 8시',page2Ticker:'월요일 방송 직후 파르게 배송이 시작됩니다.\n배송지를 입력해 주세요.',bannerSelectionConfigured:true,selectedBannerIds:['shared-banner'],layoutPlacements:{'p2-info':{x:58,width:71,fontScale:1.9}},audienceSessionId:'old-session',quizWinner:'old-winner'};
 await f.repository.upsertRecord(ROOT,'broadcast',source);
 await f.repository.upsertRecord(ROOT,'setting',{id:'broadcast-config',values:{auction_animation_enabled:'1',auction_bid_unit_manwon:'5',font_size:'27',auction_session:'old-session',admin_pw:'never-copy'}});
 assert.equal((await f.command()).status,200);
 const b=await f.repository.getRecord(TARGET,'broadcast','state');
 for(const key of ['hostName1','page2ItemFontSize','page2BiddersFontSize','page2PhotoOn','page2PriceOn','page3BuyerRankingOn','page3ResultBackgroundOpacity','bannerSelectionConfigured','selectedBannerIds','layoutPlacements'])assert.deepEqual(b[key],source[key],key);
 assert.equal(b.mode,'standby');assert.equal(b.activeItemId,'');assert.equal(b.page,1);assert.equal(b.audienceSessionId,undefined);assert.equal(b.quizWinner,undefined);
 assert.equal(b.notice,'전국크레자랑 · 전라·충청 편');assert.equal(b.noticeDetail,'10월 21일 수요일 밤 8시');assert.doesNotMatch(b.page2Ticker,/월요일/);
 assert.deepEqual((await f.repository.getRecord(TARGET,'setting','broadcast-config')).values,{auction_animation_enabled:'1',auction_bid_unit_manwon:'5',font_size:'27'});
 await f.repository.upsertRecord(TARGET,'broadcast',{...b,page2ItemFontSize:31});assert.equal((await f.command()).json().duplicate,true);assert.equal((await f.repository.getRecord(TARGET,'broadcast','state')).page2ItemFontSize,31);
});
test('round presentation copies independent logo off and zero opacity, then preserves dated edits on prepare retry',async t=>{
 const f=await setup(t);await f.repository.upsertRecord(ROOT,'broadcast',{id:'state',page2VendorTagOn:true,page2InfoOn:true,page2VendorLogoOn:false,page2VendorLogoOpacity:0});
 assert.equal((await f.command()).status,200);const first=await f.repository.getRecord(TARGET,'broadcast','state');
 assert.equal(first.page2VendorLogoOn,false);assert.equal(first.page2VendorLogoOpacity,0);assert.equal(first.page2VendorTagOn,true);assert.equal(first.page2InfoOn,true);
 await f.repository.upsertRecord(TARGET,'broadcast',{...first,page2VendorLogoOn:true,page2VendorLogoOpacity:42});f.restart();assert.equal((await f.command()).json().duplicate,true);
 const retry=await f.repository.getRecord(TARGET,'broadcast','state');assert.equal(retry.page2VendorLogoOn,true);assert.equal(retry.page2VendorLogoOpacity,42);
 const source=await f.repository.getRecord(ROOT,'broadcast','state');assert.equal(source.page2VendorLogoOn,false);assert.equal(source.page2VendorLogoOpacity,0);
});

test('new round delivery calendar uses its own auction date without inheriting old dispatch overrides',async t=>{
 const f=await setup(t);
 assert.equal((await f.command()).status,200);
 const defaultRound=(await f.repository.getCatalog()).channels.find(c=>c.id===TARGET);
 assert.equal(defaultRound.shippingDefaults.deliverySchedule.enabled,true);
 assert.equal(defaultRound.shippingDefaults.deliverySchedule.auctionDate,DATE);
 assert.equal(defaultRound.shippingDefaults.deliverySchedule.pargeOrigin,'크레오 대구본점');
 const f2=await setup(t),catalog=await f2.repository.getCatalog();await f2.repository.saveCatalog(catalog.channels.map(c=>c.id===ROOT?{...c,shippingDefaults:{...c.shippingDefaults,deliverySchedule:{enabled:true,auctionDate:'2026-10-19',pargeDispatchDate:'2026-10-19',dodosiDispatchDate:'2026-10-20',pargeOrigin:'가상 출발지'}}}:c));
 assert.equal((await f2.command()).status,200);const c=(await f2.repository.getCatalog()).channels.find(c=>c.id===TARGET);
 assert.equal(c.shippingDefaults.deliverySchedule.auctionDate,DATE);assert.equal(c.shippingDefaults.deliverySchedule.pargeDispatchDate,'');assert.equal(c.shippingDefaults.deliverySchedule.dodosiDispatchDate,'');assert.equal(c.shippingDefaults.deliverySchedule.pargeOrigin,'가상 출발지');
});
test('atomic storage failure leaves source, target, membership and catalog unchanged; retry succeeds',async t=>{
 const f=await setup(t),old=await records(f,ROOT),catalog=await f.repository.getCatalog(),cas=f.repository.compareAndSwapRows.bind(f.repository);
 f.repository.compareAndSwapRows=async()=>{throw Error('isolated storage failure')};assert.equal((await f.command()).status,500);
 assert.deepEqual(await records(f,ROOT),old);assert.deepEqual(await records(f,TARGET),[]);assert.deepEqual(await f.repository.getCatalog(),catalog);assert.equal(await createVendorDirectory(f.repository).profileFor(TARGET,'v1'),null);
 f.repository.compareAndSwapRows=cas;assert.equal((await f.command()).status,200);
});
test('catalog conflict fails closed without partially prepared round',async t=>{
 const f=await setup(t);f.repository.compareAndSwapRows=async()=>false;assert.equal((await f.command()).status,409);assert.deepEqual(await records(f,TARGET),[]);
});
test('closed historical dates cannot be recreated as empty new rounds',async t=>{
 const f=await setup(t);
 for(const i of (await records(f,ROOT)).filter(i=>i.status==='sold'))await f.repository.upsertRecord(ROOT,'item',{...i,auctionArchiveId:'closed'});
 const result=await f.command('prepare',{date:'2026-10-14'});assert.equal(result.status,409,result.body);
 assert.equal((await f.repository.getCatalog()).channels.some(c=>c.id==='national-cre-20261014'),false);
});
test('activation requires fresh selection and no live auction, keeps previous checkout active and retries safely',async t=>{
 const f=await setup(t);await f.command();assert.equal((await f.command('activate')).status,409);
 await f.repository.upsertRecord(ROOT,'broadcast',{id:'state',mode:'live'});assert.equal((await f.command('activate',{expectedActiveChannelId:ROOT})).status,409);
 await f.repository.upsertRecord(ROOT,'broadcast',{id:'state',mode:'standby'});assert.equal((await f.command('activate',{expectedActiveChannelId:ROOT})).status,200);
 assert.equal(await f.repository.getActiveChannel(),TARGET);assert.equal((await f.read()).status,200);
 f.restart();assert.equal((await f.command('activate',{expectedActiveChannelId:ROOT})).json().duplicate,true);assert.equal((await f.command()).json().duplicate,true);
 const oldTransition=await f.request('PUT','/channels/'+ROOT+'/auction-transition',{itemId:'new01',status:'live'});assert.equal(oldTransition.status,409);
});
test('empty round activates before registration, survives restart, and accepts late approvals only before auction history',async t=>{
 const f=await fixture();t.after(()=>f.close());await createVendorDirectory(f.repository).enroll(ROOT,'v1');
 const command=(action,more={})=>f.request('POST','/national-rounds',{action,date:DATE,...more});
 const old=await records(f,ROOT),oldCheckout=(await f.read()).json();
 assert.equal((await command('prepare')).status,200);
 const responses=await Promise.all([command('activate',{expectedActiveChannelId:ROOT}),command('activate',{expectedActiveChannelId:ROOT})]);
 assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal(responses.filter(r=>r.json().duplicate).length,1);
 f.restart();assert.equal(await f.repository.getActiveChannel(),TARGET);assert.equal((await f.repository.getRecord(TARGET,'broadcast','state')).mode,'standby');
 assert.deepEqual(await records(f,ROOT),old);assert.deepEqual((await f.read()).json(),oldCheckout);
 assert.equal((await f.request('GET','/national-rounds')).json().rounds.find(r=>r.channelId===TARGET).canImport,true);
 await f.repository.upsertRecord(ROOT,'item',pending('late'));
 assert.equal((await command('prepare')).json().imported,1);assert.equal((await command('prepare')).json().duplicate,true);
 const row=(await records(f,TARGET))[0];
 await f.repository.upsertRecord(TARGET,'item',{...row,attributes:{...row.attributes,bid_log:[{name:'가상 입찰',amount:5}]}});
 const before=await records(f,TARGET);assert.equal((await command('prepare')).status,409);assert.deepEqual(await records(f,TARGET),before);
 assert.equal((await f.request('GET','/national-rounds')).json().rounds.find(r=>r.channelId===TARGET).canImport,false);
});
test('empty activation fails atomically on storage conflict and still refuses a live source auction',async t=>{
 const f=await fixture();t.after(()=>f.close());const command=()=>f.request('POST','/national-rounds',{action:'activate',date:DATE,expectedActiveChannelId:ROOT});
 await f.request('POST','/national-rounds',{action:'prepare',date:DATE});
 const cas=f.repository.compareAndSwapRows.bind(f.repository);f.repository.compareAndSwapRows=async()=>false;
 assert.equal((await command()).status,409);assert.equal(await f.repository.getActiveChannel(),ROOT);assert.equal((await f.repository.getCatalog()).channels.find(c=>c.id===TARGET).status,'draft');
 f.repository.compareAndSwapRows=cas;await f.repository.upsertRecord(ROOT,'broadcast',{id:'state',mode:'live'});
 assert.equal((await command()).status,409);assert.equal(await f.repository.getActiveChannel(),ROOT);
 await f.repository.upsertRecord(ROOT,'broadcast',{id:'state',mode:'standby'});assert.equal((await command()).status,200);
});
test('guard wrong dates on creation/edit and default unassigned items to round date',async t=>{
 const f=await setup(t);await f.command();
 const wrong=await f.request('POST','/channels/'+TARGET+'/items',{record:pending('wrong','2026-10-28')});assert.equal(wrong.status,409,wrong.body);
 const blank=pending('manual');blank.attributes={};blank.lotNumber=2;
 const created=await f.request('POST','/channels/'+TARGET+'/items',{record:blank});assert.equal(created.status,201,created.body);assert.equal(created.json().record.attributes.broadcastDate,DATE);
 const changed=await f.request('PUT','/channels/'+TARGET+'/items/manual',{record:{...created.json().record,attributes:{broadcastDate:'2026-10-28'}}});assert.equal(changed.status,409,changed.body);
});
test('reject imported source auction and sold/bid/malformed/archived entries, plus invalid days and unauthorized requests',async t=>{
 const f=await setup(t);assert.equal((await f.request('POST','/national-rounds',{action:'prepare',date:DATE},false)).status,401);
 assert.equal((await f.command('prepare',{date:'2026-10-22'})).status,422);
 for(const extra of [{status:'sold'},{winnerAlias:'old'},{buyerSaleId:'sale'},{auctionArchiveId:'archive'},{attributes:{broadcastDate:DATE,bid_log:'bad'}},{attributes:{broadcastDate:DATE,bid_log:[{amount:100}]}}])assert.equal(safeUnstarted({...pending('new'),...extra}),false);
 await f.command();const blocked=await f.request('PUT','/channels/'+ROOT+'/auction-transition',{itemId:'new01',status:'live'});assert.equal(blocked.status,409,blocked.body);
 const stale=await f.request('PUT','/channels/'+ROOT+'/items/new01',{record:{...pending('new01'),lotNumber:4,note:'stale desktop edit',attributes:{broadcastDate:DATE}}});assert.equal(stale.status,200,stale.body);assert.equal(stale.json().record.attributes.roundTargetChannelId,TARGET);
 const reused=await f.request('POST','/channels/'+ROOT+'/items',{record:pending('new01')});assert.equal(reused.status,409,reused.body);
 const selected=await f.request('PUT','/channels/'+ROOT+'/broadcast-state',{activeItemId:'new01',mode:'live'});assert.equal(selected.status,409,selected.body);
 assert.throws(()=>copyItem(item('sold'),{id:TARGET},DATE,1));
});
test('historical archive is listed separately; new-round buyer and shipping never include old same-phone sales',async t=>{
 const f=await setup(t);const archived=item('historic','v1',{auctionArchiveId:'old-archive'});await f.repository.upsertRecord(ROOT,'item',archived);await f.repository.upsertRecord(ROOT,'archive',{id:'old-archive',closedAt:'2026-10-19',title:'이전 회차'});
 await f.command();await f.command('activate',{expectedActiveChannelId:ROOT});
 const imported=(await records(f,TARGET))[0];
 const started=await f.request('PUT','/channels/'+TARGET+'/auction-transition',{itemId:imported.id,status:'live'});assert.equal(started.status,200,started.body);
 assert.equal((await f.command('activate',{expectedActiveChannelId:ROOT})).json().duplicate,true);
 const sold=await f.request('PUT','/channels/'+TARGET+'/auction-transition',{itemId:imported.id,status:'sold',item:{soldPrice:50000,winnerName:'가상 낙찰자',winnerPhone:'01000000003'}});assert.equal(sold.status,200,sold.body);
 const link=await f.request('POST','/channels/'+TARGET+'/buyer-shipping-link',{itemId:imported.id});assert.equal(link.status,200,link.body);
 const buyer=await f.request('GET','/buyer-shipping?code='+link.json().code,null,false);assert.equal(buyer.status,200,buyer.body);const body=JSON.stringify(buyer.json());assert.ok(body.includes(imported.id));assert.ok(!body.includes('historic'));assert.ok(!body.includes('"a01"'));
 const list=await f.request('GET','/national-rounds');assert.equal(list.json().rounds.length,3);assert.equal(list.json().rounds.find(r=>r.archiveId).soldCount,1);
});
