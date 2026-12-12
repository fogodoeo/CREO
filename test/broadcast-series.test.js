'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('../tools/national-settlement-fixture.cjs');
const { normalizeChannel } = require('../platform-core');
const { seriesPlan } = require('../public/broadcast-profiles');
const SIGNAL = 'material-rtb-signal';
const NOW = Date.parse('2026-12-12T05:00:00Z');
const box = { x: 68, y: 4, width: 29, height: 16, rightEdge: 97, autoWidth: true, backgroundOpacity: 0 };
const previousState = {
    id: 'state', mode: 'sold', activeItemId: 'old-item', page: 3,
    hostName1: '지난 방송', page1Ticker: '지난 공지', page2Ticker: '지난 자막',
    page3VendorOrder: '이전 업체', page3VendorOrderSecond: '이전 순서', page3Content: 'vendor-order',
    page4GuestNames: '이전 출연자', page4Version: 99, quizWinner: '이전 당첨자', quizOn: true,
    audienceSessionId: 'private-session', selectedBannerIds: ['old-ad'], bannerSelectionConfigured: true,
    page2BiddersFontSize: 26, page2VendorLogoOpacity: 0, page2ParentsOn: false,
    layoutPlacements: { 'p2-info': box }, themeLayoutPlacements: { [SIGNAL]: { 'p2-info': box } },
    page4Placements: { guests: { x: 46, y: 8, width: 84, fontScale: 1.2 } }
};
const prior = (id, theme = SIGNAL, status = 'active') => normalizeChannel({ id, name: id, broadcastTheme: theme, status, theme: { primary: '#334455' } });
const stateOf = (f, id) => f.repository.getRecord(id, 'broadcast', 'state');
async function setup(t, entries = []) {
    const f = await fixture();
    t.after(() => f.close());
    const catalog = await f.repository.getCatalog();
    const saved = await f.repository.saveCatalog([...catalog.channels, ...entries]);
    f.create = (channel, expectedVersion = saved.version) => f.request('POST', '/channels', { channel, expectedVersion });
    f.prepare = () => f.request('POST', '/national-rounds', { action: 'prepare', date: '2026-12-09' });
    return f;
}

test('fresh series choose canonical themes, including RTB launch, without matching unrelated channels', () => {
    const old = [prior('rtb-1201', 'clab-gallery'), prior('rtb', 'pixel'), prior('creyon', 'base')];
    for (const [id, theme] of Object.entries({
        'rtb-1215': SIGNAL, 'rtb-20261215': SIGNAL, 'clab-1210': 'clab-gallery',
        'jjunine-20261201': 'material-graphite-glass', 'national-cre-20261207': 'national-stage'
    })) assert.deepEqual(seriesPlan({ id }, old, NOW), { broadcastTheme: theme, source: null });
    assert.equal(seriesPlan({ id: 'auction-261212', name: 'RTB 열성가락' }, old, NOW).broadcastTheme, SIGNAL);
    assert.equal(seriesPlan({ id: 'auction-261212', name: '일반 경매 × 쭌이네' }, old, NOW), null);
    assert.equal(seriesPlan({ id: 'rtb-preview' }, old, NOW), null);
    assert.equal(seriesPlan({ id: 'clab-1210', broadcastProfile: 'basic-dice' }, old, NOW), null);
    assert.equal(seriesPlan({ id: 'rtb-1215', broadcastTheme: 'base' }, old, NOW).broadcastTheme, 'base');
});

test('same series picks nearest earlier active or archived broadcast, respecting dates and manual choices', () => {
    const target = { id: 'clab-20261217' };
    const list = [prior('clab-20261201'), prior('clab-1210', 'material-clab-throne', 'archived'),
        prior('clab-20261216', 'pixel', 'draft'), prior('clab-20261215', 'pixel', 'paused'),
        prior('jjunine-20261214'), prior('clab-20261224'), prior('clab-20261217')];
    for (const candidates of [list, [...list].reverse()]) {
        assert.equal(seriesPlan(target, candidates, NOW).source.id, 'clab-1210');
        assert.deepEqual(seriesPlan({ ...target, broadcastTheme: 'national-stage' }, candidates, NOW),
            { broadcastTheme: 'national-stage', source: null });
    }
    const newYear = { id: 'clab-0107', createdAt: '2026-12-30T00:00:00Z' };
    assert.equal(seriesPlan(newYear, [prior('clab-20261224')], NOW).source.id, 'clab-20261224');
});

