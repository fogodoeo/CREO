(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./operator-home-model'):root.CreoOperatorHome);if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoOperatorShell=api;})(typeof window!=='undefined'?window:globalThis,function(Home){
 'use strict';
 const groups=[
  ['schedule','일정·홍보',[['rounds','회차 준비·방송 전환'],['bookings','업체 방송 신청'],['promo','RTB 홍보 원고','global']]],
  ['auction','출품·경매 준비',[['intake','출품 접수·검토'],['items','개체·경매 순서'],['members','참여 업체']]],
  ['broadcast','방송 도구',[['broadcast','방송 제어·화면 배치'],['drive','공용 파일함','global'],['pinball','핀볼 추첨'],['captures','캡처 자료'],['captureSetup','캡처 본체 설정','global']]],
  ['finance','낙찰·배송·정산',[['shipping','낙찰자 입금·배송 관리'],['dodosi','도도시 배송 입력'],['organizer','업체 정산·입금 확인'],['shippingStatus','배송 현황'],['changes','배송·결제 변경 요청'],['parge','파르게 운송 접수'],['report','회차 총정산표·엑셀']]],
  ['labels','라벨·인쇄',[['print','배송라벨·낙찰내역'],['numberLabels','출품 번호라벨']]],
  ['vendors','업체·접속 관리',[['vendors','전체 업체','program'],['regions','방송 지역 배정','program'],['access','업체 접속 관리','global']]],
  ['settings','설정',[['settings','채널 설정'],['desktopApp','밴드 모니터 설치','global'],['rates','배송 요금·거점','global'],['monitor','BAND 회원·자동승인','global'],['archives','지난 결과·보관 자료'],['survey','참여자 설문']]]
 ];
 const origin='https://operator.invalid';
 const rtbPromo={label:'RTB 홍보 원고',scope:'program'};
 const usesRtbPromo=state=>Home.family(state.channel)==='rtb'||state.channel.id==='rtb-preview';
 function promoHref(state){
   const date=state.round?.date||state.channel.nationalRound?.date,id=state.channel.id;
   if(id==='clab-20270107'&&!state.archiveId&&(date||state.channel.shippingDefaults?.deliverySchedule?.auctionDate)==='2027-01-07')return '/clab-promo-20270107.html';
   if(Home.national(state.channel)&&date==='2027-01-04'&&
      (id==='national-cre'||id==='national-cre-20270104'))return '/jeoncre-promo-20270104.html';
   if(!usesRtbPromo(state))return '';
   if(date==='2027-01-05'&&id!=='rtb-preview')return '/rtb-promo.html';
   if(date==='2026-12-15'||(!date&&/^(?:rtb|rtb-20261215|rtb-preview)$/.test(id)))return '/rtb-promo-20261215.html';
   return '';
 }
 function routes(state){const links=Home.links(state),q=new URLSearchParams({channel:state.channel.id,...(state.archiveId?{archive:state.archiveId}:{})});return {...links,
  vendors:'/operator-vendors.html?'+new URLSearchParams({program:Home.family(state.channel)}),regions:Home.national(state.channel)?'/organizer-bookings.html?channel=national-cre&action=region':'',access:'/national-vendors.html',rates:'/shipping-rates.html',promo:promoHref(state),
  captureSetup:'/capture-setup.html',monitor:'/band-members.html',drive:'/operator-drive.html',desktopApp:'/monitor-download.html',
  intake:links.intake||(links.workspace&&state.channel.dataAdapter==='platform'?'/vendor-entry-review.html?'+new URLSearchParams({channel:state.channel.id}):''),
  items:links.workspace?links.workspace+'&tab=items':'',members:links.workspace?links.workspace+'&tab=vendors':'',
  numberLabels:state.channel.dataAdapter==='platform'&&state.channel.features?.auction!==false?'/number-labels.html?'+new URLSearchParams({channel:state.channel.id,...(state.round?.date?{date:state.round.date}:{}),...(state.archiveId?{archive:state.archiveId}:{})}):'',
  changes:links.shipping?'/checkout-changes.html?'+q:''};}
 function menu(state){const links=routes(state);return groups.map(([id,label,entries])=>({id,label,entries:entries.map(([key,label,scope='round'])=>{
   if(key==='promo'&&usesRtbPromo(state))return {key,group:id,...rtbPromo,href:links.promo};
   if(key==='promo'&&links.promo)return {key,group:id,label:Home.family(state.channel)==='clab'?'씨랩 홍보 원고':'전국크레자랑 홍보 원고',scope:'round',href:links.promo};
   if(state.finished&&key==='items')label='출품 내역 확인';
   if(state.finished&&key==='parge')label='기존 파르게 접수 내역';
   return {key,label,scope,href:links[key]||'',group:id};
  }).filter(e=>e.href)})).filter(g=>g.entries.length);}
 function quickLinks(state){return [['vendors','업체 연락처'],['intake','출품·순서'],['shipping','낙찰·배송'],['print','라벨·인쇄'],['organizer','업체 정산'],['broadcast','송출·방송']].map(([key,label])=>{const e=entry(state,key);return e?{key,label,group:e.group,href:home(state,key)}:null;}).filter(Boolean);}
 function displays(state){if(!entry(state,'broadcast'))return [];return [1,2,3,4].map(page=>({key:'p'+page,label:page===4?'P4 배경':'P'+page,href:'/broadcast-router.html?'+new URLSearchParams({event:state.channel.id,page:String(page),preview:'1'})}));}
 function mobileHref(state,key,search='',force=false){const q=new URLSearchParams(search);if(!state?.channel||state.channel.dataAdapter!=='platform'||(!force&&q.get('desktop')==='1')||!['shipping','changes'].includes(key)||!entry(state,key))return '';
  const params=new URLSearchParams({channel:state.channel.id,...(state.archiveId?{archive:state.archiveId}:{})});
  if(key==='shipping'&&q.get('vendor')&&q.get('item'))return '';
  if(key==='changes'){params.set('mobile','1');return '/checkout-changes.html?'+params;}
  params.set('view',key);for(const name of ['vendor','company','winner'])if(q.get(name))params.set(name,q.get(name));
  return '/operator-mobile.html?'+params;
 }
 function entry(state,key='home'){if(key==='home')return{key,label:'운영 홈',scope:'round',group:'',href:''};return menu(state).flatMap(g=>g.entries).find(e=>e.key===key)||null;}
 function home(state,key='home',extra={}){const url=new URL(state.home,origin);if(key!=='home')url.searchParams.set('view',key);for(const[k,v]of Object.entries(extra))if(v)url.searchParams.set(k,v);return url.pathname+url.search;}
 function frame(state,key,search=''){const e=entry(state,key);if(!e?.href)return '';const url=new URL(e.href,origin);if(url.origin!==origin)return '';const q=new URLSearchParams(search);if(key==='shipping'&&q.get('vendor')&&q.get('item')) {
   const params=new URLSearchParams({channel:state.channel.id,...(state.archiveId?{archive:state.archiveId}:{}),vendor:q.get('vendor'),item:q.get('item'),from:'desk',embedded:'1',adminShell:'1'});
   return '/operator-mobile.html?'+params;
  }
  if(key==='print'&&q.get('action')==='labels')url.searchParams.set('action','labels');
  if(['vendors','items','members','bookings','regions','intake'].includes(key)&&q.get('vendor'))url.searchParams.set('vendor',q.get('vendor'));if(['shipping','organizer'].includes(key))for(const name of ['company','winner'])if(q.get(name))url.searchParams.set(name,q.get(name));if(key==='organizer'&&q.get('vendor')){url.searchParams.set('vendor',q.get('vendor'));if(q.get('report'))url.searchParams.set('report',q.get('report'));}if(key==='broadcast'&&q.get('panel')==='p2'){url.searchParams.set('view','layout-2');url.searchParams.set('focus','p2');}if(key==='bookings'&&q.get('action')==='region')url.searchParams.set('action','region');if(key==='intake'&&['submitted','draft','changes_requested','approved'].includes(q.get('status')))url.searchParams.set('status',q.get('status'));url.searchParams.set('embedded','1');url.searchParams.set('adminShell','1');return url.pathname+url.search+url.hash;}
 // Only known same-origin administration pages can become shell destinations.
 // Broadcast displays and buyer/vendor access links deliberately remain separate.
 function resolve(href,state){let url;try{url=new URL(href,origin)}catch{return null}if(url.origin!==origin||url.searchParams.has('broadcast')||url.searchParams.has('live'))return null;
  if(['/main','/main/','/index.html'].includes(url.pathname))return{key:url.searchParams.get('view')||'home',url};
  if(url.pathname==='/band-monitor.html')return{key:'monitor',url};
  for(const e of menu(state).flatMap(g=>g.entries)){const target=new URL(e.href,origin);if(target.pathname!==url.pathname)continue;if(['items','members'].includes(e.key)&&e.key!==(url.searchParams.get('tab')==='items'?'items':'members'))continue;if(['bookings','regions'].includes(e.key)&&e.key!==(url.searchParams.get('action')==='region'?'regions':'bookings'))continue;
   return{key:e.key,url};}
  if(url.pathname==='/dodosi-dispatch.html')return{key:'dodosi',url};
  const cross={'/organizer-bookings.html':url.searchParams.get('action')==='region'?'regions':'bookings','/vendor-entry-review.html':'intake','/channel-workspace.html':url.searchParams.get('tab')==='items'?'items':'members','/number-labels.html':'numberLabels','/broadcast-studio.html':'broadcast','/roulette/':'pinball','/capture-gallery.html':'captures','/parge-dispatch.html':'parge','/channel-archives.html':'archives','/national-rounds.html':'rounds','/channel-manager.html':'settings','/operator-vendors.html':'vendors','/national-vendors.html':'access','/shipping-rates.html':'rates','/operator-drive.html':'drive','/monitor-download.html':'desktopApp','/capture-setup.html':'captureSetup','/band-members.html':'monitor'};
  return cross[url.pathname]?{key:cross[url.pathname],url}:null;}
 function compactRound(state){
  const date=state?.round?.date||'',label=state?.label||'방송일';
  if(!/^\d{4}-\d\d-\d\d$/.test(date))return label;
  const [year,month,day]=date.split('-').map(Number);
  const short=(year===new Date(Date.now()+32400000).getUTCFullYear()?'':String(year).slice(-2)+'/')+month+'/'+day;
  const name=label.replace(date,'').replace(date.replaceAll('-','.'),'')
    .replace(month+'월 '+day+'일','').replace(/^[\s·-]+/,'').replace(/\s+/g,' ').trim();
  return short+(name?' '+name:'');
 }
 return{groups,routes,menu,entry,home,frame,resolve,quickLinks,displays,mobileHref,compactRound};
});
