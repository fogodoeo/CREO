'use strict';
const {orderedReads}=require('./ordered-reads');

const crypto = require('node:crypto');
const LegacySale = require('./legacy-sale');
const AuctionRounds = require('./auction-rounds');
const WorkspaceItemSave = require('./workspace-item-save');
const OperationRounds = require('./operation-rounds');
const {GRAND, isGrand, isPanelOnly} = require('./national-special');
const AuctionContract = require('./public/auction-contract');
const CheckoutRounds = require('./checkout-rounds');
const {listVendorSettlementRounds}=require('./vendor-settlement-rounds');
const NationalRounds = require('./national-round-operations');
const BroadcastSeries = require('./broadcast-series');
const RtbBroadcast = require('./rtb-broadcast-date');
const EntryAuctionScope = require('./entry-auction-scope');
const PinballWinners = require('./roulette-app/src/drawWinners');
const { refreshShippingRate } = require('./shipping-rate-refresh');
const { rankingsForChannel } = require('./public/ranking-engine');
const BasicDice = require('./public/basic-dice-core');
const { normalizePhone } = require('./band-membership');
const { extractMobilePhone, buyerDisplayName: contactDisplayName } = require('./public/mobile-phone');
const BroadcastIdentity = require('./public/broadcast-identity');
const SettlementDiscount = require('./public/settlement-discount');
const FALLBACK_PARGE_RATES = require('./public/parge_data.json');
const Checkout = require('./checkout-core');
const { shortSms } = require('./checkout-notifications');
const { checkoutItem } = require('./checkout-item-data');
const PrizeQuiz = require('./quiz-prize');
const { withCapturePhotos, withCollectionCapturePhotos } = require('./checkout-capture-photos');
const Inquiry = require('./public/checkout-inquiry');
const Instagram = require('./public/ong/instagram');
const ShippingHistory = require('./shipping-destination-history');
const { collectionInquiries } = require('./vendor-inquiry');
const { registeredVendorBuyerPhone } = require('./vendor-buyer-contact');
const {normalizeBusinessRegistrationNumber}=require('./vendor-business-registration');
const MATERIAL_LAYOUT_THEME_IDS = new Set(require('./public/broadcast-atelier-presets').materialIds);
const { maxFontScale } = require('./public/broadcast-native-layout');
const BroadcastSummary = require('./public/broadcast-summary');
const BroadcastStandby = require('./public/broadcast-standby');

const {
    DEFAULT_CHANNELS,
    channelLinks,
    channelKey,
    cleanText,
    normalizeChannel,
    normalizeChannelId,
    publicItem,
    publicBidderName,
    recordId,
    validateChannel
} = require('./platform-core');

const BODY_LIMIT = 512 * 1024;
const TYPES = new Set(['vendor', 'item', 'shipment', 'asset']);
const ADMIN_COOKIE = 'creo_admin_session';
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const ADMIN_LOGIN_WINDOW_MS = 10 * 60 * 1000;
const ADMIN_LOGIN_ATTEMPTS = 6;
const BROADCAST_CONFIG_ID = 'broadcast-config';
const PINBALL_SESSION_ID = 'pinball-session';
const AUDIENCE_REVEALS_ID = 'crewart-audience-reveals';
const CREWART_ROULETTE_ID = 'crewart-contribution-roulette';
const CREWART_ROULETTE_DURATION_MS = 4500;
const CREWART_ROULETTE_HOLD_MS = 360;
const CREWART_ROULETTE_OUTCOMES = Object.freeze([
    Object.freeze({ multiplier: 0.25, weight: 10 }),
    Object.freeze({ multiplier: 0.5, weight: 20 }),
    Object.freeze({ multiplier: 2, weight: 40 }),
    Object.freeze({ multiplier: 3, weight: 20 }),
    Object.freeze({ multiplier: 4, weight: 10 })
]);
const BROADCAST_CONFIG_KEY = /^[a-z0-9][a-z0-9_:-]{0,79}$/i;
const SHIPPING_RATE_CONFIG_KEYS = Object.freeze({
    '도도시': 'shipping_rate_dodosi',
    '파르게': 'shipping_rate_parge',
    '랩팡': 'shipping_rate_wrapang'
});
const RUNTIME_CONFIG_VERSION_KEY = 'runtime_config_version';
const BUYER_SHIPPING_TOKEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const BUYER_SHIPPING_SHORT_KEY_PREFIX = 'buyer_shipping_short_v2_';
const LEGACY_BUYER_SHIPPING_SHORT_KEY_PREFIX = 'buyer_shipping_short_v1_';
const VENDOR_CHECKOUT_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const VENDOR_CHECKOUT_SHORT_KEY_PREFIX = 'vendor_checkout_short_v1_';

function writeJson(res, status, value, headers = {}, replacer) {
    const body = Buffer.from(JSON.stringify(value, replacer));
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': body.length,
        'Cache-Control': 'no-store',
        ...headers
    });
    res.end(body);
}

async function readJson(req, limit = BODY_LIMIT) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) {
            const error = new Error('요청 내용이 너무 큽니다.');
            error.status = 413;
            throw error;
        }
        chunks.push(chunk);
    }
    if (!chunks.length) return {};
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch {
        const error = new Error('JSON 형식이 올바르지 않습니다.');
        error.status = 400;
        throw error;
    }
}

function numberValue(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function booleanValue(value, fallback = true) {
    if (value === undefined || value === null || value === '') return fallback;
    return value === true || value === 1 || value === '1' || value === 'true' || value === 'on';
}

function sanitizeBroadcastConfigPatch(input = {}) {
    const patch = {};
    let totalLength = 0;
    for (const [rawKey, rawValue] of Object.entries(input && typeof input === 'object' ? input : {}).slice(0, 800)) {
        const key = String(rawKey || '').trim();
        if (!BROADCAST_CONFIG_KEY.test(key) || key === 'admin_pw') continue;
        if (rawValue === null) {
            patch[key] = null;
            continue;
        }
        const value = typeof rawValue === 'string' ? rawValue : JSON.stringify(rawValue);
        if (value.length > 120_000) continue;
        totalLength += key.length + value.length;
        if (totalLength > 420_000) break;
        patch[key] = value;
    }
    return patch;
}

function mergeBroadcastConfig(current = {}, patch = {}) {
    const next = { ...(current && typeof current === 'object' ? current : {}) };
    Object.entries(sanitizeBroadcastConfigPatch(patch)).forEach(([key, value]) => {
        if (value === null) delete next[key];
        else next[key] = value;
    });
    return next;
}

function isBroadcastableChannel(channel) {
    return !channel?.id?.startsWith('checkout-test-') && channel?.status === 'active' && channel?.features?.broadcast !== false;
}

function publicArchive(record = {}) {
    return {
        id: cleanText(record.id, 64),
        title: cleanText(record.title || '회차 기록', 80),
        createdAt: record.createdAt || null,
        closedAt: record.closedAt || null,
        itemCount: Number(record.itemCount) || 0,
        soldCount: Number(record.soldCount) || 0,
        totalSoldAmount: Number(record.totalSoldAmount) || 0,
        scoreboardCount: Number(record.scoreboardCount || record.scoreboards?.length) || 0
    };
}

function archiveDetail(record = {}) {
    return {
        ...publicArchive(record),
        scoreboards: Array.isArray(record.scoreboards) ? record.scoreboards : [],
        items: Array.isArray(record.items) ? record.items : [],
        groups: Array.isArray(record.groups) ? record.groups : []
    };
}

function cookieValue(req, name) {
    const cookies = String(req.headers.cookie || '').split(';');
    for (const cookie of cookies) {
        const separator = cookie.indexOf('=');
        if (separator < 0 || cookie.slice(0, separator).trim() !== name) continue;
        try { return decodeURIComponent(cookie.slice(separator + 1).trim()); }
        catch { return ''; }
    }
    return '';
}

function clientAddress(req) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return forwarded || req.socket?.remoteAddress || 'unknown';
}

function secureRequest(req) {
    return String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https' || Boolean(req.socket?.encrypted);
}

function adminCookie(token, req, maxAgeSeconds) {
    const parts = [
        `${ADMIN_COOKIE}=${encodeURIComponent(token)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Strict',
        `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`
    ];
    if (secureRequest(req)) parts.push('Secure');
    return parts.join('; ');
}

function sessionKey(token) {
    return crypto.createHash('sha256').update(String(token || '')).digest('base64url');
}

const P4_SETTING_KEYS = ['page4BackgroundOn', 'page4BrandOn', 'page4RegionOn', 'page4GuestsOn', 'page4GuestNames', 'page4CenterX', 'page4CenterY', 'page4CenterWidth', 'page4FontScale', 'page4Placements'];
function broadcastBackgroundSettings(input = {}) {
    const state = sanitizeBroadcastState(input);
    return { settings: Object.fromEntries(P4_SETTING_KEYS.map(key => [key, state[key]])), version: state.page4Version };
}

function sanitizeBroadcastState(input = {}) {
    const extraMode = ['bracket', 'ranking', 'status', 'vendor', 'team'].includes(input.extraMode) ? input.extraMode : 'vendor';
    const positions = ['auto', 'top-left', 'top-center', 'top-right', 'middle-left', 'center', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'];
    const position = (value, fallback = 'auto') => positions.includes(value) ? value : fallback;
    const bidderOpacityRaw = Number.parseInt(input.page2BiddersOpacity, 10);
    const bidderOpacity = Number.isFinite(bidderOpacityRaw) ? Math.max(0, Math.min(100, bidderOpacityRaw)) : 94;
    const vendorLogoOpacityRaw = Number.parseInt(input.page2VendorLogoOpacity, 10);
    const vendorLogoOpacity = Number.isFinite(vendorLogoOpacityRaw) ? Math.max(0, Math.min(100, vendorLogoOpacityRaw)) : 100;
    const bidderFontSizeRaw = Number.parseInt(input.page2BiddersFontSize, 10);
    const bidderFontSize = Number.isFinite(bidderFontSizeRaw) ? Math.max(10, Math.min(64, bidderFontSizeRaw)) : 20;
    const itemFontSizeRaw = Number.parseInt(input.page2ItemFontSize, 10);
    const itemFontSize = Number.isFinite(itemFontSizeRaw) ? Math.max(16, Math.min(96, itemFontSizeRaw)) : 33;
    const allowedLayoutSlots = new Set([
        'p1-progress', 'p1-hosts', 'p1-host-1', 'p1-host-2', 'p1-host-3', 'p1-banner', 'p1-ticker', 'p1-brand',
        'p2-progress', 'p2-info', 'p2-vendor-logo', 'p2-bidders', 'p2-bid-terms', 'p2-buyer-amount', 'p2-photo', 'p2-parents', 'p2-price', 'p2-sold', 'p2-banner', 'p2-solo-banner', 'p2-ticker', 'p2-brand',
        'p3-board', 'p3-buyer-amount', 'p3-buyer-count', 'p3-effect', 'p1-frame', 'p2-frame', 'p3-frame', 'p2-waiting'
    ]);
    const clampLayoutNumber = (value, min, max, fallback) => {
        const number = Number(value);
        return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
    };
    const multilineText = (value, maxLength = 1200) => String(value ?? '')
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n')
        .slice(0, maxLength);
    const sanitizePlacements = (value, themeId) => {
        const layoutPlacements = {};
        if (!value || typeof value !== 'object' || Array.isArray(value)) return layoutPlacements;
        for (const [slot, raw] of Object.entries(value)) {
            const thronePanel = themeId === 'material-clab-throne'
                && ['p2-bid-terms', 'p2-buyer-amount', 'p2-buyer-count'].includes(slot);
            if (!thronePanel && !allowedLayoutSlots.has(slot)) continue;
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
            layoutPlacements[slot] = {
                x: clampLayoutNumber(raw.x, 0, 96, 4),
                y: clampLayoutNumber(raw.y, 0, 96, 4),
                width: clampLayoutNumber(raw.width, 4, 100, 40),
                height: clampLayoutNumber(raw.height, 4, 100, 20),
                fontScale: clampLayoutNumber(raw.fontScale, 0.5, maxFontScale(themeId, slot), 1),
                opacity: clampLayoutNumber(raw.opacity, 0, 100, 100),
                visible: raw.visible !== false
            };
            if (raw.backgroundOpacity !== undefined) {
                layoutPlacements[slot].backgroundOpacity = clampLayoutNumber(raw.backgroundOpacity, 0, 100, 100);
            }
            if (typeof raw.autoWidth === 'boolean' && (thronePanel || ['p2-info', 'p2-progress', 'p2-bidders', 'p2-price', 'p2-sold'].includes(slot))) {
                layoutPlacements[slot].autoWidth = raw.autoWidth;
            }
            if (slot === 'p2-info' && raw.rightEdge !== undefined && raw.rightEdge !== null && Number.isFinite(Number(raw.rightEdge))) {
                layoutPlacements[slot].rightEdge = clampLayoutNumber(raw.rightEdge, 4, 120, 98);
            }
        }
        return layoutPlacements;
    };
    const layoutPlacements = sanitizePlacements(input.layoutPlacements);
    const themeLayoutPlacements = {};
    if (input.themeLayoutPlacements && typeof input.themeLayoutPlacements === 'object' && !Array.isArray(input.themeLayoutPlacements)) {
        for (const [id, placements] of Object.entries(input.themeLayoutPlacements)) {
            if (MATERIAL_LAYOUT_THEME_IDS.has(id) && placements && typeof placements === 'object' && !Array.isArray(placements)) {
                themeLayoutPlacements[id] = sanitizePlacements(placements, id);
            }
        }
    }
    return {
        id: 'state',
        activeItemId: cleanText(input.activeItemId, 64),
        mode: ['standby', 'live', 'sold'].includes(input.mode) ? input.mode : 'standby',
        page: Math.max(1, Math.min(3, Number.parseInt(input.page, 10) || 1)),
        hostName1: cleanText(input.hostName1, 60),
        hostRole1: cleanText(input.hostRole1, 40),
        hostName2: cleanText(input.hostName2, 60),
        hostRole2: cleanText(input.hostRole2, 40),
        hostName3: cleanText(input.hostName3, 60),
        hostRole3: cleanText(input.hostRole3, 40),
        notice: cleanText(input.notice || input.headline, 160),
        noticeDetail: cleanText(input.noticeDetail, 200),
        page1NoticeOn: booleanValue(input.page1NoticeOn),
        page1HostsOn: booleanValue(input.page1HostsOn),
        page1TickerOn: booleanValue(input.page1TickerOn),
        page1BannerOn: booleanValue(input.page1BannerOn, false),
        page1Ticker: multilineText(input.page1Ticker || input.ticker, 1200),
        page1TickerInterval: clampLayoutNumber(input.page1TickerInterval, 1, 30, 5),
        page1BannerUrl: cleanText(input.page1BannerUrl, 600),
        page1HostsPosition: position(input.page1HostsPosition),
        page1NoticePosition: position(input.page1NoticePosition),
        page1BannerPosition: position(input.page1BannerPosition),
        page1TickerPosition: ['auto', 'top', 'bottom'].includes(input.page1TickerPosition) ? input.page1TickerPosition : 'auto',
        page4BackgroundOn: booleanValue(input.page4BackgroundOn),
        page4BrandOn: booleanValue(input.page4BrandOn),
        page4RegionOn: booleanValue(input.page4RegionOn),
        page4GuestsOn: booleanValue(input.page4GuestsOn, false),
        page4GuestNames: multilineText(input.page4GuestNames, 500),
        page4CenterX: clampLayoutNumber(input.page4CenterX, 10, 90, 50),
        page4CenterY: clampLayoutNumber(input.page4CenterY, 10, 90, 42),
        page4CenterWidth: clampLayoutNumber(input.page4CenterWidth, 12, 60, 24),
        page4FontScale: clampLayoutNumber(input.page4FontScale, 0.5, 2, 1),
        page4Placements: require('./public/broadcast-p4-layout').fromState(input),
        page4Version: Math.max(0, Number.parseInt(input.page4Version, 10) || 0),
        page2InfoOn: booleanValue(input.page2InfoOn),
        page2NoteOn: booleanValue(input.page2NoteOn),
        page2ProgressOn: booleanValue(input.page2ProgressOn),
        page2VendorTagOn: booleanValue(input.page2VendorTagOn),
        page2VendorLogoOn: booleanValue(input.page2VendorLogoOn),
        page2VendorLogoOpacity: vendorLogoOpacity,
        page2BiddersOn: booleanValue(input.page2BiddersOn),
        page2BidTermsOn: booleanValue(input.page2BidTermsOn),
        page2BuyerAmountOn: booleanValue(input.page2BuyerAmountOn),
        page2ClosingOn: booleanValue(input.page2ClosingOn),
        page2ParentRole: ['sire','dam','sibling','hatchling','mating'].includes(input.page2ParentRole)
            ? input.page2ParentRole : 'all',
        rtbFinish: input.rtbFinish === 'mono' ? 'mono' : 'champagne',
        page2BiddersOpacity: bidderOpacity,
        page2BiddersFontSize: bidderFontSize,
        page2BiddersPosition: position(input.page2BiddersPosition, 'top-left'),
        page2ItemFontSize: itemFontSize,
        page2PhotoOn: booleanValue(input.page2PhotoOn),
        page2PriceOn: booleanValue(input.page2PriceOn),
        page2SoldOn: booleanValue(input.page2SoldOn),
        page2TickerOn: booleanValue(input.page2TickerOn),
        page2BannerOn: booleanValue(input.page2BannerOn, false),
        page2Ticker: multilineText(input.page2Ticker || input.ticker, 1200),
        page2TickerInterval: clampLayoutNumber(input.page2TickerInterval, 1, 30, 5),
        page2BannerUrl: cleanText(input.page2BannerUrl, 600),
        page2HeaderPosition: position(input.page2HeaderPosition),
        page2InfoPosition: position(input.page2InfoPosition),
        page2ParentsOn: booleanValue(input.page2ParentsOn),
        page2PhotoPosition: position(input.page2PhotoPosition),
        page2PricePosition: position(input.page2PricePosition),
        page2SoldPosition: position(input.page2SoldPosition),
        page2BannerPosition: position(input.page2BannerPosition),
        page2TickerPosition: ['auto', 'top', 'bottom'].includes(input.page2TickerPosition) ? input.page2TickerPosition : 'auto',
        page3On: booleanValue(input.page3On, false),
        page3Content: ['pinball','vendor-order'].includes(input.page3Content) ? input.page3Content : 'summary',
        page3VendorOrder: require('./public/broadcast-vendor-order').names(input.page3VendorOrder).join('\n'),
        page3VendorOrderSecond: require('./public/broadcast-vendor-order').names(input.page3VendorOrderSecond).join('\n'),
        page3BannerOn: false,
        page3BannerUrl: '',
        bannerSelectionConfigured: input.bannerSelectionConfigured === true,
        selectedBannerIds: [...new Set((Array.isArray(input.selectedBannerIds)?input.selectedBannerIds:[]).map(id=>cleanText(id,64)).filter(Boolean))].slice(0,100),
        extraMode,
        scoreboardId: cleanText(input.scoreboardId, 64),
        page3Title: cleanText(input.page3Title || input.headline, 120),
        page3VendorRankingOn: booleanValue(input.page3VendorRankingOn),
        page3BuyerRankingOn: booleanValue(input.page3BuyerRankingOn, false),
        page3RankingInterval: clampLayoutNumber(input.page3RankingInterval, 5, 60, 10),
        page3ResultBackgroundOpacity: clampLayoutNumber(input.page3ResultBackgroundOpacity, 0, 100, 85),
        page3BoardPosition: ['auto', 'full', 'left', 'right'].includes(input.page3BoardPosition) ? input.page3BoardPosition : 'auto',
        page3QuizPosition: ['auto', 'top', 'center', 'bottom'].includes(input.page3QuizPosition) ? input.page3QuizPosition : 'auto',
        quizOn: booleanValue(input.quizOn, false),
        quizStatus: ['ready', 'open', 'closed'].includes(input.quizStatus) ? input.quizStatus : 'ready',
        quizQuestion: cleanText(input.quizQuestion, 180),
        quizWinner: cleanText(input.quizWinner, 80),
        quizAnswer: cleanText(input.quizAnswer, 80),
        audienceSessionId: cleanText(input.audienceSessionId, 80),
        audienceSessionStatus: ['active', 'closed'].includes(input.audienceSessionStatus) ? input.audienceSessionStatus : '',
        audienceSessionLockedAt: cleanText(input.audienceSessionLockedAt, 80),
        audienceSessionEndedAt: cleanText(input.audienceSessionEndedAt, 80),
        layoutPlacements,
        themeLayoutPlacements
    };
}

function pinballEntryCount(entry) {
    const match = String(entry || '').match(/(?:\*(\d+))?(?:\/(?:\d+(?:\.\d+)?))?\s*$/);
    return Math.max(1, Math.min(500, Number.parseInt(match?.[1], 10) || 1));
}

function pinballEntryName(entry) {
    return cleanText(String(entry || '').replace(/(?:\*\d+)?(?:\/(?:\d+(?:\.\d+)?))?\s*$/, '').trim(), 120);
}

function sanitizePinballConfig(input = {}) {
    const speed = Number(input.defaultSpeed);
    const map = Number.parseInt(input.defaultMap, 10);
    const rank = Number.parseInt(input.winningRank, 10);
    const requestedTheme = input.themePreset === 'liongecko' ? 'ryangecko' : input.themePreset;
    return {
        eventTitle: cleanText(input.eventTitle, 40) || '공정하고 즐거운 추첨',
        channelName: cleanText(input.channelName, 30),
        winnerLabel: cleanText(input.winnerLabel, 12) || '당첨',
        defaultMap: Number.isFinite(map) ? Math.max(0, Math.min(20, map)) : 0,
        defaultSpeed: [0.75, 1, 1.5, 2].includes(speed) ? speed : 1,
        renderFps: Number(input.renderFps) === 120 ? 120 : 60,
        winnerMode: ['first', 'last', 'rank'].includes(input.winnerMode) ? input.winnerMode : 'first',
        winnerCount: PinballWinners.winnerCount(input),
        winningRank: Number.isFinite(rank) ? Math.max(1, Math.min(500, rank)) : 1,
        useSkills: booleanValue(input.useSkills, false),
        autoRecording: false,
        themePreset: ['national', 'ryangecko', 'academy', 'midnight', 'arena', 'clean'].includes(requestedTheme) ? requestedTheme : 'midnight',
        marbleStyle: ['glass', 'flat'].includes(input.marbleStyle) ? input.marbleStyle : 'glass',
        accentColor: /^#[0-9a-f]{6}$/i.test(String(input.accentColor || '')) ? String(input.accentColor) : '#f2c66d'
    };
}

function sanitizePinballEntries(input) {
    if (!Array.isArray(input)) return { entries: [], ballCount: 0, error: '참가자 목록이 필요합니다.' };
    const entries = input.slice(0, 500).map((entry) => cleanText(entry, 120)).filter(Boolean);
    const ballCount = entries.reduce((sum, entry) => sum + pinballEntryCount(entry), 0);
    if (ballCount < 2) return { entries, ballCount, error: '공을 2개 이상 입력해 주세요.' };
    if (ballCount > 500) return { entries, ballCount, error: '공은 최대 500개까지 지원합니다.' };
    return { entries, ballCount, error: '' };
}

function sanitizePinballStandings(input) {
    if (!Array.isArray(input)) return [];
    return input.slice(0, 500).map((standing, index) => ({
        rank: Math.max(1, Math.min(500, Number.parseInt(standing?.rank, 10) || index + 1)),
        name: cleanText(standing?.name, 120),
        finished: standing?.finished === true
    })).filter((standing) => standing.name).sort((left, right) => left.rank - right.rank);
}

function publicPinballResult(input) {
    if (!input || typeof input !== 'object') return null;
    return {
        runId: cleanText(input.runId, 80),
        winner: cleanText(input.winner, 120),
        winners: (Array.isArray(input.winners) ? input.winners : [input.winner]).slice(0, 20).map(name => cleanText(name, 120)).filter(Boolean),
        completedAt: input.completedAt || null,
        standings: sanitizePinballStandings(input.standings)
    };
}

function publicPinballSession(record) {
    if (!record) {
        return {
            id: PINBALL_SESSION_ID,
            revision: 0,
            phase: 'idle',
            runId: '',
            command: null,
            entries: [],
            config: null,
            seed: '',
            ballCount: 0,
            result: null,
            history: [],
            updatedAt: null
        };
    }
    return {
        id: PINBALL_SESSION_ID,
        revision: Math.max(0, Number(record.revision) || 0),
        phase: ['idle', 'prepared', 'running', 'complete'].includes(record.phase) ? record.phase : 'idle',
        runId: cleanText(record.runId, 80),
        command: record.command && typeof record.command === 'object' ? {
            id: cleanText(record.command.id, 80),
            type: ['reset', 'prepare', 'start'].includes(record.command.type) ? record.command.type : 'reset',
            issuedAt: record.command.issuedAt || null
        } : null,
        entries: Array.isArray(record.entries) ? record.entries.map((entry) => cleanText(entry, 120)).filter(Boolean) : [],
        config: record.config ? sanitizePinballConfig(record.config) : null,
        seed: cleanText(record.seed, 96),
        ballCount: Math.max(0, Math.min(500, Number(record.ballCount) || 0)),
        result: publicPinballResult(record.result),
        history: Array.isArray(record.resultHistory)
            ? record.resultHistory.slice(0, 50).map(publicPinballResult).filter(Boolean)
            : [],
        updatedAt: record.updatedAt || null
    };
}

function sanitizeRecord(type, input = {}, current = {}) {
    const candidateId = cleanText(input.id || current.id || recordId(type.slice(0, 3)), 64)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '')
        .slice(0, 64);
    const base = {
        id: candidateId || recordId(type.slice(0, 3)),
        createdAt: current.createdAt || input.createdAt || null
    };
    if (type === 'vendor') {
        const paymentMethods = Array.isArray(input.paymentMethods)
            ? [...new Set(input.paymentMethods.filter((method) => Checkout.PAYMENT_METHODS.includes(method)))]
            : typeof input.paymentMethods === 'string'
                ? [...new Set(input.paymentMethods.split(',').map((method) => method.trim()).filter((method) => Checkout.PAYMENT_METHODS.includes(method)))]
                : Checkout.normalizeVendorPaymentMethods({ ...current, ...input });
        return {
            ...base,
            code: cleanText(input.code, 24).toUpperCase(),
            name: cleanText(input.name, 80),
            manager: cleanText(input.manager, 60),
            phone: cleanText(input.phone, 30),
            inquiryPhone: input.inquiryPhone === undefined ? Inquiry.inquiryPhone(current) : cleanText(input.inquiryPhone,30).replace(/[ -]/g,''),
            inquiryPhoneMode: input.inquiryPhoneMode === 'shared' ? 'shared' : input.inquiryPhoneMode === 'separate' || input.inquiryPhone !== undefined ? 'separate' : current.inquiryPhoneMode,
            kakaoUrl: Inquiry.kakaoUrl(input.kakaoUrl ?? current.kakaoUrl),
            ...(input.instagramId===undefined?{}:{instagramId:Instagram.normalize(input.instagramId)}),
            bankName: cleanText(input.bankName, 40),
            bankAccount: cleanText(input.bankAccount, 80),
            bankHolder: cleanText(input.bankHolder, 60),
            ...(input.businessRegistrationNumber !== undefined ? {businessRegistrationNumber: normalizeBusinessRegistrationNumber(input.businessRegistrationNumber)} : {}),
            paymentMethods,
            directoryRevision: Number(input.directoryRevision ?? current.directoryRevision) || 0,
            cardPaymentEnabled: paymentMethods.includes('card'),
            logoUrl: cleanText(input.logoUrl, 600),
            contributionRate: Number(input.contributionRate ?? current.contributionRate) === 0.5 ? 0.5 : 1,
            groupId: cleanText(input.groupId, 64),
            address: cleanText(input.address, 240),
            note: cleanText(input.note, 500),
            active: input.active !== false
        };
    }
    if (type === 'item') {
        return {
            ...base,
            lotNumber: Math.max(0, Number.parseInt(input.lotNumber, 10) || 0),
            vendorId: cleanText(input.vendorId, 64),
            vendorName: cleanText(input.vendorName, 80),
            teamName: cleanText(input.teamName, 60),
            groupId: cleanText(input.groupId, 64),
            category: cleanText(input.category, 60),
            points: numberValue(input.points),
            name: cleanText(input.name, 100),
            startPrice: Math.max(0, numberValue(input.startPrice)),
            soldPrice: Math.max(0, numberValue(input.soldPrice)),
            status: cleanText(input.status || 'waiting', 24),
            // Migrate an old sale only with its existing transfer approvals, never on a description edit.
            buyerSaleId: cleanText(input.status || 'waiting',24)==='sold'
                ? (current.status==='sold'?current.buyerSaleId:crypto.randomUUID()) : '',
            note: cleanText(input.note, 1000),
            photoUrl: cleanText(input.photoUrl, 600),
            winnerName: cleanText(input.winnerName, 80),
            winnerAlias: cleanText(input.winnerAlias, 80),
            winnerPhone: cleanText(input.winnerPhone, 30),
            attributes: input.attributes && typeof input.attributes === 'object' ? input.attributes : {}
        };
    }
    if (type === 'shipment') {
        return {
            ...base,
            itemId: cleanText(input.itemId, 64),
            itemName: cleanText(input.itemName, 100),
            itemLotNumber: Math.max(0, Number.parseInt(input.itemLotNumber, 10) || 0),
            itemVendorName: cleanText(input.itemVendorName, 80),
            vendorId: cleanText(input.vendorId, 64),
            recipientName: cleanText(input.recipientName, 80),
            recipientPhone: cleanText(input.recipientPhone, 30),
            address: cleanText(input.address, 300),
            method: cleanText(input.method || 'delivery', 30),
            carrier: cleanText(input.carrier, 80),
            trackingNumber: cleanText(input.trackingNumber, 100),
            cost: Math.max(0, numberValue(input.cost)),
            ...(input.shippingSupportDate ? {grossCost:Math.max(0,numberValue(input.grossCost)),shippingSupportAmount:Math.max(0,numberValue(input.shippingSupportAmount)),shippingSupportDate:cleanText(input.shippingSupportDate,10)} : {}),
            status: cleanText(input.status || 'pending', 30),
            note: cleanText(input.note, 500),
            bundleId: cleanText(input.bundleId, 80),
            destinationType: ['pickup', 'parge', 'dodosi', 'parcel'].includes(input.destinationType) ? input.destinationType : '',
            destinationId: cleanText(input.destinationId, 80),
            ...(input.destinationType==='pickup'&&input.pickupAddress?{pickupAddress:cleanText(input.pickupAddress,160)}:{}),
            pargeRegion: cleanText(input.pargeRegion, 80),
            pargeShop: cleanText(input.pargeShop, 120),
            paymentMethod: ['bank_transfer', 'card', 'on_site'].includes(input.paymentMethod) ? input.paymentMethod : '',
            bankSnapshot: input.bankSnapshot && typeof input.bankSnapshot === 'object' ? {
                bankName: cleanText(input.bankSnapshot.bankName,40), bankAccount: cleanText(input.bankSnapshot.bankAccount,80), bankHolder: cleanText(input.bankSnapshot.bankHolder,60)
            } : current.bankSnapshot || null,
            paymentStatus: Checkout.PAYMENT_STATUSES.includes(input.paymentStatus)
                ? input.paymentStatus
                : '',
            paymentRequestedAmount: Math.max(0, numberValue(input.paymentRequestedAmount)),
            shippingChangedAfterReport: Boolean(input.shippingChangedAfterReport),
            cardLinkCancellationRequired: Boolean(input.cardLinkCancellationRequired),
            retiredCardPaymentUrl: cleanText(input.retiredCardPaymentUrl, 1000),
            retiredCardNoticeMethod: input.retiredCardNoticeMethod === 'external' ? 'external' : 'link',
            cardCancellationVersion: cleanText(input.cardCancellationVersion, 80),
            paymentMethodPrevious: cleanText(input.paymentMethodPrevious, 30),
            paymentMethodChangedAt: cleanText(input.paymentMethodChangedAt, 80),
            destinationRevisionId: cleanText(input.destinationRevisionId,80),
            paymentConfirmedAmount: Math.max(0, numberValue(input.paymentConfirmedAmount)),
            paymentConfirmedAt: cleanText(input.paymentConfirmedAt, 80),
            paymentConfirmationRequestId: cleanText(input.paymentConfirmationRequestId, 80),
            cardPaymentUrl: cleanText(input.cardPaymentUrl, 1000),
            cardNoticeMethod: input.cardNoticeMethod === 'external' ? 'external' : 'link',
            cardLinkPreparedAt: cleanText(input.cardLinkPreparedAt, 80),
            cardLinkRequestId: cleanText(input.cardLinkRequestId, 80),
            buyerPaymentReportedAt: cleanText(input.buyerPaymentReportedAt, 80),
            buyerPaymentReportRequestId: cleanText(input.buyerPaymentReportRequestId, 80),
            buyerSubmittedAt: cleanText(input.buyerSubmittedAt, 80),
            destinationRegisteredAt: cleanText(input.destinationRegisteredAt, 80),
            buyerRequestId: cleanText(input.buyerRequestId, 80)
        };
    }
    if (type === 'asset') {
        return {
            ...base,
            name: cleanText(input.name, 80),
            kind: ['banner', 'sponsor', 'vendor', 'dice'].includes(input.kind) ? input.kind : 'banner',
            page: ['1', '2', 'all'].includes(String(input.page)) ? String(input.page) : 'all',
            targetName: cleanText(input.targetName, 80),
            imageUrl: cleanText(input.imageUrl, 600),
            linkUrl: cleanText(input.linkUrl, 600),
            sortOrder: Math.max(0, Math.min(9999, Number.parseInt(input.sortOrder, 10) || 0)),
            active: booleanValue(input.active)
        };
    }
    throw new Error('Unsupported record type');
}

function rawItemBidLog(item = {}) {
    const raw = item.bidLog ?? item.bid_log ?? item.attributes?.bid_log ?? [];
    if (Array.isArray(raw)) return raw.slice(-100);
    if (typeof raw !== 'string') return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.slice(-100) : [];
    } catch (_) {
        return [];
    }
}

function contributionAmountForItem(item = {}, atMs = Date.now()) {
    const soldPrice = Math.max(0, Number(item.soldPrice) || 0);
    const attributes = item.attributes && typeof item.attributes === 'object' ? item.attributes : {};
    const audienceEffectiveAt = Date.parse(String(attributes.audience_contribution_effective_at || ''));
    const audienceContribution = Number(attributes.audience_contribution_amount);
    if (Number.isFinite(audienceEffectiveAt) && audienceEffectiveAt <= atMs && Number.isFinite(audienceContribution) && audienceContribution >= 0) {
        return audienceContribution;
    }
    const effectiveAt = Date.parse(String(attributes.crewart_contribution_effective_at || ''));
    const contribution = Number(attributes.crewart_contribution_amount);
    if (Number.isFinite(effectiveAt) && effectiveAt <= atMs && Number.isFinite(contribution) && contribution >= 0) {
        return contribution;
    }
    return soldPrice;
}

function itemHouseKey(item = {}) {
    const key = cleanText(item.attributes?.crewart_house_key || item.crewartHouseKey, 8).toUpperCase();
    return ['R', 'G', 'B', 'Y'].includes(key) ? key : '';
}

function liveHighestHouseBid(item = {}) {
    if (item.status !== 'live') return null;
    const bids = rawItemBidLog(item)
        .map((bid, index) => {
            const amount = Math.max(0, Number(bid?.amount) || 0);
            const explicitAmountWon = Number(bid?.amount_won ?? bid?.amountWon);
            return {
                bid,
                index,
                amount: Number.isFinite(explicitAmountWon) && explicitAmountWon >= 0
                    ? explicitAmountWon
                    : amount * 10000
            };
        })
        .sort((left, right) => right.amount - left.amount || left.index - right.index);
    const top = bids[0];
    if (!top?.amount) return null;
    const houseKey = cleanText(top.bid?.crewart_house_key || top.bid?.crewartHouseKey, 8).toUpperCase();
    return ['R', 'G', 'B', 'Y'].includes(houseKey) ? { houseKey, amount: top.amount } : null;
}

function crewartHouseTotals(items = [], atMs = Date.now()) {
    const totals = { R: 0, G: 0, B: 0, Y: 0 };
    for (const item of Array.isArray(items) ? items : []) {
        if (item.status === 'sold') {
            const houseKey = itemHouseKey(item);
            if (houseKey) totals[houseKey] += contributionAmountForItem(item, atMs);
            continue;
        }
        const live = liveHighestHouseBid(item);
        if (live) totals[live.houseKey] += live.amount;
    }
    return totals;
}

function crewartAssignmentWeights(items = [], atMs = Date.now()) {
    const totals = crewartHouseTotals(items, atMs);
    const values = Object.values(totals);
    if (!values.some((value) => value > 0)) return { R: 25, G: 25, B: 25, Y: 25 };
    const slots = [0, 10, 30, 60];
    const rows = Object.keys(totals)
        .map((houseKey) => ({ houseKey, amount: totals[houseKey] }))
        .sort((left, right) => right.amount - left.amount || left.houseKey.localeCompare(right.houseKey));
    const weights = {};
    for (let cursor = 0; cursor < rows.length;) {
        let end = cursor + 1;
        while (end < rows.length && rows[end].amount === rows[cursor].amount) end += 1;
        const sharedWeight = slots.slice(cursor, end).reduce((sum, weight) => sum + weight, 0) / (end - cursor);
        for (let index = cursor; index < end; index += 1) weights[rows[index].houseKey] = sharedWeight;
        cursor = end;
    }
    return weights;
}

function chooseCrewartRouletteMultiplier(randomInt = crypto.randomInt) {
    let cursor = randomInt(100);
    for (const outcome of CREWART_ROULETTE_OUTCOMES) {
        cursor -= outcome.weight;
        if (cursor < 0) return outcome.multiplier;
    }
    return 1;
}

function floorContribution(amount, multiplier) {
    return Math.max(0, Math.floor((Math.max(0, Number(amount) || 0) * multiplier) / 10000) * 10000);
}

function phoneFromBid(bid = {}) {
    const explicit = normalizePhone(
        bid.phone || bid.bidder_phone || bid.bidderPhone || bid.phone_number || bid.phoneNumber || ''
    );
    if (explicit) return explicit;
    const text = String(bid.name || bid.bidder || bid.winner || '');
    return extractMobilePhone(text);
}

async function bidderMemberKey(bid, bandMembership) {
    if (typeof bandMembership?.resolveMemberSubject !== 'function') return '';
    const bidderKey = cleanText(bid?.bidder_key || bid?.bidderKey || '', 80);
    try {
        return cleanText(await bandMembership.resolveMemberSubject({
            phone: phoneFromBid(bid),
            bandMemberKey: bidderKey,
            displayName: bid?.name || bid?.bidder || bid?.winner || ''
        }), 80);
    } catch (_) {
        return '';
    }
}

function winningBid(item, requireWinnerMatch = false) {
    const bids = rawItemBidLog(item);
    if (!bids.length) return null;
    const winnerValues = [item?.winnerAlias, item?.winnerName]
        .map((value) => cleanText(value, 80).toLowerCase())
        .filter(Boolean);
    const matches = bids.filter((bid) => {
        const name = cleanText(bid?.name || bid?.bidder || bid?.winner, 80).toLowerCase();
        const key = cleanText(bid?.bidder_key || bid?.bidderKey, 80).toLowerCase();
        return winnerValues.includes(name) || winnerValues.includes(key);
    });
    const candidates = matches.length ? matches : bids;
    if (requireWinnerMatch && winnerValues.length && !matches.length) return null;
    return candidates
        .map((bid, index) => ({ bid, index, amount: Math.max(0, Number(bid?.amount) || 0) }))
        .sort((left, right) => right.amount - left.amount || right.index - left.index)[0]?.bid || null;
}

async function winnerMemberKey(item, bandMembership) {
    if (typeof bandMembership?.resolveMemberSubject !== 'function') return '';
    const winnerBid = winningBid(item);
    if (!winnerBid) return '';
    return bidderMemberKey({ ...winnerBid, phone: item?.winnerPhone || phoneFromBid(winnerBid) }, bandMembership);
}

function winnerHouseSnapshot(item) {
    const bid = winningBid(item);
    const houseKey = cleanText(bid?.crewart_house_key || bid?.crewartHouseKey, 8).toUpperCase();
    if (!['R', 'G', 'B', 'Y'].includes(houseKey)) return null;
    return {
        houseKey,
        source: cleanText(bid?.crewart_house_source || bid?.crewartHouseSource, 16) === 'survey' ? 'survey' : 'random'
    };
}

function phoneParityCompetitionEnabled(channel) {
    const competition = channel?.audienceCompetition || {};
    return competition.enabled === true
        && competition.assignment === 'phone-parity'
        && competition.metric === 'soldPrice';
}

function mergeChannelBroadcastState(channel, current = {}, patch = {}) {
    const defaults = require('./public/broadcast-profiles').defaultState(channel);
    const next = { ...defaults, ...(current || {}), ...(patch || {}) };
    // Theme geometry has an explicit scoped save below. Generic settings and
    // auction transitions can carry stale state and must not replace its map.
    next.themeLayoutPlacements = current?.themeLayoutPlacements || {};
    if (defaults.layoutPlacements) {
        const placements = Object.prototype.hasOwnProperty.call(patch, 'layoutPlacements') ? patch.layoutPlacements : current.layoutPlacements;
        next.layoutPlacements = { ...defaults.layoutPlacements, ...(placements || {}) };
    }
    // Selection has its own atomic endpoint; older settings panels cannot reset it.
    next.bannerSelectionConfigured = current.bannerSelectionConfigured === true;
    next.selectedBannerIds = current.selectedBannerIds || [];
    if (next.bannerSelectionConfigured) {
        next.page1BannerOn = next.page2BannerOn = next.selectedBannerIds.length > 0;
        next.page1BannerUrl = next.page2BannerUrl = '';
    }
    if (channel?.broadcastProfile !== 'basic-dice') return next;
    const owns = (key) => Object.prototype.hasOwnProperty.call(patch || {}, key);
    const tickerText = owns('page1Ticker')
        ? patch.page1Ticker
        : owns('page2Ticker')
            ? patch.page2Ticker
            : owns('ticker')
                ? patch.ticker
                : current.page1Ticker || current.page2Ticker || '';
    const tickerInterval = owns('page1TickerInterval')
        ? patch.page1TickerInterval
        : owns('page2TickerInterval')
            ? patch.page2TickerInterval
            : current.page1TickerInterval || current.page2TickerInterval || 5;
    return {
        ...next,
        page1Ticker: tickerText,
        page2Ticker: tickerText,
        page1TickerInterval: tickerInterval,
        page2TickerInterval: tickerInterval
    };
}

async function resolveWinnerPhone(item, bandMembership, vendors) {
    const bid = winningBid(item, true) || {};
    const explicit = normalizePhone(item?.winnerPhone || phoneFromBid(bid))
        || phoneFromBid({ name: `${item?.winnerAlias || ''} ${item?.winnerName || ''}` });
    if (explicit) return explicit;
    if (typeof bandMembership?.resolveMemberIdentity === 'function') try {
        const identity = await bandMembership.resolveMemberIdentity({
            bandMemberKey: bid?.bidder_key || bid?.bidderKey || '',
            displayName: bid?.name || bid?.bidder || item?.winnerAlias || item?.winnerName || '',
            requireMemberKey: true
        });
        const phone = normalizePhone(identity?.phone);
        if (phone) return phone;
    } catch (_) { /* A registered business contact can still resolve a new sale. */ }
    if (!Array.isArray(vendors)) return '';
    if (rawItemBidLog(item).length && !winningBid(item, true)) return '';
    return registeredVendorBuyerPhone(item, vendors);
}

async function resolvePhoneParityWinner(item, bandMembership) {
    const phone = await resolveWinnerPhone(item, bandMembership);
    if (phone) {
        const lastDigit = Number.parseInt(phone.slice(-1), 10);
        if (Number.isInteger(lastDigit)) {
            return { groupKey: lastDigit % 2 === 0 ? 'even' : 'odd', source: 'phone' };
        }
    }
    // A BAND profile can temporarily be absent from the membership mirror (for
    // example the leader account or a just-joined member). Keep that bidder on
    // one stable side instead of dropping the live score entirely. A later
    // resolvable phone always wins over this fallback.
    const bid = winningBid(item) || {};
    const stableKey = cleanText(
        bid?.bidder_key || bid?.bidderKey || bid?.name || bid?.bidder
            || item?.winnerAlias || item?.winnerName || '',
        160
    );
    if (!stableKey) return null;
    const parity = crypto.createHash('sha256').update(`phone-parity:${stableKey}`).digest()[0] % 2;
    return { groupKey: parity === 0 ? 'even' : 'odd', source: 'fallback' };
}

async function enrichPhoneParityBidderGroups(channel, item, bandMembership) {
    if (!phoneParityCompetitionEnabled(channel)) return item;
    const bids = rawItemBidLog(item);
    if (!bids.length) return item;
    const winning = winningBid({ ...item, bidLog: bids });
    const winnerIndex = Math.max(0, bids.indexOf(winning));
    const assignment = await resolvePhoneParityWinner({
        ...item,
        winnerAlias: winning?.bidder_key || winning?.bidderKey || winning?.name || '',
        winnerName: winning?.name || winning?.bidder || '',
        bidLog: [winning]
    }, bandMembership);
    return {
        ...item,
        bidLog: bids.map((bid, index) => {
            if (index !== winnerIndex) return bid;
            if (!['odd', 'even'].includes(assignment?.groupKey)) return bid;
            return {
                ...bid,
                audience_group_key: assignment.groupKey,
                audience_group_source: assignment.source === 'phone' ? 'phone' : 'fallback'
            };
        }),
        ...(item.status === 'sold' && !['odd', 'even'].includes(cleanText(item.attributes?.audience_group_key, 16).toLowerCase())
            ? {
                attributes: {
                    ...(item.attributes || {}),
                    audience_group_key: assignment?.groupKey || '',
                    audience_group_source: assignment?.source || ''
                }
            }
            : {})
    };
}

function normalizedDiceFace(value) {
    const face = Number.parseInt(value, 10);
    return Number.isInteger(face) && face >= 1 && face <= 6 ? face : 1;
}

async function enrichCrewartBidderHouses(channel, item, crewartHouseService, bandMembership, audienceSession, houseWeights, logger = console) {
    const competition = channel?.audienceCompetition || {};
    if (
        competition.enabled !== true
        || competition.assignment !== 'survey-random'
        || !crewartHouseService
    ) return item;

    const bids = rawItemBidLog(item);
    if (!bids.length) return item;
    const inputs = await Promise.all(bids.map(async (bid, index) => {
        const bidderKey = cleanText(bid?.bidder_key || bid?.bidderKey || '', 80);
        const explicitMemberKey = cleanText(
            bid?.member_key || bid?.memberKey || bid?.band_member_key || bid?.bandMemberKey || '',
            80
        );
        const phone = phoneFromBid(bid);
        const resolvedMemberKey = phone ? '' : await bidderMemberKey(bid, bandMembership);
        return {
            channelId: channel.id,
            itemId: item.id,
            sessionId: cleanText(audienceSession?.audienceSessionId, 80),
            lockedAt: cleanText(audienceSession?.audienceSessionLockedAt, 80),
            assignmentSequence: Math.max(0, Number.parseInt(bid?.bid_sequence || bid?.bidSequence, 10) || 0),
            memberKey: phone ? '' : (explicitMemberKey || resolvedMemberKey || (/^member_[a-z0-9_-]+$/i.test(bidderKey) ? bidderKey : '')),
            phone,
            winnerName: bid?.name || bid?.bidder || bid?.winner || '',
            winnerAlias: bidderKey || bid?.name || `bidder-${index + 1}`,
            houseWeights
        };
    }));

    try {
        const assignments = typeof crewartHouseService.resolveBidderAssignments === 'function'
            ? await crewartHouseService.resolveBidderAssignments(inputs)
            : await Promise.all(inputs.map((input) => crewartHouseService.resolveWinnerAssignment(input)));
        return {
            ...item,
            bidLog: bids.map((bid, index) => {
                const assignment = assignments[index];
                const houseKey = cleanText(assignment?.houseKey, 8).toUpperCase();
                if (!['R', 'G', 'B', 'Y'].includes(houseKey)) return bid;
                return {
                    ...bid,
                    crewart_house_key: houseKey,
                    crewart_house_source: assignment?.source === 'survey' ? 'survey' : 'random'
                };
            })
        };
    } catch (error) {
        logger.warn?.('[platform] live bidder house assignment unavailable', error?.message || error);
        return item;
    }
}

function audienceCompetitionEnabled(channel) {
    const competition = channel?.audienceCompetition || {};
    return competition.enabled === true
        && competition.assignment === 'survey-random'
        && competition.metric === 'soldPrice';
}

function publicBidderKey(value) {
    const raw = cleanText(value, 160);
    return raw ? `bidder_${crypto.createHash('sha256').update(raw).digest('base64url').slice(0, 18)}` : '';
}

// P2 and P3 must distinguish namesakes using the same channel-scoped identity.
function publicBroadcastWinner(item, channelId, sessionSecret, requireExplicitWinner = false) {
    const winner = winningBid(item);
    const alias = cleanText(item.winnerAlias || item.winnerName, 160);
    // An unnamed manual award must not promote the last high bidder to RTB's leaderboard.
    if (requireExplicitWinner && !alias) return { winnerAlias: '', winnerPublicKey: '' };
    const matchingBid = !alias || [winner?.bidder_key, winner?.bidderKey, winner?.name, winner?.bidder].includes(alias) ? winner : null;
    const buyerIdentity = normalizePhone(item.winnerPhone) || phoneFromBid({name: alias}) || phoneFromBid(matchingBid || {}) || cleanText(matchingBid?.bidder_key || matchingBid?.bidderKey || alias, 160);
    const privateKey = cleanText(matchingBid?.bidder_key || matchingBid?.bidderKey, 160);
    const name = [item.winnerName, matchingBid?.name, matchingBid?.bidder, item.winnerAlias]
        .find(value => value && cleanText(value, 160) !== privateKey);
    return {
        winnerAlias: name ? BroadcastIdentity.label(publicBidderName(name), publicBidderName(matchingBid?.region)).slice(0,80) : '',
        winnerPublicKey: buyerIdentity ? 'buyer_' + crypto.createHmac('sha256', sessionSecret).update(channelId + ':' + buyerIdentity).digest('base64url').slice(0,24) : ''
    };
}

function projectsLiveBid(theme) {
    return theme === 'material-rtb-signal';
}

function currentAuctionBid(items, channelId, state) {
    if (state?.mode !== 'live') return null;
    const active = BroadcastStandby.view(state, items, channelId).item;
    if (active?.status !== 'live' || /(?:^|\|)\s*sale_mode\s*:\s*(?:quiz|buy_now)\s*(?:\||$)/i.test(active.attributes?.checklist || active.checklist || '')) return null;
    const top = BroadcastSummary.leadingBid(rawItemBidLog(active));
    return top?.won > 0 ? { active, top } : null;
}

function publicVendorLeaders(items, channelId, state, vendors) {
    const vendorName = item => vendors.get(item.vendorId)?.name || item.vendorName;
    const records = items.map(item => ({
        id: item.id, channelId: item.channelId, updatedAt: item.updatedAt, status: item.status,
        name: item.name, auctionKind: item.attributes?.auctionKind,
        vendorId: item.vendorId, vendorName: vendorName(item), soldPrice: item.soldPrice
    }));
    const bid = currentAuctionBid(items, channelId, state);
    const live = bid && {
        id: bid.active.id, channelId, vendorId: bid.active.vendorId,
        vendorName: vendorName(bid.active), soldPrice: bid.top.won
    };
    return BroadcastSummary.projectedVendors(records, channelId, live);
}

function publicBuyerLeaders(items, channelId, sessionSecret, state, theme) {
    const rtb = projectsLiveBid(theme);
    if (!rtb && theme !== 'material-clab-throne') return null;
    // Preserve P2's active-item-only contract. The other lots, bid logs and keys stay on the server.
    const records = items.map(item => ({
        id: item.id, channelId: item.channelId, updatedAt: item.updatedAt, status: item.status, soldPrice: item.soldPrice,
        ...(Number(item.soldPrice) > 0 ? publicBroadcastWinner(item, channelId, sessionSecret, rtb) : {})
    }));
    // C-LAB mirrors the two settled P3 rankings. RTB projects the active bidder.
    if (!rtb) {
        const { amount, count } = BroadcastSummary.buyerLeaders(records, channelId);
        return {
            amount: amount.map(({name, total}) => ({name, total})),
            count: count.map(({name, count}) => ({name, count}))
        };
    }
    let live = null;
    const projection = currentAuctionBid(items, channelId, state);
    if (projection) {
        const { active, top } = projection;
        const bid = top.bid;
        // Resolve identity from the leading bid alone, never a previous award on a reopened lot.
        const identity = publicBroadcastWinner({
            winnerAlias: bid.name || bid.bidder || bid.winner, bidLog: [bid], winnerPhone: phoneFromBid(bid)
        }, channelId, sessionSecret, true);
        if (identity.winnerAlias) live = {id:active.id, channelId, soldPrice:top.won, ...identity};
    }
    return BroadcastSummary.projectedTop(records, channelId, live);
}

function validateRecord(type, record, workspace) {
    const errors = [];
    if (['item','shipment'].includes(type) && workspace.vendors.some(v=>v.id===record.vendorId&&v.active===false&&v.nationalAssignmentReleasedAt)) {
        errors.push('다른 방송일로 배정된 업체입니다. 업체의 방송일을 다시 확인해 주세요.');
    }
    if (type === 'vendor') {
        if (!record.name) errors.push('업체명을 입력해 주세요.');
        if (record.groupId && !workspace.groups?.some((group) => group.id === record.groupId)) errors.push('이 채널에 등록되지 않은 그룹입니다.');
        if (record.code && workspace.vendors.some((vendor) => vendor.code === record.code && vendor.id !== record.id)) {
            errors.push('이 채널에서 이미 사용 중인 업체 코드입니다.');
        }
    }
    if (type === 'item') {
        if (!record.name) errors.push('개체명을 입력해 주세요.');
        if (!record.lotNumber) errors.push('경매 번호를 입력해 주세요.');
        if (record.vendorId && !workspace.vendors.some((vendor) => vendor.id === record.vendorId)) {
            errors.push('이 채널에 등록되지 않은 업체입니다.');
        }
        if (record.groupId && !workspace.groups?.some((group) => group.id === record.groupId)) errors.push('이 채널에 등록되지 않은 그룹입니다.');
        if (AuctionRounds.currentItems(workspace.items).some((item) => item.lotNumber === record.lotNumber && item.id !== record.id)) {
            errors.push('이 채널에서 이미 사용 중인 경매 번호입니다.');
        }
    }
    if (type === 'shipment') {
        const item = workspace.items.find((entry) => entry.id === record.itemId);
        if (!item && !record.itemName) errors.push('이 채널에 등록된 개체를 선택해 주세요.');
        if (record.vendorId && !workspace.vendors.some((vendor) => vendor.id === record.vendorId)) {
            errors.push('이 채널에 등록되지 않은 업체입니다.');
        }
        if (record.itemId && workspace.shipments.some((shipment) => shipment.itemId === record.itemId && shipment.id !== record.id)) {
            errors.push('이 개체의 배송 정보가 이미 등록되어 있습니다.');
        }
    }
    if (type === 'asset') {
        if (!record.name) errors.push('자산 이름을 입력해 주세요.');
        if (!record.imageUrl) errors.push('이미지 URL을 입력해 주세요.');
        if (record.kind === 'vendor' && !record.targetName) errors.push('로고를 연결할 업체명을 입력해 주세요.');
        if (record.kind === 'dice' && !/^[1-6]$/.test(record.targetName)) errors.push('주사위 영상은 눈금 1~6 중 하나에 연결해 주세요.');
    }
    return errors;
}

function isSoldItem(item = {}) {
    return cleanText(item.status, 24) === 'sold' || Number(item.soldPrice) > 0;
}

function startsNewAuctionLifecycle(item = {}, requestedStatus = '') {
    return cleanText(item.status, 24) === 'sold' && ['waiting', 'live'].includes(requestedStatus);
}

function storedWinnerPhone(item = {}) {
    return normalizePhone(item.winnerPhone)
        || phoneFromBid(winningBid(item, true) || {})
        || phoneFromBid({ name: `${item.winnerAlias || ''} ${item.winnerName || ''}` });
}

function buyerDisplayName(item = {}) {
    return contactDisplayName(item.winnerName || item.winnerAlias || winningBid(item)?.name || '낙찰자') || '낙찰자';
}

function maskBuyerName(value) {
    const name = cleanText(value, 80);
    if (name.length <= 1) return name;
    if (name.length === 2) return `${name[0]}*`;
    return `${name[0]}${'*'.repeat(Math.min(3, name.length - 2))}${name.at(-1)}`;
}

function stableBuyerId(prefix, value) {
    return `${prefix}_${crypto.createHash('sha256').update(String(value || '')).digest('base64url').slice(0, 20)}`;
}

function vendorKeyForItem(item = {}) {
    return cleanText(item.vendorId || item.vendorName, 80);
}

function buyerSmsItemSummary(items = [], limit = 4) {
    const names = items.map((item) => cleanText(item?.name || `LOT ${Math.max(0, Number(item?.lotNumber) || 0)}`, 100))
        .filter(Boolean);
    const visible = names.slice(0, limit).join('·');
    return names.length > limit ? `${visible} 외 ${names.length - limit}개` : visible || '낙찰 개체';
}

function buyerShippingSms({ name, vendorName, context, payload, buyerUrl }) {
    const paidItemIds = new Set(context.shipments
        .filter((shipment) => shipment.paymentStatus === 'paid' && shipment.paymentConfirmedAt)
        .map((shipment) => shipment.itemId));
    const paidItems = context.bundleItems.filter((item) => paidItemIds.has(item.id));
    const openItems = context.bundleItems.filter((item) => !paidItemIds.has(item.id));
    const additionalWin = payload.payment.confirmedAmount > 0 && openItems.length > 0;
    const additionalPayment = payload.payment.confirmedAmount > 0 && payload.payment.additionalDue > 0;
    const additional = additionalWin || additionalPayment;
    const paid = payload.payment.status === 'paid';
    const submitted = Boolean(payload.submittedAt);
    const itemSummary = buyerSmsItemSummary(additional && openItems.length ? openItems : context.bundleItems);
    let mode = 'initial';
    let lines;

    if (additional) {
        mode = 'additional';
        lines = [
            additionalWin
                ? `${name}님, ${vendorName} ${itemSummary} 추가 낙찰 감사합니다.`
                : `${name}님, ${vendorName} 추가 결제 안내입니다.`,
            paidItems.length ? `기존 결제 완료: ${buyerSmsItemSummary(paidItems)}` : '',
            `추가 결제 금액: ${payload.payment.additionalDue.toLocaleString('ko-KR')}원`,
            '아래 링크에서 배송 내역을 확인해 주세요.',
            '방송 중 통화가 어렵습니다. 결제 후 문자 남겨 주세요.',
            buyerUrl.toString()
        ];
    } else if (paid) {
        mode = 'paid';
        lines = [
            `${name}님, ${vendorName} ${itemSummary} 결제 완료 내역입니다.`,
            '아래 링크에서 배송 내역을 확인할 수 있습니다.',
            buyerUrl.toString()
        ];
    } else if (submitted) {
        mode = 'submitted';
        lines = [
            `${name}님, ${vendorName} ${itemSummary} 낙찰 안내입니다.`,
            '배송·결제 정보가 저장되었습니다. 아래 링크에서 확인해 주세요.',
            '방송 중 통화가 어렵습니다. 결제 후 문자 남겨 주세요.',
            buyerUrl.toString()
        ];
    } else {
        lines = [
            `${name}님, ${vendorName} ${itemSummary} 낙찰 감사합니다.`,
            '배송지와 결제 방법은 아래 링크에서 선택해 주세요.',
            '방송 중 통화가 어렵습니다. 결제 후 문자 남겨 주세요.',
            buyerUrl.toString()
        ];
    }
    return { mode, message: lines.filter(Boolean).join('\n'), itemSummary };
}

function requestOrigin(req) {
    const protocol = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim()
        || (req.socket?.encrypted ? 'https' : 'http');
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    return host ? `${protocol}://${host}` : '';
}

function sanitizePargeRates(payload = FALLBACK_PARGE_RATES) {
    const groups = payload?.data && typeof payload.data === 'object' ? payload.data : {};
    return Object.entries(groups).slice(0, 20).map(([region, rows]) => ({
        region: cleanText(region, 80),
        shops: (Array.isArray(rows) ? rows : []).slice(0, 300).map((row) => ({
            name: cleanText(row?.shop, 120),
            baseCost: Math.max(0, Math.round(Number(row?.cost) || 0))
        })).filter((row) => row.name && row.baseCost > 0)
    })).filter((group) => group.region && group.shops.length);
}

function selectedPargeRate(groups, region, shop) {
    const group = (groups || []).find((entry) => entry.region === region);
    return group?.shops?.find((entry) => entry.name === shop) || null;
}

function buyerShippingCost(selection, itemCount, channel, pargeRates) {
    if (!selection || selection.destinationType !== 'parge') return 0;
    const rate = selectedPargeRate(pargeRates, selection.pargeRegion, selection.pargeShop);
    if (!rate) return 0;
    const count = Math.max(1, Number.parseInt(itemCount, 10) || 1);
    const isJeju = String(selection.pargeRegion || '').includes('제주');
    const extraFee = isJeju
        ? Number(channel?.shippingDefaults?.pargeJejuAdditionalFee) || 4000
        : Number(channel?.shippingDefaults?.pargeAdditionalFee) || 7000;
    return rate.baseCost + Math.max(0, count - 1) * extraFee;
}

function createPlatformApi({
    repository,
    logger = console,
    refreshShippingRateFn = refreshShippingRate,
    crewartHouseService = null,
    bandMembership = null,
    notificationService = null,
    deliverySchedules = null,
    legacyShippingHistory = null,
    buyerAccountConfig = require('./buyer-account-auth').configFromEnv(),
    buyerAccountFetch = globalThis.fetch,
    buyerAccountNow = Date.now,
    entryPhotoStorage = null,
    vendorLogoStorage = null,
    mediaUrlReplacer = undefined,
    entryPhotoProcessor = require('./entry-photo-codec').createEntryPhotoProcessor(),
    entryPhotoMaxBytes = 100000000,
    feedleImporter = require('./feedle-import').createImporter(),
    checkoutTestDeliveryChannels = process.env.CREO_CHECKOUT_TEST_DELIVERY_CHANNELS || '',
    diceRoll = null,
    diceRandomInt = (maximum) => crypto.randomInt(maximum),
    adminSessionSecret = process.env.CREO_ADMIN_SECRET || crypto.randomBytes(32).toString('hex'),
    adminSessionTtlMs = ADMIN_SESSION_TTL_MS,
    operatorPasswordHash = process.env.CREO_OPERATOR_PASSWORD_HASH || '',
    bookingNow = Date.now,
    vendorAccessOrigin = process.env.CREO_VENDOR_ORIGIN || 'https://creok.onrender.com',
    vendorAccessNow = Date.now,
    talkNow = Date.now,
    vendorAccessSecret = adminSessionSecret,
    itemSheetGoogle = null
} = {}) {
    if (!repository) throw new Error('repository is required');
    const countdownStartNotice = require('./countdown-start-notice').createCountdownStartNotice({now:bookingNow});
    const replyJson = (res, status, value, headers) => writeJson(res, status, value, headers, mediaUrlReplacer);
    const testDeliveryChannels = new Set(String(checkoutTestDeliveryChannels).split(',').map(id => id.trim()).filter(id => /^checkout-test-[a-f0-9]{16}$/.test(id)));
    const carrierRequests=require('./carrier-requests').createCarrierRequests({repository,notificationService,now:vendorAccessNow,origin:vendorAccessOrigin,rates:pargeRates,canNotify:id=>!id.startsWith('checkout-test-')||testDeliveryChannels.has(id),resolveContext:token=>buyerBundleContext(token,{operatorAccess:true}),locked:async context=>!CheckoutRounds.open(context.channel)||ownCheckoutShipments(context).some(destinationChangeLocked)||Boolean(await pendingCheckoutChange(context)),touch:id=>{touchCheckout(id);touchChannel(id);}});
    const vendorDirectory = require('./vendor-directory').createVendorDirectory(repository);
    const numberLabelPlans = require('./number-label-plans').create({repository,lock:withMutationLock});
    const nationalRounds = NationalRounds.createNationalRoundOperations({repository,directory:vendorDirectory,lock:withMutationLock,touch:touchChannel,now:bookingNow});
    const pargeDispatch = require('./parge-dispatch').createPargeDispatch({
        readSender: id => repository.getRecord(id,'setting','parge-sender'),
        writeSender: (id,sender) => repository.upsertRecord(id,'setting',{id:'parge-sender',channelId:id,...sender}),
        read: async id => (await repository.getRecord(id,'setting','parge-dispatch'))?.records || [],
        write: (id,records,notices=[]) => repository.upsertRows([{key:channelKey(id,'setting','parge-dispatch'),value:JSON.stringify({id:'parge-dispatch',channelId:id,records})},...notices.map(n=>({key:channelKey(id,'notification',n.id),value:JSON.stringify(n)}))]),
        notifications:notificationService,
        notificationRows:id=>repository.listRecords(id,'notification'),
        estimate:async(id,g,item,order)=>{
            if(!deliverySchedules)return null;
            const channel=(await repository.getCatalog()).channels.find(c=>c.id===id);
            const auctionDate=item.attributes?.broadcastDate||item.broadcastDate||channel?.shippingDefaults?.deliverySchedule?.auctionDate;
            return deliverySchedules.estimate({...channel,shippingDefaults:{...channel?.shippingDefaults,deliverySchedule:{...channel?.shippingDefaults?.deliverySchedule,enabled:true,auctionDate,...(order.dispatchDate?{pargeDispatchDate:order.dispatchDate}:{})}}},{destinationType:'parge',pargeRegion:g.region,pargeShop:g.shop});
        },
        workspace:async id=>OperationRounds.scopeWorkspace((await repository.getCatalog()).channels.find(c=>c.id===id),await workspace(id)),
        shops: async () => require('./public/parge-dispatch-core').shopNames(await pargeRates()),
        lock: (id,work) => withMutationLock(`channel:${id}`,work)
    });
    const saveVendorLogo = require('./vendor-logo').createVendorLogo(vendorLogoStorage);
    const vendorEntries = require('./vendor-entries').createVendorEntries(repository, {
        resolveMediaUrl: value => entryPhotoStorage ? entryPhotoStorage.resolve(value) : value,
        maxMediaBytes: entryPhotoMaxBytes, now: bookingNow
    });
    const organizerAccess = require('./organizer-access').createOrganizerAccess(repository);
    const Booking = require('./broadcast-booking');
    const nationalParticipation=require('./national-vendor-participation').createNationalVendorParticipation({repository,directory:vendorDirectory,now:bookingNow,touch:touchChannel,lock:withMutationLock});
    const booking = require('./national-broadcast').createBookingRouter(repository, {
        entries:vendorEntries,
        contextForVendor:async(channel,vendor)=>({channel,vendor,profile:await vendorDirectory.profileFor(channel.id,vendor.id),catalog:await loadCatalog()}),
        now: bookingNow, notificationService,
        withParticipation:(context,input,commit,state)=>input.type==='participation'||(input.type==='panel-assignment'&&input.quantity===0)
            ?nationalParticipation.setParticipation(input.vendorId,state,commit,input.type==='panel-assignment'?input.date:null)
            :input.type==='region'
            ?nationalParticipation.reassign(input.vendorId,input.region,commit)
            :nationalParticipation.transaction(async stage=>commit(await stage(['panel-assignment','guest-assignment'].includes(input.type)?context.vendors.find(v=>v.id===input.vendorId):context.vendor,{date:input.date}))),
        entriesFor: async context => context.profile
            ? (await vendorEntries.read(context)).entries.filter(e => e.channelId === context.channel.id && e.channelVendorId === context.vendor.id)
            : []
    });
    async function requireOrganizer(req,res,channelId){
        if(await isAdmin(req))return true;
        const access=await organizerAccess.resolve(req.headers['x-creo-organizer']);
        if(access?.channelId===channelId)return true;
        replyJson(res,401,{error:'주관사 전용 링크를 다시 확인해 주세요.'});return false;
    }
    const bannerLibrary = require('./shared-banner-library').createSharedBannerLibrary(repository);
    const sessionSecret = String(adminSessionSecret || crypto.randomBytes(32).toString('hex'));
    const operatorPassword = require('./operator-password').createOperatorPassword(operatorPasswordHash);
    const adminCookieSecret = operatorPassword.sessionSecret(sessionSecret);
    const buyerLinkAccess = require('./buyer-link-access').createBuyerLinkAccess({repository,secret:sessionSecret,signToken:signBuyerShippingToken,verifyToken:verifyBuyerShippingToken,shortPrefix:BUYER_SHIPPING_SHORT_KEY_PREFIX});
    const buyerContacts = require('./buyer-contact-operations').createBuyerContactOperations({
        repository,channelKey,storedPhone:storedWinnerPhone,resolvePhone:item=>resolveWinnerPhone(item,bandMembership),
        buyerName:buyerDisplayName,winningBid,prepareLink:prepareBuyerCheckoutLink,notifications:notificationService,touch:touchChannel,
        vendorName:async(channelId,id)=>(await vendorDirectory.find(channelId,id))?.name||'업체'
    });
    const pargeDelay=require('./parge-november-delay').create({repository,channelKey,workspace,notifications:notificationService,now:bookingNow,
        estimate:async s=>deliverySchedules?.estimate((await loadCatalog()).channels.find(c=>c.id==='national-cre-20261116'),{destinationType:'parge',pargeRegion:s.pargeRegion,pargeShop:s.pargeShop},s.destinationRegisteredAt||s.buyerSubmittedAt)});
    const closingOperations=require('./closing-operations').createClosingOperations({
        repository,channelKey,notifications:notificationService,now:bookingNow,read:closingSnapshot,
        confirmPayment:async(channelId,archiveId,target,requestId,req)=>{
            const data=await closingSnapshot(channelId,archiveId),fresh=data.payments.find(p=>p.id===target.id);
            if(!fresh)throw buyerInputError('낙찰 내역이 변경됐어요.',409);
            if(fresh.paid)return {duplicate:true};
            const stable=p=>JSON.stringify({...p,version:undefined});
            if(stable(fresh)!==stable(target))throw buyerInputError('결제 정보가 변경됐어요. 해당 건을 다시 확인해 주세요.',409);
            if(fresh.blocked)throw buyerInputError(fresh.blocked,409);
            const context=await buyerBundleContext({v:2,channelId,itemId:fresh.itemIds[0],phoneHash:sessionKey(fresh.phone),expiresAt:Date.now()+BUYER_SHIPPING_TOKEN_TTL_MS},{operatorAccess:true});
            return confirmBuyerPayment(context,fresh.vendorId,requestId,{expectedVersion:fresh.version,expectedAmount:fresh.amount,shippingAmountReviewed:true},req);
        },
        link:async(channelId,archiveId,action,target,req)=>{
            if(action==='vendor_sms'){
                const prepared=await prepareVendorCheckoutLink(req,channelId,target.id);
                prepared.url.searchParams.set('event',channelId);
                prepared.url.searchParams.set('round',target.roundKey);
                return {url:prepared.url.toString()};
            }
            const item=await repository.getRecord(channelId,'item',target.itemIds[0]);
            const prepared=await prepareBuyerCheckoutLink(req,channelId,target.phone,item);
            return {url:prepared.url.toString(),variables:{접속코드:prepared.code}};
        }
    });
    async function closingSnapshot(channelId,archiveId=''){
        const channel=(await loadCatalog()).channels.find(c=>c.id===channelId);
        if(!channel||channel.dataAdapter!=='platform'||!CheckoutRounds.open(channel)||channelId.startsWith('checkout-test-'))throw buyerInputError('진행 중이거나 보관된 경매 회차를 선택해 주세요.',409);
        const data=await OperationRounds.scopedWorkspace(repository,channel,await workspace(channelId),archiveId);
        const sold=data.items.filter(isSoldItem),settlement=await organizerShippingSettlement(channelId,data.items,data.shipments,data.vendors);
        const people=new Map(),payments=[],buyers=[];
        for(const item of sold){
            const phone=storedWinnerPhone(item)||(channel.status==='archived'||item.auctionArchiveId?'':await resolveWinnerPhone(item,bandMembership)),id=phone?sessionKey(phone):'missing-'+item.id;
            if(!people.has(id))people.set(id,{id,phone,name:buyerDisplayName(item),items:[]});people.get(id).items.push(item);
        }
        for(const person of people.values()){
            const itemIds=person.items.map(i=>i.id).sort(),context=person.phone?await buyerBundleContext({v:2,channelId,itemId:itemIds[0],phoneHash:sessionKey(person.phone),expiresAt:Date.now()+BUYER_SHIPPING_TOKEN_TTL_MS},{operatorAccess:true,allowArchived:true}):null;
            const snapshot=context?await checkoutSnapshot(context):null;
            const own=data.shipments.filter(s=>itemIds.includes(s.itemId)&&(!s.recipientPhone||normalizePhone(s.recipientPhone)===person.phone));
            const missing=person.items.some(i=>{const s=Checkout.newestShipment(own.filter(s=>s.itemId===i.id));return !s?.buyerSubmittedAt||!(s.address||s.destinationId);});
            const evidence=person.items.map(i=>[i.id,LegacySale.operationalItem(i).buyerSaleId,i.updatedAt,i.soldPrice,i.vendorId]);
            buyers.push({id:person.id,name:person.name,phone:person.phone,itemIds,missing,itemCount:itemIds.length,companies:[...new Set(person.items.map(i=>data.vendors.find(v=>v.id===i.vendorId)?.name||i.vendorName||'업체'))],evidence,shipmentEvidence:own.map(s=>[s.id,s.updatedAt,s.paymentStatus,s.destinationId,s.address]).sort()});
            for(const vendorId of new Set(person.items.map(vendorKeyForItem))){
                const group=snapshot?.groups.find(g=>g.key===vendorId),items=person.items.filter(i=>vendorKeyForItem(i)===vendorId);
                const paid=group?.payment.status==='paid';
                let blocked=!person.phone?'낙찰자 연락처를 먼저 등록해 주세요.':!group||!snapshot.selection||!group.payment.latest?.paymentMethod?'수령지·결제수단을 먼저 등록해 주세요.':group.shipments.some(s=>s.paymentStatus!=='paid'&&s.cardLinkCancellationRequired)?'이전 카드 안내 취소를 먼저 확인해 주세요.':'';
                if(context&&await pendingCheckoutChange(context))blocked='배송·결제 변경 요청을 먼저 처리해 주세요.';
                if(group?.payment.latest?.cardNoticeMethod==='external'&&(group.shipments.length!==group.items.length||group.shipments.some(s=>Number(s.paymentRequestedAmount)!==group.totalAmount)))blocked='외부 카드결제 안내 금액을 먼저 확인해 주세요.';
                const reported=group?.shipments.filter(s=>['bank_transfer_reported','card_payment_reported'].includes(s.paymentStatus))||[];
                if(reported.length&&(group.shipments.length!==group.items.length||group.shipments.some(s=>s.paymentStatus!=='paid'&&!reported.includes(s))))blocked='일부 개체만 입금 신고됐어요. 개별 결제 내역에서 먼저 확인해 주세요.';
                payments.push({id:vendorId+':'+person.id,vendorId,name:(data.vendors.find(v=>v.id===vendorId)?.name||'업체')+' · '+person.name,phone:person.phone,itemIds:items.map(i=>i.id).sort(),amount:group?.totalAmount||0,paid:!!paid,blocked,version:context?buyerEditVersion(context):'',evidence:items.map(i=>[i.id,i.buyerSaleId,i.updatedAt,i.soldPrice]),shipmentEvidence:(group?.shipments||[]).map(s=>[s.id,s.updatedAt,s.paymentStatus,s.paymentRequestedAmount,s.paymentMethod,s.destinationId,s.address]).sort()});
            }
        }
        const roundKey=archiveId?'archive:'+archiveId:data.round.date?'date:'+data.round.date:'current';
        const vendors=settlement.vendors.map(v=>{
            const vendor=data.vendors.find(row=>row.id===v.vendorId),own=payments.filter(p=>p.vendorId===v.vendorId),itemIds=sold.filter(i=>vendorKeyForItem(i)===v.vendorId).map(i=>i.id).sort();
            const settlementBlocked=vendor?.active===false?'참여 중지된 업체예요.':v.unassignedReceiptCount?'회차가 미지정된 입금 내역을 먼저 확인해 주세요.':v.pendingReport?'입금 신고 확인 대기 중이에요.':v.remainingAmount<=0?'정산 완료된 업체예요.':!v.remittance?.ready?v.remittance?.reason||'정산 준비를 확인해 주세요.':'';
            return {id:v.vendorId,name:v.vendorName,phone:normalizePhone(vendor?.phone),roundKey,itemIds,itemCount:itemIds.length,unpaidCount:own.filter(p=>!p.paid).length,paymentReadyCount:own.filter(p=>!p.paid&&!p.blocked).length,remainingAmount:v.remainingAmount,pendingReport:!!v.pendingReport,settlementBlocked};
        });
        return {round:data.round,vendors,buyers,payments};
    }
    const buyerAccount = require('./buyer-account-auth').createBuyerAccountAuth({repository,config:buyerAccountConfig,fetchImpl:buyerAccountFetch,now:buyerAccountNow,hashPhone:sessionKey});
    const vendorLifecycle=require('./vendor-lifecycle').createVendorLifecycle({repository,vendorDirectory,loadCatalog,booking,settlement:organizerShippingSettlement,lock:withMutationLock,touch:touchChannel,now:vendorAccessNow});
    const vendorOpenings = require('./vendor-openings').createOpenings({
        repository,directory:vendorDirectory,loadCatalog,lock:withMutationLock,now:vendorAccessNow,
        touch:id=>{touchChannel(id);touchCheckout(id);}
    });
    const vendorAccess = require('./vendor-access').createVendorAccess({
        vendorOpenings,
        auctionOnboarding:require('./vendor-auction-onboarding').createVendorAuctionOnboarding({repository,directory:vendorDirectory,loadCatalog,lock:withMutationLock,now:vendorAccessNow}),
        existingVendorsFor: require('./vendor-channel-access').createVendorChannelAccess({loadCatalog,vendorDirectory,
            draftIntakeOpen:async channel=>vendorEntries.entriesOpen({channel},await vendorEntries.policy(channel))}),
        repository, secret: vendorAccessSecret, origin: vendorAccessOrigin, now: vendorAccessNow,
        smsProvider: notificationService?.provider, buyerAccount, notificationService,
        channelFor: async () => (await loadCatalog()).channels.find(c => Booking.enabled(c) && ['draft','active'].includes(c.status)),
        vendorsFor: () => vendorDirectory.list(Booking.CHANNEL_ID),
        withRegistration:work=>withMutationLock('channel:'+Booking.CHANNEL_ID,()=>nationalParticipation.transaction(work)),
        withOwnerSetup:(id,work)=>withMutationLock('channel:'+Booking.CHANNEL_ID,()=>vendorDirectory.lifecycle(Booking.CHANNEL_ID,id,async(profile,document,key)=>{
            const vendor=await vendorDirectory.find(Booking.CHANNEL_ID,id),record=await repository.getRecord(Booking.CHANNEL_ID,'vendor',id);
            return work(vendor,number=>{
                const changes={phone:number,...(!vendor?.inquiryPhone&&vendor?.inquiryPhoneMode!=='separate'?{inquiryPhone:number,inquiryPhoneMode:'shared'}:{})};
                const rows=[{key:channelKey(Booking.CHANNEL_ID,'vendor',id),value:JSON.stringify({...record,...changes})}];
                if(profile){const next=structuredClone(document),p=next.profiles.find(p=>p.id===profile.id);p.info={...p.info,...changes};p.revision++;p.updatedAt=new Date().toISOString();rows.push({key,value:JSON.stringify(next)});}
                return rows;
            });
        })),
        saveLogo:saveVendorLogo,
        deletionContext:vendorLifecycle.inspect,reviewDeletion:vendorLifecycle.review,
        participationSummary:async p=>{
            const context=await vendorCheckoutContext({channelId:p.channelId,vendorKey:p.vendorId});
            if(!context)throw buyerInputError('업체 연결을 다시 확인해 주세요.',403);
            const intake=await vendorEntries.summary(context);
            const finance=await vendorWorkFinance(context);
            const workflow=require('./auction-workflow').fromPolicy(await vendorEntries.policy(p.channelId),context.channel);
            return {...intake,...finance,workflow,logoUrl:context.vendor.logoUrl||'',promotionMissing:Instagram.promotionMissing(context.vendor),
                date:context.channel.nationalRound?.date||context.channel.shippingDefaults?.deliverySchedule?.auctionDate||context.round.date||'',defaultSection:finance.settlementAttention||finance.hasSales?'settlement':'entries'};
        },
        taskSummary:async id=>{
            const catalog=await loadCatalog(),channel=catalog.channels.find(c=>c.id===Booking.CHANNEL_ID),vendor=await vendorDirectory.find(Booking.CHANNEL_ID,id),profile=await vendorDirectory.profileFor(Booking.CHANNEL_ID,id);
            if(!channel)return {bookingAttention:false,settlementAttention:false};
            const vendors=await vendorDirectory.list(channel.id);
            const summary=profile?await booking.summary({channel,vendor,profile,catalog,vendors}):null;
            const context=await vendorCheckoutContext({channelId:channel.id,vendorKey:id});
            const finance=context?await vendorWorkFinance(context):{settlementAttention:false,settlementCount:0,hasSales:false};
            const bookingCount=Math.max(0,Number(summary?.attentionCount??summary?.pendingCount)||0);
            const tasks={...finance,logoUrl:vendor?.logoUrl||'',promotionMissing:Instagram.promotionMissing(vendor),
                workflow:require('./auction-workflow').fromPolicy(await vendorEntries.policy(channel.id),channel),agenda:summary?.agenda||[],broadcasts:summary?.broadcasts||[],bookingCount,bookingAttention:bookingCount>0,defaultSection:finance.settlementAttention||!bookingCount&&(finance.hasSales||summary?.hasPastBroadcast)?'settlement':'booking'};
            return tasks;
        },
        profileFor: async id => { await vendorDirectory.enroll(Booking.CHANNEL_ID,id); return vendorDirectory.find(Booking.CHANNEL_ID,id); },
        transferPreferences: async(id,body,authorize) => {
            const access=await authorize();
            const apply=await transferDocuments.preparePreferences(body,{staff:access.role==='staff'});
            return withMutationLock('channel:'+Booking.CHANNEL_ID,async()=>{
                await authorize();
                const vendor=await vendorDirectory.find(Booking.CHANNEL_ID,id);
                return manageTransferPreferences(Booking.CHANNEL_ID,vendor,apply,authorize,{access,preferences:true});
            });
        },
        saveProfile: (id,changes,revision) => withMutationLock('channel:'+Booking.CHANNEL_ID,async () => {
            const vendor=await vendorDirectory.find(Booking.CHANNEL_ID,id);
            if(!vendor||vendor.active===false)throw buyerInputError('업체를 찾을 수 없어요.',404);
            await vendorDirectory.update(Booking.CHANNEL_ID,{...vendor,...changes},revision);
            await touchVendorChannels(Booking.CHANNEL_ID,id);
        })
    });
    const entryPhotoAudit = require('./entry-photo-audit').createEntryPhotoAudit({repository,decodeBuyerRecord:buyerAccount.decodeRow});
    const buyerCollection = require('./buyer-collection').createBuyerCollection({repository,auth:buyerAccount,linkAccess:buyerLinkAccess,now:buyerAccountNow,
        freezeTransfer:async(context,original,item)=>{
            const vendor=context.vendors.find(v=>v.id===item.vendorId);
            if(!vendor||vendor.deletedAt||!item.winnerPhone)return [];
            const channelId=context.channel.id;
            const directory=await vendorDirectory.profileFor(channelId,vendor.id);
            const {filingEpoch}=await filingIdentity(channelId,vendor,directory);
            return transferDocuments.freezeShares({channelId,filingEpoch,identity:transferDocuments.identity(channelId,original),
                buyerSubject:'buyer:'+context.token.phoneHash,vendorSubject:transferVendorSubject(channelId,vendor,directory)},
                transferDocuments.identity(channelId,item));
        },
        resolveProof:async code=>{
            const context=await buyerBundleContext(await resolveBuyerShippingCredential({code}),{allowArchived:true});
            if(!context)return null;
            const subject=await buyerLinkSubject(context.channel.id,context.anchorPhone,context.bundleItems[0]);
            const token={...context.token,roundScope:subject.roundScope||''};
            if(!await buyerLinkAccess.accepts(token))return null;
            return {...context,token};
        },
        resolveRecords:async grant=>{
            const catalog=await loadCatalog(),items=[];
            const keys=[...new Set(grant.items.map(item=>channelKey(grant.channelId,'item',item.id)))];
            for(let i=0;i<keys.length;i+=100)for(const row of await repository.getRowsByKeys(keys.slice(i,i+100)))items.push(JSON.parse(row.value));
            return {channel:catalog.channels.find(channel=>channel.id===grant.channelId),items,archives:await repository.listRecords(grant.channelId,'archive')};
        },
        hydrateRecords:async (records,{channelId})=>{
            const [items,inquiries]=await Promise.all([vendorEntries.hydrateCollectionRecords(records),collectionInquiries(records,vendorDirectory)]);
            const displayed=await withCollectionCapturePhotos(repository,channelId,records,items);
            return displayed.map((item,index)=>({...item,...(inquiries[index]?{inquiry:inquiries[index]}:{})}));
        }});
    const transferDocuments=require('./transfer-documents').createTransferDocuments({repository,secret:sessionSecret});
    async function talkNoticeContext(channelId, ref, ids) {
        // Check the same seller identity and sold items that granted the room.
        // A later sale in the same room is not part of the original notice.
        const keys = [require('./platform-repository').CATALOG_KEY, require('./vendor-directory').DIRECTORY_KEY,
            channelKey(channelId, 'vendor', ref.vendorId), ...ids.map(id => channelKey(channelId, 'item', id))];
        const snapshot = new Map();
        for (let i = 0; i < keys.length; i += 50) {
            for (const row of await repository.getRowsByKeys(keys.slice(i, i+50))) snapshot.set(row.key, row.value);
        }
        const guards = keys.map(key => ({key, value:snapshot.get(key) ?? null}));
        const channel = (await loadCatalog()).channels.find(c => c.id === channelId);
        if (!CheckoutRounds.open(channel) || channel.features?.shipping === false || channel.dataAdapter !== 'platform') return null;
        const vendor = await vendorDirectory.find(channelId, ref.vendorId);
        if (!vendor || vendor.deletedAt || vendor.active === false) return null;
        const items = keys.slice(3).map(key => JSON.parse(snapshot.get(key) || 'null'));
        if (items.some((item, i) => !item || item.id !== ids[i] || item.vendorId !== vendor.id
            || item.attributes?.roundTargetChannelId || item.status !== 'sold')) return null;
        const round = CheckoutRounds.groups(channel, items, [], []).find(r => r.key === ref.round);
        if (!round || round.items.length !== items.length) return null;
        return {channel, round, items, vendors:[vendor], vendorKey:vendor.id, guards};
    }

    async function talkNoticeCredential(room, role, issueMissing, guards) {
        async function watch(key) {
            if (guards) guards.push({ key, value: (await repository.getRow(key))?.value ?? null });
        }
        if (role === 'buyer') {
            const subject = await buyerLinkSubject(room.channelId, room.phone, room.items[0]);
            await watch(buyerLinkAccess.stateKey(subject));
            const link = await buyerLinkAccess.describe(subject);
            // Never rotate, revive, or extend a revoked/expired buyer grant.
            if (link.status !== 'active' && (link.status !== 'not_issued' || !issueMissing || link.revision)) return '';
            const code = link.code || (await buyerLinkAccess.issue(subject)).code;
            await watch(BUYER_SHIPPING_SHORT_KEY_PREFIX + code);
            return code;
        }
        const profile = await vendorDirectory.profileFor(room.channelId, room.vendor.id);
        if (profile?.deletedAt || (profile?.id || '') !== (room.vendor.directoryId || '')) return '';
        const home = profile?.home;
        const target = home ? {channelId:home.channelId, vendorKey:home.vendorId} :
            {channelId:room.channelId, vendorKey:room.vendor.id};
        const code = vendorCheckoutShortCode(target);
        const token = await resolveVendorCheckoutCredential({code});
        const grant = token && verifyVendorCheckoutToken(token);
        if (grant) {
            if (grant.channelId !== target.channelId || grant.vendorKey !== target.vendorKey) return '';
        } else {
            if (!issueMissing) return '';
            const issued = signVendorCheckoutToken(target);
            await saveVendorCheckoutShortLink(issued, verifyVendorCheckoutToken(issued));
        }
        await watch(VENDOR_CHECKOUT_SHORT_KEY_PREFIX + code);
        return code;
    }

    const checkoutTalk=require('./checkout-talk').createTalk({repository,secret:sessionSecret,now:talkNow,lock:withMutationLock,
        phoneOf:storedWinnerPhone,phoneHash:sessionKey,dateOf:Checkout.broadcastDate,
        delivery:notificationService ? {context:talkNoticeContext,credential:talkNoticeCredential,
            onFirst:(channel,id)=>notificationService.wakeFirstInquiry?.(channel,id)} : null});

    function canEditTransferProfile(context){
        return !!context && context.vendor?.active!==false &&
            !context.vendor?.deletedAt && !!context.vendor?.id && context.vendor.id===context.vendorKey &&
            (context.access?.role!=='staff'||(!!context.access.companyId&&
                context.access.companyId===filingCompanyId(context.channel.id,context.vendor,context.profile)));
    }
    function canManageTransfer(context){
        return canEditTransferProfile(context)&&context.access?.role!=='staff';
    }
    function transferVendorSubject(channelId,vendor,directory){
        // Existing profiles keep their directory UUID. A newly enrolled
        // channel record keeps its original scope. Resolve only via the
        // checked directory membership, never a submitted name or phone.
        if(directory?.filingSource==='home-v1'&&vendor.directoryId===directory.id){
            const home=directory.home;
            const includes=(c,v)=>directory.members.some(m=>m.channelId===c&&m.vendorId===v);
            if(!home?.channelId||!home.vendorId||!includes(home.channelId,home.vendorId)||!includes(channelId,vendor.id))
                throw buyerInputError('업체 연결 정보를 확인해 주세요.',409);
            return 'vendor:'+home.channelId+':'+home.vendorId;
        }
        return vendor.directoryId?'vendor:'+vendor.directoryId:'vendor:'+channelId+':'+vendor.id;
    }
    function filingCompanyId(channelId,vendor,directory){
        return channelId===Booking.CHANNEL_ID?vendor.id:directory?.members.find(m=>m.channelId===Booking.CHANNEL_ID)?.vendorId;
    }
    async function filingIdentity(channelId,vendor,directory,requester){
        const companyId=filingCompanyId(channelId,vendor,directory);
        const presetEpoch=await vendorAccess.filingAuthority(companyId,requester);
        // Published event fields survive a contact correction. A previous
        // phone-only signer's private data is never transferred with them.
        const contactEpoch=directory?directory.standaloneFilingEpoch:vendor.standaloneFilingEpoch;
        return {companyId,presetEpoch,filingEpoch:presetEpoch||contactEpoch||''};
    }
    // The server-resolved company link can edit this event's prefill only.
    // It never grants access to another show's profile, ink or sale documents.
    function clabPresetSubject(context){
        if(!require('./carrier-requests').isClab(context.channel))return '';
        return 'clab-preset:'+JSON.stringify([context.channel.id,context.vendor.id]);
    }
    function preferencesCaller(req,context){
        const presetSubject=clabPresetSubject(context);
        if(presetSubject&&!['active','draft'].includes(context.channel.status))
            throw buyerInputError('종료되거나 중지된 씨랩 회차의 신고 정보는 변경할 수 없어요.',403);
        return {req,access:context.access,preferences:true,presetSubject};
    }
    async function transferCompany(channelId,vendor,authorize,caller){
        if(!vendor||vendor.active===false||vendor.deletedAt)throw buyerInputError('업체 연결을 확인해 주세요.',403);
        const membership=await vendorDirectory.profileFor(channelId,vendor.id);
        const vendorSubject=transferVendorSubject(channelId,vendor,membership);
        const preset=caller?.preferences&&caller.presetSubject;
        const requester=caller&&!preset?{...caller,channelId,vendorId:vendor.id,contact:vendor.phone}:undefined;
        const {companyId,presetEpoch,filingEpoch}=await filingIdentity(channelId,vendor,membership,requester);
        const registeredProfile=await transferRegistration(channelId,vendor,membership);
        // Only a verified owner may copy a number to the buyer-facing contact.
        // Store it atomically with the registration, never as a side effect of a read.
        const inquirySettings=caller?.preferences&&!preset&&membership&&caller.access?.role==='owner'&&
            (!caller.req||caller.access.kind==='phone')?{
                inquiryPhoneMode:membership.info.inquiryPhoneMode==='shared'?'shared':'separate',
                inquiryPhone:Inquiry.inquiryPhone(membership.info),directoryRevision:membership.revision
            }:null;
        const commitRows=(rows,validateSnapshot,inquiry)=>vendorDirectory.lifecycle(channelId,vendor.id,async (directory,document,key)=>{
            if(authorize)await authorize();
            const fresh=await filingIdentity(channelId,vendor,directory,requester);
            if(fresh.companyId!==companyId||fresh.filingEpoch!==filingEpoch||fresh.presetEpoch!==presetEpoch)
                throw buyerInputError('업체 대표가 변경됐어요. 다시 확인해 주세요.',409);
            const current=await transferRegistration(channelId,vendor,directory);
            if(JSON.stringify(current)!==JSON.stringify(registeredProfile))throw buyerInputError('업체 정보가 바뀌었어요. 다시 불러온 뒤 확인해 주세요.',409);
            await validateSnapshot?.();
            if(!inquiry)return repository.upsertRows(rows);
            if(!inquirySettings||!directory||directory.id!==membership.id||directory.revision!==inquiry.directoryRevision)
                throw buyerInputError('문의 전화 설정이 바뀌었어요. 다시 확인해 주세요.',409);
            const change={inquiryPhoneMode:inquiry.mode==='shared'?'shared':'separate',inquiryPhone:inquiry.phone};
            if(change.inquiryPhone===inquirySettings.inquiryPhone&&change.inquiryPhoneMode===inquirySettings.inquiryPhoneMode)
                return repository.upsertRows(rows);
            Object.assign(directory.info,change);
            directory.updatedAt=new Date().toISOString();
            directory.revision++;
            const result=await repository.upsertRows([...rows,{key,value:JSON.stringify(document)}]);
            Object.assign(inquirySettings,change,{directoryRevision:directory.revision});
            return result;
        });
        return {vendorSubject:preset||vendorSubject,filingEpoch:preset?presetEpoch:filingEpoch,presetEpoch,registeredProfile,inquirySettings,commitRows,clabPreset:!!preset};
    }
    async function manageTransferPreferences(channelId,vendor,apply,authorize,caller){
        const context=await transferCompany(channelId,vendor,authorize,caller);
        const previousRevision=context.inquirySettings?.directoryRevision;
        const result=await apply({...context,role:'vendor'});
        if(previousRevision!==context.inquirySettings?.directoryRevision)await touchVendorChannels(channelId,vendor.id);
        await authorize();
        return result;
    }
    async function transferRegistration(channelId,vendor,directory){
        if(directory?.deletedAt||(directory?.id||'')!==(vendor.directoryId||''))throw buyerInputError('업체 연결 정보가 바뀌었어요. 다시 확인해 주세요.',409);
        // 업체 정보 reads the registered company in national-cre. A linked
        // event may have a stale channel-local address or a different ID.
        // Only an explicit directory membership can select another record.
        const origin=directory?.members.find(member=>member.channelId===Booking.CHANNEL_ID)||directory?.home;
        const local=await repository.getRecord(origin?.channelId||channelId,'vendor',origin?.vendorId||vendor.id);
        if(!local&&!directory)throw buyerInputError('출품업체를 다시 확인해 주세요.',409);
        const business={...local,...directory?.info};
        return {name:business.name||'',phone:business.phone||'',address:business.address||''};
    }
    async function transferContext(role,input,account,req){
        if(!input||typeof input.itemId!=='string'||!input.itemId)throw buyerInputError('개체를 다시 선택해 주세요.',422);
        let source,item,identity;
        if(account){
            const proof=await buyerCollection.transferProof(account,input.collection,input.itemId);
            if(!proof.current||!proof.channel){
                // A historical grant can read only its already signed snapshot.
                item={...proof.record.item,id:proof.record.itemId};
                return transferDocuments.archivedContext({role,identity:proof.record.identity,buyerSubject:'buyer:'+proof.grant.phoneHash,
                    channelId:proof.grant.channelId,item,vendorName:item.vendorName||''});
            }
            item=proof.current;identity=proof.record.identity;
            source={channel:proof.channel,vendors:await vendorDirectory.list(proof.grant.channelId),token:proof.grant,bundleItems:proof.bundleItems};
        }else{
            source=role==='buyer'?await buyerBundleContext(await resolveBuyerShippingCredential(input),{allowArchived:true}):await vendorCheckoutContext(await resolveVendorCheckoutCredential(input),input.event||'');
            if(!source)throw buyerInputError('낙찰·업체 페이지에서 다시 열어 주세요.',401);
            if(role==='vendor'&&!canManageTransfer(source))throw buyerInputError('업체 대표가 양도 신고서를 작성할 수 있어요.',403);
            item=(role==='buyer'?source.bundleItems:source.items).find(i=>i.id===input.itemId);
        }
        return transferPartyContext(role,source,item,req,identity);
    }
    async function transferPartyContext(role,source,item,req,identity,register){
        // A retained soldPrice, display name or bid record is insufficient
        // evidence of identity for a personal signature or home address.
        if(item?.status!=='sold'||role==='vendor'&&(!item.vendorId||item.vendorId!==source.vendorKey))throw buyerInputError('이 개체의 접근 권한을 확인해 주세요.',403);
        const originalPhone=normalizePhone(item.winnerPhone);
        if(!originalPhone)throw buyerInputError('저장된 낙찰자 번호를 운영자에게 확인해 주세요.',409);
        const phone=sessionKey(originalPhone);
        if(role==='buyer'&&source.token.phoneHash!==phone)throw buyerInputError('낙찰자 정보를 다시 확인해 주세요.',403);
        const vendor=source.vendors.find(v=>v.id===item.vendorId);
        if(!vendor||vendor.deletedAt)throw buyerInputError('출품업체 정보를 확인해 주세요.',409);
        const channelId=source.channel.id;
        const presetSubject=clabPresetSubject({channel:source.channel,vendor});
        const caller=role==='vendor'?{req,access:source.access,presetSubject,register:!!register}:undefined;
        const reauthorize=role==='vendor'&&source.access?async()=>{
            const current=await vendorAccess.authorize({...source.token,...source.token.accessOrigin});
            if(!current||current.role!=='owner'||current.actorId!==source.access.actorId)
                throw buyerInputError('업체 대표 계정으로 다시 로그인해 주세요.',403);
        }:null;
        let company=register?.companies.get(vendor.id);
        if(!company){
            company=await transferCompany(channelId,vendor,reauthorize,caller);
            register?.companies.set(vendor.id,company);
        }
        const {vendorSubject,filingEpoch,presetEpoch,registeredProfile,commitRows}=company;
        const shipment=role==='buyer'&&Checkout.newestShipment((source.shipments||await repository.listRecords(source.channel.id,'shipment')).filter(s=>s.itemId===item.id&&normalizePhone(s.recipientPhone)===originalPhone));
        // Never take a list of additional recipients or lots from the client.
        // Both checkout contexts are already bound to a single selected round.
        const related=register?.groups.get(JSON.stringify([item.vendorId,originalPhone]))||(role==='buyer'?source.bundleItems:source.items)
            .filter(i=>i.status==='sold'&&i.vendorId===item.vendorId&&normalizePhone(i.winnerPhone)===originalPhone)
            .map(i=>({identity:transferDocuments.identity(channelId,i),review:transferDocuments.identity(channelId,LegacySale.operationalItem(i)),name:i.name||'개체'}));
        const recipient=role==='buyer'?vendor.name||item.vendorName||'출품업체':buyerDisplayName(item);
        const date=source.round?.key?.startsWith('date:')?source.round.key.slice(5):Checkout.broadcastDate(item)||
            source.channel.nationalRound?.date||source.channel.shippingDefaults?.deliverySchedule?.auctionDate||'';
        const broadcastDate=/^\d{4}-\d{2}-\d{2}$/.test(date)?date:'';
        const activeSale=source.channel.status==='active'&&!item.auctionArchiveId&&!source.round?.archiveId;
        return {role,identity:identity||transferDocuments.identity(channelId,item),buyerSubject:'buyer:'+phone,vendorSubject,channelId,item,vendorName:vendor.name||item.vendorName||'',
            broadcastDate,activeSale,
            related,recipient,filingEpoch,presetSubject,presetEpoch,requireReview:true,
            registeredProfile,commitRows,defaults:role==='vendor'?registeredProfile:{name:shipment?.recipientName||'',phone:originalPhone,address:''}};
    }
    function prepareLegacySale(context){
        if(context.readOnly||context.item.buyerSaleId)return;
        const item=LegacySale.freeze(context.item);
        context.pendingSale={identity:transferDocuments.identity(context.channelId,item),
            row:{key:channelKey(context.channelId,'item',item.id),value:JSON.stringify(item)}};
    }
    async function registerSource(role,input){
        const source=role==='buyer'?await buyerBundleContext(await resolveBuyerShippingCredential(input),{allowArchived:true}):
            await vendorCheckoutContext(await resolveVendorCheckoutCredential(input),input.event||'');
        if(!source)throw buyerInputError('낙찰·업체 페이지에서 다시 열어 주세요.',401);
        if(role==='vendor'&&!canManageTransfer(source))throw buyerInputError('업체 대표만 신고 내역을 열 수 있어요.',403);
        if(input.event&&input.event!==source.channel.id)throw buyerInputError('방송 회차를 다시 확인해 주세요.',409);
        return source;
    }
    async function registerContexts(role,source,req){
        const channelId=source.channel.id,register={companies:new Map(),groups:new Map()};
        const items=(role==='buyer'?source.bundleItems:source.items).filter(i=>i.status==='sold'&&i.vendorId&&
            (role==='buyer'||i.vendorId===source.vendorKey)&&normalizePhone(i.winnerPhone)).sort(Checkout.itemOrder);
        for(const i of items){
            const key=JSON.stringify([i.vendorId,normalizePhone(i.winnerPhone)]);
            if(!register.groups.has(key))register.groups.set(key,[]);
            register.groups.get(key).push({identity:transferDocuments.identity(channelId,i),
                review:transferDocuments.identity(channelId,LegacySale.operationalItem(i)),name:i.name||'개체'});
        }
        const contexts=[];
        for(const item of items)contexts.push(await transferPartyContext(role,source,item,req,null,register));
        return contexts;
    }
    async function transferRegisterResponse(req,res,role,input){
        const initial=await registerSource(role,input);
        const apply=(input.action==='read'||input.action==='status'&&role==='buyer')?null:await transferDocuments.register.prepare(input,role);
        const channelId=initial.channel.id;
        const load=async()=>{
            const source=await registerSource(role,input);
            if(source.channel.id!==channelId||source.round?.key!==initial.round?.key||
                source.token.phoneHash!==initial.token.phoneHash||source.vendorKey!==initial.vendorKey)
                throw buyerInputError('낙찰 내역을 다시 열어 주세요.',409);
            return registerContexts(role,source,req);
        };
        const binding=list=>JSON.stringify(list.map(c=>[c.identity,c.buyerSubject,c.vendorSubject,c.filingEpoch,
            c.presetEpoch,c.presetSubject,c.activeSale,c.broadcastDate,c.item.vendorId,c.vendorName,c.item.name,c.registeredProfile]));
        const result=await withMutationLock('channel:'+channelId,async()=>{
            const contexts=await load();
            if(!apply&&input.action==='status')return transferDocuments.register.status(contexts);
            if(!apply)return transferDocuments.register.view(contexts);
            if(contexts.length){
                // The directory lock covers every participating company. One
                // atomic upsert also includes any legacy sale IDs and receipt.
                contexts[0].commitRows=(rows,validateSnapshot)=>vendorDirectory.lifecycle(channelId,contexts[0].item.vendorId,async()=>{
                    if(binding(contexts)!==binding(await load()))throw buyerInputError('업체 정보가 바뀌었어요. 다시 확인해 주세요.',409);
                    await validateSnapshot?.();
                    return repository.upsertRows(rows);
                });
            }
            if(input.action==='save')contexts.forEach(prepareLegacySale);
            return apply(contexts);
        });
        replyJson(res,200,result,{'Cache-Control':'no-store, private'});
    }
    async function transferResponse(req,res,role,input,method,pdf,account){
        const initial=await transferContext(role,input,account,req);
        // Rendering a stored snapshot can be slow. Recheck permissions after
        // rendering without holding the live channel lock during PDF work.
        const file=pdf?await transferDocuments.pdf(initial,input.revision):null;
        const refresh=async()=>{
            const context=await transferContext(role,input,account,req);
            if(context.channelId!==initial.channelId||context.buyerSubject!==initial.buyerSubject||context.vendorSubject!==initial.vendorSubject||
                context.filingEpoch!==initial.filingEpoch||(pdf&&context.identity!==initial.identity))throw buyerInputError('거래 정보가 바뀌었어요. 다시 확인해 주세요.',409);
            return context;
        };
        const finalize=commit=>withMutationLock('channel:'+initial.channelId,async()=>{
            const context=await refresh();
            let result;
            if(method==='POST'){
                if(input.action!=='forget')prepareLegacySale(context);
                result=await commit(context);
            }else if(pdf){
                res.writeHead(200,{'Content-Type':'application/pdf','Content-Length':file.bytes.length,'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Content-Disposition':"attachment; filename=transfer.pdf; filename*=UTF-8''"+encodeURIComponent(file.filename)});res.end(file.bytes);return;
            }else result=await transferDocuments.view(context);
            replyJson(res,200,result,{'Cache-Control':'no-store, private'});
        });
        if(method!=='POST')return finalize();
        if(input.action==='profile')return transferDocuments.save(initial,input,finalize);
        if(input.action==='forget')return finalize(context=>transferDocuments.forgetDefaults(context,input));
        if(input.action==='create')return transferDocuments.create(initial,input,finalize,refresh);
        throw buyerInputError('문서 요청을 확인해 주세요.',422);
    }
    if (entryPhotoStorage && !entryPhotoStorage.secret) entryPhotoStorage.secret = sessionSecret;
    const workspaceItemPhotos=require('./workspace-item-photos').create({repository,storage:entryPhotoStorage,processor:entryPhotoProcessor});
    const sessionTtlMs = Math.max(60_000, Number(adminSessionTtlMs) || ADMIN_SESSION_TTL_MS);
    const mutationLocks = new Map();
    const itemSheetSync = require('./item-sheet-sync').createItemSheetSync({
        repository, lock:withMutationLock, workspace:async channelId=>AuctionRounds.currentWorkspace(await workspace(channelId)),
        hydrateItems:(channelId,items)=>vendorEntries.hydrateItems(channelId,items),
        entryBridge:require('./item-sheet-entries').createEntryBridge({directory:vendorDirectory,entries:vendorEntries}),
        touch:touchChannel, sanitizeRecord, validateRecord, logger,
        secret:repository.integritySecret||repository.adminSecret,
        google:itemSheetGoogle
    });
    const channelRevisions = new Map();
    const knownChannelIds = new Set(DEFAULT_CHANNELS.map((channel) => channel.id));
    const revokedAdminSessions = new Map();
    const adminLoginAttempts = new Map();
    const configuredBuyerSiteOrigin = String(process.env.CREO_BUYER_SITE_ORIGIN || '').trim().replace(/\/$/, '');
    let revisionSequence = 0;
    const broadcastEpoch = crypto.randomUUID();
    const checkoutRevisions = new Map();
    let activePhotoUploads = 0;
    let activeFeedleRequests = 0;

    function buyerCorsHeaders(req) {
        const origin = String(req.headers.origin || '').trim();
        if (!origin || !configuredBuyerSiteOrigin) return {};
        let allowedOrigin = '';
        try { allowedOrigin = new URL(configuredBuyerSiteOrigin).origin; }
        catch { return {}; }
        if (origin !== allowedOrigin) return {};
        return {
            'Access-Control-Allow-Origin': allowedOrigin,
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            Vary: 'Origin'
        };
    }

    function signedCheckoutToken(prefix, payload, ttlMs, now = Date.now()) {
        const encoded = Buffer.from(JSON.stringify({ ...payload, expiresAt: now + ttlMs })).toString('base64url');
        const unsigned = `${prefix}.${encoded}`;
        const signature = crypto.createHmac('sha256', sessionSecret).update(unsigned).digest('base64url');
        return `${unsigned}.${signature}`;
    }

    function verifiedCheckoutToken(rawToken, prefixes, ttlMs, now = Date.now()) {
        const parts = String(rawToken || '').split('.');
        if (parts.length !== 3 || !prefixes.includes(parts[0])) return null;
        const unsigned = parts.slice(0, 2).join('.');
        const expected = crypto.createHmac('sha256', sessionSecret).update(unsigned).digest('base64url');
        const suppliedBuffer = Buffer.from(parts[2]);
        const expectedBuffer = Buffer.from(expected);
        if (suppliedBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)) return null;
        let payload;
        try { payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); }
        catch { return null; }
        if (!Number.isFinite(payload?.expiresAt) || payload.expiresAt <= now || payload.expiresAt > now + ttlMs + 60_000) return null;
        return { ...payload, tokenVersion: parts[0] };
    }

    function signBuyerShippingToken({ channelId, phone, phoneHash, itemId='', roundScope='', accessGeneration = 0 }, now = Date.now()) {
        return signedCheckoutToken('bs2', {
            v: 2,
            channelId: normalizeChannelId(channelId),
            phoneHash: phoneHash || sessionKey(normalizePhone(phone)),
            accessGeneration, ...(itemId?{itemId}:{}), ...(roundScope?{roundScope}:{})
        }, BUYER_SHIPPING_TOKEN_TTL_MS, now);
    }

    function verifyBuyerShippingToken(token, now = Date.now()) {
        const payload = verifiedCheckoutToken(token, ['bs2', 'bs1'], BUYER_SHIPPING_TOKEN_TTL_MS, now);
        if (!payload || ![1, 2].includes(Number(payload.v))) return null;
        payload.channelId = normalizeChannelId(payload.channelId);
        payload.itemId = cleanText(payload.itemId, 64);
        payload.phoneHash = cleanText(payload.phoneHash, 100);
        payload.vendorKey = cleanText(payload.vendorKey, 80);
        return payload.channelId && payload.phoneHash ? payload : null;
    }

    function signVendorCheckoutToken({ channelId, vendorKey }, now = Date.now()) {
        return signedCheckoutToken('vc1', {
            v: 1,
            channelId: normalizeChannelId(channelId),
            vendorKey: cleanText(vendorKey, 80)
        }, VENDOR_CHECKOUT_TOKEN_TTL_MS, now);
    }

    function verifyVendorCheckoutToken(token, now = Date.now()) {
        if(String(token||'').startsWith('va1.'))return vendorAccess.verifyToken(token);
        const payload = verifiedCheckoutToken(token, ['vc1'], VENDOR_CHECKOUT_TOKEN_TTL_MS, now);
        if (!payload || Number(payload.v) !== 1) return null;
        payload.channelId = normalizeChannelId(payload.channelId);
        payload.vendorKey = cleanText(payload.vendorKey, 80);
        return payload.channelId && payload.vendorKey ? payload : null;
    }

    function vendorCheckoutShortCode(payload) {
        return crypto.createHmac('sha256', sessionSecret)
            .update(`vendor-checkout-short-v1:${payload.channelId}:${payload.vendorKey}`)
            .digest('base64url')
            .slice(0, 11);
    }

    async function saveVendorCheckoutShortLink(token, payload) {
        const code = vendorCheckoutShortCode(payload);
        await repository.upsertRows([{
            key: `${VENDOR_CHECKOUT_SHORT_KEY_PREFIX}${code}`,
            value: JSON.stringify({ token, expiresAt: payload.expiresAt })
        }]);
        return code;
    }

    async function resolveShortCredential({ token = '', code = '', kind = 'buyer' } = {}) {
        const verify = kind === 'vendor' ? verifyVendorCheckoutToken : verifyBuyerShippingToken;
        const cleanCode = cleanText(code, 24);
        if (cleanCode) {
            if (!/^[A-Za-z0-9_-]{8,24}$/.test(cleanCode)) return '';
            const prefixes = kind === 'vendor'
                ? [VENDOR_CHECKOUT_SHORT_KEY_PREFIX]
                : [BUYER_SHIPPING_SHORT_KEY_PREFIX, LEGACY_BUYER_SHIPPING_SHORT_KEY_PREFIX];
            const rows = await repository.getRowsByKeys(prefixes.map((prefix) => `${prefix}${cleanCode}`));
            const entry = rows.map((row) => {
                try { return JSON.parse(row.value); } catch { return null; }
            }).find(Boolean);
            if (!entry?.token || Number(entry.expiresAt) <= Date.now()) return '';
            return verify(entry.token) ? entry.token : '';
        }
        return verify(token) ? token : '';
    }

    async function resolveBuyerShippingCredential(input = {}) {
        const credential=await resolveShortCredential({ ...input, kind: 'buyer' });
        return input.round&&credential?{...verifyBuyerShippingToken(credential),checkoutRound:cleanText(input.round,120)}:credential;
    }

    async function resolveVendorCheckoutCredential(input = {}) {
        const credential=await resolveShortCredential({ ...input, kind: 'vendor' });
        return input.round&&credential?{...verifyVendorCheckoutToken(credential),checkoutRound:cleanText(input.round,120)}:credential;
    }

    function pickupDestinations(channel) {
        const defaults = channel.shippingDefaults || {};
        return (defaults.pickupLocations || []).slice(0, 24).map((label, index) => ({
            id: `pickup-${index + 1}`, type: 'pickup', label
        })).filter(row => !(defaults.disabledPickupLocations || []).includes(row.label));
    }

    async function pargeRates(provider = 'parge', channel) {
        if (provider === 'dodosi') {
            let payload = require('./public/dodosi_data.json');
            let storedPayload;
            try {
                const rows = await repository.getRowsByKeys(['shipping_rate_dodosi']);
                const stored = rows?.find(row => row.key === 'shipping_rate_dodosi')?.value;
                if (stored) storedPayload = JSON.parse(stored);
            } catch (error) { logger.warn?.('[shipping] 도도시 요금표 조회 실패:', error.message); }
            const originName = channel?.shippingDefaults?.deliverySchedule?.dodosiOrigin || (channel?.id === 'jjunine' ? '쭌이네' : '크레용(대구)');
            const originRates = storedPayload?.origins?.find(o => o.name === originName);
            if (originRates) payload = originRates;
            else if (storedPayload?.source === 'dodosi-public-estimate') payload = {items:[]};
            else if (channel?.id === 'jjunine') {
                const local = require('./jjun-dodosi-rates.json');
                payload = local.origin === channel.shippingDefaults?.deliverySchedule?.dodosiOrigin ? local : [];
            } else if (storedPayload) payload = storedPayload;
            const groups = {};
            const items = Array.isArray(payload) ? payload : payload.items || payload.data || [];
            for (const item of Array.isArray(items) ? items : []) {
                const region = cleanText(item.route || item.region || '기타', 80);
                const name = cleanText(item.region ? `${item.region}${item.sub ? ' ' + item.sub : ''} - ${item.shop}` : item.shop, 120);
                const cost = Number(item.price);
                if (!name || !Number.isFinite(cost) || cost <= 0) continue;
                (groups[region] ||= []).push({ name, baseCost: Math.round(cost) });
            }
            return Object.entries(groups).map(([region, shops]) => ({ region, shops }));
        }
        let payload = FALLBACK_PARGE_RATES;
        try {
            const rows = await repository.getRowsByKeys(['shipping_rate_parge']);
            const stored = rows?.find((row) => row.key === 'shipping_rate_parge')?.value;
            const parsed = stored ? JSON.parse(stored) : null;
            if (parsed?.data && typeof parsed.data === 'object') payload = parsed;
        } catch (error) {
            logger.warn?.('[platform-api] stored PARGE rate load failed:', error.message);
        }
        return sanitizePargeRates(payload);
    }

    async function buyerBundleContext(tokenOrPayload, { allowArchived = false, operatorAccess = false, prospectiveItem = null } = {}) {
        const token = typeof tokenOrPayload === 'string' ? verifyBuyerShippingToken(tokenOrPayload) : tokenOrPayload;
        if (!token) return null;
        if (!operatorAccess && !await buyerLinkAccess.accepts(token)) return null;
        const catalog = await loadCatalog();
        const channel = catalog.channels.find((entry) => entry.id === token.channelId && CheckoutRounds.open(entry));
        if (!channel || channel.features?.shipping === false || channel.dataAdapter !== 'platform') return null;
        const [storedItems, shipments, vendors, archives] = await Promise.all([
            repository.listRecords(channel.id, 'item'),
            repository.listRecords(channel.id, 'shipment'),
            vendorDirectory.list(channel.id),
            repository.listRecords(channel.id, 'archive')
        ]);
        // Only the internal sold transition supplies this candidate before its atomic commit.
        const items = prospectiveItem ? storedItems.map(item=>item.id===prospectiveItem.id?prospectiveItem:item) : storedItems;
        const soldItems = items.filter(isSoldItem);
        // Historical ownership must come from the stored sale. A member's
        // present-day profile or reused nickname cannot claim an older result.
        const buyerPhone = async item => storedWinnerPhone(item) || (channel.status === 'archived'||item.auctionArchiveId ? '' : await resolveWinnerPhone(item, bandMembership));
        if (token.tokenVersion === 'bs1' || Number(token.v) === 1) {
            const anchor = soldItems.find((item) => item.id === token.itemId);
            if (!anchor || (token.vendorKey && vendorKeyForItem(anchor) !== token.vendorKey)) return null;
            const anchorPhone = await buyerPhone(anchor);
            if (!anchorPhone || sessionKey(anchorPhone) !== token.phoneHash) return null;
        }
        const resolved = await Promise.all(soldItems.map(async (item) => ({
            item,
            phone: await buyerPhone(item)
        })));
        const matching=resolved.filter(entry=>entry.phone&&sessionKey(entry.phone)===token.phoneHash);
        const ownedIds=new Set(matching.map(e=>e.item.id));
        let rounds=CheckoutRounds.groups(channel,items,shipments,archives,i=>ownedIds.has(i.id));
        if(!operatorAccess&&!token.itemId){
            // Legacy identity links may select history, but cannot bypass a later
            // round's revocation or replacement generation.
            rounds=(await Promise.all(rounds.map(async round=>{
                const anchor=round.items.find(i=>ownedIds.has(i.id)),phone=matching.find(e=>e.item.id===anchor.id).phone;
                const subject=await buyerLinkSubject(channel.id,phone,anchor);
                return await buyerLinkAccess.accepts({...token,roundScope:subject.roundScope||''})?round:null;
            }))).filter(Boolean);
        }
        const round=CheckoutRounds.select(rounds,token.checkoutRound||'',token.itemId||'');
        const roundItems=round.items,roundIds=new Set(roundItems.map(i=>i.id));
        const bundleItems = resolved.filter((entry) => roundIds.has(entry.item.id) && entry.phone && sessionKey(entry.phone) === token.phoneHash)
            .map((entry) => entry.item)
            .sort(Checkout.itemOrder);
        if (!bundleItems.length) return null;
        const anchorPhone = resolved.find((entry) => bundleItems.some((item) => item.id === entry.item.id))?.phone || '';
        const prizeItems=bundleItems.filter(i=>i.attributes?.quizPrize);
        const ordinary=bundleItems.filter(i=>!i.attributes?.quizPrize);
        return { token:{...token,checkoutRound:round.key}, catalog, channel, round:CheckoutRounds.publicRound(round), rounds:(token.itemId?[round]:rounds).map(CheckoutRounds.publicRound), items:roundItems, shipments:shipments.filter(s=>roundIds.has(s.itemId)), vendors, anchorPhone,
            bundleItems:ordinary.length?ordinary:bundleItems, prizeItems };
    }

    function groupSettlement(context, group) {
        const vendorName = group.vendor?.name || group.items[0]?.vendorName || '';
        const selected = group.items.map((item) => ({
            ...item,
            soldAmountWon: Math.max(0, Number(item.soldPrice) || 0),
            company: vendorName,
            winner: item.winnerName || item.winnerAlias || ''
        }));
        const all = context.items.filter(isSoldItem).map((item) => ({
            ...item,
            soldAmountWon: Math.max(0, Number(item.soldPrice) || 0),
            company: item.vendorName || item.vendorId || '',
            winner: item.winnerName || item.winnerAlias || ''
        }));
        return SettlementDiscount.calculate(context.channel.settlementDiscount, selected, all);
    }

    function latestBundleShipment(context) {
        const itemIds = new Set(context.bundleItems.map((item) => item.id));
        return Checkout.newestShipment(context.shipments.filter((shipment) => itemIds.has(shipment.itemId)));
    }

    function shipmentSelection(shipment, channel, rates=[]) {
        if (!shipment) return null;
        if (!shipment.destinationType) {
            if (shipment.method === 'pickup') {
                const pickup=pickupDestinations(channel).find(row=>row.label===shipment.address);
                return pickup?{destinationType:'pickup',destinationId:pickup.id,pargeRegion:'',pargeShop:''}:null;
            }
            const id=({'파르게':'parge','도도시':'dodosi'})[shipment.carrier];
            if (!id || !(channel.shippingDefaults?.enabledCarriers||['parge']).includes(id)) return null;
            const compact=value=>String(value||'').replace(/[\s()·]/g,'');
            const address=compact(shipment.address),matches=[];
            for (const group of rates) for (const shop of group.shops) {
                if(address && [shop.name,group.region+shop.name].some(value=>compact(value)===address)) matches.push({region:group.region,shop:shop.name});
            }
            return {destinationType:id,destinationId:id,pargeRegion:matches.length===1?matches[0].region:'',pargeShop:matches.length===1?matches[0].shop:''};
        }
        return {
            destinationType: shipment.destinationType,
            destinationId: shipment.destinationId || '',
            pargeRegion: shipment.pargeRegion || '',
            pargeShop: shipment.pargeShop || ''
        };
    }

    async function checkoutSnapshot(context,readRates=pargeRates) {
        const latest = latestBundleShipment(context);
        const rates = await readRates(latest?.destinationType || ({'파르게':'parge','도도시':'dodosi'})[latest?.carrier],context.channel);
        const selection = shipmentSelection(latest,context.channel,rates);
        const combinedShipping = await pargeDelay.bundle(context);
        const shipping = Checkout.allocateShipping(context.bundleItems, selection, {...context.channel,combinedShipping}, rates, context.shipments);
        // Saved allocations are the quoted shipping price; settings changes do not reprice them.
        for (const row of context.shipments) {
            if (shipping.allocations.has(row.itemId) && row.buyerSubmittedAt) shipping.allocations.set(row.itemId, Math.max(0, Number(row.cost) || 0));
        }
        shipping.total = [...shipping.allocations.values()].reduce((sum, cost) => sum + cost, 0);
        const orderedBundle = context.bundleItems.slice().sort(Checkout.itemOrder), rawGroups = Checkout.groupItemsByVendor(context.bundleItems, context.vendors);
        const groups = rawGroups.map((group) => {
            const itemIds = new Set(group.items.map((item) => item.id));
            const shipments = context.shipments.filter((shipment) => itemIds.has(shipment.itemId));
            const settlement = groupSettlement(context, group);
            const shippingAmount = group.items.reduce((sum, item) => sum + (shipping.allocations.get(item.id) || 0), 0);
            const totalAmount = settlement.payableAuctionAmount + shippingAmount;
            const payment = Checkout.derivePaymentState({ shipments, itemCount: group.items.length, totalAmount });
            const shippingSupportAmount=group.items.reduce((sum,item)=>sum+(shipping.supportAllocations?.get(item.id)||0),0);
            const hasBaseItem = Boolean(orderedBundle[0] && group.items.some((item) => item.id === orderedBundle[0].id));
            const shippingBreakdown = selection ? { multiVendor: rawGroups.length > 1, hasBaseItem, additionalOnly: rawGroups.length > 1 && !hasBaseItem && ['parge', 'dodosi'].includes(selection.destinationType), ownItemCount: group.items.length, additionalItemCount: hasBaseItem ? Math.max(0, group.items.length - 1) : group.items.length, destinationType: selection.destinationType || '' } : null;
            if(shippingBreakdown && selection.destinationType==='parge' && combinedShipping?.eligible && selection.pargeRegion===combinedShipping.pargeRegion && selection.pargeShop===combinedShipping.pargeShop)Object.assign(shippingBreakdown,{crossRound:true,additionalItemCount:group.items.length});
            const result = { ...group, shipments, settlement, shippingAmount, shippingSupportAmount, totalAmount, payment, shippingBreakdown };
            result.editVersion = paymentEditVersion(context, result);
            return result;
        });
        const deliverySchedule = deliverySchedules ? await deliverySchedules.estimate(context.channel, selection, latest?.destinationRegisteredAt || latest?.buyerSubmittedAt) : null;
        return { rates, latest, selection, shipping, groups, deliverySchedule, combinedShipping };
    }

    function groupPublicPayload(group) {
        const latest = group.payment.latest;
        const methods = Checkout.normalizeVendorPaymentMethods(group.vendor);
        return {
            key: group.key,
            id: group.vendor?.id || '',
            name: group.vendor?.name || group.items[0]?.vendorName || '업체',
            ...(group.vendor?.logoUrl?{logoUrl:group.vendor.logoUrl}:{}),
            contact: {
                manager: '',
                phone: Inquiry.vendorContact(group.vendor)?.phone || ''
            },
            paymentMethods: methods,
            shippingBreakdown: group.shippingBreakdown || null,
            shippingNote: shipmentNotes(group.shipments),
            items: group.items.map((item) => ({
                ...checkoutItem(item),
                paymentStatus: group.shipments.find((shipment) => shipment.itemId === item.id)?.paymentStatus || ''
            })),
            payment: {
                editVersion: group.editVersion,
                status: group.payment.status,
                method: latest?.paymentMethod || '',
                canChangeMethod: !group.shipments.some(checkoutChangeLocked),
                confirmedAmount: group.payment.confirmedAmount,
                additionalDue: group.payment.additionalDue,
                confirmationDue: group.payment.confirmationDue ?? null,
                requestedAmount: group.totalAmount,
                shippingChangedAfterReport: Boolean(latest?.shippingChangedAfterReport),
                reportedAmount: latest?.shippingChangedAfterReport ? Number(latest.paymentRequestedAmount)||0 : null,
                cardLinkCancellationRequired: Boolean(latest?.cardLinkCancellationRequired),
                cardNoticeMethod: latest?.cardNoticeMethod || 'link',
                cardPaymentUrl: latest?.paymentMethod === 'card' ? cleanText(latest.cardPaymentUrl, 1000) : '',
                buyerPaymentReportedAt: latest?.buyerPaymentReportedAt || '',
                account: {
                    bankName: cleanText((latest?.bankSnapshot || group.vendor)?.bankName, 40),
                    accountNumber: cleanText((latest?.bankSnapshot || group.vendor)?.bankAccount, 80),
                    holder: cleanText((latest?.bankSnapshot || group.vendor)?.bankHolder, 60)
                }
            },
            totals: {
                auctionAmount: group.settlement.originalAmount,
                discountLabel: group.settlement.label || '',
                discountAmount: group.settlement.discountAmount,
                payableAuctionAmount: group.settlement.payableAuctionAmount,
                shippingAmount: group.shippingAmount,
                shippingSupportAmount: group.shippingSupportAmount || 0,
                grossShippingAmount: group.shippingAmount + (group.shippingSupportAmount || 0),
                totalAmount: group.totalAmount
            }
        };
    }

    async function buyerShippingPayload(context) {
        const readOnly = !CheckoutRounds.open(context.channel);
        const [snapshot,displayItems,fixedDestinations,carrierRequest,changes]=await Promise.all([
            checkoutSnapshot(context),
            vendorEntries.hydrateItems(context.channel.id,context.bundleItems).then(items=>withCapturePhotos(repository,context.channel.id,items)),
            roundPickup.merge(context.channel,pickupDestinations(context.channel),context),
            carrierRequests.status(context),
            checkoutChanges(context)
        ]);
        const pendingChange=changes.find(row=>row.state==='pending');
        const displayById = new Map(displayItems.map(item => [item.id,item]));
        const carriers = {};
        const availableCarriers = new Set(context.channel.shippingDefaults?.enabledCarriers || ['parge']);
        if(availableCarriers.has('parge'))availableCarriers.delete('dodosi');
        if(carrierRequest.canUseDodosi)availableCarriers.add('dodosi');
        if (['parge', 'dodosi'].includes(snapshot.selection?.destinationType)) availableCarriers.add(snapshot.selection.destinationType);
        if (snapshot.selection?.destinationType === 'pickup' && !fixedDestinations.some(row => row.id === snapshot.selection.destinationId)) {
            fixedDestinations.push({id:snapshot.selection.destinationId,type:'pickup',label:snapshot.latest.address || '기존 수령지',
                ...(snapshot.latest.pickupAddress?{pickupAddress:snapshot.latest.pickupAddress}:{})});
        }
        for (const id of availableCarriers) {
            carriers[id] = { regions: await pargeRates(id,context.channel), additionalFee: Number(context.channel.shippingDefaults?.[id + 'AdditionalFee'] ?? 7000), jejuAdditionalFee: Number(context.channel.shippingDefaults?.[id + 'JejuAdditionalFee'] ?? (id === 'parge' ? 4000 : 7000)) };
            if (deliverySchedules) carriers[id].regions = await deliverySchedules.enrichRates(context.channel, id, carriers[id].regions, snapshot.latest?.destinationRegisteredAt || snapshot.latest?.buyerSubmittedAt, snapshot.selection);
        }
        const destinations = [...fixedDestinations, ...Object.keys(carriers).map(id => ({ id, type: id, label: id === 'parge' ? '파르게 배송' : '도도시 배송', provider: id === 'parge' ? '파르게' : '도도시' }))];
        if (require('./carrier-requests').dodosiFirst(context.channel)) {
            const preferred = destinations.find(row => row.id === 'dodosi');
            preferred.label = '도도시 배송 · 광주 쭌이네 출발';
            destinations.splice(destinations.indexOf(preferred), 1);
            destinations.unshift(preferred);
        } else if (require('./carrier-requests').isClab(context.channel)) {
            const dodosi = destinations.find(row => row.id === 'dodosi');
            if (dodosi) dodosi.label = '도도시 배송 · 대구 크레용 출발';
            destinations.sort((a,b) => Number(a.type === 'pickup') - Number(b.type === 'pickup'));
        }
        const groups = snapshot.groups.map(group => groupPublicPayload({...group,items:group.items.map(item=>displayById.get(item.id)||item)}));
        if (readOnly) for (const group of groups) {
            group.paymentMethods = [];
            group.payment.canChangeMethod = false;
            group.payment.cardPaymentUrl = '';
            group.payment.account = {bankName:'',accountNumber:'',holder:''};
        }
        const allPaid = groups.length > 0 && groups.every((group) => group.payment.status === 'paid');
        const hasAdditional = groups.some((group) => group.payment.status === 'additional_payment');
        const hasReported = groups.some((group) => ['bank_transfer_reported', 'card_payment_reported'].includes(group.payment.status));
        const submittedAt = snapshot.latest?.buyerSubmittedAt || '';
        const overallStatus = allPaid ? 'paid' : hasAdditional ? 'additional_payment' : hasReported ? 'payment_reported' : submittedAt ? 'in_progress' : 'awaiting_information';
        const auctionAmount = groups.reduce((sum, group) => sum + group.totals.auctionAmount, 0);
        const discountAmount = groups.reduce((sum, group) => sum + group.totals.discountAmount, 0);
        const payableAuctionAmount = groups.reduce((sum, group) => sum + group.totals.payableAuctionAmount, 0);
        const confirmedAmount = groups.reduce((sum, group) => sum + group.payment.confirmedAmount, 0);
        const additionalDue = groups.reduce((sum, group) => sum + group.payment.additionalDue, 0);
        const items = displayItems.map((item) => {
            const group = snapshot.groups.find((entry) => entry.items.some((candidate) => candidate.id === item.id));
            return {
                ...checkoutItem(item),
                broadcastDate: Checkout.broadcastDate(item),
                vendorKey: group?.key || '',
                ...(item.status!=='sold'||!normalizePhone(item.winnerPhone)||!context.vendors.some(v=>v.id===item.vendorId&&!v.deletedAt&&v.active!==false)
                    ?{transferUnavailable:true}:{}),
                vendorName: group?.vendor?.name || item.vendorName || '업체',
                inquiry: Inquiry.vendorContact(context.vendors.find(vendor=>vendor.id===item.vendorId)),
                paymentStatus: group?.shipments.find((shipment) => shipment.itemId === item.id)?.paymentStatus || ''
            };
        });
        return {
            revision: checkoutRevision(context.channel.id),
            editVersion: buyerEditVersion(context),
            round:context.round,rounds:context.rounds,
            broadcastCalendar:require('./broadcast-calendar').broadcastCalendar(context.catalog,bookingNow()),
            ...(context.prizeItems?.length?{
                prizeOnly:context.bundleItems.every(i=>i.attributes?.quizPrize),
                prizes:context.prizeItems.map(i=>({id:i.id,name:i.name,delivery:i.attributes.quizPrize.delivery,
                    run:i.attributes.quizPrize.runId,
                    submittedAt:context.shipments.find(s=>s.itemId===i.id&&s.destinationType==='parcel')?.buyerSubmittedAt||''}))
            }:{}),
            savedDestination: submittedAt || readOnly ? null : await savedBuyerDestination(context, fixedDestinations, carriers),
            channel: { id: context.channel.id, name: context.channel.name, status: context.channel.status },
            shippingSupport: context.channel.shippingSupport || null,
            shippingQuotes: ownCheckoutShipments(context).filter(row=>row.buyerSubmittedAt).map(({itemId,cost,shippingSupportDate,shippingSupportAmount,buyerSubmittedAt,updatedAt})=>({itemId,cost,shippingSupportDate,shippingSupportAmount,buyerSubmittedAt,updatedAt})),
            readOnly,
            testDeliveryEnabled: testDeliveryChannels.has(context.channel.id),
            changeRequest: publicChange(changes[0]),
            carrierRequest,
            canRequestChange: !readOnly && Boolean(submittedAt) && !ownCheckoutShipments(context).some(checkoutChangeLocked),
            canEditDestination: !readOnly && !ownCheckoutShipments(context).some(destinationChangeLocked) && !(pendingChange && checkoutRequestChangesPayment(pendingChange)),
            buyer: { name: maskBuyerName(buyerDisplayName(context.bundleItems[0])), phoneLast4: context.anchorPhone.slice(-4) },
            items,
            vendors: groups,
            destinations,
            carriers,
            parge: {
                regions: snapshot.rates,
                additionalFee: Number(context.channel.shippingDefaults?.pargeAdditionalFee) || 7000,
                jejuAdditionalFee: Number(context.channel.shippingDefaults?.pargeJejuAdditionalFee) || 4000
            },
            selection: snapshot.selection ? {
                ...snapshot.selection,
                payments: groups.map((group) => ({ vendorKey: group.key, method: group.payment.method }))
            } : null,
            deliverySchedule: snapshot.deliverySchedule,
            deliveryNotice: await pargeDelay.notice(context,snapshot.selection,snapshot.deliverySchedule),
            combinedShipping: snapshot.combinedShipping,
            payment: { status: overallStatus, confirmedAmount, additionalDue },
            totals: {
                auctionAmount,
                discountLabel: groups.map((group) => group.totals.discountLabel).filter(Boolean).join(' · '),
                discountAmount,
                payableAuctionAmount,
                shippingAmount: snapshot.shipping.total,
                shippingSupportAmount: snapshot.shipping.supportTotal || 0,
                grossShippingAmount: snapshot.shipping.grossTotal ?? snapshot.shipping.total,
                totalAmount: payableAuctionAmount + snapshot.shipping.total
            },
            submittedAt,
            updatedAt: snapshot.latest?.updatedAt || ''
        };
    }

    async function buyerDeliveryPayload(context) {
        const payload = await buyerShippingPayload(context);
        return {
            revision: payload.revision,
            channel: payload.channel,
            buyer: payload.buyer,
            items: payload.items.map(({ id, lotNumber, name, vendorName, soldAmount }) => ({
                id, lotNumber, name, vendorName, soldAmount
            })),
            destinations: payload.destinations,
            parge: payload.parge,
            carriers: payload.carriers,
            selection: payload.selection ? {
                destinationType: payload.selection.destinationType,
                destinationId: payload.selection.destinationId,
                pargeRegion: payload.selection.pargeRegion,
                pargeShop: payload.selection.pargeShop
            } : null,
            deliverySchedule: payload.deliverySchedule,
            deliveryNotice: payload.deliveryNotice,
            combinedShipping: payload.combinedShipping,
            submittedAt: payload.submittedAt,
            updatedAt: payload.updatedAt
        };
    }

    function buyerInputError(message, status = 422) {
        const error = new Error(message);
        error.status = status;
        return error;
    }

    function requestedPaymentMethods(body, groups) {
        const rows = Array.isArray(body.payments) ? body.payments : [];
        const requested = new Map(rows.map((row) => [cleanText(row?.vendorKey, 80), cleanText(row?.method, 30)]));
        if (body.paymentMethod && groups.length === 1) requested.set(groups[0].key, cleanText(body.paymentMethod, 30));
        return requested;
    }

    function ownCheckoutShipments(context) {
        const ids = new Set(context.bundleItems.map(item => item.id));
        return context.shipments.filter(row => ids.has(row.itemId));
    }
    async function checkoutChanges(context,records) {
        return (records||await repository.listRecords(context.channel.id, 'checkoutchange'))
            .filter(row => row.phoneHash === context.token.phoneHash && row.itemIds?.some(id=>context.bundleItems.some(item=>item.id===id)))
            .sort((a,b) => (a.state!=='pending')-(b.state!=='pending') || String(b.createdAt).localeCompare(String(a.createdAt)));
    }
    async function pendingCheckoutChange(context,records) { return (await checkoutChanges(context,records)).find(row => row.state === 'pending'); }
    async function assertNoCheckoutChange(context) {
        if (await pendingCheckoutChange(context)) throw buyerInputError('변경 요청을 운영자가 확인 중입니다. 승인·반려 후 진행해 주세요.', 409);
    }
    async function assertShipmentNotPending(channelId, record) {
        const changes=await repository.listRecords(channelId,'checkoutchange');
        if(changes.some(r=>r.state==='pending' && r.itemIds?.includes(record?.itemId)))throw buyerInputError('변경 요청 승인·반려 후 배송 정보를 수정해 주세요.',409);
    }
    function checkoutSelectionChanged(context, body) {
        const latest = latestBundleShipment(context);
        if (!latest?.buyerSubmittedAt || !ownCheckoutShipments(context).some(row=>row.paymentMethod)) return false;
        if (latest.destinationId !== body.destinationId || (latest.pargeRegion || '') !== (body.pargeRegion || '') || (latest.pargeShop || '') !== (body.pargeShop || '')) return true;
        const groups = Checkout.groupItemsByVendor(context.bundleItems, context.vendors), requested = requestedPaymentMethods(body, groups);
        return groups.some(group => {
            const old = Checkout.newestShipment(ownCheckoutShipments(context).filter(row => group.items.some(item => item.id === row.itemId)));
            return old?.paymentMethod && requested.has(group.key) && old.paymentMethod !== requested.get(group.key);
        });
    }
    function checkoutPaymentChanged(context,body) {
        const groups=Checkout.groupItemsByVendor(context.bundleItems,context.vendors),requested=requestedPaymentMethods(body,groups);
        return groups.some(group=>{
            const old=Checkout.newestShipment(ownCheckoutShipments(context).filter(row=>group.items.some(item=>item.id===row.itemId)));
            return old?.paymentMethod && requested.has(group.key) && old.paymentMethod!==requested.get(group.key);
        });
    }
    function checkoutRequestChangesPayment(record) {
        return record.before.vendors.some(v=>v.method && record.after.vendors.find(a=>a.key===v.key)?.method!==v.method);
    }
    function destinationChangeLocked(row) {
        return row.paymentStatus==='paid' || Number(row.paymentConfirmedAmount)>0 || Boolean(row.trackingNumber) || ['shipped','delivered','received','complete'].includes(row.status);
    }
    function checkoutChangeLocked(row) {
        return ['paid','bank_transfer_reported','card_payment_reported'].includes(row.paymentStatus) || Number(row.paymentConfirmedAmount)>0 || Boolean(row.trackingNumber) || ['shipped','delivered','received','complete'].includes(row.status);
    }
    function buyerEditVersion(context) {
        const order = rows => [...rows].sort((a,b) => String(a.id).localeCompare(String(b.id)));
        return sessionKey(JSON.stringify([order(context.bundleItems.map(LegacySale.operationalItem)), order(ownCheckoutShipments(context))]));
    }
    function paymentEditVersion(context, group) {
        const order = rows => [...rows].sort((a,b) => String(a.id).localeCompare(String(b.id)));
        const account = group.payment.latest?.bankSnapshot || group.vendor || {};
        return sessionKey(JSON.stringify([context.channel.id, context.round?.key, group.key,
            order(group.items.map(LegacySale.operationalItem)), order(group.shipments), group.totalAmount,
            [account.bankName, account.bankAccount, account.bankHolder]]));
    }
    function matchesPaymentVersion(context, group, version) {
        // Older open clients still send the whole-buyer version. Never accept a stale one.
        return version === group.editVersion || version === buyerEditVersion(context);
    }
    function buyerDestinationKey(context) {
        return `creo_buyer_destination::${sessionKey(context.anchorPhone)}`;
    }
    async function destinationHistory(phones,catalog,currentChannelId,currentShipments) {
        const history=new Map([...phones].map(ShippingHistory.fullPhone).filter(Boolean).map(phone=>[phone,[]])),unavailable=new Set();
        const sources=catalog.channels.filter(c=>c.dataAdapter==='platform'&&!c.id.startsWith('checkout-test-'));
        const empty=await repository.emptyShipmentHistory?.(sources.filter(c=>c.id!==currentChannelId).map(c=>c.id));
        const groups=await orderedReads(sources,async channel=>{
            if(empty?.has(channel.id))return [];
            try {
                const rows=channel.id===currentChannelId?currentShipments:await repository.listRecords(channel.id,'shipment'),latest=new Map();
                for(const row of rows){
                    const key=row.itemId||row.id,prior=latest.get(key);
                    if(!prior||ShippingHistory.timestamp(row.updatedAt)>=ShippingHistory.timestamp(prior.updatedAt))latest.set(key,row);
                }
                return [...latest.values()].filter(row=>history.has(ShippingHistory.fullPhone(row.recipientPhone))).map(row=>({...row,sourceChannelId:channel.id}));
            }catch(error){unavailable.add(channel.id);logger.warn?.('[checkout] shipping history source unavailable',channel.id);return [];}
        });
        for(const rows of groups)for(const row of rows)history.get(ShippingHistory.fullPhone(row.recipientPhone)).push(row);
        if(legacyShippingHistory){
            try{for(const row of await legacyShippingHistory(new Set(history.keys())))history.get(ShippingHistory.fullPhone(row.recipientPhone))?.push(row);}
            catch(error){logger.warn?.('[checkout] legacy shipping history unavailable');}
        }
        try {
            const keys=new Map([...history.keys()].map(phone=>[buyerDestinationKey({anchorPhone:phone}),phone]));
            for(const row of await repository.getRowsByKeys([...keys.keys()])){
                try{
                    const saved=JSON.parse(row.value),records=history.get(keys.get(row.key));
                    // Shipment history is authoritative when the source still exists: an old
                    // cached preference cannot override a corrected or cancelled shipment.
                    if(saved&&records&&!unavailable.has(saved.sourceChannelId)&&!records.some(r=>r.sourceChannelId===saved.sourceChannelId))records.push(saved);
                }catch{}
            }
        }catch(error){logger.warn?.('[checkout] saved destination unavailable');}
        return history;
    }
    async function shippingSuggestions(channel, catalog, data) {
        const latestByItem = new Map();
        for (const row of data.shipments) {
            const prior = latestByItem.get(row.itemId);
            if (!prior || String(row.updatedAt || '') >= String(prior.updatedAt || '')) latestByItem.set(row.itemId,row);
        }
        const pending = data.items.filter(item => {
            const shipment = latestByItem.get(item.id);
            return item.status === 'sold' && storedWinnerPhone(item) && !shipment?.buyerSubmittedAt && !shipment?.address;
        });
        if (!pending.length) return [];
        const phones = new Set(pending.map(storedWinnerPhone)),history=await destinationHistory(phones,catalog,channel.id,data.shipments);
        const carriers={};
        for (const id of channel.shippingDefaults?.enabledCarriers || ['parge']) carriers[id]={regions:await pargeRates(id,channel)};
        const fixed=await roundPickup.merge(channel,pickupDestinations(channel),{catalog}), suggestions=new Map();
        for (const phone of phones) {
            const found=ShippingHistory.latestDestination(history.get(phone)||[],channel.id,fixed,carriers);
            if(found) suggestions.set(phone,{...found.destination,recordedAt:found.recordedAt,estimated:true});
        }
        return pending.flatMap(item=>suggestions.has(storedWinnerPhone(item))?[{itemId:item.id,...suggestions.get(storedWinnerPhone(item))}]:[]);
    }
    async function savedBuyerDestination(context, fixedDestinations, carriers) {
        // Only called after a personal checkout credential resolves to this phone.
        // Reuse destination details, never another auction's prices or payment state.
        try {
            const history=await destinationHistory(new Set([context.anchorPhone]),context.catalog,context.channel.id,context.shipments);
            return ShippingHistory.latestDestination(history.get(context.anchorPhone)||[],context.channel.id,fixedDestinations,carriers)?.destination||null;
        } catch (error) {
            logger.warn?.('[checkout] saved destination unavailable', error.message);
            return null;
        }
    }
    function assertChangeable(context) {
        if (ownCheckoutShipments(context).some(checkoutChangeLocked)) {
            throw buyerInputError('결제 신고·확인 또는 발송된 내역은 변경할 수 없습니다. 운영자에게 문의해 주세요.', 409);
        }
    }
    function checkoutFingerprint(context) {
        const sort = rows => [...rows].sort((a,b) => String(a.id).localeCompare(String(b.id)));
        return sessionKey(JSON.stringify({items:sort(context.bundleItems),shipments:sort(ownCheckoutShipments(context)),vendors:sort(context.vendors),shipping:context.channel.shippingDefaults,discount:context.channel.settlementDiscount}));
    }
    function changeView(payload) {
        return { selection:payload.selection, totals:payload.totals, vendors:payload.vendors.map(v => ({key:v.key,name:v.name,method:v.payment.method,amount:v.totals.totalAmount,shippingAmount:v.totals.shippingAmount})),
            address:payload.selection?.destinationType === 'pickup' ? payload.destinations.find(d=>d.id===payload.selection.destinationId)?.label || '' : [payload.selection?.pargeRegion,payload.selection?.pargeShop].filter(Boolean).join(' · ') };
    }
    function publicChange(row) { return row ? {id:row.id,state:row.state,createdAt:row.createdAt,reviewedAt:row.reviewedAt || '',reason:row.reason || '',after:row.after} : null; }
    function operatorChangeEvent(record) {
        return {eventKey:`checkout-change:${record.id}`,templateKey:'operator_checkout_change',recipientRole:'operator',recipientPhone:'01049278600',transport:'alimtalk',allowSmsFallback:false,failureSmsFallback:true,
            variables:{업체명:record.before.vendors.map(v=>v.name).join(', '),구매자명:record.buyerName,업체접속코드:record.operatorCode},fallbackText:shortSms('변경 승인 요청',`https://creok.onrender.com/w/${record.operatorCode}`)};
    }
    async function submitCheckoutChange(req, context, body) {
        if(!checkoutPaymentChanged(context,body)){
            const result=await saveBuyerShipping(context,body,{notificationRequest:req});
            return {...result,notification:result.duplicate?{duplicate:true}:result.notifications};
        }
        const requestId = cleanText(body.requestId,80);
        if (requestId.length < 8) throw buyerInputError('변경 요청값이 올바르지 않습니다.');
        const id = stableBuyerId('change', `${context.channel.id}:${context.token.phoneHash}:${requestId}`);
        let record = await repository.getRecord(context.channel.id, 'checkoutchange', id);
        const duplicate = Boolean(record);
        if (!record) {
            await assertNoCheckoutChange(context); assertChangeable(context);
            if (!latestBundleShipment(context)?.buyerSubmittedAt || !checkoutSelectionChanged(context,body)) throw buyerInputError('기존 정보와 다른 변경 내용을 선택해 주세요.');
            const proposal = {requestId:`change-${requestId}`.slice(0,80),destinationId:cleanText(body.destinationId,80),pargeRegion:cleanText(body.pargeRegion,80),pargeShop:cleanText(body.pargeShop,120),payments:(body.payments || []).map(p=>({vendorKey:cleanText(p.vendorKey,80),method:cleanText(p.method,30)}))};
            const before = changeView(await buyerShippingPayload(context));
            const preview = await saveBuyerShipping(structuredClone(context), proposal, {dryRun:true});
            const code = 'op_' + sessionKey(`${context.channel.id}:${id}`).replace(/[^A-Za-z0-9_-]/g,'').slice(0,16);
            const now = new Date().toISOString();
            record = {id,channelId:context.channel.id,phoneHash:context.token.phoneHash,phone:context.anchorPhone,buyerName:buyerDisplayName(context.bundleItems[0]),state:'pending',createdAt:now,updatedAt:now,before,after:changeView(preview.payload),proposal,fingerprint:checkoutFingerprint(context),operatorCode:code,
                itemIds:context.bundleItems.map(i=>i.id),cardLinks:ownCheckoutShipments(context).filter(s=>s.cardPaymentUrl || s.cardNoticeMethod==='external').map(s=>({vendorId:s.vendorId,url:s.cardPaymentUrl}))};
            const rows=[{key:channelKey(context.channel.id,'checkoutchange',id),value:JSON.stringify(record)},
                {key:`creo_checkout_change_link::${code}`,value:JSON.stringify({channelId:context.channel.id,id})}];
            if(notificationService?.prepare && (!context.channel.id.startsWith('checkout-test-') || testDeliveryChannels.has(context.channel.id))){
                const prepared=await notificationService.prepare(context.channel.id,operatorChangeEvent(record));
                if(!prepared.duplicate)rows.push({key:channelKey(context.channel.id,'notification',prepared.record.id),value:JSON.stringify(prepared.record)});
            }
            await repository.upsertRows(rows);
            touchCheckout(context.channel.id); touchChannel(context.channel.id);
        }
        let notification = {duplicate:true};
        if (record.state === 'pending') notification = await enqueueNotification(context.channel.id,operatorChangeEvent(record));
        return {duplicate,notification,payload:await buyerShippingPayload(context)};
    }
    async function reviewCheckoutChange(req, channel, id, body) {
        const record = await repository.getRecord(channel.id,'checkoutchange',id);
        if (!record) throw buyerInputError('변경 요청이 없습니다.',404);
        if (!['approve','reject'].includes(body.action)) throw buyerInputError('승인 또는 반려를 선택해 주세요.');
        const state = body.action === 'approve' ? 'approved' : 'rejected';
        if (record.state !== 'pending') {
            if (record.state === state) return {record,duplicate:true};
            throw buyerInputError('이미 처리한 변경 요청입니다.',409);
        }
        if (state === 'approved' && !CheckoutRounds.open(channel)) throw buyerInputError('운영 중인 채널에서만 승인할 수 있습니다.',409);
        const now = new Date().toISOString(), reviewed = {...record,state,updatedAt:now,reviewedAt:now,reviewedBy:'operator',reason:cleanText(body.reason,300)};
        let rows=[];
        if (state === 'approved') {
            const context = await buyerBundleContext({v:2,channelId:channel.id,phoneHash:record.phoneHash,itemId:record.itemIds?.[0]},{operatorAccess:true});
            if (!context || checkoutFingerprint(context) !== record.fingerprint) throw buyerInputError('요청 이후 낙찰·결제 정보가 바뀌었습니다. 반려 후 다시 요청해 주세요.',409);
            assertChangeable(context);
            if (body.confirmedUnpaid !== true) throw buyerInputError('모든 관련 업체의 미결제 여부를 확인해 주세요.');
            if (record.cardLinks.length && body.confirmedCardLinksCancelled !== true) throw buyerInputError('기존 카드 링크 취소·미승인 여부를 확인해 주세요.');
            const copy=structuredClone(context);
            copy.shipments=copy.shipments.map(s=>context.bundleItems.some(i=>i.id===s.itemId)?{...s,cardPaymentUrl:'',cardNoticeMethod:'link',cardLinkPreparedAt:'',cardLinkRequestId:''}:s);
            const result=await saveBuyerShipping(copy,record.proposal,{dryRun:true,approvedChange:true});
            if(JSON.stringify(changeView(result.payload).totals)!==JSON.stringify(record.after.totals))throw buyerInputError('배송비·금액이 바뀌었습니다. 반려 후 다시 요청해 주세요.',409);
            rows=result.records.map(s=>({key:channelKey(channel.id,'shipment',s.id),value:JSON.stringify({...s,updatedAt:now,createdAt:s.createdAt || now})}));
            reviewed.confirmedUnpaid=true; reviewed.confirmedCardLinksCancelled=body.confirmedCardLinksCancelled === true;
        } else if (!reviewed.reason) throw buyerInputError('반려 사유를 입력해 주세요.');
        rows.push({key:channelKey(channel.id,'checkoutchange',id),value:JSON.stringify(reviewed)});
        const context=await buyerBundleContext({v:2,channelId:channel.id,phoneHash:record.phoneHash,itemId:record.itemIds?.[0]},{operatorAccess:true});
        const events=[];
        if(context){
            const link=await prepareBuyerNotificationLink(req,channel.id,context.anchorPhone,context.bundleItems[0]);
            if(link)events.push({eventKey:`checkout-change-reviewed:${id}`,templateKey:'buyer_checkout_change_reviewed',recipientRole:'buyer',recipientPhone:context.anchorPhone,transport:'alimtalk',
                variables:{구매자명:record.buyerName,업체명:record.after.vendors.map(v=>v.name).join(', '),개체명:context.bundleItems.map(i=>i.name).join('·'),낙찰금액:`${context.bundleItems.reduce((n,i)=>n+Number(i.soldPrice||0),0).toLocaleString('ko-KR')}원`,접속코드:link.code},fallbackText:shortSms(state==='approved'?'변경 승인':'변경 반려',link.url)});
            if(state==='approved')for(const group of Checkout.groupItemsByVendor(context.bundleItems,context.vendors)){
                if(!normalizePhone(group.vendor?.phone))continue;
                const before=record.before.vendors.find(v=>v.key===group.key),after=record.after.vendors.find(v=>v.key===group.key);
                const paymentChanged=Boolean(after?.method) && before?.method!==after.method;
                const destinationChanged=['destinationId','pargeRegion','pargeShop'].some(key=>(record.before.selection?.[key]||'')!==(record.after.selection?.[key]||''));
                if(!paymentChanged && !destinationChanged)continue;
                const vendorLink=await prepareVendorCheckoutLink(req,channel.id,group.key);
                events.push({eventKey:`checkout-change-approved:${id}:${group.key}`,templateKey:paymentChanged?'vendor_payment_method_registered':'vendor_shipping_registered',recipientRole:'vendor',recipientPhone:group.vendor.phone,transport:'alimtalk',variables:{업체명:group.vendor.name,구매자명:record.buyerName,업체접속코드:vendorLink.code,...(paymentChanged?{결제방식:after.method==='card'?'카드결제':'계좌이체'}:{})},fallbackText:shortSms(paymentChanged?'결제방식 등록':'수령정보 변경',vendorLink.url)});
            }
        }
        if(notificationService?.prepare && (!channel.id.startsWith('checkout-test-')||testDeliveryChannels.has(channel.id)))for(const event of events){
            const prepared=await notificationService.prepare(channel.id,{...event,recipientPhone:channel.id.startsWith('checkout-test-')?'01049278600':event.recipientPhone,allowSmsFallback:false,failureSmsFallback:true});
            if(!prepared.duplicate)rows.push({key:channelKey(channel.id,'notification',prepared.record.id),value:JSON.stringify(prepared.record)});
        }
        await repository.upsertRows(rows);
        touchCheckout(channel.id);touchChannel(channel.id);
        if(!notificationService?.prepare)for(const event of events)await enqueueNotification(channel.id,event);
        return {record:reviewed,duplicate:false};
    }

    async function savePrizeAddress(context,body){
        if(!CheckoutRounds.open(context.channel))throw buyerInputError('종료된 회차입니다.',409);
        const input=body.prizeAddress;
        const item=context.prizeItems?.find(i=>i.id===input?.itemId&&i.attributes.quizPrize.runId===input.run);
        if(!item||item.status!=='sold')throw buyerInputError('이번 회차의 당첨 상품을 다시 확인해 주세요.',409);
        const old=context.shipments.find(s=>s.itemId===item.id);
        const requestId=cleanText(body.requestId,80);
        if(requestId.length<8)throw buyerInputError('저장 요청을 확인할 수 없습니다.');
        if(old?.buyerRequestId===requestId)return {duplicate:true,payload:await buyerShippingPayload(context)};
        if(old?.buyerSubmittedAt||old?.trackingNumber||old?.status==='shipped'||old?.address)
            throw buyerInputError('이미 배송지가 등록되었습니다. 변경은 진행자에게 문의해 주세요.',409);
        const recipientName=cleanText(input.name,50),recipientPhone=normalizePhone(input.phone);
        const postcode=cleanText(input.postcode,10),road=cleanText(input.road,150),detail=cleanText(input.detail,110);
        if(!recipientName||!/^010\d{8}$/.test(recipientPhone||'')||!/^\d{5}$/.test(postcode)||road.length<5||
            String(input.road||'').length>150||String(input.detail||'').length>110)
            throw buyerInputError('받는 분, 휴대폰 번호, 우편번호와 주소를 확인해 주세요.');
        const now=new Date().toISOString(),cod=item.attributes.quizPrize.delivery==='winner';
        const shipment=sanitizeRecord('shipment',{
            id:old?.id||stableBuyerId('shipment',context.channel.id+':'+item.id),
            itemId:item.id,itemName:item.name,itemLotNumber:item.lotNumber,itemVendorName:item.vendorName,
            vendorId:item.vendorId,recipientName,recipientPhone,address:'['+postcode+'] '+road+(detail?' '+detail:''),
            destinationType:'parcel',destinationId:'quiz-parcel',method:'delivery',carrier:'택배',
            cost:0,status:'pending',paymentStatus:'paid',paymentRequestedAmount:0,paymentConfirmedAmount:0,
            note:cod?'퀴즈 경품 · 택배 착불':'퀴즈 경품 · 배송비 주최 측 부담',
            buyerSubmittedAt:now,destinationRegisteredAt:now,buyerRequestId:requestId
        },old||{});
        const saved=await repository.upsertRecord(context.channel.id,'shipment',shipment);
        context.shipments=[...context.shipments.filter(s=>s.itemId!==item.id),saved];
        touchCheckout(context.channel.id);
        touchChannel(context.channel.id);
        return {payload:await buyerShippingPayload(context)};
    }

    async function saveBuyerShipping(context, body = {}, options = {}) {
        if(context.bundleItems.some(i=>i.attributes?.quizPrize))throw buyerInputError('당첨 상품은 택배 주소를 직접 입력해 주세요.');
        const previousNotices=shippingNoticeSnapshot(context);
        const requirePaymentMethod = options.requirePaymentMethod !== false;
        const responsePayload = options.responsePayload || buyerShippingPayload;
        const requestId = cleanText(body.requestId, 80);
        if (requestId.length < 8) throw buyerInputError('저장 요청값이 올바르지 않습니다.');
        const latest = latestBundleShipment(context);
        if (latest?.buyerRequestId === requestId) return { duplicate: true, payload: await responsePayload(context) };
        const paymentChanged = checkoutPaymentChanged(context, body);
        if (!options.dryRun && !options.approvedChange && (paymentChanged || body.expectedVersion) && body.expectedVersion !== buyerEditVersion(context)) {
            throw buyerInputError('정보가 변경되었습니다. 새로고침 후 다시 선택해 주세요.', 409);
        }
        const destinationChanged=Boolean(latest?.buyerSubmittedAt) && (latest.destinationId!==body.destinationId || (latest.pargeRegion||'')!==(body.pargeRegion||'') || (latest.pargeShop||'')!==(body.pargeShop||''));
        const directDestinationEdit=destinationChanged && !checkoutPaymentChanged(context,body) && !options.dryRun && !options.approvedChange;
        let replacedRequest=null;
        if (!options.dryRun && !options.approvedChange) {
            const pending=await pendingCheckoutChange(context);
            if(pending && !(directDestinationEdit&&!checkoutRequestChangesPayment(pending)))await assertNoCheckoutChange(context);
            if (paymentChanged) {
                const requested = requestedPaymentMethods(body, Checkout.groupItemsByVendor(context.bundleItems, context.vendors));
                for (const group of Checkout.groupItemsByVendor(context.bundleItems, context.vendors)) {
                    const shipments = ownCheckoutShipments(context).filter(s => group.items.some(i => i.id === s.itemId));
                    const previous = Checkout.newestShipment(shipments)?.paymentMethod;
                    if (previous && requested.has(group.key) && requested.get(group.key) !== previous && shipments.some(checkoutChangeLocked)) {
                        throw buyerInputError('결제 신고·확인 후에는 결제 방법을 변경할 수 없습니다.', 409);
                    }
                }
            }
            if(destinationChanged && ownCheckoutShipments(context).some(destinationChangeLocked))throw buyerInputError('결제 확인·발송 이후에는 배송지를 수정할 수 없습니다.',409);
            if(directDestinationEdit && pending)replacedRequest=pending;
        }
        if (latest?.buyerRequestId === requestId) return { duplicate: true, payload: await responsePayload(context) };
        const fixedDestinations = await roundPickup.merge(context.channel,pickupDestinations(context.channel),context);
        const destinationId = cleanText(body.destinationId, 80);
        const unchangedDestination = latest?.destinationId === destinationId && (latest.pargeRegion || '') === (body.pargeRegion || '') && (latest.pargeShop || '') === (body.pargeShop || '');
        if (unchangedDestination && latest.destinationType === 'pickup' && !fixedDestinations.some(row => row.id === destinationId)) fixedDestinations.push({id:destinationId,type:'pickup',label:latest.address});
        const fixed = fixedDestinations.find((destination) => destination.id === destinationId);
        const rates = await pargeRates(destinationId,context.channel);
        let selection;
        let method;
        let carrier;
        let address;
        if (options.operatorCustom) {
            selection = {destinationType:'',destinationId:'operator-custom',pargeRegion:'',pargeShop:''};
            method = 'delivery';
            carrier = options.operatorCustom.carrier;
            address = options.operatorCustom.address;
        } else if (fixed) {
            selection = { destinationType: 'pickup', destinationId: fixed.id, pargeRegion: '', pargeShop: '' };
            method = 'pickup';
            carrier = '';
            address = fixed.label;
        } else if (['parge', 'dodosi'].includes(destinationId) && (await carrierRequests.allowed(context,destinationId) || unchangedDestination)) {
            const pargeRegion = cleanText(body.pargeRegion, 80);
            const pargeShop = cleanText(body.pargeShop, 120);
            const allQuoted = unchangedDestination && context.bundleItems.every(item => context.shipments.some(s => s.itemId === item.id && s.buyerSubmittedAt));
            if (!selectedPargeRate(rates, pargeRegion, pargeShop) && !allQuoted) throw buyerInputError('배송업체의 수령 지점을 다시 선택해 주세요.');
            selection = { destinationType: destinationId, destinationId, pargeRegion, pargeShop };
            method = 'delivery';
            carrier = destinationId === 'parge' ? '파르게' : '도도시';
            address = `${pargeRegion} (${pargeShop})`;
        } else {
            throw buyerInputError('배송지를 선택해 주세요.');
        }
        const groups = Checkout.groupItemsByVendor(context.bundleItems, context.vendors);
        const requestedMethods = requestedPaymentMethods(body, groups);
        const combinedShipping = await pargeDelay.bundle(context);
        const shipping = Checkout.allocateShipping(context.bundleItems, selection, {...context.channel,combinedShipping}, rates, unchangedDestination ? context.shipments : []);
        if (unchangedDestination) {
            for (const item of context.bundleItems) {
                const quoted = Checkout.newestShipment(context.shipments.filter(s => s.itemId === item.id && s.buyerSubmittedAt));
                if (!quoted) continue;
                shipping.allocations.set(item.id, Math.max(0, Number(quoted.cost) || 0));
                if (quoted.shippingSupportDate) {
                    shipping.supportDates ||= new Map(); shipping.supportAllocations ||= new Map(); shipping.grossAllocations ||= new Map();
                    shipping.supportDates.set(item.id, quoted.shippingSupportDate);
                    shipping.supportAllocations.set(item.id, Number(quoted.shippingSupportAmount) || 0);
                    shipping.grossAllocations.set(item.id, (Number(quoted.cost) || 0) + (Number(quoted.shippingSupportAmount) || 0));
                }
            }
        }
        if(options.operatorCustom?.allocations)for(const [id,cost] of options.operatorCustom.allocations)shipping.allocations.set(id,cost);
        const existingByItem = new Map(context.shipments.map((shipment) => [shipment.itemId, shipment]));
        const now = new Date().toISOString();
        const saved = [];
        const preservedShipmentIds = new Set();
        for (const group of groups) {
            const groupShipments = context.shipments.filter((shipment) => group.items.some((item) => item.id === shipment.itemId));
            const groupLatest = Checkout.newestShipment(groupShipments.filter(shipment => shipment.paymentStatus !== 'paid')) || Checkout.newestShipment(groupShipments);
            const paymentMethod = requestedMethods.get(group.key) || groupLatest?.paymentMethod || '';
            if (!destinationChanged && groupShipments.some(shipment => ['bank_transfer_reported', 'card_payment_reported'].includes(shipment.paymentStatus))) {
                // A vendor's pending report freezes only its own payment bundle.
                // Keep its quote, report and timestamps untouched while other vendors save.
                for (const shipment of groupShipments) {
                    saved.push(shipment);
                    preservedShipmentIds.add(shipment.id);
                }
                continue;
            }
            const allowedMethods = Checkout.normalizeVendorPaymentMethods(group.vendor);
            if (paymentMethod && (!Checkout.PAYMENT_METHODS.includes(paymentMethod) || !allowedMethods.includes(paymentMethod))) {
                throw buyerInputError(`${group.vendor?.name || '업체'}의 결제방식을 선택해 주세요.`);
            }
            if (!paymentMethod && requirePaymentMethod) throw buyerInputError(`${group.vendor?.name || '업체'}의 결제방식을 선택해 주세요.`);
            const settlement = groupSettlement(context, group);
            const shippingAmount = group.items.reduce((sum, item) => sum + (shipping.allocations.get(item.id) || 0), 0);
            const totalAmount = settlement.payableAuctionAmount + shippingAmount;
            const confirmedAmount = Checkout.confirmedAmount(groupShipments);
            const additional = confirmedAmount > 0 && confirmedAmount < totalAmount;
            const previousRequested = Math.max(0, Number(groupLatest?.paymentRequestedAmount) || 0);
            const amountChanged = previousRequested > 0 && previousRequested !== totalAmount;
            const methodChanged = Boolean(groupLatest?.paymentMethod) && groupLatest.paymentMethod !== paymentMethod;
            // A completed payment is history; only an outstanding guide needs retirement.
            const retireCard = (methodChanged || amountChanged) && groupLatest?.paymentStatus !== 'paid' && Boolean(groupLatest?.cardPaymentUrl || groupLatest?.cardNoticeMethod === 'external');
            const cardPaymentUrl = paymentMethod === 'card' && !amountChanged ? (groupLatest?.cardPaymentUrl || '') : '';
            const externalNotice = paymentMethod === 'card' && !amountChanged && groupLatest?.cardNoticeMethod === 'external' && Boolean(groupLatest?.cardLinkPreparedAt);
            const openStatus = confirmedAmount >= totalAmount && totalAmount > 0
                ? 'paid'
                : additional
                    ? 'additional_payment'
                    : !paymentMethod
                        ? 'awaiting_information'
                        : paymentMethod === 'card'
                        ? (cardPaymentUrl || externalNotice ? 'card_payment_pending' : 'card_link_pending')
                        : 'bank_transfer_pending';
            const bundleId = stableBuyerId('bundle', `${context.channel.id}:${group.key}:${context.anchorPhone}`);
            for (const item of group.items) {
                const current = existingByItem.get(item.id) || {};
                const keepCompletedItem = current.paymentStatus === 'paid' && Boolean(current.paymentConfirmedAt);
                const keepReported=destinationChanged && ['bank_transfer_reported','card_payment_reported'].includes(current.paymentStatus);
                const itemPaymentStatus = keepCompletedItem ? 'paid' : keepReported ? current.paymentStatus : openStatus;
                const record = sanitizeRecord('shipment', {
                    ...current,
                    id: current.id || stableBuyerId('shipment', `${context.channel.id}:${item.id}`),
                    itemId: item.id,
                    itemName: item.name || '',
                    itemLotNumber: Number(item.lotNumber) || 0,
                    itemVendorName: group.vendor?.name || item.vendorName || '',
                    vendorId: item.vendorId || group.vendor?.id || '',
                    recipientName: buyerDisplayName(item),
                    recipientPhone: context.anchorPhone,
                    method,
                    carrier,
                    address,
                    cost: shipping.allocations.get(item.id) || 0,
                    ...(shipping.supportDates?.get(item.id) ? {grossCost:shipping.grossAllocations.get(item.id)||0,shippingSupportAmount:shipping.supportAllocations.get(item.id)||0,shippingSupportDate:shipping.supportDates.get(item.id)} : {shippingSupportDate:'',shippingSupportAmount:0,grossCost:shipping.allocations.get(item.id)||0}),
                    status: itemPaymentStatus === 'paid' ? 'complete' : 'payment_pending',
                    note: current.note || '',
                    bundleId,
                    ...selection,
                    pickupAddress:fixed?.pickupAddress||(unchangedDestination?latest?.pickupAddress:'')||'',
                    bankSnapshot: current.bankSnapshot || (group.vendor.bankName&&group.vendor.bankAccount&&group.vendor.bankHolder ? {bankName:group.vendor.bankName,bankAccount:group.vendor.bankAccount,bankHolder:group.vendor.bankHolder} : null),
                    paymentMethod,
                    paymentStatus: itemPaymentStatus,
                    paymentRequestedAmount: keepReported ? current.paymentRequestedAmount : totalAmount,
                    shippingChangedAfterReport: keepReported && Number(current.paymentRequestedAmount)!==totalAmount,
                    cardLinkCancellationRequired: Boolean(current.cardLinkCancellationRequired) || (!keepReported && retireCard),
                    retiredCardPaymentUrl: retireCard ? groupLatest?.cardPaymentUrl || current.retiredCardPaymentUrl || '' : current.retiredCardPaymentUrl || '',
                    retiredCardNoticeMethod: retireCard ? groupLatest?.cardNoticeMethod : current.retiredCardNoticeMethod,
                    cardCancellationVersion: retireCard ? requestId : current.cardCancellationVersion || '',
                    paymentMethodPrevious: methodChanged ? groupLatest.paymentMethod : current.paymentMethodPrevious || '',
                    paymentMethodChangedAt: methodChanged ? now : current.paymentMethodChangedAt || '',
                    paymentConfirmedAmount: confirmedAmount,
                    paymentConfirmedAt: current.paymentConfirmedAt || '',
                    paymentConfirmationRequestId: current.paymentConfirmationRequestId || '',
                    cardPaymentUrl: keepReported ? current.cardPaymentUrl || '' : cardPaymentUrl,
                    cardNoticeMethod: externalNotice ? 'external' : 'link',
                    cardLinkPreparedAt: cardPaymentUrl || externalNotice ? (groupLatest?.cardLinkPreparedAt || '') : '',
                    cardLinkRequestId: cardPaymentUrl || externalNotice ? (groupLatest?.cardLinkRequestId || '') : '',
                    buyerPaymentReportedAt: keepCompletedItem || keepReported ? current.buyerPaymentReportedAt || '' : '',
                    buyerPaymentReportRequestId: keepCompletedItem || keepReported ? current.buyerPaymentReportRequestId || '' : '',
                    buyerSubmittedAt: now,
                    destinationRegisteredAt: unchangedDestination ? (current.destinationRegisteredAt || latest?.destinationRegisteredAt || latest?.buyerSubmittedAt || now) : now,
                    destinationRevisionId: directDestinationEdit ? requestId : current.destinationRevisionId || '',
                    buyerRequestId: requestId
                }, current);
                saved.push({...record,createdAt:current.createdAt||now,updatedAt:now});
            }
        }
        const recordsToWrite = saved.filter(record => !preservedShipmentIds.has(record.id));
        if (!recordsToWrite.length && preservedShipmentIds.size) {
            throw buyerInputError('해당 업체가 결제를 확인 중입니다. 확인 완료 후 추가 내역을 저장해 주세요.', 409);
        }
        const bundleIds = new Set(context.bundleItems.map((item) => item.id));
        context.shipments = [...context.shipments.filter((shipment) => !bundleIds.has(shipment.itemId)), ...saved];
        const notifications=[];
        if(!options.dryRun){
            const rows=recordsToWrite.map(s=>({key:channelKey(context.channel.id,'shipment',s.id),value:JSON.stringify({...s,createdAt:s.createdAt||now,updatedAt:now})}));
            if (!latest?.buyerSubmittedAt || destinationChanged) rows.push({key:buyerDestinationKey(context),value:JSON.stringify({...selection,address,sourceChannelId:context.channel.id,buyerSubmittedAt:now})});
            if(replacedRequest)rows.push({key:channelKey(context.channel.id,'checkoutchange',replacedRequest.id),value:JSON.stringify({...replacedRequest,state:'approved',reviewedBy:'buyer',reviewedAt:now,updatedAt:now,reason:'결제 확인 전 배송지 직접 수정',after:changeView(await buyerShippingPayload(context))})});
            const events=options.notificationRequest?await shippingRegistrationEvents(options.notificationRequest,context,previousNotices):[];
            if(notificationService?.prepare && (!context.channel.id.startsWith('checkout-test-')||testDeliveryChannels.has(context.channel.id)))for(const event of events){
                const prepared=await notificationService.prepare(context.channel.id,{...event,recipientPhone:context.channel.id.startsWith('checkout-test-')?'01049278600':event.recipientPhone,failureSmsFallback:true});
                if(!prepared.duplicate)rows.push({key:channelKey(context.channel.id,'notification',prepared.record.id),value:JSON.stringify(prepared.record)});
                notifications.push({configured:true,duplicate:prepared.duplicate,status:prepared.record.status});
            }
            await repository.upsertRows(rows);
            if(!notificationService?.prepare)for(const event of events)notifications.push(await enqueueNotification(context.channel.id,event));
        }
        if (!options.dryRun) { touchCheckout(context.channel.id); touchChannel(context.channel.id); }
        return { duplicate: false, records: saved, notifications, payload: await responsePayload(context) };
    }

    function checkoutActionReceiptKey(context, vendorKey, action, requestId) {
        return `checkout_action_v1::${sessionKey(JSON.stringify([context.channel.id,context.token.phoneHash,vendorKey,action,requestId]))}`;
    }

    async function readCheckoutActionReceipt(channelId, key, fingerprint) {
        const row = (await repository.getRowsByKeys([key]))[0];
        if (!row) return null;
        const receipt = JSON.parse(row.value);
        if (receipt.fingerprint !== fingerprint) throw buyerInputError('같은 요청으로 다른 내용을 저장할 수 없습니다. 새로고침 후 다시 확인해 주세요.',409);
        const notice = receipt.notificationId ? await repository.getRecord(channelId,'notification',receipt.notificationId) : null;
        return {notification:notice ? {configured:true,duplicate:true,status:notice.status} : receipt.notification};
    }

    async function commitCheckoutAction(context, key, fingerprint, saved, prepared) {
        const rows = saved.map(record=>({key:channelKey(context.channel.id,'shipment',record.id),value:JSON.stringify(record)}));
        let notification = prepared?.result || {configured:false,duplicate:false}, notificationId = '';
        const suppressed = context.channel.id.startsWith('checkout-test-') && !testDeliveryChannels.has(context.channel.id);
        if (prepared?.event && suppressed) notification = {configured:true,suppressed:true,status:'test_no_send'};
        else if (prepared?.event && notificationService?.prepare) {
            const event = {...prepared.event,allowSmsFallback:false,failureSmsFallback:true,
                recipientPhone:context.channel.id.startsWith('checkout-test-')?'01049278600':prepared.event.recipientPhone};
            const pending = await notificationService.prepare(context.channel.id,event);
            notificationId = pending.record.id;
            if (!pending.duplicate) rows.push({key:channelKey(context.channel.id,'notification',notificationId),value:JSON.stringify(pending.record)});
            notification = {configured:true,duplicate:pending.duplicate,status:pending.record.status};
        }
        rows.push({key,value:JSON.stringify({fingerprint,createdAt:new Date().toISOString(),itemIds:saved.map(s=>s.itemId),notificationId,notification})});
        await repository.upsertRows(rows);
        // Only legacy injected test adapters lack prepare; the server commits the outbox above.
        if (prepared?.event && !suppressed && notificationService && !notificationService.prepare) notification = await enqueueNotification(context.channel.id,prepared.event);
        return notification;
    }

    async function reportBuyerPayment(context, vendorKey, requestId, expectedVersion, req) {
        const cleanRequestId = cleanText(requestId, 80);
        if (cleanRequestId.length < 8) throw buyerInputError('결제 신고 요청값이 올바르지 않습니다.');
        const snapshot = await checkoutSnapshot(context);
        const group = snapshot.groups.find((entry) => entry.key === cleanText(vendorKey, 80));
        if (!group) throw buyerInputError('결제할 업체 내역을 찾을 수 없습니다.', 404);
        const receiptKey = checkoutActionReceiptKey(context,group.key,'payment-report',cleanRequestId);
        const receipt = await readCheckoutActionReceipt(context.channel.id,receiptKey,'payment-report');
        if (receipt) return {duplicate:true,payload:await buyerShippingPayload(context),group,...receipt};
        await assertNoCheckoutChange(context);
        const duplicateReport = async () => {
            const notification = await commitCheckoutAction(context,receiptKey,'payment-report',[],{result:{duplicate:true}});
            return {duplicate:true,payload:await buyerShippingPayload(context),group,notification};
        };
        if (group.shipments.length === group.items.length
            && group.shipments.every((shipment) => shipment.buyerPaymentReportRequestId === cleanRequestId)) {
            return duplicateReport();
        }
        if (!group.payment.latest?.paymentMethod) throw buyerInputError('배송지와 결제방식을 먼저 저장해 주세요.', 409);
        if (group.payment.status === 'paid') return duplicateReport();
        if (group.payment.latest.paymentMethod === 'card' && !group.payment.latest.cardPaymentUrl) {
            throw buyerInputError('업체에서 카드결제 링크를 준비하고 있습니다.', 409);
        }
        const nextStatus = group.payment.latest.paymentMethod === 'card' ? 'card_payment_reported' : 'bank_transfer_reported';
        const unpaid = group.shipments.filter(shipment => shipment.paymentStatus !== 'paid');
        if (unpaid.length && unpaid.every(shipment => shipment.paymentStatus === nextStatus)) {
            return duplicateReport();
        }
        // Validate the complete bundle before mutating any existing shipment.
        if (expectedVersion && !matchesPaymentVersion(context, group, expectedVersion)) throw buyerInputError('결제 정보가 변경되었습니다. 새로고침 후 다시 확인해 주세요.',409);
        if (group.items.some(item => !group.shipments.some(shipment => shipment.itemId === item.id))) {
            throw buyerInputError('추가 낙찰 내역의 배송정보를 먼저 저장해 주세요.', 409);
        }
        const now = new Date().toISOString();
        const saved = [];
        for (const item of group.items) {
            const current = group.shipments.find((shipment) => shipment.itemId === item.id);
            if (!current) throw buyerInputError('배송정보를 다시 저장해 주세요.', 409);
            if (current.paymentStatus === 'paid') continue;
            const record = sanitizeRecord('shipment', {
                ...current,
                paymentStatus: nextStatus,
                buyerPaymentReportedAt: now,
                buyerPaymentReportRequestId: cleanRequestId
            }, current);
            saved.push({...record,createdAt:current.createdAt||now,updatedAt:now});
        }
        const prepared = await prepareVendorPaymentReport(req,context,group,buyerDisplayName(group.items[0]),`payment-reported:${sessionKey(receiptKey)}`);
        const notification = await commitCheckoutAction(context,receiptKey,'payment-report',saved,prepared);
        const itemIds = new Set(group.items.map((item) => item.id));
        context.shipments = [...context.shipments.filter((shipment) => !itemIds.has(shipment.itemId)),
            ...group.shipments.filter((shipment) => shipment.paymentStatus === 'paid'), ...saved];
        touchCheckout(context.channel.id);
        touchChannel(context.channel.id);
        return { duplicate: false, payload: await buyerShippingPayload(context), group, notification };
    }

    async function confirmBuyerPayment(context, vendorKey, requestId, confirmation = {}, notificationRequest) {
        const cleanRequestId = cleanText(requestId, 80);
        if (cleanRequestId.length < 8) throw buyerInputError('결제 확인 요청값이 올바르지 않습니다.');
        const snapshot = await checkoutSnapshot(context);
        const group = snapshot.groups.find((entry) => entry.key === cleanText(vendorKey, 80));
        if (!group) throw buyerInputError('구매자 결제 묶음을 찾을 수 없습니다.', 404);
        // A lost response must not confirm later wins when the same request is retried.
        const receiptKey = `buyer_payment_confirmation_v1::${sessionKey(`${context.channel.id}:${context.token.phoneHash}:${group.key}:${cleanRequestId}`)}`;
        const receiptRow = (await repository.getRowsByKeys([receiptKey]))[0];
        if (receiptRow) {
            const receipt = JSON.parse(receiptRow.value);
            const notice = receipt.notificationId ? await repository.getRecord(context.channel.id,'notification',receipt.notificationId) : null;
            return {duplicate:true,payload:await buyerShippingPayload(context),group,notification:notice ? {configured:true,duplicate:true,status:notice.status} : receipt.notification};
        }
        await assertNoCheckoutChange(context);
        if (group.payment.status === 'paid') return { duplicate: true, payload: await buyerShippingPayload(context), group, notification:{duplicate:true} };
        if (!snapshot.selection || !group.payment.latest?.paymentMethod) throw buyerInputError('구매자가 배송지와 결제방식을 먼저 선택해야 합니다.', 409);
        if (group.shipments.some(s => s.paymentStatus !== 'paid' && s.cardLinkCancellationRequired)) throw buyerInputError('이전 카드 안내의 취소·차단을 먼저 확인해 주세요.', 409);
        if (group.shipments.length === group.items.length
            && group.shipments.every((shipment) => shipment.paymentConfirmationRequestId === cleanRequestId)) {
            return { duplicate: true, payload: await buyerShippingPayload(context), group, notification:{duplicate:true} };
        }
        if (group.payment.latest?.cardNoticeMethod === 'external' &&
            (Number(confirmation.expectedAmount) !== group.totalAmount || group.shipments.length !== group.items.length ||
             group.shipments.some(shipment => Number(shipment.paymentRequestedAmount) !== group.totalAmount))) {
            throw buyerInputError('결제금액이 변경되었습니다. 외부 결제 내역과 현재 금액을 다시 확인해 주세요.', 409);
        }
        if (confirmation.expectedVersion && !matchesPaymentVersion(context, group, confirmation.expectedVersion)) throw buyerInputError('결제 정보가 변경되었습니다. 새로고침 후 실제 결제 내역을 다시 확인해 주세요.',409);
        const now = new Date().toISOString();
        const saved = [];
        const existingByItem = new Map(group.shipments.map((shipment) => [shipment.itemId, shipment]));
        const reported = group.shipments.filter(shipment => ['bank_transfer_reported', 'card_payment_reported'].includes(shipment.paymentStatus));
        const reportedIds = new Set(reported.map(shipment => shipment.itemId));
        const shippingReview=reported.some(s=>s.shippingChangedAfterReport);
        if(shippingReview && (confirmation.shippingAmountReviewed!==true || Number(confirmation.expectedAmount)!==group.totalAmount))throw buyerInputError('배송지 변경으로 금액이 달라졌습니다. 실제 입금·승인 금액이 변경 금액과 일치하는지 다시 확인해 주세요.',409);
        const confirmationAmount = shippingReview ? group.totalAmount : reported.length
            ? Math.max(...reported.map(shipment => Number(shipment.paymentRequestedAmount) || 0))
            : group.totalAmount;
        const bundleId = group.payment.latest.bundleId || stableBuyerId('bundle', `${context.channel.id}:${group.key}:${context.anchorPhone}`);
        for (const item of group.items) {
            const current = existingByItem.get(item.id) || {};
            if (current.paymentStatus === 'paid' || (reported.length && !reportedIds.has(item.id))) {
                if (current.id) saved.push(current);
                continue;
            }
            const record = sanitizeRecord('shipment', {
                ...current,
                id: current.id || stableBuyerId('shipment', `${context.channel.id}:${item.id}`),
                itemId: item.id,
                itemName: item.name || '',
                itemLotNumber: Number(item.lotNumber) || 0,
                itemVendorName: group.vendor?.name || item.vendorName || '',
                vendorId: item.vendorId || group.vendor?.id || '',
                recipientName: buyerDisplayName(item),
                recipientPhone: context.anchorPhone,
                method: snapshot.selection.destinationType === 'pickup' ? 'pickup' : 'delivery',
                carrier: snapshot.selection.destinationType === 'parge' ? '파르게' : snapshot.selection.destinationType === 'dodosi' ? '도도시' : '',
                address: ['parge', 'dodosi'].includes(snapshot.selection.destinationType) ? `${snapshot.selection.pargeRegion} (${snapshot.selection.pargeShop})` : group.payment.latest.address,
                cost: snapshot.shipping.allocations.get(item.id) || 0,
                status: 'complete',
                note: current.note || '',
                bundleId,
                ...snapshot.selection,
                paymentMethod: group.payment.latest.paymentMethod,
                paymentStatus: 'paid',
                shippingChangedAfterReport: false,
                paymentRequestedAmount: confirmationAmount,
                paymentConfirmedAmount: confirmationAmount,
                paymentConfirmedAt: now,
                paymentConfirmationRequestId: cleanRequestId,
                cardPaymentUrl: group.payment.latest.cardPaymentUrl || '',
                cardLinkPreparedAt: group.payment.latest.cardLinkPreparedAt || '',
                cardLinkRequestId: group.payment.latest.cardLinkRequestId || '',
                buyerPaymentReportedAt: current.buyerPaymentReportedAt || group.payment.latest.buyerPaymentReportedAt || '',
                buyerPaymentReportRequestId: current.buyerPaymentReportRequestId || group.payment.latest.buyerPaymentReportRequestId || '',
                buyerSubmittedAt: current.buyerSubmittedAt || group.payment.latest.buyerSubmittedAt || now,
                buyerRequestId: current.buyerRequestId || group.payment.latest.buyerRequestId || ''
            }, current);
            saved.push({...record,createdAt:current.createdAt||now,updatedAt:now});
        }
        const rows = saved.filter(s=>s.paymentConfirmationRequestId===cleanRequestId).map(s=>({key:channelKey(context.channel.id,'shipment',s.id),value:JSON.stringify(s)}));
        const newlyConfirmedAmount = Math.max(0,confirmationAmount-group.payment.confirmedAmount);
        const prepared = notificationRequest ? await prepareBuyerStatusNotification(notificationRequest,{
            context,group,phone:context.anchorPhone,name:buyerDisplayName(group.items[0])
        },'buyer_payment_confirmed',`payment-confirmed:${sessionKey(receiptKey)}`,newlyConfirmedAmount) : null;
        let notification = prepared?.result || {configured:false,duplicate:false}, notificationId = '';
        const suppressed = context.channel.id.startsWith('checkout-test-') && !testDeliveryChannels.has(context.channel.id);
        if (prepared?.event && suppressed) notification = {configured:true,suppressed:true,status:'test_no_send'};
        else if (prepared?.event && notificationService?.prepare) {
            const event = {...prepared.event,allowSmsFallback:false,failureSmsFallback:true,
                recipientPhone:context.channel.id.startsWith('checkout-test-')?'01049278600':prepared.event.recipientPhone};
            const pending = await notificationService.prepare(context.channel.id,event);
            notificationId = pending.record.id;
            if (!pending.duplicate) rows.push({key:channelKey(context.channel.id,'notification',notificationId),value:JSON.stringify(pending.record)});
            notification = {configured:true,duplicate:pending.duplicate,status:pending.record.status};
        }
        rows.push({key:receiptKey,value:JSON.stringify({createdAt:now,amount:newlyConfirmedAmount,itemIds:saved.filter(s=>s.paymentConfirmationRequestId===cleanRequestId).map(s=>s.itemId),notificationId,notification})});
        // One durable write for every affected item, the receipt and the notification outbox.
        await repository.upsertRows(rows);
        // Compatibility for injected enqueue-only adapters. The server uses prepare above.
        if (prepared?.event && !suppressed && notificationService && !notificationService.prepare) notification = await enqueueNotification(context.channel.id,prepared.event);
        const itemIds = new Set(group.items.map((item) => item.id));
        context.shipments = [...context.shipments.filter((shipment) => !itemIds.has(shipment.itemId)), ...saved];
        touchCheckout(context.channel.id);
        touchChannel(context.channel.id);
        return { duplicate: false, payload: await buyerShippingPayload(context), group, notification };
    }

    async function vendorCheckoutContext(tokenOrPayload, event = '', { preferTodayEntry = false, identityOnly = false } = {}) {
        let token = typeof tokenOrPayload === 'string' ? verifyVendorCheckoutToken(tokenOrPayload) : tokenOrPayload;
        if (!token) return null;
        const catalog = await loadCatalog();
        const accessOrigin=token.accessOrigin||{channelId:token.channelId,vendorKey:token.vendorKey};
        const access = token.accessActor || token.accessSession ? await vendorAccess.authorize({...token,...accessOrigin}) : null;
        if ((token.accessActor || token.accessSession) && !access) return null;
        let profile = await vendorDirectory.profileFor(accessOrigin.channelId,accessOrigin.vendorKey);
        if(profile?.deletedAt)return null;
        if(access){
            const targetId=event||token.channelId,target=catalog.channels.find(c=>c.id===targetId);
            if(access.kind==='phone'&&targetId!==accessOrigin.channelId)return null;
            if(access.kind!=='phone'&&targetId!==accessOrigin.channelId&&target?.nationalRound?.parentId!==accessOrigin.channelId)return null;
            if(targetId!==accessOrigin.channelId&&!profile?.members.some(m=>m.channelId===targetId))return null;
            if(profile)profile={...profile,members:profile.members.filter(m=>access.kind==='phone'?m.channelId===accessOrigin.channelId&&m.vendorId===accessOrigin.vendorKey:m.channelId===accessOrigin.channelId||catalog.channels.some(c=>c.id===m.channelId&&c.nationalRound?.parentId===accessOrigin.channelId))};
            token={...token,accessOrigin};
        }
        if(event && event !== token.channelId) {
            const membership=profile?.members.find(member=>member.channelId===event);
            if(!membership)return null;
            token={...token,channelId:membership.channelId,vendorKey:membership.vendorId};
        }
        if(!access&&!event&&profile&&typeof tokenOrPayload==='string') {
            const candidates=profile.members.slice().sort((a,b)=>{
                const left=catalog.channels.find(c=>c.id===a.channelId),right=catalog.channels.find(c=>c.id===b.channelId);
                return Number(right?.status==='active')-Number(left?.status==='active')||String(right?.createdAt||'').localeCompare(String(left?.createdAt||''));
            });
            // A general entry link should open today's intake, even when a later
            // broadcast was created more recently. Explicit events and financial
            // links retain their existing selection rules.
            if(preferTodayEntry&&!token.checkoutRound){
                const now=bookingNow(),today=new Date(now+9*60*60*1000).toISOString().slice(0,10);
                for(const member of candidates){
                    const candidate=catalog.channels.find(c=>c.id===member.channelId);
                    const date=candidate?.nationalRound?.date||candidate?.shippingDefaults?.deliverySchedule?.auctionDate;
                    if(date!==today||!['active','draft'].includes(candidate?.status)||candidate?.dataAdapter!=='platform'||candidate?.features?.shipping===false)continue;
                    const policy=await vendorEntries.policy(candidate);
                    if(!vendorEntries.entriesOpen({channel:candidate},policy))continue;
                    const vendor=await vendorDirectory.find(member.channelId,member.vendorId);
                    if(!vendor||vendor.active===false)continue;
                    candidates.splice(candidates.indexOf(member),1);candidates.unshift(member);break;
                }
            }
            for(const member of candidates) {
                if(catalog.channels.some(c=>c.id===member.channelId)&&await vendorDirectory.find(member.channelId,member.vendorId)) {token={...token,channelId:member.channelId,vendorKey:member.vendorId};break}
            }
        }
        const channel = catalog.channels.find((entry) => entry.id === token.channelId);
        if (!channel || channel.features?.shipping === false || channel.dataAdapter !== 'platform') return null;
        const [items, shipments, vendors, archives] = await Promise.all([
            identityOnly?[]:repository.listRecords(channel.id, 'item'),
            identityOnly?[]:repository.listRecords(channel.id, 'shipment'),
            vendorDirectory.list(channel.id),
            identityOnly?[]:repository.listRecords(channel.id,'archive')
        ]);
        const vendor = vendors.find((entry) => entry.id === token.vendorKey)
            || vendors.find((entry) => entry.name === token.vendorKey);
        if (!vendor) return null;
        if(access&&vendor.active===false)return null;
        if(identityOnly)return {token,catalog,channel,vendors,vendor,profile,access,vendorKey:token.vendorKey};
        const rounds=CheckoutRounds.groups(channel,items,shipments,archives,i=>vendorKeyForItem(i)===token.vendorKey);
        const round=CheckoutRounds.select(rounds,token.checkoutRound||'');
        const ids=new Set(round.items.map(i=>i.id));
        return { token:{...token,checkoutRound:round.key}, catalog, channel, round:CheckoutRounds.publicRound(round),rounds:rounds.map(CheckoutRounds.publicRound),financialRounds:rounds,roundShipments:shipments, archives,items:round.items, shipments:shipments.filter(s=>ids.has(s.itemId)), vendors, vendor, profile, access, vendorKey: token.vendorKey };
    }

    async function vendorIntakeContext(context) {
        if(context?.channel.nationalRound?.parentId!==Booking.CHANNEL_ID)return context;
        // Resolve through the existing credential and exact shared membership.
        // Never grant access by a matching business name or contact number.
        return vendorCheckoutContext({...context.token,checkoutRound:''},Booking.CHANNEL_ID);
    }
    async function vendorBookingSummary(context) {
        const intake=await vendorIntakeContext(context);
        if(!intake)return {enabled:false};
        const summary=await booking.summary(intake);
        return {...summary,...(summary.enabled?{channelId:intake.channel.id}:{})};
    }

    // Restrict reuse to one response. A new request always rechecks the grant,
    // rates, payment state and settlement ledger, including after a write.
    function vendorSummaryReads() {
        const reads=new Map();
        function once(key,load) {
            if(!reads.has(key))reads.set(key,load());
            return reads.get(key);
        }
        return {
            rates:(provider,channel)=>once('rates:'+channel.id+':'+(provider||'parge'),()=>pargeRates(provider,channel)),
            changes:id=>once('changes:'+id,()=>repository.listRecords(id,'checkoutchange')),
            ledger:(id,keys)=>once('ledger:'+id,()=>repository.getRowsByKeys(keys))
        };
    }
    function vendorWorkFinance(context) {
        const reads=vendorSummaryReads();
        return require('./vendor-work-summary').summarize(context,{
            resolve:vendorCheckoutContext,
            bundles:scope=>vendorBuyerBundles(scope,reads.rates),
            settlement:(id,items,shipments,vendors,archives)=>organizerShippingSettlement(id,items,shipments,vendors,undefined,{reads,archives}),
            publicBuyer:vendorBuyerPublicPayload,
            pendingChange:async scope=>pendingCheckoutChange(scope,await reads.changes(scope.channel.id)),
            canReport:totals=>Boolean(totals.bank?.bankAccount&&normalizePhone(totals.bank.notificationPhone))
        });
    }
    async function vendorBuyerBundles(context,readRates=vendorSummaryReads().rates) {
        const resolved = await Promise.all(context.items.filter(isSoldItem).map(async (item) => ({
            item,
            phone: storedWinnerPhone(item) || (context.channel.status==='archived'||item.auctionArchiveId?'':await resolveWinnerPhone(item, bandMembership))
        })));
        const buyerRows = new Map();
        for (const entry of resolved) {
            if (!entry.phone || vendorKeyForItem(entry.item) !== context.vendorKey) continue;
            const phoneHash = sessionKey(entry.phone);
            if (!buyerRows.has(phoneHash)) buyerRows.set(phoneHash, { phoneHash, phone: entry.phone, vendorItems: [] });
            buyerRows.get(phoneHash).vendorItems.push(entry.item);
        }
        const bundles = [];
        for (const row of buyerRows.values()) {
            const bundleItems = resolved.filter((entry) => entry.phone && sessionKey(entry.phone) === row.phoneHash)
                .map((entry) => entry.item)
                .sort(Checkout.itemOrder);
            const buyerContext = {
                token: { channelId: context.channel.id, phoneHash: row.phoneHash },
                catalog: context.catalog,
                channel: context.channel,
                items: context.items,
                shipments: context.shipments,
                vendors: context.vendors,
                anchorPhone: row.phone,
                bundleItems
            };
            const snapshot = await checkoutSnapshot(buyerContext,readRates);
            const group = snapshot.groups.find((entry) => entry.key === context.vendorKey);
            if (!group) continue;
            bundles.push({
                id: stableBuyerId('buyer', `${context.channel.id}:${row.phoneHash}`),
                phone: row.phone,
                name: buyerDisplayName(group.items[0]),
                context: buyerContext,
                snapshot,
                group
            });
        }
        return bundles.sort((left, right) => {
            const leftOpen = left.group.payment.status === 'paid' ? 1 : 0;
            const rightOpen = right.group.payment.status === 'paid' ? 1 : 0;
            return leftOpen - rightOpen
                || String(right.group.payment.latest?.buyerPaymentReportedAt || right.group.payment.latest?.buyerSubmittedAt || '')
                    .localeCompare(String(left.group.payment.latest?.buyerPaymentReportedAt || left.group.payment.latest?.buyerSubmittedAt || ''))
                || left.name.localeCompare(right.name, 'ko');
        });
    }

    function vendorBuyerPublicPayload(bundle) {
        const { group, snapshot } = bundle;
        const latest = group.payment.latest;
        return {
            id: bundle.id,
            name: bundle.name,
            phone: bundle.phone,
            shippingNote: shipmentNotes(group.shipments),
            deliverySchedule: snapshot.deliverySchedule,
            canEditShippingNote: group.shipments.length > 0,
            shippingBreakdown: group.shippingBreakdown || null,
            destination: snapshot.selection ? {
                ...snapshot.selection,
                carrier: latest?.carrier || '',
                address: latest?.address || ''
            } : null,
            items: group.items.map((item) => ({
                ...checkoutItem(item),
                ...(item.status!=='sold'||!item.vendorId||!normalizePhone(item.winnerPhone)?{transferUnavailable:true}:{}),
                paid: group.shipments.find((shipment) => shipment.itemId === item.id)?.paymentStatus === 'paid'
            })),
            payment: {
                editVersion: group.editVersion,
                canResetCardGuide: canResetCardGuide(group),
                status: group.payment.status,
                method: latest?.paymentMethod || '',
                requestedAmount: group.totalAmount,
                confirmedAmount: group.payment.confirmedAmount,
                additionalDue: group.payment.additionalDue,
                confirmationDue: group.payment.confirmationDue ?? null,
                shippingChangedAfterReport: Boolean(latest?.shippingChangedAfterReport),
                reportedAmount: latest?.shippingChangedAfterReport ? Number(latest.paymentRequestedAmount)||0 : null,
                cardLinkCancellationRequired: Boolean(latest?.cardLinkCancellationRequired),
                retiredCardPaymentUrl: latest?.retiredCardPaymentUrl || '',
                retiredCardNoticeMethod: latest?.retiredCardNoticeMethod || 'link',
                cardCancellationVersion: latest?.cardCancellationVersion || '',
                previousMethod: latest?.paymentMethodPrevious || '',
                methodChangedAt: latest?.paymentMethodChangedAt || '',
                cardNoticeMethod: latest?.cardNoticeMethod || 'link',
                cardPaymentUrl: latest?.cardPaymentUrl || '',
                reportedAt: latest?.buyerPaymentReportedAt || '',
                confirmedAt: latest?.paymentConfirmedAt || ''
            },
            totals: {
                auctionAmount: group.settlement.originalAmount,
                discountAmount: group.settlement.discountAmount,
                payableAuctionAmount: group.settlement.payableAuctionAmount,
                shippingAmount: group.shippingAmount,
                shippingSupportAmount: group.shippingSupportAmount || 0,
                grossShippingAmount: group.shippingAmount + (group.shippingSupportAmount || 0),
                totalAmount: group.totalAmount
            }
        };
    }

    const organizerWaiver = require('./organizer-waiver');
    const organizerCommission = require('./organizer-commission-only');
    async function organizerShippingSettlement(channelId, items, shipments, vendors, scopedLedger, {reads,archives}={}) {
        const channel=(await loadCatalog()).channels.find(row=>row.id===channelId)||{};
        const fees=channel.vendorSettlement?.enabled?require('./auction-settlement').summarize(items,shipments,vendors,channel):[];
        const key = `creo_organizer_shipping_bank::${channelId}`;
        const ledgerKey = `creo_organizer_shipping_ledger::${channelId}`;
        const keys=[key,organizerCommission.key(channelId),...(scopedLedger ? [] : [ledgerKey])];
        const rows=reads&&!scopedLedger?await reads.ledger(channelId,keys):await repository.getRowsByKeys(keys);
        const agreements = organizerCommission.read(rows,channelId);
        let bank = {};
        try { bank = JSON.parse(rows.find(row => row.key === key)?.value || '{}'); } catch (_) {}
        // Financial history must fail closed if stored data is damaged.
        const allLedger = scopedLedger ?? JSON.parse(rows.find(row => row.key === ledgerKey)?.value || '[]');
        archives??=await repository.listRecords(channelId,'archive');
        const hasHistory=archives.some(a=>a.closedAt),itemIds=new Set(items.map(i=>i.id));
        const ledger=allLedger.filter(r=>r.itemIds?.length?r.itemIds.every(id=>itemIds.has(id)):!hasHistory);
        const unassignedReceiptCount=hasHistory?allLedger.filter(r=>vendors.some(v=>v.id===r.vendorId)&&!r.itemIds?.length&&['confirmed','pending'].includes(r.status)).length:0;
        const shippingFeeByVendor = new Map(require('./shipping-settlement').shippingFeeDetails(items, shipments, vendors, channel).map(row => [row.vendorId, row.shippingFeeItems]));
        const summaries = require('./shipping-settlement').summarizeShipping(items, shipments, vendors, channel).map(v => {
            // Delivery status is display-only. Never enrich the stored receipt
            // used for the revision check or the following ledger write.
            const history = ledger.filter(r => r.vendorId === v.vendorId)
                .map(r => r.status === 'pending' && r.notificationId ? {...r} : r);
            const receivedAmount = history.filter(r => r.status === 'confirmed').reduce((n,r) => n + r.amount, 0);
            const fee=fees.find(row=>row.vendorId===v.vendorId),totalAmount=v.totalAmount+(fee?.feeAmount||0);
            const unassignedReceiptCount=hasHistory?allLedger.filter(r=>r.vendorId===v.vendorId&&require('./organizer-receipt-scope').unresolved(r)).length:0;
            return organizerWaiver.project(organizerCommission.project({...v,shippingFeeItems:shippingFeeByVendor.get(v.vendorId)||[],...(fee?{...fee,shippingAmount:v.totalAmount}:{}),totalAmount, receivedAmount, remainingAmount:Math.max(0,totalAmount-receivedAmount), overpaidAmount:Math.max(0,receivedAmount-totalAmount), pendingReport:history.find(r => r.status === 'pending') || null, history,unassignedReceiptCount},items,agreements));
        });
        await Promise.all(summaries.map(async v => {
            if(v.pendingReport?.notificationId){
                const notification=await repository.getRecord(channelId,'notification',v.pendingReport.notificationId);
                v.pendingReport.notificationStatus=notification?.status || 'configuration_pending';
            }
        }));
        const changes=await repository.listRecords(channelId,'checkoutchange');
        for(const row of summaries) {
            row.remittance=row.waivedAt && row.remainingAmount>0
                ? {ready:false,reason:'면제 후 정산 금액이 변경되어 주관사 확인이 필요합니다.'}
                : require('./organizer-remittance').readiness(channel,items,shipments,vendors.find(v=>v.id===row.vendorId),changes,bookingNow());
        }
        // A channel-wide bank must never supersede a named payee of a private agreement.
        if(summaries.length===1&&summaries[0].commissionOnly&&summaries[0].organizerName!==bank.bankHolder)bank={};
        return {bank, vendors:summaries,unassignedReceiptCount,...(channel.vendorSettlement?.enabled||summaries.some(v=>v.commissionOnly)?{includesVendorFees:true}: {})};
    }

    async function reportOrganizerShipping(context, body) {
        const channelId = context.channel.id;
        const current = await organizerShippingSettlement(channelId,context.items,context.shipments,[context.vendor]);
        if(current.unassignedReceiptCount)throw buyerInputError('기존 입금의 회차를 확인 중입니다. 주관사 확인 후 정산을 진행해 주세요.',409);
        const row = current.vendors[0], bank = current.bank;
        const requestId = cleanText(body.requestId,80);
        if (requestId.length < 8) throw buyerInputError('다시 시도해 주세요.');
        if (row.history.some(r => r.id === requestId) || row.pendingReport) return {duplicate:true};
        if(!row.remittance.ready)throw buyerInputError(row.remittance.reason,409);
        if (!bank.bankAccount || !normalizePhone(bank.notificationPhone)) throw buyerInputError('주관사 계좌·알림번호 등록 대기 중입니다.',409);
        if (body.expectedBankUpdatedAt !== bank.updatedAt || Number(body.expectedAmount) !== row.remainingAmount || row.remainingAmount <= 0) throw buyerInputError('정산 금액·계좌가 변경되었습니다. 새로고침해 주세요.',409);
        if (!notificationService?.prepare) throw buyerInputError('알림 발송 설정을 확인해 주세요.',503);
        if (channelId.startsWith('checkout-test-') && !testDeliveryChannels.has(channelId)) throw buyerInputError('연습 채널은 알림 발송이 꺼져 있습니다.',409);
        const record = {id:requestId,itemIds:context.items.filter(i=>i.vendorId===context.vendor.id).map(i=>i.id),vendorId:context.vendor.id,vendorName:context.vendor.name,amount:row.remainingAmount,status:'pending',reportedAt:new Date().toISOString(),bank:{bankName:bank.bankName,bankAccount:bank.bankAccount,bankHolder:bank.bankHolder}};
        if(current.includesVendorFees) Object.assign(record,{kind:'vendor-settlement',entryFeeAmount:row.entryFeeAmount,commissionAmount:row.commissionAmount,shippingAmount:row.shippingAmount});
        const eventKey = 'shipping-remit:'+crypto.createHash('sha256').update(JSON.stringify([context.vendor.id,requestId])).digest('hex');
        const access = await organizerAccess.issue(channelId);
        const reportLink=require('./organizer-report-link'),reviewUrl=reportLink.link(access.code,record.id);
        const prepared = await notificationService.prepare(channelId,{eventKey,templateKey:current.includesVendorFees?'vendor_settlement_reported':'organizer_shipping_reported',recipientRole:'operator',recipientPhone:bank.notificationPhone,transport:current.includesVendorFees?'sms':'alimtalk',failureSmsFallback:true,variables:{업체명:context.vendor.name,입금금액:record.amount.toLocaleString('ko-KR'),주관사접속코드:access.code+'#'+reportLink.reference(record.id)},fallbackText:reportLink.message(record.amount,reviewUrl,current.includesVendorFees,record.vendorName)});
        record.notificationId = prepared.record.id;
        const key = `creo_organizer_shipping_ledger::${channelId}`;
        const rows = await repository.getRowsByKeys([key]);
        const ledger = JSON.parse(rows.find(r=>r.key===key)?.value || '[]');
        await repository.upsertRows([{key,value:JSON.stringify([...ledger,record])},{key:channelKey(channelId,'notification',prepared.record.id),value:JSON.stringify(prepared.record)}]);
        touchCheckout(channelId);
        return {duplicate:false,notification:{status:prepared.record.status}};
    }

    function vendorProfilePayload(context) {
        return {
            id: context.vendor.id,
            directoryRevision: context.vendor.directoryRevision || 0,
            ...(!canManageTransfer(context)?{transferRestricted:true,transferProfileEditable:canEditTransferProfile(context)}:{}),
            name: context.vendor.name,
            logoUrl: context.vendor.logoUrl || '',
            instagramId: context.vendor.instagramId || '',
            ...(context.access?.kind==='phone'&&context.access.role==='owner'?{
                businessRegistrationNumber:context.vendor.businessRegistrationNumber||''
            }:{}),
            manager: context.vendor.manager || '',
            phone: context.vendor.phone || '',
            inquiryPhone: Inquiry.inquiryPhone(context.vendor),
            inquiryPhoneMode: context.vendor.inquiryPhoneMode,
            kakaoUrl: Inquiry.kakaoUrl(context.vendor.kakaoUrl),
            bankName: context.vendor.bankName || '',
            bankAccount: context.vendor.bankAccount || '',
            bankHolder: context.vendor.bankHolder || '',
            bankRegistered: Boolean(context.vendor.bankName || context.vendor.bankAccount || context.vendor.bankHolder),
            paymentMethods: Checkout.normalizeVendorPaymentMethods(context.vendor)
        };
    }

    async function vendorCheckoutPayload(context) {
        const reads=vendorSummaryReads(),settlementSource={reads,archives:context.archives};
        const [bundles,totals,entrySummary,bookingSummary]=await Promise.all([
            vendorBuyerBundles(context,reads.rates),
            Promise.all((context.financialRounds||[]).map(async round=>{
                const ids=new Set(round.items.map(i=>i.id));
                return [round.key,await organizerShippingSettlement(context.channel.id,round.items,context.roundShipments.filter(s=>ids.has(s.itemId)),[context.vendor],undefined,settlementSource)];
            })),
            vendorEntries.summary(context).catch(()=>null),
            vendorBookingSummary(context)
        ]);
        const settlements=new Map(totals);
        const vendorItems = bundles.flatMap(bundle=>bundle.group.items);
        const [displayItems,changes]=await Promise.all([
            vendorEntries.hydrateItems(context.channel.id,vendorItems).then(items=>withCapturePhotos(repository,context.channel.id,items)),
            bundles.length?reads.changes(context.channel.id):[]
        ]);
        const displayById = new Map(displayItems.map(item=>[item.id,item]));
        const buyers = await Promise.all(bundles.map(async bundle => ({...vendorBuyerPublicPayload({...bundle,group:{...bundle.group,items:bundle.group.items.map(item=>displayById.get(item.id)||item)}}),changePending:Boolean(await pendingCheckoutChange(bundle.context,changes))})));
        return {
            revision: checkoutRevision(context.channel.id),
            // Navigation needs counts only; do not resolve/download entry photos.
            entrySummary,bookingSummary,
            vendorContacts: context.vendors.filter(v => v.id !== context.vendor.id).map(v => ({name:cleanText(v.name,80),phone:Inquiry.vendorContact(v)?.phone || ''})).sort((a,b) => a.name.localeCompare(b.name,'ko')),
            testDeliveryEnabled: testDeliveryChannels.has(context.channel.id),
            channel: { id: context.channel.id, name: context.channel.name, status: context.channel.status, checkoutOpen:CheckoutRounds.open(context.channel) },
            round:context.round,rounds:(context.rounds||[]).map(round=>{const settlement=settlements.get(round.key),own=settlement?.vendors[0];return {...round,settlementRemaining:own?.remainingAmount||0,settlementPending:!!own?.pendingReport,settlementNeedsReview:!!settlement?.unassignedReceiptCount};}),
            events: (context.profile?.members || [{channelId:context.channel.id}]).map(member => {
                const channel=context.catalog.channels.find(row=>row.id===member.channelId);
                return channel ? {id:channel.id,name:channel.name,status:channel.status} : null;
            }).filter(Boolean),
            vendor:vendorProfilePayload(context),
            summary: {
                buyerCount: buyers.length,
                itemCount: buyers.reduce((sum, buyer) => sum + buyer.items.length, 0),
                openCount: buyers.filter((buyer) => buyer.payment.status !== 'paid').length,
                reportedCount: buyers.filter((buyer) => ['bank_transfer_reported', 'card_payment_reported'].includes(buyer.payment.status)).length
            },
            shippingSettlement: await (async () => {
                const settlement = settlements.get(context.round?.key)||await organizerShippingSettlement(context.channel.id, context.items, context.shipments, [context.vendor],undefined,settlementSource);
                const {notificationPhone,...bank} = settlement.bank;
                const vendors=settlement.vendors.map(v=>({...v,history:v.history.map(({memo,depositSignature,depositRequestId,waiverBatch,...receipt})=>receipt)}));
                return {...settlement,vendors,bank,notificationReady:Boolean(normalizePhone(notificationPhone))};
            })(),
            buyers
        };
    }

    async function vendorStatusPayload(context) {
        const payload = await vendorCheckoutPayload(context);
        return {
            revision: payload.revision,
            channel: payload.channel,
            vendor: { id: payload.vendor.id, name: payload.vendor.name, manager: payload.vendor.manager },
            summary: { buyerCount: payload.summary.buyerCount, itemCount: payload.summary.itemCount },
            buyers: payload.buyers.map((buyer) => {
                const status = buyer.payment.status;
                return {
                    id: buyer.id,
                    name: buyer.name,
                    phoneLast4: String(buyer.phone || '').replace(/[^0-9]/g, '').slice(-4),
                    destination: buyer.destination?.address || '',
                    items: buyer.items.map(({ id, lotNumber, name, soldAmount, paid }) => ({ id, lotNumber, name, soldAmount, completed: paid })),
                    progress: {
                        status: status === 'paid'
                            ? 'complete'
                            : ['bank_transfer_reported', 'card_payment_reported'].includes(status)
                                ? 'buyer_reported'
                                : buyer.destination
                                    ? 'information_registered'
                                    : 'awaiting_information'
                    }
                };
            })
        };
    }

    async function vendorBuyerBundle(context, buyerId) {
        return (await vendorBuyerBundles(context)).find((entry) => entry.id === cleanText(buyerId, 64)) || null;
    }

    function shipmentNotes(shipments) {
        return [...new Set(shipments.map(row => cleanText(row.note, 500)).filter(Boolean))].join(' · ');
    }

    function vendorShippingLock(bundle) {
        if (!CheckoutRounds.open(bundle.context.channel)) return '종료된 경매는 조회만 가능해요.';
        if (bundle.snapshot.groups.length !== 1) return '다른 업체와 합배송 중이에요. 수령지 변경은 운영자에게 요청해 주세요.';
        if (!bundle.snapshot.selection || bundle.group.items.length !== bundle.group.shipments.length) return '구매자의 수령 정보 등록 후 변경할 수 있어요.';
        if (bundle.group.shipments.some(checkoutChangeLocked)) return '결제 신고·확인 또는 발송된 내역이에요. 수령지 변경은 운영자에게 요청해 주세요.';
        return '';
    }

    async function vendorShippingEditor(context, buyerId) {
        const bundle = await vendorBuyerBundle(context, buyerId);
        if (!bundle) throw buyerInputError('구매자 내역을 찾을 수 없습니다.', 404);
        const payload = await buyerShippingPayload(bundle.context);
        const lockedReason = vendorShippingLock(bundle) || (await pendingCheckoutChange(bundle.context) ? '운영자가 변경 요청을 확인 중이에요.' : '');
        return {
            buyerId: bundle.id, name: bundle.name, expectedVersion: buyerEditVersion(bundle.context),
            note: shipmentNotes(bundle.group.shipments), canEditDestination: !lockedReason, lockedReason,
            selection: bundle.snapshot.selection, address: bundle.group.payment.latest?.address || '',
            destinations: payload.destinations, carriers: payload.carriers,
            itemCount: bundle.group.items.length, auctionAmount: bundle.group.settlement.payableAuctionAmount,
            shippingAmount: bundle.group.shippingAmount, totalAmount: bundle.group.totalAmount,
            hasCardGuide: bundle.group.shipments.some(row => row.cardPaymentUrl || row.cardNoticeMethod === 'external')
        };
    }

    async function operatorShippingContext(channelId, itemId, archiveId) {
        const channel = (await loadCatalog()).channels.find(row=>row.id===channelId);
        if (!channel || channel.dataAdapter!=='platform' || !CheckoutRounds.open(channel)) throw buyerInputError('조회할 수 있는 경매를 다시 선택해 주세요.',409);
        const data = await workspace(channelId);
        const scoped = await OperationRounds.scopedWorkspace(repository,channel,data,archiveId);
        const item = scoped.items.find(row=>row.id===itemId && isSoldItem(row));
        if (!item) throw buyerInputError('회차가 변경되었습니다. 해당 회차의 낙찰자를 다시 선택해 주세요.',409);
        const phone = storedWinnerPhone(item) || (item.auctionArchiveId || channel.status==='archived' ? '' : await resolveWinnerPhone(item,bandMembership));
        if (!phone) throw buyerInputError('낙찰자 전화번호를 먼저 확인해 주세요.',422);
        const context = await buyerBundleContext({v:2,...await buyerLinkSubject(channelId,phone,item),itemId},{operatorAccess:true});
        if (!context) throw buyerInputError('낙찰자 내역을 다시 선택해 주세요.',404);
        return context;
    }

    async function operatorPaymentDetails(context, itemId) {
        const anchor=context.bundleItems.find(item=>item.id===itemId), snapshot=await checkoutSnapshot(context);
        const group=snapshot.groups.find(row=>row.key===vendorKeyForItem(anchor || {}));
        if(!anchor || !group)throw buyerInputError('선택한 낙찰자의 결제 내역을 찾을 수 없습니다.',404);
        const requiresCardCancellation=group.shipments.some(row=>row.cardLinkCancellationRequired || row.cardPaymentUrl || row.cardNoticeMethod==='external' || row.cardLinkPreparedAt);
        let reason='';
        if(group.shipments.some(checkoutChangeLocked))reason='결제 신고·확인 또는 발송 후에는 결제수단을 변경할 수 없어요.';
        else if(await pendingCheckoutChange(context))reason='변경 요청을 승인·반려한 뒤 결제수단을 변경해 주세요.';
        else if(!snapshot.selection || group.items.some(item=>!group.shipments.some(row=>row.itemId===item.id && row.buyerSubmittedAt)))reason='수령 정보를 먼저 저장해 주세요.';
        const allowedMethods=Checkout.normalizeVendorPaymentMethods(group.vendor);
        if(!reason && !allowedMethods.length)reason='업체의 결제수단을 먼저 설정해 주세요.';
        return {snapshot,group,details:{itemId,vendorKey:group.key,method:group.payment.latest?.paymentMethod || '',allowedMethods,
            canEdit:!reason,reason,requiresCardCancellation,amount:group.totalAmount}};
    }

    async function saveOperatorPaymentDetails(context, body) {
        const requestId=cleanText(body.requestId,80), itemId=cleanText(body.itemId,64), paymentMethod=cleanText(body.paymentMethod,30);
        if(requestId.length<8)throw buyerInputError('저장 요청값이 올바르지 않습니다. 다시 열어 주세요.');
        const {snapshot,group,details}=await operatorPaymentDetails(context,itemId);
        if(body.vendorKey!==undefined && body.vendorKey!==group.key)throw buyerInputError('선택한 개체의 업체를 다시 확인해 주세요.',409);
        const receiptKey=checkoutActionReceiptKey(context,group.key,'operator-payment:'+context.round.key,requestId);
        const fingerprint=sessionKey(JSON.stringify([itemId,body.expectedArchiveId,body.expectedVersion,paymentMethod,body.expectedAmount,body.confirmedCardLinksCancelled===true,body.confirmedUnpaid===true]));
        if(await readCheckoutActionReceipt(context.channel.id,receiptKey,fingerprint))return {duplicate:true};
        if(!body.expectedVersion || body.expectedVersion!==buyerEditVersion(context))throw buyerInputError('낙찰·결제 정보가 바뀌었습니다. 창을 닫고 다시 열어 주세요.',409);
        if(!details.canEdit)throw buyerInputError(details.reason,409);
        if(!Checkout.PAYMENT_METHODS.includes(paymentMethod) || !details.allowedMethods.includes(paymentMethod))throw buyerInputError('업체에서 가능한 결제수단을 선택해 주세요.');
        if(!Number.isFinite(body.expectedAmount) || body.expectedAmount!==group.totalAmount)throw buyerInputError('결제금액이 바뀌었습니다. 창을 닫고 다시 확인해 주세요.',409);
        const changed=paymentMethod!==details.method;
        if(changed && details.requiresCardCancellation && (body.confirmedCardLinksCancelled!==true || body.confirmedUnpaid!==true))throw buyerInputError('기존 카드 안내를 취소·차단하고 미결제 상태인지 확인해 주세요.',409);
        const now=new Date().toISOString();
        let saved=[];
        if(changed) {
            // Share canonical checkout validation and card-guide retirement, but
            // persist only this vendor's payment fields. Shipping, bank snapshots,
            // confirmed amounts and provider references remain immutable here.
            const copy=structuredClone(context);
            const result=await saveBuyerShipping(copy,{...snapshot.selection,requestId:'operator-payment-'+sessionKey(receiptKey).slice(0,40),
                payments:[{vendorKey:group.key,method:paymentMethod}]},{dryRun:true,requirePaymentMethod:false});
            if(result.payload.vendors.find(row=>row.key===group.key)?.totals.totalAmount!==body.expectedAmount)throw buyerInputError('결제금액이 바뀌었습니다. 창을 닫고 다시 확인해 주세요.',409);
            const fields=['paymentMethod','paymentStatus','paymentRequestedAmount','paymentMethodPrevious','paymentMethodChangedAt',
                'cardPaymentUrl','cardNoticeMethod','cardLinkPreparedAt','cardLinkRequestId','cardLinkCancellationRequired',
                'retiredCardPaymentUrl','retiredCardNoticeMethod','cardCancellationVersion'];
            saved=group.shipments.map(current=>{
                const prepared=result.records.find(row=>row.id===current.id);
                if(!prepared || prepared.paymentMethod!==paymentMethod)throw buyerInputError('결제 내역이 바뀌었습니다. 다시 확인해 주세요.',409);
                const patch=Object.fromEntries(fields.map(key=>[key,prepared[key]]));
                if(details.requiresCardCancellation)Object.assign(patch,{paymentStatus:paymentMethod==='card'?'card_link_pending':'bank_transfer_pending',cardPaymentUrl:'',cardNoticeMethod:'link',cardLinkPreparedAt:'',cardLinkRequestId:'',cardLinkCancellationRequired:false,
                    retiredCardPaymentUrl:current.cardPaymentUrl || current.retiredCardPaymentUrl || '',retiredCardNoticeMethod:current.cardNoticeMethod || current.retiredCardNoticeMethod || 'link',cardCancellationVersion:requestId});
                return {...current,...patch,updatedAt:now};
            });
        }
        const rows=saved.map(row=>({key:channelKey(context.channel.id,'shipment',row.id),value:JSON.stringify(row)}));
        rows.push({key:receiptKey,value:JSON.stringify({fingerprint,createdAt:now,action:'operator-payment',vendorKey:group.key,
            itemIds:group.items.map(item=>item.id),previousShipments:group.shipments,paymentMethod,
            confirmedUnpaid:body.confirmedUnpaid===true,confirmedCardLinksCancelled:body.confirmedCardLinksCancelled===true,
            notification:{skipped:true,reason:'operator_payment_edit'}})});
        await repository.upsertRows(rows);
        touchCheckout(context.channel.id);touchChannel(context.channel.id);
        return {duplicate:false};
    }

    async function prepareOperatorShipping(context, body) {
        const input=body.shipping || {}, latest=latestBundleShipment(context), before=await checkoutSnapshot(context);
        if (typeof body.note!=='string' || body.note.length>500) throw buyerInputError('메모는 500자 이내로 입력해 주세요.');
        const note=cleanText(body.note,500), vendorKey=vendorKeyForItem(context.bundleItems.find(item=>item.id===body.itemId));
        let selection, address, carrier='', method, operatorCustom;
        if (input.type==='직접수령') {
            address=cleanText(input.region,300);method='pickup';
            const pickup=(await roundPickup.merge(context.channel,pickupDestinations(context.channel),context)).find(row=>row.label===address);
            if (!pickup && !(latest?.method==='pickup' && latest.address===address)) throw buyerInputError('직수령 장소를 다시 선택해 주세요.');
            selection={destinationId:pickup?.id || latest.destinationId,pargeRegion:'',pargeShop:''};
        } else if(input.type==='배송') {
            method='delivery';carrier=cleanText(input.company,120);
            const provider=({'파르게':'parge','도도시':'dodosi'})[carrier];
            if(provider) {
                selection={destinationId:provider,pargeRegion:cleanText(input.region,80),pargeShop:cleanText(input.hub,120)};
                address=`${selection.pargeRegion} (${selection.pargeShop})`;
            } else {
                address=cleanText(input.address,300);
                if(!carrier || !address)throw buyerInputError('배송사와 배송지를 입력해 주세요.');
                // Manual carriers keep the existing editor's separately arranged fee.
                // Only this authenticated operator endpoint supplies the option.
                operatorCustom={carrier,address};selection={destinationId:'operator-custom',pargeRegion:'',pargeShop:''};
            }
        } else throw buyerInputError('배송 방식을 선택해 주세요.');
        const oldAddress=String(latest?.address||'').replace(/\s*\[(?:메모|요청):[\s\S]*\]\s*$/,'').trim();
        const changed=!latest || latest.method!==method || (latest.carrier||'')!==carrier || oldAddress!==address;
        const now=new Date().toISOString();
        let records, operatorAdjustment;
        const copy=structuredClone(context);
        if(changed) {
            await assertNoCheckoutChange(context);
            if(ownCheckoutShipments(context).some(row=>row.trackingNumber || ['shipped','delivered','received'].includes(row.status))) throw buyerInputError('이미 발송된 내역입니다. 배송업체에 먼저 변경 가능 여부를 확인해 주세요.',409);
            if(carrier==='랩팡') {
                const stored=(await repository.getRowsByKeys(['shipping_rate_wrapang']))[0];
                const data=(stored?JSON.parse(stored.value):require('./public/wrapang_data.json')).data;
                const rate=data?.[input.region]?.find(row=>row.shop===input.hub);
                if(!rate)throw buyerInputError('랩팡 수령 지점을 다시 선택해 주세요.');
                const base=Math.round(Number(rate.cost)|| (String(input.region).includes('제주')?55000:25000));
                const total=n=>n<1?0:base+(n<=4?(n-1)*7000:n<=20?28000:35000);
                operatorCustom.allocations=new Map([...context.bundleItems].sort(Checkout.itemOrder).map((item,index)=>[item.id,total(index+1)-total(index)]));
            }
            const result=await saveBuyerShipping(copy,{...selection,requestId:body.requestId},{dryRun:true,requirePaymentMethod:false,operatorCustom});
            const after=await checkoutSnapshot(copy);
            const affected=before.groups.filter(group=>group.shipments.some(destinationChangeLocked) && group.totalAmount!==after.groups.find(row=>row.key===group.key)?.totalAmount);
            if(affected.length) {
                const reason='이미 확인된 결제금액이 달라져 저장할 수 없어요. 업체와 차액을 확인해 주세요. 이 화면은 자동 결제·환불을 처리하지 않아요.';
                if(body.action!=='quote')throw buyerInputError(reason,409);
                operatorAdjustment={canSave:false,reason,vendors:affected.map(group=>{
                    const proposedAmount=after.groups.find(row=>row.key===group.key).totalAmount;
                    return {key:group.key,name:group.vendor?.name||group.key,beforeAmount:group.totalAmount,proposedAmount,confirmedAmount:group.payment.confirmedAmount,difference:proposedAmount-group.totalAmount};
                })};
            }
            records=result.records.map(row=>({...row,destinationRevisionId:body.requestId}));
        } else records=ownCheckoutShipments(context);
        records=records.map(row=>row.vendorId===vendorKey || context.bundleItems.some(item=>item.id===row.itemId && vendorKeyForItem(item)===vendorKey)
            ? {...row,note,updatedAt:row.note===note?row.updatedAt:now} : row);
        const ids=new Set(records.map(row=>row.itemId));
        copy.shipments=[...copy.shipments.filter(row=>!ids.has(row.itemId)),...records];
        return {records,changed,selection,address,payload:{...await buyerShippingPayload(copy),...(operatorAdjustment?{operatorAdjustment}:{})}};
    }

    async function saveOperatorShipping(context, body) {
        const requestId=cleanText(body.requestId,80);
        if(requestId.length<8)throw buyerInputError('저장 요청값이 올바르지 않습니다. 다시 열어 주세요.');
        const receiptKey=checkoutActionReceiptKey(context,body.itemId,'operator-shipping:'+context.round.key,requestId);
        const fingerprint=sessionKey(JSON.stringify([body.itemId,body.expectedArchiveId,body.expectedVersion,body.shipping,body.note,body.expectedAmount]));
        if(body.action!=='quote' && await readCheckoutActionReceipt(context.channel.id,receiptKey,fingerprint))return {duplicate:true};
        if(!body.expectedVersion || body.expectedVersion!==buyerEditVersion(context))throw buyerInputError('낙찰·결제 정보가 바뀌었습니다. 창을 닫고 다시 열어 주세요.',409);
        const prepared=await prepareOperatorShipping(context,{...body,requestId});
        if(body.action==='quote')return prepared.payload;
        if(!Number.isFinite(body.expectedAmount) || body.expectedAmount!==prepared.payload.totals.totalAmount)throw buyerInputError('금액이 바뀌었습니다. 창을 닫고 다시 확인해 주세요.',409);
        const now=new Date().toISOString(), rows=prepared.records.map(row=>({key:channelKey(context.channel.id,'shipment',row.id),value:JSON.stringify(row)}));
        if(prepared.changed)rows.push({key:buyerDestinationKey(context),value:JSON.stringify({...prepared.selection,destinationType:prepared.records[0]?.destinationType||'',address:prepared.address,sourceChannelId:context.channel.id,buyerSubmittedAt:now})});
        rows.push({key:receiptKey,value:JSON.stringify({fingerprint,createdAt:now,action:'operator-shipping',itemIds:prepared.records.map(row=>row.itemId),previousShipments:ownCheckoutShipments(context),notification:{skipped:true,reason:'operator_shipping_edit'}})});
        await repository.upsertRows(rows);
        touchCheckout(context.channel.id);touchChannel(context.channel.id);
        return {duplicate:false};
    }

    async function saveVendorShipping(context, body) {
        const requestId = cleanText(body.requestId, 80);
        if (requestId.length < 8) throw buyerInputError('저장 요청값이 올바르지 않습니다. 다시 열어 주세요.');
        const bundle = await vendorBuyerBundle(context, body.buyerId);
        if (!bundle) throw buyerInputError('구매자 내역을 찾을 수 없습니다.', 404);
        if (typeof body.note !== 'string' || body.note.length > 500) throw buyerInputError('메모는 500자 이내로 입력해 주세요.');
        const note = cleanText(body.note, 500);
        const selection = {destinationId:cleanText(body.destinationId,80),pargeRegion:cleanText(body.pargeRegion,80),pargeShop:cleanText(body.pargeShop,120)};
        const receiptKey = checkoutActionReceiptKey(bundle.context, bundle.group.key, 'vendor-shipping', requestId);
        const fingerprint = sessionKey(JSON.stringify([body.expectedVersion, selection, note, body.expectedAmount]));
        if (await readCheckoutActionReceipt(context.channel.id, receiptKey, fingerprint)) return {duplicate:true};
        if (!body.expectedVersion || body.expectedVersion !== buyerEditVersion(bundle.context)) throw buyerInputError('수령·결제 정보가 변경되었습니다. 창을 닫고 다시 열어 주세요.',409);
        if (!bundle.group.shipments.length) throw buyerInputError('구매자가 수령 정보를 등록한 뒤 메모를 남겨 주세요.',409);
        const previous = bundle.snapshot.selection || {};
        const changed = Object.keys(selection).some(key => selection[key] !== (previous[key] || ''));
        let saved, total = bundle.group.totalAmount;
        const now = new Date().toISOString();
        if (changed) {
            const reason = vendorShippingLock(bundle);
            if (reason) throw buyerInputError(reason,409);
            await assertNoCheckoutChange(bundle.context);
            // Reuse the buyer's fee allocation and card invalidation logic, but commit
            // our scoped shipments and audit receipt in one durable transaction below.
            const result = await saveBuyerShipping(structuredClone(bundle.context), {
                ...selection, requestId,
                payments:[{vendorKey:bundle.group.key,method:bundle.group.payment.latest?.paymentMethod || ''}]
            }, {dryRun:true,requirePaymentMethod:false});
            saved = result.records.map(row => ({...row,note,destinationRevisionId:requestId}));
            total = result.payload.totals.totalAmount;
        } else {
            // A note-only edit must not reprice, reset a report or touch paid fields.
            saved = bundle.group.shipments.map(row => ({...row,note,updatedAt:now}));
        }
        if (!Number.isFinite(body.expectedAmount) || body.expectedAmount !== total) throw buyerInputError('배송비가 변경되었습니다. 창을 닫고 금액을 다시 확인해 주세요.',409);
        const rows = saved.map(row => ({key:channelKey(context.channel.id,'shipment',row.id),value:JSON.stringify(row)}));
        if (changed) rows.push({key:buyerDestinationKey(bundle.context),value:JSON.stringify({
            ...shipmentSelection(saved[0],context.channel),address:saved[0].address,
            sourceChannelId:context.channel.id,buyerSubmittedAt:now
        })});
        rows.push({key:receiptKey,value:JSON.stringify({fingerprint,createdAt:now,action:'vendor-shipping',
            vendorKey:bundle.group.key,previousShipments:bundle.group.shipments,
            itemIds:saved.map(row=>row.itemId),notification:{skipped:true,reason:'vendor_shipping_edit'}})});
        await repository.upsertRows(rows);
        touchCheckout(context.channel.id); touchChannel(context.channel.id);
        return {duplicate:false};
    }

    function canResetCardGuide(group) {
        const unpaid = group.shipments.filter(row => row.paymentStatus !== 'paid');
        return group.payment.status !== 'paid'
            && group.payment.latest?.paymentMethod === 'card'
            && unpaid.length > 0
            && group.items.every(item => group.shipments.some(row => row.itemId === item.id))
            && unpaid.every(row => !destinationChangeLocked(row) && row.paymentMethod === 'card' && !row.cardLinkCancellationRequired)
            && unpaid.some(row => row.cardLinkPreparedAt || row.cardPaymentUrl || row.cardNoticeMethod === 'external');
    }

    async function resetCardPaymentGuide(context, body) {
        const requestId = cleanText(body.requestId, 80);
        if (requestId.length < 8) throw buyerInputError('변경 요청값이 올바르지 않습니다. 새로고침 후 다시 시도해 주세요.');
        const bundle = await vendorBuyerBundle(context, body.buyerId);
        if (!bundle) throw buyerInputError('구매자 결제 내역을 찾을 수 없습니다.', 404);
        const { group } = bundle;
        const receiptKey = checkoutActionReceiptKey(bundle.context, group.key, 'card-reset', requestId);
        const fingerprint = sessionKey(JSON.stringify([body.expectedVersion, body.expectedAmount, body.confirmedOldCardLinkCancelled, body.confirmedUnpaid]));
        if (await readCheckoutActionReceipt(context.channel.id, receiptKey, fingerprint)) return { duplicate: true };
        await assertNoCheckoutChange(bundle.context);
        if (body.confirmedOldCardLinkCancelled !== true || body.confirmedUnpaid !== true) throw buyerInputError('기존 결제 앱에서 요청을 취소·차단하고 미결제 상태인지 확인해 주세요.', 409);
        if (!body.expectedVersion || !matchesPaymentVersion(bundle.context, group, body.expectedVersion) || Number(body.expectedAmount) !== group.totalAmount) throw buyerInputError('결제 정보가 변경되었습니다. 새로고침 후 다시 확인해 주세요.', 409);
        if (!canResetCardGuide(group)) throw buyerInputError('대기로 변경할 수 없는 내역입니다. 결제 확인·발송 상태를 확인해 주세요.', 409);
        const now = new Date().toISOString();
        const unpaid = group.shipments.filter(row => row.paymentStatus !== 'paid');
        const rows = unpaid.map(current => ({key:channelKey(context.channel.id,'shipment',current.id),value:JSON.stringify({
            ...current, cardPaymentUrl:'', cardNoticeMethod:'link', cardLinkPreparedAt:'', cardLinkRequestId:'',
            cardLinkCancellationRequired:false, retiredCardPaymentUrl:current.cardPaymentUrl || '',
            retiredCardNoticeMethod:current.cardNoticeMethod || 'link', cardCancellationVersion:requestId,
            paymentStatus:'card_link_pending', buyerPaymentReportedAt:'', buyerPaymentReportRequestId:'',
            shippingChangedAfterReport:false, paymentRequestedAmount:group.totalAmount, updatedAt:now
        })}));
        // Keep the old guide and buyer report in the same durable transaction as the reset.
        rows.push({key:receiptKey,value:JSON.stringify({fingerprint,createdAt:now,action:'card-reset',vendorKey:group.key,
            itemIds:unpaid.map(row=>row.itemId),previousShipments:unpaid,
            notification:{skipped:true,reason:'card_guide_reset'}})});
        await repository.upsertRows(rows);
        touchCheckout(context.channel.id); touchChannel(context.channel.id);
        return { duplicate:false };
    }

    async function saveCardPaymentLink(context, buyerId, rawUrl, requestId, confirmation = {}, req) {
        const cleanRequestId = cleanText(requestId, 80);
        if (cleanRequestId.length < 8) throw buyerInputError('카드 링크 요청값이 올바르지 않습니다.');
        const external = confirmation.cardNoticeMethod === 'external';
        const cardPaymentUrl = external ? '' : Checkout.validateCardPaymentUrl(rawUrl);
        if (!external && !cardPaymentUrl) throw buyerInputError('외부에서 열 수 있는 HTTPS 카드결제 주소를 입력해 주세요.');
        const bundle = await vendorBuyerBundle(context, buyerId);
        if (!bundle) throw buyerInputError('구매자 결제 내역을 찾을 수 없습니다.', 404);
        const { group } = bundle;
        const receiptKey = checkoutActionReceiptKey(bundle.context,group.key,'card-link',cleanRequestId);
        const fingerprint = sessionKey(JSON.stringify([external?'external':'link',cardPaymentUrl,confirmation.expectedAmount??null]));
        const receipt = await readCheckoutActionReceipt(context.channel.id,receiptKey,fingerprint);
        if (receipt) return {duplicate:true,bundle,payload:await vendorCheckoutPayload(context),...receipt};
        await assertNoCheckoutChange(bundle.context);
        if (external && Number(confirmation.expectedAmount) !== group.totalAmount) throw buyerInputError('결제금액이 변경되었습니다. 현재 금액으로 발송했는지 다시 확인해 주세요.', 409);
        const needsCardCancellation = group.shipments.some(s=>s.paymentStatus!=='paid'&&s.cardLinkCancellationRequired);
        if(needsCardCancellation && (confirmation.confirmedOldCardLinkCancelled!==true || Number(confirmation.expectedAmount)!==group.totalAmount || (group.payment.latest?.cardCancellationVersion && confirmation.expectedCardCancellationVersion!==group.payment.latest.cardCancellationVersion)))throw buyerInputError('이전 카드 안내를 취소·차단하고 현재 금액으로 다시 등록해 주세요.',409);
        if(group.shipments.some(s=>s.shippingChangedAfterReport))throw buyerInputError('결제 신고 후 배송비가 바뀌었습니다. 실제 결제 내역부터 확인해 주세요.',409);
        if (group.payment.status === 'paid') throw buyerInputError('이미 결제 완료된 내역입니다.', 409);
        if (group.payment.latest?.paymentMethod !== 'card') throw buyerInputError('구매자가 카드결제를 선택한 내역이 아닙니다.', 409);
        if (!group.payment.latest?.buyerSubmittedAt) throw buyerInputError('구매자가 배송·결제 정보를 먼저 저장해야 합니다.', 409);
        if (group.shipments.length === group.items.length
            && group.shipments.every((shipment) => shipment.cardLinkRequestId === cleanRequestId)) {
            const notification = await commitCheckoutAction(context,receiptKey,fingerprint,[],{result:{duplicate:true}});
            return { duplicate: true, bundle, payload: await vendorCheckoutPayload(context), notification };
        }
        if (confirmation.expectedVersion && !matchesPaymentVersion(bundle.context, group, confirmation.expectedVersion)) throw buyerInputError('결제 정보가 변경되었습니다. 새로고침 후 현재 금액으로 다시 등록해 주세요.',409);
        if (!needsCardCancellation && group.payment.latest?.cardLinkPreparedAt) throw buyerInputError('이미 카드결제 안내가 등록되었습니다. 새로고침 후 확인해 주세요.',409);
        if (group.items.some(item=>!group.shipments.some(shipment=>shipment.itemId===item.id))) throw buyerInputError('추가 낙찰 내역의 배송·결제 정보를 먼저 저장해 주세요.',409);
        const now = new Date().toISOString();
        const saved = [];
        for (const item of group.items) {
            const current = group.shipments.find((shipment) => shipment.itemId === item.id);
            if (!current) throw buyerInputError('구매자가 배송·결제 정보를 다시 저장해야 합니다.', 409);
            if (current.paymentStatus === 'paid') continue;
            const record = sanitizeRecord('shipment', {
                ...current,
                cardPaymentUrl,
                cardNoticeMethod: external ? 'external' : 'link',
                cardLinkCancellationRequired: false,
                cardLinkPreparedAt: now,
                cardLinkRequestId: cleanRequestId,
                paymentStatus: 'card_payment_pending',
                buyerPaymentReportedAt: '',
                buyerPaymentReportRequestId: ''
            }, current);
            saved.push({...record,createdAt:current.createdAt||now,updatedAt:now});
        }
        const prepared = external ? {result:{skipped:true,reason:'external_notice'}}
            : await prepareBuyerStatusNotification(req,bundle,'buyer_card_link_ready',`card-link:${sessionKey(receiptKey)}`);
        const notification = await commitCheckoutAction(context,receiptKey,fingerprint,saved,prepared);
        const itemIds = new Set(group.items.map((item) => item.id));
        context.shipments = [...context.shipments.filter((shipment) => !itemIds.has(shipment.itemId)),
            ...group.shipments.filter((shipment) => shipment.paymentStatus === 'paid'), ...saved];
        touchCheckout(context.channel.id);
        touchChannel(context.channel.id);
        return { duplicate: false, bundle: await vendorBuyerBundle(context, buyerId), payload: await vendorCheckoutPayload(context), notification };
    }

    function checkoutPageOrigin(req) {
        return configuredBuyerSiteOrigin || requestOrigin(req);
    }

    async function buyerLinkSubject(channelId,phone,item=null) {
        if(!item){const candidates=(await repository.listRecords(channelId,'item')).filter(i=>isSoldItem(i)&&storedWinnerPhone(i)===normalizePhone(phone));OperationRounds.buyerScope(candidates,'',candidates);item=candidates[0];}
        const archives=await repository.listRecords(channelId,'archive');
        const closedRounds=archives.filter(a=>a.closedAt).sort((a,b)=>String(a.closedAt).localeCompare(String(b.closedAt))||a.id.localeCompare(b.id)),closed=closedRounds.at(-1);
        // The first generation retains existing link identity. After a close, a new
        // generation cannot replace an earlier round's short URL.
        const archiveIndex=item?.auctionArchiveId?closedRounds.findIndex(a=>a.id===item.auctionArchiveId):-1;
        if(item?.auctionArchiveId&&archiveIndex<0)throw buyerInputError('보관 회차 기록을 확인해 주세요.',409);
        const previous=item?.auctionArchiveId?closedRounds[archiveIndex-1]:closed;
        const roundScope=previous?'after:'+previous.id:'';
        return {channelId,phoneHash:sessionKey(normalizePhone(phone)),...(item?{itemId:item.id}:{}),...(roundScope?{roundScope}:{})};
    }
    async function prepareBuyerCheckoutLink(req, channelId, phone, item=null) {
        const {token,payload,code} = await buyerLinkAccess.issue(await buyerLinkSubject(channelId,phone,item));
        return {token,payload,code,url:buyerCheckoutUrl(req,code)};
    }

    function buyerCheckoutUrl(req,code) {
        const origin = checkoutPageOrigin(req);
        if (!origin) throw buyerInputError('구매자 배송 페이지 주소를 만들 수 없습니다.', 500);
        const url = new URL(`/d/${code}`, origin);
        const apiOrigin = requestOrigin(req);
        if (configuredBuyerSiteOrigin && apiOrigin && url.origin !== new URL(apiOrigin).origin) {
            url.pathname = '/buyer-shipping.html';
            url.searchParams.set('code', code);
            url.searchParams.set('apiOrigin', apiOrigin);
        }
        return url;
    }

    async function prepareBuyerNotificationLink(req,channelId,phone,item=null) {
        try{return await prepareBuyerCheckoutLink(req,channelId,phone,item);}
        catch(error){if(error.code==='BUYER_LINK_REVOKED')return null;throw error;}
    }

    async function prepareVendorCheckoutLink(req, channelId, vendorKey) {
        const profile = await vendorDirectory.profileFor(channelId,vendorKey);
        const token = signVendorCheckoutToken(profile ? {channelId:profile.home.channelId,vendorKey:profile.home.vendorId} : { channelId, vendorKey });
        const payload = verifyVendorCheckoutToken(token);
        const code = await saveVendorCheckoutShortLink(token, payload);
        const origin = requestOrigin(req);
        if (!origin) throw buyerInputError('업체 확인 페이지 주소를 만들 수 없습니다.', 500);
        return { token, payload, code, url: new URL(`/w/${code}`, origin) };
    }

    async function enqueueNotification(channelId, event) {
        if (channelId.startsWith('checkout-test-')) {
            if (!testDeliveryChannels.has(channelId)) return { configured: true, suppressed: true, status: 'test_no_send' };
            // Explicitly enabled practice pages can only notify the operator's test phone.
            event = { ...event, recipientPhone: '01049278600' };
        }
        if (!notificationService) return { configured: false, duplicate: false };
        try {
            const result = await notificationService.enqueue(channelId, { ...event, allowSmsFallback: false, failureSmsFallback: true });
            return { configured: true, duplicate: result.duplicate, status: result.record?.status || '' };
        } catch (error) {
            logger.error?.('[platform-api] notification enqueue failed', channelId, event.templateKey, error.message);
            return { configured: true, failed: true, error: error.message };
        }
    }

    async function enqueueSaleNotifications(req, channel, item, prepareOnly = false) {
        const rows = [];
        const queue = async event => {
            if (!prepareOnly) return enqueueNotification(channel.id,event);
            if (channel.id.startsWith('checkout-test-')) {
                if (!testDeliveryChannels.has(channel.id)) return {configured:true,suppressed:true,status:'test_no_send'};
                event={...event,recipientPhone:'01049278600'};
            }
            const prepared=await notificationService.prepare(channel.id,{...event,allowSmsFallback:false,failureSmsFallback:true});
            if(!prepared.duplicate)rows.push({key:channelKey(channel.id,'notification',prepared.record.id),value:JSON.stringify(prepared.record)});
            return {configured:true,duplicate:prepared.duplicate,status:prepared.record.status};
        };
        const phone = storedWinnerPhone(item) || await resolveWinnerPhone(item, bandMembership);
        if(prepareOnly && phone)item.winnerPhone=phone;
        const vendorKey = vendorKeyForItem(item);
        const vendor = await vendorDirectory.find(channel.id, item.vendorId)
            || (await vendorDirectory.list(channel.id)).find((entry) => entry.name === item.vendorName)
            || { id: item.vendorId || '', name: item.vendorName || '업체', phone: '' };
        const buyerName = buyerDisplayName(item);
        const vendorName = vendor.name || item.vendorName || '업체';
        const eventVersion = cleanText(LegacySale.operationalId(item) || item.updatedAt || item.createdAt || Date.now(), 80);
        const eventPrefix = LegacySale.operationalId(item) ? 'sale-v2' : 'sale';
        let buyerResult = { skipped: 'missing_phone' };
        // A missing buyer contact or buyer-link failure must not suppress the vendor's notice.
        if (phone) try {
        const buyerLink = await prepareBuyerCheckoutLink(req, channel.id, phone,item);
        const buyerContext = await buyerBundleContext(buyerLink.payload,prepareOnly?{prospectiveItem:item}:{});
        const buyerPayload = buyerContext ? await buyerShippingPayload(buyerContext) : null;
        const additional = Boolean(!item.attributes?.quizPrize && buyerPayload && buyerPayload.items.length > 1);
        const itemSummary = buyerSmsItemSummary(item.attributes?.quizPrize || (additional && buyerContext) ? [item] : buyerContext?.bundleItems || [item]);
        const buyerTemplate = additional ? 'buyer_win_additional' : 'buyer_win_initial';
        const buyerDue = buyerPayload?.payment?.additionalDue || buyerPayload?.totals?.totalAmount || 0;
        buyerResult = await queue({
            eventKey: `${eventPrefix}:${item.id}:${eventVersion}:buyer`,
            templateKey: buyerTemplate,
            transport: 'alimtalk', allowSmsFallback: false,
            recipientRole: 'buyer',
            recipientPhone: phone,
            variables: {
                구매자명: buyerName,
                업체명: vendorName,
                개체명: item.attributes?.quizPrize ? ('퀴즈 당첨 · '+itemSummary) : itemSummary,
                낙찰금액: `${Math.max(0, Number(item.soldPrice) || 0).toLocaleString('ko-KR')}원`,
                추가결제금액: `${Math.max(0, Number(buyerDue) || 0).toLocaleString('ko-KR')}원`,
                접속코드: buyerLink.code
            },
            fallbackText: shortSms('낙찰 안내', buyerLink.url, itemSummary)
        });
        } catch (error) {
            if (prepareOnly && error.code !== 'BUYER_LINK_REVOKED') throw error;
            logger.error?.('[platform-api] buyer sale notification preparation failed', channel.id, item.id, error.message);
            buyerResult = { failed: true, error: error.message };
        }
        let vendorResult = { skipped: 'missing_vendor_phone' };
        if (!item.attributes?.quizPrize && normalizePhone(vendor.phone) && vendorKey) {
            const vendorLink = await prepareVendorCheckoutLink(req, channel.id, vendorKey);
            vendorResult = await queue({
                eventKey: `${eventPrefix}:${item.id}:${eventVersion}:vendor`,
                templateKey: 'vendor_win',
                transport: 'alimtalk', allowSmsFallback: false,
                recipientRole: 'vendor',
                recipientPhone: vendor.phone,
                variables: {
                    업체명: vendorName,
                    개체명: cleanText(item.name || '개체', 100),
                    구매자명: buyerName,
                    낙찰금액: `${Math.max(0, Number(item.soldPrice) || 0).toLocaleString('ko-KR')}원`,
                    업체접속코드: vendorLink.code
                },
                fallbackText: shortSms('낙찰 등록', vendorLink.url, item.name)
            });
        }
        const notifications={buyer:buyerResult,vendor:vendorResult};
        return prepareOnly ? {rows,notifications} : notifications;
    }

    async function prepareVendorPaymentReport(req, context, group, buyerName, eventKey) {
        const vendor = group.vendor || {};
        if (!normalizePhone(vendor.phone)) return {result:{skipped:'missing_vendor_phone'}};
        const link = await prepareVendorCheckoutLink(req, context.channel.id, group.key);
        return {event:{
            eventKey,
            templateKey: 'vendor_payment_reported',
            itemIds:group.items.map(i=>i.id),
            transport: 'alimtalk', allowSmsFallback: false,
            recipientRole: 'vendor',
            recipientPhone: vendor.phone,
            variables: {
                업체명: vendor.name || '업체',
                구매자명: buyerName,
                결제금액: `${Math.max(0, Number(group.payment.additionalDue) || 0).toLocaleString('ko-KR')}원`,
                업체접속코드: link.code
            },
            fallbackText: shortSms('입금신고 접수', link.url)
        }};
    }

    function shippingNoticeSnapshot(context){
        return new Map(Checkout.groupItemsByVendor(context.bundleItems,context.vendors).map(group=>{
            const latest=Checkout.newestShipment(context.shipments.filter(s=>group.items.some(i=>i.id===s.itemId)))||{};
            const savedIds=group.items.filter(i=>context.shipments.some(s=>s.itemId===i.id&&s.buyerSubmittedAt)).map(i=>i.id).sort();
            return [group.key,{method:latest.paymentMethod||'',fingerprint:latest.buyerSubmittedAt?JSON.stringify([savedIds,latest.paymentRequestedAmount,latest.destinationId,latest.address,latest.pargeRegion,latest.pargeShop,latest.paymentMethod]):''}];
        }));
    }
    async function shippingRegistrationEvents(req, context, previous) {
        const snapshot = await checkoutSnapshot(context);
        const current=shippingNoticeSnapshot(context);
        const results = [];
        for (const group of snapshot.groups) {
            if (!normalizePhone(group.vendor?.phone)) continue;
            if(previous.get(group.key)?.fingerprint===current.get(group.key)?.fingerprint)continue;
            const link = await prepareVendorCheckoutLink(req, context.channel.id, group.key);
            const latest = group.payment.latest || {};
            const paymentChanged=Boolean(latest.paymentMethod)&&(!previous.get(group.key)?.fingerprint||previous.get(group.key)?.method!==latest.paymentMethod);
            results.push({
                eventKey: `shipping-registered:${sessionKey(context.anchorPhone)}:${group.key}:${latest.buyerRequestId}`,
                templateKey: paymentChanged?'vendor_payment_method_registered':'vendor_shipping_registered', transport: 'alimtalk', allowSmsFallback: false,
                recipientRole: 'vendor', recipientPhone: group.vendor.phone,
                variables: { 업체명: group.vendor.name, 구매자명: buyerDisplayName(context.bundleItems[0]), 업체접속코드: link.code,...(paymentChanged?{결제방식:latest.paymentMethod==='card'?'카드결제':'계좌이체'}:{}) },
                fallbackText: shortSms(paymentChanged?'결제방식 등록':'수령정보 등록', link.url)
            });
        }
        return results;
    }

    async function prepareBuyerStatusNotification(req, bundle, templateKey, eventKey, confirmedAmount) {
        const link = await prepareBuyerNotificationLink(req, bundle.context.channel.id, bundle.phone,bundle.context.bundleItems[0]);
        if(!link)return {result:{failed:true,status:'link_revoked',error:'구매자 링크가 사용 중지되어 알림을 보내지 않았어요. 링크 관리에서 새로 발급해 주세요.'}};
        const vendorName = bundle.group.vendor?.name || '업체';
        const amount = confirmedAmount ?? (bundle.group.payment.additionalDue || bundle.group.totalAmount);
        const isCard = templateKey === 'buyer_card_link_ready';
        return {event:{
            eventKey,
            templateKey,
            itemIds:bundle.group.items.map(i=>i.id),
            transport: 'alimtalk', allowSmsFallback: false,
            recipientRole: 'buyer',
            recipientPhone: bundle.phone,
            variables: {
                구매자명: bundle.name,
                업체명: vendorName,
                개체명: bundle.group.items.map(item => cleanText(item.name || '개체', 100)).join(', '),
                낙찰금액: `${Math.max(0, Number(bundle.group.settlement.originalAmount) || 0).toLocaleString('ko-KR')}원`,
                결제금액: `${Math.max(0, Number(amount) || 0).toLocaleString('ko-KR')}원`,
                접속코드: link.code
            },
            fallbackText: shortSms(isCard ? '카드결제 안내' : '결제 확인', link.url)
        }};
    }

    function channelRevision(channelId) {
        return channelRevisions.get(channelId) || 0;
    }

    const deliveryScheduleRevisions = new Map();
    function checkoutRevision(channelId) {
        const scheduleRevision = deliverySchedules?.revision();
        if (scheduleRevision && deliveryScheduleRevisions.get(channelId) !== scheduleRevision) {
            deliveryScheduleRevisions.set(channelId, scheduleRevision);
            touchCheckout(channelId);
        }
        return checkoutRevisions.get(channelId) || 0;
    }

    function touchChannel(channelId) {
        revisionSequence += 1;
        knownChannelIds.add(channelId);
        channelRevisions.set(channelId, revisionSequence);
        return revisionSequence;
    }

    function touchCheckout(channelId) {
        revisionSequence += 1;
        knownChannelIds.add(channelId);
        checkoutRevisions.set(channelId, revisionSequence);
        return revisionSequence;
    }

    async function touchVendorChannels(channelId,vendorId) {
        const profile=await vendorDirectory.profileFor(channelId,vendorId);
        for(const id of new Set([channelId,...(profile?.members||[]).map(member=>member.channelId)])){touchCheckout(id);touchChannel(id)}
    }

    function touchRecord(channelId, type, before = null, after = null) {
        if (
            type === 'shipment'
            || type === 'vendor'
            || (type === 'item' && (isSoldItem(before || {}) || isSoldItem(after || {})))
        ) touchCheckout(channelId);
        return touchChannel(channelId);
    }

    async function loadCatalog() {
        const catalog = await repository.getCatalog();
        catalog.channels.forEach((channel) => knownChannelIds.add(channel.id));
        return catalog;
    }

    async function withMutationLock(key, callback) {
        const lockKey = String(key || 'global');
        const previous = mutationLocks.get(lockKey) || Promise.resolve();
        let release;
        const gate = new Promise((resolve) => { release = resolve; });
        const tail = previous.then(() => gate);
        mutationLocks.set(lockKey, tail);
        await previous;
        try { return await callback(); }
        finally {
            release();
            if (mutationLocks.get(lockKey) === tail) mutationLocks.delete(lockKey);
        }
    }
    function pruneAdminState(now = Date.now()) {
        for (const [key, expiresAt] of revokedAdminSessions) {
            if (expiresAt <= now) revokedAdminSessions.delete(key);
        }
        for (const [key, attempt] of adminLoginAttempts) {
            if (attempt.resetAt <= now) adminLoginAttempts.delete(key);
        }
    }

    function signAdminSession(now = Date.now()) {
        const issuedAt = Math.floor(now);
        const expiresAt = issuedAt + sessionTtlMs;
        const unsigned = `v1.${issuedAt}.${expiresAt}.${crypto.randomBytes(18).toString('base64url')}`;
        const signature = crypto.createHmac('sha256', adminCookieSecret).update(unsigned).digest('base64url');
        return `${unsigned}.${signature}`;
    }

    function verifyAdminSession(token, now = Date.now()) {
        const parts = String(token || '').split('.');
        if (parts.length !== 5 || parts[0] !== 'v1') return null;
        const issuedAt = Number(parts[1]);
        const expiresAt = Number(parts[2]);
        if (!Number.isSafeInteger(issuedAt) || !Number.isSafeInteger(expiresAt)) return null;
        if (issuedAt > now + 5 * 60 * 1000 || expiresAt <= now || expiresAt < issuedAt || expiresAt - issuedAt > sessionTtlMs) return null;
        const unsigned = parts.slice(0, 4).join('.');
        const expected = crypto.createHmac('sha256', adminCookieSecret).update(unsigned).digest('base64url');
        const suppliedBuffer = Buffer.from(parts[4]);
        const expectedBuffer = Buffer.from(expected);
        if (suppliedBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)) return null;
        return { expiresAt };
    }

    function hasAdminSession(req, now = Date.now()) {
        const token = cookieValue(req, ADMIN_COOKIE);
        if (!token) return false;
        const key = sessionKey(token);
        if ((revokedAdminSessions.get(key) || 0) > now) return false;
        return Boolean(verifyAdminSession(token, now));
    }

    function revokeAdminSession(req, now = Date.now()) {
        const token = cookieValue(req, ADMIN_COOKIE);
        const session = verifyAdminSession(token, now);
        if (session) revokedAdminSessions.set(sessionKey(token), session.expiresAt);
    }

    function loginAttempt(address, now = Date.now()) {
        const current = adminLoginAttempts.get(address);
        if (!current || current.resetAt <= now) return { count: 0, resetAt: now + ADMIN_LOGIN_WINDOW_MS };
        return current;
    }

    async function isAdmin(req) {
        pruneAdminState();
        if (hasAdminSession(req)) return true;
        const supplied = req.headers['x-creo-admin'];
        return supplied ? repository.verifyAdmin(supplied) : false;
    }

    async function requireAdmin(req, res) {
        if (await isAdmin(req)) return true;
        replyJson(res, 401, { error: '관리자 인증이 필요합니다.' });
        return false;
    }

    async function workspace(channelId) {
        const [vendors, items, shipments, assets, broadcast] = await Promise.all([
            vendorDirectory.list(channelId),
            repository.listRecords(channelId, 'item'),
            repository.listRecords(channelId, 'shipment'),
            repository.listRecords(channelId, 'asset'),
            repository.getRecord(channelId, 'broadcast', 'state')
        ]);
        const heldVendors=new Set(vendors.filter(v=>v.active===false&&v.nationalAssignmentReleasedAt).map(v=>v.id));
        return { vendors, items:items.map(item=>heldVendors.has(item.vendorId)&&NationalRounds.safeUnstarted(item)?{...item,participationHold:true,participationHoldReason:'업체 참여 보류'}:item), shipments, assets, broadcast: broadcast || { id: 'state', mode: 'standby', page: 1 } };
    }

    function activeAudienceSession(state = {}) {
        if (state.audienceSessionStatus !== 'active' || !cleanText(state.audienceSessionId, 80)) return null;
        return {
            sessionId: cleanText(state.audienceSessionId, 80),
            lockedAt: cleanText(state.audienceSessionLockedAt, 80)
        };
    }

    async function ensureAudienceSession(channelId, channel, state = {}) {
        const existing = activeAudienceSession(state);
        if (existing || !audienceCompetitionEnabled(channel)) return { state, session: existing, created: false };
        const nowIso = new Date().toISOString();
        const sessionId = `cw_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('base64url')}`;
        const nextState = sanitizeBroadcastState({
            ...state,
            audienceSessionId: sessionId,
            audienceSessionStatus: 'active',
            audienceSessionLockedAt: nowIso,
            audienceSessionEndedAt: ''
        });
        const saved = await repository.upsertRecord(channelId, 'broadcast', nextState);
        await repository.upsertRecord(channelId, 'setting', {
            id: AUDIENCE_REVEALS_ID,
            sessionId,
            sequence: 0,
            events: [],
            revealedBidderKeys: [],
            updatedAt: nowIso
        });
        await repository.upsertRecord(channelId, 'setting', {
            id: CREWART_ROULETTE_ID,
            sessionId,
            sequence: 0,
            events: [],
            updatedAt: nowIso
        });
        return { state: saved, session: { sessionId, lockedAt: nowIso }, created: true };
    }

    async function appendAudienceReveal(channelId, session, input, assignment) {
        if (assignment?.source !== 'random') return null;
        const requestSequence = Math.max(0, Number.parseInt(input.bid_sequence || input.bidSequence, 10) || 0);
        const assignmentSequence = Math.max(0, Number.parseInt(assignment.assignmentSequence, 10) || 0);
        const assignmentSessionId = cleanText(assignment.sessionId, 80);
        // A broadcast read can warm the session assignment cache before the
        // desktop assignment POST arrives. Those warmed rows have sequence 0;
        // the first real bid must still create exactly one public reveal.
        const ownsAssignment = Boolean(assignment.isNew)
            || (requestSequence > 0 && (assignmentSequence === 0 || requestSequence >= assignmentSequence));
        if ((assignmentSessionId && assignmentSessionId !== session.sessionId) || !ownsAssignment) return null;
        const stored = await repository.getRecord(channelId, 'setting', AUDIENCE_REVEALS_ID);
        const current = stored?.sessionId === session.sessionId
            ? stored
            : { id: AUDIENCE_REVEALS_ID, sessionId: session.sessionId, sequence: 0, events: [], revealedBidderKeys: [] };
        const bidderKey = cleanText(input.bidder_key || input.bidderKey, 120);
        const safeBidderKey = publicBidderKey(bidderKey || input.name);
        const revealedBidderKeys = [...new Set([
            ...(Array.isArray(current.revealedBidderKeys) ? current.revealedBidderKeys : []),
            ...(Array.isArray(current.events) ? current.events.map((event) => event?.bidderKey) : [])
        ].map((value) => cleanText(value, 64)).filter(Boolean))];
        if (revealedBidderKeys.includes(safeBidderKey)) return null;
        const sequence = Math.max(0, Number.parseInt(current.sequence, 10) || 0) + 1;
        const messageKey = cleanText(input.message_key || input.messageKey, 180);
        const event = {
            id: `reveal_${crypto.createHash('sha256').update(`${session.sessionId}:${messageKey || bidderKey}:${sequence}`).digest('base64url').slice(0, 20)}`,
            sequence,
            bidderKey: safeBidderKey,
            name: publicBidderName(input.name || input.bidder || input.winner),
            region: cleanText(input.region, 40),
            amount: Math.max(0, Number(input.amount) || 0),
            houseKey: cleanText(assignment.houseKey, 8).toUpperCase(),
            assignedAt: cleanText(assignment.assignedAt || new Date().toISOString(), 80)
        };
        const events = [...(Array.isArray(current.events) ? current.events : []), event]
            .sort((a, b) => Number(a.sequence) - Number(b.sequence))
            .slice(-100);
        await repository.upsertRecord(channelId, 'setting', {
            ...current,
            id: AUDIENCE_REVEALS_ID,
            sessionId: session.sessionId,
            sequence,
            events,
            revealedBidderKeys: [...revealedBidderKeys, safeBidderKey].slice(-1000),
            updatedAt: new Date().toISOString()
        });
        return event;
    }

    async function resolveAudienceBidder(channelId, channel, state, input = {}) {
        if (!audienceCompetitionEnabled(channel) || typeof crewartHouseService?.resolveWinnerAssignment !== 'function') {
            return { assignment: null, reveal: null, state, session: null };
        }
        const ensured = await ensureAudienceSession(channelId, channel, state);
        const phone = phoneFromBid(input);
        const memberKey = phone ? '' : await bidderMemberKey(input, bandMembership);
        const assignment = await crewartHouseService.resolveWinnerAssignment({
            channelId,
            itemId: cleanText(input.itemId, 64),
            sessionId: ensured.session.sessionId,
            lockedAt: ensured.session.lockedAt,
            assignmentSequence: Math.max(0, Number.parseInt(input.bid_sequence || input.bidSequence, 10) || 0),
            memberKey,
            phone,
            winnerName: input.name || input.bidder || input.winner || '',
            winnerAlias: input.bidder_key || input.bidderKey || input.name || '',
            houseWeights: input.houseWeights
        });
        const reveal = await appendAudienceReveal(channelId, ensured.session, input, assignment);
        return { assignment, reveal, state: ensured.state, session: ensured.session };
    }

    async function decorateCrewartBidLog(channelId, channel, state, item) {
        const bids = rawItemBidLog(item);
        if (!bids.length || !audienceCompetitionEnabled(channel) || typeof crewartHouseService?.resolveBidderAssignments !== 'function') {
            return { item, state };
        }
        const ensured = await ensureAudienceSession(channelId, channel, state);
        const assignmentWeights = crewartAssignmentWeights(AuctionRounds.currentItems((await workspace(channelId)).items));
        const ordered = bids.map((bid, index) => ({ bid, index })).sort((a, b) => {
            const aSeq = Math.max(0, Number.parseInt(a.bid?.bid_sequence || a.bid?.bidSequence, 10) || 0);
            const bSeq = Math.max(0, Number.parseInt(b.bid?.bid_sequence || b.bid?.bidSequence, 10) || 0);
            return (aSeq - bSeq) || (a.index - b.index);
        });
        const inputs = await Promise.all(ordered.map(async ({ bid, index }) => {
            const phone = phoneFromBid(bid);
            const explicitMemberKey = cleanText(
                bid?.member_key || bid?.memberKey || bid?.band_member_key || bid?.bandMemberKey || '',
                80
            );
            const bidderKey = cleanText(bid?.bidder_key || bid?.bidderKey, 80);
            const resolvedMemberKey = phone ? '' : await bidderMemberKey(bid, bandMembership);
            return {
                channelId,
                itemId: item.id,
                sessionId: ensured.session.sessionId,
                lockedAt: ensured.session.lockedAt,
                assignmentSequence: Math.max(0, Number.parseInt(bid?.bid_sequence || bid?.bidSequence, 10) || index + 1),
                memberKey: phone ? '' : (explicitMemberKey || resolvedMemberKey || (/^member_[a-z0-9_-]+$/i.test(bidderKey) ? bidderKey : '')),
                phone,
                winnerName: bid?.name || bid?.bidder || bid?.winner || '',
                winnerAlias: bidderKey || bid?.name || `bidder-${index + 1}`,
                houseWeights: assignmentWeights
            };
        }));
        const assignments = await crewartHouseService.resolveBidderAssignments(inputs);
        const decoratedByIndex = new Map();
        for (let orderedIndex = 0; orderedIndex < ordered.length; orderedIndex += 1) {
            const { bid, index } = ordered[orderedIndex];
            const assignment = assignments[orderedIndex];
            const decorated = {
                ...bid,
                crewart_house_key: cleanText(assignment?.houseKey, 8).toUpperCase(),
                crewart_house_source: assignment?.source === 'survey' ? 'survey' : 'random',
                crewart_assignment_session: ensured.session.sessionId,
                crewart_assignment_sequence: Math.max(0, Number.parseInt(assignment?.assignmentSequence, 10) || inputs[orderedIndex].assignmentSequence)
            };
            decoratedByIndex.set(index, decorated);
            await appendAudienceReveal(channelId, ensured.session, decorated, assignment);
        }
        const decoratedBids = bids.map((bid, index) => decoratedByIndex.get(index) || bid);
        return {
            state: ensured.state,
            item: {
                ...item,
                attributes: {
                    ...(item.attributes || {}),
                    bid_log: JSON.stringify(decoratedBids)
                }
            }
        };
    }

    async function audienceRevealPayload(channelId, state = {}) {
        const session = activeAudienceSession(state);
        if (!session) return { sessionId: '', lockedAt: '', sequence: 0, events: [], revealedBidderKeys: [] };
        const stored = await repository.getRecord(channelId, 'setting', AUDIENCE_REVEALS_ID);
        const events = stored?.sessionId === session.sessionId && Array.isArray(stored.events)
            ? stored.events.slice(-100).map((event) => ({
                id: cleanText(event.id, 64),
                sequence: Math.max(0, Number.parseInt(event.sequence, 10) || 0),
                bidderKey: cleanText(event.bidderKey, 64),
                name: publicBidderName(event.name),
                region: publicBidderName(event.region).slice(0,40),
                amount: Math.max(0, Number(event.amount) || 0),
                houseKey: ['R', 'G', 'B', 'Y'].includes(cleanText(event.houseKey, 8).toUpperCase())
                    ? cleanText(event.houseKey, 8).toUpperCase()
                    : '',
                assignedAt: cleanText(event.assignedAt, 80)
            })).filter((event) => event.id && event.houseKey)
            : [];
        const revealedBidderKeys = stored?.sessionId === session.sessionId
            ? [...new Set([
                ...(Array.isArray(stored?.revealedBidderKeys) ? stored.revealedBidderKeys : []),
                ...events.map((event) => event.bidderKey)
            ].map((value) => cleanText(value, 64)).filter(Boolean))].slice(-1000)
            : [];
        return {
            sessionId: session.sessionId,
            lockedAt: session.lockedAt,
            sequence: Math.max(0, Number.parseInt(stored?.sequence, 10) || 0),
            events,
            revealedBidderKeys
        };
    }

    function publicCrewartRouletteEvent(event = {}) {
        const multiplier = Number(event.multiplier);
        return {
            id: cleanText(event.id, 80),
            sequence: Math.max(0, Number.parseInt(event.sequence, 10) || 0),
            itemId: cleanText(event.itemId, 64),
            lotNumber: Math.max(0, Number.parseInt(event.lotNumber, 10) || 0),
            winner: publicBidderName(event.winner),
            houseKey: ['R', 'G', 'B', 'Y'].includes(cleanText(event.houseKey, 8).toUpperCase())
                ? cleanText(event.houseKey, 8).toUpperCase()
                : '',
            baseAmount: Math.max(0, Number(event.baseAmount) || 0),
            multiplier: [0.25, 0.5, 2, 3, 4].includes(multiplier) ? multiplier : 1,
            contributionAmount: Math.max(0, Number(event.contributionAmount) || 0),
            replay: event.replay === true,
            startedAt: cleanText(event.startedAt, 80),
            revealAt: cleanText(event.revealAt, 80)
        };
    }

    async function crewartRoulettePayload(channelId, state = {}) {
        const session = activeAudienceSession(state);
        if (!session) return { sessionId: '', sequence: 0, events: [] };
        const stored = await repository.getRecord(channelId, 'setting', CREWART_ROULETTE_ID);
        const events = stored?.sessionId === session.sessionId && Array.isArray(stored.events)
            ? stored.events.slice(-100).map(publicCrewartRouletteEvent).filter((event) => event.id && event.itemId && event.houseKey)
            : [];
        return {
            sessionId: session.sessionId,
            sequence: Math.max(0, Number.parseInt(stored?.sequence, 10) || 0),
            events
        };
    }

    async function channelSwitchBlocker(channel) {
        if (!channel?.id) return null;
        const [broadcast, items] = await Promise.all([
            repository.getRecord(channel.id, 'broadcast', 'state'),
            channel.dataAdapter === 'platform' ? repository.listRecords(channel.id, 'item') : Promise.resolve([])
        ]);
        const liveItem = items.find((item) => item.status === 'live') || null;
        if (broadcast?.mode !== 'live' && !liveItem) return null;
        return {
            channelId: channel.id,
            channelName: channel.name,
            itemId: liveItem?.id || broadcast?.activeItemId || '',
            itemName: liveItem?.name || ''
        };
    }

    async function activeChannelContext() {
        const catalog = await loadCatalog();
        const storedId = await repository.getActiveChannel();
        const channel = catalog.channels.find((candidate) => candidate.id === storedId && isBroadcastableChannel(candidate))
            || catalog.channels.find((candidate) => isBroadcastableChannel(candidate))
            || null;
        const channelId = channel?.id || '';
        if (channelId && channelId !== storedId) await repository.setActiveChannel(channelId);
        return { catalog, channelId, channel };
    }

    const profileReminder = require('./vendor-profile-reminder').createProfileReminder({
        repository, directory:()=>vendorAccess.directory(), vendors:()=>vendorDirectory.list(Booking.CHANNEL_ID),
        permitPending:async id=>{
            const {vendors}=await require('./operator-vendors').listOperatorPermitStatuses({
                vendorDirectory,vendorAccess,transferDocuments,transferVendorSubject,scope:'participating',onlyCompanyId:id
            });
            return vendors.length===1&&vendors[0].status==='pending';
        },
        notifications:notificationService, origin:vendorAccessOrigin, secret:sessionSecret, now:vendorAccessNow
    });
    const promoCenter = require('./promo-center').createPromoCenter({repository, vendorsFor:async()=>(await vendorDirectory.list('national-cre')).filter(v=>!v.deletedAt&&require('./national-broadcast').participationFor(v).enabled), now:vendorAccessNow});
    async function publicPermitRows(ids, expectedProfileId, liveDate){
        const [vendors,directory,epochs]=await Promise.all([
            vendorDirectory.list('national-cre',{verifiedDirectory:true}),vendorDirectory.read(),vendorAccess.filingEpochs()
        ]);
        const companies=new Map(vendors.map(v=>[v.id,v])),contexts=[],seen=new Set();
        for(const id of ids){
            const v=companies.get(id);
            if(!v||v.deletedAt||v.active===false||!epochs.has(id))continue;
            const national=require('./national-broadcast');
            if(expectedProfileId&&isGrand(liveDate)&&isPanelOnly(id)){
                // Special panelists are excluded from the regional campaign but
                // participate in the live show on their explicitly assigned date.
                const cycle=await repository.getRecord(Booking.CHANNEL_ID,'setting','national-broadcasts');
                if(!national.participatesOn(v,cycle||{},liveDate,{panel:true}))continue;
            }else if(!national.participationFor(v).enabled)continue;
            const d=directory.profiles.find(p=>p.id===v.directoryId);
            if(!d||d.deletedAt||(expectedProfileId&&d.id!==expectedProfileId)||!d.members.some(m=>m.channelId==='national-cre'&&m.vendorId===id))continue;
            const vendorSubject=transferVendorSubject('national-cre',v,d);
            if(seen.has(vendorSubject))continue;
            seen.add(vendorSubject);
            contexts.push({vendorSubject,filingEpoch:epochs.get(id)||d.standaloneFilingEpoch||''});
        }
        return (await transferDocuments.promotionalPermits(contexts,{national:true})).filter(Boolean);
    }
    // The optional P2 graphic is deliberately outside the broadcast snapshot and
    // its mutation lock. A failed lookup must never delay the live bid feed.
    async function broadcastPermit(channel, params) {
        if (!isBroadcastableChannel(channel) || OperationRounds.family(channel) !== Booking.CHANNEL_ID) return null;
        const itemId = params.get('itemId'), vendorId = params.get('vendorId');
        if (!itemId || !vendorId || params.getAll('itemId').length !== 1 || params.getAll('vendorId').length !== 1 ||
            params.getAll('page').some(page => page !== '2')) return null;
        const currentVendor = async () => {
            const state = await repository.getRecord(channel.id, 'broadcast', 'state');
            if (state?.mode !== 'live' || state.activeItemId !== itemId || state.page2TickerOn === false || state.quizOn) return null;
            const layout = require('./public/broadcast-material-layout').stateFor(channel.broadcastTheme, state);
            if (layout.layoutPlacements?.['p2-ticker']?.visible === false) return null;
            const item = await repository.getRecord(channel.id, 'item', state.activeItemId);
            if (item?.id !== itemId || item.status !== 'live' || item.vendorId !== vendorId || item.participationHold ||
                item.attributes?.quizRunId || String(item.attributes?.checklist || '').split('|').includes('sale_mode:quiz') ||
                !OperationRounds.scopeWorkspace(channel, {items:[item]}).items.length) return null;
            const vendor = await repository.getRecord(channel.id, 'vendor', item.vendorId);
            return vendor?.id === vendorId && !vendor.deletedAt && vendor.active !== false ? vendor : null;
        };
        const vendor = await currentVendor();
        if (!vendor) return null;
        // A round's local ID may differ from the parent company's ID. A display
        // name, local directoryId or shared-ID prefix is never proof of linkage.
        const profile = await vendorDirectory.profileFor(channel.id, vendor.id);
        if (!profile?.id || profile.deletedAt) return null;
        const companyId = filingCompanyId(channel.id, vendor, profile);
        if (!companyId) return null;
        const [row] = await publicPermitRows([companyId], profile.id, channel.nationalRound?.date);
        if (!row) return null;
        const image = await require('./promo-permits').ticker(row);
        return await currentVendor() ? image : null;
    }
    const promoPartners = require('./promo-partners').createPromoPartners({repository, vendorsFor:()=>vendorDirectory.list('national-cre'), permitsFor:publicPermitRows, storage:vendorLogoStorage, now:vendorAccessNow});
    const vendorPromoKit = require('./vendor-promo-kit').createVendorPromoKit({
        directory:vendorDirectory,booking,entries:vendorEntries,access:vendorAccess,
        documents:transferDocuments,subject:transferVendorSubject
    });
    const roundPickup=require('./vendor-round-pickup').createRoundPickup({
        directory:vendorDirectory,booking,entries:vendorEntries,repository,now:bookingNow,isSold:isSoldItem,
        loadCatalog,withLock:withMutationLock,touch:id=>{touchCheckout(id);touchChannel(id)}
    });
    async function pickupPreference(req,context){
        // An event link can edit this event's pickup address. Only an
        // authorized company session may suggest a published filing address.
        const membership=await vendorDirectory.profileFor(context.channel.id,context.vendor.id);
        const registered=await transferRegistration(context.channel.id,context.vendor,membership);
        const shop=String(registered?.address||'').trim();
        if(shop)return {address:shop,source:'매장 주소',store:true};
        let company;
        try{company=await transferCompany(context.channel.id,context.vendor,null,preferencesCaller(req,context))}
        catch(err){if(err.status===403&&err.filingLogin)return null;throw err}
        const read=await transferDocuments.preparePreferences({action:'read'},{staff:true});
        const profile=await read({...company,role:'vendor'});
        const business=profile.permitStatus==='held';
        return {address:(business?profile.permitProfile:profile.profile)?.address||'',source:business?'영업장 주소':'양도인 주소',store:business};
    }
    async function handle(req, res, url) {
        if(await vendorAccess.handle(req,res,url))return true;
        if (!url.pathname.startsWith('/api/platform/')) return false;
        try {
            if (await buyerAccount.handle(req,res,url)) return true;
            const segments = url.pathname.slice('/api/platform/'.length).split('/').filter(Boolean).map(decodeURIComponent);
            const method = req.method || 'GET';
            if(segments[0]==='promo-library'){
                if(method==='GET'&&segments.length===2&&/^permit-[a-f0-9]{64}-[1-9]\d?\.png$/.test(segments[1])){
                    const image=await promoPartners.permitImage(segments[1],url.searchParams.getAll('region').map(Number));
                    res.writeHead(200,{'Content-Type':'image/png','Content-Length':image.length,'X-Content-Type-Options':'nosniff',
                        'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, noarchive, noimageindex'});
                    res.end(image);return true;
                }
                if(method!=='GET'||segments.length>2||(segments.length===2&&segments[1]!=='partners')){replyJson(res,405,{error:'홍보 원고는 조회와 복사만 할 수 있어요.'});return true;}
                let payload;
                if(segments[1]==='partners')payload=await promoPartners.image({mode:url.searchParams.get('mode'),catalogVersion:url.searchParams.get('catalogVersion'),regions:url.searchParams.getAll('region').map(Number)});
                else {
                    const {version,count,vendorCount,regions,unassigned}=await promoPartners.view();
                    payload={...await promoCenter.library(),partners:{version,count,vendorCount,regions,unassigned}};
                }
                replyJson(res,200,payload,{'Cache-Control':'no-store'});return true;
            }
            if(segments[0]==='promo-center'){
                if(segments.length!==1||!['GET','POST'].includes(method)){replyJson(res,405,{error:'지원하지 않는 요청입니다.'});return true;}
                const body=method==='POST'?await readJson(req):{};
                const admin=!(body.company||url.searchParams.get('company'))&&await isAdmin(req);
                let actor={admin:true};
                if(!admin)actor=await vendorAccess.authorizeCompany(req,body.company||url.searchParams.get('company'),{write:method==='POST'});
                else if(method==='POST'&&(req.headers.origin!==vendorAccessOrigin||req.headers['sec-fetch-site']==='cross-site')){replyJson(res,403,{error:'운영 페이지에서 다시 요청해 주세요.'});return true;}
                const payload=method==='GET'?{...await promoCenter.view({...actor,month:url.searchParams.get('month')}),partners:await promoPartners.view()}:body.action==='partner-image'?await promoPartners.image(body):await promoCenter.mutate(actor,body);
                replyJson(res,200,payload,{'Cache-Control':'no-store, private'});return true;
            }
            if(segments[0]==='operator-vendors'){
                if(!await requireAdmin(req,res))return true;
                if(segments.length===2&&segments[1]==='openings'&&['GET','POST'].includes(method)){
                    const data=method==='GET'?{openings:await vendorOpenings.queue()}:await vendorOpenings.review(await readJson(req));
                    replyJson(res,200,data,{'Cache-Control':'no-store, private'});return true;
                }
                if(segments.length===2&&segments[1]==='permit-status'&&method==='GET'){
                    const scope=url.searchParams.get('scope')||'participating';
                    if(!['participating','other'].includes(scope))throw buyerInputError('조회 대상을 확인해 주세요.',422);
                    const report=await require('./operator-vendors').listOperatorPermitStatuses({
                        vendorDirectory,vendorAccess,transferDocuments,transferVendorSubject,scope
                    });
                    replyJson(res,200,report,{'Cache-Control':'no-store, private'});return true;
                }
                if(segments.length!==1||method!=='GET'){replyJson(res,405,{error:'업체 전체 목록은 조회만 할 수 있어요.'});return true;}
                const catalog=await loadCatalog();
                replyJson(res,200,await require('./operator-vendors').listOperatorVendors(catalog.channels,vendorDirectory,repository),{'Cache-Control':'no-store, private'});return true;
            }
            if(segments[0]==='national-vendor-directory'){
                if(!await requireAdmin(req,res))return true;
                if(segments.length!==1||!['GET','POST'].includes(method)){replyJson(res,405,{error:'지원하지 않는 요청입니다.'});return true;}
                if(method==='POST'){
                    if(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!==vendorAccessOrigin){replyJson(res,403,{error:'운영 페이지에서 다시 요청해 주세요.'});return true;}
                    const body=await readJson(req);
                    if (['profile-reminder-preview','profile-reminder-send','permit-reminder-preview','permit-reminder-send'].includes(body.action)) {
                        if (req.headers.origin!==vendorAccessOrigin) {replyJson(res,403,{error:'운영 페이지에서 다시 요청해 주세요.'});return true;}
                        replyJson(res,200,await profileReminder.command(body),{'Cache-Control':'no-store, private'});return true;
                    }
                    replyJson(res,200,body.action?await vendorAccess.review(body):await vendorAccess.preregister(body),{'Cache-Control':'no-store, private'});
                    touchChannel('national-cre');
                }else replyJson(res,200,await vendorAccess.directory(),{'Cache-Control':'no-store, private'});
                return true;
            }

            if(segments[0]==='entry-photo-usage'){
                if(!await requireAdmin(req,res))return true;
                if(segments.length!==1||method!=='GET'){replyJson(res,405,{error:'사진 저장량은 조회만 할 수 있어요.'});return true;}
                replyJson(res,200,await entryPhotoAudit.inspect(),{'Cache-Control':'no-store, private'});return true;
            }

            if(segments[0]==='buyer-collection'){
                const account=await buyerAccount.requireSession(req,{write:method==='POST',fresh:method==='POST'});
                if(segments[2]==='transfer'&&['GET','POST'].includes(method)){
                    if(segments.length!==3&&!(segments.length===4&&segments[3]==='pdf'&&method==='GET'))throw buyerInputError('문서 요청을 확인해 주세요.',404);
                    const input=method==='POST'?await readJson(req):Object.fromEntries(url.searchParams);
                    await transferResponse(req,res,'buyer',{...input,collection:segments[1]},method,segments[3]==='pdf',account);return true;
                }
                if(segments.length===1&&method==='GET'){replyJson(res,200,await buyerCollection.list(account,{offset:url.searchParams.get('offset')}),{'Cache-Control':'no-store, private'});return true;}
                if(segments.length===2&&segments[1]==='preview'&&method==='POST'){
                    const body=await readJson(req);replyJson(res,200,await buyerCollection.preview(account,cleanText(body.code,24)),{'Cache-Control':'no-store, private'});return true;
                }
                if(segments.length===2&&segments[1]==='connect'&&method==='POST'){
                    const body=await readJson(req),credential=await resolveBuyerShippingCredential({code:cleanText(body.code,24)}),token=verifyBuyerShippingToken(credential);
                    if(!token)throw buyerInputError('유효한 낙찰 링크를 확인해 주세요.',403);
                    await withMutationLock(`channel:${token.channelId}`,async()=>replyJson(res,200,await buyerCollection.connect(account,body),{'Cache-Control':'no-store, private'}));return true;
                }
                if(segments.length===2&&method==='GET'){
                    replyJson(res,200,await buyerCollection.detail(account,segments[1],{round:cleanText(url.searchParams.get('round'),240),rounds:url.searchParams.get('view')==='rounds'}),{'Cache-Control':'no-store, private'});return true;
                }
                replyJson(res,404,{error:'페이지를 찾을 수 없어요.'});return true;
            }

            if(segments[0]==='banner-library'){
                if(!await requireAdmin(req,res))return true;
                if(segments.length===1&&method==='GET'){replyJson(res,200,{banners:await bannerLibrary.list(url.searchParams.get('includeArchived')==='1')});return true}
                if(segments.length===3&&segments[2]==='archive'&&method==='PUT'){
                    const body=await readJson(req);
                    if(typeof body.archived!=='boolean'){replyJson(res,422,{error:'배너 정리 상태를 확인해 주세요.'});return true;}
                    await withMutationLock('shared-banners',async()=>{
                        const record=await bannerLibrary.archive(segments[1],body.archived);
                        const catalog=await repository.getCatalog();for(const channel of catalog.channels)touchChannel(channel.id);
                        replyJson(res,200,{record});
                    });return true;
                }
                if(segments.length===1&&method==='POST'){
                    const body=await readJson(req);
                    await withMutationLock('shared-banners',async()=>{const record=await bannerLibrary.save(body.record||{});const catalog=await repository.getCatalog();for(const channel of catalog.channels)touchChannel(channel.id);replyJson(res,201,{record})});return true;
                }
                if(segments[1]==='import'&&method==='POST'){
                    await withMutationLock('shared-banners',async()=>{
                        const catalog=await repository.getCatalog(),selections=await bannerLibrary.importExisting(catalog.channels);
                        for(const entry of selections)await withMutationLock('channel:'+entry.channelId,async()=>{
                            const stored=await repository.getRecord(entry.channelId,'broadcast','state');
                            if(!stored&&!entry.ids.length)return;
                            const current=stored||catalog.channels.find(row=>row.id===entry.channelId)?.broadcastDefaults||{};
                            if(current.bannerSelectionConfigured)return;
                            const layoutPlacements=Object.fromEntries(Object.entries(current.layoutPlacements||{}).filter(([key])=>key!=='p3-banner'));
                            await repository.upsertRecord(entry.channelId,'broadcast',{...current,id:'state',layoutPlacements,bannerSelectionConfigured:true,selectedBannerIds:entry.ids,page1BannerOn:entry.ids.length>0,page2BannerOn:entry.ids.length>0,page1BannerUrl:'',page2BannerUrl:'',page3BannerOn:false,page3BannerUrl:'',revision:Date.now()});touchChannel(entry.channelId);
                        });
                        replyJson(res,200,{banners:await bannerLibrary.list()});
                    });return true;
                }
                replyJson(res,404,{error:'Not found'});return true;
            }

            if (segments.length === 2 && segments[0] === 'auth' && segments[1] === 'login' && method === 'POST') {
                const body = await readJson(req);
                const now = Date.now();
                const address = clientAddress(req);
                const attempt = loginAttempt(address, now);
                if (attempt.count >= ADMIN_LOGIN_ATTEMPTS) {
                    const retryAfter = Math.max(1, Math.ceil((attempt.resetAt - now) / 1000));
                    replyJson(res, 429, { error: '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.' }, { 'Retry-After': retryAfter });
                    return true;
                }
                adminLoginAttempts.set(address, { count: attempt.count + 1, resetAt: attempt.resetAt });
                if (!await operatorPassword.verify(body.password, password => repository.verifyAdmin(password))) {
                    replyJson(res, 401, { error: '비밀번호가 맞지 않습니다.' });
                    return true;
                }
                adminLoginAttempts.delete(address);
                const token = signAdminSession(now);
                replyJson(res, 200, { authenticated: true }, {
                    'Set-Cookie': adminCookie(token, req, sessionTtlMs / 1000)
                });
                return true;
            }

            if (segments.length === 2 && segments[0] === 'auth' && segments[1] === 'logout' && method === 'POST') {
                revokeAdminSession(req);
                replyJson(res, 200, { authenticated: false }, {
                    'Set-Cookie': adminCookie('', req, 0)
                });
                return true;
            }

            if (segments.length === 1 && segments[0] === 'health' && method === 'GET') {
                replyJson(res, 200, await repository.health());
                return true;
            }

            if (segments.length === 1 && segments[0] === 'admin-check' && method === 'GET') {
                replyJson(res, 200, { authenticated: await isAdmin(req) });
                return true;
            }

            if (['buyer-shipping', 'buyer-delivery'].includes(segments[0]) && method === 'OPTIONS') {
                res.writeHead(204, buyerCorsHeaders(req));
                res.end();
                return true;
            }

            if (segments.length === 1 && segments[0] === 'buyer-delivery' && method === 'GET') {
                const credential = await resolveBuyerShippingCredential({
                    token: url.searchParams.get('token'),
                    code: url.searchParams.get('code'), round:url.searchParams.get('round')
                });
                const context = await buyerBundleContext(credential);
                if (!context) {
                    replyJson(res, 401, { error: '배송 링크가 만료되었거나 올바르지 않습니다.' }, buyerCorsHeaders(req));
                    return true;
                }
                replyJson(res, 200, await buyerDeliveryPayload(context), buyerCorsHeaders(req));
                return true;
            }

            if (segments.length === 1 && segments[0] === 'buyer-delivery' && method === 'POST') {
                const body = await readJson(req);
                const credential = await resolveBuyerShippingCredential(body);
                const context = await buyerBundleContext(credential);
                if (!context) {
                    replyJson(res, 401, { error: '배송 링크가 만료되었거나 올바르지 않습니다.' }, buyerCorsHeaders(req));
                    return true;
                }
                await withMutationLock(`channel:${context.channel.id}`, async () => {
                    const freshContext = await buyerBundleContext(context.token);
                    if (!freshContext) throw buyerInputError('배송 정보를 다시 불러와 주세요.', 409);
                    const result = await saveBuyerShipping(freshContext, body, {
                        requirePaymentMethod: false,
                        responsePayload: buyerDeliveryPayload
                    });
                    replyJson(res, 200, { ...result.payload, duplicate: result.duplicate }, buyerCorsHeaders(req));
                });
                return true;
            }

            if(segments.length===2&&['buyer-shipping','buyer-delivery'].includes(segments[0])&&segments[1]==='delivery-notice-ack'&&method==='POST'){
                const body=await readJson(req),context=await buyerBundleContext(await resolveBuyerShippingCredential(body));
                if(!context)throw buyerInputError('낙찰자 링크를 다시 열어 주세요.',401);
                const snapshot=await checkoutSnapshot(context);
                replyJson(res,200,await pargeDelay.acknowledge(context,snapshot.selection),buyerCorsHeaders(req));return true;
            }
            if(segments.length===1&&segments[0]==='carrier-request-link'&&method==='GET'){
                if(!await requireAdmin(req,res))return true;
                const code=cleanText(url.searchParams.get('code'),24);
                if(!/^ds_[A-Za-z0-9_-]{16}$/.test(code))throw buyerInputError('이용 신청 링크를 확인해 주세요.',404);
                const rows=await repository.getRowsByKeys(['creo_carrier_request_link::'+code]),link=rows[0]?.value?JSON.parse(rows[0].value):null;
                if(!link)throw buyerInputError('이용 신청을 찾을 수 없어요.',404);replyJson(res,200,link);return true;
            }
            if(segments.length===2&&segments[0]==='buyer-shipping'&&segments[1]==='carrier-request'&&['GET','POST'].includes(method)){
                const body=method==='POST'?await readJson(req):Object.fromEntries(url.searchParams),context=await buyerBundleContext(await resolveBuyerShippingCredential(body));
                if(!context)throw buyerInputError('낙찰자 링크를 다시 열어 주세요.',401);
                if(method==='GET'){
                    // Pending polls do not hydrate photos, recompute every price,
                    // or occupy the channel's auction mutation lock.
                    const carrierRequest=await carrierRequests.status(context);
                    const payload=carrierRequest.state==='approved'?await buyerShippingPayload(context):null;
                    replyJson(res,200,payload?{carrierRequest:payload.carrierRequest,destinations:payload.destinations,carriers:payload.carriers}:{carrierRequest},buyerCorsHeaders(req));return true;
                }
                await withMutationLock('channel:'+context.channel.id,async()=>{
                    const fresh=await buyerBundleContext(context.token);if(!fresh)throw buyerInputError('낙찰 내역이 변경됐어요. 다시 확인해 주세요.',409);
                    const result=await carrierRequests.submit(fresh,body);
                    const payload=await buyerShippingPayload(fresh);
                    replyJson(res,200,{...result,carrierRequest:payload.carrierRequest,destinations:payload.destinations,carriers:payload.carriers},buyerCorsHeaders(req));
                });return true;
            }
            if (segments.length === 1 && segments[0] === 'checkout-change-link' && method === 'GET') {
                if (!await requireAdmin(req,res)) return true;
                const code=cleanText(url.searchParams.get('code'),24);
                const rows=await repository.getRowsByKeys([`creo_checkout_change_link::${code}`]);
                const link=rows[0]?.value ? JSON.parse(rows[0].value) : null;
                if(!link)throw buyerInputError('변경 요청 링크가 없습니다.',404);
                replyJson(res,200,link);return true;
            }
            if (segments.length === 2 && segments[0] === 'buyer-shipping' && segments[1] === 'change-request' && method === 'POST') {
                const body=await readJson(req),credential=await resolveBuyerShippingCredential(body),context=await buyerBundleContext(credential);
                if(!context)throw buyerInputError('구매자 링크를 확인해 주세요.',401);
                await withMutationLock(`channel:${context.channel.id}`,async()=>{
                    const fresh=await buyerBundleContext(context.token);
                    if(!fresh)throw buyerInputError('변경할 내역이 없습니다.',409);
                    const result=await submitCheckoutChange(req,fresh,body);
                    replyJson(res,200,{...result.payload,duplicate:result.duplicate,notification:result.notification},buyerCorsHeaders(req));
                });return true;
            }
            if(segments.length===2&&segments[0]==='vendor-checkout'&&segments[1]==='store-pickup'&&method==='POST'){
                if(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!==vendorAccessOrigin)
                    throw buyerInputError('업체 페이지에서 다시 열어 주세요.',403);
                const body=await readJson(req,8192);
                const lookup=async()=>{
                    const auth=await resolveVendorCheckoutCredential({code:body.code,token:body.token});
                    const context=auth&&await vendorCheckoutContext(auth,body.event||'');
                    if(!canEditTransferProfile(context))throw buyerInputError('업체 연결을 확인해 주세요.',403);
                    return context;
                };
                const result=await roundPickup.manage(lookup,body,{suggest:context=>pickupPreference(req,context)});
                replyJson(res,200,result,{'Cache-Control':'private, no-store'});return true;
            }
            if(segments.length===1&&segments[0]==='round-pickup'&&method==='POST'){
                if(!await requireAdmin(req,res))return true;
                if(req.headers['sec-fetch-site']==='cross-site')throw buyerInputError('운영 페이지에서 다시 열어 주세요.',403);
                const body=await readJson(req,8192);
                const lookup=async()=>{
                    const catalog=await loadCatalog(),channel=catalog.channels.find(c=>c.id===body.event);
                    if(!channel||channel.dataAdapter!=='platform')throw buyerInputError('회차를 다시 확인해 주세요.',404);
                    return {channel,catalog};
                };
                if(body.action==='locations'){
                    const current=await lookup(),channel=current.channel;
                    const date=channel.nationalRound?.date||channel.shippingDefaults?.deliverySchedule?.auctionDate;
                    if(!date||date!==body.date)throw buyerInputError('방송일이 변경됐어요. 다시 열어 주세요.',409);
                    const places=await roundPickup.merge(channel,pickupDestinations(channel),current);
                    replyJson(res,200,{date,locations:places.map(p=>p.label)},{'Cache-Control':'private, no-store'});return true;
                }
                const result=await roundPickup.manage(lookup,body,{operator:true});
                replyJson(res,200,result,{'Cache-Control':'private, no-store'});return true;
            }
            if(segments.length===2&&segments[0]==='vendor-checkout'&&segments[1]==='promo-kit'&&method==='POST'){
                if(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!==vendorAccessOrigin)
                    throw buyerInputError('업체 페이지에서 다시 열어 주세요.',403);
                const {code,token,date,event}=await readJson(req,8192);
                const credential=await resolveVendorCheckoutCredential({code,token});
                const source=credential&&await vendorCheckoutContext(credential,event||'');
                const data=await vendorPromoKit(source,date);
                replyJson(res,200,data,{'Cache-Control':'private, no-store'});return true;
            }
            if(segments.length===2&&['buyer-shipping','vendor-checkout'].includes(segments[0])&&segments[1]==='talk'&&method==='POST'){
                if(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!==vendorAccessOrigin)
                    throw buyerInputError('낙찰·업체 페이지에서 다시 열어 주세요.',403);
                const body=await readJson(req,665600);
                const role=segments[0]==='buyer-shipping'?'buyer':'vendor';
                const source=async()=>role==='buyer'?
                    buyerBundleContext(await resolveBuyerShippingCredential(body),{allowArchived:true}):
                    vendorCheckoutContext(await resolveVendorCheckoutCredential(body),body.event||'');
                const result=await checkoutTalk.handle(role,body,source);
                replyJson(res,200,result,{'Cache-Control':'private, no-store'});return true;
            }
            if(segments.length===2&&['buyer-shipping','vendor-checkout'].includes(segments[0])&&segments[1]==='transfer-register'&&method==='POST'){
                if(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!==vendorAccessOrigin)
                    throw buyerInputError('낙찰·업체 페이지에서 다시 요청해 주세요.',403);
                await transferRegisterResponse(req,res,segments[0]==='buyer-shipping'?'buyer':'vendor',await readJson(req));
                return true;
            }
            if(segments.length===2&&segments[0]==='vendor-checkout'&&segments[1]==='transfer-profile'&&method==='POST'){
                if(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!==vendorAccessOrigin)
                    throw buyerInputError('업체 정보에서 다시 요청해 주세요.',403);
                const body=await readJson(req),credential=await resolveVendorCheckoutCredential(body);
                const context=await vendorCheckoutContext(credential,body.event||'');
                if(!canEditTransferProfile(context))throw buyerInputError('업체 연결을 확인해 주세요.',403);
                const caller=preferencesCaller(req,context);
                await transferCompany(context.channel.id,context.vendor,null,caller);
                const apply=await transferDocuments.preparePreferences(body,{staff:context.access?.role==='staff'});
                const authorize=async()=>{
                    const fresh=await vendorCheckoutContext(await resolveVendorCheckoutCredential(body),context.channel.id);
                    if(!canEditTransferProfile(fresh)||fresh.vendor.id!==context.vendor.id||fresh.vendor.directoryId!==context.vendor.directoryId||
                        fresh.access?.role!==context.access?.role||fresh.access?.actorId!==context.access?.actorId||
                        preferencesCaller(req,fresh).presetSubject!==caller.presetSubject)
                        throw buyerInputError('업체 연결이 바뀌었어요. 업체 정보에서 다시 열어 주세요.',403);
                    return fresh;
                };
                const result=await withMutationLock('channel:'+context.channel.id,async()=>{
                    const fresh=await authorize();
                    return manageTransferPreferences(fresh.channel.id,fresh.vendor,apply,authorize,preferencesCaller(req,fresh));
                });
                replyJson(res,200,result,{'Cache-Control':'no-store, private'});return true;
            }
            if(['buyer-shipping','vendor-checkout'].includes(segments[0])&&segments[1]==='transfer'&&['GET','POST'].includes(method)){
                if(segments.length!==2&&!(segments.length===3&&segments[2]==='pdf'&&method==='GET'))throw buyerInputError('문서 요청을 확인해 주세요.',404);
                if(method==='POST'&&(req.headers['sec-fetch-site']==='cross-site'||req.headers.origin&&req.headers.origin!==vendorAccessOrigin))throw buyerInputError('개체 페이지에서 다시 요청해 주세요.',403);
                const input=method==='POST'?await readJson(req):Object.fromEntries(url.searchParams);
                await transferResponse(req,res,segments[0]==='buyer-shipping'?'buyer':'vendor',input,method,segments[2]==='pdf');return true;
            }
            if (segments.length === 1 && segments[0] === 'buyer-shipping' && method === 'GET') {
                const credential = await resolveBuyerShippingCredential({
                    token: url.searchParams.get('token'),
                    code: url.searchParams.get('code'), round:url.searchParams.get('round')
                });
                const context = await buyerBundleContext(credential, { allowArchived: true });
                if (!context) {
                    replyJson(res, 401, { error: '배송 링크가 만료되었거나 올바르지 않습니다.' }, buyerCorsHeaders(req));
                    return true;
                }
                replyJson(res, 200, await buyerShippingPayload(context), buyerCorsHeaders(req));
                return true;
            }

            if (segments.length === 1 && segments[0] === 'buyer-shipping' && method === 'POST') {
                const body = await readJson(req);
                const credential = await resolveBuyerShippingCredential(body);
                const context = await buyerBundleContext(credential);
                if (!context) {
                    replyJson(res, 401, { error: '배송 링크가 만료되었거나 올바르지 않습니다.' }, buyerCorsHeaders(req));
                    return true;
                }
                await withMutationLock(`channel:${context.channel.id}`, async () => {
                    const freshContext = await buyerBundleContext(context.token);
                    if (!freshContext) throw buyerInputError('배송 정보를 다시 불러와 주세요.', 409);
                    const result = body.prizeAddress ? await savePrizeAddress(freshContext,body)
                        : await saveBuyerShipping(freshContext, body,{notificationRequest:req});
                    const notifications = result.notifications||[];
                    replyJson(res, 200, { ...result.payload, duplicate: result.duplicate, notifications }, buyerCorsHeaders(req));
                });
                return true;
            }

            if (segments.length === 2 && segments[0] === 'buyer-shipping' && segments[1] === 'report-payment' && method === 'POST') {
                const body = await readJson(req);
                const credential = await resolveBuyerShippingCredential(body);
                const context = await buyerBundleContext(credential);
                if (!context) {
                    replyJson(res, 401, { error: '배송 링크가 만료되었거나 올바르지 않습니다.' }, buyerCorsHeaders(req));
                    return true;
                }
                await withMutationLock(`channel:${context.channel.id}`, async () => {
                    const freshContext = await buyerBundleContext(context.token);
                    if (!freshContext) throw buyerInputError('배송 정보를 다시 불러와 주세요.', 409);
                    const result = await reportBuyerPayment(freshContext, body.vendorKey, body.requestId, body.expectedVersion, req);
                    const notification = result.notification || {duplicate:result.duplicate};
                    replyJson(res, 200, { ...result.payload, duplicate: result.duplicate, notification }, buyerCorsHeaders(req));
                });
                return true;
            }

            if (segments[0] === 'entry-photo' && method === 'GET') {
                const photo=await entryPhotoStorage?.view(url);
                if(!photo){replyJson(res,404,{error:'사진을 다시 열어 주세요.'});return true;}
                if(photo.location){res.writeHead(307,{Location:photo.location,'Cache-Control':'private, max-age=60','Referrer-Policy':'no-referrer'});res.end();return true;}
                const bytes=photo.bytes;
                res.writeHead(200,{'Content-Type':'image/webp','Content-Length':bytes.length,'Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'});
                res.end(bytes);return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-entries' && ['feedle','feedle-image'].includes(segments[1]) && method === 'POST') {
                const body=await readJson(req),credential=await resolveVendorCheckoutCredential(body);
                const context=await vendorCheckoutContext(credential,body.event||'');
                if(!context)throw buyerInputError('업체 전용 링크를 다시 확인해 주세요.',401);
                if(!vendorEntries.entriesOpen(context,await vendorEntries.policy(context.channel)))throw buyerInputError('출품 접수가 마감됐어요.',409);
                if(activeFeedleRequests>=2)throw buyerInputError('다른 개체를 불러오는 중이에요. 잠시 후 다시 시도해 주세요.',429);
                activeFeedleRequests++;
                try{
                    if(segments[1]==='feedle'){replyJson(res,200,await feedleImporter.metadata(String(body.url||'')));return true;}
                    const image=await feedleImporter.image(String(body.url||''));
                    res.writeHead(200,{'Content-Type':image.type,'Content-Length':image.buffer.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(image.buffer);return true;
                }catch(error){throw buyerInputError(error.message||'피들에서 불러오지 못했어요. 다시 시도해 주세요.',error.status||422);}
                finally{activeFeedleRequests--;}
            }

            if (segments.length === 2 && segments[0] === 'vendor-entries' && segments[1] === 'photos' && method === 'POST') {
                const body=await readJson(req,600000);
                const credential=await resolveVendorCheckoutCredential(body);
                let context=await vendorCheckoutContext(credential,body.event||'');
                if(!context)throw buyerInputError('업체 전용 링크를 다시 확인해 주세요.',401);
                if(!['draft','active'].includes(context.channel.status))throw buyerInputError('진행 중인 경매의 업체 페이지에서 등록해 주세요.',409);
                if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(String(body.id||'')))throw buyerInputError('사진을 다시 선택해 주세요.',422);
                if(!entryPhotoStorage)throw buyerInputError('사진 저장소가 아직 연결되지 않았어요. 운영자에게 문의해 주세요.',503);
                if(!context.profile){
                    await withMutationLock(`channel:${context.channel.id}`,async()=>{
                        const fresh=await vendorCheckoutContext(credential,context.channel.id);
                        if(!fresh||!['draft','active'].includes(fresh.channel.status))throw buyerInputError('업체 페이지를 다시 열어 주세요.',409);
                        if(!fresh.profile)await vendorDirectory.enroll(fresh.channel.id,fresh.vendor.id);
                    });
                    context=await vendorCheckoutContext(credential,context.channel.id);
                    if(!context)throw buyerInputError('업체 페이지를 다시 열어 주세요.',409);
                }
                if(activePhotoUploads>=2)throw buyerInputError('다른 사진을 저장 중이에요. 잠시 후 다시 시도해 주세요.',429);
                activePhotoUploads++;
                try {
                await entryPhotoStorage.ensureReady();
                // Decoding and object storage never hold the auction mutation lock.
                const photo=await entryPhotoProcessor(body.image);
                const media=entryPhotoStorage.describe(context.profile.id,body.id,photo.full,photo.thumb,photo);
                const saved=await vendorEntries.addMedia(context,media,async()=>{
                    const fresh=await vendorCheckoutContext(credential,context.channel.id);
                    if(!fresh||!['draft','active'].includes(fresh.channel.status)||fresh.profile?.id!==context.profile.id)throw buyerInputError('업체 페이지를 다시 열어 주세요.',409);
                    await entryPhotoStorage.persist(media,photo.full,photo.thumb);
                });
                // Store committed metadata before issuing temporary viewing addresses.
                let visible={...saved};
                try{visible={...saved,url:await entryPhotoStorage.resolve(saved.url),thumbnailUrl:await entryPhotoStorage.resolve(saved.thumbnailUrl)}}catch{}
                replyJson(res,200,{media:visible});return true;
                } finally { activePhotoUploads--; }
            }

            if (segments.length === 1 && segments[0] === 'vendor-bookings' && ['GET','POST'].includes(method)) {
                const body=method==='POST'?await readJson(req):Object.fromEntries(url.searchParams);
                let context, linkedReservationId='', navigationToken='';
                if(body.bookingCode) {
                    const channel=(await loadCatalog()).channels.find(c=>c.id===Booking.CHANNEL_ID);
                    const link=channel&&await booking.resolveLink(channel,body.bookingCode);
                    if(!link)throw buyerInputError('예약 링크가 만료되었거나 올바르지 않습니다. 업체 전용 페이지로 다시 열어 주세요.',401);
                    navigationToken=signVendorCheckoutToken({channelId:channel.id,vendorKey:link.vendorId});
                    context=await vendorCheckoutContext(navigationToken,channel.id);linkedReservationId=link.reservationId;
                } else context=await vendorCheckoutContext(await resolveVendorCheckoutCredential(body),body.event||'');
                if(!context)throw buyerInputError('업체 전용 링크를 다시 확인해 주세요.',401);
                context=await vendorIntakeContext(context);
                if(!context)throw buyerInputError('업체 홈에서 방송 신청을 열어 주세요.',403);
                if(!Booking.enabled(context.channel))throw buyerInputError('전국크레자랑에서만 방송을 예약할 수 있습니다.',404);
                const cycle=await booking.cycle.active(context.channel);
                if(cycle&&!context.profile){
                    await withMutationLock(`channel:${context.channel.id}`,async()=>{await vendorDirectory.enroll(context.channel.id,context.vendor.id);});
                    context=await vendorCheckoutContext(context.token,context.channel.id);
                    if(!context)throw buyerInputError('업체 페이지를 다시 열어 주세요.',401);
                }
                let result={};
                if(method==='POST') {
                    if(body.bookingCode&&body.id!==linkedReservationId)throw buyerInputError('이 예약 링크에서 처리할 수 없는 요청입니다.',403);
                    if(cycle&&body.type==='correct-assigned'){
                        const rootId=context.channel.id,targetId=body.itemChannelId||rootId;
                        if(!context.profile?.members.some(m=>m.channelId===targetId)||
                            (targetId!==rootId&&!context.catalog.channels.some(c=>c.id===targetId&&c.nationalRound?.parentId===rootId)))
                            throw buyerInputError('해당 회차의 업체 권한을 확인해 주세요.',403);
                        // Take the same root -> round -> owner locks as assignment. Check the
                        // original session and membership again after waiting for those locks.
                        const correct=async()=>{
                            const intake=await vendorCheckoutContext({...context.token,checkoutRound:''},rootId);
                            if(!intake||intake.profile?.id!==context.profile.id||intake.vendor.id!==context.vendor.id||
                                !['active','draft'].includes(intake.channel.status)||intake.vendor.active===false||intake.vendor.deletedAt)
                                throw buyerInputError('업체 페이지를 다시 열어 주세요.',403);
                            const target=targetId===rootId?intake:await vendorCheckoutContext({...intake.token,checkoutRound:''},targetId);
                            if(!target||target.profile?.id!==intake.profile.id||target.channel.id!==targetId||
                               (targetId!==rootId&&target.channel.nationalRound?.parentId!==rootId))
                                throw buyerInputError('해당 회차의 업체 권한을 확인해 주세요.',403);
                            const {state:schedule}=await booking.cycle.read(intake.channel);
                            return vendorEntries.correctAssigned({...target,intake:{vendor:intake.vendor,schedule,reservationId:linkedReservationId}},body);
                        };
                        result=await withMutationLock('channel:'+rootId,()=>targetId===rootId?correct():withMutationLock('channel:'+targetId,correct));
                        if(!result.duplicate){touchCheckout(targetId);touchChannel(targetId);}
                    }
                    else if(cycle&&body.type==='parent-photos'){
                        const targetId=cleanText(body.itemChannelId||context.channel.id,64);
                        const target=await vendorCheckoutContext({...context.token,checkoutRound:''},targetId);
                        if(!target||(target.channel.id!==Booking.CHANNEL_ID&&target.channel.nationalRound?.parentId!==Booking.CHANNEL_ID))throw buyerInputError('해당 회차의 업체 권한을 확인해 주세요.',403);
                        result=await withMutationLock(`channel:${targetId}`,async()=>{
                            const fresh=await vendorCheckoutContext({...context.token,checkoutRound:''},targetId);
                            if(!fresh)throw buyerInputError('업체 페이지를 다시 열어 주세요.',401);
                            return vendorEntries.updateItemParents(fresh,body);
                        });
                        if(!result.duplicate){touchCheckout(targetId);touchChannel(targetId);}
                    }
                    else if(cycle)result=await withMutationLock(`channel:${context.channel.id}`,async()=>{
                        const fresh=await vendorCheckoutContext(context.token,context.channel.id);if(!fresh)throw buyerInputError('업체 페이지를 다시 열어 주세요.',401);
                        // Serialize slot creation with the operator's publication on the
                        // dated channel. Keep lock order root -> round -> entry owner.
                        if(['reserve','save-entry','reopen-entry','save-entries','save-panels','reopen-panel','delete-panel'].includes(body.type)){
                            const {state:schedule}=await booking.cycle.read(fresh.channel);
                            const date=['reserve','save-panels','reopen-panel','delete-panel'].includes(body.type)?body.date:
                                schedule.reservations.find(r=>r.id===body.id&&r.vendorId===fresh.vendor.id)?.date;
                            const round=fresh.catalog.channels.find(c=>c.nationalRound?.parentId===fresh.channel.id&&c.nationalRound.date===date);
                            const submit=async()=>{
                                if(!['save-entries','save-panels'].includes(body.type)||body.submit!==true||
                                    !Array.isArray(body.entries)||!body.entries.some(row=>row?.replaceSubmitted===true))
                                    return booking.command(fresh,body);
                                const target=round?await vendorCheckoutContext({...fresh.token,checkoutRound:''},round.id):fresh;
                                return booking.command({...fresh,assignment:{target,schedule,date}},body);
                            };
                            return round?withMutationLock('channel:'+round.id,submit):submit();
                        }
                        return booking.command(fresh,body);
                    });
                    else result=await booking.command(context,body);
                    touchCheckout(context.channel.id);
                }
                replyJson(res,200,{...await booking.vendorView(context),...result,linkedReservationId,navigationToken});return true;
            }

            if (segments.length === 1 && segments[0] === 'vendor-entries' && ['GET','POST'].includes(method)) {
                const body=method==='POST'?await readJson(req):Object.fromEntries(url.searchParams);
                const credential=await resolveVendorCheckoutCredential(body);
                const initial=await vendorCheckoutContext(credential,body.event||'',{preferTodayEntry:method==='GET',identityOnly:method==='GET'});
                if(!initial)throw buyerInputError('업체 전용 링크를 다시 확인해 주세요.',401);
                await withMutationLock(`channel:${initial.channel.id}`,async()=>{
                    let context=await vendorCheckoutContext(initial.token,initial.channel.id);
                    if(!context)throw buyerInputError('업체 정보를 다시 불러와 주세요.',409);
                    if(!context.profile){
                        if(context.vendor.active===false||context.vendor.deletedAt){
                            throw buyerInputError('업체 참여 상태를 운영자에게 확인해 주세요.',403);
                        }
                        await vendorDirectory.enroll(context.channel.id,context.vendor.id);
                        context=await vendorCheckoutContext(context.token,context.channel.id);
                    }
                    if(method==='GET'){replyJson(res,200,{state:{...await vendorEntries.read(context),bookingSummary:await vendorBookingSummary(context)}});return;}
                    const intake=await vendorIntakeContext(context);
                    if(intake&&await booking.cycle.active(intake.channel))throw buyerInputError('방송 달력에서 개체를 등록해 주세요.',409);
                    const result=await vendorEntries.command(context,body);
                    result.state.bookingSummary=await vendorBookingSummary(context);
                    if(!result.duplicate)touchCheckout(context.channel.id);
                    if(!result.duplicate&&result.itemId)touchChannel(context.channel.id);
                    if(!result.duplicate&&body.type==='parent')await touchVendorChannels(context.channel.id,context.vendor.id);
                    replyJson(res,200,result);
                });return true;
            }

            if (segments.length === 1 && segments[0] === 'vendor-status' && method === 'GET') {
                const credential = await resolveVendorCheckoutCredential({
                    token: url.searchParams.get('token'),
                    code: url.searchParams.get('code'), round:url.searchParams.get('round')
                });
                const context = await vendorCheckoutContext(credential,url.searchParams.get('event')||'');
                if (!context) {
                    replyJson(res, 401, { error: '업체 확인 링크가 만료되었거나 올바르지 않습니다.' });
                    return true;
                }
                replyJson(res, 200, await vendorStatusPayload(context));
                return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-checkout' && segments[1] === 'rounds' && method === 'GET') {
                const credential=await resolveVendorCheckoutCredential({code:url.searchParams.get('code'),token:url.searchParams.get('token')});
                const context=await vendorCheckoutContext(credential,url.searchParams.get('event')||'');
                if(!context)throw buyerInputError('업체 전용 링크를 다시 확인해 주세요.',401);
                replyJson(res,200,{rounds:await listVendorSettlementRounds(context,{resolve:vendorCheckoutContext,settlement:organizerShippingSettlement})},{'Cache-Control':'no-store, private'});return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-checkout' && segments[1] === 'revision' && method === 'GET') {
                const credential=await resolveVendorCheckoutCredential({code:url.searchParams.get('code'),token:url.searchParams.get('token'),round:url.searchParams.get('round')});
                const context=await vendorCheckoutContext(credential,url.searchParams.get('event')||'');
                if(!context)throw buyerInputError('업체 전용 링크를 다시 확인해 주세요.',401);
                replyJson(res,200,{revision:checkoutRevision(context.channel.id)});return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-checkout' && segments[1] === 'shipping-editor' && ['GET','POST'].includes(method)) {
                const body = method === 'POST' ? await readJson(req) : Object.fromEntries(url.searchParams);
                const context = await vendorCheckoutContext(await resolveVendorCheckoutCredential(body),body.event || '');
                if (!context) throw buyerInputError('업체 전용 링크를 다시 열어 주세요.',401);
                await withMutationLock(`channel:${context.channel.id}`,async()=>{
                    const fresh = await vendorCheckoutContext(context.token,context.channel.id);
                    if (!fresh) throw buyerInputError('업체 정보를 다시 불러와 주세요.',409);
                    if (method === 'GET') { replyJson(res,200,await vendorShippingEditor(fresh,body.buyerId)); return; }
                    if (!CheckoutRounds.open(fresh.channel)) throw buyerInputError('운영 중인 경매에서만 변경할 수 있습니다.',409);
                    const result = await saveVendorShipping(fresh,body);
                    replyJson(res,200,{...await vendorCheckoutPayload(await vendorCheckoutContext(context.token,context.channel.id)),...result});
                });
                return true;
            }

            if (segments.length === 1 && segments[0] === 'vendor-checkout' && method === 'GET') {
                const credential = await resolveVendorCheckoutCredential({
                    token: url.searchParams.get('token'),
                    code: url.searchParams.get('code'), round:url.searchParams.get('round')
                });
                const profileOnly=url.searchParams.get('panel')==='profile';
                const context = await vendorCheckoutContext(credential,url.searchParams.get('event')||'',{identityOnly:profileOnly});
                if (!context) {
                    replyJson(res, 401, { error: '업체 확인 링크가 만료되었거나 올바르지 않습니다.' });
                    return true;
                }
                replyJson(res, 200, profileOnly?{vendor:vendorProfilePayload(context)}:await vendorCheckoutPayload(context));
                return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-checkout' && segments[1] === 'report-shipping' && method === 'POST') {
                const body = await readJson(req);
                const context = await vendorCheckoutContext(await resolveVendorCheckoutCredential(body),body.event || '');
                if (!context) throw buyerInputError('업체 전용 링크를 다시 확인해 주세요.',401);
                await withMutationLock(`channel:${context.channel.id}`,async () => {
                    const fresh = await vendorCheckoutContext(context.token,context.channel.id);
                    if (!fresh) throw buyerInputError('업체 정보를 다시 불러와 주세요.',409);
                    const result = await reportOrganizerShipping(fresh,body);
                    replyJson(res,200,{...await vendorCheckoutPayload(fresh),...result});
                });
                return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-checkout' && segments[1] === 'logo' && method === 'POST') {
                const body = await readJson(req, 7100000);
                const credential = await resolveVendorCheckoutCredential(body);
                const context = await vendorCheckoutContext(credential, body.event || '');
                if (!context) throw buyerInputError('업체 전용 링크를 다시 열어 주세요.', 401);
                // Account members must use the owner-checked profile route.
                if (context.access && context.access.kind !== 'phone') throw buyerInputError('업체 정보 화면에서 변경해 주세요.', 403);
                await withMutationLock(`channel:${context.channel.id}`, async () => {
                    let fresh = await vendorCheckoutContext(context.token, context.channel.id);
                    if (!fresh || fresh.vendor.active === false) throw buyerInputError('업체 전용 링크를 다시 열어 주세요.', 401);
                    if (!Number.isInteger(body.directoryRevision) || body.directoryRevision !== (fresh.vendor.directoryRevision || 0)) throw buyerInputError('업체 정보가 변경됐어요. 새로고침한 뒤 다시 선택해 주세요.', 409);
                    if (!fresh.profile) {
                        await vendorDirectory.enroll(fresh.channel.id, fresh.vendor.id);
                        fresh = await vendorCheckoutContext(context.token, context.channel.id);
                    }
                    const logoUrl = body.remove === true ? '' : await saveVendorLogo(fresh.profile.id, body.data);
                    await vendorDirectory.update(fresh.channel.id, {...fresh.vendor, logoUrl}, fresh.vendor.directoryRevision);
                    await touchVendorChannels(fresh.channel.id, fresh.vendor.id);
                    touchChannel(fresh.channel.id);
                    const saved = await vendorDirectory.find(fresh.channel.id, fresh.vendor.id);
                    replyJson(res, 200, {vendor: {logoUrl: saved.logoUrl || '', directoryRevision: saved.directoryRevision}});
                });
                return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-checkout' && segments[1] === 'settings' && method === 'POST') {
                const body = await readJson(req);
                const credential = await resolveVendorCheckoutCredential(body);
                const context = await vendorCheckoutContext(credential, method === 'GET' ? (url.searchParams.get('event') || '') : (body.event || ''));
                if (!context) throw buyerInputError('업체 전용 링크를 다시 확인해 주세요.', 401);
                if(context.access&&context.access.kind!=='phone')throw buyerInputError('업체 정보 화면에서 변경해 주세요.',403);
                await withMutationLock(`channel:${context.channel.id}`, async () => {
                    const fresh = await vendorCheckoutContext(context.token);
                    if (!fresh) throw buyerInputError('업체 정보를 다시 불러와 주세요.', 409);
                    const current = fresh.vendor;
                    if (body.action==='business-registration') {
                        if (fresh.access?.kind!=='phone'||fresh.access.role!=='owner')
                            throw buyerInputError('업체 대표로 로그인해 주세요.',403);
                        if (fresh.channel.id!==context.channel.id||current.id!==context.vendor.id||
                            !Number.isInteger(body.directoryRevision)||body.directoryRevision!==(current.directoryRevision||0)||
                            body.previousBusinessRegistrationNumber!==(current.businessRegistrationNumber||''))
                            throw buyerInputError('업체 정보가 변경됐어요. 다시 열어 주세요.',409);
                        const businessRegistrationNumber=normalizeBusinessRegistrationNumber(body.businessRegistrationNumber);
                        if (businessRegistrationNumber!==(current.businessRegistrationNumber||'')) {
                            await vendorDirectory.update(fresh.channel.id,{...current,businessRegistrationNumber},body.directoryRevision);
                            await touchVendorChannels(fresh.channel.id,current.id);
                            touchChannel(fresh.channel.id);
                        }
                        replyJson(res,200,await vendorCheckoutPayload(await vendorCheckoutContext(context.token)));
                        return;
                    }
                    if (body.action==='instagram') {
                        // The optional field must work before bank onboarding. Do not merge
                        // any other fields from this request into the merchant profile.
                        if (fresh.channel.id!==context.channel.id||current.id!==context.vendor.id||
                            !Number.isInteger(body.directoryRevision)||body.directoryRevision!==(current.directoryRevision||0)||
                            body.previousInstagramId!==(current.instagramId||'')) throw buyerInputError('업체 정보가 변경됐어요. 다시 열어 주세요.',409);
                        const instagramId=Instagram.normalize(body.instagramId);
                        if (instagramId!==(current.instagramId||'')) {
                            await vendorDirectory.update(fresh.channel.id,{...current,instagramId},body.directoryRevision);
                            await touchVendorChannels(fresh.channel.id,current.id);
                            touchChannel(fresh.channel.id);
                        }
                        replyJson(res,200,await vendorCheckoutPayload(await vendorCheckoutContext(context.token)));
                        return;
                    }
                    const bank = {
                        bankName: cleanText(body.bankName, 60),
                        bankAccount: cleanText(body.bankAccount, 100),
                        bankHolder: cleanText(body.bankHolder, 80)
                    };
                    if (!bank.bankName || !bank.bankAccount || !bank.bankHolder || !/^[0-9 -]{5,100}$/.test(bank.bankAccount)) throw buyerInputError('은행·계좌번호·예금주를 정확히 입력해 주세요.');
                    const registered = Boolean(current.bankName || current.bankAccount || current.bankHolder);
                    const changed = Object.keys(bank).some(key => bank[key] !== (current[key] || ''));
                    if (registered && changed) throw buyerInputError('등록된 계좌 변경은 운영자에게 요청해 주세요.', 409);
                    const phone = cleanText(body.phone, 30).replace(/[^0-9]/g, '');
                    if (!/^0\d{8,10}$/.test(phone)) throw buyerInputError('업체 연락처를 정확히 입력해 주세요.');
                    if(body.inquiryPhoneMode!==undefined&&!['shared','separate'].includes(body.inquiryPhoneMode))throw buyerInputError('문의 연락처 설정을 다시 확인해 주세요.');
                    const inquiryPhoneMode=body.inquiryPhoneMode ?? (body.inquiryPhone!==undefined?'separate':current.inquiryPhoneMode||'separate');
                    const inquiryPhone = inquiryPhoneMode==='shared'?phone:body.inquiryPhone === undefined ? Inquiry.inquiryPhone(current) : cleanText(body.inquiryPhone,30).replace(/[ -]/g,'');
                    if (inquiryPhone && !/^0\d{8,10}$/.test(inquiryPhone)) throw buyerInputError('고객 문의 전화번호를 확인해 주세요.');
                    const kakaoUrl = body.kakaoUrl === undefined ? Inquiry.kakaoUrl(current.kakaoUrl) : Inquiry.kakaoUrl(body.kakaoUrl);
                    if (body.kakaoUrl && !kakaoUrl) throw buyerInputError('카카오톡 채널 또는 1:1 오픈채팅 링크를 입력해 주세요.');
                    // Only the vendor resolved from this bearer link may be updated.
                    await vendorDirectory.update(fresh.channel.id, {
                        ...current, ...bank, phone, inquiryPhone, inquiryPhoneMode, kakaoUrl,
                        ...(body.instagramId===undefined?{}:{instagramId:Instagram.normalize(body.instagramId)}),
                        paymentMethods: ['bank_transfer', ...(body.cardEnabled === true ? ['card'] : [])],
                        updatedAt: new Date().toISOString()
                    }, body.directoryRevision ?? current.directoryRevision, {firstBankOnly:true});
                    await touchVendorChannels(fresh.channel.id,current.id);
                    touchChannel(fresh.channel.id);
                    replyJson(res, 200, await vendorCheckoutPayload(await vendorCheckoutContext(context.token)));
                });
                return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-checkout' && segments[1] === 'card-link' && method === 'POST') {
                const body = await readJson(req);
                const credential = await resolveVendorCheckoutCredential(body);
                const context = await vendorCheckoutContext(credential, method === 'GET' ? (url.searchParams.get('event') || '') : (body.event || ''));
                if (!context) {
                    replyJson(res, 401, { error: '업체 확인 링크가 만료되었거나 올바르지 않습니다.' });
                    return true;
                }
                await withMutationLock(`channel:${context.channel.id}`, async () => {
                    const freshContext = await vendorCheckoutContext(context.token);
                    if (!freshContext) throw buyerInputError('업체 결제 정보를 다시 불러와 주세요.', 409);
                    if(!CheckoutRounds.open(freshContext.channel))throw buyerInputError('운영 중인 경매에서만 결제 처리할 수 있습니다.',409);
                    const result = await saveCardPaymentLink(freshContext, body.buyerId, body.cardPaymentUrl, body.requestId, body, req);
                    const notification = result.notification || {duplicate:result.duplicate};
                    const reloadedContext = await vendorCheckoutContext(context.token);
                    replyJson(res, 200, { ...(await vendorCheckoutPayload(reloadedContext)), duplicate: result.duplicate, notification });
                });
                return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-checkout' && segments[1] === 'reset-card-guide' && method === 'POST') {
                const body = await readJson(req);
                const context = await vendorCheckoutContext(await resolveVendorCheckoutCredential(body), body.event || '');
                if (!context) throw buyerInputError('업체 전용 링크를 다시 열어 주세요.', 401);
                await withMutationLock(`channel:${context.channel.id}`, async () => {
                    const fresh = await vendorCheckoutContext(context.token);
                    if (!fresh || !CheckoutRounds.open(fresh.channel)) throw buyerInputError('운영 중인 경매에서만 변경할 수 있습니다.', 409);
                    const result = await resetCardPaymentGuide(fresh, body);
                    replyJson(res, 200, {...await vendorCheckoutPayload(await vendorCheckoutContext(context.token)), duplicate:result.duplicate});
                });
                return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-checkout' && segments[1] === 'confirm-card-cancellation' && method === 'POST') {
                const body = await readJson(req);
                const context = await vendorCheckoutContext(await resolveVendorCheckoutCredential(body), body.event || '');
                if (!context) { replyJson(res,401,{error:'업체 확인 링크를 다시 열어 주세요.'}); return true; }
                await withMutationLock(`channel:${context.channel.id}`, async () => {
                    const fresh = await vendorCheckoutContext(context.token);
                    if (!fresh || !CheckoutRounds.open(fresh.channel)) throw buyerInputError('운영 중인 경매에서만 처리할 수 있습니다.',409);
                    const bundle = await vendorBuyerBundle(fresh,body.buyerId);
                    if (!bundle) throw buyerInputError('구매자 내역을 다시 불러와 주세요.',404);
                    const latest = bundle.group.payment.latest;
                    if (body.confirmed !== true || body.expectedCardCancellationVersion !== (latest?.cardCancellationVersion || '')) throw buyerInputError('카드 안내가 변경되었습니다. 새로고침 후 다시 확인해 주세요.',409);
                    const pending = bundle.group.shipments.filter(s => s.cardLinkCancellationRequired);
                    if (pending.length) {
                        const now = new Date().toISOString();
                        await repository.upsertRows(pending.map(s => ({key:channelKey(fresh.channel.id,'shipment',s.id),value:JSON.stringify({...s,cardLinkCancellationRequired:false,updatedAt:now})})));
                        touchCheckout(fresh.channel.id); touchChannel(fresh.channel.id);
                    }
                    replyJson(res,200,{...await vendorCheckoutPayload(await vendorCheckoutContext(context.token)),duplicate:!pending.length});
                });
                return true;
            }

            if (segments.length === 2 && segments[0] === 'vendor-checkout' && segments[1] === 'confirm-payment' && method === 'POST') {
                const body = await readJson(req);
                const credential = await resolveVendorCheckoutCredential(body);
                const context = await vendorCheckoutContext(credential, method === 'GET' ? (url.searchParams.get('event') || '') : (body.event || ''));
                if (!context) {
                    replyJson(res, 401, { error: '업체 확인 링크가 만료되었거나 올바르지 않습니다.' });
                    return true;
                }
                await withMutationLock(`channel:${context.channel.id}`, async () => {
                    const freshContext = await vendorCheckoutContext(context.token);
                    if (!freshContext) throw buyerInputError('업체 결제 정보를 다시 불러와 주세요.', 409);
                    if(!CheckoutRounds.open(freshContext.channel))throw buyerInputError('운영 중인 경매에서만 결제 처리할 수 있습니다.',409);
                    const bundle = await vendorBuyerBundle(freshContext, body.buyerId);
                    if (!bundle) throw buyerInputError('구매자 결제 내역을 찾을 수 없습니다.', 404);
                    const result = await confirmBuyerPayment(bundle.context, context.vendorKey, body.requestId, body, req);
                    const reloadedContext = await vendorCheckoutContext(context.token);
                    replyJson(res, 200, { ...(await vendorCheckoutPayload(reloadedContext)), duplicate: result.duplicate, notification:result.notification });
                });
                return true;
            }

            if (segments.length === 2 && segments[0] === 'shipping-rates' && segments[1] === 'dodosi-routes' && ['GET','PUT'].includes(method)) {
                if (!deliverySchedules?.dodosiRoutes) throw buyerInputError('도도시 일정 연결 준비 중입니다.', 503);
                if (method === 'PUT') {
                    if (!await requireAdmin(req,res)) return true;
                    await withMutationLock('dodosi-route-import', async () => replyJson(res,200,await deliverySchedules.dodosiRoutes.put(await readJson(req))));
                } else {
                    const data=await deliverySchedules.dodosiRoutes.get(cleanText(url.searchParams.get('origin'),100)||'크레용(대구)');
                    const D=require('./dodosi-routes'),fresh=D.fresh(data);
                    // Public directory and schedules only. Account discount stays operator-only.
                    replyJson(res,200,{checkedAt:data?.checkedAt||'',fresh,origin:data?.origin||'',shops:data?.shops||[],routes:fresh?(data?.routes||[]).map(({from,to,available,slots,quote})=>({from,to,available,slots,price:quote?.total??null})):[]});
                }
                return true;
            }

            if (segments.length === 2 && segments[0] === 'shipping-rates' && segments[1] === 'automation' && ['GET','PUT'].includes(method)) {
                if (!await requireAdmin(req, res)) return true;
                if (!deliverySchedules) throw buyerInputError('배송정보 자동 갱신이 준비되지 않았습니다.', 503);
                const value = method === 'PUT' ? await deliverySchedules.configure(await readJson(req)) : await deliverySchedules.status();
                replyJson(res, 200, value); return true;
            }

            if (segments.length === 1 && segments[0] === 'shipping-rates' && ['GET','PUT'].includes(method)) {
                if (method==='PUT' && !await requireAdmin(req,res)) return true;
                const body=method==='PUT'?await readJson(req):Object.fromEntries(url.searchParams);
                const company=cleanText(body.company),key=Object.hasOwn(SHIPPING_RATE_CONFIG_KEYS,company)?SHIPPING_RATE_CONFIG_KEYS[company]:null;
                if(!key)throw buyerInputError('지원하지 않는 배송사입니다.');
                let payload;
                if(method==='PUT'){
                    const source=body.payload||{},cleanRate=row=>{
                        const shop=cleanText(row.shop,160),cost=Number(row.cost??row.price);
                        if(!shop||!Number.isSafeInteger(cost)||cost<0||cost>1000000)throw buyerInputError('거점명과 기본요금을 확인해 주세요.');
                        return {shop,cost,day:cleanText(row.day||row.arrival_day,80)};
                    };
                    payload={updated:new Date().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}),source:'excel'};
                    if(company==='도도시')payload.items=(Array.isArray(source.items)?source.items:[]).map(row=>{const rate=cleanRate(row);return {shop:rate.shop,price:rate.cost,day:rate.day,route:cleanText(row.route,80),region:cleanText(row.region,80),sub:cleanText(row.sub,80),idx:cleanText(row.idx,30)};});
                    else payload.data=Object.fromEntries(Object.entries(source.data||{}).map(([group,rows])=>[cleanText(group,80),Array.isArray(rows)?rows.map(cleanRate):[]]));
                    const count=payload.items?.length??Object.values(payload.data||{}).reduce((n,rows)=>n+rows.length,0);
                    if(!count||count>10000)throw buyerInputError('배송표 행 수를 확인해 주세요.');
                    await repository.upsertRows([{key,value:JSON.stringify(payload)},{key:RUNTIME_CONFIG_VERSION_KEY,value:`${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`}]);
                }else{
                    const rows=await repository.getRowsByKeys([key]);
                    payload=rows[0]?.value?JSON.parse(rows[0].value):require('./public/'+({'도도시':'dodosi','파르게':'parge','랩팡':'wrapang'})[company]+'_data.json');
                }
                replyJson(res,200,{company,payload,...(method==='PUT'?{persisted:true}:{})});return true;
            }

            if (segments.length === 2 && segments[0] === 'shipping-rates' && segments[1] === 'refresh' && method === 'POST') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                const company = cleanText(body.company);
                const configKey = Object.hasOwn(SHIPPING_RATE_CONFIG_KEYS,company) ? SHIPPING_RATE_CONFIG_KEYS[company] : null;
                if (!configKey) {
                    replyJson(res, 422, { error: '지원하지 않는 배송사입니다.' });
                    return true;
                }
                if (deliverySchedules && ['도도시', '파르게'].includes(company)) {
                    replyJson(res, 200, await deliverySchedules.refreshCarrier(company)); return true;
                }
                const result = await refreshShippingRateFn(company, { force: body.force === true });
                await repository.upsertRows([
                    { key: configKey, value: JSON.stringify(result.payload) },
                    { key: RUNTIME_CONFIG_VERSION_KEY, value: `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}` }
                ]);
                replyJson(res, 200, { ...result, persisted: true });
                return true;
            }

            if (segments.length === 1 && segments[0] === 'active-channel' && method === 'GET') {
                const { catalog, channelId } = await activeChannelContext();
                replyJson(res, 200, { channelId, catalogVersion: catalog.version });
                return true;
            }

            if (segments.length === 1 && segments[0] === 'operator-context' && method === 'GET') {
                if (!await requireAdmin(req, res)) return true;
                const { channelId, channel } = await activeChannelContext();
                replyJson(res, 200, {
                    activeChannelId: channelId,
                    channel: channel ? { ...channel, links: channelLinks(channel) } : null,
                    adapter: channel?.dataAdapter || '',
                    workspace: channel && channel.dataAdapter !== 'legacy-cdcup'
                        ? await withMutationLock(`channel:${channelId}`, async () => OperationRounds.scopeWorkspace(channel,await workspace(channelId))) : null
                });
                return true;
            }

            if (segments.length === 1 && segments[0] === 'active-channel' && method === 'PUT') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                await withMutationLock('active-channel', async () => {
                const { catalog, channelId: currentChannelId, channel: currentChannel } = await activeChannelContext();
                const channelId = normalizeChannelId(body.channelId);
                if (!catalog.channels.some((channel) => channel.id === channelId && isBroadcastableChannel(channel))) {
                    replyJson(res, 422, { error: '운영 가능한 채널을 선택해 주세요.' });
                    return true;
                }
                if (channelId === currentChannelId) {
                    replyJson(res, 200, { channelId, previousChannelId: currentChannelId, unchanged: true });
                    return true;
                }
                if (normalizeChannelId(body.expectedCurrentChannelId) !== currentChannelId) {
                    replyJson(res, 409, {
                        error: '다른 화면에서 운영 채널이 이미 변경되었습니다. 새로고침 후 다시 확인해 주세요.',
                        code: 'ACTIVE_CHANNEL_CHANGED',
                        channelId: currentChannelId
                    });
                    return true;
                }
                if (normalizeChannelId(body.confirmChannelId) !== channelId) {
                    replyJson(res, 409, {
                        error: '채널 전환 확인값이 없습니다. 방송제어에서 전환 버튼을 다시 눌러 주세요.',
                        code: 'CHANNEL_SWITCH_CONFIRMATION_REQUIRED',
                        channelId: currentChannelId
                    });
                    return true;
                }
                const blocker = await channelSwitchBlocker(currentChannel);
                if (blocker) {
                    replyJson(res, 409, {
                        error: `${blocker.channelName || blocker.channelId} 경매가 진행 중이라 채널을 전환할 수 없습니다. 현재 경매를 먼저 종료해 주세요.`,
                        code: 'ACTIVE_AUCTION_LOCKED',
                        channelId: currentChannelId,
                        lock: blocker
                    });
                    return true;
                }
                replyJson(res, 200, {
                    channelId: await repository.setActiveChannel(channelId),
                    previousChannelId: currentChannelId,
                    unchanged: false
                });
                });
                return true;
            }

            if (segments.length === 1 && segments[0] === 'operation-rounds' && method === 'GET') {
                if (!await requireAdmin(req,res)) return true;
                replyJson(res,200,await OperationRounds.list(repository));return true;
            }
            if (segments.length === 1 && segments[0] === 'operator-reports' && method === 'GET') {
                if (!await requireAdmin(req,res)) return true;
                const inbox = await require('./operator-report-inbox').inbox(repository,(await loadCatalog()).channels);
                replyJson(res,200,inbox,{'Cache-Control':'no-store, private'});return true;
            }
            if (segments.length === 1 && segments[0] === 'national-rounds' && ['GET','POST'].includes(method)) {
                if (!await requireAdmin(req,res)) return true;
                replyJson(res,200,method === 'GET' ? await nationalRounds.list() : await nationalRounds.command(await readJson(req)));
                return true;
            }

            if (segments.length === 1 && segments[0] === 'channels' && method === 'GET') {
                const catalog = await loadCatalog();
                const admin = await isAdmin(req);
                const includeInactive = admin && url.searchParams.get('includeArchived') === '1';
                const channels = catalog.channels
                    .filter((channel) => !channel.id.startsWith('checkout-test-') && (includeInactive || channel.status === 'active'))
                    .map((channel) => ({ ...channel, links: channelLinks(channel) }));
                replyJson(res, 200, { ...catalog, channels });
                return true;
            }

            if (segments.length === 1 && segments[0] === 'channels' && method === 'POST') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                const catalog = await loadCatalog();
                const requested = body.channel || {};
                if (!requested.shippingDefaults) requested.shippingDefaults = {enabledCarriers:['dodosi']};
                const plan = BroadcastSeries.seriesPlan(requested, catalog.channels);
                const checked = validateChannel({
                    ...requested,
                    broadcastTheme: plan?.broadcastTheme ?? requested.broadcastTheme,
                    theme: requested.theme ?? plan?.source?.theme,
                    broadcastDefaults: { ...(requested.broadcastDefaults || {}), layoutPreset: 'standard-v1' }
                }, catalog.channels);
                if (!checked.valid) {
                    replyJson(res, 422, { error: checked.errors.join(' '), errors: checked.errors });
                    return true;
                }
                const now = new Date().toISOString();
                checked.value.createdAt = now;
                checked.value.updatedAt = now;
                const saved = await BroadcastSeries.createChannel(repository, catalog, checked.value, body.expectedVersion ?? catalog.version, plan?.source);
                touchChannel(checked.value.id);
                replyJson(res, 201, { channel: checked.value, catalogVersion: saved.version });
                return true;
            }

            if (segments.length===1 && segments[0]==='organizer-access' && method==='POST') {
                const body=await readJson(req),access=await organizerAccess.resolve(body.code);
                const channel=access?(await loadCatalog()).channels.find(c=>c.id===access.channelId):null;
                if(!channel){replyJson(res,401,{error:'주관사 전용 링크가 만료되었거나 올바르지 않습니다.'});return true;}
                let reportTarget;
                if(body.reportRef!==undefined){
                    const key=`creo_organizer_shipping_ledger::${channel.id}`,rows=await repository.getRowsByKeys([key]),data=await workspace(channel.id);
                    const ledger=JSON.parse(rows.find(r=>r.key===key)?.value||'[]');
                    reportTarget=require('./organizer-report-link').target(ledger,data,body.reportRef);
                    const scoped=await OperationRounds.scopedWorkspace(repository,channel,data,reportTarget.archiveId);
                    const report=ledger.find(r=>r.id===reportTarget.reportId);
                    if(!report.itemIds.every(id=>scoped.items.some(i=>i.id===id&&i.vendorId===reportTarget.vendorId)))throw buyerInputError('입금신고의 방송 회차를 확인해 주세요. 정산 목록에서 확인할 수 있어요.',409);
                }
                replyJson(res,200,{channel:{id:channel.id,name:channel.name},expiresAt:access.expiresAt,...(reportTarget?{reportTarget}:{})});return true;
            }

            if (segments[0] !== 'channels' || !segments[1]) {
                replyJson(res, 404, { error: 'Not found' });
                return true;
            }

            const channelId = normalizeChannelId(segments[1]);
            if (segments.length === 3 && segments[2] === 'broadcast-pulse' && method === 'GET') {
                if (!channelId || !knownChannelIds.has(channelId)) {
                    replyJson(res, 404, { error: '채널을 찾을 수 없습니다.' });
                    return true;
                }
                // These scoped counters intentionally stay memory-only. Broadcast
                // and checkout pages can poll without SQLite/Supabase read traffic.
                replyJson(res, 200, {
                    broadcastEpoch,
                    revision: channelRevision(channelId),
                    checkoutRevision: checkoutRevision(channelId)
                }, buyerCorsHeaders(req));
                return true;
            }
            const catalog = await loadCatalog();
            const channelIndex = catalog.channels.findIndex((channel) => channel.id === channelId);
            const channel = catalog.channels[channelIndex];
            if (!channel) {
                replyJson(res, 404, { error: '채널을 찾을 수 없습니다.' });
                return true;
            }

            if(segments.length===3&&segments[2]==='number-label-plans'&&['GET','POST'].includes(method)){
                if(!await requireAdmin(req,res))return true;
                if(method==='POST')replyJson(res,200,{plan:await numberLabelPlans.save(channelId,await readJson(req))});
                else {
                    const date=url.searchParams.get('date');
                    const plans=await numberLabelPlans.list(channelId,date);
                    const vendors=await vendorDirectory.list(channel.nationalRound?.parentId||channelId);
                    let participants=channel.nationalRound?.parentId?await vendorDirectory.list(channelId):vendors;
                    if(channelId==='national-cre'&&(await repository.getRecord(channelId,'setting','national-cycle-config'))?.mode==='regional-cycle-v1'){
                        const national=require('./national-broadcast');
                        participants=participants.filter(v=>national.includesRegion(date,national.regionForVendor(v)));
                    }
                    const names=rows=>rows.filter(v=>v.active!==false&&v.name).map(v=>({name:v.name}));
                    replyJson(res,200,{plans,vendors:names(vendors),roundVendors:names(participants)});
                }
                return true;
            }
            if(segments.length===3&&segments[2]==='item-editor-photos'&&['GET','POST'].includes(method)){
                if(!await requireAdmin(req,res))return true;
                const result=method==='GET'?await workspaceItemPhotos.views(channelId,url.searchParams.get('itemId')):await workspaceItemPhotos.upload(channelId,await readJson(req,600000));
                replyJson(res,200,result);return true;
            }
            if(segments.length===3&&segments[2]==='national-cycle-config'&&['GET','PUT'].includes(method)){
                if(!await requireAdmin(req,res))return true;
                if(channelId!=='national-cre')throw buyerInputError('전국크레자랑 전용 설정입니다.',404);
                if(method==='GET'){replyJson(res,200,{config:await repository.getRecord(channelId,'setting','national-cycle-config')});return true;}
                const body=await readJson(req);if(body.mode!=='regional-cycle-v1')throw buyerInputError('방송 운영 방식을 확인해 주세요.',422);
                await withMutationLock(`channel:${channelId}`,async()=>{
                    const previous=await repository.getRecord(channelId,'setting','national-cycle-config');
                    if(previous?.mode==='regional-cycle-v1'){replyJson(res,200,{config:previous,duplicate:true});return;}
                    const legacy=await repository.getRecord(channelId,'setting','broadcast-bookings');
                    if(legacy?.reservations?.some(r=>r.status==='confirmed'))throw buyerInputError('기존 예약이 있어 자동 전환할 수 없습니다. 예약을 먼저 확인해 주세요.',409);
                    const config={id:'national-cycle-config',mode:body.mode,createdAt:new Date().toISOString()};
                    await repository.upsertRecord(channelId,'setting',config);touchCheckout(channelId);replyJson(res,200,{config});
                });return true;
            }
            if (segments.length===3 && segments[2]==='broadcast-bookings' && ['GET','POST'].includes(method)) {
                if(!await requireOrganizer(req,res,channelId))return true;
                const vendors=await vendorDirectory.list(channelId);
                let result={};
                if(method==='POST') {
                    const input=await readJson(req);
                    result=await withMutationLock(`channel:${channelId}`,async()=>booking.command({channel,vendors},input,{operator:true}));touchCheckout(channelId);
                }
                replyJson(res,200,{...await booking.operatorView(channel,method==='POST'?await vendorDirectory.list(channelId):vendors),...result});return true;
            }

            if (segments.length===3 && segments[2]==='organizer-link' && ['GET','POST'].includes(method)) {
                if(!await requireAdmin(req,res))return true;
                await withMutationLock(`channel:${channelId}`,async()=>{
                    const access=method==='POST'?await organizerAccess.issue(channelId):await organizerAccess.current(channelId);
                    replyJson(res,200,{role:'organizer',channelId,url:access?new URL('/o/'+access.code,requestOrigin(req)).href:'',expiresAt:access?.expiresAt||null});
                });return true;
            }

            if (segments.length === 3 && segments[2] === 'settlement-report' && method === 'GET') {
                if (!await requireAdmin(req, res)) return true;
                // Capture one consistent financial snapshot; slow directory lookups
                // must never hold the live auction mutation lock.
                const snapshot = await withMutationLock(`channel:${channelId}`, async () => {
                    const data = await OperationRounds.scopedWorkspace(repository,channel,await workspace(channelId),url.searchParams.get('archive')||'');
                    return {...data, organizer: await organizerShippingSettlement(channelId, data.items, data.shipments, data.vendors), generatedAt: new Date().toISOString()};
                });
                const lookups = new Map();
                const items = snapshot.items.map(item => ({...item}));
                let cursor = 0;
                await Promise.all(Array.from({length: Math.min(4, items.length)}, async () => {
                    while (cursor < items.length) {
                        const item = items[cursor++];
                        if (item.status !== 'sold') continue;
                        const stored = storedWinnerPhone(item);
                        item._buyerName = buyerDisplayName(item);
                        if (stored) { item.winnerPhone = stored; item._phoneSource = 'stored'; continue; }
                        // Archive snapshots must not be rewritten with today's directory.
                        const bid = winningBid(item, true), key = bid?.bidder_key || bid?.bidderKey;
                        if (snapshot.round?.archiveId || channel.status === 'archived' || !key) { item.winnerPhone = ''; continue; }
                        if (!lookups.has(key)) lookups.set(key, resolveWinnerPhone(item, bandMembership));
                        item.winnerPhone = await lookups.get(key);
                        item._phoneSource = item.winnerPhone ? 'member' : 'missing';
                    }
                }));
                replyJson(res, 200, require('./settlement-report').buildReport({...snapshot, channel, items}));
                return true;
            }

            if (segments.length === 4 && segments[2] === 'organizer-shipping' && segments[3] === 'commission-only' && method === 'POST') {
                if (!await requireAdmin(req,res)) return true;
                const body=await readJson(req);
                await withMutationLock(`channel:${channelId}`,async()=>{
                    const data=await OperationRounds.scopedWorkspace(repository,channel,await workspace(channelId),url.searchParams.get('archive')||'');
                    const current=await organizerShippingSettlement(channelId,data.items,data.shipments,data.vendors);
                    const stored=organizerCommission.read(await repository.getRowsByKeys([organizerCommission.key(channelId)]),channelId);
                    const result=organizerCommission.prepare(channel,data,current,stored,body,bookingNow());
                    if(!result.duplicate){await repository.upsertRows([result.row]);touchCheckout(channelId);}
                    replyJson(res,200,{duplicate:result.duplicate},{'Cache-Control':'no-store, private'});
                });
                return true;
            }
            if (segments.length === 4 && segments[2] === 'organizer-shipping' && segments[3] === 'waiver' && method === 'POST') {
                if (!await requireAdmin(req,res)) return true;
                const body = await readJson(req);
                await withMutationLock(`channel:${channelId}`, async () => {
                    const data = await OperationRounds.scopedWorkspace(repository,channel,await workspace(channelId),url.searchParams.get('archive')||'');
                    const key = `creo_organizer_shipping_ledger::${channelId}`;
                    const stored = await repository.getRowsByKeys([key]);
                    const ledger = JSON.parse(stored.find(r=>r.key===key)?.value || '[]');
                    const current = await organizerShippingSettlement(channelId,data.items,data.shipments,data.vendors,ledger);
                    const result = organizerWaiver.apply(channel,data,current,ledger,body,bookingNow());
                    if (!result.duplicate) {
                        await repository.upsertRows([{key,value:JSON.stringify(result.ledger)}]);
                        touchCheckout(channelId);
                    }
                    replyJson(res,200,{duplicate:result.duplicate});
                });
                return true;
            }
            if (segments.length === 4 && segments[2] === 'organizer-shipping' && segments[3] === 'assign-round' && method === 'POST') {
                if(!await requireOrganizer(req,res,channelId))return true;
                const body=await readJson(req);
                if(typeof body.targetArchiveId!=='string')throw buyerInputError('연결할 회차를 선택해 주세요.',422);
                await withMutationLock(`channel:${channelId}`,async()=>{
                    const data=await OperationRounds.scopedWorkspace(repository,channel,await workspace(channelId),body.targetArchiveId);
                    const key=`creo_organizer_shipping_ledger::${channelId}`,rows=await repository.getRowsByKeys([key]);
                    const ledger=JSON.parse(rows.find(r=>r.key===key)?.value||'[]');
                    const result=require('./organizer-receipt-scope').assign(ledger,body,data);
                    if(!result.duplicate){await repository.upsertRows([{key,value:JSON.stringify(result.ledger)}]);touchCheckout(channelId);}
                    replyJson(res,200,{duplicate:result.duplicate});
                });return true;
            }

            if (segments.length === 4 && segments[2] === 'organizer-shipping' && ['deposit','cancel'].includes(segments[3]) && method === 'POST') {
                if (!await requireOrganizer(req,res,channelId)) return true;
                const body = await readJson(req);
                await withMutationLock(`channel:${channelId}`, async () => {
                    // Settlement remains available after the auction ends; no auction/payment rows are mutated.
                    const key = `creo_organizer_shipping_ledger::${channelId}`;
                    const data = await OperationRounds.scopedWorkspace(repository,channel,await workspace(channelId),url.searchParams.get('archive')||'');
                    const current = await organizerShippingSettlement(channelId,data.items,data.shipments,data.vendors);
                    const vendor = current.vendors.find(v=>v.vendorId===body.vendorId);
                    if (!vendor) throw buyerInputError('업체를 찾을 수 없습니다.',404);
                    if (vendor.waivedAt) throw buyerInputError('면제 마감된 회차입니다. 입금 기록을 변경하려면 먼저 면제를 취소해 주세요.',409);
                    if(segments[3]==='deposit'&&vendor.unassignedReceiptCount)throw buyerInputError('이 업체의 기존 입금 회차를 먼저 연결해 주세요. 화면 위쪽 ‘기존 입금 회차 확인’에서 처리할 수 있어요.',409);
                    const rows = await repository.getRowsByKeys([key]);
                    const ledger = JSON.parse(rows.find(r=>r.key===key)?.value || '[]');
                    const receipts = require('./organizer-receipts');
                    const selectedIds=new Set(vendor.history.map(r=>r.id));
                    if(segments[3]==='deposit'&&body.requestId&&ledger.some(r=>r.depositRequestId===body.requestId&&!selectedIds.has(r.id)))throw buyerInputError('다른 회차에서 사용한 요청입니다.',409);
                    const result = segments[3] === 'deposit'
                        ? receipts.deposit(vendor.history,vendor,body,current.bank)
                        : receipts.cancel(vendor.history,body);
                    if (!result.duplicate) {
                        const updated=result.ledger.map(r=>r.itemIds?.length?r:{...r,itemIds:data.items.filter(i=>i.vendorId===body.vendorId).map(i=>i.id)});
                        await repository.upsertRows([{key,value:JSON.stringify([...ledger.filter(r=>!selectedIds.has(r.id)),...updated])}]);
                        touchCheckout(channelId);
                    }
                    replyJson(res,200,{duplicate:result.duplicate});
                });
                return true;
            }

            if (segments.length === 4 && segments[2] === 'organizer-shipping' && segments[3] === 'review' && method === 'POST') {
                if (!await requireOrganizer(req,res,channelId)) return true;
                const body = await readJson(req);
                await withMutationLock(`channel:${channelId}`, async () => {
                    const key = `creo_organizer_shipping_ledger::${channelId}`;
                    const rows = await repository.getRowsByKeys([key]);
                    const ledger = JSON.parse(rows.find(r=>r.key===key)?.value || '[]');
                    const data=await OperationRounds.scopedWorkspace(repository,channel,await workspace(channelId),url.searchParams.get('archive')||'');
                    const current=await organizerShippingSettlement(channelId,data.items,data.shipments,data.vendors);
                    const own=current.vendors.find(v=>v.vendorId===body.vendorId);
                    if(!own?.history.some(r=>r.id===body.reportId))throw buyerInputError('선택한 회차의 입금 내역이 아닙니다. 기존 입금은 회차를 먼저 연결해 주세요.',409);
                    const record = ledger.find(r=>r.id===body.reportId && r.vendorId===body.vendorId);
                    if (!record) throw buyerInputError('입금 내역을 찾을 수 없습니다.',404);
                    if (!['confirmed','rejected'].includes(body.action)) throw buyerInputError('처리 상태를 확인해 주세요.');
                    if (Number(body.expectedAmount)!==record.amount) throw buyerInputError('입금 금액을 다시 확인해 주세요.',409);
                    if (record.status !== 'pending') {
                        if (record.status !== body.action) throw buyerInputError('이미 처리된 내역입니다.',409);
                        replyJson(res,200,{duplicate:true}); return;
                    }
                    record.status=body.action; record.reviewedAt=new Date().toISOString();
                    await repository.upsertRows([{key,value:JSON.stringify(ledger)}]);
                    touchCheckout(channelId);
                    replyJson(res,200,{duplicate:false});
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'work-summary' && method === 'GET') {
                if (!await requireAdmin(req,res)) return true;
                // The navigation badge needs financial records, not broadcast
                // assets or state. Keep the same vendor hydration and round filter.
                const [vendors,items,shipments]=await Promise.all([vendorDirectory.list(channelId,{verifiedDirectory:url.searchParams.get('overview')==='1'}),repository.listRecords(channelId,'item'),repository.listRecords(channelId,'shipment')]);
                const data=await OperationRounds.scopedWorkspace(repository,channel,{vendors,items,shipments},url.searchParams.get('archive')||'');
                const [settlement,changes,requests]=await Promise.all([organizerShippingSettlement(channelId,data.items,data.shipments,data.vendors),repository.listRecords(channelId,'checkoutchange'),repository.listRecords(channelId,'carrierrequest')]);
                const result={channelId,archiveId:data.round.archiveId||'',counts:require('./operator-work-summary').summarize(data,settlement,changes,requests)};
                if(url.searchParams.get('overview')==='1'){
                    const desk = require('./operator-round-desk').project({channel,data,settlement,winnerPhone:storedWinnerPhone,winnerName:buyerDisplayName});
                    if(desk.phase==='preparing' && channel.dataAdapter==='platform'){
                        try {
                            const intakeVendors = channel.nationalRound?.parentId === 'national-cre'
                                ? await vendorDirectory.list('national-cre',{verifiedDirectory:true}) : vendors;
                            const ids = new Set(data.items.flatMap(i=>[i.id,i.attributes?.vendor_entry?.entryId,i.attributes?.roundSource?.itemId]).filter(Boolean));
                            desk.intake = await vendorEntries.reviewCounts(channel,intakeVendors,desk.date,ids);
                        } catch { desk.intakeUnavailable = true; }
                    }
                    result.desk=desk;
                }
                replyJson(res,200,result,{'Cache-Control':'no-store, private'});return true;
            }
            if (segments.length === 3 && segments[2] === 'organizer-shipping' && ['GET','PUT'].includes(method)) {
                if (!await requireOrganizer(req,res,channelId)) return true;
                await withMutationLock(`channel:${channelId}`, async () => {
                    const data = await OperationRounds.scopedWorkspace(repository,channel,await workspace(channelId),url.searchParams.get('archive')||'');
                    const current = await organizerShippingSettlement(channelId,data.items,data.shipments,data.vendors);
                    if(current.unassignedReceiptCount){
                        const key=`creo_organizer_shipping_ledger::${channelId}`,rows=await repository.getRowsByKeys([key]);
                        current.unassignedReceipts=require('./organizer-receipt-scope').reviewRows(JSON.parse(rows.find(r=>r.key===key)?.value||'[]'),channel,await workspace(channelId),await repository.listRecords(channelId,'archive'));
                    }
                    current.carriers = require('./shipping-settlement').summarizeCarriers(data.items,data.shipments,data.vendors);
                    current.auctionItems = require('./shipping-settlement').organizerAuctionItems(data.items.map(item=>({...item,winnerPhone:storedWinnerPhone(item)})),data.shipments,data.vendors,buyerDisplayName);
                    if (deliverySchedules && (deliverySchedules.isEnabled ? deliverySchedules.isEnabled(channel) : channel.shippingDefaults?.deliverySchedule?.enabled)) {
                        const rateMap = Object.fromEntries(await Promise.all(['parge', 'dodosi'].map(async id => [id, await pargeRates(id,channel)])));
                        current.auctionItems = await Promise.all(current.auctionItems.map(async row => {
                            if (row.method !== 'delivery' || ['cancelled', 'refunded'].includes(row.paymentStatus)) return row;
                            const item = data.items.find(i => i.id === row.id);
                            const phone = storedWinnerPhone(item);
                            const shipment = Checkout.newestShipment(data.shipments.filter(s => s.itemId === row.id && (!phone || !s.recipientPhone || normalizePhone(s.recipientPhone) === normalizePhone(phone))));
                            const carrier = shipment?.destinationType || ({'파르게':'parge','도도시':'dodosi'})[shipment?.carrier];
                            const selection = shipmentSelection(shipment, channel, rateMap[carrier] || []);
                            const combinedShipping=await pargeDelay.bundle({channel,anchorPhone:normalizePhone(phone),bundleItems:[item]});
                            return { ...row, combinedShipping, shippingNote:[row.shippingNote,combinedShipping?.label,combinedShipping?.review?'수령인·거점 확인 필요':''].filter(Boolean).join(' · '),deliverySchedule: await deliverySchedules.estimate(channel, selection, shipment?.destinationRegisteredAt || shipment?.buyerSubmittedAt) };
                        }));
                    }
                    const missing = require('./shipping-settlement').summarizeMissingDestinations(data.items,data.shipments,data.vendors,channel);
                    const feeDetails = require('./shipping-settlement').shippingFeeDetails(data.items,data.shipments,data.vendors,channel);
                    const carrierFeeDetails = require('./shipping-settlement').shippingFeeDetails(data.items,data.shipments,data.vendors);
                    current.vendors = current.vendors.map(v=>({...v,vendorBankHolder:cleanText(data.vendors.find(row=>row.id===v.vendorId)?.bankHolder,60),missingDestinationItems:missing.find(row=>row.vendorId===v.vendorId)?.missingDestinationItems||[],shippingFeeItems:v.commissionOnly?[]:feeDetails.find(row=>row.vendorId===v.vendorId)?.shippingFeeItems||[],carrierShippingFeeItems:carrierFeeDetails.find(row=>row.vendorId===v.vendorId)?.shippingFeeItems||[]}));
                    if (method === 'PUT') {
                        const body = await readJson(req);
                        if (String(body.expectedUpdatedAt || '') !== String(current.bank.updatedAt || '')) throw buyerInputError('계좌가 변경되었습니다. 새로고침 후 다시 저장해 주세요.',409);
                        const bank = {bankName:cleanText(body.bankName,40),bankAccount:cleanText(body.bankAccount,80),bankHolder:cleanText(body.bankHolder,60)};
                        bank.notificationPhone = normalizePhone(body.notificationPhone ?? current.bank.notificationPhone);
                        if (body.notificationPhone && !bank.notificationPhone) throw buyerInputError('문자 받을 휴대폰 번호를 확인해 주세요.');
                        if (!bank.bankName || !bank.bankHolder || !/^[0-9 -]{5,80}$/.test(bank.bankAccount)) throw buyerInputError('은행·계좌번호·예금주를 확인해 주세요.');
                        bank.updatedAt = new Date().toISOString();
                        await repository.upsertRows([{key:`creo_organizer_shipping_bank::${channelId}`,value:JSON.stringify(bank)}]);
                        current.bank = bank;
                        touchCheckout(channelId);
                    }
                    if (method === 'GET' && !req.headers['x-creo-organizer'] && organizerWaiver.eligible(channel,data,bookingNow()) && await isAdmin(req)) {
                        const key=`creo_organizer_shipping_ledger::${channelId}`;
                        const rows=await repository.getRowsByKeys([key]);
                        const ledger=JSON.parse(rows.find(r=>r.key===key)?.value || '[]');
                        current.waiverAction=organizerWaiver.plan(channel,data,current,ledger,bookingNow())?.preview;
                    }
                    if (method === 'GET' && url.searchParams.has('report')) {
                        current.reportTarget = require('./operator-report-inbox').findTarget(current.vendors,url.searchParams.get('report'),url.searchParams.get('vendor'));
                    }
                    replyJson(res,200,{channel:{id:channel.id,name:channel.name},bookingEnabled:Booking.enabled(channel),...current,scope:'round',round:data.round});
                });
                return true;
            }

            if (segments.length === 2 && method === 'GET') {
                replyJson(res, 200, { channel: { ...channel, links: channelLinks(channel) } });
                return true;
            }

            if (segments.length === 2 && method === 'PUT') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                const checked = validateChannel({ ...channel, ...body.channel, id: channelId }, catalog.channels, channelId);
                if (!checked.valid) {
                    replyJson(res, 422, { error: checked.errors.join(' '), errors: checked.errors });
                    return true;
                }
                checked.value.createdAt = channel.createdAt;
                checked.value.updatedAt = new Date().toISOString();
                const saveChannel = async () => {
                    const next = catalog.channels.slice();
                    next[channelIndex] = checked.value;
                    const saved = await repository.saveCatalog(next, body.expectedVersion ?? catalog.version);
                    touchChannel(channelId);
                    return saved;
                };
                const activeId = await repository.getActiveChannel();
                if (activeId === channelId && !isBroadcastableChannel(checked.value)) {
                    const result = await withMutationLock(`channel:${channelId}`, async () => {
                        const blocker = await channelSwitchBlocker(channel);
                        if (blocker) return { blocker };
                        return { saved: await saveChannel() };
                    });
                    if (result.blocker) {
                        replyJson(res, 409, {
                            error: '진행 중인 경매가 있어 채널을 보관하거나 방송 기능을 끌 수 없습니다. 먼저 경매를 종료해 주세요.',
                            code: 'CHANNEL_LIVE',
                            itemId: result.blocker.itemId || ''
                        });
                        return true;
                    }
                    replyJson(res, 200, { channel: checked.value, catalogVersion: result.saved.version });
                    return true;
                }
                const saved = await saveChannel();
                replyJson(res, 200, { channel: checked.value, catalogVersion: saved.version });
                return true;
            }

            if (segments.length === 2 && method === 'DELETE') {
                if (!await requireAdmin(req, res)) return true;
                if (DEFAULT_CHANNELS.some((entry) => entry.id === channelId) || channel.dataAdapter === 'legacy-cdcup') {
                    replyJson(res, 409, { error: '기본 운영 채널은 삭제할 수 없습니다. 보관 상태로 변경해 주세요.' });
                    return true;
                }
                if (await repository.getActiveChannel() === channelId) {
                    replyJson(res, 409, { error: '현재 방송 중인 채널은 삭제할 수 없습니다. 다른 채널로 전환해 주세요.' });
                    return true;
                }
                const data = await workspace(channelId);
                const archives = await repository.listRecords(channelId, 'archive');
                if (data.vendors.length || data.items.length || data.shipments.length || data.assets.length || archives.length) {
                    replyJson(res, 409, { error: '업체·개체·배송·회차 기록·브랜드 자산을 먼저 삭제해 주세요.' });
                    return true;
                }
                if (data.broadcast?.id === 'state') await repository.deleteRecord(channelId, 'broadcast', 'state');
                if (await repository.getRecord(channelId, 'setting', BROADCAST_CONFIG_ID)) {
                    await repository.deleteRecord(channelId, 'setting', BROADCAST_CONFIG_ID);
                }
                if (await repository.getRecord(channelId, 'setting', PINBALL_SESSION_ID)) {
                    await repository.deleteRecord(channelId, 'setting', PINBALL_SESSION_ID);
                }
                const saved = await repository.saveCatalog(
                    catalog.channels.filter((entry) => entry.id !== channelId),
                    url.searchParams.has('expectedVersion') ? url.searchParams.get('expectedVersion') : catalog.version
                );
                channelRevisions.delete(channelId);
                knownChannelIds.delete(channelId);
                replyJson(res, 200, { deleted: true, catalogVersion: saved.version });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'workspace' && method === 'GET') {
                if (!await requireAdmin(req, res)) return true;
                const data = await workspace(channelId);
                const scoped=url.searchParams.has('scope')||url.searchParams.has('archive');
                replyJson(res, 200, { channel, ...(scoped ? await OperationRounds.scopedWorkspace(repository,channel,data,url.searchParams.get('archive')||'') : url.searchParams.get('includeArchived') === '1' ? data : {...AuctionRounds.currentWorkspace(data),items:OperationRounds.scopeWorkspace(channel,data).items,shipments:OperationRounds.scopeWorkspace(channel,data).shipments}) });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'shipping-suggestions' && method === 'GET') {
                if (!await requireAdmin(req,res)) return true;
                const data=await workspace(channelId);
                replyJson(res,200,{channelId,suggestions:await shippingSuggestions(channel,catalog,data)});
                return true;
            }

            if (segments.length === 3 && segments[2] === 'notification-test' && method === 'POST') {
                if (!await requireAdmin(req, res)) return true;
                if (channel.status !== 'draft' || !notificationService?.provider?.testMode) {
                    replyJson(res, 409, { error: '테스트 모드의 초안 채널에서만 가능합니다.' });
                    return true;
                }
                const body = await readJson(req);
                const result = await notificationService.sendOneTest(channelId, cleanText(body.notificationId, 64), body.confirmedPhone);
                replyJson(res, 200, result);
                return true;
            }

            if (segments.length === 3 && ['parge-delay-notice','parge-pickup-correction'].includes(segments[2]) && ['GET','POST'].includes(method)) {
                if(!await requireAdmin(req,res))return true;
                if(channelId!=='national-cre-20261116')throw buyerInputError('11월 16일 파르게 전용 안내입니다.',422);
                if(method==='GET'){
                    const plan=await (segments[2]==='parge-pickup-correction'?pargeDelay.correctionPreview():pargeDelay.preview());
                    replyJson(res,200,{...plan,entries:plan.entries.map(({name,phone,itemIds,message})=>({name,phoneLast4:phone.slice(-4),itemCount:itemIds.length,message}))});
                }else{
                    const body=await readJson(req);if(body.confirmed!==true)throw buyerInputError('발송 내용을 확인해 주세요.',422);
                    replyJson(res,200,await withMutationLock('channel:'+channelId,()=>segments[2]==='parge-pickup-correction'?pargeDelay.correctionEnqueue():pargeDelay.enqueue()));
                }return true;
            }
            if (segments.length === 3 && segments[2] === 'closing-tools' && ['GET','POST'].includes(method)) {
                if(!await requireAdmin(req,res))return true;
                if(method==='GET')replyJson(res,200,await closingOperations.list(channelId,url.searchParams.get('archive')||''));
                else {
                    const body=await readJson(req);
                    const result=await withMutationLock(`channel:${channelId}`,()=>body.mode==='preview'?closingOperations.preview(channelId,body,req):body.mode==='execute'?closingOperations.execute(channelId,body,req):Promise.reject(buyerInputError('처리 방식을 다시 선택해 주세요.',422)));
                    replyJson(res,200,result);
                }
                return true;
            }
            if (segments.length === 3 && segments[2] === 'buyer-contacts' && ['GET','POST'].includes(method)) {
                if (!await requireAdmin(req,res)) return true;
                if (channel.dataAdapter!=='platform') throw buyerInputError('이 채널에서는 사용할 수 없어요.',409);
                if(method==='GET')replyJson(res,200,await buyerContacts.list(channelId));
                else {
                    if(channel.status!=='active')throw buyerInputError('보관된 경매는 조회만 가능합니다.',409);
                    const body=await readJson(req);
                    const result=await withMutationLock(`channel:${channelId}`,()=>buyerContacts.command(channelId,body,req));
                    replyJson(res,200,result);
                }
                return true;
            }

            if (segments.length === 3 && segments[2] === 'notifications' && method === 'GET') {
                if (!await requireAdmin(req, res)) return true;
                const limit = Math.max(1, Math.min(500, Number(url.searchParams.get('limit')) || 120));
                const loadedRecords = notificationService && typeof notificationService.list === 'function'
                    ? await notificationService.list(channelId, limit)
                    : [];
                let records = Array.isArray(loadedRecords) ? loadedRecords : [];
                if(url.searchParams.has('scope')||url.searchParams.has('archive')){
                    const full=await workspace(channelId),scoped=await OperationRounds.scopedWorkspace(repository,channel,full,url.searchParams.get('archive')||''),ids=new Set(scoped.items.map(i=>i.id));
                    if(scoped.items.length!==full.items.length)records=records.filter(r=>r.itemIds?.length?r.itemIds.every(id=>ids.has(id)):scoped.items.some(i=>String(r.eventKey||'').startsWith('sale:'+i.id+':')||String(r.eventKey||'').startsWith('sale-v2:'+i.id+':')||String(r.eventKey||'').startsWith('retry:'+i.id+':')));
                }
                const counts = {
                    total: records.length,
                    skipped: 0,
                    queued: 0,
                    configuration_pending: 0,
                    sending: 0,
                    delivery_unknown: 0,
                    sent: 0,
                    failed: 0,
                    expired: 0
                };
                const notifications = records.map((record) => {
                    const status = Object.prototype.hasOwnProperty.call(counts, record.status) ? record.status : 'failed';
                    counts[status] += 1;
                    const digits = String(record.recipientPhone || '').replace(/[^0-9]/g, '');
                    return {
                        id: cleanText(record.id, 64),
                        templateKey: cleanText(record.templateKey, 80),
                        transport: record.transport === 'alimtalk' ? 'alimtalk' : 'sms',
                        recipientRole: ['vendor','operator'].includes(record.recipientRole) ? record.recipientRole : 'buyer',
                        recipientPhoneLast4: digits.slice(-4) || (/^\d{4}$/.test(record.recipientPhoneLast4) ? record.recipientPhoneLast4 : ''),
                        status,
                        attempts: Math.max(0, Number(record.attempts) || 0),
                        lastError: record.status==='sent' ? '' : cleanText(record.lastError, 300),
                        createdAt: cleanText(record.createdAt, 80),
                        updatedAt: cleanText(record.updatedAt, 80),
                        sentAt: cleanText(record.sentAt, 80)
                    };
                });
                const delivery = notificationService && typeof notificationService.health === 'function'
                    ? notificationService.health()
                    : { provider: 'disabled', configured: false, smsConfigured: false };
                replyJson(res, 200, { channelId, delivery, counts, notifications });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'audience' && method === 'GET') {
                const data = await workspace(channelId);
                const audience = audienceCompetitionEnabled(channel)
                    ? await audienceRevealPayload(channelId, data.broadcast)
                    : { sessionId: '', lockedAt: '', sequence: 0, events: [], revealedBidderKeys: [] };
                if (audienceCompetitionEnabled(channel)) {
                    audience.roulette = await crewartRoulettePayload(channelId, data.broadcast);
                }
                replyJson(res, 200, {
                    revision: channelRevision(channelId),
                    audience
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'audience-assignment' && method === 'POST') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                await withMutationLock(`channel:${channelId}`, async () => {
                    const activeId = await repository.getActiveChannel();
                    if (activeId !== channelId) {
                        replyJson(res, 409, {
                            error: '현재 운영 채널이 변경되었습니다. 입찰을 다시 확인해 주세요.',
                            code: 'ACTIVE_CHANNEL_CHANGED',
                            channelId: activeId || ''
                        });
                        return;
                    }
                    const data = await workspace(channelId);
                    const itemId = cleanText(body.itemId || data.broadcast?.activeItemId, 64);
                    const item = data.items.find((entry) => entry.id === itemId);
                    if (!item || (item.status !== 'live' && data.broadcast?.activeItemId !== itemId)) {
                        replyJson(res, 409, { error: '현재 진행 중인 개체의 입찰이 아닙니다.', code: 'ITEM_NOT_LIVE' });
                        return;
                    }
                    if (data.broadcast?.audienceSessionStatus === 'closed') {
                        replyJson(res, 409, { error: '종료된 방송 회차입니다. 새 방송을 시작한 뒤 입찰해 주세요.', code: 'AUDIENCE_SESSION_CLOSED' });
                        return;
                    }
                    const result = await resolveAudienceBidder(channelId, channel, data.broadcast, {
                        ...body,
                        itemId,
                        houseWeights: crewartAssignmentWeights(data.items)
                    });
                    const assignment = result.assignment;
                    if (!assignment?.houseKey) {
                        replyJson(res, 503, { error: '기숙사 배정을 확정하지 못했습니다.', code: 'ASSIGNMENT_UNAVAILABLE' });
                        return;
                    }
                    touchChannel(channelId);
                    const requestSequence = Math.max(0, Number.parseInt(body.bid_sequence || body.bidSequence, 10) || 0);
                    const assignmentSequence = Math.max(0, Number.parseInt(assignment.assignmentSequence, 10) || 0);
                    replyJson(res, 200, {
                        channelId,
                        itemId,
                        sessionId: result.session?.sessionId || '',
                        houseKey: cleanText(assignment.houseKey, 8).toUpperCase(),
                        source: assignment.source === 'survey' ? 'survey' : 'random',
                        isNewRandom: assignment.source !== 'survey'
                            && (Boolean(result.reveal) || (requestSequence > 0 && requestSequence === assignmentSequence)),
                        revealSequence: Math.max(0, Number.parseInt(result.reveal?.sequence, 10) || 0)
                    });
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'audience-assignment-audit' && method === 'GET') {
                if (!await requireAdmin(req, res)) return true;
                const data = await workspace(channelId);
                const session = activeAudienceSession(data.broadcast);
                if (!audienceCompetitionEnabled(channel) || !session) {
                    replyJson(res, 409, { error: '진행 중인 크레와트 방송 회차가 없습니다.', code: 'AUDIENCE_SESSION_CLOSED' });
                    return true;
                }
                if (typeof crewartHouseService?.getSurveyAssignment !== 'function') {
                    replyJson(res, 503, { error: '설문 배정 대조 기능을 사용할 수 없습니다.', code: 'ASSIGNMENT_AUDIT_UNAVAILABLE' });
                    return true;
                }
                const bidders = new Map();
                for (const item of data.items) {
                    for (const bid of rawItemBidLog(item)) {
                        const bidderKey = cleanText(bid?.bidder_key || bid?.bidderKey, 120);
                        const phone = phoneFromBid(bid);
                        const name = cleanText(bid?.name || bid?.bidder || bid?.winner, 120);
                        const identity = bidderKey || phone || name.toLowerCase();
                        if (identity) bidders.set(identity, { bid, bidderKey, phone, name });
                    }
                }
                const rows = [];
                for (const entry of bidders.values()) {
                    const memberKey = await bidderMemberKey(entry.bid, bandMembership);
                    const survey = await crewartHouseService.getSurveyAssignment({
                        channelId,
                        sessionId: session.sessionId,
                        memberKey,
                        phone: entry.phone,
                        winnerName: entry.name,
                        winnerAlias: entry.bidderKey || entry.name
                    });
                    const currentHouseKey = cleanText(entry.bid?.crewart_house_key || entry.bid?.crewartHouseKey, 8).toUpperCase();
                    const surveyHouseKey = cleanText(survey?.houseKey, 8).toUpperCase();
                    rows.push({
                        bidderKey: entry.bidderKey,
                        name: publicBidderName(entry.name),
                        currentHouseKey: ['R', 'G', 'B', 'Y'].includes(currentHouseKey) ? currentHouseKey : '',
                        currentSource: cleanText(entry.bid?.crewart_house_source || entry.bid?.crewartHouseSource, 16),
                        surveyHouseKey: ['R', 'G', 'B', 'Y'].includes(surveyHouseKey) ? surveyHouseKey : '',
                        matchedByMember: Boolean(memberKey && surveyHouseKey)
                    });
                }
                replyJson(res, 200, { channelId, sessionId: session.sessionId, rows });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'audience-assignment-override' && method === 'POST') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                await withMutationLock(`channel:${channelId}`, async () => {
                    const activeId = await repository.getActiveChannel();
                    if (activeId !== channelId) {
                        replyJson(res, 409, { error: '현재 운영 채널이 변경되었습니다.', code: 'ACTIVE_CHANNEL_CHANGED' });
                        return;
                    }
                    const data = await workspace(channelId);
                    const session = activeAudienceSession(data.broadcast);
                    if (!audienceCompetitionEnabled(channel) || !session) {
                        replyJson(res, 409, { error: '진행 중인 크레와트 방송 회차가 없습니다.', code: 'AUDIENCE_SESSION_CLOSED' });
                        return;
                    }
                    if (typeof crewartHouseService?.overrideSessionAssignment !== 'function') {
                        replyJson(res, 503, { error: '기숙사 교정 기능을 사용할 수 없습니다.', code: 'ASSIGNMENT_OVERRIDE_UNAVAILABLE' });
                        return;
                    }
                    const requestedHouseKey = cleanText(body.houseKey, 8).toUpperCase();
                    if (!['R', 'G', 'B', 'Y'].includes(requestedHouseKey)) {
                        replyJson(res, 422, { error: '기숙사 색상을 확인해 주세요.', code: 'INVALID_HOUSE' });
                        return;
                    }
                    const requestedBidderKey = cleanText(body.bidder_key || body.bidderKey, 120);
                    const requestedPhone = normalizePhone(body.phone);
                    let matchedBid = null;
                    let matchedItem = null;
                    for (const item of data.items) {
                        const bid = rawItemBidLog(item).find((entry) => {
                            const bidderKey = cleanText(entry?.bidder_key || entry?.bidderKey, 120);
                            const phone = phoneFromBid(entry);
                            return (requestedBidderKey && bidderKey === requestedBidderKey)
                                || (requestedPhone && phone === requestedPhone);
                        });
                        if (bid) { matchedBid = bid; matchedItem = item; break; }
                    }
                    if (!matchedBid) {
                        replyJson(res, 404, { error: '해당 입찰자를 찾지 못했습니다.', code: 'BIDDER_NOT_FOUND' });
                        return;
                    }
                    const phone = phoneFromBid(matchedBid);
                    const memberKey = phone ? '' : await bidderMemberKey(matchedBid, bandMembership);
                    const assignment = await crewartHouseService.overrideSessionAssignment({
                        channelId,
                        itemId: matchedItem?.id || '',
                        memberKey,
                        phone,
                        winnerName: matchedBid.name || matchedBid.bidder || matchedBid.winner || '',
                        winnerAlias: matchedBid.bidder_key || matchedBid.bidderKey || matchedBid.name || '',
                        assignmentSequence: Math.max(0, Number.parseInt(
                            matchedBid.crewart_assignment_sequence || matchedBid.bid_sequence || matchedBid.bidSequence,
                            10
                        ) || 0)
                    }, session, requestedHouseKey);

                    const canonicalBidderKey = cleanText(matchedBid.bidder_key || matchedBid.bidderKey, 120);
                    let updatedItems = 0;
                    for (const item of data.items) {
                        const bids = rawItemBidLog(item);
                        let changed = false;
                        const nextBids = bids.map((bid) => {
                            const sameBidder = Boolean(
                                canonicalBidderKey
                                && cleanText(bid?.bidder_key || bid?.bidderKey, 120) === canonicalBidderKey
                            ) || Boolean(phone && phoneFromBid(bid) === phone);
                            if (!sameBidder) return bid;
                            if (
                                cleanText(bid?.crewart_house_key || bid?.crewartHouseKey, 8).toUpperCase() === requestedHouseKey
                                && cleanText(bid?.crewart_house_source || bid?.crewartHouseSource, 16) === 'survey'
                            ) return bid;
                            changed = true;
                            return { ...bid, crewart_house_key: requestedHouseKey, crewart_house_source: 'survey' };
                        });
                        if (!changed) continue;
                        const attributes = {
                            ...(item.attributes || {}),
                            bid_log: JSON.stringify(nextBids)
                        };
                        const winner = winningBid({ ...item, attributes });
                        const winnerMatches = canonicalBidderKey
                            ? cleanText(winner?.bidder_key || winner?.bidderKey, 120) === canonicalBidderKey
                            : (phone && phoneFromBid(winner || {}) === phone);
                        if (item.status === 'sold' && winnerMatches) {
                            attributes.crewart_house_key = requestedHouseKey;
                            attributes.crewart_house_source = 'survey';
                        }
                        await repository.upsertRecord(channelId, 'item', { ...item, attributes });
                        updatedItems += 1;
                    }

                    const revealState = await repository.getRecord(channelId, 'setting', AUDIENCE_REVEALS_ID);
                    const safeBidderKey = publicBidderKey(canonicalBidderKey || matchedBid.name);
                    if (revealState?.sessionId === session.sessionId && safeBidderKey) {
                        let revealChanged = false;
                        const events = (Array.isArray(revealState.events) ? revealState.events : []).map((event) => (
                            event?.bidderKey === safeBidderKey && event?.houseKey !== requestedHouseKey
                                ? (revealChanged = true, { ...event, houseKey: requestedHouseKey })
                                : event
                        ));
                        if (revealChanged) {
                            await repository.upsertRecord(channelId, 'setting', {
                                ...revealState,
                                id: AUDIENCE_REVEALS_ID,
                                events,
                                updatedAt: new Date().toISOString()
                            });
                        }
                    }
                    touchChannel(channelId);
                    replyJson(res, 200, {
                        corrected: true,
                        duplicate: assignment?.duplicate === true,
                        houseKey: requestedHouseKey,
                        updatedItems
                    });
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'audience-roulette' && method === 'POST') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                await withMutationLock(`channel:${channelId}`, async () => {
                    const activeId = await repository.getActiveChannel();
                    if (activeId !== channelId) {
                        replyJson(res, 409, { error: '현재 운영 채널이 변경되었습니다.', code: 'ACTIVE_CHANNEL_CHANGED' });
                        return;
                    }
                    const data = await workspace(channelId);
                    if (!audienceCompetitionEnabled(channel)) {
                        replyJson(res, 409, { error: '크레와트 기숙사 경매에서만 사용할 수 있습니다.', code: 'ROULETTE_DISABLED' });
                        return;
                    }
                    const session = activeAudienceSession(data.broadcast);
                    if (!session) {
                        replyJson(res, 409, { error: '진행 중인 크레와트 방송 회차가 없습니다.', code: 'AUDIENCE_SESSION_CLOSED' });
                        return;
                    }
                    const itemId = cleanText(body.itemId || data.broadcast?.activeItemId, 64);
                    const item = data.items.find((entry) => entry.id === itemId) || null;
                    if (
                        !item
                        || item.status !== 'sold'
                        || data.broadcast?.activeItemId !== itemId
                        || data.broadcast?.mode !== 'sold'
                    ) {
                        replyJson(res, 409, { error: '직전 낙찰 건의 룰렛 참여 시간이 아닙니다.', code: 'ROULETTE_WINDOW_CLOSED' });
                        return;
                    }
                    const winning = winningBid(item);
                    const expectedBidderKey = cleanText(winning?.bidder_key || winning?.bidderKey || '', 120);
                    const requestedBidderKey = cleanText(body.bidder_key || body.bidderKey, 120);
                    if (!expectedBidderKey || !requestedBidderKey || expectedBidderKey !== requestedBidderKey) {
                        replyJson(res, 403, { error: '직전 낙찰자만 룰렛에 참여할 수 있습니다.', code: 'ROULETTE_NOT_WINNER' });
                        return;
                    }

                    const stored = await repository.getRecord(channelId, 'setting', CREWART_ROULETTE_ID);
                    const current = stored?.sessionId === session.sessionId
                        ? stored
                        : { id: CREWART_ROULETTE_ID, sessionId: session.sessionId, sequence: 0, events: [] };
                    const events = Array.isArray(current.events) ? current.events.slice(-100) : [];
                    const attrs = item.attributes && typeof item.attributes === 'object' ? item.attributes : {};
                    const activeRouletteEventId = cleanText(attrs.crewart_roulette_event_id, 80);
                    const messageKey = cleanText(body.message_key || body.messageKey, 180);
                    const repeatedMessage = messageKey
                        ? events.find((event) => cleanText(event.messageKey, 180) === messageKey)
                        : null;
                    if (repeatedMessage && repeatedMessage.id === activeRouletteEventId) {
                        replyJson(res, 200, { duplicate: true, event: publicCrewartRouletteEvent(repeatedMessage) });
                        return;
                    }
                    // The same QA lot can be reopened and sold again. The item attribute is
                    // cleared on the live transition, so it is the lifecycle idempotency key;
                    // an older event for the same item must not block the new sold lifecycle.
                    const existing = activeRouletteEventId
                        ? events.find((event) => event.id === activeRouletteEventId) || null
                        : null;
                    if (existing) {
                        replyJson(res, 200, { duplicate: true, event: publicCrewartRouletteEvent(existing) });
                        return;
                    }

                    const sequence = Math.max(0, Number.parseInt(current.sequence, 10) || 0) + 1;
                    const nowMs = Date.now();
                    const lastRevealMs = events.reduce((max, event) => {
                        const parsed = Date.parse(String(event?.revealAt || ''));
                        return Number.isFinite(parsed) ? Math.max(max, parsed) : max;
                    }, 0);
                    const startedAtMs = Math.max(nowMs, lastRevealMs + CREWART_ROULETTE_HOLD_MS);
                    const revealAtMs = startedAtMs + CREWART_ROULETTE_DURATION_MS;
                    const multiplier = chooseCrewartRouletteMultiplier();
                    const baseAmount = Math.max(0, Number(item.soldPrice) || 0);
                    const contributionAmount = floorContribution(baseAmount, multiplier);
                    const event = {
                        id: `roulette_${crypto.createHash('sha256').update(`${session.sessionId}:${itemId}:${messageKey || requestedBidderKey}`).digest('base64url').slice(0, 24)}`,
                        sequence,
                        itemId,
                        lotNumber: Math.max(0, Number.parseInt(item.lotNumber, 10) || 0),
                        winner: item.winnerAlias || item.winnerName || winning?.name || '',
                        bidderKey: requestedBidderKey,
                        houseKey: itemHouseKey(item) || cleanText(winning?.crewart_house_key, 8).toUpperCase(),
                        baseAmount,
                        multiplier,
                        contributionAmount,
                        startedAt: new Date(startedAtMs).toISOString(),
                        revealAt: new Date(revealAtMs).toISOString(),
                        requestedAt: new Date(nowMs).toISOString(),
                        messageKey
                    };
                    if (!['R', 'G', 'B', 'Y'].includes(event.houseKey)) {
                        replyJson(res, 409, { error: '낙찰자의 기숙사 배정이 완료되지 않았습니다.', code: 'ROULETTE_HOUSE_MISSING' });
                        return;
                    }
                    await repository.upsertRecord(channelId, 'setting', {
                        ...current,
                        id: CREWART_ROULETTE_ID,
                        sessionId: session.sessionId,
                        sequence,
                        events: [...events, event].slice(-100),
                        updatedAt: new Date(nowMs).toISOString()
                    });
                    const savedItem = await repository.upsertRecord(channelId, 'item', {
                        ...item,
                        attributes: {
                            ...(item.attributes || {}),
                            crewart_contribution_base: baseAmount,
                            crewart_contribution_multiplier: multiplier,
                            crewart_contribution_amount: contributionAmount,
                            crewart_contribution_effective_at: event.revealAt,
                            crewart_roulette_status: 'completed',
                            crewart_roulette_event_id: event.id
                        }
                    });
                    touchChannel(channelId);
                    replyJson(res, 201, {
                        duplicate: false,
                        event: publicCrewartRouletteEvent(event),
                        soldPrice: savedItem.soldPrice
                    });
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'countdown-display' && method === 'PUT') {
                if (!await requireAdmin(req,res)) return true;
                const input = await readJson(req);
                const trackClosing=channel.broadcastTheme==='material-grand-palace';
                if (input?.notice !== 'start') {
                    const result=trackClosing?countdownStartNotice.legacyUpdate(channelId,input):{disabled:true};
                    if(result.changed)touchChannel(channelId);
                    replyJson(res,200,result);return true;
                }
                await withMutationLock(`channel:${channelId}`,async()=>{
                    const state=await repository.getRecord(channelId,'broadcast','state');
                    const item=state?.activeItemId ? await repository.getRecord(channelId,'item',state.activeItemId) : null;
                    const result=countdownStartNotice.update(channelId,input,state,item,{trackClosing});
                    if(result.changed)touchChannel(channelId);
                    replyJson(res,200,result);
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'broadcast-permit' && method === 'GET') {
                const headers = {'Cache-Control':'private, no-store, max-age=0','X-Robots-Tag':'noindex, noarchive, noimageindex',
                    'X-Content-Type-Options':'nosniff'};
                let image;
                try { image = await broadcastPermit(channel, url.searchParams); }
                catch { logger.warn?.('[platform] broadcast permit graphic unavailable', channelId); }
                if (!image) { res.writeHead(204, headers); res.end(); return true; }
                res.writeHead(200, {...headers,'Content-Type':'image/png','Content-Length':image.length});
                res.end(image);
                return true;
            }

            if (segments.length === 3 && segments[2] === 'broadcast' && method === 'GET') {
                const snapshot = await withMutationLock(`channel:${channelId}`, async () => {
                    const data=await workspace(channelId);
                    return {
                    data,
                    ...countdownStartNotice.snapshot(channelId,data.broadcast,
                        data.items.find(item=>item.id===data.broadcast?.activeItemId),channel.broadcastTheme==='material-grand-palace'),
                    pricingConfig: await repository.getRecord(channelId, 'setting', BROADCAST_CONFIG_ID),
                    revision: channelRevision(channelId)
                    };
                });
                const data = OperationRounds.scopeWorkspace(channel,snapshot.data);
                // Keep held entries in the operator ledger, never in the live
                // lineup, progress denominator or public specimen selection.
                data.items=data.items.filter(item=>!item.participationHold);
                const bidUnit = Number(snapshot.pricingConfig?.values?.auction_bid_unit_manwon || 0);
                if(data.broadcast?.bannerSelectionConfigured){
                    data.assets=[...data.assets.filter(asset=>asset.kind!=='banner'),...await bannerLibrary.selected(data.broadcast)];
                    data.broadcast={...data.broadcast,page1BannerUrl:'',page2BannerUrl:''};
                }
                data.broadcast={...data.broadcast,page3BannerOn:false,page3BannerUrl:''};
                const vendors = new Map(data.vendors.map((vendor) => [vendor.id, vendor]));
                const activeItemId = cleanText(data.broadcast?.activeItemId, 64);
                const requestedPageRaw = Number.parseInt(url.searchParams.get('page'), 10);
                const requestedPage = [1, 2, 3].includes(requestedPageRaw) ? requestedPageRaw : 0;
                const orderedItems = data.items.slice().sort((a, b) => Number(a.lotNumber) - Number(b.lotNumber) || String(a.id).localeCompare(String(b.id)));
                // A draw can start anywhere. Count the full scoped lineup, not the page's subset.
                // Reopening a lot supersedes any price left over from its previous sale.
                const draw = OperationRounds.family(channel) === GRAND.familyId && isGrand(data.round.date);
                const completedItem = draw
                    ? item => AuctionContract.isTerminalStatus(item.status) || /^(?:complete|completed)$/i.test(item.status)
                        || (!item.status && AuctionContract.isSoldItem(item))
                    : item => Number(item.soldPrice) > 0 || ['sold', 'completed', 'complete', 'passed', 'cancelled'].includes(String(item.status || '').toLowerCase());
                // Quiz slots remain playable but don't count as specimens on either live counter.
                const progressItems = draw && (requestedPage === 1 || requestedPage === 2)
                    ? orderedItems.filter(item => !item.attributes?.quizSlot
                        && !/(?:^|\|)\s*sale_mode\s*:\s*quiz\s*(?:\||$)/i.test(item.attributes?.checklist || item.checklist || ''))
                    : orderedItems;
                const completedCount = progressItems.filter(completedItem).length;
                const activeIndex = progressItems.findIndex((item) => item.id === activeItemId || item.status === 'live');
                const totalItems = progressItems.length;
                const currentItem = totalItems ? Math.max(1, Math.min(totalItems, activeIndex >= 0 ? activeIndex + 1 : completedCount + 1)) : 0;
                const itemProgress = {
                    ...(draw ? { mode: 'remaining' } : {}),
                    current: currentItem,
                    total: totalItems,
                    completed: completedCount,
                    remaining: Math.max(0, totalItems - completedCount)
                };
                const pageItems = requestedPage === 1
                    ? []
                    : requestedPage === 2
                        ? data.items.filter((item) => item.id === activeItemId || item.status === 'live')
                        : requestedPage === 3
                            ? data.items.filter((item) => item.id === activeItemId
                                || item.status === 'sold'
                                || Number(item.soldPrice) > 0
                                || Number(item.points) > 0
                                || item.attributes?.audience_dice_event_id
                                || item.attributes?.crewart_roulette_event_id)
                            : data.items;
                const audience = audienceCompetitionEnabled(channel) && requestedPage !== 1
                    ? await audienceRevealPayload(channelId, data.broadcast)
                    : { sessionId: '', lockedAt: '', sequence: 0, events: [], revealedBidderKeys: [] };
                if (audienceCompetitionEnabled(channel) && requestedPage !== 1) {
                    audience.roulette = await crewartRoulettePayload(channelId, data.broadcast);
                }
                // Hydrate references for the live lot. The uploaded specimen is for review only.
                const visiblePhotoItems = !requestedPage || requestedPage === 2 ? pageItems.filter(item => item.id === activeItemId || (!activeItemId && data.broadcast?.mode === 'live' && item.status === 'live')) : [];
                const hydratedPhotos = new Map((await vendorEntries.hydrateItems(channelId, visiblePhotoItems,{broadcast:true})).map(item => [item.id, item]));
                const photoItems = pageItems.map(item => hydratedPhotos.get(item.id) || item);
                const broadcastItems = await Promise.all(photoItems.map(async (item) => {
                    const isActiveItem = item.status === 'live' || (activeItemId && item.id === activeItemId);
                    const missingParityGroup = item.status === 'sold'
                        && !['odd', 'even'].includes(cleanText(item.attributes?.audience_group_key, 16).toLowerCase());
                    let enrichedItem = isActiveItem
                        ? enrichCrewartBidderHouses(
                            channel,
                            item,
                            crewartHouseService,
                            bandMembership,
                            data.broadcast,
                            crewartAssignmentWeights(data.items),
                            logger
                        )
                        : item;
                    enrichedItem = await enrichedItem;
                    if ((isActiveItem || missingParityGroup) && phoneParityCompetitionEnabled(channel)) {
                        enrichedItem = await enrichPhoneParityBidderGroups(channel, enrichedItem, bandMembership);
                    }
                    return enrichedItem;
                }));
                const revealedBidderKeys = new Set(audience.revealedBidderKeys || []);
                const buyerLeaders = requestedPage === 2
                    && publicBuyerLeaders(data.items, channelId, sessionSecret, data.broadcast, channel.broadcastTheme);
                const vendorLeaders = requestedPage === 2 && channel.broadcastTheme === 'material-grand-palace'
                    && publicVendorLeaders(data.items, channelId, data.broadcast, vendors);
                replyJson(res, 200, {
                    revision: snapshot.revision,
                    broadcastEpoch,
                    prizeQuiz: PrizeQuiz.overlay(data.items.find(item=>item.id===activeItemId),data.broadcast),
                    channel,
                    audience,
                    itemProgress,
                    ...(buyerLeaders ? { buyerLeaders } : {}),
                    ...(vendorLeaders ? { vendorLeaders } : {}),
                    page4Vendors: require('./public/broadcast-p4-vendors').catalog(data.vendors),
                    pricing: { bidUnitManwon: Number.isFinite(bidUnit) && bidUnit >= 0 && bidUnit <= 999999 ? bidUnit : 0 },
                    state: data.broadcast ? {
                        ...data.broadcast,
                        themeLayoutPlacements: sanitizeBroadcastState(data.broadcast).themeLayoutPlacements,
                        ...(channel.broadcastTheme==='material-grand-palace'?{page2ClosingOn:data.broadcast.page2ClosingOn!==false}:{}),
                        countdownDisplay: null,
                        countdownStart: requestedPage === 2 ? snapshot.countdownStart : null,
                        countdownClosingItemId: requestedPage===2&&channel.broadcastTheme==='material-grand-palace'&&
                            snapshot.closingItemId===activeItemId&&broadcastItems.some(i=>i.id===activeItemId&&i.status==='live')
                            ? activeItemId : null,
                        quizAnswer: data.broadcast.quizStatus === 'closed' ? data.broadcast.quizAnswer : ''
                    } : data.broadcast,
                    assets: data.assets
                        .filter((asset) => asset.active !== false)
                        .filter((asset) => !requestedPage
                            || (requestedPage === 3
                                ? asset.kind === 'dice'
                                : (asset.page === 'all' || asset.page === String(requestedPage))))
                        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ko'))
                        .map(({ id, name, kind, page, targetName, imageUrl, linkUrl, sortOrder }) => ({ id, name, kind, page, targetName, imageUrl, linkUrl, sortOrder })),
                    items: broadcastItems.map((item) => {
                        const vendor = vendors.get(item.vendorId);
                        const publicRecord = publicItem({
                            ...item,
                            vendorName: vendor?.name || item.vendorName,
                            vendorLogoUrl: vendor?.logoUrl || item.vendorLogoUrl,
                            vendorContributionRate: vendor?.contributionRate ?? 1,
                            groupId: item.groupId || vendor?.groupId || ''
                        });
                        if (draw || item.attributes?.vendor_entry) publicRecord.photoUrl = '';
                        Object.assign(publicRecord, publicBroadcastWinner(item, channelId, sessionSecret, projectsLiveBid(channel.broadcastTheme)));
                        publicRecord.bidLog = publicRecord.bidLog.map((bid) => {
                            const pending = bid.crewart_house_source === 'random'
                                && !revealedBidderKeys.has(bid.bidder_key);
                            if (pending) return { ...bid, crewart_assignment_pending: true };
                            const { crewart_assignment_pending, ...readyBid } = bid;
                            return readyBid;
                        });
                        return publicRecord;
                    })
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'broadcast-config' && method === 'GET') {
                const stored = await repository.getRecord(channelId, 'setting', BROADCAST_CONFIG_ID);
                replyJson(res, 200, {
                    channelId,
                    revision: channelRevision(channelId),
                    config: stored?.values && typeof stored.values === 'object' ? stored.values : {}
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'broadcast-config' && method === 'PUT') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                await withMutationLock(`channel:${channelId}`, async () => {
                const stored = await repository.getRecord(channelId, 'setting', BROADCAST_CONFIG_ID);
                const values = mergeBroadcastConfig(stored?.values, body.patch);
                const record = await repository.upsertRecord(channelId, 'setting', {
                    id: BROADCAST_CONFIG_ID,
                    values,
                    revision: Date.now()
                });
                touchChannel(channelId);
                replyJson(res, 200, { channelId, config: record.values, revision: record.revision });
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'auction-transition' && method === 'PUT') {
                if (!await requireAdmin(req, res)) return true;
                if (channel.dataAdapter === 'legacy-cdcup') {
                    replyJson(res, 409, { error: 'CDCUP 레거시 경매는 기존 운영 어댑터에서 변경해 주세요.' });
                    return true;
                }
                const body = await readJson(req);
                await withMutationLock('active-channel', async () => {
                    const active = await activeChannelContext();
                    const isolatedNotificationTest = body.notificationTest === true
                        && channel.status === 'draft' && notificationService?.provider?.testMode === true
                        && body.status === 'sold';
                    if (active.channelId !== channelId && !isolatedNotificationTest) {
                        replyJson(res, 409, {
                            error: '현재 운영 채널이 변경되었습니다. 경매 목록을 새로고침한 뒤 다시 시도해 주세요.',
                            code: 'ACTIVE_CHANNEL_CHANGED',
                            channelId: active.channelId
                        });
                        return;
                    }
                await withMutationLock(`channel:${channelId}`, async () => {
                    const data = await workspace(channelId);
                    const itemId = cleanText(body.itemId || body.item?.id, 64);
                    const current = data.items.find((item) => item.id === itemId) || null;
                    AuctionRounds.assertCurrent(current);
                    if (current) NationalRounds.assertDate(channel,current);
                    if(current&&!OperationRounds.scopeWorkspace(channel,data).items.some(i=>i.id===current.id))throw buyerInputError('선택한 방송 회차의 개체가 아닙니다. 회차를 다시 선택해 주세요.',409);
                    if (current?.attributes?.roundTargetChannelId) throw Object.assign(new Error('별도 회차로 가져온 접수 개체입니다. 회차 선택에서 해당 방송을 열어 주세요.'),{status:409});
                    if (body.state?.activeItemId) {
                        const selected=data.items.find(item=>item.id===body.state.activeItemId);
                        if(selected?.participationHold)throw buyerInputError('업체 참여가 보류된 개체입니다. 참여 설정을 확인해 주세요.',409);
                        AuctionRounds.assertCurrent(selected);
                        if(selected&&!OperationRounds.scopeWorkspace(channel,data).items.some(i=>i.id===selected.id))throw buyerInputError('다른 회차의 개체를 방송에 선택할 수 없습니다.',409);
                        if(selected)NationalRounds.assertDate(channel,{...selected,status:'live'});
                    }
                    if (body.quizConfirm && (current?.status !== 'live' || !current?.attributes?.quizRunId ||
                        body.status !== 'sold' || body.mode !== 'sold')) {
                        throw buyerInputError('이미 종료되었거나 진행 중이지 않은 퀴즈입니다.',409);
                    }
                    if (body.expectedUpdatedAt && body.expectedUpdatedAt !== current?.updatedAt) {
                        replyJson(res, 409, { code: 'ITEM_CHANGED', error: '개체 정보가 변경되었습니다. 새로고침 후 다시 진행해 주세요.' });
                        return;
                    }
                    const requestedStatus = ['waiting', 'live', 'sold', 'passed'].includes(body.status) ? body.status : '';
                    if(current?.participationHold&&(requestedStatus||body.mode==='live'||body.mode==='sold'))throw buyerInputError('업체 참여가 보류된 개체입니다. 참여 설정을 확인해 주세요.',409);
                    const registeredPhone=async (item,key)=>{
                        const registered = await buyerContacts.correctedPhone(channelId,item);
                        if (registered) return registered;
                        if (!bandMembership?.resolveMemberIdentity) throw buyerInputError('회원 정보를 조회할 수 없습니다.',503);
                        const member = await bandMembership.resolveMemberIdentity({bandMemberKey:key,requireMemberKey:true});
                        return member?.phone;
                    };
                    if(body.quizClaim){
                        const reserved=await PrizeQuiz.reserve({current,body,broadcast:data.broadcast,registeredPhone});
                        if(!reserved){replyJson(res,200,{quizSkipped:true});return;}
                        const item=await repository.upsertRecord(channelId,'item',reserved);
                        touchChannel(channelId);
                        replyJson(res,200,{quizReserved:true,item});
                        return;
                    }
                    const requestedMode = ['standby', 'live', 'sold'].includes(body.mode) ? body.mode : (requestedStatus === 'live' ? 'live' : requestedStatus === 'sold' ? 'sold' : 'standby');
                    const staleShipments = current && ['waiting', 'live'].includes(requestedStatus)
                        ? data.shipments.filter((shipment) => shipment.itemId === current.id)
                        : [];
                    const newAuctionLifecycle = Boolean(current && startsNewAuctionLifecycle(current, requestedStatus));
                    const staleSaleOutcome = Boolean(current && ['waiting', 'live'].includes(requestedStatus) && (
                        newAuctionLifecycle
                        || staleShipments.length
                        || Number(current.soldPrice) > 0
                        || cleanText(current.winnerName || current.winnerAlias || current.winnerPhone, 160)
                    ));
                    let audienceState = data.broadcast;
                    if ((requestedStatus || requestedMode !== 'standby') && !current) {
                        replyJson(res, 404, { error: '전환할 개체를 현재 채널에서 찾을 수 없습니다.' });
                        return;
                    }
                    if (requestedStatus === 'live' && audienceCompetitionEnabled(channel)) {
                        audienceState = (await ensureAudienceSession(channelId, channel, audienceState)).state;
                    }

                    if (requestedStatus === 'live') {
                        for (const other of data.items.filter((item) => item.id !== itemId && item.status === 'live')) {
                            await repository.upsertRecord(channelId, 'item', { ...other, status: 'waiting' });
                        }
                    }

                    let savedItem = current;
                    let atomicSale = null;
                    if (current && (requestedStatus || (body.item && typeof body.item === 'object'))) {
                        let candidate = sanitizeRecord('item', {
                            ...current,
                            ...(body.item && typeof body.item === 'object' ? body.item : {}),
                            ...(requestedStatus ? { status: requestedStatus } : {}),
                            id: current.id
                        }, current);
                        // Desktop transitions cannot discard operator-only fee/date metadata.
                        for (const key of ['organizerFeePolicy','broadcastDate','auctionKind','winnerOnlyPhotos']) {
                            if (current.attributes?.[key] !== undefined) candidate.attributes[key] = current.attributes[key];
                        }
                        candidate = NationalRounds.assertDate(channel,candidate);
                        await PrizeQuiz.transition({current,candidate,body,broadcast:data.broadcast,registeredPhone});
                        if (staleSaleOutcome) {
                            candidate = {
                                ...candidate,
                                soldPrice: 0,
                                winnerName: '',
                                winnerAlias: '',
                                winnerPhone: '',
                                attributes: {
                                    ...(candidate.attributes || {}),
                                    ...(newAuctionLifecycle ? { bid_log: '[]' } : {})
                                }
                            };
                        }
                        if (requestedStatus === 'live' && candidate.attributes) {
                            candidate = {
                                ...candidate,
                                attributes: {
                                    ...candidate.attributes,
                                    crewart_house_key: '',
                                    crewart_house_source: '',
                                    crewart_contribution_base: 0,
                                    crewart_contribution_multiplier: 1,
                                    crewart_contribution_amount: 0,
                                    crewart_contribution_effective_at: '',
                                    crewart_roulette_status: 'unused',
                                    crewart_roulette_event_id: '',
                                    audience_group_key: '',
                                    audience_group_source: '',
                                    audience_contribution_base: 0,
                                    audience_contribution_multiplier: 1,
                                    audience_contribution_amount: 0,
                                    audience_contribution_effective_at: '',
                                    audience_dice_face: 0,
                                    audience_dice_status: 'unused',
                                    audience_dice_event_id: '',
                                    audience_dice_started_at: '',
                                    audience_dice_reveal_at: ''
                                }
                            };
                        }
                        if (!candidate.attributes.quizPrize && requestedStatus !== 'live' && audienceCompetitionEnabled(channel)) {
                            const decorated = await decorateCrewartBidLog(channelId, channel, audienceState, candidate);
                            candidate = decorated.item;
                            audienceState = decorated.state;
                        }
                        const audienceCompetition = channel.audienceCompetition || {};
                        const fixedHouseKey = cleanText(candidate.attributes?.crewart_house_key, 8).toUpperCase();
                        if (
                            requestedStatus === 'sold'
                            && !candidate.attributes.quizPrize
                            && audienceCompetition.enabled === true
                            && audienceCompetition.assignment === 'survey-random'
                            && !['R', 'G', 'B', 'Y'].includes(fixedHouseKey)
                            && typeof crewartHouseService?.resolveWinnerAssignment === 'function'
                        ) {
                            const snapshot = winnerHouseSnapshot(candidate);
                            const session = activeAudienceSession(audienceState);
                            const memberKey = snapshot ? '' : await winnerMemberKey(candidate, bandMembership);
                            const assignment = snapshot || await crewartHouseService.resolveWinnerAssignment({
                                channelId,
                                itemId: current.id,
                                sessionId: session?.sessionId || '',
                                lockedAt: session?.lockedAt || '',
                                memberKey,
                                phone: candidate.winnerPhone,
                                winnerName: candidate.winnerName,
                                winnerAlias: candidate.winnerAlias
                            });
                            candidate = {
                                ...candidate,
                                attributes: {
                                    ...(candidate.attributes || {}),
                                    crewart_house_key: cleanText(assignment?.houseKey, 8).toUpperCase(),
                                    crewart_house_source: assignment?.source === 'survey' ? 'survey' : 'random'
                                }
                            };
                        }
                        if (
                            requestedStatus === 'sold'
                            && !candidate.attributes.quizPrize
                            && audienceCompetitionEnabled(channel)
                            && current.status !== 'sold'
                        ) {
                            const baseContribution = Math.max(0, Number(candidate.soldPrice) || 0);
                            candidate = {
                                ...candidate,
                                attributes: {
                                    ...(candidate.attributes || {}),
                                    crewart_contribution_base: baseContribution,
                                    crewart_contribution_multiplier: 1,
                                    crewart_contribution_amount: baseContribution,
                                    crewart_contribution_effective_at: '',
                                    crewart_roulette_status: 'unused',
                                    crewart_roulette_event_id: ''
                                }
                            };
                        }
                        if (
                            requestedStatus === 'sold'
                            && phoneParityCompetitionEnabled(channel)
                            && current.status !== 'sold'
                        ) {
                            const assignment = await resolvePhoneParityWinner(candidate, bandMembership);
                            const contributionTotals = BasicDice.contributionTotals(AuctionRounds.currentItems(data.items));
                            const face = normalizedDiceFace(typeof diceRoll === 'function'
                                ? diceRoll({
                                    groupKey: assignment?.groupKey || '',
                                    contributionTotals,
                                    items: data.items
                                })
                                : BasicDice.chooseBalancedDiceFace(
                                    assignment?.groupKey || '',
                                    contributionTotals,
                                    diceRandomInt
                                ));
                            const baseContribution = Math.max(0, Number(candidate.soldPrice) || 0);
                            const startedAtMs = Date.now();
                            const startedAt = new Date(startedAtMs).toISOString();
                            const revealAt = new Date(startedAtMs + 6000).toISOString();
                            const eventId = `dice_${crypto.createHash('sha256').update(`${channelId}:${current.id}:${startedAt}`).digest('base64url').slice(0, 24)}`;
                            candidate = {
                                ...candidate,
                                attributes: {
                                    ...(candidate.attributes || {}),
                                    audience_group_key: assignment?.groupKey || '',
                                    audience_group_source: assignment?.source || '',
                                    audience_contribution_base: baseContribution,
                                    audience_contribution_multiplier: face,
                                    audience_contribution_amount: baseContribution * face,
                                    audience_contribution_effective_at: revealAt,
                                    audience_dice_face: face,
                                    audience_dice_status: 'rolling',
                                    audience_dice_event_id: eventId,
                                    audience_dice_started_at: startedAt,
                                    audience_dice_reveal_at: revealAt
                                }
                            };
                        }
                        if (requestedStatus === 'sold' && current.status !== 'sold' && !candidate.attributes.quizPrize) {
                            candidate.winnerPhone = await buyerContacts.correctedPhone(channelId,candidate)
                                || await resolveWinnerPhone(candidate, bandMembership, data.vendors);
                        } else if (requestedStatus === 'sold' && current.status === 'sold'
                            && !normalizePhone(candidate.winnerPhone)
                            && candidate.winnerName === current.winnerName
                            && candidate.winnerAlias === current.winnerAlias) {
                            // A repeated desktop request may still contain its pre-resolution
                            // blank phone. Keep the contact frozen with this sale.
                            candidate.winnerPhone = storedWinnerPhone(current);
                        }
                        const errors = validateRecord('item', candidate, { ...data, groups: channel.groups || [] });
                        if (errors.length) {
                            replyJson(res, 422, { error: errors.join(' '), errors });
                            return;
                        }
                        if (requestedStatus==='sold' && current.status!=='sold' && notificationService?.prepare) {
                            atomicSale=await enqueueSaleNotifications(req,channel,candidate,true);
                            const now=new Date().toISOString();
                            savedItem={...candidate,channelId,updatedAt:now,createdAt:candidate.createdAt||now};
                        } else savedItem = await repository.upsertRecord(channelId, 'item', candidate);
                    }

                    const hasExplicitActiveItem = body.state && typeof body.state === 'object'
                        && Object.prototype.hasOwnProperty.call(body.state, 'activeItemId');
                    const nextState = sanitizeBroadcastState({
                        ...mergeChannelBroadcastState(
                            channel,
                            audienceState || {},
                            body.state && typeof body.state === 'object' ? body.state : {}
                        ),
                        activeItemId: hasExplicitActiveItem ? body.state.activeItemId : (itemId || data.broadcast?.activeItemId || ''),
                        mode: requestedMode
                    });
                    let savedState;
                    if(atomicSale){
                        savedState={...nextState,channelId,updatedAt:savedItem.updatedAt,createdAt:data.broadcast?.createdAt||savedItem.updatedAt};
                        await repository.upsertRows([
                            {key:channelKey(channelId,'item',savedItem.id),value:JSON.stringify(savedItem)},
                            {key:channelKey(channelId,'broadcast','state'),value:JSON.stringify(savedState)},
                            ...atomicSale.rows
                        ]);
                    } else {
                        savedState=await repository.upsertRecord(channelId,'broadcast',nextState);
                        if(!isolatedNotificationTest)await repository.setActiveChannel(channelId);
                    }
                    if (staleShipments.length) {
                        const deletedShipments = [];
                        try {
                            for (const shipment of staleShipments) {
                                await repository.deleteRecord(channelId, 'shipment', shipment.id);
                                deletedShipments.push(shipment);
                            }
                        } catch (error) {
                            // Reopening a sold lot and retiring its old payment record is one
                            // lifecycle change. Restore the previous state if storage rejects
                            // the shipment cleanup so a paid shipment can never attach to a
                            // partially reopened auction.
                            try {
                                if (current) await repository.upsertRecord(channelId, 'item', current);
                                if (data.broadcast) await repository.upsertRecord(channelId, 'broadcast', data.broadcast);
                                for (const shipment of deletedShipments) {
                                    await repository.upsertRecord(channelId, 'shipment', shipment);
                                }
                            } catch (rollbackError) {
                                logger.error?.('[platform-api] auction lifecycle rollback failed', rollbackError.message);
                            }
                            throw error;
                        }
                    }
                    let notifications = atomicSale?.notifications || null;
                    if (!atomicSale && requestedStatus === 'sold' && current?.status !== 'sold' && savedItem) {
                        try {
                            notifications = await enqueueSaleNotifications(req, channel, savedItem);
                        } catch (error) {
                            logger.error?.('[platform-api] sale notification preparation failed', channelId, savedItem.id, error.message);
                            notifications = { failed: true, error: error.message };
                        }
                    }
                    if ((requestedStatus === 'sold' && current?.status !== 'sold') || staleSaleOutcome) touchCheckout(channelId);
                    countdownStartNotice.transition(channelId,savedState,savedItem,channel.broadcastTheme==='material-grand-palace');
                    touchChannel(channelId);
                    replyJson(res, 200, {
                        channelId,
                        item: savedItem,
                        state: savedState,
                        shipmentResetCount: staleShipments.length,
                        notifications
                    });
                });
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'rankings' && method === 'GET') {
                const data = await workspace(channelId);
                replyJson(res, 200, {
                    channelId,
                    channel: {
                        id: channel.id,
                        name: channel.name,
                        shortName: channel.shortName,
                        logoUrl: channel.logoUrl,
                        theme: channel.theme,
                        dataAdapter: channel.dataAdapter,
                        groups: channel.groups,
                        scoreboards: channel.scoreboards
                    },
                    scoreboards: rankingsForChannel(channel, AuctionRounds.currentItems(data.items), data.vendors)
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'duplicate' && method === 'POST') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                const requestedChannel = body.channel && typeof body.channel === 'object' ? body.channel : {};
                const proposedInput = {
                    ...channel,
                    ...requestedChannel,
                    id: requestedChannel.id,
                    name: requestedChannel.name || `${channel.name} 복사본`,
                    status: 'draft',
                    dataAdapter: 'platform',
                    pages: {},
                    legacy: { items: false, managementUrl: '', controlUrl: '' }
                };
                if (body.copyBroadcastContent !== true && !Object.prototype.hasOwnProperty.call(requestedChannel, 'broadcastDefaults')) {
                    proposedInput.broadcastDefaults = {};
                }
                const proposed = normalizeChannel(proposedInput);
                const checked = validateChannel(proposed, catalog.channels);
                if (!checked.valid) {
                    replyJson(res, 422, { error: checked.errors.join(' '), errors: checked.errors });
                    return true;
                }
                const now = new Date().toISOString();
                checked.value.createdAt = now;
                checked.value.updatedAt = now;
                const saved = await repository.saveCatalog([...catalog.channels, checked.value], body.expectedVersion ?? catalog.version);
                if (body.copyVendors) {
                    const sourceVendors = await vendorDirectory.list(channelId);
                    for (const vendor of sourceVendors) {
                        await repository.upsertRecord(checked.value.id, 'vendor', { ...vendor, id: recordId('ven'), channelId: checked.value.id });
                    }
                }
                if (body.copyBroadcastConfig !== false) {
                    const [sourceState, sourceConfig] = await Promise.all([
                        repository.getRecord(channelId, 'broadcast', 'state'),
                        repository.getRecord(channelId, 'setting', BROADCAST_CONFIG_ID)
                    ]);
                    if (sourceState) {
                        const copyContent = body.copyBroadcastContent === true;
                        const targetContent = checked.value.broadcastDefaults || {};
                        const content = (key) => copyContent ? sourceState[key] : targetContent[key];
                        // A duplicated channel reuses the shared layout and visibility controls,
                        // but channel-owned presenters, ticker copy and media must start from the
                        // target channel. It must also never inherit the source auction lifecycle.
                        await repository.upsertRecord(checked.value.id, 'broadcast', {
                            ...sanitizeBroadcastState({
                                ...(copyContent ? sourceState : BroadcastSeries.visualState(sourceState)),
                                page: 1,
                                page4Version: 0,
                                quizOn: false,
                                hostName1: content('hostName1'),
                                hostRole1: content('hostRole1'),
                                hostName2: content('hostName2'),
                                hostRole2: content('hostRole2'),
                                hostName3: content('hostName3'),
                                hostRole3: content('hostRole3'),
                                notice: content('notice'),
                                noticeDetail: content('noticeDetail'),
                                page1Ticker: content('page1Ticker'),
                                page2Ticker: content('page2Ticker'),
                                page1BannerUrl: copyContent ? sourceState.page1BannerUrl : '',
                                page2BannerUrl: copyContent ? sourceState.page2BannerUrl : '',
                                page3BannerUrl: copyContent ? sourceState.page3BannerUrl : '',
                                page3Title: content('page3Title'),
                                quizQuestion: '',
                                activeItemId: '',
                                mode: 'standby',
                                audienceSessionId: '',
                                audienceSessionStatus: '',
                                audienceSessionLockedAt: '',
                                audienceSessionEndedAt: '',
                                quizStatus: 'ready',
                                quizWinner: '',
                                quizAnswer: ''
                            }),
                            id: 'state',
                            revision: Date.now()
                        });
                    }
                    if (sourceConfig?.values) {
                        await repository.upsertRecord(checked.value.id, 'setting', {
                            id: BROADCAST_CONFIG_ID,
                            values: mergeBroadcastConfig({}, sourceConfig.values),
                            revision: Date.now()
                        });
                    }
                }
                touchChannel(checked.value.id);
                replyJson(res, 201, { channel: checked.value, catalogVersion: saved.version });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'pinball-session' && method === 'GET') {
                const record = await repository.getRecord(channelId, 'setting', PINBALL_SESSION_ID);
                replyJson(res, 200, { channelId, session: publicPinballSession(record) });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'pinball-session' && method === 'PUT') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                const action = ['reset', 'prepare', 'start'].includes(body.action) ? body.action : '';
                const requestId = cleanText(body.requestId, 80);
                if (!action || !/^[a-z0-9][a-z0-9_-]{7,79}$/i.test(requestId)) {
                    replyJson(res, 422, { error: '유효한 핀볼 명령과 요청 ID가 필요합니다.' });
                    return true;
                }
                await withMutationLock(`pinball:${channelId}`, async () => {
                    const current = await repository.getRecord(channelId, 'setting', PINBALL_SESSION_ID);
                    if (current?.lastRequestId === requestId) {
                        replyJson(res, 200, { channelId, session: publicPinballSession(current), duplicate: true });
                        return;
                    }
                    const currentRevision = Math.max(0, Number(current?.revision) || 0);
                    if (body.expectedRevision !== undefined && Number(body.expectedRevision) !== currentRevision) {
                        replyJson(res, 409, {
                            error: '다른 제어 화면에서 핀볼 설정이 변경되었습니다. 현재 상태를 다시 확인해 주세요.',
                            code: 'PINBALL_REVISION_CONFLICT',
                            session: publicPinballSession(current)
                        });
                        return;
                    }

                    const now = new Date().toISOString();
                    let next;
                    if (action === 'reset') {
                        next = {
                            id: PINBALL_SESSION_ID,
                            revision: currentRevision + 1,
                            phase: 'idle',
                            runId: '',
                            command: { id: crypto.randomUUID(), type: 'reset', issuedAt: now },
                            entries: [],
                            config: null,
                            seed: '',
                            ballCount: 0,
                            resultHistory: Array.isArray(current?.resultHistory) ? current.resultHistory : [],
                            lastRequestId: requestId,
                            updatedAt: now
                        };
                    } else if (action === 'prepare') {
                        if (current?.phase === 'running') {
                            replyJson(res, 409, { error: '현재 추첨이 끝난 뒤 다음 공을 배치해 주세요.', code: 'PINBALL_ALREADY_RUNNING' });
                            return;
                        }
                        const checked = sanitizePinballEntries(body.entries);
                        if (checked.error) {
                            replyJson(res, 422, { error: checked.error });
                            return;
                        }
                        const drawConfig = sanitizePinballConfig(body.config);
                        const countError = PinballWinners.winnerCountError(checked.entries, drawConfig);
                        if (countError) {
                            replyJson(res, 422, { error: countError });
                            return;
                        }
                        const seed = cleanText(body.seed, 96);
                        if (!seed) {
                            replyJson(res, 422, { error: '추첨 시드가 필요합니다.' });
                            return;
                        }
                        next = {
                            id: PINBALL_SESSION_ID,
                            revision: currentRevision + 1,
                            phase: 'prepared',
                            runId: crypto.randomUUID(),
                            command: { id: crypto.randomUUID(), type: 'prepare', issuedAt: now },
                            entries: checked.entries,
                            config: drawConfig,
                            seed,
                            ballCount: checked.ballCount,
                            resultHistory: Array.isArray(current?.resultHistory) ? current.resultHistory : [],
                            lastRequestId: requestId,
                            updatedAt: now
                        };
                    } else {
                        if (!current || !current.runId || !Array.isArray(current.entries) || current.entries.length === 0) {
                            replyJson(res, 409, { error: '먼저 참가자와 공을 송출 화면에 배치해 주세요.', code: 'PINBALL_NOT_PREPARED' });
                            return;
                        }
                        if (current.phase === 'running') {
                            replyJson(res, 200, { channelId, session: publicPinballSession(current), duplicate: true });
                            return;
                        }
                        if (current.phase !== 'prepared') {
                            replyJson(res, 409, { error: '현재 핀볼 세션을 시작할 수 없습니다.', code: 'PINBALL_INVALID_PHASE' });
                            return;
                        }
                        next = {
                            ...current,
                            revision: currentRevision + 1,
                            phase: 'running',
                            command: { id: crypto.randomUUID(), type: 'start', issuedAt: now },
                            lastRequestId: requestId,
                            updatedAt: now
                        };
                    }
                    const saved = await repository.upsertRecord(channelId, 'setting', next);
                    touchChannel(channelId);
                    replyJson(res, 200, { channelId, session: publicPinballSession(saved), duplicate: false });
                });
                return true;
            }

            if (segments.length === 4 && segments[2] === 'pinball-session' && segments[3] === 'complete' && method === 'POST') {
                const body = await readJson(req);
                const runId = cleanText(body.runId, 80);
                const commandId = cleanText(body.commandId, 80);
                const winner = cleanText(body.winner, 120);
                const standings = sanitizePinballStandings(body.standings);
                await withMutationLock(`pinball:${channelId}`, async () => {
                    const current = await repository.getRecord(channelId, 'setting', PINBALL_SESSION_ID);
                    if (current?.phase === 'complete' && current.runId === runId) {
                        replyJson(res, 200, { channelId, session: publicPinballSession(current), duplicate: true });
                        return;
                    }
                    if (!current || current.phase !== 'running' || current.runId !== runId || current.command?.id !== commandId) {
                        replyJson(res, 409, { error: '현재 실행 중인 핀볼 추첨과 일치하지 않습니다.', code: 'PINBALL_RUN_MISMATCH' });
                        return;
                    }
                    const participantNames = new Set((current.entries || []).map(pinballEntryName).filter(Boolean));
                    if (!winner || !participantNames.has(winner)) {
                        replyJson(res, 422, { error: '현재 참가자 목록에 없는 결과입니다.' });
                        return;
                    }
                    const expectedRanks = Array.from({ length: current.ballCount }, (_, index) => index + 1);
                    if (
                        standings.length !== current.ballCount
                        || standings.some((standing, index) => standing.rank !== expectedRanks[index] || !participantNames.has(standing.name))
                        || !standings.some((standing) => standing.name === winner)
                    ) {
                        replyJson(res, 422, { error: '현재 참가자와 일치하는 전체 핀볼 순위가 필요합니다.' });
                        return;
                    }
                    const now = new Date().toISOString();
                    let winners = [winner];
                    if (PinballWinners.winnerCount(current.config) > 1) {
                        const counts = new Map();
                        for (const entry of current.entries) {
                            const name = pinballEntryName(entry);
                            counts.set(name, (counts.get(name) || 0) + pinballEntryCount(entry));
                        }
                        for (const standing of standings) counts.set(standing.name, (counts.get(standing.name) || 0) - 1);
                        const selected = PinballWinners.selectDrawWinners(standings, current.config);
                        const submitted = Array.isArray(body.winners) ? body.winners.map(name => cleanText(name, 120)) : [];
                        let unfinished = false;
                        const ordered = standings.every(row => {
                            if (!row.finished) unfinished = true;
                            return !unfinished || !row.finished;
                        });
                        if ([...counts.values()].some(value => value !== 0) || !ordered
                            || selected.length !== PinballWinners.winnerCount(current.config)
                            || JSON.stringify(selected) !== JSON.stringify(submitted) || winner !== selected[0]) {
                            replyJson(res, 422, { error: '설정한 당첨 인원과 추첨 방식에 맞는 결과가 필요합니다.' });
                            return;
                        }
                        winners = selected;
                    }
                    const result = { runId, winner, winners, completedAt: now, standings };
                    const resultHistory = [
                        result,
                        ...(Array.isArray(current.resultHistory) ? current.resultHistory : [])
                            .filter((entry) => cleanText(entry?.runId, 80) !== runId)
                    ].slice(0, 50);
                    const saved = await repository.upsertRecord(channelId, 'setting', {
                        ...current,
                        revision: Math.max(0, Number(current.revision) || 0) + 1,
                        phase: 'complete',
                        result,
                        resultHistory,
                        updatedAt: now
                    });
                    touchChannel(channelId);
                    replyJson(res, 200, { channelId, session: publicPinballSession(saved), duplicate: false });
                });
                return true;
            }

            if(segments.length===3&&segments[2]==='banner-selection'&&method==='PUT'){
                if(!await requireAdmin(req,res))return true;
                const body=await readJson(req);
                if(typeof body.selected!=='boolean'||!(await bannerLibrary.list()).some(row=>row.id===body.id)){replyJson(res,422,{error:'공용 보관함의 배너를 선택해 주세요.'});return true}
                await withMutationLock('channel:'+channelId,async()=>{
                    const current=await repository.getRecord(channelId,'broadcast','state')||channel.broadcastDefaults||{};
                    const ids=new Set(current.selectedBannerIds||[]);
                    if(body.selected)ids.add(body.id);else ids.delete(body.id);
                    const placements={...(current.layoutPlacements||{})};
                    if(body.selected)for(const key of ['p1-banner','p2-banner'])if(placements[key])placements[key]={...placements[key],visible:true};
                    const state=await repository.upsertRecord(channelId,'broadcast',{...sanitizeBroadcastState({...current,layoutPlacements:placements,bannerSelectionConfigured:true,selectedBannerIds:[...ids],page1BannerOn:ids.size>0,page2BannerOn:ids.size>0,page1BannerUrl:'',page2BannerUrl:''}),revision:Date.now()});
                    touchChannel(channelId);replyJson(res,200,{state});
                });return true;
            }

            if (segments.length === 3 && segments[2] === 'broadcast-background-settings' && ['GET', 'PUT'].includes(method)) {
                if (!await requireAdmin(req, res)) return true;
                if (method === 'GET') {
                    const [current, vendors] = await Promise.all([repository.getRecord(channelId, 'broadcast', 'state'), vendorDirectory.list(channelId)]);
                    replyJson(res, 200, {...broadcastBackgroundSettings(mergeChannelBroadcastState(channel, current || {}, {})), page4Vendors: require('./public/broadcast-p4-vendors').catalog(vendors)}, {'Cache-Control':'no-store, private'});
                    return true;
                }
                const body = await readJson(req);
                if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0 || !body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) throw buyerInputError('P4 설정을 다시 열어 주세요.', 422);
                await withMutationLock(`channel:${channelId}`, async () => {
                    const current = await repository.getRecord(channelId, 'broadcast', 'state');
                    const merged = mergeChannelBroadcastState(channel, current || {}, {});
                    const previous = broadcastBackgroundSettings(merged);
                    if (previous.version !== body.expectedVersion) throw buyerInputError('다른 창에서 P4 설정을 바꿨어요. 다시 열어 주세요.', 409);
                    const patch = Object.fromEntries(P4_SETTING_KEYS.filter(key => Object.hasOwn(body.settings, key)).map(key => [key, body.settings[key]]));
                    const next = broadcastBackgroundSettings({...merged, ...patch, page4Version: previous.version + 1});
                    const record = await repository.upsertRecord(channelId, 'broadcast', {
                        ...(current || {}), id: 'state', ...next.settings, page4Version: next.version,
                        revision: Date.now()
                    });
                    touchChannel(channelId);
                    replyJson(res, 200, broadcastBackgroundSettings(record), {'Cache-Control':'no-store, private'});
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'broadcast-state' && method === 'PUT') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                const scopedLayout = Object.prototype.hasOwnProperty.call(body, 'layoutThemeId');
                const layoutThemeId = body.layoutThemeId;
                if (scopedLayout && (!MATERIAL_LAYOUT_THEME_IDS.has(layoutThemeId)
                    || !body.layoutPlacements || typeof body.layoutPlacements !== 'object' || Array.isArray(body.layoutPlacements))) {
                    throw buyerInputError('디자인과 배치 정보를 다시 불러온 뒤 저장해 주세요.', 400);
                }
                const requestedPlacements = body.layoutPlacements;
                delete body.layoutThemeId;
                delete body.themeLayoutPlacements;
                if (scopedLayout) delete body.layoutPlacements;
                // P4 has its own revision. A stale auction editor must not overwrite it.
                for (const key of [...P4_SETTING_KEYS, 'page4Version']) delete body[key];
                await withMutationLock(`channel:${channelId}`, async () => {
                    const current = await repository.getRecord(channelId, 'broadcast', 'state');
                    const selectedId = body.activeItemId || current?.activeItemId;
                    if (selectedId) {
                        const selected=await repository.getRecord(channelId,'item',selectedId);
                        AuctionRounds.assertCurrent(selected);
                        if(selected)NationalRounds.assertDate(channel,{...selected,status:'live'});
                        const scoped=OperationRounds.scopeWorkspace(channel,await workspace(channelId));
                        if((body.activeItemId||body.mode==='live'||body.mode==='sold')&&scoped.items.find(i=>i.id===selectedId)?.participationHold)throw buyerInputError('업체 참여가 보류된 개체입니다. 참여 설정을 확인해 주세요.',409);
                        if(selected&&!scoped.items.some(i=>i.id===selected.id))throw buyerInputError('다른 회차의 개체를 방송에 선택할 수 없습니다.',409);
                    }
                    const nextState = mergeChannelBroadcastState(channel, current || {}, body);
                    if (scopedLayout) nextState.themeLayoutPlacements = {
                        ...(current?.themeLayoutPlacements || {}),
                        [layoutThemeId]: requestedPlacements
                    };
                    const record = await repository.upsertRecord(channelId, 'broadcast', {
                        ...sanitizeBroadcastState(nextState),
                        revision: Date.now()
                    });
                    countdownStartNotice.transition(channelId,record,null,channel.broadcastTheme==='material-grand-palace');
                    touchChannel(channelId);
                    replyJson(res, 200, { state: record });
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'buyer-shipping-editor' && ['GET','POST'].includes(method)) {
                if(!await requireAdmin(req,res))return true;
                const body=method==='POST'?await readJson(req):{itemId:url.searchParams.get('itemId'),expectedArchiveId:url.searchParams.get('archive')||''};
                if(typeof body.expectedArchiveId!=='string')throw buyerInputError('회차를 다시 선택해 주세요.',409);
                const work=async()=>{
                    const context=await operatorShippingContext(channelId,cleanText(body.itemId,64),body.expectedArchiveId);
                    replyJson(res,200,method==='GET'?await buyerShippingPayload(context):await saveOperatorShipping(context,body));
                };
                if(method==='POST')await withMutationLock('channel:'+channelId,work);else await work();
                return true;
            }

            if (segments.length === 3 && segments[2] === 'buyer-payment-details' && ['GET','POST'].includes(method)) {
                if(!await requireAdmin(req,res))return true;
                const body=method==='POST'?await readJson(req):{itemId:url.searchParams.get('itemId'),expectedArchiveId:url.searchParams.get('archive')||''};
                if(typeof body.expectedArchiveId!=='string')throw buyerInputError('회차를 다시 선택해 주세요.',409);
                const work=async()=>{
                    const itemId=cleanText(body.itemId,64), context=await operatorShippingContext(channelId,itemId,body.expectedArchiveId);
                    if(method==='POST')replyJson(res,200,await saveOperatorPaymentDetails(context,body));
                    else replyJson(res,200,{...await buyerShippingPayload(context),operatorPayment:(await operatorPaymentDetails(context,itemId)).details});
                };
                if(method==='POST')await withMutationLock('channel:'+channelId,work);else await work();
                return true;
            }

            if (segments.length === 3 && ((segments[2] === 'buyer-link-access' && ['GET','POST'].includes(method)) || (segments[2] === 'buyer-checkout-preview' && method === 'GET'))) {
                if (!await requireAdmin(req,res)) return true;
                if(channel.dataAdapter!=='platform')throw buyerInputError('이 경매에서는 구매자 링크를 관리할 수 없어요.',409);
                const body=method==='POST'?await readJson(req):{},itemId=cleanText(body.itemId||url.searchParams.get('itemId'),64);
                const work=async()=>{
                    const current=(await loadCatalog()).channels.find(c=>c.id===channelId);
                    const item=await repository.getRecord(channelId,'item',itemId);
                    if(!current||!item||!isSoldItem(item))throw buyerInputError('낙찰 개체를 찾을 수 없어요.',404);
                    const phone=storedWinnerPhone(item)||(current.status==='archived'?'':await resolveWinnerPhone(item,bandMembership));
                    if(!phone)throw buyerInputError('낙찰 기록에서 구매자 번호를 확인할 수 없어요.',422);
                    const subject=await buyerLinkSubject(channelId,phone,item);
                    if(segments[2]==='buyer-checkout-preview'){
                         const context=await buyerBundleContext({v:2,...subject,itemId},{operatorAccess:true,allowArchived:true});
                        if(!context)throw buyerInputError('구매자 내역을 찾을 수 없어요.',404);
                        const focus=url.searchParams.has('deskVendor') ? require('./operator-round-desk').focus(
                            context,itemId,url.searchParams.get('deskVendor'),url.searchParams.get('archive')||'',buyerDisplayName
                        ) : null;
                        const preview=await buyerShippingPayload(context);
                        if(focus)preview.deskBuyer=focus;
                        replyJson(res,200,preview,{'Cache-Control':'no-store, private'});return;
                    }
                    if(method==='POST'&&['rotate','renew'].includes(body.action)&&!['active','archived'].includes(current.status))throw buyerInputError('진행 중이거나 보관된 경매에서 링크를 발급·연장할 수 있어요.',409);
                    const result=method==='POST'?await buyerLinkAccess.change(subject,body):await buyerLinkAccess.describe(subject);
                    replyJson(res,200,{...result,url:result.code?buyerCheckoutUrl(req,result.code).toString():'',buyer:{name:buyerDisplayName(item),phoneLast4:phone.slice(-4)},channel:{id:channelId,name:current.name}});
                };
                if(method==='POST')await withMutationLock('channel:'+channelId,work);else await work();
                return true;
            }

            if (segments.length === 3 && segments[2] === 'buyer-shipping-link' && method === 'POST') {
                if (!await requireAdmin(req, res)) return true;
                if (channel.dataAdapter !== 'platform') {
                    replyJson(res, 409, { error: '구매자 배송 링크는 신규 채널 자료에서 사용할 수 있습니다.' });
                    return true;
                }
                const body = await readJson(req);
                const itemId = cleanText(body.itemId, 64);
                const item = await repository.getRecord(channelId, 'item', itemId);
                if (!item || !isSoldItem(item)) {
                    replyJson(res, 404, { error: '낙찰 개체를 찾을 수 없습니다.' });
                    return true;
                }
                const phone = storedWinnerPhone(item) || await resolveWinnerPhone(item, bandMembership);
                const vendorKey = vendorKeyForItem(item);
                if (!phone) {
                    replyJson(res, 422, { error: '낙찰자 전화번호가 없어 문자를 준비할 수 없습니다.' });
                    return true;
                }
                if (!vendorKey) {
                    replyJson(res, 422, { error: '개체의 업체 정보가 없어 배송 묶음을 만들 수 없습니다.' });
                    return true;
                }
                const prepared = await prepareBuyerCheckoutLink(req, channelId, phone,item);
                const { payload: tokenPayload, code: shortCode, url: buyerUrl } = prepared;
                const name = buyerDisplayName(item);
                const vendorName = cleanText(item.vendorName || (await repository.getRecord(channelId, 'vendor', item.vendorId))?.name || '업체', 80);
                const context = await buyerBundleContext(tokenPayload);
                if (!context) {
                    replyJson(res, 404, { error: '구매자 배송 묶음을 찾을 수 없습니다.' });
                    return true;
                }
                const payload = await buyerShippingPayload(context);
                const sms = buyerShippingSms({ name, vendorName, context, payload, buyerUrl });
                replyJson(res, 200, {
                    phone,
                    url: buyerUrl.toString(),
                    code: shortCode,
                    expiresAt: new Date(Date.now() + BUYER_SHIPPING_TOKEN_TTL_MS).toISOString(),
                    messageMode: sms.mode,
                    itemSummary: sms.itemSummary,
                    message: sms.message
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'checkout-test' && method === 'POST') {
                if (!await requireAdmin(req,res)) return true;
                const body=await readJson(req);
                const vendor=await vendorDirectory.find(channelId,cleanText(body.vendorId,64));
                if(!vendor || channelId.startsWith('checkout-test-')) { replyJson(res,422,{error:'운영 채널의 업체를 선택해 주세요.'});return true; }
                const testId='checkout-test-'+crypto.createHash('sha256').update(channelId+':'+vendor.id).digest('hex').slice(0,16);
                await withMutationLock('checkout-test-create',async()=>{
                    const current=await loadCatalog();
                    if(!current.channels.some(c=>c.id===testId)) {
                        const testChannel=normalizeChannel({id:testId,name:'[테스트·입금 금지] '+vendor.name,status:'active',dataAdapter:'platform',features:{broadcast:false,shipping:true},shippingDefaults:{...channel.shippingDefaults,pickupLocations:channel.shippingDefaults?.pickupLocations?.length?channel.shippingDefaults.pickupLocations:['테스트 직접수령']}});
                        await repository.saveCatalog([...current.channels,testChannel],current.version);
                    }
                    if(!await repository.getRecord(testId,'vendor','test-vendor'))await repository.upsertRecord(testId,'vendor',{
                        ...vendor,id:'test-vendor',channelId:testId,directoryId:undefined,name:'[테스트] '+vendor.name,
                        phone:'01049278600',bankName:'테스트 은행 (입금 금지)',bankAccount:'000-000-000000',bankHolder:'실제 입금 금지',paymentMethods:['bank_transfer','card'],cardEnabled:true
                    });
                    if(!await repository.getRecord(testId,'item','test-item'))await repository.upsertRecord(testId,'item',{
                        id:'test-item',channelId:testId,name:'TEST-01 (입금 금지)',lotNumber:1,vendorId:'test-vendor',vendorName:'[테스트] '+vendor.name,status:'sold',soldPrice:100000,winnerName:'테스트 구매자',winnerPhone:'01049278600'
                    });
                    const buyer=await prepareBuyerCheckoutLink(req,testId,'01049278600');
                    const seller=await prepareVendorCheckoutLink(req,testId,'test-vendor');
                    replyJson(res,200,{buyerUrl:buyer.url.toString(),vendorUrl:seller.url.toString(),channelId:testId,message:'실제 페이지·서버 저장을 사용합니다. 문자 자동 발송은 꺼져 있으며 실제 입금은 하지 마세요.'});
                });return true;
            }

            if (segments.length === 3 && segments[2] === 'vendor-directory') {
                if (!await requireAdmin(req,res)) return true;
                if (method === 'GET') {
                    const directory=await vendorDirectory.read();
                    replyJson(res,200,{profiles:directory.profiles.map(p=>({id:p.id,name:p.info.name,phone:p.info.phone||'',revision:p.revision,members:p.members}))});return true;
                }
                if (method === 'POST') {
                    const body=await readJson(req);
                    if(body.profileId&&body.existingVendorId){
                        await withMutationLock('channel:'+channelId,async()=>{
                            const vendorId=cleanText(body.existingVendorId,64),profileId=cleanText(body.profileId,80),target=await vendorDirectory.profileFor(channelId,vendorId);
                            const work=()=>vendorDirectory.attachExisting(profileId,channelId,vendorId,{expectedRevision:body.expectedRevision,expectedTargetProfileId:body.expectedTargetProfileId});
                            const result=target&&target.id!==profileId?await vendorEntries.withOwnerLock(target.id,work):await work();
                            await touchVendorChannels(channelId,vendorId);replyJson(res,200,{result});
                        });return true;
                    }
                    const result=body.profileId ? await vendorDirectory.attach(cleanText(body.profileId,80),channelId) : await vendorDirectory.enroll(channelId,cleanText(body.vendorId,64));
                    await touchVendorChannels(channelId,result.vendorId||body.vendorId);replyJson(res,200,{result});return true;
                }
            }

            if (segments.length === 3 && segments[2] === 'rtb-broadcast-date' && method === 'PUT') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                const result = await withMutationLock('channel:' + channelId, async () => {
                    const fresh = await loadCatalog();
                    const saved = await RtbBroadcast.saveDate(repository, fresh, channelId, body, isSoldItem);
                    if (saved.version !== fresh.version) {
                        touchChannel(channelId);
                        touchCheckout(channelId);
                    }
                    return saved;
                });
                replyJson(res, 200, result);
                return true;
            }
            if (segments.length === 3 && segments[2] === 'entry-policy' && ['GET','PUT'].includes(method)) {
                if(!await requireAdmin(req,res))return true;
                if(method==='GET'){replyJson(res,200,await vendorEntries.policy(channel));return true;}
                const body=await readJson(req);
                await withMutationLock(`channel:${channelId}`,async()=>{
                    const fresh=(await loadCatalog()).channels.find(row=>row.id===channelId),current=await vendorEntries.policy(channelId);
                    if(!fresh||fresh.dataAdapter!=='platform'||typeof body.open!=='boolean'||(body.open&&!['active','draft'].includes(fresh.status)))throw buyerInputError('출품 접수 상태를 확인해 주세요.');
                    if(body.expectedRevision!==current.revision)throw buyerInputError('접수 상태가 변경됐어요. 다시 확인해 주세요.',409);
                    const workflow=require('./auction-workflow').normalize(body,require('./auction-workflow').fromPolicy(current,fresh));
                    if(channelId==='national-cre'&&workflow.closesAt)throw buyerInputError('전국크레자랑 마감은 방송일별로 설정해 주세요.',422);
                    const morphStandard=Object.hasOwn(body,'morphStandard')?body.morphStandard:current.morphStandard;
                    if(morphStandard!=null&&!['','rtb-v1'].includes(morphStandard))throw buyerInputError('모프 입력 규격을 확인해 주세요.',422);
                    // Panel roles belong to one episode. Intake/fulfillment updates must preserve them.
                    const panelOnlyVendorIds=Object.hasOwn(body,'panelOnlyVendorIds')?body.panelOnlyVendorIds:current.panelOnlyVendorIds||[];
                    const panelVendorIds=Object.hasOwn(body,'panelVendorIds')?body.panelVendorIds:current.panelVendorIds||[];
                    if(Object.hasOwn(body,'panelOnlyVendorIds')||Object.hasOwn(body,'panelVendorIds')){
                        if((Object.hasOwn(body,'panelOnlyVendorIds')&&!RtbBroadcast.isRtb(fresh))||
                            channelId==='national-cre'||fresh.nationalRound||
                            [panelOnlyVendorIds,panelVendorIds].some(ids=>!Array.isArray(ids)||ids.length>100))
                            throw buyerInputError('이번 방송의 패널 배정을 확인해 주세요.',422);
                        const ids=[...panelOnlyVendorIds,...panelVendorIds];
                        const eligible=new Set((await vendorDirectory.list(channelId)).filter(v=>v.active!==false&&!v.deletedAt).map(v=>v.id));
                        if(new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!id||id!==id.trim()||!eligible.has(id)))
                            throw buyerInputError('이번 방송의 참여 업체 중에서 패널을 선택해 주세요.',422);
                    }
                    const result={id:'entry-policy',open:body.open,...workflow,...(morphStandard?{morphStandard}:{}),revision:current.revision+1,updatedAt:new Date().toISOString()};
                    // Editing fulfillment before setting a broadcast date must not
                    // convert a missing schedule into an explicit manual closure.
                    if(body.keepIntake===true){
                        const prior=await repository.getRecord(channelId,'setting','entry-policy');
                        if(require('./vendor-intake-window').followsSchedule(prior)){
                            delete result.open;
                            result.intakeMode='schedule';
                        }else result.open=prior.open===true;
                    }
                    if(panelOnlyVendorIds.length)result.panelOnlyVendorIds=panelOnlyVendorIds;
                    if(panelVendorIds.length)result.panelVendorIds=panelVendorIds;
                    await repository.upsertRecord(channelId,'setting',result);touchCheckout(channelId);
                    if(body.keepIntake===true){replyJson(res,200,await vendorEntries.policy(fresh));return;}
                    replyJson(res,200,RtbBroadcast.isRtb(fresh)&&!result.morphStandard?{...result,morphStandard:'rtb-v1'}:result);
                });return true;
            }
            if (segments[2]==='entries' && ((segments.length===3&&method==='GET')||(segments.length===4&&['review','batch'].includes(segments[3])&&method==='POST'))) {
                if(!await requireAdmin(req,res))return true;
                if(channel.dataAdapter!=='platform')throw buyerInputError('플랫폼 경매에서 출품을 관리할 수 있습니다.',409);
                if(method==='GET'){
                    const vendors=await vendorDirectory.list(channelId),groups=[];
                    for(const vendor of vendors){const profile=await vendorDirectory.profileFor(channelId,vendor.id);if(!profile)continue;
                        const state=await vendorEntries.read({channel,vendor,profile,catalog});
                        groups.push({...state,vendor:{id:vendor.id,name:vendor.name,groupId:vendor.groupId||'',teamName:vendor.teamName||''},entries:state.entries.filter(entry=>entry.channelId===channelId)});
                    }
                    const scope=await EntryAuctionScope.resolve(repository,catalog,channel,url.searchParams.get('broadcastDate'));
                    const items=scope.channel?await repository.listRecords(scope.channel.id,'item'):[];
                    const selected=scope.date?items.filter(i=>!i.attributes?.roundTargetChannelId&&OperationRounds.itemDate(i)===scope.date):AuctionRounds.currentItems(items);
                    const allocation=selected.map(item=>({id:item.id,entryId:item.attributes?.vendor_entry?.entryId||'',code:item.attributes?.displayNumber||item.name,order:Number(item.lotNumber)||0,startPrice:Number(item.startPrice)||0,groupId:item.groupId||'',teamName:item.teamName||'',status:item.status,updatedAt:item.updatedAt||''}));
                    // Existing imported rounds retain their item IDs; only the response links
                    // canonical submissions to those copies. Reading never migrates records.
                    if(scope.channel?.id!==channelId)for(const group of groups)for(const entry of group.entries){
                        const linked=selected.find(i=>i.attributes?.roundSource?.channelId===channelId&&i.attributes.roundSource.itemId===entry.itemId);
                        if(linked){entry.itemId=linked.id;entry.lot=linked.attributes?.displayNumber||linked.name;}
                    }
                    const rtbBroadcast = RtbBroadcast.summary(channel, catalog.version, vendors);
                    replyJson(res,200,{channel:{id:channelId,name:channel.name,status:channel.status,groups:(scope.channel?.groups||channel.groups||[]).map(group=>({id:group.id,name:group.name}))},auctionTarget:EntryAuctionScope.publicScope(scope),policy:await vendorEntries.policy(channel),allocation,groups,rtbBroadcast});return true;
                }
                const body=await readJson(req);
                // Same root -> round lock order as round preparation. The target status
                // and membership are read again after taking the target auction lock.
                await withMutationLock(`channel:${channelId}`,async()=>{
                    const firstCatalog=await loadCatalog(),first=firstCatalog.channels.find(c=>c.id===channelId);
                    if(!first)throw buyerInputError('경매를 다시 선택해 주세요.',404);
                    const scope=await EntryAuctionScope.resolve(repository,firstCatalog,first,body.broadcastDate);
                    const assignment=segments[3]==='batch'||['approve','renumber','unassign'].includes(body.type);
                    const target=assignment?EntryAuctionScope.assignmentChannel(scope):first;
                    const work=async()=>{
                        const currentCatalog=await loadCatalog(),fresh=currentCatalog.channels.find(c=>c.id===channelId);
                        if(!fresh)throw buyerInputError('경매를 다시 선택해 주세요.',404);
                        const currentScope=await EntryAuctionScope.resolve(repository,currentCatalog,fresh,body.broadcastDate);
                        const currentTarget=assignment?EntryAuctionScope.assignmentChannel(currentScope):fresh;
                        if(currentTarget.id!==target.id)throw buyerInputError('방송 회차가 변경됐어요. 다시 확인해 주세요.',409);
                        const options={operator:true,auctionChannel:target.id===channelId?null:currentTarget};
                        let result;
                        if(segments[3]==='batch'){
                        const contexts=[];
                        for(const vendorId of new Set((Array.isArray(body.entries)?body.entries:[]).filter(Boolean).map(e=>cleanText(e.vendorId,64)))){
                            const vendor=await vendorDirectory.find(channelId,vendorId),profile=vendor&&await vendorDirectory.profileFor(channelId,vendorId);
                            if(!vendor||!profile)throw buyerInputError('출품 업체를 다시 확인해 주세요.',404);
                            contexts.push({channel:fresh,vendor,profile,catalog:currentCatalog});
                        }
                        result=await vendorEntries.batch(fresh,contexts,body,options);
                        }else{
                            const vendor=await vendorDirectory.find(channelId,cleanText(body.vendorId,64)),profile=vendor?await vendorDirectory.profileFor(channelId,vendor.id):null;
                            if(!vendor||!profile)throw buyerInputError('출품 업체를 다시 확인해 주세요.',404);
                            result=await vendorEntries.command({channel:fresh,vendor,profile,catalog:currentCatalog},body,options);
                        }
                        if(!result.duplicate){touchChannel(channelId);if(target.id!==channelId)touchChannel(target.id);}
                        replyJson(res,200,result);
                    };
                    if(target.id===channelId)await work();else await withMutationLock(`channel:${target.id}`,work);
                });return true;
            }

            if (segments.length === 3 && segments[2] === 'vendor-checkout-link' && method === 'POST') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                const vendors = await vendorDirectory.list(channelId);
                const requested = cleanText(body.vendorKey || body.vendorId || body.vendorName, 80);
                const vendor = vendors.find((entry) => entry.id === requested) || vendors.find((entry) => entry.name === requested);
                if (!vendor) {
                    replyJson(res, 404, { error: '업체를 찾을 수 없습니다.' });
                    return true;
                }
                const prepared = await prepareVendorCheckoutLink(req, channelId, vendor.id || vendor.name);
                const context = await vendorCheckoutContext(prepared.payload);
                replyJson(res, 200, {
                    url: prepared.url.toString(),
                    code: prepared.code,
                    expiresAt: new Date(Date.now() + VENDOR_CHECKOUT_TOKEN_TTL_MS).toISOString(),
                    vendor: { id: vendor.id, name: vendor.name, phone: vendor.phone || '' },
                    summary: context ? (await vendorCheckoutPayload(context)).summary : null
                });
                return true;
            }

            if(segments.length>=3&&segments[2]==='carrier-requests'){
                if(!await requireAdmin(req,res))return true;
                if(segments.length===3&&method==='GET'){
                    const data=await workspace(channelId),focusId=url.searchParams.get('recordId'),focus=focusId?await repository.getRecord(channelId,'carrierrequest',focusId):null;
                    if(focusId&&!focus)throw buyerInputError('이용 신청을 찾을 수 없어요.',404);
                    const anchor=focus?data.items.find(i=>focus.itemIds?.includes(i.id)):null,archiveId=anchor?.auctionArchiveId||url.searchParams.get('archive')||'';
                    const scoped=await OperationRounds.scopedWorkspace(repository,channel,data,archiveId);
                    replyJson(res,200,{archiveId,round:scoped.round,records:await carrierRequests.list(channelId,scoped.items)});return true;
                }
                if(segments.length===4&&method==='POST'){
                    const body=await readJson(req);await withMutationLock('channel:'+channelId,async()=>replyJson(res,200,await carrierRequests.review(channel,segments[3],body)));return true;
                }
            }
            if (segments.length >= 3 && segments[2] === 'checkout-changes') {
                if(!await requireAdmin(req,res))return true;
                if(segments.length===3 && method==='GET'){
                    const records=(await repository.listRecords(channelId,'checkoutchange')).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
                    const data=await workspace(channelId),focusId=url.searchParams.get('recordId');
                    const focus=focusId?records.find(r=>r.id===focusId):null;
                    if(focusId&&!focus)throw buyerInputError('변경 요청을 찾을 수 없습니다.',404);
                    const anchor=focus?data.items.find(i=>focus.itemIds?.includes(i.id)):null;
                    const archiveId=anchor?.auctionArchiveId||url.searchParams.get('archive')||'';
                    const scoped=await OperationRounds.scopedWorkspace(repository,channel,data,archiveId),ids=new Set(scoped.items.map(i=>i.id));
                    replyJson(res,200,{archiveId,records:records.filter(r=>r.itemIds?.length&&r.itemIds.every(id=>ids.has(id)))});return true;
                }
                if(segments.length===4 && method==='POST'){
                    const body=await readJson(req);
                    await withMutationLock(`channel:${channelId}`,async()=>replyJson(res,200,await reviewCheckoutChange(req,channel,segments[3],body)));
                    return true;
                }
            }
            if (segments.length === 3 && segments[2] === 'buyer-shipping-payment' && method === 'POST') {
                if (!await requireAdmin(req, res)) return true;
                const body = await readJson(req);
                const itemId = cleanText(body.itemId, 64);
                await withMutationLock(`channel:${channelId}`, async () => {
                    const freshChannel = (await repository.getCatalog()).channels.find(c=>c.id===channelId);
                    if (!CheckoutRounds.open(freshChannel)) throw buyerInputError('운영 중인 경매에서만 결제 처리할 수 있습니다.',409);
                    const item = await repository.getRecord(channelId, 'item', itemId);
                    if (!item || !isSoldItem(item)) {
                        replyJson(res, 404, { error: '낙찰 개체를 찾을 수 없습니다.' });
                        return;
                    }
                    const phone = storedWinnerPhone(item) || await resolveWinnerPhone(item, bandMembership);
                    if (!phone) {
                        replyJson(res, 422, { error: '낙찰자 전화번호가 없습니다.' });
                        return;
                    }
                    const tokenPayload = {
                        v: 2,
                        channelId,
                        itemId,
                        phoneHash: sessionKey(phone),
                        expiresAt: Date.now() + BUYER_SHIPPING_TOKEN_TTL_MS
                    };
                    const vendorKey = vendorKeyForItem(item);
                    const context = await buyerBundleContext(tokenPayload,{operatorAccess:true});
                    if (!context) throw buyerInputError('구매자 배송 묶음을 찾을 수 없습니다.', 404);
                    const result = await confirmBuyerPayment(context, body.vendorKey || vendorKey, body.requestId, body, req);
                    replyJson(res, 200, { ...result.payload, duplicate: result.duplicate, notification:result.notification });
                });
                return true;
            }

            if (segments.length === 3 && segments[2] === 'item-sheet') {
                if (!await requireAdmin(req,res)) return true;
                if (method === 'GET') replyJson(res,200,await itemSheetSync.status(channelId));
                else if (method === 'POST') {
                    const body=await readJson(req);
                    replyJson(res,200,body.action==='sync'?await itemSheetSync.sync(channelId):await itemSheetSync.configure(channel,body));
                } else replyJson(res,405,{error:'Method not allowed'});
                return true;
            }

            if (segments.length === 3 && segments[2] === 'dodosi-dispatch') {
                if (!await requireAdmin(req,res)) return true;
                const D=require('./dodosi-routes'),Dispatch=require('./dodosi-dispatch'),cfg=require('./delivery-schedule-core').channelConfig(channel)||{dodosiOrigin:channelId==='jjunine'?'쭌이네':'크레용(대구)',auctionDate:''};
                const data=await deliverySchedules.dodosiRoutes.get(cfg.dodosiOrigin),key='dodosi-dispatch';
                const state=async()=>await repository.getRecord(channelId,'setting',key)||{id:key,channelId,revision:0,sender:{name:'',phone:''},prepared:[]};
                const groups=async()=>Dispatch.build(await workspace(channelId),channelId,data,cfg);
                if(method==='GET'){
                    const list=await groups();
                    let prices=[];
                    if(data?.origin&&deliverySchedules.dodosiQuotes){try{prices=await deliverySchedules.dodosiQuotes.getMany(list.groups.filter(g=>g.quantity<=99).map(g=>({from:data.origin,to:g.destinationId,quantity:g.quantity})));}catch{/* Keep the work table available when rate storage is offline. */}}
                    const priced=list.groups.map(g=>{const p=prices.find(p=>p.to===g.destinationId&&p.quantity===g.quantity);return {...g,cachedQuote:p||null};});
                    replyJson(res,200,{...list,groups:priced,...(await state()),quoteRefreshAt:deliverySchedules.dodosiQuotes?.nextRefreshAt()||'',labelSenderDefault:/^national-cre(?:-|$)/.test(channelId)?{name:'전크자',phone:'01049278600'}:null,broadcastDate:cfg.auctionDate||'',originName:cfg.dodosiOrigin,originId:data?.origin||'',checkedAt:data?.checkedAt||'',fresh:D.fresh(data),discountBp:data?.discountBp??null});
                }
                else if(method==='POST')await withMutationLock(`channel:${channelId}`,async()=>{
                    const body=await readJson(req),saved=await state();
                    if(body.expectedRevision!==saved.revision)throw buyerInputError('다른 창에서 변경됐습니다. 새로고침해 주세요.',409);
                    if(body.action==='save-sender'){
                        const next={...saved,sender:Dispatch.sender(body),revision:saved.revision+1};
                        await repository.upsertRows([{key:channelKey(channelId,'setting',key),value:JSON.stringify(next)}]);replyJson(res,200,next);
                    }else if(['prepare-batch','record-fill','reconcile','reset-input','reset-booking'].includes(body.action)){
                        const Workflow=require('./dodosi-booking-workflow');
                        let result;
                        try{result=Workflow.command(saved,body,(await groups()).groups,{originId:data?.origin,originName:cfg.dodosiOrigin,channelId,sender:body.action==='prepare-batch'?Dispatch.sender(saved.sender):saved.sender,fresh:D.fresh(data),archived:channel.status==='archived'});}
                        catch(error){throw buyerInputError(error.message,error.statusCode||409);}
                        await repository.upsertRows([{key:channelKey(channelId,'setting',key),value:JSON.stringify(result.next)}]);replyJson(res,200,{...result.next,batch:result.batch});
                    }else if(body.action==='prepare'||body.action==='prepare-many'){
                        if(channel.status==='archived')throw buyerInputError('보관된 회차는 접수할 수 없습니다.',409);
                        if(!D.fresh(data))throw buyerInputError('도도시 일정을 먼저 갱신해 주세요.',409);
                        const many=body.action==='prepare-many',ids=many?body.groupIds:[body.groupId];
                        if(!Array.isArray(ids)||!ids.length||ids.length>100||new Set(ids).size!==ids.length)throw buyerInputError('접수할 배송을 다시 선택해 주세요.');
                        const current=(await groups()).groups,selected=ids.map(id=>current.find(g=>g.id===id));
                        const unpaid=body.includeUnpaidGroupIds||[];
                        if(!Array.isArray(unpaid)||new Set(unpaid).size!==unpaid.length||unpaid.some(id=>!ids.includes(id)))throw buyerInputError('직접 선택한 배송을 다시 확인해 주세요.');
                        if(selected.some(g=>!g||(!g.paid&&!unpaid.includes(g.id))||g.schedule.status!=='estimated'))throw buyerInputError('결제·배송정보가 바뀌었거나 일정을 확인해야 합니다. 새로고침해 주세요.',409);
                        const resume=many&&body.resume===true;
                        if(resume){const records=ids.map(id=>saved.prepared.find(r=>r.groupId===id));if(records.some(r=>!r)||new Set(records.map(r=>r.at)).size!==1||saved.prepared.filter(r=>r.at===records[0].at).length!==ids.length)throw buyerInputError('같은 일괄 작업만 이어서 입력할 수 있습니다.',409);}
                        if(many&&!resume&&selected.some(g=>saved.prepared.some(r=>r.groupId===g.id)))throw buyerInputError('이미 입력을 시도한 배송이 포함돼 있습니다. 목록을 새로고침하고 해당 예약서를 먼저 확인해 주세요.',409);
                        const sender=Dispatch.sender(saved.sender);
                        const createdAt=new Date().toISOString(),plans=selected.map(g=>({schema:'creo.dodosi.dispatch.v1',channelId,groupId:g.id,originId:data.origin,originName:cfg.dodosiOrigin,sender,...g,createdAt}));
                        // Preparing is not booking or dispatch. Never changes shipment/payment/notification rows.
                        const next={...saved,revision:saved.revision+1,prepared:[...saved.prepared.filter(r=>!ids.includes(r.groupId)),...ids.map(groupId=>({groupId,at:createdAt,...(unpaid.includes(groupId)?{unpaidManuallySelected:true}:{})}))].slice(-500)};
                        await repository.upsertRows([{key:channelKey(channelId,'setting',key),value:JSON.stringify(next)}]);replyJson(res,200,{...(many?{plans}:{plan:plans[0]}),revision:next.revision});
                    }else throw buyerInputError('지원하지 않는 작업입니다.');
                });
                else replyJson(res,405,{error:'Method not allowed'});
                return true;
            }

            if (segments.length === 3 && segments[2] === 'parge-dispatch') {
                if (!await requireAdmin(req,res)) return true;
                if (method === 'GET') {
                    const scheduleCore=require('./delivery-schedule-core'),cfg=scheduleCore.channelConfig(channel);
                    const specialPickup=/^national-cre(?:-\d{8})?$/.test(channelId)&&!!cfg?.auctionDate&&scheduleCore.weekday(cfg.auctionDate)===1;
                    replyJson(res,200,{records:await pargeDispatch.list(channelId),sender:await pargeDispatch.sender(channelId),shippingPolicy:{specialPickup,auctionDate:cfg?.auctionDate||'',handoverDay:0,arrivalDay:4},combinedCandidates:channelId==='national-cre-20261118'?(await pargeDelay.rows()).map(s=>({phone:s.recipientPhone,name:s.recipientName,shop:s.pargeShop})):[]});
                }
                else if (method === 'POST') replyJson(res,200,{record:await pargeDispatch.command(channelId,await readJson(req))});
                else replyJson(res,405,{error:'Method not allowed'});
                return true;
            }
            const type = segments[2]?.replace(/s$/, '');
            if (segments[2] !== 'archives' && !TYPES.has(type)) {
                replyJson(res, 404, { error: 'Not found' });
                return true;
            }
            if (!await requireAdmin(req, res)) return true;

            if (segments.length === 3 && method === 'POST' && segments[2] !== 'archives') {
                await withMutationLock(`channel:${channelId}`, async () => {
                    const body = await readJson(req);
                    const editorSave=type==='item'?await WorkspaceItemSave.prepare(repository,channelId,'POST',body,body.record?.id):null;
                    if(editorSave?.record){replyJson(res,201,{record:editorSave.record,duplicate:true});return;}
                    if (type === 'item' && body.requireActiveChannel === true) {
                        const activeId = await repository.getActiveChannel();
                        if (activeId !== channelId) {
                            replyJson(res, 409, {
                                error: '현재 운영 채널이 변경되었습니다. 개체 목록을 새로고침해 주세요.',
                                code: 'ACTIVE_CHANNEL_CHANGED',
                                channelId: activeId || ''
                            });
                            return;
                        }
                    }
                    const data = await workspace(channelId);
                    let record = sanitizeRecord(type, body.record);
                    if (type === 'item') {
                        const previous=await repository.getRecord(channelId,'item',record.id);
                        if(editorSave&&previous)throw buyerInputError('이미 등록된 개체입니다. 목록에서 다시 열어 주세요.',409);
                        AuctionRounds.assertCurrent(previous);
                        if(previous?.attributes?.roundTargetChannelId)throw Object.assign(new Error('별도 회차로 가져온 개체의 접수 원본은 덮어쓸 수 없어요.'),{status:409});
                    }
                    if(type==='item')record=require('./auction-settlement').stamp(NationalRounds.assertDate(channel,record),channel);
                    if(editorSave)WorkspaceItemSave.assertScope(channel,data,body,record);
                    if(type==='shipment'){OperationRounds.assertShipmentScope(channel,data,record,body);await assertShipmentNotPending(channelId,record);}
                    if (type === 'item' && body.allocateNextLot === true) {
                        const nextLotNumber = AuctionRounds.nextLot(AuctionRounds.currentItems(data.items));
                        record = { ...record, lotNumber: nextLotNumber };
                    }
                    const errors = validateRecord(type, record, { ...data, groups: channel.groups || [] });
                    if (errors.length) {
                        replyJson(res, 422, { error: errors.join(' '), errors });
                        return;
                    }
                    const saved = editorSave ? await WorkspaceItemSave.commit(repository,channelId,record,editorSave) : type === 'vendor' ? await vendorDirectory.update(channelId,record,body.record?.directoryRevision) : await repository.upsertRecord(channelId, type, record);
                    touchRecord(channelId, type, null, saved);
                    if(type==='vendor')await touchVendorChannels(channelId,saved.id);
                    replyJson(res, 201, { record: saved });
                });
                return true;
            }

            if (segments.length >= 3 && segments[2] === 'archives') {
                if (!await requireAdmin(req, res)) return true;
                if (segments.length === 5 && segments[4] === 'close-round' && method === 'POST') {
                    await withMutationLock(`channel:${channelId}`, async () => {
                        const result = await AuctionRounds.closeRound(repository, channelId, segments[3]);
                        if (!result.duplicate) touchChannel(channelId);
                        replyJson(res, 200, result);
                    });
                    return true;
                }
                if (segments.length === 3 && method === 'GET') {
                    const records = await repository.listRecords(channelId, 'archive');
                    const archives = records
                        .map((record) => publicArchive(record))
                        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
                    replyJson(res, 200, { channelId, archives });
                    return true;
                }
                if (segments.length === 3 && method === 'POST') {
                    const body = await readJson(req);
                    await withMutationLock(`channel:${channelId}`, async () => {
                        const data = AuctionRounds.currentWorkspace(await workspace(channelId));
                        const liveItem = data.items.find((item) => item.status === 'live') || null;
                        if (data.broadcast?.mode === 'live' || liveItem) {
                            replyJson(res, 409, {
                                error: '진행 중인 경매를 종료한 뒤 회차를 저장해 주세요.',
                                code: 'AUCTION_LIVE',
                                itemId: liveItem?.id || data.broadcast?.activeItemId || ''
                            });
                            return;
                        }
                        const sold = data.items.filter((item) => item.status === 'sold' || Number(item.soldPrice) > 0);
                        const record = await repository.upsertRecord(channelId, 'archive', {
                            id: recordId('arc'),
                            title: cleanText(body.title || `${channel.name} ${new Date().toLocaleDateString('ko-KR')}`, 80),
                            createdAt: new Date().toISOString(),
                            itemCount: data.items.length,
                            soldCount: sold.length,
                            totalSoldAmount: sold.reduce((sum, item) => sum + (Number(item.soldPrice) || 0), 0),
                            scoreboardCount: channel.scoreboards?.length || 0,
                            scoreboards: rankingsForChannel(channel, data.items, data.vendors),
                            groups: channel.groups || [],
                            items: data.items
                        });
                        if (activeAudienceSession(data.broadcast)) {
                            await repository.upsertRecord(channelId, 'broadcast', sanitizeBroadcastState({
                                ...data.broadcast,
                                audienceSessionStatus: 'closed',
                                audienceSessionEndedAt: new Date().toISOString()
                            }));
                        }
                        touchChannel(channelId);
                        replyJson(res, 201, { archive: archiveDetail(record) });
                    });
                    return true;
                }
                if (segments.length === 4 && method === 'GET') {
                    const archive = await repository.getRecord(channelId, 'archive', segments[3]);
                    if (!archive) replyJson(res, 404, { error: '회차 기록을 찾을 수 없습니다.' });
                    else replyJson(res, 200, { archive: archiveDetail(archive) });
                    return true;
                }
                if (segments.length === 4 && method === 'DELETE') {
                    await withMutationLock(`channel:${channelId}`, async () => {
                    const archive = await repository.getRecord(channelId, 'archive', segments[3]);
                    if (!archive) replyJson(res, 404, { error: '회차 기록을 찾을 수 없습니다.' });
                    else if (archive.closedAt) replyJson(res, 409, { error: '마감된 회차 기록은 삭제할 수 없습니다.' });
                    else {
                        await repository.deleteRecord(channelId, 'archive', segments[3]);
                        touchChannel(channelId);
                        replyJson(res, 200, { deleted: true });
                    }
                    });
                    return true;
                }
            }

            if (segments.length === 4 && method === 'PUT') {
                await withMutationLock(`channel:${channelId}`, async () => {
                    const body = await readJson(req);
                    const editorSave=type==='item'?await WorkspaceItemSave.prepare(repository,channelId,'PUT',body,segments[3]):null;
                    if(editorSave?.record){replyJson(res,200,{record:editorSave.record,duplicate:true});return;}
                    const current = await repository.getRecord(channelId, type, segments[3]);
                    if (!current) {
                        replyJson(res, 404, { error: '항목을 찾을 수 없습니다.' });
                        return;
                    }
                    const data = await workspace(channelId);
                    let incoming = { ...body.record, id: current.id };
                    if (type === 'item') AuctionRounds.assertCurrent(current);
                    const expectedUpdatedAt = body.expectedUpdatedAt || body.record?.updatedAt;
                    if (type === 'item' && expectedUpdatedAt && expectedUpdatedAt !== current.updatedAt) {
                        const merged=editorSave&&WorkspaceItemSave.rebaseWaiting(channel,current,body,data.broadcast);
                        if(!merged){
                            replyJson(res, 409, { code: 'ITEM_CHANGED', error: '개체 정보가 변경되었습니다. 새로고침 후 다시 저장해 주세요.' });
                            return;
                        }
                        incoming=merged;
                    }
                    // Ordinary item edits must not end a live auction. Older
                    // monitor clients send a full cached record when editing
                    // the name/checklist, and that cache can still say
                    // `waiting`. Auction status changes belong exclusively to
                    // the locked auction-transition route above.
                    if (type === 'item' && current.status === 'live') {
                        incoming.status = 'live';
                    }
                    let record = sanitizeRecord(type, incoming, current);
                    if(type==='item')record=require('./auction-settlement').stamp(NationalRounds.assertDate(channel,record,current),channel,current);
                    if(editorSave)WorkspaceItemSave.assertScope(channel,data,body,record);
                    if(type==='shipment'){OperationRounds.assertShipmentScope(channel,data,current,body);OperationRounds.assertShipmentScope(channel,data,record,body);await assertShipmentNotPending(channelId,current);await assertShipmentNotPending(channelId,record);}
                    if (type === 'item' && current.status === 'live' && audienceCompetitionEnabled(channel)) {
                        const decorated = await decorateCrewartBidLog(channelId, channel, data.broadcast, record);
                        record = decorated.item;
                    }
                    const errors = validateRecord(type, record, { ...data, groups: channel.groups || [] });
                    if (errors.length) {
                        replyJson(res, 422, { error: errors.join(' '), errors });
                        return;
                    }
                    const saved = editorSave ? await WorkspaceItemSave.commit(repository,channelId,record,editorSave,current) : type === 'vendor' ? await vendorDirectory.update(channelId,record,body.record?.directoryRevision) : await repository.upsertRecord(channelId, type, record);
                    touchRecord(channelId, type, current, saved);
                    if(type==='vendor')await touchVendorChannels(channelId,saved.id);
                    replyJson(res, 200, { record: saved });
                });
                return true;
            }

            if (segments.length === 4 && method === 'DELETE') {
                await withMutationLock(`channel:${channelId}`, async () => {
                    const data = await workspace(channelId);
                    const deletedRecord = data[segments[2]]?.find((record) => record.id === segments[3]) || null;
                    if (type === 'item') AuctionRounds.assertCurrent(deletedRecord);
                    if (type === 'item' && (deletedRecord?.status === 'live' || (data.broadcast?.activeItemId === segments[3] && data.broadcast?.mode === 'live'))) {
                        replyJson(res, 409, { error: '진행 중인 경매는 종료하거나 대기로 전환한 후 삭제해 주세요.' });
                        return;
                    }
                    if(type==='shipment')await assertShipmentNotPending(channelId,deletedRecord);
                    if (type === 'vendor') {
                        if(await vendorDirectory.profileFor(channelId,segments[3])) {
                            replyJson(res,409,{error:'공통 업체는 다른 채널과 연결되어 있어 여기서 삭제할 수 없습니다. 비활성화해 주세요.'});return;
                        }
                        const usedByItem = data.items.some((item) => item.vendorId === segments[3]);
                        const usedByShipment = data.shipments.some((shipment) => shipment.vendorId === segments[3]);
                        const usedByBooking = Booking.enabled(channel) && (await booking.read(channel)).state.reservations.some(r=>r.vendorId===segments[3]);
                        if (usedByBooking) {
                            replyJson(res,409,{error:'방송 예약 이력이 있는 업체는 삭제할 수 없습니다. 업체 참여를 중지해 주세요.'});return;
                        }
                        if (usedByItem || usedByShipment) {
                            replyJson(res, 409, { error: '연결된 개체나 배송이 있어 업체를 삭제할 수 없습니다.' });
                            return;
                        }
                    }
                    if (type === 'item' && data.shipments.some((shipment) => shipment.itemId === segments[3])) {
                        replyJson(res, 409, { error: '연결된 배송 정보가 있어 개체를 삭제할 수 없습니다.' });
                        return;
                    }
                    const clearSelection = type === 'item' && data.broadcast?.activeItemId === segments[3];
                    if (clearSelection) await repository.upsertRecord(channelId, 'broadcast', { ...data.broadcast, activeItemId: '', mode: 'standby' });
                    try {
                        await repository.deleteRecord(channelId, type, segments[3]);
                    } catch (error) {
                        if (clearSelection) await repository.upsertRecord(channelId, 'broadcast', data.broadcast);
                        throw error;
                    }
                    touchRecord(channelId, type, deletedRecord, null);
                    replyJson(res, 200, { deleted: true });
                });
                return true;
            }

            replyJson(res, 404, { error: 'Not found' });
            return true;
        } catch (error) {
            logger.error?.('[platform-api]', error.message);
            const status = error.status || (error.code === 'VERSION_CONFLICT' ? 409 : 500);
            const errorHeaders = url.pathname.startsWith('/api/platform/buyer-shipping') || url.pathname.startsWith('/api/platform/buyer-delivery')
                ? buyerCorsHeaders(req)
                : {};
            replyJson(
                res,
                status,
                { error: status === 500 ? '운영 데이터 처리 중 오류가 발생했습니다.' : error.message,
                    ...(status===403&&error.filingLogin?{filingLogin:error.filingLogin}:{}) },
                errorHeaders
            );
            return true;
        }
    }

    async function assertBuyerNotificationLink(channelId,notification) {
        if(['vendor_profile_reminder','vendor_permit_reminder'].includes(notification.templateKey))return profileReminder.assertCurrent(channelId,notification);
        if(notification.templateKey==='buyer_parge_schedule_changed')return pargeDelay.assertCurrent(channelId,notification);
        if(notification.templateKey==='buyer_parge_booking_confirmed')return pargeDispatch.assertNotification(channelId,notification);
        await closingOperations.assertCurrent(channelId,notification);
        if(notification.templateKey==='vendor_join_requested')return vendorAccess.assertNotification(notification);
        if(notification.templateKey==='broadcast_booking_updated') {
            const channel=(await loadCatalog()).channels.find(c=>c.id===channelId);
            if(!channel)throw Object.assign(new Error('예약 채널을 찾을 수 없습니다.'),{code:'BUYER_LINK_INACTIVE'});
            await booking.assertNotification(channel,notification);
            const linkCode=notification.variables?.['#{예약접속코드}']||notification.variables?.예약접속코드;
            const link=await booking.resolveLink(channel,linkCode),vendor=link&&await vendorDirectory.find(channelId,link.vendorId);
            if(!vendor||normalizePhone(vendor.phone)!==normalizePhone(notification.recipientPhone))throw Object.assign(new Error('업체 연락처가 변경되어 이전 알림을 중지했습니다.'),{code:'BUYER_LINK_INACTIVE'});
            return;
        }
        const sale=String(notification.eventKey||'').match(/^sale-v2:([^:]+):([^:]+):(buyer|vendor)$/)
            || (()=>{const m=String(notification.eventKey||'').match(/^retry:([^:]+):([^:]+):[^:]+$/);return m?[m[0],m[1],m[2],'buyer']:null;})();
        if(sale){
            const item=await repository.getRecord(channelId,'item',sale[1]);
            if(item?.status!=='sold'||(LegacySale.operationalId(item)||'legacy')!==sale[2])throw Object.assign(new Error('취소되거나 새로 진행된 낙찰의 이전 알림을 중지했어요.'),{code:'BUYER_LINK_INACTIVE'});
            if(sale[3]==='buyer'&&storedWinnerPhone(item)!==normalizePhone(notification.recipientPhone))throw Object.assign(new Error('낙찰자가 변경되어 이전 수신자 발송을 중지했어요.'),{code:'BUYER_LINK_INACTIVE'});
            const variables=notification.variables||{};
            if(variables['#{낙찰금액}']!==`${Math.max(0,Number(item.soldPrice)||0).toLocaleString('ko-KR')}원`||variables['#{구매자명}']!==buyerDisplayName(item))throw Object.assign(new Error('낙찰 정보가 변경되어 이전 내용의 발송을 중지했어요.'),{code:'BUYER_LINK_INACTIVE'});
        }
        const code=notification.recipientRole==='buyer'?(notification.variables?.['#{접속코드}']||notification.variables?.접속코드):'';
        if(!code)return;
        const token=await resolveBuyerShippingCredential({code}),payload=token&&verifyBuyerShippingToken(token);
        if(!payload||payload.channelId!==channelId||!await buyerLinkAccess.accepts(payload))throw Object.assign(new Error('구매자 링크가 만료되거나 변경되어 발송을 중지했어요.'),{code:'BUYER_LINK_INACTIVE'});
        if (notification.templateKey === 'buyer_card_link_ready' && String(notification.eventKey || '').startsWith('card-link:')) {
            const context = await buyerBundleContext(payload);
            const current = context && ownCheckoutShipments(context).some(row => {
                const item = context.bundleItems.find(item => item.id === row.itemId);
                if (!item || !row.cardLinkRequestId || !row.cardPaymentUrl || row.cardNoticeMethod === 'external' || row.cardLinkCancellationRequired) return false;
                const key = checkoutActionReceiptKey(context, vendorKeyForItem(item), 'card-link', row.cardLinkRequestId);
                return `card-link:${sessionKey(key)}` === notification.eventKey;
            });
            if (!current) throw Object.assign(new Error('변경되거나 취소된 카드 안내의 발송을 중지했어요.'), {code:'BUYER_LINK_INACTIVE'});
        }
    }
    async function vendorEntryPage({code,event='',section=''}={}) {
        if(section==='profile')return '/vendor-entries.html';
        try {
            const credential=await resolveVendorCheckoutCredential({code});
            const context=credential&&await vendorCheckoutContext(credential,event,{preferTodayEntry:true});
            const intake=context&&await vendorIntakeContext(context);
            if(intake&&await booking.cycle.active(intake.channel))return '/vendor-broadcast.html';
        } catch { /* The entry API supplies the normal retry/error screen if storage is unavailable. */ }
        return '/vendor-entries.html';
    }
    return { handle, isAdmin, hasAdminSession, workspace, vendorEntryPage, assertBuyerNotificationLink, cleanupBuyerAuth:buyerAccount.cleanupExpired,
        cleanupTalk:checkoutTalk.cleanup,resolveTalkNotice:checkoutTalk.resolveNotice,talkNoticeDestination:checkoutTalk.noticeDestination,
        cleanupVendorAuth:vendorAccess.cleanupExpired, cleanupTransferDrafts:transferDocuments.cleanupExpired, itemSheetSync };
}

module.exports = {
    CREWART_ROULETTE_OUTCOMES,
    chooseCrewartRouletteMultiplier,
    contributionAmountForItem,
    createPlatformApi,
    crewartAssignmentWeights,
    crewartHouseTotals,
    floorContribution,
    mergeBroadcastConfig,
    readJson,
    sanitizeBroadcastConfigPatch,
    sanitizeRecord,
    validateRecord
};
