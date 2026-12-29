'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {parseHTML}=require('linkedom');

const read=file=>fs.readFileSync(path.resolve(__dirname,'../public/ong/',file+'.js'),'utf8');
const {Event}=globalThis;
const base='https://unit.test';
function mobile(url){
  const {document}=parseHTML('<html><body></body></html>');
  const w=Object.assign(new EventTarget(),{document,location:new URL(url,base)});
  w.top=w;w.Event=Event;
  const meta={retired:0,cleared:0,notices:[],zone:'list',ready:true};
  w.OngMobile={
    state:()=>({role:'shop',zone:meta.zone,screen:meta.screen,step:meta.step}),
    active:()=>meta.ready&&!meta.retired,retire:()=>meta.retired++,clearTab:()=>meta.cleared++,
    notify:s=>meta.notices.push(s),el:s=>s==='.frame-nav'?{offsetWidth:meta.width??368}:null
  };
  w.meta=meta;
  return w;
}
function harness(url='/vendor-broadcast.html?token=test'){
  const t=mobile(url),d=t.document,location=t.location;
  const calls=[],reads=[],tasks=new Set(),frames=[],paints=[];
  function push(mode,address){calls.push([mode,address]);location.href=address}
  location.assign=addr=>push('assign',addr);
  location.replace=addr=>push('replace',addr);
  const history=t.history={
    pushState:(_s,_t,url)=>push('push',url),replaceState:(_s,_t,url)=>push('replaceState',url)
  };
  t.OngPrepareScreen=url=>{
    const r={url,cancelled:false,take:()=>r,cancel(){this.cancelled=true}};
    reads.push(r);return r;
  };
  const create=d.createElement.bind(d);
  d.createElement=tag=>{
    const el=create(tag);
    if(tag==='iframe'){
      const w=mobile('about:blank');
      w.top=w.parent=t;w.frameElement=el;w.history=history;
      w.OngScreens={embedded:true};
      Object.defineProperty(el,'contentWindow',{value:w});
      Object.defineProperty(w.document,'URL',{get:()=>w.location.href});
      Object.defineProperty(w.document,'readyState',{value:'complete'});
      frames.push(el);
    }
    return el;
  };
  const context={window:t,history,Event,URL,URLSearchParams,
    setTimeout(fn,ms){const task={fn,ms};tasks.add(task);return task},
    clearTimeout:id=>tasks.delete(id),requestAnimationFrame:fn=>paints.push(fn)};
  const install=window=>vm.runInNewContext(read('screens'),{...context,window});
  install(t);
  function fire(ms=32){
    const task=[...tasks].find(a=>a.ms===ms);
    assert.ok(task,'missing '+ms+'ms task');tasks.delete(task);task.fn();
  }
  async function ready(frame=frames.at(-1),zone='sales'){
    const w=frame.contentWindow;
    w.location.href=frame.src;w.meta.zone=zone;
    fire();await new Promise(resolve=>setImmediate(resolve));
  }
  function paint(){for(const fn of paints.splice(0))fn()}
  return {t,d,frames,reads,calls,ready,fire,paint,install,tasks};
}

