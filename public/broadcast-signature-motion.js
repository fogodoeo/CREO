import { animate } from './vendor/motion-mini.js';

// A mutation is not a cue. Only a new lot or a new sold result gets an entrance.
const stage=document.getElementById('stage');
const media=matchMedia('(prefers-reduced-motion: reduce)');
const seen=new WeakSet();
const identities=new Map();
let family='',queued=false;
function refresh(){
 queued=false;
 const scene=stage?.querySelector('.sig-scene,.mob-scene');
 if(!scene){family='';identities.clear();return;}
 if(document.body.dataset.broadcastCueMotion==='1')return;
 const nextFamily=scene.dataset.signature||'mobile-'+scene.dataset.mobile;
 if(nextFamily!==family){family=nextFamily;identities.clear();}
 const disabled=media.matches||document.body.dataset.layoutEditor==='1';
 for(const element of scene.querySelectorAll('[data-signature-key],[data-mobile-key]')){
  if(seen.has(element))continue;seen.add(element);
  const slot=element.dataset.layoutSlot,key=element.dataset.signatureKey||element.dataset.mobileKey;
  if(identities.get(slot)===key)continue;
  identities.set(slot,key);
  if(disabled)continue;
  const subject=slot==='p2-info'?element.querySelector('.sig-info-head,.mob-info-main'):element;
  if(!subject)continue;
  // A short editorial reveal; no 3D, perpetual shimmer, bounce, or number tweening.
  const frames=family==='league'?{opacity:[0,1],clipPath:['inset(0 100% 0 0)','inset(0 0% 0 0)']}:{opacity:[0,1],transform:['translateY(9px)','translateY(0px)']};
  const playback=animate(subject,frames,{duration:slot==='p2-sold'?.32:.22,ease:[.22,1,.36,1]});
  playback.then(()=>{if(subject.isConnected){subject.style.removeProperty('opacity');subject.style.removeProperty('transform');subject.style.removeProperty('clip-path');}}).catch(()=>{});
 }
}
if(stage){
 new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(refresh);}}).observe(stage,{childList:true,subtree:true});
 refresh();
}
