'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Runtime = require('../public/channel-runtime');
const Adapters = require('../public/channel-adapters');
const Profiles = require('../public/broadcast-profiles');
const BroadcastBridge = require('../public/channel-broadcast-bridge');

function channel(id, overrides = {}) {
    return {
        id,
        name: id.toUpperCase(),
        dataAdapter: 'platform',
        broadcastProfile: 'standard',
        features: { auction: true, shipping: true, broadcast: true },
        terminology: {},
        theme: {},
        ...overrides
    };
}

test('one route registry preserves the selected channel on every shared page', () => {
    const routes = Runtime.channelRoutes('summer-cup');
    for (const [name, href] of Object.entries(routes)) {
        if (name === 'live') continue;
        const parameter = name === 'preview' ? 'event=summer-cup' : 'channel=summer-cup';
        assert.match(href, new RegExp(parameter));
    }
    assert.match(routes.preview, /preview=1/);
    assert.equal(routes.live, '/broadcast-router.html?page=1&live=1');
    assert.doesNotMatch(routes.live, /(?:event|channel)=/);
    assert.equal(Runtime.preserveChannel('/shipping.html?mode=all', 'winter-cup'), '/shipping.html?mode=all&channel=winter-cup');
    assert.equal(routes.captures, '/capture-gallery.html?channel=summer-cup');
    assert.equal(routes.print, '/print.html?channel=summer-cup');
});

test('channel runtime follows the active pointer only when no channel was explicitly requested', async () => {
    const catalog = { version: 3, channels: [channel('alpha'), channel('beta')] };
    const calls = [];
    const client = { api: async path => { calls.push(path); return path === 'active-channel' ? { channelId: 'beta' } : catalog; } };
    const runtime = Runtime.create({ client, catalog, location: { search: '', href: 'https://creo.test/' } });
    await runtime.load();
    assert.equal(runtime.channel.id, 'beta');
    assert.deepEqual(calls, ['active-channel']);

    const explicit = Runtime.create({ client, catalog, location: { search: '?channel=missing', href: 'https://creo.test/?channel=missing' } });
    await assert.rejects(explicit.load(), /선택한 채널을 찾을 수 없습니다/);
    assert.equal(explicit.channel, null);
    assert.deepEqual(calls, ['active-channel']);
    assert.equal(Runtime.selectChannel(catalog, 'missing'), null);
});

test('operator pages can require an explicit channel and never fall through to the live channel', async () => {
    const catalog = { version: 3, channels: [channel('alpha'), channel('beta')] };
    const calls = [];
    const client = { api: async path => { calls.push(path); return { channelId: 'beta' }; } };
    const runtime = Runtime.create({
        client,
        catalog,
        location: { search: '', href: 'https://creo.test/print.html' },
        allowActiveFallback: false
    });
    await assert.rejects(runtime.load(), /채널 주소가 없습니다/);
    assert.deepEqual(calls, []);
});

test('1P and 2P use one contract while 3P is selected by broadcast profile', () => {
    const standard = channel('standard-cup');
    const tournament = channel('team-cup', { broadcastProfile: 'cdcup-tournament' });
    const academy = channel('academy-cup', { broadcastProfile: 'crewart-academy' });

    assert.strictEqual(Profiles.pageContract(standard, 1), Profiles.pageContract(tournament, 1));
    assert.strictEqual(Profiles.pageContract(tournament, 2), Profiles.pageContract(academy, 2));
    assert.deepEqual(Profiles.pageContract(standard, 2).slots, ['item', 'vendorTag', 'vendorLogo', 'liveBidders', 'photo', 'parentPhotos', 'price', 'sold', 'ticker', 'banner']);
    assert.equal(Profiles.pageContract(standard, 3).id, 'scoreboard');
    assert.equal(Profiles.pageContract(tournament, 3).id, 'tournament');
    assert.equal(Profiles.pageContract(academy, 3).id, 'academy');
    for (const page of [1, 2, 3]) {
        assert.match(Profiles.studioFrame(standard, `layout-${page}`), new RegExp(`^platform-layout-editor\\.html\\?channel=standard-cup&page=${page}&embedded=1$`));
        assert.match(Profiles.broadcastTarget(standard, page), new RegExp(`^auction-live\\.html\\?channel=standard-cup&page=${page}$`));
    }
});

