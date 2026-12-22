'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {registeredFixture,ok}=require('../tools/transfer-cycle-fixture.cjs');
const art=require('../promo-permits');
const seller={name:'가상 업체',phone:'0530000000',address:'가상시 샘플길 10',permitNumber:'제2026-001호'};
const unlicensed={name:'비공개 양도인',phone:'01000000006',address:'예시시 비공개길 4'};
const payload=(s,status,preferences)=>({action:'register',requestId:randomUUID(),permitStatus:status,preferences,
    expectedRevision:s.revision,registrationVersion:s.registrationVersion,provisionNotice:s.provisionNotice});
async function setup(t){
 const f=await registeredFixture();t.after(f.close);
 await f.settings();
 const post=body=>f.post(f.owner,'transfer-profile',{...body,companyId:f.companyId});
 const get=path=>f.call(f.client(),'GET',path);
 const summary=async()=>ok(await post({action:'status'}));
 const listing=async(region='')=>{
  const lib=ok(await get('/api/platform/promo-library'));
  return ok(await get('/api/platform/promo-library/partners?mode=permits&catalogVersion='+lib.partners.version+region));
 };
 return {...f,get,post,summary,listing};
}
test('unanswered, unlicensed and licensed registrations remain distinct and change the actual public image, not login details',async t=>{
 const f=await setup(t);
 assert.deepEqual(await f.summary(),{businessComplete:false,permitStatus:''});
 const before=ok(await f.post({action:'read'}));
 for(const [choice,fields] of [['',seller],['unknown',seller],['held',unlicensed],['held',{...seller,permitNumber:'없음'}],
   ['held',{...seller,permitNumber:'00000'}],['none',seller]]){
   assert.equal((await f.post(payload(before,choice,fields))).status,422);
 }
 const saved=ok(await f.post(payload(before,'none',unlicensed)));
 assert.deepEqual(await f.summary(),{businessComplete:true,permitStatus:'none'});
 assert.deepEqual(saved.profile,unlicensed);
 assert.equal((await f.listing()).images.length,0);
 const enable=payload(saved,'held',seller);
 const results=await Promise.all([f.post(enable),f.post(enable)]);
 assert.deepEqual(results.map(r=>ok(r).duplicate).sort(),[false,true]);
 const registered=ok(results[0]);
 assert.deepEqual(registered.profile,seller);
 assert.deepEqual(await f.summary(),{businessComplete:true,permitStatus:'held'});
 assert.equal((await f.post({...enable,permitStatus:'none',preferences:unlicensed})).status,409);
 assert.equal((await f.post(payload(before,'none',unlicensed))).status,409);
 assert.notEqual((await f.profile()).phone,seller.phone);
 f.restart();
 assert.deepEqual(await f.summary(),{businessComplete:true,permitStatus:'held'});
 const list=await f.listing();
 assert.equal(list.permitCount,1);
 assert.doesNotMatch(JSON.stringify(list),/가상 업체|비공개|샘플길|0530000000|제2026-001호/);
 assert.equal((await f.listing('&region=0')).permitCount,0);
 assert.equal((await f.listing('&region=3')).permitCount,1);
 const src=list.images[0].src,response=await f.get(src);
 assert.equal(response.status,200);
 assert.equal(response.headers['Content-Type'],'image/png');
 assert.match(response.headers['Cache-Control'],/no-store/);
 assert.ok(response.headers['Content-Length']>4000);
 assert.equal((await f.get(src+'?region=0')).status,404);
 ok(await f.post(payload(registered,'none',unlicensed)));
 assert.equal((await f.get(src)).status,404);
 assert.equal((await f.listing()).permitCount,0);
});
test('unlicensed seller fields are available only for transfers. C-LAB permissions never become national promotions',async t=>{
 const f=await setup(t);
 const link=await f.launch(),sale=await f.sell(link);
 const saved=ok(await f.post(payload(ok(await f.post()),'none',unlicensed)));
 const read=async()=>ok(await f.request('POST','/buyer-shipping/transfer-register',{code:sale.buyerCode,action:'read'}));
 assert.deepEqual((await read()).rows[0].vendor,unlicensed);
 assert.equal((await f.listing()).permitCount,0);
 const active=ok(await f.post(payload(saved,'held',seller)));
 assert.deepEqual((await read()).rows[0].vendor,seller);
 const image=(await f.listing()).images[0];
 ok(await f.post({action:'forget',confirmForget:true,requestId:randomUUID(),expectedRevision:active.revision}));
 assert.equal((await f.get(image.src)).status,404);
 assert.equal((await read()).rows[0].vendor,null);
 assert.deepEqual(await f.summary(),{businessComplete:false,permitStatus:''});
});
test('C-LAB shared-link seller permit is visible to its own winner only, never in the national poster',async t=>{
 const f=await registeredFixture({auctionId:'clab-1217'});t.after(f.close);
 await f.settings();const link=await f.launch(),sale=await f.sell(link);
 const clab=b=>f.request('POST','/vendor-checkout/transfer-profile',{event:f.event,code:link.code,...b});
 ok(await clab(payload(ok(await clab({})),'held',seller)));
 const reg=ok(await f.request('POST','/buyer-shipping/transfer-register',{code:sale.buyerCode,action:'read'}));
 assert.deepEqual(reg.rows[0].vendor,seller);
 assert.deepEqual(await f.ownerPost('transfer-profile',{action:'status'}),{permitStatus:'',businessComplete:false});
 const catalog=ok(await f.request('GET','/promo-library'));
 const cards=ok(await f.request('GET','/promo-library/partners?mode=permits&catalogVersion='+catalog.partners.version));
 assert.equal(cards.images.length,0);
});
test('permit sheets retain Korean, long fields and leading zeros without clipping or fabricating missing data',async()=>{
 const records=Array.from({length:37},(_,i)=>({...seller,name:'상호'.repeat(15),address:'서울시 '.repeat(25).trim(),
   permitNumber:'제'+String(i).padStart(58,'0')+'호'}));
 const pages=art.pages(records);
 assert.equal(pages.flat().length,37);
 assert.equal(pages[0][0].permit.join(''),records[0].permitNumber);
 for(const page of pages)assert.ok(page.reduce((x,r)=>x+r.height,0)<=1070);
 const info=await require('sharp')(await art.render(pages[0],1,pages.length)).metadata();
 assert.equal(info.width,1080);assert.ok(info.height<=1350);
});
test('regional and grand campaign include only current sellers and keep permits out of logo storage and totals',async()=>{
 const Grand=require('../promo-grand-poster'),logoUrl='/api/broadcast-assets/vendor-logos/dummy.png';
 const rows=new Map(),vendors=[
  {id:'seoul',name:'예시 서울',broadcastRegion:'서울·인천',logoUrl},
  {id:'daegu',name:'예시 대구',broadcastRegion:'대구·경북',logoUrl},
  {id:'closed',name:'예시 불참',active:false,logoUrl}
 ];
 let enabled=true;
 const partners=require('../promo-partners').createPromoPartners({
  vendorsFor:async()=>vendors,
  permitsFor:async ids=>{
   assert.ok(!ids.includes('closed'));
   return enabled?ids.filter(id=>['seoul','daegu'].includes(id)).map(id=>({...seller,name:id})):[];},
  repository:{getRecord:async(c,t,id)=>rows.get(id),upsertRecord:async(c,t,v)=>rows.set(v.id,v)},
  storage:{put:async(c,file)=>({url:'/logos/'+file})},renderGrand:async()=>Buffer.from('grand'),render:async()=>Buffer.from('logos')
 });
 const catalogVersion=(await partners.view()).version;
 const regional=await partners.image({mode:'regions',regions:[3],catalogVersion});
 assert.equal(regional.permitCount,1);
 assert.equal(regional.images.at(-1).kind,'business-permits');
 assert.equal(regional.images.at(-1).count,0);
 const grand=await partners.image({mode:Grand.MODE,regions:[],catalogVersion});
 assert.equal(grand.permitCount,2);
 assert.deepEqual(grand.images[0],Grand.cover);
 assert.equal(grand.images.at(-2).kind,'business-permits');
 assert.deepEqual(grand.images.at(-1),Grand.closing);
 assert.ok(!JSON.stringify([grand,...rows.values()]).includes(seller.permitNumber));
 const n=rows.size;
 enabled=false;
 const changed=await partners.image({mode:Grand.MODE,catalogVersion});
 assert.equal(changed.images.length,grand.images.length-1);
 assert.equal(changed.count,grand.count);
 assert.equal(rows.size,n);
});
