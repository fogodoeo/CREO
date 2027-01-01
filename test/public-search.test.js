'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { createGateway } = require('../gateway-server');
const { applySearchPrivacy } = require('../operator-entry');
const { redirectVendorNotice } = require('../vendor-notice');
const origin = 'https://creok.onrender.com';
const dir = path.join(__dirname, '..', 'public');

async function site(t) {
    const web = createGateway({ backendUrl: 'http://127.0.0.1:1/', publicOrigin: origin });
    web.listen(0, '127.0.0.1');
    await once(web, 'listening');
    t.after(() => new Promise(resolve => web.close(resolve)));
    return (route, method = 'GET') => fetch('http://127.0.0.1:' + web.address().port + route,
        { method, redirect: 'manual' });
}

test('the brand and vendor links are available in the initial HTML, without JS or login', async t => {
    const open = await site(t);
    for (const route of ['/', '/vendor-access.html']) {
        const response = await open(route);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('x-robots-tag'), null);
        const html = await response.text();
        const head = html.split('</head>')[0];
        assert.match(head, /<title>옹동2[^<]*<\/title>/);
        assert.match(head, /<meta name="description" content="[^"]*전국크레자랑[^"]*RTB[^"]*씨랩/);
        assert.ok(head.includes('<link rel="canonical" href="' + origin + route + '">'));
        assert.ok(head.includes('property="og:url" content="' + origin + route + '"'));
        assert.equal(head.match(/rel="canonical"/g).length, 1);
        if (route !== '/') continue;
        const data = JSON.parse(head.match(/application\/ld\+json">([\s\S]+?)<\/script>/)[1]);
        assert.equal(data['@type'], 'WebSite');
        assert.equal(data.url, origin + '/');
        assert.equal(data.name, '옹동2');
        const body = html.split('<body>')[1];
        assert.match(body, /<h1>옹동2<\/h1>/);
        assert.match(body, /href="\/vendor-access.html">업체 로그인<\/a>/);
        assert.match(body, /href="\/main" rel="nofollow">[\s\S]+관리자 로그인/);
        assert.match(body, /받으신 전용 링크/);
        assert.doesNotMatch(body, /quick-workspace|operator-login|data-token|\/api\/|[?&]code=/);
    }
});

test('messenger whitespace on the short public home link recovers without modifying private paths', async t => {
    const open = await site(t);
    for (const method of ['GET', 'HEAD']) {
        for (const suffix of ['%E2%80%8B', '%20', '%C2%A0', '%0A', '%E2%80%8C', '%EF%BB%BF',
            encodeURIComponent('업체페이지:'), encodeURIComponent(')\u2060')]) {
            const response = await open('/' + suffix, method);
            assert.equal(response.status, 302, suffix);
            assert.equal(response.headers.get('location'), '/');
            assert.equal(response.headers.get('cache-control'), 'no-store');
            assert.equal(await response.text(), '');
        }
    }
    const response = await open('/');
    assert.equal(response.status, 200);
    await response.text();
    for (const route of ['/', '/%20?code=abcd', '/%2F%20', '/%2Finvite', '/hey', '/abc%20',
        '/%E0', '/%2520', '/v/abcdefghijk%20', '/main%20', '/%20'.padEnd(60, 'a'), '/vendor-access.html?from=app']) {
        assert.equal(redirectVendorNotice('GET', new URL(route, origin), {}), false, route);
    }
    assert.equal(redirectVendorNotice('POST', new URL('/%20', origin), {}), false);
});

test('the discoverable site map contains exactly the two public addresses and a working IndexNow proof', async t => {
    const open = await site(t);
    const robots = await open('/robots.txt');
    assert.match(robots.headers.get('content-type'), /^text\/plain/);
    const text = await robots.text();
    assert.ok(text.includes('Sitemap: ' + origin + '/sitemap.xml'));
    assert.doesNotMatch(text, /^Disallow:\s*\/\s*$/m);
    const sitemap = await open('/sitemap.xml');
    assert.match(sitemap.headers.get('content-type'), /^application\/xml/);
    const urls = Array.from((await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1]);
    assert.deepEqual(urls, [origin + '/', origin + '/vendor-access.html']);
    const files = fs.readdirSync(dir).filter(f => /^[a-f0-9-]{8,128}\.txt$/.test(f));
    assert.equal(files.length, 1);
    const proof = await open('/' + files[0]);
    assert.equal(proof.status, 200);
    assert.match(proof.headers.get('content-type'), /^text\/plain/);
    assert.equal(await proof.text(), files[0].slice(0, -4));
});

test('login callbacks, private transactions and admin routes stay out of search without changing navigation', async t => {
    const open = await site(t);
    for (const route of ['/?code=example', '/%2F', '/welcome.html', '/vendor-access.html?from=kakao',
        '/vendor-access.html?entryChannel=test&entryVendor=example', '/vendor-entries.html',
        '/vendor-checkout.html', '/operator-login.html', '/d/12345678', '/s/12345678',
        '/v/12345678', '/w/12345678', '/print.html', '/shipping.html']) {
        const response = await open(route, 'HEAD');
        assert.equal(response.status, 200, route);
        assert.match(response.headers.get('x-robots-tag') || '', /noindex, nofollow/, route);
    }
    for (const route of ['/r/abcdefghijklmnopqrstuvwx', '/main', '/%69ndex.html', '/api/platform/channels']) {
        const headers = {};
        applySearchPrivacy({setHeader:(k,v) => { headers[k]=v; }}, new URL(route, origin));
        assert.match(headers['X-Robots-Tag'], /noindex/);
    }
});