test('every platform profile inherits the same P1 and P2 renderer and editor', () => {
    assert.deepEqual(Profiles.SHARED_PLATFORM_RENDERER, {
        editor: 'platform-layout-editor.html',
        live: 'auction-live.html'
    });
    for (const profile of Profiles.ids()) {
        const configured = channel(`future-${profile}`, { broadcastProfile: profile });
        for (const page of [1, 2]) {
            assert.equal(
                Profiles.studioFrame(configured, `layout-${page}`),
                `platform-layout-editor.html?channel=future-${profile}&page=${page}&embedded=1`
            );
            assert.equal(
                Profiles.broadcastTarget(configured, page),
                `auction-live.html?channel=future-${profile}&page=${page}`
            );
            assert.strictEqual(Profiles.pageContract(configured, page), Profiles.SHARED_PAGE_CONTRACTS[page]);
        }
    }
});

test('BASIC uses the platform renderer with a dedicated dice team page', () => {
    const basic = channel('basic', { broadcastProfile: 'basic-dice' });
    const profile = Profiles.resolve(basic);
    assert.equal(profile.engine, 'platform');
    assert.notEqual(profile.settings.diceAssets, true);
    assert.equal(Profiles.pageContract(basic, 3).id, 'dice-teams');
    assert.deepEqual(Profiles.pageContract(basic, 3).slots, ['teamContribution', 'dice']);
    assert.equal(Profiles.defaultState(basic).page3On, true);
    assert.equal(Profiles.defaultState(basic).scoreboardId, 'team-contribution');
    assert.match(Profiles.broadcastTarget(basic, 3), /^auction-live\.html\?channel=basic&page=3$/);
});

test('shared settings keep channel content overrides separate from profile structure', () => {
    const academy = channel('academy-copy', {
        broadcastProfile: 'crewart-academy',
        broadcastDefaults: { notice: 'Academy live', page1Ticker: 'RGBY', page3Title: 'House cup' }
    });
    const contract = Profiles.settingsContract(academy);
    assert.deepEqual(contract.shared.pages, ['1', '2', '3']);
    assert.ok(contract.shared.sections.some(section => section.id === 'page1'));
    assert.ok(contract.shared.sections.some(section => section.id === 'page3'));
    assert.equal(contract.page3.id, 'academy');
    const state = Profiles.defaultState(academy);
    assert.equal(state.notice, 'Academy live');
    assert.equal(state.page1Ticker, 'RGBY');
    assert.equal(state.page3Title, 'House cup');
});

test('CDCUP compatibility is tied to its adapter, not copied channel ids', () => {
    const liveCdcup = channel('cdcup', { dataAdapter: 'legacy-cdcup', broadcastProfile: 'cdcup-tournament' });
    const copiedCdcup = channel('summer-team', { dataAdapter: 'platform', broadcastProfile: 'cdcup-tournament' });

    assert.match(Profiles.studioFrame(liveCdcup, 'layout-1'), /^platform-layout-editor\.html\?/);
    assert.match(Profiles.broadcastTarget(liveCdcup, 2), /^auction-live\.html\?/);
    assert.match(Profiles.studioFrame(liveCdcup, 'layout-3'), /^preview\.html\?/);
    assert.match(Profiles.broadcastTarget(liveCdcup, 3), /^broadcast\.html\?/);
    assert.match(Profiles.studioFrame(copiedCdcup, 'layout-1'), /^platform-layout-editor\.html\?/);
    assert.match(Profiles.broadcastTarget(copiedCdcup, 2), /^auction-live\.html\?/);
    assert.equal(Profiles.usesLegacyData(liveCdcup), true);
    assert.equal(Profiles.usesLegacyData(copiedCdcup), false);
    assert.match(Profiles.studioFrame(copiedCdcup, 'layout-1'), /channel=summer-team/);
    assert.match(Profiles.broadcastTarget(copiedCdcup, 2), /channel=summer-team/);
    assert.equal(Profiles.pageContract(copiedCdcup, 3).id, 'tournament');
});

