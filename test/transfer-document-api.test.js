'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),sharp=require('sharp');
const {fixture}=require('../tools/national-settlement-fixture.cjs');
const prefix='/buyer-shipping/transfer',vp='/vendor-checkout/transfer';
async function setup(t){const f=await fixture();t.after(()=>f.close());const r=await f.request('POST','/channels/national-cre/vendor-checkout-link',{vendorId:'v1'});assert.equal(r.status,200,r.body);f.vcode=r.json().code;f.signature='data:image/png;base64,'+(await sharp({create:{width:300,height:100,channels:4,background:'#222'}}).png().toBuffer()).toString('base64');
 f.save=async(role,name,extra={})=>{
  const vendor=role==='vendor',endpoint=vendor?vp:prefix,code=vendor?f.vcode:f.code,itemId=extra.itemId||'a01';
  const view=(await f.request('GET',endpoint+'?code='+code+'&itemId='+itemId,null,false)).json();
  return f.request('POST',endpoint,{code,itemId,action:'profile',requestId:'profile-'+role+'-0001',expectedRevision:0,
   sharingVersion:view.sharing?.version,registrationVersion:view.registrationVersion,shareConfirmed:true,remember:true,
   profile:{name,phone:'01000000009',address:'가상시 테스트로 10'},signature:f.signature,...extra},false);
 };
 return f;
}
test('auth scope, independent form contacts, immutable PDF after profile edit, private responses and restart',async t=>{
 const f=await setup(t);let r=await f.request('GET',prefix+'?code='+f.code+'&itemId=a01',null,false);assert.equal(r.status,200,r.body);assert.equal(r.json().profile.phone,'01000000003');assert.equal(r.json().profile.address,'');assert.equal(r.json().profileSaved,false);
 r=await f.request('GET',vp+'?code='+f.vcode+'&itemId=b03',null,false);assert.equal(r.status,403);
 r=await f.save('buyer','가상 구매자');assert.equal(r.status,200,r.body);assert.equal(r.json().ready,false);r=await f.save('vendor','가상 판매자');assert.equal(r.status,200,r.body);
 const item=(await f.repository.listRecords('national-cre','item')).find(i=>i.id==='a01');assert.equal(item.winnerPhone,'01000000003');assert.ok(item.buyerSaleId);
 r=await f.request('GET',prefix+'?code='+f.code+'&itemId=a01',null,false);const view=r.json();assert.equal(view.ready,true);assert.equal(view.counterparty.signature,undefined);
 const create={code:f.code,itemId:'a01',action:'create',requestId:'create-buyer-0001',date:'2026-12-15',purpose:'반려 사육',reason:'매매',scientificName:'Correlophus ciliatus',sourceVersion:view.sourceVersion,useSignature:true};
 r=await f.request('POST',prefix,create,false);assert.equal(r.status,200,r.body);assert.equal(r.json().document.parties.buyer.name,'가상 구매자');assert.match(r.headers['Cache-Control'],/private/);
 r=await f.request('POST',prefix,create,false);assert.equal(r.status,200);assert.equal(r.json().duplicate,true);
 r=await f.save('buyer','새 구매자',{requestId:'profile-buyer-0002',expectedRevision:1});assert.equal(r.status,200,r.body);assert.equal(r.json().document.parties.buyer.name,'가상 구매자');
 f.restart();r=await f.request('GET',prefix+'/pdf?code='+f.code+'&itemId=a01',null,false);assert.equal(r.status,200,r.body.slice(0,200));assert.equal(r.headers['Content-Type'],'application/pdf');assert.ok(r.body.startsWith('%PDF-'));assert.match(r.headers['Cache-Control'],/private/);
 r=await f.request('GET',vp+'/pdf?code='+f.vcode+'&itemId=a01',null,false);assert.equal(r.status,404);assert.equal(f.sms.length,0);
 await f.repository.upsertRecord('national-cre','item',{...item,status:'ready',winnerPhone:'',winnerName:'',soldPrice:0});r=await f.request('GET',prefix+'/pdf?code='+f.code+'&itemId=a01',null,false);assert.equal(r.status,403);
});

