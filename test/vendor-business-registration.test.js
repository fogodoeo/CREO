'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFixture}=require('../tools/vendor-portal-preview.cjs');
const {createVendorDirectory}=require('../vendor-directory');
const {normalizeBusinessRegistrationNumber}=require('../vendor-business-registration');
const {sanitizeRecord}=require('../platform-api');
const AUTH_KEY='creo_vendor_access_v1::directory',DIRECTORY_KEY='vendor_directory_v1';

async function fixture(t){
 const f=await createFixture();t.after(f.close);f.owner=await f.login('01000000001');
 const registered=await f.post(f.owner,'register',{name:'사업자 정보 테스트',region:'서울',phone:'01000000001'});assert.equal(registered.status,200,registered.body);f.id=registered.json().id;
 f.profile=async(client=f.owner,id=f.id)=>{const r=await f.post(client,'profile',{companyId:id});assert.equal(r.status,200,r.body);return r.json();};
 f.save=(businessRegistrationNumber,revision,client=f.owner,id=f.id)=>f.post(client,'profile',{companyId:id,action:'business-registration',businessRegistrationNumber,revision});
 f.directory=createVendorDirectory(f.repository);await f.profile();return f;
}

test('business registration normalization accepts formatting and clearing, without asserting public authenticity',()=>{
 for(const value of ['1234567890','123-45-67890',' 123 - 45 - 67890 ','123\t45\n67890'])assert.equal(normalizeBusinessRegistrationNumber(value),'1234567890');
 assert.equal(normalizeBusinessRegistrationNumber('001-23-45678'),'0012345678');
 assert.equal(normalizeBusinessRegistrationNumber('  '),'');
 for(const value of [undefined,null,1234567890,{},'123456789','12345678901','123-45-6789A','123/45/67890','１２３４５６７８９０'])assert.throws(()=>normalizeBusinessRegistrationNumber(value),e=>e.status===422);
 const current={businessRegistrationNumber:'1234567890'};
 assert.equal(sanitizeRecord('vendor',{name:'업체'},current).businessRegistrationNumber,undefined,'omission must not copy a possibly stale channel-local value');
 assert.equal(sanitizeRecord('vendor',{businessRegistrationNumber:'001-23-45678'},current).businessRegistrationNumber,'0012345678');
 assert.equal(sanitizeRecord('vendor',{businessRegistrationNumber:''},current).businessRegistrationNumber,'');
 assert.equal(sanitizeRecord('vendor',{name:'기존 양식'}).businessRegistrationNumber,undefined);
 assert.throws(()=>sanitizeRecord('vendor',{businessRegistrationNumber:'invalid'}),e=>e.status===422);
});

test('owner saves and clears one common business number across memberships and restart without changing historical transactions or login',async t=>{
 const f=await fixture(t),p=await f.profile();assert.equal(p.businessRegistrationNumber,'');
 const common=await f.directory.profileFor('national-cre',f.id),other=await f.directory.attach(common.id,'other-auction');
 const current=await f.profile(),vendorBefore=await f.directory.find('national-cre',f.id),authBefore=await f.repository.getRowsByKeys([AUTH_KEY]);
 for(const [type,row]of [['item',{id:'history-item',vendorId:other.vendorId,status:'sold',soldPrice:125000,name:'A01'}],['shipment',{id:'history-shipment',vendorId:other.vendorId,itemId:'history-item',paymentStatus:'paid',bankSnapshot:{bankName:'가상은행',bankAccount:'000000',bankHolder:'가상 예금주'}}],['archive',{id:'history-archive',name:'지난 경매',items:[{id:'history-item',soldPrice:125000}]}]])await f.repository.upsertRecord('other-auction',type,row);
 const history=await Promise.all(['item','shipment','archive'].map(type=>f.repository.listRecords('other-auction',type)));
 const result=await f.save('123-45-67890',current.revision);assert.equal(result.status,200,result.body);f.restart();
 assert.equal((await f.profile()).businessRegistrationNumber,'1234567890');assert.equal((await createVendorDirectory(f.repository).find('other-auction',other.vendorId)).businessRegistrationNumber,'1234567890');
 assert.deepEqual(await f.repository.getRowsByKeys([AUTH_KEY]),authBefore);assert.equal((await f.refresh(f.owner)).json().phone,'01000000001');
 const after=await f.directory.find('national-cre',f.id);for(const key of ['phone','inquiryPhone','inquiryPhoneMode','bankName','bankAccount','bankHolder','name','address','broadcastRegion'])assert.equal(after[key],vendorBefore[key],key);
 assert.deepEqual(await Promise.all(['item','shipment','archive'].map(type=>f.repository.listRecords('other-auction',type))),history);
 assert.equal((await f.repository.listRecords('national-cre','notification')).length,0);
 const latest=await f.profile();assert.equal((await f.save('',latest.revision)).status,200);f.restart();assert.equal((await f.profile()).businessRegistrationNumber,'');assert.equal((await f.directory.find('other-auction',other.vendorId)).businessRegistrationNumber,'');
});

