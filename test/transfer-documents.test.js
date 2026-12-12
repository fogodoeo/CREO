'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),sharp=require('sharp');
const {createTransferDocuments}=require('../transfer-documents');
function fixture(){const rows=new Map();let failed=false;const repository={getRowsByKeys:async keys=>keys.filter(k=>rows.has(k)).map(key=>({key,value:rows.get(key)})),upsertRows:async values=>{if(failed)throw Error('injected storage failure');for(const r of values)rows.set(r.key,r.value);}};const renders=[],build=()=>createTransferDocuments({repository,secret:'isolated-transfer-test-secret',renderPdf:async record=>{renders.push(record);return Buffer.from('%PDF synthetic');}});return {rows,build,renders,fail:value=>failed=value};}
const vendor={role:'vendor',buyerSubject:'buyer:phone1',vendorSubject:'vendor:company1',identity:'sale1',channelId:'test',item:{id:'a1',status:'sold',name:'synthetic'},defaults:{name:'not verified'}};
const buyer={...vendor,role:'buyer'};
const person=name=>({name,phone:'01000000001',address:'가상시 테스트로 10'});
async function png(){return 'data:image/png;base64,'+(await sharp({create:{width:300,height:100,channels:4,background:'#111111'}}).png().toBuffer()).toString('base64');}
async function profile(service,context,name,extra={}){return service.save(context,{requestId:'profile-save-'+Buffer.from(name).toString('base64url'),expectedRevision:0,profile:person(name),signature:await png(),...extra});}
const details=sourceVersion=>({requestId:'document-create-00001',sourceVersion,date:'2026-12-15',scientificName:'Correlophus ciliatus',purpose:'반려 사육',reason:'매매',useSignature:true});
test('encrypted profiles, own signatures only, separate role snapshots and restart',async()=>{const f=fixture(),s=f.build();await profile(s,vendor,'판매자');const b=await profile(s,buyer,'구매자');assert.equal(b.counterparty.name,'판매자');assert.equal(b.counterparty.signature,undefined);await s.create(buyer,details(b.sourceVersion));assert.deepEqual(Object.keys(f.renders.at(-1).signatures),['buyer']);const v=await s.view(vendor);assert.equal(v.document,null);await s.create(vendor,details(v.sourceVersion));assert.deepEqual(Object.keys(f.renders.at(-1).signatures),['vendor']);assert.equal(f.renders.at(-1).role,'vendor');assert.equal([...f.rows.values()].join('').includes('구매자'),false);assert.equal([...f.rows.values()].join('').includes('data:image'),false);await s.save(buyer,{requestId:'profile-next-00001',expectedRevision:1,profile:person('새 이름')});const next=f.build();assert.equal((await next.view(buyer)).profile.name,'새 이름');await next.pdf(buyer);assert.equal(f.renders.at(-1).parties.buyer.name,'구매자');assert.equal((await next.view({...buyer,identity:'sale2'})).document,null);});
test('duplicate requests, concurrent stale profiles, source conflict, failed persistence',async()=>{const f=fixture(),s=f.build();const body={requestId:'same-profile-0001',expectedRevision:0,profile:person('A'),signature:await png()};const results=await Promise.all([s.save(buyer,body),s.save(buyer,body)]);assert.equal(results.filter(r=>r.duplicate).length,1);await assert.rejects(s.save(buyer,{...body,profile:person('B')}),e=>e.status===409);await profile(s,vendor,'V');const view=await s.view(buyer);await s.save(vendor,{requestId:'vendor-edit-0001',expectedRevision:1,profile:person('V2')});await assert.rejects(s.create(buyer,details(view.sourceVersion)),e=>e.status===409);f.fail(true);await assert.rejects(s.save(buyer,{requestId:'failure-save-001',expectedRevision:1,profile:person('C')}));f.fail(false);assert.equal((await s.view(buyer)).profile.name,'A');await s.save(buyer,{requestId:'failure-save-001',expectedRevision:1,profile:person('C')});const current=await s.view(buyer),body2=details(current.sourceVersion);const created=await Promise.all([s.create(buyer,body2),s.create(buyer,body2)]);assert.equal(created.filter(r=>r.duplicate).length,1);});
test('refuses missing consent/signature, blank drawing, noncrest species, unsold and wrong identity',async()=>{const f=fixture(),s=f.build();const blank='data:image/png;base64,'+(await sharp({create:{width:100,height:30,channels:4,background:'#ffffff'}}).png().toBuffer()).toString('base64');await assert.rejects(profile(s,buyer,'B',{signature:blank}),e=>e.status===422);await profile(s,buyer,'B');await profile(s,vendor,'V');const v=await s.view(buyer);await assert.rejects(s.create(buyer,{...details(v.sourceVersion),useSignature:false}),e=>e.status===422);await assert.rejects(s.create(buyer,{...details(v.sourceVersion),scientificName:'Other species'}),e=>e.status===422);await assert.rejects(s.create({...buyer,item:{...buyer.item,status:'ready'}},details(v.sourceVersion)),e=>e.status===409);await s.create(buyer,details(v.sourceVersion));await assert.rejects(s.pdf({...buyer,buyerSubject:'buyer:other'}),e=>e.status===403);await assert.rejects(s.save({...buyer,readOnly:true},{requestId:'archived-save-001',profile:person('C')}),e=>e.status===409);});

