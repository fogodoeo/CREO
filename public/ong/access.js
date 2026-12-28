'use strict';
(function(){
 const u=window.OngMobile;if(!u)return;
 const {gate,page,e,btn,icon,small,map,logo,cell,row,frameLead,day,ic,cta,chevron,el,notify,sheet,kakao}=u;
 const $=id=>document.getElementById(id);
 const native=id=>$(id)?.click();
 const ctrl=(cmd,text)=>btn(cmd,text,'guide-later');
 const popup=()=>document.querySelector('dialog[open]');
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
     return show({screen:'login',art:'ong',title:'옹동2',desc:o.special?'해치랩 스튜디오':'업체 로그인',
       bottom:($('kakao-form')?btn('gate:login',kakao+'카카오 로그인','cta door-kakao'):'')+
        (state.smsAvailable?btn('gate:phone','전화번호로 로그인',$('kakao-form')?'guide-later':'cta'):'')+
        (!$('kakao-form')&&!state.smsAvailable?'<p>잠시 후 다시 시도해 주세요.</p>':'<label class="check"><input id="keep" type="checkbox" checked>로그인 유지</label>')});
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
     if(u.active())return;
     return show({screen:'waiting',title:'방송을 확인하고 있어요',art:'calendar',back:false,logout:false});
   }
   const main=$('main'),heading=main.querySelector('.intro h1');
   if(!heading)return u.reset();
   const title=heading.innerText||heading.textContent;
   main.classList.add('ong-flow');main.querySelector('.intro h1').hidden=true;
   const art=screen==='verify'||screen==='phone'?'identity':screen==='directory'||screen==='register'?'shop':'review';
   if(show({screen:'step',title,art,body:'<slot name="native"></slot>'}))u.slot(main);
   else heading.hidden=false;
 }
 function desk(o){
   const model=window.CreoVendorWork,list=model.ordered(o.workRows);
   const fresh=list.filter(r=>!model.isHistory(r)),auth=list.find(r=>r.setupRequired||r.canClaim);
   const brand=list[0]||{},regular=fresh.filter(r=>r.kind==='national'||r.entriesOpen||r.bookingAttention);
   const waiting=list.filter(r=>!!r.settlementAttention),count=waiting.reduce((n,r)=>n+Number(r.settlementCount||1),0);
   const schedule=regular.length?regular:fresh;
   const sales=list.filter(r=>r.hasSales||r.settlementAttention||r.settlementWaitingCount||r.workRounds?.length);
   const route=(r,key)=>o.run(()=>o.openWorkRow(r.index,r.setupRequired||r.canClaim?'setup':key==='list'?(r.kind==='national'?'booking':'entries'):key==='sales'||key==='chat'?'settlement':'profile',null,key==='chat'));
   const pick=(r,key)=>{
     const date=u.roundDate(r),name=u.roundName(r.name,date)||'방송';
     return row('pick:'+key+':'+r.index,key==='me'?'store':key==='list'?'cal':key==='chat'?'text':'wallet',
       key==='me'?r.vendorName:name,[day(date),key==='me'?name:r.vendorName,r.setupRequired?'등록 필요':
       (r.region&&!u.norm(name).includes(u.norm(r.region))?r.region:'')].filter(Boolean).join('　'));
   };
   let zone='jobs';
   const lines=(rows,key)=>rows.length?'<section class="surface">'+map(rows,r=>pick(r,key))+'</section>':'';
   const act=async cmd=>{
     const [what,key,num]=cmd.split(':');
     if(what==='pick'){u.closeSheet();return route(list.find(r=>r.index===Number(num)),key)}
     if(what==='reload')return o.run(o.openWork);
     if(what==='link')return o.run(o.openAuctions);
     if(what==='exit')return native('account');
     if(what==='more'){
       if(!u.active())return;
       sheet('방송별 메뉴','<slot name="native"></slot>');u.slot($('main'));return;
     }
     if(what!=='dock')return;
     const choices=key==='me'?list:key==='list'?regular:sales;
     if(['list','sales','chat'].includes(key)&&choices.length===1)return route(choices[0],key);
     zone=key;show();
   };
   function show(){
     const home=zone==='jobs',me=zone==='me',chat=zone==='chat',entries=zone==='list';
     const title=home?(auth?'업체 정보를 입력해 주세요':count?'확인할 거래가 '+count+'건 있어요':schedule.length?'출품할 방송':'지금은 할 일이 없어요'):
       me?'업체정보':chat?'대화':entries?'출품할 방송':'판매내역';
     const art=home?(auth?'shop':count?'bank':schedule.length?'calendar':'review'):me?'shop':chat?'talk':entries?'camera':'bank';
     const actions=home?(auth?lines([auth],'me'):'')+lines(waiting.filter(r=>r!==auth),'sales')+lines(schedule.filter(r=>r!==auth),'list'):
       lines(me?list:entries?regular:sales,zone);
     const fallback=me?'아직 연결된 업체가 없어요':entries?'출품할 방송이 없어요':chat?'아직 대화가 없어요':'아직 판매내역이 없어요';
     const more=me?'<section class="surface">'+row('link','plus','다른 업체 연결')+row('more','cal','방송별 메뉴')+row('exit','person','로그아웃')+'</section>':
        home?'<section class="surface">'+row('link','plus','다른 경매 참가')+row('more','cal','방송별 메뉴')+'</section>':'';
     const body='<div class="wrap frame-work home-work">'+frameLead(title,art)+(actions||(home?'':u.empty(fallback)))+more+'</div>';
     page({role:'shop',name:brand.vendorName,logo:brand.logoUrl,zone,profile:!!auth,todo:count+Number(!!auth),body,action:act,
       tools:home?icon('reload','refresh','새로고침'):''});
   }
   show();
 }
 window.OngAccess=forms;
})();
