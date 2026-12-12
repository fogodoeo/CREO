'use strict';

const { seriesPlan } = require('./public/broadcast-profiles');
const { channelKey } = require('./platform-core');
const { CATALOG_KEY } = require('./platform-repository');

// Only visual controls cross episodes. Keep content, asset IDs, order, session,
// pricing and revision counters out even as new state fields are introduced.
const VISUAL_FIELDS = (
    'page1NoticeOn page1HostsOn page1TickerOn page1BannerOn page1TickerInterval page1HostsPosition page1NoticePosition page1BannerPosition page1TickerPosition ' +
    'page2InfoOn page2NoteOn page2ProgressOn page2VendorTagOn page2VendorLogoOn page2VendorLogoOpacity page2BiddersOn page2BiddersOpacity page2BiddersFontSize page2BiddersPosition page2ItemFontSize page2PhotoOn page2PriceOn page2SoldOn page2TickerOn page2BannerOn page2TickerInterval page2HeaderPosition page2InfoPosition page2ParentsOn page2PhotoPosition page2PricePosition page2SoldPosition page2BannerPosition page2TickerPosition ' +
    'page3On page3VendorRankingOn page3BuyerRankingOn page3RankingInterval page3ResultBackgroundOpacity page3BoardPosition page3QuizPosition ' +
    'page4BackgroundOn page4BrandOn page4RegionOn page4GuestsOn page4CenterX page4CenterY page4CenterWidth page4FontScale page4Placements ' +
    'layoutPlacements themeLayoutPlacements'
).split(' ');

function visualState(state) {
    return Object.fromEntries(VISUAL_FIELDS.filter(key => state?.[key] !== undefined)
        .map(key => [key, structuredClone(state[key])]));
}

async function createChannel(repository, catalog, channel, expectedVersion, source) {
    const channels = [...catalog.channels, channel];
    if (!source) return repository.saveCatalog(channels, expectedVersion);
    const visuals = visualState(await repository.getRecord(source.id, 'broadcast', 'state'));
    if (!Object.keys(visuals).length) return repository.saveCatalog(channels, expectedVersion);

    // The catalogue and initial geometry become visible together. A failed or
    // stale create must not leave a partially configured channel behind.
    const raw = (await repository.getRowsByKeys([CATALOG_KEY]))[0]?.value ?? null;
    const conflict = () => Object.assign(new Error('다른 화면에서 채널 설정을 바꿨어요. 새로고침 후 다시 저장해 주세요.'), { code: 'VERSION_CONFLICT' });
    if (Number(expectedVersion) !== catalog.version || (Number(JSON.parse(raw)?.version) || 1) !== catalog.version) throw conflict();
    const saved = { channels, version: catalog.version + 1, updatedAt: channel.createdAt };
    const state = { ...visuals, id: 'state', mode: 'standby', page: 1, activeItemId: '', updatedAt: channel.createdAt };
    const rows = [
        { key: CATALOG_KEY, value: JSON.stringify(saved) },
        { key: channelKey(channel.id, 'broadcast', 'state'), value: JSON.stringify(state) }
    ];
    if (repository.compareAndSwapRows) {
        if (!await repository.compareAndSwapRows(CATALOG_KEY, raw, rows)) throw conflict();
    } else {
        // PostgREST-backed deployments upsert both rows in one statement.
        await repository.upsertRows(rows);
    }
    return saved;
}

module.exports = { seriesPlan, visualState, createChannel };
