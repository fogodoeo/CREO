'use strict';
const {captureIdFor}=require('./capture-api');
const {checkoutItem}=require('./checkout-item-data');
const {channelKey}=require('./platform-core');

// Restrict reads to the items already authorized for this buyer or seller.
// A seller may have dozens of sales. Keep the mirror's URL and request count bounded.
async function readCaptures(repository,channelId,items){
 const ids=new Map(items.filter(i=>i?.id).map(i=>[i.id,captureIdFor(channelId,i.id)]));
 const photos=new Map();
 if(!ids.size)return photos;
 if(typeof repository.getRowsByKeys!=='function'||(ids.size===1&&repository.getRecord)){
  await Promise.all([...ids].map(async([itemId,id])=>{
   try{photos.set(itemId,await repository.getRecord(channelId,'capture',id))}
   catch{} // Photos are optional even if storage is unavailable.
  }));
  return photos;
 }
 const byKey=new Map([...ids].map(([itemId,id])=>[channelKey(channelId,'capture',id),itemId]));
 const keys=[...byKey.keys()];
 for(let offset=0;offset<keys.length;offset+=32){
  const batch=keys.slice(offset,offset+32);
  let rows;
  try{rows=await repository.getRowsByKeys(batch)}catch{continue}
  if(!Array.isArray(rows))continue;
  for(const row of rows){
   if(!row||!batch.includes(row.key))continue;
   const itemId=byKey.get(row.key);
   let capture;
   try{capture=typeof row.value==='string'?JSON.parse(row.value):row.value}catch{continue}
   if(capture?.id===ids.get(itemId))photos.set(itemId,capture);
  }
 }
 return photos;
}
async function withCapturePhotos(repository,channelId,items){
 const captures=await readCaptures(repository,channelId,items);
 return items.map(item=>{
  const capture=captures.get(item.id);
  if(!capture||capture.channelId!==channelId||capture.itemId!==item.id||capture.status!=='complete'||capture.confirmed!==true||!/^[-\w]{16,80}$/.test(capture.shareToken||'')||!/^[-\w]{16,80}$/.test(capture.confirmationId||''))return item;
  const base=`/api/capture/image/${encodeURIComponent(channelId)}/${encodeURIComponent(capture.shareToken)}`;
  const projected=checkoutItem(item),parentCount=(projected.parents||[]).reduce((n,p)=>n+p.media.length,0);
  const media=(projected.media||[]).filter(photo=>photo.url.split('?')[0]!==base).slice(0,Math.max(0,11-parentCount));
  return {...item,media:[{url:base+'?confirmation='+encodeURIComponent(capture.confirmationId),label:'경매 현장 사진'},...media]};
 });
}
async function withCollectionCapturePhotos(repository,channelId,records,items){
 const eligible=items.filter((_,index)=>records[index].recordState==='current');
 const hydrated=await withCapturePhotos(repository,channelId,eligible);
 let index=0;
 return items.map((item,i)=>records[i].recordState==='current'?hydrated[index++]:item);
}
module.exports={withCapturePhotos,withCollectionCapturePhotos};
