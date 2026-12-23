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

test('renamed panels stay separate from a regular lot for the same vendor in preview and live projections', () => {
    const regular = {id:'lot-a', name:'A37', vendorName:'가람', channelId:id, status:'sold', soldPrice:320000};
    const panel = {...regular, id:'lot-e', name:'초청 패널', soldPrice:990000, attributes:{auctionKind:'event'}};
    const items = [regular, panel, {...panel, id:regular.id, channelId:'elsewhere'}];
    const bid = {id:panel.id, channelId:id, vendorName:regular.vendorName, soldPrice:870000};
    const settled = {amount:[{name:regular.vendorName,total:320000}]};
    assert.deepEqual(projectedVendors(items,id,null),settled);
    assert.deepEqual(projectedVendors(items,id,bid),settled);
    assert.deepEqual(projectedVendors([regular,{...panel,attributes:{},auctionKind:'event'}],id,bid),settled);
    assert.deepEqual(projectedVendors(items,id,{...bid,id:regular.id}),
        {amount:[{name:regular.vendorName,total:870000,provisional:true}]});
});

test('gala P2 excludes live and sold panels from vendor standings but keeps their airtime and progress', async t => {
    const f = await createFixture();
    t.after(f.close);
    await f.repository.saveCatalog([normalizeChannel({
        id, name:id, status:'active', dataAdapter:'platform', broadcastTheme:theme,
        nationalRound:{parentId:'national-cre', date:'2026-12-23'}
    })]);
    const regular = {id:'entry-d3cdff44-c121-49ae-88db-25b9f123e12a', name:'A37', lotNumber:37,
        vendorId:'shared', vendorName:'가람', status:'sold', soldPrice:210000};
    const panels = [
        {id:'entry-8200babb-59de-4cc0-8ea2-16b930f8eecd', name:'E01', lotNumber:48,
            vendorId:'guest', vendorName:'나무', attributes:{auctionKind:'event', displayNumber:'E01'}},
        {id:'entry-40100777-d541-4641-bf28-4cb660fb8f0e', name:'E02', lotNumber:49,
            vendorId:regular.vendorId, vendorName:regular.vendorName}
    ];
    const save = item => f.repository.upsertRecord(id, 'item', item);
    await save(regular);
    for (const panel of panels) await save({...panel, status:'waiting'});
    for (const [index, panel] of panels.entries()) {
        for (const mode of ['live', 'sold']) {
            await save({...panel, status:mode, soldPrice:mode === 'sold' ? 760000 : 0,
                bidLog:[{name:'입찰자', amount_won:760000}]});
            await f.repository.upsertRecord(id, 'broadcast', {id:'state', mode, activeItemId:panel.id});
            const reply = await f.call(f.client(), 'GET', '/api/platform/channels/'+id+'/broadcast?page=2');
            assert.equal(reply.status, 200, reply.body);
            const data = reply.json();
            assert.deepEqual(data.items.map(item => item.id), [panel.id]);
            assert.equal(data.itemProgress.total, 3);
            assert.equal(data.itemProgress.completed, 1 + index + Number(mode === 'sold'));
            assert.deepEqual(data.vendorLeaders, {amount:[{name:regular.vendorName, total:regular.soldPrice}]},
                panel.name + ' ' + mode);
        }
    }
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
