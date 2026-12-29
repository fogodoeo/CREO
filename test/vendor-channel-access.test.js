'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {normalizeChannel}=require('../platform-core');
const {createVendorDirectory}=require('../vendor-directory');
const {phone,createVendorAccess}=require('../vendor-access');
const {Readable}=require('node:stream');
async function fixture(t){
 const f=await createFixture();t.after(f.close);
 const channels=[['old-round','active'],['new-round','active'],['hidden-round','draft'],['paused-round','paused']].map(([id,status])=>normalizeChannel({id,name:id,status,dataAdapter:'platform',createdAt:id==='new-round'?'2026-10-01':'2026-09-01'}));
 await f.repository.saveCatalog([...(await f.repository.getCatalog()).channels,...channels]);
 for(const c of channels)await f.repository.upsertRecord(c.id,'vendor',{id:'owner',name:'기존 업체',phone:'010-0000-0001',inquiryPhone:'01000000002',active:true,bankName:'테스트은행',bankAccount:'000000',bankHolder:'테스트',paymentMethods:['bank_transfer','card']});
 await f.repository.upsertRecord('new-round','vendor',{id:'other',name:'다른 업체',phone:'01000000003',active:true});
 await f.repository.upsertRecord('new-round','vendor',{id:'empty',name:'번호 미등록',phone:'',active:true});
 await f.repository.upsertRecord('new-round','vendor',{id:'inactive',name:'비활성 업체',phone:'01000000001',active:false});
 return f;
}
test('verified business number finds existing channels without registration, duplicate vendors or inquiry-phone access',async t=>{
 const f=await fixture(t),anon=f.client();assert.equal((await f.refresh(anon)).json().participations,undefined);
 const owner=await f.login('01000000001'),view=(await f.refresh(owner)).json();
 assert.equal(view.channelLogin,true);assert.equal(view.phoneVerificationRequired,false);
 assert.deepEqual(view.participations.map(p=>p.channelId),['new-round','old-round']);
 assert.ok(view.participations.every(p=>p.vendorId==='owner'&&!('phone' in p)&&!('bankAccount' in p)));
 await Promise.all(Array.from({length:5},()=>f.refresh(owner)));f.restart();assert.deepEqual((await f.refresh(owner)).json().participations,view.participations);
 assert.equal((await f.repository.listRecords('new-round','vendor')).length,4);
 const inquiry=await f.login('01000000002');assert.deepEqual((await f.refresh(inquiry)).json().participations,[]);
 assert.equal((await f.post(inquiry,'select',{channelId:'new-round',vendorId:'owner'})).status,403);
 assert.equal((await f.post(owner,'select',{channelId:'new-round',vendorId:'other'})).status,403);
});
test('home combines one verified listing with the same inbox and keeps the signed-out path empty',async t=>{
 const f=await fixture(t),owner=await f.login('01000000001'),anon=f.client();
 const get=(client,path)=>f.call(client,'GET','/api/platform/vendor-access/'+path);
 assert.equal((await get(anon,'session?home=1')).json().work,undefined);
 const plain=(await get(owner,'session')).json();
 const expected=(await get(owner,'work')).json();
 const home=(await get(owner,'session?home=1')).json();
 assert.equal(plain.work,undefined);assert.deepEqual(home.participations,plain.participations);
 assert.deepEqual(home.work.rows,expected.rows);assert.ok(home.work.rows.length>=2);
});
test('profile reads skip the auction ledger and unrelated events but recheck the current phone grant each time',async t=>{
 const f=await fixture(t),owner=await f.login('01000000001');
 const calls=[],list=f.repository.listRecords.bind(f.repository);
 f.repository.listRecords=(id,kind)=>{calls.push([id,kind]);return list(id,kind)};
 const token=(await f.post(owner,'select',{channelId:'new-round',vendorId:'owner'})).json().token;
 const url='/api/platform/vendor-checkout?event=new-round&token='+token,profile=url+'&panel=profile';
 const response=await f.call(owner,'GET',profile);
 assert.equal(response.status,200);assert.deepEqual(Object.keys(response.json()),['vendor']);
 assert.ok(calls.some(([id,kind])=>id==='new-round'&&kind==='vendor'));
 assert.ok(calls.every(([id,kind])=>id!=='old-round'&&kind==='vendor'),JSON.stringify(calls));
 const full=await f.call(owner,'GET',url);
 assert.deepEqual(response.json().vendor,full.json().vendor);
 assert.equal((await f.call(owner,'GET',profile.replace('event=new-round','event=old-round'))).status,401);
 const existing=await f.repository.getRecord('new-round','vendor','owner');
 await f.repository.upsertRecord('new-round','vendor',{...existing,active:false});
 assert.equal((await f.call(owner,'GET',profile)).status,401);
});
test('selected channel token authorizes actual entries and profile saving; tampering, other channels and logout fail closed',async t=>{
 const f=await fixture(t),owner=await f.login('01000000001');
 const token=(await f.post(owner,'select',{channelId:'new-round',vendorId:'owner'})).json().token;
 const get=path=>f.call(owner,'GET',path+'?event=new-round&token='+token);
 let entry=await get('/api/platform/vendor-entries');assert.equal(entry.status,200,entry.body);assert.deepEqual(entry.json().state.events.map(e=>e.id),['new-round']);
 const payload=(await get('/api/platform/vendor-checkout')).json();assert.equal(payload.vendor.name,'기존 업체');
 const saved=await f.call(owner,'POST','/api/platform/vendor-checkout/settings',{event:'new-round',token,directoryRevision:payload.vendor.directoryRevision,phone:'01000000001',bankName:'테스트은행',bankAccount:'000000',bankHolder:'테스트',cardEnabled:true});assert.equal(saved.status,200,saved.body);
 assert.ok(saved.json().vendor.paymentMethods.includes('card'));
 assert.equal((await f.call(owner,'GET','/api/platform/vendor-checkout?event=old-round&token='+token)).status,401);
 assert.equal((await f.call(owner,'GET','/api/platform/vendor-checkout?token='+token+'x')).status,401);
 f.restart();assert.equal((await get('/api/platform/vendor-checkout')).status,200);
 await f.post(owner,'logout',{});assert.equal((await get('/api/platform/vendor-checkout')).status,401);
});
test('shared contact changes, deactivation, expiry and storage failure revoke phone access instead of retaining stale ownership',async t=>{
 const f=await fixture(t),owner=await f.login('01000000001'),select=()=>f.post(owner,'select',{channelId:'new-round',vendorId:'owner'});
 const token=(await select()).json().token,route='/api/platform/vendor-checkout?event=new-round&token='+token;
 const directory=createVendorDirectory(f.repository);await directory.enroll('new-round','owner');const v=await directory.find('new-round','owner');
 await directory.update('new-round',{...v,phone:'01000000004'},v.directoryRevision);
 assert.equal((await f.call(owner,'GET',route)).status,401);assert.equal((await select()).status,403);
 const updated=await directory.find('new-round','owner');await directory.update('new-round',{...updated,phone:'01000000001'},updated.directoryRevision);
 assert.equal((await f.call(owner,'GET',route)).status,200);
 await f.repository.upsertRecord('new-round','vendor',{...await f.repository.getRecord('new-round','vendor','owner'),active:false});assert.equal((await f.call(owner,'GET',route)).status,401);
 const list=f.repository.listRecords.bind(f.repository);f.repository.listRecords=async()=>{throw Error('isolated storage failure')};assert.equal((await f.refresh(owner)).status,503);assert.equal((await select()).status,503);f.repository.listRecords=list;
 f.advance(31*86400000);assert.equal((await f.call(owner,'GET',route)).status,401);
});
test('Kakao uses the currently verified phone, not the account old phone, and missing scope cannot claim a vendor',async t=>{
 const f=await fixture(t);let verifiedPhone='+82 10-0000-0001';
 const access=createVendorAccess({repository:f.repository,secret:f.secret,origin:f.origin,buyerAccount:{enabled:true,session:async()=>({accountId:'same-kakao-account',verifiedPhone})},vendorsFor:async()=>[],channelFor:async()=>null,existingVendorsFor:async number=>number==='01000000001'?[{channelId:'new-round',vendorId:'owner'}]:[]});
 const c={jar:{},csrf:''};
 async function call(method,route,body){const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);req.method=method;req.headers={origin:f.origin,cookie:Object.entries(c.jar).map(([k,v])=>k+'='+v).join('; '),'x-vendor-csrf':c.csrf};const res={writeHead(s,h){this.status=s;this.headers=h},end(b){this.data=JSON.parse(b)}};await access.handle(req,res,new URL('/api/platform/vendor-access/'+route,f.origin));for(const raw of res.headers['Set-Cookie']||[]){const[k,v]=raw.split(';')[0].split('=');c.jar[k]=v}if(route==='session')c.csrf=res.data.csrfToken;return res;}
 await call('GET','session');await call('POST','kakao',{});let v=await call('GET','session');assert.equal(v.data.participations.length,1);
 verifiedPhone='+82 10-0000-0003';await call('POST','kakao',{});v=await call('GET','session');assert.equal(v.data.phone,'01000000003');assert.deepEqual(v.data.participations,[]);
 verifiedPhone='';await call('POST','kakao',{});v=await call('GET','session');assert.equal(v.data.phoneVerificationRequired,true);assert.deepEqual(v.data.participations,[]);assert.equal((await call('POST','select',{channelId:'new-round',vendorId:'owner'})).status,403);
 assert.equal(phone('+82 10-0000-0001'),'01000000001');assert.equal(phone('0100000000'),'');
});

