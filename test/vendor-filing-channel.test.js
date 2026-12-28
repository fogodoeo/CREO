'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {createFixture} = require('../tools/vendor-portal-preview.cjs');
const {registeredFixture,ok} = require('../tools/transfer-cycle-fixture.cjs');
const {normalizeChannel} = require('../platform-core');
const {createVendorDirectory} = require('../vendor-directory');

const base = '/api/platform/vendor-checkout';
const profile = base + '/transfer-profile';
const secretAddress = '가상시 양도서류 전용 508호';
const settings = current => ({
    action:'save', expectedRevision:current.revision, registrationVersion:current.registrationVersion,
    requestId:randomUUID(), preferences:{name:'가상 양도인',address:secretAddress,phone:'01000000008'}
});
const regular = 'other-auction-test';
const lab = 'clab-1217';
async function channel(f,channelId=regular) {
    const catalog = await f.repository.getCatalog();
    await f.repository.saveCatalog([...catalog.channels,normalizeChannel({
        id:channelId,name:'가상 경매',status:'active',dataAdapter:'platform'
    })]);
    await f.repository.setActiveChannel(channelId);
    await f.repository.upsertRecord(channelId,'setting',{id:'entry-policy',open:true,revision:1});
}
function admin(f, method, route, body) {
    return f.call(f.client(),method,'/api/platform'+route,body,{'x-creo-admin':f.secret}).then(ok);
}

test('verified first setup keeps its declaration across lazy entry enrollment, reload and restart',async t=>{
    const f=await createFixture();t.after(f.close);
    await channel(f);
    const vendorId='new-supplier',event=regular;
    for(const id of [vendorId,'namesake'])await f.repository.upsertRecord(event,'vendor',{
        id,name:'가상 업체',active:true,phone:id===vendorId?'01000000001':'01000000002'
    });
    const directory=createVendorDirectory(f.repository);
    // A prior phone change gives even a standalone vendor a private signer epoch.
    const rotate=async phone=>{
        const current=await directory.find(event,vendorId);
        await directory.update(event,{...current,phone},current.directoryRevision);
    };
    await rotate('01000000009');await rotate('01000000001');
    const {code}=await admin(f,'POST','/channels/'+event+'/vendor-checkout-link',{vendorId});
    const owner=await f.login('01000000001');
    const form=(body,who=owner)=>f.call(who,'POST',profile,{code,event,...body});
    assert.equal((await form({action:'read'},f.client())).status,403);
    assert.equal(ok(await form({action:'status'})).businessComplete,false);
    assert.equal(await directory.profileFor(event,vendorId),null);
    const first=ok(await form({action:'read'}));
    const registration={...settings(first),action:'register',provisionNotice:first.provisionNotice,permitStatus:'none'};
    const saved=ok(await form(registration));
    assert.equal(saved.businessComplete,true);
    assert.equal(await directory.profileFor(event,vendorId),null);
    const open=()=>f.call(owner,'GET','/api/platform/vendor-entries?'+new URLSearchParams({code,event}));
    assert.deepEqual((await Promise.all([open(),open()])).map(r=>r.status),[200,200]);
    const again=ok(await form({action:'read'}));
    assert.equal(again.businessComplete,true);
    assert.equal(again.registrationVersion,first.registrationVersion);
    assert.equal(again.profile.address,secretAddress);
    assert.equal(again.permitStatus,'none');
    assert.equal(ok(await form(registration)).duplicate,true);
    f.restart();
    assert.equal(ok(await form({action:'status'})).businessComplete,true);
    assert.equal((await directory.profileFor(event,vendorId)).members.length,1);
    assert.equal(await directory.profileFor(event,'namesake'),null);
    const namesake=await f.login('01000000002');
    assert.equal((await form({action:'read'},namesake)).status,403);
    await rotate('01000000002');
    assert.equal((await form({action:'read'})).status,403);
    const next=ok(await form({action:'read'},namesake));
    assert.equal(next.businessComplete,false);
    assert.equal(next.profile.address,'');
    await rotate('01000000001');
    f.restart();
    assert.equal(ok(await form({action:'read'})).profile.address,'');
});