test('unlinked companies prefill the same three business fields without disclosing those details or assuming the shipping address',async t=>{
 const f=await setup(t);
 const original=await f.repository.getRecord('national-cre','vendor','v1');
 const business={name:'신고 가상업체',phone:'01000000007',address:'가상도 사업장 20'};
 await f.repository.upsertRecord('national-cre','vendor',{...original,...business,inquiryPhone:'01000000008',
  inquiryPhoneMode:'separate',bankHolder:'다른 예금주',manager:'다른 담당자'});
 await f.repository.upsertRecord('national-cre','shipment',{id:'shipment',itemId:'a01',recipientPhone:'01000000003',recipientName:'수령인 이름',address:'배송 주소',recipientAddress:'배송 주소'});
 const read=async(role,item='a01')=>{
  const vendor=role==='vendor';
  const response=await f.request('GET',(vendor?vp:prefix)+'?code='+(vendor?f.vcode:f.code)+'&itemId='+item,null,false);
  assert.equal(response.status,200,response.body);
  return response.json();
 };
 const v=await read('vendor'),b=await read('buyer');
 assert.deepEqual(v.profile,business);
 assert.deepEqual(v.registeredProfile,business);
 assert.deepEqual(v.profileOverrides,[]);
 assert.equal(v.profileSaved,false);
 assert.equal(v.registrationChanged,false);
 assert.equal(v.counterparty,null);
 assert.doesNotMatch(JSON.stringify(v),/01000000008|다른 예금주|다른 담당자|배송 주소|수령인 이름/);
 assert.deepEqual(b.profile,{name:'수령인 이름',phone:'01000000003',address:''});
 assert.equal(b.counterparty,null);
 assert.doesNotMatch(JSON.stringify(b),/registeredProfile|registrationVersion|01000000007|사업장 20|배송 주소/);
 assert.equal((await f.save('vendor',business.name,{profile:business,registrationVersion:v.registrationVersion})).status,200);
 assert.deepEqual((await read('buyer')).counterparty,business);
 assert.equal((await read('vendor','a02')).profileSaved,true);
 assert.equal((await read('buyer','a02')).profileSaved,false);
 assert.equal((await read('buyer','a02')).document,null);
 assert.equal(f.sms.length,0);
});

