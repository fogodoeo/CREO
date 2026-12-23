'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {createFixture} = require('../tools/vendor-portal-preview.cjs');
const {normalizeChannel} = require('../platform-core');
const {GRAND} = require('../national-special');
const {seriesPlan} = require('../public/broadcast-profiles');
const id = 'national-cre-20261223';
const theme = 'material-grand-palace';

async function round(t) {
    const f = await createFixture();
    t.after(f.close);
    const channel = (id, date) => normalizeChannel({
        id, name: id, status: 'active', dataAdapter: 'platform',
        nationalRound: {parentId: GRAND.familyId, date}
    });
    await f.repository.saveCatalog([channel(id, GRAND.date), channel('national-cre-20261209', '2026-12-09')]);
    f.read = async (page, target = id) => {
        const reply = await f.call(f.client(), 'GET', '/api/platform/channels/' + target + '/broadcast?page=' + page);
        assert.equal(reply.status, 200, reply.body);
        return reply.json();
    };
    f.lot = (lotNumber, status, extra = {}, target = id) => f.repository.upsertRecord(target, 'item', {
        id: 'lot' + lotNumber, name: '가상 개체 ' + lotNumber, lotNumber, status, ...extra
    });
    return f;
}

test('the draw counts the entire scoped lineup before page filtering, even if 34 of 50 is drawn first', async t => {
    const f = await round(t);
    for (let n = 50; n > 0; --n) await f.lot(n, n === 34 ? 'live' : 'waiting');
    await f.lot(51, 'waiting', {participationHold: true});
    await f.lot(52, 'sold', {auctionArchiveId: 'closed'});
    await f.lot(53, 'waiting', {attributes: {broadcastDate: '2026-12-09'}});
    await f.lot(54, 'waiting', {attributes: {roundTargetChannelId: 'other'}});
    await f.repository.upsertRecord(id, 'broadcast', {id: 'state', activeItemId: 'lot34', mode: 'live'});
    const pages = await Promise.all([1, 2, 3].map(page => f.read(page)));
    assert.deepEqual(pages.map(data => data.items.length), [0, 1, 1]);
    for (const data of pages) {
        assert.deepEqual(data.itemProgress, {mode: 'remaining', current: 34, total: 50, completed: 0, remaining: 50});
    }
    await f.lot(34, 'sold', {soldPrice: 30000});
    await f.lot(34, 'sold', {soldPrice: 30000});
    await f.lot(3, 'passed');
    await f.lot(2, 'live');
    await f.repository.upsertRecord(id, 'broadcast', {id: 'state', activeItemId: 'lot2', mode: 'live'});
    f.restart();
    assert.deepEqual((await f.read(2)).itemProgress, {mode: 'remaining', current: 2, total: 50, completed: 2, remaining: 48});
    await f.lot(1, 'waiting', {}, 'national-cre-20261209');
    await f.lot(2, 'live', {}, 'national-cre-20261209');
    assert.deepEqual((await f.read(2, 'national-cre-20261209')).itemProgress, {current: 2, total: 2, completed: 0, remaining: 2});
});

test('gala P1 and P2 count specimens and both panels, while all quiz slots remain playable', async t => {
    const f = await round(t);
    for (let n = 1; n <= 48; ++n) await f.lot(n, 'waiting', {
        attributes: {auctionKind: n > 46 ? 'event' : 'normal'}
    });
    for (let n = 101; n <= 110; ++n) await f.lot(n, n === 101 ? 'live' : 'waiting', {
        attributes: n % 2 ? {quizSlot: true} : {checklist: 'gender:U|sale_mode:quiz|size:'}
    });
    await f.repository.upsertRecord(id, 'broadcast', {id: 'state', activeItemId: 'lot101', mode: 'live'});
    const before = await f.read(2);
    assert.deepEqual(before.items.map(i => i.id), ['lot101']);
    assert.equal(before.itemProgress.total, 48);
    assert.equal(before.itemProgress.completed, 0);
    assert.deepEqual((await f.read(1)).itemProgress, before.itemProgress);
    assert.equal((await f.read(3)).itemProgress.total, 58);
    await f.lot(101, 'sold', {attributes: {quizSlot: true}});
    await f.lot(102, 'passed', {attributes: {checklist: 'sale_mode:quiz'}});
    await f.lot(1, 'live', {soldPrice: 120000});
    await f.lot(2, 'passed');
    await f.lot(47, 'sold', {attributes: {auctionKind: 'event'}});
    await f.repository.upsertRecord(id, 'broadcast', {id: 'state', activeItemId: 'lot1', mode: 'live'});
    f.restart();
    assert.deepEqual((await f.read(2)).itemProgress, {mode: 'remaining', current: 1, total: 48, completed: 2, remaining: 46});
    assert.deepEqual((await f.read(1)).itemProgress, (await f.read(2)).itemProgress);
    await f.lot(2, 'waiting');
    assert.equal((await f.read(2)).itemProgress.completed, 1);
    assert.equal((await f.read(1)).itemProgress.completed, 1);
});

