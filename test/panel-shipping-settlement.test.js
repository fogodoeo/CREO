'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Shipping=require('../shipping-settlement');
const {fixture,item,day}=require('../tools/national-settlement-fixture.cjs');
const channel={vendorSettlement:{enabled:true}};
const vendors=[{id:'v',name:'혼합 출품'},{id:'panel',name:'패널 전용'}];
const items=[{id:'a',name:'A01',vendorId:'v',status:'sold'},
 {id:'e',name:'E01',vendorId:'v',status:'sold',attributes:{auctionKind:'event'}},
 {id:'s',name:'S01',vendorId:'panel',status:'sold',attributes:{auctionKind:'event'}}];
const shipments=items.map((i,n)=>({id:'shipping-'+i.id,itemId:i.id,vendorId:i.vendorId,method:'delivery',carrier:'도도시',address:'가상 거점',cost:[7000,14000,28000][n],paymentStatus:n?'pending':'paid',updatedAt:'2'}));

test('event shipping is excluded from organizer liabilities, including mixed vendors, while carrier and buyer records stay intact',()=>{
 const original=JSON.stringify({items,shipments});
 const totals=Shipping.summarizeShipping(items,shipments,vendors,channel),details=Shipping.shippingFeeDetails(items,shipments,vendors,channel);
 assert.equal(totals[0].totalAmount,7000);assert.equal(totals[0].collectedAmount,7000);assert.equal(totals[0].pendingAmount,0);
 assert.equal(totals[1].totalAmount,0);assert.equal(totals[1].itemCount,0);
 assert.deepEqual(details.map(v=>v.shippingFeeItems.map(i=>i.id)),[['a'],[]]);
 assert.equal(Shipping.summarizeCarriers(items,shipments,vendors)[0].totalAmount,49000);
 assert.equal(Shipping.organizerAuctionItems(items,shipments,vendors).reduce((n,i)=>n+i.shippingFee,0),49000);
 assert.equal(JSON.stringify({items,shipments}),original);
 assert.equal(Shipping.summarizeShipping(items,shipments,vendors,{vendorSettlement:{enabled:false}})[1].totalAmount,28000);
 assert.deepEqual(Shipping.summarizeMissingDestinations(items,[],vendors,channel).map(v=>v.missingDestinationItems.map(i=>i.id)),[['a'],[]]);
});

test('latest matching vendor record, refund and sold-to-passed boundary retain organizer exemptions without double counting',()=>{
 const rows=[...shipments,{...shipments[0],cost:99000,updatedAt:'1'},{...shipments[0],vendorId:'wrong',cost:99999,updatedAt:'9'}];
 const read=rows=>Shipping.summarizeShipping(items,rows,vendors,channel);
 assert.deepEqual(read(rows),read(rows.slice().reverse()));assert.equal(read(rows)[0].totalAmount,7000);
 const refunded=[...rows,{...shipments[0],paymentStatus:'refunded',updatedAt:'3'}];assert.equal(read(refunded)[0].totalAmount,0);
 assert.equal(Shipping.summarizeShipping(items.map(i=>({...i,status:'passed'})),rows,vendors,channel)[0].totalAmount,0);
 assert.equal(Shipping.summarizeCarriers(items.map(i=>i.id==='e'?{...i,status:'passed'}:i),rows,vendors)[0].totalAmount,35000);
});

test('organizer, vendor and report APIs agree on panel exemptions; reads, restart and receipt writes preserve shipping and existing receipts',async t=>{
 const f=await fixture();t.after(()=>f.close());f.advance(60*86400000);
 const catalog=await f.repository.getCatalog();await f.repository.saveCatalog(catalog.channels.map(c=>({...c,shippingSupport:{enabled:false}})));
 await f.repository.upsertRecord('national-cre','item',item('e01','v1',{attributes:{broadcastDate:day,auctionKind:'event'}}));
 await f.repository.upsertRecord('national-cre','item',item('s01','v2',{attributes:{broadcastDate:day,auctionKind:'event'}}));
 for(const row of await f.repository.listRecords('national-cre','item'))await f.repository.upsertRecord('national-cre','shipment',{id:'ship-'+row.id,itemId:row.id,vendorId:row.vendorId,method:'delivery',carrier:'도도시',address:'가상 정거샵',cost:row.attributes?.auctionKind==='event'?28000:7000,paymentStatus:'paid'});
 const route='/channels/national-cre/organizer-shipping';
 assert.equal((await f.request('PUT',route,{bankName:'가상은행',bankAccount:'000000',bankHolder:'가상주관사',notificationPhone:'01000000009'})).status,200);
 const before=await f.repository.listRecords('national-cre','shipment');
 const get=async()=>{const res=await f.request('GET',route);assert.equal(res.status,200,res.body);return res.json();};
 const data=await get(),v=data.vendors.find(v=>v.vendorId==='v1');
 assert.equal(v.shippingAmount,14000);assert.equal(v.totalAmount,54000);assert.deepEqual(v.shippingFeeItems.map(i=>i.name),['A01','A02']);
 assert.equal(v.carrierShippingFeeItems.length,3);assert.equal(data.carriers[0].totalAmount,77000);
 const link=(await f.request('POST','/channels/national-cre/vendor-checkout-link',{vendorId:'v1'})).json();
 const vendor=(await f.request('GET','/vendor-checkout?code='+link.code,null,false)).json();
 assert.equal(vendor.shippingSettlement.vendors[0].totalAmount,54000);
 const report=(await f.request('GET','/channels/national-cre/settlement-report')).json();
 assert.equal(report.vendors.find(v=>v.vendorId==='v1').totalAmount,54000);assert.equal(report.items.find(i=>i.code==='E01').shippingAmount,28000);
 const request={vendorId:'v1',amount:54000,paidOn:'2026-10-14',expectedReceivedAmount:0,expectedTotalAmount:54000,requestId:'panel-receipt-0001'};
 assert.equal((await f.request('POST',route+'/deposit',{...request,expectedTotalAmount:82000})).status,409);
 const save=f.repository.upsertRows.bind(f.repository);f.repository.upsertRows=async()=>{throw Error('isolated write failure')};
 assert.equal((await f.request('POST',route+'/deposit',request)).status,500);f.repository.upsertRows=save;assert.equal((await get()).vendors.find(v=>v.vendorId==='v1').receivedAmount,0);
 const concurrent=await Promise.all([1,2].map(()=>f.request('POST',route+'/deposit',request)));assert.ok(concurrent.every(r=>r.status===200),concurrent.map(r=>r.body).join('\n'));
 f.restart();const after=(await get()).vendors.find(v=>v.vendorId==='v1');assert.equal(after.receivedAmount,54000);assert.equal(after.remainingAmount,0);assert.equal(after.history.length,1);
 assert.equal((await get()).vendors.find(v=>v.vendorId==='v1').shippingAmount,14000);
 assert.deepEqual(await f.repository.listRecords('national-cre','shipment'),before);assert.deepEqual(await f.repository.listRecords('creyon','shipment'),[]);
});

test('panel-only settlement detail omits shipping charges; mixed shipments still display billable regular shipping',()=>{
 require('../public/settlement-detail-view');
 const row={entryFeeAmount:0,commissionAmount:0,shippingAmount:0,feeItems:[{code:'E01',event:true,totalAmount:0}],shippingFeeItems:[]};
 assert.doesNotMatch(globalThis.CreoSettlementDetail.fees(row),/배송비/);
 assert.match(globalThis.CreoSettlementDetail.fees({...row,shippingAmount:7000}),/낙찰자 부담 배송비.*7,000원/);
});
