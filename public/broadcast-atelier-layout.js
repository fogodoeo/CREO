(function(root){
 'use strict';
 let scheduled=false,observer=null;
 const watched=new Set();
 function fit(element){
  if(!element||!element.clientWidth||!element.clientHeight)return;
  element.style.removeProperty('font-size');
  const base=parseFloat(root.getComputedStyle(element).fontSize);
  if(!Number.isFinite(base))return;
  const fits=()=>element.scrollWidth<=element.clientWidth+1&&element.scrollHeight<=element.clientHeight+1;
  if(fits())return;
  let low=6,high=base;
  for(let i=0;i<12;i++){
   const size=(low+high)/2;element.style.setProperty('font-size',size+'px','important');
   if(fits())low=size;else high=size;
  }
  element.style.setProperty('font-size',(Math.floor(low*10)/10)+'px','important');
 }
 function apply(){
  scheduled=false;
  if(root.document?.body?.dataset.broadcastAtelier!=='1'){observer?.disconnect();watched.clear();return;}
  for(const old of watched)if(!old.isConnected){observer?.unobserve(old);watched.delete(old);}
  for(const card of root.document.querySelectorAll('#stage .host-card')){
   fit(card.querySelector('.host-name'));fit(card.querySelector('.host-role'));
   if(observer&&!watched.has(card)){observer.observe(card);watched.add(card);}
  }
 }
 function schedule(){if(scheduled)return;scheduled=true;root.requestAnimationFrame(apply);}
 if(root.ResizeObserver)observer=new root.ResizeObserver(schedule);
 root.document?.fonts?.ready.then(schedule);
 root.addEventListener?.('resize',schedule);
 root.CreoBroadcastAtelierLayout=Object.freeze({schedule,fit});
})(typeof window==='object'?window:globalThis);
