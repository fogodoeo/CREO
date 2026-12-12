(function(root,factory){const common=typeof module==='object'&&module.exports;const api=factory(common?require('./broadcast-native-renderer'):root.CreoBroadcastNative,common?require('./broadcast-vendor-mark'):root.CreoBroadcastVendorMark);if(common)module.exports=api;else root.CreoBroadcastSignature=api;})(typeof globalThis!=='undefined'?globalThis:this,function(Native,VendorMark){
 'use strict';
 const {esc,url,dateLabel}=Native;
 const kinds=new Set(['cinema','jjun','rtb','league','national','royal-lacquer','joseon-archive','jjun-saleroom','rtb-optic','superleague-arena','gallery-white','noir-premiere','editorial-live','collector-walnut','signal-studio','sapphire-desk','carbon-grid']);
 const jjun=m=>['jjun','jjun-saleroom'].includes(m.signature);
 const league=m=>['league','superleague-arena'].includes(m.signature);
 const rtb=m=>['rtb','rtb-optic'].includes(m.signature);
 const money=v=>Math.max(0,Number(v)||0).toLocaleString('ko-KR',{maximumFractionDigits:4});
 const logo='/assets/jjunine/official-logo-alpha.png';
 const slot=(id,classes,body,extra='')=>`<div class="sig-slot ${classes}" data-layout-slot="${id}" ${extra}>${body}</div>`;
 const fit=t=>`<span data-native-fit="box">${esc(t)}</span>`;
 const labels={cinema:{name:'CREO',series:'LIVE AUCTION',index:'LOT',board:'THE COLLECTION'},jjun:{name:'쭌이네',series:'LIVE AUCTION',index:'LOT',board:'AUCTION RESULTS'},rtb:{name:'RTB',series:'RECESSIVE TRAIT BROADCAST',index:'NO.',board:'COLLECTION INDEX'},league:{name:'SUPER LEAGUE',series:'전국크레자랑',index:'LOT',board:'LEADERBOARD'},national:{name:'전국\n크레자랑',series:'전국크레자랑',index:'번호',board:'오늘의 경매'}};
 for(const [id,name,series,board]of [['royal-lacquer','전국\n크레자랑','全國 CRE AUCTION','경매 기록'],['joseon-archive','전국\n크레자랑','전국크레자랑','경매 장부'],['jjun-saleroom','쭌이네','PRIVATE AUCTION','AUCTION RESULTS'],['rtb-optic','RTB','RECESSIVE TRAIT BROADCAST','SPECIMEN INDEX'],['superleague-arena','SUPER LEAGUE','전국크레자랑','LEAGUE STANDINGS'],['gallery-white','CREO','PRIVATE COLLECTION','COLLECTION INDEX'],['noir-premiere','CREO','LIVE PREMIERE','THE COLLECTION'],['editorial-live','CREO','AUCTION JOURNAL','THE RESULTS'],['collector-walnut','CREO','COLLECTORS AUCTION','AUCTION RECORD'],['signal-studio','CREO','LIVE AUCTION','경매 현황'],['sapphire-desk','CREO','AUCTION LIVE','AUCTION RESULTS'],['carbon-grid','CREO','COLLECTION / LIVE','RESULT INDEX']])labels[id]={name,series,index:id==='rtb-optic'?'NO.':'LOT',board};
 function mark(m,board=false){return jjun(m)?`<img class="${board?'sig-board-brandimg':'sig-program-logo'}" src="${logo}" alt="쭌이네">`:`<span class="sig-program-monogram" aria-hidden="true">${labels[m.signature].name}</span>`;}
 function brand(m){
  const c=m.channel,id=String(c.id||'');
  if(c.nationalRound||/^national-cre(?:-|$)/.test(id))return '전국크레자랑';
  if(/^clab(?:-|$)/.test(id))return '씨랩';
  if(/^jjunine(?:-|$)/.test(id))return '쭌이네';
  if(/^rtb(?:-|$)/.test(id))return 'RTB';
  return labels[m.signature].name.replace(/\n/g,'');
 }
 function program(m){
  const c=m.channel,date=dateLabel(c),title=c.shortName||c.name||'',name=brand(m),parts=date.match(/^(\d+)\.(\d+)/);
  const dated=parts&&new RegExp('(?:^|\\D)0?'+parts[1]+'(?:[./-]|월\\s*)0?'+parts[2]+'(?:\\D|$)').test(title);
  const subtitle=[title!==name?title:'',dated?'':date].filter(Boolean).join(' · ');
  return `<header class="sig-masthead" aria-label="${esc(name)}"><div class="sig-masthead-mark">${jjun(m)&&name==='쭌이네'?`<img src="${logo}" alt="쭌이네">`:''}<strong>${esc(name)}</strong></div>${subtitle?`<p>${esc(subtitle)}</p>`:''}</header>`;
 }
 function progress(m,page){
  const p=m.progress||{},s=m.state,total=Math.max(0,+p.total||0),current=Math.max(0,+p.current||0),completed=Math.max(0,+p.completed||0),remaining=Math.max(0,+p.remaining||0);
  if(s[`page${page}ProgressOn`]===false)return '';
  if(page===2)return slot('p2-progress','sig-count',`${jjun(m)&&brand(m)==='쭌이네'?`<img class="sig-count-logo" src="${logo}" alt="쭌이네">`:''}<span class="sig-count-label">진행</span><strong>${current}<small>/ ${total}</small></strong>`);
  return slot('p1-progress','sig-progress',`<div class="sig-progress-head"><span>오늘의 경매</span><strong>${current}<small> / ${total}</small></strong></div><progress max="${total||1}" value="${completed}" aria-label="총 ${total}개 중 ${completed}개 완료"></progress><div class="sig-progress-foot"><span>${completed}개 완료</span><span>${remaining}개 남음</span></div>`);
 }
 function ticker(m,page){
  if(m.state[`page${page}TickerOn`]===false)return '';
  const lines=String(m.state[`page${page}Ticker`]||m.channel.description||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);if(!lines.length)return '';
  const seconds=Math.max(1,Math.min(30,+m.state[`page${page}TickerInterval`]||5)),text=lines[Math.floor(m.now/(seconds*1000))%lines.length];
  return slot(`p${page}-ticker`,'sig-ticker',`<span class="sig-ticker-label">${league(m)?'LIVE':'안내'}</span><span class="sig-ticker-copy" data-native-fit="box">${esc(text)}</span>`);
 }
 function banner(m,page){
  if(m.state[`page${page}BannerOn`]===false)return '';
  const rows=(m.assets||[]).filter(a=>a.kind==='banner'&&(a.page==='all'||a.page===String(page))).sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0)),src=url(m.state[`page${page}BannerUrl`])||url(rows[Math.floor(m.now/6000)%Math.max(1,rows.length)]?.imageUrl);
  if(!src)return m.editor?slot(`p${page}-banner`,'sig-banner sig-placeholder','배너 이미지'):'';
  return slot(`p${page}-banner`,'sig-banner',/\.(mp4|webm)(?:[?#]|$)/i.test(src)?`<video src="${esc(src)}" autoplay muted playsinline loop></video>`:`<img src="${esc(src)}" alt="방송 배너">`);
 }
 function hosts(m){return m.state.page1HostsOn===false?'':[1,2,3].map(i=>{
  const name=String(m.state[`hostName${i}`]||'').trim();if(!name)return '';const role=String(m.state[`hostRole${i}`]||'').trim();
  return slot(`p1-host-${i}`,'sig-host',`<div class="sig-host-copy" data-native-fit-bounds><strong class="sig-host-name">${fit(name)}</strong>${role?`<span class="sig-host-role${/^\s*@/.test(role)?' sig-handle':''}">${fit(role)}</span>`:''}</div>`);
 }).join('');}
 function info(m){
  if(m.state.page2InfoOn===false)return '';const i=m.item,vendor=m.state.page2VendorTagOn!==false?i.vendorName||'':'';
  const lot=`<div class="sig-lot"><strong>${esc(i.name)}</strong></div>`;
  const identity=vendor?`<div class="sig-identity"><strong class="sig-vendor">${esc(vendor)}</strong></div>`:'';
  const traits=(m.traits||[]).map(r=>`<span${r.accent?' class="is-accent"':''}>${esc(r.text)}</span>`).join('');
  const note=m.state.page2NoteOn!==false&&m.note?`<p class="sig-note${i.attributes?.morph_standard==='rtb-v1'?' sig-entry-standard':''}"><span>${esc(m.note)}</span></p>`:'';
  const copy=`<div class="sig-info-head">${lot}${identity}</div>${traits?`<div class="sig-traits">${traits}</div>`:''}`;
  return slot('p2-info','sig-info',`${copy}${note}`,`data-signature-key="${esc(i.id||i.name)}"`);
 }
 function bids(m){
  if(m.state.page2BiddersOn===false)return '';
  const rows=(m.bids||[]).map((b,n)=>`<li class="sig-bid-row" data-native-fit-bounds><span class="sig-bid-rank">${String(n+1).padStart(2,'0')}</span><span class="sig-bid-name" data-native-fit="box">${esc(b.name)}</span><strong class="sig-bid-value" data-native-fit="box">${b.isQuiz?'정답':`${money(b.amount)}<small>만</small>`}</strong></li>`).join('');
  const opacity=m.state.page2BiddersOpacity==null?1:Math.max(0,Math.min(100,+m.state.page2BiddersOpacity||0))/100,terms=(m.terms||[]).filter(Boolean).join(' · ');
  return slot('p2-bidders','sig-bids',`<header class="sig-bids-header"><span>현재 입찰</span>${terms?`<small>${esc(terms)}</small>`:''}</header><ol class="sig-bid-list">${rows||'<li class="sig-empty">첫 입찰을 기다리고 있어요</li>'}</ol>`,`style="--sig-bids-opacity:${opacity}"`);
 }
 function parents(m){
  if(m.state.page2ParentsOn===false&&!m.editor)return '';
  const photos=(m.parents||[]).filter(p=>url(p.url)),p=photos[Math.floor(m.now/5000)%Math.max(1,photos.length)];
  if(!p)return m.editor?slot('p2-parents','sig-parent sig-placeholder','부 · 모 · 동배 사진'):'';
  return slot('p2-parents','sig-parent',`<figure><img src="${esc(url(p.url))}" alt="${esc(p.label)} ${esc(p.name||'')}"><figcaption><span>${esc(p.label)}</span>${p.morph?`<div class="sig-parent-copy">${p.name?`<strong>${esc(p.name)}</strong>`:''}<span class="sig-parent-morph">${esc(p.morph)}</span></div>`:p.name?`<strong>${esc(p.name)}</strong>`:''}<small>${photos.indexOf(p)+1} / ${photos.length}</small></figcaption></figure>`);
 }
 function two(m){
  const {state:s,item:i}=m,common=progress(m,2)+ticker(m,2)+banner(m,2);
  if(!i)return common+slot('p2-waiting','sig-waiting',`<span class="sig-waiting-mark">${labels[m.signature].series}</span><h1>다음 개체를<br>준비하고 있어요</h1><p>잠시만 기다려 주세요</p>`);
  const sold=s.mode==='sold';
  const price=m.priceEnabled&&s.page2PriceOn!==false?slot('p2-price','sig-price',`<span>${sold?'낙찰가':'시작가'}</span><strong>${money(sold?i.soldPrice:i.startPrice)}<small>원</small></strong>`):'';
  const result=sold&&m.soldEnabled&&s.page2SoldOn!==false?slot('p2-sold','sig-sold',`<span class="sig-sold-kicker">${league(m)?'RESULT':'SOLD'}<span>낙찰 완료</span></span><h1>${esc(i.name)}</h1><strong class="sig-sold-value">${money(i.soldPrice)}<small>원</small></strong><p>${esc(i.vendorName||'')}</p>`,`data-signature-key="sold:${esc(i.id||i.name)}:${Number(i.soldPrice)||0}"`):'';
  const photo=s.page2PhotoOn!==false&&url(i.photoUrl)?slot('p2-photo','sig-item-photo',`<img src="${esc(url(i.photoUrl))}" alt="${esc(i.name)}">`):'';
  return common+info(m)+VendorMark.slot(i,m.assets,s,'sig-slot')+bids(m)+parents(m)+price+result+photo;
 }
 function heading(m,title,pages=''){
  return `<header class="sig-board-heading">${jjun(m)&&brand(m)==='쭌이네'?mark(m,true):''}<div class="sig-board-title"><p>${esc(m.channel.shortName||m.channel.name||brand(m))}</p><h1>${esc(title)}</h1></div>${pages?`<span class="sig-board-page">${esc(pages)}</span>`:''}</header>`;
 }
 function rankingName(m,row){
  const marks=m.vendorMarks||[],exact=row.key&&marks.find(v=>v.id===row.key),names=marks.filter(v=>v.name===row.name&&(!row.key||row.key===row.name||!v.id||v.id===row.key)),match=exact||(names.length===1?names[0]:null);
  const image=m.summary?.kind==='buyer'?'':url(row.logoUrl||row.logo||match?.logoUrl);
  return `<span class="sig-rank-identity">${image?`<img class="sig-rank-logo" src="${esc(image)}" alt="" loading="eager" decoding="async">`:''}<span class="sig-rank-name" data-native-fit="box">${esc(row.name)}</span></span>`;
 }
 function ranking(m,rows,title,offset=0,unit='원',pagination=''){
  const content=rows.map((r,n)=>`<li class="sig-rank-row" data-native-fit-bounds><span class="sig-rank-number">${String(offset+n+1).padStart(2,'0')}</span>${rankingName(m,r)}<strong class="sig-rank-amount" data-native-fit="box">${money(r.total)}<small>${esc(unit)}</small></strong></li>`).join('');
  return slot('p3-board','sig-board',heading(m,title,pagination)+`<div class="sig-board-columns" aria-hidden="true"><span>순위 / ${m.summary?.kind==='buyer'?'낙찰자':'업체'}</span><span>${unit==='원'?'낙찰금액':'점수'}</span></div><ol class="sig-ranking" start="${offset+1}">${content||'<li class="sig-empty">집계 내역을 기다리고 있어요</li>'}</ol><footer class="sig-board-footer"><span>${esc(brand(m))}</span><span>${dateLabel(m.channel)}</span></footer>`, 'data-signature-board="ranking"');
 }
 function three(m){
  if(m.state.page3On===false)return '';
  if(m.state.quizOn){const s=m.state,closed=s.quizStatus==='closed';return slot('p3-board','sig-board sig-quiz',heading(m,closed?'퀴즈 결과':'깜짝 퀴즈')+`<div class="sig-quiz-body"><h2>${esc(s.quizQuestion||'문제를 준비하고 있어요')}</h2><p>${s.quizStatus==='open'?'채팅으로 정답을 입력해 주세요.':closed?'함께해 주셔서 감사합니다.':'잠시 후 시작합니다.'}</p>${closed?`<div class="sig-quiz-result"><span>정답</span><strong>${esc(s.quizAnswer||'확인 중')}</strong><p>${s.quizWinner?`첫 정답자 · ${esc(s.quizWinner)}`:'정답자 확인 중'}</p></div>`:''}</div>`);}
  if(m.contract==='vendor-order')return slot('p3-board','sig-board',heading(m,'참여업체 진행 순서')+`<div class="sig-order-columns">${(m.order||[]).map(p=>`<section><h2>${p.part}부</h2><ol style="--sig-order-count:${Math.max(1,p.rows.length)}">${p.rows.map(r=>`<li${r.current?' aria-current="step"':''}><span>${String(r.order).padStart(2,'0')}</span><strong>${esc(r.name)}</strong>${r.current?'<small>진행 중</small>':''}</li>`).join('')||'<li>등록된 업체가 없어요</li>'}</ol></section>`).join('')}</div>`,'data-signature-board="order"');
  if(m.contract==='tournament')return slot('p3-board','sig-board',heading(m,m.state.page3Title||'대진표')+`<div class="sig-matches">${Array.from({length:Math.ceil((m.scoreRows||[]).length/2)},(_,n)=>{const a=m.scoreRows[n*2],b=m.scoreRows[n*2+1];return `<article><div><strong>${esc(a.name)}</strong><span>${money(a.total)}${esc(m.scoreUnit||'원')}</span></div><small>VS</small><div><strong>${esc(b?.name||'대기')}</strong><span>${b?money(b.total)+esc(m.scoreUnit||'원'):'—'}</span></div></article>`;}).join('')||'<p class="sig-empty">집계 내역을 기다리고 있어요</p>'}</div>`);
  if(m.contract==='academy')return ranking(m,m.scoreRows||[],m.state.page3Title||'순위',0,m.scoreUnit||'점');
  const scene=m.summary;return scene?ranking(m,scene.rows,scene.kind==='buyer'?'낙찰자별 낙찰금액':'업체별 낙찰금액',scene.offset||0,'원',scene.pages>1?`${scene.page} / ${scene.pages}`:''):'';
 }
 function render(model){const m={now:Date.now(),state:{},channel:{},...model};m.signature=kinds.has(m.signature)?m.signature:'cinema';return `<section class="sig-scene" data-signature="${m.signature}" data-signature-page="${m.page}">${m.page===1?program(m)+progress(m,1)+hosts(m)+banner(m,1)+ticker(m,1):m.page===2?two(m):three(m)}</section>`;}
 return Object.freeze({render,kinds:Object.freeze([...kinds])});
});
