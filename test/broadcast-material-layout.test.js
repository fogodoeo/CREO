'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const Layout = require('../public/broadcast-material-layout');
const ids = ['porcelain-native', 'graphite-glass', 'cinema-scarlet', 'signal-modern', 'daylight-air', 'bronze-vault', 'oled-live'].map(id => 'material-' + id);
const html = fs.readFileSync(require.resolve('../public/platform-layout-editor.html'), 'utf8');
const script = fs.readFileSync(require.resolve('../public/studio-layout-editor.js'), 'utf8');
const slot = 'p1-host-1';
const copy = value => JSON.parse(JSON.stringify(value));

test('seven material layouts have distinct defaults, stage-contained boxes and isolated return values', () => {
  assert.equal(new Set(ids.map(id => JSON.stringify(Layout.defaults(id)))).size, 7);
  for (const id of ids) {
    assert.equal(Layout.supported(id), true);
    const original = copy(Layout.defaults(id));
    for (const [key, box] of Object.entries(original)) {
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 100 && box.y + box.height <= 100, id + ' ' + key);
      assert.equal(box.autoWidth, key==='p2-bidders'&&['material-graphite-glass','material-cinema-scarlet','material-daylight-air','material-oled-live'].includes(id));
    }
    const changed = Layout.defaults(id);
    changed['p2-info'].width = 99;
    changed['p1-host-3'].x = 99;
    assert.deepEqual(Layout.defaults(id), original, 'callers cannot mutate reusable defaults for ' + id);
  }
  for (const id of ['porcelain-native', 'material-private-saleroom', 'national-stage', 'base', '__proto__', null]) {
    assert.equal(Layout.supported(id), false);
    assert.equal(Layout.defaults(id), null);
  }
});

test('material resolution ignores global geometry and cannot mutate another theme or source state', () => {
  const [one, two] = ids;
  const state = {
    mode: 'live',
    layoutPlacements: { [slot]: { x: 88, y: 33, width: 10, height: 10, fontScale: 1, visible: true, opacity: 100 } },
    themeLayoutPlacements: {
      [one]: { [slot]: { ...Layout.defaults(one)[slot], x: 7, width: 25 } },
      [two]: { [slot]: { ...Layout.defaults(two)[slot], x: 41, width: 19 } }
    }
  };
  const before = copy(state), resolved = Layout.resolve(one, state);
  assert.equal(resolved[slot].x, 7);
  assert.equal(resolved['p2-info'].width, Layout.defaults(one)['p2-info'].width);
  assert.equal(Layout.resolve(two, state)[slot].x, 41);
  assert.equal(Layout.resolve(ids[2], state)[slot].x, Layout.defaults(ids[2])[slot].x);
  const scoped = Layout.stateFor(one, state);
  assert.notEqual(scoped, state);
  assert.equal(scoped.mode, state.mode);
  assert.deepEqual(scoped.layoutPlacements, resolved);
  resolved[slot].x = 91;
  scoped.layoutPlacements['p2-info'].width = 91;
  assert.deepEqual(state, before, 'resolved placement edits cannot change source state');
  assert.equal(Layout.resolve(two, state)[slot].x, 41);
  assert.equal(Layout.defaults(one)['p2-info'].width, 23);
  assert.deepEqual(Layout.resolve('national-stage', state), state.layoutPlacements);
  assert.equal(Layout.stateFor('national-stage', state), state, 'legacy state remains on its existing code path');
});