test('legacy CREWART inherits shared P1 and P2 while retaining its P3 compatibility renderer', () => {
    const academy = channel('crewart', { dataAdapter: 'legacy-cdcup', broadcastProfile: 'crewart-academy' });
    assert.match(Profiles.studioFrame(academy, 'layout-1'), /^platform-layout-editor\.html\?channel=crewart&page=1&embedded=1$/);
    assert.match(Profiles.studioFrame(academy, 'layout-2'), /^platform-layout-editor\.html\?channel=crewart&page=2&embedded=1$/);
    assert.match(Profiles.studioFrame(academy, 'layout-3'), /^preview\.html\?module=crewart&channel=crewart&page=3&embedded=1$/);
    assert.match(Profiles.studioFrame(academy, 'settings'), /^settings\.html\?module=crewart&channel=crewart&embedded=1$/);
    assert.match(Profiles.broadcastTarget(academy, 1), /^auction-live\.html\?channel=crewart&page=1$/);
    assert.match(Profiles.broadcastTarget(academy, 3), /^broadcast\.html\?page=3&module=crewart&channel=crewart&direct=1$/);
});

test('legacy CREYON inherits shared P1 and P2 with an isolated P3 metal renderer', () => {
    const creyon = channel('auction-260810', { dataAdapter: 'legacy-cdcup', broadcastProfile: 'creyon-metal' });
    assert.equal(Profiles.resolve(creyon).rendererModule, 'creyon');
    assert.equal(Profiles.pageContract(creyon, 3).id, 'status');
    assert.match(Profiles.studioFrame(creyon, 'layout-1'), /^platform-layout-editor\.html\?channel=auction-260810&page=1&embedded=1$/);
    assert.match(Profiles.studioFrame(creyon, 'layout-2'), /^platform-layout-editor\.html\?channel=auction-260810&page=2&embedded=1$/);
    assert.match(Profiles.studioFrame(creyon, 'layout-3'), /^preview\.html\?module=creyon&channel=auction-260810&page=3&embedded=1$/);
    assert.match(Profiles.studioFrame(creyon, 'settings'), /^settings\.html\?module=creyon&channel=auction-260810&embedded=1$/);
    assert.match(Profiles.broadcastTarget(creyon, 2), /^auction-live\.html\?channel=auction-260810&page=2$/);
    assert.match(Profiles.broadcastTarget(creyon, 3), /^broadcast\.html\?page=3&module=creyon&channel=auction-260810&direct=1$/);
    assert.equal(Profiles.resolve(creyon).defaultState.notice, 'CREYON');
    assert.doesNotMatch(JSON.stringify(Profiles.resolve(creyon).defaultState), /CREYON LIVE/);
    const hosts = Profiles.settingsContract(creyon).shared.sections.find(section => section.id === 'hosts');
    assert.deepEqual(hosts.fields, ['hostName1', 'hostRole1', 'hostName2', 'hostRole2', 'hostName3', 'hostRole3']);

    const bridged = BroadcastBridge.toLegacyItem({
        id: 'live_item', name: 'A12', vendorName: '쭌이네', status: 'live', bidLog: [{ name: '입찰자', bidder_key: 'bidder-1', amount: 42, region: '서울' }],
        attributes: {
            checklist: 'gender:M|weight:42', photo_sire: '/sire.webp', start_time: '2026-08-20T10:00:00Z',
            crewart_house_key: 'G', crewart_house_source: 'survey',
            crewart_contribution_amount: 0, crewart_contribution_effective_at: '2026-08-20T10:00:02Z'
        }
    }, 'creyon');
    assert.equal(bridged.status, '진행중');
    assert.deepEqual(JSON.parse(bridged.bid_log), [{ name: '입찰자', bidder_key: 'bidder-1', amount: 42, region: '서울' }]);
    assert.equal(bridged.company, '쭌이네');
    assert.equal(bridged.vendorName, '쭌이네');
    assert.equal(bridged.auctionType, 'extra');
    assert.equal(bridged.visibilityMode, 'public');
    assert.equal(bridged.checklist, 'gender:M|weight:42|_auction:extra|_visibility:public');
    assert.equal(bridged.photoSire, '/sire.webp');
    assert.equal(bridged.start_time, '2026-08-20T10:00:00Z');
    assert.equal(bridged.crewartHouseKey, 'G');
    assert.equal(bridged.crewartHouseSource, 'survey');
    assert.equal(bridged.attributes.crewart_contribution_amount, 0);
    assert.equal(bridged.attributes.crewart_contribution_effective_at, '2026-08-20T10:00:02Z');

    const explicitTournament = BroadcastBridge.toLegacyItem({
        id: 'tournament_item',
        attributes: { checklist: 'gender:F|_auction:tournament' }
    }, 'creyon');
    assert.equal(explicitTournament.checklist, 'gender:F|_auction:tournament');

    const explicitBlind = BroadcastBridge.toLegacyItem({
        id: 'blind_item',
        attributes: { checklist: '_auction:extra|_visibility:blind' }
    }, 'creyon');
    assert.equal(explicitBlind.visibilityMode, 'blind');
    assert.equal(explicitBlind.checklist, '_auction:extra|_visibility:blind');

    const malformedMetadata = BroadcastBridge.toLegacyItem({
        id: 'malformed_item', name: 'B22', vendorName: '쭌이네',
        attributes: { checklist: '_auction:unknown|_visibility:unknown' }
    }, 'creyon');
    assert.equal(malformedMetadata.auctionType, 'extra');
    assert.equal(malformedMetadata.visibilityMode, 'public');
    assert.match(malformedMetadata.checklist, /_auction:extra\|_visibility:public$/);
});

