'use strict';
const National=require('./national-broadcast');
const {channelKey}=require('./platform-core');
const ROOT='national-cre';
const fail=message=>Object.assign(Error(message),{status:409});

// Stage participation with the caller's registration/booking transaction. Reads
// never attach identities, and the caller commits all rows or none of them.
function createNationalVendorParticipation({repository,directory,now=Date.now,touch=()=>{},lock=(_key,work)=>work()}){
 function transaction(work){
  return directory.lifecycle(ROOT,'',async(_profile,document,key)=>{
   const touched=new Set();
   const stage=async(vendor,{date='',reconcile=false}={})=>{
    if(!vendor?.id||vendor.active===false||vendor.deletedAt)throw fail('등록할 업체를 다시 확인해 주세요.');
    const next=structuredClone(document),stamp=new Date(now()).toISOString();
    const before=JSON.stringify(next),profile=directory.enrollInDocument(next,ROOT,vendor,stamp);
    if(profile.deletedAt)throw fail('삭제된 업체는 방송에 배정할 수 없어요.');
    const today=new Date(now()+9*3600000).toISOString().slice(0,10),region=National.regionForVendor(vendor);
    const catalog=await repository.getCatalog(),rows=[];
    const upcoming=catalog.channels.filter(c=>c.nationalRound?.parentId===ROOT&&['draft','active'].includes(c.status)&&c.dataAdapter==='platform'&&c.nationalRound.date>=today&&National.APPLICATION_DATES.includes(c.nationalRound.date));
    if(reconcile){
     const sourceItems=await repository.listRecords(ROOT,'item');
     if(sourceItems.some(i=>i.vendorId===vendor.id&&!i.auctionArchiveId&&(()=>{const d=i.attributes?.broadcastDate||i.attributes?.vendor_entry?.broadcastDate||'';return d>=today&&!National.includesRegion(d,region);})()))throw fail('다른 예정 방송일에 등록된 개체가 있어요. 출품 접수에서 해당 개체의 방송일을 먼저 확인해 주세요.');
    }
    // Retain identity and all past transactions. Only an unused future assignment
    // can be released; a prepared item must be resolved by the operator first.
    if(reconcile)for(const channel of upcoming.filter(c=>!National.includesRegion(c.nationalRound.date,region))){
     const member=profile.members.find(m=>m.channelId===channel.id);if(!member)continue;
     const existing=await repository.getRecord(channel.id,'vendor',member.vendorId);if(!existing||existing.active===false)continue;
     const [items,shipments]=await Promise.all(['item','shipment'].map(type=>repository.listRecords(channel.id,type)));
     if([...items,...shipments].some(row=>row.vendorId===member.vendorId))throw fail(channel.nationalRound.date+' 방송에 등록된 개체나 배송 내역이 있어요. 해당 방송의 출품을 먼저 확인해 주세요.');
     rows.push({key:channelKey(channel.id,'vendor',member.vendorId),value:JSON.stringify({...existing,active:false,nationalAssignmentReleasedAt:stamp,updatedAt:stamp})});
     touched.add(channel.id);
    }
    const targets=upcoming.filter(c=>date?c.nationalRound.date===date:National.includesRegion(c.nationalRound.date,region));
    for(const channel of targets){
     const member=profile.members.find(m=>m.channelId===channel.id),id=member?.vendorId||vendor.id;
     const owner=next.profiles.find(p=>p.members.some(m=>m.channelId===channel.id&&m.vendorId===id));
     if(owner&&owner.id!==profile.id)throw fail('같은 회차에 다른 업체 연결 정보가 있어요. 운영자에게 확인해 주세요.');
     const existing=await repository.getRecord(channel.id,'vendor',id);
     if(existing&&!member)throw fail('같은 회차의 기존 업체 정보를 먼저 연결해 주세요.');
     if(member){
      if(existing?.active===false&&existing.nationalAssignmentReleasedAt){
       const restored={...existing,active:true,updatedAt:stamp};delete restored.nationalAssignmentReleasedAt;
       rows.push({key:channelKey(channel.id,'vendor',id),value:JSON.stringify(restored)});touched.add(channel.id);
      }else if(!existing||existing.active===false)throw fail('방송 업체 연결이 중지되어 있어요. 운영자에게 확인해 주세요.');
      continue;
     }
     profile.members.push({channelId:channel.id,vendorId:id});profile.revision++;
     rows.push({key:channelKey(channel.id,'vendor',id),value:JSON.stringify({...vendor,...profile.info,id,channelId:channel.id,createdAt:stamp,updatedAt:stamp})});
     touched.add(channel.id);
    }
    if(JSON.stringify(next)!==before)rows.push({key,value:JSON.stringify(next)});
    return rows;
   };
   const result=await work(stage);
   touch(ROOT);for(const id of touched)touch(id);
   return result;
  });
 }
 // Caller already holds the root channel lock. Take child locks before the
 // directory lock, matching round preparation and preventing item/region races.
 async function reassign(vendorId,region,commit){
  const catalog=await repository.getCatalog(),ids=catalog.channels.filter(c=>c.nationalRound?.parentId===ROOT).map(c=>c.id).sort();
  const run=index=>index<ids.length?lock('channel:'+ids[index],()=>run(index+1)):transaction(async stage=>{
   const vendor=await directory.find(ROOT,vendorId);
   return commit(await stage({...vendor,broadcastRegion:region===-1?National.EXCLUDED_REGION:National.REGIONS[region],nationalParticipation:{enabled:region!==-1,region:region===-1?National.participationFor(vendor).region:region}},{reconcile:true}));
  });
  return run(0);
 }
 // Explicit operator participation supersedes the old all-or-nothing region
 // reassignment. Preserve every entry/booking and synchronize only unstarted
 // future channel memberships, atomically with the authoritative setting.
 async function setParticipation(vendorId,state,commit,onlyDate=null){
  const catalog=await repository.getCatalog(),channels=catalog.channels.filter(c=>c.nationalRound?.parentId===ROOT&&(!onlyDate||c.nationalRound.date===onlyDate)).sort((a,b)=>a.id.localeCompare(b.id));
  const run=index=>index<channels.length?lock('channel:'+channels[index].id,()=>run(index+1)):directory.lifecycle(ROOT,'',async(_profile,document,key)=>{
   const vendor=await directory.find(ROOT,vendorId);
   if(!vendor||vendor.active===false||vendor.deletedAt)throw fail('참여 업체를 다시 확인해 주세요.');
   const before=JSON.stringify(document),stamp=new Date(now()).toISOString(),today=new Date(now()+9*3600000).toISOString().slice(0,10);
   const profile=directory.enrollInDocument(document,ROOT,vendor,stamp),rows=[],touched=[];
   if(profile.deletedAt)throw fail('삭제된 업체는 방송에 배정할 수 없어요.');
   const source=await repository.listRecords(ROOT,'item'),safe=require('./national-round-operations').safeUnstarted;
   for(const channel of channels){
    const date=channel.nationalRound.date;
    if(!['draft','active'].includes(channel.status)||channel.dataAdapter!=='platform'||date<today||!National.APPLICATION_DATES.includes(date))continue;
    const [items,shipments,broadcast]=await Promise.all([repository.listRecords(channel.id,'item'),repository.listRecords(channel.id,'shipment'),repository.getRecord(channel.id,'broadcast','state')]);
    if(shipments.length||items.some(i=>!safe(i))||broadcast?.mode==='live'||source.some(i=>(i.attributes?.broadcastDate||i.attributes?.vendor_entry?.broadcastDate)===date&&!safe(i)))continue;
    const member=profile.members.find(m=>m.channelId===channel.id),id=member?.vendorId||vendor.id,existing=await repository.getRecord(channel.id,'vendor',id);
    const included=National.participatesOn(vendor,state,date,{panel:true});
    if(!included){
     if(member&&existing?.active!==false&&existing){rows.push({key:channelKey(channel.id,'vendor',id),value:JSON.stringify({...existing,active:false,nationalAssignmentReleasedAt:stamp,updatedAt:stamp})});touched.push(channel.id);}
     continue;
    }
    const owner=document.profiles.find(p=>p.members.some(m=>m.channelId===channel.id&&m.vendorId===id));
    if(owner&&owner.id!==profile.id||existing&&!member)throw fail('같은 회차의 기존 업체 연결을 먼저 확인해 주세요.');
    if(existing?.active===false&&!existing.nationalAssignmentReleasedAt)throw fail('별도로 중지된 업체 연결은 운영자 확인이 필요해요.');
    if(!member){profile.members.push({channelId:channel.id,vendorId:id});profile.revision++;}
    const participation=National.participationFor(vendor,state);
    const next={...(existing||vendor),...(!existing?profile.info:{}),id,channelId:channel.id,active:true,broadcastRegion:National.REGIONS[participation.region]||'',nationalParticipation:participation,updatedAt:stamp};
    delete next.nationalAssignmentReleasedAt;
    if(!existing)next.createdAt=stamp;
    // A grand show includes every region, so a move keeps the same membership.
    // Refresh only that unstarted show's display data, even on a repeat save.
    // Ordinary regional guest/panel assignments must keep their original team.
    const grand=National.isGrand(date)&&Number.isInteger(participation.region);
    if(grand)next.bookingRegion=[0,3,4,6,7][participation.region];
    const moved=grand&&existing&&(National.regionForVendor(existing)!==participation.region||
     existing.broadcastRegion!==next.broadcastRegion||existing.bookingRegion!==next.bookingRegion);
    if(existing&&!grand){next.broadcastRegion=existing.broadcastRegion;delete next.nationalParticipation;}
    if(!existing||existing.active===false||moved){rows.push({key:channelKey(channel.id,'vendor',id),value:JSON.stringify(next)});touched.push(channel.id);}
   }
   if(JSON.stringify(document)!==before)rows.push({key,value:JSON.stringify(document)});
   const result=await commit(rows);touch(ROOT);for(const id of touched)touch(id);return result;
  });
  return run(0);
 }
 return {transaction,reassign,setParticipation};
}
module.exports={createNationalVendorParticipation};
