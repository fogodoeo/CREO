'use strict';
const {randomUUID}=require('node:crypto');

// Ephemeral decoration only. No bid, item, timer or sold state is ever written here.
function createCountdownStartNotice({now=Date.now}={}){
 const channels=new Map(),durationMs=3000;
 const active=(state,item,id)=>state?.mode==='live'&&state.activeItemId===id&&item?.id===id&&item.status==='live';
 function update(channelId,input,state,item){
  const {sessionId,sequence,itemId,running}=input||{};
  const fail=message=>Object.assign(new Error(message),{status:409});
  if(!/^[a-zA-Z0-9-]{16,64}$/.test(sessionId||'')||!Number.isSafeInteger(sequence)||sequence<1||typeof running!=='boolean'||typeof itemId!=='string'||!itemId||itemId.length>128)throw fail('카운트 시작 신호를 확인해 주세요.');
  let channel=channels.get(channelId);
  if(!channel){channel={sequences:new Map(),notice:null};channels.set(channelId,channel);}
  if(sequence<=(channel.sequences.get(sessionId)||0))return {duplicate:true,changed:false};
  const at=now(),previous=channel.notice;
  if(previous&&previous.expiresAt>at&&previous.sessionId!==sessionId)throw fail('다른 경매 프로그램에서 카운트를 시작했습니다.');
  if(running&&!active(state,item,itemId))throw fail('현재 진행 중인 개체에서만 카운트를 시작할 수 있습니다.');
  channel.sequences.set(sessionId,sequence);
  if(channel.sequences.size>64)channel.sequences.delete(channel.sequences.keys().next().value);
  if(running)channel.notice={sessionId,itemId,eventId:randomUUID(),expiresAt:at+durationMs};
  else if(previous?.sessionId===sessionId&&previous.itemId===itemId)channel.notice=null;
  return {duplicate:false,changed:channel.notice!==previous};
 }
 function view(channelId,state,item){
  const channel=channels.get(channelId),notice=channel?.notice;
  if(!notice)return null;
  if(notice.expiresAt<=now()||!active(state,item,notice.itemId)){channel.notice=null;return null;}
  return {eventId:notice.eventId,itemId:notice.itemId,remainingMs:Math.min(durationMs,notice.expiresAt-now())};
 }
 return {update,view};
}
module.exports={createCountdownStartNotice};
