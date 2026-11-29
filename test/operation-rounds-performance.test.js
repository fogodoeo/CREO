'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Rounds=require('../operation-rounds');
const flush=()=>new Promise(setImmediate),now=Date.parse('2026-11-29T00:00:00Z');
function inventory(count=9){
 const channels=Array.from({length:count},(_,i)=>({id:'channel-'+i,name:'같은 이름',status:'active',shippingDefaults:{deliverySchedule:{auctionDate:'2026-11-30'}}}));
 channels.push({id:'checkout-test-hidden',name:'숨김'});
 const stored=new Map(channels.map(c=>[c.id,{item:[{id:'item-'+c.id,status:'sold',attributes:{broadcastDate:'2026-11-30'}}],archive:[]}]))
 stored.get('channel-0').item.push({id:'old',auctionArchiveId:'history',status:'sold',attributes:{broadcastDate:'2026-11-20'}});
 stored.get('channel-0').archive.push({id:'history',title:'과거 회차',closedAt:'2026-11-21'});
 const pending=[],calls=[];let active=0,peak=0,catalogCalls=0,activeCalls=0;
 const repository={getCatalog:async()=>{catalogCalls++;return {version:7,channels};},getActiveChannel:async()=>{activeCalls++;return 'channel-4';},listRecords:(id,type)=>{calls.push([id,type]);active++;peak=Math.max(peak,active);return new Promise((resolve,reject)=>pending.push({resolve:()=>{active--;resolve(structuredClone(stored.get(id)[type]));},reject:e=>{active--;reject(e);}}));}};
 return {repository,pending,calls,stored,channels,metrics:()=>({peak,catalogCalls,activeCalls})};
}
test('round inventory reads at most four channels concurrently and preserves ordering, archives and one reference time',async()=>{
 const f=inventory(),result=Rounds.list(f.repository,now);await flush();
 const waves=[];
 while(f.pending.length){const batch=f.pending.splice(0);waves.push(batch.length);batch.reverse().forEach(p=>p.resolve());await flush();}
 const data=await result;
 assert.deepEqual(waves,[8,8,2]);assert.equal(f.metrics().peak,8);assert.equal(f.calls.length,18);assert.ok(f.calls.every(([id])=>!id.startsWith('checkout-test-')));
 assert.equal(data.catalogVersion,7);assert.equal(data.activeChannelId,'channel-4');assert.equal(data.channels.length,9);
 assert.deepEqual(data.rounds.filter(r=>!r.archiveId).map(r=>r.channelId),['channel-4','channel-0','channel-1','channel-2','channel-3','channel-5','channel-6','channel-7','channel-8']);
 for(const row of data.rounds.filter(r=>!r.archiveId)){assert.equal(row.phase,'preparing');assert.equal(row.itemCount,1);assert.equal(row.soldCount,1);assert.equal(row.date,'2026-11-30');}
 assert.deepEqual(data.rounds.at(-1),{channelId:'channel-0',familyId:'channel-0',archiveId:'history',name:'과거 회차',date:'2026-11-20',status:'history',phase:'finished',active:false,itemCount:1,soldCount:1});
});
test('storage failure rejects the whole inventory and never starts another batch or returns partial totals',async()=>{
 const f=inventory(),result=Rounds.list(f.repository,now),check=assert.rejects(result,/storage offline/);await flush();
 const batch=f.pending.splice(0);batch[0].reject(Error('storage offline'));batch.slice(1).forEach(p=>p.resolve());await check;await flush();
 assert.equal(f.calls.length,8);assert.equal(f.pending.length,0);
});
test('each inventory request reads fresh records without a stale cross-request cache',async()=>{
 const f=inventory(1);async function read(){const result=Rounds.list(f.repository,now);await flush();f.pending.splice(0).forEach(p=>p.resolve());return result;}
 const first=await read();f.stored.get('channel-0').item[0].status='live';const second=await read();
 assert.equal(first.rounds[0].phase,'preparing');assert.equal(second.rounds[0].phase,'live');assert.equal(second.rounds[0].soldCount,0);assert.equal(f.calls.length,4);
 assert.deepEqual(f.metrics(),{peak:2,catalogCalls:2,activeCalls:2});
});
