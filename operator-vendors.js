'use strict';
const National=require('./national-broadcast'),Rounds=require('./operation-rounds');
// A read-only directory across programs. Identity comes from recorded membership,
// never from a matching company name or phone number.
async function listOperatorVendors(channels,vendorDirectory,repository){
 const rows=new Map(),eligible=channels.filter(c=>c.dataAdapter==='platform'&&!c.id.startsWith('checkout-test-')),records=[];let cursor=0;
 const items=new Map();
 await Promise.all(Array.from({length:Math.min(4,eligible.length)},async()=>{while(cursor<eligible.length){const index=cursor++,id=eligible[index].id;const [vendors,entries]=await Promise.all([vendorDirectory.list(id),repository?repository.listRecords(id,'item'):[]]);records[index]=vendors;items.set(id,entries);}}));
 const rounds=repository?(await Rounds.list(repository)).rounds:[];
 const root=eligible.find(c=>c.id==='national-cre');
 const cycle=repository&&root?await repository.getRecord(root.id,'setting','national-cycle-config'):null;
 const calendar=National.applicationCalendar(eligible);
 const booking=cycle?.mode===National.MODE?(await National.createNationalBroadcast(repository).read(root)).state:null;
 for(const [index,channel] of eligible.entries()){
  for(const vendor of records[index]){
   const key=vendor.directoryId||channel.id+':'+vendor.id;
   if(!rows.has(key))rows.set(key,{id:key,name:vendor.name,manager:vendor.manager||'',phone:vendor.phone||'',bankName:vendor.bankName||'',bankAccount:vendor.bankAccount||'',bankHolder:vendor.bankHolder||'',members:[],broadcasts:[]});
   const row=rows.get(key),familyId=Rounds.family(channel),region=National.regionForVendor(vendor);
   row.members.push({channelId:channel.id,channelName:channel.name,vendorId:vendor.id,active:vendor.active!==false,status:channel.status,familyId,region:familyId==='national-cre'?National.REGIONS[region]||'':''});
   function broadcast(date){let entry=row.broadcasts.find(b=>b.familyId===familyId&&b.date===date);if(!entry){entry={familyId,date,region:familyId==='national-cre'?National.sessionName(date):'',scheduled:false,requested:false,itemCount:0,rounds:[]};row.broadcasts.push(entry);}return entry;}
   // A directory membership is not proof of attending every past root-channel show.
   if(channel.id==='national-cre'&&vendor.active!==false&&!vendor.deletedAt){
    for(const date of calendar.dates)if(!calendar.blocked.has(date)&&National.includesRegion(date,region))broadcast(date).scheduled=true;
    for(const r of booking?.reservations||[])if(r.vendorId===vendor.id&&r.status==='confirmed')broadcast(r.date).requested=true;
   }
   for(const round of rounds.filter(r=>r.channelId===channel.id&&!r.scopeError)){
    const own=(items.get(channel.id)||[]).filter(i=>i.vendorId===vendor.id&&(round.archiveId?i.auctionArchiveId===round.archiveId:!i.auctionArchiveId&&!i.attributes?.roundTargetChannelId&&(!round.date||!Rounds.itemDate(i)||Rounds.itemDate(i)===round.date)));
    if(!own.length&&(channel.id==='national-cre'||round.archiveId||vendor.active===false))continue;
    const entry=broadcast(round.date);entry.itemCount+=own.length;entry.rounds.push({channelId:channel.id,archiveId:round.archiveId||'',name:round.name,status:round.status,vendorId:vendor.id,itemCount:own.length});
   }
  }
 }
 const vendors=[...rows.values()].sort((a,b)=>a.name.localeCompare(b.name,'ko'));
 for(const v of vendors)v.broadcasts.sort((a,b)=>a.date.localeCompare(b.date));
 const nationalVendors=root?records[eligible.indexOf(root)]:[];
 return{vendors,rounds,participation:booking?{version:booking.version,regions:National.REGIONS,vendors:nationalVendors.map(v=>({id:v.id,...National.participationFor(v,booking)}))}:null};
}
// A separate, admin-only projection. Never send the full directory, the
// business's legal contact details, or an event-only grant to this view.
async function listOperatorPermitStatuses({vendorDirectory,vendorAccess,transferDocuments,transferVendorSubject,scope,onlyCompanyId}){
 const channel='national-cre';
 const [all,directory,epochs]=await Promise.all([
  vendorDirectory.list(channel,{verifiedDirectory:true}),vendorDirectory.read(),vendorAccess.filingEpochs()
 ]);
 const eligible=new Set(require('./promo-partners').makeCatalog(all).items.map(v=>v.vendorId));
 const profiles=new Map(directory.profiles.map(p=>[p.id,p]));
 const seen=new Set(),vendors=[],contexts=[],indices=[];
 for(const v of all){
  if(onlyCompanyId&&v.id!==onlyCompanyId)continue;
  if(!v.id||v.deletedAt||v.active===false||eligible.has(v.id)!==(scope==='participating'))continue;
  const subject=transferVendorSubject(channel,v,profiles.get(v.directoryId));
  if(seen.has(subject))continue;
  seen.add(subject);
  const profile=profiles.get(v.directoryId);
  if(v.directoryId&&(!profile||profile.deletedAt||!profile.members.some(m=>m.channelId===channel&&m.vendorId===v.id)))
   throw Object.assign(Error('업체 연결이 바뀌었습니다. 다시 조회해 주세요.'),{status:409});
  // Unclaimed accounts cannot submit a current national declaration.
  if(epochs.has(v.id)){
   indices.push(vendors.length);
   const contactEpoch=profile?profile.standaloneFilingEpoch:v.standaloneFilingEpoch;
   contexts.push({vendorSubject:subject,filingEpoch:epochs.get(v.id)||contactEpoch||''});
  }
  vendors.push({name:v.name,status:'pending'});
 }
 const choices=await transferDocuments.operatorPermitStatuses(contexts);
 indices.forEach((at,i)=>{vendors[at].status=choices[i];});
 return {vendors:vendors.sort((a,b)=>a.name.localeCompare(b.name,'ko'))};
}
module.exports={listOperatorVendors,listOperatorPermitStatuses};
