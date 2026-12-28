'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createFixture } = require('../tools/vendor-portal-preview.cjs');
const { normalizeChannel } = require('../platform-core');
const { createVendorDirectory } = require('../vendor-directory');
const { createVendorEntries } = require('../vendor-entries');
const { isRtb } = require('../rtb-broadcast-date');

const date = '2027-01-08'; // Friday: the administrator may choose any weekday.
const channel = (id, extra = {}) => normalizeChannel({
    id, name: '테스트 ' + id, status: 'active', dataAdapter: 'platform', vendorAccessMode: 'invite-only', ...extra
});
async function fixture(t) {
    const f = await createFixture();
    t.after(() => f.close());
    const repo = f.repository;
    const original = await repo.getCatalog();
    await repo.saveCatalog([...original.channels,
        channel('rtb', { shippingDefaults: {
            enabledCarriers: ['dodosi'], pickupLocations: ['가상 행사장'], dodosiAdditionalFee: 6100,
            deliverySchedule: { enabled: false, pargeOrigin: '가상 출발지', dodosiOrigin: '가상 도도시', pargeDispatchDate: '2027-01-12' }
        } }),
        channel('rtb-preview', { status: 'draft' }), channel('rtb-20270108'), channel('rtb-20261215'),
        channel('rtb-test'), channel('national-cre-20270106', { nationalRound: { parentId: 'national-cre', date: '2027-01-06' } })
    ], original.version);
    for (const vendor of [
        { id: 'active', name: '출품 업체', active: true },
        { id: 'zero', name: '미출품 업체' },
        { id: 'inactive', name: '중지 업체', active: false },
        { id: 'deleted', name: '삭제 업체', deletedAt: '2026-12-01T00:00:00Z' }
    ]) await repo.upsertRecord('rtb', 'vendor', vendor);
    await repo.upsertRecord('rtb', 'setting', { id: 'entry-policy', open: true, revision: 4, morphStandard: 'rtb-v1', fulfillment: 'vendor' });
    const client = f.client();
    const admin = { 'x-creo-admin': f.secret };
    const call = (method, route, body, headers = admin) => f.call(client, method, '/api/platform/' + route, body, headers);
    const review = (id = 'rtb', headers) => call('GET', 'channels/' + id + '/entries', undefined, headers);
    const save = (expectedVersion, value = date, id = 'rtb', headers) =>
        call('PUT', 'channels/' + id + '/rtb-broadcast-date', { date: value, expectedVersion }, headers);
    const version = async () => (await repo.getCatalog()).version;
    const stored = async (id = 'rtb') => (await repo.getCatalog()).channels.find(c => c.id === id);
    return { f, repo, call, review, save, version, stored };
}

test('RTB defaults apply only to trusted RTB channels without opening intake or writing policy rows', async t => {
    const { repo, stored, call, review } = await fixture(t);
    const entries = createVendorEntries(repo);
    const rule = { id: 'entry-policy', revision: 7, open: true, closesAt: '2030-01-10T00:00:00.000Z' };
    await repo.upsertRecord('rtb', 'setting', rule);
    await repo.upsertRecord('rtb-20261215', 'setting', rule);
    for (const id of ['rtb', 'rtb-20261215', 'rtb-preview']) {
        const before = await repo.getRecord(id, 'setting', 'entry-policy');
        const raw = await entries.policy(id);
        assert.equal(raw.morphStandard, undefined);
        const effective = await entries.policy(await stored(id));
        assert.deepEqual(effective, { ...raw, morphStandard: 'rtb-v1' });
        assert.equal(effective.open, id !== 'rtb-preview');
        assert.equal(effective.revision, id === 'rtb-preview' ? 0 : 7);
        assert.deepEqual((await call('GET', 'channels/' + id + '/entry-policy')).json(), effective);
        assert.deepEqual((await review(id)).json().policy, effective);
        assert.deepEqual(await repo.getRecord(id, 'setting', 'entry-policy'), before);
    }
    for (const other of [
        channel('rtb-test'), channel('rtb-1215'), channel('auction-261215', { name: 'RTB' }),
        channel('national-cre'), { id: 'rtb', dataAdapter: 'legacy-cdcup' },
        { id: 'rtb', dataAdapter: 'platform', nationalRound: { parentId: 'national-cre' } }
    ]) assert.equal((await entries.policy(other)).morphStandard, undefined);
    await repo.upsertRecord('rtb-test', 'setting', { ...rule, morphStandard: 'rtb-v1' });
    assert.equal((await entries.policy(channel('rtb-test'))).morphStandard, 'rtb-v1');
    const closed = await call('PUT', 'channels/rtb/entry-policy', { open: false, expectedRevision: 7 });
    assert.equal(closed.status, 200, closed.body);
    assert.equal(closed.json().morphStandard, 'rtb-v1');
    const saved = await repo.getRecord('rtb', 'setting', 'entry-policy');
    assert.equal(saved.open, false);
    assert.equal(saved.closesAt, rule.closesAt);
    assert.equal(saved.morphStandard, undefined);
});

