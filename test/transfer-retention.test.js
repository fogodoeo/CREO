'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const sharp=require('sharp');
const {SQLitePlatformRepository}=require('../sqlite-platform-repository');
const {SupabaseConfigRepository}=require('../platform-repository');
const {createTransferDocuments}=require('../transfer-documents');
const {ROOT,anniversary,visible}=require('../transfer-retention');

const initial=Date.parse('2026-12-13T08:30:00+09:00'),year=Date.parse('2027-12-13T08:30:00+09:00');
const buyer={role:'buyer',channelId:'synthetic',identity:'p1',vendorSubject:'seller1',buyerSubject:'customer1',
 item:{id:'one',name:'A01',status:'sold'}};
const vendor={...buyer,role:'vendor'};
const another={...buyer,identity:'p2',vendorSubject:'seller2',item:{...buyer.item,id:'two'}};
const party={name:'가상인',phone:'0212345678',address:'테스트 주소 12'};
const directory={...vendor,registeredProfile:{...party,phone:'01000000004'}};
const issue=(state,id)=>({sourceVersion:state.sourceVersion,requestId:id,date:'2026-12-15',
 scientificName:'Correlophus ciliatus',purpose:'반려 사육',reason:'매매',useSignature:true});
async function setup(t){
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'creo-ttl-'));
 const opts={dataDir,startWorker:false,adminSecret:'isolated-retention-fixture'};
 let date=initial,repository=new SQLitePlatformRepository(opts),renders=[];
 const signature='data:image/png;base64,'+(await sharp({create:{width:200,height:90,channels:4,background:'#121212'}}).png().toBuffer()).toString('base64');
 const service=(db=repository)=>createTransferDocuments({repository:db,now:()=>date,secret:opts.adminSecret,
  renderPdf:async r=>{renders.push(r);return Buffer.from('%PDF sample');}});
 t.after(()=>{repository.close();fs.rmSync(dataDir,{recursive:true,force:true});});
 const body={profile:party,signature,expectedRevision:0,requestId:'save-transfer-example01',remember:true};
 return {set:stamp=>{date=stamp;},service,body,opts,renders,
  restart(){repository.close();repository=new SQLitePlatformRepository(opts);return service();},
  get db(){return repository;},
  async contents(type){return (await repository.scanRowsByPrefix(ROOT+type+'::',{limit:100})).rows;}};
}
test('one calendar year uses Korean local dates, handles Feb 29, and reads legacy updatedAt without refreshing it',()=>{
 const date=s=>Date.parse(s+'+09:00');
 assert.equal(anniversary(date('2028-02-29T00:30:00')),date('2029-02-28T00:30:00'));
 assert.equal(anniversary(date('2027-03-01T00:30:00')),date('2028-03-01T00:30:00'));
 const profile={updatedAt:initial,revision:4,party};
 assert.equal(visible(ROOT+'profile::profile1',profile,year-1),profile);
 assert.deepEqual(visible(ROOT+'profile::profile1',profile,year),{revision:5});
 assert.equal(visible(ROOT+'document::snapshot',profile,year),profile);
});
test('expired defaults, signatures and unissued shares are unavailable immediately, but issued revisions survive physical cleanup and restart',async t=>{
 const f=await setup(t),s=f.service();
 await s.save(vendor,f.body);
 const saved=await s.save(buyer,f.body);
 const form=issue(saved,'create-document-001');
 await s.create(buyer,form);
 assert.equal((await s.view(another)).reusableUntil,year);
 const docs=await f.contents('document'),raw=await f.contents('profile');
 assert.equal(docs.length,2);
 f.set(year-1);
 assert.equal((await s.view(another)).profile.address,party.address);
 assert.ok((await s.pdf(buyer,1)).bytes.length);
 assert.equal((await s.create(buyer,form)).duplicate,true);
 assert.equal((await s.save(buyer,f.body)).duplicate,true);
 f.set(year);
 const expired=await s.view(buyer);
 assert.equal(expired.reusableUntil,null);
 assert.equal(expired.signature,'');assert.equal(expired.counterparty,null);
 assert.equal(expired.profile.address,'');assert.equal(expired.profileRevision,2);
 assert.equal(expired.document.revision,1);
 assert.equal((await s.view(another)).hasReusable,false);
 await assert.rejects(s.save(buyer,{...f.body,expectedRevision:1,requestId:'stale-request-001'}),{status:409});
 const [a,b]=await Promise.all([s.cleanupExpired(),s.cleanupExpired()]);
 assert.equal(a.cleared,2);assert.deepEqual(a,b);
 assert.equal((await s.cleanupExpired()).cleared,2);
 assert.equal((await s.cleanupExpired()).cleared,2);
 assert.equal((await s.cleanupExpired()).scanned,0);
 assert.equal((await f.contents('sale-party')).length,0);
 assert.equal((await f.contents('ink')).length,0);
 const after=await f.contents('profile');
 assert.ok(after.every((r,i)=>r.value.length<raw[i].value.length));
 const next=f.restart();
 assert.equal((await next.view(buyer)).profileRevision,2);
 assert.ok((await next.pdf(buyer,1)).bytes.length);
 assert.deepEqual(f.renders.at(-1).parties.buyer,party);
 assert.ok(f.renders.at(-1).signatures.buyer);
 assert.deepEqual(await f.contents('document'),docs);
 assert.equal((await next.save(another,{...f.body,expectedRevision:2,requestId:'reenter-after-expire'})).profileRevision,3);
});
test('an unrelated one-time form, a refused submission and a failed write do not extend saved data',async t=>{
 const f=await setup(t),s=f.service();
 await s.save(buyer,f.body);
 f.set(year-1000);
 const once={...f.body,remember:false,profile:{...party,address:'이번 거래 주소'},requestId:'one-time-profile-01',expectedRevision:1};
 await s.save(another,once);
 assert.equal((await s.view(another)).reusableUntil,year);
 await assert.rejects(s.save(buyer,{...f.body,requestId:'stale-profile-002',expectedRevision:1}),{status:409});
 await assert.rejects(s.save({...buyer,commitRows:async()=>{throw Error('simulated write failure');}},
  {...f.body,requestId:'failed-write-003',expectedRevision:2}),/simulated write failure/);
 f.set(year);
 assert.equal((await s.view(buyer)).hasReusable,false);
 const active=await s.view(another);
 assert.equal(active.profile.address,once.profile.address);assert.ok(active.signature);
 assert.equal(active.reusableUntil,null);
});
test('new issuance by the signer refreshes matching saved data only, never a different person or a previously superseded default',async t=>{
 const f=await setup(t),s=f.service();
 await s.save(vendor,f.body);
 await s.save(buyer,f.body);
 f.set(year-3600000);
 const state=await s.create(buyer,issue(await s.view(buyer),'separate-filing-01'));
 assert.equal(state.reusableUntil,anniversary(year-3600000));
 f.set(year);
 assert.equal((await s.view(vendor)).reusableUntil,null);
 assert.equal((await s.view(buyer)).counterparty,null);
 assert.equal((await s.view(another)).reusableUntil,state.reusableUntil);
 assert.deepEqual((await s.view(buyer)).document.parties.vendor,party);
});
test('automatic seller information is bounded by sale ownership, activation, broadcast date and one year',async t=>{
 const f=await setup(t),s=f.service();
 const settings=async body=>(await s.preparePreferences(body))(directory);
 const before=await settings();
 const posted=await settings({action:'register',permitStatus:'none',preferences:{phone:party.phone},requestId:'registration-window-01',
  expectedRevision:0,registrationVersion:before.registrationVersion,provisionNotice:before.provisionNotice});
 const context={...buyer,registeredProfile:directory.registeredProfile,activeSale:true,broadcastDate:'2026-12-13'};
 assert.equal(posted.registeredForSales,true);
 assert.deepEqual((await s.view(context)).counterparty,party);
 for(const change of [{activeSale:false},{broadcastDate:'2026-12-12'},{filingEpoch:2},{vendorSubject:'other'},
  {presetSubject:'clab-preset:other',presetEpoch:7}])
  assert.equal((await s.view({...context,...change})).counterparty,null);
 f.set(year-1);
 assert.deepEqual((await s.view(context)).counterparty,party);
 f.set(year);
 assert.equal((await s.view(context)).counterparty,null);
 assert.equal((await settings()).registeredForSales,false);
 assert.equal((await f.restart().view(context)).counterparty,null);
});
test('seller withdrawal concurrent with a register save cannot be resurrected by a pending buyer snapshot',async t=>{
 const f=await setup(t),s=f.service();
 const settings=async body=>(await s.preparePreferences(body))(directory);
 const before=await settings();
 const posted=await settings({action:'register',permitStatus:'none',preferences:{phone:party.phone},requestId:'registration-window-02',
  expectedRevision:0,registrationVersion:before.registrationVersion,provisionNotice:before.provisionNotice});
 let writes=0;
 const context={...buyer,activeSale:true,registeredProfile:directory.registeredProfile,
  commitRows:async(rows,validate)=>{
   await settings({action:'forget',confirmForget:true,expectedRevision:posted.revision,requestId:'withdraw-registration'});
   await validate();
   writes++;
   return f.db.upsertRows(rows);
  }};
 const first=await s.register.view([context]);
 assert.deepEqual(first.rows[0].vendor,party);
 const apply=await s.register.prepare({action:'save',requestId:'racing-buyer-001',profile:party,
  target:'missing',shareConfirmed:true,remember:true,expectedRevision:first.revision,sharingVersion:first.sharingVersion},'buyer');
 await assert.rejects(apply([context]),{status:409});
 const after=await s.register.view([context]);
 assert.equal(writes,0);
 assert.equal(after.rows[0].vendor,null);
 assert.equal(after.rows[0].buyer,null);
});
test('pre-sale vendor overrides expire independently of registration, including a concurrent renewal on a different SQLite connection',async t=>{
 const f=await setup(t),s=f.service();
 const settings=async(server,body)=> (await server.preparePreferences(body))(directory);
 const initialState=await settings(s);
 const payload={action:'save',preferences:{phone:party.phone},requestId:'vendor-expiry-001',expectedRevision:0,registrationVersion:initialState.registrationVersion};
 assert.equal((await settings(s,payload)).reusableUntil,year);
 f.set(year);
 const empty=await settings(s);
 assert.equal(empty.profile.phone,directory.registeredProfile.phone);
 assert.equal(empty.revision,2);
 await assert.rejects(settings(s,{...payload,requestId:'vendor-expiry-002',expectedRevision:1}),{status:409});
 const other=new SQLitePlatformRepository(f.opts);
 const swap=f.db.compareAndSwapRows.bind(f.db);
 f.db.compareAndSwapRows=async(...args)=>{
  await settings(f.service(other),{...payload,preferences:{phone:'0311234567'},expectedRevision:2,requestId:'vendor-override-003'});
  return swap(...args);
 };
 try{assert.equal((await s.cleanupExpired()).conflicts,1);}finally{other.close();}
 const actual=await settings(s);
 assert.equal(actual.profile.phone,'0311234567');assert.equal(actual.revision,3);
 assert.equal(actual.registeredProfile.phone,directory.registeredProfile.phone);
});
test('storage outage retries expiry without restoring stale values',async t=>{
 const f=await setup(t),s=f.service();
 await s.save(buyer,f.body);f.set(year);
 const swap=f.db.compareAndSwapRows.bind(f.db);
 f.db.compareAndSwapRows=async()=>{throw Error('transient storage fault');};
 await assert.rejects(s.cleanupExpired(),/storage fault/);
 assert.equal((await s.view(buyer)).hasReusable,false);
 f.db.compareAndSwapRows=swap;
 await s.cleanupExpired();await s.cleanupExpired();
 assert.equal((await s.cleanupExpired()).cleared,1);
});
test('direct storage only changes rows whose signed payload is still current and refuses an issued snapshot key',async()=>{
 const repo=new SupabaseConfigRepository({url:'https://example.invalid',key:'test',integritySecret:'isolated-test-key'});
 const key=ROOT+'profile::'+'A'.repeat(43),input={key,value:'test ciphertext'};
 let row=null,changes=0;
 repo.request=async(path,opts)=>{
  if(opts.method==='POST'){row=JSON.parse(opts.body)[0];return;}
  const q=new URL(path,'https://example.invalid/').searchParams;
  assert.equal(q.get('key'),'eq.'+key);assert.ok(!path.includes('ciphertext'));
  const expected=q.get('value').slice('like.*'.length).replaceAll('\\_','_');
  if(!row.value.endsWith(expected))return [];
  changes++;row.value=JSON.parse(opts.body).value;return [{key}];
 };
 await repo.upsertRows([input]);
 assert.equal(await repo.expireTransferRow(key,input.value,{key,value:'clean'}),true);
 assert.equal(await repo.expireTransferRow(key,input.value,{key,value:'retry'}),false);
 assert.equal(changes,1);
 await assert.rejects(repo.expireTransferRow(key.replace('profile','document'),input.value,{key,delete:true}));
});

