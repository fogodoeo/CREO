'use strict';
// Store opt-ins live beneath the intake + actual broadcast day. Manual places
// retain their original IDs. Each new place gets a stable opaque ID, not the
// next array index, so a stale selection cannot point to a different store.
const {randomUUID}=require('node:crypto');
const National=require('./national-broadcast');
const {createRoundRoster,validDate,plain,ROOT}=require('./vendor-round-roster');
const {itemDate}=require('./operation-rounds');
const {today}=require('./vendor-intake-window');
const fail=(message,status=409)=>Object.assign(new Error(message),{status});
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&!!a&&!!b&&a.normalize('NFKC').toLowerCase().replace(/\s/g,'')===b.normalize('NFKC').toLowerCase().replace(/\s/g,'');
const schedule=c=>c?.nationalRound?.date||c?.shippingDefaults?.deliverySchedule?.auctionDate||'';
const namespace=c=>National.isRegionalRound(c)?ROOT:c.id;
const keyFor=(scope,date)=>'creo_store_pickup::'+scope+'::'+date;
const enabledFor=(channel,label)=>(channel?.shippingDefaults?.pickupLocations||[]).some(l=>same(l,label));
const blockedFor=(channel,label)=>(channel?.shippingDefaults?.disabledPickupLocations||[]).some(l=>same(l,label));
const identity=v=>[v.id,v.directoryId||''].join('/');
const parse=raw=>{
 if(raw===null)return [];
 let state;
 try{state=JSON.parse(raw)}catch{}
 if(state?.version!==1||!Array.isArray(state.places)||state.places.some(p=>
   !p||typeof p.owner!=='string'||!validDate(p.date)||!Number.isSafeInteger(p.revision)||p.revision<1||
   typeof p.label!=='string'||!p.label||typeof p.enabled!=='boolean'||typeof p.address!=='string'||
   (p.enabled&&!p.address)||!/^pickup-[a-f0-9-]{36}$/.test(p.id)))throw fail('직수령 설정을 다시 확인해 주세요.',503);
 return state.places;
};
function validateAddress(input){
 if(typeof input!=='string'||/[\p{Cc}\p{Cf}\p{Cs}<>]/u.test(input))throw fail('매장 주소를 확인해 주세요.',422);
 const value=plain(input);
 if(value.length>160||value.length<5||!/\d/.test(value)||!/[가-힣a-zA-Z]/.test(value)||/https?:\/\/|www\./i.test(value))
   throw fail('도로명과 건물번호 또는 지번을 입력해 주세요.',422);
 return value;
}
function createRoundPickup({directory,booking,entries,repository,now=Date.now,isSold,loadCatalog,withLock,touch=()=>{}}){
 const resolve=createRoundRoster({directory,booking,entries});
 async function read(scope,date){
   const key=keyFor(scope,date),rows=await repository.getRowsByKeys([key]);
   const raw=rows.find(r=>r.key===key)?.value??null;
   return {key,raw,places:parse(raw)};
 }
 // Only an address that the same shop explicitly offered before can be
 // suggested. An address never automatically opts a shop into another event.
 async function previous(catalog,date,vendor,scope){
   if(!vendor.directoryId)return '';
   const eligible=new Set();
   const add=(id,day)=>{
     if(validDate(day)&&day<date&&Date.parse(date)-Date.parse(day)<=365*86400000)eligible.add(keyFor(id,day));
   };
   for(const channel of catalog.channels)if(namespace(channel)===scope)add(scope,schedule(channel));
   if(scope===ROOT)for(const day of National.applicationCalendar(catalog.channels).dates)add(ROOT,day);
   if(!eligible.size)return '';
   const rows=await repository.getRowsByKeys([...eligible]);
   const hits=[];
   for(const row of rows){
     if(!eligible.has(row.key))continue;
     try{
       for(const r of parse(row.value))if(r.enabled&&r.address&&r.directoryId===vendor.directoryId&&r.owner===identity(vendor))hits.push(r);
     }catch{/* A retired or unreadable suggestion must not block a new address. */}
   }
   return hits.sort((a,b)=>b.date.localeCompare(a.date))[0]?.address||'';
 }
 function connection(channel,context){
   const known=schedule(channel),round=context?.round;
   if(round?.archiveId||round?.key?.startsWith('archive:')||channel.status==='archived')return '';
   const date=round?.key?.startsWith('date:')?round.key.slice(5):known;
   if(!validDate(date)||channel.id!==ROOT&&date!==known)return '';
   if(channel.nationalRound&&!National.isRegionalRound(channel))return '';
   return date;
 }
 async function merge(channel,fixed,context={}){
   const date=connection(channel,context);
   if(!date)return fixed;
   // An inactive company or a cancelled booking must never bring back an
   // earlier manual pickup that was explicitly switched off for this day.
   let places;
   try{({places}=await read(namespace(channel),date))}
   catch(err){if(err.status===503)return [];throw err}
   if(!places.length)return fixed;
   const catalog=context.catalog||await loadCatalog();
   let members;
   try{({members}=await resolve({catalog,channel},date,{operator:true}))}
   catch(err){if([403,409].includes(err.status))members=[];else throw err}
   const byId=new Map(members.map(v=>[identity(v),v]));
   const result=fixed.slice();
   for(const record of places){
     const v=byId.get(record.owner);
     if(record.date!==date)continue;
     const idx=result.findIndex(p=>same(p.label,record.label));
     if(!v||!same(v.name,record.label)||!record.enabled||blockedFor(channel,record.label)){
       if(idx>=0)result.splice(idx,1);
       continue;
     }
     const location={type:'pickup',label:record.label,id:record.id,pickupAddress:record.address};
     if(v.logoUrl)location.logoUrl=v.logoUrl;
     if(idx>=0)result[idx]=location;
     else result.push(location);
   }
   return result;
 }
 async function work(context,date,body,operator,suggest){
   const {scope,output,members,owner}=await resolve(context,date,{operator});
   const {catalog}=context;
   const target=output?.id||scope;
   const [{places,raw,key},items,shipments]=await Promise.all([
     read(scope,date),repository.listRecords(target,'item'),repository.listRecords(target,'shipment')]);
   const lots=items.filter(i=>!i.auctionArchiveId&&(itemDate(i)||schedule(output)||'')===date);
   const sold=lots.filter(isSold),ids=new Set(lots.map(i=>i.id));
   const selected=shipments.filter(s=>!s.auctionArchiveId&&ids.has(s.itemId)&&(s.method==='pickup'||s.destinationType==='pickup'));
   const policy=scope===ROOT?null:await entries.policy(output);
   function describe(v){
     const label=plain(v.name),record=places.find(r=>r.owner===identity(v)&&r.date===date);
     const configured=enabledFor(output,label),blocked=blockedFor(output,label);
     const enabled=!blocked&&(record?.enabled??configured);
     const inUse=selected.some(s=>same(s.address,label)||record?.id&&s.destinationId===record.id);
     let reason='';
     if(!label||label.length>60||members.some(row=>row.id!==v.id&&same(row.name,label)))
       reason='업체명을 운영자에게 확인해 주세요.';
     else if(inUse)reason='이미 낙찰자가 선택한 수령지예요.';
     else if(blocked)reason='운영자가 사용을 중지한 수령지예요.';
     else if(!operator){
       if(date<today(now())||policy&&!entries.entriesOpen({channel:output,vendor:v},policy))reason='출품이 마감된 회차예요.';
       else if(sold.some(i=>i.vendorId===v.id||same(i.vendorName,label)))reason='낙찰 후에는 운영자에게 문의해 주세요.';
     }
     return {vendorId:v.id,label,date,enabled,configured,revision:record?.revision||0,reason,
       address:enabled&&record?.enabled?record.address:''};
   }
   if(operator&&body.action==='read')return {date,shops:members.map(v=>({
     ...describe(v),storeAddress:plain(v.address)
   }))};
   const v=operator?members.find(x=>x.id===body.vendorId):owner;
   if(!v)throw fail('이번 회차의 출품 업체를 다시 확인해 주세요.',403);
   const current=describe(v);
   if(body.action==='status')return {date,enabled:current.enabled,revision:current.revision,locked:!!current.reason};
   if(body.action==='read'){
     if(!current.reason){
       const profile=await suggest();
       // Keep an explicit override for this date. For a new date the shop's
       // own registered address takes precedence over an older pickup spot.
       if(profile?.store&&profile.address)current.storeAddress=profile.address;
       if(!current.address){
         const recent=current.storeAddress?'':await previous(catalog,date,v,scope);
         const proposed=recent?{address:recent,source:'이전 직수령 주소'}:profile;
         if(proposed?.address){current.suggestion=proposed.address;current.source=proposed.source}
       }
     }
     return current;
   }
   if(body.action!=='save'||typeof body.enabled!=='boolean')throw fail('직수령 여부를 선택해 주세요.',422);
   const address=body.enabled?validateAddress(body.address):'';
   const unchanged=body.enabled===current.enabled&&address===current.address;
   if(unchanged)return current;
   if(current.reason)throw fail(current.reason);
   if(current.revision!==body.revision)throw fail('직수령 설정이 바뀌었어요. 다시 확인해 주세요.');
   const record={owner:identity(v),date,directoryId:v.directoryId||'',label:current.label,
     revision:current.revision+1,id:'pickup-'+randomUUID(),enabled:body.enabled,address};
   const next=places.filter(r=>r.owner!==record.owner);
   if(next.some(r=>r.enabled&&same(r.label,record.label)))throw fail('같은 이름의 직수령 장소가 있어요.');
   next.push(record);
   const value=JSON.stringify({version:1,places:next});
   if(!await repository.compareAndSwapRows(key,raw,[{key,value}]))throw fail('설정이 변경됐어요. 다시 확인해 주세요.');
   touch(target);
   return {...current,address,revision:record.revision,enabled:record.enabled};
 }
 async function manage(lookup,body,{operator=false,suggest=async()=>null}={}){
   if(!validDate(body.date))throw fail('방송일을 확인해 주세요.',400);
   const date=body.date,session=await lookup();
   if(!session)throw fail('업체 페이지에 다시 로그인해 주세요.',401);
   if(body.action!=='save')return work(session,date,body,operator,()=>suggest(session));
   const original=namespace(session.channel);
   const target=original===ROOT?ROOT+'-'+date.replaceAll('-',''):original;
   // Checkout and operator writes use the same output-channel lock. A
   // concurrent sale or selected location wins over a stale edit.
   return withLock('channel:'+target,async()=>{
     const fresh=await lookup();
     if(!fresh||fresh.channel.id!==session.channel.id||(!operator&&identity(fresh.vendor)!==identity(session.vendor)))
        throw fail('업체 연결이 바뀌었어요. 다시 열어 주세요.',403);
     return work(fresh,date,body,operator,()=>null);
   });
 }
 return {manage,merge};
}
module.exports={createRoundPickup};