test('implicit RTB standard reaches vendor forms and submission validation; unconfirmed drafts stay intact', async t => {
    const { f, repo, call } = await fixture(t);
    const event = 'rtb-20261215';
    await repo.upsertRecord(event, 'setting', { id: 'entry-policy', open: true, revision: 3 });
    await repo.upsertRecord(event, 'vendor', {
        id: 'demo', name: '가상 업체', active: true, phone: '01000000001',
        bankName: '가상 은행', bankAccount: '00000000', bankHolder: '가상 업체'
    });
    const profile = await createVendorDirectory(repo).enroll(event, 'demo');
    const link = await call('POST', 'channels/' + event + '/vendor-checkout-link', { vendorId: 'demo' });
    assert.equal(link.status, 200, link.body);
    const { code } = link.json();
    const entry = { id: randomUUID(), morph: '이전 자유 입력', sex: 'female', weight: '28', hatchDate: '2026-01-10', photoIds: [] };
    const save = (type, expectedVersion, changes) => call('POST', 'vendor-entries', {
        code, event, type, requestId: randomUUID(), expectedVersion, entry: { ...entry, ...changes }
    }, {});
    const draft = await save('save', 0);
    assert.equal(draft.status, 200, draft.body);
    const rows = () => repo.getRowsByKeys(['vendor_entries_v1::' + profile.id]);
    const before = await rows();
    assert.equal(before.length, 1);
    f.restart();
    const page = await call('GET', 'vendor-entries?' + new URLSearchParams({ code, event }), undefined, {});
    assert.equal(page.status, 200, page.body);
    assert.equal(page.json().state.entryRules.morphStandard, 'rtb-v1');
    assert.equal(page.json().state.entries[0].morph, entry.morph);
    const unchecked = await save('submit', 1);
    assert.equal(unchecked.status, 422);
    assert.match(unchecked.json().error, /모프/);
    assert.deepEqual(await rows(), before);
    const confirmed = await save('submit', 1, {
        morphSelection: { version: 1, combos: ['세이블'], traits: { 아잔틱: 'het100', 초초: '' } }
    });
    assert.equal(confirmed.status, 200, confirmed.body);
    assert.equal(confirmed.json().state.entries[0].submission.morph, '헷100 아잔틱 세이블');
    assert.equal((await repo.getRecord(event, 'setting', 'entry-policy')).morphStandard, undefined);
});

