'use strict';
// Rendering only. Each page owns its authenticated API and allowed actions.
(function(scope){
 if(!scope.OngSymbols||!Element.prototype.attachShadow)return;
 const {ic,spot,guideSymbol,paymentSymbol}=scope.OngSymbols;
 const base='/ong/',version='20261229.20';
 const won=n=>Number(n||0).toLocaleString('ko-KR')+'원';
 const norm=value=>String(value||'').normalize('NFKC').replace(/[\s\p{Cf}]/gu,'').toLowerCase();
 const daegu=value=>['크레용대구본점','대구크레용본점','크레용대구','대구크레용','크대본'].includes(norm(value).replace(/^(?:\[대구\]|대구\/)|직수령$/g,''));
 const local=src=>{
   if(!src||typeof src!=='string')return '';
   if(src.startsWith('blob:'+location.origin+'/'))return src;
   try{const u=new URL(src,location.href);return !u.username&&!u.password&&(u.origin===location.origin||u.protocol==='https:'&&(u.hostname.endsWith('.supabase.co')||u.hostname==='api.feedle.me'))&&/^https?:$/.test(u.protocol)?u.href:''}catch{return ''}
 };
 const chevron=ic('right',17,2.2);
 const e=value=>String(value??'').replace(/[&<"'<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const map=(a,f)=>a.map(f).join('');
 const btn=(action,html,cls='',attrs='')=>`<button type="button" data-cmd="${e(action)}" class="${cls}" ${attrs}>${html}</button>`;
 const icon=(a,key,label)=>btn(a,ic(key,21,1.95),'ico',`title="${label}" aria-label="${label}"`);
 const small=t=>t?`<span class="sub">${t}</span>`:'';
 const cell=(t,s='')=>`<span class="cell"><strong>${t}</strong>${small(s)}</span>`;
 const price=n=>n==null?'미정':won(n);
 const pair=(k,v,cls='')=>`<div class="pair ${cls}"><span>${k}</span><strong>${v}</strong></div>`;
 const empty=(s,act='')=>`<div class="empty">${s}${act}</div>`;
 const tabs=(name,items,val,cls='',group='메뉴')=>`<nav class="segments ${cls}" aria-label="${group}">${map(Object.entries(items),([k,v])=>btn(name+':'+k,v,'',`aria-pressed="${k===val}"`))}</nav>`;
 const pic=(url,alt,other='',priority=false)=>local(url)?`<img src="${e(local(url))}" decoding="async" alt="${e(alt)}" ${priority?'fetchpriority="high"':'loading="lazy"'} ${local(other)&&url!==other?'data-alt="'+e(local(other))+'"':''}>`:'';
 const logo=(v,cls='')=>{
   const name=v?.name||v?.label||'',brand=daegu(name);
   const src=brand?base+'media/creyon.webp':v?.logo;
   return `<span class="logo ${cls}${brand?' daegu-creyon':''}" aria-hidden="true"><span>${e(Array.from(name)[0])||ic('store')}</span>${pic(src,'',brand?'':v?.logoAlt)}</span>`;
 };
 const photo=(l,cls='')=>`<span class="photo ${cls}"><span aria-hidden="true">${ic('photo',20)}</span>${pic(l.image,(l.broadcast?'방송 촬영':'출품')+' 사진',l.backup,cls==='hero')}</span>`;
 const toggler=(id,active,label)=>btn('toggle:'+id,`<i></i>`,'toggle',`role="switch" aria-checked="${active}" aria-label="${e(label)}"`);
 const field=(scope,label,q='')=>`<label class="query">${ic('search',20,2.05)}<input type="search" data-search="${scope}" enterkeyhint="search" aria-label="${label}" autocomplete="off" maxlength="350" value="${e(q)}" placeholder="${label}"></label>`;
 const chip=(text,tone='')=>`<span class="pill ${tone}">${e(text)}</span>`;
 const cta=(cmd,body,disabled=false,style='')=>btn(cmd,body,'cta '+style,disabled?'disabled':'');
 const nav=(s,role,body,bottom='',hideBottom=false,menu='')=>`<section data-pane="${role}" aria-label="${({shop:'업체',buyer:'낙찰자',ops:'관리자'})[role]} 화면" class="pane ${role}">
  <div class="inside" tabindex="0" data-scroll="${role}">${body}</div>${bottom?`<footer${hideBottom?' hidden':''}>${bottom}</footer>`:''}${menu}</section>`;
 function thumbWithNumber(l,count=1){
   const overlay='<span class="od-tag">'+e(l.code)+'</span>'+
     (count>1?'<span class="od-rest">+'+(count-1)+'</span>':'');
   return '<span class="od-thumb">'+photo({...l,image:l.image||l.full||l.entryImage})+overlay+'</span>';
 }
 const deliveryMark='<span class="dodosi"><img width="60" height="32" src="'+base+'media/dodosi.webp" alt="도도시"></span>';
 function compactSale({line,count,name,phone,value,place,status,tone,stage,photoAction,detailAction,desc,history=false}){
   const small={'승인 확인 필요':'확인','입금 확인 필요':'확인','거래 확인 필요':'확인','수령지 선택 전':'대기','카드 안내 필요':'안내','카드 결제 대기':'대기','입금 대기':'대기','결제 완료':'완료'}[status]||status;
   const state='<span class="pill '+tone+'"><span class="od-long-state">'+e(status)+'</span><span class="od-small-state">'+e(small)+'</span></span>';
   const destination=place||(stage==='missing'?'수령지 미입력':stage==='action'?'거래 확인 필요':'수령지 확인');
   const top='<span class="od-person"><strong>'+name+'</strong>'+(phone?'<span class="od-number">'+phone+'</span>':'')+state+'</span>';
   const bottom='<span class="od-route"><span class="od-dest">'+destination+'</span><strong class="od-amount">'+value+'</strong></span>';
   return '<div class="od-deal '+(history?'feed-sale':'od-current')+'" data-stage="'+stage+'">'+
     btn(photoAction,thumbWithNumber(line,count),'od-photo '+(history?'feed-photo':'lot-thumb'),
       'aria-label="'+e(line.code)+' 개체 사진과 정보'+(count>1?' 외 '+(count-1)+'마리':'')+'"')+
     btn(detailAction,top+bottom,'od-info '+(history?'feed-summary':'order-compact'),
       'aria-label="'+name+' '+phone+' '+desc+' '+value+' '+status+' 상세 보기"')+'</div>';
 }
 const dot=(name='등록 필요')=>'<span class="action-dot" role="img" aria-label="'+e(name)+'"></span>';
 const stageArt=(kind,slot='lead')=>'<span class="guide-art art-'+kind+'" aria-hidden="true">'+guideSymbol(kind,slot)+'</span>';
 function frameNav(s,d){
   const zone=s.zone||'jobs',choices=[
     ['jobs','홈','home',zone==='jobs'?0:d.todo],
     ['list',d.shop?'출품':'낙찰내역',d.shop?'photo':'receipt',0],
     d.shop?['sales','판매내역','wallet',0]:['pets','내 개체','collection',0],
     ['chat','대화','text',d.messages],
     ['me',d.shop?'업체정보':'내 정보',d.shop?'store':'person',Number(!!d.profile)]
   ];
   return '<nav class="shop-nav frame-nav deck-nav" aria-label="'+(d.shop?'업체':'낙찰자')+' 메뉴">'+map(choices,([key,label,sym,n])=>{
     const glyph=ic(sym,24,key===zone?2.12:1.82);
     const badge=n?(key==='me'||key==='jobs'?dot(key==='me'?'등록 필요':'할 일 있음'):'<span class="frame-counter" aria-hidden="true">'+(n>99?'99+':n)+'</span>'):'';
     const accessible=label+(n?' '+(key==='me'?'등록 필요':(key==='chat'?'미확인 ':key==='jobs'?'할 일 ':'')+n+'건'):'');
     return btn('dock:'+key,'<span class="nav-icon">'+glyph+badge+'</span><span>'+label+'</span>','',
       'aria-label="'+accessible+'"'+(key===zone?' aria-current="page"':''));
   })+'</nav>';
 }
 // Keep badges in place while permit and contact checks resolve. Replacing the
 // whole bar would steal focus from someone who already tapped it.
 function profileStatus(required){
   if(!view||view.role!=='shop')return;
   view.profile=!!required;
   view.todo=Number(!!required);
   for(const [key,title,description] of [['me','업체정보','등록 필요'],['jobs','홈','할 일 있음']]){
     const button=el('.shop-nav [data-cmd="dock:'+key+'"]');
     const glyph=button?.querySelector('.nav-icon');if(!glyph)continue;
     const on=!!required&&!(key==='jobs'&&view.zone==='jobs');
     const mark=glyph.querySelector('.action-dot');
     if(on&&!mark)glyph.insertAdjacentHTML('beforeend',dot(description));
     if(!on)mark?.remove();
     button.setAttribute('aria-label',title+(on?' '+description:''));
   }
 }
 function frameLead(title,art='',desc='',action='',kind=''){
   const scene=action?'':art;
   return '<div class="frame-lead app-title'+(kind?' '+kind:'')+'"'+(scene?' data-scene="'+scene+'"':'')+'>'+
     '<div class="app-title-text"><h2 tabindex="-1">'+title+'</h2>'+small(desc)+'</div>'+
     (action||(scene?stageArt(scene,'frame'):''))+'</div>';
 }
 const row=(cmd,sym,text,sub='',suffix=chevron)=>btn(cmd,(sym?spot(sym):'')+cell(e(text),e(sub))+suffix,'row od-row');
 const promoLink=(label='홍보 자료')=>btn('promo',spot('mic')+'<span>'+e(label)+'</span>'+chevron,'od-promo-link','aria-haspopup="dialog"');
 async function openPromo(options){
   const available=options.filter(option=>/^\d{4}-\d{2}-\d{2}$/.test(option?.date));
   if(!available.length)return notify('방송일이 정해지면 홍보 자료를 볼 수 있어요.');
   sheet('홍보 자료','<div class="od-promo" role="region" aria-label="회차별 홍보 자료"><p class="muted" role="status">자료를 불러오고 있어요</p></div>');
   const panel=el('.od-promo');
   try{
     await import(base+'promo.js?v='+version);
     if(panel?.isConnected&&drawer.open)scope.OngPromo.open(panel,available);
   }catch{
     if(panel?.isConnected)panel.textContent='홍보 자료를 열지 못했어요. 다시 열어 주세요.';
   }
 }
 function scheduleLink(){
  return '<section class="surface schedule-link">'+row('calendar','cal','방송 일정과 발송 안내')+'</section>';
 }
 async function openSchedule(events,preferred='',today=''){
  sheet('방송 일정과 발송 안내','<div class="od-calendar od-send"><p role="status">일정을 불러오고 있어요</p></div>');
  const panel=el('.od-send');
  try{
   await Promise.all([import(base+'calendar.js?v='+version),import('/dodosi-inbound.js?v='+version)]);
   if(panel?.isConnected&&drawer.open)scope.OngCalendar.shipping(panel,events,preferred,today);
  }catch{
   if(panel?.isConnected&&drawer.open)panel.innerHTML='<p role="status">일정을 열지 못했어요.</p>'+btn('calendar','다시 시도','quietlink');
  }
 }
 const day=d=>{
   const match=/^(\d{4})-(\d\d)-(\d\d)/.exec(String(d||''));
   if(!match)return '';
   const [,y,m,n]=match;return Number(m)+'.'+Number(n)+' ('+'일월화수목금토'[new Date(Date.UTC(+y,+m-1,+n)).getUTCDay()]+')';
 };
 const roundDate=r=>String(r?.date||r?.broadcastDate||[r?.key,r?.name].join(' ')).match(/\d{4}-\d\d-\d\d/)?.[0]||'';
 // Dates are already in the header and picker. Strip a date only if it
 // matches this round. A numeric series or part of a vendor name must survive.
 function roundName(value,date){
   const name=String(value||'').trim(),iso=/^(\d{4})-(\d\d)-(\d\d)$/.exec(String(date||''));
   if(!iso)return name;
   const [,year,month,day]=iso;
   return name.replace(/(^|[\s·(|])(?:date:)?(?:(\d{4})[./-])?(\d{1,2})[./-](\d{1,2})(?:\s*\([일월화수목금토](?:요일)?\))?(?=$|[\s·)|])/g,
     (all,b,y,m,d)=>(!y||y===year)&&+m===+month&&+d===+day?b:all)
    .replace(/(^|[\s·(|])(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일(?:\s*\([일월화수목금토](?:요일)?\))?(?=$|[\s·)|])/g,
     (all,b,y,m,d)=>(!y||y===year)&&+m===+month&&+d===+day?b:all)
    .replace(/\(\s*\)/g,'').replace(/(?:\s+·\s+)+/g,' · ').replace(/·\s*·/g,'·').replace(/^[·\s|]+|[·\s|]+$/g,'').replace(/\s{2,}/g,' ');
 }
 function entryRound(r){
   const date=roundDate(r)||roundDate({date:r?.endsOn});
   const when=day(date).replace(/^(\d+)\.(\d+) /,'$1월 $2일')||'날짜 미정';
   const name=roundName(r?.name||r?.title,date)||'방송';
   return {date,when,name,label:when+' '+name};
 }
 function entryRow(cmd,r,detail='',current=false){
   const {when,name}=entryRound(r);
   const title='<span class="od-round-day">'+e(when)+'</span> <span class="od-round-name">'+e(name)+'</span>';
   return btn(cmd,cell(title,e(detail))+(current?ic('tick',20):chevron),'row od-row od-round-option',
     current?'aria-current="true"':'');
 }
 const tel=p=>String(p||'').replace(/^(01\d)(\d{3,4})(\d{4})$/,'$1-$2-$3');
 const abbreviated=s=>String(s||'').trim().replace(/^\s*20\d\d[.\-/]\d{1,2}[.\-/]\d{1,2}\s*/,'');
 const host=document.createElement('ong-mobile');host.hidden=true;
 const root=host.attachShadow({mode:'open'});
 root.innerHTML='<div class="ong-root soft-ui ong-body" lang="ko"><main id="journey"></main><dialog id="drawer" class="od-sheet" aria-labelledby="sheet-title"></dialog><div id="notice" role="status" aria-atomic="true"></div></div>';
 const el=selector=>root.querySelector(selector),content=el('#journey'),drawer=el('#drawer');
 // The guide and the page each own an isolated shadow tree. Share the
 // parsed theme within this document, never user data or a cross-page cache.
 const themeFiles=['mobile','ui'].map(name=>{
   const url=base+name+'.css?v='+version;
   // Match the exact preload URL, including its per-file revision.
   return scope.document?.querySelector('link[rel="preload"][as="fetch"][href^="'+base+name+'.css?v="]')?.getAttribute('href')||url;
 });
 let sharedTheme;
 const extraStyles=new Map();
 function extraStyle(href,request){
   if(href.startsWith('/ong-signature.css?')){
     href=scope.document?.querySelector('link[rel="stylesheet"][href^="/ong-signature.css?"]')?.getAttribute('href')||href;
   }
   if(!extraStyles.has(href))extraStyles.set(href,request(href).catch(err=>{extraStyles.delete(href);throw err}));
   return extraStyles.get(href);
 }
 function applyStyles(tree,links=[]){
   const fallback=files=>Promise.all(files.map(href=>new Promise((resolve,reject)=>{
     const css=document.createElement('link');
     css.rel='stylesheet';css.href=href;css.onload=resolve;css.onerror=reject;
     tree.insertBefore(css,tree.querySelector('.ong-root'));
   })));
   if(!('adoptedStyleSheets' in tree)||typeof scope.CSSStyleSheet?.prototype?.replace!=='function')
     return fallback([...themeFiles,...links]);
   const request=async href=>{
     const res=await fetch(href,{credentials:'same-origin'});
     if(!res.ok||!/^text\/css\b/i.test(res.headers.get('Content-Type')||''))throw Error('theme');
     return new CSSStyleSheet().replace(await res.text());
   };
   sharedTheme||=Promise.all(themeFiles.map(request));
   return Promise.all([sharedTheme,...links.map(href=>extraStyle(href,request))]).then(([theme,...extra])=>{
     tree.adoptedStyleSheets=[...theme,...extra];
   }).catch(()=>fallback([...themeFiles,...links]));
 }
 const styles=applyStyles(root);
 let view,serial=0,toastTimer,usable=false,failed=false,retired=false;
 let embedded=false;
 try{embedded=!!scope.frameElement?.hasAttribute('data-ong-screen')}catch{}
 const keyboardViewport=embedded?scope.parent.visualViewport:scope.visualViewport;
 if(document.body)document.body.append(host);
 else document.addEventListener('DOMContentLoaded',()=>{if(!host.isConnected)document.body.append(host)},{once:true});
 const homes=new Map();
 function putBack(){
   for(const [node,home] of homes){
     if(home.isConnected)home.replaceWith(node);
     else if(node.parentNode===host)node.remove();
     node.removeAttribute('slot');node.classList.remove('ong-native');
   }
   homes.clear();
 }
 function slot(node,name='native'){
   if(!node||!host.isConnected)return;
   if(!homes.has(node)){
     const home=document.createComment('ong-'+name);
     node.before(home);homes.set(node,home);node.classList.add('ong-native');node.slot=name;host.append(node);
   }
 }
 function activate(){
   if(retired||!usable||!view||!host.isConnected)return;
   if(embedded&&view.screen==='login')scope.OngScreens?.signIn?.();
   host.hidden=false;document.documentElement.dataset.ongUi=view.role;
   document.documentElement.removeAttribute('data-ong-boot');
   resize();
 }
 function reset(){
   if(retired)return;
   clearTab();
   view?.dispose?.();   putBack();serial++;view=null;
   if(drawer.open)drawer.close();drawer.replaceChildren();
   delete document.documentElement.dataset.ongUi;host.hidden=true;content.replaceChildren();el('#notice').textContent='';
   document.documentElement.removeAttribute('data-ong-boot');
 }
 function retire(){
   if(retired)return;
   retired=true;serial++;clearTab();clearTimeout(toastTimer);
   scope.dispatchEvent(new Event('ong-retire'));
   view?.dispose?.();view=null;putBack();
   host.hidden=true;host.remove();content.replaceChildren();
   for(const type of ['resize','scroll'])keyboardViewport?.removeEventListener(type,queueResize);
 }
 const styled=styles.then(()=>{usable=true;activate();if(!view)previewTab(openingTab)}).catch(()=>{failed=true;reset()});
 function onActive(fn){
   const id=serial;
   if(usable&&view&&!host.hidden)return fn();
   return styled.then(()=>{if(id===serial&&view&&!host.hidden)fn()});
 }
 // The keyboard may shrink the layout, pan the visual viewport, or do both.
 // Share one set of bounds between the app, its shadow roots and native dialogs.
 const pageRoot=document.documentElement;
 let viewportFrame=0,restHeight=innerHeight,restWidth=innerWidth;
 function typingField(){
   let field=document.activeElement;
   while(field?.shadowRoot?.activeElement)field=field.shadowRoot.activeElement;
   if(!field||field.disabled||field.readOnly)return null;
   return field.isContentEditable||field.matches('textarea,input:is(:not([type]),[type=text],[type=search],[type=tel],[type=number],[type=email],[type=url],[type=password])')?field:null;
 }
 function inputBounds(height,width,viewport,rest,editing){
   const zoom=!!viewport&&Math.abs(viewport.scale-1)>.02;
   const visible=zoom||!viewport?.height?height:Math.min(height,Math.round(viewport.height));
   const gap=Math.max(0,height-visible);
   const top=Math.min(gap,Math.max(0,Math.round(viewport?.offsetTop||0)));
   const keyboard=!zoom&&(gap>96||editing&&(rest-height>96||width<=800&&height<470));
   return {visible,top,bottom:gap-top,keyboard,zoom};
 }
 // Scroll the smallest container that clips the field, without moving focus
 // or disrupting a composition. Standalone forms scroll the document instead.
 function fieldShift(rect,start,bottom,resultSpace=0){
   if(bottom-start<rect.height)return 0;
   const padding=Math.min(resultSpace&&bottom-start<120?4:10,(bottom-start-rect.height)/2);
   const room=Math.min(resultSpace,bottom-start-rect.height-2*padding);
   return rect.top<start+padding?rect.top-start-padding:Math.max(0,rect.bottom+padding+room-bottom);
 }
 function revealField(field,top,end){
   for(let node=field;node;){
     node=node.assignedSlot||node.parentElement||node.getRootNode().host;
     if(!node||node===document.body)break;
     if(node.scrollHeight<=node.clientHeight+1||!/(auto|scroll)/.test(getComputedStyle(node).overflowY))continue;
     const box=node.getBoundingClientRect(),rect=field.getBoundingClientRect();
     const start=Math.max(top,box.top+node.clientTop),bottom=Math.min(end,box.bottom);
     const list=field.getAttribute('aria-controls');
     const suggest=list&&field.getRootNode().getElementById(list)?.classList.contains('od-parent-matches');
     const action=node.tagName==='DIALOG'&&field.form?.matches('#reserve-form,#connect-form')?
       field.form.querySelector('button[type=submit]'):null;
     const extra=action?Math.max(0,action.getBoundingClientRect().bottom-rect.bottom):0;
     const shift=fieldShift(rect,start,bottom,suggest?68:extra);
     if(Math.abs(shift)>1)node.scrollTop+=shift;
   }
   if(!pageRoot.hasAttribute('data-ong-ui')&&!field.closest('dialog')&&document.scrollingElement){
     // The standalone delivery form has a region row between search and results.
     const resultSpace=field.id==='parge-search'?146:0;
     const shift=fieldShift(field.getBoundingClientRect(),top,end,resultSpace);
     if(Math.abs(shift)>1)document.scrollingElement.scrollTop+=shift;
   }
 }
 function resize(){
   if(retired)return;
   const field=typingField(),viewport=keyboardViewport;
   // A postcode search has focus inside its own frame. The parent still
   // needs to size the dialog when the keyboard resizes the layout viewport.
   const editing=!!field||!!document.activeElement?.matches('dialog.tf-address-dialog[open] iframe');
   if(restWidth!==innerWidth||!editing){restWidth=innerWidth;restHeight=innerHeight}
   const bounds=inputBounds(innerHeight,innerWidth,viewport,restHeight,editing);
   const {visible,top,bottom,keyboard,zoom}=bounds;
   for(const [key,size] of [['height',visible],['top',top],['bottom',bottom]]){
     const name='--ong-'+key,value=size+'px';
     if(pageRoot.style.getPropertyValue(name)!==value)pageRoot.style.setProperty(name,value);
   }
   pageRoot.toggleAttribute('data-ong-keys',keyboard);
   pageRoot.toggleAttribute('data-ong-tight-keys',keyboard&&visible<245);
   host.toggleAttribute('data-keyboard',keyboard);
   host.toggleAttribute('data-short-keys',keyboard&&visible<405);
   for(const area of document.querySelectorAll('[data-ong-guide]'))area.toggleAttribute('data-keyboard',keyboard);
   if(field&&keyboard&&!zoom)revealField(field,top,top+visible);
 }
 function queueResize(){
   if(!viewportFrame)viewportFrame=requestAnimationFrame(()=>{viewportFrame=0;resize()});
 }
 function notify(message){
   if(!view)return;
   const error=el('.od-error'),target=error&&!drawer.open?error:el('#notice');
   clearTimeout(toastTimer);
   target.textContent=message||'';
   if(!error&&message)toastTimer=setTimeout(()=>target.textContent='',3400);
 }
 function sheet(title,body,close='닫기'){
   drawer.innerHTML='<header class="sheet-rail"><h2 id="sheet-title">'+e(title)+'</h2>'+icon('sheet:close','x',close)+'</header><div class="sheet-main">'+body+'</div>';
   if(!drawer.open)drawer.showModal();
   el('.sheet-main').scrollTop=0;
 }
 function closeSheet(){if(drawer.open)drawer.close()}
 drawer.addEventListener('close',()=>{if(!drawer.open){drawer.replaceChildren();view?.onDismiss?.()}});
 drawer.addEventListener('click',evt=>{if(evt.target===drawer&&evt.clientY<drawer.getBoundingClientRect().top)closeSheet()});
 // Cross-document links keep their independent permission checks. Only the
 // destination tab survives the handoff, never shop, token or transaction data.
 const tabKey='ong.tab.intent',routes={
   'vendor-access':['jobs','me','list','sales','chat'],
   'vendor-entries':['list','me'],'vendor-broadcast':['list'],'vendor-checkout':['sales','chat']
 };
 // Consume the hand-off before a fast response can render and remove boot.
 // A later reload must not inherit this navigation or suppress its own guide.
 const openingTab=embedded?'':takeTab();
 let intent=null,tabTimer,interacted=embedded||!!openingTab;
 const markInteraction=()=>{if(view?.role==='shop'&&view.zone)interacted=true};
 for(const type of ['pointerdown','keydown'])scope.addEventListener(type,markInteraction,{capture:true});
 function clearTab(){
   clearTimeout(tabTimer);intent=null;
   content.removeAttribute('data-going');
   const waiting=el('.frame-nav [data-waiting]');
   waiting?.removeAttribute('data-waiting');waiting?.removeAttribute('aria-busy');
 }
 function signalTab(cmd){
   const match=/^(?:dock|pick):(jobs|me|list|sales|chat)(?::|$)/.exec(cmd);
   if(!match||view?.role!=='shop'||(cmd.startsWith('dock:')&&view.zone===match[1]))return;
   clearTab();intent=match[1];
   content.dataset.going=intent;
   const waiting=el('.frame-nav [data-cmd="dock:'+intent+'"]');
   waiting?.setAttribute('data-waiting','');waiting?.setAttribute('aria-busy','true');
   tabTimer=setTimeout(clearTab,12000);
 }
 scope.addEventListener('pagehide',()=>{
   try{if(intent&&!embedded&&!retired)sessionStorage.setItem(tabKey,Date.now()+'|'+intent)}catch{}
   clearTab();
 });
 scope.addEventListener('pageshow',ev=>{if(ev.persisted)clearTab()});
 function takeTab(){
   let value;
   try{value=sessionStorage.getItem(tabKey);sessionStorage.removeItem(tabKey)}catch{return}
   const [stamp,zone]=String(value||'').split('|'),age=Date.now()-Number(stamp);
   if(routes[pageRoot.dataset?.ongRoute]?.includes(zone)&&age>=0&&age<6000)return zone;
 }
 function previewTab(zone){
   if(retired||!zone||!pageRoot.hasAttribute('data-ong-boot')||!host.isConnected)return;
   const title={jobs:'홈',list:'출품',sales:'판매내역',chat:'대화',me:'업체정보'}[zone];
   const head='<div class="ptop merchant-head frame-head deck-head od-opening"><span></span><i></i></div>';
   const loading='<div class="od-opening-status" role="status">'+title+' 불러오는 중…</div>';
   const menu=frameNav({zone},{shop:true}).replace('<nav ','<nav inert aria-hidden="true" ');
   content.innerHTML='<div class="workspace shop frame-sample">'+nav({},'shop',head+loading,'',false,menu)+'</div>';
   content.querySelector('.inside').removeAttribute('tabindex');
   host.hidden=false;resize();
 }
 // Keep the real pane, scroller, identity, and tab controls mounted. The old
 // approach detached even focused controls and decoded the same logo again
 // every time an unread count or a setup flag changed.
 function syncAttrs(node,next){
   for(const attr of [...node.attributes])if(!next.hasAttribute(attr.name))node.removeAttribute(attr.name);
   for(const attr of next.attributes)if(node.getAttribute(attr.name)!==attr.value)node.setAttribute(attr.name,attr.value);
 }
 function syncMenu(tabs,menu){
   syncAttrs(tabs,menu);
   [...tabs.children].forEach((button,i)=>{
     const next=menu.children[i];syncAttrs(button,next);
     if(!button.isEqualNode(next))button.replaceChildren(...next.childNodes);
   });
 }
 // Loading may finish while a list lives in a detached fragment. That event
 // never reaches the shadow root, and reconnecting a decoded image need not
 // fire it again. Do not wake up lazy images below the fold.
 function revealReadyImages(area){
   for(const img of area.querySelectorAll('img:not([data-loaded])')){
     if(img.complete&&img.naturalWidth>0)img.dataset.loaded='';
   }
 }
 function syncHead(head,header){
   const user=head.querySelector('.frame-user'),who=header.querySelector('.frame-user');
   if(user&&who){
     const a=user.querySelector('.logo img'),b=who.querySelector('.logo img');
     const samePhoto=a?.getAttribute('src')===b?.getAttribute('src')&&a?.getAttribute('data-alt')===b?.getAttribute('data-alt');
     if(!samePhoto||user.textContent!==who.textContent||user.dataset.cmd!==who.dataset.cmd)user.replaceWith(who);
     else syncAttrs(user,who);
     const tools=head.querySelector('.screen-tools'),nextTools=header.querySelector('.screen-tools');
     if(tools&&nextTools&&!tools.isEqualNode(nextTools))tools.replaceWith(nextTools);
   }else head.replaceChildren(...header.childNodes);
   syncAttrs(head,header);
 }
 // Only the selected, authenticated workspace can park a read-only view.
 // Native controls and dialogs stay owned by their controller. The outer
 // workspace, scroller and all five real buttons never leave the document.
 function park(){
   const inside=el('.inside'),tabs=el('.frame-nav'),head=inside?.firstElementChild;
   if(!view?.zone||view.role!=='shop'||!head?.matches('.frame-head')||!tabs||drawer.open)return null;
   clearTab();clearTimeout(toastTimer);serial++;
   const saved={view,top:inside.scrollTop,body:document.createDocumentFragment(),
     header:head.cloneNode(true),menu:tabs.cloneNode(true),footer:tabs.parentNode.querySelector(':scope > footer'),
     slots:[...homes]};
   homes.clear();
   for(const [node] of saved.slots)node.remove();
   while(head.nextSibling)saved.body.append(head.nextSibling);
   saved.footer?.remove();
   el('#notice').textContent='';view=null;
   return saved;
 }
 function restore(saved){
   const inside=el('.inside'),tabs=el('.frame-nav');
   clearTab();serial++;view=saved.view;
   const head=inside.firstElementChild;
   syncHead(head,saved.header);
   while(head.nextSibling)head.nextSibling.remove();
   inside.append(saved.body);
   revealReadyImages(inside);
   if(saved.footer)tabs.before(saved.footer);
   for(const [node,marker] of saved.slots){homes.set(node,marker);host.append(node)}
   syncMenu(tabs,saved.menu);
   content.removeAttribute('aria-busy');inside.scrollTop=saved.top;activate();
 }
 function updateFrame(html,role){
   const workspace=content.firstElementChild;
   if(!workspace?.matches('.workspace.frame-sample.'+role))return false;
   const template=document.createElement('template');
   template.innerHTML=html;
   const pane=workspace.firstElementChild,incoming=template.content.firstElementChild?.firstElementChild;
   const inside=pane?.firstElementChild,fresh=incoming?.firstElementChild;
   const head=inside?.firstElementChild,header=fresh?.firstElementChild;
   const tabs=pane?.lastElementChild,menu=incoming?.lastElementChild;
   if(!inside?.matches('.inside')||!fresh?.matches('.inside')||!head?.matches('.frame-head')||
      !header?.matches('.frame-head')||!tabs?.matches('.frame-nav')||!menu?.matches('.frame-nav'))return false;
   const buttons=[...tabs.children],nextButtons=[...menu.children];
   if(buttons.length!==nextButtons.length||buttons.some((b,i)=>b.dataset.cmd!==nextButtons[i].dataset.cmd))return false;
   syncHead(head,header);syncAttrs(inside,fresh);
   while(inside.lastChild&&inside.lastChild!==head)inside.lastChild.remove();
   header.remove();inside.append(...fresh.childNodes);
   const bottom=pane.querySelector(':scope > footer'),nextBottom=incoming.querySelector(':scope > footer');
   if(!nextBottom)bottom?.remove();
   else if(!bottom)pane.insertBefore(nextBottom,tabs);
   else if(!bottom.isEqualNode(nextBottom))bottom.replaceWith(nextBottom);
   syncMenu(tabs,menu);
   return true;
 }
 function render(next,html){
   if(failed||retired||scope.OngScreens?.redirecting)return false;
   clearTab();
   if(!host.isConnected)document.body.append(host);
   view?.dispose?.();
   if(!next.retainSlots)putBack();
   const top=next.persist&&view?.key===next.key?el('.inside')?.scrollTop||0:0;
   if(!next.keepSheet){closeSheet();drawer.replaceChildren()}
   view=next;serial++;
   el('#notice').textContent='';content.removeAttribute('aria-busy');
   if(!next.zone||!updateFrame(html,next.role))content.innerHTML=html;
   const inside=el('.inside');
   if(next.retained){
     inside.append(next.retained);
     revealReadyImages(next.retained);
   }
   inside.scrollTop=top;
   activate();return true;
 }
 function gate(o){
   const login=o.screen==='login',back=login?'':'<div class="guide-bar">'+(o.back?icon('gate:back','back','이전 화면'):'')+'<span>옹동2</span>'+
     (o.logout?btn('gate:logout','로그아웃','guide-later'):'')+'</div>';
   const intro='<div class="guide-intro">'+(o.introArt||(o.art?stageArt(o.art,'entrance'):''))+'<div><h1 id="door-title" tabindex="-1">'+e(o.title)+'</h1>'+
    (o.desc?'<p class="guide-sub">'+e(o.desc)+'</p>':'')+'</div></div>';
   return render(o,'<div class="workspace '+o.role+'"><section class="pane guide-pane door-view door-'+o.screen+'" aria-labelledby="door-title">'+back+
    '<div class="inside guide-scroll" tabindex="0"><div class="guide-content">'+intro+'<div class="guide-fields">'+(o.body||'')+'</div></div></div>'+
    '<p class="od-error" role="alert"></p>'+(o.bottom?'<footer>'+o.bottom+'</footer>':'')+'</section></div>');
 }
 function page(o){
   const shop=o.role==='shop',zone=o.zone||'jobs';
   const avatar=shop?logo(o):'<span class="frame-avatar">'+ic('person',22,1.9)+'</span>';
   const label=avatar+'<span class="frame-who"><strong>'+e(o.name||(shop?'업체':'낙찰자'))+'</strong></span>';
   const profile=o.switchShop?
     btn('dock:shop',label+ic('down',15),'frame-user','aria-label="'+e(o.name||'업체')+' 업체 선택" aria-haspopup="dialog"'):
     btn('dock:me',label,'frame-user','aria-label="'+e(o.name)+' '+(shop?'업체정보':'내 정보')+'"');
   const stamp=o.tools??(o.date?btn('dock:dates',ic('cal',18,1.9)+'<span>'+e(o.date)+'</span>'+ic('down',15),'date','aria-haspopup="dialog" aria-label="'+(shop?(o.date==='방송 변경'?'방송 변경':'방송 선택'):'내 낙찰과 방송 일정')+'"'):'');
   const head='<div class="ptop merchant-head frame-head deck-head">'+profile+'<div class="screen-tools">'+stamp+'</div></div>';
   const tabs=frameNav({frame:'five',zone},{shop,profile:o.profile,messages:o.messages||0,todo:o.todo||0});
   return render({...o,key:o.key||o.role+':'+zone},'<div class="workspace '+o.role+' frame-sample">'+nav({},o.role,head+o.body,o.bottom||'',false,tabs)+'</div>');
 }
 // Selection on the vendor desk can itself require a server round trip.
 // Coalesce only plain menu destinations. Never queue a save or payment.
 let routing;
 function deskTab(command){
   return pageRoot.dataset.ongRoute==='vendor-access'&&view?.role==='shop'&&view.zone&&
     /^dock:(?:jobs|list|sales|chat|me)$/.test(command)&&!drawer.open&&!document.querySelector('dialog[open]');
 }
 async function invoke(command,control,evt){
   if(command==='sheet:close'){closeSheet();return}
   if(!view||retired)return;
   if(content.getAttribute('aria-busy')==='true'){
     if(routing&&deskTab(command)){
       routing.next=command===routing.command?'':command;
       clearTab();signalTab(command);
     }
     return;
   }
   const id=serial;
   const task=routing=deskTab(command)?{command}:null;
   try{
     content.setAttribute('aria-busy','true');notify('');
      signalTab(command);
     await view.action(command,control,evt);
   }catch(err){
      if(id===serial&&!task?.next){clearTab();notify(err?.message||'다시 시도해 주세요.')}
    }finally{
      if(task&&task===routing){
        routing=null;
        if(task.next&&deskTab(task.next)&&!retired){
          clearTab();content.removeAttribute('aria-busy');
          const control=el('.frame-nav [data-cmd="'+task.next+'"]');
          if(control&&!control.disabled)return invoke(task.next,control);
        }
      }
      if(id===serial){
        content.removeAttribute('aria-busy');
        if(intent&&(drawer.open||document.querySelector('dialog[open]')||el('#notice')?.textContent||el('.od-error')?.textContent))clearTab();
      }
    }
 }
 root.addEventListener('click',evt=>{
    const b=evt.target.closest('[data-cmd]');if(b&&!b.disabled){evt.preventDefault();invoke(b.dataset.cmd,b,evt)}
 });
 root.addEventListener('input',evt=>{if(view?.input)view.input(evt.target,evt)});
 root.addEventListener('compositionend',evt=>{if(view?.input)view.input(evt.target,evt)});
 root.addEventListener('change',evt=>{if(view?.change)view.change(evt.target,evt)});
 root.addEventListener('load',evt=>{if(evt.target.tagName==='IMG')evt.target.dataset.loaded=''},true);
 root.addEventListener('error',evt=>{
   const img=evt.target;if(img.tagName!=='IMG')return;
   if(scope.OngSymbols.retryStill(img))return;
   if(img.dataset.alt){const next=img.dataset.alt;delete img.dataset.alt;img.src=next}else img.remove();
 },true);
 for(const type of ['resize','scroll'])keyboardViewport?.addEventListener(type,queueResize,{passive:true});
 if(embedded)scope.addEventListener('pagehide',event=>{
   if(event.persisted)return;
   for(const type of ['resize','scroll'])keyboardViewport?.removeEventListener(type,queueResize);
 });
 for(const type of ['pageshow','resize','focusin','focusout'])scope.addEventListener(type,queueResize);
 queueResize();
 const kakao='<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.5 2 10.8c0 2.8 1.9 5.3 4.8 6.7l-1.1 4 4.6-2.8 1.7.1c5.5 0 10-3.6 10-8S17.5 3 12 3Z"/></svg>';
 // Reuse the actual tab bar and motion assets inside native dialogs and deep links.
 function island(host,html,onCommand){
   const shadow=host.shadowRoot||host.attachShadow({mode:'open'});
   if(!shadow.firstChild){
     shadow.addEventListener('error',event=>scope.OngSymbols.retryStill(event.target),true);
     const shell=document.createElement('div');shell.className='ong-root soft-ui ong-body od-island';
     shadow.append(shell);
     if(root.adoptedStyleSheets?.length)shadow.adoptedStyleSheets=[...root.adoptedStyleSheets];
     else applyStyles(shadow).catch(()=>{ /* leave the text and actions available */ });
     let pending=false;
     shadow.addEventListener('click',async e=>{
       const button=e.target.closest('[data-cmd]');
       if(!button||!shadow.onCommand||button.disabled)return;
       e.preventDefault();
       if(pending)return;
       try{pending=true;await shadow.onCommand(button.dataset.cmd,button,e)}
       finally{pending=false}
     });
   }
   shadow.onCommand=onCommand;
   shadow.querySelector('.od-island').innerHTML=html;
   return shadow;
 }
 function dock(dialog,before){
   const slot=dialog.querySelector('[data-ong-dock]')||document.createElement('div');
   slot.dataset.ongDock='';
   const nav=el('.frame-nav');
   if(!nav||!dialog.classList.contains('entry-sheet')){slot.remove();return}
   if(!slot.parentNode)dialog.append(slot);
   island(slot,'<div class="frame-sample od-inline-nav">'+nav.outerHTML+'</div>',async cmd=>{
     if(!dialog.open)return;
     await before();
     if(!dialog.open&&cmd!=='dock:list')await invoke(cmd);
   });
 }
 scope.OngMobile={profileStatus,dock,island,onActive,slot,putBack,gate,page,reset,sheet,closeSheet,notify,el,invoke,clearTab,retire,park,restore,active:()=>!!view&&!host.hidden,state:()=>view,
  tabSuperseded:()=>!!routing?.next,canAutoGuide:()=>!retired&&!interacted&&!intent&&!drawer.open,
  base,scheduleLink,openSchedule,promoLink,openPromo,applyStyles,deliveryMark,version,frameNav,e,map,btn,cta,ic,spot,icon,cell,small,chip,pair,empty,won,price,logo,pic,photo,thumbWithNumber,compactSale,stageArt,frameLead,field,chevron,row,day,dot,norm,tel,tabs,toggler,paymentSymbol,abbreviated,roundDate,roundName,entryRound,entryRow,kakao,local};
})(window);
