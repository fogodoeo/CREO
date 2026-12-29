'use strict';
// The booking, checkout and account controllers each own their DOM ids, timers,
// and authorization checks. Keep the address bar in one window and stage only
// the requested screen in an isolated same-origin document. Never cache a
// previous customer's document, preload a sale, or repeat a form submission.
(function install(scope){
 if(scope.OngScreens||!scope.history?.pushState)return;
 const {document,location}=scope;
 const supported=new Set(['/vendor-access.html','/vendor-broadcast.html','/vendor-entries.html','/vendor-checkout.html']);
 function destination(href){
   let url;
   try{url=new URL(href,location.href)}catch{return null}
   if(url.origin!==location.origin||url.username||url.password||!/^https?:$/.test(url.protocol))return null;
   if(!supported.has(url.pathname)&&!/^\/[vw]\/[a-zA-Z0-9_-]{8,24}$/.test(url.pathname))return null;
   if(['preview','apiOrigin','from','error','bookingCode'].some(k=>url.searchParams.has(k)))return null;
   if(url.hash&&url.hash!=='#chat')return null;
   if(url.pathname==='/vendor-access.html'&&!['','profile'].includes(url.searchParams.get('section')||''))return null;
   return url.href;
 }
 const root=scope===scope.top;
 if(root&&!destination(location.href)&&location.pathname!=='/hatch-lab'){
   // The login controller removes the OAuth callback from the address bar
   // once authenticated. Install here, but only intercept a signed-in tab.
   const q=new URLSearchParams(location.search);
   if(location.pathname!=='/vendor-access.html'||q.has('preview')||q.has('apiOrigin')||q.has('bookingCode'))return;
 }
 if(!root){
   try{if(!scope.frameElement?.hasAttribute('data-ong-screen')||!scope.parent.OngScreens)return}catch{return}
 }
 const host=()=>root?scope.OngScreens:scope.parent?.OngScreens;
 const active=()=>scope.OngMobile?.state()?.role==='shop'&&scope.OngMobile.state().zone&&scope.OngMobile.active();
 function visit(href){
   if(!active())return false;
   const target=destination(href);
   if(!target)return false;
   if(scope.OngMobile.tabSuperseded?.())return true;
   if(!scope.dispatchEvent(new Event('vendor-before-screen',{cancelable:true}))){
     scope.OngMobile.clearTab?.();
     scope.OngMobile.notify('수정 내용을 저장한 뒤 이동해 주세요.');
     return true;
   }
   return host()?.open(scope,target)??false;
 }
 function anchor(event){
   if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   const link=event.target?.closest?.('a[href]');
   if(!link||link.hasAttribute('download')||link.target&&link.target!=='_self')return;
   // The original guarded click handler has first refusal. Never intercept
   // login, downloads, deep links, external chat, or payment instructions.
   if(link.matches('[data-vendor-section],#nav-settlement,#nav-profile,#nav-broadcast,#vendor-home,.vendor-channel-return')&&visit(link.href)){
     event.preventDefault();return;
   }
   // Real navigations (including account changes) must own the address bar.
   if(!root&&link.origin===location.origin&&link.pathname!==location.pathname)link.target='_top';
 }
 document.addEventListener('click',anchor);
 const intervene=()=>host()?.cancel(scope);
 for(const type of ['pointerdown','keydown','input'])document.addEventListener(type,intervene,{capture:true,passive:true});
 if(!root){
   // The first touch focuses the freshly mounted document. This is not a
   // return from another app. A real blur or visibility change always wins.
   let until=0;
   const expire=()=>{until=0};
   scope.addEventListener('blur',expire);
   document.addEventListener('visibilitychange',expire);
   scope.OngScreens={visit,embedded:true,sync:()=>host()?.sync(scope),signIn:()=>host()?.signIn(scope),
     revealed:()=>{until=Date.now()+1500},
     openingFocus:event=>event?.type==='focus'&&Date.now()<until,
     depart:href=>host()?.depart(scope,href)};
   return;
 }
 let current=null,pending=null,shown=location.href;
 const owner=()=>current?current.contentWindow:scope;
 const allowed=from=>from===owner();
 function signIn(from){
   if(current&&allowed(from))location.replace('/vendor-access.html');
 }
 function depart(from,href){
   if(!current||!allowed(from))return false;
   const target=new URL(href,from.location.href);
   if(target.origin!==location.origin||target.username||target.password)return false;
   cancel(from);location.assign(target.href);return true;
 }
 function claim(from,target){
   const job=pending;
   if(!job||job.frame.contentWindow!==from||from.location.href!==job.href)return null;
   return job.read?.take(target)??null;
 }
 function remove(frame){
   try{frame.contentWindow?.OngMobile?.retire?.()}catch{}
   frame.remove();
 }
 const release=job=>{
   clearTimeout(job.timer);clearTimeout(job.expiry);
   if(pending===job)pending=null;
 };
 function stop(job,text=''){
   if(!job||pending!==job)return;
   release(job);job.read?.cancel();remove(job.frame);
   if(job.back&&shown!==location.href)history.replaceState(null,'',shown);
   const u=owner()?.OngMobile;
   u?.clearTab?.();
   if(text)u?.notify?.(text);
 }
 function cancel(from){
   if(allowed(from)&&pending)stop(pending);
 }
 function sync(from){
   if(!current||pending||!allowed(from))return;
   const next=destination(from.location.href);
   if(next&&next!==shown){
     history.replaceState(null,'',next);shown=next;
   }
 }
 function commit(job,child){
   if(job!==pending||!job.frame.isConnected||job.frame.contentWindow!==child)return;
   if(child.OngScreens?.redirecting){probe(job);return}
   const target=destination(child.location.href);
   if(!target||!child.OngMobile?.active()||!child.OngMobile?.state()?.zone){stop(job,'화면을 다시 열어 주세요.');return}
   const old=current,previous=owner();
   if(previous.document.querySelector('dialog[open]')||previous.OngMobile?.el('#drawer')?.open){stop(job);return}
   try{
     if(!job.back&&target!==location.href)history.pushState(null,'',target);
     else if(target!==location.href)history.replaceState(null,'',target);
   }catch{stop(job);location.assign(target);return}
   release(job);current=job.frame;shown=target;
   document.title=child.document.title;
   current.title=document.title;
   child.OngScreens?.revealed?.();
   current.removeAttribute('inert');current.removeAttribute('aria-hidden');
   current.dataset.ongScreen='active';
   current.style.opacity='1';current.style.pointerEvents='auto';
   if(old)remove(old);
   else scope.OngMobile.retire();
   if(job.keyboard)child.OngMobile.el('.inside')?.focus({preventScroll:true});
 }
 function ready(job,child){
   const root=child.OngMobile;
   // Wait for the actual app, not DOMContentLoaded, the loading shell, or
   // the frame load event (which waits for unrelated product photographs).
   const hero=[root.el('.frame-user img'),root.el('.frame-lead img')].filter(Boolean);
   const waits=hero.map(img=>img.decode?.());
   if(child.document.fonts)waits.push(child.document.fonts.ready);
   const budget=new Promise(resolve=>setTimeout(resolve,160));
   Promise.race([Promise.allSettled(waits),budget]).then(()=>{
     if(pending!==job)return;
     requestAnimationFrame(()=>requestAnimationFrame(()=>{
       if(pending===job)commit(job,child);
     }));
   });
 }
 function probe(job){
   if(job!==pending)return;
   try{
     const child=job.frame.contentWindow,d=child.document;
     if(d?.URL!=='about:blank'&&!child.OngScreens?.redirecting){
       const u=child.OngMobile,state=u?.state?.();
       if(state?.zone&&state.role==='shop'&&u.active()&&child.OngScreens?.embedded&&u.el('.frame-nav')?.offsetWidth){
         ready(job,child);return;
       }
       if(u?.active()&&state?.screen==='login'){
         stop(job);location.replace('/vendor-access.html');return;
       }
       if(d.readyState==='complete'){
         if(!u||d.querySelector('#load-error:not([hidden]):not(:empty),#error:not([hidden]):not(:empty),#page-error:not([hidden]):not(:empty)')||u.active()&&/(?:error|unavailable)$/.test(state?.step||state?.screen)){
           stop(job,'화면을 불러오지 못했어요. 다시 눌러 주세요.');return;
         }
         if(u.active()&&state?.screen&&!/(?:loading|waiting)$/.test(state.screen)){
           stop(job);location.assign(job.href);return;
         }
       }
     }
   }catch{stop(job,'연결을 확인하고 다시 눌러 주세요.');return}
   job.timer=setTimeout(()=>probe(job),32);
 }
 function open(from,href,back=false){
   if(!allowed(from))return true;
   if(!current&&!back)shown=location.href;
   const target=destination(href);
   if(!target||!scope.OngMobile?.retire)return false;
   if(pending?.href===target&&!back)return true;
   if(pending)stop(pending);
   const frame=document.createElement('iframe');
   frame.dataset.ongScreen='pending';frame.dataset.ongKeep='';
   frame.title='업체 화면 준비 중';frame.referrerPolicy='no-referrer';
   frame.setAttribute('aria-hidden','true');frame.setAttribute('inert','');
   frame.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;margin:0;padding:0;display:block;opacity:0;pointer-events:none;z-index:100';
   const job={frame,href:target,back,keyboard:!!from.OngMobile?.el('.frame-nav :focus-visible')};
   pending=job;
   try{job.read=scope.OngPrepareScreen?.(target)}catch{}
   frame.addEventListener('error',()=>stop(job,'연결을 확인하고 다시 눌러 주세요.'),{once:true});
   frame.src=target;
   document.body.append(frame);
   job.expiry=setTimeout(()=>stop(job,'연결이 늦어지고 있어요. 다시 눌러 주세요.'),15000);
   probe(job);return true;
 }
 scope.addEventListener('popstate',()=>{
   if(!current)return;
   const from=owner();
   if(location.href===shown)return;
   if(from.document.querySelector('dialog[open]')||from.OngMobile?.el('#drawer')?.open||
      !from.dispatchEvent(new from.Event('vendor-before-history',{cancelable:true}))){
     history.pushState(null,'',shown);return;
   }
   if(!open(from,location.href,true))location.reload();
 });
 scope.addEventListener('pagehide',()=>{if(pending)stop(pending)});
 scope.OngScreens={visit,open,cancel,sync,signIn,claim,depart};
})(window);
