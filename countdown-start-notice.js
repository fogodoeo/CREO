'use strict';
const {randomUUID}=require('node:crypto');

// Ephemeral decoration only. No bid, item, timer or sold state is ever written here.
function createCountdownStartNotice({now=Date.now}={}){
 const channels=new Map(),liveLots=new Map(),durationMs=3000;
 const active=(state,item,id)=>Boolean(id&&state?.mode==='live'&&state.activeItemId===id&&item?.id===id&&item.status==='live'&&!item.participationHold);
 function clear(channel){
  channel.startedItemId=null;channel.notice=null;channel.closing=null;
 }
 function reconcile(channel,state,item){
  if(channel.startedItemId&&!active(state,item,channel.startedItemId))clear(channel);
 }
 // Clear on committed transitions, even if a sale and reopening occur between
 // two P2 reads. Keep the sequence watermark so delayed packets stay stale.
 function transition(channelId,state,item,trackClosing=false){
  const id=state?.activeItemId;
  if(trackClosing&&item&&active(state,item,id)){
   liveLots.set(channelId,{state:{mode:state.mode,activeItemId:id},item:{id,status:item.status}});
  }else if(!trackClosing||state?.mode!=='live'||id!==liveLots.get(channelId)?.item.id||item?.id===id){
   liveLots.delete(channelId);
  }
  const channel=channels.get(channelId);
  if(!channel?.startedItemId)return;
  if(state?.mode!=='live'||state.activeItemId!==channel.startedItemId||
     (item?.id===channel.startedItemId&&!active(state,item,item.id)))clear(channel);
 }
 function update(channelId,input,state,item,{trackClosing=false}={}){
  const {sessionId,sequence,itemId,running}=input||{};
  const fail=message=>Object.assign(new Error(message),{status:409});
  if(!/^[a-zA-Z0-9-]{16,64}$/.test(sessionId||'')||!Number.isSafeInteger(sequence)||sequence<1||typeof running!=='boolean'||typeof itemId!=='string'||!itemId||itemId.length>128)throw fail('카운트 시작 신호를 확인해 주세요.');
  let channel=channels.get(channelId);
  if(!channel){channel={sequences:new Map(),notice:null,startedItemId:null,closing:null};channels.set(channelId,channel);}
  if(sequence<=(channel.sequences.get(sessionId)||0))return {duplicate:true,changed:false};
  const at=now(),previous=channel.notice,wasClosing=channel.closing?.itemId;
  const cancelled=!running&&['cancel','cancelled','canceled','idle'].includes(input.phase);
  if(running&&!active(state,item,itemId))throw fail('현재 진행 중인 개체에서만 카운트를 시작할 수 있습니다.');
  reconcile(channel,state,item);
  if(channel.notice&&channel.notice.expiresAt>at&&channel.notice.sessionId!==sessionId)throw fail('다른 경매 프로그램에서 카운트를 시작했습니다.');
  channel.sequences.set(sessionId,sequence);
  if(channel.sequences.size>64)channel.sequences.delete(channel.sequences.keys().next().value);
  // Accepted bids and manual three-slot extensions emit another start packet.
  // Keep the first notice's expiry, including after stop/resume or expiry.
  if(running&&channel.startedItemId!==itemId){
   channel.startedItemId=itemId;
   channel.notice={sessionId,itemId,eventId:randomUUID(),expiresAt:at+durationMs};
  }
  else if(!running&&(!trackClosing||cancelled)&&previous?.sessionId===sessionId&&previous.itemId===itemId)channel.notice=null;
  // The three-second announcement and the auction-long edge have different
  // lifetimes. An extension changes neither the edge nor the first deadline.
  if(trackClosing&&running){
   if(channel.closing?.sessionId!==sessionId||channel.closing.itemId!==itemId)channel.closing={sessionId,itemId};
  }else if(cancelled&&channel.closing?.sessionId===sessionId&&channel.closing.itemId===itemId){
   // Old publishers send running:false for both lock-pending and locked.
   // Neither is a sale. Only an explicit cancellation ends a still-live rim.
   channel.closing=null;
  }
  return {duplicate:false,changed:channel.notice!==previous||channel.closing?.itemId!==wasClosing};
 }
 // Older publishers have no notice marker. In the gala alone, consume their
 // existing packets against an already verified live snapshot. No extra
 // auction lock, repository read, heartbeat timer or lease renewal.
 function legacyUpdate(channelId,input){
  const live=liveLots.get(channelId);
  if(!live||input?.notice!==undefined||input?.itemId!==live.item.id)return {disabled:true};
  return update(channelId,input,live.state,live.item,{trackClosing:true});
 }
 function snapshot(channelId,state,item,trackClosing){
  transition(channelId,state,item,trackClosing);
  // A full snapshot with a missing item invalidates the cached lot. State-only
  // writes (including the operator switch) do not carry an item to validate.
  if(!item)liveLots.delete(channelId);
  return {countdownStart:view(channelId,state,item),closingItemId:closingItemId(channelId,state,item)};
 }
 function closingItemId(channelId,state,item){
  const channel=channels.get(channelId);
  if(!channel?.closing)return null;
  reconcile(channel,state,item);
  return channel.closing?.itemId||null;
 }
 function view(channelId,state,item){
  const channel=channels.get(channelId);
  if(!channel)return null;
  reconcile(channel,state,item);
  const notice=channel.notice;
  if(!notice)return null;
  if(notice.expiresAt<=now()||!active(state,item,notice.itemId)){channel.notice=null;return null;}
  return {eventId:notice.eventId,itemId:notice.itemId,remainingMs:Math.min(durationMs,notice.expiresAt-now())};
 }
 return {update,view,closingItemId,transition,legacyUpdate,snapshot};
}
module.exports={createCountdownStartNotice};