test('a channel representative can edit only their own business number without changing bank or contact settings',async t=>{
 const f=await fixture(t),owner=await f.login('01000000001'),event='new-round';
 const token=(await f.post(owner,'select',{channelId:event,vendorId:'owner'})).json().token;
 const read=async()=> (await f.call(owner,'GET','/api/platform/vendor-checkout?event='+event+'&token='+token)).json().vendor;
 const p=await read();
 assert.equal(p.businessRegistrationNumber,'');
 const save=(value,snapshot=p)=>f.call(owner,'POST','/api/platform/vendor-checkout/settings',{
  token,event,action:'business-registration',directoryRevision:snapshot.directoryRevision,
  businessRegistrationNumber:value,previousBusinessRegistrationNumber:snapshot.businessRegistrationNumber,
  bankAccount:'123456',phone:'01000000004',instagramId:'other'});
 assert.equal((await save('123')).status,422);
 assert.equal((await save('123-45-67890',{...p,businessRegistrationNumber:'different'})).status,409);
 const ok=await save('123-45-67890');assert.equal(ok.status,200,ok.body);
 const after=ok.json().vendor;assert.equal(after.businessRegistrationNumber,'1234567890');
 assert.equal(after.bankAccount,p.bankAccount);assert.equal(after.phone,p.phone);assert.equal(after.instagramId,p.instagramId);
 assert.equal((await save('0012345678')).status,409);
 f.restart();assert.equal((await read()).businessRegistrationNumber,'1234567890');
 assert.equal((await save('',after)).status,200);
 await f.post(owner,'logout',{});assert.equal((await save('1111111111',after)).status,401);
});

