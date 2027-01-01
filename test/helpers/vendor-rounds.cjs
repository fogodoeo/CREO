'use strict';
const {createFixture}=require('../../tools/vendor-portal-preview.cjs');
const {normalizeChannel}=require('../../platform-core');
const {createVendorDirectory}=require('../../vendor-directory');

// A single verified business in a regional series, two invitations and
// a newly created series. No production data, messages or external logins.
async function assignedVendor(origin){
 const f=await createFixture({origin});
 try{
  f.advance(Date.parse('2027-01-01T09:00:00+09:00')-Date.parse('2026-09-23T09:00:00+09:00'));
  const phone='01000000001',name='한강크레',owner=await f.login(phone);
  const reg=await f.post(owner,'register',{name,region:'서울·인천',phone});
  if(reg.status!==200)throw Error(reg.body);
  const id=reg.json().id,repo=f.repository,dir=createVendorDirectory(repo);
  const before=(await f.post(owner,'profile',{companyId:id})).json();
  const saved=await f.post(owner,'profile',{companyId:id,action:'bank',revision:before.revision,
    bankName:'가상은행',bankAccount:'000000',bankHolder:'체험'});
  if(saved.status!==200)throw Error(saved.body);
  const profile=await dir.enroll('national-cre',id);
  const dates=[
   ['rtb-20270105','RTB 열성모프 특집','2027-01-05'],
   ['clab-20270107','씨랩 노멀 특집','2027-01-07'],
   ['spring-live','새해 초대전','2027-01-07'],
   ['rtb-20270119','RTB','2027-01-19']
  ];
  const channels=dates.map(([id,name,auctionDate])=>normalizeChannel({id,name,status:'active',dataAdapter:'platform',
   vendorAccessMode:'invite-only',shippingDefaults:{deliverySchedule:{auctionDate}}}));
  const region=normalizeChannel({id:'national-cre-20270104',name:'전국크레자랑 시즌4 서울·인천편',status:'active',
   dataAdapter:'platform',nationalRound:{parentId:'national-cre',date:'2027-01-04'}});
  await repo.saveCatalog([...(await repo.getCatalog()).channels,region,...channels]);
  await repo.upsertRecord('national-cre','setting',{id:'national-cycle-config',mode:'regional-cycle-v1'});
  const memberships={};
  for(const c of [region,...channels]){
   memberships[c.id]=await dir.attach(profile.id,c.id);
   await repo.upsertRecord(c.id,'setting',{id:'entry-policy',open:true,revision:1});
  }
  const session=()=>f.call(owner,'GET','/api/platform/vendor-access/session?home=1').then(r=>r.json());
  return {f,owner,session,id,memberships};
 }catch(e){f.close();throw e}
}
module.exports={assignedVendor};