test('business number is owner-only: staff, other owners, expired sessions and wrong CSRF cannot save or read it',async t=>{
 const f=await fixture(t),p=await f.profile();assert.equal((await f.save('1234567890',p.revision)).status,200);
 const staff=await f.login('01000000002'),join=(await f.post(staff,'join',{companyId:f.id,name:'가상 직원',sharingConsent:true})).json();assert.equal((await f.post(f.owner,'join-response',{id:join.id,action:'approve'})).status,200);
 const current=await f.profile(),before=await f.repository.getRowsByKeys([DIRECTORY_KEY]);assert.equal((await f.profile(staff)).businessRegistrationNumber,undefined);
 assert.equal((await f.save('0012345678',current.revision,staff)).status,403);
 const stranger=await f.login('01000000003');assert.equal((await f.save('0012345678',current.revision,stranger)).status,403);assert.equal((await f.post(stranger,'profile',{companyId:f.id})).status,403);
 assert.equal((await f.call(f.owner,'POST','/api/platform/vendor-access/profile',{companyId:f.id,action:'business-registration',businessRegistrationNumber:'0012345678',revision:current.revision},{'x-vendor-csrf':'bad'})).status,403);
 const anonymous=f.client();await f.refresh(anonymous);assert.equal((await f.save('0012345678',current.revision,anonymous)).status,401);assert.deepEqual(await f.repository.getRowsByKeys([DIRECTORY_KEY]),before);
 f.advance(31*86400000);await f.refresh(f.owner);assert.equal((await f.save('0012345678',current.revision)).status,401);
});

test('invalid or missing business registration input never modifies the saved number or revision',async t=>{
 const f=await fixture(t),p=await f.profile();assert.equal((await f.save('1234567890',p.revision)).status,200);const latest=await f.profile(),before=await f.repository.getRowsByKeys([DIRECTORY_KEY]);
 for(const invalid of [undefined,null,1234567890,{},'123456789','12345678901','12345e7890']){const r=await f.save(invalid,latest.revision);assert.equal(r.status,422,r.body);}
 assert.deepEqual(await f.repository.getRowsByKeys([DIRECTORY_KEY]),before);assert.equal((await f.profile()).businessRegistrationNumber,'1234567890');
});

