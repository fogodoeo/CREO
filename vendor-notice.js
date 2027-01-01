'use strict';

const LOGIN = '/vendor-access.html';
// Only repair the two public, unparameterized links. Never strip a callback,
// a vendor identifier, a signed URL, or an arbitrary path that shares a prefix.
const NOTICE_END = /^[\s\u200B-\u200D\u2060.)\]。）…]*(?:업체페이지[:：]?)?[\s\u200B-\u200D\u2060]*$/u;

function redirectVendorNotice(method, url, res) {
    if ((method !== 'GET' && method !== 'HEAD') || url.search) return false;
    const destination = url.pathname.startsWith(LOGIN) ? LOGIN : '/';
    if (url.pathname.length <= destination.length || url.pathname.length > destination.length + 144) return false;
    // Hangul, whitespace and non-ASCII punctuation are encoded in URL.pathname.
    if (destination === '/' && !/^\/[%.)\]]/.test(url.pathname)) return false;

    let suffix;
    try {
        suffix = decodeURIComponent(url.pathname.slice(destination.length));
    } catch {
        return false;
    }
    if (!suffix || suffix.length > 16 || !NOTICE_END.test(suffix)) return false;

    res.writeHead(302, {
        Location: destination,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer'
    });
    res.end();
    return true;
}

module.exports = { redirectVendorNotice };
