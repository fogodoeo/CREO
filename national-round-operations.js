'use strict';
const {normalizeChannel,channelKey}=require('./platform-core');
const {CATALOG_KEY,ACTIVE_CHANNEL_KEY}=require('./platform-repository');
const National=require('./national-broadcast');
const BroadcastSeries=require('./broadcast-series');
const ROOT='national-cre';
const programName=date=>{const season=National.seasonForDate(date);return season?'전국크레자랑 시즌'+season:'전국크레자랑';};
const importId=id=>'round-'+require('node:crypto').createHash('sha256').update(id).digest('hex').slice(0,32);
const fail=(message,status=409)=>Object.assign(Error(message),{status});
const dateOf=i=>i.attributes?.broadcastDate||i.attributes?.vendor_entry?.broadcastDate||'';
function presentationState(source,date,region,previous){
 const keys=('hostName1 hostRole1 hostName2 hostRole2 hostName3 hostRole3 '+
  'page1Ticker page1BannerUrl page2Ticker page2BannerUrl bannerSelectionConfigured selectedBannerIds '+
  'extraMode layoutPreset textLayouts visibleFields page1Style page2Style').split(' ');
 const content=Object.fromEntries(keys.filter(k=>source?.[k]!==undefined).map(k=>[k,structuredClone(source[k])]));
 const state={...content,...BroadcastSeries.visualState(source),...BroadcastSeries.visualState(previous)};
 // A prior show's delivery announcement must not promise a date for the next show.
 for(const key of ['page1Ticker','page2Ticker'])if(typeof state[key]==='string')state[key]=state[key].replace(/[월화수목금토일]요일 방송 직후 파르게 배송이 시작됩니다\.?/g,'배송 일정은 배송·결제 페이지에서 확인해 주세요.');
 return {...state,notice:National.isGrand(date)?region:`${programName(date)} · ${region} 편`,noticeDetail:`${Number(date.slice(5,7))}월 ${Number(date.slice(8))}일 ${'일월화수목금토'[new Date(date+'T00:00:00Z').getUTCDay()]}요일 밤 8시`,page3Title:National.isGrand(date)?`${region} 방송 결과`:`${region} 편 방송 결과`};
}
function assertDate(channel,item,current=null){
 if(current?.attributes?.roundTargetChannelId)item={...item,attributes:{...item.attributes,roundTargetChannelId:current.attributes.roundTargetChannelId,broadcastDate:dateOf(current)}};
 if(item.attributes?.roundTargetChannelId&&item.status!=='waiting')throw fail('별도 회차로 가져온 접수 개체입니다. 해당 회차에서 진행해 주세요.');
 const date=channel.nationalRound?.date||channel.shippingDefaults?.deliverySchedule?.auctionDate;if(!date)return item;
 if(dateOf(item)&&dateOf(item)!==date)throw fail('다른 방송일의 개체입니다. 해당 회차에서 등록해 주세요.');
 return {...item,attributes:{...item.attributes,broadcastDate:date}};
}
function safeUnstarted(i){
 let bids;try{bids=Array.isArray(i.attributes?.bid_log)?i.attributes.bid_log:JSON.parse(i.attributes?.bid_log||'[]');}catch{return false;}
 return i.status==='waiting'&&!i.auctionArchiveId&&!i.buyerSaleId&&!i.winnerName&&!i.winnerAlias&&!i.winnerPhone&&!Number(i.soldPrice)&&Array.isArray(bids)&&!bids.length;
}
function copyItem(source,target,date,lot){
 if(!safeUnstarted(source)||dateOf(source)!==date)throw fail('선택한 방송일의 경매 전 개체만 가져올 수 있어요.');
 const attrs=Object.fromEntries(['checklist','entry_traits','media','parents','parentPhotoOverrides','vendor_entry','registrationSource','auctionKind'].filter(k=>source.attributes?.[k]!==undefined).map(k=>[k,structuredClone(source.attributes[k])]));
 return {id:importId(source.id),channelId:target.id,name:source.name,lotNumber:lot,vendorId:source.vendorId,vendorName:source.vendorName,category:source.category||'',note:source.note||'',photoUrl:source.photoUrl||'',startPrice:source.startPrice||0,status:'waiting',soldPrice:0,winnerName:'',winnerAlias:'',winnerPhone:'',attributes:{...attrs,broadcastDate:date,displayNumber:source.attributes?.displayNumber||source.name,organizerFeePolicy:target.vendorSettlement,roundSource:{channelId:ROOT,itemId:source.id,updatedAt:source.updatedAt||''}}};
}
function createNationalRoundOperations({repository,directory,lock,touch,now=Date.now}){
 async function list(){
  const catalog=await repository.getCatalog(),activeChannelId=await repository.getActiveChannel();
  const rounds=[];
  for(const c of catalog.channels.filter(c=>c.id===ROOT||c.nationalRound?.parentId===ROOT)){
   const [all,archives,shipments,broadcast]=await Promise.all([repository.listRecords(c.id,'item'),repository.listRecords(c.id,'archive'),repository.listRecords(c.id,'shipment'),repository.getRecord(c.id,'broadcast','state')]);
   const items=all.filter(i=>!i.auctionArchiveId),sold=items.filter(i=>i.status==='sold');
   const dates=[...new Set(sold.map(dateOf).filter(Boolean))].sort();
   const date=c.nationalRound?.date||(dates.length===1?dates[0]:'');
   const region=National.sessionName(date);
   const scoped=c.id===ROOT&&date?items.filter(i=>dateOf(i)===date):items;
   rounds.push({channelId:c.id,name:c.nationalRound?c.name:`${date||'기존 회차'} ${region} · 결제·배송`,date,status:c.status,active:activeChannelId===c.id,itemCount:scoped.length,soldCount:sold.length,canImport:c.id!==ROOT&&['draft','active'].includes(c.status)&&!shipments.length&&all.every(safeUnstarted)&&broadcast?.mode!=='live'});
   for(const archive of archives.filter(a=>a.closedAt)){
    const archived=all.filter(i=>i.auctionArchiveId===archive.id),dates=[...new Set(archived.map(dateOf).filter(Boolean))];
    rounds.push({channelId:c.id,archiveId:archive.id,name:archive.title||archive.name||'이전 회차',date:dates.length===1?dates[0]:'',status:'history',active:false,itemCount:archived.length,soldCount:archived.filter(i=>i.status==='sold').length});
   }
  }
  return {activeChannelId,rounds:rounds.sort((a,b)=>b.date.localeCompare(a.date))};
 }
 async function command(body){
  const date=body.date,region=National.regionAt(date),title=National.sessionName(date),grand=National.isGrand(date);
  if(region===null&&!grand)throw fail('월·수 방송일을 선택해 주세요.',422);
  if(!['prepare','activate'].includes(body.action))throw fail('처리 방법을 확인해 주세요.',422);
  const targetId=ROOT+'-'+date.replaceAll('-','');
  return lock('active-channel',()=>lock('channel:'+ROOT,()=>lock('channel:'+targetId,()=>directory.lifecycle(ROOT,'',async(_profile,dir,directoryKey)=>{
   if(!repository.compareAndSwapRows)throw fail('회차 준비를 지원하는 저장소가 필요합니다.',503);
   const raw=(await repository.getRowsByKeys([CATALOG_KEY]))[0]?.value??null;
   const catalog=await repository.getCatalog(),source=catalog.channels.find(c=>c.id===ROOT);
   if(!source||source.dataAdapter!=='platform')throw fail('전국크레자랑 접수 채널을 확인해 주세요.');
   const [sourceItems,targetItems,targetShipments,targetState]=await Promise.all([repository.listRecords(ROOT,'item'),repository.listRecords(targetId,'item'),repository.listRecords(targetId,'shipment'),repository.getRecord(targetId,'broadcast','state')]);
   let target=catalog.channels.find(c=>c.id===targetId);
   if(target&&(target.nationalRound?.date!==date||target.nationalRound?.parentId!==ROOT))throw fail('같은 주소의 다른 채널이 있습니다. 운영자 확인이 필요합니다.');
   const stamp=new Date(now()).toISOString(),rows=[];
   const row=(type,r)=>({key:channelKey(targetId,type,r.id),value:JSON.stringify(r)});
   if(body.action==='activate'){
    if(!target)throw fail('먼저 회차를 준비해 주세요.');
    if(target.status==='archived'||target.status==='paused')throw fail('보관·중지된 회차는 전환할 수 없어요.');
    if(target.features?.broadcast===false)throw fail('방송 기능이 꺼진 회차입니다. 채널 설정을 확인해 주세요.');
    const active=await repository.getActiveChannel();
    if(active===targetId&&target.status==='active')return {channelId:targetId,duplicate:true,imported:0};
    const live=await repository.getRecord(active,'broadcast','state');
    const activeItems=await repository.listRecords(active,'item');
    if(live?.mode==='live'||activeItems.some(i=>i.status==='live'))throw fail('진행 중인 경매를 종료한 뒤 방송 회차를 전환해 주세요.');
    for(const i of targetItems){assertDate(target,i);if(!dateOf(i))throw fail('방송일이 없는 개체를 확인해 주세요.');}
    if(body.expectedActiveChannelId!==active)throw fail('방송 회차가 변경됐습니다. 새로고침 후 다시 선택해 주세요.');
    if(targetState?.mode==='live'||targetItems.some(i=>i.status==='live'))throw fail('대상 회차의 진행 중 경매를 확인해 주세요.');
    target={...target,status:'active',updatedAt:stamp};
    rows.push({key:ACTIVE_CHANNEL_KEY,value:targetId});
   }else{
    if(target&&!['draft','active'].includes(target.status))throw fail('방송 준비 중인 회차에만 새 접수를 가져올 수 있어요.');
    if(targetShipments.length||targetItems.some(i=>!safeUnstarted(i))||targetState?.mode==='live')throw fail('입찰·낙찰·배송 이력이 있는 회차에는 가져올 수 없어요.');
    const existingDates=new Set(sourceItems.filter(i=>i.auctionArchiveId||i.status==='sold').map(dateOf));
    if(existingDates.has(date))throw fail('이 날짜는 기존 회차에 낙찰·보관 기록이 있습니다. 해당 회차를 열어 주세요.');
    if(!target){
     target=normalizeChannel({...source,id:targetId,name:grand?`${title} · ${date.slice(5).replace('-','/')}`:`${programName(date)} · ${date.slice(5).replace('-','/')} ${title}`,shortName:`${date.slice(5)} ${title}`,status:'draft',nationalRound:{parentId:ROOT,date},shippingSupport:{enabled:false,broadcastDate:date,maxAmount:0},settlementDiscount:{enabled:false},shippingDefaults:{...source.shippingDefaults,deliverySchedule:source.shippingDefaults?.deliverySchedule?{...source.shippingDefaults.deliverySchedule,auctionDate:date,pargeDispatchDate:'',dodosiDispatchDate:''}:{enabled:true,auctionDate:date,pargeOrigin:'크레오 대구본점',dodosiOrigin:'크레용(대구)',pargeDispatchDate:'',dodosiDispatchDate:''}},pages:{},legacy:{items:false},broadcastDefaults:{...source.broadcastDefaults,page3Title:grand?title:`${title}편`}});
     const plan=BroadcastSeries.seriesPlan({id:targetId,nationalRound:target.nationalRound,broadcastProfile:target.broadcastProfile},catalog.channels);
     if(plan){
      target.broadcastTheme=plan.broadcastTheme;
      if(plan.source)target.theme=plan.source.theme;
     }
     target.createdAt=stamp;target.updatedAt=stamp;
     const b=await repository.getRecord(ROOT,'broadcast','state');
     const previous=plan?.source&&plan.source.id!==ROOT?await repository.getRecord(plan.source.id,'broadcast','state'):null;
     rows.push(row('broadcast',{id:'state',...presentationState(b,date,title,previous),mode:'standby',activeItemId:'',page:1,updatedAt:stamp}));
     const config=await repository.getRecord(ROOT,'setting','broadcast-config');
     // Only presentation settings cross the boundary, never active-item/session state.
     if(config)rows.push(row('setting',{id:'broadcast-config',values:Object.fromEntries(Object.entries(config.values||{}).filter(([k])=>/^(?:page[123]_|p[123]_|font_|layout_|overlay_|theme_|live_bidders_)/.test(k)||['auction_animation_enabled','auction_bid_unit_manwon'].includes(k))),revision:now()}));
    }
    // Settlement settings use separate rows, so cloning the channel alone
    // omits the organizer account. Freeze the configured account per round;
    // later preparations and changes to the root must preserve local choices.
    const bankKey=id=>`creo_organizer_shipping_bank::${id}`;
    const banks=await repository.getRowsByKeys([bankKey(ROOT),bankKey(targetId)]);
    if(!banks.some(r=>r.key===bankKey(targetId))){
     const bank=JSON.parse(banks.find(r=>r.key===bankKey(ROOT))?.value||'{}');
     if(bank.bankName&&bank.bankHolder&&/^[0-9 -]{5,80}$/.test(bank.bankAccount||'')){
      rows.push({key:bankKey(targetId),value:JSON.stringify({bankName:bank.bankName,bankAccount:bank.bankAccount,bankHolder:bank.bankHolder,notificationPhone:bank.notificationPhone||'',updatedAt:stamp})});
     }
    }
    const sourceVendors=await directory.list(ROOT),known=new Set(targetItems.map(i=>i.attributes?.roundSource?.itemId));
    const cycle=await repository.getRecord(ROOT,'setting','national-cycle-config');
    const bookings=cycle?.mode===National.MODE?(await National.createNationalBroadcast(repository).read(source)).state:null;
    // Participation exists before approval. Keep intake documents and photos on
    // the root channel; only the shared business identity joins the round.
    const explicitEligible=v=>(!grand&&!bookings?.participation?.[v.id])||National.participatesOn(v,bookings||{},date,{panel:true});
    const usedVendors=new Set(sourceVendors.filter(v=>v.active!==false&&!v.deletedAt&&explicitEligible(v)&&(
     grand||National.regionForVendor(v)===region||bookings?.reservations.some(r=>r.vendorId===v.id&&r.date===date&&r.status==='confirmed')
     ||(bookings?.panels?.[date]?.[v.id]>0&&(bookings.regions?.[v.id]??National.regionForVendor(v))!==-1)
     ||targetItems.some(i=>i.vendorId===v.id)
    )).map(v=>v.id));
    let lot=Math.max(0,...targetItems.map(i=>Number(i.lotNumber)||0));
    for(const item of sourceItems.filter(i=>dateOf(i)===date&&!i.auctionArchiveId).sort((a,b)=>(a.lotNumber||0)-(b.lotNumber||0)||a.id.localeCompare(b.id))){
     if(known.has(item.id))continue;
     if(targetItems.some(i=>i.id===importId(item.id)))throw fail('개체 식별자가 겹칩니다. 확인 후 다시 준비해 주세요.');
     if(item.attributes?.roundTargetChannelId&&item.attributes.roundTargetChannelId!==targetId)throw fail('이미 다른 회차로 가져온 개체입니다.');
     const vendor=sourceVendors.find(v=>v.id===item.vendorId&&v.active!==false&&!v.deletedAt);if(!vendor)throw fail('출품 업체 정보를 확인해 주세요.');
     // Pausing participation keeps submitted/photos/waiting items intact; it
     // must not re-import or reactivate them through another prepare request.
     if(!explicitEligible(vendor))continue;
     const copy=copyItem(item,target,date,++lot);copy.createdAt=stamp;copy.updatedAt=stamp;rows.push(row('item',copy));usedVendors.add(vendor.id);
     rows.push({key:channelKey(ROOT,'item',item.id),value:JSON.stringify({...item,attributes:{...item.attributes,roundTargetChannelId:targetId},updatedAt:stamp})});
    }
    const originalTarget=target;
    // Reconcile an unstarted future round after a season calendar correction.
    // Keep shared identities and historical rows; release only unused assignments.
    if(date>=National.SEASON3_START&&date>=new Date(now()+9*3600000).toISOString().slice(0,10)){
     for(const vendor of await repository.listRecords(targetId,'vendor')){
      if(vendor.active!==false&&!usedVendors.has(vendor.id))rows.push(row('vendor',{...vendor,active:false,nationalAssignmentReleasedAt:stamp,updatedAt:stamp}));
     }
     const regionName=title;
     if(!grand)for(const previous of National.REGIONS.filter(r=>r!==regionName)){
      if(target.name===`전국크레자랑 · ${date.slice(5).replace('-','/')} ${previous}`)target={...target,name:`전국크레자랑 · ${date.slice(5).replace('-','/')} ${regionName}`,shortName:`${date.slice(5)} ${regionName}`};
      if(target.broadcastDefaults?.page3Title===`${previous}편`)target={...target,broadcastDefaults:{...target.broadcastDefaults,page3Title:`${regionName}편`}};
     }
     if(!grand&&targetState&&National.REGIONS.some(r=>r!==regionName&&targetState.notice===`전국크레자랑 · ${r} 편`))rows.push(row('broadcast',{...targetState,notice:`전국크레자랑 · ${regionName} 편`,page3Title:`${regionName} 편 방송 결과`,updatedAt:stamp}));
    }
    let directoryChanged=false;
    for(const id of usedVendors){
     const vendor=sourceVendors.find(v=>v.id===id),profile=directory.enrollInDocument(dir,ROOT,vendor,stamp);
     if(!profile||profile.deletedAt)throw fail('공통 업체 등록을 확인한 뒤 다시 가져와 주세요.');
     const targetOwner=dir.profiles.find(p=>p.members.some(m=>m.channelId===targetId&&m.vendorId===id));
     if(targetOwner&&targetOwner.id!==profile.id)throw fail('대상 회차의 업체 소유 정보가 다릅니다. 연결을 확인해 주세요.');
     if(profile&&!profile.members.some(m=>m.channelId===targetId)){profile.members.push({channelId:targetId,vendorId:id});profile.revision++;directoryChanged=true;}
     else if(profile&&!profile.members.some(m=>m.channelId===targetId&&m.vendorId===id))throw fail('업체 연결 정보가 다릅니다.');
     const existingVendor=await repository.getRecord(targetId,'vendor',id);
     if(!existingVendor)rows.push(row('vendor',{...vendor,id,channelId:targetId}));
     else if(existingVendor.active===false&&existingVendor.nationalAssignmentReleasedAt){const restored={...existingVendor,active:true,updatedAt:stamp};delete restored.nationalAssignmentReleasedAt;rows.push(row('vendor',restored));}
    }
    if(!rows.length&&!directoryChanged&&target===originalTarget)return {channelId:targetId,duplicate:true,imported:0};
    rows.push({key:directoryKey,value:JSON.stringify(dir)});
   }
   const channels=catalog.channels.some(c=>c.id===targetId)?catalog.channels.map(c=>c.id===targetId?target:c):[...catalog.channels,target];
   rows.push({key:CATALOG_KEY,value:JSON.stringify({version:catalog.version+1,updatedAt:stamp,channels})});
   const committed=await repository.compareAndSwapRows(CATALOG_KEY,raw,rows);
   if(!committed)throw fail('운영 설정이 변경됐습니다. 새로고침 후 다시 시도해 주세요.');
   touch(targetId);return {channelId:targetId,imported:rows.filter(r=>r.key.startsWith(channelKey(targetId,'item',''))).length,duplicate:false};
  }))));
 }
 return {list,command};
}
module.exports={createNationalRoundOperations,assertDate,copyItem,safeUnstarted};
