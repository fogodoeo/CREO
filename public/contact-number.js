(function(root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.CreoContactNumber = api;
})(typeof window !== 'undefined' ? window : globalThis, function() {
    'use strict';
    // General Korean landline/mobile contacts. Never use this to identify a
    // bidder, log in or select the destination of a transactional message.
    function normalize(value) {
        if (typeof value !== 'string') return '';
        return value.replace(/[\s().-]/g, '').replace(/^(?:\+82|0082)0?/, '0');
    }
    function valid(value) {
        const digits = normalize(value);
        if (digits.startsWith('010')) return /^010\d{8}$/.test(digits);
        if (digits.startsWith('02')) return /^02\d{7,8}$/.test(digits);
        return /^0\d{9,10}$/.test(digits);
    }
    function format(value) {
        const digits = normalize(value);
        if (!valid(digits)) return String(value || '');
        const n = digits.startsWith('02') ? 2 : 3;
        return [digits.slice(0,n),digits.slice(n,-4),digits.slice(-4)].join('-');
    }
    return Object.freeze({ normalize, valid, format });
});
