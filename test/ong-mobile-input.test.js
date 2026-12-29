'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {parseHTML}=require('linkedom');
const source=file=>fs.readFileSync(require.resolve('../public/'+file+'.js'),'utf8');

function dom(){
 const {document,window}=parseHTML('<html><body><div data-ong-guide></div></body></html>');
 const {Element,HTMLDetailsElement,Event}=window;
 const frameQueue=[];
 const context={document,window,Element,HTMLDetailsElement,Event,innerWidth:390,innerHeight:844,
  requestAnimationFrame:fn=>frameQueue.push(fn),getComputedStyle:n=>n.style};
 const flush=()=>{assert.equal(frameQueue.length,1);frameQueue.shift()()};
 const trigger=(node,name)=>node.dispatchEvent(new Event(name));
 const viewport=document.createElement('span');
 window.visualViewport=Object.assign(viewport,{height:844,offsetTop:0,scale:1});
 window.OngSymbols={ic:()=>'<svg></svg>'};
 vm.runInNewContext(source('ong/app'),context);
 const host=document.querySelector('ong-mobile'),page=document.documentElement;
 page.setAttribute('data-ong-ui','');
 flush();
 return {window,document,context,host,page,viewport,flush,trigger};
}

test('panning the visual viewport clips neither a fixed guide nor a bottom sheet and restores both',()=>{
 const {viewport,page,document,host,flush,trigger}=dom();
 const guide=document.querySelector('[data-ong-guide]');
 const css=key=>page.style.getPropertyValue('--ong-'+key);
 Object.assign(viewport,{height:310.2,offsetTop:96.6});
 trigger(viewport,'scroll');trigger(viewport,'resize');flush();
 assert.deepEqual(['height','top','bottom'].map(css),['310px','97px','437px']);
 assert.ok(guide.hasAttribute('data-keyboard')&&host.hasAttribute('data-short-keys'));
 Object.assign(viewport,{height:524,offsetTop:-5});
 trigger(viewport,'scroll');flush();
 assert.deepEqual(['height','top','bottom'].map(css),['524px','0px','320px']);
 assert.ok(!host.hasAttribute('data-short-keys'));
 Object.assign(viewport,{height:844,offsetTop:15});
 trigger(viewport,'resize');flush();
 assert.deepEqual(['height','top','bottom'].map(css),['844px','0px','0px']);
 assert.ok(!guide.hasAttribute('data-keyboard')&&!host.hasAttribute('data-keyboard')&&!page.hasAttribute('data-ong-keys'));
});

test('layout-only resize finds the shadow text field, but zoom and read-only fields do not shrink the interface',()=>{
 const {window,context,host,page,document,viewport,trigger,flush}=dom();
 const field=document.createElement('textarea');
 host.shadowRoot.append(field);
 document.activeElement=host;host.shadowRoot.activeElement=field;
 field.getBoundingClientRect=()=>({top:100,bottom:150,height:50});
 context.innerHeight=viewport.height=510;
 trigger(window,'resize');flush();
 assert.ok(page.hasAttribute('data-ong-keys'));
 viewport.scale=1.75;viewport.height=290;
 trigger(viewport,'resize');flush();
 assert.ok(!page.hasAttribute('data-ong-keys'));
 assert.equal(page.style.getPropertyValue('--ong-height'),'510px');
 field.readOnly=true;viewport.scale=1;viewport.height=context.innerHeight=370;
 trigger(window,'resize');flush();
 assert.ok(!page.hasAttribute('data-ong-keys'));
});

test('keyboard resizing inside the postcode frame keeps the search dialog compact until restoration',()=>{
 const {window,context,document,viewport,trigger,flush,page}=dom();
 const dialog=document.createElement('dialog');
 dialog.setAttribute('open','');dialog.className='tf-address-dialog';
 dialog.innerHTML='<iframe title="주소 검색"></iframe>';document.body.append(dialog);
 document.activeElement=dialog.firstElementChild;
 for(const h of [580,250,844]){
  context.innerHeight=viewport.height=h;
  trigger(window,'resize');flush();
  assert.equal(page.hasAttribute('data-ong-keys'),h!==844);
  assert.equal(page.style.getPropertyValue('--ong-height'),h+'px');
 }
 dialog.removeAttribute('open');
 context.innerHeight=viewport.height=250;
 trigger(window,'resize');flush();
 assert.equal(page.hasAttribute('data-ong-keys'),false);
});

