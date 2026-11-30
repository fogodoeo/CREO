(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EntryNotePolicy = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const MAX_LENGTH = 40, MAX_LINES = 3;
  const MESSAGE = '비고는 40자 이내, 줄바꿈은 2번까지만 입력해 주세요.';
  // Preserve deliberate line breaks. Do not use cleanText: it collapses lines
  // and slices UTF-16, which can silently destroy legacy notes and emoji.
  function normalize(value) { return String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ''); }
  function inspect(value) {
    const text = normalize(value), length = Array.from(text).length, lines = text.split('\n').length;
    return { text, length, lines, valid: length <= MAX_LENGTH && lines <= MAX_LINES };
  }
  function validate(value, previous) {
    const result = inspect(value), unchanged = previous !== undefined && result.text === normalize(previous);
    return { ...result, valid: result.valid || unchanged, legacy: !result.valid && unchanged, message: result.valid || unchanged ? '' : MESSAGE };
  }
  // No native maxlength: it counts surrogate pairs twice and cuts pasted text.
  // Reject a known oversized insertion whole; IME/unknown browser input remains
  // visible with an error so the author can correct it without losing text.
  function bind(input, { previous, counter, error, onChange } = {}) {
    const baseline = previous;
    function render(announce = '') {
      const result = validate(input.value, baseline);
      if (counter) counter.textContent = `${result.length}/${MAX_LENGTH}자 · ${result.lines}/${MAX_LINES}줄`;
      const message = announce || result.message;
      if (error) { error.textContent = message || (result.legacy ? '기존 비고 유지 · 수정 시 40자 이내' : ''); error.hidden = !error.textContent; }
      if (result.valid) input.removeAttribute('aria-invalid'); else input.setAttribute('aria-invalid', 'true');
      if (typeof input.setCustomValidity === 'function') input.setCustomValidity(result.message);
      if (typeof onChange === 'function') onChange(result);
      return result;
    }
    function acceptInsertion(event, text) {
      if (input.readOnly || text === null || text === undefined || event.isComposing) return;
      const start = input.selectionStart, end = input.selectionEnd;
      if (!Number.isInteger(start) || !Number.isInteger(end)) return;
      const next = input.value.slice(0, start) + text + input.value.slice(end);
      if (!inspect(next).valid) { event.preventDefault(); render(MESSAGE); }
    }
    input.addEventListener('beforeinput', event => {
      if (!String(event.inputType || '').startsWith('insert')) return;
      acceptInsertion(event, ['insertLineBreak', 'insertParagraph'].includes(event.inputType) ? '\n' : event.data);
    });
    input.addEventListener('paste', event => acceptInsertion(event, event.clipboardData?.getData('text/plain')));
    input.addEventListener('input', () => render());
    input.addEventListener('compositionend', () => render());
    render();
    return { validate: render };
  }
  return Object.freeze({ MAX_LENGTH, MAX_LINES, MESSAGE, normalize, inspect, validate, bind });
});
