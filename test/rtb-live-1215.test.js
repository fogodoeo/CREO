'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {normalizeChannel}=require('../platform-core');
const Fees=require('../auction-settlement'),Rules=require('../public/checkout-rules'),Shipping=require('../shipping-settlement');
const id='rtb-20261215',day='2026-12-15';
const channel=normalizeChannel({id,name:'RTB',dataAdapter:'platform',status:'active',
 vendorSettlement:{enabled:true,entryFee:10000,ratePercent:10,airedOnly:true},
 shippingSupport:{enabled:true,fullCarrier:'dodosi',broadcastDate:day},
 shippingDefaults:{enabledCarriers:['dodosi'],dodosiAdditionalFee:7000,deliverySchedule:{auctionDate:day}}});
const vendors=[{id:'a'},{id:'b'}];
const item=(n,status='sold',date=day)=>Fees.stamp({id:'lot'+n,lotNumber:n,name:'A'+n,status,
 soldPrice:123450,vendorId:n%2?'a':'b',attributes:{broadcastDate:date}},channel);
const selection={destinationType:'dodosi',pargeRegion:'서울',pargeShop:'테스트'};
const rates=[{region:'서울',shops:[{name:'테스트',baseCost:25000}]}];
const quote=(items,saved=[],config=channel)=>Rules.allocateShipping(items,selection,config,rates,saved);
test('RTB registration is due once on a resolved lot, including pass, never on waiting/live or an event',()=>{
 const reloaded=normalizeChannel(JSON.parse(JSON.stringify(channel)));
 assert.equal(reloaded.vendorSettlement.airedOnly,true);
 const event=item(7);event.attributes.auctionKind='event';
 const passed=item(3,'passed'),sold=item(5),items=[item(1,'waiting'),item(2,'live'),passed,sold,event,{...sold}];
 const rows=Fees.summarize(items,[],vendors,reloaded);
 assert.deepEqual(rows.map(v=>[v.entryFeeAmount,v.commissionAmount,v.feeAmount]),[[20000,12345,32345],[0,0,0]]);
 assert.deepEqual(rows[0].feeItems.map(i=>[i.id,i.totalAmount]),[['lot3',10000],['lot5',22345],['lot7',0]]);
 assert.equal(Fees.summarize([sold],[{itemId:sold.id,paymentStatus:'refunded'}],vendors,reloaded)[0].feeAmount,10000);
 assert.equal(Fees.summarize([{...passed,status:'live'}],[],vendors,channel)[0].feeAmount,0);
 assert.equal(Fees.summarize([{...passed,status:'sold'}],[],vendors,channel)[0].feeAmount,22345);
 const regular={...channel,vendorSettlement:{enabled:true,entryFee:10000,ratePercent:10}};
 assert.equal(Fees.summarize([{...item(1,'waiting'),attributes:{}}],[],vendors,regular)[0].feeAmount,10000);
});
test('National parent and dated rounds bill resolved lots only from the effective day and preserve previous settlements',()=>{
 const national={id:'national-cre',name:'전국크레자랑',dataAdapter:'platform',
  vendorSettlement:{enabled:true,entryFee:10000,ratePercent:10}};
 const round=date=>normalizeChannel({...national,id:national.id+'-'+date.replaceAll('-',''),nationalRound:{parentId:national.id,date}});
 const amount=(config,date,status)=>{
  const lot=Fees.stamp({id:'a1',name:'A01',vendorId:'a',status,soldPrice:123450,attributes:{broadcastDate:date}},config);
  return Fees.summarize([lot],[],vendors,config)[0].feeAmount;
 };
 const past='2026-12-09',next='2026-12-16';
 for(const config of [normalizeChannel(national),round(day),round(next)]){
  assert.equal(Fees.program(config),'national-cre');
  const date=config.nationalRound?.date||day;
  assert.deepEqual(['waiting','live','passed','sold'].map(status=>amount(config,date,status)),[0,0,10000,22345]);
 }
 for(const config of [normalizeChannel(national),round(past)]){
  assert.deepEqual(['waiting','live','passed','sold'].map(status=>amount(config,past,status)),[10000,10000,10000,22345]);
 }
});
test('Copying RTB event settings, name or theme cannot opt another channel into billing or free delivery',()=>{
 const other=[{id:'other'},{id:'rtb-studio'},{id:'national-cre-20261215'},
  {id:'national-cre-20261209',nationalRound:{parentId:'national-cre',date:day}},
  {id:'other',nationalRound:{parentId:'national-cre',date:day}},
  {id:channel.id,dataAdapter:'legacy-cdcup'}];
 for(const identity of other){
  const copied=normalizeChannel({...channel,...identity,name:'RTB',broadcastTheme:'material-rtb-signal'});
  assert.equal(Fees.program(copied),'');
  assert.equal(copied.vendorSettlement,undefined);
  assert.equal(copied.shippingSupport,undefined);
  assert.equal(Fees.summarize([item(1)],[],vendors,copied)[0].feeAmount,0);
  assert.equal(quote([item(1)],[],copied).total,25000);
 }
 // Explicit legacy fees on unrelated channels must retain their existing behavior.
 const legacy=normalizeChannel({id:'other',name:'RTB',vendorSettlement:{enabled:true,entryFee:1500,ratePercent:2}});
 const waiting=Fees.stamp({id:'original',vendorId:'a',status:'waiting'},legacy);
 assert.equal(Fees.summarize([waiting],[],vendors,legacy)[0].feeAmount,1500);
});
test('Only the Dec 15 RTB channel can grant full Dodosi sponsorship, including in the browser quote',()=>{
 const items=[item(1)],policy=channel.shippingSupport;
 assert.ok(Rules.sponsoredDelivery({channel,items,shippingSupport:policy},'dodosi'));
 for(const id of ['national-cre','national-cre-20261215','rtb-20261222','rtb','other',undefined]){
  const config={...channel,id};
  assert.equal(quote(items,[],config).total,25000);
  assert.equal(Rules.sponsoredDelivery({channel:config,items,shippingSupport:policy},'dodosi'),false);
 }
 const next='2026-12-22',rescheduled={...channel,shippingSupport:{...policy,broadcastDate:next}};
 assert.equal(quote([item(1,'sold',next)],[],rescheduled).total,25000);
 const capped={id:'national-cre',shippingSupport:{enabled:true,broadcastDate:day,maxAmount:6500}};
 assert.equal(quote(items,[],capped).total,18500);
});
test('RTB first-show Dodosi covers actual base and every extra lot, including further wins after saving',()=>{
 const items=Array.from({length:20},(_,i)=>item(i+1));
 const q=quote(items);
 assert.equal(q.grossTotal,158000);assert.equal(q.supportTotal,q.grossTotal);assert.equal(q.total,0);
 assert.ok([...q.allocations.values()].every(v=>v===0));
 const saved=items.map(i=>({itemId:i.id,vendorId:i.vendorId,method:'delivery',carrier:'도도시',cost:0,
  shippingSupportAmount:q.supportAllocations.get(i.id),shippingSupportDate:day,buyerSubmittedAt:'1',updatedAt:'1'}));
 const again=quote([item(0),...items.reverse()],saved,normalizeChannel(JSON.parse(JSON.stringify(channel))));
 assert.equal(again.total,0);assert.equal(again.supportTotal,165000);assert.equal(again.grossAllocations.get('lot0'),7000);
 assert.deepEqual(Shipping.summarizeShipping(items,saved,vendors,channel).map(v=>v.totalAmount),[0,0]);
 assert.equal(quote(items,saved,{}).total,0);
 assert.equal(quote(items,[{...saved[0],cost:5000,shippingSupportAmount:20000}]).total,5000);
});
test('Support is bound to carrier and broadcast day, and cannot transfer to a later round',()=>{
 const other=item(2,'sold','2026-12-22'),items=[item(1),other];
 assert.equal(Rules.fullShippingSupport([item(1)],channel.shippingSupport,'dodosi'),true);
 assert.equal(Rules.fullShippingSupport(items,channel.shippingSupport,'dodosi'),false);
 assert.equal(Rules.fullShippingSupport([],channel.shippingSupport,'dodosi'),false);
 assert.equal(quote(items).total,25000);assert.equal(quote([other]).total,25000);
 assert.equal(quote([item(1)],[],{}).total,25000);
 assert.equal(Rules.allocateShipping([item(1)],{...selection,destinationType:'parge'},channel,rates).total,25000);
 assert.equal(Rules.allocateShipping(items,{destinationType:'pickup'},channel,rates).total,0);
});
test('RTB policy survives versioned catalog save and restart; duplicate checkout never double bills a buyer or vendor',async t=>{
 const f=await require('../tools/vendor-portal-preview.cjs').createFixture();
 t.after(()=>f.close());
 const repo=f.repository,c=f.client(),route='/channels/'+id;
 const request=(method,path,body,admin=true)=>f.call(c,method,'/api/platform'+path,body,admin?{'x-creo-admin':f.secret}:{});
 const original=normalizeChannel({id,name:'RTB',status:'active',dataAdapter:'platform',shippingDefaults:channel.shippingDefaults});
 await repo.saveCatalog([original]);await repo.setActiveChannel(id);
 const old=await repo.getCatalog(),expectedVersion=old.version;
 const policy={shippingSupport:channel.shippingSupport,vendorSettlement:channel.vendorSettlement,
  shippingDefaults:{...channel.shippingDefaults,pickupLocations:['서울 가상점','경주 가상점']}};
 const save=await request('PUT',route,{channel:policy,expectedVersion});
 assert.equal(save.status,200,save.body);
 assert.equal((await request('PUT',route,{channel:{shippingSupport:{enabled:false}},expectedVersion})).status,409);
 f.restart();
 const restored=(await repo.getCatalog()).channels.find(c=>c.id===id);
 assert.equal(restored.vendorSettlement.airedOnly,true);assert.equal(restored.shippingSupport.fullCarrier,'dodosi');
 assert.equal(Fees.stamp({name:'A03'},restored).attributes.broadcastDate,day);
 for(const v of vendors)await repo.upsertRecord(id,'vendor',{...v,name:'가상 업체 '+v.id,phone:'01000000001',paymentMethods:['bank_transfer'],bankName:'테스트',bankAccount:'000-000',bankHolder:'가상'});
 for(const i of [item(1),item(2),item(3,'passed'),item(5,'waiting')]){
  await repo.upsertRecord(id,'item',{...i,...(i.status==='sold'?{winnerName:'가상',winnerPhone:'01000000003'}:{soldPrice:0})});
 }
 await repo.upsertRows([{key:'shipping_rate_dodosi',value:JSON.stringify({items:[{route:'서울',region:'서울',shop:'테스트점',price:28000}]})}]);
 const link=await request('POST',route+'/buyer-shipping-link',{itemId:'lot1'});
 assert.equal(link.status,200,link.body);
 const code=link.json().code,read=async()=>(await request('GET','/buyer-shipping?code='+code,null,false)).json(),fresh=await read();
 assert.deepEqual(fresh.destinations.filter(o=>o.type==='pickup').map(o=>o.label),policy.shippingDefaults.pickupLocations);
 assert.equal(fresh.shippingSupport.fullCarrier,'dodosi');
 assert.equal(fresh.channel.id,id);
 assert.equal(Rules.sponsoredDelivery(fresh,'dodosi'),true);
 const body={code,requestId:'rtb-duplicate-1215',destinationId:'dodosi',pargeRegion:'서울',pargeShop:'서울 - 테스트점',expectedVersion:fresh.editVersion,payments:vendors.map(v=>({vendorKey:v.id,method:'bank_transfer'}))};
 const post=b=>request('POST','/buyer-shipping',b,false);
 const write=repo.upsertRows.bind(repo);
 repo.upsertRows=async()=>{throw Error('simulated write failure');};
 try{assert.equal((await post({...body,requestId:'rtb-failure-1215'})).status,500);}finally{repo.upsertRows=write;}
 assert.equal((await repo.listRecords(id,'shipment')).length,0);
 const result=await Promise.all([post(body),post(body)]);
 for(const r of result)assert.equal(r.status,200,r.body);
 assert.deepEqual(result.map(r=>r.json().duplicate).sort(),[false,true]);
 f.restart();
 const checkout=await read(),rows=await repo.listRecords(id,'shipment');
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.cost===0));
 assert.equal(rows.reduce((s,r)=>s+r.grossCost,0),35000);
 assert.equal(checkout.totals.shippingAmount,0);assert.equal(checkout.totals.shippingSupportAmount,35000);
 assert.equal(checkout.totals.totalAmount,246900);
 const summary=await request('GET',route+'/organizer-shipping');
 assert.equal(summary.status,200,summary.body);
 const a=summary.json().vendors.find(v=>v.vendorId==='a');
 assert.equal(a.entryFeeAmount,20000);assert.equal(a.commissionAmount,12345);assert.equal(a.totalAmount,32345);
});
