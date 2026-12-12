'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{parseHTML}=require('linkedom');
const Note=require('../public/entry-note-policy');

test('notes count Unicode code points, keep line breaks, and reject a fourth explicit line',()=>{
 assert.equal(Note.inspect('가'.repeat(40)).valid,true);
 assert.equal(Note.inspect('🦎'.repeat(40)).length,40);
 assert.equal(Note.inspect('🦎'.repeat(40)).valid,true);
 assert.equal(Note.inspect('🦎'.repeat(41)).valid,false);
 assert.equal(Note.inspect('하나\r\n둘\r셋').text,'하나\n둘\n셋');
 assert.equal(Note.inspect('하나\n둘\n셋').valid,true);
 assert.equal(Note.inspect('하나\n둘\n셋\n넷').valid,false);
 assert.equal(Note.inspect('').valid,true);
});
test('only an unchanged legacy note is exempt; changed long text must be corrected',()=>{
 const old='옛 비고 '.repeat(150);
 assert.equal(Note.validate(old,old).legacy,true);
 assert.equal(Note.validate(old,old).valid,true);
 assert.equal(Note.validate(old+'변경',old).valid,false);
 assert.equal(Note.validate('새 비고',old).valid,true);
 assert.equal(Note.validate('',old).valid,true);
 assert.equal(Note.validate(old).valid,false);
});
function field(value='',previous,limits={}){
 const {document,window}=parseHTML('<textarea></textarea><small id="counter"></small><small id="error"></small>');
 const input=document.querySelector('textarea'),counter=document.querySelector('#counter'),error=document.querySelector('#error');
 input.value=value;input.selectionStart=input.selectionEnd=value.length;
 input.setSelectionRange=(start,end)=>{input.selectionStart=start;input.selectionEnd=end;};
 const bound=Note.bind(input,{previous,counter,error,...limits});
 const before=(data,type='insertText',composing=false)=>{const event=new window.Event('beforeinput',{cancelable:true});Object.assign(event,{data,inputType:type,isComposing:composing});input.dispatchEvent(event);return event};
 return {input,counter,error,bound,window,before};
}
test('known insertions and pasted text are rejected whole without clipping the author text',()=>{
 const f=field('가'.repeat(39));assert.equal(f.before('나').defaultPrevented,false);
 assert.equal(f.before('나다').defaultPrevented,true);assert.equal(f.input.value,'가'.repeat(39));assert.match(f.error.textContent,/40자/);
 const paste=new f.window.Event('paste',{cancelable:true});paste.clipboardData={getData:()=> '🦎🦎'};f.input.dispatchEvent(paste);assert.equal(paste.defaultPrevented,true);
 f.input.selectionStart=0;f.input.selectionEnd=2;assert.equal(f.before('🦎🦎').defaultPrevented,false);
});
test('third line break is prevented; IME overflow remains intact with accessible error until corrected',()=>{
 const f=field('가\n나\n다');assert.equal(f.before(null,'insertLineBreak').defaultPrevented,true);
 const long='🦎'.repeat(41);assert.equal(f.before(long,'insertCompositionText',true).defaultPrevented,false);
 f.input.value=long;f.input.dispatchEvent(new f.window.Event('compositionend'));
 assert.equal(f.input.value,long);assert.equal(f.input.getAttribute('aria-invalid'),'true');assert.match(f.counter.textContent,/41\/40자/);assert.equal(f.bound.validate().valid,false);
 f.input.value='완료';f.input.dispatchEvent(new f.window.Event('input'));assert.equal(f.input.hasAttribute('aria-invalid'),false);assert.equal(f.error.hidden,true);
});
test('legacy field is preserved and live counters do not impose UTF-16 maxlength',()=>{
 const old='🦎'.repeat(70),f=field(old,old);assert.equal(f.input.value,old);assert.equal(f.input.hasAttribute('maxlength'),false);
 assert.equal(f.bound.validate().valid,true);assert.equal(f.input.hasAttribute('aria-invalid'),false);assert.match(f.error.textContent,/기존 비고 유지/);
 f.input.value=old+'수정';assert.equal(f.bound.validate().valid,false);
});
test('RTB wraps ten Unicode characters per line, counts spaces but not line breaks and keeps manual breaks',()=>{
 const r=Note.inspect('가'.repeat(30),Note.RTB_LIMITS);assert.equal(r.valid,true);assert.equal(r.text,Array(3).fill('가'.repeat(10)).join('\n'));assert.equal(r.length,30);assert.equal(r.lines,3);
 assert.equal(Note.inspect('🦎'.repeat(30),Note.RTB_LIMITS).valid,true);assert.equal(Note.inspect('가'.repeat(31),Note.RTB_LIMITS).valid,false);
 assert.equal(Note.inspect('12345 7890',Note.RTB_LIMITS).length,10);
 assert.equal(Note.inspect('짧은 줄\n두번째 줄\n마지막',Note.RTB_LIMITS).text,'짧은 줄\n두번째 줄\n마지막');
 assert.equal(Note.inspect('가\n나\n다\n라',Note.RTB_LIMITS).valid,false);
 assert.equal(Note.inspect('가'.repeat(21)+'\n끝',Note.RTB_LIMITS).valid,false);
});
test('RTB typing reflows earlier edits, preserves manual breaks and backspaces through automatic wraps',()=>{
 const f=field('',undefined,Note.RTB_LIMITS);
 const edit=(text,caret=text.length)=>{f.input.value=text;f.input.setSelectionRange(caret,caret);f.input.dispatchEvent(new f.window.Event('input'));};
 edit('1234567890ABCDE');assert.equal(f.input.value,'1234567890\nABCDE');assert.equal(f.input.selectionStart,16);
 edit('X'+f.input.value,1);assert.equal(f.input.value,'X123456789\n0ABCDE');assert.equal(f.input.selectionStart,1);
 f.input.setSelectionRange(11,11);assert.equal(f.before(null,'deleteContentBackward').defaultPrevented,true);assert.equal(f.input.value,'X123456780\nABCDE');
 edit('짧은 줄\n1234567890ABCDE');assert.equal(f.input.value,'짧은 줄\n1234567890\nABCDE');assert.equal(f.bound.validate().valid,true);
});
test('RTB rejects over-limit paste whole and waits for Hangul composition before wrapping without clipping',()=>{
 const f=field('',undefined,Note.RTB_LIMITS),paste=new f.window.Event('paste',{cancelable:true});paste.clipboardData={getData:()=> '가'.repeat(31)};f.input.dispatchEvent(paste);assert.equal(paste.defaultPrevented,true);assert.equal(f.input.value,'');
 f.input.dispatchEvent(new f.window.Event('compositionstart'));f.input.value='가'.repeat(11);f.input.setSelectionRange(11,11);const event=new f.window.Event('input');event.isComposing=true;f.input.dispatchEvent(event);assert.equal(f.input.value,'가'.repeat(11));
 f.input.dispatchEvent(new f.window.Event('compositionend'));assert.equal(f.input.value,'가'.repeat(10)+'\n가');assert.equal(f.input.selectionStart,12);
 f.input.value='나'.repeat(31);f.input.dispatchEvent(new f.window.Event('compositionend'));assert.equal(f.input.value.replace(/\n/g,''),'나'.repeat(31));assert.equal(f.bound.validate().valid,false);assert.match(f.counter.textContent,/31\/30자/);
});
