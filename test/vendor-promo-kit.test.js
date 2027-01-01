'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createVendorPromoKit,programInfo}=require('../vendor-promo-kit');
const {HATCH_LAB}=require('../national-special');
const {registeredFixture,ok}=require('../tools/transfer-cycle-fixture.cjs');

const DATE='2027-01-04',RTB='2027-01-05',ROOT='national-cre';
const fixture=(id,region,ig=id)=>({id,name:id,instagramId:ig,broadcastRegion:region,
  directoryId:'dir-'+id,phone:'01000000000',bankAccount:'PRIVATE',inquiryPhone:'PRIVATE'});
const channel=(id,date)=>({id,name:'경매',dataAdapter:'platform',status:'active',
  shippingDefaults:{deliverySchedule:{auctionDate:date}}});
const national=channel(ROOT);
const regional={...channel(ROOT+'-20270104',DATE),nationalRound:{parentId:ROOT,date:DATE}};
const rtb=channel('rtb-20270105',RTB);
function fake({root=national,rows,policy={},state={},grants={},epochs=new Map(),archived=false}){
 const context={vendor:rows[0],channel:root,catalog:{channels:[national,{...regional,status:archived?'archived':'active'},rtb]}};
 const directory={
  list:async (key,options)=>{assert.equal(options.verifiedDirectory,true);assert.equal(root===rtb?rtb.id:ROOT,key);return rows},
  read:async()=>({profiles:rows.map(v=>({id:v.directoryId,members:[{channelId:root.id,vendorId:v.id}]}))})
 };
 const kit=createVendorPromoKit({
  directory,booking:{cycle:{read:async()=>({state})}},entries:{policy:async()=>policy},
  access:{filingEpochs:async()=>epochs},subject:(_,v)=>v.id,
  documents:{promotionalPermits:async cs=>cs.map(c=>grants[c.vendorSubject]||null)}
 });
 return {context,kit};
}
test('national date kit uses the current roster and publishable fields only, no cached guest or panel details',async()=>{
 const owner=fixture('a','인천','https://www.instagram.com/Seoul.Cre/?utm=x');
 const rows=[owner,fixture('b','경기'),fixture('c','경기'),fixture(HATCH_LAB,'서울','panel'),
   fixture('gone','서울'),fixture('skipped','서울'),fixture('guest','경기'),
   {...fixture('inactive','서울'),active:false},fixture('dup','서울','@SEOUL.CRE'),
   fixture('unsafe','서울','https://example.com/injected'),fixture('extra','서울','@other'),
   {...fixture('deleted','서울'),deletedAt:'2026-12-29'}];
 const state={panels:{[DATE]:{c:1,[HATCH_LAB]:1}},participation:{gone:{enabled:false,region:0}},
   reservations:[{date:DATE,vendorId:'guest',guest:true,status:'confirmed'},
     {date:DATE,vendorId:'skipped',status:'cancelled'},{date:'2027-01-06',vendorId:'a',status:'cancelled'}]};
 const allowed={name:'샘플',address:'가상시 공개로 1',phone:'0212340000',permitNumber:'제2027-0001호'};
 const bad={...allowed,name:'PRIVATE'};
 const grants={a:{...allowed,personal:'PRIVATE'},c:bad,[HATCH_LAB]:bad,b:bad,skipped:bad,dup:allowed,
   gone:bad,extra:bad,inactive:bad,guest:{...bad,phone:'invalid'},unsafe:{...bad,address:''}};
 const epochs=new Map(rows.filter(v=>v.id!=='extra').map(v=>[v.id,'x']));
 const {kit,context}=fake({rows,state,grants,epochs});
 const result=await kit(context,DATE);
 assert.equal(result.day,'1월 4일 월요일');assert.equal(result.time,'밤 8시');assert.equal(result.edition,'시즌4 서울·인천편');
 const opener=require('../public/ong/jeoncre-20270104');
 assert.equal(result.poster,opener.broadcast.poster);assert.equal(result.band,'전국크레자랑');
 assert.deepEqual(result.posterPages,opener.broadcast.posterPages);
 assert.deepEqual(result.campaign,opener.campaign);
 assert.equal(result.campaign.drafts.length,2);
 assert.doesNotMatch(JSON.stringify([result.campaign,result.posterPages]),/김동욱|패널|크레용 대구본점/);
 assert.deepEqual(result.instagram.map(t=>t.username).sort(),['guest','other','seoul.cre']);
 assert.deepEqual(result.permits,[{...allowed,phone:'02-1234-0000'}]);
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE|01000000000|directoryId|vendorId|utm=/);
 state.reservations[0].status='cancelled';delete grants.a;delete grants.dup;
 const next=await kit(context,DATE);
 assert.equal(next.permits.length,0);assert.ok(!next.instagram.some(v=>v.name==='guest'));
 await assert.rejects(kit({...context,vendor:rows[1]},DATE),{status:403});
 await assert.rejects(kit({...context,vendor:rows[5]},DATE),{status:403});
 const panel=await kit({...context,vendor:rows[2]},DATE);
 assert.ok(!panel.instagram.some(v=>v.username==='c'));
});
test('no cross-date access through national rounds, malformed dates, inactive vendors or closed sessions',async()=>{
 const rows=[fixture('a','서울'),fixture('b','경기')];
 const {kit,context}=fake({rows});
 await assert.rejects(kit(null,DATE),{status:401});
 await assert.rejects(kit({...context,vendor:{...rows[0],active:false}},DATE),{status:401});
 for(const date of ['',DATE+'Z','2027-02-31','2027-01-07',RTB,null,{}])await assert.rejects(kit(context,date));
 const child={...context,channel:regional,profile:{members:[{channelId:ROOT,vendorId:'a'}]}};
 assert.deepEqual((await kit(child,DATE)).instagram,[{name:'a',username:'a'}]);
 await assert.rejects(kit(child,'2027-01-06'),{status:409});
 await assert.rejects(kit({...child,profile:{members:[{channelId:ROOT,vendorId:'b'}]}},DATE),{status:403});
 await assert.rejects(kit({...child,channel:{...regional,id:'unknown'}},DATE),{status:403});
 const closed=fake({rows,archived:true});await assert.rejects(closed.kit(closed.context,DATE));
 assert.match((await kit(context,'2026-12-23')).poster,/20261223-v2\.jpg$/);
});
test('RTB Jan 5 kit is one confirmed poster without roster details in its public drafts',async()=>{
 const rows=[fixture('rtb1'),fixture('rtb2'),fixture('rtb3'),{...fixture('disabled'),active:false},fixture('rtb4',null,'@rtb1')];
 const {kit,context}=fake({root:rtb,rows,policy:{panelOnlyVendorIds:['rtb2']}});
 const result=await kit(context,RTB);
 assert.equal(result.band,'RTB');assert.equal(result.time,'밤 8시');
 assert.equal(result.poster,'/promo-assets/rtb/rtb-20270105.jpg');assert.equal(result.posterLayout,'wide');
 assert.equal(result.campaign.drafts.length,3);
 assert.doesNotMatch(JSON.stringify(result.campaign),/rtb[1-4]|disabled|PRIVATE|01000000000|@|12월 15일|첫 방송|5천 원/);
 assert.equal(result.day,'1월 5일 화요일');assert.deepEqual(result.instagram.map(v=>v.username),['rtb1','rtb3']);
 assert.deepEqual(result.permits,[]);
 await assert.rejects(kit({...context,vendor:fixture('missing')},RTB),{status:403});
 await assert.rejects(kit(context,'2026-12-15'),{status:409});
});
test('RTB uses its configured broadcast date, including a reused launch ID, never a preview or another round',()=>{
 for(const id of ['rtb','rtb-20261215','rtb-20270105']){
   const c=channel(id,RTB),current=programInfo(c,RTB,false);
   assert.equal(current.time,'밤 8시');assert.equal(current.poster,'/promo-assets/rtb/rtb-20270105.jpg');
   const next=programInfo(c,'2027-01-12',false);
   assert.equal(next.time,'');assert.equal(next.poster,undefined);assert.equal(next.band,'열성가락');
 }
 for(const id of ['rtb-preview','other','clab'])assert.equal(programInfo(channel(id,RTB),RTB,false).poster,undefined);
 assert.equal(programInfo(national,RTB,true).poster,undefined);
});

