(function(root,factory){
 'use strict';const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('./broadcast-native-renderer'):root.CreoBroadcastNative,common?require('./broadcast-vendor-mark'):root.CreoBroadcastVendorMark,common?require('./broadcast-material-content'):root.CreoBroadcastMaterialContent);
 if(common)module.exports=api;else root.CreoBroadcastMobile=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Native,VendorMark,Content){
 'use strict';
 const {esc,dateLabel}=Native,url=VendorMark.safeUrl;
 const kinds=new Set(['live','collection','focus','score']);
 const money=value=>Math.max(0,Number(value)||0).toLocaleString('ko-KR',{maximumFractionDigits:4});
 const slot=(id,classes,body,extra='')=>`<div class="mob-slot ${classes}" data-layout-slot="${id}" ${extra}>${body}</div>`;
 const fit=text=>`<span data-native-fit="box">${esc(text)}</span>`;
 const check='<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 4 4L19 6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 const materials=new Set(['porcelain-native','graphite-glass','cinema-scarlet','signal-modern','daylight-air','bronze-vault','oled-live','rtb-signal']);
 const skin=m=>materials.has(m.material)?'<i class="mat-skin" aria-hidden="true"><i class="mat-skin-body"></i><i class="mat-skin-rim"></i><i class="mat-skin-light"></i></i>':'';
 const palace=m=>(m.variant||m.channel.broadcastTheme)==='material-grand-palace';
 const seal='<creo-gala-seal aria-hidden="true">大</creo-gala-seal>';
 const grandMark='<span class="gala-brand" role="img" aria-label="전국 크레大자랑"><span>전국 크레</span>'+seal+'<span>자랑</span></span>';
 function materialProgram(m){
  if(palace(m))return '<header class="gala-mast">'+grandMark+'</header>';
  if(m.material==='rtb-signal')return '<header class="mob-program mat-program rtb-mast"><span class="rtb-mark" role="img" aria-label="RTB"></span><span class="rtb-subtitle">Recessive Trait Broadcast</span></header>';
  let logos=(m.vendorMarks||[]).filter(v=>url(v.logoUrl)).slice(0,4);
  if(!logos.length&&String(m.channel.name||'').includes('쭌이네')&&String(m.channel.name||'').includes('크레마인'))logos=[{name:'쭌이네',logoUrl:'/assets/jjunine/official-logo-alpha.png'},{name:'크레마인',logoUrl:'/assets/broadcast-materials/cremine-logo.webp'}];
  const pair=logos.map(v=>`<img class="mat-program-logo" src="${esc(url(v.logoUrl))}" alt="${esc(v.name)}">`).join('<span aria-hidden="true">×</span>');
  return `<header class="mob-program mat-program">${pair?`<div class="mat-program-brand-logos" data-count="${logos.length}">${pair}</div>`:''}<div class="mob-program-brand"><strong>${esc(m.channel.shortName||m.channel.name||brand(m.channel))}</strong></div></header>`;
 }
 function brand(c){const id=String(c.id||'');return c.nationalRound||/^national-cre(?:-|$)/.test(id)?'전국크레자랑':/^clab(?:-|$)/.test(id)?'씨랩':/^jjunine(?:-|$)/.test(id)?'쭌이네':/^rtb(?:-|$)/.test(id)?'RTB':c.name||'경매 방송';}
 function detail(c){const title=c.shortName||c.name||'',name=brand(c),date=dateLabel(c),parts=date.match(/^(\d+)\.(\d+)/),dated=parts&&new RegExp('(?:^|\\D)0?'+parts[1]+'(?:[./-]|월\\s*)0?'+parts[2]+'(?:\\D|$)').test(title);return [title!==name?title:'',dated?'':date].filter(Boolean).join(' · ');}
 function program(m){const name=brand(m.channel),sub=detail(m.channel);return `<header class="mob-program"><div class="mob-program-brand">${name==='쭌이네'?'<img src="/assets/jjunine/official-logo-alpha.png" alt="" class="mob-brand-logo">':''}<strong>${esc(name)}</strong></div>${sub?`<p class="mob-program-detail">${esc(sub)}</p>`:''}</header>`;}
 // The two faces are one placement. Updating a bid must not restart the clock.
 function galaCount(m){
  const {total,completed}=Native.progressCounts(m.progress);
  const count=m.state.page2ProgressOn!==false;
  const live=m.item&&m.state.mode==='live'&&m.item.status!=='sold'&&m.state.quizOn!==true;
  const terms=live&&m.state.page2BidTermsOn!==false?(m.terms||[]).map(text=>{
   const part=String(text).match(/^(시작가|입찰단위)\s+([\d,]+(?:\.\d+)?)(?:만원)?$/u);
   if(!part||!(Number(part[2].replaceAll(',',''))>0))return '';
   return `<div class="gala-term" aria-label="${esc(text)}"><span>${part[1]}</span> <b>${esc(part[2])}</b></div>`;
  }).filter(Boolean).join('<span class="gala-divider" aria-hidden="true">/</span>'):'';
  if(!count&&!terms)return '';
  const value=total?`<strong aria-label="완료된 개체 ${completed} / ${total}">${completed}<small>/${total}</small></strong>`:'<span class="gala-idle">추첨 대기</span>';
  const front=count?`<div class="mat-count-head" data-native-fit="rail"><span class="mob-count-label">전국크레대자랑</span> ${value}</div>`:'';
  const back=terms?`<div class="gala-pricing" data-native-fit-bounds><div class="gala-terms" data-native-fit="rail">${terms}</div></div>`:'';
  const bar=count&&total?`<progress class="mat-count-track" value="${completed}" max="${total}" aria-label="${total}개 중 ${completed}개 완료"></progress>`:'';
  return slot('p2-progress','mob-count gala-count',skin(m)+front+back+bar,
   `data-count-mode="${total?'completed':'waiting'}"${front&&back?' data-switching':''} data-draw-size="${total>99?'wide':'regular'}" data-draw-item="${esc(m.item?.id||'')}"`);
 }
 function progress(m,page){
  if(page===2&&palace(m))return galaCount(m);
  if(m.state[`page${page}ProgressOn`]===false)return '';
  const {total,value,completed,remaining,draw}=Native.progressCounts(m.progress);
  if(draw&&!total&&palace(m)){
   const label='<span class="gala-idle">추첨 대기</span>';
   return slot('p'+page+'-progress',page===2?'mob-count':'mob-progress',(palace(m)?seal:'')+label,'data-count-mode="waiting"');
  }
  const galaPageOne=page===1&&palace(m);
  const mode=galaPageOne?'data-count-mode="completed"':draw?'data-count-mode="remaining"':'';
  if(page===2){
   const head=`${palace(m)?seal:''}<span class="mob-state-dot" aria-hidden="true"></span><span class="mob-count-label">${draw?'남음':m.item?'진행':'대기'}</span><strong>${value}<small> / ${total}</small></strong>`;
   return slot('p2-progress','mob-count',m.material?`${skin(m)}<div class="mat-count-head">${head}</div><progress class="mat-count-track" value="${completed}" max="${total||1}" aria-label="${total}개 중 ${completed}개 완료"></progress>`:head,mode);
  }
  const title=galaPageOne?'완료':draw?'남음':'오늘의 경매';
  const summary=galaPageOne?'패널 포함':completed+'개 완료';
  return slot('p1-progress','mob-progress',`<div class="mob-progress-head"><span>${title}</span><strong>${galaPageOne?completed:value}<small> / ${total}</small></strong></div><progress value="${completed}" max="${total||1}" aria-label="${total}개 중 ${completed}개 완료"></progress><div class="mob-progress-foot"><span>${summary}</span><span>${draw?'무작위 추첨':remaining+'개 남음'}</span></div>`,mode);
 }
 function ticker(m,page){
  if(m.state[`page${page}TickerOn`]===false)return '';
  const rows=String(m.state[`page${page}Ticker`]||m.channel.description||'').split(/\r?\n/).map(t=>t.trim()).filter(Boolean);if(!rows.length)return '';
  const interval=Math.max(1,Math.min(30,+m.state[`page${page}TickerInterval`]||5));
  const index=Math.floor(m.now/(interval*1000))%rows.length;
  let counter='';
  if(m.material==='rtb-signal'&&rows.length>1){
   // Limit the indicator to the end track, even for a long list of notices.
   const size=Math.min(7,rows.length),first=Math.max(0,Math.min(index-3,rows.length-size));
   const dots=Array.from({length:size},(_,n)=>{
    const position=first+n,more=n===0&&first>0||n===size-1&&position<rows.length-1;
    return `<i${position===index?' class="is-current"':more?' class="is-edge"':''}></i>`;
   }).join('');
   counter=`<span class="rtb-ticker-index" role="img" aria-label="자막 ${rows.length}개 중 ${index+1}번째">${dots}</span>`;
  }
  return slot(`p${page}-ticker`,'mob-ticker',`${skin(m)}<span class="mob-ticker-label">안내</span><span class="mob-ticker-copy" data-native-fit="box">${esc(rows[index])}</span>${counter}`);
 }
 function banner(m,page,hasReference=false){
  if(m.state[`page${page}BannerOn`]===false)return '';
  const key=page===2&&palace(m)&&!hasReference?'p2-solo-banner':`p${page}-banner`;
  const rows=(m.assets||[]).filter(a=>a.kind==='banner'&&(a.page==='all'||a.page===String(page))).sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0));
  const source=url(m.state[`page${page}BannerUrl`])||url(rows[Math.floor(m.now/6000)%Math.max(1,rows.length)]?.imageUrl);
  if(!source)return m.editor?slot(key,'mob-banner mob-placeholder','배너 이미지'):'';
  return slot(key,'mob-banner',/\.(mp4|webm)(?:[?#]|$)/i.test(source)?`<video src="${esc(source)}" autoplay muted playsinline loop></video>`:`<img src="${esc(source)}" alt="방송 배너">`);
 }
 function hosts(m){return m.state.page1HostsOn===false?'':[1,2,3].map(n=>{
  const name=String(m.state[`hostName${n}`]||'').trim(),role=String(m.state[`hostRole${n}`]||'').trim();
  return name?slot(`p1-host-${n}`,'mob-host',`${skin(m)}<div class="mob-host-copy" data-native-fit-bounds><strong class="mob-host-name">${fit(name)}</strong>${role?`<span class="mob-host-role${/^@/.test(role)?' is-handle':''}">${fit(role)}</span>`:''}</div>`):'';
 }).join('');}
 function info(m){
  if(m.state.page2InfoOn===false)return '';
  const i=m.item,showVendor=m.state.page2VendorTagOn!==false&&String(i.vendorName||'').trim();
  const traits=(m.traits||[]).filter(t=>String(t.text||'').trim()).map(t=>`<span${t.accent?' class="is-accent"':''}>${esc(t.text)}</span>`).join('');
  const copy=`<div class="mob-info-main"><div class="mob-info-head">${skin(m)}<strong class="mob-lot">${esc(i.name)}</strong>${showVendor&&i.vendorName?`<span class="mob-vendor">${esc(i.vendorName)}</span>`:''}</div>${traits?`<div class="mob-traits">${skin(m)}${traits}</div>`:''}</div>`;
  const entryNote=m.material==='rtb-signal'&&i.attributes?.morph_standard==='rtb-v1';
  const lines=entryNote&&m.note?m.note.split(/\r\n?|\n/):m.material?Content.noteLines(m.note):String(m.note||'').trim()?[m.note]:[];
  const note=m.state.page2NoteOn!==false&&lines.length?`<div class="mob-note${m.material?' mat-note-static':''}">${lines.map(line=>`<span>${esc(line)}</span>`).join('')}</div>`:'';
  const flow=m.material?Content.flow(m.material,m.state):null;
  return slot('p2-info','mob-info',copy+note,`data-mobile-key="${esc(i.id||i.name)}"${flow?` data-native-info-fit="1" data-content-fit-min=".875" data-content-flow="${flow.mode}" data-content-default-width="${flow.base.width}" data-content-default-height="${flow.base.height}"`:''}`);
 }
 function bids(m){
  const split=m.material==='rtb-signal';
  if(m.state.page2BiddersOn===false&&!split)return '';
  const rows=(m.material?(m.bids||[]).slice(0,m.material==='rtb-signal'?1:3):(m.bids||[])).map((b,n)=>`<li class="mob-bid-row" data-rank="${n+1}" data-native-fit-bounds>${m.material?'':`<span class="mob-bid-rank">${n+1}</span>`}<span class="mob-bid-name" ${m.material?`title="${esc(b.name)}"`:'data-native-fit="box"'}>${esc(b.name)}</span><strong class="mob-bid-value" data-native-fit="${palace(m)?'rail':'box'}">${b.isQuiz?'정답':`${money(Number(b.amount)*(m.material&&!palace(m)?10000:1))}<small>${palace(m)?'만원':m.material?'원':'만'}</small>`}</strong></li>`).join('');
  const terms=(m.terms||[]).filter(Boolean).join(' · '),opacity=m.state.page2BiddersOpacity==null?1:Math.max(0,Math.min(100,+m.state.page2BiddersOpacity||0))/100;
  const materialTerms=palace(m)?'':(m.terms||[]).filter(Boolean).map(term=>{
   const match=String(term).match(/^(시작가|입찰단위)\s+(.+)$/u);
   if(match&&m.material==='rtb-signal'){
    const value=match[2].replace(/만원$/u,'').trim();
    if(!value)return '';
    return `<div class="mat-bid-term" data-native-fit-bounds aria-label="${esc(term)}"><span class="mat-bid-term-label">${esc(match[1])}</span><strong class="mat-bid-term-value" data-native-fit="box">${esc(value)}</strong></div>`;
   }
   return match?`<div class="mat-bid-term" data-native-fit-bounds><span class="mat-bid-term-label">${esc(match[1])}</span><strong class="mat-bid-term-value" data-native-fit="box">${esc(match[2])}</strong></div>`:`<div class="mat-bid-term mat-bid-term-extra" data-native-fit-bounds><strong class="mat-bid-term-value" data-native-fit="box">${esc(term)}</strong></div>`;
  }).join('');
  const head=m.material?(materialTerms?`<header class="mob-bids-head mat-bid-terms">${materialTerms}</header>`:''):`<header class="mob-bids-head"><span>현재 입찰</span>${terms?`<small>${esc(terms)}</small>`:''}</header>`;
  const guide=split&&!palace(m)&&materialTerms?slot('p2-bid-terms','rtb-terms',`<div class="mat-bid-terms">${materialTerms}</div>`):'';
  if(m.state.page2BiddersOn===false)return guide;
  return guide+slot('p2-bidders','mob-bids',`${skin(m)}${split?'':head}<ol class="mob-bid-list">${rows||(palace(m)?'<li class="mob-empty">입찰 대기</li>':'<li class="mob-empty">첫 입찰을 기다리고 있어요</li>')}</ol>`,`style="--mob-bids-opacity:${opacity}"${m.material?` data-material-bid-block="1" data-mobile-key="bids:${esc(m.item?.id||m.item?.name||'')}"`:''}`);
 }
 function referenceFrame(m){
  const rtb=m.material==='rtb-signal';
  const gala=palace(m),sample=gala&&m.editor&&m.referencePreview==='family';
  if(!m.item||gala&&m.editor&&m.referencePreview==='solo')return null;
  if(!sample&&(m.state.page2ParentsOn===false&&(!m.editor||rtb)||gala&&m.state.layoutPlacements?.['p2-parents']?.visible===false))return null;
  const role=rtb&&['sire','dam','sibling','hatchling','mating'].includes(m.state.page2ParentRole)?m.state.page2ParentRole:'';
  const rows=(m.parents||[]).filter(p=>url(p.url)&&(!role||p.role===role));
  if(sample&&!rows.length)rows.push({label:'부',name:'사진 예시',url:'/assets/broadcast-materials/demo-gecko.webp'});
  return {role,rows,photo:rows[Math.floor(m.now/5000)%Math.max(1,rows.length)]};
 }
 function parents(m,reference){
  if(!reference)return '';
  const {role,rows,photo:p}=reference;
  if(palace(m)&&!p)return '';
  if(!p)return m.editor?slot('p2-parents','mob-parent mob-placeholder',role?'선택한 사진 없음 · 송출 숨김':'부 · 모 · 동배 사진'):'';
  const morph=m.material==='rtb-signal'?p.morph:'';
  const compact=morph&&((p.name||'').length+morph.length>48);
  const picture=`<img src="${esc(url(p.url))}" alt="${esc([p.label,p.name,morph].filter(Boolean).join(' '))}">`;
  if(palace(m)){
   const extra=morph?`<div class="gala-detail"${morph.length>22?' data-long':''}>${esc(morph)}</div>`:'';
   const label=`<figcaption class="gala-photo-label"><div class="gala-lineage"><span>${esc(p.label)}</span>${p.name?` <strong>${esc(p.name)}</strong>`:''}</div>${extra}</figcaption>`;
   const count=rows.length>1?`<small class="gala-photo-count">${rows.indexOf(p)+1}/${rows.length}</small>`:'';
   return slot('p2-parents','mob-parent',`<figure><div class="mat-parent-media">${picture}${count}</div>${label}</figure>`);
  }
  const detail=morph?`<div class="rtb-parent-morph">${esc(morph)}</div>`:'';
  return slot('p2-parents','mob-parent',`<figure>${m.material?`<div class="mat-parent-media">${picture}</div>`:picture}<figcaption${compact?' class="rtb-compact"':''}><span>${esc(p.label)}</span>${p.name?`<strong>${esc(p.name)}</strong>`:''}<small${m.material==='rtb-signal'&&rows.length===1?' data-single':''}>${rows.indexOf(p)+1} / ${rows.length}</small>${detail}</figcaption></figure>`);
 }
 function buyerAmounts(m){
  if(m.material!=='rtb-signal')return '';
  const vendors=palace(m);
  const rows=((vendors?m.vendorLeaders:m.buyerLeaders)?.amount||[]).slice(0,3);
  if(!rows.length&&!m.editor)return '';
  const trophy='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M6 3h12v5a6 6 0 0 1-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 2v5m-4 2h8"/></svg>';
  const list=rows.map(({name,total,provisional},i)=>{
   const amount=money(total/10000);
   const ratio=Math.max(0,Math.min(1,total/(rows[0].total||1)));
   return `<li${provisional?' class="rtb-live-lead"':''}${amount.length>7?' data-precise="1"':''} style="--rtb-ratio:${ratio}"><i class="rtb-place" aria-hidden="true">${i+1}</i><span class="rtb-buyer-name">${esc(name)}</span><strong class="rtb-buyer-total">${amount}</strong><i class="rtb-share" aria-hidden="true"></i></li>`;
  }).join('');
  const body=list?`<ol aria-label="${vendors?'실시간 업체 순위 상위 3곳':'낙찰자별 누적 낙찰액 상위 3명'}">${list}</ol>`:'<p>첫 낙찰 후 표시됩니다</p>';
  return slot('p2-buyer-amount','rtb-buyers',`<div class="rtb-standings">${vendors?'<span class="gala-vendor-label">업체 순위 <small>(만원)</small></span>':''}<h2>${trophy}${vendors?'실시간 업체 순위':'실시간 누적 낙찰액'} <small>(단위: 만)</small></h2>${body}</div>`);
 }
 function two(m){
  const ref=referenceFrame(m);
  const common=progress(m,2)+ticker(m,2)+banner(m,2,!!ref?.photo)+buyerAmounts(m),i=m.item,s=m.state;
  if(!i&&palace(m))return common+slot('p2-waiting','mob-waiting gala-wait',grandMark+'<h1>'+(!m.progress?.total?'잠시 후 시작합니다':m.progress.completed>=m.progress.total?'추첨 종료':'다음 추첨을 준비 중입니다')+'</h1>');
  if(!i)return common+slot('p2-waiting','mob-waiting',`<span class="mob-state-dot" aria-hidden="true"></span><h1>다음 개체를 준비하고 있어요</h1><p>잠시만 기다려 주세요</p>`);
  const sold=s.mode==='sold';
  const highest=m.material?Math.max(0,...(m.bids||[]).filter(b=>!b.isQuiz).map(b=>Number(b.amount)*10000||0)):0;
  const price=!palace(m)&&m.priceEnabled&&s.page2PriceOn!==false&&(!m.material||s.page2BiddersOn===false)?slot('p2-price','mob-price'+(m.material?' mat-current':''),`${skin(m)}<span class="mat-current-label">${sold?'낙찰가':highest?'현재가':'시작가'}</span><strong data-native-fit="box">${money(sold?i.soldPrice:highest||i.startPrice)}<small>원</small></strong>`):'';
  // A closed lot can be awarded manually. Never infer its winner from the
  // highest bid or expose the buyer's private name on a public source.
  const alias=m.material?String(i.winnerAlias||'').trim():'';
  const winner=alias?`<strong class="mob-sold-winner">${esc(alias)}</strong>`:'';
  const seller=String(i.vendorName||'').trim()?`<p>${esc(i.vendorName)}</p>`:'';
  const badge=m.material==='rtb-signal'?'':`<div class="mob-sold-state">${check}<span>낙찰 완료</span></div>`;
  const result=sold&&m.soldEnabled&&s.page2SoldOn!==false?slot('p2-sold','mob-sold',`${palace(m)?seal:''}${badge}<h1>${esc(i.name)}</h1>${winner}<strong class="mob-sold-amount">${money(i.soldPrice)}<small>원</small></strong>${seller}`,`${badge?'':'role="group" aria-label="낙찰 결과" '}data-mobile-key="sold:${esc(i.id||i.name)}:${Number(i.soldPrice)||0}"`):'';
  const photo=!palace(m)&&s.page2PhotoOn!==false&&url(i.photoUrl)?slot('p2-photo','mob-item-photo',`<img src="${esc(url(i.photoUrl))}" alt="${esc(i.name)}">`):'';
  let vendor=VendorMark.slot(i,m.assets,s,'mob-slot');
  const dock=m.material?Content.flow(m.material,s,'p2-vendor-logo'):null;
  if(dock?.base)vendor=vendor.replace('data-layout-slot="p2-vendor-logo"',`data-layout-slot="p2-vendor-logo" data-content-dock="${dock.dock?'auto':'manual'}" data-content-default-x="${dock.base.x}" data-content-default-y="${dock.base.y}" data-content-default-width="${dock.base.width}" data-content-default-height="${dock.base.height}"`);
  return common+info(m)+vendor+bids(m)+parents(m,ref)+price+result+photo;
 }
 function boardHead(m,title,pagination=''){return `<header class="mob-board-head"><div><h1>${esc(title)}</h1><p class="mob-board-context">${esc(detail(m.channel)||brand(m.channel))}</p></div>${pagination?`<span class="mob-board-page">${esc(pagination)}</span>`:''}</header>`;}
 function rankName(m,row,buyer){
  const marks=m.vendorMarks||[],byId=row.key&&marks.find(v=>v.id===row.key),named=marks.filter(v=>v.name===row.name&&(!row.key||row.key===row.name||!v.id||v.id===row.key)),match=byId||(named.length===1?named[0]:null),source=buyer?'':url(row.logoUrl||row.logo||match?.logoUrl);
  return `<span class="mob-rank-identity">${source?`<img class="mob-rank-logo" src="${esc(source)}" alt="">`:''}<span class="mob-rank-name" data-native-fit="box">${esc(row.name)}</span></span>`;
 }
 function rank(m,rows,title,offset=0,unit='원',pagination='',buyer=false){
  if(palace(m)&&unit==='원')return galaRanking(m,rows,offset,pagination,buyer);
  if(m.material&&unit==='원')return materialSummary(m,rows,title,offset,pagination,buyer);
  const list=rows.map((r,n)=>`<li class="mob-rank-row" data-rank="${offset+n+1}" data-native-fit-bounds><span class="mob-rank-number">${offset+n+1}</span>${rankName(m,r,buyer)}<strong class="mob-rank-amount" data-native-fit="box">${money(r.total)}<small>${esc(unit)}</small></strong></li>`).join('');
  return slot('p3-board','mob-board',boardHead(m,title,pagination)+`<ol class="mob-ranking" start="${offset+1}">${list||'<li class="mob-empty">집계 내역을 기다리고 있어요</li>'}</ol><footer class="mob-board-foot"><span>${esc(brand(m.channel))}</span><span>${dateLabel(m.channel)}</span></footer>`,'data-mobile-board="ranking"');
 }
 function galaRanking(m,rows,offset,pagination,buyer){
  const heading=buyer?'낙찰자별 누적 낙찰액':'업체별 낙찰액';
  const list=rows.map((r,n)=>`<li data-rank="${offset+n+1}" data-native-fit-bounds><span class="gala-number">${offset+n+1}</span>${rankName(m,r,buyer)}<strong data-native-fit="box">${money(r.total)}<small>원</small></strong></li>`).join('');
  const {remaining,total}=Native.progressCounts(m.progress);
  const page=pagination?`<span class="gala-pages">${esc(pagination)}</span>`:'';
  return slot('p3-board','mob-board gala-board',`<header>${grandMark}<h1>${heading}</h1>${page}</header><ol start="${offset+1}">${list||'<li class="gala-empty">첫 낙찰을 기다립니다</li>'}</ol><footer><span>${esc(dateLabel(m.channel))}</span>${total?`<span>남음 <b>${remaining}</b> / ${total}</span>`:''}</footer>`,'data-mobile-board="gala"');
 }
 function materialSummary(m,rows,title,offset,pagination,buyer){
  const cards=rows.map((r,n)=>{
   const mark=(m.vendorMarks||[]).find(v=>r.key?v.id===r.key:v.name===r.name),logo=buyer?'':url(r.logoUrl||r.logo||mark?.logoUrl);
   return `<article class="mat-summary-vendor" data-rank="${offset+n+1}" data-native-fit-bounds>${skin(m)}<div class="mat-summary-identity">${logo?`<img class="mat-summary-logo" src="${esc(logo)}" alt="">`:''}<strong class="mat-summary-name" data-native-fit="box" data-native-fit-bounds data-native-fit-min=".15">${esc(r.name)}</strong></div><strong class="mat-summary-amount" data-native-fit="box">${money(r.total)}<small>원</small></strong></article>`;
  }).join('');
  const currentSold=m.item?.status==='sold',result=currentSold?m.item:m.featuredSold,valid=result&&Number(result.soldPrice)>0;
  const p=m.progress||{},total=Math.max(0,Number(p.total)||0),completed=Math.min(total,Math.max(0,Number(p.completed)||0));
  const featured=valid?`<section class="mat-featured-result" data-native-fit-bounds>${skin(m)}<span class="mat-featured-label">${currentSold?'낙찰 결과':'최고 낙찰'}</span><strong class="mat-featured-lot"><span data-native-fit="box" data-native-fit-min=".1">${esc(result.name)}</span></strong><strong class="mat-featured-amount" data-native-fit="box">${money(result.soldPrice)}<small>원</small></strong>${m.material==='oled-live'&&total?`<span class="mat-complete-ring" style="--mat-completed:${completed/total*100}%" aria-label="${total}개 중 ${completed}개 완료"><b>${Math.round(completed/total*100)}<small>%</small></b></span>`:''}</section>`:'';
  const heading=`<header class="mob-board-head"><h1><span data-native-fit="box">${esc(title==='업체별 낙찰금액'?'경매 현황':title)}</span></h1>${pagination?`<span class="mob-board-page">${esc(pagination)}</span>`:''}</header>`;
  return slot('p3-board','mob-board mat-board',heading+`<div class="mat-summary" data-count="${rows.length}">${cards||'<p class="mob-empty">집계 내역을 기다리고 있어요</p>'}</div>`+featured+`<footer class="mob-board-foot"><span>${esc(brand(m.channel))}</span><span>${dateLabel(m.channel)}</span></footer>`,`data-mobile-board="material-summary" data-vendor-count="${rows.length}" data-featured="${valid?'1':'0'}"`);
 }
 function three(m){
  const s=m.state;if(s.page3On===false)return '';
  if(s.quizOn){const closed=s.quizStatus==='closed';return slot('p3-board','mob-board mob-quiz',boardHead(m,closed?'퀴즈 결과':'깜짝 퀴즈')+`<div class="mob-quiz-body"><h2>${esc(s.quizQuestion||'문제를 준비하고 있어요')}</h2><p>${s.quizStatus==='open'?'채팅으로 정답을 입력해 주세요.':closed?'함께해 주셔서 감사합니다.':'잠시 후 시작합니다.'}</p>${closed?`<div class="mob-quiz-result"><span>정답</span><strong>${esc(s.quizAnswer||'확인 중')}</strong><p>${s.quizWinner?`첫 정답자 · ${esc(s.quizWinner)}`:'정답자 확인 중'}</p></div>`:''}</div>`);}
  if(m.contract==='vendor-order')return slot('p3-board','mob-board',boardHead(m,'참여업체 진행 순서')+`<div class="mob-order-columns">${(m.order||[]).map(p=>`<section><h2>${p.part}부</h2><ol style="--mob-order-count:${Math.max(1,p.rows.length)}">${p.rows.map(r=>`<li${r.current?' aria-current="step"':''}><span>${String(r.order).padStart(2,'0')}</span><strong>${esc(r.name)}</strong>${r.current?'<small>진행 중</small>':''}</li>`).join('')||'<li>등록된 업체가 없어요</li>'}</ol></section>`).join('')}</div>`);
  if(m.contract==='tournament')return slot('p3-board','mob-board',boardHead(m,s.page3Title||'대진표')+`<div class="mob-matches">${Array.from({length:Math.ceil((m.scoreRows||[]).length/2)},(_,n)=>{const a=m.scoreRows[n*2],b=m.scoreRows[n*2+1];return `<article><div><strong>${esc(a.name)}</strong><span>${money(a.total)}${esc(m.scoreUnit||'원')}</span></div><small>VS</small><div><strong>${esc(b?.name||'대기')}</strong><span>${b?money(b.total)+esc(m.scoreUnit||'원'):'—'}</span></div></article>`;}).join('')||'<p class="mob-empty">집계 내역을 기다리고 있어요</p>'}</div>`);
  if(m.contract==='academy')return rank(m,m.scoreRows||[],s.page3Title||'순위',0,m.scoreUnit||'점');
  const scene=m.summary;return scene?rank(m,scene.rows,scene.kind==='buyer'?'낙찰자별 낙찰금액':'업체별 낙찰금액',scene.offset||0,'원',scene.pages>1?`${scene.page} / ${scene.pages}`:'',scene.kind==='buyer'):'';
 }
 // Set visibility on the scene so toggling never remounts the live bid or ticker.
 function rtbDisplay(m){
  if(m.material!=='rtb-signal'||m.page!==2)return '';
  return (m.state.page2BidTermsOn===false?' data-rtb-terms-off':'')+
         (m.state.page2BuyerAmountOn===false?' data-rtb-rank-off':'');
 }
 function render(model){const m={now:Date.now(),state:{},channel:{},...model};m.mobile=kinds.has(m.mobile)?m.mobile:'live';m.material=materials.has(m.material)?m.material:'';return `<section class="mob-scene" data-mobile="${m.mobile}" data-mobile-page="${m.page}"${rtbDisplay(m)}>${m.page===1?(m.material?materialProgram(m):program(m))+progress(m,1)+hosts(m)+banner(m,1)+ticker(m,1):m.page===2?two(m):three(m)}</section>`;}
 return Object.freeze({render,kinds:Object.freeze([...kinds])});
});
