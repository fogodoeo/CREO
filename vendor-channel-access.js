'use strict';
const {phone}=require('./vendor-access');
const {orderedReads}=require('./ordered-reads');
const { scheduledDate, schedulable }=require('./vendor-intake-window');
// Match the verified login number to the business contact, never the inquiry number.
// Resolve on every selection/use so contact changes and inactive vendors revoke access.
function createVendorChannelAccess({loadCatalog,vendorDirectory,draftIntakeOpen}){
 return async (verifiedPhone,onlyChannelId='')=>{
  const number=phone(verifiedPhone);if(!number)return [];
  const catalog=await loadCatalog();
  const channels=catalog.channels.filter(c=>(!onlyChannelId||c.id===onlyChannelId)&&c.id!=='national-cre'&&c.dataAdapter==='platform'&&c.features?.shipping!==false&&
   (c.status==='active'||(c.status==='draft'&&scheduledDate(c)&&schedulable(c)&&draftIntakeOpen)));
  const snapshot=channels.length>1?await vendorDirectory.read?.():undefined;
  const groups=await orderedReads(channels,async channel=>{
   const result=[];
   // Prepared rounds can accept their own confirmed vendors without going live.
   if(channel.status==='draft'&&!await draftIntakeOpen(channel))return result;
   for(const vendor of await vendorDirectory.list(channel.id,{snapshot})){
    if(vendor.active===false||vendor.deletedAt||phone(vendor.phone)!==number)continue;
    const profile=channel.nationalRound?.parentId==='national-cre'?await vendorDirectory.profileFor(channel.id,vendor.id,snapshot):null;
    result.push({channelId:channel.id,channelName:channel.name,vendorId:vendor.id,vendorName:vendor.name,createdAt:channel.createdAt||'',...(profile?.members.find(m=>m.channelId==='national-cre')?{nationalCompanyId:profile.members.find(m=>m.channelId==='national-cre').vendorId}:{})});
   }
   return result;
  });
  const result=groups.flat();
  return result.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.channelName.localeCompare(b.channelName,'ko')||a.vendorName.localeCompare(b.vendorName,'ko'));
 };
}
module.exports={createVendorChannelAccess};
