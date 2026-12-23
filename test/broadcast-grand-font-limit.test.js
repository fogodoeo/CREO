'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {parseHTML} = require('linkedom');
const {createFixture} = require('../tools/vendor-portal-preview.cjs');
const layout = require('../public/broadcast-native-layout');
const gala = 'material-grand-palace', rtb = 'material-rtb-signal', bidder = 'p2-bidders';
const box = fontScale => ({x: 1, y: 8, width: 32, height: 9, fontScale, opacity: 100, visible: true});

test('only the gala live bidder can reach 400% after a save, settings update and reload', async t => {
    const f = await createFixture();
    t.after(() => f.close());
    const path = '/api/platform/channels/national-cre/broadcast';
    const write = async body => {
        const response = await f.call(f.client(), 'PUT', path + '-state', body, {'x-creo-admin': f.secret});
        assert.equal(response.status, 200, response.body);
        return response.json().state;
    };
    const save = (layoutThemeId, scale) => write({layoutThemeId, layoutPlacements: {
        [bidder]: box(scale), 'p2-sold': box(scale), 'p2-info': box(scale)
    }});
    const first = await save(gala, 3.75);
    assert.equal(first.themeLayoutPlacements[gala][bidder].fontScale, 3.75);
    await save(gala, 4.25);
    await save(rtb, 4);
    await write({layoutPlacements: {[bidder]: box(4)}, page2BiddersOpacity: 80});
    f.restart();
    const state = (await f.call(f.client(), 'GET', path + '?page=2')).json().state;
    assert.equal(state.themeLayoutPlacements[gala][bidder].fontScale, 4);
    assert.equal(state.themeLayoutPlacements[gala]['p2-sold'].fontScale, 2.5);
    assert.equal(state.themeLayoutPlacements[gala]['p2-info'].fontScale, 2.5);
    assert.equal(state.themeLayoutPlacements[rtb][bidder].fontScale, 2.5);
    assert.equal(state.layoutPlacements[bidder].fontScale, 2.5);
});

test('native rendering uses the variant and slot even though both share native-studio', () => {
    const {document} = parseHTML('<html><body data-broadcast-theme="native-studio"><div></div></body></html>');
    const el = document.querySelector('div');
    for (const [variant, slot, scale, expected] of [
        [gala, bidder, 4, 4], [gala, bidder, 0.1, 0.5], [gala, bidder, 9, 4],
        [gala, 'p2-sold', 4, 2.5], [rtb, bidder, 4, 2.5]
    ]) {
        document.body.dataset.broadcastVariant = variant;
        el.dataset.layoutSlot = slot;
        layout.paint(el, box(scale), false);
        assert.equal(el.style.getPropertyValue('--layout-font-scale'), String(expected));
    }
});

test('the live editor slider, percent input and draft follow the selected slot', async () => {
    const source = file => fs.readFileSync(require.resolve('../public/' + file), 'utf8');
    const {document, window} = parseHTML(source('platform-layout-editor.html'));
    const preview = parseHTML('<html><head></head><body data-broadcast-theme="native-studio" data-broadcast-variant="material-grand-palace"><div data-layout-slot="p2-bidders"></div><div data-layout-slot="p2-sold"></div></body></html>').document;
    const field = id => document.getElementById(id), frame = field('frame');
    frame.contentDocument = preview;
    frame.contentWindow = {};
    for (const key of ['slot', 'p2-scene']) Object.defineProperty(field(key), 'value', {value: '', writable: true});
    for (const select of document.querySelectorAll('select[data-display]')) Object.defineProperty(select, 'value', {value: '', writable: true});
    window.parent = {postMessage() {}};
    const location = {origin: 'https://test.invalid', search: '?channel=national-cre&page=2'};
    let sent;
    vm.runInNewContext(source('studio-layout-editor.js'), {
        document, window, location, URLSearchParams, ResizeObserver: class {observe() {}}, matchMedia: () => ({matches: false}),
        requestAnimationFrame: fn => fn(), setTimeout: () => 1, clearTimeout() {},
        Option: function (text, value) { return Object.assign(document.createElement('option'), {textContent: text, value}); },
        CreoBroadcastNativeLayout: layout, CreoBroadcastTextLayout: require('../public/broadcast-text-layout'),
        CreoLayoutDraft: require('../public/studio-layout-draft'),
        CreoPlatform: {api: async (_, options) => {
            sent = JSON.parse(options.body);
            return {state: {themeLayoutPlacements: {[gala]: sent.layoutPlacements}}};
        }}
    });
    window.dispatchEvent(Object.assign(new window.Event('message'), {
        origin: location.origin, source: frame.contentWindow, data: {
            type: 'creo-layout-ready', page: 2, broadcastVariant: gala,
            placements: {[bidder]: box(2.5), 'p2-sold': box(1)}
        }
    }));
    const select = slot => preview.querySelector('[data-layout-slot="' + slot + '"]').onfocus();
    const slider = field('font'), number = field('font-number');
    select(bidder);
    assert.equal(slider.max, '4');
    assert.equal(number.max, '400');
    slider.value = '3.5'; slider.oninput();
    assert.equal(Number(number.value), 350);
    number.value = '375'; number.oninput();
    assert.equal(Number(slider.value), 3.75);
    number.value = '450'; number.onchange();
    assert.equal(Number(slider.value), 4);
    select('p2-sold');
    assert.equal(slider.max, '2.5');
    assert.equal(number.max, '250');
    select(bidder);
    assert.equal(Number(number.value), 400);
    await field('save').onclick();
    assert.equal(sent.layoutThemeId, gala);
    assert.equal(sent.layoutPlacements[bidder].fontScale, 4);
});
