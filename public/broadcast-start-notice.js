(function(root){
 'use strict';
 // The server emits one start per active item, including across three-slot extensions.
 function visible(state,item){
  const notice=state?.countdownStart;
  return state?.mode==='live'&&item?.status==='live'&&state.activeItemId===item.id&&notice?.itemId===item.id
   &&typeof notice.eventId==='string'&&notice.eventId.length>0&&Number.isFinite(notice.remainingMs)&&notice.remainingMs>0;
 }
 function create({clock=()=>performance.now(),storage,document=root.document}={}){
  if(storage===undefined){try{storage=root.sessionStorage;}catch(_){storage=null;}}
  let badge=null,current='',deadline=0;
  const seen=new Set();
  function hide(){badge?.remove();badge=null;}
  function tick(){if(clock()>=deadline)hide();}
  function sync(stage,state,item,channelId){
   if(!visible(state,item)){hide();current='';return;}
   const notice=state.countdownStart,key='creo-countdown-start:'+channelId+':'+notice.eventId;
   if(current!==key){
    hide();current=key;
    let stored=false;try{stored=storage?.getItem('creo-countdown-start:'+channelId)===notice.eventId;}catch(_){}
    if(seen.has(key)||stored){deadline=0;return;}
    seen.add(key);if(seen.size>128)seen.delete(seen.values().next().value);
    try{storage?.setItem('creo-countdown-start:'+channelId,notice.eventId);}catch(_){}
    deadline=clock()+Math.min(3000,notice.remainingMs);
   }
   if(clock()>=deadline){hide();return;}
   if(!badge){badge=document.createElement('div');badge.className='countdown-start-notice';badge.setAttribute('role','status');badge.textContent='마감 카운트 시작';}
   // Ordinary price/parent-photo renders may reconcile the stage. Reattach the
   // same node without replaying its animation or extending its expiry.
   if(!badge.isConnected)stage.append(badge);
   badge.style.fontSize=Math.max(24,64*stage.getBoundingClientRect().width/1920)+'px';
  }
  return {sync,tick};
 }
 if(typeof module==='object'&&module.exports)module.exports={visible,create};
 else{
  let instance;
  root.CreoCountdownStartNotice={sync(...args){instance ||= create();instance.sync(...args);}};
  root.setInterval(()=>instance?.tick(),100);
 }
})(typeof window==='undefined'?globalThis:window);
