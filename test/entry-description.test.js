'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {editor,omitted}=require('../public/ong/description');
const Morph=require('../public/entry-morph-template');
const base={version:1,combos:['릴리화이트'],traits:{초초:'',아잔틱:''}};
test('RTB typed notes have no automatic normal or duplicate morph on the live card',()=>{
 for(const note of ['','노말','파이드','아잔틱\n100% 헷 초초','릴리화이트\n헷 아잔틱 100%']){
   const copy=editor({},true).values(note);
   assert.equal(Morph.submissionError(copy),'');assert.deepEqual(copy.morphSelection,omitted());
   assert.equal(Morph.broadcastCopy(copy).morph,'');assert.equal(Morph.broadcastCopy(copy).note,note);
   assert.deepEqual(editor(copy,true).values(note),copy);
 }
});
test('editing a weight keeps old selections, editing the description writes only the new note',()=>{
 const old={morph:'릴리',morphSelection:base,note:'첫 산란 전'},ui=editor(old,true);
 assert.equal(ui.initial,'릴리\n첫 산란 전');assert.deepEqual(ui.values(ui.initial),old);
 const copy=ui.values('파이드\n헷 아잔틱 100%');
 assert.equal(copy.morph,'');assert.equal(Morph.submissionError(copy),'');
 assert.equal(editor(copy,true).initial,copy.note);
 assert.equal(ui.values('').note,'');
 const dupe=editor({...old,note:'릴리\n첫 산란 전'},true);
 assert.equal(dupe.initial,ui.initial);assert.equal(dupe.values(dupe.initial).morph,'');
});
test('long legacy fields are not truncated, silently removed or mixed with parent details',()=>{
 const old={morph:'릴리',morphSelection:base,note:'1234567890\n1234567890\n1234567890'};
 const ui=editor(old,true);assert.equal(ui.extra,old.morph);assert.deepEqual(ui.values(ui.initial),old);
 assert.equal(ui.values('새 특징').morph,old.morph);assert.equal(ui.values('새 특징',false).morph,'');
 const legacy=editor({morph:'기존 모프',note:old.note},true);assert.ok(legacy.values('수정').error);
 assert.equal(legacy.values('수정',false).note,'수정');
});