test('RTB panel exclusivity is local to one member in one show and applies to drafts, imports and submissions', async t => {
    const { f, repo, call } = await fixture(t);
    const event='rtb-20270108', policy='channels/'+event+'/entry-policy';
    const directory=createVendorDirectory(repo);
    async function slot(id) {
        await repo.upsertRecord(event,'vendor',{id,name:'예시 '+id,active:true,phone:'0100000000'+(id==='panel'?1:2),
            bankName:'테스트',bankAccount:'00000000',bankHolder:'예시'});
        await directory.enroll(event,id);
        const {code}=(await call('POST','channels/'+event+'/vendor-checkout-link',{vendorId:id})).json();
        assert.ok(code);
        return {
            read:async()=>(await call('GET','vendor-entries?'+new URLSearchParams({code,event}),undefined,{})).json().state,
            send:(type,entry,expectedVersion=0,requestId=randomUUID())=>call('POST','vendor-entries',{code,event,type,requestId,entry,expectedVersion},{})
        };
    }
    const a=await slot('panel'),b=await slot('regular');
    const change=(body,route=policy)=>call('PUT',route,{open:true,expectedRevision:0,...body});
    for(const value of ['panel',['unknown'],['panel','panel'],[null]])
        assert.equal((await change({panelOnlyVendorIds:value})).status,422);
    const root='channels/national-cre/entry-policy',rootPolicy=(await call('GET',root)).json();
    assert.equal((await change({panelOnlyVendorIds:['panel'],expectedRevision:rootPolicy.revision},root)).status,422);
    const put=await change({panelOnlyVendorIds:['panel']});
    assert.equal(put.status,200,put.body);
    assert.deepEqual(put.json().panelOnlyVendorIds,['panel']);
    assert.equal((await change({panelOnlyVendorIds:[]})).status,409);
    await change({open:false,expectedRevision:1});
    const reopened=await change({open:true,expectedRevision:2});
    assert.deepEqual(reopened.json().panelOnlyVendorIds,['panel']);
    f.restart();
    assert.equal((await a.read()).entryRules.panelOnly,true);
    assert.deepEqual((await b.read()).entryRules,{morphStandard:'rtb-v1'});
    assert.equal((await call('GET','channels/rtb-20261215/entry-policy')).json().panelOnlyVendorIds,undefined);
    const entry={id:randomUUID(),morph:'세이블',morphSelection:{version:1,combos:['세이블'],traits:{아잔틱:'',초초:''}},
        sex:'female',weight:'28',hatchDate:'2026-01-10',photoIds:[]};
    for(const type of ['save','submit','import']){
        const blocked=await a.send(type,{...entry,sourceId:randomUUID()});
        assert.equal(blocked.status,403,blocked.body);
        const noSlot=await b.send(type,{...entry,id:randomUUID(),auctionKind:'event',sourceId:randomUUID()});
        assert.equal(noSlot.status,403,noSlot.body);
        assert.match(noSlot.json().error,/패널/);
        assert.match(blocked.json().error,/패널/);
    }
    assert.equal((await a.read()).entries.length,0);
    assert.equal((await b.send('save',{...entry,id:randomUUID()})).status,200);
    const special={...entry,auctionKind:'event'},id=randomUUID();
    const accepted=await a.send('submit',special,0,id);
    assert.equal(accepted.status,200,accepted.body);
    assert.equal(accepted.json().state.entries[0].submission.auctionKind,'event');
    assert.equal((await a.send('submit',special,0,id)).status,200);
    const imported=await a.send('import',{...special,id:randomUUID(),sourceId:randomUUID()});
    assert.equal(imported.status,200,imported.body);
    assert.deepEqual((await a.read()).entries.map(x=>x.auctionKind),['event','event']);
    for(const value of ['regular',['unknown'],['regular','regular'],[null],['panel']])
        assert.equal((await change({panelVendorIds:value,expectedRevision:3})).status,422);
    const assigned=await change({panelVendorIds:['regular'],expectedRevision:3});
    assert.equal(assigned.status,200,assigned.body);
    assert.deepEqual(assigned.json().panelOnlyVendorIds,['panel']);
    const retained=await change({expectedRevision:4});
    assert.deepEqual(retained.json().panelVendorIds,['regular']);
    f.restart();
    assert.deepEqual((await b.read()).entryRules,{morphStandard:'rtb-v1',panelAssigned:true});
    const extra={...special,id:randomUUID()},request=randomUUID();
    assert.equal((await b.send('save',extra,0,request)).status,200);
    assert.equal((await b.send('save',{...entry,id:randomUUID()})).status,200);
    assert.equal((await change({panelVendorIds:[],expectedRevision:5})).status,200);
    assert.equal((await b.send('save',extra,0,request)).json().duplicate,true);
    assert.equal((await b.send('submit',{...extra,auctionKind:'regular'},1)).status,403);
    assert.equal((await b.read()).entryRules.panelAssigned,undefined);
    assert.equal((await a.read()).entryRules.panelOnly,true);
});

