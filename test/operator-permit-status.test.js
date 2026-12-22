'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {registeredFixture,ok}=require('../tools/transfer-cycle-fixture.cjs');
const path='/operator-vendors/permit-status';
const output=status=>({vendors:[{name:'가상 크레',status}]});
async function setup(t,options){
 const f=await registeredFixture(options);t.after(()=>f.close());
 await f.settings();
 f.choices=()=>f.admin('GET',path);
 f.answer=async status=>{
  const d=await f.ownerPost('transfer-profile');
  return f.ownerPost('transfer-profile',{action:'register',provisionNotice:d.provisionNotice,registrationVersion:d.registrationVersion,
   requestId:randomUUID(),expectedRevision:d.revision,permitStatus:status,preferences:{name:'신고 전용 이름',phone:'0530000000',
   address:'예시시 비공개길 10',...(status==='held'?{permitNumber:'영업 제2026-001호'}:{})}});
 };
 return f;
}
test('permit list requires admin including for an owner, accepts GET only and returns only business name and saved choice',async t=>{
 const f=await setup(t);
 for(const client of [f.client(),f.owner]){
  const r=await f.call(client,'GET','/api/platform'+path);
  assert.ok([401,403].includes(r.status));assert.doesNotMatch(r.body,/가상 크레/);
 }
 assert.equal((await f.request('POST',path,{action:'register'},true)).status,405);
 const r=await f.request('GET',path,null,true);
 assert.deepEqual(ok(r),output('pending'));assert.match(r.headers['Cache-Control'],/no-store/);
 assert.match(r.headers['Cache-Control'],/private/);
 await f.answer('none');
 assert.deepEqual(await f.choices(),output('none'));
 await f.answer('held');
 assert.deepEqual(await Promise.all([f.choices(),f.choices()]),[output('held'),output('held')]);
 f.restart();
 assert.deepEqual(await f.choices(),output('held'));
 assert.doesNotMatch((await f.request('GET','/promo-library')).body,/permitStatus|신고 전용 이름|비공개길/);
 const d=await f.ownerPost('transfer-profile');
 await f.ownerPost('transfer-profile',{action:'forget',confirmForget:true,requestId:randomUUID(),expectedRevision:d.revision});
 assert.deepEqual(await f.choices(),output('pending'));
});
test('national list separates nonparticipants, panel-only and inactive accounts, never borrows a choice by name',async t=>{
 const f=await setup(t);await f.answer('none');
 const same={id:'second',name:'가상 크레',broadcastRegion:'경기'};
 for(const v of [same,{id:'former',name:'쉬는 업체',nationalParticipation:{enabled:false,region:3}},
  {id:'closed',name:'사용 중지',active:false},{id:'va-1f5076c05fbd46e6a08d1228cefd6c5a',name:'패널 전용',broadcastRegion:'경기'}])
  await f.repository.upsertRecord('national-cre','vendor',v);
 const result=await f.choices();
 assert.equal(result.vendors.length,2);assert.ok(result.vendors.every(v=>v.name==='가상 크레'));
 assert.deepEqual(result.vendors.map(v=>v.status).sort(),['none','pending']);
 const others=await f.admin('GET',path+'?scope=other');
 assert.deepEqual(others.vendors.map(v=>v.name),['쉬는 업체','패널 전용']);
 assert.equal((await f.request('GET',path+'?scope=all',null,true)).status,422);
});
test('a shared C-LAB filing never answers the national prompt',async t=>{
 const f=await setup(t,{auctionId:'clab-1217'});
 const {vendorId,code}=await f.launch();
 const before=ok(await f.request('POST','/vendor-checkout/transfer-profile',{code,event:f.event,action:'read'}));
 assert.ok(vendorId);
 ok(await f.request('POST','/vendor-checkout/transfer-profile',{code,event:f.event,action:'register',provisionNotice:before.provisionNotice,
  expectedRevision:before.revision,requestId:randomUUID(),registrationVersion:before.registrationVersion,permitStatus:'none',
  preferences:{name:'행사',phone:'01000000009',address:'가상시 행사길 22'}}));
 assert.deepEqual(await f.choices(),output('pending'));
});
test('a storage error is not a missing response and a new owner does not inherit the answer',async t=>{
 const f=await setup(t);await f.answer('held');
 const read=f.repository.getRowsByKeys.bind(f.repository);
 f.repository.getRowsByKeys=async keys=>{
  if(keys.some(key=>key.includes('profile::')))throw Object.assign(Error('read unavailable'),{status:503});
  return read(keys);
 };
 try{
  const r=await f.request('GET',path,null,true);
  assert.ok(r.status>=500);assert.doesNotMatch(r.body,/pending|가상 크레|영업 제2026/);
 }finally{f.repository.getRowsByKeys=read;}
 assert.deepEqual(await f.choices(),output('held'));
 const {createTransferDocuments}=require('../transfer-documents');
 const fresh=createTransferDocuments({repository:f.repository,secret:f.secret});
 const profile=await require('../vendor-directory').createVendorDirectory(f.repository).profileFor('national-cre',f.companyId);
 const current={vendorSubject:'vendor:'+profile.id,filingEpoch:profile.standaloneFilingEpoch||''};
 const next={...current,filingEpoch:'replacement-owner'};
 assert.deepEqual(await fresh.operatorPermitStatuses([current,next]),['held','pending']);
});
