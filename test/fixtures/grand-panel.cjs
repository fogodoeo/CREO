'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {GRAND,HATCH_LAB:id}=require('../../national-special');
const {createFixture}=require('../../tools/vendor-portal-preview.cjs');
const root=GRAND.familyId,date=GRAND.date,child=root+'-'+date.replaceAll('-','');
const api='/api/platform/',book=api+'channels/'+root+'/broadcast-bookings';
async function fixture(t,options={}){
 const f=await createFixture(options);
 t.after(f.close);
 f.advance(91*86400000); // Dec 23rd KST
 const admin={'x-creo-admin':f.secret},op=f.client();
 await f.repository.upsertRecord(root,'setting',{id:'national-cycle-config',mode:require('../../national-broadcast').MODE});
 const getBook=async()=>(await f.call(op,'GET',book,null,admin)).json();
 const adminPost=async body=>f.call(op,'POST',book,{vendorId:id,expectedVersion:(await getBook()).version,requestId:randomUUID(),...body},admin);
 const prepare=()=>f.call(op,'POST',api+'national-rounds',{action:'prepare',date},admin);
 const prereg=await f.call(op,'POST',api+'national-vendor-directory',{id,name:'해치랩 스튜디오',region:'서울·인천',loginPhone:'01000000001'},admin);
 assert.equal(prereg.status,200,prereg.body);
 if(!options.noBank){
  const vendor=await f.repository.getRecord(root,'vendor',id);
  await f.repository.upsertRecord(root,'vendor',{...vendor,bankName:'가상은행',bankAccount:'000000',bankHolder:'가상 패널'});
 }
 const exclude=await adminPost({type:'participation',enabled:false,region:0});
 assert.equal(exclude.status,200,exclude.body);
 const prepared=await prepare();assert.equal(prepared.status,200,prepared.body);
 const assignment=(quantity,extra={})=>adminPost({type:'panel-assignment',date,quantity,...extra});
 const work=async c=>(await f.call(c,'GET',api+'vendor-access/work')).json().rows;
 const access=async client=>{
  const result=await f.post(client,'select',{id});assert.equal(result.status,200,result.body);
  const token=result.json().token,headers={token,event:root};
  const view=async()=>{const r=await f.call(client,'GET',api+'vendor-bookings?'+new URLSearchParams(headers));assert.equal(r.status,200,r.body);return r.json();};
  const command=body=>f.call(client,'POST',api+'vendor-bookings',{requestId:randomUUID(),date,...body,...headers});
  return {view,command,token};
 };
 return {f,id,date,root,child,admin,op,prepare,assignment,adminPost,work,getBook,access};
}
module.exports=fixture;
