'use strict';
(function(scope){
 const u=scope.OngMobile;if(!u)return;
 const {frameLead,stageArt,paymentSymbol,btn,row,cell,small,pair,chip,won,empty,ic,logo,e,cta,sheet,chevron,dot,day,map,deliveryMark:delivery}=u;
 const $=id=>document.getElementById(id);
 const rules=scope.CreoCheckoutActions;
 const locations=()=>[...document.querySelectorAll('#destinations [data-dest]')];
 const methodButtons=v=>[...document.querySelectorAll('#vendors [data-payment-vendor]')].filter(b=>b.dataset.paymentVendor===v.key);
 const receiptButton=v=>[...document.querySelectorAll('#vendors [data-report]')].find(b=>b.dataset.report===v.key);
 const canRegister=()=>!!document.querySelector('#transfer-register:not([hidden]) [data-open-register]');
 const filingState=()=>$('transfer-register')?.dataset.registered;
 const filingPaused=()=>filingState()==='no'&&scope.OngGuide?.paused?.('buyer:'+$('transfer-register')?.dataset.scope);
 const incomplete=c=>canRegister()&&!c.data.readOnly&&!!c.current.length&&c.current.every(r=>c.paid(r.v))&&['no','retry'].includes(filingState());
 function filingNext(){
   const retry=filingState()==='retry',step=filingPaused();
   const cue=scope.OngGuide?.cue?.(step,false);
   const label=retry?'양수인 정보 다시 확인':step?'양수인 정보 이어서 입력':'양수인 정보 입력';
   return '<section class="surface personal-file">'+btn('filing','<span class="next-illust">'+stageArt(retry?'inspect':cue?.art||'identity','handoff')+
    '</span>'+cell(label,step&&step!=='identity'?cue?.title:'')+dot(retry?'확인 필요':'입력 필요')+chevron,'row od-row next-step')+'</section>';
 }
 const amount=(c,r)=>c.data.readOnly?{total:r.total,shippingAmount:r.v.totals.shippingAmount,due:0}:c.amount(r.v);
 let paused=false;
  const radio=on=>`<span class="radio ${on?'checked':''}">${on?ic('tick',14,3):''}</span>`;
 function paymentMotion(type,paused){
   const art=paymentSymbol(type,paused);
   if(type==='done'||scope.OngSymbols.reducedData())return `<span class="motion-object" aria-hidden="true">${art}</span>`;
   const label=paused?'움직임 다시 재생':'움직임 멈추기';
   return `<div class="motion-object" data-paused="${!!paused}">${art}${btn('pause-art','<span aria-hidden="true"></span>','motion-switch','aria-label="'+label+'" title="'+label+'"')}</div>`;
 }
 const headline=(text,art)=>'<div class="summary app-title" data-scene="'+(art==='parcel'?'pick':'payment')+'"><div><h3>'+text+'</h3></div>'+stageArt(art,'checkout')+'</div>';
 const canChange=c=>!c.data.readOnly&&c.data.canEditDestination!==false&&!c.state.saving&&!c.pending;
 function locationRow(c,editable){
   const x=c.chosen||c.data.destinations?.find(l=>l.id===c.data.selection?.destinationId);
   const l=c.state||{},label=x?.label||c.data.selection?.address||'';
   if(!label)return row('dock:jobs','pin','수령지 선택');
   const home=x?.type==='pickup',name=home?label:l.pargeShop||c.data.selection?.pargeShop||label;
   const mark=home?logo({name,logo:x?.logoUrl},'pickup-mark'):x?.type==='dodosi'?delivery:u.spot('pin');
   const addr=home?x?.pickupAddress||x?.address||'매장 직수령':l.pargeRegion||x?.provider||label;
   const change=editable&&canChange(c);
   const body=mark+cell(e(name),e(addr))+(change?'<span class="endhint">변경</span>':'');
   return change?btn('edit-place',body,'row method'):'<div class="row method">'+body+'</div>';
 }
 function broadcastLink(d){
   const next=d.broadcastCalendar?.events?.[0];
   if(!next)return '';
   const sub=[day(next.date),next.name,next.edition?.replace(/^시즌\d+\s*/,'')].filter(Boolean).join(' ');
   return btn('upcoming',u.spot('cal')+cell('다음 방송',e(sub))+chevron,'row od-row od-next-show','aria-haspopup="dialog"');
 }
 function pick(c){
   const {data:d,state:s}=c;
   const previous=!$('saved-destination').hidden&&d.savedDestination;
   const records=(d.destinations||[]).map((v,i)=>({v,i})).sort((a,b)=>(a.v.type==='pickup')-(b.v.type==='pickup'));
   const list=map(records,({v,i})=>{
     const home=v.type==='pickup',picked=s.destinationId===v.id,status=home?picked:picked&&!!s.pargeShop;
     const mark=home?logo({name:v.label,logo:v.logoUrl},'pickup-mark'):v.type==='dodosi'?delivery:u.spot('pin');
     const name=home?v.label:status?s.pargeShop:v.provider||v.label;
     const label=home?'매장 직수령 (무료)':status?s.pargeRegion:'정거샵 검색';
     const extra=home?(v.pickupAddress||v.address):'';
     return '<div class="venue">'+btn('pick:'+i,mark+cell(e(name),e(label))+(home?'':'<span class="endhint">'+ic('search',20)+'</span>')+
      radio(status),'row method','aria-pressed="'+!!status+'"'+(s.saving?' disabled':''))+
      (extra?'<p class="choice-hint">'+e(extra)+'</p>':'')+'</div>';
   });
   const recent=previous?'<section class="surface od-summary"><p class="od-hint">이전에 등록한 수령지</p><h3>'+e(previous.label)+'</h3>'+
     cta('use-place','이 수령지 사용')+btn('new-place','다른 수령지'+chevron,'quietlink frame-all')+'</section>':'';
   const destinations='<section class="section surface destinations"><div class="sec"><h3>수령 방법'+dot('수령지 선택 필요')+'</h3></div>'+
     '<div class="methods" role="group" aria-label="수령 방법">'+
     (list||empty('선택할 수 있는 수령처가 없어요'))+'</div></section>';
   const carrier=c.chosen&&c.chosen.type!=='pickup'&&!$('parge').hidden;
   const cancel=c.editing?btn('cancel-place','변경 취소','quietlink frame-all'):'';
   if(carrier&&!previous&&!s.pargeShop){
     const label=c.chosen.type==='dodosi'?'도도시':c.chosen.provider||c.chosen.label;
     return {body:'<div class="wrap od-stations">'+frameLead(e(label)+' 수령 지점','street')+
        '<div class="surface od-carrier"><slot name="locations"></slot></div>'+
        btn('different-place','다른 수령 방법 선택'+chevron,'quietlink frame-all')+cancel+'</div>',
       key:'search',ready(){
         u.slot($('parge'),'locations');
         const el=$('parge-search');
         el.setAttribute('enterkeyhint','search');
         el.setAttribute('placeholder','지역 또는 정거샵 검색');
       }};
   }
   const count=c.current.length+'곳 '+d.items.length+'마리';
   const total=won(d.totals?.auctionAmount??d.items.reduce((sum,item)=>sum+Number(item.soldAmount||0),0));
   const listing=btn('dock:list',cell('낙찰가 합계',count)+'<strong class="od-auction-value">'+total+'</strong>'+chevron,
     'row od-row od-auction-summary','aria-label="낙찰가 합계 '+total+', '+count+', 낙찰내역 보기"');
   const body='<div class="wrap checkout'+(records.length<=3?' od-first-pick':'')+'">'+headline('어디서 받으시나요?','parcel')+(recent||destinations)+cancel+
     '<section class="surface od-lot-total">'+listing+'</section>'+(d.broadcastCalendar&&!c.editing?broadcastLink(d):'')+'</div>';
   return {body,key:'place'};
 }
 function methods(r,c){
   const cur=c.state.payments[r.v.key];
   return '<div class="pay-methods">'+map(methodButtons(r.v),b=>{
     const k=b.dataset.method,on=cur===k,bank=k==='bank_transfer';
     return btn('method:'+r.id+':'+k,u.spot(bank?'account':'card')+cell(bank?'계좌이체':'카드 결제',bank?'':'업체가 결제 링크를 보내요')+
       radio(on),'row method','aria-pressed="'+on+'"'+(b.disabled?' disabled':''));
   })+'</div>';
 }
 function payment(c){
   const {state:s}=c;
   let total=0;
   const items=map(c.current,r=>{
     const cost=amount(c,r),method=s.payments[r.v.key],buttons=methodButtons(r.v);
     const mode=c.paid(r.v)?'결제 완료':c.reported(r.v)?r.label:method==='card'?'카드 결제':method==='bank_transfer'?'계좌이체':'방법 선택';
     const fee=cost.shippingAmount===0?(c.chosen?.type==='pickup'?'직수령':'무료 배송'):'배송비 '+won(cost.shippingAmount);
     total+=Math.max(0,cost.total-cost.confirmed);
     const available=buttons.some(b=>!b.disabled);
     const body=logo({name:r.v.name,logo:r.v.logoUrl})+cell(e(r.v.name),'<span class="choice-method">'+mode+(available?ic('down',15):'')+'</span>')+
       '<span class="method-price"><strong>'+won(cost.total)+'</strong>'+small(fee)+'</span>';
     if(c.current.length===1&&available)return '<div class="row pick-method">'+body+'</div>'+methods(r,c);
     return btn((available?'choose-method:':'details:')+r.id,body,'row pick-method','aria-haspopup="dialog"');
   });
   const title=c.data.submittedAt?'변경 내용을 확인해 주세요':'결제 방법 선택';
   const selected=Object.values(s.payments);
   const label=s.saving?'저장 중…':c.data.submittedAt?$('submit').textContent:selected.every(k=>k==='bank_transfer')?'입금 계좌 보기':
    selected.every(k=>k==='card')?'카드 결제 요청':'수령지·결제 방법 확정';
   const body='<div class="wrap checkout">'+headline(title,'bank')+'<section class="surface chosen-place">'+locationRow(c,true)+'</section>'+
     '<section class="surface method-list" aria-label="업체별 결제 방법">'+items+'</section>'+
     '<slot name="schedule"></slot><slot name="feedback"></slot></div>';
   return {body,key:'payment',bottom:pair('결제할 금액',won(total),'sum')+cta('save',e(label),$('submit').disabled),
     ready(){u.slot($('delivery-schedule'),'schedule');u.slot($('save-feedback'),'feedback')}};
 }
 function active(r,c){
   const {v,id}=r,p=v.payment||{},a=p.account||{},cost=amount(c,r);
   const card=p.method==='card',link=card&&p.cardPaymentUrl,b=receiptButton(v),canReport=b&&!b.disabled;
   const reliable=a.bankName&&a.accountNumber&&a.holder;
   const changes=methodButtons(v).filter(it=>it.dataset.method!==p.method&&!it.disabled);
   const controls=map(changes,x=>btn('change-method:'+id+':'+x.dataset.method,(card?'계좌이체':'카드 결제')+'로 변경'+chevron,'quietlink'));
   const copy=(kind,label)=>btn('copy:'+id+':'+kind,ic('copy',17)+'<span>'+label+'</span>','copyline','aria-label="'+e(v.name)+' '+label+'"');
   const price=won(cost.outstanding);
   const bank='<div class="pay-to"><div class="copyrow account-row">'+cell(e(a.bankName)+'　'+e(a.holder),e(a.accountNumber))+copy('bank','계좌 복사')+'</div>'+
     '<div class="copyrow amount-row"><strong>'+price+'</strong>'+copy('amount','금액 복사')+'</div></div>';
   const action=card&&link&&canReport?cta('card:'+id,'카드로 결제하기'):!card&&canReport&&reliable?cta('report:'+id,'입금했어요'):'';
   const guide=card?pair('결제 금액',price,'sum')+(action?'':'<p class="pay-guide">'+(p.cardNoticeMethod==='external'?'업체가 따로 보낸 안내를 확인해 주세요.':'업체에서 결제 링크를 준비하고 있어요.')+'</p>'):
     reliable?bank:'<p class="pay-guide">업체가 입금 계좌를 준비하고 있어요.</p>';
   return '<section class="surface bill-active bill-preview"><div class="bill-top"><div class="seller-line">'+c.sellerFace(v,id)+
      btn('details:'+id,'상세'+chevron,'bill-open')+'</div></div>'+guide+
      (action?'<div class="bill-action">'+action+'</div>':'')+'</section>'+
      (controls||link&&canReport?'<div class="bill-options od-between">'+controls+(link&&canReport?btn('report:'+id,'카드로 결제했어요'+chevron,'quietlink'):'')+'</div>':'');
 }

 function reportHint(notice,key,paid){
   return !paid&&notice?.warning&&notice.vendorKey===key?notice.hint||'':'';
 }
 function receipt(c){
   const {data:d,current:a}=c;
   const open=r=>!c.paid(r.v)&&!c.reported(r.v);
   const actionable=r=>open(r)&&!!receiptButton(r.v)&&!receiptButton(r.v).disabled;
   const done=a.every(r=>c.paid(r.v)),pending=a.filter(r=>c.reported(r.v));
   const activeRow=!d.readOnly&&!c.pending&&(a.find(r=>r.id===c.focusKey&&open(r))||a.find(actionable)||a.find(open));
   const state=done?'done':activeRow&&actionable(activeRow)?'due':a.some(r=>open(r)&&r.v.payment?.method==='card')?'link':'waiting';
   const bank=(activeRow?[activeRow]:pending).every(r=>r.v.payment?.method==='bank_transfer');
   const title=done?'결제가 완료됐어요':c.pending?'변경 요청 확인 중':d.readOnly?'결제 내역':state==='link'?'카드 결제 안내를 기다려 주세요':
     activeRow?(bank?'계좌로 입금해 주세요':'카드로 결제해 주세요'):bank?'업체가 입금을 확인하고 있어요':'업체가 결제를 확인하고 있어요';
   const scene=state==='due'?(bank?stageArt('bank','due'):u.spot('card')):paymentMotion(state,paused);
   const warning=!done&&!activeRow&&pending.length?'<p class="bill-warning">방송 중에는 확인이 늦어질 수 있어요.<br>다시 결제하지 마세요.</p>':'';
   const heading='<div class="bill-head bill-'+state+' app-title" data-scene="bill-'+state+'">'+scene+'<div role="status" aria-atomic="true"><h3 tabindex="-1">'+
     title+'</h3>'+warning+'</div></div>';
   const notice=!d.readOnly&&$('payment-report-feedback')?c.state.reportNotice:null;
   const others=a.filter(x=>x!==activeRow).sort((a,b)=>Number(c.paid(a.v))-Number(c.paid(b.v)));
   const list=map(others,r=>{
     const cmd=c.reported(r.v)?'wait:':open(r)&&!d.readOnly&&!c.pending?'pay:':'details:';
     const label=c.paid(r.v)?'결제 완료':r.v.payment?.shippingChangedAfterReport?'금액 확인 중':r.label;
     const hint=reportHint(notice,r.v.key,c.paid(r.v));
     return '<div class="bill-item"><div class="seller-line">'+c.sellerFace(r.v,r.id)+btn(cmd+r.id,cell(won(r.total),e(label))+chevron,'bill-open',
       'aria-label="'+e(r.v.name)+' '+label+' 내역"')+'</div>'+
       (hint?'<p class="seller-alert" role="status">'+e(hint)+'</p>':'')+'</div>';
   });
   const bills=list?done&&others.length>1?'<details class="surface bill-group bill-closed" open><summary>'+cell('총 결제 금액')+
     '<strong>'+won(a.reduce((sum,r)=>sum+r.total,0))+'</strong>'+ic('down',18)+'</summary>'+list+'</details>':
     '<section class="surface bill-group" aria-label="업체별 결제 내역">'+list+'</section>':'';
   const hint=incomplete(c)?filingNext():'';
   const alert=!d.readOnly&&!$('change-banner').hidden?'<p class="pay-guide">'+e($('change-banner').textContent)+'</p>':'';
   const deliveryInfo=d.selection?'<section class="section surface final-place"><div class="sec"><h3>수령지</h3></div>'+locationRow(c,true)+
      (!d.readOnly?'<slot name="schedule"></slot>':'')+'</section>':'';
   const body='<div class="wrap checkout shop-bills">'+heading+hint+alert+(activeRow?active(activeRow,c):'')+
     bills+deliveryInfo+(!activeRow?broadcastLink(d):'')+
     btn('dock:list','전체 낙찰내역'+chevron,'quietlink frame-all')+'</div>';
   return {body,key:'receipt',ready(){if(d.selection&&!d.readOnly)u.slot($('delivery-schedule'),'schedule')}};
 }
 const libraryLink=()=>$('buyer-collection')?.querySelector('a.collection-photo-link');
 const collection=$('buyer-collection');
 if(collection&&!libraryLink()){
   const observer=new MutationObserver(()=>{
     if(!libraryLink())return;
     observer.disconnect();const area=u.el('[data-od-library]');
     if(area)area.hidden=false;
   });
   observer.observe(collection,{childList:true});
 }
 function personal(c){
   const saved=$('transfer-register')?.dataset.registered==='yes';
   const name=c.data.buyer.phoneLast4?'010-****-'+e(c.data.buyer.phoneLast4):'';
   const location='<section class="surface final-place"><div class="sec"><h3>수령지</h3><span class="sub">'+day(c.date)+'</span></div>'+locationRow(c,true)+'</section>';
   const documents=canRegister()?'<section class="surface personal-file">'+row('filing','note','양수인 정보','',
     '<span class="personal-state'+(saved?' ready':'')+'">'+(saved?'저장 완료':filingPaused()?'이어서 입력':filingState()==='retry'?'다시 확인':incomplete(c)?'입력하기':'확인')+'</span>'+chevron)+row('documents','receipt','신고 자료','PDF · 엑셀')+'</section>':'';
   const library='<section data-od-library class="surface personal-file"'+(libraryLink()?'':' hidden')+'>'+row('library','photo','내 보관함','지난 방송 사진')+'</section>';
   return {body:'<div class="wrap frame-personal">'+frameLead('내 정보','profile',name)+location+documents+library+'</div>'};
 }
 function page(c){
   if(c.zone==='me')return personal(c);
   if(!c.current.length)return {body:'<div class="wrap checkout">'+empty('이번 방송의 낙찰내역이 없어요')+'</div>'};
   if(c.data.readOnly)return receipt(c);
   if(c.editing||!c.ready)return pick(c);
   if(c.saved||c.pending)return receipt(c);
   return payment(c);
 }
 function details(r,c){
   const act=!c.data.readOnly&&!c.paid(r.v)&&!c.reported(r.v)?cta('pay:'+r.id,r.stop?'결제 내역 확인':'수령지 선택'):'';
   sheet('낙찰 상세',c.details(r,false)+c.contact(r)+act);
 }
 async function action(cmd,b,c){
   const [type,k,extra]=cmd.split(':'),r=c.current.find(t=>t.id===k);
   if(type==='library')return libraryLink()?.click();
   if(type==='pause-art'){
     paused=!paused;b.parentElement.dataset.paused=String(paused);
     scope.OngSymbols.play(b.parentElement,!paused);
     b.setAttribute('aria-label',b.title=paused?'움직임 다시 재생':'움직임 멈추기');return;
   }
   if(type==='pick'){
     const dest=c.data.destinations[k];locations().find(n=>n.dataset.dest===dest?.id)?.click();return;
   }
   if(type==='different-place'){
     c.state.destinationId='';c.state.pargeShop='';c.state.pargeRegion='';c.state.query='';c.state.region='전체';
     c.redraw();return;
   }
   if(type==='new-place')return $('new-destination')?.click();
   if(type==='use-place')return $('reuse-destination')?.click();
   if(type==='edit-place'&&canChange(c)){
     if(c.zone==='me')c.go('jobs');return $('change-destination').click();
   }
   if(type==='cancel-place')return $('cancel-destination').click();
   if(type==='save')return $('submit').click();
   if(!r)return;
   if(type==='choose-method')return sheet(r.v.name,methods(r,c));
   if(type==='method'||type==='change-method'){
     const choice=methodButtons(r.v).find(n=>n.dataset.method===extra);
     if(!choice||choice.disabled)return u.notify('현재 변경할 수 없어요.');
     u.closeSheet();choice.click();return;
   }
   if(type==='report')return receiptButton(r.v)?.click();
   if(type==='card'){
     const src=receiptButton(r.v)?.closest('.vendor')?.querySelector('a.card-link');
     if(src&&/^https?:$/.test(src.protocol))src.click();return;
   }
   if(type==='copy'){
     const value=extra==='bank'?r.v.payment.account?.accountNumber:String(amount(c,r).outstanding);
     if(!value)return;
     try{await navigator.clipboard.writeText(value);u.notify(extra==='bank'?'계좌번호를 복사했어요.':'금액을 복사했어요.')}
     catch{sheet('길게 눌러 복사해 주세요','<input class="od-copy" readonly value="'+e(value)+'">');u.el('.od-copy').select()}
   }
 }
 scope.OngBuyer={page,action,details,incomplete};
})(window);
