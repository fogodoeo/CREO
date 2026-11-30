'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture:base,item}=require('../tools/national-settlement-fixture.cjs');
const route='/channels/national-cre/buyer-payment-details';

async function fixture(t) {
    const f=await base();t.after(()=>f.close());
    const catalog=await f.repository.getCatalog();await f.repository.saveCatalog(catalog.channels.map(c=>({...c,shippingSupport:{enabled:false}})));
    for(const vendor of await f.repository.listRecords('national-cre','vendor'))await f.repository.upsertRecord('national-cre','vendor',{...vendor,paymentMethods:['bank_transfer','card']});
    assert.equal((await f.request('POST','/buyer-shipping',f.saveBody,false)).status,200);
    f.rows=()=>f.repository.listRecords('national-cre','shipment');
    f.editor=async(itemId='a01',archive='')=>{const r=await f.request('GET',route+'?itemId='+itemId+'&archive='+archive);assert.equal(r.status,200,r.body);return r.json()};
    f.body=async(extra={})=>{const payload=await f.editor(extra.itemId||'a01',extra.expectedArchiveId||'');return {itemId:'a01',expectedArchiveId:'',expectedVersion:payload.editVersion,requestId:'operator-payment-0001',paymentMethod:'card',expectedAmount:payload.operatorPayment.amount,...extra}};
    f.save=body=>f.request('POST',route,body);
    f.changeRows=async(update)=>{for(const row of await f.rows())await f.repository.upsertRecord('national-cre','shipment',update(row))};
    return f;
}

test('admin payment details are scoped and side-effect free; a method edit preserves shipping, bank and other vendor records',async t=>{
    const f=await fixture(t),before=await f.rows(),notices=await f.repository.listRecords('national-cre','notification');
    const payload=await f.editor();assert.deepEqual(payload.operatorPayment,{itemId:'a01',vendorKey:'v1',method:'bank_transfer',allowedMethods:['bank_transfer','card'],canEdit:true,reason:'',requiresCardCancellation:false,amount:226000});
    assert.deepEqual(await f.rows(),before);
    await f.repository.upsertRows([{key:'shipping_rate_parge',value:JSON.stringify({data:{수도권:[{shop:'가상 정거샵',cost:90000}]}})}]);
    const res=await f.save(await f.body({bankSnapshot:{bankAccount:'malicious'},paymentConfirmedAmount:900000,cardPaymentUrl:'https://wrong.example'}));assert.equal(res.status,200,res.body);
    const allowed=new Set(['paymentMethod','paymentStatus','paymentRequestedAmount','paymentMethodPrevious','paymentMethodChangedAt','cardPaymentUrl','cardNoticeMethod','cardLinkPreparedAt','cardLinkRequestId','cardLinkCancellationRequired','retiredCardPaymentUrl','retiredCardNoticeMethod','cardCancellationVersion','updatedAt']);
    for(const after of await f.rows()) {
        const old=before.find(row=>row.id===after.id);
        if(after.vendorId==='v2'){assert.deepEqual(after,old);continue}
        assert.equal(after.paymentMethod,'card');assert.equal(after.paymentStatus,'card_link_pending');assert.equal(after.paymentRequestedAmount,226000);
        for(const key of new Set([...Object.keys(old),...Object.keys(after)]))if(!allowed.has(key))assert.deepEqual(after[key],old[key],key);
    }
    assert.deepEqual(await f.repository.listRecords('national-cre','notification'),notices);
    assert.deepEqual(await f.repository.listRecords('creyon','shipment'),[]);
});

test('concurrent duplicate saves and retries after restart cause one durable action; changed reuse conflicts',async t=>{
    const f=await fixture(t),body=await f.body(),results=await Promise.all([f.save(body),f.save(body)]);
    assert.deepEqual(results.map(r=>r.status),[200,200],results.map(r=>r.body).join('\n'));assert.deepEqual(results.map(r=>r.json().duplicate).sort(),[false,true]);
    const rows=await f.rows();f.restart();assert.equal((await f.save(body)).json().duplicate,true);assert.deepEqual(await f.rows(),rows);
    assert.equal((await f.save({...body,paymentMethod:'bank_transfer'})).status,409);assert.deepEqual(await f.rows(),rows);
});

