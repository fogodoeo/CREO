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

function fixture(){
 let now=0,badge=null;const records=new Map();
 const storage={getItem:key=>records.get(key),setItem:(key,value)=>records.set(key,value)};
 const document={createElement:()=>({style:{},setAttribute(){},remove(){this.isConnected=false;badge=null;}})};
 const stage={append(node){badge=node;node.isConnected=true;},getBoundingClientRect:()=>({width:1920})};
 return {storage,document,stage,clock:()=>now,setTime:value=>{now=value;},badge:()=>badge};
}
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
