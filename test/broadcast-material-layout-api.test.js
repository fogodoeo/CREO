'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const ids=require('../public/broadcast-atelier-presets').materialIds;
const url='/api/platform/channels/national-cre';
const box=(x=4)=>({x,y:5,width:36,height:20,fontScale:1.2,opacity:82,visible:true,autoWidth:false,rightEdge:96});
async function fixture(t){const f=await createFixture();t.after(()=>f.close());const c=f.client();return{...f,request:(method,route,body,admin=true)=>f.call(c,method,url+route,body,admin?{'x-creo-admin':f.secret}:{})};}

test('material geometry persists independently per theme, channel and legacy layout',async t=>{
 const f=await fixture(t);const legacy=(await f.request('PUT','/broadcast-state',{hostName1:'기존 진행자',layoutPlacements:{'p2-info':box(58)}})).json().state.layoutPlacements;
 for(const [n,id]of ids.entries()){const response=await f.request('PUT','/broadcast-state',{layoutThemeId:id,layoutPlacements:{'p2-info':box(n+10)}});assert.equal(response.status,200,response.body);assert.deepEqual(response.json().state.layoutPlacements,legacy);}
 f.restart();const publicState=(await f.request('GET','/broadcast?page=2',null,false)).json().state;
 assert.deepEqual(publicState.layoutPlacements,legacy);assert.equal(publicState.hostName1,'기존 진행자');
 for(const [n,id]of ids.entries())assert.deepEqual(publicState.themeLayoutPlacements[id],{'p2-info':box(n+10)});
 assert.equal(f.sms.length,0);
 await f.repository.saveCatalog([...(await f.repository.getCatalog()).channels,{id:'other',name:'Other',status:'active',dataAdapter:'platform'}]);
 const other=await f.call(f.client(),'GET','/api/platform/channels/other/broadcast?page=2');assert.equal(other.status,200);assert.equal(other.json().state?.themeLayoutPlacements?.[ids[0]],undefined);
});

test('Grand Palace keeps sponsor placements for photos and for no photos separate across saves and restart',async t=>{
 const f=await fixture(t),id='material-grand-palace';
 const saved={'p2-banner':{...box(2),width:20},'p2-solo-banner':{...box(76),width:20}};
 const r=await f.request('PUT','/broadcast-state',{layoutThemeId:id,layoutPlacements:saved});
 assert.equal(r.status,200,r.body);
 await f.request('PUT','/broadcast-state',{page2ParentRole:'hatchling'});
 f.restart();
 const state=(await f.request('GET','/broadcast?page=2',null,false)).json().state;
 for(const [key,val]of Object.entries(saved)){
  const position=state.themeLayoutPlacements[id][key];
  assert.equal(position.x,val.x);assert.equal(position.width,val.width);assert.equal(position.visible,true);
 }
 assert.equal(state.page2ParentRole,'hatchling');
});

test('independent buyer panel positions persist through repeats, restart and generic settings saves',async t=>{
 const f=await fixture(t),id='material-clab-throne';
 const placements={'p3-buyer-amount':{x:60,y:8,width:24,height:32,fontScale:1.1,opacity:100,visible:true},'p3-buyer-count':{x:5,y:61,width:23,height:30,fontScale:1,opacity:80,visible:true}};
 for(let i=0;i<2;i++){const r=await f.request('PUT','/broadcast-state',{layoutThemeId:id,layoutPlacements:placements});assert.equal(r.status,200,r.body);assert.deepEqual(r.json().state.themeLayoutPlacements[id],placements);}
 await f.request('PUT','/broadcast-state',{hostName1:'진행자 유지',themeLayoutPlacements:{}});
 f.restart();let state=(await f.request('GET','/broadcast?page=3',null,false)).json().state;
 assert.deepEqual(state.themeLayoutPlacements[id],placements);assert.equal(state.hostName1,'진행자 유지');
 const rejected=await f.request('PUT','/broadcast-state',{layoutThemeId:id,layoutPlacements:{}},false);assert.equal(rejected.status,401);
 state=(await f.request('GET','/broadcast?page=3',null,false)).json().state;assert.deepEqual(state.themeLayoutPlacements[id],placements);
 await f.repository.saveCatalog([...(await f.repository.getCatalog()).channels,{id:'other',name:'Other',status:'active',dataAdapter:'platform'}]);
 const other=(await f.call(f.client(),'GET','/api/platform/channels/other/broadcast?page=3')).json();assert.equal(other.state?.themeLayoutPlacements?.[id],undefined);
 assert.equal(f.sms.length,0);
});