test('the old view stays live through loading, layout and paint, then retires exactly once',async()=>{
  const x=harness(),{t,d,frames,reads}=x;
  assert.ok(t.OngScreens.visit('/vendor-checkout.html?token=a'));
  const frame=frames[0],w=frame.contentWindow;
  assert.equal(frame.dataset.ongScreen,'pending');
  assert.ok(frame.hasAttribute('inert'));assert.equal(frame.style.opacity,'0');
  assert.equal(t.OngScreens.claim(t,'wrong'),null);
  w.meta.width=0;await x.ready();assert.equal(t.meta.retired,0);
  assert.equal(t.OngScreens.claim(w,'exact'),reads[0]);
  w.meta.width=360;await x.ready();
  x.paint();assert.equal(t.meta.retired,0);assert.equal(x.calls.length,0);
  x.paint();assert.equal(t.meta.retired,1);assert.equal(d.querySelectorAll('iframe').length,1);
  assert.equal(frame.dataset.ongScreen,'active');assert.equal(frame.hasAttribute('inert'),false);
  assert.equal(t.OngScreens.claim(w,'exact'),null);
  assert.deepEqual(x.calls,[['push',base+'/vendor-checkout.html?token=a']]);
  delete w.OngScreens;x.install(w);
  w.OngScreens.revealed();
  assert.ok(w.OngScreens.openingFocus({type:'focus'}));
  assert.equal(w.OngScreens.openingFocus({type:'vendor-tasks-changed'}),false);
  w.dispatchEvent(new Event('blur'));
  assert.equal(w.OngScreens.openingFocus({type:'focus'}),false);
  assert.ok(w.OngScreens.visit('/vendor-access.html'));
  assert.equal(d.querySelectorAll('iframe').length,2);assert.equal(w.document.querySelectorAll('iframe').length,0);
  await x.ready(frames[1],'jobs');x.paint();x.paint();
  assert.equal(w.meta.retired,1);assert.equal(d.querySelectorAll('iframe').length,1);
  assert.ok(t.OngScreens.open(w,'/vendor-broadcast.html?token=stale'));
  assert.equal(frames.length,2);assert.equal(x.calls.length,2);
});

test('a later tap or user edit cancels an earlier request even after readiness',async()=>{
  const x=harness(),{t,frames,reads,calls}=x;
  t.OngScreens.visit('/vendor-checkout.html?token=one');await x.ready();
  t.OngScreens.visit('/vendor-entries.html?token=two');
  assert.ok(reads[0].cancelled);assert.equal(frames[0].isConnected,false);
  x.paint();x.paint();assert.equal(calls.length,0);assert.equal(t.meta.retired,0);
  t.OngScreens.cancel(t);assert.ok(reads[1].cancelled);
  assert.equal(frames[1].isConnected,false);
  t.OngScreens.visit('/vendor-access.html');await x.ready(frames[2],'jobs');x.paint();x.paint();
  assert.deepEqual(calls.map(x=>x[1]),[base+'/vendor-access.html']);
});

test('unavailable APIs, missing scripts, timeout and saved-form guards do not replace the page',async()=>{
  const x=harness(),{t,frames,calls}=x;
  t.addEventListener('vendor-before-screen',e=>e.preventDefault(),{once:true});
  t.OngScreens.visit('/vendor-access.html');assert.equal(frames.length,0);
  for(const failure of ['unavailable','work-error','script','expiry','modal']){
    t.OngScreens.visit('/vendor-access.html');
    const frame=frames.at(-1),child=frame.contentWindow;
    if(failure==='expiry')x.fire(15000);
    else if(failure==='modal'){
      await x.ready();const dialog=t.document.createElement('dialog');
      dialog.setAttribute('open','');t.document.body.append(dialog);x.paint();x.paint();
    }else{
      if(failure==='script')delete child.OngMobile;
      child.meta.screen='step';child.meta.step=failure;
      await x.ready(frame,null);
    }
    assert.equal(frame.isConnected,false);
  }
  assert.equal(t.meta.retired,0);assert.equal(calls.length,0);assert.ok(t.meta.notices.length>=4);
  assert.ok(x.reads.every(r=>r.cancelled));
});

test('only local vendor navigation runs in the host, never external, preview, auth or transfer targets',async()=>{
  const x=harness('/vendor-access.html?from=kakao'),{t,frames}=x;
  for(const target of [
    'https://other.test/vendor-checkout.html','https://user@unit.test/vendor-access.html',
    '/vendor-access.html?from=kakao','/vendor-broadcast.html?apiOrigin=a','/vendor-access.html?section=channels',
    '/vendor-entries.html?preview=1','/vendor-checkout.html#transfer','/buyer-shipping.html','/s/12345678','javascript:void(0)'
  ])assert.equal(t.OngScreens.visit(target),false);
  assert.equal(frames.length,0);
  t.OngScreens.visit('/vendor-access.html');
  frames[0].contentWindow.meta.screen='login';await x.ready(frames[0],null);
  assert.deepEqual(x.calls,[['replace','/vendor-access.html']]);assert.ok(x.reads[0].cancelled);
});