test('new RTB episode freezes visual settings once, preserves edits, never shares on-air data or previous results', async t => {
    const source = prior('rtb-20261215'), id = 'rtb-20261222';
    const f = await setup(t, [source]);
    await f.repository.upsertRecord(source.id, 'broadcast', previousState);
    const create = () => f.create({ id, name: 'RTB', status: 'active', broadcastDefaults: { hostName1: '오늘 진행자' } });
    const requests = await Promise.all([create(), create()]);
    assert.equal(requests.filter(r => r.status === 201).length, 1);
    assert.ok(requests.some(r => [409, 422].includes(r.status)));
    const channel = requests.find(r => r.status === 201).json().channel;
    assert.equal(channel.broadcastTheme, SIGNAL);
    assert.equal(channel.theme.primary, '#334455');
    assert.equal(channel.broadcastDefaults.hostName1, '오늘 진행자');
    const saved = await stateOf(f, id);
    assert.equal(saved.mode, 'standby'); assert.equal(saved.activeItemId, ''); assert.equal(saved.page, 1);
    assert.equal(saved.page2VendorLogoOpacity, 0); assert.equal(saved.page2ParentsOn, false);
    assert.deepEqual(saved.layoutPlacements, previousState.layoutPlacements);
    assert.deepEqual(saved.themeLayoutPlacements, previousState.themeLayoutPlacements);
    assert.deepEqual(saved.page4Placements, previousState.page4Placements);
    assert.doesNotMatch(JSON.stringify(saved), /지난|이전|private-session|old-item|old-ad|page4Version/);
    const edit = await f.request('PUT', '/channels/' + id + '/broadcast-state', {
        layoutThemeId: SIGNAL, layoutPlacements: { 'p2-info': { ...box, rightEdge: 94 } }
    });
    assert.equal(edit.status, 200, edit.body);
    await f.repository.upsertRecord(source.id, 'broadcast', { ...previousState, themeLayoutPlacements: {} });
    f.restart();
    const view = await f.request('GET', '/channels/' + id + '/broadcast?page=2', null, false);
    assert.equal(view.status, 200, view.body);
    assert.equal(view.json().state.themeLayoutPlacements[SIGNAL]['p2-info'].rightEdge, 94);
    assert.equal(view.json().state.hostName1, '오늘 진행자');
    assert.deepEqual(view.json().items, []);
    assert.equal((await stateOf(f, source.id)).activeItemId, 'old-item');
});

test('new episode aborts on stale catalog or transaction failure and retries cleanly', async t => {
    const source = prior('clab-20261210', 'clab-gallery');
    const f = await setup(t, [source]);
    await f.repository.upsertRecord(source.id, 'broadcast', previousState);
    const target = { id: 'clab-20261217', name: '씨랩' };
    const before = await f.repository.getCatalog();
    assert.equal((await f.create(target, before.version - 1)).status, 409);
    const original = f.repository.compareAndSwapRows;
    for (const conflict of [true, false]) {
        f.repository.compareAndSwapRows = async () => { if (conflict) return false; throw Error('isolated failure'); };
        assert.equal((await f.create(target)).status, conflict ? 409 : 500);
        assert.deepEqual(await f.repository.getCatalog(), before);
        assert.equal(await stateOf(f, target.id), null);
    }
    f.repository.compareAndSwapRows = original;
    const created = await f.create({ ...target, broadcastTheme: 'national-stage' });
    assert.equal(created.status, 201, created.body);
    assert.equal(created.json().channel.broadcastTheme, 'national-stage');
    assert.equal(await stateOf(f, target.id), null);
});

test('national prepare uses prior geometry but keeps root copy, refreshed notices and independent target edits', async t => {
    const source = { ...prior('national-cre-20261207', 'material-graphite-glass'), nationalRound: { parentId: 'national-cre', date: '2026-12-07' } };
    const id = 'national-cre-20261209';
    const f = await setup(t, [source, prior('jjunine-20261208')]);
    const layout = { [source.broadcastTheme]: { 'p2-info': box } };
    await f.repository.upsertRecord(source.id, 'broadcast', { ...previousState, themeLayoutPlacements: layout });
    await f.repository.upsertRecord('national-cre', 'broadcast', { id: 'state', page1Ticker: '공통 안내', page2BiddersFontSize: 19 });
    const first = await f.prepare(); assert.equal(first.status, 200, first.body);
    assert.equal((await f.repository.getCatalog()).channels.find(c => c.id === id).broadcastTheme, source.broadcastTheme);
    const saved = await stateOf(f, id);
    assert.deepEqual(saved.themeLayoutPlacements, layout); assert.deepEqual(saved.page4Placements, previousState.page4Placements);
    assert.equal(saved.page2BiddersFontSize, 26); assert.equal(saved.page1Ticker, '공통 안내'); assert.match(saved.noticeDetail, /12월 9일/);
    assert.doesNotMatch(JSON.stringify(saved), /지난|이전|private-session|old-item|old-ad|page4Version/);
    await f.repository.upsertRecord(id, 'broadcast', { ...saved, page2BiddersFontSize: 32 });
    f.restart();
    assert.equal((await f.prepare()).status, 200);
    assert.equal((await stateOf(f, id)).page2BiddersFontSize, 32);
});

test('manual duplicate keeps positions while clearing P4 guests, P3 order, banners and live state', async t => {
    const f = await setup(t);
    await f.repository.upsertRecord('national-cre', 'broadcast', previousState);
    const id = 'copy-manual';
    const copy = await f.request('POST', '/channels/national-cre/duplicate', { channel: { id, name: '복제' }, copyBroadcastContent: false });
    assert.equal(copy.status, 201, copy.body);
    const saved = await stateOf(f, id);
    assert.equal(saved.mode, 'standby'); assert.equal(saved.page, 1); assert.equal(saved.page4Version, 0);
    assert.equal(saved.themeLayoutPlacements[SIGNAL]['p2-info'].rightEdge, 97);
    assert.equal(saved.page4Placements.guests.x, 46);
    assert.equal(saved.page3Content, 'summary'); assert.deepEqual(saved.selectedBannerIds, []);
    assert.doesNotMatch(JSON.stringify(saved), /지난|이전|private-session|old-item|old-ad/);
});
