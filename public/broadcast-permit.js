(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.CreoBroadcastPermit=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 async function load(url,signal){
  const res=await fetch(url,{cache:'no-store',signal});
  if(res.status!==200||res.headers.get('content-type')?.split(';')[0]!=='image/png')return '';
  const src=URL.createObjectURL(await res.blob());
  try{
   const img=new Image();img.src=src;
   await img.decode();
   return src;
  }catch(e){URL.revokeObjectURL(src);throw e;}
 }
 function target({channel,state,prizeQuiz,items=[]}){
  if(!/^national-cre(?:-\d{8})?$/.test(channel.id)||state.mode!=='live'||state.page2TickerOn===false||state.quizOn||prizeQuiz)return '';
  const lot=items.find(i=>i.id===state.activeItemId);
  if(!lot?.id||!lot.vendorId||lot.status!=='live'||(lot.channelId&&lot.channelId!==channel.id))return '';
  return '/api/platform/channels/'+channel.id+'/broadcast-permit?'+new URLSearchParams({itemId:lot.id,vendorId:lot.vendorId});
 }
 function create(read=load,revoke=src=>URL.revokeObjectURL(src)){
  let current;
  // Keep the image lookup independent of bids, parent photos and the pulse.
  // Drop it immediately on a cut, even if a previous response arrives late.
  function frame(data,now=Date.now()){
   const key=target(data);
   if(current?.key!==key){
    current?.pending?.abort();
    if(current?.src)revoke(current.src);
    current={key,src:'',started:null,next:0};
   }
   if(!key)return null;
   const c=current;
   if(c.pending&&now>=c.next){
    c.pending.abort();
    if(c.src)revoke(c.src);
    c.src='';c.started=null;
   }
   if(now>=c.next){
    const ctrl=c.pending=new AbortController();
    c.next=now+5000;
    read(key,ctrl.signal).catch(()=>'').then(src=>{
     if(c!==current||ctrl.signal.aborted){if(src)revoke(src);return;}
     if(c.src)revoke(c.src);
     c.src=src;c.pending=null;c.next=now+20000;
     if(!src)c.started=null;
    });
   }
   if(!c.src)return null;
   if(c.started===null)c.started=now;
   const rows=String(data.state.page2Ticker||data.channel.description||'').split(/\r?\n/).map(t=>t.trim()).filter(Boolean);
   const interval=Math.max(1,Math.min(30,+data.state.page2TickerInterval||5))*1000;
   const index=Math.floor(Math.max(0,now-c.started)/interval)%(rows.length+1);
   return index?{text:rows[index-1],src:''}:{text:'야생동물 영업허가',src:c.src};
  }
  return {frame};
 }
 function mount(fragment,src){
  const copy=fragment.querySelector('.mob-ticker-copy,.native-ticker-copy,.sig-ticker-copy,.th-ticker>span,.ticker-text');
  if(!copy)return;
  const badge=copy.parentElement.querySelector('.mob-ticker-label,.native-ticker-label,.sig-ticker-label,.ticker-badge');
  if(badge){badge.textContent='영업허가';badge.classList.add('permit-label');}
  const img=copy.ownerDocument.createElement('img');
  img.alt='현재 업체 야생동물 영업허가';img.src=src;img.className='permit-strip';
  copy.removeAttribute('data-native-fit');
  copy.classList.add('permit-copy');
  copy.replaceChildren(img);
 }
 return {create,mount,...create()};
});
