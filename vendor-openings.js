'use strict';
// Only deliberately published, empty profiles accept a first login. The
// verified phone is taken from the session, never from a search or form.
const {randomUUID}=require('node:crypto');
const {channelKey}=require('./platform-core');
const intake=require('./vendor-intake-window');
const KEY='vendor_openings_v1';
const fail=(text,status=409)=>{throw Object.assign(Error(text),{status})};
const validPhone=n=>typeof n==='string'&&/^010\d{8}$/.test(n);
const pack=(key,value)=>({key,value:JSON.stringify(value)});
function createOpenings({repository,directory,loadCatalog,lock,now=Date.now,touch=()=>{}}){
 async function read(){
   const row=(await repository.getRowsByKeys([KEY])).find(r=>r.key===KEY);
   const data=row?JSON.parse(row.value):{version:1,slots:[]};
   if(data.version!==1||!Array.isArray(data.slots))fail('업체 신청 목록을 확인해 주세요.',503);
   return data;
 }
 async function candidates(c,v,profile,offer){
   if(!c||c.status!=='active'||c.vendorAccessMode!=='invite-only'||!intake.schedulable(c)||c.nationalRound||
      c.id==='national-cre'||!intake.scheduledDate(c)||!v||!profile||profile.deletedAt||v.active===false||v.deletedAt||
      profile.members.length!==1||profile.members[0].channelId!==c.id||profile.members[0].vendorId!==v.id||
      !v.name||profile.info.name!==v.name)return false;
   if(offer&&(offer.name!==v.name||offer.profileId!==profile.id||offer.revision!==profile.revision||
      offer.date!==intake.scheduledDate(c)||offer.channelId!==c.id||offer.vendorId!==v.id))return false;
   const policy=await repository.getRecord(c.id,'setting','entry-policy');
   if(!intake.accepting({...intake.windowFor(c,policy,now()),closesAt:policy?.closesAt},now()))return false;
   const privateFields=['manager','phone','inquiryPhone','bankName','bankAccount','bankHolder','address',
      'businessRegistrationNumber','standaloneFilingEpoch','note','kakaoUrl','instagramId'];
   if(privateFields.some(k=>v[k]||profile.info[k]||profile[k]))return false;
   for(const type of ['item','shipment','archive']){
     const rows=await repository.listRecords(c.id,type);
     if(rows.some(r=>r.vendorId===v.id||type==='archive'&&r.closedAt))return false;
   }
   if((await repository.getRowsByKeys(['vendor_entries_v1::'+profile.id])).length)return false;
   return true;
 }
 async function list(phone,operator=false,term,target){
   if(!operator&&!validPhone(phone))return [];
   const doc=await read(),slots=doc.slots.filter(x=>!x.closedAt&&(!term||clean(x.name).includes(term))&&
     (!target||x.channelId===target.channelId&&x.vendorId===target.vendorId));
   if(!slots.length)return [];
   const {channels}=await loadCatalog(),rows=[];
   for(const slot of slots){
     const channel=channels.find(c=>c.id===slot.channelId);
     if(!channel||slot.date<intake.today(now()))continue;
     const [v,profile]=await Promise.all([repository.getRecord(channel.id,'vendor',slot.vendorId),directory.profileFor(channel.id,slot.vendorId)]);
     if(!await candidates(channel,v,profile,slot))continue;
     rows.push({id:slot.id,name:slot.name,auction:channel.name,date:slot.date,panel:slot.panel});
   }
   return rows.sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name,'ko'));
 }
 const change=(fn)=>lock('vendor-openings',async()=>{
   const doc=await read();
   return fn(doc);
 });
 async function update(body,phone){
   const admin=phone===undefined;
   if(!admin&&(!validPhone(phone)||body.consent!==true))fail('인증된 대표 번호를 확인해 주세요.',403);
   const action=admin?body.action:'connect';
   if(admin&&!['publish','withdraw'].includes(action))fail('연결 구분을 확인해 주세요.',422);
   return change(async doc=>{
     const publish=action==='publish',slot=publish?null:doc.slots.find(s=>s.id===body.id);
     if(!publish&&!slot)fail('신청할 업체를 다시 선택해 주세요.');
     if(slot?.closedAt){
       if(!admin&&slot.claimed){
         const owner=await directory.find(slot.channelId,slot.vendorId);
         if(owner&&owner.active!==false&&!owner.deletedAt&&String(owner.phone).replace(/\D/g,'')===phone)
           return {connected:true,duplicate:true,channelId:slot.channelId,vendorId:slot.vendorId};
       }
       fail('이미 연결됐거나 마감된 업체예요. 다시 로그인해 주세요.');
     }
     const channelId=publish?body.channelId:slot.channelId,vendorId=publish?body.vendorId:slot.vendorId;
     if(![channelId,vendorId].every(s=>typeof s==='string'&&/^[a-z0-9_-]{1,64}$/.test(s)))fail('회차와 업체를 확인해 주세요.',422);
     return lock('channel:'+channelId,()=>directory.lifecycle(channelId,vendorId,async(profile,directoryDoc,dirKey)=>{
       const channel=(await loadCatalog()).channels.find(c=>c.id===channelId);
       const v=channel&&await repository.getRecord(channelId,'vendor',vendorId);
       if(action==='withdraw'){
         slot.closedAt=now();
         await repository.upsertRows([pack(KEY,doc)]);return {closed:true};
       }
       if(!await candidates(channel,v,profile,slot))fail('업체 또는 일정이 변경됐어요. 다시 확인해 주세요.');
       if(publish){
         if(v.name!==body.name||body.date!==intake.scheduledDate(channel))fail('선택한 업체와 방송일이 다릅니다.');
         const prior=doc.slots.find(s=>s.channelId===channelId&&s.vendorId===vendorId&&!s.closedAt);
         if(prior){
           if(prior.revision!==profile.revision||prior.profileId!==profile.id||prior.date!==body.date)fail('기존 신청을 마감하고 다시 열어 주세요.');
           return {id:prior.id,duplicate:true};
         }
         const id=randomUUID(),policy=await repository.getRecord(channelId,'setting','entry-policy');
         doc.slots.push({id,channelId,vendorId,profileId:profile.id,revision:profile.revision,name:v.name,
           date:body.date,panel:!!policy?.panelOnlyVendorIds?.includes(vendorId)});
         await repository.upsertRows([pack(KEY,doc)]);return {id};
       }
       if((await directory.list(channelId)).some(row=>row.id!==vendorId&&row.active!==false&&
          String(row.phone||'').replace(/\D/g,'')===phone))fail('이 방송에 이미 연결된 번호입니다. 업체를 확인해 주세요.');
       const changes={phone,inquiryPhone:phone,inquiryPhoneMode:'shared'};
       profile.info={...profile.info,...changes};profile.revision++;profile.updatedAt=new Date(now()).toISOString();
       slot.closedAt=now();slot.claimed=true;
       // Keep the login, the shared profile and the one-use seat atomic.
       await repository.upsertRows([pack(channelKey(channelId,'vendor',vendorId),{...v,...changes}),pack(dirKey,directoryDoc),pack(KEY,doc)]);
       touch(channelId);return {connected:true,channelId,vendorId};
     }));
   });
 }
 // Return names only. Login and membership are always verified separately.
 const clean=s=>String(s||'').normalize('NFKC').replace(/[\s\p{Cf}]/gu,'').toLocaleLowerCase('ko-KR');
 async function names(term){
   if(!term||typeof directory.read!=='function')return [];
   const doc=await directory.read();
   const matches=doc.profiles.filter(p=>!p.deletedAt&&p.info?.phone&&clean(p.info.name).includes(term)&&
     p.members.some(m=>m.channelId!=='national-cre'));
   matches.sort((a,b)=>Number(clean(b.info.name).startsWith(term))-Number(clean(a.info.name).startsWith(term)));
   const rows=new Map();
   for(const p of matches.slice(0,16)){
      if(rows.has(clean(p.info.name)))continue;
      for(const m of p.members.filter(m=>m.channelId!=='national-cre').slice(0,4)){
        const vendor=await repository.getRecord(m.channelId,'vendor',m.vendorId);
        if(!vendor||vendor.active===false||vendor.deletedAt)continue;
        rows.set(clean(p.info.name),{name:p.info.name,registered:true});break;
      }
      if(rows.size===10)break;
   }
   return [...rows.values()];
 }
 async function invitation(phone,channelId,vendorId){
   if(!channelId||!vendorId)return null;
   return (await list(phone,false,'',{channelId,vendorId}))[0]||null;
 }
 return {names,invitation,offers:(phone,term)=>list(phone,false,term),request:(body,phone)=>update(body,phone||''),review:body=>update(body),queue:()=>list('',true)};
}
module.exports={createOpenings};
