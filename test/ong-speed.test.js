'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {createHash}=require('node:crypto');
const {createOngStatic,routes}=require('../ong-static');
const {orderedReads}=require('../ordered-reads');
const {SupabaseConfigRepository}=require('../platform-repository');
const {SQLitePlatformRepository}=require('../sqlite-platform-repository');
const publicDir=path.resolve(__dirname,'../public');
const read=name=>fs.readFileSync(path.join(publicDir,name),'utf8');
const base='https://unit.test';
function temporary(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'creo-tabs-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}

test('only shipped fingerprinted site assets can skip revalidation, across all mobile entries',()=>{
 const index=createOngStatic(publicDir);
 for(const route of routes){
   const page=index.page(path.join(publicDir,route+'.html'));
   assert.ok(page,route);
   const html=page.body.toString('utf8');
   const tags=[...html.matchAll(/(?:href|src)=["'](\/(?:ong\/)?[\w.-]+\.(?:js|css)(?:\?[^"']*)?)["']/g)];
   assert.ok(tags.length>2,route);
   for(const [,tag] of tags){
     const url=new URL(tag.replaceAll('&amp;','&'),base);
     const target=path.join(publicDir,url.pathname);
     const bundle=index.bundle(target);
     if(bundle&&target.endsWith('.js'))new vm.Script(bundle.body.toString('utf8'),{filename:target});
     const sum=createHash('sha256').update(bundle?.body||fs.readFileSync(target)).digest('hex').slice(0,24);
     assert.equal(url.searchParams.get('rev'),sum,route+' '+url.pathname);
     assert.match(index.assetCache(url),/immutable/);
     url.searchParams.append('token','test');assert.equal(index.assetCache(url),null);
   }
   if(html.includes('data-ong-boot')){
     assert.equal((html.match(/<script data-ong-first-read>/g)||[]).length,1);
     assert.ok(html.slice(0,1024).includes('<meta charset="utf-8">'));
     assert.equal((html.match(/<meta charset=/g)||[]).length,1);
     const shell=html.includes('id="ong-routes"')?'/ong-workspace-tab.js':route==='buyer-shipping'?
       tags.map(([,v])=>v.split('?')[0]).find(name=>name.endsWith('.js')&&index.bundle(path.join(publicDir,name))?.body.includes(read('ong/app.js'))):'/ong/app.js';
     assert.ok(shell,route);
     assert.ok(html.indexOf('data-ong-first-read')<html.indexOf('src="'+shell));
     if(shell==='/ong-workspace-tab.js'){
       const core=index.bundle(path.join(publicDir,shell)).body.toString('utf8');
       assert.ok(core.includes(read('ong/app.js'))&&core.includes(read('ong/workspace.js')));
     }
     assert.equal(html.match(/<script data-ong-first-read>([\s\S]*?)<\/script>/)[1],read('ong/first-read.js'));
     assert.ok(!html.includes('/ong/first-read.js'));
   }
 }
 for(const url of ['/ong/app.js','/ong/app.js?v=1','/api/platform/vendor-entries?rev=x','/vendor-access.html','/ong/media/photo.jpg?rev=abcd','/admin.html'])
   assert.equal(index.assetCache(new URL(url,base)),null,url);
 assert.equal(index.page(path.join(publicDir,'index.html')),undefined);
});
test('buyer checkout batches first-party scripts while retaining the original eager and deferred order',()=>{
 const index=createOngStatic(publicDir);
 const built=index.page(path.join(publicDir,'buyer-shipping.html')).body.toString('utf8');
 const tags=html=>[...html.matchAll(/<script\b([^>]*?)src="\/([^"?]+\.js)[^"]*"([^>]*)><\/script>/g)]
   .map(([,before,file,after])=>({file,defer:/\bdefer\b/.test(before+after)}))
   .filter(x=>x.file!=='ong/first-read.js');
 const actual=tags(built);
 assert.ok(actual.length<=6,actual.length+' blocking or deferred scripts');
 assert.match(built,/href="\/ong-signature\.css\?(?:v=[\w.-]+&amp;)?rev=[\da-f]+"/);
 assert.ok(actual.some(x=>x.defer&&x.file==='buyer-library-link.js'));
 for(const defer of [false,true]){
   const ordered=rows=>rows.filter(t=>t.defer===defer).map(t=>t.file);
   const assembled=ordered(actual).map(file=>
     index.bundle(path.join(publicDir,file))?.body.toString('utf8')||read(file)).join('\n');
   let i=0;
   for(const name of ordered(tags(read('buyer-shipping.html')))){
     const source=read(name),p=assembled.indexOf(source,i);
     assert.ok(p>=i,name);i=p+source.length;
     assert.equal(assembled.indexOf(source,i),-1,'duplicate '+name);
   }
 }
});
test('login head keeps parser helpers ahead of deferred clients, then runs each once in source order',t=>{
 const dir=temporary(t),name=path.join(dir,'vendor-access.html');
 const original=['a','b','c','d','e'].map((n,i)=>{
    fs.writeFileSync(path.join(dir,n+'.js'),'log.push("'+n+'")');
    return '<script'+(i%2===0?' defer':'')+' src="/'+n+'.js"></script>';
 });
 fs.writeFileSync(name,'<html data-ong-route="vendor-access" data-ong-boot><head>'+original.join('')+'</head></html>');
 const index=createOngStatic(dir);
 const scripts=[...index.page(name).body.toString().matchAll(/<script( defer)? src="([^"]+)"><\/script>/g)];
 assert.equal(scripts.length,2);
 assert.ok(!scripts[0][1]&&scripts[1][1]);
 const log=[];
 for(const script of scripts){
    const url=new URL(script[2],base);
    vm.runInNewContext(index.bundle(path.join(dir,url.pathname)).body.toString(),{log});
 }
 assert.deepEqual(log,['b','d','a','c','e']);
});
test('same version and same byte length after release still invalidate the page and asset URL',t=>{
 const dir=temporary(t),html=path.join(dir,'vendor-access.html'),file=path.join(dir,'a.js');
 fs.writeFileSync(html,'<html data-ong-route="vendor-access"><script src="/a.js?v=7"></script></html>');
 fs.writeFileSync(file,'abc');
 const old=createOngStatic(dir),page=old.page(html),tag=page.body.toString().match(/src="([^"]+)"/)[1].replace('&amp;','&');
 fs.writeFileSync(file,'def');
 const next=createOngStatic(dir);
 assert.notEqual(page.etag,next.page(html).etag);
 assert.equal(next.assetCache(new URL(tag,base)),null);
 assert.ok(old.assetCache(new URL(tag,base)));
});
function start(page,href,{stored='',custom=base,signal=AbortSignal}={}){
 const calls=[],events={},window={
   addEventListener:(key,fn)=>events[key]=fn,removeEventListener:key=>delete events[key]
 };
 const location=new URL(href,custom);
 const sandbox={window,document:{documentElement:{dataset:{ongRoute:page}},readyState:'loading'},location,AbortSignal:signal,URL,URLSearchParams,
   sessionStorage:{getItem:()=>stored},setTimeout:()=>1,clearTimeout:()=>{},fetch:(url,init)=>{
     calls.push([url,init]);return Promise.resolve({ok:true,source:'first'});
   }};
 vm.runInNewContext(read('ong/first-read.js'),sandbox);
 return {window,calls,events};
}
test('exact first GET starts once per document including vendor, short links and pinned rounds',async()=>{
 for(const [page,href,expected] of [
   ['vendor-access','/vendor-access.html','vendor-access/session?home=1'],
   ['vendor-access','/vendor-access.html?section=profile&company=test','vendor-access/session'],
   ['vendor-checkout','/v/abc12345?event=a1&round=date:2027-01-04','vendor-checkout?event=a1&code=abc12345&round=date%3A2027-01-04'],
   ['vendor-entries','/w/abc12345?event=t2','vendor-entries?code=abc12345&event=t2'],
   ['vendor-broadcast','/vendor-broadcast.html?event=national-cre&token=test','vendor-bookings?token=test&event=national-cre'],
   ['buyer-shipping','/s/abc12345','buyer-shipping?code=abc12345'],
   ['buyer-shipping','/buyer-shipping.html?token=a%2Bb','buyer-shipping?token=a%2Bb']
 ]){
   const {window,calls,events}=start(page,href);
   assert.equal(calls.length,1);
   const [[url,init]]=calls;
   assert.equal(url,base+'/api/platform/'+expected);
   assert.equal(init.credentials,'same-origin');assert.equal(init.cache,'no-store');assert.equal(init.body,undefined);
   assert.equal((await window.OngFirstRead('/api/platform/'+expected)).source,'first');
   assert.equal(window.OngFirstRead,undefined);assert.equal(events.pagehide,undefined);
 }
});
test('a retained first-read function cannot reuse a response after navigation or first consumption',()=>{
 for(const hide of [true,false]){
   const f=start('vendor-access','/vendor-access.html');
   const take=f.window.OngFirstRead;
   if(hide)f.events.pagehide();else assert.ok(take(f.calls[0][0]));
   assert.equal(take(f.calls[0][0]),null);
   assert.equal(f.calls.length,1);
 }
});
test('no cross-user, other origin, changed round, OAuth or mutation response is reusable',()=>{
 assert.equal(start('vendor-access','/vendor-access.html',{signal:{}}).calls.length,0);
 for(const href of ['/s/short','/buyer-shipping.html','/s/abc12345?apiOrigin=https://elsewhere.test','/v/abc12345'])
   assert.equal(start('buyer-shipping',href).calls.length,0);
 for(const href of ['/vendor-access.html?from=kakao','/vendor-access.html?error=1','/hatch-lab'])
   assert.equal(start('vendor-access',href).calls.length,0);
 assert.equal(start('vendor-entries','/w/abc12345?portal=p&section=profile').calls.length,0);
 assert.equal(start('vendor-checkout','/v/abc12345',{custom:'http://external.test'}).calls.length,0);
 for(const path of ['https://elsewhere.test/api/platform/buyer-shipping?code=abc12345','/api/platform/buyer-shipping?code=abc12345&round=x','/api/platform/buyer-shipping?code=other123']){
   const {window}=start('buyer-shipping','/s/abc12345');
   assert.equal(window.OngFirstRead(path),null);assert.equal(window.OngFirstRead,undefined);
 }
 const lab=start('buyer-shipping','/s/abc12345');lab.events.pagehide();assert.equal(lab.window.OngFirstRead,undefined);
});

