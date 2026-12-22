(function(root){
 'use strict';
 // The server emits one start per active item, including across three-slot extensions.
 function visible(state,item){
  const notice=state?.countdownStart;
  return state?.mode==='live'&&item?.status==='live'&&state.activeItemId===item.id&&notice?.itemId===item.id
   &&typeof notice.eventId==='string'&&notice.eventId.length>0&&Number.isFinite(notice.remainingMs)&&notice.remainingMs>0;
 }
 function closing(state,item){
  return Boolean(item?.id&&state?.mode==='live'&&item.status==='live'&&state.activeItemId===item.id&&
   state.countdownClosingItemId===item.id&&!state.quizOn);
 }
 function create({clock=()=>performance.now(),storage,document=root.document,schedule,cancel}={}){
  if(storage===undefined){try{storage=root.sessionStorage;}catch(_){storage=null;}}
  let badge=null,current='',deadline=0,timer=null,edgeStage=null;
  const seen=new Set();
  function claim(channelId,eventId){
   const prefix='creo-countdown-start:'+channelId,key=prefix+':'+eventId;
   if(seen.has(key))return false;
   try{if(storage?.getItem(prefix)===eventId)return false;}catch(_){}
   seen.add(key);if(seen.size>128)seen.delete(seen.values().next().value);
   try{storage?.setItem(prefix,eventId);}catch(_){}
   return true;
  }
  function hide(){
   if(timer!==null){cancel?.(timer);timer=null;}
   if(edgeStage?.dataset)delete edgeStage.dataset.countdownClosing;
   badge?.remove();badge=null;edgeStage=null;deadline=0;current='';
  }
  // Attach the gala message outside the auction subtree. Rotating a sponsor,
  // updating a price or moving a photo must not restart the entrance or beat.
  function mount(stage,gala){
   if(!badge){badge=document.createElement('div');badge.setAttribute('role','status');}
   if(!badge.isConnected)(gala&&stage.parentElement||stage).append(badge);
  }
  function sustain(){
   deadline=0;
   edgeStage.dataset.countdownClosing='1';
   badge.style.animationDuration='';
   badge.className='gala-closing is-running';
   badge.textContent='마감 카운트 중';
  }
  function tick(){
   if(!badge||!deadline)return;
   const left=deadline-clock();
   if(left<=0){
    if(edgeStage)sustain();
    else hide();
   }else if(timer===null&&schedule)timer=schedule(()=>{timer=null;tick();},Math.ceil(left));
  }
  function sync(stage,state,item,channelId,{gala=false,preview=false,enabled=true}={}){
   const announced=visible(state,item),notice=state?.countdownStart;
   if(gala){
    if(!enabled||state?.page2ClosingOn===false||(!preview&&!closing(state,item))){
     // Switching the effect back on during the same auction must not replay
     // the centre card, even if the original three-second packet is still live.
     if(announced&&!preview)claim(channelId,notice.eventId);
     hide();return;
    }
    const key=preview?'preview':'gala:'+channelId+':'+item.id;
    // A rapid sale and reopening can occur between two browser polls, even
    // for the same lot. Only a new, previously unseen start gets an intro.
    const fresh=!preview&&announced&&claim(channelId,notice.eventId);
    if(current===key&&edgeStage===stage&&!fresh){mount(stage,true);tick();return;}
    hide();current=key;edgeStage=stage;
    mount(stage,true);
    const intro=preview||fresh&&notice.remainingMs>=650;
    if(!intro){sustain();return;}
    const length=preview?1550:Math.min(1550,notice.remainingMs);
    badge.className='gala-closing is-start';
    badge.textContent='마감 카운트 시작';
    badge.style.animationDuration=length+'ms';
    deadline=clock()+length;
    tick();return;
   }
   if(!announced){hide();return;}
   const key='notice:'+channelId+':'+notice.eventId;
   if(current!==key){
    hide();
    if(!claim(channelId,notice.eventId))return;
    current=key;deadline=clock()+Math.min(3000,notice.remainingMs);
   }
   mount(stage,false);
   badge.className='countdown-start-notice';
   badge.textContent='마감 카운트 시작';
   badge.style.fontSize=Math.max(24,64*stage.getBoundingClientRect().width/1920)+'px';
   tick();
  }
  return {sync,tick};
 }
 if(typeof module==='object'&&module.exports)module.exports={visible,closing,create};
 else{
  let instance;
  root.CreoCountdownStartNotice={sync(...args){
   instance ||= create({schedule:(fn,ms)=>root.setTimeout(fn,ms),cancel:id=>root.clearTimeout(id)});
   instance.sync(...args);
  }};
 }
})(typeof window==='undefined'?globalThis:window);