test('back honors edits, a successful back does not push another history entry',async()=>{
  const x=harness(),{t,frames,calls}=x;
  const previous=t.location.href;
  t.OngScreens.visit('/vendor-access.html');await x.ready();x.paint();x.paint();
  const w=frames[0].contentWindow;
  w.addEventListener('vendor-before-history',e=>e.preventDefault(),{once:true});
  t.location.href=previous;t.dispatchEvent(new Event('popstate'));
  assert.equal(frames.length,1);assert.equal(t.location.pathname,'/vendor-access.html');
  const before=calls.length;
  t.location.href=previous;t.dispatchEvent(new Event('popstate'));
  await x.ready();x.paint();x.paint();assert.equal(calls.length,before);
  assert.equal(t.location.href,previous);assert.equal(w.meta.retired,1);
});

test('only a slow first visit shows the Ongdong2 lockup and it never blocks the first read',async()=>{
  for(const state of ['fast','slow','opening','failed','embedded','dialog','saveData']){
    const w=mobile('/vendor-access.html'),d=w.document,root=d.documentElement,queue=[],reads=[];
    delete w.OngMobile;
    root.dataset.ongRoute='vendor-access';
    root.setAttribute('data-ong-boot','');
    if(state==='embedded')w.top={};
    if(state==='saveData')w.navigator={connection:{saveData:true}};
    w.MutationObserver=d.defaultView.MutationObserver;
    w.setTimeout=(fn,ms)=>queue.push({fn,ms});
    vm.runInNewContext(read('first-read'),{window:w,document:d,location:w.location,URL,URLSearchParams,
      AbortSignal,AbortController,setTimeout:()=>1,clearTimeout(){},sessionStorage:{getItem:()=>null},
      fetch:url=>{reads.push(url);return Promise.resolve({ok:true})}});
    assert.equal(reads.length,1);
    assert.ok(!d.querySelector('[data-ong-launch]'));
    if(state==='fast')root.removeAttribute('data-ong-boot');
    if(state==='failed')root.setAttribute('data-ong-unavailable','');
    if(state==='opening')d.body.append(d.createElement('ong-mobile'));
    if(state==='dialog')d.body.insertAdjacentHTML('beforeend','<dialog open></dialog>');
    for(const task of queue)if(task.ms<=300)task.fn();
    const splash=d.querySelector('[data-ong-launch]');
    if(state!=='slow'&&state!=='saveData'){assert.ok(!splash,state);continue}
    assert.ok(splash);
    assert.equal(splash.hasAttribute('data-static'),state==='saveData');
    assert.equal(splash.getAttribute('role'),'status');
    assert.match(splash.textContent,/옹동2/);
    assert.match(splash.textContent,/IN 하이딩플레이스/);
    assert.doesNotMatch(splash.innerHTML,/motion\.webp|<video|https?:/);
    assert.equal(splash.querySelector('img').getAttribute('src'),'/ong/media/3d/ong.webp');
    assert.equal(splash.querySelector('img').getAttribute('fetchpriority'),'low');
    assert.equal(splash.querySelector('img').getAttribute('loading'),'lazy');
    const img=splash.querySelector('img');
    if(state==='slow'){
      img.onload();
      assert.equal(root.style.getPropertyValue('--od-entry-still'),'url(/ong/media/3d/ong.webp)');
    }else{
      img.onerror();
      assert.ok(!splash.querySelector('img'));
      assert.ok(!root.style.getPropertyValue('--od-entry-still'));
    }
    assert.match(splash.textContent,/불러오는 중/);
    if(state==='slow')root.removeAttribute('data-ong-boot');
    else root.setAttribute('data-ong-unavailable','');
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(!d.querySelector('[data-ong-launch]'));
    assert.equal(reads.length,1);
  }
});

