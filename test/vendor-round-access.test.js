'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const model=require('../public/vendor-work-model');
const {assignedVendor}=require('./helpers/vendor-rounds.cjs');
const {randomUUID}=require('node:crypto');
const entry=(work)=>model.upcoming(model.ordered(model.workRows(work)));

test('a single session handles all assigned series, even two different shows on the same day',async t=>{
 const {f,owner,session,id,memberships}=await assignedVendor();t.after(f.close);
 const first=await session(),rows=entry(first.work);
 assert.deepEqual(rows.map(r=>[r.date,r.name]),[
  ['2027-01-04','전국크레자랑 시즌4 서울·인천편'],['2027-01-05','RTB 열성모프 특집'],
  ['2027-01-07','새해 초대전'],['2027-01-07','씨랩 노멀 특집']
 ]);
 assert.equal(rows[0].companyId,id);
 const national=await f.post(owner,'select',{id});
 assert.equal(national.status,200);
 const nationalUrl=model.destination(rows[0],national.json().token,'booking',{date:rows[0].date});
 assert.equal(new URL(nationalUrl,f.origin).searchParams.get('date'),'2027-01-04');
 assert.equal(new URL(nationalUrl,f.origin).searchParams.get('portal'),id);
 const read=async r=>{
  const chosen=await f.post(owner,'select',{channelId:r.channelId,vendorId:r.vendorId});
  assert.equal(chosen.status,200);
  const link=new URL(model.destination(r,chosen.json().token,'entries',{date:r.date}),f.origin);
  assert.equal(link.searchParams.get('event'),r.channelId);
  assert.equal(link.searchParams.get('date'),r.date);
  const res=await f.call(owner,'GET','/api/platform/vendor-entries'+link.search);
  assert.equal(res.status,200);
  const state=res.json().state;
  assert.equal(state.channelId,r.channelId);
  assert.equal(state.vendor.id,memberships[r.channelId].vendorId);
  assert.equal(state.events.find(d=>d.id===r.channelId).date,r.date);
  return {state,token:chosen.json().token};
 };
 const [rtb,other,clab]=rows.slice(1);
 for(const row of rows.slice(1))assert.equal(first.work.rows[row.index].channelId,row.channelId);
 await read(rtb);
 const {token}=await read(clab),entryId=randomUUID();
 const request={event:clab.channelId,token,expectedAuctionDate:clab.date,type:'save',requestId:randomUUID(),
  entry:{id:entryId,morph:'노멀',sex:'female',weight:'31',photoIds:[]}};
 const save=()=>f.call(owner,'POST','/api/platform/vendor-entries',request);
 const [a,b]=await Promise.all([save(),save()]);
 assert.equal(a.status,200);assert.equal(b.status,200);
 assert.equal([a.json(),b.json()].filter(v=>v.duplicate).length,1);
 const fresh=await read(other);
 assert.equal(fresh.state.entries.filter(e=>e.channelId===other.channelId).length,0);
 f.restart();
 assert.deepEqual(entry((await session()).work).map(r=>r.name),rows.map(r=>r.name));
 const after=await read(clab);
 assert.deepEqual(after.state.entries.filter(e=>e.channelId===clab.channelId).map(e=>e.id),[entryId]);
 const stranger=await f.login('01000000009');
 assert.equal((await f.post(stranger,'select',{channelId:clab.channelId,vendorId:clab.vendorId})).status,403);
});

test('only duplicate assignments collapse, never similar shops, different dates or new series',()=>{
 const day='2027-01-04';
 const a={kind:'channel',channelId:'other',vendorId:'one',name:'자유 방송',vendorName:'크레',date:day,entriesOpen:true};
 const b={kind:'national',companyId:'partner',name:'전국크레자랑',date:'2026-12-23',
  agenda:[{date:day,season:4},{date:'2027-01-20',season:5,opensOn:'2027-01-12'}],
  broadcasts:[{date:day,region:'서울·인천편'},{date:'2027-01-20',region:'서울·인천'}]};
 const show=rows=>entry({now:'2027-01-01T01:00:00Z',rows});
 assert.equal(show([a,{...a},{...a,vendorId:'two'},{...a,channelId:'another'},{...a,date:'2027-01-05'}]).length,4);
 assert.equal(show([b])[0].name,'전국크레자랑 시즌4 서울·인천편');
 assert.equal(model.nationalTitle({regionName:'전국크레대자랑'}),'전국크레대자랑');
 assert.equal(model.nationalTitle({season:4}),'전국크레자랑 시즌4');
 for(const patch of [{date:'2026-12-31'},{entriesOpen:false},{paused:true},{unavailable:true},{opensOn:'2027-01-03'},{participationBlocked:true}]){
  assert.equal(show([{...a,...patch}]).length,0);
 }
});
