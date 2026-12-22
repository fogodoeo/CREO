(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./broadcast-vendor-mark'):root.CreoBroadcastVendorMark);if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastNative=api;})(typeof globalThis!=='undefined'?globalThis:this,function(vendorMark){
 'use strict';
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=value=>Math.max(0,Number(value)||0).toLocaleString('ko-KR',{maximumFractionDigits:4});
 const url=value=>{const s=String(value||'').trim();return /^(https?:\/\/|\/[^/])/.test(s)?s:'';};
 const slot=(name,classes,body,extra='')=>`<div class="native-slot ${classes}" data-layout-slot="${name}" ${extra}>${body}</div>`;
 const fit=text=>`<span data-native-fit="box">${esc(text)}</span>`;
 function dateLabel(channel){
  const date=channel.nationalRound?.date||channel.shippingDefaults?.deliverySchedule?.auctionDate||'',m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if(!m)return '';const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));if(d.getUTCMonth()!==+m[2]-1||d.getUTCDate()!==+m[3])return '';
  return `${+m[2]}.${+m[3]} ${'일월화수목금토'[d.getUTCDay()]}요일`;
 }
 function ticker(channel,state,page,now){
  if(state[`page${page}TickerOn`]===false)return '';
  const lines=String(state[`page${page}Ticker`]||channel.description||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);if(!lines.length)return '';
  const seconds=Math.max(1,Math.min(30,+state[`page${page}TickerInterval`]||5)),text=lines[Math.floor(now/(seconds*1000))%lines.length];
  return slot(`p${page}-ticker`,'native-ticker',`<span class="native-ticker-label">안내</span><span class="native-ticker-copy" data-native-fit="box">${esc(text)}</span>`);
 }
 function banner(channel,state,assets,page,now,editor){
  if(state[`page${page}BannerOn`]===false)return '';
  const custom=url(state[`page${page}BannerUrl`]),rows=(assets||[]).filter(a=>a.kind==='banner'&&(a.page==='all'||a.page===String(page))).sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0));
  const source=custom||url(rows[Math.floor(now/6000)%Math.max(1,rows.length)]?.imageUrl);
  if(!source)return editor?slot(`p${page}-banner`,'native-banner native-placeholder','배너 이미지'):'';
  const video=/\.(mp4|webm)(?:[?#]|$)/i.test(source);
  return slot(`p${page}-banner`,'native-banner',video?`<video src="${esc(source)}" autoplay muted playsinline loop></video>`:`<img src="${esc(source)}" alt="방송 배너">`);
 }
 function host(name,role,index){return slot(`p1-host-${index}`,'native-host',`<div class="native-host-copy" data-native-fit-bounds><strong class="native-host-name">${fit(name)}</strong>${role?`<span class="native-host-role">${fit(role)}</span>`:''}</div>`);}
 // All scenes share server counts. P1 has no items and P2 only has the active item.
 function progressCounts(progress){
  const p=progress||{},count=n=>Number.isFinite(+n)?Math.max(0,Math.floor(+n)):0;
  const total=count(p.total),completed=Math.min(total,count(p.completed)),remaining=total-completed,draw=p.mode==='remaining';
  return {total,completed,remaining,draw,value:draw?remaining:count(p.current)};
 }
 function progress(model,page){
  const s=model.state,{total,value,completed,remaining,draw}=progressCounts(model.progress);
  if(page===2&&s.page2ProgressOn===false)return '';
  if(page===2)return slot('p2-progress','native-count',`<strong aria-label="총 ${total}개 중 ${value}${draw?'개 남음':'번째'}">${draw?'남음 ':''}${value}<span>/ ${total}</span></strong>`);
  if(s.page1ProgressOn===false)return '';
  return slot('p1-progress','native-progress',`<div class="native-progress-heading"><span>${draw?'남음':'오늘의 경매'}</span><strong>${value}<small> / ${total}</small></strong></div><progress max="${total||1}" value="${completed}" aria-label="총 ${total}개 중 ${completed}개 완료"></progress><div class="native-progress-caption">${completed}개 완료<span>${draw?'무작위 추첨':remaining+'개 남음'}</span></div>`);
 }
 function pageOne(m){
  const {channel:c,state:s}=m,title=c.shortName||c.name||'',date=dateLabel(c),hosts=s.page1HostsOn===false?'':[1,2,3].map(i=>{const name=String(s[`hostName${i}`]||'').trim();return name?host(name,String(s[`hostRole${i}`]||'').trim(),i):'';}).join('');
  return `<header class="native-program"><span class="native-program-eyebrow">${esc(date)}</span><h1>${esc(title)}</h1></header>${progress(m,1)}${hosts}${banner(c,s,m.assets,1,m.now,m.editor)}${ticker(c,s,1,m.now)}`;
 }
 function info(m){
  const i=m.item,s=m.state;if(s.page2InfoOn===false)return '';
  const vendor=s.page2VendorTagOn!==false?String(i.vendorName||''):'';
  const traits=(m.traits||[]).map(r=>`<span>${esc(r.text)}</span>`).join('');
  const copy=`<div class="native-info-identity"><h1>${esc(i.name)}</h1>${vendor?`<span class="native-vendor-name">${esc(vendor)}</span>`:''}</div>${traits?`<div class="native-info-traits">${traits}</div>`:''}`;
  return slot('p2-info','native-info',`${copy}${s.page2NoteOn!==false&&m.note?`<p class="native-note"><span>${esc(m.note)}</span></p>`:''}`);
 }
 function bids(m){
  if(m.state.page2BiddersOn===false)return '';
  const rows=(m.bids||[]).map((b,index)=>`<li class="native-bid-row" data-rank="${index+1}" data-native-fit-bounds><span class="native-bid-rank">${index+1}</span><span class="native-bid-name" data-native-fit="box">${esc(b.name)}</span><strong class="native-bid-value" data-native-fit="box">${b.isQuiz?'정답':`${money(b.amount)}<small>만</small>`}</strong></li>`).join('');
  const terms=(m.terms||[]).filter(Boolean).join(' · ');
  const opacity=m.state.page2BiddersOpacity==null ? .96 : Math.max(0,Math.min(100,Number(m.state.page2BiddersOpacity)||0))/100;
  return slot('p2-bidders','native-bids',`<header class="native-bids-header"><span>현재 입찰</span>${terms?`<small>${esc(terms)}</small>`:''}</header><ol class="native-bid-list">${rows||'<li class="native-empty">첫 입찰을 기다리고 있어요</li>'}</ol>`,`style="--native-bids-opacity:${opacity}"`);
 }
 function parents(m){
  if(m.state.page2ParentsOn===false&&!m.editor)return '';
  const photos=(m.parents||[]).filter(p=>url(p.url)),photo=photos[Math.floor(m.now/5000)%Math.max(1,photos.length)];
  if(!photo)return m.editor?slot('p2-parents','native-parent native-placeholder','부 · 모 · 동배 사진'):'';
  return slot('p2-parents','native-parent',`<figure><img src="${esc(url(photo.url))}" alt="${esc(photo.label)} ${esc(photo.name||'')}" loading="eager"><figcaption><span>${esc(photo.label)}</span>${photo.name?`<strong>${esc(photo.name)}</strong>`:''}<span class="native-photo-pages" aria-hidden="true">${photos.map(p=>`<i${p===photo?' class="is-active"':''}></i>`).join('')}</span></figcaption></figure>`);
 }
 function pageTwo(m){
  const {channel:c,state:s,item:i}=m,common=`${progress(m,2)}${banner(c,s,m.assets,2,m.now,m.editor)}${ticker(c,s,2,m.now)}`;
  if(!i)return common+slot('p2-waiting','native-waiting',`<span class="native-status-dot" aria-hidden="true"></span><h1>다음 개체를 준비하고 있어요</h1><p>잠시만 기다려 주세요</p>`);
  const sold=s.mode==='sold',price=m.priceEnabled&&s.page2PriceOn!==false?slot('p2-price','native-price',`<span>${sold?'낙찰가':'시작가'}</span><strong>${money(sold?i.soldPrice:i.startPrice)}<small>원</small></strong>`):'';
  const result=sold&&m.soldEnabled&&s.page2SoldOn!==false?slot('p2-sold','native-sold',`<span class="native-sold-label"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg>낙찰 완료</span><h1>${esc(i.name)}</h1><strong>${money(i.soldPrice)}<small>원</small></strong><p>${esc(i.vendorName||'')}</p>`):'';
  const photo=s.page2PhotoOn!==false&&url(i.photoUrl)?slot('p2-photo','native-item-photo',`<img src="${esc(url(i.photoUrl))}" alt="${esc(i.name)}">`):'';
  return common+info(m)+vendorMark.slot(i,m.assets,s,'native-slot')+bids(m)+parents(m)+price+result+photo;
 }
 const boardHeader=(title,subtitle,page='')=>`<header class="native-board-heading"><div>${subtitle?`<p>${esc(subtitle)}</p>`:''}<h1>${esc(title)}</h1></div>${page?`<span class="native-board-page">${esc(page)}</span>`:''}</header>`;
 function ranking(m){
  const scene=m.summary;if(!scene)return '';
  const title=scene.kind==='buyer'?'낙찰자별 낙찰금액':'업체별 낙찰금액';
  return slot('p3-board','native-board',boardHeader(title,m.channel.shortName||m.channel.name,scene.pages>1?`${scene.page} / ${scene.pages}`:'')+`<ol class="native-ranking" start="${scene.offset+1}">${scene.rows.map((r,index)=>`<li class="native-ranking-row" data-native-fit-bounds><span class="native-ranking-number">${scene.offset+index+1}</span><span class="native-ranking-name" data-native-fit="box">${esc(r.name)}</span><strong class="native-ranking-amount" data-native-fit="box">${money(r.total)}<small>원</small></strong></li>`).join('')||'<li class="native-empty">낙찰 내역을 기다리고 있어요</li>'}</ol>`, 'data-native-board="ranking"');
 }
 function order(m){
  const parts=m.order||[];
  return slot('p3-board','native-board',boardHeader('참여업체 진행 순서',m.channel.shortName||m.channel.name)+`<div class="native-order-columns">${parts.map(p=>`<section><h2>${p.part}부</h2><ol style="--native-order-count:${Math.max(1,p.rows.length)}">${p.rows.map(r=>`<li${r.current?' aria-current="step"':''}><span>${String(r.order).padStart(2,'0')}</span><strong>${esc(r.name)}</strong>${r.current?'<small>진행 중</small>':''}</li>`).join('')||'<li>등록된 업체가 없어요</li>'}</ol></section>`).join('')}</div>`, 'data-native-board="order"');
 }
 function quiz(m){
  const s=m.state,closed=s.quizStatus==='closed',open=s.quizStatus==='open';
  return slot('p3-board','native-board native-quiz',boardHeader(closed?'퀴즈 결과':'깜짝 퀴즈',m.channel.shortName||m.channel.name)+`<div class="native-quiz-body"><h2>${esc(s.quizQuestion||'문제를 준비하고 있어요')}</h2><p>${open?'채팅으로 정답을 입력해 주세요.':closed?'함께해 주셔서 감사합니다.':'잠시 후 시작합니다.'}</p>${closed?`<div class="native-quiz-result"><span>정답</span><strong>${esc(s.quizAnswer||'확인 중')}</strong><p>${s.quizWinner?`첫 정답자 · ${esc(s.quizWinner)}`:'정답자 확인 중'}</p></div>`:''}</div>`);
 }
 function scoreboard(m){
  const rows=m.scoreRows||[],unit=m.scoreUnit||'원',title=m.state.page3Title||(m.contract==='tournament'?'대진표':'순위');
  const cells=m.contract==='tournament'?`<div class="native-matches">${Array.from({length:Math.ceil(rows.length/2)},(_,n)=>{const a=rows[n*2],b=rows[n*2+1];return`<article class="native-match"><div><strong>${esc(a.name)}</strong><span>${money(a.total)}${esc(unit)}</span></div><small>VS</small><div><strong>${esc(b?.name||'대기')}</strong><span>${b?money(b.total)+esc(unit):'—'}</span></div></article>`;}).join('')}</div>`:`<ol class="native-ranking">${rows.map((r,n)=>`<li class="native-ranking-row" data-native-fit-bounds><span class="native-ranking-number">${n+1}</span><span class="native-ranking-name" data-native-fit="box">${esc(r.name)}</span><strong class="native-ranking-amount" data-native-fit="box">${money(r.total)}<small>${esc(unit)}</small></strong></li>`).join('')}</ol>`;
  return slot('p3-board','native-board',boardHeader(title,m.channel.shortName||m.channel.name)+(rows.length?cells:'<p class="native-empty">집계 내역을 기다리고 있어요</p>'));
 }
 function pageThree(m){if(m.state.page3On===false)return '';if(m.state.quizOn)return quiz(m);if(m.contract==='vendor-order')return order(m);if(['tournament','academy'].includes(m.contract))return scoreboard(m);return ranking(m);}
 function render(model){const m={now:Date.now(),state:{},channel:{},...model};return `<section class="native-scene" data-native-scene="${m.page}">${m.page===1?pageOne(m):m.page===2?pageTwo(m):pageThree(m)}</section>`;}
 return Object.freeze({render,esc,url,dateLabel,progressCounts});
});
