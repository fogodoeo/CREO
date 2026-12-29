'use strict';
// Direct links have different credentials. Keep each existing form and its
// authorization boundary intact; render shared illustrations in their own scope.
(function(){
 const root=document.documentElement,kind=root.dataset.ongRoute,u=window.OngMobile;
 if(root.hasAttribute('data-ong-boot')){
   // Keep native pages usable on unsupported devices and on slow or failed startup.
   const reveal=()=>root.removeAttribute('data-ong-boot');
   // A slow authenticated response must not expose the legacy layout for
   // one frame. Native errors and dialogs remain immediately usable.
   if(!u)reveal();else setTimeout(reveal,12000);
 }
 if(kind==='promo-center'){
   if(new URLSearchParams(location.search).get('admin')==='1')return;
   root.classList.add('ong-page');
 }
 if(!u||!kind)return;
 const $=selector=>document.querySelector(selector);
 function art(target,key,big=false){
   const anchor=$(target);
   if(!anchor||anchor.querySelector(':scope > .od-page-art'))return;
   const slot=document.createElement('span');
   slot.className='od-page-art'+(big?' hero':'');
   slot.setAttribute('aria-hidden','true');
   u.island(slot,'<div class="od-island-art">'+u.stageArt(key,'frame')+'</div>');
   anchor.classList.add('od-illustrated');anchor.prepend(slot);
 }
 const steps={
   'buyer-library':[['#login','album',true],['#library>.library-heading>div','album'],['#detail','camera']],
   'vendor-bookings':[['.booking-heading','calendar']],
   'promo-center':[['#upload-guide .dialog-head','announce']],
   'vendor-privacy':[['.policy-shell>main','identity']],
   'vendor-status':[['.top','bank']],
   'transfer-document':[['.document-shell>header','review']],
   'buyer-delivery':[['.top','street']],
   'welcome':[['.entry-shell','ong',true]]
 };
 for(const args of steps[kind]||[])art(...args);
 const signIn=$('#login-form .kakao');
 if(signIn&&!signIn.querySelector('svg'))signIn.insertAdjacentHTML('afterbegin',u.kakao);
 // Bind only status containers whose children are not constantly rewritten.
 if(['vendor-status','vendor-checkout','buyer-shipping','buyer-delivery'].includes(kind)){
   art('.shell>#error','inspect',true);
 }
 if(kind==='buyer-delivery'){
   const dest=$('#destinations');
   if(dest){
     const sync=()=>{for(const el of dest.querySelectorAll('button[data-dest]')){
       el.setAttribute('aria-pressed',String(el.classList.contains('selected')));
       if(el.dataset.dest!=='dodosi'||el.querySelector('img'))continue;
       const image=document.createElement('img');image.src=u.base+'media/dodosi.webp';image.alt='';image.className='od-stop-logo';el.prepend(image);
     }};
     new MutationObserver(sync).observe(dest,{childList:true});sync();
   }
 }
 if(kind==='buyer-library'){
   const block=$('#items');
   const sync=()=>{for(const row of block.querySelectorAll('.library-item')){
     const preview=row.querySelector('.library-thumb:not([hidden])');
     const other=row.querySelector('.photo-link');
     if(other&&preview?.dataset.photo===other.dataset.photo)other.hidden=true;
     if(other&&!preview)other.hidden=false;
   }};
   if(block){new MutationObserver(sync).observe(block,{childList:true});block.addEventListener('error',()=>queueMicrotask(sync),true);sync()}
 }
})();
