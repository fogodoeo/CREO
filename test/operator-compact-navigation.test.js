'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const Home=require('../public/operator-home-model'),Shell=require('../public/operator-shell-model');
const channels=[
 {id:'national-cre',name:'전국크레자랑',status:'active',dataAdapter:'platform'},
 {id:'national-cre-20261130',name:'11/30 경기',status:'active',dataAdapter:'platform',nationalRound:{parentId:'national-cre',date:'2026-11-30'}},
 {id:'national-cre-20261202',name:'12/2 전라·충청',status:'draft',dataAdapter:'platform',nationalRound:{parentId:'national-cre',date:'2026-12-02'}},
 {id:'clab-1126',name:'11/26 씨랩',status:'active',dataAdapter:'platform'}
];
const rounds=channels.map(c=>({channelId:c.id,name:c.name,status:c.status,familyId:Home.family(c),date:c.nationalRound?.date||''})).concat({channelId:'national-cre',archiveId:'november',familyId:'national-cre',name:'보관 회차',phase:'finished'});
const catalog={channels,rounds,activeChannelId:'national-cre-20261130'};
const selected=query=>Home.selection(catalog,rounds,catalog.activeChannelId,query);
const source=name=>fs.readFileSync(require.resolve('../public/'+name),'utf8');

test('six frequent tasks resolve within the selected broadcast without dropping channel or archive',()=>{
 const s=selected('?channel=national-cre-20261130');
 assert.deepEqual(Shell.quickLinks(s).map(e=>e.key),['vendors','intake','shipping','print','organizer','broadcast']);
 for(const query of ['?channel=national-cre-20261130','?channel=clab-1126','?channel=national-cre&archive=november']){
  const state=selected(query);
  for(const link of Shell.quickLinks(state)){
   const url=new URL(link.href,'https://test');
   assert.equal(url.pathname,'/main');assert.equal(url.searchParams.get('channel'),state.channel.id);
   assert.equal(url.searchParams.get('archive')||'',state.archiveId);
   assert.equal(url.searchParams.get('view'),link.key);assert.ok(Shell.entry(state,link.key));
  }
 }
 const unsupported={...s,channel:{...s.channel,features:{shipping:false,broadcast:false,auction:false}}};
 assert.ok(!Shell.quickLinks(unsupported).some(e=>['shipping','print','organizer','broadcast'].includes(e.key)));
});

test('routine menu positions stay stable after a broadcast ends and both labels share one group',()=>{
 const s=selected('?channel=national-cre-20261130');
 assert.deepEqual(Shell.menu({...s,finished:false}).map(g=>g.id),Shell.menu({...s,finished:true}).map(g=>g.id));
 assert.deepEqual(Shell.quickLinks({...s,finished:false}).map(e=>e.key),Shell.quickLinks({...s,finished:true}).map(e=>e.key));
 assert.equal(Shell.entry(s,'numberLabels').group,'labels');assert.equal(Shell.entry(s,'print').group,'labels');
 assert.deepEqual(Shell.menu(s).find(g=>g.id==='labels').entries.map(e=>e.key),['print','numberLabels']);
});

test('P1-P4 preview URLs pin the selected channel without changing the live output and are absent for archives',()=>{
 const s=selected('?channel=clab-1126'),urls=Shell.displays(s).map(d=>new URL(d.href,'https://test'));
 assert.deepEqual(urls.map(u=>u.searchParams.get('page')),['1','2','3','4']);
 for(const url of urls){assert.equal(url.pathname,'/broadcast-router.html');assert.equal(url.searchParams.get('event'),'clab-1126');assert.equal(url.searchParams.get('preview'),'1');assert.equal(url.searchParams.has('live'),false);assert.equal(Shell.resolve(url.pathname+url.search,s),null);}
 assert.deepEqual(Shell.displays(selected('?channel=national-cre&archive=november')),[]);
 assert.deepEqual(Shell.displays({...s,channel:{...s.channel,features:{broadcast:false}}}),[]);
});