test('one channel date covers existing members including vendors without entries; existing links, entries and policy survive restart', async t => {
    const { f, repo, call, review, save, version, stored } = await fixture(t);
    const directory = createVendorDirectory(repo);
    await directory.enroll('rtb', 'active');
    const link = await call('POST', 'channels/rtb/vendor-checkout-link', { vendorId: 'active' });
    assert.equal(link.status, 200, link.body);
    const code = link.json().code;
    const entry = { id: randomUUID(), morph: '릴리화이트', sex: 'female', weight: '28', photoIds: [] };
    const draft = await call('POST', 'vendor-entries', { code, event: 'rtb', requestId: randomUUID(), type: 'save', expectedVersion: 0, entry }, {});
    assert.equal(draft.status, 200, draft.body);
    const before = await stored(), previous = await version(), membership = await directory.read();
    const policy = await repo.getRecord('rtb', 'setting', 'entry-policy');
    const view = await review();
    assert.equal(view.status, 200, view.body);
    assert.deepEqual(view.json().rtbBroadcast, { date: '', version: previous, vendorCount: 2 });
    assert.equal(view.json().groups[0].entries[0].id, entry.id);
    const result = await save(previous);
    assert.equal(result.status, 200, result.body);
    assert.deepEqual(result.json(), { date, version: previous + 1 });
    f.restart();
    const after = await stored();
    assert.deepEqual(after, {
        ...before, updatedAt: after.updatedAt, shippingDefaults: {
            ...before.shippingDefaults, deliverySchedule: { ...before.shippingDefaults.deliverySchedule, auctionDate: date }
        }
    });
    assert.deepEqual(await directory.read(), membership);
    assert.equal(await directory.profileFor('rtb', 'zero'), null);
    assert.deepEqual(await repo.getRecord('rtb', 'setting', 'entry-policy'), policy);
    const next = (await review()).json();
    assert.deepEqual(next.rtbBroadcast, { date, version: previous + 1, vendorCount: 2 });
    assert.deepEqual(next.groups[0].entries, view.json().groups[0].entries);
    const vendor = await call('GET', 'vendor-entries?event=rtb&code=' + code, undefined, {});
    assert.equal(vendor.status, 200, vendor.body);
    const state = vendor.json().state;
    assert.equal(state.events.find(e => e.id === 'rtb').date, date);
    assert.equal(state.entries[0].id, entry.id);
    assert.equal(state.entries[0].broadcastDate, undefined);
    const rounds = (await call('GET', 'operation-rounds')).json().rounds;
    assert.equal(rounds.find(r => r.channelId === 'rtb').date, date);
    assert.equal((await repo.listRecords('rtb', 'item')).length, 0);
    assert.equal((await repo.listRecords('rtb', 'notification')).length, 0);
    assert.equal(f.sms.length, 0);
});

