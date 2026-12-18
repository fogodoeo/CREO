'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {normalizeChannel}=require('../platform-core');
const Waiver=require('../organizer-waiver');
const Workbook=require('../public/settlement-workbook');
const ch='clab-sample', day='2026-09-12', base='/api/platform/channels/'+ch;
const route=base+'/organizer-shipping', key='creo_organizer_shipping_ledger::'+ch;
const past={id:ch,name:'씨랩 테스트',dataAdapter:'platform',status:'active'};
const sale=(id,vendorId,extra={})=>({id,vendorId,name:id,status:'sold',soldPrice:50000,winnerPhone:'01000000001',winnerName:'가상',attributes:{broadcastDate:day},...extra});
const request=(p,id='waiver-id-100')=>({action:p.action,revision:p.revision,requestId:id});
async function setup(t){
 const f=await createFixture();t.after(()=>f.close());
 await f.repository.saveCatalog([normalizeChannel(past),normalizeChannel({id:'national-cre',name:'전국크레자랑',status:'active'})]);
 await f.repository.setActiveChannel('national-cre');
 for(const id of ['v1','v2','v3','v4','v5'])await f.repository.upsertRecord(ch,'vendor',{id,name:'가상 '+id,phone:'01000000001',bankName:'가상',bankAccount:'000-000',bankHolder:'가상',paymentMethods:['bank_transfer']});
 for(const row of [sale('a01','v1'),sale('a02','v2'),sale('a03','v3'),sale('a04','v4'),sale('a05','v5',{status:'passed'})])await f.repository.upsertRecord(ch,'item',row);
 const shipment=(i,cost)=>({id:'s'+i,itemId:'a0'+i,vendorId:'v'+i,cost,method:'delivery',carrier:'도도시',address:'가상거점',paymentStatus:'paid'});
 for(const row of [shipment(1,17000),shipment(2,12000),shipment(4,8000)])await f.repository.upsertRecord(ch,'shipment',row);
 const records=[
  {id:'old-confirmed',vendorId:'v1',itemIds:['a01'],amount:5000,paidOn:day,status:'confirmed',memo:'비공개'},
  {id:'old-report',vendorId:'v2',itemIds:['a02'],amount:12000,reportedAt:'2026-09-12T15:00:00Z',status:'pending'},
  {id:'fully-paid',vendorId:'v4',itemIds:['a04'],amount:8000,paidOn:day,status:'confirmed'}
 ];
 const put=ledger=>f.repository.upsertRows([{key,value:JSON.stringify(ledger)}]);await put(records);
 const call=(method,path=route,body,headers={'x-creo-admin':f.secret})=>f.call(f.client(),method,path,body,headers);
 const get=async(path=route)=>{const r=await call('GET',path);assert.equal(r.status,200,r.body);return r.json()};
 const close=(body,headers)=>call('POST',route+'/waiver',body,headers);
 const ledger=async()=>JSON.parse((await f.repository.getRowsByKeys([key]))[0].value);
 return {f,call,get,close,ledger,put,records,shipment};
}