function setup(initialTheme = ids[0]) {
  const { document, window } = parseHTML(html);
  const preview = parseHTML('<html><head></head><body><div data-layout-slot="' + slot + '"></div></body></html>').document;
  const frame = document.getElementById('frame'), settings = document.getElementById('settings-frame');
  const messages = [], writes = [], stored = {}, applyCalls = [];
  let hold = null, failure = false, reloads = 0;
  const element = preview.querySelector('[data-layout-slot]');
  preview.body.dataset.broadcastTheme = 'native-studio';
  preview.body.dataset.broadcastVariant = initialTheme;
  frame.contentDocument = preview;
  frame.contentWindow = { CreoApplyBroadcastTheme(_palette, id) {
    applyCalls.push(id);
    if (preview.body.dataset.broadcastVariant === id) return;
    preview.body.dataset.broadcastVariant = id;
    preview.body.dataset.broadcastTheme = id.startsWith('material-') ? 'native-studio' : id;
    element.removeAttribute('style');
  } };
  Object.defineProperty(frame, 'src', { configurable: true, set() { reloads++; } });
  settings.contentWindow = { postMessage: data => messages.push(copy(data)) };
  Object.defineProperties(preview.documentElement, { clientWidth: { value: 1920 }, clientHeight: { value: 1080 } });
  element.getBoundingClientRect = () => {
    const b = Layout.defaults(preview.body.dataset.broadcastVariant)?.[slot] || { x: 10, y: 20, width: 30, height: 10 };
    return { left: b.x * 19.2, top: b.y * 10.8, width: b.width * 19.2, height: b.height * 10.8, right: (b.x + b.width) * 19.2 };
  };
  for (const id of ['slot', 'p2-scene']) Object.defineProperty(document.getElementById(id), 'value', { writable: true, value: id === 'slot' ? '' : 'item' });
  Object.defineProperties(document.getElementById('canvas-surface'), { clientWidth: { value: 640 }, clientHeight: { value: 360 } });
  window.frameElement = null;
  window.parent = { postMessage: data => messages.push(copy(data)) };
  vm.runInNewContext(script, {
    document, window, location: { search: '?channel=fixture&page=1', origin: 'http://test.invalid' }, URLSearchParams,
    Option: function(text, value) { const option = document.createElement('option'); option.textContent = text; option.value = value; return option; },
    requestAnimationFrame: fn => fn(), setTimeout: () => 1, clearTimeout() {}, matchMedia: () => ({ matches: false }), ResizeObserver: class { observe() {} },
    CreoLayoutDraft: require('../public/studio-layout-draft'), CreoBroadcastTextLayout: require('../public/broadcast-text-layout'), CreoBroadcastNativeLayout: require('../public/broadcast-native-layout'),
    CreoPlatform: { api: async (path, options) => {
      const body = JSON.parse(options.body); writes.push({ path, body });
      if (hold) await hold;
      if (failure) throw Object.assign(Error('offline'), { status: 503 });
      if (body.layoutThemeId) {
        stored[body.layoutThemeId] = copy(body.layoutPlacements);
        return { state: { themeLayoutPlacements: copy(stored) } };
      }
      return { state: { layoutPlacements: copy(body.layoutPlacements) } };
    } }
  });
  const message = (source, data, origin = 'http://test.invalid') => window.dispatchEvent(Object.assign(new window.Event('message'), { source, data, origin }));
  const ready = (id = preview.body.dataset.broadcastVariant, values = stored[id] || Layout.defaults(id)) => message(frame.contentWindow, { type: 'creo-layout-ready', page: 1, broadcastVariant: id, placements: copy(values || {}) });
  ready(initialTheme);
  return {
    document, window, preview, messages, writes, applyCalls, ready, stored,
    readyWithoutTheme(values) { message(frame.contentWindow, { type: 'creo-layout-ready', page: 1, placements: copy(values) }); },
    input(name, value) { const field = document.getElementById(name); field.value = String(value); field.oninput(); },
    switchTheme(id, channelId = 'fixture', origin) { message(window.parent, { type: 'creo-broadcast-theme', channelId, theme: {}, broadcastTheme: id }, origin); },
    save() { return document.getElementById('save').onclick(); },
    value(name = 'x') { return document.getElementById(name).value; },
    dirty() { return messages.filter(m => m.type === 'creo-layout-draft').at(-1).dirty; },
    reloads() { return reloads; },
    hold(value) { hold = value; },
    fail(value) { failure = value; }
  };
}

