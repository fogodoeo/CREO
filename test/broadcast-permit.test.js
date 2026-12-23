'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../public/broadcast-permit');
const {ticker}=require('../promo-permits');
const fixture=()=>({channel:{id:'national-cre-20261223'},state:{mode:'live',activeItemId:'a',page2Ticker:'첫 안내\n둘째 안내\n셋째 안내',page2TickerInterval:7},items:[{id:'a',vendorId:'v1',status:'live'}]});
const settle=()=>new Promise(r=>setImmediate(r));
test('P2 adds one full permit turn per live vendor without changing saved notices or restarting on bids',async()=>{
 const d=fixture(),original=structuredClone(d.state),calls=[],released=[];
 const p=create(async url=>{calls.push(url);return 'blob:art';},s=>released.push(s));
 assert.equal(p.frame(d,0),null);await settle();
 assert.equal(calls[0],'/api/platform/channels/national-cre-20261223/broadcast-permit?itemId=a&vendorId=v1');
 assert.equal(p.frame(d,50).src,'blob:art');
 d.items[0].bidLog=[{amount:15}];
 assert.equal(p.frame(d,7049).src,'blob:art');
 for(const [i,t] of ['첫 안내','둘째 안내','셋째 안내'].entries()){
  assert.deepEqual(p.frame(d,7050+i*7000),{text:t,src:''});await settle();
 }
 assert.equal(p.frame(d,28050).src,'blob:art');
 assert.deepEqual(d.state,original);
 d.state.mode='sold';
 assert.equal(p.frame(d,28060),null);assert.equal(released.length,2);
});
test('cuts reject delayed results, fail closed on missing disclosure, and exclude quizzes and other channels',async()=>{
 const d=fixture(),requests=[],released=[];
 const p=create((key,signal)=>new Promise(resolve=>requests.push({key,signal,resolve})),s=>released.push(s));
 p.frame(d,0);d.items[0].vendorId='v2';assert.equal(p.frame(d,400),null);
 assert.ok(requests[0].signal.aborted);requests[0].resolve('blob:stale');requests[1].resolve('');
 await settle();assert.deepEqual(released,['blob:stale']);assert.equal(p.frame(d,600),null);
 assert.equal(p.frame(d,21000),null);requests[2].resolve('blob:v2');await settle();
 assert.equal(p.frame(d,21500).src,'blob:v2');assert.equal(p.frame({...d,prizeQuiz:{}},21600),null);
 assert.deepEqual(released,['blob:stale','blob:v2']);
 for(const patch of [{mode:'standby'},{page2TickerOn:false},{quizOn:true},{activeItemId:'other'}]){
  assert.equal(p.frame({...d,state:{...d.state,...patch}},22000),null);
 }
 assert.equal(p.frame({...d,channel:{id:'clab'}},23000),null);assert.equal(requests.length,3);
});
test('strip draws all four approved fields and no extra profile fields, at fixed height',async()=>{
 const sample={name:'가상 상점',permitNumber:'제2026-007호',address:'가상시 가상구 가상길 55',phone:'0530000000'};
 const base=await ticker(sample);
 for(const k of Object.keys(sample))assert.equal(await ticker({...sample,[k]:''}),null);
 assert.deepEqual(await ticker({...sample,phone:'053-000-0000',account:'ignored'}),base);
 for(const k of Object.keys(sample))assert.ok(!base.equals(await ticker({...sample,[k]:k==='phone'?'0530000001':sample[k]+'1'})));
 const long=await ticker({...sample,address:'가'.repeat(100),name:'상'.repeat(30),permitNumber:'제'+'1'.repeat(58)+'호'});
 assert.equal(long.readUInt32BE(20),base.readUInt32BE(20));assert.ok(long.readUInt32BE(16)>base.readUInt32BE(16));
});