test('parent search makes room for one result, leaves the outer layer in place and does not creep after repeat events',()=>{
 const {host,document,trigger,viewport,flush}=dom();
 const form=document.createElement('form');
 form.innerHTML='<div><input aria-controls="matches"><div class="od-parent-matches" id="matches"></div></div>';
 document.body.append(form);
 const list=form.firstElementChild,field=form.querySelector('input');
 document.activeElement=field;
 for(const part of [form,list]){
  Object.assign(part,{clientHeight:212,scrollHeight:600,scrollTop:0,clientTop:0});
  part.style.overflowY='auto';
  part.getBoundingClientRect=()=>({top:82,bottom:294});
 }
 field.getBoundingClientRect=()=>({top:273-list.scrollTop,bottom:323-list.scrollTop,height:50});
 Object.assign(viewport,{height:320,offsetTop:45});
 for(const event of ['resize','scroll','resize']){
  trigger(viewport,event);flush();
  assert.equal(list.scrollTop,107);
  assert.equal(form.scrollTop,0);
 }
 list.scrollTop=245;
 trigger(viewport,'scroll');flush();
 assert.equal(field.getBoundingClientRect().top,92);
 assert.ok(host.hasAttribute('data-keyboard'));
 // A 195px landscape viewport leaves 107px between the header and actions.
 for(const part of [form,list]){
  Object.assign(part,{clientHeight:107,scrollTop:0});
  part.getBoundingClientRect=()=>({top:82,bottom:189});
 }
 viewport.height=195;
 trigger(viewport,'resize');flush();
 assert.equal(field.getBoundingClientRect().top,86);
 assert.ok(field.getBoundingClientRect().bottom+49<=189);
 assert.equal(form.scrollTop,0);
});

test('standalone transfer form scrolls its document while dialogs keep the underlying page still',()=>{
 const {page,document,viewport,trigger,flush}=dom();
 page.removeAttribute('data-ong-ui');
 const field=document.createElement('input');field.type='tel';
 document.body.append(field);document.activeElement=field;
 const scroller=document.scrollingElement={scrollTop:0};
 field.getBoundingClientRect=()=>({top:616-scroller.scrollTop,bottom:670-scroller.scrollTop,height:54});
 Object.assign(viewport,{height:350,offsetTop:73});
 trigger(viewport,'resize');flush();
 assert.equal(scroller.scrollTop,257);
 const dialog=document.createElement('dialog');
 document.body.append(dialog);dialog.append(field);
 scroller.scrollTop=0;
 trigger(viewport,'scroll');flush();
 assert.equal(scroller.scrollTop,0);
});

test('standalone station picker keeps the first result and price visible under the search field',()=>{
 const {page,document,viewport,trigger,flush}=dom();
 page.removeAttribute('data-ong-ui');
 const field=document.createElement('input');
 field.type='search';field.id='parge-search';
 document.body.append(field);document.activeElement=field;
 const scroller=document.scrollingElement={scrollTop:0};
 field.getBoundingClientRect=()=>({top:505-scroller.scrollTop,bottom:557-scroller.scrollTop,height:52});
 Object.assign(viewport,{height:250,offsetTop:66});
 for(const event of ['resize','scroll','resize']){
  trigger(viewport,event);flush();
  assert.equal(scroller.scrollTop,397);
  assert.equal(field.getBoundingClientRect().bottom+146,306);
 }
 viewport.height=134;
 trigger(viewport,'resize');flush();
 assert.equal(field.getBoundingClientRect().top,76);
 assert.equal(page.hasAttribute('data-ong-tight-keys'),true);
 viewport.height=250;trigger(viewport,'resize');flush();
 assert.equal(page.hasAttribute('data-ong-tight-keys'),false);
});

test('reservation and archive dialogs scroll only enough to show the focused input and its confirmation',()=>{
 for(const id of ['reserve-form','connect-form']){
  const {page,document,viewport,trigger,flush}=dom();
  page.removeAttribute('data-ong-ui');
  const dialog=document.createElement('dialog');
  dialog.innerHTML='<form id="'+id+'"><input type="number"><button type="submit">확정</button></form>';
  const field=dialog.querySelector('input'),button=dialog.querySelector('button');
  Object.defineProperty(field,'form',{value:dialog.firstElementChild});
  document.body.append(dialog);document.activeElement=field;
  document.scrollingElement={scrollTop:20};
  Object.assign(dialog,{clientTop:0,clientHeight:250,scrollTop:0,scrollHeight:750});
  dialog.style.overflowY='auto';
  dialog.getBoundingClientRect=()=>({top:69,bottom:319});
  field.getBoundingClientRect=()=>({top:280-dialog.scrollTop,bottom:334-dialog.scrollTop,height:54});
  button.getBoundingClientRect=()=>({bottom:426-dialog.scrollTop});
  Object.assign(viewport,{height:250,offsetTop:69});
  for(const event of ['resize','scroll']){
   trigger(viewport,event);flush();
   assert.equal(dialog.scrollTop,117);
   assert.equal(document.scrollingElement.scrollTop,20);
  }
 }
});

