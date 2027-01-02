'use strict';
// One private room per checkout pair and broadcast day. Resolved sold items,
// never a supplied name, phone number, or room ID, grant access on each call.
const crypto=require('node:crypto');
const DAY=86400000,MINUTE=60000,KEEP=30*DAY,OPEN=7*DAY;
const ROOT='creo_talk_v1::',MEDIA='creo_talk_image_v1::';
const message=(text,status=422)=>Object.assign(new Error(text),{status});
const invalid=()=>message('이 거래에서 대화를 열 수 없어요.',403);
const stale=()=>message('거래가 바뀌었어요. 대화 목록을 다시 열어 주세요.',409);
const closed=()=>message('방송 후 7일이 지나 대화가 종료됐어요.',409);
function compactText(input){
 if(typeof input!=='string'||input.length>2000)throw message('메시지는 500자까지 보낼 수 있어요.');
 const text=input.normalize('NFC').replace(/\r\n?/g,'\n').replace(/[\p{Cc}\p{Cf}]/gu,c=>c==='\n'?c:'').trim();
 if(Array.from(text.replace(/[^\p{L}\p{N}]/gu,'')).length<10)throw message('공백과 기호를 빼고 10자 이상 입력해 주세요.');
 if(Array.from(text).length>500)throw message('메시지는 500자까지 보낼 수 있어요.');
 return text;
}
async function compress(value){
 if(!value)return '';
 if(typeof value!=='string'||value.length>634000||!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw message('사진을 다시 선택해 주세요.');
 try{
  const image=require('sharp')(Buffer.from(value.split(',')[1],'base64'),{limitInputPixels:3500000,failOn:'error'});
  const meta=await image.metadata();
  if(!['jpeg','png','webp'].includes(meta.format)||meta.pages>1||!meta.width||!meta.height)throw Error();
  for(const w of [1440,1100,860]){
   const bytes=await image.clone().rotate().resize(w,w,{fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:80}).toBuffer();
   if(bytes.length<=450*1024)return 'data:image/jpeg;base64,'+bytes.toString('base64');
  }
 }catch{}
 throw message('사진을 읽을 수 없어요. 다른 사진을 골라 주세요.');
}
function createTalk({repository,secret,now=Date.now,lock,phoneOf,phoneHash,dateOf,delivery}){
 const key=crypto.createHash('sha256').update('creo-checkout-talk-v1:'+secret).digest();
 const digest=input=>crypto.createHmac('sha256',key).update(JSON.stringify(input)).digest('hex');
 function seal(name,data){
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(name));
  const body=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);
  return {key:name,value:Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64')};
 }
 function unpack(row){
  if(!row)return null;
  try{
   const b=Buffer.from(row.value,'base64'),cipher=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
   cipher.setAAD(Buffer.from(row.key));cipher.setAuthTag(b.subarray(12,28));
   return JSON.parse(Buffer.concat([cipher.update(b.subarray(28)),cipher.final()]));
  }catch{throw message('대화를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.',503)}
 }
 function eligible(source,role){
  const rooms=new Map(),seller=role==='vendor',items=seller?source.items:source.bundleItems;
  const sellers=new Map(source.vendors.map(v=>[v.id,v]));
  for(const it of items){
   if(it.status!=='sold'||!it.vendorId||it.attributes?.quizPrize||seller&&it.vendorId!==source.vendorKey)continue;
   const contact=phoneOf(it),vendor=sellers.get(it.vendorId);
   if(!contact||!vendor||vendor.deletedAt||vendor.active===false)continue;
   const subject=phoneHash(contact);
   if(!seller&&subject!==source.token.phoneHash)continue;
   // A mutable checkout "updated" timestamp can never re-open an old room.
   const date=dateOf(it)||source.round?.key?.match(/^date:(\d{4}-\d\d-\d\d)$/)?.[1]||'';
   let start=Date.parse(date+'T00:00:00+09:00');
   const sale=Date.parse(it.soldAt||it.completedAt||'');
   if(!Number.isFinite(start)&&Number.isFinite(sale))start=Math.floor((sale+32400000)/DAY)*DAY-32400000;
   if(!Number.isFinite(start)||start>now()||now()>=start+KEEP)continue;
   const id=digest([source.channel.id,it.vendorId,vendor.directoryId||'',subject,start,it.auctionArchiveId||'']);
   let room=rooms.get(id);
   if(!room){
    room={id,start,ids:[],key:ROOT+(start+KEEP)+':'+id,readOnly:!['active','archived'].includes(source.channel.status),
     channelId:source.channel.id,round:source.round.key,vendor,phone:contact,items:[]};
    rooms.set(id,room);
   }
   room.ids.push(it.id);
   room.items.push(it);
  }
  return [...rooms.values()];
 }
 function active(room){return !room.readOnly&&now()>=room.start&&now()<room.start+OPEN}
 const notices=require('./checkout-talk-notices').createTalkNotices({
  repository,now,seal,unpack,digest,active,eligible,delivery,openMs:OPEN
 });
 const file=(room,no)=>MEDIA+room.id+':'+no;
 function info(room,data,role){
  const list=data?.messages||[],last=list.at(-1),own=data?.last?.[role]||0;
  const other=role==='buyer'?'vendor':'buyer';
  return {id:room.id,items:room.ids,open:active(room),closesAt:room.start+OPEN,expiresAt:room.start+KEEP,
   unread:list.filter(m=>m.by===other&&m.no>(data?.seen?.[role]||0)).length,
   readUntil:data?.seen?.[other]||0,wait:Math.max(0,own+MINUTE-now()),count:list.length,
   preview:last?.text?.slice(0,82)||'',lastAt:last?.at||0};
 }
 function history(room,data,role,before){
  const list=data?.messages||[];
  const end=Number.isSafeInteger(before)&&before>0?Math.min(list.length,before-1):list.length;
  const messages=list.slice(Math.max(0,end-40),end).map(({no,by,at,text,photo})=>({no,mine:by===role,at,text,photo:!!photo}));
  return {room:info(room,data,role),messages,more:end>40};
 }
 const read=async key=>repository.getRow(key);
 async function handle(role,body,source){
  if(!['buyer','vendor'].includes(role))throw invalid();
  const {action,id}=body;
  if(!['list','read','photo','seen','send'].includes(action))throw message('대화 요청을 확인해 주세요.');
  const related=async()=>{
   const ctx=await source();
   if(!ctx||ctx.channel.id!==body.event||!ctx.round||ctx.round.key!==body.round)throw invalid();
   return eligible(ctx,role);
  };
  if(action==='list'){
   const rooms=await related(),all=new Map();
   for(let n=0;n<rooms.length;n+=30){
    const batch=rooms.slice(n,n+30);
    for(const r of await repository.getRowsByKeys(batch.map(t=>t.key)))all.set(r.key,unpack(r));
   }
   return {rooms:rooms.map(room=>info(room,all.get(room.key),role))};
  }
  const room=(await related()).find(x=>x.id===id);
  if(!room)throw invalid();
  if(action==='read')return history(room,unpack(await read(room.key)),role,body.before);
  if(action==='photo'){
   const data=unpack(await read(room.key));
   if(!Number.isSafeInteger(body.no)||!data?.messages?.[body.no-1]?.photo)throw invalid();
   const photo=unpack(await read(file(room,body.no)));
   if(!photo||now()>=room.start+KEEP)throw invalid();
   return {photo};
  }
  const writing=action==='send';
  if(writing&&!active(room))throw closed();
  const text=writing?compactText(body.text):'';
  if(writing&&!/^[\da-z-]{12,80}$/i.test(String(body.requestId||'')))throw message('메시지를 다시 보내 주세요.');
  const stamp=writing?digest([role,body.requestId]):'',sum=writing?digest([text,body.photo||'']):'';
  return lock('talk:'+room.id,async()=>{
   const raw=await read(room.key),data=unpack(raw)||{messages:[],seen:{},last:{}},rows=[],list=data.messages;
   if(writing){
    const past=list.find(m=>m.stamp===stamp);
    if(past){if(past.sum!==sum)throw stale();return {...history(room,data,role),duplicate:true}}
    if(now()-(data.last[role]||0)<MINUTE)throw message('메시지는 1분에 한 번 보낼 수 있어요.',429);
    const photo=await compress(body.photo);
    if(!active(room))throw closed();
    const no=list.length+1,at=now();
    list.push({no,at,by:role,stamp,sum,text,photo:!!photo});
    data.last[role]=at;
    if(photo)rows.push(seal(file(room,no),photo));
   }else{
    // Only acknowledge the last bubble actually visible in the foreground.
    if(!Number.isSafeInteger(body.through)||body.through<0||body.through>list.length)throw stale();
    if(body.through<=(data.seen[role]||0))return history(room,data,role);
    data.seen[role]=body.through;
   }
   const still=(await related()).find(x=>x.id===id);
   if(!still||writing&&!active(still))throw stale();
   const immediate=writing&&notices.plan(still,data,rows);
   rows.push(seal(room.key,data));
   if(repository.compareAndSwapRows){
    const changes=writing?[]:await notices.readReceipt(still,data,role);
    // A concurrent provider claim can win the queue row. In that case the
    // receipt still commits against the unchanged encrypted conversation.
    const saved=changes.length&&await repository.compareAndSwapRows(room.key,raw?.value??null,
     rows.concat(changes.map(c=>c.row)),changes.map(c=>c.guard));
    if(!saved&&!await repository.compareAndSwapRows(room.key,raw?.value??null,rows))throw stale();
   }else await repository.upsertRows(rows);
   if(immediate)delivery.onFirst?.(still.channelId,immediate);
   return history(still,data,role);
  });
 }
 let cursor='';
 async function cleanup(){
  if(!repository.scanRowsByPrefix)return;
  const page=await repository.scanRowsByPrefix(ROOT,{after:cursor,limit:25});
  for(const row of page.rows){
   const m=row.key.slice(ROOT.length).match(/^(\d{13}):([a-f0-9]{64})$/);
   if(!m||Number(m[1])>now())continue;
   const data=unpack(row);
   await notices.purge(data);
   for(const entry of data.messages)if(entry.photo)await repository.deleteRow(file({id:m[2]},entry.no));
   await repository.deleteRow(row.key);
  }
  cursor=page.nextCursor||'';
 }
 return {handle,cleanup,resolveNotice:notices.resolve,noticeDestination:notices.destination};
}
module.exports={createTalk,compactText};
