'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createCountdownStartNotice}=require('../countdown-start-notice');
const {create,visible}=require('../public/broadcast-start-notice');
const state={mode:'live',activeItemId:'a'},item={id:'a',status:'live'};
const signal=(sequence,running=true)=>({sessionId:'desktop-session-1234',sequence,itemId:'a',running});

test('start is once, bounded, channel isolated and duplicate/out-of-order safe',()=>{
 let now=100;const c=createCountdownStartNotice({now:()=>now});
 const first=c.update('one',signal(1),state,item),view=c.view('one',state,item);
 assert.equal(first.changed,true);assert.equal(view.remainingMs,3000);assert.equal(c.view('two',state,item),null);
 now+=1000;c.update('one',signal(1),state,item);assert.equal(c.view('one',state,item).remainingMs,2000);
 c.update('one',signal(3,false),state,item);assert.equal(c.view('one',state,item),null);
 assert.equal(c.update('one',signal(2),state,item).duplicate,true);assert.equal(c.view('one',state,item),null);
 c.update('one',signal(4),state,item);assert.equal(c.view('one',state,item),null,'three-slot resume must not replay the start');
 now+=3001;assert.equal(c.view('one',state,item),null);
 assert.equal(c.update('one',signal(4),state,item).duplicate,true);assert.equal(c.view('one',state,item),null);
});

test('accepted bids keep the first expiry and never replay the same active item',()=>{
 let now=100;const c=createCountdownStartNotice({now:()=>now});
 c.update('one',signal(1),state,item);const first=c.view('one',state,item);
 now+=1000;
 assert.equal(c.update('one',signal(2),state,item).changed,false);
 assert.deepEqual(c.view('one',state,item),{...first,remainingMs:2000});
 now+=2001;assert.equal(c.view('one',state,item),null);
 for(const sequence of [3,4,5]){
  assert.equal(c.update('one',signal(sequence),state,item).changed,false);
  assert.equal(c.view('one',state,item),null);
 }
 c.update('one',signal(6,false),state,item);
 c.update('one',signal(7),state,item);assert.equal(c.view('one',state,item),null);
 c.update('one',{...signal(1),sessionId:'reconnected-client-123'},state,item);
 assert.equal(c.view('one',state,item),null,'reconnected clients do not replay');
 const next={id:'b',status:'live'},nextState={mode:'live',activeItemId:'b'};
 c.update('one',{...signal(8),itemId:'b'},nextState,next);
 assert.equal(c.view('one',nextState,next).itemId,'b');
 c.update('two',signal(1),state,item);assert.equal(c.view('two',state,item).itemId,'a');
});

test('observed end of an auction clears the first-start marker for a later reopening',()=>{
 const c=createCountdownStartNotice();c.update('one',signal(1),state,item);
 const first=c.view('one',state,item).eventId;
 assert.equal(c.view('one',{...state,mode:'sold'},{...item,status:'sold'}),null);
 c.update('one',signal(2),state,item);
 assert.notEqual(c.view('one',state,item).eventId,first);
});

test('no public sender identity, invalid starts, competing senders, lifecycle and restart',()=>{
 const c=createCountdownStartNotice();
 for(const packet of [null,{},signal(0),{...signal(1),running:'yes'}])assert.throws(()=>c.update('one',packet,state,item));
 assert.throws(()=>c.update('one',signal(1),{...state,mode:'sold'},item));
 c.update('one',signal(1),state,item);
 assert.deepEqual(Object.keys(c.view('one',state,item)).sort(),['eventId','itemId','remainingMs']);
 assert.throws(()=>c.update('one',{...signal(1),sessionId:'other-desktop-5678'},state,item));
 assert.equal(c.view('one',state,{...item,status:'sold'}),null);
 c.update('one',signal(2),state,item);assert.equal(c.view('one',{...state,activeItemId:'next'},item),null);
 assert.equal(createCountdownStartNotice().view('one',state,item),null);
});