test('a linked event follows 업체 정보 by exact directory membership and detects cross-event edits before save and issuance',async t=>{
 const f=await setup(t), directory=require('../vendor-directory').createVendorDirectory(f.repository);
 const shared=await directory.enroll('national-cre','v1');
 const linked=await directory.attach(shared.id,'creyon');
 const stale=await f.repository.getRecord('creyon','vendor',linked.vendorId);
 await f.repository.upsertRecord('creyon','vendor',{...stale,name:'오래된 상호',phone:'01000000005',address:'지점의 오래된 주소'});
 await f.repository.upsertRecord('creyon','item',require('../tools/national-settlement-fixture.cjs').item('lot01',linked.vendorId));
 const event={code:f.vcode,itemId:'lot01',event:'creyon'};
 const anonymous=await f.request('GET',vp+'?'+new URLSearchParams(event),null,false);
 assert.equal(anonymous.status,403);
 assert.doesNotMatch(anonymous.body,/오래된 주소|0100000000/);
 const original=await f.repository.getRecord('national-cre','vendor','v1');
 await f.repository.upsertRecord('national-cre','vendor',{...original,broadcastRegion:'경기',bookingRegion:3});
 const owner=await f.login('01000000001');
 const selection=await f.post(owner,'owner-setup',{companyId:'v1',consent:true,action:'request',requestId:require('node:crypto').randomUUID()});
 assert.equal(selection.status,200,selection.body);
 const priorMessages=f.sms.length;
 const sellerRequest=(method,path,body)=>f.call(owner,method,'/api/platform'+path,body);
 const vendorView=async()=>{
  const response=await sellerRequest('GET',vp+'?'+new URLSearchParams(event));
  assert.equal(response.status,200,response.body);
  return response.json();
 };
 const buyerLink=await f.request('POST','/channels/creyon/buyer-shipping-link',{itemId:'lot01'});
 assert.equal(buyerLink.status,200,buyerLink.body);
 const buyerEvent={code:buyerLink.json().code,itemId:'lot01'};
 const buyerView=async()=>(await f.request('GET',prefix+'?'+new URLSearchParams(buyerEvent),null,false)).json();
 const update=async changes=>{
  const home=await directory.find('national-cre','v1');
  await directory.update('national-cre',{...home,...changes},home.directoryRevision);
 };
 const old=await vendorView();
 assert.deepEqual(old.profile,{name:'가상 업체 A',phone:'01000000001',address:''});
 const official={name:'공통 업체',phone:'01000000004',address:'대표 사업장 주소'};
 await update({...official,inquiryPhone:'01000000006',inquiryPhoneMode:'separate'});
 const current=await vendorView();
 assert.deepEqual(current.profile,official);
 assert.notEqual(current.registrationVersion,old.registrationVersion);
 const save={...event,action:'profile',profile:official,shareConfirmed:true,sharingVersion:current.sharing.version,requestId:'registered-company-01',signature:f.signature,expectedRevision:0};
 const write=registrationVersion=>sellerRequest('POST',vp,{...save,registrationVersion});
 assert.equal((await write(old.registrationVersion)).status,409);
 assert.equal((await buyerView()).counterparty,null);
 assert.equal((await write(current.registrationVersion)).status,200);
 assert.deepEqual((await buyerView()).counterparty,official);
 const buyerSave=await f.request('POST',prefix,{...buyerEvent,action:'profile',requestId:'registered-buyer-01',shareConfirmed:true,sharingVersion:(await buyerView()).sharing.version,
  expectedRevision:0,profile:{name:'구매자',phone:'01000000003',address:'사육지 주소'},signature:f.signature},false);
 assert.equal(buyerSave.status,200,buyerSave.body);
 const before=await vendorView();
 t.mock.method(require('../transfer-pdf'),'render',async()=>{
  await update({address:'변경한 비공개 주소'});
  return Buffer.from('%PDF local synthetic');
 });
 const result=await sellerRequest('POST',vp,{...event,action:'create',requestId:'race-registration-01',sourceVersion:before.sourceVersion,
  date:'2026-12-15',purpose:'반려 사육',reason:'매매',scientificName:'Correlophus ciliatus',useSignature:true});
 assert.equal(result.status,409,result.body);
 f.restart();
 const changed=await vendorView();
 assert.equal(changed.profile.address,'변경한 비공개 주소');
 assert.equal(changed.registrationChanged,true);
 assert.equal(changed.profileSaved,false);
 assert.equal(changed.signature,before.signature);
 assert.equal(changed.document,null);
 const buyer=await buyerView();
 assert.equal(buyer.counterparty,null);
 assert.doesNotMatch(JSON.stringify(buyer),/변경한 비공개 주소|01000000004|registrationVersion/);
 assert.equal(f.sms.length,priorMessages);
});
test('stale submissions and failed/invalid signatures cannot create documents',async t=>{const f=await setup(t);let r=await f.save('buyer','B',{signature:'data:image/png;base64,AAAA'});assert.equal(r.status,422);r=await f.save('buyer','B');assert.equal(r.status,200,r.body);r=await f.save('buyer','B2',{requestId:'different-profile-001'});assert.equal(r.status,409);r=await f.request('POST',prefix,{code:f.code,itemId:'b03',action:'create'},false);assert.equal(r.status,422);r=await f.request('GET',prefix+'?code=invalid&itemId=a01',null,false);assert.equal(r.status,401);});

