'use strict';
(function(){
 const u=window.OngMobile;if(!u)return;
 const {btn,ic,e,map,frameLead,day,cta,chevron,el,row,small,cell,chip,dot,pic,field,empty,norm}=u;
 const $=s=>document.getElementById(s);
 const entryLimit=10;
 const numberTag=number=>'<span class="listing-ticket" aria-label="방송 번호 '+e(number)+'">'+e(number)+'</span>';
 function roundIntro(r,scene=''){
   const label=u.roundName(r.name,u.roundDate(r))||'출품';
   const national=/전국\s*크레\s*자랑/.test(label);
   const subject=national?label.replace(/전국\s*크레\s*자랑/g,'').replace(/시즌\s*\d+/g,'').replace(/^[\s·:/-]+|[\s·:/-]+$/g,'').trim():'';
   const season=national&&label.match(/시즌\s*\d+/)?.[0];
   if(scene)return frameLead(e(subject||label),scene,subject?'전국크레자랑'+(season?' '+e(season):''):'','','round-intro');
   return '<div class="round-intro"><h2>'+e(subject||label)+'</h2>'+
     (subject?small('전국크레자랑'+(season?' '+e(season):'')):'')+'</div>';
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
 function profilePrompt(profile){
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
   const info='<section id="profile-hint" class="surface personal-file"'+(profileDue?'':' hidden')+'>'+
    btn('setup','<span class="setup-body">'+profilePrompt(profile)+'</span>'+dot()+chevron,'row od-row next-step')+'</section>'+
    focusEntry(items,event,booked);
   const surface='<section class="section surface merchandise"><div class="sec"><h3>'+title+' <span>'+items.length+'마리</span></h3></div>'+
     find+'<div id="listing-results">'+results()+'</div>'+next+'</section>';
   const body=viewing?'<div class="wrap listings '+(items.length>=8?'many':'few')+'">'+roundIntro(event,'camera')+
     (event.date&&window.EntryPreviewStore?.live?roundActions():'')+(o.agenda?u.scheduleLink():'')+info+
     (o.before||'')+surface+'<div id="promotion-hint">'+brandPrompt(profile,profileDue)+'</div>'+controls+'</div>':
     '<div class="wrap '+(edit?'edit-area':'personal-file')+'">'+(!edit?frameLead('업체정보','profile'):'')+'<slot name="native"></slot></div>';
   const handle=async(cmd,control)=>{
     if(cmd==='calendar'&&viewing)return u.openSchedule(o.agenda,event.date,o.today);
     if(cmd==='store-pickup'&&viewing)return control.togglePickup?.();
     if(cmd==='store-address'&&viewing)return el('[data-cmd="store-pickup"]')?.openPickup?.();
     if(cmd==='promo'&&viewing){
       const store=window.EntryPreviewStore;
       return u.openPromo([{date:event.date,event:event.id,name:event.name,
         auth:()=>store.code?{code:store.code}:{token:store.token}}]);
     }
     if(cmd==='setup')return o.setup?o.setup():action('dock:me',control);
     if(cmd==='more'){limit+=entryLimit;update();return}
     if(cmd==='clear'){
       const box=el('[data-search="listings"]');box.value='';box.focus();input(box);return;
     }
     if(viewing)savedTop=el('.inside')?.scrollTop||0;
     return action(cmd,control);
   };
   const screenKey=key+':'+zone+':'+(edit?'edit':'read');
   if(!u.page({role,zone,name,logo,messages:o.messages,todo:profileDue?1:0,profile:profileDue,date:viewing?(day(event.date)||'방송'):'',
    body,action:handle,input,key:screenKey,persist:viewing}))return;
   if(viewing){pickupSession(event);if(savedTop&&el('.inside').scrollTop===0)el('.inside').scrollTop=savedTop}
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
   const code=label=>label?.replace(/\s*\d{4}[.-]\d{2}[.-]\d{2}.*$/,'').trim();
   const title=/^rtb(?:-|$)/i.test(event.id)?'RTB':code(event.name||event.title)||'출품';
   const controls=[$('open-import')&&row('import','link','피들에서 가져오기'),$('manage-parents')&&row('parents','photo','부모·혈통 관리'),
     !panel&&state.entryRules?.panelAssigned===true&&$('add-panel-entry')&&row('panel','plus','패널 개체 등록')].filter(Boolean).join('');
   const jump=url=>leave(()=>location.assign(url),zone==='me');
   async function action(cmd){
     const [type,k]=cmd.split(':');
     if(type==='dock'){
       if(k==='dates'){
         const other=events.map((r,i)=>row('broadcast:'+i,'cal',u.roundName(r.name||r.title,r.date)||'방송',day(r.date),r.id===event.id?ic('tick',20):chevron)).join('');
         return u.sheet('출품할 방송',other+row('work','store','내 방송 전체'));
       }
       if(k==='list'){if(edit)return $('entry-back')?.click();if(zone!=='list')jump(pageUrl('entries'));return}
       if(k==='jobs')return jump('/vendor-access.html');
       if(k==='me'){if(zone!=='me')jump(pageUrl('profile'));return}
       if(k==='sales'||k==='chat')return jump(pageUrl('settlement')+(k==='chat'?'#chat':''));
     }
     if(type==='work')return jump('/vendor-access.html');
     if(type==='broadcast'){u.closeSheet();if(events[k]&&events[k].id!==event.id)jump(pageUrl('entries',events[k].id));return}
     if(type==='lot'){
       const entry=items[k];if(!entry)return;
       return o.open(entry);
     }
     const trigger={parents:'manage-parents',add:'add-entry',panel:'add-panel-entry',import:'open-import'}[cmd];
     if(trigger)$(trigger)?.click();
   }
   if(zone==='me'&&!edit&&profile&&window.OngProfile?.index({p:profile,saveInstagram:o.saveInstagram,saveBusiness:o.saveBusiness,id:event.id,node:$('content'),name,action,back:()=>leave(o.resetProfile,true)}))return;
   const list=items.map(entry=>{
     const x=o.display(entry),code=entry.lot||entry.code||'';
     const image=x.photoIds?.length?o.photoUrl(x.photoIds[0]):'';
     return {code,morph:x.morph||x.name,sex:o.sex[x.sex],weight:x.weight,hatch:x.hatchDate,image,
       panel:entry.auctionKind==='event',status:entry.status,locked:!!entry.changeLocked,note:x.note,
       extra:[x.sireId,x.damId,x.siblingId,x.hatchlingId].map(id=>state.parents?.find(p=>p.id===id)?.name).filter(Boolean).join(' ')};
   });
   show({agenda:agenda.length?agenda:null,event:{...event,name:title},items:list,panel,name,logo,zone,edit,profile,profileDue,ready,scope:name,setup:o.setup,
     controls:controls?'<section class="surface">'+controls+'</section>':'',add:!!$('add-entry'),action,node:$('content')});
 }
 // Profile responses may arrive between pointerdown and click. Keep focus,
 // search results, scroll and the original button targets intact.
 function updateProfile(profile,required){
   const hint=el('#profile-hint');if(!hint)return;
   const inner=hint.querySelector('.setup-body');
   if(required&&inner)inner.innerHTML=profilePrompt(profile);
   hint.hidden=!required;
   const promotion=el('#promotion-hint');
   if(promotion)promotion.innerHTML=brandPrompt(profile,required);
   u.profileStatus(required);
   const logo=el('.frame-user .logo');
   if(logo&&profile?.logoUrl&&!logo.querySelector('img'))logo.outerHTML=u.logo({name:profile.name,logo:profile.logoUrl});
 }
 window.OngEntries={show,regular,updateProfile};
})();
