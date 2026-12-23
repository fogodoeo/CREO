'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {normalizeChannel}=require('../platform-core');
const Rules=require('../public/checkout-rules');
const digest='d'.repeat(64);

test('web quiz drafts retain private answers and leave the first auction lot available',async()=>{
    const editor=require('../public/workspace-item-draft');
    const items=[{lotNumber:101,attributes:{quizSlot:true}}];
    assert.equal(require('../auction-rounds').nextLot(items),1);
    const ctx={items,channel:{}};
    const v=editor.initial(null,ctx);
    assert.equal(v.lotNumber,'1');
    Object.assign(v,{name:'Q01',quizDelivery:'free',prizeMode:'quiz',quizQuestion:'고르세요 ① 가 ② 나 ③ 다',quizAnswer:'2'});
    const record=await editor.prepareQuiz(editor.payload(null,v,ctx),v);
    const config=editor.prizeConfig(record);
    assert.equal(config.answer,undefined);
    assert.equal(config.answer_digest,require('node:crypto').createHmac('sha256',config.answer_salt).update('2').digest('hex'));
    const reopened=editor.initial(record,ctx);
    assert.equal(reopened.quizQuestion,v.quizQuestion);
    assert.equal(reopened.quizAnswer,'');
    assert.equal(editor.prizeConfig(await editor.prepareQuiz(record,reopened)).answer_digest,config.answer_digest);
});

async function setup(t,delivery) {
    const f=await createFixture({apiOptions:{bandMembership:{async resolveMemberIdentity(o) {
        assert.equal(o.requireMemberKey,true);
        return o.bandMemberKey==='member-2'?{phone:'01000000009'}:null;
    }}}});
    t.after(()=>f.close());
    const id='national-cre';
    const c=f.client();
    f.request=(method,path,body)=>f.call(c,method,'/api/platform/channels/'+id+path,body,{'x-creo-admin':f.secret});
    f.provider.readiness=()=>({ready:true,missing:[]});
    await f.repository.saveCatalog([normalizeChannel({id,name:'가상채널',status:'active',dataAdapter:'platform',
        shippingDefaults:{pickupLocations:['직수령'],enabledCarriers:['dodosi']}})]);
    await f.repository.upsertRows([{key:'shipping_rate_dodosi',value:JSON.stringify({items:[{route:'부산',region:'부산',shop:'테스트샵',price:16000}]})}]);
    await f.repository.upsertRecord(id,'vendor',{id:'seller',name:'가상업체',phone:'01000000001',active:true,paymentMethods:['bank_transfer']});
    const checklist='sale_mode:quiz|sale_config_b64:'+Buffer.from(JSON.stringify({
        question:'사육장의 높이는?',prizeDelivery:delivery,answer_digest:digest
    })).toString('base64url');
    await f.repository.upsertRecord(id,'item',{id:'gift',lotNumber:1,name:'사육장',vendorId:'seller',status:'waiting',attributes:{checklist}});
    const opened=await f.request('PUT','/auction-transition',{itemId:'gift',mode:'live',status:'live'});
    assert.equal(opened.status,200,opened.body);
    const item=opened.json().item;
    const runId=item.attributes.quizRunId;
    assert.ok(runId);
    f.claim=(memberKey,extra={})=>f.request('PUT','/auction-transition',{itemId:'gift',
        expectedUpdatedAt:item.updatedAt,quizClaim:{runId,name:'테스트/01000000004',memberKey,answerDigest:digest,...extra}});
    f.publicPage=()=>f.call(c,'GET','/api/platform/channels/'+id+'/broadcast?page=2',null);
    f.buyer=(code,body)=>f.call(c,body?'POST':'GET','/api/platform/buyer-shipping'+(body?'':'?code='+code),body?{...body,code}:null);
    f.notices=()=>f.repository.listRecords(id,'notification');
    return f;
}