test('non-CDCUP legacy-layout URLs fail closed when their channel is missing', async () => {
    const target = { location: { search: '?module=creyon' }, fetch: async () => ({ ok: true, json: async () => ({}) }) };
    const bridge = BroadcastBridge.install(target);
    assert.equal(bridge.guarded, true);
    await assert.rejects(target.getBroadcastItemsLite(), /송출 채널이 지정되지 않았습니다/);
});

test('standard channels use the maintained platform controller and renderer', () => {
    const standard = channel('plain-auction');
    assert.match(Profiles.studioFrame(standard, 'layout-1'), /^platform-layout-editor\.html\?channel=plain-auction&page=1&embedded=1$/);
    assert.match(Profiles.studioFrame(standard, 'layout-2'), /^platform-layout-editor\.html\?channel=plain-auction&page=2&embedded=1$/);
    assert.match(Profiles.studioFrame(standard, 'layout-3'), /^platform-layout-editor\.html\?channel=plain-auction&page=3&embedded=1$/);
    assert.match(Profiles.studioFrame(standard, 'settings'), /^auction-control\.html\?channel=plain-auction&page=1&embedded=1&view=settings$/);
    assert.match(Profiles.broadcastTarget(standard, 3), /^auction-live\.html\?channel=plain-auction&page=3$/);
    assert.equal(Profiles.usesLegacyEngine(standard), false);
    assert.deepEqual(Profiles.SHARED_PAGE2_DEFAULTS, {
        page2NoteOn: true,
        page2VendorTagOn: true,
        page2VendorLogoOn: true,
        page2VendorLogoOpacity: 100,
        page2BiddersOn: true,
        page2BiddersOpacity: 94,
        page2BiddersFontSize: 20,
        page2ItemFontSize: 33,
        page2ParentsOn: true,
        page2BiddersPosition: 'top-left'
    });
    for (const profile of ['standard', 'cdcup-tournament', 'crewart-academy', 'creyon-metal']) {
        const state = Profiles.defaultState(channel(`shared-${profile}`, { broadcastProfile: profile }));
        assert.equal(state.page2NoteOn, true);
        assert.equal(state.page2VendorTagOn, true);
        assert.equal(state.page2VendorLogoOn, true);
        assert.equal(state.page2VendorLogoOpacity, 100);
        assert.equal(state.page2BiddersOn, true);
        assert.equal(state.page2BiddersOpacity, 94);
        assert.equal(state.page2BiddersFontSize, 20);
        assert.equal(state.page2ItemFontSize, 33);
        assert.equal(state.page2BiddersPosition, 'top-left');
    }
});

