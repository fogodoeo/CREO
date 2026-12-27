'use strict';
const {phone}=require('./vendor-access');
const { scheduledDate, schedulable }=require('./vendor-intake-window');
// Match the verified login number to the business contact, never the inquiry number.
// Resolve on every selection/use so contact changes and inactive vendors revoke access.
function createVendorChannelAccess({loadCatalog,vendorDirectory,draftIntakeOpen}){
 return async verifiedPhone=>{
  const number=phone(verifiedPhone);if(!number)return [];
  const catalog=await loadCatalog(),result=[];
  const channels=catalog.channels.filter(c=>c.id!=='national-cre'&&c.dataAdapter==='platform'&&c.features?.shipping!==false&&
   (c.status==='active'||(c.status==='draft'&&scheduledDate(c)&&schedulable(c)&&draftIntakeOpen)));
  for(const channel of channels){
   // Prepared rounds can accept their own confirmed vendors without going live.
   if(channel.status==='draft'&&!await draftIntakeOpen(channel))continue;
   for(const vendor of await vendorDirectory.list(channel.id)){
    if(vendor.active===false||vendor.deletedAt||phone(vendor.phone)!==number)continue;
    const profile=channel.nationalRound?.parentId==='national-cre'?await vendorDirectory.profileFor(channel.id,vendor.id):null;
    result.push({channelId:channel.id,channelName:channel.name,vendorId:vendor.id,vendorName:vendor.name,createdAt:channel.createdAt||'',...(profile?.members.find(m=>m.channelId==='national-cre')?{nationalCompanyId:profile.members.find(m=>m.channelId==='national-cre').vendorId}:{})});
   }
  }
  return result.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.channelName.localeCompare(b.channelName,'ko')||a.vendorName.localeCompare(b.vendorName,'ko'));
 };
}
module.exports={createVendorChannelAccess};
