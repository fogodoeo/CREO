'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {fixture,item}=require('../tools/national-settlement-fixture.cjs');
const {createVendorDirectory}=require('../vendor-directory');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const buyer='/buyer-shipping/transfer',vendor='/vendor-checkout/transfer';
const first={name:'신고인 가',phone:'01000000007',address:'가상시 첫번째 주소'};
const second={name:'신고인 나',phone:'01000000008',address:'가상시 두번째 주소'};
function ok(response){
 assert.equal(response.status,200,response.body.slice(0,480));return response.json();
}
async function prepare(t,{enroll=false}={}){
 const f=await fixture();t.after(f.close);
 if(enroll){
  const original=await f.repository.getRecord('national-cre','vendor','v1');
  await f.repository.upsertRecord('national-cre','vendor',{...original,broadcastRegion:'경기',bookingRegion:3});
  const owner=await f.login('01000000001');
  const selection=ok(await f.post(owner,'owner-setup',{companyId:'v1',consent:true,action:'request',requestId:require('node:crypto').randomUUID()}));
  assert.equal(selection.connected,true);
  const raw=f.request;
  f.request=(method,path,body,admin=true)=>!admin&&path.startsWith('/vendor-checkout')
    ?f.call(owner,method,'/api/platform'+path,body):raw(method,path,body,admin);
 }
 const codes=await Promise.all(['v1','v2'].map(async vendorId=>ok(await f.request('POST','/channels/national-cre/vendor-checkout-link',{vendorId})).code));
 const route=code=>code===f.code?buyer:vendor;
 const view=async(code,itemId)=>ok(await f.request('GET',route(code)+'?'+new URLSearchParams({code,itemId}),null,false));
 const send=body=>f.request('POST',route(body.code),body,false);
 async function form(code,itemId,profile,requestId,options={}){
  const s=await view(code,itemId);
  return {code,itemId,action:'profile',profile,requestId,shareConfirmed:true,sharingVersion:s.sharing.version,
   registrationVersion:s.registrationVersion,expectedRevision:s.profileRevision,remember:true,...options};
 }
 return {...f,view,send,form,v1:codes[0],v2:codes[1]};
}
test('one approval covers only the displayed lots for the same seller and buyer, not the next sale or another seller',async t=>{
 const f=await prepare(t);
 const before=(await f.read()).json();
 assert.deepEqual((await f.view(f.code,'a01')).sharing.lots,['A01','A02']);
 const form=await f.form(f.code,'a01',first,'share-scope-test-1');
 for(const change of [{shareConfirmed:false},{sharingVersion:undefined},{sharingVersion:'substituted'},{itemId:'b03'}])
  assert.equal((await f.send({...form,...change})).status,409);
 assert.equal((await f.view(f.v1,'a01')).counterparty,null);
 const [a,b]=await Promise.all([f.send(form),f.send(form)]);
 assert.deepEqual([ok(a).duplicate,ok(b).duplicate].sort(),[false,true]);
 f.restart();
 assert.equal(ok(await f.send(form)).duplicate,true);
 assert.deepEqual((await f.view(f.v1,'a01')).counterparty,first);
 assert.deepEqual((await f.view(f.v1,'a02')).counterparty,first);
 assert.equal((await f.view(f.v2,'b03')).counterparty,null);
 const other=await f.view(f.code,'b03');
 assert.deepEqual(other.profile,first);
 assert.equal(other.hasReusable,true);assert.equal(other.profileSaved,false);
 assert.doesNotMatch(JSON.stringify(await f.view(f.v2,'b03')),/신고인 가|첫번째 주소|01000000007/);
 ok(await f.send(await f.form(f.code,'b03',second,'share-scope-test-2')));
 assert.deepEqual((await f.view(f.v2,'b03')).counterparty,second);
 assert.deepEqual((await f.view(f.v1,'a01')).counterparty,first);
 const previous=await f.view(f.code,'a01');
 assert.deepEqual(previous.profile,first);
 assert.deepEqual(previous.reusableProfile,second);
 const after=(await f.read()).json();
 assert.deepEqual(before.selection,after.selection);
 assert.deepEqual(after.vendors.map(v=>v.payment),before.vendors.map(v=>v.payment));
 assert.doesNotMatch(JSON.stringify(after),/첫번째 주소|두번째 주소|신고인/);
 await f.repository.upsertRecord('national-cre','item',item('a04'));
 assert.equal((await f.view(f.v1,'a04')).counterparty,null);
 assert.equal((await f.view(f.code,'a04')).profileSaved,false);
 assert.equal((await f.send({...form,profile:second})).status,409);
 const rows=(await f.repository.scanRowsByPrefix('creo_v2::transfer-documents::',{limit:100})).rows;
 assert.ok(rows.length>3);assert.doesNotMatch(JSON.stringify(rows),/신고인|첫번째|01000000007|01000000008|두번째/);
 assert.equal(f.sms.length,0);
});
test('editing the description of a legacy second lot retains the original approval and payment identity',async t=>{
 const f=await prepare(t);
 ok(await f.send(await f.form(f.code,'a01',first,'legacy-metadata-001')));
 const old=await f.repository.getRecord('national-cre','item','a02');
 assert.ok(!old.buyerSaleId);
 const response=await f.request('PUT','/channels/national-cre/items/a02',{record:{...old,note:'Updated notes'}});
 ok(response);
 assert.deepEqual((await f.view(f.v1,'a02')).counterparty,first);
 assert.equal((await f.repository.getRecord('national-cre','item','a02')).buyerSaleId,old.buyerSaleId);
});
test('forget clears only private defaults for a verified signatory and an old retry cannot erase new data',async t=>{
 const f=await prepare(t);
 const a=ok(await f.send(await f.form(f.code,'a01',first,'save-before-erase')));
 const forget={code:f.code,itemId:'b03',action:'forget',expectedRevision:a.profileRevision,confirmForget:true,requestId:'forget-info-0001'};
 assert.equal((await f.send({...forget,confirmForget:false})).status,422);
 const cleared=ok(await f.send(forget));
 assert.equal(cleared.reusableUntil,null);
 assert.equal(cleared.hasReusable,false);
 assert.equal((await f.repository.getRecord('national-cre','item','b03')).buyerSaleId,undefined);
 assert.deepEqual((await f.view(f.v1,'a01')).counterparty,first);
 assert.deepEqual((await f.view(f.code,'a02')).profile,first);
 const saved=ok(await f.send(await f.form(f.code,'b03',second,'after-erase-new')));
 assert.equal(saved.hasReusable,true);
 assert.equal(ok(await f.send(forget)).duplicate,true);
 assert.deepEqual((await f.view(f.code,'a01')).reusableProfile,second);
 assert.equal((await f.send({...forget,requestId:'forget-stale-0002'})).status,409);
});
test('unconfirmed changes to the set of lots fail closed, failed writes roll back the group, resale revokes prior sharing',async t=>{
 const f=await prepare(t);
 const stale=await f.form(f.code,'a01',first,'scope-sync-0001');
 await f.repository.upsertRecord('national-cre','item',item('a05'));
 assert.equal((await f.send(stale)).status,409);
 const updated=await f.form(f.code,'a01',first,'scope-sync-0002');
 const upsert=f.repository.upsertRows.bind(f.repository);
 f.repository.upsertRows=async rows=>{
  if(rows.some(row=>row.key.includes('::sale-party::')))throw Error('synthetic write failure');
  return upsert(rows);
 };
 assert.equal((await f.send(updated)).status,500);
 f.repository.upsertRows=upsert;
 assert.equal((await f.view(f.code,'a01')).profileRevision,0);
 assert.equal((await f.view(f.v1,'a05')).counterparty,null);
 ok(await f.send(updated));
 assert.deepEqual((await f.view(f.v1,'a05')).counterparty,first);
 const old=await f.repository.getRecord('national-cre','item','a01');
 await f.repository.upsertRecord('national-cre','item',{...old,status:'unsold'});
 assert.equal((await f.request('GET',vendor+'?code='+f.v1+'&itemId=a01',null,false)).status,403);
 await f.repository.upsertRecord('national-cre','item',{...old,buyerSaleId:'new-sale-same-price-and-phone'});
 assert.equal((await f.view(f.v1,'a01')).counterparty,null);
 assert.equal((await f.send(updated)).status,409);
 assert.deepEqual((await f.view(f.v1,'a02')).counterparty,first);
});
test('one-time details and signature work across this purchase only and are not automatically filled in another purchase',async t=>{
 const f=await prepare(t);
 const signature='data:image/png;base64,'+(await require('sharp')({create:{width:300,height:120,channels:4,background:'#222'}}).png().toBuffer()).toString('base64');
 const result=ok(await f.send(await f.form(f.code,'a01',first,'only-once-save-01',{remember:false,signature})));
 assert.ok(result.signature);
 assert.equal(result.hasReusable,false);
 assert.equal((await f.view(f.code,'a02')).signature,result.signature);
 const separate=await f.view(f.code,'b03');
 assert.equal(separate.profile.address,'');assert.equal(separate.signature,'');
 assert.equal((await f.view(f.v1,'a01')).signature,'');
 assert.doesNotMatch(JSON.stringify(await f.view(f.v1,'a02')),/data:image/);
 f.restart();
 assert.equal((await f.view(f.code,'a01')).signature,result.signature);
});
test('a prior approval does not carry into a different channel with the same directory, lot code, phone, and price',async t=>{
 const f=await prepare(t,{enroll:true}),directory=createVendorDirectory(f.repository);
 const profile=await directory.enroll('national-cre','v1'),next=await directory.attach(profile.id,'creyon');
 const event=await f.request('POST','/channels/creyon/vendor-checkout-link',{vendorId:next.vendorId});
 const v=ok(event).code;
 await f.repository.upsertRecord('creyon','item',item('a01',next.vendorId));
 const vRead=async(event,code)=>ok(await f.request('GET',vendor+'?'+new URLSearchParams({event,code,itemId:'a01'}),null,false));
 const original=await vRead('national-cre',f.v1);
 ok(await f.send({code:f.v1,event:'national-cre',action:'profile',itemId:'a01',profile:first,requestId:'round-test-001',
  shareConfirmed:true,sharingVersion:original.sharing.version,expectedRevision:0,registrationVersion:original.registrationVersion}));
 ok(await f.send(await f.form(f.code,'a01',second,'round-test-002')));
 const nextView=await vRead('creyon',v);
 assert.equal(nextView.profileSaved,false);
 assert.equal(nextView.counterparty,null);
 assert.deepEqual(nextView.profile,first);
 const link=ok(await f.request('POST','/channels/creyon/buyer-shipping-link',{itemId:'a01'}));
 const b=ok(await f.request('GET',buyer+'?code='+link.code+'&itemId=a01',null,false));
 assert.equal(b.counterparty,null);assert.deepEqual(b.profile,second);
});
test('pre-sale defaults are private, support landlines and explicit reset, preserve pinned phone when business phone changes',async t=>{
 const f=await prepare(t,{enroll:true});
 const priorMessages=f.sms.length;
 const prefs=body=>f.request('POST','/vendor-checkout/transfer-profile',{event:'national-cre',code:f.v1,...body},false);
 const original=ok(await prefs({action:'read'}));
 const form={action:'save',preferences:{phone:'+82 (0)2.1234.0001',address:'가상구 업무지'},requestId:'save-vendor-override-001',registrationVersion:original.registrationVersion,expectedRevision:0};
 for(const preferences of [{phone:'010-12'},{name:''},{admin:true},{address:'가'.repeat(101)},null])
  assert.equal((await prefs({...form,preferences})).status,422);
 const saved=ok(await prefs(form));
 assert.equal(saved.revision,1);
 assert.equal(saved.profile.phone,'0212340001');
 assert.deepEqual(saved.profileOverrides,['phone','address']);
 assert.equal(ok(await prefs(form)).duplicate,true);
 assert.equal((await prefs({...form,preferences:{phone:'01000000099'}})).status,409);
 assert.equal((await prefs({...form,requestId:'save-vendor-override-002'})).status,409);
 const v=await f.view(f.v1,'a01');
 assert.equal(v.profileSaved,false);
 assert.equal((await f.view(f.code,'a01')).counterparty,null);
 assert.doesNotMatch(JSON.stringify((await f.read()).json()),/0212340001|가상구 업무지/);
 assert.doesNotMatch(JSON.stringify(ok(await f.request('GET','/vendor-checkout?code='+f.v1,null,false))),/0212340001|가상구 업무지/);
 const old=await f.repository.getRecord('national-cre','vendor','v1');
 assert.equal(old.phone,'01000000001');
 assert.doesNotMatch(JSON.stringify(old),/0212340001|가상구 업무지/);
 await f.repository.upsertRecord('national-cre','vendor',{...old,phone:'0212340001'});
 const same=await f.view(f.v1,'a01');
 ok(await f.send(await f.form(f.v1,'a01',same.profile,'pin-same-number-001')));
 await f.repository.upsertRecord('national-cre','vendor',{...old,phone:'01000000009'});
 assert.equal((await f.view(f.v1,'a01')).profile.phone,'0212340001');
 assert.equal((await f.view(f.code,'a01')).counterparty.phone,'0212340001');
 const changed=ok(await prefs({}));
 const reset=ok(await prefs({...form,requestId:'reset-default-0001',preferences:{address:saved.profile.address},expectedRevision:changed.revision,registrationVersion:changed.registrationVersion}));
 assert.equal(reset.profile.phone,'01000000009');
 assert.equal((await f.view(f.code,'a01')).counterparty.phone,'0212340001');
 const restored=ok(await f.send(await f.form(f.v1,'a01',reset.profile,'restore-number-001',{restoreFields:['phone']})));
 assert.equal(restored.profile.phone,'01000000009');
 assert.equal(restored.profile.address,saved.profile.address);
 assert.equal((await f.view(f.code,'a01')).counterparty.phone,'01000000009');
 assert.equal(f.sms.length,priorMessages);
});
test('approved staff can edit only their company permit and reporting profile while private drafts, documents and account actions stay restricted',async t=>{
 const f=await createFixture();t.after(f.close);
 const owner=await f.login('01000000001'),staff=await f.login('01000000002');
 const registration={name:'별도번호 검수',region:'대구·경북',phone:'01000000001',inquiryPhoneMode:'separate',inquiryPhone:'',requestId:'register-inquiry-0001'};
 const id=ok(await f.post(owner,'register',registration)).id;
 assert.equal((await f.post(owner,'register',{...registration,inquiryPhone:'01000000006'})).status,409);
 const post=(role,route,extra={})=>f.post(role,route,{companyId:id,...extra});
 const profile=async()=>ok(await post(owner,'profile'));
 const read=async()=>ok(await post(owner,'transfer-profile'));
 assert.equal((await profile()).inquiryPhone,'');
 const before=await read();
 const saved=ok(await post(owner,'transfer-profile',{action:'save',expectedRevision:0,registrationVersion:before.registrationVersion,preferences:{phone:'01000000009'},requestId:'owner-private-001'}));
 assert.equal(saved.profile.phone,'01000000009');
 assert.equal((await profile()).phone,'01000000001');
 assert.doesNotMatch(JSON.stringify(await profile()),/01000000009/);
 const inquiry={action:'inquiry',revision:(await profile()).revision,inquiryPhoneMode:'separate',inquiryPhone:'02-123-0000'};
 ok(await post(owner,'profile',inquiry));
 assert.equal((await profile()).inquiryPhone,'021230000');
 assert.equal((await post(owner,'profile',inquiry)).status,409);
 const otp=ok(await f.post(owner,'otp',{phone:'01000000004',purpose:'contact'}));
 const proof=ok(await f.post(owner,'verify',{challenge:otp.challenge,code:f.sms.at(-1).fallbackText.match(/\d{6}/)[0]})).proof;
 ok(await post(owner,'profile',{action:'contact',phone:'01000000004',proof,revision:(await profile()).revision}));
 assert.equal(ok(await f.refresh(owner)).phone,'01000000001');
 assert.equal((await profile()).phone,'01000000004');
 assert.equal((await profile()).inquiryPhone,'021230000');
 assert.equal((await read()).profile.phone,'01000000009');
 const request=ok(await post(staff,'join',{name:'가상 직원',sharingConsent:true})).id;
 const staffProfile=body=>post(staff,'transfer-profile',body);
 assert.equal((await staffProfile({action:'status'})).status,403);
 ok(await f.post(owner,'join-response',{id:request,action:'approve'}));
 const token=ok(await f.post(staff,'select',{id})).token;
 assert.equal((await post(staff,'profile',inquiry)).status,403);
 const foreign=await f.login('01000000003');
 const other=ok(await f.post(foreign,'register',{name:'다른 업체',region:'서울',phone:'01000000003'})).id;
 assert.equal((await staffProfile({action:'read',companyId:other})).status,403);
 const start=ok(await staffProfile({action:'read'}));
 assert.equal(start.canForget,false);
 assert.doesNotMatch(JSON.stringify(start),/01000000009/);
 assert.deepEqual(ok(await staffProfile({action:'status'})),{permitStatus:'',businessComplete:false});
 await f.repository.upsertRecord('national-cre','item',item('a01',id));
 const check='/api/platform/vendor-checkout';
 const byToken=body=>f.call(staff,'POST',check+'/transfer-profile',{token,event:'national-cre',...body});
 assert.deepEqual(ok(await byToken({action:'read'})),start);
 assert.equal((await byToken({action:'read',event:'unrelated-event'})).status,403);
 assert.equal((await f.call(staff,'GET',check+'/transfer?token='+token+'&itemId=a01')).status,403);
 const work=ok(await f.call(staff,'GET',check+'?token='+token+'&event=national-cre'));
 assert.equal(work.vendor.transferRestricted,true);
 assert.equal(work.vendor.transferProfileEditable,true);
 assert.doesNotMatch(JSON.stringify(work),/01000000009/);
 const change=(s,preferences,requestId)=>({action:'register',expectedRevision:s.revision,registrationVersion:s.registrationVersion,
  provisionNotice:s.provisionNotice,permitStatus:preferences.permitNumber?'held':'none',preferences,requestId});
 const firstSave=change(start,first,'staff-first-save');
 const result=ok(await staffProfile(firstSave));
 assert.equal(result.businessComplete,true);
 assert.equal(result.permitStatus,'none');
 assert.equal(ok(await byToken(firstSave)).duplicate,true);
 assert.deepEqual((await read()).profile,first);
 assert.equal((await byToken(change(start,second,'stale-staff-save'))).status,409);
 const licensed={...second,permitNumber:'제2026-123호'};
 const update=change(result,licensed,'staff-register-permit');
 assert.equal((await staffProfile({...update,companyId:other})).status,403);
 const registered=ok(await byToken(update));
 assert.equal(registered.canForget,false);
 assert.deepEqual((await read()).profile,licensed);
 assert.deepEqual(ok(await staffProfile({action:'status'})),{permitStatus:'held',businessComplete:true});
 assert.deepEqual(ok(await staffProfile({action:'read'})).profile,licensed);
 for(const send of [byToken,staffProfile]){
  const protectedOp={...change(registered,first,'never-forget-owner'),confirmForget:true};
  assert.equal((await send({...protectedOp,action:'forget',canForget:true})).status,403);
  assert.equal((await send({...protectedOp,action:'save'})).status,403);
 }
 const current=await profile();
 assert.equal(current.phone,'01000000004');
 assert.equal(current.inquiryPhone,'021230000');
 ok(await post(owner,'remove-member',{memberId:current.members.find(m=>!m.owner).id}));
 for(const send of [byToken,staffProfile]){
  assert.equal((await send({action:'read'})).status,403);
  assert.equal((await send(change(registered,first,'after-removal'))).status,403);
 }
 assert.deepEqual((await read()).profile,licensed);
 ok(await post(owner,'profile',{...inquiry,revision:(await profile()).revision,inquiryPhoneMode:'shared'}));
 assert.equal((await profile()).inquiryPhone,'01000000004');
});