test('non-CLAB company settings require the verified contact, not the link or inquiry number',async t=>{
    const channelId=regular;
    const f=await createFixture();t.after(f.close);
    await channel(f);
    const vendorId='supplier-a';
    await f.repository.upsertRecord(channelId,'vendor',{id:vendorId,name:'가상 일반 업체',active:true,
        phone:'01000000001',inquiryPhone:'01000000002',inquiryPhoneMode:'separate'});
    await createVendorDirectory(f.repository).enroll(channelId,vendorId);
    const {code}=await admin(f,'POST','/channels/'+channelId+'/vendor-checkout-link',{vendorId});
    const anonymous=f.client(),other=await f.login('01000000002'),owner=await f.login('01000000001');
    const scope={channelId,vendorId};
    const {token}=ok(await f.post(owner,'select',scope));
    const linked=(person,body={})=>f.call(person,'POST',profile,{event:channelId,code,...body});
    const authorized=(body={})=>f.call(owner,'POST',profile,{event:channelId,token,...body});
    assert.equal((await f.post(other,'select',scope)).status,403);
    for(const visitor of [anonymous,other]){
        const response=await linked(visitor);
        assert.equal(response.status,403);
        assert.deepEqual(response.json().filingLogin,scope);
        assert.doesNotMatch(response.body,/0100000000|508호/);
    }
    const current=ok(await authorized());
    assert.equal(current.registeredProfile.phone,'01000000001');
    assert.equal(current.profile.phone,'01000000001');
    const input=settings(current);
    const results=await Promise.all([authorized(input),authorized(input)]);
    assert.deepEqual(results.map(r=>ok(r).duplicate).sort(),[false,true]);
    assert.equal((await linked(anonymous,input)).status,403);
    assert.equal(ok(await linked(owner)).profile.address,secretAddress);
    const shared=ok(await f.call(anonymous,'GET',base+'?'+new URLSearchParams({code,event:channelId})));
    assert.doesNotMatch(JSON.stringify(shared),/가상 양도인|508호|01000000008/);
    const contact=await f.repository.getRecord(channelId,'vendor',vendorId);
    assert.equal(contact.phone,'01000000001');
    assert.equal(contact.inquiryPhone,'01000000002');
    f.restart();
    assert.equal(ok(await authorized()).profile.address,secretAddress);
    ok(await f.post(owner,'logout',{}));
    assert.equal((await authorized()).status,403);
    assert.equal((await linked(owner)).status,403);
    assert.equal(f.sms.length,2);
});

test('one real directory membership shares the private preset across national and other login-only shows, never a namesake',async t=>{
    const channelId=regular;
    const f=await registeredFixture();t.after(f.close);
    await f.settings();await channel(f);
    const directory=createVendorDirectory(f.repository);
    const company=await directory.enroll('national-cre',f.companyId);
    const {vendorId}=await directory.attach(company.id,channelId);
    const {code}=await admin(f,'POST','/channels/'+channelId+'/vendor-checkout-link',{vendorId});
    const read=(person,body={})=>f.call(person,'POST',profile,{code,event:channelId,...body});
    f.advance(120000);
    const operations=await f.login('01000000004');
    const {token}=ok(await f.post(operations,'select',{channelId,vendorId}));
    const wrong=await f.call(operations,'POST',profile,{token,event:channelId});
    assert.equal(wrong.status,403);
    assert.equal(wrong.json().filingLogin,f.companyId);
    assert.equal((await read(f.client())).status,403);
    const current=ok(await read(f.owner));
    assert.equal(current.profile.address,'가상시 양도로 10');
    const body=settings(current);
    ok(await read(f.owner,body));
    assert.equal((await f.ownerPost('transfer-profile')).profile.address,secretAddress);
    assert.equal((await f.profile()).phone,'01000000004');
    const second='namesake';
    await f.repository.upsertRecord(channelId,'vendor',{id:second,name:'가상 크레',active:true,phone:'01000000009'});
    await directory.enroll(channelId,second);
    const secondOwner=await f.login('01000000009');
    const next=ok(await f.post(secondOwner,'select',{channelId,vendorId:second}));
    const independent=ok(await f.call(secondOwner,'POST',profile,{event:channelId,token:next.token}));
    assert.equal(independent.profile.address,'');
    assert.equal(independent.profile.phone,'01000000009');
    assert.equal((await read(secondOwner)).status,403);
});

