// Build: 20260820-hotfix-v37
'use strict';

require('./load-local-env')();

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { redirectVendorNotice } = require('./vendor-notice');
const { applySearchPrivacy } = require('./operator-entry');
const { createBandOAuth } = require('./band-oauth');
const { createBandMembership } = require('./band-membership');
const { createBandMonitorStatusReader } = require('./band-monitor-status');
const { createCrewartSurveyApi } = require('./crewart-survey-api');
const { createCrewartHouseService } = require('./crewart-house-service');
const { createPlatformApi } = require('./platform-api');
const { createCaptureApi } = require('./capture-api');
const { CaptureStorage } = require('./capture-storage');
const { EntryPhotoStorage } = require('./entry-photo-storage');
const { createBroadcastAssetApi } = require('./broadcast-asset-api');
const { BroadcastAssetStorage } = require('./broadcast-asset-storage');
const r2MediaStorage = require('./r2-media-storage').createR2MediaStorage();
const mediaLegacyFallback = process.env.CREO_MEDIA_LEGACY_FALLBACK !== 'false';
const mediaWriteToR2 = process.env.CREO_MEDIA_STORAGE !== 'r2-read';
const publicMedia = require('./public-media').createPublicMedia({ r2: r2MediaStorage,
    supabaseUrl: process.env.SUPABASE_URL, legacyFallback: mediaLegacyFallback });
const { createCdcupRoundsApi } = require('./cdcup-rounds-api');
const { normalizeChannelId } = require('./platform-core');
const { operationalFeatureAvailable } = require('./public/channel-runtime');
const { SupabaseConfigRepository } = require('./platform-repository');
const { SQLitePlatformRepository } = require('./sqlite-platform-repository');
const { CheckoutNotificationService } = require('./checkout-notifications');

const PORT = Number(process.env.PORT || 10000);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.resolve(__dirname, 'public');
const ongStatic = require('./ong-static').createOngStatic(PUBLIC_DIR);
const siteMedia = require('./disk-media-source').createSiteMedia({ r2: r2MediaStorage, directory: PUBLIC_DIR });
// Optional UI split. Leave unset until the web gateway has passed the rollout checks.
const frontendOrigin = process.env.CREO_FRONTEND_ORIGIN ? new URL(process.env.CREO_FRONTEND_ORIGIN) : null;
if (frontendOrigin && (!['http:', 'https:'].includes(frontendOrigin.protocol)
    || frontendOrigin.username || frontendOrigin.password || frontendOrigin.pathname !== '/'
    || frontendOrigin.search || frontendOrigin.hash)) throw new Error('CREO_FRONTEND_ORIGIN must be an origin');
const GOOGLE_OAUTH_CLIENT_ID = String(process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.GOOGLE_SHEETS_CLIENT_ID || '').trim();
const bandOAuth = createBandOAuth();
let platformApi;
const bandDirectory = new (require('./band-directory-registry').BandDirectoryRegistry)({
    isAdmin: (req) => platformApi?.isAdmin(req) || false
});
const bandMembership = createBandMembership({
    directory: bandDirectory,
    isAdmin: (req) => platformApi?.isAdmin(req) || false
});
const readBandMonitorStatus = createBandMonitorStatusReader();
const supabasePlatformRepository = new SupabaseConfigRepository();
const platformStorageMode = String(process.env.CREO_PLATFORM_STORAGE || 'sqlite').toLowerCase();
const platformRepository = platformStorageMode === 'supabase'
    ? supabasePlatformRepository
    : new SQLitePlatformRepository({
        mirror: process.env.CREO_SUPABASE_MIRROR_ENABLED === 'false' ? null : supabasePlatformRepository
    });