for(const delivery of ['free','winner']) test('prize quiz '+delivery+' eligibility, single claim, private P2, real checkout flow in SQLite',async t=>{
    const f=await setup(t,delivery);
    const show=await f.publicPage();
    assert.equal(show.status,200,show.body);
    assert.equal(show.json().prizeQuiz?.question,'사육장의 높이는?');
    assert.doesNotMatch(show.body,/sale_config_b64|answer_digest|dddddddddddddd|member-2/);
    assert.equal((await f.claim('member-2',{answerDigest:'b'.repeat(64)})).status,409);
    assert.equal((await f.claim('member-2',{runId:'old'})).status,409);
    assert.equal((await f.claim('member-1')).json().quizSkipped,true);
    assert.equal((await f.notices()).length,0);
    const replies=await Promise.all([f.claim('member-2'),f.claim('member-2')]);
    assert.deepEqual(replies.map(r=>r.status).sort(),[200,409],replies.map(r=>r.body.slice(0,200)).join(' '));
    const reserved=replies.find(r=>r.status===200).json().item;
    assert.equal(reserved.status,'live');
    assert.equal((await f.notices()).length,0);
    assert.equal((await f.publicPage()).json().prizeQuiz.reserved,'테스트');
    const confirm=memberKey=>f.request('PUT','/auction-transition',{itemId:'gift',status:'sold',mode:'sold',
        expectedUpdatedAt:reserved.updatedAt,quizConfirm:{runId:reserved.attributes.quizRunId,memberKey}});
    assert.equal((await confirm('other')).status,409);
    f.restart();
    const yes=await confirm('member-2');
    assert.equal(yes.status,200,yes.body);
    assert.equal((await confirm('member-2')).status,409);
    const sold=yes.json().item;
    assert.equal(sold.winnerPhone,'01000000009');
    assert.equal(sold.soldPrice,0);
    const notices=await f.notices();
    assert.equal(notices.length,1);
    assert.equal(notices[0].status,'queued');
    assert.equal(notices[0].recipientPhone,sold.winnerPhone);
    const code=notices[0].variables['#{접속코드}'];
    assert.ok(code);
    f.restart();
    const end=await f.publicPage();
    assert.equal(end.json().prizeQuiz.status,'closed');
    assert.doesNotMatch(end.body,/0100000000|member-2|sale_config_b64/);
    const before=await f.buyer(code);
    assert.equal(before.status,200,before.body);
    assert.equal(before.json().items[0].quizDelivery,delivery);
    assert.equal(before.json().prizeOnly,true);
    assert.equal((await f.buyer(code,{requestId:'bad-carrier',destinationId:'dodosi'})).status,422);
    const body={requestId:'quiz-checkout',prizeAddress:{itemId:'gift',run:before.json().prizes[0].run,
        name:'가상수령인',phone:'01000000004',postcode:'12345',road:'모의시 테스트로 1',detail:'301호'}};
    assert.equal((await f.buyer(code,{...body,prizeAddress:{...body.prizeAddress,postcode:''}})).status,422);
    assert.equal((await f.buyer(code,{...body,prizeAddress:{...body.prizeAddress,itemId:'other'}})).status,409);
    const saved=await f.buyer(code,body);
    assert.equal(saved.status,200,saved.body);
    const data=(await f.buyer(code)).json();
    assert.equal(data.totals.totalAmount,0);
    assert.ok(data.prizes[0].submittedAt);
    assert.equal((await f.buyer(code,body)).json().duplicate,true);
    assert.equal((await f.buyer(code,{...body,requestId:'not-overwrite'})).status,409);
    const records=await f.repository.listRecords('national-cre','shipment');
    assert.equal(records.length,1);
    assert.equal(records[0].recipientName,'가상수령인');
    assert.equal(records[0].address,'[12345] 모의시 테스트로 1 301호');
    assert.equal(records[0].carrier,'택배');
    assert.match(records[0].note,delivery==='free'?/주최 측/:/착불/);
    assert.doesNotMatch((await f.publicPage()).body,/테스트로|301호|가상수령인/);
    await f.repository.upsertRecord('national-cre','item',{id:'normal',name:'A01',lotNumber:2,status:'sold',soldPrice:100000,vendorId:'seller',winnerPhone:sold.winnerPhone,winnerName:'테스트'});
    const mixed=(await f.buyer(code)).json();
    assert.equal(mixed.prizeOnly,false);
    assert.deepEqual(mixed.items.map(i=>i.id),['normal']);
    assert.ok(mixed.prizes[0].submittedAt);
    const normal=await f.buyer(code,{requestId:'real-checkout',destinationId:'dodosi',pargeRegion:'부산',pargeShop:'부산 - 테스트샵',payments:[{vendorKey:'seller',method:'bank_transfer'}]});
    assert.equal(normal.status,200,normal.body);
    assert.equal(normal.json().totals.totalAmount,116000);
    assert.equal((await f.repository.getRecord('national-cre','shipment',records[0].id)).address,records[0].address);
});

test('free prize does not consume the base fee or add a surcharge to ordinary sales',()=>{
    const q=Rules.allocateShipping([{id:'a',lotNumber:1,quizDelivery:'free'},{id:'b',lotNumber:2},{id:'c',lotNumber:3,quizDelivery:'winner'}],
        {destinationType:'dodosi',pargeRegion:'부산',pargeShop:'샵'},{},[{region:'부산',shops:[{name:'샵',baseCost:16000}]}]);
    assert.deepEqual([...q.allocations.values()],[0,16000,7000]);
});
