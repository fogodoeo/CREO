(()=>{'use strict';
 const $=id=>document.getElementById(id),channelId=new URLSearchParams(location.search).get('channel')||'national-cre',route=`channels/${encodeURIComponent(channelId)}/dodosi-dispatch`;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let state,busy=false,selected=new Set(),resetTarget=null;
 const labels={missing:'입력 대기',payment_pending:'도도시 결제 대기',confirmed:'배송예약 완료',conflict:'예약 정보 대조 필요',unchecked:'접수 확인 필요'};
 const check=g=>state.checks?.find(c=>c.bookingKey===g.bookingKey)?.status||'unchecked';
 const active=g=>state.batches?.find(b=>!['confirmed','superseded'].includes(b.status)&&b.plans.some(p=>p.bookingKey===g.bookingKey));
 const resettable=g=>['confirmed','payment_pending','conflict'].includes(check(g))||active(g)||state.prepared?.some(p=>p.groupId===g.id);
 // Selection is a draft. A fresh receipt reconciliation still gates every write.
 const eligible=g=>g.schedule.status==='estimated'&&['missing','unchecked'].includes(check(g))&&!active(g);
 const money=n=>Number(n).toLocaleString('ko-KR')+'원';
 const price=g=>{const p=g.cachedQuote;if(!p?.quote)return '<span class="muted">요금 갱신 대기</span>';const total=p.quote.total,discount=Number.isInteger(state.discountBp),net=discount?total-Math.floor(total*state.discountBp/10000):total;
  return `<strong>${money(net)}</strong><small>${discount?`정상 ${money(total)} · 할인 후 예상`:'정상요금 · 계정 할인 미확인'}</small>${p.status==='stale'?`<small class="attention">이전 견적 · ${esc(new Date(p.checkedAt).toLocaleDateString('ko-KR'))}</small>`:''}`;};
 const date=d=>d?`${+d.slice(5,7)}/${+d.slice(8)}`:'확인 필요';
 $('back').href='/shipping.html?channel='+encodeURIComponent(channelId);
 function helper(action,plan){return new Promise((resolve,reject)=>{const requestId=crypto.randomUUID(),timer=setTimeout(()=>done(Error('입력 도구 응답이 없습니다. 열린 예약서를 확인해 주세요.')),action==='ping'?3000:600000);function done(error,result){clearTimeout(timer);window.removeEventListener('message',receive);error?reject(error):resolve(result);}function receive(e){if(e.source!==window||e.origin!==location.origin||e.data?.requestId!==requestId)return;if(e.data.type==='creo-dodosi-progress'){$('progress').textContent=e.data.text;return;}if(e.data.type==='creo-dodosi-result')done(e.data.result?.error?Error(e.data.result.error):null,e.data.result);}window.addEventListener('message',receive);window.postMessage({type:'creo-dodosi-command',requestId,action,plan},location.origin);});}
 async function version(){const r=await helper('ping'),v=(r.version||'').split('.').map(Number);if(v[0]!==1||!(v[1]>2||v[1]===2&&v[2]>=1))throw Error('도도시 입력 도구 1.2.1로 업데이트한 뒤 새로고침해 주세요.');}
 async function post(body){const r=await CreoPlatform.api(route,{method:'POST',body:JSON.stringify({...body,expectedRevision:state.revision})});state.revision=r.revision;return r;}
 const shellState=detail=>document.dispatchEvent(new window.CustomEvent('creo:native-operator-state',{detail}));
 async function load(){state=await CreoPlatform.api(route);selected.clear();$('sender-name').value=state.sender.name;$('sender-phone').value=state.sender.phone;render();shellState({saved:true});}
 async function task(fn){if(busy)return;busy=true;shellState({busy:true});$('error').textContent='';render();try{await fn();}catch(e){$('error').textContent=e.message;if($('progress').textContent.endsWith('중…'))$('progress').textContent='작업이 중단됐어요. 아래 내용을 확인해 주세요.';}finally{busy=false;shellState({busy:false});render();}}
 function render(){if(!state)return;
  $('origin').textContent='출발 정거샵 · '+state.originName;
  $('sender-summary').textContent=`보내는 분 · ${state.sender.name||'미설정'} · ${state.sender.phone||'연락처 미설정'} · 변경`;
  $('status').textContent=state.fresh?'도도시 최신 일정 연결됨':'최신 도도시 일정이 필요해요.';
  const cached=state.groups.map(g=>g.cachedQuote),stale=cached.filter(p=>p?.status!=='ready').length;
  $('price-status').textContent=`요금 매일 오전 8시 갱신${stale?` · ${stale}명 요금 갱신 대기`:''}`;
  const done=state.groups.filter(g=>check(g)==='confirmed').length;
  $('count').textContent=`전체 ${state.groups.length}명 · 배송예약 완료 ${done}명 · 남은 ${state.groups.length-done}명`;
  const checkedAt=(state.checks||[]).map(c=>c.checkedAt).filter(Boolean).sort().at(-1);
  $('check-status').textContent=checkedAt?`접수 대조 ${new Date(checkedAt).toLocaleString('ko-KR')}`:'자동 입력 전에 중복 접수를 확인해요.';
  const chosen=state.groups.filter(g=>selected.has(g.id)),unpaid=chosen.filter(g=>!g.paid).length;
  const days=[...new Set(chosen.map(g=>g.schedule.dropoffDate))].sort();
  $('selection-count').textContent=`${days.length?`${days.map(date).join(' · ')} 맡김${days.length>1?` · 날짜별 ${days.length}묶음`:''} · `:''}${chosen.length}/10명 · ${chosen.reduce((n,g)=>n+g.quantity,0)}마리${unpaid?` · 결제 미확인 ${unpaid}명 포함`:''}`;
  const row=g=>{const status=check(g),batch=active(g),valid=g.schedule.status==='estimated',text=!valid?'일정 확인 필요':status==='confirmed'?'✓ 배송예약 완료':status==='payment_pending'||status==='conflict'?labels[status]:batch?'입력됨 · 접수 확인':status==='unchecked'?'미확인 · 선택 가능':labels[status];
   const receipt=state.checks?.find(c=>c.bookingKey===g.bookingKey)?.receiptId;
   const resetButton=resettable(g)?`<button type="button" class="reset-booking" data-reset="${esc(g.id)}" aria-label="${esc(g.name)} 대기로 되돌리기" ${busy?'disabled':''}>대기로 되돌리기</button>`:'';
   const cls=status==='confirmed'?'is-confirmed':selected.has(g.id)?'is-selected':status==='conflict'?'is-conflict':batch||status==='payment_pending'?'is-review':'';
   return `<tr data-row="${esc(g.id)}" data-selectable="${!busy&&eligible(g)}" class="${cls}"><td><label class="check"><input type="checkbox" data-select="${esc(g.id)}" aria-label="${esc(g.name)} 배송 선택" ${selected.has(g.id)?'checked':''} ${busy||!eligible(g)?'disabled':''}></label></td><td><strong>${esc(g.name)}</strong><small>${esc(g.phone)}</small></td><td>${esc(g.shop)}</td><td><strong>${g.quantity}마리</strong><small>${esc(g.items.map(i=>i.lot).join(' · '))}</small></td><td>${date(g.schedule.dropoffDate)} 맡김<small>${date(g.schedule.arrivalDate)} 도착</small></td><td class="${g.paid?'':'attention'}">${g.paid?'결제 완료':'결제 확인 필요'}</td><td><strong class="booking-state">${text}</strong>${receipt?`<small>접수번호 ${esc(receipt)}</small>`:''}${batch&&['missing','unchecked'].includes(status)?`<button data-resume="${esc(batch.id)}" ${busy?'disabled':''}>이 묶음 이어서 입력</button>`:''}${resetButton}${!valid?'<small>정거샵·일정 갱신 필요</small>':''}</td><td class="quote-cell">${price(g)}</td></tr>`;};
  const focused=document.activeElement?.dataset.select;
  $('rows').innerHTML=state.groups.map(row).join('')||'<tr><td colspan="8">준비할 도도시 배송이 없어요.</td></tr>';
  if(focused)Array.from(document.querySelectorAll('[data-select]')).find(e=>e.dataset.select===focused)?.focus({preventScroll:true});
  $('batches').innerHTML=(state.batches||[]).filter(b=>b.status!=='superseded').map((b,i)=>{const remaining=b.plans.filter(p=>state.checks?.some(c=>c.bookingKey===p.bookingKey&&c.status==='missing')).length;return `<article><div><h3>${i+1}번 묶음 · ${b.plans.length}/10명</h3><p>${esc(b.plans.map(p=>`${p.name} ${p.quantity}마리`).join(' · '))}</p><p class="muted">${date(b.plans[0].schedule.dropoffDate)} 맡김 · ${b.status==='confirmed'?'배송예약 완료':b.status==='review'?'입력 완료 · 도도시 결제 후 접수 확인':'입력 대기'}</p></div><div class="record-actions">${b.status!=='confirmed'&&remaining?`<button data-resume="${b.id}" ${busy?'disabled':''}>${remaining===b.plans.length?'예약서 이어서 입력':`미접수 ${remaining}명 이어서 입력`}</button>`:''}</div></article>`;}).join('');
  $('excluded').innerHTML=state.excluded.map(r=>`<li>${esc(r.lot)} · ${esc(r.reason)}</li>`).join('');
  document.querySelectorAll('#app button:not([data-resume]),#sender-form input,#import').forEach(e=>e.disabled=busy);
  $('fill-many').disabled=busy||!chosen.length;$('next-ten').disabled=busy||!state.groups.some(g=>eligible(g)&&g.paid);
  $('fill-many').textContent=chosen.length?`선택한 ${chosen.length}명 자동 입력`:'선택한 사람 자동 입력';
 }
 async function verify(ids){await version();const scope=ids?.map(id=>{const g=state.groups.find(g=>g.id===id);if(!g)throw Error('선택한 배송정보를 다시 확인해 주세요.');return{groupId:g.id,bookingKey:g.bookingKey,originId:state.originId,destinationId:g.destinationId,dropoffDate:g.schedule.dropoffDate};});$('progress').textContent=scope?'선택한 사람의 중복 접수 확인 중…':'도도시 예약 내역 대조 중…';const snapshot=await helper('receipts',scope?{scope}:undefined);if(scope&&(!Array.isArray(snapshot.scope)||snapshot.scope.length!==scope.length||scope.some((s,i)=>Object.keys(s).some(k=>snapshot.scope[i]?.[k]!==s[k]))))throw Error('선택한 배송과 조회 결과가 다릅니다. 목록을 새로고침해 주세요.');await post({action:'reconcile',snapshot});await load();$('progress').textContent=scope?'선택한 사람의 중복 확인 완료':'접수 내역 대조 완료';}
 function senderCheck(){if($('sender-name').value!==state.sender.name||$('sender-phone').value!==state.sender.phone)throw Error('변경한 보내는 분 정보를 먼저 저장해 주세요.');}
 async function fill(ids){
  const days=[...new Set(ids.map(id=>state.groups.find(g=>g.id===id)?.schedule.dropoffDate))].sort(),parts=days.map(day=>ids.filter(id=>state.groups.find(g=>g.id===id)?.schedule.dropoffDate===day)),completed=[];
  try{for(const part of parts){const result=await fillOne(part);if(result)completed.push(result);}}
  finally{if(completed.length)$('progress').textContent=completed.join(' / ')+'. 도도시에서 결제한 뒤 ‘접수 결과 확인’을 눌러 주세요.';}
 }
 async function fillOne(ids){senderCheck();await version();await verify(ids);const requested=ids.map(id=>state.groups.find(g=>g.id===id));if(requested.some(g=>!g||!['missing','confirmed','payment_pending'].includes(check(g))))throw Error('배송 정보 대조가 필요합니다. 목록의 접수 상태를 확인해 주세요.');
  const available=requested.filter(g=>check(g)==='missing'),skipped=requested.length-available.length;ids=available.map(g=>g.id);
  if(!ids.length){$('progress').textContent='선택한 사람은 이미 접수되어 있어요. 다음 10명을 선택해 주세요.';return;}
  if(!state.fresh)throw Error('정거샵·일정을 갱신한 뒤 다시 입력해 주세요.');
  const result=await post({action:'prepare-batch',groupIds:ids,includeUnpaidGroupIds:available.filter(g=>!g.paid).map(g=>g.id)}),batch=result.batch;
  try{const result=await helper('fill-many',{plans:batch.plans,resume:true});await post({action:'record-fill',batchId:batch.id,result:{filled:result.filled,stage:result.stage,groupIds:result.forms?.flatMap(f=>f.groupIds)||[],count:result.count}});return `${date(batch.plans[0].schedule.dropoffDate)} 맡김 · ${batch.plans.length}명 입력 완료 · ${[...new Set(batch.plans.map(p=>p.schedule.arrivalDate))].sort().map(date).join(', ')} 도착 예정${skipped?` · 이미 접수된 ${skipped}명 제외`:''}`;}finally{await load();}
 }
 $('next-ten').onclick=()=>{const candidates=state.groups.filter(g=>eligible(g)&&g.paid).sort((a,b)=>a.schedule.dropoffDate.localeCompare(b.schedule.dropoffDate)),day=candidates[0]?.schedule.dropoffDate;selected=new Set(candidates.filter(g=>g.schedule.dropoffDate===day).slice(0,10).map(g=>g.id));$('error').textContent='';render();};
 $('clear-selection').onclick=()=>{selected.clear();render();};
 function toggle(id,checked){const g=state.groups.find(g=>g.id===id);if(busy||!g||!eligible(g))return;if(checked){if(selected.size>=10){$('error').textContent='받는 분을 최대 10명 선택해 주세요.';render();return;}selected.add(id);}else selected.delete(id);$('error').textContent='';render();}
 $('rows').onchange=e=>{if(e.target.dataset.select)toggle(e.target.dataset.select,e.target.checked);};
 function resume(id){const b=state.batches.find(b=>b.id===id);if(!b)return;const ids=b.plans.map(p=>state.groups.find(g=>g.bookingKey===p.bookingKey)).filter(g=>g&&['missing','unchecked'].includes(check(g))).map(g=>g.id);task(()=>fill(ids));}
 function resetFocus(id){const button=Array.from(document.querySelectorAll('[data-reset]')).find(e=>e.dataset.reset===id),checkbox=Array.from(document.querySelectorAll('[data-select]')).find(e=>e.dataset.select===id);(button||checkbox)?.focus({preventScroll:true});}
 function openReset(id){const g=state.groups.find(g=>g.id===id);if(busy||!g||!resettable(g))return;resetTarget={groupId:g.id,bookingKey:g.bookingKey,name:g.name};$('reset-title').textContent=`${g.name} 님을 대기로 되돌릴까요?`;$('reset-dialog').showModal();}
 $('reset-cancel').onclick=()=>$('reset-dialog').close();
 $('reset-dialog').addEventListener('close',()=>{const id=resetTarget?.groupId;resetTarget=null;if(id)resetFocus(id);});
 $('reset-confirm').onclick=async()=>{if(busy||!resetTarget)return;const target={...resetTarget};$('reset-dialog').close();await task(async()=>{await post({action:'reset-booking',targets:[{groupId:target.groupId,bookingKey:target.bookingKey}],confirmLocalReset:true});await load();$('progress').textContent=`${target.name} 님을 입력 대기로 되돌렸어요.`;});resetFocus(target.groupId);};
 $('rows').onclick=e=>{const btn=e.target.closest('button');if(btn?.dataset.reset){openReset(btn.dataset.reset);return;}if(btn?.dataset.resume){resume(btn.dataset.resume);return;}if(e.target.closest('input,label,a,button')||window.getSelection()?.toString())return;const id=e.target.closest('[data-row]')?.dataset.row;if(id)toggle(id,!selected.has(id));};
 $('fill-many').onclick=()=>task(()=>fill([...selected]));
 $('verify').onclick=()=>task(verify);$('refresh').onclick=()=>task(load);
 $('batches').onclick=e=>{const id=e.target.closest('[data-resume]')?.dataset.resume;if(id)resume(id);};
 $('sync').onclick=()=>task(async()=>{await version();const payload=await helper('sync',{originId:state.originId,originName:state.originName});await CreoPlatform.api('shipping-rates/dodosi-routes',{method:'PUT',body:JSON.stringify(payload)});await load();});
 $('sender-form').onsubmit=e=>{e.preventDefault();task(async()=>{await post({action:'save-sender',name:$('sender-name').value,phone:$('sender-phone').value});await load();$('sender-status').textContent='보내는 분 저장됨';});};
 $('import').onchange=()=>task(async()=>{const f=$('import').files[0];if(!f)return;if(f.size>2000000)throw Error('일정 파일이 너무 큽니다.');await CreoPlatform.api('shipping-rates/dodosi-routes',{method:'PUT',body:await f.text()});await load();});
 window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue='';}});
 async function boot(){try{if(!await CreoPlatform.verifyAdmin()){$('login').hidden=false;return;}$('login').hidden=true;$('app').hidden=false;document.dispatchEvent(new window.CustomEvent('creo:native-operator-ready'));await load();}catch(e){$('error').textContent=e.message;}}
 $('login').onsubmit=async e=>{e.preventDefault();$('login-error').textContent='';try{if(!await CreoPlatform.verifyAdmin($('password').value))throw Error('비밀번호를 확인해 주세요.');$('password').value='';await boot();}catch(e){$('login-error').textContent=e.message;}};boot();
})();