test('legacy CDCUP rows and platform workspaces expose a common isolated model', async (t) => {
    const legacy = Adapters.legacyWorkspace(channel('cdcup'), [
        { row: 7, company: 'A 업체', num: 12, name: '테스트', sold_price: 25, winner: '홍길동', status: '낙찰-대기' }
    ]);
    assert.equal(legacy.items[0].soldPrice, 250000);
    assert.equal(legacy.items[0].vendorId, legacy.vendors[0].id);
    assert.equal(legacy.adapter, 'legacy-cdcup');

    const previous = global.CreoPlatform;
    t.after(() => { global.CreoPlatform = previous; });
    const calls = [];
    global.CreoPlatform = {
        api: async path => {
            calls.push(path);
            return { vendors: [], items: [{ id: path, status: 'sold', soldPrice: 10000 }], shipments: [], assets: [], broadcast: {} };
        }
    };
    const adapter = Adapters.resolve(channel('alpha'));
    const alpha = await adapter.loadWorkspace({ channel: channel('alpha') });
    const beta = await adapter.loadWorkspace({ channel: channel('beta') });
    assert.equal(alpha.items[0].id, 'channels/alpha/workspace');
    assert.equal(beta.items[0].id, 'channels/beta/workspace');
    assert.deepEqual(calls, ['channels/alpha/workspace', 'channels/beta/workspace']);

    const staleFlag = channel('platform-with-stale-flag', { legacy: { items: true } });
    assert.equal(Adapters.resolve(staleFlag).id, 'platform');
});

test('platform shipping items do not infer tournament teams from A01/B01-style names', () => {
    const rows = Adapters.platformShippingItems({
        vendors: [{ id: 'vendor_jjunine', name: '쭌이네' }],
        shipments: [],
        items: [
            { id: 'item_b01', lotNumber: 22, name: 'B01', vendorId: 'vendor_jjunine', status: 'sold', soldPrice: 100000 },
            { id: 'item_explicit', lotNumber: 23, name: 'B02', vendorId: 'vendor_jjunine', status: 'sold', soldPrice: 100000, attributes: { checklist: 'weight:42|_auction:tournament|_team:B' } }
        ]
    }, channel('crewart', { broadcastProfile: 'crewart-academy', features: { tournament: false } }));

    assert.equal(rows[0].company, '쭌이네');
    assert.equal(rows[0].checklist, '_auction:crewart|_visibility:public');
    assert.equal(rows[1].checklist, 'weight:42|_auction:crewart|_visibility:public');
});

test('current shipping excludes prior rounds without removing archived sales, payments or shipping support', () => {
    const old={id:'old',name:'A01',vendorId:'v',status:'sold',soldPrice:100000,winnerName:'같은 구매자',auctionArchiveId:'previous'};
    const current={id:'current',name:'A01',vendorId:'v',status:'sold',soldPrice:200000,winnerName:'같은 구매자'};
    const workspace={vendors:[],items:[current,{id:'waiting',status:'waiting'},old],archivedItems:[old],shipments:[
        {id:'old-shipment',itemId:'old',cost:0,grossCost:19000,shippingSupportAmount:19000,paymentStatus:'paid'},
        {id:'current-shipment',itemId:'current',cost:19000,paymentStatus:'bank_transfer_pending'}
    ]};
    const before=structuredClone(workspace);
    const rows=Adapters.platformShippingItems(workspace,channel('basic'));
    assert.deepEqual(rows.map(r=>r.row),['current']);
    assert.equal(rows[0].sold_amount_won,200000);assert.equal(rows[0].shipping_cost,19000);assert.equal(rows[0].shipping_support_amount,0);
    const history=Adapters.platformShippingItems(workspace,channel('basic'),{includeArchived:true});
    assert.deepEqual(history.map(r=>r.row),['current','old']);assert.equal(history[1].payment_status,'paid');assert.equal(history[1].shipping_support_amount,19000);
    assert.deepEqual(workspace,before);
});

test('platform shipping items expose settlement fields used by print exports', () => {
    const rows = Adapters.platformShippingItems({
        vendors: [{ id: 'vendor_ryan', name: '라이언게코' }],
        shipments: [{
            id: 'shipment_a01', itemId: 'item_a01', method: 'delivery', carrier: '파르게', address: '대구 크레오', cost: 26000,
            bundleId: 'bundle_buyer_vendor', status: 'ready', paymentStatus: 'paid', paymentMethod: 'bank_transfer',
            paymentRequestedAmount: 126000, paymentConfirmedAmount: 126000,
            buyerSubmittedAt: '2026-08-31T00:00:00.000Z', paymentConfirmedAt: '2026-08-31T00:05:00.000Z'
        }],
        items: [{
            id: 'item_a01', lotNumber: 1, name: 'A01', vendorId: 'vendor_ryan', status: 'sold', soldPrice: 100000,
            winnerName: '김미옥', winnerPhone: '01012345678'
        }]
    }, channel('basic'));

    assert.equal(rows[0].winner_name, '김미옥');
    assert.equal(rows[0].winner_phone, '01012345678');
    assert.equal(rows[0].sold_amount_won, 100000);
    assert.equal(rows[0].shipping_bundle_id, 'bundle_buyer_vendor');
    assert.equal(rows[0].payment_requested_amount, 126000);
    assert.equal(rows[0].payment_confirmed_amount, 126000);
    assert.equal(rows[0].payment_confirmed_at, '2026-08-31T00:05:00.000Z');
});

