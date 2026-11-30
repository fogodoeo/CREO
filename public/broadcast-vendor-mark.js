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
 function markup(item,assets=[],state={}){
  const source=resolve(item,assets);
  const raw=state.page2VendorLogoOpacity,value=raw==null||String(raw).trim()===''?100:Number(raw),opacity=(Number.isFinite(value)?Math.max(0,Math.min(100,value)):100)/100;
  return source&&!failed.has(source)?`<span class="p2-vendor-mark"><img src="${esc(source)}" alt="${esc(item?.vendorName||'업체')} 로고" decoding="async" style="opacity:${opacity}"></span>`:'';
 }
 function slot(item,assets=[],state={},wrapperClass=''){
  if(!item||state.page2VendorLogoOn===false)return '';
  const mark=markup(item,assets,state);
  return mark?`<div class="p2-vendor-logo${wrapperClass?' '+esc(wrapperClass):''}" data-layout-slot="p2-vendor-logo">${mark}</div>`:'';
 }
 function removeFailed(img){
  const logo=img.closest('[data-layout-slot="p2-vendor-logo"]');if(!logo)return;
  const source=img.getAttribute('src');if(source)failed.add(source);
  logo.remove();
 }
 function hydrate(stage){
  if(!stage?.querySelectorAll)return;
  let watch=watches.get(stage);
  if(!watch){
   watch={error:event=>{if(event.target.matches?.('.p2-vendor-logo .p2-vendor-mark img'))removeFailed(event.target);}};
   stage.addEventListener('error',watch.error,true);watches.set(stage,watch);
  }
  for(const img of stage.querySelectorAll('.p2-vendor-logo .p2-vendor-mark img'))if(img.complete&&!img.naturalWidth)removeFailed(img);
 }
 function release(stage){const watch=watches.get(stage);if(!watch)return;stage.removeEventListener('error',watch.error,true);watches.delete(stage);}
 return Object.freeze({safeUrl,resolve,markup,slot,hydrate,release});
});
