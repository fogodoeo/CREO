'use strict';

const ROOT='creo_v2::transfer-documents::';
const PROFILE=ROOT+'profile::';
const DRAFT=ROOT+'sale-party::';
const INK=ROOT+'ink::';
const KST=9*60*60*1000;

// Same local time on the next Korean calendar anniversary. A Feb 29
// confirmation expires on Feb 28, not Mar 1, in the following year.
function anniversary(stamp){
 if(!Number.isSafeInteger(stamp))throw new Error('Invalid transfer use date');
 const date=new Date(stamp+KST);
 if(date.getUTCMonth()===1&&date.getUTCDate()===29)date.setUTCDate(28);
 date.setUTCFullYear(date.getUTCFullYear()+1);
 const result=date.getTime()-KST;
 if(!Number.isSafeInteger(result))throw new Error('Invalid transfer expiry date');
 return result;
}
function expiry(key,value){
 if(!value)return null;
 if(key.startsWith(PROFILE)){
  if(!value.party&&!value.signature&&!value.publicationAt&&!Object.keys(value.preferences||{}).length)return null;
  // The original profile schema recorded only updatedAt.
  return anniversary(value.lastUsedAt??value.updatedAt);
 }
 if(key.startsWith(DRAFT))return anniversary(value.lastUsedAt??value.confirmedAt);
 if(key.startsWith(INK))return anniversary(value.lastUsedAt);
 return null;
}
function clearProfile(value){
 // Advance the version even if the owner never visits again. An open form
 // must not restore expired fields or overwrite freshly saved defaults.
 if(!Number.isSafeInteger(value.revision))throw new Error('Invalid transfer revision');
 return {revision:value.revision+1};
}
function visible(key,value,at){
 const until=expiry(key,value);
 if(until===null||until>at)return value;
 return key.startsWith(PROFILE)?clearProfile(value):null;
}

// One bounded page per maintenance tick. No scans of documents, snapshots,
// receipts, auction records or notification payloads. Gate reads separately,
// so downtime or a delayed mirror cannot make expired values usable.
function createCleanup({repository,now,openRow,seal,lock}){
 const pages=[PROFILE,DRAFT,INK].map(prefix=>({prefix,after:'',next:0}));
 let pending,index=0;
 async function run(){
  const at=now();
  for(let i=0;i<pages.length;i++){
   const cursor=pages[index];
   index=(index+1)%pages.length;
   if(cursor.next>at)continue;
   const {prefix,after}=cursor;
   const page=await repository.scanRowsByPrefix(prefix,{after,limit:prefix===DRAFT?64:12});
   if(!Array.isArray(page.rows)||(page.nextCursor&&page.nextCursor===after))throw new Error('Invalid transfer inventory');
   let cleared=0,invalid=0,conflicts=0;
   for(const row of page.rows){
    if(!row.key.startsWith(prefix))throw new Error('Unexpected transfer inventory key');
    let replacement;
    try{
     const value=openRow(row);
     const clean=visible(row.key,value,at);
     if(clean===value)continue;
     replacement=clean?seal(row.key,clean):{key:row.key,delete:true};
    }catch{invalid++;continue;}
    const committed=await lock(row.key,async()=>{
     if(repository.compareAndSwapRows){
      // Materialize a cold mirror row before the SQLite transaction. The
      // scan may be stale by now. Never replace a concurrent renewal.
      if(repository.mirror)await repository.getRow(row.key);
      return repository.compareAndSwapRows(row.key,row.value,[replacement]);
     }
     if(repository.expireTransferRow)return repository.expireTransferRow(row.key,row.value,replacement);
     throw new Error('Conditional transfer cleanup unavailable');
    });
    if(committed)cleared++;else conflicts++;
   }
   cursor.after=page.nextCursor||'';
   if(!cursor.after)cursor.next=at+6*60*60*1000;
   if(invalid)throw new Error('Unreadable transfer rows skipped: '+invalid);
   return {scanned:page.rows.length,cleared,conflicts,more:!!cursor.after};
  }
  return {scanned:0,cleared:0,conflicts:0,more:false};
 }
 return function cleanupExpired(){
  if(!pending)pending=run().finally(()=>{pending=null;});
  return pending;
 };
}
module.exports={anniversary,expiry,visible,clearProfile,createCleanup,ROOT};