async function harness(search='?channel=national-cre-20261130&view=shipping',mobile=false){
 const {document,window}=parseHTML(source('index.html'));
 for(const select of document.querySelectorAll('select'))Object.defineProperty(select,'value',{value:'',writable:true});
 window.matchMedia=query=>({matches:query.includes('max-width')?mobile:!mobile,addEventListener(){}});window.confirm=()=>true;
 const location={search,origin:'https://test',href:'https://test/main'+search,replace(url){this.redirect=url;}};
 const history={replaceState(_,__,url){location.search=new URL(url,location.origin).search;location.href=location.origin+'/main'+location.search;},pushState(_,__,url){this.replaceState(_,__,url);}};
 const calls=[],blocked=[];
 const context={document,window,location,history,URL,URLSearchParams,CustomEvent:window.CustomEvent,CreoOperatorHome:Home,CreoOperatorShell:Shell,CreoPlatform:{escapeHtml:String,verifyAdmin:async()=>true,api:async(path,options)=>{calls.push({path,options});return catalog;}}};
 vm.createContext(context);for(const file of ['operator-home.js','operator-shell.js'])vm.runInContext(source(file),context);
 document.dispatchEvent(new window.Event('DOMContentLoaded'));await new Promise(setImmediate);
 const frame=document.getElementById('operator-frame');Object.defineProperty(frame,'contentWindow',{value:{postMessage:data=>blocked.push(data)},configurable:true});
 const message=data=>{const event=new window.Event('message');Object.assign(event,{origin:location.origin,source:frame.contentWindow,data});window.dispatchEvent(event);};
 const click=href=>{const link=document.createElement('a');link.href=href;link.textContent='작업 열기';document.body.append(link);const event=new window.Event('click',{bubbles:true,cancelable:true});event.button=0;link.dispatchEvent(event);link.remove();return event;};
 return {document,window,location,frame,calls,blocked,message,click};
}

test('raw shell links and iframe links preserve identical channel, archive and vendor filters',async()=>{
 const cases=[
  {href:'/organizer-shipping.html?channel=national-cre&archive=november',expected:{channel:'national-cre',archive:'november',view:'organizer'}},
  {href:'/channel-workspace.html?channel=clab-1126&tab=vendors&vendor=cre-hani',expected:{channel:'clab-1126',view:'members',vendor:'cre-hani'}},
  {href:'/vendor-entry-review.html?channel=national-cre&vendor=vendor-1&status=approved',expected:{channel:'national-cre-20261130',view:'intake',vendor:'vendor-1',status:'approved'}}
 ];
 for(const item of cases){
  const direct=await harness(),embedded=await harness();direct.click(item.href);embedded.message({type:'creo:operator-link',href:item.href});
  assert.equal(direct.location.search,embedded.location.search,item.href);assert.equal(direct.frame.src,embedded.frame.src,item.href);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(direct.location.search)),item.expected);
  const frameParams=new URL(direct.frame.src,'https://test').searchParams;
  for(const key of ['archive','vendor','status'])if(item.expected[key])assert.equal(frameParams.get(key),item.expected[key]);
  for(const app of [direct,embedded])assert.ok(app.calls.every(c=>c.path==='operation-rounds'&&!c.options),'Navigating must not write operational records');
 }
});

test('frequent-task and raw navigation both honor dirty and busy drafts without any write',async()=>{
 const app=await harness(),before={search:app.location.search,frame:app.frame.src};
 app.window.confirm=()=>false;app.message({type:'creo:operator-dirty',dirty:true,busy:false});
 app.click('/channel-workspace.html?channel=clab-1126&tab=vendors&vendor=cre-hani');
 assert.equal(app.location.search,before.search);assert.equal(app.frame.src,before.frame);
 const quick=app.document.querySelector('#admin-nav a[data-work-key="print"]');assert.ok(quick);app.click(quick.href);
 assert.equal(app.location.search,before.search);
 app.message({type:'creo:operator-dirty',dirty:true,busy:true});app.window.confirm=()=>true;
 app.click('/organizer-shipping.html?channel=national-cre&archive=november');
 assert.equal(app.location.search,before.search);assert.equal(app.blocked.at(-1).type,'creo:operator-navigation-blocked');
 app.message({type:'creo:operator-dirty',dirty:false,busy:false});app.click('/organizer-shipping.html?channel=national-cre&archive=november');
 assert.match(app.location.search,/archive=november/);assert.ok(app.calls.every(c=>c.path==='operation-rounds'&&!c.options));
});