test('closing survives the notice and locked phase, rejects stale stops and clears on a committed end',()=>{
 let at=0;
 const c=createCountdownStartNotice({now:()=>at}),track={trackClosing:true};
 const send=(seq,run=true,extra={})=>c.update('one',{...signal(seq,run),...extra},state,item,track);
 const edge=()=>c.closingItemId('one',state,item);
 assert.equal(edge(),null);
 assert.equal(send(1).changed,true);at=12000;
 assert.equal(c.view('one',state,item),null);assert.equal(edge(),'a');
 assert.equal(c.closingItemId('two',state,item),null);
 for(const seq of [2,3,4])assert.equal(send(seq).changed,false);
 assert.ok(send(2,false).duplicate);assert.equal(edge(),'a');
 assert.equal(send(1,false,{sessionId:'different-session'}).changed,false);
 assert.equal(send(5,false,{phase:'locked'}).changed,false);assert.equal(edge(),'a');
 assert.equal(send(6,false,{phase:'cancelled'}).changed,true);assert.equal(edge(),null);
 assert.equal(send(7).changed,true);assert.equal(edge(),'a');assert.equal(c.view('one',state,item),null);
 c.transition('one',state,item);assert.equal(edge(),'a');
 c.transition('one',{...state,mode:'sold'},{...item,status:'sold'});
 c.transition('one',state,item);assert.equal(edge(),null);
 assert.equal(send(7).duplicate,true);assert.equal(edge(),null);
 send(8);assert.equal(edge(),'a');assert.ok(c.view('one',state,item));
 c.transition('one',state,{...item,status:'passed'});assert.equal(edge(),null);
 send(9);c.transition('one',{...state,activeItemId:'b'});assert.equal(edge(),null);
 send(10);assert.equal(c.closingItemId('one',state,{...item,participationHold:true}),null);
 assert.throws(()=>send(11,true,{itemId:'other'}));
 assert.equal(createCountdownStartNotice().closingItemId('one',state,item),null);
});

function fixture(){
 let now=0,badge=null;const records=new Map();
 const storage={getItem:key=>records.get(key),setItem:(key,value)=>records.set(key,value)};
 const document={createElement:()=>({style:{},setAttribute(){},remove(){this.isConnected=false;badge=null;}})};
 const stage={dataset:{},append(node){badge=node;node.isConnected=true;},getBoundingClientRect:()=>({width:1920})};
 return {storage,document,stage,clock:()=>now,setTime:value=>{now=value;},badge:()=>badge};
}
test('grand P2 schedules one expiry, never restarts its edge and previews without consuming live cues',()=>{
 const f=fixture(),s={...state,countdownStart:{eventId:'first',itemId:'a',remainingMs:3000},countdownClosingItemId:'a'};
 const timers=[];
 const ui=create({...f,schedule(fn,ms){timers.push({fn,ms});return timers.length;}});
 const sync=(snapshot,lot=item,extra={})=>ui.sync(f.stage,snapshot,lot,'one',{gala:true,...extra});
 sync(null,item,{preview:true});assert.equal(f.badge().textContent,'마감 카운트 시작');
 sync(null);assert.equal(f.stage.dataset.countdownClosing,undefined);
 timers.length=0;
 sync(s);assert.equal(f.badge().textContent,'마감 카운트 시작');assert.equal(f.stage.dataset.countdownClosing,undefined);
 for(let i=0;i<100;i++)sync({...s});
 assert.equal(timers.length,1);assert.equal(timers[0].ms,1550);
 f.setTime(1550);timers[0].fn();
 assert.equal(f.badge().textContent,'마감 카운트 중');assert.equal(f.stage.dataset.countdownClosing,'1');
 create(f).sync(f.stage,s,item,'one',{gala:true});assert.equal(f.badge().textContent,'마감 카운트 중');
 sync({...s,countdownStart:null});assert.equal(f.stage.dataset.countdownClosing,'1');
 for(const patch of [{mode:'sold'},{mode:'standby'},{activeItemId:'b'},{countdownClosingItemId:null},{quizOn:true}]){
  sync(s);sync({...s,...patch});assert.equal(f.stage.dataset.countdownClosing,undefined);
 }
 sync(s);sync(s,{...item,status:'passed'});assert.equal(f.stage.dataset.countdownClosing,undefined);
 sync(s);sync(null);assert.equal(f.stage.dataset.countdownClosing,undefined);
});