test('inquiry number stays private by choice, not when a custom number is blank or invalid',()=>{
 const {window,document,context}=dom();
 window.CreoContactNumber=require('../public/contact-number');
 vm.runInNewContext(source('vendor-transfer-profile'),context);
 const form=document.createElement('form'),host=document.createElement('details');
 form.append(host);document.body.append(form);
 const read=window.CreoVendorTransferProfile.inquiryPicker(host,[
   {value:'shared',label:'업체 연락처',phone:'010-0000-0001'},
   {value:'custom',label:'다른 번호 입력'},
   {value:'private',label:'전화 비공개'}
 ],'shared');
 const input=host.querySelector('#inquiry-phone');
 const choose=id=>{
  const radio=host.querySelector('#contact-'+id);
  for(const item of host.querySelectorAll('input[type=radio]'))item.toggleAttribute('checked',item===radio);
  radio.onchange();
 };
 const submit=()=>form.dispatchEvent(new window.Event('submit',{cancelable:true,bubbles:true}));
 choose('shared');assert.ok(input.disabled);assert.equal(read().route,'shared');
 choose('separate');assert.equal(input.disabled,false);assert.equal(submit(),false);
 assert.equal(input.getAttribute('aria-invalid'),'true');
 input.value='02-123';assert.equal(submit(),false);
 input.value='0531230044';input.oninput();input.onblur();
 assert.equal(read().phone,'053-123-0044');assert.equal(submit(),true);
 choose('private');assert.equal(read().route,'private');assert.ok(input.disabled);
 assert.ok(!input.hasAttribute('aria-invalid'));assert.ok(submit());
});

test('editing a slotted station search keeps the same focused input through Korean composition',()=>{
 const src=fs.readFileSync(require.resolve('../public/buyer-shipping.html'),'utf8');
 const {document}=parseHTML('<html><body><div id="parge" slot="locations"><input id="parge-search"><div id="parge-results"></div></div></body></html>');
 const $=id=>document.getElementById(id);
 const {state,counts}={state:{pargeShop:'',pargeRegion:'',saved:true,searchLimit:80},counts:{full:0,results:0}};
 const ctx={state,$,norm:v=>v.trim(),render:()=>counts.full++,renderParge:()=>counts.results++};
 vm.runInNewContext(src.slice(src.indexOf('function searchStations('),src.indexOf("$('change-destination').onclick=")),ctx);
 const input=$('parge-search');
 for(const value of ['ㄷ','대','대ㄱ','대구','']){
  input.value=value;$('parge-results').scrollTop=225;
  input.oninput({target:input,isComposing:true});
  assert.equal(state.query,value);assert.equal(state.searchLimit,40);
  assert.equal($('parge-results').scrollTop,0);
 }
 assert.equal(state.saved,false);assert.equal(state.dirty,true);
 assert.deepEqual(counts,{full:0,results:5});
 $('parge').removeAttribute('slot');
 input.oninput({target:input});
 assert.equal(counts.full,1,'the standalone form must still recompute its payment state');
});

test('a photo or keyboard resize exposes the last draft line without changing earlier edits',()=>{
 const src=source('ong/talk'),start=src.indexOf(' function showDraftEnd(');
 const testScope={};vm.runInNewContext(src.slice(start,src.indexOf(' function trackReadingPosition(',start)),testScope);
 const draft={value:'수령 문의입니다',clientHeight:50,scrollHeight:122,scrollTop:0,matches:()=>true};
 draft.selectionStart=draft.value.length;
 testScope.showDraftEnd(draft);assert.equal(draft.scrollTop,122);
 draft.selectionStart=2;draft.scrollTop=18;
 testScope.showDraftEnd(draft);assert.equal(draft.scrollTop,18);
 draft.selectionStart=draft.value.length;draft.matches=()=>false;
 testScope.showDraftEnd(draft);assert.equal(draft.scrollTop,18);
});

test('chat follows its most recent message on resize without dragging a reader away from earlier messages',()=>{
 const src=source('ong/talk'),start=src.indexOf(' const lastAtBottom='),end=src.indexOf(' const obscured=',start);
 let active=true,seen=0;
 class Size{
  constructor(fn){this.notify=fn}
  observe(node){this.node=node}
 }
 const context={alive:()=>active,scheduleSeen:()=>seen++,ResizeObserver:Size};
 vm.runInNewContext(src.slice(start,end),context);
 const x={},box={clientHeight:500,scrollTop:500,scrollHeight:1000,addEventListener(_,fn){this.scroll=fn}};
 context.trackReadingPosition(x,box);
 assert.equal(x.roomSize.node,box);
 box.clientHeight=200;x.roomSize.notify();
 assert.equal(box.scrollTop,box.scrollHeight);
 assert.equal(seen,1);
 box.scrollTop=135;box.scroll();box.clientHeight=320;x.roomSize.notify();
 assert.equal(box.scrollTop,135);assert.equal(seen,1);
 active=false;x.roomSize.notify();assert.equal(seen,1);
});