test('an ordinary channel checkout link cannot read or replace the owner business number',async t=>{
 const f=await fixture(t),event='new-round',vendorId='owner',guest=f.client();
 const vendor=await f.repository.getRecord(event,'vendor',vendorId);
 await f.repository.upsertRecord(event,'vendor',{...vendor,businessRegistrationNumber:'0123456789'});
 const response=await f.call(f.client(),'POST','/api/platform/channels/'+event+'/vendor-checkout-link',{vendorId},{'x-creo-admin':f.secret});
 assert.equal(response.status,200,response.body);
 const {code}=response.json();assert.ok(code);
 const view=await f.call(guest,'GET','/api/platform/vendor-checkout?event='+event+'&code='+code);
 assert.equal(view.status,200,view.body);
 const snapshot=view.json().vendor;
 assert.ok(!Object.hasOwn(snapshot,'businessRegistrationNumber'));
 const attempt=await f.call(guest,'POST','/api/platform/vendor-checkout/settings',{
  code,event,action:'business-registration',directoryRevision:snapshot.directoryRevision,
  businessRegistrationNumber:'3334455555',previousBusinessRegistrationNumber:'0123456789'});
 assert.equal(attempt.status,403);
 const actual=await f.repository.getRecord(event,'vendor',vendorId);
 assert.equal(actual.businessRegistrationNumber,'0123456789');
});