test('an empty national slot accepts the first verified owner only, before preset access and without changing other companies',async t=>{
    const f=await createFixture();t.after(f.close);
    const id='empty-gyeonggi';
    await f.repository.upsertRecord('national-cre','vendor',{id,name:'경기 가상 업체',active:true,broadcastRegion:'경기',bookingRegion:3,phone:''});
    const {code}=await admin(f,'POST','/channels/national-cre/vendor-checkout-link',{vendorId:id});
    const guarded=()=>f.call(f.client(),'POST',profile,{code,event:'national-cre'});
    assert.equal((await guarded()).status,403);
    const users=[await f.login('01000000001'),await f.login('01000000002')];
    const join=(who)=>f.post(who,'owner-setup',{companyId:id,action:'request',consent:true,requestId:randomUUID()});
    const results=await Promise.all(users.map(join));
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    const winner=results.findIndex(r=>r.status===200),owner=users[winner],other=users[1-winner];
    const active=ok(await f.post(owner,'transfer-profile',{companyId:id}));
    assert.equal(active.registeredProfile.phone,'0100000000'+(winner+1));
    assert.equal((await f.post(other,'transfer-profile',{companyId:id})).status,403);
    assert.equal((await guarded()).status,403);
    assert.equal(ok(await join(owner)).duplicate,true);
});

test('a CLAB link can set filing defaults with no phone, never for a different vendor or inactive channel',async t=>{
    const f=await createFixture();t.after(f.close);
    await channel(f,lab);
    const anon=f.client();
    const setup=async id=>{
        await f.repository.upsertRecord(lab,'vendor',{id,name:'씨랩 가상 업체',active:true,phone:''});
        const {code}=await admin(f,'POST','/channels/'+lab+'/vendor-checkout-link',{vendorId:id});
        return (body={})=>f.call(anon,'POST',profile,{event:lab,code,...body});
    };
    const first=await setup('one'),other=await setup('two');
    const before=ok(await first());
    assert.equal(before.clabPreset,true);
    assert.equal(before.profile.phone,'');
    const input=settings(before);
    const writes=await Promise.all([first(input),first(input)]);
    assert.deepEqual(writes.map(r=>ok(r).duplicate).sort(),[false,true]);
    assert.equal((await first({...input,requestId:randomUUID()})).status,409);
    assert.equal((await other(input)).status,409);
    assert.equal(ok(await other()).profile.address,'');
    assert.equal((await first({event:'national-cre'})).status,403);
    assert.equal((await first({code:'notavalidlink'})).status,403);
    assert.equal((await f.repository.getRecord(lab,'vendor','one')).phone,'');
    f.restart();
    assert.equal(ok(await first()).profile.address,secretAddress);
    assert.equal(f.sms.length,0);
    const vendor=await f.repository.getRecord(lab,'vendor','one');
    await f.repository.upsertRecord(lab,'vendor',{...vendor,active:false});
    assert.equal((await first()).status,403);
    const catalog=await f.repository.getCatalog();
    await f.repository.saveCatalog(catalog.channels.map(c=>c.id===lab?{...c,status:'archived'}:c));
    assert.equal((await other()).status,403);
});

