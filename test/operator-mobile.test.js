'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../public/operator-mobile-model');
test('mobile rounds preserve membership and archive identity, not names or planned attendance',()=>{
    const v={members:[{channelId:'national-cre',vendorId:'own'}],broadcasts:[{date:'2026-11-30',rounds:[{name:'현재',channelId:'national-cre',vendorId:'own',archiveId:''}]},{date:'2026-11-09',rounds:[{name:'지난 회차',channelId:'national-cre',vendorId:'own',archiveId:'past'},{name:'같은 이름',channelId:'other',vendorId:'own'}]},{date:'2026-12-07',rounds:[]}]};
    const rounds=M.roundsFor(v);assert.equal(rounds.length,2);assert.notEqual(rounds[0].key,rounds[1].key);assert.equal(rounds[1].archiveId,'past');
    assert.equal(M.matchesVendor({name:'시험 업체',phone:'010-1234-5678',members:[]},'0101234'),true);
});
test('mobile money uses original won and only selected vendor/round; latest shipment wins',()=>{
    const items=[{id:'a',vendorId:'own',status:'sold',soldPrice:123000},{id:'b',vendorId:'other',status:'sold',soldPrice:999999},{id:'c',vendorId:'own',status:'sold',soldPrice:300000,auctionArchiveId:'past'},{id:'d',vendorId:'own',status:'waiting',soldPrice:0}];
    const data={items,shipments:[{itemId:'a',cost:15000,updatedAt:'2026-11-01'},{itemId:'a',cost:7000,paymentStatus:'paid',updatedAt:'2026-11-30'}]};
    const current=M.rowsFor(data,{vendorId:'own'});assert.deepEqual(M.totals(current),{count:1,amount:123000,shipping:7000,pending:0});
    assert.deepEqual(M.rowsFor(data,{vendorId:'own',archiveId:'past'}).map(r=>r.item.id),['c']);
    assert.deepEqual(M.rowsFor(data,{vendorId:'own',archiveId:'unknown'}),[]);
});
test('missing buyer phone never merges identical names; cancelled payments are not sales totals',()=>{
    const rows=[{item:{id:'a',winnerName:'동명이인',soldPrice:100}},{item:{id:'b',winnerName:'동명이인',soldPrice:200}},{item:{id:'c',winnerPhone:'010-1111-2222',soldPrice:300},shipment:{paymentStatus:'cancelled',cost:9}},{item:{id:'d',winnerPhone:'01011112222',soldPrice:400}}];
    assert.equal(M.buyersFor(rows).length,3);assert.equal(M.totals(rows).amount,700);assert.equal(M.totals(rows).shipping,0);
});
test('operator payment body preserves selected group, CAS, total and explicit changed-price review',()=>{
    const group={key:'v1',items:[{id:'one'}],payment:{method:'bank_transfer',status:'bank_transfer_pending',shippingChangedAfterReport:true},totals:{totalAmount:107000}};
    const payload={editVersion:'version1',selection:{},vendors:[group]};
    assert.deepEqual(M.paymentBody(payload,group,'one'),{itemId:'one',vendorKey:'v1',expectedVersion:'version1',expectedAmount:107000,shippingAmountReviewed:true});
    assert.throws(()=>M.paymentBody({...payload,readOnly:true},group,'one'),/마감/);
    assert.throws(()=>M.paymentBody(payload,{...group,payment:{...group.payment,cardLinkCancellationRequired:true}},'one'),/취소/);
    assert.throws(()=>M.paymentBody(payload,group,'another'),/다시/);
});
test('delivery drafts and save intents require authoritative quote and preserve archive/version',()=>{
    const destinations=[{id:'pickup',type:'pickup',label:'가상 수령지'},{id:'dodosi',type:'dodosi'}];
    const shipping=M.shippingDraft({destinationId:'pickup'},destinations);
    assert.equal(shipping.region,'가상 수령지');
    assert.throws(()=>M.shippingDraft({destinationId:'dodosi'},destinations),/지역/);
    const body=M.shippingBody({archiveId:'old'},'item',{editVersion:'original'},{totals:{totalAmount:50}},shipping,'메모');
    assert.equal(body.expectedArchiveId,'old');assert.equal(body.expectedVersion,'original');assert.equal(body.expectedAmount,50);
    assert.throws(()=>M.shippingBody({},'item',{editVersion:'v'},{operatorAdjustment:{canSave:false,reason:'결제 차액'},totals:{totalAmount:50}},shipping,''),/결제 차액/);
});
test('method changes use allowed methods and require both card cancellation confirmations',()=>{
    const payload={editVersion:'v',operatorPayment:{itemId:'i',method:'card',canEdit:true,allowedMethods:['card','bank_transfer'],requiresCardCancellation:true,amount:300}};
    assert.throws(()=>M.methodBody({},payload,'bank_transfer',{cancelled:true}),/모두/);
    assert.equal(M.methodBody({archiveId:'past'},payload,'bank_transfer',{cancelled:true,unpaid:true}).expectedArchiveId,'past');
    assert.throws(()=>M.methodBody({},payload,'cash'),/확인/);
});
test('duplicate taps share one in-flight request; lost responses retain requestId and version on retry',async()=>{
    let calls=[],release,fail=true,ids=0;
    const writer=M.createWriter(async(path,options)=>{calls.push({path,body:JSON.parse(options.body)});await new Promise(resolve=>release=resolve);if(fail)throw Error('response lost');return {duplicate:true};},()=>`request-${++ids}`);
    const body={expectedVersion:'old',expectedAmount:15},one=writer('route',body),two=writer('route',body);assert.equal(one,two);
    await Promise.resolve();release();await assert.rejects(one,/lost/);
    fail=false;const retry=writer('route',body);await Promise.resolve();release();await retry;
    assert.deepEqual(calls[0],calls[1]);assert.equal(ids,1);
    const changed=writer('route',{...body,expectedAmount:25});await Promise.resolve();release();await changed;assert.equal(ids,2);
});
