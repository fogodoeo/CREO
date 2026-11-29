'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const source=name=>fs.readFileSync(require.resolve('../public/'+name),'utf8');
const privatePages=['shipping.html','organizer-shipping.html','settlement-report.html','print.html','number-labels.html','vendor-entry-review.html','channel-workspace.html'];
function page(name,{standalone=false,parentPath='/main',frameId='operator-frame',lateBody=false}={}){
 const {document,window:dom}=parseHTML('<html><head></head><body><main><button id="existing">기존 작업</button></main></body></html>');
 const body=document.body,location={origin:'https://test',pathname:'/'+name,search:'',href:'https://test/'+name};
 let bodyReady=!lateBody;
 if(lateBody)Object.defineProperty(document,'body',{get:()=>bodyReady?body:null});
 const window={location,frameElement:{id:frameId},parent:{location:{pathname:parentPath},postMessage(){}}};
 if(standalone)window.parent=window;
 const context={document,window,location,URL,URLSearchParams,MutationObserver:dom.MutationObserver,fetch(){throw Error('Styling must not read or write application data');}};
 vm.createContext(context);
 const run=name=>vm.runInContext(source(name),context);
 run('platform-client.js');
 const preloaded=document.querySelectorAll('#operator-workspace-style').length;
 run('operator-embed.js');run('operator-embed.js');
 return{document,body,preloaded,ready(){bodyReady=true;document.dispatchEvent(new dom.Event('DOMContentLoaded'));}};
}
test('private work surfaces preload once and mount only in the administration frame, including both entry workflows',()=>{
 for(const name of privatePages){
  const p=page(name);assert.equal(p.preloaded,1,name);assert.equal(p.document.querySelectorAll('#operator-workspace-style').length,1,name);
  assert(p.body.classList.contains('operator-workspace'),name);assert.equal(p.body.classList.contains('operator-workspace-print'),name==='print.html',name);
  assert.equal(p.document.querySelector('#existing').textContent,'기존 작업');
 }
 const early=page('channel-workspace.html',{lateBody:true});assert(!early.body.classList.contains('operator-workspace'));early.ready();assert(early.body.classList.contains('operator-workspace'));
});
test('public vendor and buyer pages, broadcast canvases and standalone tools never receive the private theme',()=>{
 for(const name of privatePages){const p=page(name,{standalone:true});assert.equal(p.preloaded,0,name);assert(!p.body.classList.contains('operator-workspace'),name);}
 for(const name of ['vendor-access.html','vendor-entries.html','buyer-shipping.html','auction-live.html','broadcast-router.html','broadcast-studio.html']){
  const p=page(name);assert.equal(p.preloaded,0,name);assert.equal(p.document.querySelectorAll('#operator-workspace-style').length,0,name);assert(!p.body.classList.contains('operator-workspace'),name);
 }
 for(const options of [{parentPath:'/vendor-access.html'},{frameId:'broadcast-frame'}]){const p=page('shipping.html',options);assert.equal(p.preloaded,0);assert(!p.body.classList.contains('operator-workspace'));}
});
function soleBlock(css){
 const open=css.indexOf('{');assert(open>=0);let depth=0,end=-1;
 for(let i=open;i<css.length;i++){if(css[i]==='{')depth++;else if(css[i]==='}'&&--depth===0){end=i;break;}}
 assert.equal(end,css.length-1,'No rules may escape the guarded block');return{selector:css.slice(0,open).trim(),body:css.slice(open+1,end).trim()};
}
test('workspace stylesheet is screen-only and every declaration is inside the private context guard',()=>{
 const css=source('operator-workspace.css').replace(/\/\*[\s\S]*?\*\//g,'').trim(),media=soleBlock(css);
 assert.equal(media.selector,'@media screen','Printed documents must retain their original CSS');
 const scope=soleBlock(media.body);assert.equal(scope.selector,':is(html.operator-embedded body,body.native-operator #native-work).operator-workspace');
 assert.match(scope.body,/& \.identity-label\{[^}]*background:#fff;[^}]*color:#000/);
 assert.match(scope.body,/& :is\(\.label-paper,\.number-sheet\)\{[^}]*background:white;[^}]*color:black/);
});