test('source binds the reviewed role, lot and both subjects even at matching profile revisions', async () => {
 const f=fixture(), s=f.build();
 await profile(s,vendor,'업체');
 await profile(s,buyer,'낙찰자');
 const replacement={...vendor,vendorSubject:'vendor:company2'};
 await profile(s,replacement,'다른 업체');
 const reviewed=details((await s.view(buyer)).sourceVersion);
 for(const changed of [vendor,{...buyer,vendorSubject:replacement.vendorSubject},
  {...buyer,item:{...buyer.item,name:'다른 개체'}},{...buyer,channelId:'other'}]){
  await assert.rejects(s.create(changed,reviewed),{status:409});
 }
 assert.equal(f.renders.length,0);
 const [first,second]=await Promise.allSettled([
  s.create(buyer,reviewed),f.build().create(buyer,{...reviewed,requestId:'concurrent-request-02'})
 ]);
 assert.equal(first.status,'fulfilled');
 assert.equal(second.reason.status,409);
 assert.equal(f.renders.length,1);
});

test('directory fields supersede an old form privately until confirmed, retaining only the original signer and issued snapshots', async () => {
 const f=fixture(), s=f.build();
 const legacy=await profile(s,vendor,'기존 신고 상호');
 const b=await profile(s,buyer,'기존 낙찰자');
 await s.create(buyer,details(b.sourceVersion));
 const registeredProfile={name:'  등록 업체 ',phone:'+82 10-0000-0008',address:'새 등록 주소 10'};
 const v={...vendor,registeredProfile}, purchaser={...buyer,registeredProfile};
 const before=f.rows.size, pending=await s.view(v), waiting=await s.view(purchaser);
 assert.deepEqual(pending.profile,{name:'등록 업체',phone:'01000000008',address:'새 등록 주소 10'});
 assert.deepEqual(pending.profile,pending.registeredProfile);
 assert.equal(pending.profileSaved,false);
 assert.equal(pending.registrationChanged,true);
 assert.equal(pending.signature,legacy.signature);
 assert.equal(waiting.counterparty,null);
 assert.equal(waiting.ready,false);
 assert.equal(waiting.document.parties.vendor.name,'기존 신고 상호');
 assert.doesNotMatch(JSON.stringify(waiting),/registeredProfile|profileOverrides|registrationVersion|새 등록 주소|01000000008/);
 assert.equal(f.rows.size,before);
 await assert.rejects(s.create(purchaser,{...details(waiting.sourceVersion),requestId:'unapproved-new-form'}),{status:409});
 await assert.rejects(s.create(v,details(pending.sourceVersion)),{status:409});
 const confirmation={requestId:'confirm-registration',expectedRevision:1,profile:pending.profile,registrationVersion:pending.registrationVersion};
 await assert.rejects(s.save({...v,registeredProfile:{...registeredProfile,address:'이후 변경 주소'}},confirmation),{status:409});
 const confirmed=await s.save(v,confirmation);
 assert.equal(confirmed.profileSaved,true);
 assert.equal(confirmed.registrationChanged,false);
 assert.equal(confirmed.signature,legacy.signature);
 assert.equal(f.renders.length,1,'a profile change must not create another document');
 const next=f.build();
 assert.deepEqual((await next.view(purchaser)).counterparty,pending.profile);
 await next.pdf(purchaser,1);
 assert.equal(f.renders.at(-1).parties.vendor.name,'기존 신고 상호');
 await assert.rejects(next.create(v,{...details(confirmed.sourceVersion),useSignature:false}),{status:422});
 await next.create(v,details(confirmed.sourceVersion));
 assert.deepEqual(f.renders.at(-1).parties.vendor,pending.profile);
 assert.deepEqual(f.renders.at(-1).signatures,{vendor:legacy.signature});
});

