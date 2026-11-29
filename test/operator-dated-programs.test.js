'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const Rounds=require('../operation-rounds'),Home=require('../public/operator-home-model'),Shell=require('../public/operator-shell-model');
const {listOperatorVendors}=require('../operator-vendors');
const source=file=>fs.readFileSync(require.resolve('../public/'+file),'utf8');
const tick=()=>new Promise(setImmediate);
function fixture(){
 const channels=[
  ['jjunine','쭌이네 11월 방송','2026-11-03','active'],
  ['jjunine-20261201','12/1 쭌이네','2026-12-01','active'],
  ['rtb','이전 RTB','2026-11-01','archived'],
  ['rtb-20261215','12/15 RTB 특집','2026-12-15','active']
 ].map(([id,name,date,status])=>({id,name,status,dataAdapter:'platform',shippingDefaults:{enabledCarriers:['dodosi'],deliverySchedule:{auctionDate:date}}}));
 const items={jjunine:[{id:'sold',vendorId:'v',status:'sold',attributes:{broadcastDate:'2026-11-03'}},{id:'older',vendorId:'v',status:'sold',auctionArchiveId:'old',attributes:{broadcastDate:'2026-10-20'}}]};
 const repository={getCatalog:async()=>({version:5,channels}),getActiveChannel:async()=>'jjunine',listRecords:async(id,type)=>type==='item'?items[id]||[]:id==='jjunine'?[{id:'old',title:'10/20 쭌이네',closedAt:'2026-10-21'}]:[]};
 return{channels,items,repository,read:()=>Rounds.list(repository,Date.parse('2026-11-30T03:00:00Z'))};
}
function page(file){const {document,window}=parseHTML(source(file));for(const s of document.querySelectorAll('select'))Object.defineProperty(s,'value',{value:'',writable:true});return{document,window,$:id=>document.getElementById(id)};}

test('dated programs share their picker family while current and archived round records remain separate',async()=>{
 const f=fixture(),before=JSON.stringify(f.channels)+JSON.stringify(f.items),data=await f.read();
 assert.deepEqual(data.rounds.map(r=>[r.channelId,r.archiveId||'',r.familyId,r.itemCount]),[
  ['rtb-20261215','','rtb',0],['jjunine-20261201','','jjunine',0],['jjunine','','jjunine',1],['rtb','','rtb',0],['jjunine','old','jjunine',1]
 ]);
 assert.deepEqual(Home.agenda(data.rounds).map(r=>r.channelId),['jjunine-20261201','rtb-20261215']);
 for(const channels of [f.channels,[...f.channels].reverse()])assert.deepEqual(Home.families({channels}).sort((a,b)=>a.id.localeCompare(b.id)),[{id:'jjunine',name:'쭌이네'},{id:'rtb',name:'RTB'}]);
 for(const c of f.channels)assert.equal(Home.family(c),Rounds.family(c));
 for(const id of ['jjunine-other','rtb-special','jjunine-20261201-backup','rtb-202612']){assert.equal(Rounds.family({id}),id);assert.equal(Home.family({id}),id);}
 const history=Home.selection(data,data.rounds,data.activeChannelId,'?channel=jjunine&archive=old');
 const historical=new URL(Home.links(history).organizer,'https://example.test');assert.equal(historical.searchParams.get('channel'),'jjunine');assert.equal(historical.searchParams.get('archive'),'old');
 for(const id of ['jjunine-20261201','rtb-20261215']){
  const state=Home.selection(data,data.rounds,data.activeChannelId,'?channel='+id);
  assert.equal(new URL(Home.links(state).organizer,'https://example.test').searchParams.get('channel'),id);
  assert.equal(new URL(Shell.frame(state,'vendors'),'https://example.test').searchParams.get('program'),Home.family(state.channel));
 }
 assert.equal(JSON.stringify(f.channels)+JSON.stringify(f.items),before);
});

test('home program selector shows one label and exact old/new round options without activating a channel',async()=>{
 const data=await fixture().read(),p=page('index.html'),calls=[],moves=[];
 vm.runInNewContext(source('operator-home.js'),{document:p.document,window:p.window,location:{search:'?channel=jjunine-20261201'},history:{replaceState:(a,b,url)=>moves.push(url),pushState:(a,b,url)=>moves.push(url)},URLSearchParams,CreoOperatorHome:Home,CreoPlatform:{escapeHtml:String,verifyAdmin:async()=>true,api:async(path,options)=>{calls.push([path,options]);return data;}}});
 p.document.dispatchEvent(new p.window.Event('DOMContentLoaded'));await tick();
 assert.deepEqual([...p.$('quick-channel').querySelectorAll('option')].map(o=>[o.value,o.textContent]),[['jjunine','쭌이네'],['rtb','RTB']]);
 assert.equal(p.$('quick-channel').value,'jjunine');assert.equal(p.$('quick-round').value,'jjunine-20261201');
 assert.deepEqual([...p.$('quick-round').querySelectorAll('option')].map(o=>o.value),['jjunine-20261201','jjunine','jjunine@old']);
 p.$('quick-round').value='jjunine@old';p.$('quick-round').dispatchEvent(new p.window.Event('change'));
 assert.equal(moves.at(-1),'/main?channel=jjunine&archive=old');assert.match(p.$('quick-organizer').href,/channel=jjunine&archive=old/);
 p.$('quick-channel').value='rtb';p.$('quick-channel').dispatchEvent(new p.window.Event('change'));
 assert.equal(moves.at(-1),'/main?channel=rtb-20261215');assert.equal(p.$('quick-round').value,'rtb-20261215');
 assert.equal(data.activeChannelId,'jjunine');assert.deepEqual(calls,[['operation-rounds',undefined]]);
});

test('directory merges only recorded memberships across dated programs and displays their stable program names',async()=>{
 const f=fixture(),data=await listOperatorVendors(f.channels,{list:async channelId=>[{id:'v',name:channelId.startsWith('jjunine')?'쭌이네 업체':'RTB 업체',directoryId:channelId.startsWith('jjunine')?'jj-company':'rtb-company'}]},f.repository);
 assert.equal(data.vendors.length,2);
 const jj=data.vendors.find(v=>v.id==='jj-company');assert.deepEqual(jj.members.map(m=>m.familyId),['jjunine','jjunine']);
 assert.deepEqual(jj.broadcasts.map(b=>[b.date,b.itemCount]),[['2026-10-20',1],['2026-11-03',1],['2026-12-01',0]]);
 const p=page('operator-vendors.html');
 vm.runInNewContext(source('operator-vendors.js'),{document:p.document,URLSearchParams,location:{search:'?program=jjunine'},CreoPlatform:{escapeHtml:String,api:async()=>data}});
 p.document.dispatchEvent(new p.window.Event('DOMContentLoaded'));await tick();
 assert.equal(p.$('heading').textContent,'쭌이네 전체 업체');assert.equal(p.$('status').textContent,'1개 업체');
 assert.deepEqual([...p.$('family').querySelectorAll('option')].map(o=>o.textContent),['전체 프로그램','RTB','쭌이네']);
 p.$('date').value='2026-12-01';p.$('date').dispatchEvent(new p.window.Event('change'));
 assert.match(p.$('rows').querySelector('.vendor-broadcasts a').href,/channel=jjunine-20261201&view=members&vendor=v/);
 p.$('family').value='rtb';p.$('family').dispatchEvent(new p.window.Event('change'));
 assert.equal(p.$('heading').textContent,'RTB 전체 업체');assert.equal(p.$('status').textContent,'1개 업체');
});