test('disabling the gala effect stops the intro timer and re-enabling joins the top status directly',()=>{
 const f=fixture(),timers=[],cancelled=[];
 const ui=create({...f,schedule(fn){timers.push(fn);return timers.length;},cancel:id=>cancelled.push(id)});
 const s={...state,countdownStart:{eventId:'signal',itemId:'a',remainingMs:3000},countdownClosingItemId:'a'};
 const show=(on,eventId='signal')=>ui.sync(f.stage,{...s,page2ClosingOn:on,countdownStart:{...s.countdownStart,eventId}},item,'one',{gala:true});
 show(true);assert.equal(f.badge().textContent,'마감 카운트 시작');
 show(false);assert.equal(f.badge(),null);assert.deepEqual(cancelled,[1]);
 f.setTime(2000);timers[0]();assert.equal(f.badge(),null);
 show(true);assert.equal(f.badge().textContent,'마감 카운트 중');
 show(false);assert.equal(f.stage.dataset.countdownClosing,undefined);
 show(false,'new');show(true,'new');assert.equal(f.badge().textContent,'마감 카운트 중');
 assert.equal(timers.length,1);
});

test('a new start after a same-lot reopen can arrive between P2 polls',()=>{
 const f=fixture(),ui=create(f);
 const show=eventId=>ui.sync(f.stage,{...state,countdownClosingItemId:item.id,
  countdownStart:{eventId,itemId:item.id,remainingMs:3000}},item,'one',{gala:true});
 show('first');f.setTime(1800);ui.tick();
 assert.equal(f.stage.dataset.countdownClosing,'1');
 show('second');assert.equal(f.stage.dataset.countdownClosing,undefined);
 assert.equal(f.badge().textContent,'마감 카운트 시작');
 f.setTime(3350);ui.tick();show('second');
 assert.equal(f.badge().textContent,'마감 카운트 중');
});
test('only a verified live lot accepts older signals and a lock cannot interrupt the short intro',()=>{
 const c=createCountdownStartNotice({now:()=>1000});
 c.snapshot('one',state,item,true);
 assert.equal(c.legacyUpdate('one',signal(1)).changed,true);
 const start=c.view('one',state,item);
 assert.equal(c.legacyUpdate('one',signal(2,false)).changed,false);
 assert.deepEqual(c.view('one',state,item),start);
 assert.equal(c.legacyUpdate('one',{...signal(3,false),phase:'cancelled'}).changed,true);
 assert.equal(c.view('one',state,item),null);
 assert.equal(c.closingItemId('one',state,item),null);
 c.snapshot('one',state,null,true);
 assert.equal(c.legacyUpdate('one',signal(4)).disabled,true);
});

test('P2 shows one centered notice for three seconds, never renewed by polls or reload',()=>{
 const f=fixture(),ui=create(f),live={...state,countdownStart:{eventId:'run-1',itemId:'a',remainingMs:3000}};
 ui.sync(f.stage,live,item,'one');assert.equal(f.badge().textContent,'마감 카운트 시작');
 f.setTime(1000);f.badge().remove();ui.sync(f.stage,{...live,countdownStart:{...live.countdownStart}},item,'one');assert.ok(f.badge());
 f.setTime(3001);ui.tick();assert.equal(f.badge(),null);
 ui.sync(f.stage,live,item,'one');assert.equal(f.badge(),null);
 ui.sync(f.stage,{...live,countdownStart:null},item,'one');ui.sync(f.stage,live,item,'one');assert.equal(f.badge(),null);
 create(f).sync(f.stage,live,item,'one');assert.equal(f.badge(),null,'reload must not replay');
 ui.sync(f.stage,{...live,countdownStart:{...live.countdownStart,eventId:'run-2'}},item,'one');assert.ok(f.badge());
 ui.sync(f.stage,{...live,mode:'sold'},item,'one');assert.equal(f.badge(),null);
});
test('browser still works with blocked storage and rejects malformed/wrong-item notices',()=>{
 const f=fixture(),ui=create({...f,storage:{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}}});
 const live={...state,countdownStart:{eventId:'run-1',itemId:'a',remainingMs:1500}};
 ui.sync(f.stage,live,item,'one');assert.ok(f.badge());f.setTime(1501);ui.tick();assert.equal(f.badge(),null);
 for(const patch of [{mode:'sold'},{activeItemId:'other'},{countdownStart:{...live.countdownStart,remainingMs:Infinity}},{countdownStart:null}])assert.equal(visible({...live,...patch},item),false);
});
