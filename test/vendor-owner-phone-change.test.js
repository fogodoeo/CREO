'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const admin=(f,body)=>f.call(f.client(),body?'POST':'GET','/api/platform/national-vendor-directory',body,{'x-creo-admin':f.secret});
const directory=async(f,id)=>(await admin(f)).json().companies.find(c=>c.id===id);
const token=async(f,c,id)=>(await f.post(c,'select',{id})).json().token;
const entries=(f,c,t)=>f.call(c,'GET','/api/platform/vendor-entries?event=national-cre&token='+t);
async function setup(t){
 const f=await createFixture();t.after(f.close);f.owner=await f.login('01000000001');
 const register=async name=>{const r=await f.post(f.owner,'register',{name,region:'대구·경북',phone:'01000000001'});assert.equal(r.status,200,r.body);return r.json().id;};
 f.id=await register('번호 변경 업체');f.otherId=await register('유지 업체');
 f.change=async(overrides={})=>({action:'change-owner-phone',companyId:f.id,confirmName:'번호 변경 업체',previousPhone:'01000000001',loginPhone:'01000000002',expectedRevision:(await directory(f,f.id)).revision,requestId:randomUUID(),...overrides});
 return f;
}
test('admin phone rebind revokes only old company access, preserves business data, and requires verified new phone',async t=>{
 const f=await setup(t),old=await token(f,f.owner,f.id),other=await token(f,f.owner,f.otherId);
 const record=await f.repository.getRecord('national-cre','vendor',f.id),input=await f.change();
 const result=await admin(f,input);assert.equal(result.status,200,result.body);assert.equal(result.json().requiresClaim,true);
 assert.equal((await directory(f,f.id)).loginPhone,'01000000002');assert.equal((await directory(f,f.id)).claimed,false);
 assert.equal((await entries(f,f.owner,old)).status,401);assert.equal((await entries(f,f.owner,other)).status,200);
 assert.equal((await f.post(f.owner,'select',{id:f.id})).status,403);assert.equal((await f.post(f.owner,'claim',{id:f.id})).status,403);
 assert.deepEqual(await f.repository.getRecord('national-cre','vendor',f.id),record);
 f.restart();const next=await f.login('01000000002');
 assert.equal((await f.refresh(next)).json().companies.find(c=>c.id===f.id).canClaim,true);
 assert.equal((await f.post(next,'claim',{id:f.id})).status,200);
 assert.equal((await f.post(next,'profile',{companyId:f.id})).json().role,'owner');
 assert.equal((await entries(f,next,await token(f,next,f.id))).status,200);
 assert.equal((await admin(f,input)).json().duplicate,true);assert.equal((await directory(f,f.id)).claimed,true);
 // Returning to the original number cannot revive its previously issued token.
 const back=await f.change({previousPhone:'01000000002',loginPhone:'01000000001'});assert.equal((await admin(f,back)).status,200);
 assert.equal((await f.post(f.owner,'claim',{id:f.id})).status,200);assert.equal((await entries(f,f.owner,old)).status,401);
 assert.equal((await entries(f,f.owner,await token(f,f.owner,f.id))).status,200);
});
test('parallel duplicates have one durable change, stale/conflicting/reused requests cannot overwrite it',async t=>{
 const f=await setup(t),input=await f.change();
 const results=await Promise.all([admin(f,input),admin(f,input)]);assert.ok(results.every(r=>r.status===200),results.map(r=>r.body).join('\n'));
 assert.equal(results.filter(r=>r.json().duplicate).length,1);assert.equal((await directory(f,f.id)).revision,input.expectedRevision+1);
 assert.equal((await admin(f,{...input,loginPhone:'01000000003'})).status,409);
 assert.equal((await admin(f,{...input,requestId:randomUUID(),loginPhone:'01000000003'})).status,409);
 f.restart();assert.equal((await admin(f,input)).json().duplicate,true);
});
test('admin authentication, CSRF, exact identity and storage failure all fail closed',async t=>{
 const f=await setup(t),input=await f.change(),before=await directory(f,f.id);
 assert.equal((await f.call(f.owner,'POST','/api/platform/national-vendor-directory',input)).status,401);
 assert.equal((await f.call(f.client(),'POST','/api/platform/national-vendor-directory',input,{'x-creo-admin':f.secret,origin:'https://evil.invalid'})).status,403);
 assert.equal((await admin(f,{...input,confirmName:'다른 업체'})).status,409);
 assert.equal((await admin(f,{...input,previousPhone:'01000000009'})).status,409);
 assert.equal((await admin(f,{...input,loginPhone:'1234'})).status,422);
 f.repository.db.exec("CREATE TRIGGER reject_owner_change BEFORE UPDATE ON platform_kv WHEN NEW.key = 'creo_vendor_access_v1::directory' BEGIN SELECT RAISE(ABORT,'isolated change failure'); END");
 assert.ok((await admin(f,input)).status>=500);assert.deepEqual(await directory(f,f.id),before);
 f.repository.db.exec('DROP TRIGGER reject_owner_change');assert.equal((await admin(f,input)).status,200);
});
test('existing staff remains staff during rebind, and verified target staff can become owner',async t=>{
 const f=await setup(t),next=await f.login('01000000002'),staff=await f.login('01000000003');
 for(const c of [next,staff]){
  const r=await f.post(c,'join',{companyId:f.id,name:'직원',sharingConsent:true});assert.equal(r.status,200,r.body);
  assert.equal((await f.post(f.owner,'join-response',{id:r.json().id,action:'approve'})).status,200);
 }
 const staffToken=await token(f,staff,f.id),nextToken=await token(f,next,f.id);
 assert.equal((await admin(f,await f.change())).status,200);
 const staffCompany=(await f.refresh(staff)).json().companies.find(c=>c.id===f.id);
 assert.equal(staffCompany.role,'staff');assert.equal(staffCompany.canClaim,false);
 assert.equal((await entries(f,staff,staffToken)).status,200);
 assert.equal((await f.post(staff,'claim',{id:f.id})).status,403);
 assert.equal((await f.post(next,'claim',{id:f.id})).status,200);
 assert.equal((await f.post(next,'profile',{companyId:f.id})).json().role,'owner');
 assert.equal((await entries(f,next,nextToken)).status,401);
 assert.equal((await entries(f,staff,staffToken)).status,200);
});