async function reusingProfiles(f){
 assert.equal((await f.save('buyer','가상 낙찰자')).status,200);
 assert.equal((await f.save('vendor','가상 업체')).status,200);
 const view=await f.request('GET',prefix+'?code='+f.code+'&itemId=a02',null,false);
 assert.equal(view.status,200,view.body);
 assert.equal(view.json().profileSaved,true);
 assert.equal(view.json().ready,true);
 return {code:f.code,itemId:'a02',action:'create',requestId:'reuse-profile-issue-01',date:'2026-12-15',
  purpose:'반려 사육',reason:'매매',scientificName:'Correlophus ciliatus',sourceVersion:view.json().sourceVersion,useSignature:true};
}

test('creating the next document from reusable profiles atomically freezes the sale only after successful validation and storage',async t=>{
 const f=await setup(t),create=await reusingProfiles(f);
 const read=()=>f.repository.getRecord('national-cre','item','a02'), before=await read();
 assert.ok(!before.buyerSaleId);
 const issue=body=>f.request('POST',prefix,body,false);
 assert.equal((await issue({...create,useSignature:false})).status,422);
 assert.equal((await issue({...create,purpose:'😃'})).status,422);
 assert.deepEqual(await read(),before);
 const upsert=f.repository.upsertRows.bind(f.repository);
 let attempted=false;
 f.repository.upsertRows=async rows=>{
  if(rows.some(row=>row.key.includes('transfer-documents::document::'))){
   attempted=rows.some(row=>JSON.parse(row.value).buyerSaleId);
   throw Error('isolated failure');
  }
  return upsert(rows);
 };
 assert.equal((await issue(create)).status,500);
 assert.equal(attempted,true);
 assert.deepEqual(await read(),before);
 f.repository.upsertRows=upsert;
 const created=await issue(create);
 assert.equal(created.status,200,created.body);
 assert.equal(created.json().issuedRevision,1);
 const after=await read();
 assert.ok(after.buyerSaleId);
 assert.deepEqual(after,{...before,buyerSaleId:after.buyerSaleId});
 f.restart();
 const replay=await issue(create);
 assert.equal(replay.status,200,replay.body);
 assert.equal(replay.json().duplicate,true);
 assert.equal(replay.json().issuedRevision,1);
 const url=prefix+'/pdf?code='+f.code+'&itemId=a02&revision=';
 assert.equal((await f.request('GET',url+'0',null,false)).status,422);
 assert.equal((await f.request('GET',url+'2',null,false)).status,404);
 assert.equal((await f.request('GET',vp+'/pdf?code='+f.vcode+'&itemId=a02&revision=1',null,false)).status,404);
 const pdf=await f.request('GET',url+'1',null,false);
 assert.equal(pdf.status,200);
 assert.match(pdf.headers['Cache-Control'],/no-store, private/);
 assert.match(pdf.headers['Content-Disposition'],/A02\.pdf$/);
 await f.repository.upsertRecord('national-cre','item',{...after,buyerSaleId:'resale'});
 assert.equal((await f.request('GET',url+'1',null,false)).status,404);
 assert.equal((await issue(create)).status,409);
 assert.equal(f.sms.length,0);
});

test('profiles use explicit sold records and original winner and vendor IDs, refusing fallback contacts, retained prices and stray routes',async t=>{
 const f=await setup(t),raw=()=>f.repository.getRecord('national-cre','item','a01');
 const item=await raw(),update=fields=>f.repository.upsertRecord('national-cre','item',{...item,...fields});
 const view=(endpoint,code)=>f.request('GET',endpoint+'?code='+code+'&itemId=a01',null,false);
 assert.equal((await f.save('buyer','가상 낙찰자',{signature:'invalid'})).status,422);
 assert.deepEqual(await raw(),item);
 assert.equal((await view(prefix+'/extra',f.code)).status,404);
 assert.equal((await f.request('POST',prefix+'/pdf',{code:f.code,itemId:'a01',action:'profile'},false)).status,404);
 assert.equal((await view(prefix,f.vcode)).status,401);
 assert.equal((await view(vp,f.code)).status,401);
 assert.equal((await f.call(f.client(),'POST','/api/platform'+prefix,{code:f.code,itemId:'a01',action:'profile'},
  {origin:'https://cross-site.invalid','sec-fetch-site':'cross-site'})).status,403);
 await update({status:'waiting'});
 assert.equal((await view(prefix,f.code)).status,403);
 assert.equal((await view(vp,f.vcode)).status,403);
 await update({winnerPhone:'',winnerName:'가상 사용자 01000000003'});
 assert.equal((await view(vp,f.vcode)).status,409);
 await update({vendorId:'',vendorName:'v1'});
 assert.equal((await view(vp,f.vcode)).status,403);
 assert.equal((await view(prefix,f.code)).status,409);
});