test('a missing startup bundle offers one explicit retry, never reloads by itself or on a late asset failure',()=>{
  for(const name of ['ong-workspace-tab','ong-vendor-broadcast-tab','ong-buyer-shipping-4','icon']){
    const w=mobile('/vendor-broadcast.html?preview=1'),d=w.document;
    delete w.OngMobile;
    d.documentElement.dataset.ongRoute='vendor-broadcast';
    d.documentElement.setAttribute('data-ong-boot','');
    let attempts=0;
    w.location.reload=()=>attempts++;
    vm.runInNewContext(read('first-read'),{window:w,document:d,location:w.location,URL});
    const error=file=>{
      const node=d.createElement('script');
      node.src='/'+file+'.js?rev=abc';
      d.head.append(node);
      node.dispatchEvent(new d.defaultView.Event('error',{bubbles:true}));
    };
    error(name);error(name);
    d.dispatchEvent(new d.defaultView.Event('DOMContentLoaded'));
    error('ong-workspace-tab');
    const retry=d.querySelectorAll('[data-ong-retry] button');
    assert.equal(retry.length,name==='icon'?0:1);
    assert.equal(attempts,0);
    if(retry.length){retry[0].click();assert.equal(attempts,1)}
  }
});

test('a staged first GET is bound to the exact event and can be claimed only once or aborted',async()=>{
  const t=mobile('/vendor-access.html?from=kakao'),calls=[];
  const install=(w,route)=>{
    delete w.OngMobile;
    w.document.documentElement.dataset.ongRoute=route;
    vm.runInNewContext(read('first-read'),{window:w,document:w.document,location:w.location,
      AbortSignal,AbortController,URL,URLSearchParams,sessionStorage:{getItem:()=>null},
      setTimeout:()=>1,clearTimeout(){},fetch:(url,init)=>{
        calls.push({url,init});return Promise.resolve({ok:true,idx:calls.length});
      }});
  };
  install(t,'vendor-access');assert.equal(calls.length,0);
  for(const path of ['/vendor-entries.html?preview=1','/vendor-access.html?error=2',
    'https://other.test/vendor-access.html','/buyer-shipping.html?token=a']){
    assert.equal(t.OngPrepareScreen(path),undefined);
  }
  const href='/vendor-entries.html?token=a&event=RTB';
  const early=t.OngPrepareScreen(href);
  assert.equal(calls.length,1);
  const actual=base+'/api/platform/vendor-entries?token=a&event=RTB';
  assert.equal(calls[0].url,actual);
  assert.equal(early.take(actual+'1'),null);
  const child=mobile(href);
  child.frameElement={hasAttribute:name=>name==='data-ong-screen'};
  child.top=child.parent=t;t.OngScreens={claim:(who,path)=>who===child?early.take(path):null};
  install(child,'vendor-entries');
  assert.equal(calls.length,1);
  assert.equal((await child.OngFirstRead(actual)).idx,1);
  assert.equal(early.take(actual),null);
  const second=t.OngPrepareScreen(href);second.cancel();
  assert.equal(calls[1].init.signal.aborted,true);assert.equal(second.take(actual),null);
});
test('a tab change preserves shell, scroll container, logo, buttons, focus targets and fresh values',()=>{
  const {document}=parseHTML('<html><body><main></main></body></html>'),content=document.querySelector('main');
  function ui(zone,avatar,footer=''){
    return '<div class="workspace frame-sample buyer"><section class="pane">'+
      '<div class="inside"><div class="frame-head"><button class="frame-user" data-cmd="dock:me">'+
      '<span class="logo"><img src="'+avatar+'"></span>buyer</button><div class="screen-tools">'+zone+
      '</div></div><div id="value">'+zone+'</div></div>'+footer+'<nav class="frame-nav">'+
      ['list','chat'].map(k=>'<button data-cmd="dock:'+k+'" '+(k===zone?'aria-current="page"':'')+'>'+k+'</button>').join('')+'</nav></section></div>';
  }
  content.innerHTML=ui('list','a','<footer>checkout</footer>');
  const script=read('app'),context={content,document};
  vm.runInNewContext(script.slice(script.indexOf(' function syncAttrs('),script.indexOf(' function render(')),context);
  const targets=['.workspace','.pane','.inside','.frame-head','.logo img','.frame-nav','[aria-current]'];
  const originals=targets.map(s=>content.querySelector(s));
  assert.equal(context.updateFrame(ui('chat','a'),'buyer'),true);
  targets.slice(0,-1).forEach((s,i)=>assert.equal(content.querySelector(s),originals[i]));
  assert.equal(content.querySelector('.frame-nav').firstElementChild,originals.at(-1));
  assert.equal(content.querySelector('[aria-current]').textContent,'chat');
  assert.equal(content.querySelector('#value').textContent,'chat');
  assert.equal(content.querySelector('footer'),null);
  assert.equal(context.updateFrame(ui('list','b','<footer>new</footer>'),'buyer'),true);
  assert.equal(content.querySelector('.logo img').getAttribute('src'),'b');
  assert.equal(content.querySelector('footer').textContent,'new');
  assert.equal(context.updateFrame(ui('list','a'),'shop'),false);
});
test('parking a vendor keeps the header and restores completed images without forcing lazy thumbnails',()=>{
  const {document}=parseHTML('<html><body><main><div><section><div class="inside"><div class="frame-head"><div>owner</div></div>'+
    '<div id="feed"><img id="done"><img id="later" loading="lazy"></div></div><nav class="frame-nav"><button>Chat</button></nav>'+
    '</section></div><span id="notice"></span></main></body></html>');
  const el=s=>document.querySelector(s),head=el('.frame-head'),inside=el('.inside'),photo=el('#done'),later=el('#later');
  const script=read('app'),context={document,content:el('main'),el,view:{role:'shop',zone:'list'},serial:0,
    drawer:{open:false},clearTab(){},homes:new Map(),activate(){},toastTimer:0,clearTimeout};
  vm.runInNewContext(script.slice(script.indexOf(' function syncAttrs('),script.indexOf(' function render(')),context);
  inside.scrollTop=82;
  const saved=context.park();
  assert.equal(el('.frame-head'),head);
  assert.ok(!photo.isConnected);
  Object.defineProperties(photo,{complete:{value:true},naturalWidth:{value:800}});
  Object.defineProperties(later,{complete:{value:false},naturalWidth:{value:0}});
  inside.scrollTop=0;
  context.restore(saved);
  assert.equal(el('.inside'),inside);assert.equal(inside.scrollTop,82);
  assert.equal(el('.frame-head'),head);assert.equal(el('#done'),photo);
  assert.ok(photo.hasAttribute('data-loaded'));
  assert.ok(!later.hasAttribute('data-loaded'));
});
test('search and paging keep equal photos while removing stale results and replacing changed data',()=>{
  const {document}=parseHTML('<html><body><main></main></body></html>');
  const box=document.querySelector('main'),script=read('trade'),context={};
  vm.runInNewContext(script.slice(script.indexOf(' function syncResults('),script.indexOf(' function groupCard(')),context);
  for(const container of ['class="pet-grid"','class="receipt-feed" data-receipt="3"']){
    const group=arr=>'<div '+container+'>'+arr.map(k=>'<button data-cmd="photo:'+k+'"><img src="'+k+'">'+k+'</button>').join('')+'</div>';
    const refresh=arr=>{const tpl=document.createElement('template');tpl.innerHTML=group(arr);context.syncResults(box,tpl.content)};
    box.innerHTML=group(['a','b']);
    const img=box.querySelectorAll('img')[1];img.dataset.loaded='';
    refresh(['b']);assert.equal(box.querySelector('img'),img);assert.equal(box.textContent,'b');
    refresh(['a','b','c']);assert.equal(box.querySelectorAll('img')[1],img);assert.equal(box.textContent,'abc');
    refresh(['d']);assert.equal(img.isConnected,false);assert.equal(box.textContent,'d');
  }
});