test('manual overrides are per field, absent registration values use saved fallbacks, and restoring a registered value resumes updates',async()=>{
 const f=fixture(),s=f.build();
 const initial={...vendor,registeredProfile:{name:'상호',phone:'010-0000-0002',address:''}};
 const first=await s.view(initial);
 assert.equal(first.profile.address,'');
 const saved=await s.save(initial,{requestId:'custom-phone-fallback',expectedRevision:0,registrationVersion:first.registrationVersion,
  profile:{name:'상호',phone:'01000000003',address:'직접 입력 주소'},signature:await png()});
 assert.deepEqual(saved.profileOverrides,['phone']);
 assert.equal(saved.profile.address,'직접 입력 주소');
 const changed={...initial,registeredProfile:{name:'변경 상호',phone:'01000000004',address:'등록 주소 11'}};
 const next=f.build(),verify=await next.view(changed);
 assert.deepEqual(verify.profile,{name:'변경 상호',phone:'01000000003',address:'등록 주소 11'});
 assert.equal(verify.profileSaved,false);
 assert.equal(verify.signature,saved.signature);
 await assert.rejects(next.save(changed,{requestId:'outdated-client-request',expectedRevision:1,profile:saved.profile}),{status:409});
 const restored=await next.save(changed,{requestId:'restore-all-registered',expectedRevision:1,registrationVersion:verify.registrationVersion,profile:verify.registeredProfile});
 assert.deepEqual(restored.profileOverrides,[]);
 assert.equal(restored.profile.phone,'01000000004');
 const latest=await next.view({...changed,registeredProfile:{...changed.registeredProfile,phone:'01000000005'}});
 assert.equal(latest.profile.phone,'01000000005');
 assert.equal(latest.registrationChanged,true);
 assert.equal(latest.signature,saved.signature);
 assert.equal(f.renders.length,0);
});

test('reissuing preserves the original signed revision for an ambiguous retry and validates each download', async () => {
 const f=fixture(), s=f.build();
 await profile(s,vendor,'업체');
 const original=await profile(s,buyer,'이전 이름'), request=details(original.sourceVersion);
 const first=await s.create(buyer,request);
 assert.equal(first.issuedRevision,1);
 const edited=await s.save(buyer,{requestId:'edit-profile-002',expectedRevision:1,profile:person('새 이름')});
 assert.equal(edited.signature,original.signature);
 const second=await s.create(buyer,{...details(edited.sourceVersion),requestId:'reissued-document-002',reason:'다른 사유'});
 assert.equal(second.issuedRevision,2);
 const next=f.build(), replay=await next.create(buyer,request);
 assert.equal(replay.duplicate,true);
 assert.equal(replay.issuedRevision,1);
 assert.equal(replay.document.revision,2);
 const renamed={...buyer,item:{...buyer.item,name:'later'}};
 const file=await next.pdf(renamed,String(replay.issuedRevision));
 assert.equal(file.filename,'양수신고서_synthetic.pdf');
 assert.deepEqual(f.renders.at(-1).parties.buyer,original.profile);
 assert.deepEqual(f.renders.at(-1).signatures,{buyer:original.signature});
 assert.equal(f.renders.at(-1).reason,'매매');
 await next.pdf(renamed);
 assert.equal(f.renders.at(-1).parties.buyer.name,'새 이름');
 await assert.rejects(next.pdf(vendor,1),{status:404});
 await assert.rejects(next.pdf({...buyer,identity:'other-sale'},1),{status:404});
 for(const changed of [{buyerSubject:'buyer:other'},{vendorSubject:'vendor:other'},{channelId:'other'},{item:{...buyer.item,id:'a02'}}]){
  await assert.rejects(next.pdf({...buyer,...changed},1),{status:403});
 }
 for(const invalid of ['0','-1','2e0','1::revision::1','',Number.MAX_SAFE_INTEGER+1]){
  await assert.rejects(next.pdf(buyer,invalid),{status:422});
 }
 await assert.rejects(next.pdf(buyer,3),{status:404});
 await assert.rejects(next.create(buyer,{...request,reason:'changed'}),{status:409});
});

