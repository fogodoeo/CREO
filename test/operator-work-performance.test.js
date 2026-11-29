'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const source=fs.readFileSync(require.resolve('../public/operator-work.js'),'utf8');
const flush=()=>new Promise(setImmediate);
function harness(){
 const {document,window}=parseHTML(fs.readFileSync(require.resolve('../public/index.html'),'utf8'));
 document.getElementById('admin-nav').innerHTML='<a data-work-key="shipping"></a>';
 const frame=document.getElementById('operator-frame');Object.defineProperty(frame,'contentWindow',{value:{}});
 let now=1000,sequence=0;const timers=new Map(),requests=[],catalog={version:1};
 vm.runInNewContext(source,{document,window,location:{origin:'https://test'},encodeURIComponent,Date:{now:()=>now},setTimeout:fn=>{timers.set(++sequence,fn);return sequence;},clearTimeout:id=>timers.delete(id),CreoPlatform:{api:path=>new Promise((resolve,reject)=>requests.push({path,resolve,reject}))}});
 document.dispatchEvent(new window.Event('DOMContentLoaded'));
 const ready=(id='one',archiveId='',selectedCatalog=catalog)=>document.dispatchEvent(new window.CustomEvent('creo:operator-ready',{detail:{state:{channel:{id},archiveId},catalog:selectedCatalog}}));
 const tick=()=>{const todo=[...timers.values()];timers.clear();todo.forEach(fn=>fn());};
 const reply=(index,id='one',archiveId='',count=3)=>requests[index].resolve({channelId:id,archiveId,counts:{shipping:count,organizer:0,changes:0}});
 const saved=()=>{const event=new window.Event('message');Object.assign(event,{origin:'https://test',source:frame.contentWindow,data:{type:'creo:operator-dirty',dirty:false,busy:false}});window.dispatchEvent(event);};
 const changed=(channelId='one',extra={})=>{const event=new window.Event('message');Object.assign(event,{origin:'https://test',source:frame.contentWindow,data:{type:'creo:operator-data-changed',channelId},...extra});window.dispatchEvent(event);};
 return {document,window,frame,requests,ready,tick,reply,saved,changed,advance:ms=>now+=ms,badge:()=>document.querySelector('[data-work-key="shipping"] .operator-work-count')};
}
test('ten unchanged round tab openings and iframe loads reuse one summary read within the freshness window',async()=>{
 const app=harness();app.ready();app.reply(0);await flush();
 for(let i=0;i<10;i++){app.advance(1000);app.ready();app.frame.dispatchEvent(new app.window.Event('load'));app.tick();await flush();}
 assert.equal(app.requests.length,1);assert.equal(app.badge().textContent,'3');
 app.advance(5000);app.ready();assert.equal(app.requests.length,2,'Expired summaries must be revalidated');
});
test('same-round navigation during a pending read shares the result despite recreated state objects',async()=>{
 const app=harness();app.ready();app.ready();app.frame.dispatchEvent(new app.window.Event('load'));app.tick();
 assert.equal(app.requests.length,1);app.reply(0);await flush();assert.equal(app.badge().textContent,'3');
 app.window.dispatchEvent(new app.window.Event('focus'));app.document.dispatchEvent(new app.window.Event('visibilitychange'));app.tick();
 assert.equal(app.requests.length,2);app.ready();app.frame.dispatchEvent(new app.window.Event('load'));app.tick();assert.equal(app.requests.length,2);
 app.reply(1,'one','',4);await flush();assert.equal(app.badge().textContent,'4');
});
test('save notifications force one fresh read after any request that began before the save',async()=>{
 const app=harness();app.ready();app.saved();app.saved();app.tick();assert.equal(app.requests.length,1);
 app.reply(0,'one','',2);await flush();assert.equal(app.requests.length,2);app.reply(1,'one','',5);await flush();assert.equal(app.badge().textContent,'5');
 app.saved();app.ready();app.frame.dispatchEvent(new app.window.Event('load'));app.tick();assert.equal(app.requests.length,3,'Tab rendering cannot discard a queued save refresh');
});
test('manual catalog refresh and frame reload bypass freshness while stale round/archive results remain isolated',async()=>{
 const app=harness();app.ready();app.reply(0);await flush();
 app.ready('one','',{version:2});assert.equal(app.requests.length,2);app.reply(1);await flush();
 app.document.getElementById('operator-reload').click();app.tick();assert.equal(app.requests.length,3);
 app.ready('one','old');assert.equal(app.requests.length,4);assert.equal(app.badge(),null);
 app.reply(2,'one','',99);await flush();assert.equal(app.badge(),null);
 app.reply(3,'one','old',7);await flush();assert.equal(app.badge().textContent,'7');
 app.document.dispatchEvent(new app.window.Event('creo:operator-reset'));app.ready('two');app.reply(4,'two','',1);await flush();assert.equal(app.badge().textContent,'1');
});
test('failed reads do not become cached zeros and retry remains immediate',async()=>{
 const app=harness();app.ready();app.requests[0].reject(Error('offline'));await flush();assert.equal(app.badge(),null);
 const status=app.document.getElementById('work-summary-status');assert.equal(status.hidden,false);assert.match(status.textContent,/다시 확인/);
 status.querySelector('button').onclick();assert.equal(app.requests.length,2);app.reply(1);await flush();assert.equal(app.badge().textContent,'3');
});

test('confirmed slow writes invalidate a pre-save read immediately and reject other channels, origins or frames',async()=>{
 const app=harness();app.ready();app.reply(0);await flush();
 app.saved();app.tick();app.reply(1,'one','',3);await flush(); // submit event fired before the write completed
 app.changed();app.tick();assert.equal(app.requests.length,3,'A successful write must bypass the 15-second badge reuse');app.reply(2,'one','',1);await flush();assert.equal(app.badge().textContent,'1');
 app.changed('two');app.changed('one',{origin:'https://other'});app.changed('one',{source:{}});app.tick();assert.equal(app.requests.length,3);
 app.window.dispatchEvent(new app.window.Event('focus'));app.tick();assert.equal(app.requests.length,4);
 app.changed();app.tick();app.reply(3,'one','',1);await flush();assert.equal(app.requests.length,5,'A write during a pending read requires one subsequent fresh read');
 app.reply(4,'one','',0);await flush();assert.equal(app.badge(),null);
});
