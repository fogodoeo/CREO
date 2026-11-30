(function(root,factory){
 'use strict';const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('./broadcast-native-renderer'):root.CreoBroadcastNative,common?require('./broadcast-vendor-mark'):root.CreoBroadcastVendorMark);
 if(common)module.exports=api;else root.CreoBroadcastMobile=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Native,VendorMark){
 'use strict';
 const {esc,dateLabel}=Native,url=VendorMark.safeUrl;
 const kinds=new Set(['live','collection','focus','score']);
 const money=value=>Math.max(0,Number(value)||0).toLocaleString('ko-KR',{maximumFractionDigits:4});
 const slot=(id,classes,body,extra='')=>`<div class="mob-slot ${classes}" data-layout-slot="${id}" ${extra}>${body}</div>`;
 const fit=text=>`<span data-native-fit="box">${esc(text)}</span>`;
 const check='<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 4 4L19 6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 function brand(c){const id=String(c.id||'');return c.nationalRound||/^national-cre(?:-|$)/.test(id)?'전국크레자랑':/^clab(?:-|$)/.test(id)?'씨랩':/^jjunine(?:-|$)/.test(id)?'쭌이네':/^rtb(?:-|$)/.test(id)?'RTB':c.name||'경매 방송';}
 function detail(c){const title=c.shortName||c.name||'',name=brand(c),date=dateLabel(c),parts=date.match(/^(\d+)\.(\d+)/),dated=parts&&new RegExp('(?:^|\\D)0?'+parts[1]+'(?:[./-]|월\\s*)0?'+parts[2]+'(?:\\D|$)').test(title);return [title!==name?title:'',dated?'':date].filter(Boolean).join(' · ');}
 function program(m){const name=brand(m.channel),sub=detail(m.channel);return `<header class="mob-program"><div class="mob-program-brand">${name==='쭌이네'?'<img src="/assets/jjunine/official-logo-alpha.png" alt="" class="mob-brand-logo">':''}<strong>${esc(name)}</strong></div>${sub?`<p class="mob-program-detail">${esc(sub)}</p>`:''}</header>`;}
 function progress(m,page){
  if(m.state[`page${page}ProgressOn`]===false)return '';
  const p=m.progress||{},total=Math.max(0,+p.total||0),current=Math.max(0,+p.current||0),done=Math.max(0,+p.completed||0),remaining=Math.max(0,+p.remaining||0);
  if(page===2)return slot('p2-progress','mob-count',`<span class="mob-state-dot" aria-hidden="true"></span><span class="mob-count-label">${m.item?'진행':'대기'}</span><strong>${current}<small> / ${total}</small></strong>`);
  return slot('p1-progress','mob-progress',`<div class="mob-progress-head"><span>오늘의 경매</span><strong>${current}<small> / ${total}</small></strong></div><progress value="${done}" max="${total||1}" aria-label="${total}개 중 ${done}개 완료"></progress><div class="mob-progress-foot"><span>${done}개 완료</span><span>${remaining}개 남음</span></div>`);
 }
 function ticker(m,page){
  if(m.state[`page${page}TickerOn`]===false)return '';
  const rows=String(m.state[`page${page}Ticker`]||m.channel.description||'').split(/\r?\n/).map(t=>t.trim()).filter(Boolean);if(!rows.length)return '';
  const interval=Math.max(1,Math.min(30,+m.state[`page${page}TickerInterval`]||5));
  return slot(`p${page}-ticker`,'mob-ticker',`<span class="mob-ticker-label">안내</span><span class="mob-ticker-copy" data-native-fit="box">${esc(rows[Math.floor(m.now/(interval*1000))%rows.length])}</span>`);
 }
 function banner(m,page){
  if(m.state[`page${page}BannerOn`]===false)return '';
  const rows=(m.assets||[]).filter(a=>a.kind==='banner'&&(a.page==='all'||a.page===String(page))).sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0));
  const source=url(m.state[`page${page}BannerUrl`])||url(rows[Math.floor(m.now/6000)%Math.max(1,rows.length)]?.imageUrl);
  if(!source)return m.editor?slot(`p${page}-banner`,'mob-banner mob-placeholder','배너 이미지'):'';
  return slot(`p${page}-banner`,'mob-banner',/\.(mp4|webm)(?:[?#]|$)/i.test(source)?`<video src="${esc(source)}" autoplay muted playsinline loop></video>`:`<img src="${esc(source)}" alt="방송 배너">`);
 }
 function hosts(m){return m.state.page1HostsOn===false?'':[1,2,3].map(n=>{
  const name=String(m.state[`hostName${n}`]||'').trim(),role=String(m.state[`hostRole${n}`]||'').trim();
  return name?slot(`p1-host-${n}`,'mob-host',`<div class="mob-host-copy" data-native-fit-bounds><strong class="mob-host-name">${fit(name)}</strong>${role?`<span class="mob-host-role${/^@/.test(role)?' is-handle':''}">${fit(role)}</span>`:''}</div>`):'';
 }).join('');}
 function info(m){
  if(m.state.page2InfoOn===false)return '';
  const i=m.item,showVendor=m.state.page2VendorTagOn!==false;
  const traits=(m.traits||[]).map(t=>`<span${t.accent?' class="is-accent"':''}>${esc(t.text)}</span>`).join('');
  const copy=`<div class="mob-info-main"><div class="mob-info-head"><strong class="mob-lot">${esc(i.name)}</strong>${showVendor&&i.vendorName?`<span class="mob-vendor">${esc(i.vendorName)}</span>`:''}</div>${traits?`<div class="mob-traits">${traits}</div>`:''}</div>`;
  const mark=showVendor?VendorMark.markup(i,m.assets):'';
  const core=mark?`<div class="p2-vendor-identity">${mark}<div class="p2-vendor-copy">${copy}</div></div>`:copy;
  const note=m.state.page2NoteOn!==false&&m.note?`<p class="mob-note"><span>${esc(m.note)}</span></p>`:'';
  return slot('p2-info','mob-info',core+note,`data-mobile-key="${esc(i.id||i.name)}"`);
 }
 function bids(m){
  if(m.state.page2BiddersOn===false)return '';
  const rows=(m.bids||[]).map((b,n)=>`<li class="mob-bid-row" data-rank="${n+1}" data-native-fit-bounds><span class="mob-bid-rank">${n+1}</span><span class="mob-bid-name" data-native-fit="box">${esc(b.name)}</span><strong class="mob-bid-value" data-native-fit="box">${b.isQuiz?'정답':`${money(b.amount)}<small>만</small>`}</strong></li>`).join('');
  const terms=(m.terms||[]).filter(Boolean).join(' · '),opacity=m.state.page2BiddersOpacity==null?1:Math.max(0,Math.min(100,+m.state.page2BiddersOpacity||0))/100;
  return slot('p2-bidders','mob-bids',`<header class="mob-bids-head"><span>현재 입찰</span>${terms?`<small>${esc(terms)}</small>`:''}</header><ol class="mob-bid-list">${rows||'<li class="mob-empty">첫 입찰을 기다리고 있어요</li>'}</ol>`,`style="--mob-bids-opacity:${opacity}"`);
 }
 function parents(m){
  if(m.state.page2ParentsOn===false&&!m.editor)return '';
  const rows=(m.parents||[]).filter(p=>url(p.url)),p=rows[Math.floor(m.now/5000)%Math.max(1,rows.length)];
  if(!p)return m.editor?slot('p2-parents','mob-parent mob-placeholder','부 · 모 · 동배 사진'):'';
  return slot('p2-parents','mob-parent',`<figure><img src="${esc(url(p.url))}" alt="${esc([p.label,p.name].filter(Boolean).join(' '))}"><figcaption><span>${esc(p.label)}</span>${p.name?`<strong>${esc(p.name)}</strong>`:''}<small>${rows.indexOf(p)+1} / ${rows.length}</small></figcaption></figure>`);
 }
 function two(m){
  const common=progress(m,2)+ticker(m,2)+banner(m,2),i=m.item,s=m.state;
  if(!i)return common+slot('p2-waiting','mob-waiting',`<span class="mob-state-dot" aria-hidden="true"></span><h1>다음 개체를 준비하고 있어요</h1><p>잠시만 기다려 주세요</p>`);
  const sold=s.mode==='sold';
  const price=m.priceEnabled&&s.page2PriceOn!==false?slot('p2-price','mob-price',`<span>${sold?'낙찰가':'시작가'}</span><strong>${money(sold?i.soldPrice:i.startPrice)}<small>원</small></strong>`):'';
  const result=sold&&m.soldEnabled&&s.page2SoldOn!==false?slot('p2-sold','mob-sold',`<div class="mob-sold-state">${check}<span>낙찰 완료</span></div><h1>${esc(i.name)}</h1><strong class="mob-sold-amount">${money(i.soldPrice)}<small>원</small></strong><p>${esc(i.vendorName||'')}</p>`,`data-mobile-key="sold:${esc(i.id||i.name)}:${Number(i.soldPrice)||0}"`):'';
  const photo=s.page2PhotoOn!==false&&url(i.photoUrl)?slot('p2-photo','mob-item-photo',`<img src="${esc(url(i.photoUrl))}" alt="${esc(i.name)}">`):'';
  return common+info(m)+bids(m)+parents(m)+price+result+photo;
 }
 function boardHead(m,title,pagination=''){return `<header class="mob-board-head"><div><h1>${esc(title)}</h1><p class="mob-board-context">${esc(detail(m.channel)||brand(m.channel))}</p></div>${pagination?`<span class="mob-board-page">${esc(pagination)}</span>`:''}</header>`;}
 function rankName(m,row,buyer){
  const marks=m.vendorMarks||[],byId=row.key&&marks.find(v=>v.id===row.key),named=marks.filter(v=>v.name===row.name&&(!row.key||row.key===row.name||!v.id||v.id===row.key)),match=byId||(named.length===1?named[0]:null),source=buyer?'':url(row.logoUrl||row.logo||match?.logoUrl);
  return `<span class="mob-rank-identity">${source?`<img class="mob-rank-logo" src="${esc(source)}" alt="">`:''}<span class="mob-rank-name" data-native-fit="box">${esc(row.name)}</span></span>`;
 }
 function rank(m,rows,title,offset=0,unit='원',pagination='',buyer=false){
  const list=rows.map((r,n)=>`<li class="mob-rank-row" data-rank="${offset+n+1}" data-native-fit-bounds><span class="mob-rank-number">${offset+n+1}</span>${rankName(m,r,buyer)}<strong class="mob-rank-amount" data-native-fit="box">${money(r.total)}<small>${esc(unit)}</small></strong></li>`).join('');
  return slot('p3-board','mob-board',boardHead(m,title,pagination)+`<ol class="mob-ranking" start="${offset+1}">${list||'<li class="mob-empty">집계 내역을 기다리고 있어요</li>'}</ol><footer class="mob-board-foot"><span>${esc(brand(m.channel))}</span><span>${dateLabel(m.channel)}</span></footer>`,'data-mobile-board="ranking"');
 }
 function three(m){
  const s=m.state;if(s.page3On===false)return '';
  if(s.quizOn){const closed=s.quizStatus==='closed';return slot('p3-board','mob-board mob-quiz',boardHead(m,closed?'퀴즈 결과':'깜짝 퀴즈')+`<div class="mob-quiz-body"><h2>${esc(s.quizQuestion||'문제를 준비하고 있어요')}</h2><p>${s.quizStatus==='open'?'채팅으로 정답을 입력해 주세요.':closed?'함께해 주셔서 감사합니다.':'잠시 후 시작합니다.'}</p>${closed?`<div class="mob-quiz-result"><span>정답</span><strong>${esc(s.quizAnswer||'확인 중')}</strong><p>${s.quizWinner?`첫 정답자 · ${esc(s.quizWinner)}`:'정답자 확인 중'}</p></div>`:''}</div>`);}
  if(m.contract==='vendor-order')return slot('p3-board','mob-board',boardHead(m,'참여업체 진행 순서')+`<div class="mob-order-columns">${(m.order||[]).map(p=>`<section><h2>${p.part}부</h2><ol style="--mob-order-count:${Math.max(1,p.rows.length)}">${p.rows.map(r=>`<li${r.current?' aria-current="step"':''}><span>${String(r.order).padStart(2,'0')}</span><strong>${esc(r.name)}</strong>${r.current?'<small>진행 중</small>':''}</li>`).join('')||'<li>등록된 업체가 없어요</li>'}</ol></section>`).join('')}</div>`);
  if(m.contract==='tournament')return slot('p3-board','mob-board',boardHead(m,s.page3Title||'대진표')+`<div class="mob-matches">${Array.from({length:Math.ceil((m.scoreRows||[]).length/2)},(_,n)=>{const a=m.scoreRows[n*2],b=m.scoreRows[n*2+1];return `<article><div><strong>${esc(a.name)}</strong><span>${money(a.total)}${esc(m.scoreUnit||'원')}</span></div><small>VS</small><div><strong>${esc(b?.name||'대기')}</strong><span>${b?money(b.total)+esc(m.scoreUnit||'원'):'—'}</span></div></article>`;}).join('')||'<p class="mob-empty">집계 내역을 기다리고 있어요</p>'}</div>`);
  if(m.contract==='academy')return rank(m,m.scoreRows||[],s.page3Title||'순위',0,m.scoreUnit||'점');
  const scene=m.summary;return scene?rank(m,scene.rows,scene.kind==='buyer'?'낙찰자별 낙찰금액':'업체별 낙찰금액',scene.offset||0,'원',scene.pages>1?`${scene.page} / ${scene.pages}`:'',scene.kind==='buyer'):'';
 }
 function render(model){const m={now:Date.now(),state:{},channel:{},...model};m.mobile=kinds.has(m.mobile)?m.mobile:'live';return `<section class="mob-scene" data-mobile="${m.mobile}" data-mobile-page="${m.page}">${m.page===1?program(m)+progress(m,1)+hosts(m)+banner(m,1)+ticker(m,1):m.page===2?two(m):three(m)}</section>`;}
 return Object.freeze({render,kinds:Object.freeze([...kinds])});
});
