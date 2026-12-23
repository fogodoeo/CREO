'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {createFixture} = require('../tools/vendor-portal-preview.cjs');
const {CheckoutNotificationService, AligoNotificationProvider} = require('../checkout-notifications');
const {HATCH_LAB} = require('../national-special');
const {createVendorDirectory} = require('../vendor-directory');
const route='/api/platform/national-vendor-directory',root='national-cre';
async function setup(t){
 const f=await createFixture();t.after(()=>f.close());
 f.provider.testMode=false;
 const admin=f.client(),id='ordinary-co',phone='01000000001';
 const call=(body,headers,client=admin)=>f.call(client,'POST',route,body,headers);
 assert.equal((await f.call(admin,'POST','/api/platform/auth/login',{password:f.secret})).status,200);
 const add=(id,name,loginPhone)=>call({id,name,loginPhone,region:'서울·인천'});
 assert.equal((await add(id,'예시업체',phone)).status,200);
 const preview=(companyId=id)=>call({action:'permit-reminder-preview',companyId});
 const send=({issued,signature},extra={})=>call({action:'permit-reminder-send',companyId:id,issued,signature,...extra});
 const update=async fields=>{
  const directory=createVendorDirectory(f.repository),v=await directory.find(root,id);
  await directory.update(root,{...v,...fields},v.directoryRevision);
 };
 async function answer(status){
  const owner=await f.login(phone);
  const post=(route,data)=>f.post(owner,route,{companyId:id,...data});
  assert.equal((await post('claim',{id})).status,200);
  const info=(await post('transfer-profile',{})).json();
  const saved=await post('transfer-profile',{action:'register',provisionNotice:info.provisionNotice,
   registrationVersion:info.registrationVersion,expectedRevision:info.revision,requestId:randomUUID(),permitStatus:status,
   preferences:{name:'판매업체',phone:'0530000000',address:'가상시 등록로 10',...(status==='held'?{permitNumber:'제2026-001호'}:{})}});
  assert.equal(saved.status,200,saved.body);
 }
 return {f,id,phone,call,add,preview,send,update,answer};
}
test('permit reminders require administrator preview, exclude panels, inactive and ambiguous contacts',async t=>{
 const {f,id,phone,call,add,preview,send,update}=await setup(t);
 const input={action:'permit-reminder-preview',companyId:id};
 assert.ok([401,403].includes((await call(input,{},f.client())).status));
 assert.equal((await call(input,{origin:'https://example.invalid'})).status,403);
 assert.equal((await add(HATCH_LAB,'가상 패널','01000000002')).status,200);
 assert.equal((await preview(HATCH_LAB)).status,409);
 const p=(await preview()).json();
 assert.equal(p.last4,'0001');
 assert.ok(p.message.includes(f.origin+'/vendor-access.html?section=profile&company='+id));
 assert.match(p.message,/야생동물 영업허가 보유 여부/);
 assert.match(p.message,/허가 해당사항 없음/);
 assert.doesNotMatch(p.message,/token=|01000000001|로고/);
 assert.equal((await send(p,{signature:'expired'})).status,409);
 assert.equal((await send(p,{action:'profile-reminder-send'})).status,409);
 f.provider.testMode=true;
 assert.equal((await send(p)).status,503);
 f.provider.testMode=false;
 f.advance(601000);
 assert.equal((await send(p)).status,409);
 await update({phone:'01000000003'});assert.equal((await preview()).status,409);
 await update({phone,active:false});assert.equal((await preview()).status,409);
 await update({active:true});assert.equal((await add('other','다른 업체',phone)).status,200);
 assert.equal((await preview()).status,409);
 assert.deepEqual(await f.repository.listRecords(root,'notification'),[]);
});
test('same signed preview, concurrent retries and restart deliver exactly one permit LMS',async t=>{
 const {f,phone,preview,send,update}=await setup(t);
 await update({logoUrl:'/complete.png'});
 const p=(await preview()).json();
 const results=await Promise.all([send(p),send(p,{phone:'01000000009',message:'ignored'})]);
 assert.deepEqual(results.map(r=>r.status),[200,200]);
 assert.equal(results.filter(r=>!r.json().duplicate).length,1);
 await update({logoUrl:'/new.png'});
 f.restart();const second=await send((await preview()).json());
 assert.equal(second.json().duplicate,true);
 const rows=await f.repository.listRecords(root,'notification');assert.equal(rows.length,1);
 const [n]=rows;assert.equal(n.templateKey,'vendor_permit_reminder');
 assert.equal(n.recipientPhone,phone);assert.equal(n.fallbackText,p.message);
 assert.equal(n.recipientRole,'vendor');assert.equal(n.transport,'sms');
 await f.api.assertBuyerNotificationLink(root,n);
 await assert.rejects(f.api.assertBuyerNotificationLink(root,{...n,recipientPhone:'01000000002'}),{code:'BUYER_LINK_INACTIVE'});
 const forms=[];
 const provider=new AligoNotificationProvider({apiKey:'fake',userId:'fake',from:'01000000003',testMode:'N',fetchImpl:async(_url,options)=>{
  forms.push(new URLSearchParams(options.body));
  return new Response(JSON.stringify({result_code:1,error_cnt:0,msg_id:'fake'}),{status:200});
 }});
 const worker=new CheckoutNotificationService({repository:f.repository,provider,beforeSend:f.api.assertBuyerNotificationLink,now:()=>p.issued+1000});
 await worker.flushChannel(root);await worker.flushChannel(root);
 assert.equal(forms.length,1);assert.equal(forms[0].get('msg_type'),'LMS');
 assert.equal(forms[0].get('msg'),p.message);assert.equal(forms[0].get('receiver'),phone);
});
for (const status of ['none','held']) test('selection '+status+' between preview and delivery cancels pending notices',async t=>{
 const {f,preview,send,answer}=await setup(t);
 const p=(await preview()).json();
 assert.equal((await send(p)).status,200);
 const [n]=await f.repository.listRecords(root,'notification');
 await answer(status);
 assert.equal((await preview()).status,409);
 assert.equal((await send(p)).status,409);
 await assert.rejects(f.api.assertBuyerNotificationLink(root,n),{code:'BUYER_LINK_INACTIVE'});
});
