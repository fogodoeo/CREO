(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastSummary=api})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const seconds=value=>Math.max(5,Math.min(60,Number(value)||10));
 const sold=item=>['sold','completed','complete','낙찰','완료'].includes(String(item?.status||'').trim().toLowerCase());
 function standard(channel,renderer){return !['tournament','academy','dice-teams'].includes(renderer)&&!(channel?.scoreboards||[]).some(board=>board.metric==='vendorContribution')}
 function rankings(items,kind,channelId=''){
  const records=new Map(),rows=new Map();
  for(const item of items||[]){if(channelId&&item.channelId&&item.channelId!==channelId)continue;const key=String(item.id||'');if(!key)continue;const previous=records.get(key);if(!previous||String(item.updatedAt||'')>=String(previous.updatedAt||''))records.set(key,item)}
  for(const item of records.values()){
   const amount=Number(item.soldPrice);if(!sold(item)||!Number.isFinite(amount)||amount<=0)continue;
   const name=String(kind==='buyer'?(item.winnerAlias??''):item.vendorName||'업체 미지정').trim();if(!name)continue;
   const key=String(kind==='buyer'?item.winnerPublicKey||name:item.vendorId||name);
   const row=rows.get(key)||{key,name,total:0,count:0};row.total+=amount;row.count++;rows.set(key,row);
  }
  return [...rows.values()].sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,'ko')||a.key.localeCompare(b.key));
 }
 function scenes(state,items,channelId=''){
  if(state.page3On===false)return [];
  const kinds=[...(state.page3VendorRankingOn!==false?['vendor']:[]),...(state.page3BuyerRankingOn===true?['buyer']:[])];
  const boards=kinds.map(kind=>({kind,rows:rankings(items,kind,channelId)})),result=[],pages=Math.max(1,...boards.map(b=>Math.ceil(b.rows.length/5)));
  for(let page=0;page<pages;page++)for(const board of boards){const count=Math.max(1,Math.ceil(board.rows.length/5));if(page<count)result.push({kind:board.kind,rows:board.rows.slice(page*5,page*5+5),offset:page*5,page:page+1,pages:count})}
  return result;
 }
 function buyerLeaders(items,channelId=''){
  const rows=rankings(items,'buyer',channelId);
  return {amount:rows.slice(0,3),count:[...rows].sort((a,b)=>b.count-a.count||b.total-a.total||a.name.localeCompare(b.name,'ko')||a.key.localeCompare(b.key)).slice(0,3)};
 }
 // Match the visible RTB row and the projected standings, including ties.
 function leadingBid(bids){
  let best=null;
  for(const [index,bid] of (Array.isArray(bids)?bids:[]).entries()){
   if(!bid)continue;
   const exact=Number(bid.amount_won??bid.amountWon);
   const won=Number.isFinite(exact)&&exact>=0?exact:Math.round(Number(bid.amount??bid.price)*10000);
   if(!bid.isQuiz&&(!Number.isFinite(won)||won<=0))continue;
   const value=bid.isQuiz?0:won;
   const order=[bid.timestamp,bid.created_at??bid.createdAt,bid.time].map(s=>Date.parse(String(s||''))).find(Number.isFinite)??index;
   if(!best||value>best.won||value===best.won&&order>best.order)best={bid,won:value,order};
  }
  return best;
 }
 // Project only the current high bid. Never append losing bids or write to a lot.
 function projectedTop(items,channelId,live){
  const key=live&&(live.winnerPublicKey||live.winnerAlias);
  const records=key?[...items.filter(row=>row.id!==live.id),{...live,status:'sold'}]:items;
  const amount=rankings(records,'buyer',channelId).slice(0,3).map(row=>({
   name:row.name,total:row.total,...(key&&row.key===key?{provisional:true}:{})
  }));
  return {amount};
 }
 // A gala slot belongs to a vendor. Replace that lot once, never sum individual bids.
 function projectedVendors(items,channelId,live){
  // Panels still count as specimens. Exclude their lot IDs here only, since
  // a vendor may also have a regular entry and a live bid has no lot label.
  const panel=row=>row?.attributes?.auctionKind==='event'||row?.auctionKind==='event'||/^E\d{2,}$/i.test(String(row?.name||'').trim());
  const lots=(items||[]).filter(row=>!channelId||!row.channelId||row.channelId===channelId);
  const panels=new Set(lots.filter(panel).map(row=>row.id));
  const name=String(live?.vendorName||'').trim();
  const valid=live?.id&&name&&!panels.has(live.id)&&!panel(live)&&(!channelId||!live.channelId||live.channelId===channelId)
   &&Number.isFinite(Number(live.soldPrice))&&Number(live.soldPrice)>0;
  const key=valid?String(live.vendorId||name):'';
  const records=lots.filter(row=>!panels.has(row.id)&&String(row.vendorName||'').trim()&&(!valid||row.id!==live.id));
  if(valid)records.push({...live,status:'sold'});
  return {amount:rankings(records,'vendor',channelId).slice(0,3).map(row=>({
   name:row.name,total:row.total,...(row.key===key?{provisional:true}:{})
  }))};
 }
 function scene(state,items,elapsed=0,channelId=''){const rows=scenes(state,items,channelId);return rows.length?rows[Math.floor(Math.max(0,elapsed)/(seconds(state.page3RankingInterval)*1000))%rows.length]:null}
 function photoUrl(value){const url=String(value||'').trim();return !url.startsWith('/__entry_photo__/')&&(/^(https?:\/\/|\/[^/])/.test(url))?url:''}
 function parentPhotos(item){
  const attributes=item?.attributes||{};
  return ['sire','dam','sibling','hatchling','mating'].flatMap(role=>{
   if(attributes.winnerOnlyPhotos?.includes?.(role))return [];
   const parent=(Array.isArray(attributes.parents)?attributes.parents:[]).find(row=>row?.role===role);
   const legacy={sire:'photoSire',dam:'photoDam',sibling:'photoSibling',hatchling:'photoHatchling'}[role];
   const urls=parent
    ?(Array.isArray(parent.media)?parent.media:[]).slice(0,role==='sire'?2:1).map(media=>photoUrl(media?.url)||photoUrl(media?.thumbnailUrl))
    :[photoUrl(attributes['photo_'+role]||(legacy&&item?.[legacy])),role==='sire'?photoUrl(attributes.photo_sire_2):''];
   const name=String(parent?.name||attributes['photo_'+role+'_name']||attributes[role+'_name']||'').trim().slice(0,80);
   const morph=attributes.morph_standard==='rtb-v1'?String(parent?.morph||attributes['photo_'+role+'_morph']||'').trim().slice(0,60):'';
   const label={sire:'부',dam:'모',sibling:'동배',hatchling:'해츨링',mating:'메이팅'}[role];
   return [...new Set(urls.filter(Boolean))].map(url=>({role,label,name,...(morph?{morph}:{}),url}));
  });
 }
 function samples(){return [
  ['s1','크레용 대구본점','김민준',450000],['s2','크레용 양산','이서연',320000],['s3','오늘도마뱀','박지훈',280000],
  ['s4','크레용 부천','최유진',210000],['s5','크레용 과천','정도윤',180000],['s6','크레용 대구본점','이서연',150000]
 ].map(([id,vendorName,winnerAlias,soldPrice])=>({id,vendorId:vendorName,vendorName,winnerAlias,winnerPublicKey:winnerAlias,soldPrice,status:'sold'}))}
 return Object.freeze({standard,rankings,buyerLeaders,leadingBid,projectedTop,projectedVendors,scenes,scene,seconds,parentPhotos,samples});
});
