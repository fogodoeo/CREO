'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {createVendorDirectory}=require('../vendor-directory');
const {normalize}=require('../public/ong/instagram');
const {sanitizeRecord}=require('../platform-api');

async function social(t){
 const f=await createFixture();t.after(f.close);
 const phone='01000000001',owner=await f.login(phone);
 const registration=await f.post(owner,'register',{name:'연습가게',region:'인천',phone});
 assert.equal(registration.status,200,registration.body);
 const companyId=registration.json().id,dir=createVendorDirectory(f.repository);
 const read=async()=>{const response=await f.post(owner,'profile',{companyId});assert.equal(response.status,200);return response.json()};
 const save=(instagramId,revision,who=owner)=>f.post(who,'profile',{companyId,instagramId,revision,action:'instagram'});
 await read();
 return {f,dir,phone,owner,companyId,read,save};
}
test('Instagram handles, pasteboard links, clearing and invalid values are normalized identically on both paths',()=>{
 for(const [value,expected] of [
    ['  @Cre_Friend.2 ','cre_friend.2'],['@_1','_1'],['http://instagram.com/Na.Me#seen','na.me'],
    [' https://www.instagram.com/Trial.Profile_8/?igsh=discard#abc ','trial.profile_8'],
    ['m.instagram.com/account_1/','account_1'],['',''],['  ', ''],['A'.repeat(30),'a'.repeat(30)]
 ]){
   assert.equal(normalize(value),expected);
   assert.equal(sanitizeRecord('vendor',{instagramId:value}).instagramId,expected);
 }
 for(const v of [null,undefined,{},['test'],'@','@@x','..','no.','n..o','.hello','x y','a'.repeat(31),
    'https://example.com/wrong','https://instagram.com/reel/foo','instagram.com/Stories/','www.instagram.com/p/abc/',
    'instagram.com/example.com/other','x\\y','https://instagram.com.evil.test/user','<>','a\u200bb','javascript:alert(1)']){
    assert.throws(()=>normalize(v),e=>e.status===422);
 }
 assert.equal(sanitizeRecord('vendor',{name:'예전 양식'},{instagramId:'stale'}).instagramId,undefined);
});
test('optional Instagram saved with first bank profile survives restart and legacy edits on a linked event',async t=>{
 const {f,dir,owner,companyId,read,save}=await social(t);
 const current=await read();
 const bank={companyId,revision:current.revision,action:'bank',bankName:'체험은행',bankAccount:'000000',bankHolder:'예금주'};
 const bad=await f.post(owner,'profile',{...bank,instagramId:'not a username'});
 assert.equal(bad.status,422,bad.body);assert.equal((await read()).revision,current.revision);
 const valid=await f.post(owner,'profile',{...bank,instagramId:'https://www.instagram.com/Tea.Moon/?igsh=secret'});
 assert.equal(valid.status,200,valid.body);
 f.restart();
 const common=await dir.profileFor('national-cre',companyId);
 const member=await dir.attach(common.id,'linked-company');
 const x=await read();
 assert.equal(x.instagramId,'tea.moon');
 const edited=await save('@New_Store',x.revision);
 assert.equal(edited.status,200,edited.body);
 const linked=await dir.find('linked-company',member.vendorId);
 assert.equal(linked.instagramId,'new_store');
 const raw=await f.repository.getRecord('linked-company','vendor',member.vendorId);
 const legacy={...raw,address:'체험로 101'};delete legacy.instagramId;
 await dir.update('linked-company',sanitizeRecord('vendor',legacy,raw),linked.directoryRevision);
 const after=await read();
 assert.equal(after.instagramId,'new_store');
 assert.equal(after.bankAccount,bank.bankAccount);assert.equal(after.phone,x.phone);
 assert.equal((await save('',after.revision)).status,200);
 assert.equal((await dir.find('linked-company',member.vendorId)).instagramId,'');
 f.restart();assert.equal((await read()).instagramId,'');
});
test('a competing change cannot overwrite a newer account, and staff cannot claim the owner action',async t=>{
 const {f,owner,companyId,read,save}=await social(t);
 const staff=await f.login('01000000002');
 const join=await f.post(staff,'join',{companyId,name:'직원',sharingConsent:true});
 assert.equal((await f.post(owner,'join-response',{id:join.json().id,action:'approve'})).status,200);
 const v=await read();
 const concurrent=await Promise.all([save('store_1',v.revision),save('store_2',v.revision)]);
 assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
 const saved=await read();assert.ok(/^store_[12]$/.test(saved.instagramId));
 assert.equal((await save('unrelated',saved.revision,staff)).status,403);
 assert.equal((await save(null,saved.revision)).status,422);
 assert.equal((await save('x',v.revision)).status,409);
 f.restart();assert.equal((await read()).instagramId,saved.instagramId);
});
