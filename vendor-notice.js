'use strict';

const LOGIN = '/vendor-access.html';
// Only repair the public, unparameterized welcome link. Never strip a callback,
// a vendor identifier, a signed URL, or an arbitrary path that shares a prefix.
const NOTICE_END = /^[\s\u200B\u2060.)\]。）…]*(?:업체페이지[:：]?)?[\s\u200B\u2060]*$/u;

function redirectVendorNotice(method, url, res) {
    if ((method !== 'GET' && method !== 'HEAD') || url.search ||
        !url.pathname.startsWith(LOGIN) || url.pathname.length === LOGIN.length ||
        url.pathname.length > LOGIN.length + 144) return false;

    let suffix;
    try {
        suffix = decodeURIComponent(url.pathname.slice(LOGIN.length));
    } catch {
        return false;
    }
    if (!suffix || suffix.length > 16 || !NOTICE_END.test(suffix)) return false;

    res.writeHead(302, {
        Location: LOGIN,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer'
    });
    res.end();
    return true;
}

module.exports = { redirectVendorNotice };
