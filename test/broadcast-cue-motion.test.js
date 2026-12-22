'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Motion=require('../public/broadcast-cue-motion');

function events(){const listeners=new Map();return{addEventListener(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},removeEventListener(name,fn){listeners.get(name)?.delete(fn);},emit(name,detail){for(const fn of listeners.get(name)||[])fn({detail});},listenerCount(){return[...listeners.values()].reduce((n,set)=>n+set.size,0);}};}
function harness(options={}){
 let now=0,nextTimer=0;const timers=new Map(),animations=[];
 const win={...events(),getComputedStyle:e=>({display:e.display||'block',opacity:String(e.opacity??1)}),matchMedia:()=>({matches:options.reduced===true})};
 const doc={...events(),defaultView:win,visibilityState:options.hidden?'hidden':'visible'};
 const make=(slot,left,top,width=300,opacity=1)=>({dataset:{layoutSlot:slot},isConnected:true,opacity,getBoundingClientRect:()=>({left,top,right:left+width,bottom:top+100,width,height:100}),animate(frames,settings){const animation={el:this,frames,settings,cancelled:false,cancelCount:0,cancel(){this.cancelled=true;this.cancelCount++;},finished:new Promise(()=>{})};animations.push(animation);return animation;}});
 const info=make('p2-info',1450,60),bidders=make('p2-bidders',50,120),price=make('p2-price',50,600),parents=make('p2-parents',1500,700),logo=make('p2-vendor-logo',1600,400,200,options.logoOpacity??1),sold=make('p2-sold',600,400),ignored=make('p1-host-1',50,900);
 let elements=[info,bidders,price,parents,logo,sold,ignored];
 const stage={dataset:{},ownerDocument:doc,getBoundingClientRect:()=>({left:0,top:0,right:1920,bottom:1080,width:1920,height:1080}),querySelectorAll:()=>elements,querySelector:selector=>elements.find(el=>selector===`[data-layout-slot="${el.dataset.layoutSlot}"]`)};
 const api=Motion.create(stage,{window:win,refreshOnReveal:options.refreshOnReveal,setTimeout(fn,ms){const id=++nextTimer;timers.set(id,{fn,at:now+ms});return id;},clearTimeout:id=>timers.delete(id)});
 const state=(patch={})=>({key:'channel-a:lot-1',theme:'material-cinema-scarlet',page:2,phase:'live',editor:false,...patch});
 const update=patch=>api.update(state(patch));
 const tick=ms=>{const end=now+ms;while(true){const first=[...timers.entries()].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!first)break;now=first[1].at;timers.delete(first[0]);first[1].fn();}now=end;};
 const replace=(old,next)=>{old.isConnected=false;elements=elements.map(el=>el===old?next:el);};
 return{api,stage,win,doc,state,update,tick,timers,animations,info,bidders,price,parents,logo,sold,ignored,make,replace};
}