test('concurrent and repeated business edits respect shared revision; another channel cannot overwrite stale values',async t=>{
 const f=await fixture(t),p=await f.directory.profileFor('national-cre',f.id),other=await f.directory.attach(p.id,'another-auction'),snapshot=await f.profile(),otherBefore=await f.directory.find('another-auction',other.vendorId);
 const results=await Promise.all([f.save('1234567890',snapshot.revision),f.save('0012345678',snapshot.revision)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const saved=(await f.profile()).businessRegistrationNumber;assert.ok(['1234567890','0012345678'].includes(saved));assert.equal((await f.save(saved,snapshot.revision)).status,409);
 await assert.rejects(f.directory.update('another-auction',{...otherBefore,businessRegistrationNumber:'1111122222'},otherBefore.directoryRevision),e=>e.status===409);assert.equal((await f.profile()).businessRegistrationNumber,saved);
});

test('the same registered company number is allowed for separate businesses and never grants or merges ownership',async t=>{
 const f=await fixture(t),otherOwner=await f.login('01000000002'),r=await f.post(otherOwner,'register',{name:'다른 업체',region:'서울',phone:'01000000002'});assert.equal(r.status,200,r.body);const id=r.json().id;
 for(const [client,key]of [[f.owner,f.id],[otherOwner,id]]){const p=await f.profile(client,key);assert.equal((await f.save('1234567890',p.revision,client,key)).status,200);}
 const first=await f.directory.profileFor('national-cre',f.id),second=await f.directory.profileFor('national-cre',id);assert.notEqual(first.id,second.id);assert.equal(first.info.businessRegistrationNumber,second.info.businessRegistrationNumber);
 assert.equal((await f.post(otherOwner,'profile',{companyId:f.id})).status,403);assert.equal((await f.post(f.owner,'profile',{companyId:id})).status,403);
});

test('legacy admin forms preserve the authoritative business number across channels and for unlinked vendors',async t=>{
 const f=await fixture(t),p=await f.profile();assert.equal((await f.save('1234567890',p.revision)).status,200);
 const common=await f.directory.profileFor('national-cre',f.id),other=await f.directory.attach(common.id,'other-auction');
 const latest=await f.profile();assert.equal((await f.save('0012345678',latest.revision)).status,200);
 const raw=await f.repository.getRecord('other-auction','vendor',other.vendorId),shared=await f.directory.find('other-auction',other.vendorId);assert.equal(raw.businessRegistrationNumber,'1234567890');assert.equal(shared.businessRegistrationNumber,'0012345678');
 const legacyForm={...raw,phone:'01000000005',directoryRevision:shared.directoryRevision};delete legacyForm.businessRegistrationNumber;
 await f.directory.update('other-auction',sanitizeRecord('vendor',legacyForm,raw),legacyForm.directoryRevision);
 assert.equal((await f.profile()).businessRegistrationNumber,'0012345678');assert.equal((await f.directory.find('other-auction',other.vendorId)).phone,'01000000005');
 await f.repository.upsertRecord('legacy','vendor',{id:'unlinked',name:'기존 업체',businessRegistrationNumber:'1234567890'});
 const unlinked=await f.repository.getRecord('legacy','vendor','unlinked');await f.directory.update('legacy',sanitizeRecord('vendor',{id:'unlinked',name:'이름 수정'},unlinked),0);
 assert.equal((await f.directory.find('legacy','unlinked')).businessRegistrationNumber,'1234567890');
});

test('failed profile persistence does not publish an uncommitted business number and safely retries after restart',async t=>{
 const f=await fixture(t),p=await f.profile(),write=f.repository.upsertRows.bind(f.repository);let failOnce=true;
 f.repository.upsertRows=async rows=>{if(failOnce&&rows.some(r=>r.key===DIRECTORY_KEY&&JSON.parse(r.value).profiles.some(profile=>profile.info.businessRegistrationNumber==='1234567890'))){failOnce=false;throw Error('isolated profile failure');}return write(rows);};
 const failed=await f.save('1234567890',p.revision);assert.equal(failed.status,503,failed.body);f.repository.upsertRows=write;f.restart();
 const previous=await f.profile();assert.equal(previous.businessRegistrationNumber,'');assert.equal(previous.revision,p.revision);
 assert.equal((await f.save('1234567890',previous.revision)).status,200);f.restart();assert.equal((await f.profile()).businessRegistrationNumber,'1234567890');
});

test('public broadcast exposes neither business number nor the private profile field',async t=>{
 const f=await fixture(t),p=await f.profile();assert.equal((await f.save('1234567890',p.revision)).status,200);
 await f.repository.upsertRecord('national-cre','item',{id:'broadcast-item',name:'A01',vendorId:f.id,status:'live',lotNumber:1});
 await f.repository.upsertRecord('national-cre','setting',{id:'broadcast',mode:'live',activeItemId:'broadcast-item'});
 for(const page of [1,2,3]){const r=await f.call(f.client(),'GET','/api/platform/channels/national-cre/broadcast?page='+page);assert.equal(r.status,200,r.body);assert.equal(r.body.includes('businessRegistrationNumber'),false);assert.equal(r.body.includes('1234567890'),false);}
});
