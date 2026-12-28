'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {fixture,item,day}=require('../tools/national-settlement-fixture.cjs');
const {compactText}=require('../checkout-talk');
const base=Date.parse(day+'T00:00:00+09:00'),DAY=86400000;
const ok=r=>{assert.equal(r.status,200,r.body.slice(0,260));return r.json()};
const message='수령 예정일을 확인하고 싶어요';
const post=(id,text=message)=>({action:'send',requestId:randomUUID(),id,text});
async function setup(t){
 let clock=base+21*3600000;
 const f=await fixture({apiOptions:{talkNow:()=>clock}});t.after(f.close);
 const seller=ok(await f.request('POST','/channels/national-cre/vendor-checkout-link',{vendorId:'v1'}));
 const call=(side,code)=>body=>f.request('POST','/'+side+'/talk',{code,event:'national-cre',round:'date:'+day,...body},false);
 const b=call('buyer-shipping',f.code),v=call('vendor-checkout',seller.code);
 const buyer=ok(await b({action:'list'})),vendor=ok(await v({action:'list'}));
 assert.equal(buyer.rooms.length,2);assert.equal(vendor.rooms.length,1);
 const id=vendor.rooms[0].id,other=buyer.rooms.find(room=>room.id!==id);
 assert.deepEqual(buyer.rooms.find(room=>room.id===id).items.slice().sort(),['a01','a02']);
 return {b,v,f,id,other:other.id,set:value=>clock=value,tick:n=>clock+=n};
}
test('checkout conversation only admits a current sold pair with matching scope',async t=>{
 const {b,v,id,other,f}=await setup(t);
 for(const args of [{id:other},{id,event:'other'},{id,round:'date:2026-10-13'},{id,code:'bad-credential'}])
   { const denied=await v({action:'read',...args});assert.ok([401,403,404,409,422].includes(denied.status),denied.status+' '+Object.keys(args).join(',')+' '+denied.body.slice(0,125)) }
 const sale=post(id);ok(await b(sale));
 assert.equal(ok(await v({action:'list'})).rooms[0].unread,1);
 assert.equal(ok(await b({action:'read',id:other})).messages.length,0);
 await f.repository.upsertRecord('national-cre','item',item('a01','v1',{winnerPhone:'01000000007'}));
 await f.repository.upsertRecord('national-cre','item',item('a02','v1',{winnerPhone:'01000000007'}));
 assert.notEqual((await b({action:'read',id})).status,200);
 assert.notEqual((await v({action:'read',id})).status,200);
});
test('chat validates 10–500 characters, limits each side independently and repeats a request once',async t=>{
 const {b,v,id,tick}=await setup(t);
 for(const text of ['123456789  ','        ','가나다\u200d라\u0000','가'.repeat(501)])assert.throws(()=>compactText(text));
 assert.equal((await b(post(id,'문자 9글자'))).status,422);
 const send=post(id);
 const [x,y]=await Promise.all([b(send),b(send)]);
 assert.deepEqual([ok(x).messages.length,ok(y).messages.length],[1,1]);
 assert.equal((await b({...send,text:'내용을 변경해서 다시 보내는 문장'})).status,409);
 assert.equal((await b(post(id))).status,429);
 assert.equal(ok(await v(post(id))).messages[0].mine,false);
 const read=()=>v({action:'read',id});
 assert.equal(ok(await read()).room.unread,1);
 assert.equal((await v({action:'seen',id,through:3})).status,409);
 assert.equal(ok(await v({action:'seen',id,through:1})).room.unread,0);
 assert.equal(ok(await b({action:'read',id})).room.readUntil,1);
 assert.equal(ok(await v({action:'seen',id,through:0})).room.unread,0);
 tick(59999);assert.equal((await b(post(id))).status,429);
 tick(1);const race=await Promise.all([b(post(id)),b(post(id))]);
 assert.deepEqual(race.map(r=>r.status).sort(),[200,429]);
 assert.equal(ok(await read()).room.count,3);
});
test('chat keeps attachments separate, closes at 7 days, expires and purges at 30 days',async t=>{
 const {b,v,f,id,other,set}=await setup(t);
 assert.equal((await b({...post(id),photo:'data:image/png;base64,AAAA'})).status,422);
 const img=await require('sharp')({create:{width:1600,height:380,channels:3,background:'#fcf5cd'}}).png().toBuffer();
 const sent=ok(await b({...post(id),photo:'data:image/png;base64,'+img.toString('base64')}));
 assert.equal(sent.messages[0].photo,true);
 assert.equal((await b({action:'photo',id:other,no:1})).status,403);
 const pic=ok(await v({action:'photo',id,no:1})).photo;
 assert.match(pic,/^data:image\/jpeg;base64,/);
 assert.ok(Buffer.from(pic.split(',')[1],'base64').length<=450*1024);
 const rows=prefix=>f.repository.scanRowsByPrefix(prefix,{limit:20}).then(x=>x.rows);
 const stored=await rows('creo_talk_');assert.equal(stored.length,2);
 for(const r of stored){assert.ok(!r.value.includes(message));assert.ok(!r.value.includes('data:image'))}
 set(base+7*DAY);
 assert.equal((await v(post(id))).status,409);
 assert.equal(ok(await b({action:'read',id})).room.open,false);
 set(base+30*DAY-1);assert.equal(ok(await v({action:'read',id})).messages.length,1);
 set(base+30*DAY);assert.equal((await b({action:'read',id})).status,403);
 await f.api.cleanupTalk();assert.equal((await rows('creo_talk_')).length,0);
});

test('one conversation counts only incoming messages and keeps a later message unread on a delayed receipt',async t=>{
 const {b,v,id,tick,other}=await setup(t);
 const list=async()=>ok(await b({action:'list'})).rooms;
 const pending=async()=> (await list()).find(room=>room.id===id).unread;
 const first=post(id,'수령 시간을 알려 주시면 준비하겠습니다');
 ok(await v(first));ok(await v(first));
 assert.equal(await pending(),1);
 ok(await b(post(id,'내일 오후에 수령하러 갈게요')));
 assert.equal(await pending(),1);
 tick(60001);ok(await v(post(id,'내일 오후에 뵙겠습니다 감사합니다')));
 assert.equal(await pending(),2);
 assert.equal((await list()).find(room=>room.id===other).unread,0);
 assert.equal(ok(await b({action:'seen',id,through:1})).room.unread,1);
 assert.equal(ok(await b({action:'seen',id,through:3})).room.unread,0);
 assert.equal(ok(await b({action:'seen',id,through:1})).room.unread,0);
 assert.equal(ok(await v({action:'list'})).rooms[0].unread,1);
});