const rtb={theme:'material-rtb-signal',key:'rtb:A12'};
test('gala cues never replay on bids and keep settled standings only after a fresh snapshot',()=>{
 const h=harness(),gala={theme:'material-grand-palace',key:'gala:34'};
 h.update(gala);
 assert.match(h.animations.find(a=>a.el===h.info).frames[0].transform,/rotateX/);
 const entries=h.animations.length;
 h.update(gala);assert.equal(h.animations.length,entries);
 h.update({...gala,phase:'sold'});h.tick(3010);
 assert.equal(h.stage.dataset.galaClosed,'1');
 h.win.emit('obsSourceActiveChanged',{active:false});assert.equal(h.stage.dataset.galaClosed,undefined);
 h.win.emit('obsSourceActiveChanged',{active:true});assert.equal(h.stage.dataset.galaClosed,'1');
 h.update({...gala,key:'gala:03'});assert.equal(h.stage.dataset.galaClosed,undefined);
 assert.equal(h.stage.dataset.rtbMuted,undefined);
 const quiet=harness({reduced:true});quiet.update(gala);assert.equal(quiet.animations.length,0);
});
test('RTB clears the entire lot three seconds after a sale and never revives it on an edit or reload',()=>{
 for(const reduced of [true,false]){
  const h=harness({reduced});
  h.update(rtb);h.update({...rtb,phase:'sold'});h.tick(900);
  h.update({...rtb,phase:'sold',price:800});h.tick(2099);assert.equal(h.stage.dataset.rtbMuted,undefined);
  h.tick(1);assert.equal(h.stage.dataset.rtbMuted,'1');assert.equal(h.timers.size,0);
  h.update({...rtb,phase:'sold'});assert.equal(h.stage.dataset.rtbMuted,'1');
  h.update({...rtb,key:'rtb:A13'});assert.equal(h.stage.dataset.rtbMuted,undefined);
  const reload=harness({reduced});reload.update({...rtb,phase:'sold'});
  assert.equal(reload.stage.dataset.rtbMuted,'1');assert.equal(reload.timers.size,0);
 }
});
test('RTB waits for a fresh snapshot when the source returns, including a hidden start and edits',()=>{
 let requests=0;
 const h=harness({refreshOnReveal:()=>requests++});
 h.update(rtb);h.update({...rtb,phase:'sold'});
 h.win.emit('obsSourceActiveChanged',{active:false});h.doc.visibilityState='hidden';h.doc.emit('visibilitychange');
 assert.equal(h.stage.dataset.rtbMuted,'1');
 h.tick(5200);h.update({...rtb,key:'rtb:A13'});h.update({...rtb,key:'rtb:A13',note:'수정'});
 h.win.emit('obsSourceActiveChanged',{active:true});assert.equal(requests,0);
 h.doc.visibilityState='visible';h.doc.emit('visibilitychange');h.win.emit('obsSourceVisibleChanged',{visible:true});
 assert.equal(requests,1);assert.equal(h.stage.dataset.rtbMuted,'1');
 const n=h.animations.length;h.update({...rtb,key:'rtb:A13'});h.api.resumeReady();
 assert.equal(h.stage.dataset.rtbMuted,undefined);assert.equal(h.animations.length,n+5);
 h.api.resumeReady();h.tick(5000);assert.equal(h.animations.length,n+5);
});
test('RTB reopening the same lot cannot inherit the old close timer, and editors stay visible',()=>{
 const h=harness();
 h.update(rtb);h.update({...rtb,phase:'sold'});h.tick(1300);h.update(rtb);h.tick(3500);
 assert.equal(h.stage.dataset.rtbMuted,undefined);assert.equal(h.api.getState().closed,false);
 h.update({...rtb,phase:'sold'});h.tick(3100);h.update({...rtb,phase:'sold',editor:true});
 assert.equal(h.stage.dataset.rtbMuted,undefined);
});

test('first live lot enters from each nearest edge once; data refresh and parent replacement do not replay',()=>{
 const h=harness();h.update();assert.equal(h.animations.length,5);
 const bySlot=Object.fromEntries(h.animations.map(a=>[a.el.dataset.layoutSlot,a]));
 assert.match(bySlot['p2-info'].frames[0].translate,/^506px/);assert.match(bySlot['p2-bidders'].frames[0].translate,/^-386px/);
 assert.equal(bySlot['p2-bidders'].settings.delay,0);assert.equal(bySlot['p2-price'].settings.delay,65);
 assert.equal(bySlot['p2-info'].settings.delay,0);assert.equal(bySlot['p2-vendor-logo'].settings.delay,65);assert.equal(bySlot['p2-parents'].settings.delay,130);
 h.update({price:9876543,parent:'dam'});assert.equal(h.animations.length,5);
 const replacement=h.make('p2-parents',1500,700);h.replace(h.parents,replacement);h.update({parent:'sibling'});assert.equal(h.animations.length,5);assert.equal(bySlot['p2-parents'].cancelled,true);
 h.update({key:'channel-a:lot-2'});assert.equal(h.animations.length,10);assert.equal(h.api.getState().key,'channel-a:lot-2');
});

test('sold notice gets a 900 ms reading interval, then information rails exit once',()=>{
 const h=harness();h.update();h.update({phase:'sold'});assert.equal(h.animations.length,6);assert.equal(h.animations.at(-1).el,h.sold);assert.equal(h.timers.size,1);
 h.tick(899);assert.equal(h.animations.length,6);assert.equal(h.api.getState().closed,false);
 h.tick(1);assert.equal(h.animations.length,11);assert.equal(h.api.getState().closed,true);assert.equal(h.timers.size,0);
 for(const a of h.animations.slice(6)){assert.equal(a.frames[1].opacity,0);assert.equal(a.settings.fill,'forwards');assert.equal(a.settings.duration,300);}
 h.update({phase:'sold',price:999});h.tick(2000);assert.equal(h.animations.length,11);
 const replacement=h.make('p2-info',1450,60);h.replace(h.info,replacement);h.update({phase:'sold'});assert.equal(h.animations.at(-1).el,replacement);assert.equal(h.animations.at(-1).settings.duration,0);assert.equal(h.animations.at(-1).frames[1].opacity,0);
});