test('platform shipping adapter carries gross shipping without replacing the buyer charge', () => {
    const workspace={vendors:[],items:[{id:'a',status:'sold',soldPrice:100000}],shipments:[
        {id:'s',itemId:'a',method:'delivery',cost:3000,grossCost:33000,shippingSupportAmount:30000,paymentRequestedAmount:103000}
    ]};
    const before=structuredClone(workspace), row=Adapters.platformShippingItems(workspace,channel('basic'))[0];
    assert.equal(row.shipping_cost,3000);
    assert.equal(row.shipping_gross_cost,33000);
    assert.equal(row.shipping_support_amount,30000);
    assert.equal(row.payment_requested_amount,103000);
    assert.deepEqual(workspace,before);
});

test('CREWART broadcast strips copied CDCUP metadata even when the item is named A01', () => {
    const bridged = BroadcastBridge.toLegacyItem({
        id: 'item_a01',
        lotNumber: 1,
        name: 'A01',
        groupId: 'A',
        teamName: 'A팀',
        attributes: { checklist: 'weight:42|_auction:tournament|_visibility:blind|_stage:4|_slot:A1|_team:A' }
    }, 'crewart');

    assert.equal(bridged.auctionType, 'crewart');
    assert.equal(bridged.visibilityMode, 'public');
    assert.equal(bridged.teamCode, '');
    assert.equal(bridged.teamName, '');
    assert.equal(bridged.groupId, '');
    assert.equal(bridged.checklist, 'weight:42|_auction:crewart|_visibility:public');
});

test('CREWART bridge preserves the public won amount beside the legacy manwon field', () => {
    const bridged = BroadcastBridge.toLegacyItem({
        id: 'item_one_manwon',
        soldPrice: 10_000,
        status: 'sold',
        attributes: { crewart_house_key: 'Y' }
    }, 'crewart');

    assert.equal(bridged.sold_price, 1);
    assert.equal(bridged.soldPrice, 1);
    assert.equal(bridged.sold_price_won, 10_000);
    assert.equal(bridged.soldPriceWon, 10_000);
});

test('legacy-layout bridge keeps renderer identity separate from platform channel data', async () => {
    const calls = [];
    const responses = {
        '/api/platform/channels/academy-copy': { channel: channel('academy-copy', { broadcastProfile: 'crewart-academy', groups: [{ id: 'r', name: 'R', color: '#aa0000' }] }) },
        '/api/platform/channels/academy-copy/broadcast-config': { config: { ticker: '채널 전용 자막' }, revision: 2 },
        '/api/platform/channels/academy-copy/broadcast': { items: [{ id: 'item_1', lotNumber: 7, name: '개체', vendorName: '업체', startPrice: 100000, soldPrice: 250000, status: 'sold', winnerAlias: '낙찰자', groupId: 'r', bidLog: [{ name: '입찰자', amount: 30, phone: '01012345678' }] }] },
        '/api/platform/channels/academy-copy/audience': { audience: { sessionId: 'session-1', events: [], roulette: { events: [] } } },
        '/api/platform/channels/academy-copy/broadcast-pulse': { revision: 3 }
    };
    const target = {
        location: { search: '?channel=academy-copy&module=crewart' },
        fetch: async (url, options = {}) => {
            calls.push({ url, options });
            if (options.method === 'PUT') return { ok: true, json: async () => ({ config: { ticker: '수정 자막' }, revision: 4 }) };
            return { ok: true, json: async () => responses[url] || {} };
        },
        getItems: async () => [{ row: 'legacy' }],
        getConfigMap: async () => ({ legacy: true }),
        getRuntimeConfigMap: async () => ({ legacy: true }),
        updateConfigs: async () => ({}),
        getBroadcastItems: async () => [],
        getBroadcastItemsLite: async () => [],
        getBroadcastItemsCached: async () => [],
        getActiveItem: async () => null,
        enrichBroadcastItem: async item => item,
        getAuctionPulse: async () => ({})
    };
    responses['/api/platform/channels/academy-copy/broadcast'].channel = channel('academy-copy');
    const bridge = BroadcastBridge.install(target);
    const items = await target.getItems();
    const config = await target.getConfigMap();
    const audience = await target.getCrewartAudience();
    await target.updateConfigs({ ticker: '수정 자막', admin_pw: '제외' });
    assert.equal(bridge.channelId, 'academy-copy');
    assert.equal(bridge.rendererModule, 'crewart');
    assert.equal(items[0].row, 'item_1');
    assert.equal(items[0].sold_price, 25);
    assert.equal(items[0].auctionType, 'crewart');
    assert.deepEqual(JSON.parse(items[0].bid_log), [{ name: '입찰자', amount: 30, phone: '01012345678' }]);
    assert.equal(config.active_event_module, 'crewart');
    assert.equal(config.crewart_houses, 'R|#aa0000|#aa0000');
    assert.equal(config.live_bidders_show, '1');
    assert.equal(config.live_bidders_opacity, '94');
    assert.equal(audience.sessionId, 'session-1');
    assert.equal(target.__creoAudience.sessionId, 'session-1');
    const update = calls.find(call => call.options.method === 'PUT');
    assert.equal(JSON.parse(update.options.body).patch.admin_pw, undefined);
    assert.equal(JSON.parse(update.options.body).patch.active_event_module, 'crewart');
});

