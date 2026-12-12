(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EntryNotePolicy = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const MAX_LENGTH = 40, MAX_LINES = 3;
  const RTB_LIMITS = Object.freeze({maxLength:30,maxLines:3,lineLength:10,countLineBreaks:false});
  const MESSAGE = '비고는 40자 이내, 줄바꿈은 2번까지만 입력해 주세요.';
  // Preserve deliberate line breaks. Do not use cleanText: it collapses lines
  // and slices UTF-16, which can silently destroy legacy notes and emoji.
  function normalize(value) { return String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ''); }
  function layout(value, lineLength=0) {
    let text='',column=0,offset=0;const breaks=[];
    for(const character of Array.from(normalize(value))){
      if(character!=='\n'&&lineLength&&column===lineLength){breaks.push({display:text.length,raw:offset});text+='\n';column=0;}
      text+=character;offset+=character.length;column=character==='\n'?0:column+1;
    }
    return {text,breaks};
  }
  function inspect(value, {maxLength=MAX_LENGTH,maxLines=MAX_LINES,lineLength=0,countLineBreaks=true}={}) {
    const text = layout(value,lineLength).text, length = Array.from(countLineBreaks?text:text.replace(/\n/g,'')).length, lines = text.split('\n').length;
    return { text, length, lines, valid: length <= maxLength && lines <= maxLines };
  }
  function validate(value, previous, limits={}) {
    const result = inspect(value,limits), unchanged = previous !== undefined && result.text === normalize(previous);
    return { ...result, valid: result.valid || unchanged, legacy: !result.valid && unchanged, message: result.valid || unchanged ? '' : limits.lineLength?`비고는 한 줄 ${limits.lineLength}자, 최대 ${limits.maxLines||MAX_LINES}줄까지 입력해 주세요.`:limits.maxLines===2?'비고는 40자 이내, 최대 2줄로 입력해 주세요.':MESSAGE };
  }
  // No native maxlength: it counts surrogate pairs twice and cuts pasted text.
  // Reject a known oversized insertion whole; IME/unknown browser input remains
  // visible with an error so the author can correct it without losing text.
  function bind(input, { previous, counter, error, onChange, maxLength=MAX_LENGTH,maxLines=MAX_LINES,lineLength=0,countLineBreaks=true } = {}) {
    const baseline = previous;
    const limits={maxLength,maxLines,lineLength,countLineBreaks};
    let display=input.value,automatic=[],composing=false;
    // Retain author-entered breaks; reflow only our own automatic breaks when
    // text is inserted, removed or replaced earlier in the textarea.
    function plain(value,caret=value.length){
      let prefix=0,suffix=0;while(prefix<display.length&&prefix<value.length&&display[prefix]===value[prefix])prefix++;
      while(suffix<display.length-prefix&&suffix<value.length-prefix&&display[display.length-1-suffix]===value[value.length-1-suffix])suffix++;
      const removed=automatic.map(b=>b.display<prefix?b.display:b.display>=display.length-suffix?b.display+value.length-display.length:-1).filter(i=>i>=0&&value[i]==='\n');
      const indices=new Set(removed);return {text:value.split('').filter((_,i)=>!indices.has(i)).join(''),caret:caret-removed.filter(i=>i<caret).length};
    }
    function reflow(){
      if(!lineLength||composing)return;
      const raw=plain(input.value),start=plain(input.value,input.selectionStart??input.value.length).caret,end=plain(input.value,input.selectionEnd??input.value.length).caret,result=layout(raw.text,lineLength);
      if(input.value!==result.text){input.value=result.text;const map=n=>n+result.breaks.filter(b=>b.raw<=n).length;input.setSelectionRange?.(map(start),map(end));}
      display=input.value;automatic=result.breaks;
    }
    function render(announce = '') {
      reflow();const result = validate(lineLength?plain(input.value).text:input.value, baseline,limits);
      if (counter) counter.textContent = `${result.length}/${maxLength}자 · ${result.lines}/${maxLines}줄`;
      const message = announce || result.message;
      if (error) { error.textContent = message || (result.legacy ? '기존 비고 유지 · 수정 시 40자 이내' : ''); error.hidden = !error.textContent; }
      if (result.valid) input.removeAttribute('aria-invalid'); else input.setAttribute('aria-invalid', 'true');
      if (typeof input.setCustomValidity === 'function') input.setCustomValidity(result.message);
      if (typeof onChange === 'function') onChange(result);
      return result;
    }
    function acceptInsertion(event, text) {
      if (input.readOnly || text === null || text === undefined || event.isComposing || composing) return;
      const start = input.selectionStart, end = input.selectionEnd;
      if (!Number.isInteger(start) || !Number.isInteger(end)) return;
      const next = input.value.slice(0, start) + text + input.value.slice(end);
      const raw=lineLength?plain(next).text:next;
      if (!inspect(raw,limits).valid) { event.preventDefault(); render(validate(raw,undefined,limits).message); }
    }
    input.addEventListener('beforeinput', event => {
      if(lineLength&&!event.isComposing&&input.selectionStart===input.selectionEnd){
        const at=input.selectionStart,back=event.inputType==='deleteContentBackward',forward=event.inputType==='deleteContentForward',index=back?at-1:at;
        if((back||forward)&&automatic.some(b=>b.display===index)){
          const characters=Array.from(back?input.value.slice(0,index):input.value.slice(index+1)),size=(back?characters.at(-1):characters[0])?.length||0;
          const start=back?index-size:index,end=back?at:index+1+size;
          event.preventDefault();input.value=input.value.slice(0,start)+input.value.slice(end);input.setSelectionRange?.(start,start);render();input.dispatchEvent(new input.ownerDocument.defaultView.Event('input',{bubbles:true}));return;
        }
      }
      if (!String(event.inputType || '').startsWith('insert')) return;
      acceptInsertion(event, ['insertLineBreak', 'insertParagraph'].includes(event.inputType) ? '\n' : event.data);
    });
    input.addEventListener('paste', event => acceptInsertion(event, event.clipboardData?.getData('text/plain')));
    input.addEventListener('compositionstart',()=>{composing=true;});
    input.addEventListener('input', event => {if(event.isComposing){const was=composing;composing=true;render();composing=was;}else render();});
    input.addEventListener('compositionend', () => {composing=false;const before=input.value;render();if(lineLength&&input.value!==before)input.dispatchEvent(new input.ownerDocument.defaultView.Event('input',{bubbles:true}));});
    render();
    return { validate: render };
  }
  return Object.freeze({ MAX_LENGTH, MAX_LINES, RTB_LIMITS, MESSAGE, normalize, inspect, validate, bind });
});
