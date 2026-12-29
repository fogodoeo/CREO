'use strict';
const National=require('./national-broadcast');
const {isPanelOnly}=require('./national-special');

const ROOT='national-cre';
const fail=(message,status=409)=>Object.assign(new Error(message),{status});
const plain=value=>String(value??'').replace(/[\s\u200b\u202e]+/g,' ').trim();
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const active=v=>!!v?.id&&!v.deletedAt&&v.active!==false;

// Only verified directory memberships are used to match a dated round to its
// intake. A seller can be a panelist without being a promoted exhibitor.
function createRoundRoster({directory,booking,entries}){
 return async function resolve(context,date,{operator=false}={}){
   if(!context||(!operator&&!active(context.vendor)))throw fail('업체 페이지에 다시 로그인해 주세요.',401);
   const {channel,catalog}=context;
   if(!validDate(date))throw fail('방송일을 선택해 주세요.',400);
   const national=channel.id===ROOT||National.isRegionalRound(channel);
   if(channel.nationalRound?.parentId===ROOT&&!national)throw fail('회차 정보를 다시 확인해 주세요.',403);
   const scope=national?ROOT:channel.id;
   const fixed=channel.nationalRound?.date||channel.shippingDefaults?.deliverySchedule?.auctionDate;
   if(channel.id!==ROOT&&date!==fixed)throw fail('방송일이 변경됐어요. 일정을 다시 확인해 주세요.');
   const scheduled=catalog.channels.find(c=>c.id===scope);
   if(!scheduled||![channel,scheduled].every(c=>['draft','active'].includes(c.status)&&c.features?.auction!==false&&c.features?.shipping!==false))
     throw fail('진행 중인 방송을 선택해 주세요.',403);

   // Resolve the owner and the roster again for every request. No roster,
   // phone, account or publication status is accepted from the browser.
   const vendors=await directory.list(scope,{verifiedDirectory:true});
   let rows,members,ownerId;
   if(national){
     const cal=National.applicationCalendar(catalog.channels);
     if(!cal.dates.has(date)||cal.blocked.has(date))throw fail('확정된 방송일을 선택해 주세요.');
     const {state}=await booking.cycle.read(scheduled);
     const reservations=new Map();
     for(const r of state.reservations||[])if(r.date===date){
       reservations.set(r.vendorId,reservations.get(r.vendorId)||r.status==='confirmed');
     }
     const attending=(v,panel)=>active(v)&&National.participatesOn(v,state,date,{panel});
     members=vendors.filter(v=>attending(v,true)&&(reservations.get(v.id)!==false||state.panels?.[date]?.[v.id]>0));
     if(!operator)ownerId=channel.id===ROOT?context.vendor.id:context.profile?.members?.find(m=>m.channelId===ROOT)?.vendorId;
     rows=members.filter(v=>attending(v,false)&&!isPanelOnly(v.id)&&reservations.get(v.id)!==false);
   }else{
     members=vendors.filter(active);
     if(!operator)ownerId=context.vendor.id;
     const policy=await entries.policy(channel);
     const panelOnly=new Set(policy.panelOnlyVendorIds||[]);
     rows=members.filter(v=>!panelOnly.has(v.id)&&!v.panelOnly);
   }
   const owner=members.find(v=>v.id===ownerId);
   if(!operator&&ownerId&&!owner)throw fail('참여하는 방송만 선택할 수 있어요.',403);
   const sort=(a,b)=>plain(a.name).localeCompare(plain(b.name),'ko');
   const output=national?catalog.channels.find(c=>National.isRegionalRound(c)&&c.nationalRound.date===date):channel;
   return {scope,national,output,owner,members:members.sort(sort),rows:rows.sort(sort)};
 };
}
module.exports={createRoundRoster,validDate,plain,ROOT};