test('explicit reception destinations override the previous round and common-root dates resolve exactly',async()=>{
 const cases=[
  {href:'/vendor-entry-review.html?channel=clab-1126&vendor=cre-hani&status=approved',channel:'clab-1126',frameChannel:'clab-1126'},
  {href:'/organizer-bookings.html?channel=national-cre&returnChannel=national-cre-20261202&broadcastDate=2026-12-02',channel:'national-cre-20261202',frameChannel:'national-cre',date:'2026-12-02'},
  {href:'/vendor-entry-review.html?channel=national-cre&broadcastDate=2026-12-02&vendor=vendor-2',channel:'national-cre-20261202',frameChannel:'national-cre',date:'2026-12-02'}
 ];
 for(const item of cases)for(const mode of ['direct','iframe']){
  const app=await harness();if(mode==='direct')app.click(item.href);else app.message({type:'creo:operator-link',href:item.href});
  assert.equal(new URLSearchParams(app.location.search).get('channel'),item.channel,item.href+' '+mode);
  const query=new URL(app.frame.src,'https://test').searchParams;assert.equal(query.get('channel'),item.frameChannel);
  if(item.date)assert.equal(query.get('broadcastDate'),item.date);else assert.equal(query.has('broadcastDate'),false);
  assert.ok(app.calls.every(c=>c.path==='operation-rounds'&&!c.options));
 }
});

test('an unknown national reception date never falls back to a different event or discards the open work',async()=>{
 for(const initial of ['?channel=national-cre-20261130&view=shipping','?channel=clab-1126&view=shipping'])for(const mode of ['direct','iframe']){
  const app=await harness(initial),before={search:app.location.search,frame:app.frame.src},href='/vendor-entry-review.html?channel=national-cre&broadcastDate=2026-12-31';
  if(mode==='direct')app.click(href);else app.message({type:'creo:operator-link',href});
  assert.equal(app.location.search,before.search);assert.equal(app.frame.src,before.frame);
  const status=app.document.getElementById('work-summary-status');assert.equal(status.hidden,false);assert.match(status.textContent,/방송일을 찾을 수 없습니다/);
  assert.ok(app.calls.every(c=>c.path==='operation-rounds'&&!c.options));
 }
});

test('P1-P4 links open separately, retaining the current work document and draft',async()=>{
 const app=await harness(),before={search:app.location.search,frame:app.frame.src};
 const links=[...app.document.querySelectorAll('#operator-output-links a')];assert.equal(links.length,4);
 app.message({type:'creo:operator-dirty',dirty:true,busy:false});app.window.confirm=()=>{throw Error('Read-only preview must not leave the current work');};
 for(const link of links){assert.equal(link.target,'_blank');assert.equal(link.rel,'noopener');const event=new app.window.Event('click',{bubbles:true,cancelable:true});event.button=0;link.dispatchEvent(event);assert.equal(event.defaultPrevented,false);}
 assert.equal(app.location.search,before.search);assert.equal(app.frame.src,before.frame);assert.ok(app.calls.every(c=>!c.options));
});