test('legacy-layout P2 follows authoritative broadcast state instead of stale item statuses', () => {
    const rows = BroadcastBridge.toLegacyBroadcastItems({
        state: { mode: 'live', activeItemId: 'item_new' },
        items: [
            { id: 'item_old', name: '이전 개체', status: 'live' },
            { id: 'item_new', name: '현재 개체', status: 'waiting' }
        ]
    }, 'crewart');
    assert.equal(rows.find(item => item.id === 'item_old').status, '대기');
    assert.equal(rows.find(item => item.id === 'item_new').status, '진행중');

    const standby = BroadcastBridge.toLegacyBroadcastItems({
        state: { mode: 'standby', activeItemId: '' },
        items: [{ id: 'stale_live', name: '오래된 진행값', status: 'live' }]
    }, 'crewart');
    assert.equal(standby[0].status, '대기');
});

test('platform pickup shipping keeps the selected channel pickup location', async (t) => {
    const previous = global.CreoPlatform;
    t.after(() => { global.CreoPlatform = previous; });
    let savedRecord = null;
    global.CreoPlatform = {
        api: async (path, options) => {
            savedRecord = JSON.parse(options.body).record;
            return { record: { ...savedRecord, id: 'shipment_one' } };
        }
    };
    const adapter = Adapters.resolve(channel('creyon'));
    const context = {
        channel: channel('creyon'),
        workspace: {
            vendors: [{ id: 'vendor_one', name: '크레용 본점' }],
            items: [{ id: 'item_one', lotNumber: 1, name: '테스트 개체', vendorId: 'vendor_one', winnerName: '낙찰자' }],
            shipments: []
        }
    };

    await adapter.saveShippingItem(context, 'item_one', {
        shipping_type: '직접수령',
        shipping_region: '크레용 대구지점',
        shipping_company: '사용하지 않음',
        shipping_cost: 19000
    });

    assert.equal(savedRecord.method, 'pickup');
    assert.equal(savedRecord.address, '크레용 대구지점');
    assert.equal(savedRecord.carrier, '');
    assert.equal(savedRecord.cost, 0);
});

test('embedded layout editors notify the studio when their admin session expires', async () => {
    const messages = [];
    const parent = { postMessage: (...args) => messages.push(args) };
    const target = {
        location: { search: '?channel=alpha&module=creyon', origin: 'https://creo.test' },
        parent,
        fetch: async () => ({ status: 401, ok: false, json: async () => ({ error: '관리자 인증이 필요합니다.' }) })
    };
    BroadcastBridge.install(target);
    await assert.rejects(target.getConfigMap(), /관리자 인증이 필요합니다/);
    assert.deepEqual(messages, [[{ type: 'creo-admin-required' }, 'https://creo.test']]);
});