const crewartHouseService = createCrewartHouseService({
    repository: supabasePlatformRepository,
    secret: bandMembership.config.sessionSecret
});
const checkoutNotificationService = new CheckoutNotificationService({
    repository: platformRepository,
    beforeSend:(channelId, notification)=>notification.templateKey==='shipping_data_refresh_failed'
        ? deliverySchedules.assertAlertCurrent(notification) : platformApi.assertBuyerNotificationLink(channelId, notification),
    resolveTalk:(channelId, notification)=>platformApi.resolveTalkNotice(channelId, notification)
});
const deliverySchedules = require('./delivery-schedule-service').createDeliveryScheduleService({ repository: platformRepository, notificationService: checkoutNotificationService });
const entryPhotoStorage = new EntryPhotoStorage({
    supabaseUrl: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    bucket: process.env.CREO_ENTRY_PHOTO_BUCKET || 'auction-entry-photos',
    r2: r2MediaStorage, legacyFallback: mediaLegacyFallback, writeToR2: mediaWriteToR2
});
const broadcastAssetStorage = new BroadcastAssetStorage({ r2: r2MediaStorage, legacyFallback: mediaLegacyFallback, writeToR2: mediaWriteToR2 });
platformApi = createPlatformApi({
    vendorAccessSecret: require('./vendor-access-secret').vendorAccessSecret({repository:platformRepository}),
    repository: platformRepository,
    crewartHouseService,
    bandMembership,
    notificationService: checkoutNotificationService,
    deliverySchedules,
    legacyShippingHistory: require('./shipping-destination-history').createLegacyShippingHistory({repository:supabasePlatformRepository}),
    entryPhotoStorage,
    vendorLogoStorage:broadcastAssetStorage,
    mediaUrlReplacer: publicMedia.replacer,
    entryPhotoMaxBytes: Number(process.env.CREO_ENTRY_PHOTO_VENDOR_MAX_BYTES) || 100000000
});
const operatorEntry = require('./operator-entry').createOperatorEntry({isAuthenticated:platformApi.hasAdminSession,frontendOrigin});
const captureStorage = new CaptureStorage({ r2: r2MediaStorage, legacyFallback: mediaLegacyFallback, writeToR2: mediaWriteToR2 });
const captureApi = createCaptureApi({
    repository: platformRepository,
    storage: captureStorage,
    isAdmin: platformApi.isAdmin
});
const broadcastAssetApi = createBroadcastAssetApi({
    storage: broadcastAssetStorage,
    isAdmin: platformApi.isAdmin
});
const operatorDrive = new (require('./operator-drive').OperatorDrive)({repository:platformRepository,
    storage:mediaWriteToR2 ? require('./operator-drive-storage').createDriveStorage(r2MediaStorage) : null});
const operatorDriveApi = require('./operator-drive-api').createDriveApi({
    drive: operatorDrive,
    isAdmin:platformApi.isAdmin
});
const desktopReleaseApi = require('./desktop-releases').createDesktopReleaseApi({drive:operatorDrive,isAdmin:platformApi.isAdmin});
const cdcupRoundsApi = createCdcupRoundsApi({
    repository: supabasePlatformRepository,
    isAdmin: platformApi.isAdmin
});
const crewartSurveyApi = createCrewartSurveyApi({
    repository: supabasePlatformRepository,
    bandMembership,
    crewartHouseService,
    isAdmin: platformApi.isAdmin,
    defaultAcceptingResponses: false
});

const SECURITY_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

const CONTENT_TYPES = {
    '.avif': 'image/avif',
    '.css': 'text/css; charset=utf-8',
    '.gif': 'image/gif',
    '.htm': 'text/html; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.ogg': 'audio/ogg',
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.svg': 'image/svg+xml; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.wasm': 'application/wasm',
    '.webm': 'video/webm',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2'
};

function writeHeaders(res, status, headers = {}) {
    res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
}

function send(res, status, body, contentType, headers = {}) {
    const payload = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
    writeHeaders(res, status, {
        'Content-Type': contentType,
        'Content-Length': payload.length,
        'Cache-Control': 'no-store',
        ...headers
    });
    res.end(payload);
}

function sendJson(res, status, value) {
    send(res, status, JSON.stringify(value, publicMedia.replacer), 'application/json; charset=utf-8');
}

function cacheControlFor(filePath) {
    const extension = path.extname(filePath).toLowerCase();
    if (['.html', '.htm', '.json', '.js', '.css'].includes(extension)) {
        return 'no-cache';
    }
    if (/\.(?:avif|gif|ico|jpe?g|mp4|ogg|png|svg|webm|webp|woff2?)$/i.test(extension)) {
        return 'public, max-age=604800, stale-while-revalidate=86400';
    }
    return 'public, max-age=86400, stale-while-revalidate=3600';
}

