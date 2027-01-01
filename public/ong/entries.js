'use strict';
(function(){
 const u=window.OngMobile;if(!u)return;
 const {btn,ic,e,map,frameLead,day,cta,chevron,el,row,small,cell,chip,dot,pic,field,empty,norm}=u;
 const $=s=>document.getElementById(s);
 const entryLimit=10;
 const numberTag=number=>'<span class="listing-ticket" aria-label="방송 번호 '+e(number)+'">'+e(number)+'</span>';
 function roundIntro(r,scene=''){
   const {when,name}=u.entryRound(r);
   if(scene)return frameLead(e(name),scene,e(when),'','round-intro');
   return '<div class="od-entry-destination"><span class="od-round-day">'+e(when)+'</span> <strong>'+e(name)+'</strong></div>';
 }
 // Only signed-in accounts can change between memberships. A shared entry
 // link stays scoped to its original store, even in a signed-in webview.
 function roundPicker({event,scope,action,hasHistory}){
   const store=window.EntryPreviewStore,model=window.CreoVendorWork;
   if(!store?.live||store.code||!store.token?.startsWith('va1.')||!model)return null;
   const portal=new URLSearchParams(location.search).get('portal');
   const matches=r=>r.kind==='national'?event.id==='national-cre'&&r.companyId===(portal||scope):
     r.channelId===event.id&&r.vendorId===scope;
   const current=r=>matches(r)&&r.date===event.date;
   const base='/api/platform/vendor-access/';
   const opts={cache:'no-store',credentials:'same-origin'};
   let marker,choices=[],csrf='',pending=false;
   function active(node){return node===marker&&node.isConnected&&el('#drawer')?.open}
   function render(html){
     u.sheet('출품할 방송','<div id="od-round-list">'+html+'</div>');
     marker=el('#od-round-list');
   }
   const failed=()=>render('<p role="status">방송을 불러오지 못했어요.</p>'+row('dock:dates','refresh','다시 시도')+
     row('local-dates','cal','현재 방송의 다른 날짜 보기'));
   async function load(){
     const node=marker;
     try{
       const response=await fetch(base+'session?home=1',{...opts,signal:AbortSignal.timeout(10000)});
       if(!response.ok)throw Error();
       const data=await response.json();
       if(!active(node))return;
       if(!data.authenticated||data.phoneVerificationRequired||!data.csrfToken||!data.work?.rows?.some(matches)){
         render(u.empty('연결된 업체를 확인해 주세요.')+row('work','store','내 업체 보기'));return;
       }
       const rows=model.workRows(data.work);
       const multiple=new Set(rows.map(r=>r.vendorName)).size>1;
       csrf=data.csrfToken;
       choices=model.upcoming(rows);
       render((map(choices,(r,i)=>u.entryRow('choose-round:'+i,r,
         [multiple?r.vendorName:'',r.panelOnly?'패널 출품':''].filter(Boolean).join('　'),current(r)))||
         u.empty('지금 출품할 방송이 없어요.'))+
         (hasHistory?row('past-dates','list','지난 출품 보기'):'')+
         (rows.some(r=>r.unavailable)?row('dock:dates','refresh','누락된 방송 다시 불러오기'):''));
     }catch{if(active(node))failed()}
   }
   return function choose(cmd,control){
     if(cmd==='dock:dates'){
       pending=false;csrf='';choices=[];
       render('<p role="status">방송을 불러오고 있어요.</p>');
       void load();return;
     }
     if(cmd==='local-dates')return action('dock:dates',control);
     const node=marker,r=choices[Number(cmd.split(':')[1])];
     if(!r||pending||!csrf||!node||!active(node)||!node.contains(control))return;
     if(current(r))return u.closeSheet();
     pending=true;node.setAttribute('aria-busy','true');
     const national=r.kind==='national',body=national?{id:r.companyId}:{channelId:r.channelId,vendorId:r.vendorId};
     void (async()=>{
       try{
         const response=await fetch(base+'select',{...opts,method:'POST',headers:{'Content-Type':'application/json','x-vendor-csrf':csrf},
           body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
         const result=await response.json();
         if(!active(node))return;
         if(!response.ok||!result.token||(national?result.companyId!==r.companyId:
            result.channelId!==r.channelId||result.vendorId!==r.vendorId))throw Error();
         const url=model.destination(r,result.token,national?'booking':'entries',{date:r.date});
         u.closeSheet();
         if(!window.OngScreens?.visit(url))location.assign(url);
       }catch{if(active(node))failed()}
     })();
   };
 }
 function formatWeight(x){return x==null||x===''?'':String(x).replace(/\s*g$/i,'')+'g'}
 function listing(item,index){
   const art='<span class="photo hero"><span aria-hidden="true">'+ic('photo',20)+'</span>'+pic(item.image,'')+'</span>';
   const facts=[item.sex,formatWeight(item.weight)].filter(Boolean);
   const info=item.morph||item.note?.split('\n')[0];
   const subject=info||facts.join('  ')||item.code||'개체 정보 입력';
   const marker=item.code?numberTag(item.code):'';
   const second=info?facts.map(e):[];
   if(item.hatch)second.push('<span class="entry-hatch">'+e(item.hatch.replaceAll('-','.'))+'</span>');
   if(item.panel)second.push('패널');
   const visual='<span class="soft-photo">'+art+marker+'</span>';
   const text='<span class="cell"><span class="entry-summary">'+e(subject)+'</span>'+small(second.join('&ensp;'))+'</span>';
   const stage=item.status==='changes_requested'?chip('수정 요청','warm'):item.status==='draft'?chip('임시저장','warm'):'';
   return '<div class="listing-line">'+btn('lot:'+index,visual+text+stage+chevron,'row preview edit-item','aria-label="'+
     e([item.code,subject,...facts,item.hatch,'개체 정보'].filter(Boolean).join(' '))+'"')+'</div>';
 }
 // Keep a single actionable prompt above the list. The real form validates
 // permissions, field values and whether this broadcast is still editable.
 function profilePrompt(profile,filing,payKey){
   const guide=globalThis.OngGuide;
   if(filing?.retry)return u.stageArt('inspect','entry-setup')+cell('양도인 정보 다시 확인','연결이 끊겼어요');
   const permit=filing?.businessComplete===false;
   const paused=permit?filing.step:guide?.paused?.(payKey);
   if(paused){
     const cue=guide.cue(paused);
     return u.stageArt(cue.art,'entry-setup')+cell(permit?'양도인 정보 이어서 입력':'업체정보 이어서 입력',cue.title);
   }
   if(permit)return u.stageArt(filing.permitStatus?'identity':'shop','entry-setup')+
     cell('양도인 정보 등록',filing.permitStatus?'변경된 정보 확인':'영업허가 여부부터 확인해요');
   const phone=!!String(profile?.phone||'').trim();
   const bank=!!(profile?.bankName&&profile?.bankAccount&&profile?.bankHolder);
   return u.stageArt(phone?'bank':'identity','entry-setup')+
     cell(phone?'입금 계좌 등록':bank?'업체 연락처 등록':'연락처와 입금 계좌 등록');
 }
 function brandPrompt(profile,required){
   if(!profile||required||!window.EntryPreviewStore?.live||new URLSearchParams(location.search).has('portal'))return '';
   return window.OngProfile?.promotionHint(window.OngInstagram?.promotionMissing(profile),'setup')||'';
 }
 function focusEntry(items,event,booked){
   if(booked||event.ended||event.entriesOpen===false)return '';
   const index=items.findIndex(item=>item.status==='changes_requested'&&!item.locked);
   if(index<0)return '';
   const item=items[index];
   return '<section class="surface personal-file" id="entry-correction">'+
     btn('lot:'+index,'<span class="next-illust">'+u.stageArt('inspect','edit-item')+'</span>'+
      cell('수정 요청 확인',e(item.code||item.note?.split('\n')[0]||'출품 개체'))+dot('수정 요청')+chevron,'row od-row next-step')+'</section>';
 }
 let term='',limit=entryLimit,lastKey='',savedTop=0;
 function roundActions(){
   return '<div class="od-round-actions">'+u.promoLink()+
     btn('store-pickup',u.spot('store')+'<span>직수령</span><i class="store-track" aria-hidden="true"></i>',
       'od-pick-link','role="switch" aria-checked="false" aria-busy="true" aria-label="매장 직수령"')+
     btn('store-address',u.spot('pin')+'<span>직수령 주소</span>'+chevron,'od-store-address','hidden aria-haspopup="dialog"')+'</div>';
 }
 function pickupSession(event){
   const control=el('[data-cmd="store-pickup"]');
   if(!control)return;
   const store=window.EntryPreviewStore,auth=store.code?{code:store.code}:{token:store.token};
   const edit=el('[data-cmd="store-address"]');
   let sequence=0,last;
   async function request(action,options={}){
     const key=++sequence;
     const res=await fetch('/api/platform/vendor-checkout/store-pickup',{
       method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},
       body:JSON.stringify({...auth,event:event.id,date:event.date,action,...options}),signal:AbortSignal.timeout(15000)
     });
     const data=await res.json();
     if(!res.ok||data.date!==event.date)throw Object.assign(Error(data.error||'방송일을 다시 확인해 주세요.'),{status:res.status});
     if(control.isConnected&&key===sequence){
       last=data;
       control.removeAttribute('aria-busy');control.removeAttribute('data-failed');
       control.setAttribute('aria-checked',String(data.enabled));
       edit.hidden=!data.enabled;
     }
     return data;
   }
   const refresh=()=>request('status').catch(()=>{
     if(!last){control.removeAttribute('aria-busy');control.dataset.failed='';}
   });
   control.togglePickup=async()=>{
     if(!last||!last.enabled||last.locked||last.reason)return control.openPickup();
     control.setAttribute('aria-busy','true');
     try{
       await request('save',{enabled:false,revision:last.revision});
       if(control.isConnected)u.notify('이번 회차 직수령을 껐어요.');
     }catch(err){
       await refresh();
       if(control.isConnected)u.notify(/[가-힣]/.test(err.message)?err.message:'설정을 다시 확인해 주세요.');
     }finally{control.removeAttribute('aria-busy')}
   };
   control.openPickup=async()=>{
     u.sheet('매장 직수령','<div class="od-store"><p role="status">설정을 불러오고 있어요</p></div>');
     const host=el('.od-store');
     try{
       await import(u.base+'pickup.js?v='+u.version);
       if(host.isConnected)window.OngPickup.open(host,request);
     }catch{if(host.isConnected)host.textContent='설정을 열지 못했어요. 다시 열어 주세요.'}
   };
   refresh();
 }
 function show(o){
   const {role='shop',name,logo,event,items,zone='list',profile,profileDue,ready=false,edit,add,panel,action,scope}=o;
   const key=String(scope||'')+'@'+event.id+'@'+event.date;
   if(key!==lastKey){term='';limit=entryLimit;savedTop=0;lastKey=key}
   const viewing=zone==='list'&&!edit,booked=o.booked;
   const title=booked?'방송 개체':panel?'패널 개체':'출품 개체';
   const next=add?btn('add',ic('plus',18,2.2)+(panel?(items.length?'패널 개체 추가':'패널 개체 등록'):'개체 추가'),'new-entry'+(items.length?'':' cta')):'';
   const find=items.length>=8?'<div class="listing-find">'+field('listings','번호, 모프, 부모 이름 검색',term)+
      btn('clear',ic('x',18),'clear-listings','aria-label="검색어 지우기"'+(term?'':' hidden'))+'</div>':'';
   if(!find)term='';
   function results(){
     const rows=items.map((item,i)=>[item,i]).filter(([item])=>!term||norm([item.code,item.morph,item.note,item.sex,item.weight,item.extra].join(' ')).includes(norm(term)));
     const rest=rows.length-limit;
     return (map(rows.slice(0,limit),([r,i])=>listing(r,i))||(!term&&add?'':empty(term?'검색 결과가 없어요':event.ended?'출품이 마감됐어요':'출품한 개체가 없어요')))+
       (rest>0?btn('more','더 보기'+ic('down',16),'quietlink deck-status','aria-label="더 보기, 남은 '+rest+'마리"'):'');
   }
   function update(){
     if(!el('#listing-results'))return;
     el('#listing-results').innerHTML=results();
     const clear=el('[data-cmd="clear"]');if(clear)clear.hidden=!term;
   }
   function input(node){if(node.dataset.search==='listings'){term=node.value;limit=entryLimit;update()}}
   const controls=o.controls||'';
   const transfer=window.CreoVendorTransferProfile;
   let failed=false,filing,watchKey,unwatch,currentProfile=profile,needsProfile=profileDue;
   const info='<section id="profile-hint" class="surface personal-file" hidden>'+
     btn('setup','<span class="setup-body"></span>'+dot()+chevron,'row od-row next-step','aria-haspopup="dialog"')+'</section>'+
     focusEntry(items,event,booked);
   function hintFailure(){
     const hint=el('#profile-hint');if(!hint||!viewing)return;
     failed=true;
     hint.dataset.task='retry';
     hint.querySelector('.setup-body').innerHTML=u.stageArt('inspect','entry-setup')+cell('업체정보 다시 확인','정보를 불러오지 못했어요');
     hint.hidden=false;
     const promotion=el('#promotion-hint');if(promotion)promotion.innerHTML='';
   }
   function updateHint(next=currentProfile,required=needsProfile){
     const hint=el('#profile-hint');if(!hint||!viewing)return;
     failed=false;currentProfile=next;needsProfile=required;
     const key=o.filingKey?.(next);
     filing=key?transfer?.progress?.(key):null;
     if(key!==watchKey){
       unwatch?.();watchKey=key;
       unwatch=key?transfer?.watch?.(key,()=>updateHint()):null;
     }
     const missing=filing?.businessComplete===false||filing?.retry;
     const checking=key&&!filing;
     const due=!!(missing||required&&!checking);
     if(due){
       const step=filing?.step||window.OngGuide?.paused?.(o.payKey?.(next));
       hint.dataset.task=missing?'filing':'payment';
       hint.dataset.step=step||'';
       hint.querySelector('.setup-body').innerHTML=profilePrompt(next,filing,o.payKey?.(next));
     }
     hint.hidden=!due;
     const promotion=el('#promotion-hint');
     if(promotion)promotion.innerHTML=brandPrompt(next,due||checking);
     u.profileStatus(due);
     const image=el('.frame-user .logo');
     if(image&&next?.logoUrl&&!image.querySelector('img'))image.outerHTML=u.logo({name:next.name,logo:next.logoUrl});
   }
   const surface='<section class="section surface merchandise"><div class="sec"><h3>'+title+' <span>'+items.length+'마리</span></h3></div>'+
     find+'<div id="listing-results">'+results()+'</div>'+next+'</section>';
   const body=o.idle?'<div class="wrap listings">'+frameLead('출품할 방송','calendar')+info+o.idle+'</div>':viewing?'<div class="wrap listings '+(items.length>=8?'many':'few')+'">'+roundIntro(event,'camera')+
     (event.date&&window.EntryPreviewStore?.live?roundActions():'')+(o.agenda?u.scheduleLink():'')+info+
     (o.before||'')+surface+'<div id="promotion-hint"></div>'+controls+'</div>':
     '<div class="wrap '+(edit?'edit-area':'personal-file')+'">'+(edit?roundIntro(event):frameLead('업체정보','profile'))+'<slot name="native"></slot></div>';
   const choose=viewing&&!o.idle&&roundPicker(o);
   const handle=async(cmd,control)=>{
     if(choose&&(cmd==='dock:dates'||cmd==='local-dates'||cmd.startsWith('choose-round:')))return choose(cmd,control);
     if(cmd==='calendar'&&viewing)return u.openSchedule(o.agenda,event.date,o.today);
     if(cmd==='store-pickup'&&viewing)return control.togglePickup?.();
     if(cmd==='store-address'&&viewing)return el('[data-cmd="store-pickup"]')?.openPickup?.();
     if(cmd==='promo'&&viewing){
       const store=window.EntryPreviewStore;
       return u.openPromo([{date:event.date,event:event.id,name:event.name,
         auth:()=>store.code?{code:store.code}:{token:store.token}}]);
     }
     if(cmd==='setup'&&viewing){
       if((failed||filing?.retry||filing?.businessComplete===false)&&o.resumeFiling)return o.resumeFiling();
       return o.setup?o.setup():action('dock:me',control);
     }
     if(cmd==='more'){limit+=entryLimit;update();return}
     if(cmd==='clear'){
       const box=el('[data-search="listings"]');box.value='';box.focus();input(box);return;
     }
     if(viewing)savedTop=el('.inside')?.scrollTop||0;
     return action(cmd,control);
   };
   const screenKey=key+':'+zone+':'+(edit?'edit':'read');
   if(!u.page({role,zone,name,logo,messages:o.messages,todo:profileDue?1:0,profile:profileDue,date:viewing&&!o.idle?'방송 변경':'',
    body,action:handle,updateHint,hintFailure,guideExpired:()=>{if(!failed)updateHint()},dispose:()=>unwatch?.(),input,key:screenKey,persist:viewing}))return;
   if(viewing){updateHint();pickupSession(event);if(savedTop&&el('.inside').scrollTop===0)el('.inside').scrollTop=savedTop}
   else if(o.node)u.slot(o.node);
 }
 function regular(o){
   const {current,state,leave,items,profile,panel,pageUrl,zone,edit,ready,profileDue}=o;
   const event=current||{},allEvents=state.events||[];
   const events=allEvents.filter(r=>!r.opensOn&&(r.entriesOpen||r.id===event.id||
     state.entries?.some(x=>x.channelId===r.id&&x.status!=='deleted'))).slice().sort((a,b)=>
       Number(!a.entriesOpen)-Number(!b.entriesOpen)||String(a.date||'').localeCompare(b.date||''));
   const agenda=allEvents.filter(r=>!r.ended&&(r.entriesOpen||r.opensOn)&&['draft','active'].includes(r.status)&&
      /^\d{4}-\d\d-\d\d$/.test(r.date||r.endsOn)).map(r=>({...r,date:r.date||r.endsOn}));
   const name=profile?.name||state.vendor?.name,logo=profile?.logoUrl||state.vendor?.logoUrl;
   const title=u.entryRound(event).name;
   const controls=[$('open-import')&&row('import','link','피들에서 가져오기'),$('manage-parents')&&row('parents','photo','부모·혈통 관리'),
     !panel&&state.entryRules?.panelAssigned===true&&$('add-panel-entry')&&row('panel','plus','패널 개체 등록')].filter(Boolean).join('');
   const jump=url=>leave(()=>{if(!window.OngScreens?.visit(url))location.assign(url)},zone==='me');
   async function action(cmd){
     const [type,k]=cmd.split(':');
     if(type==='dock'){
       if(k==='dates'){
         const other=events.map((r,i)=>u.entryRow('broadcast:'+i,r,r.ended?'종료':'',r.id===event.id)).join('');
         return u.sheet('출품할 방송',other+row('work','store','내 방송 전체'));
       }
       if(k==='list'){if(edit)return $('entry-back')?.click();if(zone!=='list'&&!o.continueTab?.('entries'))jump(pageUrl('entries'));return}
       if(k==='jobs')return jump('/vendor-access.html');
       if(k==='me'){if(zone!=='me'&&!o.continueTab?.('profile'))jump(pageUrl('profile'));return}
       if(k==='sales'||k==='chat')return jump(pageUrl('settlement')+(k==='chat'?'#chat':''));
     }
     if(type==='past-dates')return u.sheet('지난 출품',events.map((r,i)=>!r.entriesOpen?
       u.entryRow('broadcast:'+i,r,'',r.id===event.id):'').join(''));
     if(type==='work')return jump('/vendor-access.html');
     if(type==='broadcast'){u.closeSheet();if(events[k]&&events[k].id!==event.id)jump(pageUrl('entries',events[k].id));return}
     if(type==='lot'){
       const entry=items[k];if(!entry)return;
       return o.open(entry);
     }
     const trigger={parents:'manage-parents',add:'add-entry',panel:'add-panel-entry',import:'open-import'}[cmd];
     if(trigger)$(trigger)?.click();
   }
   if(zone==='me'&&!edit&&profile&&window.OngProfile?.index({p:profile,continueTab:o.continueTab,payKey:o.payKey?.(profile),saveInstagram:o.saveInstagram,saveBusiness:o.saveBusiness,id:event.id,node:$('content'),name,action,back:()=>leave(o.resetProfile,true)}))return;
   const list=items.map(entry=>{
     const x=o.display(entry),code=entry.lot||entry.code||'';
     const image=x.photoIds?.length?o.photoUrl(x.photoIds[0]):'';
     return {code,morph:x.morph||x.name,sex:o.sex[x.sex],weight:x.weight,hatch:x.hatchDate,image,
       panel:entry.auctionKind==='event',status:entry.status,locked:!!entry.changeLocked,note:x.note,
       extra:[x.sireId,x.damId,x.siblingId,x.hatchlingId].map(id=>state.parents?.find(p=>p.id===id)?.name).filter(Boolean).join(' ')};
   });
   show({agenda:agenda.length?agenda:null,event:{...event,name:title},items:list,panel,name,logo,zone,edit,profile,profileDue,ready,scope:state.vendor?.id||name,setup:o.setup,
     filingKey:o.filingKey,resumeFiling:o.resumeFiling,payKey:o.payKey,hasHistory:events.some(r=>!r.entriesOpen),
     controls:controls?'<section class="surface">'+controls+'</section>':'',add:!!$('add-entry'),action,node:$('content')});
 }
 // Profile responses may arrive between pointerdown and click. Keep focus,
 // search results, scroll and the original button targets intact.
 function updateProfile(profile,required){
   u.state()?.updateHint?.(profile,required);
 }
 window.OngEntries={show,regular,updateProfile};
})();
