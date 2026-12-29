'use strict';
const crypto=require('node:crypto');
const {channelKey}=require('./platform-core');
const Legacy=require('./broadcast-booking');
const Inbound=require('./public/broadcast-inbound-core'),inboundData=require('./public/broadcast-inbound-data.json');
const Origin=require('./public/broadcast-origin-core');
const Tasks=require('./public/vendor-task-state');
const Intake=require('./vendor-intake-window');
const {GRAND,isGrand,isPanelOnly,canGrandPanel}=require('./national-special');
const REGIONS=['서울·인천','경기','전라·충청','대구·경북','부산·울산·경남'];
const START='2026-10-14',MODE='regional-cycle-v1',ENTRY_COUNT=4,KEY=channelKey('national-cre','setting','national-broadcasts');
// Each announced cycle is explicit; unannounced weeks remain closed.
const NOVEMBER_DATES=Object.freeze(['2026-11-09','2026-11-11','2026-11-16','2026-11-18','2026-11-23']);
const SEASON3_START='2026-11-25';
const SEASON3_DATES=Object.freeze([SEASON3_START,'2026-11-30','2026-12-02','2026-12-07','2026-12-09']);
// Confirmed dates are bookable. Never publish future turns by extrapolating the cycle.
const SEASON4_DATES=Object.freeze(['2027-01-04','2027-01-06','2027-01-11','2027-01-13','2027-01-18']);
const SEASON4_ROTATION=SEASON4_DATES;
const SEASON5_START='2027-01-20';
const seasonForDate=date=>SEASON4_DATES.includes(date)?4:date>=SEASON5_START&&scheduled(date)?5:null;
const EXCLUDED_REGION='참여 제외';
const APPLICATION_DATES=Object.freeze([START,'2026-10-19','2026-10-21','2026-10-26','2026-10-28',...NOVEMBER_DATES,...SEASON3_DATES,GRAND.date,...SEASON4_DATES,SEASON5_START]);
const entryCountFor=date=>isGrand(date)?1:ENTRY_COUNT;
const includesRegion=(date,region)=>region!==-1&&(isGrand(date)||(Number.isInteger(region)&&regionAt(date)===region));
const sessionName=date=>isGrand(date)?GRAND.name:REGIONS[regionAt(date)]||'';
const fail=(message,status=409)=>Object.assign(Error(message),{status});
const uuid=()=>crypto.randomUUID();
const validCapacity=value=>value===null||(Number.isSafeInteger(value)&&value>=4);
function entryProgress(r,entries,entryLimit=r.entryIds.length){
 const slots=r.entryIds.map(id=>entries.find(e=>e.id===id)||null),completed=slots.filter(e=>e&&['submitted','approved'].includes(e.status)).length;
 const excessSubmitted=slots.slice(entryLimit).filter(e=>e&&['submitted','approved'].includes(e.status)).length;
 return {entries:slots,completed,entryLimit,excessSubmitted,registrationComplete:Tasks.broadcastRegistrationComplete({entries:slots.slice(0,entryLimit),completed,entryLimit,excessSubmitted})};
}
function regionIndex(name){return ['서울','인천','서울+인천'].includes(name)?0:REGIONS.indexOf(name);}
function legacyRegion(v){if(v?.broadcastRegion===EXCLUDED_REGION)return -1;const region=regionIndex(v?.broadcastRegion);if(region>=0)return region;return [0,0,1,1,2,2,3,4][v?.bookingRegion]??null;}
// Participation is local to this program, never a shared business/account field.
// Old -1 region assignments remain readable until an operator saves explicitly.
function participationFor(v,state={}){
 const saved=state.participation?.[v?.id]||v?.nationalParticipation;
 if(saved&&typeof saved.enabled==='boolean')return {enabled:saved.enabled,region:Number.isInteger(saved.region)&&saved.region>=0&&saved.region<REGIONS.length?saved.region:null};
 const region=state.regions?.[v?.id]??legacyRegion(v);
 return {enabled:region!==-1,region:Number.isInteger(region)&&region>=0&&region<REGIONS.length?region:null};
}
function regionForVendor(v){const p=participationFor(v);return p.enabled?p.region:-1;}
function grandPanelSlot(state,date,vendor){
 return !!vendor&&vendor.active!==false&&!vendor.deletedAt&&isGrand(date)&&canGrandPanel(vendor.id)
  &&(isPanelOnly(vendor.id)||participationFor(vendor,state).enabled)&&state.panels?.[date]?.[vendor.id]===1;
}
function participatesOn(v,state,date,{panel=false}={}){
 if(isGrand(date)&&isPanelOnly(v?.id))return panel&&grandPanelSlot(state,date,v);
 const p=participationFor(v,state);
 return !!v&&v.active!==false&&!v.deletedAt&&p.enabled&&(includesRegion(date,p.region)
  ||(state.reservations||[]).some(r=>r.vendorId===v.id&&r.date===date&&r.status==='confirmed'&&r.guest===true)
  ||panel&&(state.panels?.[date]?.[v.id]||0)>0);
}
function regionEntryPolicy(state,region,vendors,date=''){
 const guests=new Set((state.reservations||[]).filter(r=>date&&r.date===date&&r.status==='confirmed'&&r.guest===true).map(r=>r.vendorId));
 const ids=new Set(vendors.filter(v=>v.id&&v.active!==false&&!v.deletedAt&&participationFor(v,state).enabled&&(isGrand(date)?!isPanelOnly(v.id):participationFor(v,state).region===region||guests.has(v.id))).map(v=>v.id));
 return {regionVendorCount:ids.size,vendorEntryLimit:entryCountFor(date)};
}
function scheduled(date){return /^\d{4}-\d{2}-\d{2}$/.test(date||'')&&Number.isFinite(Legacy.start(date))&&Legacy.day(Legacy.start(date))===date&&date>=START&&[1,3].includes(new Date(date+'T00:00:00Z').getUTCDay());}
function isRegionalRound(channel){
 const date=channel?.nationalRound?.date;
 return channel?.nationalRound?.parentId==='national-cre'&&scheduled(date)
  &&channel.id==='national-cre-'+date.replaceAll('-','')&&channel.dataAdapter==='platform';
}
function applicationCalendar(channels=[]){
 const dates=new Set(APPLICATION_DATES),blocked=new Set();
 for(const channel of channels){
  if(!isRegionalRound(channel))continue;
  const date=channel.nationalRound.date;
  if(!['active','draft'].includes(channel.status)||channel.features?.auction===false||channel.features?.shipping===false)blocked.add(date);
  else dates.add(date);
 }
 return {dates,blocked};
}
function regionAt(date){
 if(isGrand(date)||!scheduled(date))return null;
 const announcedRegion=(date>=SEASON4_DATES[0]?SEASON4_ROTATION:NOVEMBER_DATES).indexOf(date);
 if(announcedRegion>=0)return announcedRegion;
 const anchor=date>=SEASON5_START?SEASON5_START:date>=SEASON3_START?SEASON3_START:START;
 const days=Math.round((Date.parse(date+'T00:00:00Z')-Date.parse(anchor+'T00:00:00Z'))/86400000);
 return (Math.floor(days/7)*2+(days%7>=5?1:0))%5;
}
function createNationalBroadcast(repository,{now=Date.now,entries,notificationService,contextForVendor,withParticipation}={}){
 const reservedQuantity=(state,date)=>state.reservations.filter(r=>r.date===date&&r.status==='confirmed'&&(Legacy.start(date)<=now()||!state.participation?.[r.vendorId]||participatesOn({id:r.vendorId},state,date))).reduce((sum,r)=>sum+(Legacy.start(date)>now()?Math.min(r.quantity,entryCountFor(date)):r.quantity),0);
 const empty=()=>({schema:1,version:0,defaults:{maxQuantity:null,closeHours:72,entryHours:24,selfHours:72,responseHours:24},sessions:{},regions:{},reservations:[],requests:[],audit:[]});
 async function active(channel){return Legacy.enabled(channel)&&(await repository.getRecord(channel.id,'setting','national-cycle-config'))?.mode===MODE;}
 async function read(channel){
  if(!await active(channel))throw fail('전국크레자랑 방송 설정을 확인해 주세요.',404);
  const rows=await repository.getRowsByKeys([KEY]),raw=rows[0]?.value??null;
  if(raw===null&&repository.mirror&&repository.lastMirrorError)throw fail('방송 저장소에 연결하지 못했어요. 다시 시도해 주세요.',503);
  let state;try{state=raw===null?empty():JSON.parse(raw)}catch{throw fail('방송 자료를 읽지 못했어요. 운영자에게 문의해 주세요.',503)}
  if(state.schema!==1||!Array.isArray(state.reservations)||!Array.isArray(state.requests))throw fail('방송 자료를 확인할 수 없어요.',503);
  return {state,raw};
 }
  // Regional broadcasts have no automatic intake or entry deadline, including
  // sessions created under the old 72/24-hour defaults. Manual pauses still apply.
 function session(state,date){
  const s=Legacy.session(state,date);
  // The nationwide event has no regional capacity cap. Preserve an explicit date override.
  if(isGrand(date))Object.assign(s,{allRegions:true,maxQuantity:state.sessions[date]?.maxQuantity??null});
  return {...s,season:seasonForDate(date),closesAt:null,entriesDueAt:null,selfUntil:null,region:regionAt(date),regionName:sessionName(date)};
 }
 async function calendar(context){
  const catalog=context.catalog||await repository.getCatalog();
  return applicationCalendar(catalog.channels);
 }
 function dates(state,calendar,records=state.reservations){
  return [...new Set([...calendar.dates,...records.map(r=>r.date).filter(scheduled)])].sort();
 }
 function policySession(state,date,vendors){return {...session(state,date),...regionEntryPolicy(state,regionAt(date),vendors,date)};}
 function limitFor(state,r,vendors){return Legacy.start(r.date)<=now()?r.entryIds.length:Math.min(r.entryIds.length,entryCountFor(r.date));}
 function limitMessage(date){return isGrand(date)?'전국 크레 대자랑은 업체당 1마리만 출품할 수 있어요. 새로고침 후 확인해 주세요.':'전국크레자랑은 모든 업체가 4마리씩 출품합니다. 새로고침 후 확인해 주세요.';}
 function panelLimit(state,date,vendor){
  if(isGrand(date))return grandPanelSlot(state,date,vendor)?1:0;
  const p=participationFor(vendor,state);
  if(!p.enabled)return 0;
  // Being in the region grants ordinary entry only. Panel slots belong to
  // a specific vendor on a specific date (and may waive fees).
  return state.panels?.[date]?.[vendor.id]??0;
 }
 function availability(state,date,region,vendorId,vendors,calendar,operator=false){
  if(!scheduled(date))return {date,maxQuantityAvailable:0,reason:'방송일을 선택해 주세요.'};
  const s=policySession(state,date,vendors),block=reason=>({...s,maxQuantityAvailable:0,reason});
  if(calendar.blocked.has(date))return {...block('접수가 중지된 방송이에요.'),paused:true};
  if(!calendar.dates.has(date))return {...block('아직 신청을 받지 않는 방송이에요.'),paused:true};
  if(isGrand(date)&&isPanelOnly(vendorId))return block('특별 패널은 패널개체로 등록해 주세요.');
  if(region===-1)return block('방송 참여에서 제외된 업체입니다. 운영자에게 문의해 주세요.');
  if(!s.allRegions&&!Number.isInteger(region))return block('업체 지역을 먼저 등록해 주세요.');
  if(!s.allRegions&&region!==s.region)return block(s.regionName+' 방송이에요.');
  if(!['draft','active'].includes(state.channelStatus||'active'))return block('종료된 채널이에요.');
  if(s.paused)return block('접수가 마감됐어요.');
   if(date<Legacy.day(now()))return block('지난 방송이에요.');
  if(state.reservations.some(r=>r.vendorId===vendorId&&r.date===date&&r.status==='confirmed'))return block('이미 신청한 방송이에요.');
  if(!operator&&Intake.pending(date,now()))return block('방송 8일 전부터 출품할 수 있어요.');
  // Keep one regular regional intake in front of each shop. A separate
  // panel assignment or a previously saved entry must remain accessible.
  if(date>=SEASON5_START&&!(state.panels?.[date]?.[vendorId]>0)){
   const today=Legacy.day(now());
   const earlier=[...calendar.dates].filter(d=>d>=SEASON4_DATES[0]&&d>=today&&d<date&&!calendar.blocked.has(d)
    &&!state.sessions?.[d]?.paused&&regionAt(d)===s.region).sort()[0];
   if(earlier)return {...block('이전 회차 접수 후 열려요.'),waitForDate:earlier};
  }
  const available=s.maxQuantity===null?s.vendorEntryLimit:Math.min(s.vendorEntryLimit,s.maxQuantity-reservedQuantity(state,date));
  if(available<s.vendorEntryLimit)return block('방송 정원이 찼어요.');
  return {...s,maxQuantityAvailable:available,reason:''};
 }
 async function view(context){
  const {state}=await read(context.channel),participation=participationFor(context.vendor,state),region=participation.enabled?participation.region:-1;
  const plan=await calendar(context);
  const entryState=context.profile?await entries.read(context):{entries:[],parents:[],media:[],events:[]};
  const intakeOpen=entryState.events.some(e=>e.id===context.channel.id&&e.entriesOpen);
  if(context.profile&&entries.auctionPhotos)entryState.auctionItems=(await entries.auctionPhotos(context)).map(item=>{
   const canEdit=item.canEdit&&item.date>=Legacy.day(now())&&participatesOn(context.vendor,state,item.date,{panel:item.auctionKind==='event'});
   const canCorrect=canEdit&&!plan.blocked.has(item.date)&&['active','draft'].includes(context.channel.status)&&!state.sessions?.[item.date]?.paused;
   return {...item,canEdit,correction:canCorrect?item.correction:undefined};
  });
  const bookedDates=new Set((entryState.auctionItems||[]).filter(i=>i.auctionKind!=='event'&&!i.archived).map(i=>i.date));
  const reservations=state.reservations.filter(r=>r.vendorId===context.vendor.id).map(r=>{
   const participationBlocked=r.date>=Legacy.day(now())&&!participatesOn(context.vendor,state,r.date);
   return {...r,linkCode:undefined,participationBlocked,session:{...policySession(state,r.date,context.vendors),...(participationBlocked||plan.blocked.has(r.date)?{paused:true}:{})},...entryProgress(r,entryState.entries,limitFor(state,r,context.vendors)),...(bookedDates.has(r.date)&&r.status==='confirmed'?{broadcastRegistered:true,registrationComplete:true}:{}),proposal:null,history:state.audit.filter(a=>a.reservationId===r.id)};
  });
  const place=Origin.locality(inboundData,context.vendor.address,REGIONS[region]);
  // A guest panel has no regional reservation. Keep its existing work visible
  // (read-only) when the operator pauses a dated broadcast.
  const panelDates=(entryState.entries||[]).filter(e=>e.channelId===context.channel.id&&e.channelVendorId===context.vendor.id&&e.auctionKind==='event'&&e.status!=='deleted'&&e.broadcastDate).map(e=>({date:e.broadcastDate}));
  const broadcastDates=dates(state,plan,[...reservations,...panelDates,...(entryState.auctionItems||[])]).map(d=>{
   const limit=panelLimit(state,d,context.vendor),dedicated=isGrand(d)&&isPanelOnly(context.vendor.id);
   const available=availability({...state,channelStatus:context.channel.status},d,region,context.vendor.id,context.vendors,plan);
   const opensOn=Intake.pending(d,now());
   if(opensOn)available.opensOn=opensOn;
   if(bookedDates.has(d)){
    available.broadcastRegistered=true;available.maxQuantityAvailable=0;
    available.reason='방송 등록 완료';
   }
   return {...available,...(!intakeOpen&&available.maxQuantityAvailable?{maxQuantityAvailable:0,reason:'접수가 마감됐어요.'}:{}),
    participationBlocked:!participatesOn(context.vendor,state,d,{panel:true}),panelLimit:limit,
    panelAssigned:limit>0,...(dedicated?{panelOnly:true}:{})};
  });
  for(const d of broadcastDates){
   const round=context.catalog?.channels?.find(c=>c.nationalRound?.parentId===context.channel.id&&c.nationalRound.date===d.date&&['active','draft'].includes(c.status));
   if(round)d.previewChannelId=round.id;
  }
  return {mode:MODE,enabled:true,dodosiInboundDestination:'하이딩플레이스',version:state.version,now:new Date(now()).toISOString(),channel:{id:context.channel.id,name:context.channel.name,status:context.channel.status},vendor:{id:context.vendor.id,name:context.vendor.name,region:REGIONS[region]||'',locality:place?{id:place.id,city:place.city,district:place.district,label:place.label}:null,inboundOrigins:state.inboundOrigins?.[context.vendor.id]||{}},inboundCarriers:['dodosi'],inboundScheduleReview:true,inboundDestinations:{dodosi:'[대구/동구] 하이딩플레이스'},inboundDestinationPhones:{},regions:REGIONS,dates:broadcastDates,reservations,entryState,pendingCount:reservations.filter(r=>r.status==='confirmed'&&!r.participationBlocked&&!r.session.paused&&r.date>=Legacy.day(now())&&!r.registrationComplete).length};
 }
 async function summary(context){
  const v=await view(context),open=v.entryState.events?.some(e=>e.id===context.channel.id&&e.entriesOpen);
  const broadcasts=Tasks.vendorBroadcasts(v);
  const panels=broadcasts.filter(b=>b.panelOnly&&open&&b.canStart&&!b.complete).length;
  const attentionCount=panels+v.dates.filter(d=>!d.panelOnly&&(d.allRegions||d.regionName===v.vendor.region)&&!d.participationBlocked&&!d.paused&&Tasks.broadcastNeedsAction(d,v.reservations.find(r=>r.date===d.date&&r.status==='confirmed'),v.now,open)).length;
  return {enabled:true,mode:MODE,pendingCount:v.pendingCount+panels,attentionCount,hasPastBroadcast:broadcasts.some(r=>r.past),
   agenda:Tasks.vendorAgenda(v),
   broadcasts:broadcasts.map(({date,region,past,complete,count,panelOnly})=>{
    const d=v.dates.find(s=>s.date===date);
    return {date,region,past,complete,count,...(panelOnly?{panelOnly:true}:{}),
     ...(d?.season?{season:d.season}:{}),listed:!!d&&!past&&!d.paused&&!d.participationBlocked&&(open||count>0)};
   })};
 }
 async function command(context,input,{operator=false}={}){
  if(!['draft','active'].includes(context.channel.status)||(!operator&&context.vendor?.active===false))throw fail('현재 방송을 변경할 수 없어요.',403);
  if(!repository.compareAndSwapRows)throw fail('방송 저장소를 확인해 주세요.',503);
  const {state,raw}=await read(context.channel),requestId=String(input.requestId||''),type=input.type;
  if(!/^[a-zA-Z0-9_-]{8,80}$/.test(requestId))throw fail('요청을 다시 확인해 주세요.',422);
  const allowed=operator?['session','defaults','region','participation','cancel','panel-assignment','guest-assignment']:['reserve','save-entry','save-entries','reopen-entry','save-panels','reopen-panel','delete-panel','parent-photos','pickup','inbound-origin'];
  if(!allowed.includes(type))throw fail('이 작업을 실행할 수 없어요.',403);
  const clean={...input};for(const k of ['requestId','code','token','bookingCode'])delete clean[k];
  const signature=crypto.createHash('sha256').update(JSON.stringify(clean)).digest('hex'),requestKey=(operator?'operator':context.vendor.id)+':'+requestId,prior=state.requests.find(r=>r.key===requestKey);
  if(prior){if(prior.signature!==signature)throw fail('요청 내용이 변경됐어요. 다시 확인해 주세요.');return {result:prior.result,duplicate:true};}
  const plan=await calendar(context);
  let r,result='',action='';
  if(type==='parent-photos')return entries.updateItemParents(context,input);
  // Panel entries are independent of normal reservation slots.
  // The trusted broadcast context owns the fee classification, never a client flag.
  if(['save-panels','reopen-panel','delete-panel'].includes(type)){
   const date=input.date,limit=panelLimit(state,date,context.vendor);
   if(!context.profile||!plan.dates.has(date)||!limit)throw fail('업체에 배정된 방송일을 선택해 주세요.',403);
   if(plan.blocked.has(date)||session(state,date).paused)throw fail('접수가 마감된 방송이에요.');
   if(type==='save-panels'&&Intake.pending(date,now()))throw fail('방송 8일 전부터 출품할 수 있어요.');
   const data=await entries.read(context);
   const owned=id=>data.entries.find(e=>e.id===id&&e.channelId===context.channel.id&&e.channelVendorId===context.vendor.id&&e.broadcastDate===date&&e.auctionKind==='event');
   if(type!=='save-panels'){
    return entries.command({...context,nationalBroadcast:{id:'panel:'+date,date,slot:0,today:Legacy.day(now()),panel:true}},
     {type:type==='delete-panel'?'delete':'withdraw',id:input.entryId,broadcastDate:date,expectedVersion:input.expectedVersion,requestId});
   }
   if(!Array.isArray(input.entries)||!input.entries.length||input.entries.length>100||input.entries.some(row=>!row?.entry?.id)||new Set(input.entries.map(row=>row.entry.id)).size!==input.entries.length)throw fail('등록할 패널개체를 확인해 주세요.',422);
   for(const row of input.entries){
    const existing=data.entries.find(e=>e.id===row.entry?.id);
    if(existing&&!owned(existing.id))throw fail('일반 출품이나 다른 방송의 개체를 패널로 변경할 수 없어요.',403);
   }
   const ids=new Set(data.entries.filter(e=>owned(e.id)).map(e=>e.id));
   for(const row of input.entries)ids.add(row.entry.id);
   if(ids.size>limit)throw fail(`이 방송에는 패널개체 ${limit}마리까지 등록할 수 있어요.`);
   return entries.saveMany(context,input.entries.map((row,index)=>({broadcast:{id:'panel:'+date,date,slot:index,today:Legacy.day(now()),panel:true},input:{type:input.submit===true?'submit':'save',entry:row.entry,parents:row.parents,expectedVersion:row.expectedVersion,...(row.replaceSubmitted===true?{replaceSubmitted:true}:{})}})),requestId);
  }
  if(type==='save-entries'){
   r=state.reservations.find(r=>r.id===input.id&&r.vendorId===context.vendor.id&&r.status==='confirmed');
   if(!r||!context.profile)throw fail('출품할 방송을 다시 확인해 주세요.',403);
   if(!participatesOn(context.vendor,state,r.date))throw fail('현재 참여 중인 지역의 방송만 출품할 수 있어요.',403);
   if(plan.blocked.has(r.date)||session(state,r.date).paused)throw fail('접수가 마감된 방송이에요.');
   if(!Array.isArray(input.entries)||!input.entries.length||input.entries.length>r.entryIds.length||input.entries.some(row=>!row||!Number.isInteger(row.slot)||row.slot<0||row.slot>=r.entryIds.length)||new Set(input.entries.map(row=>row.slot)).size!==input.entries.length)throw fail('등록할 개체를 다시 확인해 주세요.',422);
   if(input.entries.some(row=>row.slot>=limitFor(state,r,context.vendors)))throw fail(limitMessage(r.date));
    return entries.saveMany(context,input.entries.map(row=>({broadcast:{id:r.id,date:r.date,slot:row.slot,today:Legacy.day(now())},input:{type:input.submit===true?'submit':'save',...(row.replaceSubmitted===true?{replaceSubmitted:true}:{}),entry:{...row.entry,id:r.entryIds[row.slot]},parents:row.parents,expectedVersion:row.expectedVersion}})),requestId);
  }
  if(type==='save-entry'||type==='reopen-entry'){
   r=state.reservations.find(r=>r.id===input.id&&r.vendorId===context.vendor.id&&r.status==='confirmed');
   if(!r||!Number.isInteger(input.slot)||input.slot<0||input.slot>=r.entryIds.length)throw fail('출품할 방송과 개체를 확인해 주세요.',403);
   if(!participatesOn(context.vendor,state,r.date))throw fail('현재 참여 중인 지역의 방송만 출품할 수 있어요.',403);
   if(plan.blocked.has(r.date)||session(state,r.date).paused)throw fail('접수가 마감된 방송이에요.');
   if(type==='save-entry'&&input.slot>=limitFor(state,r,context.vendors))throw fail(limitMessage(r.date));
   if(!context.profile)throw fail('업체 페이지를 다시 열어 주세요.');
   const scoped={...context,nationalBroadcast:{id:r.id,date:r.date,slot:input.slot,today:Legacy.day(now())}};
   const payload=type==='reopen-entry'?{type:'withdraw',id:r.entryIds[input.slot]}:{type:input.submit===true?'submit':'save',entry:{...input.entry,id:r.entryIds[input.slot]},parents:input.parents};
    return entries.command(scoped,{...payload,replaceSubmitted:input.replaceSubmitted===true,expectedVersion:input.expectedVersion,requestId});
  }
  if(isGrand(input.date)&&(type==='guest-assignment'||type==='panel-assignment'&&(!canGrandPanel(input.vendorId)||input.quantity>1)))throw fail('대자랑은 일반 업체당 1마리, 지정된 패널 업체만 별도 1마리를 배정할 수 있어요.',422);
  if(type==='guest-assignment'){
   if(input.expectedVersion!==state.version)throw fail('설정이 변경됐어요. 새로고침 후 다시 저장해 주세요.');
   const vendor=context.vendors.find(v=>v.id===input.vendorId&&v.active!==false&&!v.deletedAt);
   if(!vendor||!plan.dates.has(input.date)||plan.blocked.has(input.date)||input.date<Legacy.day(now())||input.quantity!==ENTRY_COUNT)throw fail('특별 참여 업체와 방송일, 출품 4마리를 확인해 주세요.',422);
   if(!participationFor(vendor,state).enabled)throw fail('방송 참여에서 제외된 업체입니다.');
   const target=await contextForVendor(context.channel,vendor);
   if(!target.profile)throw fail('업체의 로그인 연결을 먼저 확인해 주세요.');
   if(state.reservations.some(r=>r.vendorId===vendor.id&&r.date===input.date&&r.status==='confirmed'))throw fail('이미 신청한 방송이에요.');
   const available=availability(state,input.date,regionAt(input.date),vendor.id,context.vendors,plan,true);
   if(available.maxQuantityAvailable<ENTRY_COUNT)throw fail(available.reason||'신청 가능한 수량이 변경됐어요.');
   r={id:uuid(),vendorId:vendor.id,vendorName:vendor.name,region:regionAt(input.date),date:input.date,quantity:ENTRY_COUNT,status:'confirmed',version:1,guest:true,entryIds:Array.from({length:ENTRY_COUNT},uuid),pickup:false,linkCode:crypto.randomBytes(18).toString('base64url'),createdAt:new Date(now()).toISOString()};
   state.reservations.push(r);result=r.id;action='특별 참여 배정';
  }else if(type==='panel-assignment'){
   if(input.expectedVersion!==state.version)throw fail('설정이 변경됐어요. 새로고침 후 다시 저장해 주세요.');
   const vendor=context.vendors.find(v=>v.id===input.vendorId&&v.active!==false&&!v.deletedAt);
   if(!vendor||!plan.dates.has(input.date)||plan.blocked.has(input.date)||input.date<Legacy.day(now())||!Number.isInteger(input.quantity)||input.quantity<0||input.quantity>100)throw fail('패널 업체와 방송일, 등록 수량을 확인해 주세요.',422);
   if(input.quantity>0&&!(isGrand(input.date)&&isPanelOnly(vendor.id))&&!participationFor(vendor,state).enabled)throw fail('방송 참여를 켠 뒤 패널을 배정해 주세요.');
   const target=await contextForVendor(context.channel,vendor);
   if(!target.profile)throw fail('업체의 로그인 연결을 먼저 확인해 주세요.',409);
   const data=await entries.read(target),count=data.entries.filter(e=>e.channelId===context.channel.id&&e.channelVendorId===vendor.id&&e.broadcastDate===input.date&&e.auctionKind==='event').length;
   if(count>input.quantity)throw fail('이미 등록한 패널개체 수보다 적게 배정할 수 없어요.');
   state.panels||={};state.panels[input.date]||={};state.panels[input.date][vendor.id]=input.quantity;
   state.audit.push({action:'패널 배정',vendorId:vendor.id,date:input.date,quantity:input.quantity,at:new Date(now()).toISOString(),actor:'operator'});result='panel-assignment';
  }else if(type==='inbound-origin'){
   if(input.expectedVersion!==state.version)throw fail('다른 화면에서 변경됐어요. 새로고침 후 다시 저장해 주세요.');
   if(!['parge','dodosi'].includes(input.carrier)||typeof input.originId!=='string'||(input.originId&&!Inbound.origins(inboundData,input.carrier).some(o=>o.id===input.originId)))throw fail('목록에서 출발 정거샵을 선택해 주세요.',422);
   state.inboundOrigins||={};state.inboundOrigins[context.vendor.id]={...state.inboundOrigins[context.vendor.id],[input.carrier]:input.originId};result='inbound-origin';
  }else if(type==='reserve'){
   if(input.quantity!==entryCountFor(input.date))throw fail(`업체당 출품 수량은 ${entryCountFor(input.date)}마리로 고정입니다.`,422);
   const participation=participationFor(context.vendor,state),region=participation.enabled?participation.region:-1,a=availability(state,input.date,region,context.vendor.id,context.vendors,plan);
   if(a.maxQuantityAvailable<input.quantity)throw fail(a.reason||'신청 가능한 수량이 변경됐어요. 다시 불러와 주세요.');
   if(!entries.entriesOpen(context,await entries.policy(context.channel)))throw fail('출품 접수가 마감됐어요.');
   if(await entries.hasBroadcastLots(context,input.date))throw fail('방송에 등록됐어요. 방송 목록에서 해당 개체를 선택해 주세요.');
   r={id:uuid(),vendorId:context.vendor.id,vendorName:context.vendor.name,region,date:input.date,quantity:input.quantity,status:'confirmed',version:1,entryIds:Array.from({length:input.quantity},uuid),pickup:false,linkCode:crypto.randomBytes(18).toString('base64url'),createdAt:new Date(now()).toISOString()};
   state.reservations.push(r);result=r.id;action='예약 확정';
  }else if(['session','defaults','region','participation'].includes(type)){
   if(input.expectedVersion!==state.version)throw fail('설정이 변경됐어요. 새로고침 후 다시 저장해 주세요.');
   if(type==='participation'){
    const vendor=context.vendors.find(v=>v.id===input.vendorId&&v.active!==false&&!v.deletedAt);
    if(!vendor||typeof input.enabled!=='boolean'||!(input.region===null||Number.isInteger(input.region)&&input.region>=0&&input.region<REGIONS.length)||input.enabled&&input.region===null)throw fail('업체 참여 여부와 지역을 확인해 주세요.',422);
    const previous=participationFor(vendor,state),region=input.region??previous.region;
    state.participation||={};state.participation[vendor.id]={enabled:input.enabled,region};
    // Keep older readers compatible. The separate region survives turning off.
    state.regions[vendor.id]=input.enabled?region:-1;
    state.audit.push({action:'업체 참여 변경',vendorId:vendor.id,previous,participation:state.participation[vendor.id],at:new Date(now()).toISOString(),actor:'operator'});
   }else if(type==='region'){
    if(!Number.isInteger(input.region)||input.region< -1||input.region>4||!context.vendors.some(v=>v.id===input.vendorId))throw fail('업체와 지역을 확인해 주세요.',422);
    if(state.reservations.some(r=>r.vendorId===input.vendorId&&r.status==='confirmed'&&Legacy.start(r.date)>now()&&!isGrand(r.date)&&r.region!==input.region))throw fail('기존 방송 신청이 있어 지역을 변경할 수 없어요.');
    state.regions[input.vendorId]=input.region;
    if(state.participation?.[input.vendorId])state.participation[input.vendorId]={enabled:input.region!==-1,region:input.region===-1?state.participation[input.vendorId].region:input.region};
   }else if(type==='defaults'){
    const d=input.defaults||{};if(!validCapacity(d.maxQuantity))throw fail('정원은 4마리 이상 입력하거나 제한 없이 설정해 주세요.',422);
    for(const k of ['closeHours','entryHours','selfHours','responseHours'])if(!Number.isInteger(d[k])||d[k]<(k==='responseHours'?1:0)||d[k]>336)throw fail('기한을 확인해 주세요.',422);
    for(const date of dates(state,plan))if(state.reservations.some(r=>r.date===date))state.sessions[date]=session(state,date);
    state.defaults={...d};
   }else{
    if(!scheduled(input.date)||input.date<Legacy.day(now()))throw fail('앞으로의 방송일을 선택해 주세요.',422);
    const v=input.settings||{};if(!validCapacity(v.maxQuantity)||(v.maxQuantity!==null&&v.maxQuantity<reservedQuantity(state,input.date)))throw fail('이미 확보한 출품 자리 이상으로 입력하거나 제한 없이 설정해 주세요.',422);
    if(!Number.isInteger(v.responseHours)||v.responseHours<1||v.responseHours>336)throw fail('응답 기한을 확인해 주세요.',422);
     state.sessions[input.date]={...session(state,input.date),maxQuantity:v.maxQuantity,responseHours:v.responseHours,paused:v.paused===true};
   }result=type;
  }else{
   r=state.reservations.find(r=>r.id===input.id&&(operator||r.vendorId===context.vendor.id)&&r.status==='confirmed');
   if(!r)throw fail('방송 신청을 찾을 수 없어요.',404);
   if(r.version!==input.expectedVersion)throw fail('다른 화면에서 변경됐어요. 다시 불러와 주세요.');
   if(type==='cancel'){
    const vendor=context.vendors.find(v=>v.id===r.vendorId);
    if(!contextForVendor)throw fail('업체 출품 자료를 확인할 수 없어요.',503);
    const target=await contextForVendor(context.channel,vendor);
    if(target.profile){const data=await entries.read(target);if(data.entries.some(e=>r.entryIds.includes(e.id)&&['submitted','approved'].includes(e.status)))throw fail('제출된 개체가 있어 취소할 수 없어요. 출품 검토에서 먼저 확인해 주세요.');}
    r.status='cancelled';action='예약 취소';
   }else{
    if(typeof input.pickup!=='boolean')throw fail('수거 상태를 확인해 주세요.',422);
    r.pickup=input.pickup;r.pickupAt=input.pickup?new Date(now()).toISOString():null;action=input.pickup?'수거 완료':'수거 전';
   }r.version++;result=r.id;
  }
  const rows=[];
  if(r){
   r.updatedAt=new Date(now()).toISOString();state.audit.push({reservationId:r.id,action,date:r.date,quantity:r.quantity,at:r.updatedAt,actor:operator?'operator':'vendor'});
   if(['예약 확정','예약 취소'].includes(action)){
    if(!notificationService?.prepare)throw fail('예약 알림 저장소를 확인해 주세요.',503);
    const vendor=operator?context.vendors.find(v=>v.id===r.vendorId):context.vendor;
    const notice=await notificationService.prepare(context.channel.id,{templateKey:'broadcast_booking_updated',eventKey:`booking:${r.id}:${r.version}`,recipientRole:'vendor',recipientPhone:vendor?.phone,transport:'alimtalk',allowSmsFallback:false,failureSmsFallback:false,variables:{업체명:vendor?.name||r.vendorName,예약상태:action,방송일시:r.date+' 오후 8시',수량:String(limitFor(state,r,context.vendors)),예약접속코드:r.linkCode}});
    r.noticeVersion=r.version;rows.push({key:channelKey(context.channel.id,'notification',notice.record.id),value:JSON.stringify(notice.record)});
   }
  }
  state.version++;state.requests.push({key:requestKey,signature,result});rows.unshift({key:KEY,value:JSON.stringify(state)});
  const commit=async(extra=[])=>{
   if(!await repository.compareAndSwapRows(KEY,raw,[...rows,...extra]))throw fail('다른 변경이 먼저 반영됐어요. 다시 불러와 주세요.');
   return {result,duplicate:false};
  };
   return (['reserve','region','participation','guest-assignment'].includes(type)||type==='panel-assignment'&&(input.quantity>0||isGrand(input.date)))&&withParticipation?withParticipation(context,input,commit,state):commit();
 }
 async function operatorView(channel,vendors){
  const {state}=await read(channel),plan=await calendar({channel});
  const entrySets=new Map(await Promise.all(vendors.filter(v=>state.reservations.some(r=>r.vendorId===v.id)).map(async v=>{
   const context=await contextForVendor(channel,v);return [v.id,context.profile?(await entries.read(context)).entries:[]];
  })));
  const intakeOpen=entries.entriesOpen({channel},await entries.policy(channel));
  return {mode:MODE,intakeOpen,version:state.version,now:new Date(now()).toISOString(),channel:{id:channel.id,name:channel.name},defaults:state.defaults,panels:state.panels||{},regions:REGIONS,vendors:vendors.map(v=>{const participation=participationFor(v,state);return {id:v.id,name:v.name,active:v.active!==false&&!v.deletedAt,region:participation.enabled?participation.region:-1,participation};}),sessions:dates(state,plan).filter(d=>d>=Legacy.day(now())||state.reservations.some(r=>r.date===d)).map(date=>{
   const rs=state.reservations.filter(r=>r.date===date),confirmed=reservedQuantity(state,date);
   return {...policySession(state,date,vendors),...(plan.blocked.has(date)?{paused:true}:{}),confirmedQuantity:confirmed,heldQuantity:0,shortfall:0,regions:REGIONS.map((name,i)=>({name,confirmed:isGrand(date)?rs.filter(r=>r.status==='confirmed'&&r.region===i).length:i===regionAt(date)?confirmed:0,held:0,available:availability(state,date,i,'operator-probe',vendors,plan).maxQuantityAvailable?(session(state,date).maxQuantity===null?null:session(state,date).maxQuantity-confirmed):0})),reservations:rs.map(r=>{const {completed,registrationComplete,entryLimit,excessSubmitted}=entryProgress(r,entrySets.get(r.vendorId)||[],limitFor(state,r,vendors));return {...r,completed,registrationComplete,entryLimit,excessSubmitted,linkCode:undefined,session:session(state,date),regionName:REGIONS[r.region]||sessionName(date),vendorName:vendors.find(v=>v.id===r.vendorId)?.name||r.vendorName,proposal:null,history:state.audit.filter(a=>a.reservationId===r.id)};}),incoming:[]};
  })};
 }
 async function resolveLink(channel,code){const {state}=await read(channel),r=state.reservations.find(r=>r.linkCode===code);return r&&/^[A-Za-z0-9_-]{24}$/.test(code||'')&&now()<Legacy.start(r.date)+30*86400000?{vendorId:r.vendorId,reservationId:r.id}:null;}
 async function assertNotification(channel,n){const {state}=await read(channel),[,id,version]=String(n.eventKey).split(':'),r=state.reservations.find(r=>r.id===id);if(!r||r.noticeVersion!==Number(version))throw fail('이전 예약 상태 알림입니다.');}
 return {active,read,summary,vendorView:view,operatorView,command,resolveLink,assertNotification};
}
function createBookingRouter(repository,options){
 const old=Legacy.createBroadcastBooking(repository,options),cycle=createNationalBroadcast(repository,options);
 const router={cycle};
 for(const method of ['read','summary','vendorView','operatorView','command','resolveLink','assertNotification'])router[method]=async(first,...rest)=>(await cycle.active(first.channel||first)?cycle:old)[method](first,...rest);
 return router;
}
module.exports={REGIONS,START,MODE,SEASON3_START,SEASON3_DATES,SEASON4_DATES,SEASON4_ROTATION,SEASON5_START,seasonForDate,EXCLUDED_REGION,APPLICATION_DATES,applicationCalendar,isRegionalRound,entryCountFor,isGrand,includesRegion,sessionName,regionAt,regionIndex,regionForVendor,participationFor,participatesOn,regionEntryPolicy,createNationalBroadcast,createBookingRouter};