test('C-LAB P2 saves four independently sized and shaded boxes without changing RTB placements',async t=>{
 const f=await fixture(t),id='material-clab-throne',rtb='material-rtb-signal';
 const save=async (layoutThemeId,layoutPlacements)=>{
  const r=await f.request('PUT','/broadcast-state',{layoutThemeId,layoutPlacements});
  assert.equal(r.status,200,r.body);
  return r.json().state.themeLayoutPlacements[layoutThemeId];
 };
 const boxes={
  'p2-bid-terms':{x:3,y:14,width:14,height:9,fontScale:1,opacity:100,backgroundOpacity:90,visible:true,autoWidth:true},
  'p2-bidders':{x:5,y:25,width:17,height:20,fontScale:1.1,opacity:100,backgroundOpacity:45,visible:true,autoWidth:false},
  'p2-buyer-amount':{x:4,y:47,width:16,height:18,fontScale:1.2,opacity:100,backgroundOpacity:0,visible:false,autoWidth:false},
  'p2-buyer-count':{x:2,y:68,width:13,height:19,fontScale:.95,opacity:80,backgroundOpacity:100,visible:true,autoWidth:true}
 };
 const dirty={...boxes,'p2-buyer-count':{...boxes['p2-buyer-count'],backgroundOpacity:120,phone:'private'},'p2-invalid':box()};
 assert.deepEqual(await save(id,dirty),boxes);
 assert.deepEqual(await save(id,boxes),boxes);
 const changed={...boxes,'p2-buyer-count':{...boxes['p2-buyer-count'],x:70,backgroundOpacity:35,visible:false}};
 assert.deepEqual(await save(id,changed),changed);
 const other=await save(rtb,boxes);
 assert.equal(other['p2-buyer-count'],undefined);
 assert.equal(other['p2-bid-terms'].autoWidth,undefined);
 assert.equal(other['p2-buyer-amount'].autoWidth,undefined);
 await f.request('PUT','/broadcast-state',{page2BiddersOpacity:94});
 f.restart();
 const state=(await f.request('GET','/broadcast?page=2',null,false)).json().state;
 assert.deepEqual(state.themeLayoutPlacements[id],changed);
 assert.deepEqual(state.themeLayoutPlacements[rtb],other);
});