test('switching lot or channel cancels the previous sold timer and cannot hide the new live lot',()=>{
 const h=harness();h.update();h.update({phase:'sold'});h.tick(450);h.update({key:'channel-b:lot-1'});
 assert.equal(h.timers.size,0);const count=h.animations.length;h.tick(2000);assert.equal(h.animations.length,count);assert.equal(h.api.getState().closed,false);assert.equal(h.api.getState().key,'channel-b:lot-1');
});

test('editor and other pages stay motion-free; reduced motion preserves state changes without movement',()=>{
 const h=harness();h.update({editor:true});h.update({editor:true,phase:'sold'});h.tick(2000);assert.equal(h.animations.length,0);assert.equal(h.timers.size,0);
 h.update({page:1});h.update({page:3});assert.equal(h.animations.length,0);
 h.update();assert.equal(h.animations.length,5);
 const quiet=harness({reduced:true});quiet.update();assert.equal(quiet.animations.length,0);quiet.update({phase:'sold'});quiet.tick(900);assert.equal(quiet.animations.length,5);assert.ok(quiet.animations.every(a=>a.settings.duration===0&&!a.frames.some(f=>f.translate)));assert.equal(quiet.api.getState().closed,true);
});

test('OBS active/visible and document visibility transitions replay live entry only once per reveal',()=>{
 const h=harness();h.update();h.win.emit('obsSourceActiveChanged',{active:false});h.win.emit('obsSourceVisibleChanged',{visible:false});
 h.win.emit('obsSourceActiveChanged',{active:true});assert.equal(h.animations.length,5);
 h.win.emit('obsSourceVisibleChanged',{visible:true});assert.equal(h.animations.length,10);
 h.win.emit('obsSourceActiveChanged',{active:true});h.win.emit('obsSourceVisibleChanged',{visible:true});h.doc.emit('visibilitychange');assert.equal(h.animations.length,10);
 h.doc.visibilityState='hidden';h.doc.emit('visibilitychange');h.doc.visibilityState='visible';h.doc.emit('visibilitychange');assert.equal(h.animations.length,15);
 const hidden=harness({hidden:true});hidden.update();assert.equal(hidden.animations.length,0);hidden.doc.visibilityState='visible';hidden.doc.emit('visibilitychange');assert.equal(hidden.animations.length,5);
});

test('revealing an already sold lot hides old information immediately without replaying sold or live cues',()=>{
 const h=harness();h.update();h.update({phase:'sold'});h.win.emit('obsSourceVisibleChanged',{visible:false});assert.equal(h.timers.size,0);
 h.win.emit('obsSourceVisibleChanged',{visible:true});assert.equal(h.animations.length,11);assert.ok(h.animations.slice(6).every(a=>a.settings.duration===0&&a.frames.every(f=>f.opacity===0)));assert.equal(h.api.getState().closed,true);
 h.win.emit('obsSourceActiveChanged',{active:true});h.update({phase:'sold'});h.tick(2000);assert.equal(h.animations.length,11);
});

test('standby, missing key and disposal cancel timers/animations and remove event listeners',()=>{
 for(const patch of [{phase:'standby'},{key:''},{page:1}]){const h=harness();h.update();h.update({phase:'sold'});h.update(patch);assert.equal(h.timers.size,0);assert.ok(h.animations.every(a=>a.cancelled));const count=h.animations.length;h.tick(3000);assert.equal(h.animations.length,count);}
 const h=harness();h.update();h.update({phase:'sold'});h.api.dispose();assert.equal(h.timers.size,0);assert.equal(h.win.listenerCount()+h.doc.listenerCount(),0);assert.ok(h.animations.every(a=>a.cancelled));const count=h.animations.length;h.update({key:'new'});h.tick(2000);assert.equal(h.animations.length,count);
});

test('cue opacity respects invisible and partially transparent layers instead of making them opaque',()=>{
 for(const opacity of [0,.35,1]){const h=harness({logoOpacity:opacity});h.update();const enter=h.animations.find(a=>a.el===h.logo);assert.equal(enter.frames[1].opacity,opacity);h.update({phase:'sold'});h.tick(900);const exit=h.animations.filter(a=>a.el===h.logo).at(-1);assert.equal(exit.frames[0].opacity,opacity);}
});

test('live opacity changes cancel an in-flight cue without restarting or resurrecting closed rails',()=>{
 const h=harness();h.update();const enter=h.animations.find(a=>a.el===h.logo);
 h.logo.opacity=0;h.update();assert.equal(enter.cancelled,true);assert.equal(h.animations.length,5);
 h.update({phase:'sold'});h.tick(900);const exit=h.animations.filter(a=>a.el===h.logo).at(-1);
 h.logo.opacity=.5;h.update({phase:'sold'});assert.equal(exit.cancelled,false);assert.equal(exit.frames[1].opacity,0);
});
