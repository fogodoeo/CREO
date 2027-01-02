'use strict';

// Keep the approved text and buttons in one auditable source.
const talkCodes = Object.freeze({
    vendor_inquiry_created: 'UQ_0839',
    vendor_inquiry_unread: 'UQ_0841',
    buyer_inquiry_unread: 'UQ_0842'
});
const talkKeys = Object.freeze(Object.keys(talkCodes));
const codes = Object.freeze({
    buyer_win_initial: 'UL_0880',
    buyer_win_additional: 'UL_0881',
    vendor_win: 'UL_0882',
    vendor_shipping_registered: 'UL_0883',
    operator_checkout_change: 'UL_0883',
    vendor_payment_reported: 'UL_2144',
    vendor_payment_method_registered: 'UL_2138',
    vendor_card_requested: 'UL_0883',
    buyer_card_link_ready: 'UL_2139',
    buyer_checkout_change_reviewed: 'UL_0884',
    buyer_payment_confirmed: 'UK_9278',
    organizer_shipping_reported: 'UL_2785',
    ...talkCodes
});
const templates = Object.fromEntries(Object.entries(codes).map(([key, code]) => {
    const spec = require(`./docs/approved-alimtalk/${code}.json`);
    return [key, {
        code, subject: spec.title, content: spec.content,
        ...(talkKeys.includes(key) ? { failureText: spec.webFallback.text } : {}),
        button: { button: spec.buttons.map(button => ({
            name: button.name, linkType: button.type,
            linkTypeName: button.type === 'AC' ? '채널 추가' : '웹링크',
            ...(button.mobileUrl ? { linkMo: button.mobileUrl, linkPc: button.pcUrl } : {})
        })) }
    }];
}));
module.exports = { codes, templates, talkKeys };
