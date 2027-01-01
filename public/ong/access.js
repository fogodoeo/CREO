'use strict';
(function(){
 const u=window.OngMobile;if(!u)return;
 const {gate,page,e,btn,icon,small,map,logo,cell,row,frameLead,day,ic,cta,chevron,el,notify,sheet,kakao}=u;
 const $=id=>document.getElementById(id);
 const native=id=>$(id)?.click();
 const ctrl=(cmd,text)=>btn(cmd,text,'guide-later');
 const popup=()=>document.querySelector('dialog[open]');
 // Decorative mock pages only. No work, sales, logos or account requests before login.
 function welcomeArt(){
   const preview=(title,...rows)=>'<div class="od-peek"><b>'+title+'</b><div class="od-mini">'+
     rows.map(([image,label])=>'<div>'+u.spot(image)+'<span>'+label+'</span>'+u.ic('right',12)+'</div>').join('')+'</div></div>';
   const pages=preview('홈',['store','오늘 할 일'],['cal','방송 일정'])+
     preview('출품',['photo','개체 등록'],['folder','부모 사진'])+
     preview('판매내역',['wallet','입금 확인'],['box','수령 방법']);
   const track='<div class="od-ribbon" aria-hidden="true"><div>'+pages+pages+'</div></div>';
   const control=window.OngSymbols.reducedData()?'':btn('gate:motion','<span></span>','od-freeze','aria-label="배경 움직임 멈추기" aria-pressed="false"');
   return '<div class="od-showcase" data-paused="'+window.OngSymbols.reducedData()+'">'+track+u.stageArt('ong','entrance')+control+'</div>';
 }
 function forms(o){
   const {screen,state,opening,knownName,eventHint,openWork,openAuctions,run,request,choose,joinAuctions}=o;
   const common={role:'shop',screen,back:!$('back').hidden,logout:!$('account').hidden};
   let term='',timer,seq=0,results=[];
   const remember=()=>{const keep=el('#keep');if(keep&&$('remember'))$('remember').checked=keep.checked};
   function query(input,event){
     if(input.id!=='door-lookup')return;
     clearTimeout(timer);const index=++seq,box=el('#door-options');
     results=[];box.innerHTML='';box.hidden=true;
     if(event.isComposing)return;
     term=input.value.trim();if(!term)return;
     const current=()=>index===seq&&input.isConnected&&input.value.trim()===term;
     timer=setTimeout(async()=>{
       try{
         const data=await request('search?include=names&q='+encodeURIComponent(term));
         if(!current())return;
         results=data.companies;box.hidden=false;
         box.innerHTML=map(results,(v,i)=>btn('result:'+i,logo(v)+cell(e(v.name),e(v.slot?eventHint(v.slot):v.region||'등록된 업체'))+chevron,'row'))||
           '<p class="muted" role="status">검색 결과가 없어요.</p>';
       }catch{if(current())notify('업체를 다시 검색해 주세요.')}
     },165);
   }
   async function action(cmd){
     const [type,id]=cmd.split(':');
     if(type==='result'&&results[id])return run(()=>choose(results[id]));
     if(type==='auction'){u.closeSheet();return run(()=>o.selectAuction(joinAuctions[id].id))}
     if(cmd==='gate:motion'){
       const area=el('.od-showcase'),control=el('.od-freeze'),pause=area.dataset.paused!=='true';
       area.dataset.paused=String(pause);
       control.setAttribute('aria-pressed',String(pause));
       control.setAttribute('aria-label',pause?'배경 움직임 재생':'배경 움직임 멈추기');
       window.OngSymbols.play(area,!pause);
       return;
     }
     if(cmd==='gate:back')return native('back');
     if(cmd==='gate:logout')return native('account');
     if(cmd==='gate:login'){remember();return $('kakao-form').requestSubmit()}
     if(cmd==='gate:phone'){remember();return native('phone-login')}
     if(cmd==='gate:connect')return $('open-request').requestSubmit();
     if(cmd==='gate:find')return run(openAuctions);
     if(cmd==='gate:work')return run(openWork);
     if(cmd==='gate:programs'){
       if(joinAuctions.length===1)return run(()=>o.selectAuction(joinAuctions[0].id));
       return sheet('참여 방송',map(joinAuctions,(a,i)=>row('auction:'+i,'cal',u.roundName(a.name,a.date)||'방송',day(a.date))));
     }
     if(cmd==='gate:staff')return run(()=>o.openDirectory(''));
   }
   const show=options=>gate({...common,action,input:query,...options});
   if(screen==='login'){
     const kakaoReady=!!$('kakao-form'),sms=state.smsAvailable;
     const remember=kakaoReady||sms?'<label class="check"><input id="keep" type="checkbox" '+($('remember')?.checked===false?'':'checked')+'>로그인 유지</label>':'';
     return show({screen:'login',introArt:welcomeArt(),title:'옹동2',desc:o.special?'해치랩 스튜디오':'업체 로그인',
       bottom:remember+(kakaoReady?btn('gate:login',kakao+'카카오 로그인','cta door-kakao'):'')+
        (sms?btn('gate:phone',u.spot('phone')+'전화번호로 로그인',kakaoReady?'door-phone':'cta'):'')+
        (!kakaoReady&&!sms?'<p role="status">잠시 후 다시 시도해 주세요.</p>':'')});
   }
   if(screen==='auctions'){
     return show({screen:'seats',title:'내 업체를 선택해 주세요',art:'shop',
       body:'<label class="guide-field door-search"><input id="door-lookup" type="search" aria-label="업체명 검색" aria-controls="door-options" placeholder="업체명 검색" enterkeyhint="search" autocomplete="off" maxlength="40"></label>'+
        '<section class="surface open-seats gate-results" id="door-options" aria-label="업체 검색 결과" aria-live="polite" hidden></section>',
       bottom:(joinAuctions.length?cta('gate:programs',state.preregisteredOnly?'참여 방송에서 찾기':'목록에 없어요. 신규 업체 등록'):'')+
        ctrl('gate:staff','기존 업체의 직원이거나 대표가 바뀌었어요')});
   }
   if(screen==='opening'){
     return show({screen:'claim',title:'이 업체가 맞나요?',art:'shop',
       body:'<div class="surface invite-summary"><strong>'+e(opening.name)+'</strong>'+small(e(eventHint(opening)))+
        small('대표 번호 '+e(u.tel(state.phone)))+'</div>',
       bottom:cta('gate:connect','내 업체로 연결하고 출품하기')+ctrl('gate:find','다시 선택')});
   }
   if(screen==='known-vendor')return show({screen:'claim',title:knownName,art:'shop',desc:'등록된 대표 번호로 로그인해 주세요.',bottom:cta('gate:find','다른 업체 찾기')});
   if(screen==='work')return desk(o);
   if(screen==='profile')return o.profilePage();
   if(screen.endsWith('-loading')){
     if(u.active()||document.documentElement.hasAttribute('data-ong-boot'))return;
     return show({screen:'waiting',title:'방송을 확인하고 있어요',art:'calendar',back:false,logout:false});
   }
   const main=$('main'),heading=main.querySelector('.intro h1');
   if(!heading)return u.reset();
   const title=heading.innerText||heading.textContent;
   main.classList.add('ong-flow');main.querySelector('.intro h1').hidden=true;
   const art=screen==='verify'||screen==='phone'?'identity':screen==='directory'||screen==='register'?'shop':'review';
   if(show({screen:'step',step:screen,title,art,body:'<slot name="native"></slot>'}))u.slot(main);
   else heading.hidden=false;
 }
 function desk(o){
   const model=window.CreoVendorWork,list=model.ordered(o.workRows);
   const brand=list.find(r=>r.kind==='national'&&r.companyId===o.company)||list[0]||{};
   const auth=[brand,...list].find(r=>r.setupRequired||r.canClaim);
   const transfer=window.CreoVendorTransferProfile;
   // The lounge can list several businesses. Reflect the exact button the
   // initial check opened, including when it belongs to a later card.
   const checks=o.permitChecks||[];
   const selected=o.company&&checks.find(c=>c.key==='company:'+o.company);
   const watched=selected?[selected]:checks;
   function needPermit(){
     let first;
     for(const permit of watched){
       const business=list.find(r=>r.index===permit.index);
       if(!business||business.unavailable||business.canClaim)continue;
       const state=transfer?.progress?.(permit.key);
       if(state?.businessComplete!==false&&!state?.retry)continue;
       const hint={...state,index:permit.index,vendorName:business.vendorName};
       if(state.step)return hint;
       first||=hint;
     }
     return first;
   }
   function guideRow(state){
     const cue=window.OngGuide?.cue(state.step||'permit');
     const heading=state.retry?'양도인 정보 다시 확인':state.step?'양도인 정보 이어서 입력':'양도인 정보 등록';
     const label=multiple?state.vendorName:state.step?cue?.title:'';
     return '<section class="surface personal-file">'+btn('resume-filing',u.spot('license')+
      cell(heading,e(label))+u.dot()+chevron,'row od-row next-step','aria-haspopup="dialog"')+'</section>';
   }
   const regular=model.upcoming(list),agenda=model.upcoming(list,true);
   const multiple=new Set(list.map(r=>r.vendorName)).size>1;
   // Only the selected business. Historical cards and employees do not get
   // prompts to edit another shop's marketing material.
   const account=o.state.companies?.find(c=>c.id===brand.companyId);
   const canIntroduce=brand.kind==='national'?account?.role==='owner':brand.kind==='channel'&&brand.promotionMissing?.length&&!model.isHistory(brand);
   const intro=!auth&&canIntroduce&&!brand.unavailable&&brand.promotionMissing?.length?
     window.OngProfile?.promotionHint(brand.promotionMissing,'pick:me:'+brand.index,multiple?brand.vendorName:'')||'':'';
   const waiting=list.filter(r=>!!r.settlementAttention),count=waiting.reduce((n,r)=>n+Number(r.settlementCount||1),0);
   const schedule=regular;
   const sales=list.filter(r=>r.hasSales||r.settlementAttention||r.settlementWaitingCount||r.workRounds?.length);
   const modules=[];
   if(regular.length===1)modules.push(regular[0].kind==='national'?'vendor-broadcast':'vendor-entries');
   if(sales.length===1)modules.push('vendor-checkout');
   const route=(r,key)=>o.run(()=>o.openWorkRow(r.index,r.setupRequired||r.canClaim?'setup':key==='list'?(r.kind==='national'?'booking':'entries'):key==='sales'||key==='chat'?'settlement':'profile',key==='list'?{date:r.date}:null,key==='chat'));
   const pick=(r,key)=>{
     const date=u.roundDate(r),name=u.roundName(r.name,date)||'방송';
     if(key==='list')return u.entryRow('pick:list:'+regular.indexOf(r),r,
       [multiple?r.vendorName:'',r.panelOnly?'패널 출품':''].filter(Boolean).join('　'));
     return row('pick:'+key+':'+r.index,key==='me'?'store':key==='chat'?'':'wallet',
       key==='me'?r.vendorName:name,[day(date),key==='me'?name:multiple?r.vendorName:'',r.setupRequired?'등록 필요':
       (r.region&&!u.norm(name).includes(u.norm(r.region))?r.region:'')].filter(Boolean).join('　'));
   };
   let zone='jobs';
   const lines=(rows,key)=>rows.length?'<section class="surface">'+map(rows,r=>pick(r,key))+'</section>':'';
   const act=async cmd=>{
     const [what,key,num]=cmd.split(':');
     if(what==='calendar')return u.openSchedule(agenda,'',brand.today);
     if(what==='resume-filing'){
       const permit=watched.find(c=>c.index===needPermit()?.index);
       if(permit?.active())return permit.button.click();
       return;
     }
     if(what==='pick'){
       const r=key==='list'?regular[Number(num)]:list.find(r=>r.index===Number(num));
       if(!r)return;
       u.closeSheet();return route(r,key);
     }
     if(what==='reload')return o.run(o.openWork);
     if(what==='link'){u.closeSheet();return o.run(o.openAuctions)}
     if(what==='exit'){u.closeSheet();return native('account')}
     if(what!=='dock')return;
     if(key===zone)return;
     if(key==='shop'){
       return sheet('업체 선택',map(list,r=>pick(r,'me'))+row('link','plus','다른 업체 연결')+row('exit','person','로그아웃'));
     }
     if(key==='me')return list.length?route(brand,'me'):o.run(o.openAuctions);
     const choices=key==='list'?regular:sales;
     if(['list','sales','chat'].includes(key)&&choices.length===1)return route(choices[0],key);
     zone=key;show();
   };
   function show(){
     const home=zone==='jobs',chat=zone==='chat',entries=zone==='list';
     const pending=needPermit(),focus=pending&&(home||entries);
     const title=home?(pending||auth?'업체정보 등록':count?'확인할 거래가 '+count+'건 있어요':schedule.length?'출품할 방송':intro?'업체 홍보':'지금은 할 일이 없어요'):
       chat?'대화':entries?'출품할 방송':'판매내역';
     const art=home?(pending?window.OngGuide?.cue(pending.step||'permit')?.art:auth?'shop':count?'bank':schedule.length?'camera':intro?'announce':'review'):chat?'talk':entries?'camera':'bank';
     const actions=(focus?guideRow(pending):'')+(home?(!pending&&auth?lines([auth],'me'):'')+
       lines(waiting.filter(r=>r!==auth),'sales')+
       (schedule.length&&title!=='출품할 방송'?'<h3 class="od-round-section">출품할 방송</h3>':'')+
       lines(schedule.filter(r=>r!==auth),'list')+(pending?'':intro):
       lines(entries?regular:sales,zone));
     const fallback=entries?'출품할 방송이 없어요':chat?'아직 대화가 없어요':'아직 판매내역이 없어요';
     const body='<div class="wrap frame-work home-work">'+frameLead(title,art)+(actions||(home?'':u.empty(fallback)))+((home||entries)&&agenda.length?u.scheduleLink():'')+'</div>';
     const stops=[];
     const signature=JSON.stringify(pending);
     page({role:'shop',name:brand.vendorName,logo:brand.logoUrl,switchShop:true,zone,profile:!!(pending||auth),todo:count+Number(!!(pending||auth)),body,action:act,
       guideExpired:key=>{if(watched.some(r=>r.key===key)&&signature!==JSON.stringify(needPermit()))show()},
       resumeHome:()=>{if(zone!=='jobs'){zone='jobs';show()}},
       dispose:()=>stops.forEach(stop=>stop()),tools:home?icon('reload','refresh','새로고침'):''});
     for(const permit of watched){
       const stop=transfer?.watch?.(permit.key,()=>{
         if(permit.button.isConnected&&JSON.stringify(needPermit())!==signature)show();
       });
       if(stop)stops.push(stop);
     }
   }
   show();
   window.OngScreens?.warm?.(modules);
 }
 window.OngAccess=forms;
})();
