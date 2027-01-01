'use strict';
const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {CheckoutNotificationService, AligoNotificationProvider}=require('../checkout-notifications');
const {TEMPLATE}=require('../vendor-profile-reminder');
const route='/api/platform/national-vendor-directory', root='national-cre';
const id='nv-example', phone='01000000001';
async function setup(t) {
    const f=await createFixture();t.after(()=>f.close());
    f.provider.testMode=false;
    const admin=f.client();
    const call=(body,headers,client=admin)=>f.call(client,'POST',route,body,headers);
    assert.equal((await f.call(admin,'POST','/api/platform/auth/login',{password:f.secret})).status,200);
    assert.equal((await call({id,name:'브리더',loginPhone:phone,region:'경기'})).status,200);
    const directory=require('../vendor-directory').createVendorDirectory(f.repository);
    async function edit(fields) {
        const v=await directory.find(root,id);
        return directory.update(root,{...v,...fields},v.directoryRevision);
    }
    const preview=()=>call({action:'profile-reminder-preview',companyId:id});
    const send=p=>call({action:'profile-reminder-send',companyId:id,issued:p.issued,signature:p.signature});
    return {f,call,preview,send,edit};
}
test('profile notices require a same-origin operator, live SMS provider and a valid preview',async t=>{
    const {f,call,preview,send}=await setup(t);
    const input={action:'profile-reminder-preview',companyId:id};
    assert.ok([401,403].includes((await call(input,{},f.client())).status));
    assert.equal((await call(input,{origin:'https://example.invalid'})).status,403);
    assert.equal((await call({...input,companyId:'unknown'})).status,409);
    const p=(await preview()).json();
    assert.deepEqual(p.missing,['업체 로고']);
    assert.equal(p.last4,'0001');
    assert.ok(p.message.includes(f.origin+'/vendor-access.html?section=profile&company='+id));
    assert.ok(!p.message.includes(phone)&&!p.message.includes('token='));
    assert.equal((await send({...p,signature:'bad'})).status,409);
    f.provider.testMode=true;
    assert.equal((await send(p)).status,503);
    f.provider.testMode=false;
    f.advance(601000);assert.equal((await send(p)).status,409);
    assert.deepEqual(await f.repository.listRecords(root,'notification'),[]);
});
test('duplicate submits and service restart retain one message to the registered owner',async t=>{
    const {f,preview,call,send}=await setup(t);
    const p=(await preview()).json();
    const results=await Promise.all([send(p),call({action:'profile-reminder-send',companyId:id,signature:p.signature,issued:p.issued,phone:'01000000002',message:'override'})]);
    assert.deepEqual(results.map(r=>r.status),[200,200]);
    assert.equal(results.filter(r=>r.json().duplicate===false).length,1);
    f.restart();assert.equal((await send(p)).json().duplicate,true);
    const rows=await f.repository.listRecords(root,'notification');
    assert.equal(rows.length,1);
    const [n]=rows;
    assert.equal(n.recipientPhone,phone);assert.equal(n.templateKey,TEMPLATE);
    assert.equal(n.fallbackText,p.message);assert.equal(n.status,'queued');
    assert.equal(Date.parse(n.expiresAt)-p.issued,900000);
    await f.api.assertBuyerNotificationLink(root,n);
    await assert.rejects(f.api.assertBuyerNotificationLink(root,{...n,recipientPhone:'01000000002'}),{code:'BUYER_LINK_INACTIVE'});
    const forms=[];
    const provider=new AligoNotificationProvider({apiKey:'fake',userId:'fake',from:'01000000003',testMode:'N',fetchImpl:async(_url,options)=>{
        forms.push(new URLSearchParams(options.body));
        return new Response(JSON.stringify({result_code:1,error_cnt:0,msg_id:'fake'}),{status:200});
    }});
    const worker=new CheckoutNotificationService({repository:f.repository,provider,beforeSend:f.api.assertBuyerNotificationLink,now:()=>p.issued+1000});
    await worker.flushChannel(root);await worker.flushChannel(root);
    assert.equal(forms.length,1);assert.equal(forms[0].get('msg_type'),'LMS');assert.equal(forms[0].get('msg'),p.message);
    assert.equal((await f.repository.getRecord(root,'notification',n.id)).status,'sent');
});
test('a complete, inactive or shared profile is excluded and changes invalidate queued notices',async t=>{
    const {f,edit,preview,send,call}=await setup(t);
    const p=(await preview()).json(),n=(await send(p)).json();
    const record=await f.repository.getRecord(root,'notification',n.notificationId);
    await edit({logoUrl:'/logo.png',inquiryPhoneMode:'separate',inquiryPhone:''});
    assert.equal((await preview()).status,409);
    await assert.rejects(f.api.assertBuyerNotificationLink(root,record),{code:'BUYER_LINK_INACTIVE'});
    await edit({phone:''});
    assert.deepEqual((await preview()).json().missing,['업체 연락처']);
    await edit({logoUrl:''});
    assert.deepEqual((await preview()).json().missing,['업체 로고','업체 연락처']);
    await edit({active:false});assert.equal((await preview()).status,409);
    await edit({active:true,nationalParticipation:{enabled:false,region:1}});assert.equal((await preview()).status,409);
    await edit({nationalParticipation:{enabled:true,region:1}});
    assert.equal((await call({id:'another',name:'같은 번호',loginPhone:phone,region:'경기'})).status,200);
    assert.equal((await preview()).status,409);
});
test('Kakao returns to the intended profile once and keeps the account membership check',async()=>{
    const source=fs.readFileSync(require.resolve('../public/vendor-access.js'),'utf8');
    const submit=source.slice(source.indexOf("  if($('kakao-form'))"),source.indexOf("  form('phone-form'"));
    const callback=source.slice(source.lastIndexOf("  run(async()=>{"),source.lastIndexOf('})();'));
    const storage=new Map(),form={},states=[];
    const ctx={URLSearchParams,company:id,q:new URLSearchParams('section=profile&company='+id),$:()=>form,
        sessionStorage:{getItem:k=>storage.get(k),removeItem:k=>storage.delete(k),setItem:(k,v)=>storage.set(k,v)},
        run:fn=>fn(),refresh:async()=>{},request:async()=>{},enter:async()=>states.push(ctx.q.get('section')),history:{replaceState(){}}};
    vm.runInNewContext(submit,ctx);form.onsubmit();
    for(const company of [id,id,'unrelated']){
        if(company==='unrelated')storage.set('vendor-pending-profile',id);
        ctx.company=company;ctx.q=new URLSearchParams('from=kakao');
        await vm.runInNewContext(callback,ctx);
    }
    assert.deepEqual(states,['profile',null,null]);
    assert.match(source,/q\.get\('section'\)==='profile'&&state\.companies\.some\(c=>c\.id===company\)/);
});