test('auth, stale version/amount, invalid methods and wrong item/vendor/round fail closed',async t=>{
    const f=await fixture(t),body=await f.body(),before=await f.rows();
    assert.equal((await f.request('GET',route+'?itemId=a01',null,false)).status,401);
    assert.equal((await f.request('POST',route,body,false)).status,401);
    for(const [extra,status] of [[{expectedVersion:'stale'},409],[{expectedAmount:1},409],[{expectedAmount:'226000'},409],[{paymentMethod:'on_site'},422],[{paymentMethod:''},422],[{vendorKey:'v2'},409],[{expectedArchiveId:null},409],[{expectedArchiveId:'missing'},404],[{itemId:'missing'},409],[{requestId:'short'},422]]) {
        const r=await f.save({...body,...extra});assert.equal(r.status,status,r.body);assert.deepEqual(await f.rows(),before);
    }
    const vendor=await f.repository.getRecord('national-cre','vendor','v1');await f.repository.upsertRecord('national-cre','vendor',{...vendor,paymentMethods:['bank_transfer']});
    assert.equal((await f.save(await f.body())).status,422);assert.deepEqual(await f.rows(),before);
});

test('reported, paid, confirmed amount and dispatched payments stay read-only without touching references',async t=>{
    for(const fields of [{paymentStatus:'bank_transfer_reported'},{paymentStatus:'card_payment_reported'},{paymentStatus:'paid',paymentConfirmedAt:'2026-10-14T03:00:00Z'},{paymentConfirmedAmount:1},{status:'shipped'},{status:'received'},{trackingNumber:'tracking-123'}]) {
        const f=await fixture(t);await f.changeRows(row=>row.vendorId==='v1'?{...row,...fields,providerPaymentId:'provider-original',bankSnapshot:{bankName:'은행',bankAccount:'12345',bankHolder:'원래 계좌'}}:row);
        const before=await f.rows(),payload=await f.editor();assert.equal(payload.operatorPayment.canEdit,false);
        const res=await f.save(await f.body());assert.equal(res.status,409,res.body);assert.deepEqual(await f.rows(),before);
    }
});

test('pending checkout changes and missing shipping registration block edits, blank methods can be registered',async t=>{
    const f=await fixture(t),before=await f.rows();
    await f.changeRows(row=>row.vendorId==='v1'?{...row,paymentMethod:'',paymentStatus:'awaiting_information'}:row);
    assert.equal((await f.editor()).operatorPayment.canEdit,true);assert.equal((await f.save(await f.body({paymentMethod:'bank_transfer'}))).status,200);
    await f.changeRows(row=>row.vendorId==='v1'?{...row,buyerSubmittedAt:''}:row);
    assert.equal((await f.editor()).operatorPayment.canEdit,false);assert.equal((await f.save(await f.body({requestId:'missing-shipping-0001'}))).status,409);
    for(const row of before)await f.repository.upsertRecord('national-cre','shipment',row);
    const payload=await f.editor();
    // Match the existing checkout-change identity through a real buyer request.
    const requested=await f.request('POST','/buyer-shipping/change-request',{...f.saveBody,requestId:'pending-payment-0001',expectedVersion:payload.editVersion,payments:[{vendorKey:'v1',method:'card'},{vendorKey:'v2',method:'bank_transfer'}]},false);
    assert.equal(requested.status,200,requested.body);
    const rows=await f.rows();assert.equal((await f.editor()).operatorPayment.canEdit,false);assert.equal((await f.save(await f.body({requestId:'pending-admin-0001'}))).status,409);assert.deepEqual(await f.rows(),rows);
});

test('existing card guides require explicit unpaid/cancelled confirmation and preserve their history',async t=>{
    for(const external of [false,true]) {
        const f=await fixture(t);await f.changeRows(row=>row.vendorId==='v1'?{...row,paymentMethod:'card',paymentStatus:'card_payment_pending',cardPaymentUrl:external?'':'https://pay.example.test/old',cardNoticeMethod:external?'external':'link',cardLinkPreparedAt:'2026-10-14T01:00:00Z',cardLinkRequestId:'original-card',providerPaymentId:'unchanged-reference'}:row);
        const body=await f.body({paymentMethod:'bank_transfer'}),before=await f.rows();assert.equal((await f.editor()).operatorPayment.requiresCardCancellation,true);
        for(const extra of [{},{confirmedUnpaid:true},{confirmedCardLinksCancelled:true}]){const r=await f.save({...body,...extra});assert.equal(r.status,409,r.body);assert.deepEqual(await f.rows(),before)}
        const res=await f.save({...body,confirmedUnpaid:true,confirmedCardLinksCancelled:true});assert.equal(res.status,200,res.body);
        for(const row of (await f.rows()).filter(row=>row.vendorId==='v1')){assert.equal(row.paymentMethod,'bank_transfer');assert.equal(row.paymentStatus,'bank_transfer_pending');assert.equal(row.cardPaymentUrl,'');assert.equal(row.cardLinkCancellationRequired,false);assert.equal(row.retiredCardPaymentUrl,external?'':'https://pay.example.test/old');assert.equal(row.retiredCardNoticeMethod,external?'external':'link');assert.equal(row.providerPaymentId,'unchanged-reference');assert.equal(row.cardCancellationVersion,body.requestId)}
        const receipts=(await f.repository.scanRowsByPrefix('checkout_action_v1::')).rows.map(row=>JSON.parse(row.value)).filter(row=>row.action==='operator-payment');
        assert.equal(receipts.length,1);assert.equal(receipts[0].previousShipments[0].cardLinkRequestId,'original-card');assert.equal(receipts[0].notification.skipped,true);
    }
});

