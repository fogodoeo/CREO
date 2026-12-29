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
test('P2 permit graphic follows only the live national seller, its directory membership and current publication',async t=>{
 const f=await setup(t), repo=f.repository, root='national-cre',round='national-cre-20261223',date='2026-12-23';
 const {normalizeChannel}=require('../platform-core');
 const directory=require('../vendor-directory').createVendorDirectory(repo);
 const other=await f.launch();
 const catalog=await repo.getCatalog();
 await repo.saveCatalog([...catalog.channels,normalizeChannel({id:round,name:'가상 대자랑',status:'active',
  dataAdapter:'platform',broadcastTheme:'material-grand-palace',nationalRound:{parentId:root,date}})]);
 const profile=await directory.profileFor(root,f.companyId);
 const {vendorId}=await directory.attach(profile.id,round);
 assert.notEqual(vendorId,f.companyId);
 const id='example-live';
 const live=(channel,vendor,patch={})=>repo.upsertRecord(channel,'item',{
  id,name:'A01',status:'live',vendorId:vendor,attributes:{broadcastDate:date},...patch});
 const state=(channel,patch={})=>repo.upsertRecord(channel,'broadcast',{
  id:'state',mode:'live',activeItemId:id,page2TickerOn:true,...patch});
 const path=(channel,vendor)=>'/api/platform/channels/'+channel+'/broadcast-permit?'+new URLSearchParams({itemId:id,vendorId:vendor});
 const read=(url=path(round,vendorId))=>f.get(url);
 const skip=async url=>{
  const r=await read(url);
  assert.equal(r.status,204,r.body.slice(0,120));
  assert.equal(r.body,'');
  assert.match(r.headers['Cache-Control'],/no-store/);
 };
 for(const [channel,vendor] of [[round,vendorId],[root,f.companyId],[f.event,other.vendorId]]){
  await live(channel,vendor);await state(channel);
 }
 await skip();
 const before=ok(await f.post({action:'read'}));
 const registration=ok(await f.post(payload(before,'held',seller)));
 const expected=await art.ticker(seller);
 for(const url of [path(round,vendorId),path(root,f.companyId)]){
  const r=await read(url);
  assert.equal(r.status,200,r.body.slice(0,120));
  assert.equal(r.headers['Content-Type'],'image/png');
  assert.match(r.headers['Cache-Control'],/no-store/);
  assert.match(r.headers['X-Robots-Tag'],/noindex/);
  assert.equal(r.headers['Content-Length'],expected.length);
  assert.ok(r.body===String(expected));
 }
 const ordinary=await f.get('/api/platform/channels/'+round+'/broadcast?page=2');
 assert.equal(ordinary.status,200);
 assert.doesNotMatch(ordinary.body,/제2026-001호|0530000000|샘플길/);
 await skip(path(f.event,other.vendorId));
 await skip(path(round,f.companyId));
 await skip(path(round,vendorId).replace(id,'stale'));
 await skip(path(round,vendorId)+'&page=1');
 await skip(path(round,vendorId)+'&vendorId='+vendorId);
 for(const patch of [{mode:'sold'},{mode:'standby'},{activeItemId:'other'},{page2TickerOn:false},{quizOn:true},
  {themeLayoutPlacements:{'material-grand-palace':{'p2-ticker':{visible:false}}}}]){
  await state(round,patch);await skip();
 }
 await state(round);
 for(const patch of [{status:'waiting'},{participationHold:true},{auctionArchiveId:'old'},
  {attributes:{broadcastDate:'2026-12-10'}},{attributes:{checklist:'sale_mode:quiz'}}]){
  await live(round,vendorId,patch);await skip();
 }
 const local=await repo.getRecord(round,'vendor',vendorId);
 await repo.upsertRecord(round,'vendor',{...local,id:'lookalike',directoryId:profile.id});
 await live(round,'lookalike');
 await skip(path(round,'lookalike'));await skip();
 await live(round,vendorId);
 await repo.upsertRecord(round,'vendor',{...local,active:false});await skip();
 await repo.upsertRecord(round,'vendor',local);
 assert.equal((await read()).status,200);
 ok(await f.post(payload(registration,'none',unlicensed)));
 await skip();await skip(path(root,f.companyId));
});
test('a panel-only seller can display a live permit only while explicitly assigned for this round',async t=>{
 const {f,id,date,child,assignment,prepare,op,admin}=await require('./fixtures/grand-panel.cjs')(t);
 const sellerClient=await f.login('01000000001');
 ok(await f.post(sellerClient,'claim',{id}));
 const prefs=body=>f.post(sellerClient,'transfer-profile',{...body,companyId:id});
 const before=ok(await prefs({action:'read'}));
 ok(await prefs(payload(before,'held',seller)));
 ok(await assignment(1));ok(await prepare());
 const repo=f.repository;
 ok(await f.call(op,'POST','/api/platform/national-rounds',{action:'activate',date,expectedActiveChannelId:await repo.getActiveChannel()},admin));
 await repo.upsertRecord(child,'item',{id:'panel-live',name:'E01',status:'live',vendorId:id,attributes:{broadcastDate:date}});
 await repo.upsertRecord(child,'broadcast',{id:'state',activeItemId:'panel-live',mode:'live',page2TickerOn:true});
 const read=()=>f.call(f.client(),'GET','/api/platform/channels/'+child+'/broadcast-permit?itemId=panel-live&vendorId='+id);
 assert.equal((await read()).status,200);
 ok(await assignment(0));
 assert.equal((await read()).status,204);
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

test('a permit seeds editable seller details, while only the license is eligible for public artwork',async t=>{
 const f=await setup(t);
 const link=await f.launch(),sale=await f.sell(link);
 const sellerView=async()=>ok(await f.request('POST','/buyer-shipping/transfer-register',{code:sale.buyerCode,action:'read'})).rows[0].vendor;
 const contact=async()=>ok(await f.post({action:'contact'}));
 assert.deepEqual(await contact(),{businessComplete:false,permitStatus:'',phone:''});
 const initial=ok(await f.post());
 const first={...payload(initial,'held',{}),permitProfile:seller};
 const active=ok(await f.post(first));
 assert.deepEqual(active.profile,seller);
 assert.deepEqual(active.permitProfile,seller);
 assert.deepEqual(await sellerView(),seller);
 assert.deepEqual(await contact(),{businessComplete:true,permitStatus:'held',phone:seller.phone});
 const originalImage=(await f.listing()).images[0].src;
 const update={...payload(active,'held',unlicensed),permitProfile:seller};
 const [a,b]=await Promise.all([f.post(update),f.post(update)]);
 assert.deepEqual([ok(a).duplicate,ok(b).duplicate].sort(),[false,true]);
 assert.equal((await f.post({...update,permitProfile:{...seller,phone:'01000000088'}})).status,409);
 f.restart();
 const changed=ok(await f.post());
 const reporting={...unlicensed,permitNumber:seller.permitNumber};
 assert.deepEqual(changed.profile,reporting);
 assert.deepEqual(changed.permitProfile,seller);
 assert.deepEqual(await sellerView(),reporting);
 assert.deepEqual(await contact(),{businessComplete:true,permitStatus:'held',phone:unlicensed.phone});
 assert.equal((await f.listing()).images[0].src,originalImage);
 assert.equal((await f.get(originalImage)).status,200);
 assert.equal((await f.post(payload(changed,'held',reporting))).status,409);
 assert.equal((await f.post({...payload(changed,'held',{permitNumber:'제001호'}),permitProfile:seller})).status,422);
 assert.equal((await f.post({...payload(changed,'held',unlicensed),permitProfile:{permitNumber:seller.permitNumber}})).status,422);
 assert.equal((await f.post({...payload(changed,'none',unlicensed),permitProfile:seller})).status,422);
 const restored=ok(await f.post({...payload(changed,'held',{}),permitProfile:seller}));
 assert.deepEqual(restored.profile,seller);
 const cleared=ok(await f.post(payload(restored,'none',unlicensed)));
 assert.equal(cleared.permitProfile,undefined);
 assert.equal(cleared.businessComplete,true);
 assert.deepEqual(await sellerView(),unlicensed);
 assert.equal((await f.listing()).permitCount,0);
});

test('only an explicit, current owner choice changes the inquiry phone and registration in one save',async t=>{
 const f=await setup(t),before=await f.profile();
 const read=async()=>ok(await f.post({action:'read'}));
 const start=await read();
 assert.ok(start.inquirySettings.directoryRevision>0);
 const inquiryChoice=(state,mode)=>({directoryRevision:state.inquirySettings.directoryRevision,mode});
 const save=(state,mode)=>({...payload(state,'held',{phone:unlicensed.phone}),permitProfile:seller,
    inquiryChoice:inquiryChoice(state,mode)});
 assert.equal((await f.post(save(start,'invalid'))).status,422);
 const stale=save(start,'report');stale.inquiryChoice.directoryRevision++;
 assert.equal((await f.post(stale)).status,409);
 assert.deepEqual(await f.summary(),{businessComplete:false,permitStatus:''});
 assert.equal((await f.profile()).inquiryPhone,before.inquiryPhone);
 const command=save(start,'report');
 const pair=await Promise.all([f.post(command),f.post(command)]);
 assert.deepEqual(pair.map(r=>ok(r).duplicate).sort(),[false,true]);
 let state=await read();
 assert.equal(state.inquirySettings.inquiryPhone,unlicensed.phone);
 assert.equal(state.inquirySettings.inquiryPhoneMode,'separate');
 assert.deepEqual(state.permitProfile,seller);
 assert.equal((await f.profile()).phone,before.phone);
 assert.equal((await f.profile()).inquiryPhone,unlicensed.phone);
 assert.equal((await f.post({...command,inquiryChoice:inquiryChoice(start,'private')})).status,409);
 f.restart();
 const auto=ok(await f.post({...payload(state,'held',{}),permitProfile:seller}));
 assert.equal(auto.profile.phone,seller.phone);
 assert.equal((await f.profile()).inquiryPhone,unlicensed.phone);
 const hide=ok(await f.post(save(auto,'private')));
 assert.equal(hide.inquirySettings.inquiryPhone,'');
 assert.equal((await f.profile()).inquiryPhone,'');
 const shared=ok(await f.post({...payload(hide,'none',unlicensed),inquiryChoice:inquiryChoice(hide,'shared')}));
 assert.equal(shared.inquirySettings.inquiryPhoneMode,'shared');
 assert.equal((await f.profile()).inquiryPhone,before.phone);
 assert.equal((await f.profile()).phone,before.phone);
 assert.equal(shared.profile.phone,unlicensed.phone);
 assert.deepEqual(await f.summary(),{businessComplete:true,permitStatus:'none'});
 const invalid=save(shared,'custom');
 for(const phone of ['',1234,'0','0101234','02-1234-0','invalid']){
  assert.equal((await f.post({...invalid,inquiryChoice:{...invalid.inquiryChoice,phone}})).status,422);
 }
 assert.equal((await f.post({...payload(shared,'none',unlicensed),inquiryChoice:inquiryChoice(shared,'permit')})).status,422);
 const permitRequest=save(shared,'permit');
 permitRequest.inquiryChoice.phone='01000000888';
 const permitted=ok(await f.post(permitRequest));
 assert.equal(permitted.inquirySettings.inquiryPhone,seller.phone);
 assert.equal(permitted.profile.phone,unlicensed.phone);
 const separate=save(permitted,'custom');
 separate.inquiryChoice.phone='010-0000-0056';
 const customized=ok(await f.post(separate));
 assert.equal(customized.inquirySettings.inquiryPhone,'01000000056');
 assert.equal(customized.profile.phone,unlicensed.phone);
 assert.equal(customized.permitProfile.phone,seller.phone);
 assert.equal((await f.profile()).phone,before.phone);
 separate.inquiryChoice.phone='01000000057';
 assert.equal((await f.post(separate)).status,409);
 assert.equal((await f.profile()).inquiryPhone,'01000000056');
});
