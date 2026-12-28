'use strict';
const fail=message=>Object.assign(Error(message),{status:409,code:'ROUND_SCOPE_REQUIRED'});
const itemDate=i=>i.attributes?.broadcastDate||i.attributes?.vendor_entry?.broadcastDate||'';
const family=c=>c.id==='national-cre'||c.nationalRound?.parentId==='national-cre'?'national-cre':/^(?:creyon|clab)(?:-|$)/.test(c.id)?'clab':/^(jjunine|rtb)(?:-\d{8})?$/.exec(c.id)?.[1]||c.id;
// An announced special belongs in the agenda even before there is an
// auction channel. Plans never select, create or activate a channel.
const specials=[require('./national-special').GRAND];
function plannedRounds(rounds,now=Date.now()){
 const today=new Date(Number(now)+32400000).toISOString().slice(0,10);
 return specials.filter(s=>s.date>=today&&rounds.some(r=>r.familyId===s.familyId)
  &&!rounds.some(r=>r.familyId===s.familyId&&r.date===s.date&&!r.scopeError)).map(s=>({...s,planned:true}));
}
function displayName(channel,date,fallback=channel.name){
 if(family(channel)!=='national-cre'||!date)return fallback;
 const special=specials.find(s=>s.familyId===family(channel)&&s.date===date);
 if(special)return date.replaceAll('-','.')+' '+special.name;
 const national=require('./national-broadcast'),region=national.regionAt(date);
 const number=national.seasonForDate(date),season=number?'시즌'+number+' ':'';
 return region===null?fallback:`${date.replaceAll('-','.')} ${season}${national.REGIONS[region]}편`;
}
const scopeKey=i=>i.auctionArchiveId?'archive:'+i.auctionArchiveId:itemDate(i)?'date:'+itemDate(i):'current';
function buyerScope(items,anchorId,phoneItems){
 if(anchorId){const anchor=items.find(i=>i.id===anchorId);if(!anchor)throw fail('선택한 낙찰 기록이 없습니다.');return items.filter(i=>scopeKey(i)===scopeKey(anchor));}
 const keys=new Set(phoneItems.map(scopeKey));
 if(keys.size>1)throw fail('여러 회차의 낙찰 내역이 있습니다. 해당 회차의 개체에서 배송·결제를 열어 주세요.');
 return items.filter(i=>keys.has(scopeKey(i)));
}
function currentDate(channel,items){
 const fixed=channel.nationalRound?.date||channel.shippingDefaults?.deliverySchedule?.auctionDate;
 if(fixed)return fixed;
 const candidates=items.filter(i=>!i.auctionArchiveId&&!i.attributes?.roundTargetChannelId),started=candidates.filter(i=>['live','sold'].includes(i.status));
 const dates=[...new Set((started.length?started:candidates).map(itemDate).filter(Boolean))];
 if(dates.length>1)throw fail('여러 방송일의 개체가 있습니다. 회차 준비에서 방송일을 구분한 뒤 다시 열어 주세요.');
 return dates[0]||'';
}
function scopeWorkspace(channel,data,archiveId=''){
 const all=[...new Map([...(data.items||[]),...(data.archivedItems||[])].map(i=>[i.id,i])).values()];
 const date=archiveId?'':currentDate(channel,all);
 const items=all.filter(i=>archiveId?i.auctionArchiveId===archiveId:!i.auctionArchiveId&&!i.attributes?.roundTargetChannelId&&(!date||!itemDate(i)||itemDate(i)===date));
 const ids=new Set(items.map(i=>i.id));
 return {...data,items,archivedItems:[],archivedItemCount:0,shipments:(data.shipments||[]).filter(s=>ids.has(s.itemId)),round:{channelId:channel.id,archiveId,date,name:archiveId?'이전 회차':channel.id==='national-cre'&&date?`전국크레자랑 · ${date} 회차`:channel.name}};
}
async function scopedWorkspace(repository,channel,data,archiveId=''){
 let archive=null;
 if(archiveId){archive=await repository.getRecord(channel.id,'archive',archiveId);if(!archive?.closedAt)throw Object.assign(Error('선택한 보관 회차를 찾을 수 없습니다.'),{status:404});}
 const scoped=scopeWorkspace(channel,data,archiveId);
 if(archive){const dates=[...new Set(scoped.items.map(itemDate).filter(Boolean))];scoped.round={...scoped.round,name:archive.title||'이전 회차',date:dates.length===1?dates[0]:''};}
 return scoped;
}
function assertShipmentScope(channel,data,record,body){
 if(!Object.prototype.hasOwnProperty.call(body,'expectedArchiveId'))return;
 if(!scopeWorkspace(channel,data,body.expectedArchiveId||'').items.some(i=>i.id===record.itemId))throw fail('회차가 변경되었습니다. 해당 회차를 다시 선택한 뒤 저장해 주세요.');
}
async function list(repository,now=Date.now()){
 const [catalog,activeChannelId]=await Promise.all([repository.getCatalog(),repository.getActiveChannel()]),rounds=[];
 const channels=catalog.channels.filter(c=>!c.id.startsWith('checkout-test-'));
 // Empty/cold collections can require a mirror read. Bound parallelism to four
 // channels (eight collection reads), without caching financial or live state.
 for(let start=0;start<channels.length;start+=4){
  const batch=await Promise.all(channels.slice(start,start+4).map(async c=>{
   const [items,archives]=await Promise.all([repository.listRecords(c.id,'item'),repository.listRecords(c.id,'archive')]);
   let date='',scopeError='';try{date=currentDate(c,items)}catch(e){scopeError=e.message}
   const current=scopeError?[]:scopeWorkspace(c,{items}).items;
   const entries=[{channelId:c.id,familyId:family(c),name:displayName(c,date),date,status:c.status,phase:require('./public/round-phase').fromItems(current,date,c.status,now),active:activeChannelId===c.id,itemCount:current.length,soldCount:current.filter(i=>i.status==='sold').length,scopeError}];
   for(const a of archives.filter(a=>a.closedAt)){
    const rows=items.filter(i=>i.auctionArchiveId===a.id),dates=[...new Set(rows.map(itemDate).filter(Boolean))];
    entries.push({channelId:c.id,familyId:family(c),archiveId:a.id,name:displayName(c,dates.length===1?dates[0]:'',a.title||'이전 회차'),date:dates.length===1?dates[0]:'',status:'history',phase:'finished',active:false,itemCount:rows.length,soldCount:rows.filter(i=>i.status==='sold').length});
   }
   return entries;
  }));
  // Promise.all keeps source order even when remote reads complete out of order.
  rounds.push(...batch.flat());
 }
 return {catalogVersion:catalog.version,channels:catalog.channels.filter(c=>!c.id.startsWith('checkout-test-')),activeChannelId,plans:plannedRounds(rounds,now),rounds:rounds.sort((a,b)=>b.date.localeCompare(a.date)||Number(b.active)-Number(a.active)||a.name.localeCompare(b.name,'ko'))};
}
module.exports={plannedRounds,displayName,family,itemDate,currentDate,scopeKey,buyerScope,scopeWorkspace,scopedWorkspace,list,assertShipmentScope};