test('RTB live switches persist independently of each other, layouts, other settings and rounds',async t=>{
 const f=await fixture(t),id='material-rtb-signal';
 const read=async()=> (await f.request('GET','/broadcast?page=2',null,false)).json().state;
 const put=async patch=>{const r=await f.request('PUT','/broadcast-state',patch);assert.equal(r.status,200,r.body);return r.json().state;};
 const flags=s=>[s.page2BidTermsOn,s.page2BuyerAmountOn];
 const layout={'p2-bid-terms':{x:36,y:5,width:28,height:6,fontScale:1,visible:true,opacity:90}};
 const first=await put({layoutThemeId:id,layoutPlacements:layout});
 assert.deepEqual(flags(first),[true,true]);assert.equal(first.rtbFinish,'champagne');assert.equal(first.page2ParentRole,'all');
 const reset=await put({rtbFinish:'unknown',page2ParentRole:'invalid'});
 assert.equal(reset.rtbFinish,'champagne');assert.equal(reset.page2ParentRole,'all');
 await put({rtbFinish:'mono',page2ParentRole:'sire',page2ParentsOn:true});
 for(let i=0;i<2;i++)assert.deepEqual(flags(await put({page2BidTermsOn:false})),[false,true]);
 await Promise.all([put({page2BuyerAmountOn:false}),put({page2Ticker:'저장된 자막'})]);
 f.restart();
 const saved=await read();
 assert.deepEqual(flags(saved),[false,false]);assert.equal(saved.page2Ticker,'저장된 자막');
 assert.equal(saved.rtbFinish,'mono');assert.equal(saved.page2ParentRole,'sire');
 assert.deepEqual(saved.themeLayoutPlacements[id],layout);
 assert.equal((await f.request('PUT','/broadcast-state',{page2BuyerAmountOn:true},false)).status,401);
 assert.deepEqual(flags(await put({page2BidTermsOn:true})),[true,false]);
 await f.repository.saveCatalog([...(await f.repository.getCatalog()).channels,{id:'other',name:'Other',status:'active',dataAdapter:'platform'}]);
 const other=await f.call(f.client(),'GET','/api/platform/channels/other/broadcast?page=2');
 assert.notEqual(other.json().state?.page2BuyerAmountOn,false);
 assert.deepEqual(flags(await put({page2BuyerAmountOn:true})),[true,true]);
 assert.equal(f.sms.length,0);
});

test('RTB P2 terms and bids can move and hide independently after restart',async t=>{
 const f=await fixture(t),id='material-rtb-signal';
 const boxes={'p2-bid-terms':{x:36,y:84,width:28,height:6.5,fontScale:1,visible:true,opacity:100,backgroundOpacity:55},'p2-bidders':{x:3,y:12,width:21.5,height:17,visible:false,fontScale:1,opacity:100,autoWidth:false}};
 const put=()=>f.request('PUT','/broadcast-state',{layoutThemeId:id,layoutPlacements:boxes});
 assert.equal((await put()).status,200);
 assert.equal((await put()).status,200);
 f.restart();
 const result=(await f.request('GET','/broadcast?page=2',null,false)).json().state.themeLayoutPlacements[id];
 assert.deepEqual(result,boxes);
});
test('RTB P2 buyer totals keep their position, visibility and background opacity across saves and restart',async t=>{
 const f=await fixture(t),id='material-rtb-signal';
 const slot='p2-buyer-amount',geometry={x:3,y:69,width:24,height:19,fontScale:1.1,opacity:100,backgroundOpacity:76,visible:false};
 const save=visible=>f.request('PUT','/broadcast-state',{layoutThemeId:id,layoutPlacements:{[slot]:{...geometry,visible}}});
 const read=async()=> (await f.request('GET','/broadcast?page=2',null,false)).json().state.themeLayoutPlacements[id];
 for(let i=0;i<2;i++)assert.equal((await save(false)).status,200);
 await f.request('PUT','/broadcast-state',{layoutThemeId:'material-clab-throne',layoutPlacements:{}});
 f.restart();
 assert.deepEqual(await read(),{[slot]:geometry});
 assert.equal((await save(true)).status,200);
 assert.deepEqual(await read(),{[slot]:{...geometry,visible:true}});
});

test('generic settings and stale whole-map payloads cannot erase scoped layouts',async t=>{
 const f=await fixture(t),placements={'p2-info':box(30)};await f.request('PUT','/broadcast-state',{layoutThemeId:ids[0],layoutPlacements:placements});
 const stale=await f.request('PUT','/broadcast-state',{page2NoteOn:false,themeLayoutPlacements:{[ids[0]]:{},[ids[1]]:placements}});
 assert.equal(stale.status,200,stale.body);assert.deepEqual(stale.json().state.themeLayoutPlacements,{[ids[0]]:placements});assert.equal(stale.json().state.page2NoteOn,false);
 const reset=await f.request('PUT','/broadcast-state',{layoutThemeId:ids[0],layoutPlacements:{}});assert.equal(reset.status,200);assert.deepEqual(reset.json().state.themeLayoutPlacements[ids[0]],{});
});

