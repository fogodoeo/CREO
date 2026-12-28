(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.CreoVendorTasks=factory();})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 function settlementStage(buyer,channel){
  if(buyer.changePending)return 'waiting';
  if(buyer.payment.status==='paid')return 'paid';
  if(channel.checkoutOpen!==true&&channel.status&&channel.status!=='active')return 'waiting';
  if(!buyer.destination)return 'waiting';
  if(buyer.payment.cardLinkCancellationRequired)return 'action';
  if(['bank_transfer_reported','card_payment_reported'].includes(buyer.payment.status)||(buyer.payment.method==='card'&&(!buyer.payment.cardPaymentUrl||buyer.payment.cardNoticeMethod==='external')))return 'action';
  return 'waiting';
 }
 function broadcastRegistrationComplete(reservation){
  return reservation.broadcastRegistered===true||reservation.completed>=(reservation.entryLimit===1?1:4)&&reservation.completed<=(reservation.entryLimit??4)&&!reservation.excessSubmitted&&!reservation.entries?.slice(0,reservation.entryLimit??4).some(e=>e?.status==='changes_requested');
 }
 function broadcastNeedsAction(date,reservation,now,entriesOpen=true){
  if(!date||date.opensOn||date.waitForDate||date.broadcastRegistered||date.paused||date.participationBlocked||!entriesOpen)return false;
  // Regional entries stay editable on the air date, even after the show starts.
  const day=date.date||date.startsAt?.slice(0,10);
  if(!day||day<new Date(Date.parse(now)+9*3600000).toISOString().slice(0,10))return false;
  if(!reservation)return date.maxQuantityAvailable>=(date.vendorEntryLimit??4);
  return !broadcastRegistrationComplete(reservation)&&(!reservation.session.entriesDueAt||reservation.session.entriesDueAt>now);
 }
  // The calendar shows assigned dates even before the vendor intake opens.
  // Return the minimum needed for the calendar, never appointments of other shops.
  function vendorAgenda(state){
   const today=new Date(Date.parse(state.now)+9*3600000).toISOString().slice(0,10);
   const mine=new Set((state.reservations||[]).filter(r=>r.status==='confirmed'&&!r.participationBlocked).map(r=>r.date));
   return (state.dates||[]).filter(d=>d.date>=today&&!d.paused&&!d.participationBlocked&&
      (d.panelAssigned||d.allRegions||d.regionName===state.vendor.region||mine.has(d.date)))
      .map(d=>({date:d.date,region:d.regionName,season:d.season,opensOn:d.opensOn,panelOnly:!!d.panelOnly||!!d.panelAssigned&&
        !d.allRegions&&d.regionName!==state.vendor.region&&!mine.has(d.date)})).sort((a,b)=>a.date.localeCompare(b.date));
  }
  function vendorBroadcasts(state){
   const items=state.entryState?.auctionItems||[],parents=state.entryState?.parents||[];
   const today=new Date(Date.parse(state.now)+9*3600000).toISOString().slice(0,10);
   const intake=state.entryState?.events?.find(e=>e.id===(state.channel?.id||'national-cre'))?.entriesOpen!==false;
   return state.dates.filter(d=>!d.opensOn&&(!d.waitForDate||d.panelAssigned||items.some(i=>i.date===d.date))).filter(d=>d.panelAssigned||(d.allRegions?!d.participationBlocked:d.regionName===state.vendor.region)||state.reservations.some(r=>r.date===d.date&&r.status==='confirmed')||items.some(i=>i.date===d.date)).map(date=>{
    const reservation=state.reservations.find(r=>r.date===date.date&&r.status==='confirmed'),lots=items.filter(i=>i.date===date.date&&i.auctionKind!=='event'&&!i.archived);
    const panelGuest=date.panelAssigned&&!date.allRegions&&date.regionName!==state.vendor.region&&!reservation&&!lots.length;
    if(date.panelOnly||panelGuest){
     const entries=(state.entryState?.entries||[]).filter(e=>e.channelId==='national-cre'&&e.channelVendorId===state.vendor.id&&e.broadcastDate===date.date&&e.auctionKind==='event'&&e.status!=='deleted');
     const assignedCount=items.filter(i=>i.date===date.date&&i.auctionKind==='event'&&!i.archived).length;
     const assigned=assignedCount>0;
     const submitted=entries.filter(e=>['submitted','approved'].includes(e.status)).length;
     const complete=assigned||submitted>0,canStart=!assigned&&intake&&date.panelAssigned&&!date.paused&&!date.participationBlocked&&date.date>=today&&(!date.entriesDueAt||date.entriesDueAt>state.now);
     return {date:date.date,region:date.regionName,panelOnly:true,entryLimit:date.panelLimit,past:date.date<today,
      assigned,complete,count:assigned?assignedCount:entries.length,submitted:assigned?assignedCount:submitted,canStart,
      needsChanges:!assigned&&entries.some(e=>e.status==='changes_requested'),hasDraft:!assigned&&entries.some(e=>e.status==='draft')};
    }
    const entries=reservation?.entries.slice(0,reservation.entryLimit??4).filter(Boolean)||[],assigned=lots.length>0;
    const complete=assigned||!!reservation&&broadcastRegistrationComplete(reservation),count=assigned?lots.length:entries.length;
    const missing=side=>assigned?lots.filter(i=>!i.parents?.some(p=>p.role===side&&p.media?.length)).length:entries.filter(e=>!parents.find(p=>p.id===e[side+'Id'])?.photoId).length;
    return {date:date.date,region:date.regionName,allRegions:!!date.allRegions,entryLimit:reservation?.entryLimit??date.vendorEntryLimit??4,past:date.date<today,reservation:!!reservation,assigned,complete,count,submitted:assigned?count:reservation?.completed||0,canStart:!assigned&&intake&&date.date>=today&&!date.paused&&!date.participationBlocked&&date.maxQuantityAvailable>=(date.vendorEntryLimit??4),missingSire:missing('sire'),missingDam:missing('dam'),needsChanges:!assigned&&entries.some(e=>e.status==='changes_requested'),hasDraft:!assigned&&entries.some(e=>e.status==='draft')};
   });
  }
  return {settlementStage,broadcastNeedsAction,broadcastRegistrationComplete,vendorBroadcasts,vendorAgenda};
});