test('buyer history and album keep their own search, nodes and position only within the authorized round',async()=>{
  const {document}=parseHTML('<html><body><div class="inside"></div></body></html>');
  const inside=document.querySelector('.inside');
  let screen;
  const empty=()=>'';
  const mobile={
    page(next){
      screen=next;inside.scrollTop=0;
      if(next.retained)inside.replaceChildren(next.retained);else inside.innerHTML=next.body;
      return true;
    },
    el:selector=>document.querySelector(selector),
    map:(v,fn)=>v.map(fn).join(''),btn:empty,norm:String,ic:empty,
    day:empty,empty,frameLead:empty,roundDate:empty,
    field:(id,label,value)=>'<input data-search="'+id+'" value="'+value+'">'
  };
  const w={OngMobile:mobile,OngBuyer:{page:()=>({body:'account'})}};
  vm.runInNewContext(read('trade'),{window:w,document,location:new URL(base+'/#items')});
  const update=key=>w.OngTrades.update({data:{buyer:{name:'test'},channel:{id:'event'},round:{key},vendors:[]},
    roundPicker:{choices:()=>[]}});
  const search=()=>inside.querySelector('input');
  const enter=(v,y)=>{const input=search();input.value=v;screen.input(input);inside.scrollTop=y;return input};
  update('sale');
  const list=enter('A01',93);
  await screen.action('dock:pets');
  assert.equal(search().value,'');
  const album=enter('B12',175);
  await screen.action('dock:me');
  await screen.action('dock:list');
  assert.equal(search(),list);assert.equal(list.value,'A01');assert.equal(inside.scrollTop,93);
  await screen.action('dock:pets');
  assert.equal(search(),album);assert.equal(album.value,'B12');assert.equal(inside.scrollTop,175);
  update('another-sale');
  assert.equal(search().value,'');assert.notEqual(search(),album);
  await screen.action('dock:list');
  assert.equal(search().value,'');assert.notEqual(search(),list);assert.equal(inside.scrollTop,0);
});

