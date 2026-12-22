'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFixture } = require('../tools/vendor-portal-preview.cjs');
const { normalizeChannel } = require('../platform-core');
const { projectedVendors } = require('../public/broadcast-summary');

const id = 'national-cre-20261223';
const theme = 'material-grand-palace';

test('gala standings are bounded, stable on ties, and isolated by item and channel', () => {
    const sold = (id, vendorName, soldPrice) => ({id, channelId:'demo', vendorName, status:'sold', soldPrice});
    const lots = [
        sold('A01','나무',300000), sold('A02','가람',300000), sold('A03','두리',200000),
        sold('A04','라온',100000), sold('A04','라온',100000),
        {...sold('A05','마루',700000),updatedAt:'2026-12-23T13:01:00Z'},
        {...sold('A05','마루',700000),status:'passed',updatedAt:'2026-12-23T13:02:00Z'},
        {...sold('A06','다른 회차',800000),channelId:'another'}
    ];
    const before = JSON.stringify(lots);
    const settled = {amount:[{name:'가람',total:300000},{name:'나무',total:300000},{name:'두리',total:200000}]};
    assert.deepEqual(projectedVendors(lots,'demo',null),settled);
    assert.deepEqual(projectedVendors([...lots].reverse(),'demo',{...lots[0],channelId:'elsewhere'}),settled);
    assert.deepEqual(projectedVendors(lots,'demo',{...lots[0],soldPrice:0}),settled);
    assert.deepEqual(projectedVendors(lots,'demo',{...lots[0],soldPrice:440000}).amount[0],
        {name:'나무',total:440000,provisional:true});
    assert.equal(JSON.stringify(lots),before);
});

test('only gala P2 projects one highest bid into the current vendor total across sale, pass and reopen', async t => {
    const f = await createFixture();
    t.after(f.close);
    const channels = [[id,theme], ['rtb-20261215','material-rtb-signal'], ['national-cre','national-stage']];
    await f.repository.saveCatalog(channels.map(([id,broadcastTheme]) =>
        normalizeChannel({id,name:id,status:'active',dataAdapter:'platform',broadcastTheme})));
    const read = async (page=2,channel=id) => {
        const reply = await f.call(f.client(),'GET','/api/platform/channels/'+channel+'/broadcast?page='+page);
        assert.equal(reply.status,200,reply.body);
        return reply.json();
    };
    const lot = (key,extra) => f.repository.upsertRecord(id,'item',{id:key,name:key,status:'sold',...extra});
    const mode = (mode,activeItemId='A34') => f.repository.upsertRecord(id,'broadcast',{id:'state',mode,activeItemId});
    await f.repository.upsertRecord(id,'vendor',{id:'vendor-private',name:'다온',phone:'01012345678',bankAccount:'private-account'});
    await lot('A01',{vendorId:'vendor-private',vendorName:'구 업체명',soldPrice:200000,winnerName:'비공개 낙찰자'});
    await lot('A02',{vendorName:'가람',soldPrice:510000});
    await lot('A03',{vendorName:'나무',soldPrice:430000});
    await lot('A04',{vendorName:'마루',soldPrice:330000});
    await lot('A05',{vendorName:'보류',soldPrice:990000,participationHold:true});
    await lot('A06',{vendorName:'지난 회차',soldPrice:990000,auctionArchiveId:'closed'});
    const settled = [{name:'가람',total:510000},{name:'나무',total:430000},{name:'마루',total:330000}];
    const high = {name:'입찰자',bidder_key:'private-key',amount_won:390000,amount:1};
    const update = (extra={}) => lot('A34',{vendorId:'vendor-private',vendorName:'옛 이름',status:'live',
        bidLog:[high,high,{name:'다른 입찰자',amount:24}],...extra});
    await mode('live');
    await update();
    const before = JSON.stringify(await f.repository.listRecords(id,'item'));
    const [first,duplicate,one,three] = await Promise.all([read(),read(),read(1),read(3)]);
    assert.equal(first.buyerLeaders,undefined);
    assert.equal(one.vendorLeaders,undefined);
    assert.equal(three.vendorLeaders,undefined);
    assert.deepEqual(first.items.map(r=>r.id),['A34']);
    assert.deepEqual(first.vendorLeaders,{amount:[{name:'다온',total:590000,provisional:true},...settled.slice(0,2)]});
    assert.deepEqual(duplicate.vendorLeaders,first.vendorLeaders);
    assert.equal(JSON.stringify(await f.repository.listRecords(id,'item')),before);
    f.restart();
    assert.deepEqual((await read()).vendorLeaders,first.vendorLeaders);
    const top = async () => (await read()).vendorLeaders.amount;
    await update({bidLog:[{amount:60,name:'다른 입찰자'}]});
    assert.deepEqual((await top())[0],{name:'다온',total:800000,provisional:true});
    await update({status:'sold',soldPrice:450000});
    assert.deepEqual((await top())[0],{name:'다온',total:650000});
    await mode('sold');
    assert.deepEqual((await top())[0],{name:'다온',total:650000});
    await mode('live');
    await update({status:'passed',soldPrice:450000});
    assert.deepEqual(await top(),settled);
    await update({soldPrice:450000,bidLog:[]});
    assert.deepEqual(await top(),settled);
    await update({soldPrice:450000});
    assert.deepEqual((await read()).vendorLeaders,first.vendorLeaders);
    for (const type of ['quiz','buy_now']) {
        await update({attributes:{checklist:'sale_mode:'+type}});
        assert.deepEqual(await top(),settled);
    }
    await update();
    await mode('live','A02');
    assert.deepEqual(await top(),settled);
    await mode('standby');
    assert.deepEqual(await top(),settled);
    const rtb = await read(2,'rtb-20261215');
    assert.equal(rtb.vendorLeaders,undefined);
    assert.deepEqual(rtb.buyerLeaders,{amount:[]});
    assert.equal((await read(2,'national-cre')).vendorLeaders,undefined);
});
