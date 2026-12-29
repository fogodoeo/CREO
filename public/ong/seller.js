'use strict';
(function(scope){
 const u=scope.OngMobile;if(!u)return;
 const {page,btn,cta,row,empty,e,tel,frameLead,chevron,won,pair,el,sheet}=u;
 const $=id=>document.getElementById(id);
 function route(zone,c){
   if(zone==='jobs'&&new URLSearchParams(location.search).has('portal')){
     if(scope.dispatchEvent(new Event('vendor-before-navigation',{cancelable:true}))&&!scope.OngScreens?.visit('/vendor-access.html'))location.assign('/vendor-access.html');
     return;
   }
   // The regional cycle keeps a hidden legacy entries link for old clients.
   // Opening it would briefly mount an editor before redirecting to booking.
   if(zone==='list'){
     const cycle=document.querySelector('.vendor-bottom-nav.national-cycle-nav a[data-vendor-section="booking"]');
     if(cycle)return cycle.click();
   }
   const section=zone==='me'?'profile':zone==='list'?'entries':'';
   const link=section&&document.querySelector('.vendor-bottom-nav a[data-vendor-section="'+section+'"]');
   if(link)return link.click();
   c.go('jobs');
 }
 function native(r){
   return [...document.querySelectorAll('#buyers [data-buyer-items]')].find(n=>n.dataset.buyerItems===r.v.id)?.closest('article');
 }
 function details(r,c){
   const article=native(r),p=r.v.payment||{};
   const controls=['confirm','card-send','cancel-card','reset-card','edit-shipping'].map(key=>{
     const action=article?.querySelector('[data-'+key+']');
     if(!action||action.disabled||action.hidden)return '';
     return key==='edit-shipping'?row('native:'+r.id+':'+key,'pin','수령지 변경'):cta('native:'+r.id+':'+key,e(action.textContent));
   }).join('');
   const notice=article?.querySelector('.action p')?.textContent||'';
   const warning=p.cardLinkCancellationRequired?'이전 카드 안내를 취소한 뒤 확인해 주세요.':p.shippingChangedAfterReport?'배송비가 바뀌었어요. 실제 결제 금액을 확인해 주세요.':notice;
   const nativeDetails=article?.querySelector('.buyer-detail');
   const extra=nativeDetails?'<slot name="receipt"></slot>':'';
   sheet('판매 상세',c.details(r,true)+'<section class="surface od-actions">'+
      (p.method?pair('결제 방법',p.method==='card'?'카드 결제':'계좌이체'):'')+
      (warning?'<p class="od-hint">'+e(warning)+'</p>':'')+controls+c.contact(r)+'</section>'+extra);
   if(nativeDetails)u.slot(nativeDetails,'receipt');
 }
 function balance(c){
   const panel=$('shipping-settlement'),s=c.settlement(c.data);
   if(!panel||!c.owes(s))return u.notify('확인할 정산이 없어요.');
   sheet('정산','<slot name="balance"></slot>');u.slot(panel,'balance');
 }
 function home(c){
   const pending=c.current.filter(r=>r.stage==='action'),s=c.settlement(c.data);
   const needs=scope.CreoVendorNavigation?.profileRequired(c.data.vendor);
   const head=needs?['업체정보를 입력해 주세요','shop']:pending.length?
     [pending.length===1?'결제 내역을 확인해 주세요':'확인할 결제가 '+pending.length+'건 있어요','bank']:
     c.owes(s)?['정산 내역을 확인해 주세요','bank']:scope.OngTalk?.unread?.()?['새 대화가 있어요','talk']:
     c.current.length?['판매 현황','review']:['지금은 할 일이 없어요','shop'];
   const body='<div class="wrap frame-home">'+frameLead(...head)+
    (needs?'<section class="surface">'+row('dock:me','store','업체 정보 입력','',u.dot()+chevron)+'</section>':'')+
    (pending.length?'<section class="surface receipt-feed">'+pending.slice(0,3).map(r=>c.receipt(r,true,false)).join('')+'</section>':'')+
     (scope.OngTalk?.unread?.()?'<section class="surface">'+row('dock:chat','text','안 읽은 대화',scope.OngTalk.unread()+'개')+'</section>':'')+
    '<section class="surface">'+row('dock:sales','wallet','판매내역',c.current.length+'명')+
    (c.owes(s)?row('balance:0','bank','정산',won(s.remainingAmount)):'')+
    (!$('transfer-register')?.hidden?row('filing','note','양도·양수 신고 내역'):'')+
    ($('vendor-contacts-open')?row('contacts','phone','참여 업체 연락처'):'')+row('refresh','cal','새로고침')+'</section></div>';
   return {body};
 }
 function action(cmd,b,c){
   const [type,id,key]=cmd.split(':');
   if(type==='native'){
     const r=c.current.find(x=>x.id===id);
     u.putBack();
     const button=r&&native(r)?.querySelector('[data-'+key+']');
     if(!button||button.disabled)return u.notify('상태가 변경됐어요. 다시 열어 주세요.');
     u.closeSheet();u.putBack();button.click();
   }else if(type==='contacts')$('vendor-contacts-open')?.click();
   else if(type==='refresh')return c.load();
 }
 scope.OngSeller={route,details,balance,page:home,action,dismiss(){u.putBack()},incomplete:c=>scope.CreoVendorNavigation?.profileRequired(c.data.vendor)};
})(window);