test('cash, waived balances and unconfirmed vendor reports stay separate across retries, reloads, undo and restart',async t=>{
 const {f,get,close,call,ledger,records}=await setup(t);
 const before=await get(), preview=before.waiverAction;
 assert.equal(preview.action,'close');
 assert.deepEqual([preview.count,preview.amount,preview.zeroCount,preview.reportCount],[3,24000,1,1]);
 const saved=await Promise.all(['shipment','item','notification'].map(c=>f.repository.listRecords(ch,c)));
 const req=request(preview),results=await Promise.all([close(req),close(req)]);
 assert.deepEqual(results.map(r=>r.status),[200,200],results.map(r=>r.body).join(' '));
 assert.deepEqual(results.map(r=>r.json().duplicate).sort(),[false,true]);
 assert.equal((await close(request(preview,'waiver-id-other'))).status,409);
 assert.equal((await close({...req,action:'reopen'})).status,409);
 f.restart();
 const after=await get(), vendors=after.vendors.sort((a,b)=>a.vendorId.localeCompare(b.vendorId));
 assert.deepEqual(vendors.map(v=>[v.vendorId,v.receivedAmount,v.waivedAmount,v.remainingAmount,v.waiverClosed]),[
  ['v1',5000,12000,0,true],['v2',0,12000,0,true],['v3',0,0,0,true],['v4',8000,undefined,0,undefined],['v5',0,undefined,0,undefined]]);
 assert.equal(vendors[1].history[0].status,'closed_by_waiver');
 assert.equal(vendors[1].pendingReport,null);
 assert.equal(vendors[2].missingDestinationItems.length,1);
 const stored=await ledger();
 assert.deepEqual(stored[0],records[0]);assert.deepEqual(stored[2],records[2]);
 assert.equal(stored.filter(r=>r.status==='waived').length,3);
 assert.equal(after.waiverAction.action,'reopen');
 const report=await get(base+'/settlement-report');
 assert.deepEqual([report.totals.receivedAmount,report.totals.remainingAmount,report.totals.waivedAmount],[13000,0,24000]);
 assert.equal(report.receipts.find(r=>r.id==='old-report').amount,0);
 assert.equal(Workbook.sheets(report)[0].columns.find(c=>c.key==='waivedAmount').label,'정산 면제');
 const link=(await call('POST',base+'/vendor-checkout-link',{vendorId:'v2'})).json();
 const vendor=(await call('GET','/api/platform/vendor-checkout?code='+link.code,null,{})).json();
 assert.equal(vendor.shippingSettlement.vendors[0].waiverClosed,true);
 assert.doesNotMatch(JSON.stringify(vendor.shippingSettlement),/waiverBatch|waiverAction|depositSignature|비공개/);
 const deposit={vendorId:'v1',requestId:'old-open-tab',amount:12000,paidOn:day,expectedReceivedAmount:5000,expectedTotalAmount:17000};
 assert.equal((await call('POST',route+'/deposit',deposit)).status,409);
 assert.equal((await call('POST',route+'/review',{vendorId:'v2',reportId:'old-report',action:'confirmed',expectedAmount:12000})).status,409);
 assert.equal((await call('POST',route+'/cancel',{vendorId:'v1',receiptId:'old-confirmed',expectedAmount:5000})).status,409);
 const undo=request(after.waiverAction,'waiver-undo-id');
 assert.equal((await close(undo)).status,200);
 assert.equal((await close(undo)).json().duplicate,true);
 assert.equal((await close(req)).json().duplicate,true);
 f.restart();
 assert.deepEqual((await ledger()).slice(0,3),records);
 const again=await get();
 assert.equal(again.vendors.find(v=>v.vendorId==='v2').pendingReport.id,'old-report');
 assert.deepEqual(again.vendors,before.vendors);
 assert.equal((await close(request(preview,'old-stale-preview'))).status,409);
 assert.deepEqual(await Promise.all(['shipment','item','notification'].map(c=>f.repository.listRecords(ch,c))),saved);
 assert.equal(f.sms.length,0);
});
test('admin only, a changed amount or failed save never produces an incomplete waiver',async t=>{
 const {f,get,close,call,put,records,ledger,shipment}=await setup(t);
 const req=request((await get()).waiverAction);
 assert.equal((await close(req,{})).status,401);
 const code=new URL((await call('POST',base+'/organizer-link',{})).json().url).pathname.split('/').pop();
 assert.ok(code);
 const organizer={'x-creo-organizer':code};
 assert.equal((await close(req,organizer)).status,401);
 const portal=await call('GET',route,null,organizer);assert.equal(portal.status,200);
 assert.equal(portal.json().waiverAction,undefined);
 assert.equal((await call('POST','/api/platform/channels/national-cre/organizer-shipping/waiver',req)).status,409);
 await f.repository.upsertRecord(ch,'shipment',shipment(1,23000));
 assert.equal((await close(req)).status,409);assert.deepEqual(await ledger(),records);
 const newer=request((await get()).waiverAction);
 const upsert=f.repository.upsertRows.bind(f.repository);f.repository.upsertRows=async()=>{throw Error('test failure')};
 assert.equal((await close(newer)).status,500);f.repository.upsertRows=upsert;
 assert.deepEqual(await ledger(),records);
 await put(records.map(r=>r.status==='pending'?{...r,amount:9000}:r));
 assert.equal((await get()).waiverAction,undefined);
 assert.equal((await close(newer)).status,409);
});
test('a later shipping correction leaves the newly incurred amount for review, with no payment prompt',async t=>{
 const {get,close,f,shipment,ledger}=await setup(t);
 const preview=(await get()).waiverAction;
 assert.equal((await close(request(preview))).status,200);
 const original=await ledger();
 await f.repository.upsertRecord(ch,'shipment',shipment(1,22000));
 const changed=await get(),row=changed.vendors.find(v=>v.vendorId==='v1');
 assert.deepEqual([row.receivedAmount,row.waivedAmount,row.remainingAmount,row.waiverClosed],[5000,12000,5000,false]);
 assert.equal(row.remittance.ready,false);
 assert.match(row.remittance.reason,/면제 후/);
 assert.equal(changed.waiverAction.action,'reopen');
 assert.deepEqual(await ledger(),original);
 assert.equal((await close(request(changed.waiverAction,'undo-changed-amount'))).status,200);
 const reopened=(await get()).vendors.find(v=>v.vendorId==='v1');
 assert.deepEqual([reopened.receivedAmount,reopened.remainingAmount],[5000,17000]);
 assert.equal(f.sms.length,0);
});
test('waiver is never automatic on other programs, live, undated or future rounds',()=>{
 const now=Date.parse('2026-09-13T00:00:00+09:00'),data={round:{date:day,channelId:ch},items:[sale('a01','v1')]};
 assert.equal(Waiver.eligible(past,data,now),true);
 for(const date of ['','2026-09-13','2026-12-31'])assert.equal(Waiver.eligible(past,{...data,round:{...data.round,date}},now),false);
 for(const id of ['national-cre','rtb','jjunine','zombie','clabother'])assert.equal(Waiver.eligible({id},{...data,round:{date:day,channelId:id}},now),false);
 assert.equal(Waiver.eligible({...past,vendorSettlement:{enabled:true}},data,now),false);
 assert.equal(Waiver.eligible(past,{...data,items:[{status:'live'}]},now),false);
});