test('background-only opacity persists across restart independently from image opacity',async t=>{
 const f=await fixture(t),id='material-oled-live';
 const placements={'p2-info':{...box(),backgroundOpacity:35},'p2-parents':{...box(),backgroundOpacity:0},'p2-photo':box()};
 const response=await f.request('PUT','/broadcast-state',{layoutThemeId:id,layoutPlacements:placements});
 assert.equal(response.status,200,response.body);f.restart();
 const state=(await f.request('GET','/broadcast?page=2',null,false)).json().state;
 assert.equal(state.themeLayoutPlacements[id]['p2-info'].backgroundOpacity,35);
 assert.equal(state.themeLayoutPlacements[id]['p2-info'].opacity,82);
 assert.equal(state.themeLayoutPlacements[id]['p2-parents'].backgroundOpacity,0);
 assert.equal(state.themeLayoutPlacements[id]['p2-photo'].backgroundOpacity,undefined);
 const clamped=await f.request('PUT','/broadcast-state',{layoutThemeId:id,layoutPlacements:{'p2-info':{...box(),backgroundOpacity:-10},'p2-bidders':{...box(),backgroundOpacity:999}}});
 assert.equal(clamped.json().state.themeLayoutPlacements[id]['p2-info'].backgroundOpacity,0);
 assert.equal(clamped.json().state.themeLayoutPlacements[id]['p2-bidders'].backgroundOpacity,100);
 assert.equal(f.sms.length,0);
});

test('scoped layout save rejects invalid IDs and requires administrator without changing state',async t=>{
 const f=await fixture(t);await f.request('PUT','/broadcast-state',{hostName1:'보존'});const before=await f.repository.getRecord('national-cre','broadcast','state');
 for(const id of ['national-stage','base','material-private-saleroom','__proto__',null,'']){const r=await f.request('PUT','/broadcast-state',{layoutThemeId:id,layoutPlacements:{'p2-info':box()}});assert.equal(r.status,400,r.body);}
 for(const value of [undefined,null,[],'wrong']){const r=await f.request('PUT','/broadcast-state',{layoutThemeId:ids[0],layoutPlacements:value});assert.equal(r.status,400,r.body);}
 assert.equal((await f.request('PUT','/broadcast-state',{layoutThemeId:ids[0],layoutPlacements:{}},false)).status,401);
 assert.deepEqual(await f.repository.getRecord('national-cre','broadcast','state'),before);
});

test('public themed layout maps only contain supported numeric geometry and whitelisted slots',async t=>{
 const f=await fixture(t),r=await f.request('PUT','/broadcast-state',{layoutThemeId:ids[0],layoutPlacements:{'p2-info':{...box(),x:1000,y:-30,width:1,height:200,fontScale:10,opacity:300,rightEdge:500,phone:'private'},'p2-photo':{...box(),autoWidth:true,rightEdge:99},unknown:{phone:'private'}}});
 assert.equal(r.status,200,r.body);const map=r.json().state.themeLayoutPlacements[ids[0]];
 assert.deepEqual(map['p2-info'],{x:96,y:0,width:4,height:100,fontScale:2.5,opacity:100,visible:true,autoWidth:false,rightEdge:120});assert.equal(map.unknown,undefined);assert.equal(map['p2-photo'].autoWidth,undefined);assert.equal(map['p2-photo'].rightEdge,undefined);
 const stored=await f.repository.getRecord('national-cre','broadcast','state');await f.repository.upsertRecord('national-cre','broadcast',{...stored,themeLayoutPlacements:{...stored.themeLayoutPlacements,garbage:{secret:'must not publish'},[ids[1]]:{'p1-host-1':{...box(),bank:'not public'}}}});
 const read=(await f.request('GET','/broadcast?page=1',null,false)).json();assert.equal(read.state.themeLayoutPlacements.garbage,undefined);assert.equal(read.state.themeLayoutPlacements[ids[1]]['p1-host-1'].bank,undefined);assert.doesNotMatch(JSON.stringify(read.state.themeLayoutPlacements),/private|must not publish|not public/);
});