function safePublicPath(urlPathname) {
    let pathname;
    try {
        pathname = decodeURIComponent(urlPathname);
    } catch {
        return null;
    }
    if (pathname.includes('\0') || pathname.split('/').some((part) => part === '..')) return null;
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const candidate = path.resolve(PUBLIC_DIR, relative);
    if (candidate !== PUBLIC_DIR && !candidate.startsWith(`${PUBLIC_DIR}${path.sep}`)) return null;
    return candidate;
}

function parseRange(value, size) {
    const match = String(value || '').match(/^bytes=(\d*)-(\d*)$/);
    if (!match) return null;
    let start = match[1] ? Number(match[1]) : null;
    let end = match[2] ? Number(match[2]) : null;
    if (start === null && end === null) return null;
    if (start === null) {
        const suffixLength = Math.min(end, size);
        start = size - suffixLength;
        end = size - 1;
    } else {
        end = end === null ? size - 1 : Math.min(end, size - 1);
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= size) {
        return null;
    }
    return { start, end };
}

async function operationalChannelError(url, feature) {
    if (!url.searchParams.has('channel')) return '';
    const requestedId = normalizeChannelId(url.searchParams.get('channel'));
    const catalog = await platformRepository.getCatalog();
    const requested = catalog.channels.find((channel) => channel.id === requestedId);
    if (operationalFeatureAvailable(requested, feature)) return '';
    return requested
        ? '이 채널에서는 현재 해당 운영 기능을 사용할 수 없습니다.'
        : '요청한 채널을 찾을 수 없습니다. 메인에서 채널을 다시 선택해 주세요.';
}