test('mobile common work preserves exact channel, archive and vendor while public routes stay outside the shell',()=>{
 const state=selected('?channel=national-cre&archive=november');
 for(const key of ['shipping']){
  const url=new URL(Shell.mobileHref(state,key,'?vendor=vendor-1&company=가상업체&winner=낙찰자'),'https://test');
  assert.equal(url.pathname,'/operator-mobile.html');assert.deepEqual(Object.fromEntries(url.searchParams),{channel:'national-cre',archive:'november',view:key,vendor:'vendor-1',company:'가상업체',winner:'낙찰자'});
  assert.equal(Shell.mobileHref(state,key,'?desktop=1'),'');
 }
 assert.equal(Shell.mobileHref(state,'changes'),'/checkout-changes.html?channel=national-cre&archive=november&mobile=1');
 for(const key of ['home','vendors','broadcast','print','organizer','access'])assert.equal(Shell.mobileHref(state,key),'');
 assert.equal(Shell.mobileHref({...state,channel:{...state.channel,dataAdapter:'legacy'}},'shipping'),'');
 for(const href of ['/buyer-shipping.html?code=private','/vendor-access.html','/operator-mobile.html?channel=national-cre'])assert.equal(Shell.resolve(href,state),null);
});

test('mobile work opens directly, home keeps the schedule, and desktop escape survives reload and round selection',async()=>{
 for(const key of ['shipping','changes']){
  const app=await harness('?channel=national-cre&archive=november&view='+key+'&vendor=local-vendor',true);
  const url=new URL(app.location.redirect,'https://test');assert.equal(url.pathname,key==='changes'?'/checkout-changes.html':'/operator-mobile.html');assert.equal(url.searchParams.get('channel'),'national-cre');assert.equal(url.searchParams.get('archive'),'november');
  if(key!=='changes')assert.equal(url.searchParams.get('vendor'),'local-vendor');assert.equal(app.frame.getAttribute('src'),null);assert.ok(app.calls.every(c=>!c.options));
 }
 const vendors=await harness('?channel=national-cre&view=vendors&vendor=root-a',true);assert.equal(vendors.location.redirect,undefined);assert.match(vendors.frame.src,/operator-vendors.html/);assert.equal(new URL(vendors.frame.src,'https://test').searchParams.get('vendor'),'root-a');
 const home=await harness('?channel=clab-1126',true);assert.equal(home.location.redirect,undefined);assert.equal(home.document.getElementById('work-panel').hidden,false);assert.equal(home.document.getElementById('operator-mobile-entry').hidden,false);assert.ok(home.document.getElementById('schedule-list').children.length);
 const app=await harness('?channel=national-cre&archive=november&view=shipping&vendor=local-vendor&company=가상업체&winner=낙찰자&desktop=1',true);
 assert.equal(app.location.redirect,undefined);const frame=new URL(app.frame.src,'https://test');assert.equal(frame.searchParams.get('company'),'가상업체');assert.equal(frame.searchParams.get('winner'),'낙찰자');assert.equal(new URLSearchParams(app.location.search).get('desktop'),'1');
 const picker=app.document.getElementById('quick-round');picker.value=Home.key(rounds.find(r=>r.channelId==='national-cre-20261130'));picker.dispatchEvent(new app.window.Event('change'));assert.equal(new URLSearchParams(app.location.search).get('desktop'),'1');assert.equal(app.location.redirect,undefined);
 const reload=await harness(app.location.search,true);assert.equal(reload.location.redirect,undefined);assert.match(reload.frame.src,/shipping.html/);
});

test('mobile redirects honor the existing dirty and automation guards before leaving desktop work',async()=>{
 const app=await harness('?channel=clab-1126&view=items',true),before={search:app.location.search,frame:app.frame.src};
 app.message({type:'creo:operator-dirty',dirty:true,busy:false});app.window.confirm=()=>false;app.click('/main?channel=clab-1126&view=shipping');assert.equal(app.location.redirect,undefined);assert.equal(app.location.search,before.search);assert.equal(app.frame.src,before.frame);
 app.message({type:'creo:operator-dirty',dirty:true,busy:true});app.window.confirm=()=>true;app.click('/main?channel=clab-1126&view=vendors');assert.equal(app.location.redirect,undefined);assert.equal(app.blocked.at(-1).type,'creo:operator-navigation-blocked');
 app.message({type:'creo:operator-dirty',dirty:false,busy:false});app.click('/main?channel=clab-1126&view=shipping&vendor=local-id');assert.match(app.location.redirect,/operator-mobile.html/);assert.equal(new URL(app.location.redirect,'https://test').searchParams.get('vendor'),'local-id');
});
