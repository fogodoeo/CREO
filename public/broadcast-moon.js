/* The January show borrows the C-LAB layout contract, never its own copy of auction data. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CreoBroadcastMoon = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  const shows = new WeakMap();
  const directory = '/assets/clab-moon/';
  const isSample = channel => channel?.id === 'atelier-preview' && channel.moonPreview === true;
  const enabled = model => (model?.channel?.id === 'clab-20270107' || isSample(model?.channel)) && [1, 2, 3].includes(model.page);
  const signs = {live: 'berry', amount: 'moon', count: 'star'};

  // The slots are still created, measured, moved and hidden by the normal renderer.
  // Keep the dynamic names, photos and amounts as the original live DOM nodes.
  function decorate(fragment, model) {
    if (!enabled(model)) return;
    const scene = fragment.querySelector('.th-scene');
    if (!scene || scene.classList.contains('clab-moon')) return;
    const make = (tag, cls) => {
      const el = scene.ownerDocument.createElement(tag);
      el.className = cls;
      el.setAttribute('aria-hidden', 'true');
      return el;
    };
    const image = (name, cls = 'cm-' + name) => {
      const el = make('img', cls);
      el.alt = '';
      el.src = directory + name + '.webp';
      return el;
    };
    const turn = (type, cls = '') => {
      const holder = make('i', 'cm-turn cm-' + type + (cls ? ' ' + cls : ''));
      holder.append(image(type + '-turn', 'cm-frames'));
      return holder;
    };
    const pin = (type, cls) => {
      const box = make('i', 'cm-pin ' + cls);
      box.append(turn(type));
      return box;
    };
    function glints(target) {
      for (const pos of ['west', 'east', 'north']) target.append(make('i', 'cm-glint cm-' + pos));
    }
    scene.classList.add('clab-moon');
    if (isSample(model.channel)) scene.classList.add('cm-sample');
    if (scene.querySelectorAll('.th-host').length === 3) scene.classList.add('cm-trio');
    const brand = scene.querySelector('.th-program');
    if (brand) {
      const logo = image('wordmark');
      logo.removeAttribute('aria-hidden');
      logo.alt = '씨랩';
      brand.querySelector('.th-crest').replaceWith(logo);
      brand.querySelector('strong').textContent = '새해 첫 입찰';
      const time = brand.querySelector('time');
      time.textContent = time.textContent.replace(/^(\d+)\.(\d+) /, '$1월 $2일 ');
      if (!time.textContent) time.remove();
      brand.prepend(image('cloud'));
      glints(brand);
    }
    for (const host of scene.querySelectorAll('.th-host')) {
      const n = host.dataset.layoutSlot.slice(-1);
      host.append(pin(({1: 'star', 2: 'berry', 3: 'moon'})[n], 'cm-host-pin'));
      if (scene.classList.contains('cm-trio')) {
        const length = text => Array.from(text).reduce((sum, ch) => sum + (ch.charCodeAt(0)<128 ? .62 : 1), 0);
        const name = host.querySelector('strong').textContent, role = host.querySelector('span')?.textContent || '';
        if (length(name) > 7 || length(role) > 13) host.classList.add('cm-multiline');
      }
    }
    const progress = scene.querySelector('.th-progress');
    if (progress && !Number(model.progress?.total) && !model.editor) progress.remove();
    else if (progress) {
      const bar = progress.querySelector('progress');
      const track = make('i', 'cm-track');
      track.removeAttribute('aria-hidden');
      const position = Math.min(1, Math.max(0, +bar.getAttribute('value') / (+bar.getAttribute('max') || 1)));
      track.style.setProperty('--cm-caught', (100 * position) + '%');
      progress.append(image('fish', 'cm-fisher'), track);
      track.append(bar, turn('star', 'cm-progress-sign'));
    }
    const waiting = scene.querySelector('.th-waiting');
    if (waiting) {
      const anchor = model.state?.themeLayoutPlacements?.['material-clab-throne']?.['p2-waiting'];
      if (!anchor || (anchor.x === 34 && anchor.y === 35 && anchor.width === 32)) waiting.classList.add('cm-center');
      const catchArt = make('i', 'cm-catch');
      const thread = make('i', 'cm-thread');
      thread.append(turn('star'));
      catchArt.append(image('cloud'), image('fish'), thread);
      glints(catchArt);
      waiting.querySelector('.th-crest').replaceWith(catchArt);
      waiting.querySelector('h1').textContent = model.progress?.total ? '다음 개체 준비 중' : '첫 경매 준비 중';
      waiting.querySelector('p').textContent = '씨랩  ·  새해 첫 입찰';
    }
    const result = scene.querySelector('.th-sold');
    if (result) {
      const win = make('i', 'cm-catch cm-prize');
      win.append(image('cloud'), image('win'), turn('star'), turn('berry'));
      for (let i=0; i<6; i++) win.append(turn('star', 'cm-firework'));
      glints(win);
      result.querySelector('.th-crest').replaceWith(win);
    }
    for (const section of scene.querySelectorAll('.th-bid-group, .th-buyer-section')) {
      const metric = section.dataset.bidMetric || section.dataset.buyerMetric;
      const medal = pin(signs[metric], 'cm-medal');
      section.append(medal);
      if (metric === 'live') glints(medal);
    }
    const lot = scene.querySelector('.th-identity');
    if (lot) lot.append(pin('star', 'cm-lot-pin'));
    const card = scene.querySelector('.th-buyer-card');
    if (card) {
      card.append(image('peek'));
      if (card.querySelectorAll('.th-buyer-empty').length === 2) {
        const line = scene.ownerDocument.createElement('p');
        line.className = 'cm-board-wait';
        line.textContent = '첫 낙찰을 기다리고 있어요';
        card.classList.add('cm-await');
        card.append(line);
      }
    }
    const crest = scene.querySelector('.th-board-head .th-crest');
    if (crest) crest.replaceWith(image('peek', 'cm-board-host'));
  }

  // Every atlas contains 40 separately lit 3D renders. A stepped transform keeps
  // the GPU on whole frames. The first frame is also the no-motion fallback.
  const spin = Array.from({length: 41}, (_, index) => {
    const i = index % 40;
    return {offset: index / 40, easing: 'steps(1, end)',
      transform: 'translate3d(' + -(i % 8) * 12.5 + '%,' + -Math.floor(i / 8) * 20 + '%,0)'};
  });
  const bounce = [{transform: 'translateY(0)'}, {transform: 'translateY(-15%)', offset: .34},
    {transform: 'translateY(3%)', offset: .7}, {transform: 'translateY(0)'}];
  function snapshot(m) {
    const live = m.bids?.find(b => !b.isQuiz);
    const leaders = m.buyerLeaders || {};
    const first = (metric, field) => Number(leaders[metric]?.[0]?.[field]) || 0;
    return {page: m.page, lot: m.item?.id, mode: m.item ? m.state?.mode : 'standby',
      value: Number(live?.amount) || 0, amount: first('amount', 'total'), count: first('count', 'count'),
      amountLeader: leaders.amount?.[0]?.name, countLeader: leaders.count?.[0]?.name,
      completed: Number(m.progress?.completed) || 0};
  }
  function changes(prev, next) {
    if (!prev || prev.page !== next.page) return next.mode === 'sold' ? [] : ['open'];
    const list = [];
    if (next.page === 2) {
      if (next.mode === 'standby' && prev.mode !== next.mode) list.push('wait');
      if (next.lot && next.mode === 'live') {
        if (prev.lot !== next.lot || prev.mode !== 'live') list.push('lot');
        else if (next.value > prev.value) list.push('live');
      }
      if (next.lot && next.lot === prev.lot && prev.mode === 'live' && next.mode === 'sold') return ['sold'];
    }
    if (next.completed > prev.completed) list.push('progress');
    for (const key of ['amount', 'count']) {
      const tied = next[key] > 0 && next[key] === prev[key] && next[key+'Leader'] !== prev[key+'Leader'];
      if (next[key] > prev[key] || tied) list.push(key);
    }
    return list;
  }

  function watch(stage) {
    const doc = stage.ownerDocument, view = doc.defaultView;
    const reduce = view.matchMedia?.('(prefers-reduced-motion: reduce)');
    const active = new Map();
    let sourceVisible = true, sourceActive = true;
    const stop = () => {
      for (const animation of active.values()) animation.cancel();
      active.clear();
    };
    function play(el, frames, duration, delay = 0) {
      if (!el?.animate) return;
      active.get(el)?.cancel();
      const a = el.animate(frames, {duration, delay, easing: frames === spin ? 'linear' : 'cubic-bezier(.25,.68,.3,1)'});
      active.set(el, a);
      a.oncancel = a.onfinish = () => { if (active.get(el) === a) active.delete(el); };
    }
    function rotate(container, delay = 0) {
      play(container?.querySelector('.cm-frames'), spin, 1450, delay);
    }
    function sparkle(container) {
      container?.querySelectorAll('.cm-glint').forEach((el, i) => play(el,
        [{opacity: 0, transform: 'scale(.15)'}, {opacity: 1, transform: 'scale(1.35)'}, {opacity: 0, transform: 'scale(.6)'}],
        1200, 190 + i * 320));
    }
    const run = (scene, event) => {
      const first = selector => scene.querySelector(selector);
      if (event === 'open') {
        sparkle(first('.th-program'));
        const pins = scene.querySelectorAll('.cm-host-pin,.cm-progress-sign,.th-buyer-section .cm-medal,.cm-lot-pin');
        pins.forEach((el, i) => rotate(el, 100 + i * 240));
        play(first('.cm-peek'), bounce, 1050, 220);
      }
      if (event === 'wait' || event === 'open') {
        const art = first('.th-waiting .cm-catch');
        if (art) {
          sparkle(art);
          rotate(art, 420);
          play(first('.cm-thread'), ['rotate(0)', 'rotate(-18deg)', 'rotate(12deg)', 'rotate(-6deg)', 'rotate(2deg)', 'rotate(0)'].map(transform => ({transform})), 3050);
        }
      }
      if (event === 'lot') rotate(first('.cm-lot-pin'));
      if (event === 'progress') {
        const bobber = first('.cm-progress-sign');
        rotate(bobber);
        play(bobber, bounce, 820);
      }
      if (event === 'sold') {
        const win = first('.cm-prize');
        if (!win) return;
        sparkle(win);
        win.querySelectorAll('.cm-turn:not(.cm-firework)').forEach((el, i) => {
          rotate(el, 100 + i * 160);
          play(el, [{transform: 'translateY(50%) scale(.1)', opacity: 0}, {transform: 'translateY(-36%) scale(1.1)', opacity: 1},
            {transform: 'translateY(0) scale(1)', opacity: 1}], 970, i * 120);
        });
        // Cast three little gold stars to each side, clear of the price and lot.
        win.querySelectorAll('.cm-firework').forEach((el, i) => {
          const sign = i % 2 ? 1 : -1, lane = Math.floor(i / 2);
          const arc = (x,y,s) => 'translate(' + sign*x + '%,' + y + '%) scale(' + s + ')';
          const lag = 60 + lane * 105;
          rotate(el, lag);
          play(el, [
            {opacity:0, transform:arc(150,10,.2)},
            {opacity:1, transform:arc(365+lane*65,-110-lane*85,1.35), offset:.28},
            {opacity:.94, transform:arc(495+lane*104,15-lane*74,.85), offset:.59},
            {opacity:0, transform:arc(530+lane*130,260-lane*64,.18)}
          ], 1250, lag);
        });
      }
      if (Object.prototype.hasOwnProperty.call(signs, event)) {
        const group = first('[data-bid-metric="' + event + '"],[data-buyer-metric="' + event + '"]');
        rotate(group);
        const pin = group?.querySelector('.cm-medal');
        if (event === 'live') {
          // A new leading bid reels the berry back into its pin. No text moves.
          play(pin?.querySelector('.cm-turn'), [
            {transform:'translate(215%,225%) scale(.25)',opacity:0},
            {transform:'translate(148%,24%) scale(1.4)',opacity:1,offset:.28},
            {transform:'translate(47%,-35%) scale(1.12)',opacity:1,offset:.62},
            {transform:'translate(0,0) scale(1)',opacity:1}
          ], 720);
          sparkle(pin);
        } else play(pin, bounce, 660);
        if (event !== 'live') play(first('.cm-peek'), bounce, 790);
      }
    };
    let previous;
    const visibility = e => { sourceVisible = e.detail?.visible !== false; if (!sourceVisible) stop(); };
    const activity = e => { sourceActive = e.detail?.active !== false; if (!sourceActive) stop(); };
    view.addEventListener?.('obsSourceVisibleChanged', visibility);
    view.addEventListener?.('obsSourceActiveChanged', activity);
    doc.addEventListener('visibilitychange', stop);
    reduce?.addEventListener?.('change', stop);
    return {
      update(scene, m) {
        const next = snapshot(m), events = changes(previous, next);
        previous = next;
        if (m.editor || doc.hidden || !sourceVisible || !sourceActive || reduce?.matches || view.navigator?.connection?.saveData) return stop();
        for (const [el, animation] of active) if (!scene.contains(el)) { animation.cancel(); active.delete(el); }
        for (const event of events) run(scene, event);
      },
      release() {
        stop();
        view.removeEventListener?.('obsSourceVisibleChanged', visibility);
        view.removeEventListener?.('obsSourceActiveChanged', activity);
        doc.removeEventListener('visibilitychange', stop);
        reduce?.removeEventListener?.('change', stop);
      }
    };
  }

  function sync(stage, model) {
    const scene = enabled(model) && stage.querySelector('.clab-moon');
    let show = shows.get(stage);
    if (!scene) {
      show?.release();
      shows.delete(stage);
      return;
    }
    if (!show) { show = watch(stage); shows.set(stage, show); }
    show.update(scene, model);
  }
  return Object.freeze({decorate, sync, changes, snapshot});
});