test('CLAB shared defaults never disclose owner defaults or populate any other event, and changes need a fresh review',async t=>{
    const f=await registeredFixture({auctionId:lab});t.after(f.close);
    await f.settings();
    const seller=await f.launch(),anon=f.client();
    const link={code:seller.code,event:lab};
    const read=(params={})=>f.call(anon,'POST',profile,{...link,...params});
    const initial=ok(await read());
    assert.equal(initial.clabPreset,true);
    assert.equal(initial.profile.phone,'01000000004');
    assert.doesNotMatch(JSON.stringify(initial),/양도로 10|01000000008|signature/);
    const saved=ok(await read(settings(initial)));
    assert.equal(saved.profile.address,secretAddress);
    assert.equal((await read({event:'national-cre'})).status,403);
    assert.equal((await f.ownerPost('transfer-profile')).profile.address,'가상시 양도로 10');
    const sale=await f.sell(seller);
    const scope={...link,itemId:sale.itemId};
    const transaction=base+'/transfer';
    const view=who=>f.call(who,'GET',transaction+'?'+new URLSearchParams(scope));
    assert.equal((await view(anon)).status,403);
    const purchaser=()=>f.call(anon,'GET','/api/platform/buyer-shipping/transfer?'+new URLSearchParams({code:sale.buyerCode,itemId:sale.itemId}));
    assert.equal(ok(await purchaser()).counterparty,null);
    const first=ok(await view(f.owner));
    assert.equal(first.profile.address,secretAddress);
    assert.equal(first.remember,false);
    const confirm=state=>f.call(f.owner,'POST',transaction,{...scope,action:'profile',profile:state.profile,
        requestId:randomUUID(),shareConfirmed:true,sharingVersion:state.sharing.version,
        expectedRevision:state.profileRevision,registrationVersion:state.registrationVersion});
    const change=settings(saved);
    change.preferences.address='가상구 변경로 11';
    const current=ok(await read(change));
    assert.equal((await confirm(first)).status,409);
    assert.equal(ok(await purchaser()).counterparty,null);
    const last=ok(await view(f.owner));
    assert.equal(last.profile.address,change.preferences.address);
    ok(await confirm(last));
    assert.equal(ok(await purchaser()).counterparty.address,change.preferences.address);
    const separate='clab-second';
    await channel(f,separate);
    const directory=createVendorDirectory(f.repository);
    const company=await directory.profileFor(lab,seller.vendorId);
    await directory.attach(company.id,separate);
    assert.equal(ok(await read({event:separate})).profile.address,'');
    assert.equal((await f.ownerPost('transfer-profile')).profile.address,'가상시 양도로 10');
    assert.equal((await f.profile()).phone,'01000000004');
    const cleared=ok(await read({action:'forget',requestId:randomUUID(),confirmForget:true,expectedRevision:current.revision}));
    assert.equal(cleared.reusableUntil,null);
    assert.equal(cleared.profile.address,'');
    assert.equal(ok(await purchaser()).counterparty.address,change.preferences.address);
    assert.equal(ok(await view(f.owner)).profile.address,change.preferences.address);
    assert.equal((await f.ownerPost('transfer-profile')).profile.phone,'01000000008');
});

test('changing a CLAB contact through a link cannot hand the previous signer or approved transaction to the new phone',async t=>{
    const f=await createFixture();t.after(f.close);
    await channel(f,lab);
    const vendorId='independent',phone='01000000001',newPhone='01000000002';
    const bank={bankName:'가상은행',bankAccount:'10001000',bankHolder:'가상 업체'};
    await f.repository.upsertRecord(lab,'vendor',{id:vendorId,name:'가상 씨랩 전용',active:true,phone,...bank});
    const directory=createVendorDirectory(f.repository);
    await directory.enroll(lab,vendorId);
    await f.repository.upsertRecord(lab,'item',require('../tools/national-settlement-fixture.cjs').item('lot01',vendorId));
    const {code}=await admin(f,'POST','/channels/'+lab+'/vendor-checkout-link',{vendorId});
    const anon=f.client(),first=await f.login(phone),next=await f.login(newPhone);
    const link={code,event:lab};
    const shared=body=>f.call(anon,'POST',profile,{...link,...body}).then(ok);
    const preset=settings(await shared());
    await shared(preset);
    const scope={...link,itemId:'lot01'},url=base+'/transfer?'+new URLSearchParams(scope);
    const initial=ok(await f.call(first,'GET',url));
    const signature='data:image/png;base64,'+(await require('sharp')({create:{
        width:300,height:100,channels:4,background:'#222'
    }}).png().toBuffer()).toString('base64');
    const signed=ok(await f.call(first,'POST',base+'/transfer',{...scope,action:'profile',
        profile:{...initial.profile,address:'대표 전용 주소 99'},signature,remember:true,
        shareConfirmed:true,sharingVersion:initial.sharing.version,registrationVersion:initial.registrationVersion,
        expectedRevision:initial.profileRevision,requestId:randomUUID()}));
    assert.ok(signed.signature);
    assert.equal((await f.call(next,'GET',url)).status,403);
    const edit=async value=>f.call(anon,'POST',base+'/settings',{...link,...bank,phone:value,
        directoryRevision:(await directory.find(lab,vendorId)).directoryRevision}).then(ok);
    await edit(newPhone);
    assert.equal((await f.call(first,'GET',url)).status,403);
    const view=ok(await f.call(next,'GET',url));
    assert.equal(view.profileSaved,false);
    assert.equal(view.signature,'');
    assert.doesNotMatch(JSON.stringify(view),/대표 전용 주소/);
    assert.equal(view.profile.address,secretAddress);
    assert.equal((await shared()).profile.address,secretAddress);
    await edit(phone);
    f.restart();
    assert.equal(ok(await f.call(first,'GET',url)).signature,'');
});
