'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const {parseHTML} = require('linkedom');
const read = file => fs.readFileSync(require.resolve('../public/rtb-promo.' + file), 'utf8');

test('RTB previews and clipboard preserve the vendor and use only the chosen manuscript', async () => {
  const {document,window} = parseHTML(read('html'));
  const get = id => document.getElementById(id);
  const preview = get('preview');
  preview.showModal = () => { preview.open = true; };
  preview.close = () => { preview.open = false; preview.dispatchEvent(new window.Event('close')); };
  Object.defineProperty(get('vendor'),'value',{value:'',writable:true});
  let copied;
  const clipboard = {writeText: async value => { copied = value; }};
  vm.runInNewContext(read('js'),{document, location:{hostname:'example.test'}, navigator:{clipboard}});
  const choices = [...get('templates').querySelectorAll('button[data-edition]')];
  assert.deepEqual(choices.map(b=>b.dataset.edition),['prizes','watch','breeders','brief','original']);
  assert.equal(new Set(choices.map(b=>b.dataset.file)).size,choices.length);
  for(const button of [...choices,choices[0]]){
    button.click();
    assert.ok(preview.open);
    if(!get('vendor').value){
      get('vendor').value = '쭌이네';
      get('vendor').dispatchEvent(new window.Event('change'));
    }
    await get('copy-title-button').onclick();
    assert.equal(copied,button.querySelector('strong').textContent);
    if(button.dataset.edition==='prizes') assert.match(copied,/총 250만 원 상당/);
    await get('copy-text').onclick();
    assert.ok(copied.includes('쭌이네입니다.'));
    for(const other of choices){
      assert.equal(copied.replace(/\s+/g,' ').includes(other.querySelector('small').textContent),button===other);
    }
    const invite = 'https://band.us/n/aba7bax9XdB1b';
    assert.equal(copied.split('\n').at(-1),invite);
    assert.equal(copied.split(invite).length,2);
    assert.equal(get('draft-body').lastElementChild.querySelector('a').getAttribute('href'),invite);
    assert.equal(get('draft-body').lastElementChild.previousElementSibling.className,'signature');
    assert.match(copied,/신세계상품권 50만 원/);
    assert.equal(copied.split('총 250만 원 상당').length,2);
    assert.match(copied,/도도시 무료 배송/);
    assert.equal(get('draft-body').querySelectorAll('img').length,3);
    get('close-preview').click();
    assert.equal(preview.open,false);
  }
});