async function serveStatic(req, res, url) {
    let filePath = safePublicPath(url.pathname);
    if (!filePath) return false;

    let stat;
    try {
        stat = ongStatic.bundle(filePath) || await fsp.stat(filePath);
        if (stat.isDirectory()) {
            filePath = path.join(filePath, 'index.html');
            stat = await fsp.stat(filePath);
        }
    } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
        throw error;
    }
    if (!stat.isFile()) return false;

    if (frontendOrigin && frontendOrigin.host !== req.headers.host) {
        // Use the original short link, not its internal HTML alias. Never accept a request-supplied origin.
        const original = new URL(req.url, 'http://localhost');
        const destination = new URL(frontendOrigin);
        destination.pathname = original.pathname;
        destination.search = original.search;
        writeHeaders(res, 307, { Location: destination.href, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
        res.end();
        return true;
    }

    const mediaLocation = !ongStatic.bundle(filePath) && await siteMedia.view(filePath, stat, req.method);
    if (mediaLocation) {
        writeHeaders(res, 307, { Location: mediaLocation, 'Cache-Control': 'private, max-age=60', 'Referrer-Policy': 'no-referrer' });
        res.end();
        return true;
    }

    const page = ongStatic.page(filePath);
    const size = page ? page.body.length : stat.size;
    const etag = page?.etag || `W/\"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}\"`;
    const commonHeaders = {
        'Accept-Ranges': 'bytes',
        'Cache-Control': ongStatic.assetCache(url) || cacheControlFor(filePath),
        'Content-Type': CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        ETag: etag,
        'Last-Modified': stat.mtime.toUTCString()
    };
    const relativePublicPath = path.relative(PUBLIC_DIR, filePath).split(path.sep).join('/');
    if (relativePublicPath === 'cam.html' || relativePublicPath === 'cam/index.html') {
        commonHeaders['Permissions-Policy'] = 'camera=(self), microphone=(self), geolocation=()';
    }

    if (!req.headers.range && req.headers['if-none-match'] === etag) {
        writeHeaders(res, 304, commonHeaders);
        res.end();
        return true;
    }

    let start = 0;
    let end = size - 1;
    let status = 200;
    if (req.headers.range) {
        const range = parseRange(req.headers.range, size);
        if (!range) {
            writeHeaders(res, 416, { ...commonHeaders, 'Content-Range': `bytes */${size}` });
            res.end();
            return true;
        }
        ({ start, end } = range);
        status = 206;
        commonHeaders['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }
    commonHeaders['Content-Length'] = end - start + 1;
    writeHeaders(res, status, commonHeaders);
    if (req.method === 'HEAD') {
        res.end();
        return true;
    }

    if (page) {
        res.end(page.body.subarray(start, end + 1));
        return true;
    }
    await new Promise((resolve, reject) => {
        const stream = fs.createReadStream(filePath, { start, end });
        stream.once('error', reject);
        res.once('finish', resolve);
        res.once('close', resolve);
        stream.pipe(res);
    });
    return true;
}

const server = http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
        applySearchPrivacy(res,url);
        if (redirectVendorNotice(req.method, url, res)) return;
        if (await bandDirectory.handle(req, res, url)) return;

        if (url.pathname.startsWith('/api/band-oauth/')) {
            if (await bandOAuth.handle(req, res, url)) return;
            sendJson(res, 404, { error: 'Not found' });
            return;
        }

        if (url.pathname.startsWith('/api/band-membership/')) {
            if (await bandMembership.handle(req, res, url)) return;
            sendJson(res, 404, { error: 'Not found' });
            return;
        }

        if (url.pathname === '/api/band-monitor/status' && req.method === 'GET') {
            sendJson(res, 200, {
                ok: true,
                now: new Date().toISOString(),
                monitor: await readBandMonitorStatus()
            });
            return;
        }

        if (url.pathname.startsWith('/api/crewart-survey/')) {
            if (await crewartSurveyApi.handle(req, res, url)) return;
            sendJson(res, 404, { error: 'Not found' });
            return;
        }

        if (url.pathname.startsWith('/api/cdcup/rounds/')) {
            if (await cdcupRoundsApi.handle(req, res, url)) return;
            sendJson(res, 404, { error: 'Not found' });
            return;
        }

        if (await publicMedia.handle(req, res, url)) return;

        if (url.pathname.startsWith('/api/capture/')) {
            if (await captureApi.handleApi(req, res, url)) return;
            sendJson(res, 404, { error: 'Not found' });
            return;
        }

        if (await operatorDriveApi(req, res, url)) return;
        if (await desktopReleaseApi(req, res, url)) return;

        if (url.pathname.startsWith('/api/platform/')) {
            if (await platformApi.handle(req, res, url)) return;
        }

        if (url.pathname.startsWith('/api/broadcast-assets/')) {
            if (await broadcastAssetApi.handle(req, res, url)) return;
        }

        if (url.pathname.startsWith('/capture/')) {
            if (await captureApi.handleSharePage(req, res, url)) return;
        }

        if ((req.method === 'GET' || req.method === 'HEAD') && (url.pathname === '/favicon.ico' || url.pathname === '/favicon.svg')) {
            const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#12151a"/><text x="16" y="22" text-anchor="middle" font-family="system-ui,sans-serif" font-size="18" font-weight="800" fill="#dfb55f">C</text></svg>';
            const payload = Buffer.from(icon, 'utf8');
            writeHeaders(res, 200, {
                'Content-Type': 'image/svg+xml; charset=utf-8',
                'Content-Length': payload.length,
                'Cache-Control': 'public, max-age=86400'
            });
            res.end(req.method === 'HEAD' ? undefined : payload);
            return;
        }

        if (url.pathname === '/health' && req.method === 'GET') {
            let platform;
            try { platform = await platformRepository.health(); }
            catch (error) { platform = { ok: false, error: error.message }; }
            sendJson(res, 200, {
                ok: true,
                service: 'creo',
                publicSiteReady: true,
                bandOAuthConfigured: bandOAuth.config.configured,
                bandMembershipConfigured: bandMembership.config.configured,
                bandMonitor: await readBandMonitorStatus(),
                bandDirectory: bandDirectory.status(),
                platform,
                capture: captureStorage.health(),
                broadcastAssets: broadcastAssetStorage.health(),
                checkoutNotifications: checkoutNotificationService.health(),
                now: new Date().toISOString()
            });
            return;
        }

        if (
            (req.method === 'GET' || req.method === 'HEAD')
            && url.pathname === '/crewart-survey-manager.html'
        ) {
            writeHeaders(res, 308, {
                Location: '/crewart-survey.html',
                'Cache-Control': 'no-store'
            });
            res.end();
            return;
        }

        if (url.pathname === '/api/google-sheets/config' && req.method === 'GET') {
            sendJson(res, 200, {
                configured: Boolean(GOOGLE_OAUTH_CLIENT_ID),
                clientId: GOOGLE_OAUTH_CLIENT_ID
            });
            return;
        }

        if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/hatch-lab') {
            if (await serveStatic(req, res, new URL('/vendor-access.html', url))) return;
        }
        const talkButton = /^\/([wd])\/(tc_[a-zA-Z0-9_-]{20})$/.exec(url.pathname);
        if ((req.method === 'GET' || req.method === 'HEAD') && talkButton) {
            const buyer = talkButton[1] === 'd';
            const target = await platformApi.talkNoticeDestination(buyer ? 'buyer' : 'vendor', talkButton[2]);
            if (!target) {
                send(res, 410, buyer ? '처음 받으신 낙찰 안내 링크에서 대화를 확인해 주세요.' :
                    '업체 페이지에 로그인해 대화를 확인해 주세요.', 'text/plain; charset=utf-8');
                return;
            }
            writeHeaders(res, 302, { Location: target, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
            res.end();
            return;
        }
        const buyerShippingShortMatch = /^\/s\/([A-Za-z0-9_-]{8,24})$/.exec(url.pathname);
        if ((req.method === 'GET' || req.method === 'HEAD') && /^\/o\/[A-Za-z0-9_-]{24}$/.test(url.pathname)) {
            if (await serveStatic(req,res,new URL('/organizer-shipping.html',url))) return;
        }
        if ((req.method === 'GET' || req.method === 'HEAD') && buyerShippingShortMatch) {
            const buyerPageUrl = new URL('/buyer-shipping.html', url);
            if (await serveStatic(req, res, buyerPageUrl)) return;
        }

        const buyerDeliveryShortMatch = /^\/d\/([A-Za-z0-9_-]{8,24})$/.exec(url.pathname);
        if ((req.method === 'GET' || req.method === 'HEAD') && buyerDeliveryShortMatch) {
            const buyerPageUrl = new URL('/buyer-shipping.html', url);
            if (await serveStatic(req, res, buyerPageUrl)) return;
        }

        if ((req.method === 'GET' || req.method === 'HEAD') && /^\/r\/[A-Za-z0-9_-]{24}$/.test(url.pathname)) {
            if (await serveStatic(req, res, new URL('/vendor-bookings.html', url))) return;
        }

        const vendorCheckoutShortMatch = /^\/v\/([A-Za-z0-9_-]{8,24})$/.exec(url.pathname);
        if ((req.method === 'GET' || req.method === 'HEAD') && vendorCheckoutShortMatch) {
            const vendorPageUrl = new URL('/vendor-checkout.html', url);
            if (await serveStatic(req, res, vendorPageUrl)) return;
        }

        const operatorChangeShortMatch = /^\/w\/(?:op|ds)_[A-Za-z0-9_-]{16}$/.test(url.pathname);
        if ((req.method === 'GET' || req.method === 'HEAD') && operatorChangeShortMatch) {
            if (await serveStatic(req, res, new URL('/checkout-changes.html', url))) return;
        }
        const vendorStatusShortMatch = /^\/w\/([A-Za-z0-9_-]{8,24})$/.exec(url.pathname);
        if ((req.method === 'GET' || req.method === 'HEAD') && vendorStatusShortMatch) {
            const page=await platformApi.vendorEntryPage({code:vendorStatusShortMatch[1],event:url.searchParams.get('event')||'',section:url.searchParams.get('section')||''});
            const vendorPageUrl = new URL(page, url);
            if (await serveStatic(req, res, vendorPageUrl)) return;
        }

        const operationalFeature = new Map([
            ['/broadcast-studio.html', 'broadcast'],
            ['/shipping.html', 'shipping'],
            ['/shipping-status.html', 'shipping'],
            ['/shipping-rates.html', 'shipping']
        ]).get(url.pathname);
        if ((req.method === 'GET' || req.method === 'HEAD') && operationalFeature) {
            let channelError = '';
            try { channelError = await operationalChannelError(url, operationalFeature); }
            catch (error) { console.error('[server] channel canonicalization failed:', error.message); }
            if (channelError) {
                if (String(req.headers.accept || '').includes('text/html')) {
                    const message = channelError.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
                    send(res, 404, `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>회차 선택 · CREO</title><link rel="stylesheet" href="/operator-home.css"></head><body><main class="login"><section class="login-card"><h1>회차를 다시 선택해 주세요</h1><p>${message}</p><p><a class="secondary" href="/main">운영 홈에서 회차 선택</a></p></section></main></body></html>`, 'text/html; charset=utf-8');
                } else sendJson(res, 404, { error: channelError, code: 'CHANNEL_NOT_AVAILABLE' });
                return;
            }
        }

        if (['GET', 'HEAD'].includes(req.method) && url.pathname === '/band-monitor.html') {
            writeHeaders(res, 302, { Location: '/band-members.html' + url.search, 'Cache-Control': 'no-store' });
            res.end();
            return;
        }
        if (await operatorEntry(req,res,url)) return;
        if ((req.method === 'GET' || req.method === 'HEAD') && await serveStatic(req, res, url)) {
            return;
        }

        if (url.pathname.startsWith('/api/')) {
            sendJson(res, 404, { error: 'Not found' });
            return;
        }
        send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    } catch (error) {
        console.error('[server] request failed:', error.message);
        if (!res.headersSent) sendJson(res, 500, { error: 'Server error' });
        else res.destroy();
    }
});

server.listen(PORT, HOST, () => {
    bandDirectory.startKeepalive();
    console.log(`[creo] listening on http://${HOST}:${PORT}`);
    console.log(`[creo] public directory: ${PUBLIC_DIR}`);
    console.log(`[creo] BAND OAuth configured: ${bandOAuth.config.configured}`);
    console.log(`[creo] BAND membership configured: ${bandMembership.config.configured}`);
    console.log(`[creo] platform storage: ${platformStorageMode}`);
});

let notificationWorkerRunning = false;
async function flushCheckoutNotifications() {
    if (notificationWorkerRunning || shuttingDown) return;
    notificationWorkerRunning = true;
    try {
        const catalog = await platformRepository.getCatalog();
        for (const channel of catalog.channels.filter((entry) => ['active','archived'].includes(entry.status) && entry.dataAdapter === 'platform')) {
            if (shuttingDown) break;
            await checkoutNotificationService.flushChannel(channel.id, 20, channel.status==='archived'?{allowedTemplates:[
                ...require('./closing-operations').MANUAL_TEMPLATES,'buyer_parge_schedule_changed',...require('./approved-alimtalk').talkKeys
            ]}:{});
        }
        if (!shuttingDown) await checkoutNotificationService.flushChannel(require('./delivery-schedule-service').SYSTEM_CHANNEL, 2);
    } catch (error) {
        console.warn('[checkout-notification] worker failed:', error.message);
    } finally {
        notificationWorkerRunning = false;
    }
}

const notificationWorker = setInterval(flushCheckoutNotifications, 15_000);
notificationWorker.unref?.();
const notificationStartup = setTimeout(flushCheckoutNotifications, 2_000);
notificationStartup.unref?.();
const buyerAuthMaintenance = require('./buyer-auth-maintenance').createBuyerAuthMaintenance({cleanup:async()=>{
    const results=await Promise.allSettled([platformApi.cleanupBuyerAuth(),platformApi.cleanupVendorAuth(),platformApi.cleanupTransferDrafts(),platformApi.cleanupTalk()]);
    const failed=results.find(result=>result.status==='rejected');if(failed)throw failed.reason;
}});
buyerAuthMaintenance.start();
deliverySchedules.start();
platformApi.itemSheetSync.start();

let shuttingDown = false;
function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(notificationWorker);
    clearTimeout(notificationStartup);
    console.log(`[creo] ${signal} received, closing cleanly`);
    const forceExit = setTimeout(() => process.exit(1), 25_000);
    forceExit.unref?.();
    Promise.all([
        new Promise(resolve => server.close(resolve)),
        checkoutNotificationService.stopAndDrain(),
        deliverySchedules.stop(),
        buyerAuthMaintenance.stop(),
        platformApi.itemSheetSync.stop()
    ]).then(async () => {
        try { await platformRepository.close?.(); } catch (error) { console.error('[creo] repository close failed:', error.message); }
        clearTimeout(forceExit);
        process.exit(0);
    });
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
