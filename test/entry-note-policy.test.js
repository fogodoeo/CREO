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
function field(value='',previous){
 const {document,window}=parseHTML('<textarea></textarea><small id="counter"></small><small id="error"></small>');
 const input=document.querySelector('textarea'),counter=document.querySelector('#counter'),error=document.querySelector('#error');
 input.value=value;input.selectionStart=input.selectionEnd=value.length;
 const bound=Note.bind(input,{previous,counter,error});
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