test('a slow vendor selection honors the last tab without queuing other clicks or financial actions',async()=>{
  const code=read('app'),seen=[];
  let release;
  const content={busy:'',setAttribute(k,v){this.busy=v},getAttribute(){return this.busy},removeAttribute(){this.busy=''}};
  const context={pageRoot:{dataset:{ongRoute:'vendor-access'}},document:{querySelector:()=>false},drawer:{open:false},
    view:{role:'shop',zone:'jobs',async action(cmd){
      seen.push(cmd);
      if(cmd==='dock:list'||cmd==='save')await new Promise(resolve=>{release=resolve});
    }},el:()=>({}),serial:1,intent:'',retired:false,content,notify(){},clearTab(){},signalTab(){}};
  vm.runInNewContext(code.slice(code.indexOf(' let routing;'),code.indexOf(" root.addEventListener('click',evt=>")),context);
  const first=context.invoke('dock:list');
  await context.invoke('dock:chat');await context.invoke('dock:me');await context.invoke('confirm:payment');
  assert.deepEqual(seen,['dock:list']);release();await first;
  assert.deepEqual(seen,['dock:list','dock:me']);
  const save=context.invoke('save');
  await context.invoke('save');await context.invoke('dock:sales');
  release();await save;assert.deepEqual(seen,['dock:list','dock:me','save']);
});

test('regional seller opens its assigned broadcast, while RTB and C-LAB keep their existing editor',()=>{
  const {document}=parseHTML('<html><body><nav class="vendor-bottom-nav national-cycle-nav">'+
    '<a data-vendor-section="booking"></a><a hidden data-vendor-section="entries"></a><a data-vendor-section="profile"></a>'+
    '</nav></body></html>');
  const hits=[],window={OngMobile:{}};
  for(const a of document.querySelectorAll('a'))a.addEventListener('click',()=>hits.push(a.dataset.vendorSection));
  vm.runInNewContext(read('seller'),{document,window,URLSearchParams,location:new URL('/vendor-checkout.html',base)});
  window.OngSeller.route('list',{});
  document.querySelector('nav').classList.remove('national-cycle-nav');
  window.OngSeller.route('list',{});window.OngSeller.route('me',{});
  assert.deepEqual(hits,['booking','entries','profile']);
});
test('a redirecting intermediate editor never reaches the visible screen or the URL',async()=>{
  const x=harness(),{t,frames,calls}=x;
  t.OngScreens.visit('/vendor-entries.html?token=one');
  const w=frames[0].contentWindow;
  w.OngScreens.redirecting=true;
  await x.ready(frames[0],'list');x.paint();x.paint();
  assert.equal(calls.length,0);assert.equal(t.meta.retired,0);
  w.location.href=base+'/vendor-broadcast.html?token=one';w.OngScreens={embedded:true};
  x.fire();await new Promise(resolve=>setImmediate(resolve));x.paint();x.paint();
  assert.deepEqual(calls,[['push',w.location.href]]);assert.equal(t.meta.retired,1);
});