test('unenrolled inactive and deleted vendors cannot join from a link; previously enrolled inactive accounts are read only', async t => {
    const { f, repo, call, review, save, version } = await fixture(t);
    f.advance(99*86400000); // KST Dec 31, the opening date for the Jan 8 intake.
    const directory = createVendorDirectory(repo);
    assert.equal((await save(await version())).status, 200);
    const vendorLink = async vendorId => {
        const result = await call('POST', 'channels/rtb/vendor-checkout-link', { vendorId });
        assert.equal(result.status, 200, result.body);
        return result.json().code;
    };
    const read = code => call('GET', 'vendor-entries?event=rtb&code=' + code, undefined, {});
    const write = code => call('POST', 'vendor-entries', {
        event: 'rtb', code, type: 'save', expectedVersion: 0, requestId: randomUUID(),
        entry: { id: randomUUID(), morph: '릴리화이트', sex: 'female', weight: '28', photoIds: [] }
    }, {});
    for (const id of ['inactive', 'deleted']) {
        const code = await vendorLink(id);
        assert.equal((await read(code)).status, 403);
        assert.equal((await write(code)).status, 403);
        assert.equal(await directory.profileFor('rtb', id), null);
    }
    const code = await vendorLink('zero');
    const open = await read(code);
    assert.equal(open.status, 200, open.body);
    const event = open.json().state.events.find(e => e.id === 'rtb');
    assert.equal(event.date, date);
    assert.equal(event.entriesOpen, true);
    assert.deepEqual(open.json().state.entries, []);
    assert.equal((await write(code)).status, 200);
    const record = await repo.getRecord('rtb', 'vendor', 'zero');
    await repo.upsertRecord('rtb', 'vendor', { ...record, active: false });
    const old = await read(code);
    assert.equal(old.status, 200, old.body);
    assert.equal(old.json().state.events.find(e => e.id === 'rtb').entriesOpen, false);
    assert.equal(old.json().state.entries.length, 1);
    assert.equal((await write(code)).status, 403);
    assert.equal((await review()).json().rtbBroadcast.vendorCount, 1);
});

test('admin-only and exact RTB scope; national entries, unrelated channels and non-platform adapters are unaffected', async t => {
    const { call, review, save, version, stored } = await fixture(t);
    const v = await version();
    const link = await call('POST', 'channels/rtb/organizer-link', {});
    assert.equal(link.status, 200, link.body);
    const organizer = { 'x-creo-organizer': new URL(link.json().url).pathname.split('/').at(-1) };
    for (const headers of [{}, organizer]) {
        assert.equal((await review('rtb', headers)).status, 401);
        assert.equal((await save(v, date, 'rtb', headers)).status, 401);
    }
    for (const id of ['national-cre', 'national-cre-20270106', 'rtb-test']) {
        const other = await review(id);
        assert.equal(other.status, 200, other.body);
        assert.equal('rtbBroadcast' in other.json(), false);
        assert.equal((await save(v, date, id)).status, 404);
    }
    assert.equal(isRtb({ id: 'rtb', dataAdapter: 'legacy-cdcup' }), false);
    assert.equal(isRtb({ id: 'rtb', dataAdapter: 'platform', nationalRound: { parentId: 'national-cre' } }), false);
    assert.equal(await version(), v);
    for (const invalid of ['2027-02-29', '2027-2-9', '2027-01-08T00:00Z', '2027-01-08 ', '', null, [date]]) {
        assert.equal((await save(v, invalid)).status, 422);
    }
    assert.equal((await save(v, date, 'rtb-20270108')).status, 200);
    assert.equal((await save(v + 1, '2027-01-10', 'rtb-preview')).status, 200);
    assert.equal((await stored('rtb-20270108')).shippingDefaults.deliverySchedule.auctionDate, date);
    assert.equal((await stored('rtb-preview')).shippingDefaults.deliverySchedule.auctionDate, '2027-01-10');
    assert.equal((await stored()).shippingDefaults.deliverySchedule.auctionDate, '');
});

test('launch program can be rescheduled by the admin without changing the vendor link or the entry filter', async t => {
    const { call, repo, save, version, review } = await fixture(t);
    const id = 'rtb-20261215';
    await repo.upsertRecord(id, 'vendor', {id:'launch', name:'참여업체', active:true});
    const link = (await call('POST', 'channels/' + id + '/vendor-checkout-link', {vendorId:'launch'})).json();
    const url = 'vendor-entries?event=' + id + '&code=' + link.code;
    assert.equal((await save(await version(), '2026-12-15', id)).status, 200);
    const read = async () => (await call('GET', url, undefined, {})).json().state;
    const before = await read();
    assert.equal(before.events[0].date, '2026-12-15');
    assert.equal((await save(await version(), '2026-12-22', id)).status, 200);
    const after = await read();
    assert.equal(after.events[0].date, '2026-12-22');
    assert.equal(after.ownerId, before.ownerId);
    assert.equal(after.bookingSummary.enabled, false);
    assert.equal((await review(id)).json().rtbBroadcast.vendorCount, 1);
    assert.equal((await call('GET', 'operation-rounds')).json().rounds.find(r=>r.channelId===id).date, '2026-12-22');
});

