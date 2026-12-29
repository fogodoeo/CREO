'use strict';
// The compact feed and the detailed checkout both use the same server-approved round.
(function(scope){
 const u=scope.OngMobile;if(!u)return;
 const {page,btn,cta,field,ic,row,chip,pair,won,logo,photo,thumbWithNumber,compactSale,frameLead,
   chevron,day,norm,base,cell,tel,el,map,e,empty,notify,sheet}=u;
 const $=id=>document.getElementById(id);
 const roundId=r=>JSON.stringify([r.channelId,r.key]);
 const selected=d=>({...d.round,channelId:d.channel.id,key:d.round?.key||'current',name:d.round?.name||d.channel.name});
 const date=u.roundDate;
 const title=r=>u.roundName(r.name,date(r))||'방송';
 const paid=v=>v.payment?.status==='paid';
 const reported=v=>['card_payment_reported','bank_transfer_reported','payment_reported'].includes(v.payment?.status);
 const settlement=d=>/^(?:clab|c-lab|creyon)(?:-|$)/i.test(d.channel.id)||/씨랩/.test(d.channel.name)?null:
    d.shippingSettlement?.vendors?.find(v=>v.vendorId===d.vendor?.id);
 const owes=r=>!!r&&!r.waiverClosed&&(r.remainingAmount>0||r.pendingReport||r.overpaidAmount||r.unassignedReceiptCount||r.missingDestinationItems?.length);
 function status(v,d,shop){
   const p=v.payment||{},card=p.method==='card';
   if(v.changePending)return ['waiting','변경 확인 중','warm'];
   if(paid(v))return ['paid','결제 완료','success'];
   if(shop&&!v.destination||!shop&&!d.submittedAt)return [shop?'waiting':'open',shop?'수령지 선택 전':'수령지 선택','warm'];
   if(reported(v))return [shop?'action':'open',shop?(card?'승인 확인 필요':'입금 확인 필요'):(card?'결제 확인 중':'입금 확인 중'),shop?'action':'warm'];
   if(p.cardLinkCancellationRequired)return [shop?'action':'open','금액 확인 중','warm'];
   if(card&&!p.cardPaymentUrl&&p.cardNoticeMethod!=='external')return [shop?'action':'open',shop?'카드 안내 필요':'카드 준비 중','warm'];
   if(!p.method)return [shop?'waiting':'open','결제 방법 선택','warm'];
   if(p.status==='additional_payment')return [shop?'waiting':'open','추가 결제','warm'];
   return [shop?'waiting':'open',card?'카드 결제 대기':'입금 대기','warm'];
 }
 function line(item){
   const viewer=scope.CreoCheckoutItemView;
   const pic=viewer.pictures(item,location.origin).find(p=>p.group==='개체');
   const t=item.traits||{},raw=String(item.name||''),id=viewer.lotLabel(item);
   const code=/^[a-z]\d{1,4}$/i.test(raw)&&/^\d+$/.test(id)?raw:id||raw;
   return {item,code,image:pic?.thumbnailUrl||pic?.url,backup:pic?.url,broadcast:true,
     morph:t.morph||item.morph||(raw!==code?raw:'')||'크레스티드게코',
     note:t.note||item.note,sex:({male:'수컷',female:'암컷'})[t.sex]||'',weight:t.weight?t.weight+'g':''};
 }
 function place(d,v,shop){
   const x=shop?v.destination:d.selection;if(!x)return '';
   const loc=d.destinations?.find(a=>a.id===x.destinationId);
   const pickup=(loc?.type||x.destinationType)==='pickup';
   const name=String(x.pargeShop||loc?.label||x.address||x.label||'').replace(/\s*(?:·\s*)?직수령$/,'').trim();
   if(!name)return '';
   const area=x.pargeRegion||'';
   const mark=pickup?logo({name,logo:loc?.logoUrl||x.logoUrl},'pickup-mark'):
     (loc?.type==='dodosi'||x.destinationType==='dodosi'||/도도시|dodosi/i.test([x.carrier,x.destinationId].join(' ')))?u.deliveryMark:'';
   return '<span class="inline-place">'+mark+'<span>'+e(name)+'</span>'+(area?'<span class="place-area">'+e(area)+'</span>':'')+'</span>';
 }
 const sellerFace=(v,id)=>btn('contact:'+id,logo({name:v.name,logo:v.logoUrl||v.contact?.logoUrl})+cell(e(v.name)),
   'seller-face','aria-haspopup="dialog" aria-label="'+e(v.name)+' 연락하기"');
 function rowsFor(d,shop,index){
   const byId=new Map((d.items||[]).map(it=>[it.id,it]));
   return (shop?d.buyers:d.vendors||[]).map((v,i)=>{
     const [stage,label,tone]=status(v,d,shop);
     const lines=(v.items||[]).map(it=>line({...byId.get(it.id),...it}));
     const total=v.totals?.totalAmount??v.totals?.auctionAmount??lines.reduce((n,l)=>n+(l.item.soldAmount||0),0);
     return {id:index+'-'+i,v,lines,stage,label,tone,total,stop:place(d,v,shop),d};
   });
 }
 function representative(lines,query){
   const plain=value=>norm(value).replace(/-/g,'');
   const term=plain(query);
   if(!term||lines.length<2)return 0;
   const exact=lines.findIndex(l=>plain(l.code)===term);
   if(exact>=0)return exact;
   return Math.max(0,lines.findIndex(l=>[l.code,l.morph,l.note,l.item?.name].some(v=>plain(v).includes(term))));
 }
 function receipt(r,shop,shared,query){
   const {lines,v,total,stage,label,tone,id,stop,d}=r;
   const index=shop?representative(lines,query):0;
   const amount=won(total),open='details:'+id,first=lines[index]||{code:''};
   if(shop)return compactSale({line:first,count:lines.length,name:e(v.name),phone:e(tel(v.phone)),value:amount,place:stop,status:label,tone,stage,
     photoAction:'photo:'+id+':'+index,detailAction:open,desc:e(lines.map(l=>l.code).join(' ')),history:true});
   const canPay=!d.readOnly&&!paid(v)&&!reported(v)&&!v.changePending&&(!d.submittedAt||!v.payment?.method||
     v.payment.method==='bank_transfer'||v.payment.cardPaymentUrl);
   const action=canPay?btn('pay:'+id,!d.submittedAt?'수령지 선택':v.payment?.method==='card'?'카드 결제':v.payment?.method?'입금하기':'결제 방법 선택','mini-pay'):
      reported(v)?btn('wait:'+id,chip(label,tone),'od-status'):chip(label,tone);
   const head='<div class="feed-line feed-seller">'+sellerFace(v,id)+btn(open,'<strong class="feed-cost">'+amount+'</strong>'+chevron,'feed-amount',
     'aria-label="'+e(v.name)+' '+amount+' 상세 내역"')+'</div>';
   const items=map(lines,(l,k)=>{
     const details=[l.sex,l.weight].filter(Boolean).map(e).join(' ');
     const info='<strong>'+e(l.morph)+'</strong>'+(details?'<span>'+details+'</span>':'');
     return '<div class="feed-lot">'+btn('photo:'+id+':'+k,thumbWithNumber(l)+'<span class="feed-traits">'+info+'</span>','feed-animal',
       'aria-label="'+e(l.code)+' '+e(l.morph)+' 개체 사진과 정보"')+(k?'':action)+'</div>';
   });
   return '<div class="feed-purchase">'+head+items+(stop&&!shared?btn(open,stop,'feed-place','aria-label="'+e(v.name)+' 수령 정보 보기"'):'')+'</div>';
 }
 // Only these non-editable lists use delegated events. Reconcile by round
 // and action, so typing in search never flashes every unchanged photo.
 function syncResults(box,fresh){
   const key=node=>node.classList.contains('pet-grid')?'grid':node.dataset.receipt!=null?'round:'+node.dataset.receipt:
     node.className+'|'+(node.dataset.cmd||node.querySelector('[data-cmd]')?.dataset.cmd||'');
   const stale=new Set(box.children),live=new Map([...stale].map(node=>[key(node),node]));
   const wanted=new Set([...fresh.children].map(key));
   for(const node of stale)if(!wanted.has(key(node))||live.get(key(node))!==node)node.remove();
   let after=null;
   for(const node of [...fresh.children]){
     const id=key(node),old=live.get(id);
     let use=node;
     if(old){
       live.delete(id);
       if(old.matches('.receipt-feed,.pet-grid')&&old.className===node.className&&old.getAttribute('aria-label')===node.getAttribute('aria-label')){
         syncResults(old,node);use=old;
       }else{
         const images=old.querySelectorAll('img');
         node.querySelectorAll('img').forEach((img,i)=>{
           if(images[i]?.hasAttribute('data-loaded')&&images[i].getAttribute('src')===img.getAttribute('src'))img.dataset.loaded='';
         });
         if(old.isEqualNode(node))use=old;
       }
       if(use!==old)old.remove();
     }
     const position=after?after.nextElementSibling:box.firstElementChild;
     if(use!==position)box.insertBefore(use,position);
     after=use;
   }
 }
 function groupCard(g,shop,q){
   const {round:r,rows,index,d}=g,at=day(date(r)),program=e(title(r)),count=q.limit.get(roundId(r))||3;
   const remaining=rows.length-count,shown=rows.slice(0,count);
   const head=btn('round:'+index,'<strong>'+e(at)+'</strong><span>'+program+'</span>'+chevron,
     'feed-day','aria-label="'+e(at)+' '+program+' 회차 보기"');
   const reveal=remaining>0?btn('more:'+index,(remaining>10?'10건 더 보기':'나머지 '+remaining+'건 보기')+ic('down',16),'feed-more'):
      count>3?btn('fold:'+index,'접기'+ic('up',16),'feed-more'):'';
   const share=!shop&&rows.length>1&&rows[0].stop&&rows.every(r=>r.stop===rows[0].stop);
   const shared=share?btn('details:'+rows[0].id,rows[0].stop+chevron,'feed-place feed-common','aria-label="'+e(at)+' 수령지 확인"'):'';
   const balance=shop&&owes(settlement(d))?btn('balance:'+index,'정산'+chevron,'feed-statement','aria-label="'+e(at)+' 정산 보기"'):'';
   const sum=rows.length>1?' &ensp;'+(rows.some(r=>!r.stop)?'낙찰 합계':'결제 합계')+' <strong>'+won(rows.reduce((n,r)=>n+r.total,0))+'</strong>':'';
   const lots=rows.reduce((n,r)=>n+r.lines.length,0);
   const foot=sum||balance?'<div class="feed-totals"><span>'+lots+'마리'+sum+'</span>'+balance+'</div>':'';
   return '<section class="surface receipt-feed" data-receipt="'+index+'" aria-label="'+e(at)+' '+program+'">'+head+
      map(shown,r=>receipt(r,shop,share,q.term))+shared+reveal+foot+'</section>';
 }
 function petGrid(groups,limit){
   const cards=groups.flatMap(g=>g.rows.flatMap(r=>r.lines.map((l,k)=>({r,k,l}))));
   const items=map(cards.slice(0,limit),({r,k,l})=>{
     const shot=l.image?photo(l,'pet-shot'):'<span class="photo pet-shot blank-pet">'+ic('photo',25)+'사진 없음</span>';
     const head=e(l.morph||l.code),stamp=day(date(selected(r.d)));
     return btn('photo:'+r.id+':'+k,shot+'<span class="pet-label"><strong>'+head+'</strong><span>'+e(r.v.name)+'</span>'+
       '<span class="pet-date">'+e(stamp)+'&ensp;'+e(l.code)+'</span>'+
       (paid(r.v)?'':'<span class="pet-state">'+e(r.label)+'</span>')+'</span>','pet-entry',
       'aria-label="'+e([r.v.name,l.code,l.morph,stamp,r.label].join(' '))+' 사진과 정보"');
   });
   return '<div class="pet-summary"><span role="status" class="pet-count">'+cards.length+'마리</span></div>'+
     (items?'<div class="pet-grid">'+items+'</div>':empty('표시할 개체가 없어요'))+
     (cards.length>limit?btn('pets-more','개체 더 보기'+ic('down',16),'feed-more'):'');
 }
 function filters(q,shop,n){
   const items=shop?{all:'전체',action:'확인 필요',waiting:'대기',paid:'완료'}:{all:'전체',open:'진행 중',paid:'결제 완료'};
   return '<div class="activity-filters" role="group" aria-label="내역 필터">'+map(Object.entries(items),([id,text])=>btn('filter:'+id,text+
     (id===(shop?'action':'open')?'<span class="feed-count">'+(n||'')+'</span>':''),'','aria-pressed="'+(q.only===id)+'"'))+'</div>';
 }
 function contact(r,chat=true){
   const p=r.v.phone||r.v.contact?.phone||r.lines[0]?.item?.inquiry?.phone||'',href=scope.CreoCheckoutActions.phoneHref(p);
   const call=href?'<a class="row od-row" href="'+e(href)+'">'+u.spot('phone')+cell('전화하기',e(tel(p)))+chevron+'</a>':'';
   const kakao=r.v.contact?.kakaoUrl||r.lines[0]?.item?.inquiry?.kakaoUrl;
   const link=/^https:\/\/(?:pf|open)\.kakao\.com\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(kakao||'')?
      '<a rel="noopener noreferrer" class="row od-row" target="_blank" href="'+e(kakao)+'">'+
      '<img alt="" class="od-kakao" width="28" height="28" src="'+base+'media/kakaotalk.png">'+cell('카카오톡')+chevron+'</a>':'';
   return (chat&&scope.OngTalk?row('talk:'+r.id,'text','대화하기'):'')+call+link;
 }
 function prices(r){
   const p=r.v.payment||{},tot=r.v.totals||{};
   return pair('낙찰금',won(tot.auctionAmount))+(tot.discountAmount?pair(e(tot.discountLabel||'할인'),'−'+won(tot.discountAmount)):'')+
    pair('배송비',won(tot.shippingAmount))+(tot.shippingSupportAmount?pair('배송비 지원',won(tot.shippingSupportAmount)):'')+
    pair(paid(r.v)?'결제 완료':'합계',won(r.total),'sum')+(p.confirmedAmount&&!paid(r.v)?pair('결제한 금액',won(p.confirmedAmount)):'');
 }
 function canView(r,item){
   const view=scope.CreoCheckoutItemView;
   return r.lines.length>1||view.pictures(item,location.origin).length||view.parentDetails(item).length;
 }
 function lots(r,thread){
   return map(r.lines,(l,k)=>{
     const body=thumbWithNumber(l)+cell(e(l.morph),e([l.sex,l.weight].filter(Boolean).join(' ')))+
       '<strong>'+won(l.item.soldAmount)+'</strong>';
     if(thread&&!canView(r,l.item))return '<div class="row od-row">'+body+'</div>';
     return btn(thread?'chat-item:'+k:'photo:'+r.id+':'+k,body,'row od-row');
   });
 }
 function details(r,shop){
   return '<section class="surface od-summary">'+(shop?row('contact:'+r.id,'phone',r.v.name,tel(r.v.phone)):sellerFace(r.v,r.id))+
    prices(r)+(r.stop?pair('수령지',r.stop):'')+'</section><section class="surface">'+lots(r,false)+'</section>';
 }

 function make(){
   let o,shop,zone,viewer,selectedId='',all=[],groups=[],current=[],pending=false,revision=0,focusKey='',failed=false;
   // Search and scroll belong to a single authenticated round and a single
   // list. The album should never inherit a filter from the payment history.
   const cache=new Map(),lists=new Map(),positions=new Map();
   const isFeed=tab=>shop?tab==='sales':tab==='pets'||tab==='list';
   function query(tab){
     if(!lists.has(tab))lists.set(tab,{term:'',only:'all',limit:new Map(),pets:10,node:null});
     return lists.get(tab);
   }
   function discardLists(){
     lists.clear();positions.clear();
   }
   let q;
   const options=()=>{
     const now=selected(o.data),allowed=(o.roundPicker.choices()||[]).map(v=>({...v,channelId:v.channelId||now.channelId}));
     return [now,...allowed.filter(v=>roundId(v)!==selectedId)];
   };
   function compose(){
     for(const item of lists.values())item.node=null;
     const allow=new Set(options().map(roundId));
     for(const k of cache.keys())if(!allow.has(k))cache.delete(k);
     const rounds=[o.data,...cache.values()];
     groups=rounds.map((d,index)=>({round:selected(d),index,d,rows:rowsFor(d,shop,index)}));
     current=groups[0].rows;
     all=groups.flatMap(g=>g.rows);
   }
   function visible(){
     const term=norm(q.term).replace(/-/g,'');
     return groups.map(g=>({...g,rows:g.rows.filter(r=>{
       if(q.only!=='all'&&zone!=='pets'&&r.stage!==q.only)return false;
       return !term||norm([r.v.name,r.v.phone,g.round.name,...r.lines.flatMap(l=>[l.code,l.morph,l.note,l.item.name])].join(' ')).replace(/-/g,'').includes(term);
     })})).filter(g=>g.rows.length||!q.term&&q.only==='all'&&shop&&owes(settlement(g.d)));
   }
   const nextRounds=()=>options().slice(1).filter(r=>!cache.has(roundId(r))&&r.itemCount!==0);
   function results(){
     const rows=visible(),pets=zone==='pets',more=nextRounds().length;
     const blank=q.term?'검색 결과가 없어요':q.only!=='all'?'해당하는 거래가 없어요':shop?'아직 판매내역이 없어요':'아직 낙찰내역이 없어요';
     const add=more?btn('older',pending?'불러오는 중…':failed?'이전 방송 다시 불러오기':'이전 방송 더 보기'+ic('down',16),
      'feed-more od-older',pending?'disabled':''):'';
     return (pets?petGrid(rows,q.pets):rows.length?map(rows,g=>groupCard(g,shop,q)):empty(blank))+add;
   }
   function feed(){
     const pets=zone==='pets',label=pets?'내 개체':shop?'판매내역':'낙찰내역';
     const n=all.filter(r=>r.stage===(shop?'action':'open')).length;
     return '<div class="wrap activity-list '+(pets?'frame-pets':'frame-archive')+'">'+
       frameLead(label,pets?'album':shop?'bank':'won','','','activity-title')+
       field('history',shop?'낙찰자, 전화번호, 개체번호':'업체, 모프, 개체번호',q.term)+(pets?'':filters(q,shop,n))+
       '<div id="activity-results">'+results()+'</div></div>';
   }
   async function older(chat=false){
     if(pending)return;
     const tasks=(chat?chatRounds():nextRounds()).slice(0,3),id=revision;
     pending=true;failed=false;refreshList();
     const more=el('[data-cmd="chat-older"]');
     if(more){more.disabled=true;more.textContent='불러오는 중…'}
     const results=await Promise.allSettled(tasks.map(async r=>{
       const api=scope.CreoCheckoutClient.createClient({location,apiOrigin:o.client.apiOrigin,endpoint:'/api/platform/'+(shop?'vendor-checkout':'buyer-shipping'),shortPrefix:shop?'v':'s',retries:1});
       api.setRound(r.key);
       const data=await api.request(shop?'?event='+encodeURIComponent(r.channelId):'');
       if(roundId(selected(data))!==roundId(r))throw Error('회차를 다시 선택해 주세요.');
       return data;
     }));
     if(id!==revision)return;
     // Commit the contiguous prefix in menu order. A failed middle round is
     // the first retry, regardless of which response arrived first.
     for(const [index,result] of results.entries()){
       if(result.status!=='fulfilled'){failed=true;break}
       cache.set(roundId(tasks[index]),result.value);
     }
     pending=false;compose();
     if(more?.isConnected){more.disabled=false;more.textContent=failed?'지난 방송 다시 불러오기':'지난 방송 더 보기'}
     if(zone==="chat"&&!scope.OngTalk?.busy?.()&&!el('#drawer')?.open)draw();else refreshList();
   }
   function loadOlder(chat=false){
     const id=revision;
     void older(chat).catch(()=>{
       if(id!==revision)return;
       pending=false;failed=true;notify('지난 방송을 다시 불러와 주세요.');
     });
   }
   function refreshList(){
     const box=el('#activity-results');
     if(!box)return;
     const template=document.createElement('template');
     template.innerHTML=results();
     syncResults(box,template.content);
     const badge=el('.feed-count');if(badge)badge.textContent=all.filter(r=>r.stage===(shop?'action':'open')).length||'';
   }
   function input(node){
     if(node.dataset.search==='history'){q.term=node.value;q.pets=10;refreshList()}
     else if(zone==='chat')scope.OngTalk?.input(node);
     else currentView().input?.(node);
   }
   const currentView=()=>shop?scope.OngSeller:scope.OngBuyer;
   function update(next){
     o=next;shop=!!o.data.vendor;
     const k=roundId(selected(o.data));
     if(!zone)zone=location.hash==='#chat'?'chat':shop?'sales':location.hash==='#items'||o.data.readOnly?'list':'jobs';
     if(k!==selectedId){
       selectedId=k;revision++;pending=false;failed=false;cache.clear();discardLists();focusKey='';
       viewer?.clear();currentView().reset?.();scope.OngTalk?.reset?.();
     }
     q=query(zone);compose();draw();
   }
   function chatRounds(){
     return nextRounds().filter(r=>!date(r)||Date.parse(date(r)+'T00:00:00+09:00')>=Date.now()-30*86400000);
   }
   function ctx(){
     return {...o,shop,zone,olderTalk:()=>loadOlder(true),moreTalk:()=>chatRounds().length>0,follow:(type,r,b)=>action(type+":"+r.id+":0",b),current,all,focusKey,groups,go,draw,refreshList,receipt,details,prices,lots,showPhoto,contact,sellerFace,settlement,owes,paid,reported,place,date:date(groups[0].round)};
   }
   function draw(){
     const d=o.data,v=d.vendor||d.buyer,model=ctx(),view=currentView(),count=current.filter(r=>r.stage===(shop?'action':'open')).length;
     const inbox=zone==='chat'&&scope.OngTalk;
     const retained=isFeed(zone)&&q.node;
     const screen=inbox?scope.OngTalk.page(model):isFeed(zone)?{body:retained?'':feed()}:view.page(model);
     const incomplete=!!view.incomplete?.(model);
     const name=v.name||v.manager||'내 정보';
     if(!page({role:shop?'shop':'buyer',zone,name,logo:v.logoUrl,todo:count+Number(!shop&&incomplete),profile:incomplete,
       messages:scope.OngTalk?.unread?.()||0,date:zone==='me'?'':day(model.date)||'방송 선택',body:screen.body,bottom:screen.bottom,
       guideExpired:()=>{if(incomplete&&!shop&&['jobs','me'].includes(zone))draw()},
       action,input,persist:true,retained,key:selectedId+':'+zone+':'+(screen.key||''),onDismiss:()=>view.dismiss?.()}))return;
     q.node=null;
     screen.ready?.();
     if(!inbox)scope.OngTalk?.background?.(model);
   }
   function go(next,id=''){
     const moving=next!==zone;
     if(moving){
       const inside=el('.inside');
       if(inside&&(isFeed(zone)||zone==='chat'))positions.set(zone,inside.scrollTop);
       if(isFeed(zone)&&!pending)q.node=el('.activity-list');
       q=query(next);
     }
     focusKey=id;zone=next;draw();
     if(moving&&!id&&positions.has(next)){
       const inside=el('.inside');
       if(inside)inside.scrollTop=positions.get(next);
     }
   }
   async function choose(r){
     if(roundId(r)===selectedId)return true;
     u.closeSheet();
     return o.roundPicker.choose(r);
   }
   async function activate(r){
     if(!r)return null;
     if(r.d===o.data)return r;
     if(!await choose(selected(r.d)))return null;
     return current.find(row=>(row.v.key||row.v.id)===(r.v.key||r.v.id));
   }
   function showPhoto(r,index,b,noPhoto){
     const l=r?.lines[index];if(!l)return;
     const it=l.item,V=scope.CreoCheckoutItemView;
     if(canView(r,it)){
       viewer=viewer||V.createViewer({document,origin:location.origin});
       viewer.open(it,b,null,r.lines.map(line=>line.item));
     }else if(noPhoto)noPhoto();
     else sheet(l.code||'개체 정보','<section class="surface od-summary">'+pair('모프',e(l.morph))+
       (l.sex?pair('성별',e(l.sex)):'')+(l.weight?pair('무게',e(l.weight)):'')+pair('낙찰가',won(it.soldAmount))+
       (l.note?pair('비고',e(l.note)):'')+'</section>');
   }
   async function openDates(upcoming){
     const history=map(options(),(r,i)=>row('date:'+i,'cal',title(r),day(date(r)),i?chevron:ic('tick',22)));
     if(shop)return sheet('방송 선택',history);
     sheet('달력','<div class="od-calendar">'+history+'</div>');
     const host=u.el('.od-calendar');
     try{
       await import(base+'calendar.js?v='+u.version);
       if(host?.isConnected)scope.OngCalendar.open(host,o.data.broadcastCalendar,history,upcoming);
     }catch{if(host?.isConnected)notify('방송 일정을 불러오지 못했어요.')}
   }
   async function action(cmd,b){
     const [type,k,extra]=cmd.split(':'),r=all.find(row=>row.id===k);
     if(type==='upcoming'&&!shop)return openDates(true);
     if(type==='dock'){
       if(k===zone&&!scope.OngTalk?.busy?.()&&!el('#drawer')?.open)return;
       if(scope.OngTalk?.busy?.())scope.OngTalk.leave();
       if(k==='dates')return openDates(false);
       if(shop&&['jobs','list','me'].includes(k))return currentView().route(k,ctx());
       return go(k);
     }
     if(type==='date'){const it=options()[k];if(!it)return;u.closeSheet();return choose(it)}
     if(type==='older')return loadOlder();
     if(type==='pets-more'){q.pets+=10;return refreshList()}
     if(type==='filter'){q.only=k;return draw()}
     if(type==='more'||type==='fold'){
       const key=roundId(groups[k].round);q.limit.set(key,type==='more'?(q.limit.get(key)||3)+10:3);return refreshList();
     }
     if(type==='photo')return showPhoto(r,Number(extra),b);
     if(type==='round'){
       const it=groups[k];if(!it||!await choose(it.round))return;
       if(!shop&&!o.data.readOnly)return go('jobs');
       return sheet(title(it.round),'<section class="surface od-summary">'+pair('방송일',day(date(it.round)))+
          pair('개체',current.reduce((n,r)=>n+r.lines.length,0)+'마리')+pair('낙찰 합계',won(current.reduce((n,r)=>n+r.v.totals.auctionAmount,0)))+'</section>'+
          (shop?row('filing','note','양도·양수 신고 내역'):'')+(shop&&owes(settlement(o.data))?row('balance:0','bank','정산'):''));
     }
     if(type==='wait')return sheet(r?.label||'확인 중','<p class="od-hint">방송 중에는 업체 확인이 늦어질 수 있어요.</p>'+
       (r?row('contact:'+r.id,'phone',r.v.name+' 연락하기'):''));
     if(type==='contact'&&r)return sheet(r.v.name,contact(r)||empty('등록된 연락처가 없어요'));
     if(type==='talk'){
       const active=await activate(r);if(active)go('chat',active.id);return;
     }
     if(zone==='chat'&&scope.OngTalk?.handles(cmd))return scope.OngTalk.action(cmd,b,ctx());
     if(type==='pay'){const active=await activate(r);if(active)go('jobs',active.id);return}
     if(type==='balance'){
       const g=groups[k];if(!g||!await choose(g.round))return;
       return currentView().balance(ctx());
     }
     if(type==='details'&&r){
       const active=await activate(r);
       if(active)return currentView().details(active,ctx());
       return;
     }
     if(type==='filing'||type==='documents'){
       u.closeSheet();
       const launch=document.querySelector('#transfer-register [data-open-register]');
       if(launch){launch.dataset.start=type==='filing'&&!shop?'edit':'documents';launch.click();delete launch.dataset.start}
       return;
     }
     return currentView().action(cmd,b,ctx());
   }
   const busy=()=>!!(viewer?.isOpen()||el('#drawer')?.open||scope.OngTalk?.busy?.()||document.querySelector('dialog.transfer-register-dialog[open]'));
   function resume(next){
     if(!shop||!o)return;
     if(next!==zone||zone==='chat')go(next);
     else scope.OngTalk?.background?.(ctx());
   }
   return {update,busy,refreshList,draw,resume,filingUpdated(data){if(o?.data===data&&['jobs','me'].includes(zone)&&u.active())draw()},reset(){revision++;viewer?.clear();cache.clear();discardLists();selectedId=zone='';u.reset();scope.OngTalk?.reset?.()}};
 }
 scope.OngTrades=make();
})(window);
