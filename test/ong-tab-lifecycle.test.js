'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const {parseHTML}=require('linkedom');
const source=fs.readFileSync(path.resolve(__dirname,'../public/ong/workspace.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const openUrl='/vendor-access.html';
const sales='/vendor-checkout.html?token=fake&event=sale&portal=one';
const list='/vendor-broadcast.html?token=fake&event=sale&portal=one';
const profile='/vendor-access.html?section=profile&company=one';
const ids=['vendor-broadcast','vendor-access','vendor-entries','vendor-checkout'];
function start(){
  const routes=Object.fromEntries(ids.map(id=>[id,{title:id,body:'body-'+id,style:id+'.css',script:id+'.js'}]));
  const {document}=parseHTML('<html data-ong-route="vendor-broadcast"><head><link data-ong-skin="vendor-broadcast"><script id="ong-routes">'+
    JSON.stringify(routes)+'</script></head><body><main id="original"></main><ong-mobile></ong-mobile></body></html>');
  const calls=[],reads=[],notices=[],mounted=[],timers=new Set();
  const location=new URL(list,'https://local.test/'),history={};
  for(const method of ['pushState','replaceState']){
    history[method]=(_s,_t,href)=>{calls.push([method,href]);location.href=href};
  }
  location.assign=location.replace=url=>{throw Error('unexpected document change '+url)};
  let view={role:'shop',zone:'list'},time=0,status=200;
  const ui={
    state:()=>view,active:()=>!!view,el:()=>null,notify:s=>notices.push(s),clearTab(){},
    page:options=>{view=options;return true},gate:()=>{throw Error('unexpected gate')},
    park:()=>({view}),restore:s=>{view=s.view}
  };
  const window=Object.assign(new EventTarget(),{
    document,history,location,OngMobile:ui,navigator:{},fetch:async()=>({status}),
    OngPrepareScreen(href){
      const read={href,ready:Promise.resolve(status),cancel(){this.cancelled=true}};
      reads.push(read);return read;
    }
  });
  const c={window,document,history,location,queueMicrotask,URL,AbortController,EventTarget,Event,DOMException,
    CSS:{escape:a=>a},CustomEvent:globalThis.CustomEvent||class extends Event{constructor(t,o){super(t);this.detail=o.detail}},
    Date:{now:()=>time},setTimeout(fn,ms){const t={fn,ms};timers.add(t);return t},clearTimeout:t=>timers.delete(t)};
  vm.runInNewContext(source,c);
  const append=document.head.append.bind(document.head);
  document.head.append=element=>{append(element);queueMicrotask(()=>element.onload())};
  const hiddenError='<dialog><p role="alert" hidden class="inline-error">retry</p></dialog>';
  for(const route of ids){
    window.OngWorkspace.register(route,'<main id="content"></main>'+hiddenError,ctx=>{
      mounted.push({route,...ctx});
    });
  }
  const current=()=>mounted.at(-1);
  const enter=async target=>{assert.ok(window.OngScreens.visit(target));await flush();return current()};
  const show=(ctx,zone,extra={})=>ctx.window.OngMobile.page({role:'shop',zone,...extra});
  return {window,document,location,ui,enter,show,mounted,current,notices,reads,history,calls,timers,
    advance:ms=>{time+=ms},status:code=>{status=code}};
}

test('cancellation rejects late completion and a hidden photo error never blocks a healthy tab',async()=>{
  const t=start(),initial=t.current(),old=t.document.getElementById('original');
  const later=await t.enter(profile);
  assert.equal(t.ui.state().zone,'list');assert.ok(old.isConnected);
  const fast=await t.enter(sales);
  assert.ok(t.reads[0].cancelled);assert.equal(t.show(later,'me'),false);
  assert.equal(t.show(fast,'sales'),true);assert.equal(old.isConnected,false);
  assert.equal(t.show(later,'me'),false);assert.equal(t.ui.state().zone,'sales');
  assert.equal(t.notices.length,0);
  await t.enter(list);
  assert.equal(old.isConnected,true);assert.equal(t.ui.state().zone,'list');
  assert.equal(t.window.OngScreens,initial.window.OngScreens);
  assert.equal(t.reads.length,2);
  assert.equal(t.document.querySelectorAll('ong-mobile').length,1);
});

test('the home URL resumes home even if a secondary selector last displayed chat',async()=>{
  const t=start(),work=await t.enter(openUrl);
  t.show(work,'chat',{resumeHome:()=>t.show(work,'jobs')});
  await t.enter(list);
  assert.equal(t.ui.state().zone,'list');
  await t.enter(openUrl);
  assert.equal(t.ui.state().zone,'jobs');assert.equal(t.reads.length,1);
});

test('the default landing round is reusable until an explicit change and never for another credential',async()=>{
  const t=start(),checkout=await t.enter(sales);
  checkout.history.replaceState(null,'',sales+'&round=1');
  t.show(checkout,'sales');
  await t.enter(list);await t.enter(sales+'#chat');
  assert.equal(t.reads.length,1);assert.equal(t.location.hash,'#chat');
  assert.equal(t.location.searchParams.get('round'),'1');
  checkout.history.replaceState(null,'',sales+'&round=2');
  await t.enter(list);
  const again=await t.enter(sales);
  assert.notEqual(again,checkout);
  t.show(again,'sales');await t.enter(list);
  const other=await t.enter(sales.replace('fake','second'));
  assert.notEqual(again,other);
  assert.equal(t.reads.length,3);
});

test('a dated booking and the default tab share only the actual default broadcast of this vendor',async()=>{
  const t=start(),initial=t.current(),dated=list+'&date=2027-01-04';
  initial.window.OngScreens.bookingDate('2027-01-04',true);
  const home=await t.enter(openUrl);
  t.show(home,'jobs');
  await t.enter(dated);
  assert.equal(t.mounted.length,2);
  assert.equal(t.location.searchParams.get('date'),'2027-01-04');
  await t.enter(openUrl);await t.enter(list);
  assert.equal(t.mounted.length,2);
  assert.equal(t.location.searchParams.has('date'),false);
  initial.window.OngScreens.bookingDate('2026-12-23',false);
  assert.equal(t.location.searchParams.get('date'),'2026-12-23');
  await t.enter(openUrl);await t.enter(list);
  assert.equal(t.mounted.length,3);
  const next=t.current();
  next.window.OngScreens.bookingDate('2027-01-04',true);
  t.show(next,'list');
  await t.enter(openUrl);await t.enter(dated.replace('fake','alternate'));
  assert.equal(t.mounted.length,4);
});

test('only explicitly read-only lookups retain a page; saved profile, company, timeout and 403 clear it',async()=>{
  const t=start(),old=t.current();
  const read=await t.enter(profile);
  const post=(ctx,path,body)=>ctx.fetch('/api/platform/'+path,{method:'POST',body:JSON.stringify(body)});
  await post(read,'vendor-access/transfer-profile',{action:'status'});
  t.show(read,'me');await t.enter(list);assert.equal(t.window.OngScreens,old.window.OngScreens);
  await post(old,'vendor-checkout/store-pickup',{action:'status'});await t.enter(profile);assert.equal(t.reads.length,1);
  await post(read,'vendor-access/profile',{action:'instagram'});
  const fresh=await t.enter(list);assert.notEqual(fresh,old);t.show(fresh,'list');
  await assert.rejects(post(read,'vendor-access/profile',{action:'instagram'}),{name:'AbortError'});
  const across=await t.enter(profile.replace('=one','=two'));t.show(across,'me');
  const newOwner=await t.enter(list);assert.notEqual(newOwner,fresh);t.show(newOwner,'list');
  const newer=await t.enter(profile);t.show(newer,'me');t.advance(46000);
  const expired=await t.enter(list);assert.notEqual(expired,newOwner);t.show(expired,'list');
  const checkout=await t.enter(sales);t.show(checkout,'sales');
  t.status(403);await t.enter(profile);t.status(200);
  assert.equal(t.ui.state().zone,'sales');
  assert.notEqual(await t.enter(list),expired);
});

test('a stalled stylesheet is retired so the next tap gets an independent request',async()=>{
  const t=start(),head=t.document.head,send=head.append;
  let late;
  head.append=link=>{late=link};
  await t.enter(openUrl);
  assert.equal(t.mounted.length,1);
  for(const timer of [...t.timers])if(timer.ms<=15000)timer.fn();
  await flush();
  assert.equal(t.notices.length,1);
  head.append=send;
  const home=await t.enter(openUrl);
  assert.equal(home.route,'vendor-access');
  t.show(home,'jobs');
  late.onload?.();await flush();
  assert.equal(t.mounted.length,2);
  assert.equal(t.ui.state().zone,'jobs');
});

test('an unavailable first response leaves the old page and native form usable, and retry works',async()=>{
  const t=start();t.status(503);await t.enter(openUrl);
  assert.equal(t.notices.length,1);assert.equal(t.calls.length,0);assert.equal(t.ui.state().zone,'list');
  assert.ok(t.document.getElementById('original').isConnected);
  t.status(200);
  const ctx=await t.enter(openUrl);t.show(ctx,'jobs');
  assert.equal(t.ui.state().zone,'jobs');
});

test('only the current authenticated desk can carry its setup context once into a matching profile',async()=>{
  for(const which of ['same','other','expired','claim','verify']){
    const t=start(),home=await t.enter(openUrl);t.show(home,'jobs');
    const session={authenticated:true,phoneVerificationRequired:which==='verify',
      companies:[{id:which==='other'?'two':'one',canClaim:which==='claim'}]};
    if(which==='expired')t.advance(46000);
    assert.ok(t.window.OngScreens.profile(profile,session));await flush();
    const host=t.current().window.OngScreens;
    assert.equal(!!host.takeSession(),which==='same');
    assert.equal(host.takeSession(),undefined);
    assert.equal(t.reads.length,which==='same'?1:2);
  }
});
