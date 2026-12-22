(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.CreoBroadcastMaterialParents=api;
})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const materials=new Set(['porcelain-native','graphite-glass','cinema-scarlet','signal-modern','daylight-air','bronze-vault','oled-live','rtb-signal']);
 const stages=new WeakMap();
 const number=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
 const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
 function set(element,key,value){const text=String(value);if(element.style.getPropertyValue(key)!==text)element.style.setProperty(key,text);}
 function px(element,key,value){set(element,key,Math.round(value*100)/100+'px');}
 function measure(slot){
  if(!slot?.isConnected)return;
  const figure=slot.querySelector('figure'),media=figure?.querySelector('.mat-parent-media'),image=media?.querySelector('img'),caption=figure?.querySelector('figcaption');
  if(!figure||!media||!image)return;
  const width=slot.clientWidth,height=slot.clientHeight;
  if(width<1||height<1)return;
  const view=slot.ownerDocument.defaultView;
  const scale=caption?number(parseFloat(view.getComputedStyle(caption).fontSize)/26,1):1;
  const name=caption?.querySelector('strong'),label=caption?.querySelector(':scope > span'),count=caption?.querySelector('small');
  const nameText=name?.textContent?.trim()||'';
  slot.dataset.parentCaptionName=nameText?'1':'0';
  const overlay=caption?.classList?.contains('gala-photo-label');
  if(caption)caption.hidden=overlay?!caption.textContent.trim():![label,name,count].some(node=>node?.textContent?.trim());
  if(label&&!label.textContent.trim())label.hidden=true;
  if(count&&!count.textContent.trim())count.hidden=true;
  const expanded=nameText.replace(/\s/g,'').length>12;
  slot.dataset.parentCaptionExpanded=expanded?'1':'0';
  const base=26*scale,minName=Math.min(24,base);
  px(slot,'--mat-parent-name-size',base);
  px(slot,'--mat-parent-width',width);
  if(name){
   // Allow the full parent name instead of ellipsis. Long names use a full-width
   // second row; only the name can reduce from 26 to 24px at the normal scale.
   for(let size=base;size>=minName;size-=.5){
    px(slot,'--mat-parent-name-size',Math.max(minName,size));
    const line=parseFloat(view.getComputedStyle(name).lineHeight)||size*1.15;
    if(name.scrollHeight<=line*4+1)break;
   }
  }
  const ratio=clamp(image.naturalWidth>0&&image.naturalHeight>0?image.naturalWidth/image.naturalHeight:16/9,4/3,16/9);
  const capHeight=caption&&!overlay?caption.getBoundingClientRect().height:0;
  px(slot,'--mat-parent-corner',clamp(width*.32,72,120));
  px(slot,'--mat-parent-media-width',width);
  px(slot,'--mat-parent-media-height',Math.min(width/ratio,Math.max(1,height-capHeight)));
 }
 function hydrate(stage){
  if(!stage?.querySelectorAll)return;
  const document=stage.ownerDocument,view=document?.defaultView;
  if(!materials.has(document?.body?.dataset?.broadcastMaterial)){release(stage);return;}
  let state=stages.get(stage);
  if(!state){
   state={slots:new Map(),pending:false};
   state.queue=()=>{if(state.pending)return;state.pending=true;view.requestAnimationFrame(()=>{state.pending=false;for(const slot of state.slots.keys())measure(slot);});};
   if(view.ResizeObserver)state.observer=new view.ResizeObserver(state.queue);
   document.fonts?.ready.then(state.queue);
   stages.set(stage,state);
  }
  const slots=[...stage.querySelectorAll('.mob-parent')];
  for(const [slot,record]of state.slots)if(!slots.includes(slot)){state.observer?.unobserve(slot);record.image.removeEventListener('load',state.queue);state.slots.delete(slot);}
  for(const slot of slots){
   const figure=slot.querySelector('figure'),image=figure?.querySelector('img');
   if(!figure||!image)continue;
   slot.dataset.materialParent='1';
   if(!image.parentElement.classList.contains('mat-parent-media')){const media=document.createElement('div');media.className='mat-parent-media';image.before(media);media.append(image);}
   const record=state.slots.get(slot);
   if(record?.image!==image){record?.image.removeEventListener('load',state.queue);image.addEventListener('load',state.queue);state.slots.set(slot,{image});state.observer?.observe(slot);}
   measure(slot);
   if(!image.complete)image.decode?.().then(state.queue).catch(()=>{});
  }
  state.queue();
 }
 function release(stage){const state=stages.get(stage);if(!state)return;state.observer?.disconnect();for(const {image}of state.slots.values())image.removeEventListener('load',state.queue);stages.delete(stage);}
 return Object.freeze({hydrate,release});
});