test('a reopened lot counts again even with an old price, and a finished draw reaches zero', async t => {
    const f = await round(t);
    assert.equal((await f.read(1)).itemProgress.remaining, 0);
    await f.lot(1, 'sold', {soldPrice: 110000});
    await f.lot(2, 'passed');
    const remaining = async () => (await f.read(1)).itemProgress.remaining;
    assert.equal(await remaining(), 0);
    await f.lot(1, 'waiting', {soldPrice: 110000});
    assert.equal(await remaining(), 1);
    await f.lot(1, 'live', {soldPrice: 110000});
    assert.equal(await remaining(), 1);
    await f.lot(2, 'waiting');
    assert.equal(await remaining(), 2);
    await f.lot(1, 'passed');
    await f.lot(2, 'sold', {soldPrice: 90000});
    assert.equal(await remaining(), 0);
});

test('January regional broadcasts inherit the previous regular show, never the December gala', () => {
    const now = Date.parse('2026-12-23T12:00:00Z');
    const next = {id: 'national-cre-20270104', nationalRound: {parentId: GRAND.familyId, date: '2027-01-04'}};
    const prior = {id: 'national-cre-20261209', status: 'archived', broadcastTheme: 'national-stage'};
    for (const status of ['active', 'archived']) {
        const gala = {id, status, nationalRound: {parentId: GRAND.familyId, date: GRAND.date}, broadcastTheme: theme};
        for (const list of [[gala, prior], [prior, gala]]) {
            assert.deepEqual(seriesPlan(next, list, now), {broadcastTheme: 'national-stage', source: prior});
        }
        assert.deepEqual(seriesPlan(next, [gala], now), {broadcastTheme: 'national-stage', source: null});
    }
});

test('P1 and P2 counters show remaining / total; progress bars track resolved lots only', () => {
    const renderers = [
        require('../public/broadcast-mobile-renderer'),
        require('../public/broadcast-native-renderer'),
        require('../public/broadcast-signature-renderer'),
        require('../public/broadcast-throne')
    ];
    const html = fs.readFileSync(require.resolve('../public/auction-live.html'), 'utf8');
    const legacy = vm.createContext({CreoBroadcastNative: require('../public/broadcast-native-renderer')});
    for (const name of ['pageOneProgress', 'pageTwoProgress']) {
        const start = html.indexOf('function ' + name + '(');
        vm.runInContext(html.slice(start, html.indexOf('\nfunction ', start + 1)), legacy);
    }
    for (const page of [1, 2]) {
        for (const completed of [0, 2, 50]) {
            const progress = {mode: 'remaining', current: 34, total: 50, completed, remaining: 50 - completed};
            const markup = renderers.map(r => r.render({page, progress, material: 'rtb-signal', channel: {id}, state: {}}));
            markup.push(page === 1 ? legacy.pageOneProgress(progress) : legacy.pageTwoProgress({}, progress));
            for (const content of markup) {
                const text = content.replace(/<[^>]+>|\s/g, '');
                assert.ok(text.includes('남음' + (50 - completed) + '/50'), text);
                assert.doesNotMatch(text, /34\/50/);
                if (page === 1 || content.includes('<progress')) {
                    assert.match(content, new RegExp('<progress[^>]*value="' + completed + '"'));
                }
            }
        }
    }
});