test('a delayed automatic permit guide never covers the next action, and still flags incomplete setup',async()=>{
 let allowed=true,receive,begin;
 const started=new Promise(resolve=>{begin=resolve});
 const window={OngMobile:{active:()=>true,canAutoGuide:()=>allowed},OngGuide:{}};
 const document={querySelector:()=>null,createElement:()=>{throw Error('unexpected modal')}};
 vm.runInNewContext(read('vendor-transfer-profile.js'),{window,document});
 const {ensure,progress}=window.CreoVendorTransferProfile;
 const actions=[];
 const request=async({action})=>{
   actions.push(action);
   if(action==='status')return {businessComplete:false};
   begin();
   return new Promise(resolve=>{receive=resolve});
 };
 const check=ensure({key:'a',request});
 await started;allowed=false;receive({businessComplete:false});await check;
 assert.equal(progress('a').businessComplete,false);
 await ensure({key:'b',request});
 assert.deepEqual(actions,['status','read','status']);
 assert.equal(progress('b').businessComplete,false);
});
test('history loads three at a time, commits only a contiguous prefix, and drops a previous selection',async()=>{
 const source=read('ong/trade.js'),rows=['a','b','c','d'].map(key=>({channelId:'show',key}));
 const older=source.slice(source.indexOf('async function older('),source.indexOf('function refreshList('));
 const calls=new Map(),cache=new Map();
 const scope={CreoCheckoutClient:{createClient(){
   let current;
   return {setRound(key){current=key},request(){return new Promise((resolve,reject)=>{
     calls.set(current,{resolve:()=>resolve({round:{key:current},channel:{id:'show'}}),reject});
   })}};
 }}};
 const harness={scope,cache,location:{},o:{client:{}},shop:true,zone:'sales',pending:false,revision:1,
   nextRounds:()=>rows,el:()=>null,refreshList(){},compose(){},failed:false};
 vm.runInNewContext(source.split('\n').filter(l=>/^\s*const (roundId|selected)=/.test(l)).slice(0,2).join('\n')+'\n'+older,harness);
 const first=harness.older();
 assert.deepEqual([...calls.keys()],['a','b','c']);
 await harness.older();
 calls.get('c').resolve();calls.get('b').reject(Error('network'));calls.get('a').resolve();
 await first;
 assert.equal(harness.failed,true);
 assert.equal(harness.pending,false);
 assert.deepEqual([...cache.values()].map(data=>data.round.key),['a']);
 cache.clear();calls.clear();
 const previous=harness.older();
 harness.revision++;harness.pending=false;
 for(const handler of calls.values())handler.resolve();
 await previous;
 assert.equal(cache.size,0);
});
test('tab focus and visibility share only pending work, never a mutation or detached company',async()=>{
 const {parseHTML}=require('linkedom');
 const {document}=parseHTML('<html><body><nav class="vendor-portal-nav" data-company="a"><button data-vendor-section="profile"></button></nav></body></html>');
 const calls=[],handlers={};
 const window={addEventListener:(kind,fn)=>{handlers[kind]=fn}};
 const fetch=url=>new Promise(resolve=>calls.push({url,done:count=>resolve({ok:true,json:async()=>({profileCount:count,profileAttention:true})})}));
 vm.runInNewContext(read('vendor-portal-shell.js'),{window,document,location:new URL(base+'/vendor-entries.html'),URLSearchParams,AbortSignal,fetch});
 const nav=document.querySelector('nav'),count=()=>nav.querySelector('.vendor-nav-count')?.textContent;
 const initial=handlers.focus({type:'focus'});
 document.dispatchEvent(new document.defaultView.Event('visibilitychange'));
 assert.equal(calls.length,1);
 const changed=handlers['vendor-tasks-changed']({type:'vendor-tasks-changed'});
 assert.equal(calls.length,2);
 const destination=window.CreoVendorShell.settlementRoute('a');
 assert.equal(await window.CreoVendorShell.settlementRoute('b'),null);
 calls[1].done(4);await changed;calls[0].done(2);await initial;
 assert.deepEqual(Object.keys(await destination),['settlementTarget']);
 assert.equal(calls.length,2);
 assert.equal(count(),'4');
 const next=handlers.focus({type:'focus'});
 nav.dataset.company='b';
 const other=handlers.focus({type:'focus'});
 assert.equal(calls.length,4);assert.match(calls[3].url,/company=b$/);
 calls[2].done(8);await next;
 window.CreoVendorShell.clear(nav);
 calls[3].done(9);await other;
 assert.equal(count(),'4');
 assert.equal(await window.CreoVendorShell.settlementRoute('b'),null);
});
test('independent reads stay bounded and preserve source order even with reversed completions',async()=>{
 let active=0,peak=0;
 const waits=[],rows=[1,2,3,4,5,6,7,8,9];
 const pending=orderedReads(rows,async n=>{
   peak=Math.max(peak,++active);await new Promise(resolve=>waits.push(resolve));active--;return n*n;
 });
 assert.equal(waits.length,4);
 while(waits.length){waits.pop()();await new Promise(setImmediate)}
 assert.equal(peak,4);assert.deepEqual(await pending,rows.map(n=>n*n));
 await assert.rejects(orderedReads([1,2],async n=>{if(n===2)throw Error('source')}),/source/);
 assert.deepEqual(await orderedReads([],()=>assert.fail()),[]);
});
test('history probes are key-only, bounded, and require a valid reply before skipping any channel',async()=>{
 const db=new SupabaseConfigRepository();let url;
 db.request=async path=>{url=path;return []};
 assert.equal(await db.hasShipmentRows(['jan-1','jan-2']),false);
 assert.equal(decodeURIComponent(url),'config?select=key&or=(key.like.creo_v2::jan-1::shipment::%,key.like.creo_v2::jan-2::shipment::%)&limit=1');
 db.request=async()=>[{key:'creo_v2::jan-1::shipment::s1'}];
 assert.equal(await db.hasShipmentRows(['jan-1','jan-2']),true);
 db.request=async()=>null;
 await assert.rejects(db.hasShipmentRows(['jan-1']),/Invalid shipment lookup/);
 await assert.rejects(db.hasShipmentRows(['a,%']),/Invalid shipment scope/);
 await assert.rejects(db.hasShipmentRows(new Array(21).fill('jan-1')),/count/);
});
test('empty history groups are not persisted; local saves racing the mirror and lookup failures stay visible',async t=>{
 const dir=temporary(t),repo=new SQLitePlatformRepository({dataDir:dir,startWorker:false});
 try{
   const rows=Array.from({length:23},(_,i)=>'jan-'+i);
   await repo.upsertRecord('jan-0','shipment',{id:'first'});
   const batches=[];
   repo.mirror={hasShipmentRows:async ids=>{
     batches.push(ids.length);
     if(ids.includes('jan-2'))await repo.upsertRecord('jan-2','shipment',{id:'while-reading'});
     return false;
   }};
   const empty=await repo.emptyShipmentHistory(rows);
   assert.deepEqual(batches,[20,2]);assert.equal(empty.size,21);assert.equal(empty.has('jan-0'),false);assert.equal(empty.has('jan-2'),false);
   assert.equal((await repo.listRecords('jan-2','shipment'))[0].id,'while-reading');
   repo.mirror.hasShipmentRows=async()=>true;
   assert.equal((await repo.emptyShipmentHistory(rows)).size,0);
   repo.mirror.hasShipmentRows=async()=>{throw Error('unavailable')};
   assert.equal((await repo.emptyShipmentHistory(rows)).size,0);
   assert.match(repo.db.prepare('EXPLAIN QUERY PLAN SELECT key,value FROM platform_kv WHERE key GLOB ? ORDER BY key ASC').all('creo_v2::jan-1::shipment::*')[0].detail,/SEARCH.*INDEX/i);
 }finally{repo.close()}
 const reopened=new SQLitePlatformRepository({dataDir:dir,startWorker:false});
 try{assert.deepEqual((await reopened.listRecords('jan-2','shipment')).map(r=>r.id),['while-reading']);}finally{reopened.close()}
});