test('concurrent changes and stale saves never replace the winning date; no-op saves and failed writes do not increment the catalog', async t => {
    const { repo, save, version, stored } = await fixture(t);
    const v = await version();
    assert.equal((await save(undefined)).status, 409);
    assert.equal((await save(String(v))).status, 409);
    const results = await Promise.all([save(v), save(v, '2027-01-09')]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const winner = results.find(r => r.status === 200).json();
    assert.equal(winner.version, v + 1);
    assert.equal((await save(v, '2027-01-03')).status, 409);
    assert.deepEqual((await save(winner.version, winner.date)).json(), winner);
    const original = repo.saveCatalog.bind(repo);
    repo.saveCatalog = async () => { throw Error('isolated write failure'); };
    assert.equal((await save(winner.version, '2027-01-05')).status, 500);
    repo.saveCatalog = original;
    assert.equal(await version(), winner.version);
    assert.equal((await stored()).shippingDefaults.deliverySchedule.auctionDate, winner.date);
    const retry = await save(winner.version, '2027-01-05');
    assert.deepEqual(retry.json(), { date: '2027-01-05', version: v + 2 });
});

test('live, sold, conflicting item dates and explicit dispatch cutoffs block rescheduling while archived rows remain unchanged', async t => {
    const { repo, save, version } = await fixture(t);
    const v = await version();
    const item = { id: 'item1', vendorId: 'active', status: 'waiting' };
    const put = fields => repo.upsertRecord('rtb', 'item', { ...item, ...fields });
    await repo.upsertRecord('rtb', 'broadcast', { id: 'state', mode: 'live' });
    assert.equal((await save(v)).status, 409);
    await repo.upsertRecord('rtb', 'broadcast', { id: 'state', mode: 'standby' });
    for (const fields of [
        { status: 'live' }, { status: 'sold' }, { soldPrice: 5000 },
        { broadcastDate: '2027-01-09' }, { attributes: { broadcastDate: '2027-01-09' } },
        { attributes: { broadcastDate: date, vendor_entry: { broadcastDate: '2027-01-09' } } }
    ]) {
        await put(fields);
        assert.equal((await save(v)).status, 409);
    }
    await put({ status: 'sold', soldPrice: 5000, auctionArchiveId: 'archived', attributes: { broadcastDate: '2026-12-11' } });
    await repo.upsertRecord('rtb', 'item', { ...item, id: 'current', attributes: { broadcastDate: date } });
    const before = await repo.listRecords('rtb', 'item');
    assert.equal((await save(v)).status, 200);
    assert.deepEqual(await repo.listRecords('rtb', 'item'), before);
    await repo.upsertRecord('rtb', 'item', { ...item, id: 'current' });
    for (const conflict of ['2027-01-12', '2027-01-13']) assert.equal((await save(v + 1, conflict)).status, 409);
    const catalog = await repo.getCatalog();
    const current = catalog.channels.find(c => c.id === 'rtb');
    current.shippingDefaults.deliverySchedule.dodosiDispatchDate = '2027-01-10';
    await repo.saveCatalog(catalog.channels, catalog.version);
    assert.equal((await save(await version(), '2027-01-10')).status, 409);
    for (const status of ['archived', 'paused']) {
        current.status = status;
        await repo.saveCatalog(catalog.channels, await version());
        assert.equal((await save(await version(), '2027-01-06')).status, 409);
    }
});
