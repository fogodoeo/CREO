const test = require('node:test');
const assert = require('node:assert/strict');

const Checkout = require('../public/checkout-client');

function location(pathname, search = '', origin = 'https://creok.onrender.com') {
    return { pathname, search, origin };
}

function response(status, payload) {
    return {
        ok: status >= 200 && status < 300,
        status,
        async json() { return payload; }
    };
}

test('checkout credentials support buyer and vendor short links', () => {
    assert.equal(Checkout.readCredential(location('/d/Buyer_123'), 's').code, 'Buyer_123');
    assert.equal(Checkout.readCredential(location('/w/Vendor-123'), 'v').code, 'Vendor-123');
    assert.equal(Checkout.readCredential(location('/w/Vendor-123'), 's').code, '');
    assert.deepEqual(
        Checkout.readCredential(location('/s/Buyer_123'), 's'),
        { code: 'Buyer_123', token: '' }
    );
    assert.deepEqual(
        Checkout.readCredential(location('/v/Vendor-123'), 'v'),
        { code: 'Vendor-123', token: '' }
    );
    assert.deepEqual(
        Checkout.readCredential(location('/s/short'), 's'),
        { code: '', token: '' }
    );
});

test('buyer and vendor pages share phone formatting and canonical payment labels', () => {
    assert.equal(Checkout.formatPhone('01012345678'), '010-1234-5678');
    assert.equal(Checkout.formatPhone('0212345678'), '02-1234-5678');
    assert.equal(Checkout.formatPhone('+82 (0)2-1234-5678'), '02-1234-5678');
    assert.equal(Checkout.formatPhone('+82.10.1234.5678'), '010-1234-5678');
    assert.equal(Checkout.formatPhone('021234567'), '02-123-4567');
    assert.equal(Checkout.formatPhone('0311234567'), '031-123-4567');
    assert.deepEqual(Checkout.paymentStatusMeta('bank_transfer_reported', 'buyer'), { label: '업체 확인 대기', tone: '' });
    assert.deepEqual(Checkout.paymentStatusMeta('bank_transfer_reported', 'vendor'), { label: '결제 확인 필요', tone: 'blue' });
    assert.deepEqual(Checkout.paymentStatusMeta('card_link_pending', 'buyer'), { label: '카드 안내 준비 중', tone: '' });
    assert.deepEqual(Checkout.paymentStatusMeta('card_link_pending', 'vendor'), { label: '카드 안내 필요', tone: 'blue' });
    assert.deepEqual(Checkout.paymentStatusMeta('paid', 'vendor'), { label: '결제 확인 완료', tone: 'green' });
});

test('checkout API origin only accepts the service origin, production, or local development', () => {
    const production = location('/s/Buyer_123');
    assert.equal(Checkout.resolveApiOrigin(production), production.origin);
    assert.equal(Checkout.resolveApiOrigin(production, 'https://creok.onrender.com'), production.origin);
    assert.equal(Checkout.resolveApiOrigin(production, 'https://creok.onrender.com.evil.test'), '');
    assert.equal(Checkout.resolveApiOrigin(production, 'http://creok.onrender.com'), '');
    assert.equal(
        Checkout.resolveApiOrigin(location('/s/Buyer_123', '', 'http://localhost:4179')),
        'http://localhost:4179'
    );
});

