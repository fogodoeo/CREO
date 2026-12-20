(function(root,factory){
 'use strict';const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('./broadcast-native-renderer'):root.CreoBroadcastNative,common?require('./broadcast-vendor-mark'):root.CreoBroadcastVendorMark);
 if(common)module.exports=api;else root.CreoBroadcastThrone=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Native,VendorMark){
 'use strict';
 const {esc,dateLabel}=Native,url=VendorMark.safeUrl;
 const asset='/assets/clab-throne/';
 const money=v=>Math.max(0,Number(v)||0).toLocaleString('ko-KR',{maximumFractionDigits:4});
 const slot=(id,cls,html,attrs='')=>`<div class="th-slot ${cls}" data-layout-slot="${id}" ${attrs}>${html}</div>`;
 const crest=()=>`<img class="th-crest" src="${asset}seven-blade-crest.webp" alt="" aria-hidden="true">`;
 const plate=()=>'<i class="th-plate" aria-hidden="true"></i>';
 const surface=()=>'<i class="th-surface" aria-hidden="true"></i>';
 const price=v=>`${money(Number(v)/10000)}<small>만원</small>`;
 const title=m=>m.channel.shortName||m.channel.name||'씨랩';
 function program(m){return `<header class="th-program">${crest()}<div><strong>${esc(title(m))}</strong><time>${esc(dateLabel(m.channel))}</time></div></header>`;}
 function progress(m,page){
  if(m.state[`page${page}ProgressOn`]===false)return '';
  const p=m.progress||{},total=Math.max(0,+p.total||0),current=Math.max(0,+p.current||0),done=Math.min(total,Math.max(0,+p.completed||0));
  return slot(`p${page}-progress`,'th-progress',`${surface()}<div><span>${m.item?'진행':'오늘의 경매'}</span><strong>${current}<small> / ${total}</small></strong></div><progress value="${done}" max="${total||1}" aria-label="${total}개 중 ${done}개 완료"></progress>`);
 }
 function ticker(m,page){
  if(m.state[`page${page}TickerOn`]===false)return '';
  const lines=String(m.state[`page${page}Ticker`]||m.channel.description||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if(!lines.length)return '';
  const interval=Math.max(1,Math.min(30,+m.state[`page${page}TickerInterval`]||5)),text=lines[Math.floor(m.now/(interval*1000))%lines.length];
  return slot(`p${page}-ticker`,'th-ticker',`${surface()}<span>${esc(text)}</span>`);
 }
 function banner(m,page){
  if(m.state[`page${page}BannerOn`]===false)return '';
  const rows=(m.assets||[]).filter(a=>a.kind==='banner'&&(a.page==='all'||a.page===String(page))).sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0));
  const src=url(m.state[`page${page}BannerUrl`])||url(rows[Math.floor(m.now/6000)%Math.max(1,rows.length)]?.imageUrl);
  if(!src)return '';
  return slot(`p${page}-banner`,'th-banner',/\.(mp4|webm)(?:[?#]|$)/i.test(src)?`<video src="${esc(src)}" autoplay muted playsinline loop></video>`:`<img src="${esc(src)}" alt="방송 배너">`);
 }
 function one(m){
  const hosts=m.state.page1HostsOn===false?'':[1,2,3].map(n=>{
   const name=String(m.state[`hostName${n}`]||'').trim(),role=String(m.state[`hostRole${n}`]||'').trim();
   return name?slot(`p1-host-${n}`,'th-host',`${plate()}<div class="th-host-copy"><strong>${esc(name)}</strong>${role?`<span>${esc(role)}</span>`:''}</div>`):'';
  }).join('');
  return program(m)+progress(m,1)+hosts+ticker(m,1)+banner(m,1);
 }
 function info(m){
  if(m.state.page2InfoOn===false)return '';
  const vendor=m.state.page2VendorTagOn!==false?String(m.item.vendorName||'').trim():'';
  const traits=(m.traits||[]).filter(t=>String(t.text||'').trim());
  const note=m.state.page2NoteOn!==false?String(m.note||'').trim():'';
  return slot('p2-info','th-info',`<div class="th-identity">${plate()}${vendor?`<span class="th-vendor">${esc(vendor)}</span>`:''}<strong class="th-lot">${esc(m.item.name)}</strong></div>${traits.length?`<div class="th-traits">${surface()}${traits.map(t=>`<span${t.accent?' class="is-accent"':''}>${esc(t.text)}</span>`).join('')}</div>`:''}${note?`<p class="th-note">${surface()}<span>${esc(note)}</span></p>`:''}`);
 }
 function bidGroup(id,kind,heading,entries){
  const rows=(entries||[]).slice(0,3).map((row,index)=>{
   const value=kind==='count'?money(row.count)+'<small>마리</small>':kind==='amount'?price(row.total):row.isQuiz?'정답':price(Number(row.amount)*10000);
   const name=esc(row.name);
   return `<li class="th-bid-row" data-rank="${index+1}"><span class="th-bid-name" title="${name}">${name}</span><span class="th-bid-divider" aria-hidden="true">/</span><strong class="th-bid-value">${value}</strong></li>`;
  }).join('');
  return slot(id,'th-bid-box th-bids',`${surface()}<section class="th-bid-group" data-bid-metric="${kind}"><h2>${heading}</h2><ol aria-label="${heading} 상위 3명">${rows||'<li class="th-empty">'+(kind==='live'?'입찰 대기 중':'낙찰 대기 중')+'</li>'}</ol></section>`);
 }
 function bids(m){
  if(m.state.page2BiddersOn===false)return '';
  const terms=(m.terms||[]).filter(Boolean).map(t=>{
   const parts=String(t).match(/^(시작가|입찰단위)\s+(.+)$/u);
   return parts?`<div><span>${esc(parts[1])}</span><strong>${esc(parts[2])}</strong></div>`:`<div><strong>${esc(t)}</strong></div>`;
  }).join('');
  return (terms?slot('p2-bid-terms','th-bid-box th-terms-box',`${surface()}<header class="th-terms">${terms}</header>`):'')
   +bidGroup('p2-bidders','live','실시간 입찰',m.bids)
   +bidGroup('p2-buyer-amount','amount','누적 낙찰액',m.buyerLeaders?.amount)
   +bidGroup('p2-buyer-count','count','최다 낙찰자',m.buyerLeaders?.count);
 }
 function parents(m){
  if(m.state.page2ParentsOn===false)return '';
  const list=(m.parents||[]).filter(p=>url(p.url)),p=list[Math.floor(m.now/5000)%Math.max(1,list.length)];
  if(!p)return '';
  const placed=!!m.state.themeLayoutPlacements?.['material-clab-throne']?.['p2-parents'];
  return slot('p2-parents','th-parent',`<figure><img src="${esc(url(p.url))}" alt="${esc([p.label,p.name].filter(Boolean).join(' '))}"><figcaption>${surface()}<span>${esc(p.label)}</span>${p.name?`<strong>${esc(p.name)}</strong>`:''}<small>${list.indexOf(p)+1} / ${list.length}</small></figcaption></figure>`,`data-th-parent-placed="${placed?'1':'0'}"`);
 }
 function two(m){
  const s=m.state,i=m.item,common=progress(m,2)+ticker(m,2)+banner(m,2);
  if(!i)return common+slot('p2-waiting','th-waiting',`${crest()}<h1>다음 개체를 준비하고 있어요</h1><p>잠시만 기다려 주세요</p>`);
  const sold=s.mode==='sold',top=Math.max(0,...(m.bids||[]).filter(b=>!b.isQuiz).map(b=>Number(b.amount)*10000||0));
  const solo=m.priceEnabled&&s.page2PriceOn!==false&&s.page2BiddersOn===false?slot('p2-price','th-price',`${plate()}<span>${sold?'낙찰가':top?'현재가':'시작가'}</span><strong>${price(sold?i.soldPrice:top||i.startPrice)}</strong>`):'';
  const result=sold&&m.soldEnabled&&s.page2SoldOn!==false?slot('p2-sold','th-sold',`${crest()}<div>${plate()}<span>낙찰 완료</span><h1>${esc(i.name)}</h1><strong>${price(i.soldPrice)}</strong><p>${esc(i.vendorName||'')}</p></div>`):'';
  const photo=s.page2PhotoOn!==false&&url(i.photoUrl)?slot('p2-photo','th-photo',`<img src="${esc(url(i.photoUrl))}" alt="${esc(i.name)}">`):'';
  return common+info(m)+bids(m)+parents(m)+solo+result+photo+VendorMark.slot(i,m.assets,s,'th-slot th-vendor-logo');
 }
 function boardHead(m,text,page=''){return `<header class="th-board-head">${crest()}<div><h1>${esc(text)}</h1><p>${esc(title(m))}</p></div>${page?`<span>${esc(page)}</span>`:''}</header>`;}
 function buyers(m){
  if(m.state.page3BuyerRankingOn===false)return '';
  const leaders=m.buyerLeaders||{},saved=m.state.themeLayoutPlacements?.['material-clab-throne']||{};
  const sections=[['count','최다 낙찰자','누적 낙찰 마릿수'],['amount','누적 낙찰액','누적 낙찰금액']].map(([kind,heading,label])=>{
   const rows=(leaders[kind]||[]).slice(0,3);
   return `<section class="th-buyer-section" data-buyer-metric="${kind}" aria-label="${esc(label)} 상위 3명"><header><h2>${heading}</h2></header><ol>${rows.map(r=>`<li class="th-buyer-entry"><strong class="th-buyer-name" title="${esc(r.name)}">${esc(r.name)}</strong><span class="th-buyer-value">${kind==='amount'?price(r.total):money(r.count)+'<small>마리</small>'}</span></li>`).join('')||'<li class="th-buyer-empty">첫 낙찰을 기다리고 있어요</li>'}</ol></section>`;
  }).join('');
  // Keep the existing amount slot as the combined panel's saved anchor.
  return slot('p3-buyer-amount','th-buyer-panel th-buyer-card',surface()+sections,`data-th-buyer-placed="${saved['p3-buyer-amount']?'1':'0'}" aria-label="누적 낙찰 마릿수와 누적 낙찰금액"`);
 }
 function three(m){
  const s=m.state;if(s.page3On===false)return '';
  if(!s.quizOn&&!['academy','tournament','vendor-order'].includes(m.contract))return buyers(m);
  let body='',head='';
  if(s.quizOn){
   const closed=s.quizStatus==='closed';head=boardHead(m,closed?'퀴즈 결과':'깜짝 퀴즈');
   body=`<div class="th-quiz"><h2>${esc(s.quizQuestion||'문제를 준비하고 있어요')}</h2>${closed?`<strong>${esc(s.quizAnswer||'정답 확인 중')}</strong><p>${esc(s.quizWinner||'정답자 확인 중')}</p>`:`<p>${s.quizStatus==='open'?'채팅으로 정답을 입력해 주세요.':'잠시 후 시작합니다.'}</p>`}</div>`;
  }else if(m.contract==='vendor-order'){
   head=boardHead(m,'참여업체 진행 순서');body=`<div class="th-order">${(m.order||[]).map(p=>`<section><h2>${p.part}부</h2><ol>${p.rows.map(r=>`<li${r.current?' aria-current="step"':''}><span>${r.order}</span><strong>${esc(r.name)}</strong>${r.current?'<small>진행 중</small>':''}</li>`).join('')||'<li>등록된 업체가 없어요</li>'}</ol></section>`).join('')}</div>`;
  }else if(m.contract==='tournament'){
   head=boardHead(m,s.page3Title||'대진표');const rows=m.scoreRows||[];body=`<div class="th-matches">${Array.from({length:Math.ceil(rows.length/2)},(_,n)=>{const a=rows[n*2],b=rows[n*2+1];return `<article><strong>${esc(a.name)}<span>${money(a.total)}${esc(m.scoreUnit||'원')}</span></strong><small>VS</small><strong>${esc(b?.name||'대기')}<span>${b?money(b.total)+esc(m.scoreUnit||'원'):'—'}</span></strong></article>`;}).join('')||'<p class="th-empty">집계 내역을 기다리고 있어요</p>'}</div>`;
  }else{
   const academy=m.contract==='academy',scene=m.summary||{},rows=academy?m.scoreRows||[]:scene.rows||[],unit=academy?m.scoreUnit||'점':'원',offset=scene.offset||0,buyer=scene.kind==='buyer';
   head=boardHead(m,academy?s.page3Title||'순위':buyer?'낙찰자별 낙찰금액':'업체별 낙찰금액',scene.pages>1?`${scene.page} / ${scene.pages}`:'');
   body=`<ol class="th-ranking" data-count="${rows.length}">${rows.map((r,n)=>{
    const mark=buyer?'':url(r.logoUrl||r.logo||(m.vendorMarks||[]).find(v=>r.key?v.id===r.key:v.name===r.name)?.logoUrl);
    return `<li><span class="th-rank-number">${offset+n+1}</span>${mark?`<img src="${esc(mark)}" alt="">`:'<span class="th-rank-no-logo" aria-hidden="true"></span>'}<strong class="th-rank-name">${esc(r.name)}</strong><span class="th-rank-value">${money(r.total)}<small>${esc(unit)}</small></span></li>`;
   }).join('')||'<li class="th-empty">집계 내역을 기다리고 있어요</li>'}</ol>`;
  }
  return '<div class="th-board-backdrop" aria-hidden="true"></div>'+slot('p3-board','th-board',head+body+`<footer><span>${esc(title(m))}</span><time>${esc(dateLabel(m.channel))}</time></footer>`);
 }
 function render(model){const m={now:Date.now(),state:{},channel:{},...model};return `<section class="th-scene" data-throne-page="${m.page}">${m.page===1?one(m):m.page===2?two(m):three(m)}</section>`;}
 // Content is never globally scaled. Slots grow from their text; only the viewport
 // establishes a pixel unit. A moved slot keeps its anchor, not a clipping height.
 const watches=new WeakMap();
 // Align automatic panels only while they share a left edge and font scale.
 // Measure the text, never the previous panel width, so a new lot can get narrower.
 function alignBidBoxes(scene,ratio,view){
  const boxes=scene.querySelectorAll('.th-bid-box');
  if(!boxes.length||!scene.ownerDocument.createRange)return;
  const range=scene.ownerDocument.createRange();
  if(!range.getBoundingClientRect)return;
  const width=e=>{range.selectNodeContents(e);return range.getBoundingClientRect().width;};
  const groups=new Map();
  for(const el of boxes){
   if(el.dataset.layoutHidden==='1')continue;
   const key=el.dataset.textAutoWidth==='0'?el:el.offsetLeft+':'+el.style.getPropertyValue('--layout-font-scale');
   if(!groups.has(key))groups.set(key,{boxes:[],name:0,value:0,slash:0,other:0});
   const group=groups.get(key);group.boxes.push(el);
   for(const row of el.querySelectorAll('.th-bid-row')){
    const [name,slash,value]=row.children;
    group.name=Math.max(group.name,Math.min(width(name),4.72*parseFloat(view.getComputedStyle(name).fontSize)));
    group.slash=Math.max(group.slash,width(slash));
    group.value=Math.max(group.value,width(value));
   }
   const terms=el.querySelector('.th-terms');
   if(terms){
    const cells=[...terms.children];
    const widest=Math.max(...cells.flatMap(cell=>[...cell.children].map(width)));
    group.other=Math.max(group.other,cells.length*widest+(cells.length-1)*8*ratio);
   }
   for(const label of el.querySelectorAll('.th-empty,h2'))group.other=Math.max(group.other,width(label));
  }
  for(const group of groups.values()){
   const value=Math.ceil(group.value);
   const min=Math.ceil(Math.max(group.other,group.name+group.slash+value+14*ratio)+24*ratio);
   for(const el of group.boxes){
    el.style.setProperty('--th-col-value',value+'px');
    const floor=Math.ceil(Math.max(group.other,value+group.slash+14*ratio+Math.min(group.name,52*ratio))+24*ratio);
    el.style.setProperty('--th-stack-width',(el.dataset.textAutoWidth==='0'?floor:min)+'px');
   }
  }
 }
 function hydrate(stage){
  const scene=stage?.querySelector?.('.th-scene');if(!scene){release(stage);return;}
  const view=stage.ownerDocument.defaultView;
  const update=()=>{
   const ratio=(stage.clientWidth||1920)/1920;stage.style.setProperty('--th-u',ratio+'px');
   alignBidBoxes(scene,ratio,view);
   const info=scene.querySelector('.th-info'),parent=scene.querySelector('.th-parent'),logo=scene.querySelector('.th-vendor-logo'),ticker=scene.querySelector('.th-ticker');
   if(info){const width=parseFloat(view.getComputedStyle(info).getPropertyValue('--layout-width'));info.style.setProperty('--th-detail-width',Math.max(24,Number.isFinite(width)?width:26.5)*stage.clientWidth/100+'px');}
   const bottom=info?info.offsetTop+info.offsetHeight:140*ratio;
   const anchor=(el,fallback)=>{const y=parseFloat(el&&view.getComputedStyle(el).getPropertyValue('--layout-y'));return stage.clientHeight*(Number.isFinite(y)?y/100:fallback);};
   const buyers=scene.querySelector('.th-buyer-panel');
   if(buyers){
    // One measured value column for both metrics; names keep their font size.
    let valueWidth=148*ratio;
    for(const value of buyers.querySelectorAll('.th-buyer-value')){
     const range=stage.ownerDocument.createRange();range.selectNodeContents(value);
     valueWidth=Math.max(valueWidth,range.getBoundingClientRect().width+24*ratio);
    }
    buyers.style.setProperty('--th-buyer-value-width',Math.ceil(valueWidth)+'px');
    if(buyers.dataset.thBuyerPlaced==='1')buyers.style.removeProperty('--th-buyers-top');
    else buyers.style.setProperty('--th-buyers-top',Math.max(16*ratio,Math.min(anchor(buyers,.15),stage.clientHeight-24*ratio-buyers.offsetHeight))+'px');
   }
   const logoTop=Math.max(bottom+24*ratio,anchor(logo,.40));
   if(logo)logo.style.setProperty('--th-logo-top',logoTop+'px');
   if(parent?.dataset.thParentPlaced==='1'){
    parent.style.removeProperty('--th-parent-top');parent.style.removeProperty('--th-parent-image-height');
   }else if(parent){
    const top=Math.max(logo?logoTop+logo.offsetHeight+18*ratio:bottom+24*ratio,anchor(parent,.55));
    const boundary=ticker?ticker.offsetTop-20*ratio:stage.clientHeight*.97;
    const caption=parseFloat(view.getComputedStyle(parent.querySelector('figure')).paddingBottom)||parent.querySelector('figcaption')?.offsetHeight||0;
    parent.style.setProperty('--th-parent-top',top+'px');
    parent.style.setProperty('--th-parent-image-height',Math.max(60*ratio,Math.min(190*ratio,boundary-top-caption))+'px');
   }
   if(parent&&parent.offsetWidth){
    // Preserve the photo and drag handles. Only the caption grows toward the center.
    const left=parent.offsetLeft,right=left+parent.offsetWidth,fromLeft=left+right<stage.clientWidth;
    parent.dataset.captionEdge=fromLeft?'left':'right';
    parent.style.setProperty('--th-caption-room',(fromLeft?stage.clientWidth-left:right)+'px');
    const caption=parent.querySelector('figcaption'),line=ticker?.querySelector('span');
    const foot=parent.offsetTop+parent.offsetHeight;
    let rise=0;
    if(line?.offsetWidth&&foot>ticker.offsetTop&&foot-caption.offsetHeight<ticker.offsetTop+ticker.offsetHeight){
     const x=ticker.offsetLeft+line.offsetLeft,start=fromLeft?left:right-caption.offsetWidth;
     if(start<x+line.offsetWidth+8*ratio&&start+caption.offsetWidth>x-8*ratio)rise=foot-ticker.offsetTop+8*ratio;
    }
    caption.style.setProperty('--th-caption-rise',rise+'px');
   }
  };
  update();
  if(!view?.ResizeObserver)return;
  let watch=watches.get(stage);if(!watch){watch={nodes:new Set(),pending:false};watch.observer=new view.ResizeObserver(()=>{if(watch.pending)return;watch.pending=true;view.requestAnimationFrame(()=>{watch.pending=false;if(stage.isConnected)watch.update();});});watches.set(stage,watch);stage.ownerDocument.fonts?.ready.then(()=>{if(stage.isConnected&&watches.get(stage)===watch)watch.update();});}watch.update=update;
  const nodes=[stage,...scene.querySelectorAll('.th-info,.th-parent,.th-parent figcaption,.th-ticker,.th-vendor-logo,.th-buyer-panel')];
  for(const old of watch.nodes)if(!nodes.includes(old)){watch.observer.unobserve(old);watch.nodes.delete(old);}
  for(const node of nodes)if(!watch.nodes.has(node)){watch.observer.observe(node);watch.nodes.add(node);}
 }
 function release(stage){const w=watches.get(stage);w?.observer.disconnect();watches.delete(stage);}
 return Object.freeze({render,hydrate,release});
});
