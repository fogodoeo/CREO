(() => {
 'use strict';
 const Core=window.CreoInboundCore,Origin=window.CreoOriginCore,esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const names={parge:'파르게',dodosi:'도도시'},fmt=d=>`${Number(d.slice(5,7))}/${Number(d.slice(8))}(${['일','월','화','수','목','금','토'][Core.dow(d)]})`;
 const source=p=>p.carrier==='parge'?data.parge.source:p.estimateBasis==='region'?data.dodosi.source:p.origin?.source||data.dodosi.source;
 const deliveryNotice='<p class="inbound-notice">배송 일정은 참고용입니다.<strong>방송 시작 전까지 도착하도록 준비해 주세요.</strong></p>';
 let data,failed=false,context,milestones=new Map(),lastTrigger,selections={},areaIds={},saving=false;
 async function ready(){if(data)return;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);try{const r=await fetch('/broadcast-inbound-data.json?v=20261009-high-rank',{cache:'no-cache',signal:controller.signal});if(!r.ok)throw Error();const v=await r.json();if(v.version!==1||!Array.isArray(v.dodosi?.origins)||!Array.isArray(v.parge?.origins))throw Error();data=v;failed=false;}catch{failed=true;}finally{clearTimeout(timer);}}
 function destinationLine(p){return p.destination?`<dl class="inbound-destination"><dt>도착지</dt><dd>${esc(p.destination)}${p.destinationPhone?`<a class="inbound-phone" href="tel:${p.destinationPhone.replace(/\D/g,'')}" aria-label="${esc(p.destination+'에 전화 '+p.destinationPhone)}">${esc(p.destinationPhone)}</a>`:''}</dd></dl>`:'';}
 function basisLine(p){
  if(!p.estimated)return '';
  const sameName=p.choices.some(o=>o.id!==p.origin.id&&Origin.compact(o.shop)===Origin.compact(p.origin.shop));
  const shop=p.origin.shop+(sameName?' · '+Origin.shopLocation(p.origin,p.choices):'');
  return `<p class="inbound-basis">${esc(p.estimateBasis==='nearby'?`${p.basisLabel} 인근 · ${shop} 기준`:`${p.basisLabel} 기준 · 출발지에 따라 달라요`)}</p>`;
 }
 function details(p){
  if(p.requiresSelection)return '<p class="inbound-review">출발지 선택 후 안내</p>';
  if(p.status==='review'){
   return `<a class="inbound-review-link" href="${esc(source(p))}" target="_blank" rel="noopener" aria-label="${names[p.carrier]} 마감일 확인">마감일 확인 ↗</a>`;
  }
  return `<p class="inbound-deadline">${p.estimated?'<span class="inbound-estimate">예상</span>':''}<strong>${fmt(p.actionDate)}</strong>까지${p.status==='missed'?'<span class="inbound-warning">기한 지남</span>':p.status==='today'?'<span class="inbound-warning">오늘까지</span>':''}</p>`;
 }
 function routeLine(p){
  if(p.status==='review')return '';
  return `<ol class="inbound-route" aria-label="${names[p.carrier]} 운송 일정">${[[p.actionLabel,p.actionDate],[p.departureLabel,p.departureDate],['대구 도착',p.arrivalDate]].map(([label,date])=>`<li><span>${esc(label)}</span><strong>${fmt(date)}</strong></li>`).join('')}</ol>${p.arrivalDate===p.broadcastDate?'<p class="inbound-basis">방송 당일 도착편 · 도착 시각을 확인해 주세요.</p>':''}`;
 }
 function compute(date){const s=context.state,today=new Date(Date.parse(s.now)+9*3600000).toISOString().slice(0,10);return ['parge','dodosi'].map(c=>{const choice=selections[c],plan=Core.forSelection(data,c,s.vendor.region,choice,date,today);return {...plan,carrier:c,broadcastDate:date,selection:choice,destination:s.inboundDestinations?.[c]||Core.destination(data,c),destinationPhone:s.inboundDestinationPhones?.[c]||Core.destinationPhone(data,c)};});}
 function originControl(p){
  if(!p.choices.length)return '';
  const {selected,own,place,places,recommended}=p.selection,isOwn=selected&&selected===own?.id,label=selected?(isOwn?'우리 업체 · ':'출발지 · ')+(p.origin?.shop||'다시 선택'):'출발 정거샵 선택';
  const choice=o=>`<option value="${esc(o.id)}" ${selected===o.id?'selected':''}>${esc(o.area+' · '+o.shop)}</option>`;
  const real=p.choices.filter(o=>!o.regionalDefault).sort((a,b)=>a.area.localeCompare(b.area,'ko')||a.shop.localeCompare(b.shop,'ko')),regional=p.choices.filter(o=>o.regionalDefault);
  const candidates=p.candidates||[],suggestions=p.requiresSelection?candidates.map(plan=>({origin:plan.origin,plan})):recommended.map(origin=>({origin}));
  const suggestionHTML=suggestions.length?`<p class="inbound-location-basis">${p.requiresSelection?'방송 전 도착편 · 늦게 맡길 수 있는 순':'인근 정거샵'}</p><div class="inbound-recommendations">${suggestions.map(({origin:o,plan})=>`<button type="button" data-inbound-pick="${esc(o.id)}" data-carrier="${p.carrier}"><span><strong>${esc(o.shop)}</strong><small>${esc(Origin.shopLocation(o,p.choices))}</small>${plan?`<small>${fmt(plan.actionDate)} ${plan.actionLabel} → ${fmt(plan.arrivalDate)} 대구 도착</small>${plan.status==='missed'?'<span class="inbound-warning">기한 지남 · 운송사 확인 필요</span>':''}`:''}</span><span aria-hidden="true">${selected===o.id?'✓':'›'}</span></button>`).join('')}</div>`:p.requiresSelection?'<p class="inbound-review">확인된 후보가 없어요. 실제 이용할 정거샵을 목록에서 골라 주세요.</p>':'';
  return `<details class="inbound-origin" ${p.requiresSelection?'open':''}><summary>${esc(label)}</summary><label for="inbound-area-${p.carrier}">지역</label><select id="inbound-area-${p.carrier}" data-inbound-area="${p.carrier}"><option value="">${context.state.vendor.locality?'업체 소재지 기준':'시·군·구 선택'}</option>${places.map(o=>`<option value="${esc(o.id)}" ${areaIds[p.carrier]===o.id?'selected':''}>${esc(o.label)}</option>`).join('')}</select>${place?`<p class="inbound-location-basis">${esc(place.label)} 인근</p>`:''}${suggestionHTML}<label for="inbound-${p.carrier}">${suggestions.length?'다른 정거샵':'출발 정거샵'}</label><select id="inbound-${p.carrier}" data-inbound-origin="${p.carrier}"><option value="">${own?'우리 업체 자동 선택':'정거샵 선택'}</option>${own?`<optgroup label="우리 업체">${choice(own)}</optgroup>`:''}<optgroup label="정거샵">${real.filter(o=>o.id!==own?.id).map(choice).join('')}</optgroup>${regional.length?`<optgroup label="지역 기본 일정">${regional.map(choice).join('')}</optgroup>`:''}</select></details>`;
 }
 function render(next){
  if(context&&context.state.vendor.id!==next.state.vendor.id)areaIds={};
  context=next;milestones=new Map();document.querySelector('#inbound-panel')?.remove();
  const calendar=document.querySelector('.broadcast-calendar');if(!calendar)return;
  calendar.querySelector('.calendar-key')?.remove();
  if(next.state.inboundScheduleReview){
   const html='<section id="inbound-panel" class="inbound-panel" aria-labelledby="inbound-title"><h2 id="inbound-title">출품 운송 · 도도시</h2><p class="inbound-notice">방송 전 도착 일정은 맡기는 정거샵에 확인해 주세요.</p><p><a href="https://www.dodosi.co.kr/map" target="_blank" rel="noopener">도도시 정거샵 찾기 ↗</a></p><p><a href="https://www.dodosi.co.kr/estimate" target="_blank" rel="noopener">배송 요금 확인 ↗</a></p></section>';
   const host=document.querySelector('#vendor-inbound');if(host)host.innerHTML=html;else calendar.insertAdjacentHTML('afterend',html);
   const panel=document.querySelector('#inbound-panel');
   if(window.CreoDodosiInbound)window.CreoDodosiInbound.render(panel,next.state,next.month);
   else {const script=document.createElement('script');script.src='/dodosi-inbound.js?v=20261123';script.onload=()=>panel.isConnected&&window.CreoDodosiInbound.render(panel,next.state,next.month);document.head.append(script);}
   return;
  }
  calendar.querySelector('.calendar-head').insertAdjacentHTML('afterend',`<div class="calendar-key" aria-label="달력 표시"><span><i class="calendar-key-broadcast" aria-hidden="true"></i>방송</span><span><i class="calendar-key-route parge" aria-hidden="true"></i>파르게</span><span><i class="calendar-key-route dodosi" aria-hidden="true"></i>도도시</span><span>준비일부터 방송일까지 · 눌러서 일정</span></div>`);
  if(!data){calendar.insertAdjacentHTML('afterend',failed?'<section id="inbound-panel" class="inbound-panel"><p>운송 일정을 불러오지 못했어요.</p><button type="button" class="text" data-inbound-retry>다시 불러오기</button></section>':'<section id="inbound-panel" class="inbound-panel"><p class="muted" role="status">운송 일정 불러오는 중…</p></section>');return;}
  const {state,month}=context,today=new Date(Date.parse(state.now)+9*3600000).toISOString().slice(0,10);
  selections=Object.fromEntries(['parge','dodosi'].map(c=>[c,Origin.options(data,c,state.vendor,areaIds[c])]));
  const mine=state.dates.filter(d=>(d.allRegions?!d.participationBlocked:d.regionName===state.vendor.region)&&d.date>=today&&!d.paused),target=mine.find(d=>d.date.startsWith(month))||mine.find(d=>d.date>=month+'-01');
  if(!target)return;
  // Include the following month's broadcast so its earlier shipping deadline stays visible.
  const planDates=mine.filter(d=>d.date>=month+'-01'&&d.date<=Core.add(month+'-01',65));
  for(const d of planDates)for(const p of compute(d.date)){
   if(p.status==='review')continue;
   // The calendar connects preparation to its broadcast; arrival remains a
   // separate, unchanged milestone in the route details.
   for(let day=p.actionDate;day<=p.broadcastDate;day=Core.add(day,1)){
    if(!day.startsWith(month))continue;
    const list=milestones.get(day)||[];list.push({...p,label:p.actionLabel});milestones.set(day,list);
   }
  }
  for(const day of calendar.querySelectorAll('.day')){
   const n=Number(day.querySelector('span')?.textContent),date=month+'-'+String(n).padStart(2,'0'),items=milestones.get(date);if(!items?.length)continue;
   day.disabled=false;day.dataset.inboundDate=date;day.classList.add('has-inbound');
   const broadcastLabel=day.getAttribute('aria-label'),carriers=[...new Set(items.map(p=>p.carrier))];
   day.insertAdjacentHTML('beforeend',carriers.map(c=>{
    const routes=items.filter(p=>p.carrier===c),first=routes.every(p=>p.actionDate===date),last=routes.every(p=>p.broadcastDate===date);
    const start=first||Core.dow(date)===0||n===1,end=last||Core.dow(date)===6;
    const begins=routes.some(p=>p.actionDate===date);
    return `<span class="inbound-span ${c} ${start?'route-start':''} ${end?'route-end':''} ${first?'route-origin':''} ${last?'route-destination':''}" aria-hidden="true" title="${names[c]} · 준비일부터 방송일까지">${begins?`<b>${names[c]}</b>`:''}</span>`;
   }).join(''));
   day.setAttribute('aria-label',`${broadcastLabel?broadcastLabel+', ':fmt(date)+', '}${items.map(p=>names[p.carrier]+(p.estimated?' 예상':'')+(date===p.actionDate?' 배송 마감':date===p.broadcastDate?' 방송일':' 방송 준비 구간')+', '+fmt(p.actionDate)+' '+p.actionLabel+' → '+fmt(p.departureDate)+' '+p.departureLabel+' → '+fmt(p.arrivalDate)+' 대구 도착 → '+fmt(p.broadcastDate)+' 방송').filter((v,i,a)=>a.indexOf(v)===i).join(', ')}`);
  }
  const plans=compute(target.date);
  if(plans.some(p=>p.requiresSelection))calendar.insertAdjacentHTML('beforeend','<p class="inbound-notice">출발 정거샵을 선택하면 달력에 해당 운송 일정이 표시됩니다.</p>');
  if([...milestones.values()].flat().some(p=>p.estimated))calendar.querySelector('.calendar-key>span:last-child').insertAdjacentHTML('beforeend','<span>· 예상 포함</span>');
  const html=`<section id="inbound-panel" class="inbound-panel" aria-labelledby="inbound-title"><div class="inbound-heading"><h2 id="inbound-title">출품 운송 일정</h2><p>${fmt(target.date)} 방송</p></div>${deliveryNotice}<div class="inbound-carriers">${plans.map(p=>`<article class="inbound-card"><div class="inbound-row"><h3>${names[p.carrier]}</h3>${details(p)}</div>${basisLine(p)}${destinationLine(p)}${originControl(p)}</article>`).join('')}</div><p id="inbound-error" class="form-error" role="alert"></p></section>`;
   const host=document.querySelector('#vendor-inbound');
   if(host)host.innerHTML=html;else (document.querySelector('.registration-task:last-of-type')||calendar).insertAdjacentHTML('afterend',html);
 }
 function openDate(date){
  const items=milestones.get(date);if(!items)return;lastTrigger=document.activeElement;
  let dialog=document.querySelector('#inbound-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='inbound-dialog';dialog.className='inbound-dialog';dialog.setAttribute('aria-labelledby','inbound-dialog-title');document.body.append(dialog);dialog.addEventListener('close',()=>lastTrigger?.isConnected&&lastTrigger.focus());}
  dialog.innerHTML=`<header><h2 id="inbound-dialog-title">배송 일정</h2><button type="button" class="icon" data-inbound-close aria-label="배송 마감 닫기">×</button></header>${items.map(p=>`<article class="inbound-card"><h3>${names[p.carrier]}${p.estimated?' <span class="inbound-estimate">예상</span>':''}</h3><p class="inbound-for">${fmt(p.broadcastDate)} 방송${p.arrivalDate===p.broadcastDate?' · 당일 도착편':''}</p>${basisLine(p)}${routeLine(p)}${destinationLine(p)}${p.status==='missed'?'<p class="inbound-warning">기한 지남 · 운송사에 문의해 주세요.</p>':''}<a class="text" href="${esc(source(p))}" target="_blank" rel="noopener">${names[p.carrier]} 안내</a></article>`).join('')}${deliveryNotice}${context.state.dates.some(d=>d.date===date)?'<button type="button" class="primary" data-inbound-broadcast="'+date+'">이날 방송 보기</button>':''}`;
  dialog.showModal();
 }
 document.addEventListener('click',e=>{
  const pick=e.target.closest('[data-inbound-pick]');if(pick){saveOrigin(pick.dataset.carrier,pick.dataset.inboundPick);return;}
  const date=e.target.closest('[data-inbound-date]');if(date){e.stopImmediatePropagation();openDate(date.dataset.inboundDate);return;}
  if(e.target.closest('[data-inbound-close]'))document.querySelector('#inbound-dialog').close();
  const b=e.target.closest('[data-inbound-broadcast]');if(b){document.querySelector('#inbound-dialog').close();context.openDate(b.dataset.inboundBroadcast);}
  if(e.target.closest('[data-inbound-retry]'))ready().then(()=>context.redraw());
 });
 async function saveOrigin(carrier,originId){
  if(saving)return;saving=true;const old=selections[carrier].selected,el=document.querySelector('#inbound-'+carrier);
  document.querySelectorAll('[data-inbound-origin],[data-inbound-area],[data-inbound-pick]').forEach(s=>s.disabled=true);
  document.querySelector('#inbound-error').textContent='';
  try{await context.save(carrier,originId);context.redraw();document.querySelector('#inbound-'+carrier)?.closest('details').querySelector('summary')?.focus();}
  catch(error){if(el)el.value=old;document.querySelector('#inbound-error').textContent=error.message;}
  finally{saving=false;document.querySelectorAll('[data-inbound-origin],[data-inbound-area],[data-inbound-pick]').forEach(s=>s.disabled=false);}
 }
 document.addEventListener('change',e=>{
  const area=e.target.closest('[data-inbound-area]');if(area){const carrier=area.dataset.inboundArea;areaIds[carrier]=area.value;context.redraw();const input=document.querySelector('#inbound-area-'+carrier);input?.closest('details').setAttribute('open','');input?.focus();return;}
  const el=e.target.closest('[data-inbound-origin]');if(el)saveOrigin(el.dataset.inboundOrigin,el.value);
 });
 window.CreoInbound={ready,render};
})();
