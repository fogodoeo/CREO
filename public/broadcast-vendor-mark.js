(function(root,factory){
 'use strict';const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastVendorMark=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const watches=new WeakMap(),failed=new Set();
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const safeUrl=value=>{const s=String(value||'').trim();return /^(?:https?:\/\/|\/[^/\\])/.test(s)&&!/[\u0000-\u001f\\]/.test(s)?s:'';};
 const name=value=>String(value||'').trim().toLocaleLowerCase('ko');
 function resolve(item,assets=[]){
  if(!item)return '';
  const direct=safeUrl(item.vendorLogoUrl);if(direct)return direct;
  const vendorId=String(item.vendorId||'').trim(),vendorName=name(item.vendorName);
  const rows=assets.filter(a=>a.kind==='vendor'&&safeUrl(a.imageUrl));
  const identified=vendorId?rows.filter(a=>String(a.vendorId||'').trim()===vendorId):[];
  if(identified.length===1)return safeUrl(identified[0].imageUrl);
  const exact=vendorName?rows.filter(a=>name(a.targetName)===vendorName&&(!vendorId||!a.vendorId||String(a.vendorId).trim()===vendorId)):[];
  return exact.length===1?safeUrl(exact[0].imageUrl):'';
 }
 function markup(item,assets=[]){
  const source=resolve(item,assets);
  return source&&!failed.has(source)?`<span class="p2-vendor-mark"><img src="${esc(source)}" alt="${esc(item?.vendorName||'업체')} 로고" decoding="async"></span>`:'';
 }
 function sizeFor(height,scale=1){return Math.round(Math.max(0,Math.min(Number(height)||0,180*Math.max(.5,Math.min(2.5,Number(scale)||1))))*100)/100;}
 function measure(identity){
  const copy=identity.querySelector(':scope > .p2-vendor-copy'),mark=identity.querySelector(':scope > .p2-vendor-mark');
  if(!copy||!mark)return;
  const view=identity.ownerDocument.defaultView,style=view.getComputedStyle(identity),slot=identity.closest('[data-layout-slot]');
  const scale=parseFloat(style.getPropertyValue('--layout-font-scale'))||1;
  // offsetHeight is in canvas pixels even when the preview canvas is scaled.
  const size=sizeFor(copy.offsetHeight,scale);
  if(size>0&&Math.abs((parseFloat(identity.style.getPropertyValue('--p2-vendor-mark-size'))||0)-size)>.25)identity.style.setProperty('--p2-vendor-mark-size',size+'px');
  if(slot)slot.dataset.vendorMark='1';
 }
 function removeFailed(img){
  const mark=img.closest('.p2-vendor-mark');if(!mark)return;
  const identity=mark.parentElement,source=img.getAttribute('src');if(source)failed.add(source);
  mark.remove();identity?.style.removeProperty('--p2-vendor-mark-size');
  const slot=identity?.closest('[data-layout-slot]');if(slot)delete slot.dataset.vendorMark;
 }
 function hydrate(stage){
  if(!stage?.querySelectorAll)return;
  const view=stage.ownerDocument.defaultView;
  let watch=watches.get(stage);
  if(!watch){
   watch={copies:new Set(),pending:0};
   const schedule=()=>{if(watch.pending)return;watch.pending=view.requestAnimationFrame(()=>{watch.pending=0;for(const copy of watch.copies)if(copy.isConnected)measure(copy.parentElement);});};
   watch.schedule=schedule;
   watch.error=event=>{if(event.target.matches?.('.p2-vendor-mark img')){removeFailed(event.target);schedule();}};
   watch.load=event=>{if(event.target.matches?.('.p2-vendor-mark img'))schedule();};
   stage.addEventListener('error',watch.error,true);stage.addEventListener('load',watch.load,true);
   if(view.ResizeObserver)watch.observer=new view.ResizeObserver(schedule);
   stage.ownerDocument.fonts?.ready.then(schedule);watches.set(stage,watch);
  }
  const copies=[...stage.querySelectorAll('.p2-vendor-identity > .p2-vendor-copy')];
  for(const old of watch.copies)if(!copies.includes(old)){watch.observer?.unobserve(old);watch.copies.delete(old);}
  for(const copy of copies){if(!watch.copies.has(copy)){watch.copies.add(copy);watch.observer?.observe(copy);}measure(copy.parentElement);}
  for(const img of stage.querySelectorAll('.p2-vendor-mark img'))if(img.complete&&!img.naturalWidth)removeFailed(img);
  watch.schedule();
 }
 function release(stage){const watch=watches.get(stage);if(!watch)return;watch.observer?.disconnect();if(watch.pending)stage.ownerDocument.defaultView.cancelAnimationFrame(watch.pending);stage.removeEventListener('error',watch.error,true);stage.removeEventListener('load',watch.load,true);watches.delete(stage);}
 return Object.freeze({safeUrl,resolve,markup,sizeFor,hydrate,release});
});