test('editor retains independent unsaved drafts through theme switches and rejects stale or foreign theme messages', async () => {
  const f = setup(), [one, two] = ids;
  f.input('x', 21);
  f.switchTheme(two); f.ready(two);
  assert.equal(f.value(), Layout.defaults(two)[slot].x.toFixed(1));
  assert.equal(f.document.getElementById('save').disabled, true, 'a different theme must not inherit unsaved changes');
  f.input('x', 42);
  f.ready(one, { [slot]: { ...Layout.defaults(one)[slot], x: 91 } });
  assert.equal(f.value(), '42.0', 'late ready from a prior theme is ignored');
  f.switchTheme(one, 'another-channel'); f.switchTheme(one, 'fixture', 'https://foreign.invalid');
  assert.equal(f.value(), '42.0');
  f.switchTheme(one); f.ready(one);
  assert.equal(f.value(), '21.0');
  f.switchTheme(two); f.ready(two);
  assert.equal(f.value(), '42.0');
  await f.save();
  assert.equal(f.writes[0].body.layoutThemeId, two);
  assert.equal(f.writes[0].body.layoutPlacements[slot].x, 42);
  f.switchTheme(one); f.ready(one);
  assert.equal(f.value(), '21.0');
  assert.equal(f.document.getElementById('save').disabled, false);
});

test('a late save response commits only its original theme draft and never reloads the newly selected theme', async () => {
  const f = setup(), [one, two] = ids;
  f.input('x', 21);
  let release; f.hold(new Promise(resolve => { release = resolve; }));
  const pending = f.save(); await f.save();
  assert.equal(f.writes.length, 1, 'duplicate saves are suppressed');
  f.input('x', 22);
  f.switchTheme(two); f.ready(two); f.input('x', 42);
  const reloads = f.reloads();
  release(); await pending; f.hold(null);
  assert.equal(f.reloads(), reloads, 'old response cannot refresh or replace the current preview');
  assert.equal(f.value(), '42.0'); assert.equal(f.dirty(), true);
  assert.equal(f.stored[one][slot].x, 21);
  await f.save();
  assert.equal(f.writes[1].body.layoutThemeId, two); assert.equal(f.stored[two][slot].x, 42);
  f.switchTheme(one); f.ready(one);
  assert.equal(f.value(), '22.0', 'edits made after the old save snapshot remain pending on that theme');
  assert.equal(f.document.getElementById('save').disabled, false);
  await f.save(); assert.equal(f.writes[2].body.layoutThemeId, one); assert.equal(f.stored[one][slot].x, 22);
});

test('an untagged late layout event cannot overwrite a material theme after an explicit switch', () => {
  const f = setup(), next = ids[1];
  f.switchTheme(next); f.ready(next);
  f.readyWithoutTheme({ [slot]: { ...Layout.defaults(ids[0])[slot], x: 91 } });
  assert.equal(f.value(), Layout.defaults(next)[slot].x.toFixed(1));
  assert.equal(f.document.getElementById('save').disabled, true);
});

test('a failed scoped save keeps only its own draft retryable and legacy saves omit a material scope', async () => {
  const f = setup(), [one, two] = ids;
  f.input('x', 27); f.fail(true); await f.save();
  assert.equal(f.document.getElementById('save-error').hidden, false);
  f.switchTheme(two); f.ready(two); f.input('x', 48);
  f.switchTheme(one); f.ready(one);
  assert.equal(f.value(), '27.0'); f.fail(false); await f.save();
  assert.deepEqual(f.writes[1].body, f.writes[0].body);
  f.switchTheme('national-stage'); f.ready('national-stage', { [slot]: { x: 10, y: 20, width: 30, height: 10, fontScale: 1, opacity: 100, visible: true } });
  f.input('x', 31); await f.save();
  assert.equal(Object.hasOwn(f.writes[2].body, 'layoutThemeId'), false);
  assert.equal(f.writes[2].body.layoutPlacements[slot].x, 31);
  f.switchTheme(two); f.ready(two); assert.equal(f.value(), '48.0');
});

test('unsaved geometry in an inactive theme remains protected until every changed draft is saved', async () => {
  const f = setup(); f.input('x', 21); f.switchTheme(ids[1]); f.ready(ids[1]);
  assert.equal(f.document.getElementById('save').disabled, true, 'only the current theme save action is disabled');
  assert.equal(f.dirty(), true, 'parent dirty protection must include inactive theme drafts');
  const event = new f.window.Event('beforeunload', { cancelable: true }); f.window.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true, 'navigating away would lose an unsaved theme draft');
  f.switchTheme(ids[0]); f.ready(ids[0]); await f.save(); f.ready(ids[0]);
  assert.equal(f.dirty(), false);
  const clean = new f.window.Event('beforeunload', { cancelable: true }); f.window.dispatchEvent(clean);
  assert.equal(clean.defaultPrevented, false, 'the navigation guard clears after all drafts are saved');
});