test('existing approval stays national only until an explicit Ongdong2 promotion review, including after restart',async t=>{
 const f=await setup(t);
 let api=f.service();
 const context={...directory,vendorSubject:'vendor:shop'};
 const form=async args=>(await api.preparePreferences(args))(context);
 const state=await form(),license={...party,permitNumber:'제2026-456호'};
 const before={action:'register',permitStatus:'held',preferences:license,requestId:'permit-prior-program-only',
  expectedRevision:0,registrationVersion:state.registrationVersion,provisionNotice:state.provisionNotice};
 const first=await form(before);
 assert.equal(first.businessComplete,true);
 assert.equal(first.nationalOnly,true);
 api=f.restart();
 assert.deepEqual(await api.operatorPermitStatuses([context]),['held']);
 assert.deepEqual(await api.promotionalPermits([context],{national:true}),[license]);
 assert.deepEqual(await api.promotionalPermits([context],{national:false}),[null]);
 const review=await form();
 const submit={...before,expectedRevision:review.revision,requestId:'permit-general-review',
  preferences:{name:'비공개 이름',phone:'01000000111'},permitProfile:license,promotionNotice:review.promotionNotice};
 assert.ok(submit.promotionNotice);
 await assert.rejects(form({...submit,promotionNotice:'previous-media-agreement'}),{status:409});
 const scoped=await api.preparePreferences(submit);
 await assert.rejects(scoped({...context,clabPreset:true}),{status:403});
 const saved=await form(submit);
 assert.equal(saved.nationalOnly,undefined);
 assert.equal(saved.profile.phone,'01000000111');
 assert.equal((await form(submit)).duplicate,true);
 const {promotionNotice,...retry}=submit;
 await assert.rejects(form(retry),{status:409});
 api=f.restart();
 assert.deepEqual(await api.promotionalPermits([context]),[license]);
 assert.deepEqual(await api.promotionalPermits([context],{national:true}),[license]);
 assert.deepEqual(await api.promotionalPermits([{...context,clabPreset:true},another]),[null,null]);
 const remove=await form({...before,permitStatus:'none',preferences:party,requestId:'remove-general-permit',expectedRevision:saved.revision});
 assert.equal(remove.businessComplete,true);
 assert.deepEqual(await api.promotionalPermits([context]),[null]);
 assert.deepEqual(await api.promotionalPermits([context],{national:true}),[null]);
});
test('no employee or shared link can change the public phone when submitting transfer data',async t=>{
 const f=await setup(t),api=f.service(),state=await (await api.preparePreferences())(directory);
 const body={action:'register',permitStatus:'none',preferences:party,requestId:'forbid-portal-contact-01',
  expectedRevision:0,registrationVersion:state.registrationVersion,provisionNotice:state.provisionNotice,
  inquiryChoice:{mode:'report',directoryRevision:1}};
 await assert.rejects(api.preparePreferences(body,{staff:true}),{status:403});
 const update=await api.preparePreferences(body);
 await assert.rejects(update({...directory,clabPreset:true}),{status:403});
 await assert.rejects(update(directory),{status:403});
 assert.equal((await (await api.preparePreferences())(directory)).revision,0);
});