test('archived grants and downloads are independent of both current profiles and fail closed on a transplanted snapshot', async () => {
 const f=fixture(),s=f.build();
 await profile(s,vendor,'원래 업체');
 const b=await profile(s,buyer,'원래 낙찰자');
 await s.create(buyer,details(b.sourceVersion));
 await s.create(vendor,details((await s.view(vendor)).sourceVersion));
 const archive=await s.archivedContext({...buyer,vendorSubject:null});
 await assert.rejects(s.archivedContext({...buyer,buyerSubject:'buyer:other'}),{status:404});
 await assert.rejects(s.archivedContext(vendor),{status:403});
 for(const key of f.rows.keys())if(key.includes('::profile::'))f.rows.set(key,'corrupted');
 const next=f.build(),view=await next.view(archive);
 assert.equal(view.profile.name,'원래 낙찰자');
 assert.equal(view.profileRevision,0);
 assert.equal(view.signature,b.signature);
 assert.equal(view.counterparty.name,'원래 업체');
 assert.equal(view.counterparty.signature,undefined);
 await assert.rejects(next.view(buyer),{status:503});
 await next.pdf(buyer);
 await next.pdf(archive,1);
 await assert.rejects(next.pdf({...archive,role:'vendor'},1),{status:403});
 const revisions=[...f.rows.keys()].filter(k=>k.endsWith('::revision::1'));
 assert.equal(revisions.length,2);
 f.rows.set(revisions[0],f.rows.get(revisions[1]));
 await assert.rejects(next.pdf(archive,1),{status:503});
});

test('editable profile survives a missing or cleared signature but a fresh document requires own ink and consent', async () => {
 const f=fixture(),s=f.build();
 await profile(s,vendor,'업체');
 const only=await profile(s,buyer,'낙찰자',{signature:undefined});
 assert.equal(only.profileSaved,true);
 assert.equal(only.signature,'');
 await assert.rejects(s.create(buyer,details(only.sourceVersion)),{status:422});
 const signed=await s.save(buyer,{requestId:'only-signature-01',expectedRevision:1,profile:only.profile,signature:await png()});
 for(const useSignature of [false,undefined,1,'true']){
  await assert.rejects(s.create(buyer,{...details(signed.sourceVersion),useSignature}),{status:422});
 }
 await s.create(buyer,details(signed.sourceVersion));
 const cleared=await s.save(buyer,{requestId:'clear-signature-01',expectedRevision:2,profile:only.profile,signature:''});
 assert.equal(cleared.signature,'');
 await assert.rejects(s.create(buyer,{...details(cleared.sourceVersion),requestId:'new-document-002'}),{status:422});
 await s.pdf(buyer,1);
 assert.equal(f.renders.at(-1).signatures.buyer,signed.signature);
});

test('bad form values, unprintable glyphs and tiny marks never overwrite the profile or consume a request ID', async () => {
 const f=fixture(),s=f.build();
 const input={requestId:'reusable-invalid-01',expectedRevision:0,profile:person('가상 이름')};
 for(const profile of [null,{...input.profile,name:{}},{...input.profile,name:'\u200B'},{...input.profile,address:'주소😃'}]){
  await assert.rejects(s.save(buyer,{...input,profile}),{status:422});
 }
 const pixels=Buffer.alloc(20*20*3,255);
 pixels.fill(0,0,3);
 const tiny='data:image/png;base64,'+(await sharp(pixels,{raw:{width:20,height:20,channels:3}}).png().toBuffer()).toString('base64');
 await assert.rejects(s.save(buyer,{...input,signature:tiny}),{status:422});
 assert.equal(f.rows.size,0);
 assert.equal((await s.save(buyer,input)).profileRevision,1);
});