test('vendor endpoint respects authentication, origin, linked date, changing permit grants and no-store',async t=>{
 const f=await registeredFixture();t.after(f.close);
 await f.admin('PUT','/channels/national-cre/national-cycle-config',{mode:'regional-cycle-v1'});
 await f.settings();
 const endpoint='/api/platform/vendor-checkout/promo-kit';
 const get=(data,h)=>f.call(f.owner,'POST',endpoint,data,h);
 const event=ROOT,date='2026-12-07';
 const {token}=await f.ownerPost('select',{id:f.companyId});
 const body={token,event,date,instagram:[{username:'fake'}],permits:[{name:'private'}]};
 assert.notEqual((await get({event,date})).status,200);
 assert.equal((await get(body,{'sec-fetch-site':'cross-site'})).status,403);
 const other=await get({...body,date:'2027-01-06'});assert.equal(other.status,403,other.body.slice(0,210));
 assert.deepEqual(ok(await get(body)).permits,[]);
 const post=body=>f.ownerPost('transfer-profile',body);
 const save=(s,permitStatus,preferences)=>post({action:'register',requestId:randomUUID(),permitStatus,preferences,
    expectedRevision:s.revision,registrationVersion:s.registrationVersion,provisionNotice:s.provisionNotice});
 const seller={name:'공개 업체',phone:'0530000000',address:'가상시 샘플길 10',permitNumber:'제2026-001호'};
 const current=await save(await post({action:'read'}),'held',seller);
 const res=await get(body),result=ok(res);
 assert.deepEqual(result.permits,[{...seller,phone:'053-000-0000'}]);assert.deepEqual(result.instagram,[]);
 assert.doesNotMatch(JSON.stringify(result),/가상은행|0100000000|PRIVATE|private|fake|token|companyId/i);
 assert.match(String(res.headers['Cache-Control']||res.headers['cache-control']),/no-store/);
 await save(current,'none',{name:'비공개 양도인',phone:'01000000006',address:'예시시 비공개길 4'});
 f.restart();
 const fresh=ok(await get(body));assert.deepEqual(fresh.permits,[]);
 assert.doesNotMatch(JSON.stringify(fresh),/비공개|샘플길|공개 업체/);
});
