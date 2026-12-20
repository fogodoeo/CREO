'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const morph = require('../public/entry-morph-template');

test('each recessive has an independent state, and possible het stays distinct from 100% het', () => {
  const value = morph.empty(); value.combos = ['세이블']; value.traits.아잔틱 = 'visual';
  for (const [status, expected] of [['het50','헷50'],['het66','헷66'],['het100','헷100']]) {
    value.traits.초초 = status;
    assert.equal(morph.format(value), `아잔틱 ${expected} 초초 세이블`);
    assert.equal(morph.parse(morph.format(value)).traits.초초, status);
    assert.equal(morph.validate(value), '');
  }
});
test('compound labels do not infer or add genetic states', () => {
  const value = morph.empty(); value.combos = ['프라푸치노', '세이블'];
  assert.equal(morph.format(value), '세이블 프라푸치노');
  assert.deepEqual(value.traits, { 아잔틱:'', 초초:'' });
  assert.equal(morph.format({ ...value, parents:{sire:{morph:'아잔틱'}}, photoIds:['photo'] }), '세이블 프라푸치노');
});
test('empty selection displays normal without inventing a genetic state; explicit unknown stays distinct', () => {
  const value = morph.empty(); assert.equal(morph.format(value), '노말');assert.deepEqual(morph.parse('노말'),value);
  value.traits.아잔틱 = 'unknown'; assert.equal(morph.format(value), '아잔틱 미확인');
});
test('every RTB combination including pied round trips through current and previous labels without merging loci', () => {
  for (const [a] of morph.states) for (const [b] of morph.states) {
    for (let bits = 0; bits < 2 ** morph.combos.length; bits++) {
      const value = morph.empty(); value.traits = {아잔틱:a, 초초:b};
      value.combos = morph.combos.filter((_, index) => bits & (1 << index));
      const label = morph.format(value);
      assert.doesNotMatch(label, /\/|\s{2}|^\s|\s$/);
      assert.deepEqual(morph.parse(label), value);
      assert.deepEqual(morph.suggest(label), value);
      assert.deepEqual(morph.parse(morph.format(value, null)), value);
    }
  }
});
test('RTB always shows recessives before combos while the unconfigured helper keeps its original format', () => {
  const value = { ...morph.empty(), traits:{ 초초:'het66', 아잔틱:'het100' }, combos:['카푸치노','릴리화이트'] };
  const current = '헷100 아잔틱 헷66 초초 릴리 카푸치노';
  const old = '릴리 / 카푸치노 / 헷100 아잔틱 / 헷66 초초';
  assert.equal(morph.format(value), current);
  assert.equal(morph.format(value, null), old);
  assert.equal(morph.suggest(current, null), null);
  assert.equal(morph.parse(current, null), null);
  for (const input of [old, '릴리화이트 / 카푸치노 / 헷100 아잔틱 / 헷66 초초', current, '  헷100   아잔틱 헷66 초초  릴리 카푸치노 ']) {
    assert.equal(morph.format(morph.suggest(input)), current);
  }
  assert.deepEqual(value.combos, ['카푸치노','릴리화이트']);
});
test('orphaned probabilities and duplicate labels cannot cross token boundaries on import', () => {
  for (const raw of ['헷100 / 아잔틱', '아잔틱 초초 100헷', '헷100 헷66 초초', '초초 헷50 초초', '릴리 릴리화이트', '아잔틱 미확인 헷100 아잔틱', '노말 릴리', '릴리 실험']) {
    assert.equal(morph.parse(raw), null, raw);
    assert.equal(morph.suggest(raw), null, raw);
  }
});
test('the morph result only displays a value in selection mode, without empty hints', () => {
  const { parseHTML } = require('linkedom');
  const { document } = parseHTML('<button id="entry-morph-mode"></button><input><div></div><output id="entry-morph-result"></output>');
  const input = document.querySelector('input'), host = document.querySelector('div');
  const mode = document.getElementById('entry-morph-mode'), result = document.querySelector('output');
  morph.bind(input, host);
  assert.equal(host.querySelector('.morph-tap-hint'), null);
  assert.equal(result.hidden, true);
  assert.equal(result.textContent, '');
  host.querySelector('[data-morph-trait="아잔틱"][data-morph-state="het66"]').click();
  assert.equal(result.hidden, false);
  assert.equal(result.textContent, '헷66 아잔틱');
  mode.click();
  assert.equal(result.hidden, true);
  input.value = '';
  input.dispatchEvent(new document.defaultView.Event('input', {bubbles:true}));
  mode.click();
  assert.equal(result.hidden, true);
  assert.equal(result.textContent, '');
  assert.equal(input.value, '');
});
test('the editor preserves an unconfirmed import and only changes its label on a configured RTB channel', () => {
  const { parseHTML } = require('linkedom');
  const old = '릴리 / 카푸치노 / 헷100 아잔틱 / 헷66 초초';
  for (const standard of [undefined, morph.STANDARD]) {
    const { document } = parseHTML('<html><body><button id="entry-morph-mode"></button><input><div></div><output id="entry-morph-result"></output></body></html>');
    const input = document.querySelector('input'), host = document.querySelector('div');
    input.value = old;
    morph.bind(input, host, { standard });
    assert.equal(input.value, old);
    assert.ok(!input.morphSelection);
    const review = host.querySelector('#morph-source-review button');
    assert.equal(!!review, !!standard);
    if (review) {
      review.click();
      assert.equal(input.value, '헷100 아잔틱 헷66 초초 릴리 카푸치노');
      assert.equal(input.morphSelection.traits.초초, 'het66');
    }
    host.querySelector('[data-morph-trait="초초"][data-morph-state="het50"]').click();
    assert.equal(input.value, standard ? '헷100 아잔틱 헷50 초초 릴리 카푸치노' : '릴리 / 카푸치노 / 헷100 아잔틱 / 헷50 초초');
  }
});
test('RTB starts without a morph and can switch between an explicit normal, selected traits and notes only', () => {
  const { parseHTML } = require('linkedom');
  const { document } = parseHTML('<html><body><button id="entry-morph-mode"></button><input><div></div><output id="entry-morph-result"></output><textarea id="entry-note"></textarea></body></html>');
  const input=document.querySelector('input'),host=document.querySelector('div');
  const note=document.getElementById('entry-note');note.value='릴리화이트\n헷100 아잔틱';
  morph.bind(input,host,{standard:morph.STANDARD});
  const validate=()=>morph.submissionError({morphSelection:input.morphSelection,note:note.value});
  assert.equal(input.value,'');assert.equal(validate(),'');
  const normal=host.querySelector('#entry-morph-normal'),reset=host.querySelector('#entry-morph-reset');
  const trait=host.querySelector('[data-morph-trait="아잔틱"][data-morph-state="visual"]');
  normal.click();assert.equal(input.value,'노말');assert.equal(normal.getAttribute('aria-pressed'),'true');
  assert.match(validate(),/비고만 표시/);assert.equal(reset.hidden,false);
  trait.click();assert.equal(input.value,'아잔틱');assert.equal(normal.getAttribute('aria-pressed'),'false');
  trait.click();assert.equal(input.value,'');assert.equal(validate(),'');
  normal.click();reset.click();assert.equal(reset.hidden,true);assert.equal(validate(),'');
  assert.equal(note.value,'릴리화이트\n헷100 아잔틱');assert.equal(input.morphSelection.omitted,true);
});
test('RTB keeps each lineage independent and groups pied with the other morphs through toggles and reopen', () => {
  const { parseHTML } = require('linkedom');
  function open(saved) {
    const { document } = parseHTML('<html><body><button id="entry-morph-mode"></button><input id="morph"><div></div><output id="entry-morph-result"></output></body></html>');
    const input = document.querySelector('#morph'), host = document.querySelector('div');
    morph.bind(input,host,{standard:morph.STANDARD,selection:saved});
    return {input,host,pied:host.querySelector('[data-morph-combo="파이드"]'),normal:host.querySelector('#entry-morph-normal')};
  }
  const {input,host,pied,normal} = open();
  const groups = [...host.querySelectorAll('.morph-tap-group')];
  assert.deepEqual(groups.map(g=>g.querySelector('legend').textContent), ['아잔틱','초초']);
  for (const group of groups) {
    const name = group.querySelector('legend').textContent;
    const buttons = [...group.querySelectorAll('button')];
    assert.deepEqual(buttons.map(b=>b.textContent), [name,'헷100','헷66','헷50']);
    assert.equal(buttons[0].getAttribute('aria-label'),name+' 발현');
    for (const b of buttons.slice(1)) assert.equal(b.getAttribute('aria-label'), name+' '+b.textContent);
  }
  assert.equal(pied.closest('label').nextElementSibling.textContent,'기타');
  assert.equal(normal.closest('.morph-extra-actions')!==null,true);
  normal.click();
  let changes=0;
  input.addEventListener('input',()=>changes++);
  pied.checked=true;
  for(const type of ['input','change']) pied.dispatchEvent(new input.ownerDocument.defaultView.Event(type,{bubbles:true}));
  assert.equal(changes,1);
  assert.equal(input.value,'파이드');
  assert.equal(normal.getAttribute('aria-pressed'),'false');
  groups[0].querySelector('[data-morph-state=het66]').click();
  groups[1].querySelector('[data-morph-state=visual]').click();
  assert.equal(input.value,'헷66 아잔틱 초초 파이드');
  groups[1].querySelector('[data-morph-state=het100]').click();
  assert.equal(input.value,'헷66 아잔틱 헷100 초초 파이드');
  const reopened=open(input.morphSelection);
  assert.equal(reopened.pied.checked,true);
  assert.equal(reopened.input.value,input.value);
  reopened.normal.click();
  assert.equal(reopened.input.value,'노말');
  assert.equal(reopened.pied.checked,false);
  assert.equal(reopened.host.querySelectorAll('[data-morph-trait][aria-pressed=true]').length,0);
  reopened.normal.click();
  assert.equal(reopened.input.morphSelection.omitted,true);
  assert.equal(morph.submissionError({morphSelection:reopened.input.morphSelection,note:'파이드'}),'');
  assert.match(morph.submissionError({morphSelection:input.morphSelection,note:'파이드'}),/비고만 표시/);
});
test('other morph opens one input and round trips alongside toggles in regular and RTB editors',()=>{
  const {parseHTML}=require('linkedom');
  for(const standard of [null,morph.STANDARD]){
    function open(text='',selection) {
      const {document}=parseHTML('<button id="entry-morph-mode"></button><input><div></div><output id="entry-morph-result"></output>');
      const input=document.querySelector('input'),host=document.querySelector('div');
      input.value=text;morph.bind(input,host,{standard,selection});
      const other=host.querySelector('#entry-morph-other'),extra=host.querySelector('#entry-morph-extra');
      return {host,input,extra,other,toggle(checked){other.checked=checked;other.dispatchEvent(new document.defaultView.Event('change',{bubbles:true}));},
        type(text){extra.value=text;extra.dispatchEvent(new document.defaultView.Event('input',{bubbles:true}));}};
    }
    const f=open();
    assert.deepEqual([...f.host.querySelectorAll('.morph-inline-combos span')].map(el=>el.textContent),['릴리','카푸','세이블','프라푸치노','파이드','기타']);
    assert.equal(f.extra.hidden,true);f.toggle(true);assert.equal(f.extra.hidden,false);
    f.type('트라이컬러');assert.equal(f.input.value,'트라이컬러');
    f.host.querySelector('[data-morph-trait=초초][data-morph-state=het50]').click();
    assert.equal(f.input.value,standard?'헷50 초초 트라이컬러':'헷50 초초 / 트라이컬러');
    const r=open(f.input.value,f.input.morphSelection);
    assert.equal(r.extra.value,'트라이컬러');assert.equal(r.other.checked,true);
    r.type('가'.repeat(60));assert.equal(r.input.checkMorph(),false);
    r.type('헷100');assert.equal(r.input.checkMorph(),false);
    r.type('달마시안');assert.equal(r.input.checkMorph(),true);
    r.toggle(false);assert.equal(r.input.value,'헷50 초초');assert.equal(r.extra.hidden,true);
    if(standard){
      assert.equal(morph.broadcastCopy({morphSelection:f.input.morphSelection}).morph,'헷50 초초 트라이컬러');
      f.host.querySelector('#entry-morph-normal').click();
      assert.equal(f.extra.hidden,true);assert.equal(f.input.value,'노말');
      assert.equal(f.input.morphSelection.extra,undefined);
    }
  }
});
test('ambiguous legacy, duplicate or contradictory text is never guessed', () => {
  for (const text of ['아잔틱 66헷', '66% 아잔틱?', '세이블 / 세이블', '아잔틱 / 100% 헷 아잔틱', '기존 사장님 문구', '아잔틱/초초']) assert.equal(morph.parse(text), null);
});
test('extra text cannot duplicate a trait or silently exceed the existing API limit', () => {
  const value = morph.empty(); value.traits.아잔틱 = 'het100';
  value.extra = '아잔틱'; assert.match(morph.validate(value), /선택 항목/);
  value.extra = '트라이컬러'; assert.equal(morph.validate(value), '');
  value.extra = '가'.repeat(60); assert.match(morph.validate(value), /60자/);
  value.extra = '한\n줄'; assert.match(morph.validate(value), /한 줄/);
  assert.equal(morph.validate(morph.empty()), '');
});