test('checkout client sends short-code auth consistently for reads and mutations', async () => {
    const calls = [];
    const client = Checkout.createClient({
        location: location('/s/Buyer_123'),
        endpoint: '/api/platform/buyer-shipping',
        shortPrefix: 's',
        retries: 1,
        fetch: async (url, options) => {
            calls.push({ url, options });
            return response(200, { ok: true });
        }
    });
    assert.equal(client.valid, true);
    await client.request();
    await client.request('/save', { destinationId: 'hub-1', requestId: 'request-1' });
    await client.revision('alpha');
    assert.equal(calls[0].url, 'https://creok.onrender.com/api/platform/buyer-shipping?code=Buyer_123');
    assert.equal(calls[0].options.method, 'GET');
    assert.equal(calls[1].url, 'https://creok.onrender.com/api/platform/buyer-shipping/save');
    assert.deepEqual(JSON.parse(calls[1].options.body), {
        code: 'Buyer_123', destinationId: 'hub-1', requestId: 'request-1'
    });
    assert.equal(calls[2].url, 'https://creok.onrender.com/api/platform/channels/alpha/broadcast-pulse');
    assert.equal(calls[2].options.cache, 'no-store');
    await assert.rejects(() => client.revision('../alpha'), /채널 정보/);
});

test('checkout client retries server failures but not validation failures', async () => {
    let serverAttempts = 0;
    const recovering = Checkout.createClient({
        location: location('/v/Vendor-123'), endpoint: '/api/platform/vendor-checkout', shortPrefix: 'v', retries: 2,
        fetch: async () => {
            serverAttempts += 1;
            return serverAttempts === 1 ? response(503, { error: '잠시 중단' }) : response(200, { ok: true });
        }
    });
    assert.deepEqual(await recovering.request(), { ok: true });
    assert.equal(serverAttempts, 2);

    let validationAttempts = 0;
    const invalid = Checkout.createClient({
        location: location('/v/Vendor-123'), endpoint: '/api/platform/vendor-checkout', shortPrefix: 'v', retries: 3,
        fetch: async () => {
            validationAttempts += 1;
            return response(422, { error: '입력 오류' });
        }
    });
    await assert.rejects(() => invalid.request(), /입력 오류/);
    assert.equal(validationAttempts, 1);
});

test('checkout revision sync protects drafts and refreshes once they are clear', async () => {
    let revision = 1;
    let draft = true;
    let refreshes = 0;
    const statuses = [];
    const sync = Checkout.createRevisionSync({
        document: { hidden: false },
        fetchRevision: async () => ({ checkoutRevision: 2 }),
        currentRevision: () => revision,
        hasDraft: () => draft,
        refresh: async () => {
            refreshes += 1;
            revision = 2;
            return true;
        },
        onStatus: (text, state) => statuses.push([text, state]),
        settleDelay: 0
    });

    assert.equal(await sync.poll(), 'draft');
    assert.equal(refreshes, 0);
    assert.deepEqual(statuses.at(-1), ['새 변경 있음', 'waiting']);

    draft = false;
    assert.equal(await sync.poll(), 'refreshed');
    assert.equal(refreshes, 1);
    assert.deepEqual(statuses.slice(-2), [['반영 중…', 'waiting'], ['방금 반영', 'live']]);
});

test('checkout revision sync serializes overlapping polls', async () => {
    let release;
    let fetches = 0;
    const waiting = new Promise(resolve => { release = resolve; });
    const sync = Checkout.createRevisionSync({
        document: { hidden: false },
        fetchRevision: async () => {
            fetches += 1;
            await waiting;
            return { checkoutRevision: 1 };
        },
        currentRevision: () => 1,
        refresh: async () => true,
        settleDelay: 0
    });

    const first = sync.poll();
    assert.equal(await sync.poll(), 'skipped');
    release();
    assert.equal(await first, 'current');
    assert.equal(fetches, 1);
});

test('checkout revision sync fails closed on a malformed pulse', async () => {
    let refreshes = 0;
    const statuses = [];
    const sync = Checkout.createRevisionSync({
        document: { hidden: false },
        fetchRevision: async () => ({}),
        currentRevision: () => 1,
        refresh: async () => { refreshes += 1; },
        onStatus: (text, state) => statuses.push([text, state]),
        settleDelay: 0
    });

    assert.equal(await sync.poll(), 'failed');
    assert.equal(refreshes, 0);
    assert.deepEqual(statuses, [['재연결 중', 'error']]);
});
