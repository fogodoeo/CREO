'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const {parseHTML} = require('linkedom');
const read = file => fs.readFileSync(require.resolve('../public/rtb-promo' + (file==='html'?'-20261215':'') + '.' + file), 'utf8');

test('Jan 5 public page, rich copy and vendor sheet share one wide poster, one invitation and no roster',async()=>{
  const {broadcast,campaign}=require('../public/ong/rtb-20270105');
  const html=fs.readFileSync(require.resolve('../public/rtb-promo.html'),'utf8');
  const meta=await require('sharp')(require.resolve('../public'+broadcast.poster)).metadata();
  assert.deepEqual([meta.format,meta.width,meta.height],['jpeg',2520,1254]);
  const {document,window}=parseHTML(html);
  const panel=document.getElementById('rtb-material');
  assert.equal(panel.querySelector('img').getAttribute('src'),broadcast.poster);
  assert.equal(document.querySelector('[property="og:image"]').getAttribute('content'),'https://creok.onrender.com'+broadcast.poster);
  const u={ic:()=>'',e:s=>String(s),map:(rows,fn)=>rows.map(fn).join('')};
  const tick=()=>new Promise(r=>setImmediate(r));
  let captured,failOnce=true;
  const clipboard={write:async ([item])=>{captured=item.data},writeText:async value=>{captured=value}};
  class ClipboardItem{constructor(data){this.data=data}}
  function Image(){
    const img=document.createElement('img');
    img.decode=async()=>{if(failOnce){failOnce=false;throw Error('offline')}};
    return img;
  }
  const ctx=vm.createContext({window:{OngMobile:u,ClipboardItem},document,Image,Blob,URL,location:{origin:'https://unit.test'},navigator:{clipboard}});
  for(const file of ['promo','rtb-20270105'])vm.runInContext(fs.readFileSync(require.resolve('../public/ong/'+file+'.js'),'utf8'),ctx);
  await tick();
  assert.ok(panel.querySelector('[data-art-retry]'));
  panel.querySelector('[data-art-retry]').click();await tick();
  assert.equal(panel.querySelector('.kit-cover img').getAttribute('src'),broadcast.poster);
  assert.equal(panel.querySelector('.kit-save a').getAttribute('href'),broadcast.poster);
  assert.equal(panel.querySelectorAll('[data-draft]').length,3);
  const act=async selector=>{await panel.onclick({target:panel.querySelector(selector)})};
  for(const [i,draft] of campaign.drafts.entries()){
    await act('[data-draft="'+i+'"]');
    await act('[data-copy=title]');assert.equal(captured,draft.title);
    await act('[data-copy=post]');
    const text=await captured['text/plain'].text();
    assert.ok(text.endsWith(campaign.invite));assert.equal(text.split(campaign.invite).length,2);
    for(const part of ['1월 5일 화요일 밤 8시','RTB','열성 모프','1부 50명','2부 50명','100명','네이버페이 3,000원권'])assert.ok(text.includes(part),part);
    assert.doesNotMatch(text,/첫 방송|무료 배송|12월 15일|5천 원|신세계/);
    const {document:copy}=parseHTML('<html><body>'+await captured['text/html'].text()+'</body></html>');
    assert.equal(copy.querySelectorAll('img').length,1);
    assert.equal(copy.querySelector('img').getAttribute('src'),'https://unit.test'+broadcast.poster);
    assert.equal(copy.body.lastElementChild.querySelector('a').getAttribute('href'),campaign.invite);
    await act('[data-copy=text]');assert.equal(captured,text);
  }
  const data={...broadcast,campaign,instagram:[{name:'예시업체',username:'EXAMPLE'}],
    permits:[{name:'예시업체',permitNumber:'PERMIT',address:'SAMPLE',phone:'PHONE'}]};
  ctx.window.OngPromo.renderCampaign(panel,data,()=>true);await tick();
  await act('[data-copy=post]');
  for(const blob of Object.values(captured))assert.doesNotMatch(await blob.text(),/예시업체|EXAMPLE|PERMIT|PHONE|SAMPLE/);
  await act('[data-copy=tags]');assert.equal(captured,'@EXAMPLE');
  await act('[data-copy=permits]');assert.match(captured,/PERMIT/);
  clipboard.write=async()=>{throw Error('plain only')};
  await act('[data-copy=post]');assert.ok(captured.endsWith(campaign.invite));
  assert.match(panel.querySelector('.kit-note').textContent,/글만 복사/);
});

test('Archived RTB launch previews and clipboard preserve the vendor and use only the chosen manuscript', async () => {
  const {document,window} = parseHTML(read('html'));
  const get = id => document.getElementById(id);
  const preview = get('preview');
  assert.equal(get('close-preview').closest('#preview-scroll'),null);
  assert.equal(get('draft-body').closest('#preview-scroll'),get('preview-scroll'));
  assert.equal(get('back-to-templates').closest('#draft-body'),null);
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
    get('preview-scroll').scrollTop = 600;
    get(button.dataset.edition==='brief'?'back-to-templates':'close-preview').click();
    assert.equal(preview.open,false);
  }
  choices[1].click();
  assert.equal(get('preview-scroll').scrollTop,0);
  preview.getBoundingClientRect = () => ({left:20,right:340,top:15,bottom:510});
  const point = (type,x) => preview.dispatchEvent(Object.assign(new window.Event(type),{
    isPrimary:true, button:0, clientX:x, clientY:100
  }));
  point('pointerdown',90);
  point('click',5);
  assert.equal(preview.open,true);
  point('pointerdown',5);
  point('pointercancel',5);
  point('click',5);
  assert.equal(preview.open,true);
  point('pointerdown',5);
  point('click',5);
  assert.equal(preview.open,false);
});