test('payment confirmation racing a method change accepts only the first version',async t=>{
    for(const confirmFirst of [true,false]) {
        const f=await fixture(t),body=await f.body();
        const confirm=()=>f.request('POST','/channels/national-cre/buyer-shipping-payment',{itemId:'a01',requestId:'racing-payment-confirm',expectedVersion:body.expectedVersion,expectedAmount:body.expectedAmount});
        const results=await Promise.all(confirmFirst?[confirm(),f.save(body)]:[f.save(body),confirm()]);assert.deepEqual(results.map(r=>r.status),[200,409],results.map(r=>r.body).join('\n'));
    }
});

test('storage failure rolls back payment and action receipt together, then retry succeeds',async t=>{
    const f=await fixture(t),body=await f.body(),before=await f.rows(),upsert=f.repository.upsertRows.bind(f.repository);
    f.repository.upsertRows=rows=>upsert(rows.some(row=>row.key.startsWith('checkout_action_v1::'))?[...rows,{key:{invalid:true},value:'fail'}]:rows);
    assert.equal((await f.save(body)).status,500);assert.deepEqual(await f.rows(),before);
    f.repository.upsertRows=upsert;f.restart();const res=await f.save(body);assert.equal(res.status,200,res.body);assert.equal(res.json().duplicate,false);
});

test('a buyer or round change cannot reuse a stale editor and never affects other owners',async t=>{
    const f=await fixture(t),body=await f.body();
    await f.repository.upsertRecord('national-cre','item',item('other21','v1',{winnerName:'다른 낙찰자',winnerPhone:'01000000099'}));
    const link=await f.request('POST','/channels/national-cre/buyer-shipping-link',{itemId:'other21'});assert.equal(link.status,200,link.body);
    const other=await f.request('POST','/buyer-shipping',{...f.saveBody,code:link.json().code,requestId:'other-buyer-save-0001',payments:[{vendorKey:'v1',method:'bank_transfer'}]},false);assert.equal(other.status,200,other.body);
    const otherBefore=(await f.rows()).find(row=>row.itemId==='other21');
    assert.equal((await f.save({...body,itemId:'other21'})).status,409);
    await f.repository.upsertRecord('national-cre','archive',{id:'older',closedAt:'2026-10-14T16:00:00Z',title:'14일'});
    for(const old of await f.repository.listRecords('national-cre','item'))await f.repository.upsertRecord('national-cre','item',{...old,auctionArchiveId:'older'});
    await f.repository.upsertRecord('national-cre','item',item('new31','v1',{attributes:{broadcastDate:'2026-10-21'}}));
    assert.equal((await f.save(body)).status,409);
    const historic=await f.body({expectedArchiveId:'older',requestId:'historic-payment-0001'}),before=await f.rows();
    const saved=await f.save(historic);assert.equal(saved.status,200,saved.body);assert.equal((await f.rows()).length,before.length);assert.ok(!(await f.rows()).some(row=>row.itemId==='new31'));assert.deepEqual((await f.rows()).find(row=>row.itemId==='other21'),otherBefore);
    assert.equal((await f.save({...historic,itemId:'new31',requestId:'wrong-round-0001'})).status,409);
});

test('another vendor report remains intact, unchanged method has no shipment effect, and paused channels reject saves',async t=>{
    const f=await fixture(t);await f.changeRows(row=>row.vendorId==='v2'?{...row,paymentStatus:'bank_transfer_reported',buyerPaymentReportedAt:'2026-10-14T01:00:00Z'}:row);
    const before=await f.rows(),noop=await f.save(await f.body({paymentMethod:'bank_transfer'}));assert.equal(noop.status,200,noop.body);assert.deepEqual(await f.rows(),before);
    const res=await f.save(await f.body({requestId:'other-vendor-report-edit'}));assert.equal(res.status,200,res.body);assert.deepEqual((await f.rows()).find(row=>row.vendorId==='v2'),before.find(row=>row.vendorId==='v2'));
    const body=await f.body({requestId:'paused-channel-edit',paymentMethod:'bank_transfer'}),rows=await f.rows(),catalog=await f.repository.getCatalog();
    await f.repository.saveCatalog(catalog.channels.map(c=>c.id==='national-cre'?{...c,status:'paused'}:c));f.restart();
    assert.equal((await f.save(body)).status,409);assert.deepEqual(await f.rows(),rows);
});
