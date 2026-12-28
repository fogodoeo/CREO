'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const policy=require('../organizer-commission-only');
const shipping=require('../shipping-settlement');
function build(count,sum,totalAmount,date='2026-11-03'){
 const now=Date.parse('2026-12-28T00:00Z'),channel={id:'invited-session',vendorSettlement:{enabled:false}};
 const items=Array.from({length:count},(_,i)=>({id:'item-'+i,vendorId:'a',name:'lot'+i,status:'sold',soldPrice:i?1000:sum-(count-1)*1000}));
 items.push({id:'x',status:'passed',vendorId:'a',soldPrice:10000},{id:'other',vendorId:'b',status:'sold',soldPrice:230000});
 const shipments=[{id:'sh',itemId:'item-0',vendorId:'a',method:'delivery',paymentStatus:'paid',cost:totalAmount}];
 const data={items,shipments,round:{channelId:channel.id,date}};
 const a={vendorId:'a',vendorName:'업체',totalAmount,history:[],receivedAmount:0,remainingAmount:totalAmount,shippingFeeItems:[{}]};
 const current={vendors:[a]},body={vendorId:'a',name:'업체',payer:'주관사',date,soldAmount:sum,expectedCount:count,
  expectedShipping:totalAmount,priorCredit:totalAmount,rate:10};
 const apply=(b={},stored=[])=>policy.prepare(channel,data,current,stored,{...body,...b},now);
 return {data,a,apply,body,current,channel};
}
test('prior remittances credited once, organizer funds freight, gross fee based on sales only',()=>{
 let all=0;
 for(const [count,sales,freight,balance,date] of [[42,7120000,313000,399000,'2026-11-03'],[18,4970000,213000,284000,'2026-12-01']]){
   const {a,apply,data,channel}=build(count,sales,freight,date),original=structuredClone(data);
   const terms=policy.read([apply().row],channel.id);
   const view=policy.project(a,data.items,terms);
   assert.equal(view.feeAmount,sales/10);assert.equal(view.feeItems.length,count);
   assert.equal(view.feeItems.reduce((t,i)=>t+i.totalAmount,0),sales/10);
   assert.equal(view.shippingAmount,0);assert.equal(view.organizerShippingCost,freight);
   assert.deepEqual(view.shippingFeeItems,[]);assert.equal(view.priorCreditAmount,freight);
   const win={};require('node:vm').runInNewContext(require('node:fs').readFileSync(
    require.resolve('../public/settlement-detail-view.js'),'utf8'),{window:win});
   const markup=win.CreoSettlementDetail.fees(view);
   assert.match(markup,/주관사 부담/);assert.match(markup,/낙찰 수수료 10%/);
   assert.doesNotMatch(markup,/출품 수수료|낙찰자 부담 배송비/);
   assert.equal(view.remainingAmount,balance);all+=view.remainingAmount;
   assert.deepEqual(view.history,[]);assert.deepEqual(data,original);
   assert.equal(shipping.summarizeCarriers(data.items,data.shipments,[{id:'a'}])[0].totalAmount,freight);
   assert.equal(apply({},terms).duplicate,true);assert.throws(()=>apply({priorCredit:300},terms));
   assert.equal(policy.project({...a,receivedAmount:balance},data.items,terms).remainingAmount,0);
   assert.deepEqual(policy.read([apply().row],'other-channel'),[]);
   assert.equal(policy.project(a,[],terms),a);
   const b={vendorId:'b',totalAmount:70000};assert.equal(policy.project(b,data.items,terms),b);
   assert.throws(()=>policy.project(a,data.items.slice(1),terms));
 }
 assert.equal(all,683000);
});
test('changed totals, recipient, identity, active auction or existing history never create an agreement',()=>{
 const {a,apply,data}=build(3,258000,13000);
 for(const bad of [{date:'2027-01-01'},{rate:9},{priorCredit:-2},{priorCredit:30000},{payer:''},{expectedShipping:14000},{expectedCount:2},{name:'비슷한업체'},{soldAmount:1000}])assert.throws(()=>apply(bad));
 a.history=[{status:'confirmed'}];assert.throws(()=>apply());a.history=[];
 data.items[0].status='live';assert.throws(()=>apply());
});
