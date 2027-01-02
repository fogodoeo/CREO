'use strict';
// One document and one OngMobile host. A tab module owns its legacy native
// form nodes, URL and listeners for exactly one authorized input. The module
// cache holds only build artifacts. User state never enters web storage.
(function install(scope){
 const root=document.documentElement,initial=root.dataset.ongRoute;
 const routes=JSON.parse(document.getElementById('ong-routes').textContent);
 const ui=scope.OngMobile,modules=new Map(),loads=new Map(),skins=new Map();
 const parked=new Map(),selections=new Map(),helpers=new Map();
 const MAX_AGE=45000,base=location.origin;
 let current,pending,shown=location.href,identity='',expiry,epoch=0;
 const now=()=>Date.now();
 const active=part=>part===current&&!part.dead;
 const visible=part=>active(part)&&!document.hidden;
 const eligible=()=>ui?.active()&&ui.state()?.role==='shop'&&!!ui.state()?.zone;
 const modal=()=>!!document.querySelector('dialog[open]')||ui?.el('#drawer')?.open;
 const claim=(from,name)=>from.dispatchEvent(new Event(name,{cancelable:true}));
 function address(href){
   const url=new URL(href,location.href);
   if(url.origin!==base||url.username||url.password||url.hash&&url.hash!=='#chat')return;
   const route=/^\/(vendor-(?:access|broadcast|entries|checkout))\.html$/.exec(url.pathname)?.[1];
   if(!route||!routes[route])return;
   const q=url.searchParams,access=route==='vendor-access';
   const keys=access?['company','section']:['event','round','code','token','portal','section','date'];
   if(route==='vendor-checkout'&&url.hash==='#chat'&&/^[a-f0-9]{64}$/.test(q.get('thread')||''))keys.push('thread');
   for(const key of q.keys())if(!keys.includes(key)||q.getAll(key).length!==1)return;
   const section=q.get('section')||'';
   if(access){
     if(section==='profile'?!q.get('company'):section||q.has('company'))return;
   }else if(!!q.get('code')===!!q.get('token')||!['','profile','entries'].includes(section))return;
   if(url.hash&&route!=='vendor-checkout')return;
   // A credential or explicit round/day change is always a different view.
   const key=new URL(url);key.hash='';key.searchParams.sort();
   const company=access?q.get('company'):q.get('portal');
   const owner=company?'company:'+company:access?'':q.has('code')?'code:'+q.get('code'):'token:'+q.get('token');
   const zone=access?section?'me':'jobs':route==='vendor-checkout'?url.hash?'chat':'sales':section==='profile'?'me':'list';
   return {url,route,key:key.href,owner,zone};
 }
 function register(name,markup,mount){
   if(!Object.hasOwn(routes,name)||modules.has(name))return;
   modules.set(name,{markup,mount});
   if(current||name!==initial)return;
   const url=new URL(location.href);
   const spec=address(url)||{route:name,url,key:'',owner:''};
   identity=spec.owner;
   current=context(spec,null);
   current.first=scope.OngFirstRead;
   run(current);
 }
 function resources(name){
   if(loads.has(name))return loads.get(name);
   const route=routes[name];
   const links=[];
   let script,timer;
   const styles=(route.skins||[route.style]).map((href,i)=>href&&new Promise((resolve,reject)=>{
     const link=document.createElement('link');
     link.rel='stylesheet';link.href=href;link.media='not all';link.dataset.ongSkin=name;
     links.push(link);
     link.onload=resolve;
     link.onerror=()=>reject(Error('style'));
     const before=i===0?'[data-ong-base]':i===1?'[data-ong-pages]':'';
     const anchor=before&&document.querySelector(before);
     if(anchor)anchor.before(link);else document.head.append(link);
   }));
   const code=modules.has(name)?null:new Promise((resolve,reject)=>{
     script=document.createElement('script');
     script.src=route.script;script.async=true;script.referrerPolicy='no-referrer';
     script.onload=()=>{script.remove();if(modules.has(name))resolve();else reject(Error('module'))};
     script.onerror=()=>{script.remove();reject(Error('module'))};
     document.head.append(script);
   });
   // An abandoned or prefetched request can hang without an error event.
   // Expire the shared promise before the tab timeout so retry starts fresh.
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('asset timeout')),12000)});
   const request=Promise.race([Promise.all([...styles,code]),timeout]).then(()=>{
     skins.set(name,links);
   }).catch(error=>{
     loads.delete(name);links.forEach(link=>link.remove());script?.remove();throw error;
   }).finally(()=>clearTimeout(timer));
   loads.set(name,request);
   return request;
 }
 skins.set(initial,[...document.querySelectorAll('link[data-ong-skin]')]);
 loads.set(initial,Promise.resolve());
 function warm(names){
   const net=scope.navigator.connection;
   if(net?.saveData||/2g/.test(net?.effectiveType||'')||scope.navigator.deviceMemory<=2)return;
   // Idle preparation never opens a controller or calls an API.
   const run=()=>{
     if(!eligible()||document.hidden||pending)return;
     for(const name of names)if(Object.hasOwn(routes,name)&&!loads.has(name))resources(name).catch(()=>{});
   };
   if(scope.requestIdleCallback)scope.requestIdleCallback(run,{timeout:2000});
   else setTimeout(run,600);
 }
 function dispose(part){
   if(!part||part.dead)return;
   part.dead=true;
   clearTimeout(part.probe);
   part.events.dispatchEvent(new Event('ong-retire'));
   part.lifetime.abort();
   part.snapshot?.view.dispose?.();part.snapshot=null;
   // Canceled async callbacks may still finish against their own detached
   // forms. Keep the nodes with their owner until the last callback returns.
   for(const [key,p] of parked)if(part===p)parked.delete(key);
 }
 function expire(){
   clearTimeout(expiry);
   let next=Infinity;
   for(const part of parked.values()){
     const left=part.until-now();
     if(left<=0)dispose(part);else next=Math.min(left,next);
   }
   for(const [key,item] of selections){
     const left=item.until-now();
     if(left<=0)selections.delete(key);else next=Math.min(left,next);
   }
   if(Number.isFinite(next))expiry=setTimeout(expire,next+1);
 }
 function invalidate(){
   epoch++;
   for(const part of parked.values())dispose(part);
   selections.clear();clearTimeout(expiry);
 }
 function clearAccount(){
   invalidate();identity='';
   if(current)current.restorable=false;
 }
 function select(part,params,send){
   if(!active(part)||part.route!=='vendor-access')return send();
   const key=JSON.stringify([params.id||'',params.channelId||'',params.vendorId||'']);
   if(!params.id&&(!params.channelId||!params.vendorId))return send();
   expire();
   const record=selections.get(key);
   if(record)return record.request;
   const entry={until:now()+MAX_AGE};
   entry.request=Promise.resolve().then(send).catch(e=>{if(selections.get(key)===entry)selections.delete(key);throw e});
   selections.set(key,entry);expire();return entry.request;
 }
 function stop(job,message){
   if(!job||job!==pending)return;
   clearTimeout(job.timer);pending=null;
   job.read?.cancel();dispose(job.part);
   if(job.back&&shown!==location.href)history.replaceState(null,'',shown);
   ui.clearTab();
   if(message)ui.notify(message);
 }
 function cancel(){if(pending)stop(pending)}
 function fail(job){
   stop(job,'화면을 열지 못했어요. 연결을 확인하고 다시 눌러 주세요.');
 }
 // Detach only this controller's native form elements. The app stays mounted.
 function detach(part){
   part.title=document.title;part.classes=document.body.className;
   part.htmlClass=root.className;
   const nodes=[...document.body.childNodes].filter(n=>n.nodeType!==1||!n.matches('script,link,style,ong-mobile,[data-ong-keep]'));
   part.native.append(...nodes);
 }
 function attach(part){
   for(const [name,links] of skins)for(const link of links){
     const media=name===part.route?'all':'not all';
     if(link.media!==media)link.media=media;
   }
   root.dataset.ongRoute=part.route;
   root.className=part.htmlClass;
   document.body.className=part.classes;
   document.body.removeAttribute('aria-busy');
   document.body.prepend(...part.native.childNodes);
   document.title=part.title;
 }
 function commit(part){
   if(active(part))return true;
   const job=pending;
   if(!job||job.part!==part||job.epoch!==epoch||part.dead)return false;
   if(modal()||!claim(scope,'vendor-before-screen')){stop(job);return false}
   const previous=current;
   try{
     if(!job.back&&location.href!==part.url.href)history.pushState(null,'',part.url);
     else if(location.href!==part.url.href)history.replaceState(null,'',part.url);
   }catch{stop(job);location.assign(job.url.href);return false}
   clearTimeout(job.timer);pending=null;
   clearTimeout(part.probe);shown=part.url.href;
   parked.delete(part.key);
   const changed=identity&&job.owner&&identity!==job.owner;
   if(changed)invalidate();
   if(job.owner)identity=job.owner;
   const retain=!changed&&previous.restorable&&previous.until>now()&&
     previous.key&&previous.key!==part.key&&claim(scope,'vendor-before-history');
   previous.snapshot=ui.park();
   previous.events.dispatchEvent(new Event('ong-suspend'));
   detach(previous);
   current=part;
   if(retain&&previous.snapshot){
     const duplicate=parked.get(previous.key);
     if(duplicate)dispose(duplicate);
     parked.set(previous.key,previous);
     while(parked.size>3)dispose(parked.values().next().value);
   }else dispose(previous);
   attach(part);
   if(part.snapshot){
     ui.restore(part.snapshot);part.snapshot=null;
     if(job.zone==='jobs')ui.state()?.resumeHome?.();
     part.events.dispatchEvent(new CustomEvent('ong-resume',{detail:{zone:job.zone,age:now()-part.created}}));
   }
   if(job.keyboard)queueMicrotask(()=>{if(active(part))ui.el('.inside')?.focus({preventScroll:true})});
   expire();return true;
 }
 function open(href,back=false,session){
   if(!eligible())return false;
   const target=address(href);
   if(!target)return false;
   if(ui.tabSuperseded?.())return true;
   if(pending?.url.href===target.url.href&&!back)return true;
   cancel();
   if(modal()||!claim(scope,back?'vendor-before-history':'vendor-before-screen')){
     ui.clearTab();if(back)history.pushState(null,'',shown);
     ui.notify('수정 내용을 저장한 뒤 이동해 주세요.');return true;
   }
   if(!back)shown=location.href;
   expire();
   const job=pending={...target,epoch,back,keyboard:!!ui.el('.frame-nav :focus-visible')};
   const hit=parked.get(target.key)||[...parked.values()].find(p=>p.landing===target.key);
   if(hit&&(!identity||!job.owner||identity===job.owner)&&
      (hit.snapshot.view.zone===target.zone||target.route==='vendor-checkout'||
       (target.zone==='jobs'&&hit.snapshot.view.resumeHome))){
     job.part=hit;
     if(hit.route==='vendor-broadcast')hit.url=new URL(target.url);
     else hit.url.hash=target.url.hash;
     commit(hit);return true;
   }
   job.timer=setTimeout(()=>stop(job,'연결이 늦어지고 있어요. 다시 눌러 주세요.'),15000);
   // The authenticated desk already has its session and CSRF token. Carry
   // it only into the chosen company's profile, never to another account or
   // from storage. The profile POST still rechecks membership on the server.
   if(session?.authenticated&&current.route==='vendor-access'&&current.restorable&&
      current.until>now()&&target.route==='vendor-access'&&target.zone==='me'&&
      (!identity||identity===target.owner)&&!session.phoneVerificationRequired&&
      session.companies?.some(c=>!c.canClaim&&!c.setupRequired&&'company:'+c.id===target.owner)){
     job.session={...session};
   }
   try{
     if(!job.session)job.read=scope.OngPrepareScreen?.(target.url.href);
     job.read?.ready?.then(status=>{
       if(job!==pending||status>=200&&status<300)return;
       if(status===401||status===403)clearAccount();
       fail(job);
     });
   }catch{}
   resources(job.route).then(()=>{
     if(pending!==job)return;
     if(job.epoch!==epoch){stop(job);return}
     const part=job.part=context(target,job);
     run(part);
     if(pending===job)watch(part,job);
   }).catch(()=>fail(job));
   return true;
 }
 function watch(part,job){
   if(pending!==job)return;
   const node=part.native.querySelector('#load-error:not(:empty),#error:not([hidden]):not(:empty),#page-error:not([hidden]):not(:empty),#content>.entry-title>.inline-error[role=alert]:not([hidden]):not(:empty)');
   if(node){fail(job);return}
   part.probe=setTimeout(()=>watch(part,job),80);
 }
 // Bind the fixed DOM and event dependencies of the existing form controllers.
 // A parked form only sees its own detached nodes. Only one controller receives
 // input, focus and the browser's lifecycle events.
 function context(spec,job){
   const route=routes[spec.route],life=new AbortController(),events=new EventTarget();
   const native=document.createElement('div');
   const part={...spec,native,events,lifetime:life,classes:route.body,title:route.title,
     htmlClass:'ong-page',created:now(),until:now()+MAX_AGE,restorable:true};
   if(job){
     native.innerHTML=modules.get(spec.route).markup;
     native.className=route.body;
     part.first=input=>job.read?.take(new URL(input,base).href);
   }
   const here=()=>active(part);
   const mounting=()=>!!job&&pending===job&&!part.dead;
   const live=()=>here()||mounting();
   const rootFor=()=>here()?document:native;
   const listeners=[];
   function listen(target,key,fn,options){
     if(part.dead||!fn)return;
     const local=/^ong-(suspend|retire|resume)$/.test(key);
     if(local){events.addEventListener(key,fn,options);return}
     if(key==='DOMContentLoaded'&&document.readyState!=='loading'){
       queueMicrotask(()=>{if(live())fn(new Event(key))});return;
     }
     const opts=typeof options==='boolean'?{capture:options}:options||{};
     const perform=event=>{if(here())return fn.call(target,event)};
     listeners.push({key,fn,target,perform});
     target.addEventListener(key,perform,{...opts,signal:life.signal});
   }
   function unlisten(target,key,fn,options){
     for(const item of listeners)if(item.key===key&&item.fn===fn&&item.target===target){
       target.removeEventListener(key,item.perform,options);
       listeners.splice(listeners.indexOf(item),1);return;
     }
   }
   const bind=target=>({
     addEventListener:(...args)=>listen(target,...args),
     removeEventListener:(...args)=>unlisten(target,...args),
     dispatchEvent:event=>here()?target.dispatchEvent(event):false
   });
   const tag=document.createElement('html');
   tag.className=part.htmlClass;tag.dataset.ongRoute=part.route;
   const doc={...bind(document),head:document.head,defaultView:scope,fonts:document.fonts,
     get body(){return here()?document.body:native},
     get documentElement(){return here()?root:tag},
     get activeElement(){return here()?document.activeElement:null},
     get hidden(){return !visible(part)},
     get readyState(){return document.readyState},
     get title(){return here()?document.title:part.title},
     set title(s){part.title=s;if(here())document.title=s},
     createElement:(...args)=>document.createElement(...args),
     querySelector:q=>rootFor().querySelector(q),
     querySelectorAll:q=>rootFor().querySelectorAll(q),
     getElementById:id=>here()?document.getElementById(id):native.querySelector('#'+CSS.escape(id)),
     execCommand:(...args)=>here()&&document.execCommand(...args)
   };
   const depart=(url,replace=false)=>{
     if(!live())return;
     const next=new URL(url,part.url);
     if(next.origin!==base||next.username||next.password)return;
     cancel();clearAccount();
     if(replace)location.replace(next.href);else location.assign(next.href);
   };
   const loc={
     get href(){return part.url.href},set href(url){depart(url)},
     get search(){return part.url.search},get hash(){return part.url.hash},
     get pathname(){return part.url.pathname},origin:base,
     replace:url=>depart(url,true),assign:depart,toString:()=>part.url.href
   };
   const stack={
     get state(){return here()?history.state:null},
     get length(){return history.length},
     replaceState(state,title,url){
       if(!live())return;
       const next=new URL(url||part.url,part.url);
       if(next.origin!==base||next.username||next.password)return;
       const updated=address(next);
       if(here()){history.replaceState(state,title,next.href);shown=next.href}
       // A checkout link can omit the round. The first response pins its
       // canonical round in history. Do not alias a later manual date change.
       if(part.route==='vendor-checkout'&&part.key!==updated?.key){
         const copy=new URL(next);
         copy.searchParams.delete('round');
         part.landing=address(copy)?.key===part.key?part.key:null;
       }
       part.url=next;
       if(updated&&updated.route===part.route&&updated.owner===part.owner)part.key=updated.key;
       else part.restorable=false;
     }
   };
   const host={
     visit:href=>here()?open(href):true,
     profile:(href,session)=>here()?open(href,false,session):true,
     takeSession:()=>{
       if(!mounting()||!job.session)return;
       const session=job.session;job.session=null;return session;
     },
     staging:mounting,
     // Home links specify a date, whereas the profile opens the default
     // broadcast. Only the authenticated schedule knows if they are identical.
     bookingDate:(date,isDefault)=>{
       if(!live()||part.route!=='vendor-broadcast'||!part.key)return;
       part.landing=null;
       if(!/^\d{4}-\d\d-\d\d$/.test(date)){
         if(part.url.searchParams.has('date')||part.booking)part.restorable=false;
         return;
       }
       const link=new URL(part.url);
       link.searchParams.set('date',date);
       if(part.booking&&date!==part.booking)stack.replaceState(stack.state,'',link.href);
       part.booking=date;
       part.key=address(link).key;
       if(isDefault){
         link.searchParams.delete('date');
         part.landing=address(link).key;
       }
     },
     select:(params,send)=>select(part,params,send),
     warm:names=>{if(here())warm(names)},
     forget:clearAccount,
     embedded:false,
     openingFocus:()=>false
   };
   const mobile=ui&&{...ui,
     active:()=>here()&&ui.active(),state:()=>here()?ui.state():null,
     canAutoGuide:()=>here()&&!job&&ui.canAutoGuide(),
     tabSuperseded:()=>!live()||here()&&ui.tabSuperseded(),
     el:selector=>here()?ui.el(selector):null,
     reset:()=>{if(here())ui.reset();else if(mounting())fail(job)}
   };
   if(mobile){
     for(const method of ['notify','sheet','closeSheet','putBack','slot','profileStatus','onActive','clearTab','invoke','openSchedule','openPromo','dock']){
       mobile[method]=(...args)=>here()?ui[method](...args):undefined;
     }
     for(const method of ['page','gate']){
       mobile[method]=options=>{
         if(!live())return false;
         if(mounting()){
           if(options.screen==='login'||options.screen==='verify-required'){
             stop(job);clearAccount();location.replace('/vendor-access.html');return false;
           }
           if(/(?:loading|waiting)$/.test(options.screen||''))return false;
           if(/(?:error|unavailable)$/.test(options.step||options.screen||'')){fail(job);return false}
           part.classes=native.className;part.htmlClass=tag.className;
           if(!commit(part))return false;
         }
         if(method==='gate')invalidate();
         return ui[method](options);
       };
     }
   }
   const env={...bind(scope),document:doc,location:loc,history:stack,
     AbortSignal:scope.AbortSignal,AbortController:scope.AbortController,crypto:scope.crypto,
     OngMobile:mobile,OngScreens:host,OngSymbols:scope.OngSymbols,
     get innerHeight(){return scope.innerHeight},
     scrollTo:(...args)=>{if(here())scope.scrollTo(...args)},
     OngFirstRead:input=>part.first?.(input)
   };
   for(const key of ['OngCalendar','OngPickup','CreoDodosiInbound','CreoTransferWorkbook','XLSX']){
     Object.defineProperty(env,key,{get:()=>scope[key]});
   }
   async function request(input,options){
     if(!live())throw new DOMException('Inactive view','AbortError');
     const url=new URL(input.url||input,part.url);
     const local=url.origin===base&&url.pathname.startsWith('/api/platform/');
     const write=local&&!!options?.method&&!/^(GET|HEAD)$/i.test(options.method);
     if(write&&mutation(url.pathname,options.body)){
       if(!here())throw new DOMException('Inactive view','AbortError');
       part.restorable=false;
       invalidate();cancel();
     }
     const result=await scope.fetch(input,options);
     if(local&&live()&&(result.status===401||result.status===403)){
       clearAccount();
       if(mounting())fail(job);
     }
     return result;
   }
   part.window=env;
   part.bindings={window:env,document:doc,location:loc,history:stack,fetch:request,
     install:id=>helpers.get(id)(part.bindings)};
   return part;
 }
 function mutation(path,body){
   // Only the known, read-only POST shapes may keep previous work alive.
   if(path.endsWith('/vendor-access/select'))return false;
   let info;
   try{info=JSON.parse(body)}catch{return true}
   if(path.endsWith('/vendor-access/profile')&&!info?.action)return false;
   if(path.endsWith('/vendor-checkout/store-pickup')&&['status','read'].includes(info?.action))return false;
   if(/\/vendor-(?:access|checkout)\/transfer-profile$/.test(path)&&['status','read','contact'].includes(info?.action))return false;
   if(path.endsWith('/talk')&&['list','read'].includes(info?.action))return false;
   return true;
 }
 function run(part){
   modules.get(part.route).mount(part.bindings);
 }
 function anchor(event){
   if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   const link=event.target?.closest?.('a[href]');
   if(!link||link.hasAttribute('download')||link.target&&link.target!=='_self')return;
   if(link.matches('[data-vendor-section],#nav-settlement,#nav-profile,#nav-broadcast,#vendor-home,.vendor-channel-return')&&open(link.href))
     event.preventDefault();
 }
 for(const type of ['pointerdown','keydown','input'])document.addEventListener(type,cancel,{capture:true,passive:true});
 document.addEventListener('click',anchor);
 scope.addEventListener('popstate',()=>{
   if(location.href===shown)return;
   if(!open(location.href,true))location.reload();
 });
 document.addEventListener('visibilitychange',()=>{
   if(document.hidden){cancel();invalidate();if(current)current.restorable=false}
 });
 scope.addEventListener('pagehide',()=>{cancel();clearAccount()});
 scope.addEventListener('pageshow',e=>{if(e.persisted&&eligible())location.reload()});
 // Shared helpers loaded by dynamic import and the native dialog dock read
 // the controller of the visible page, never a staging or historical one.
 for(const entry of ['EntryPreviewStore','EntryNotePolicy','CreoTransferAddress','CreoVendorTransferProfile',
   'CreoCheckoutClient','CreoContactNumber','CreoVendorNavigation','CreoVendorShell','OngGuide','OngSign',
   'OngTalk','OngTrades','OngProfile','OngEntries','OngAccess','OngSeller','OngNational','OngScreens']){
   Object.defineProperty(scope,entry,{configurable:true,get:()=>current?.window[entry]});
 }
 scope.OngWorkspace=Object.freeze({register,helper:(id,init)=>{if(!helpers.has(id))helpers.set(id,init)}});
})(window);
