'use strict';
// The checkout is the authority for both participants and accessible broadcasts.
// The browser never selects an alert recipient or sends chat text to Aligo.
(function(scope){
 const u=scope.OngMobile;if(!u)return;
 const {e,btn,icon,ic,cta,map,cell,small,chevron,field,logo,photo,frameLead,stageArt,won,tel,day,empty,el,norm}=u;
 const query={term:'',filter:'all',limit:12};
 const label={all:'전체',unread:'안 읽음',new:'새 대화'};
 const dayMs=86400000,clock=ms=>new Date(ms).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
 const count=value=>Array.from(value.normalize('NFC').replace(/[^\p{L}\p{N}]/gu,'')).length;
 const key=d=>JSON.stringify([d.channel?.id,d.round?.key]);
 const allRooms=new Map();
 const later=new Map();
 let context,active,serial=0,token=0,liveTimer,clockTimer,loadTimer,lastKey;
 let busy=false,failed=false,items=[],lastFocus='';
 const isCurrent=c=>!!c&&context===c&&u.active()&&u.state().zone==='chat';
 const post=(c,d,action,params={})=>c.client.request('/talk',{event:d.channel.id,round:d.round.key,action,...params});
 const roundDate=r=>u.roundDate(r.d.round);
 const date=r=>day(roundDate(r));
 const when=(ts)=>Math.floor((Date.now()+32400000)/dayMs)===Math.floor((ts+32400000)/dayMs)?clock(ts):
   new Date(ts).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric'});
 const unread=()=>Array.from(allRooms.values()).reduce((n,c)=>n+c.reduce((m,r)=>m+(r.unread||0),0),0);
 const available=r=>r.d?.channel?.id&&r.d?.round?.key;
 function roomOf(r){
   return allRooms.get(key(r.d))?.find(room=>r.lines.some(l=>room.items.includes(l.item.id)));
 }
 // The notification only hints at a room already granted by the current checkout.
 // Consume once so that closing the conversation or refreshing the list stays put.
 function notificationTarget(address){
   const ids=address?.hash==='#chat'?new URLSearchParams(address.search).getAll('thread'):[];
   let requested=ids.length===1&&/^[a-f0-9]{64}$/.test(ids[0])?ids[0]:'';
   return rows=>{
     const id=requested;requested='';
     return id?rows.find(row=>roomOf(row)?.id===id):undefined;
   };
 }
 const takeNotification=notificationTarget(scope.location);
 function badge(){
   const n=unread(),text=n>99?'99+':String(n);
   for(const selector of ['#journey','#drawer']){
     const b=el(selector+' .deck-nav [data-cmd="dock:chat"]');
     if(!b)continue;
     const counter=b.querySelector('.frame-counter');
     if(!n)counter?.remove();
     else if(counter)counter.textContent=text;
     else b.querySelector('.nav-icon')?.insertAdjacentHTML('beforeend','<span class="frame-counter" aria-hidden="true">'+text+'</span>');
     b.setAttribute('aria-label',n?'대화 미확인 '+n+'건':'대화');
   }
 }
 function filterLine(){
   return '<div class="activity-filters" role="group" aria-label="대화 필터">'+map(Object.keys(label),k=>
     btn('chat-filter:'+k,label[k],'','aria-pressed="'+(query.filter===k)+'"'))+'</div>';
 }
 function rowFor({r,v},shop){
   const name=e(r.v.name),code=e(r.lines[0]?.code||'')+(r.lines.length>1?' 외 '+(r.lines.length-1):'');
   const where='<span class="activity-meta">'+e(date(r))+' &ensp;'+code+'</span>';
   const avatar=shop?photo(r.lines[0]):logo({name:r.v.name,logo:r.v.logoUrl||r.v.contact?.logoUrl});
   const n=Number.isSafeInteger(v.unread)&&v.unread>0?v.unread:0;
   const wait=n?'<span class="unread-mark" role="img" aria-label="안 읽은 메시지 '+n+'개">'+(n>99?'99+':n)+'</span>':'';
   const text=e(v.preview||u.roundName(r.d.round.name||r.d.channel.name,roundDate(r))||'방송');
   const time=v.lastAt?'<span class="last-time">'+e(when(v.lastAt))+'</span>':'';
   const tail=time||wait?'<span class="room-tail">'+time+wait+'</span>':'';
   return btn('chat-open:'+r.id,avatar+'<span class="room-copy"><span class="room-head"><strong>'+name+'</strong>'+where+
     '</span><span class="room-preview">'+text+'</span></span>'+tail,
     'activity-room'+(!v.open?' archived-room':'')+(n?' unread':'')+(v.count?'':' new-room'));
 }
 function results(c){
   const find=norm(query.term);
   items=c.all.map(r=>({r,v:roomOf(r)})).filter(x=>x.v&&(x.v.open||x.v.count));
   const rows=items.filter(({r,v})=>
     (query.filter==='all'||query.filter==='unread'&&v.unread||query.filter==='new'&&v.open&&!v.count)&&
     (!find||norm([r.v.name,r.v.phone,r.d.round.name,v.preview,...r.lines.map(l=>l.code)].join(' ')).includes(find)));
   rows.sort((a,b)=>b.v.lastAt-a.v.lastAt||b.v.closesAt-a.v.closesAt);
   const current=rows.filter(x=>x.v.open&&x.v.count),fresh=rows.filter(x=>x.v.open&&!x.v.count),past=rows.filter(x=>!x.v.open);

   function section(data,title,kind){
     if(!data.length)return '';
     const top=title?'<div class="archive-heading"><h3>'+title+'</h3>'+(!kind?'<span>읽기 전용</span>':'')+'</div>':'';
     return '<section class="surface activity-surface '+(kind||'past-rooms')+'">'+top+
       map(data.slice(0,query.limit),x=>rowFor(x,c.shop))+'</section>';
   }
   const none=find?'검색 결과가 없어요':query.filter==='unread'?'안 읽은 대화가 없어요':query.filter==='new'?'시작할 대화가 없어요':'낙찰 후 7일간 대화할 수 있어요';
   const more=Math.max(current.length,fresh.length,past.length)>query.limit;
   return section(current,'','open-rooms')+section(fresh,'대화 시작하기','new-rooms')+section(past,'지난 대화','')+
     (more?btn('chat-more','더 보기'+chevron,'quietlink chat-all'):'')+
     (!rows.length&&!busy&&!failed?empty(none):'')+
     (failed?btn('chat-refresh','다시 불러오기','quietlink chat-all'):!rows.length&&busy?'<p class="deck-status" role="status">대화를 불러오고 있어요</p>':'')+
     (c.moreTalk?.()?btn('chat-older','지난 방송 더 보기'+chevron,'quietlink chat-all'):'');
 }
 function refresh(c){
   if(!isCurrent(c))return;
   const box=el('#talk-index');
   if(box)box.innerHTML=results(c);
   badge();
 }
 function input(node){
   if(node.id==='reply-input'){
     requestAnimationFrame(()=>showDraftEnd(node));
     return updateSend();
   }
   if(node.dataset.search!=='talk')return;
   query.term=node.value;query.limit=12;refresh(context);
 }
 async function list(c,open=true,force=false){
   if(!isCurrent(c)||active)return;
   const generation=++token;
   clearTimeout(loadTimer);busy=true;failed=false;
   const omit=Date.now()-30000,queue=c.groups.filter(g=>g.rows.some(available)&&(!later.has(key(g.d))||later.get(key(g.d))<omit||force));
   try{
     for(const g of queue){
       if(!isCurrent(c)||generation!==token)break;
       const res=await post(c,g.d,'list');
       if(generation!==token||!isCurrent(c))return;
       allRooms.set(key(g.d),res.rooms);later.set(key(g.d),Date.now());
       refresh(c);
     }
   }catch{if(isCurrent(c))failed=true}
   finally{
     if(generation===token&&isCurrent(c)){
       busy=false;refresh(c);
       const linked=open&&!failed&&takeNotification(c.current);
       if(linked&&!c.focusKey)await enter(c,linked);
       else if(open&&c.focusKey&&c.focusKey!==lastFocus){
         lastFocus=c.focusKey;
         const r=c.current.find(x=>x.id===c.focusKey);
         if(r&&roomOf(r))await enter(c,r);
         else if(!failed)u.notify('이 거래의 대화 기간이 끝났어요.');
       }
       if(!active)loadTimer=setTimeout(()=>{if(isCurrent(c)&&!document.hidden)list(c,false,true)},30000);
     }
   }
 }
 function page(c){
   // A cached home badge can be older than the newest message on entry.
   if(!isCurrent(context))later.delete(key(c.data));
   context=c;
   if(!c.focusKey)lastFocus='';
   busy=true;
   const id=key(c.data);
   if(lastKey!==id){lastKey=id;query.term='';query.filter='all';query.limit=12}
   const body='<div class="wrap activity-list frame-archive chat-list">'+frameLead('대화','talk','','','activity-title')+
     field('talk',c.shop?'낙찰자, 개체번호, 최근 대화':'업체, 개체번호, 최근 대화',query.term)+filterLine()+
     '<div id="talk-index">'+results(c)+'</div></div>';
   return {body,key:'talk',ready:()=>u.onActive(()=>list(c))};
 }
 const photosPicker=()=>`<input type="file" id="attach-files" accept="image/jpeg,image/png,image/webp,image/avif" aria-label="사진 선택" hidden>
     <div class="picked" hidden></div>`;
 const photoButton=()=>btn('chat-attach',u.spot('photo'),'add-image','aria-label="사진 첨부" title="사진 첨부"');
 const deadlineText=()=> '낙찰 후 7일간';
 const M={MAX_TEXT:500,MIN_TEXT:10};
 const composeBox=(cmd,id,placeholder,label,period)=>`<div class="composer">
     ${btn('chat-jump','<span></span>'+ic('down',18,2),'jump-chat','hidden aria-label="최근 메시지 보기"')}
     ${photosPicker()}<div class="compose">${photoButton()}<textarea id="${id}" rows="1" autocomplete="off" aria-label="${placeholder}" placeholder="${placeholder}" aria-describedby="chat-note" maxlength="${M.MAX_TEXT}"></textarea>
      ${btn(cmd,'<svg width="22" height="22" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 11.5 12 4.5 19 11.5M12 5V20"/></svg><span data-clock></span>','send','data-send disabled aria-label="'+e(label)+'" title="'+e(label)+'" aria-describedby="chat-note"')}</div>
     <div class="chat-info"><span id="chat-note">공백·기호 제외 ${M.MIN_TEXT}자 이상</span><span class="attach-status" role="status"></span><span class="chat-deadline">${deadlineText(period)}</span></div>
   </div>`;
 function pictureButtons(list,room,role){
   let prior;
   return map(list,m=>{
     const at=when(m.at),thumb=m.photo?'<div class="received-images">'+btn('chat-picture:'+m.no,u.spot('photo')+'<span>사진 보기</span>','chat-image od-chat-photo','aria-label="사진 크게 보기"')+'</div>':'';
     const badge=m.mine?'<span class="unread-one" role="img" aria-label="상대방이 아직 읽지 않음" '+(room.readUntil>=m.no?'hidden':'')+'>1</span>':'';
     const start=!prior||prior.mine!==m.mine||m.at-prior.at>180000;prior=m;
     const meta='<span class="chat-time">'+badge+e(at)+'</span>';
     return '<div data-line="'+m.no+'" class="bubble'+(m.mine?' own':'')+(start?' starts':'')+'">'+
       '<div class="chat-text">'+thumb+'<p aria-label="'+(m.mine?'나':e(role))+', '+e(m.text)+'">'+e(m.text)+'</p></div>'+meta+'</div>';
   });
 }
 const dialog=()=>el('#drawer');
 const $=selector=>dialog().querySelector(selector);
 const alive=x=>!!x&&x===active&&x.seq===serial&&isCurrent(x.c);
 function updateSend(){
   const x=active,box=$('#reply-input'),send=$('[data-send]');
   if(!alive(x)||!box||!send)return;
   const n=count(box.value),sec=Math.max(0,Math.ceil((x.until-Date.now())/1000));
   send.disabled=!!(x.pending||x.loading||sec||n<10||!x.room.open);
   send.dataset.waiting=String(!!sec);
   send.querySelector('svg').hidden=!!sec;
   send.querySelector('svg').style.display=sec?'none':'';
   send.querySelector('[data-clock]').textContent=sec?String(sec):'';
   send.setAttribute('aria-label',sec?sec+'초 후 보내기':'메시지 보내기');
   $('#chat-note').textContent=sec?'다음 전송까지 '+sec+'초':n>0&&n<10?(10-n)+'자 더 입력해 주세요':n>=10?Array.from(box.value).length+' / 500자':'공백·기호 제외 10자 이상';
   box.disabled=!!x.pending;
 }
 function feedback(t){
   const msg=$('.attach-status')||$('.chat-message');
   if(msg)msg.textContent=t||'';
 }
 function setRoom(v){
   const x=active;if(!alive(x)||v.id!==x.room.id)return;
   const rooms=allRooms.get(key(x.r.d));
   const i=rooms.findIndex(row=>row.id===v.id);
   if(i>=0)rooms[i]=v;
   x.room=v;x.until=Date.now()+v.wait;
   if(isCurrent(x.c))refresh(x.c);else badge();
 }
 const lastAtBottom=box=>box.scrollHeight-box.clientHeight-box.scrollTop<32;
 function showDraftEnd(draft){
   // Resizing a textarea can leave its caret below its own scroll window.
   // Preserve selection, composition and edits made earlier in the message.
   if(!draft?.matches(':focus')||!draft.value||draft.selectionStart!==draft.value.length)return;
   if(draft.scrollTop+draft.clientHeight<draft.scrollHeight-1)draft.scrollTop=draft.scrollHeight;
 }
 function trackReadingPosition(x,timeline,draft){
   let follow=lastAtBottom(timeline);
   timeline.addEventListener('scroll',()=>{
     if(!alive(x))return;
     follow=lastAtBottom(timeline);
     if(follow){if($('.jump-chat'))$('.jump-chat').hidden=true;scheduleSeen(x)}
   },{passive:true});
   // Follow the latest reply across keyboard and attachment changes only
   // when the reader was already at the bottom.
   if(typeof ResizeObserver!=='undefined'){
     x.roomSize=new ResizeObserver(()=>{
       if(!alive(x))return;
       showDraftEnd(draft);
       if(!follow)return;
       timeline.scrollTop=timeline.scrollHeight;
       scheduleSeen(x);
     });
     x.roomSize.observe(timeline);
   }
 }
 const obscured=()=>!!el('.od-room-receipt[open],.od-big-photo[open]')||!!document.querySelector('dialog[open]');
 function scheduleSeen(x){
   if(!alive(x)||x.marking||document.hidden||!x.room.unread||!dialog().open||obscured())return;
   const area=$('.body');if(!area||!lastAtBottom(area))return;
   const last=$('.bubble:last-of-type');
   if(!last||Number(last.dataset.line)!==x.room.count||last.getBoundingClientRect().bottom>area.getBoundingClientRect().bottom+2)return;
   if(x.timer)return;
   x.timer=setTimeout(async()=>{
     x.timer=0;
     if(!alive(x)||!dialog().open||!last.isConnected||!lastAtBottom(area)||document.hidden||obscured())return;
     x.marking=true;
     try{
       const res=await post(x.c,x.r.d,'seen',{id:x.room.id,through:+last.dataset.line});
       if(alive(x)&&res.room.count>=x.room.count)setRoom(res.room);
     }catch{}finally{x.marking=false}
   },370);
 }
 function timeline(x,res,position){
   if(!alive(x)||res.room.id!==x.room.id||res.room.count<x.room.count)return;
   const was=x.room,first=!x.loaded,more=position==='more';
   const area=$('.body'),atEnd=lastAtBottom(area),top=area.scrollTop,height=area.scrollHeight;
   for(const m of res.messages)x.messages.set(m.no,m);
   if(first||more||res.messages[0]?.no===1)x.more=res.more;
   setRoom(res.room);x.loaded=true;
   const changed=first||more||was.count!==x.room.count||x.rendered!==x.room.count;
   const list=Array.from(x.messages.values()).sort((a,b)=>a.no-b.no);
   if(changed){
     const start='<div class="chat-subject">'+e(date(x.r))+'　'+e(x.r.lines.map(l=>l.code).join(', '))+'</div>';
     const moreBtn=x.more?btn('chat-before','이전 대화 보기','quietlink chat-all'):'';
     const intro=list.length?'':'<div class="room-start">'+stageArt('talk','empty')+small('거래에 관해 대화해 보세요')+'</div>';
     const system=x.r.v.payment?.status==='paid'?'<div class="od-pay-event">'+ic('tick',17)+'결제 완료　'+won(x.r.total)+'</div>':'';
     $('.od-topic').innerHTML=moreBtn+start+system+intro;
     $('.thread').innerHTML=pictureButtons(list,x.room,x.r.v.name);
     x.rendered=x.room.count;
     if(more)area.scrollTop=top+area.scrollHeight-height;
     else if(atEnd||first||position==='send')area.scrollTop=area.scrollHeight;
     else{area.scrollTop=top;const jump=$('.jump-chat');if(jump)jump.hidden=false}
   }else{
     for(const one of dialog().querySelectorAll('.unread-one'))one.hidden=+one.closest('[data-line]').dataset.line<=x.room.readUntil;
   }
   if(!x.room.open&&$('#reply-input'))$('.drawer>footer').innerHTML=closed();
   updateSend();scheduleSeen(x);
 }
 async function read(x,before=0){
   if(!alive(x)||x.fetching||x.pending)return;
   x.fetching=true;
   try{
     const res=await post(x.c,x.r.d,'read',{id:x.room.id,before});
     if(alive(x)){timeline(x,res,before?'more':'refresh');if(x.offline){feedback('');x.offline=false}}
   }catch(error){
     if(!alive(x))return;
     if([401,403,404].includes(error.status)){
       u.closeSheet();u.notify('이 거래의 대화를 다시 확인해 주세요.');allRooms.delete(key(x.r.d));return;
     }
     x.offline=true;feedback('연결을 다시 확인하고 있어요');
   }finally{
     x.fetching=false;
     clearTimeout(liveTimer);
     if(alive(x)&&x.room.open)liveTimer=setTimeout(()=>{if(!document.hidden)read(x)},x.offline?24000:8500);
   }
 }
 async function upload(file,x){
   if(!alive(x)||!file||x.pending||x.loading)return;
   x.loading=true;updateSend();feedback('사진 준비 중');
   let image;
   try{
     if(!/^image\/(jpeg|png|webp|avif)$/.test(file.type)||file.size>18*1024*1024)throw Error();
     image=await createImageBitmap(file);
     if(!image.width||!image.height)throw Error();
     const canvas=document.createElement('canvas');
     for(const edge of [1440,1080,840]){
       const factor=Math.min(1,edge/Math.max(image.width,image.height));
       canvas.width=Math.max(1,Math.round(image.width*factor));canvas.height=Math.max(1,Math.round(image.height*factor));
       const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
       ctx.drawImage(image,0,0,canvas.width,canvas.height);
       const src=canvas.toDataURL('image/jpeg',.8);
       if(!alive(x))return;
       if(src.length<=614400){
         x.photo=src;const pick=$('.picked');pick.hidden=false;
         pick.innerHTML='<img src="'+src+'" alt="첨부할 사진">'+icon('chat-remove','x','사진 제거');
         feedback('');return;
       }
     }
     throw Error();
   }catch{if(alive(x))feedback('다른 사진을 선택해 주세요')}
   finally{image?.close?.();x.loading=false;if(alive(x))updateSend()}
 }
 function dropPhoto(){
   if(active)active.photo='';
   if(!$('.picked'))return;
   $('.picked').replaceChildren();$('.picked').hidden=true;$('#attach-files').value='';
 }
 async function send(x){
   if(!alive(x)||x.pending||x.loading||x.until>Date.now()||!x.room.open)return;
   const input=$('#reply-input');if(!input||count(input.value)<10)return;
   if(!x.attempt||x.attempt.text!==input.value||x.attempt.photo!==x.photo)
     x.attempt={id:x.room.id,text:input.value,photo:x.photo,requestId:crypto.randomUUID()};
   x.pending=true;updateSend();feedback('전송 중');
   try{
     const res=await post(x.c,x.r.d,'send',x.attempt);
     if(!alive(x))return;
     x.attempt=null;input.value='';dropPhoto();feedback('');
     timeline(x,res,'send');
   }catch(error){
     if(alive(x)){
       feedback(error.status?error.message:'전송을 확인하지 못했어요. 다시 눌러 주세요.');
       if(error.status===429||error.status===409)setTimeout(()=>read(x),0);
     }
   }finally{x.pending=false;if(alive(x)){updateSend();if(!x.fetching) {clearTimeout(liveTimer);liveTimer=setTimeout(()=>{if(!document.hidden)read(x)},8500)}}}
 }
 function closed(){
   return '<div class="chat-ended" role="status"><strong>'+ic('clock',18)+'대화가 종료됐어요</strong><span>방송일로부터 30일간 볼 수 있어요.</span></div>';
 }
 function receiptBody(c,r){
   const {v,lines}=r,p=v.payment||{},paid=c.paid(v);
   const picked=c.shop?!!v.destination:!!r.d.submittedAt;
   const state=paid?'결제 완료':!picked?'수령지 선택 전':r.label;
   const cost=picked||paid?c.prices(r):u.pair('낙찰가 합계',won(r.total),'sum');
   const method=p.method==='card'?'카드 결제':p.method==='bank_transfer'?'계좌이체':'';
   const note=!c.shop&&!paid&&!v.changePending&&picked?(
     p.cardLinkCancellationRequired||p.shippingChangedAfterReport?'금액을 다시 확인하고 있어요.':
     c.reported(v)?'방송 중에는 업체 확인이 늦어질 수 있어요.':
     state==='카드 준비 중'?'업체가 확인한 뒤 결제 링크를 보내요.':''):'';
   const footer=c.shop&&r.stage==='action'?cta('chat-manage','판매내역에서 확인'):'';
   const single=lines.length===1?lines[0]:null;
   const noteLine=single?.note&&!single.image?'<p class="note">'+e(single.note)+'</p>':'';
   return '<section class="room-items">'+c.lots(r,true)+noteLine+'</section>'+
      '<section class="room-prices">'+cost+'</section>'+
      '<section class="room-status">'+u.pair('수령지',r.stop||'선택 전')+
      (method?u.pair('결제 방법',method):'')+
      (picked&&!paid?u.pair('결제 상태',e(state)):'')+
      (note?'<p class="od-hint">'+note+'</p>':'')+'</section>'+footer;
 }
 function showReceipt(x,b){
   if(!alive(x)||x.receipt?.open)return;
   const pane=document.createElement('dialog');
   pane.className='od-sheet od-room-receipt';
   pane.setAttribute('aria-labelledby','room-receipt-title');
   pane.innerHTML='<header class="sheet-rail"><h2 id="room-receipt-title">거래 상세</h2>'+icon('chat-dismiss','x','거래 상세 닫기')+
     '</header><div class="sheet-main">'+receiptBody(x.c,x.r)+'</div>';
   pane.addEventListener('click',event=>{
     if(event.target===pane&&event.clientY<pane.getBoundingClientRect().top)pane.close();
   });
   pane.addEventListener('close',()=>{
     pane.remove();
     if(!alive(x)||pane!==x.receipt)return;
     x.receipt=null;
     if(b?.isConnected)b.focus({preventScroll:true});
     scheduleSeen(x);
   },{once:true});
   el('.ong-root').append(pane);
   x.receipt=pane;
   pane.showModal();
 }
 function stop(){
   clearTimeout(liveTimer);clearInterval(clockTimer);
   if(active){active.roomSize?.disconnect();active.receipt?.close();clearTimeout(active.timer);active.messages.clear();active.photo='';active.attempt=null}
   serial++;active=null;
 }
 function restoreDrawer(){
   const modal=dialog();modal.className='od-sheet';modal.removeAttribute('data-app-page');delete modal.dataset.page;delete modal.dataset.hasKeys;
   modal.setAttribute('aria-labelledby','sheet-title');
 }
 function leave(){
   stop();restoreDrawer();
   if(dialog().open)u.closeSheet();
 }
 async function enter(c,r){
   if(!isCurrent(c)||!r)return;
   const room=roomOf(r);if(!room)return u.notify('이 거래의 대화 기간이 끝났어요.');
   // A delayed index response must not undo a read acknowledgement.
   clearTimeout(loadTimer);token++;busy=false;
   stop();
   const x=active={c,r,room,seq:serial,messages:new Map(),until:Date.now()+room.wait,photo:''};
   const {shop}=c,v=r.v,l=r.lines[0],who=e(v.name),avatar=!shop&&v.logoUrl?logo({name:v.name,logo:v.logoUrl}):
     '<span class="room-avatar">'+stageArt(shop?'profile':'shop','room')+'</span>';
   const phone=v.phone||v.contact?.phone||l.item?.inquiry?.phone||'';
   const href=scope.CreoCheckoutActions.phoneHref(phone);
   const call=href?'<a class="call" href="'+e(href)+'" aria-label="전화 걸기">'+u.spot('phone')+'</a>':'';
   const identity=avatar+'<span class="room-identity"><span class="msg-who">'+who+'</span>'+
     (shop&&phone?'<span class="room-presence">'+e(tel(phone))+'</span>':'')+'</span>';
   const lot=btn('chat-lot',photo(l),'room-photo','aria-label="'+e(l.code)+' 개체 보기" aria-haspopup="dialog"');
   const codes=e(l.code)+(r.lines.length>1?' 외 '+(r.lines.length-1):'');
   const label=!shop&&r.label==='수령지 선택'?'수령지 선택 전':e(r.label);
   const deal=btn('chat-deal',cell(codes,label)+'<strong class="room-total">'+won(r.total)+'</strong>'+chevron,
      'room-deal','aria-haspopup="dialog" aria-label="'+codes+' '+label+' '+won(r.total)+' 거래 상세"');
   const fixed='<div class="mail-context">'+lot+deal+'</div>';
   const bottom=room.open?composeBox('chat-send','reply-input',shop?'답변':'메시지','보내기',room):closed();
   const modal=dialog();modal.className='frame-sample od-thread';modal.dataset.page='thread';modal.setAttribute('data-app-page','');modal.dataset.hasKeys='true';
   modal.setAttribute('aria-labelledby','title');
   modal.innerHTML='<div class="drawer"><div class="sheet-top"><h2 id="title" class="sheet-title" tabindex="-1">'+identity+'</h2>'+call+icon('chat-close','x','닫기')+
      '</div><div class="fixed">'+fixed+'</div><div class="body" tabindex="0">'+
      '<div class="od-topic"><div class="room-start">'+stageArt('talk','opening')+'</div></div><div class="thread" role="log" aria-label="대화 내용" aria-relevant="additions"></div>'+
      '<div class="chat-message" role="status"></div></div><footer>'+bottom+'</footer></div>'+el('.frame-nav').outerHTML;
   if(!modal.open)modal.showModal();
   modal.addEventListener('close',()=>{
     if(!alive(x))return;
     stop();restoreDrawer();
     if(isCurrent(c))list(c,false);
   },{once:true});
   trackReadingPosition(x,$('.body'),$('#reply-input'));
   $('#attach-files')?.addEventListener('change',ev=>upload(ev.target.files[0],x));
   $('#title').focus({preventScroll:true});
   clockTimer=setInterval(updateSend,1000);
   read(x);
 }

 function action(cmd,b,c){
   const [type,k]=cmd.split(':'),x=active;
   if(type==='chat-open')return enter(context,context.all.find(r=>r.id===k));
   if(type==='chat-filter'){
     query.filter=k;query.limit=12;
     b.closest('.activity-filters').outerHTML=filterLine();refresh(context);return;
   }
   if(type==='chat-refresh')return list(context,false,true);
   if(type==='chat-more'){query.limit+=12;return refresh(context)}
   if(type==='chat-older')return c.olderTalk();
   if(!alive(x))return;
   if(type==='chat-close'){leave();refresh(context);return list(context,false)}
   if(type==='chat-send'){send(x);return}
   if(type==='chat-before')return read(x,Math.min(...x.messages.keys()));
   if(type==='chat-attach')return $('#attach-files')?.click();
   if(type==='chat-remove')return dropPhoto();
   if(type==='chat-jump'){$('.body').scrollTop=$('.body').scrollHeight;return}
   if(type==='chat-picture'){
     return post(c,x.r.d,'photo',{id:x.room.id,no:+k}).then(res=>{
       if(!alive(x))return;
       const overlay=document.createElement('dialog');overlay.className='od-big-photo';
       overlay.innerHTML='<button aria-label="사진 닫기">'+ic('x',24)+'</button><img alt="첨부 사진">';
       overlay.querySelector('img').src=res.photo;
       el('.ong-root').append(overlay);
       overlay.onclick=()=>overlay.close();overlay.onclose=()=>overlay.remove();overlay.showModal();
     }).catch(()=>feedback('사진을 열 수 없어요'));
   }
   if(type==='chat-deal')return showReceipt(x,b);
   if(type==='chat-dismiss')return x.receipt?.close();
   if(type==='chat-item'||type==='chat-lot'){
     if(type==='chat-item'&&!x.receipt?.open)return;
     return x.c.showPhoto(x.r,type==='chat-item'?Number(k):0,b,()=>showReceipt(x,b));
   }
   if(type==='chat-manage'&&x.c.shop&&x.r.stage==='action'&&x.receipt?.open){
     leave();return c.follow('details',x.r,b);
   }
 }
 function reset(){
   if(active)leave();
   clearTimeout(loadTimer);token++;context=null;allRooms.clear();later.clear();
   items=[];lastFocus=lastKey='';busy=false;failed=false;
 }
 function background(c){
   if(!c?.data||!c.data.round?.key||!c.current.length)return;
   const id=key(c.data),epoch=token;
   if(later.has(id)&&Date.now()-later.get(id)<45000)return;
   clearTimeout(loadTimer);
   loadTimer=setTimeout(async()=>{
     if(document.hidden||!u.active()||epoch!==token||active)return;
     try{
       const res=await post(c,c.data,'list');
       if(token===epoch&&!active){allRooms.set(id,res.rooms);later.set(id,Date.now());badge()}
     }catch{later.delete(id)}
   },950);
 }
 document.addEventListener('visibilitychange',()=>{
   if(document.hidden)return;
   if(alive(active))read(active);else if(context&&isCurrent(context))list(context,false,true);
 });
 scope.addEventListener('pagehide',reset);
 scope.addEventListener('ong-retire',reset);
 scope.OngTalk={page,input,action,unread,background,leave,reset,handles:cmd=>cmd.startsWith('chat-'),busy:()=>!!active};
})(window);