test('a pending PDF cannot block P2 or a pass, and no stale snapshot survives the pass', {timeout:15000}, async t=>{
 const f=await setup(t),create=await reusingProfiles(f);
 const mock=require('../transfer-pdf');
 const before=await f.repository.getRecord('national-cre','item','a02');
 let changed=false;
 t.mock.method(mock,'render',async()=>{
  const broadcast=await f.request('GET','/channels/national-cre/broadcast?page=2',null,false);
  assert.equal(broadcast.status,200,broadcast.body);
  const pass=await f.request('PUT','/channels/national-cre/auction-transition',{itemId:'a02',status:'passed',item:before});
  assert.equal(pass.status,200,pass.body);
  changed=true;
  return Buffer.from('%PDF should not be stored');
 });
 const issued=await f.request('POST',prefix,create,false);
 assert.equal(changed,true);
 assert.ok([401,403,409].includes(issued.status),issued.body);
 assert.doesNotMatch(issued.body,/가상 낙찰자|data:image|01000000009/);
 f.restart();
 const current=await f.repository.getRecord('national-cre','item','a02');
 assert.equal(current.status,'passed');
 assert.equal(current.buyerSaleId,'');
 assert.notEqual((await f.request('GET',prefix+'/pdf?code='+f.code+'&itemId=a02',null,false)).status,200);
});

test('duplicate submissions during PDF creation issue exactly one revision and a stale competing request is refused',async t=>{
 const f=await setup(t),body=await reusingProfiles(f);
 let calls=0;
 t.mock.method(require('../transfer-pdf'),'render',async()=>{
  calls++;
  return Buffer.from('%PDF synthetic');
 });
 const issue=input=>f.request('POST',prefix,input,false);
 const results=await Promise.all([issue(body),issue(body)]);
 assert.deepEqual(results.map(r=>r.status),[200,200]);
 assert.deepEqual(results.map(r=>r.json().duplicate).sort(),[false,true]);
 for(const r of results)assert.equal(r.json().issuedRevision,1);
 assert.equal((await issue({...body,requestId:'different-revision-key'})).status,409);
 assert.equal(calls,1);
 f.restart();
 assert.equal((await issue(body)).json().issuedRevision,1);
 assert.equal(calls,1);
});

test('a sale change during PDF rendering prevents delivery even if the initial request was authorized',async t=>{
 const f=await setup(t),create=await reusingProfiles(f);
 const renderer=require('../transfer-pdf');
 let duringRender=false;
 t.mock.method(renderer,'render',async ()=>{
  if(duringRender){
   const item=await f.repository.getRecord('national-cre','item','a02');
   await f.repository.upsertRecord('national-cre','item',{...item,buyerSaleId:'new-sale'});
  }
  return Buffer.from('%PDF synthetic private bytes');
 });
 assert.equal((await f.request('POST',prefix,create,false)).status,200);
 duringRender=true;
 const result=await f.request('GET',prefix+'/pdf?code='+f.code+'&itemId=a02&revision=1',null,false);
 assert.equal(result.status,409);
 assert.doesNotMatch(result.body,/private bytes|data:image|01000000009/);
});
