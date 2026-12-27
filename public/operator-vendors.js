document.addEventListener('DOMContentLoaded',()=>{
 'use strict';
 const $=id=>document.getElementById(id),esc=CreoPlatform.escapeHtml,query=new URLSearchParams(location.search);
 // The permit view never requests contacts, bank accounts or auction histories.
 if(query.has('permit')){
  const labels={pending:'미선택',held:'보유',none:'허가 해당사항 없음',all:'전체'};
  const choices=[...$('permit-choices').querySelectorAll('button')];
  const main=$('heading').closest('main'),scope=$('permit-scope'),input=$('permit-search');
  let selected=Object.hasOwn(labels,query.get('permit'))?query.get('permit'):'pending',records=null,revision=0;
  main.classList.add('permit-mode');
  main.querySelector('.directory-filters').hidden=true;
  $('permit-filters').hidden=false;
  $('heading').textContent='야생동물 영업허가';
  document.title='영업허가 확인 · 전국크레자랑';
  $('scope').textContent='';
  $('permit-link').hidden=false;
  $('permit-link').textContent='업체 목록으로';
  $('permit-link').onclick=()=>location.assign('?program=national-cre');
  if(query.get('scope')==='other')scope.value='other';
  const normalized=s=>s.replace(/\s+/g,'').toLowerCase();
  function updateLocation(){
   query.set('permit',selected);
   if(scope.value==='other')query.set('scope','other');else query.delete('scope');
   history.replaceState(null,'','?'+query);
  }
  function draw(){
   const word=normalized(input.value);
   const matches=records?.filter(v=>normalized(v.name).includes(word));
   for(const button of choices){
    const key=button.dataset.choice;
    button.setAttribute('aria-pressed',String(key===selected));
    button.disabled=!matches;
    button.querySelector('strong').textContent=matches?String(matches.filter(v=>key==='all'||v.status===key).length):'';
   }
   $('reset').hidden=!input.value;
   $('status').classList.toggle('sr-only',!!matches&&!input.value);
   if(!matches)return;
   const rows=matches.filter(v=>selected==='all'||v.status===selected);
   $('status').textContent=labels[selected]+' '+rows.length+'곳';
   $('rows').innerHTML=rows.length?'<ul class="permit-list">'+rows.map(v=>
    '<li><strong>'+esc(v.name)+'</strong><span data-answer="'+v.status+'">'+labels[v.status]+'</span></li>'
   ).join('')+'</ul>':'<p class="directory-empty">'+(word?'검색 결과가 없습니다.':selected==='pending'&&records.length?'모든 업체가 선택했어요.':'해당 업체가 없습니다.')+'</p>';
  }
  async function loadPermits(){
   const seq=++revision;
   records=null;$('rows').replaceChildren();$('reload').disabled=true;$('scope').textContent='';
   $('status').setAttribute('role','status');$('status').textContent='선택 내역을 확인하고 있어요.';draw();
   try{
    const result=await CreoPlatform.api('operator-vendors/permit-status'+(scope.value==='other'?'?scope=other':''),{cache:'no-store',signal:AbortSignal.timeout(20000)});
    if(seq!==revision)return;
    if(!Array.isArray(result.vendors)||result.vendors.some(v=>typeof v?.name!=='string'||!['pending','held','none'].includes(v.status)))throw Error('invalid response');
    records=result.vendors;
    const time=new Date().toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false});
    $('scope').textContent='총 '+records.length+'곳 · '+time+' 조회';
    draw();
   }catch(e){
    if(seq!==revision)return;
    records=null;$('status').setAttribute('role','alert');
    $('status').textContent=[401,403].includes(e.status)?'운영 홈에서 관리자 로그인이 필요합니다.':'선택 내역을 불러오지 못했습니다. 새로고침해 주세요.';
    if([401,403].includes(e.status))$('rows').innerHTML='<a href="/main">운영 홈 열기</a>';
   }finally{if(seq===revision)$('reload').disabled=false;}
  }
  choices.forEach(button=>button.addEventListener('click',()=>{selected=button.dataset.choice;updateLocation();draw();}));
  scope.addEventListener('change',()=>{input.value='';updateLocation();loadPermits();});
  input.addEventListener('input',draw);
  $('reload').addEventListener('click',loadPermits);
  $('reset').addEventListener('click',()=>{input.value='';draw();input.focus();});
  window.addEventListener('pageshow',e=>{if(e.persisted)loadPermits();});
  loadPermits();return;
 }
 $('permit-link').onclick=()=>location.assign('?program=national-cre&permit=pending');
 const program=id=>id==='national-cre'?'전국크레자랑':id==='clab'?'씨랩 · 크레용':id==='jjunine'?'쭌이네':id==='rtb'?'RTB':id;
 const day=date=>date?Number(date.slice(5,7))+'/'+Number(date.slice(8)):'날짜 미지정';
 const route=(page,params)=>'/'+page+'?'+new URLSearchParams(params);
 const phoneDigits=value=>String(value||'').replace(/\D/g,'');
 let vendors=[],rounds=[],sequence=0,loaded=false,searchIndex=new Map(),roundIndex=new Map(),participation=null,saving=false;
 const notices=new Map(),retries=new Map();
 const expanded=new Set();
 function currentParticipation(id){return participation?.vendors.find(v=>v.id===id);}
 function acceptParticipation(data){
  if(data.participation)participation=data.participation;
  else if(data.mode==='regional-cycle-v1')participation={version:data.version,regions:data.regions,vendors:data.vendors.filter(v=>v.participation).map(v=>({id:v.id,...v.participation}))};
 }
 function controls(v,root,date){
  const p=root&&currentParticipation(root.vendorId);if(!p||root.active===false)return '';
  const n=notices.get(root.vendorId),disabled=saving||!!date;
  return `<div class="vendor-participation" data-participation="${esc(root.vendorId)}"><div class="vendor-participation-controls"><button type="button" class="vendor-participation-toggle" data-participation-toggle="${esc(root.vendorId)}" role="switch" aria-checked="${p.enabled}" aria-label="${esc(v.name+' 전크자 참여')}"${disabled?' disabled':''}><span class="vendor-switch-track" aria-hidden="true"></span>${p.enabled?'참여':'제외'}</button><label class="vendor-region-control"><span class="sr-only">${esc(v.name)} 방송 지역</span><select data-participation-region="${esc(root.vendorId)}"${disabled?' disabled':''}><option value="">지역 선택</option>${participation.regions.map((region,i)=>`<option value="${i}"${p.region===i?' selected':''}>${esc(region)}</option>`).join('')}</select></label></div><div class="vendor-save-state"${n?.error?' data-error="true"':''}><span>${esc(n?.text||'')}</span>${retries.has(root.vendorId)?`<button type="button" data-participation-retry="${esc(root.vendorId)}"${disabled?' disabled':''}>다시 저장</button>`:''}</div></div>`;
 }
 // Only aliases confirmed by the operator can share a display name. Historical channels keep their own labels.
 const approvedNames=new Map([['베누스','베누스게코'],['룸메이트','하이랭크'],['끼리끼리','무늬']]);
 const displayName=v=>approvedNames.get(v.name.trim())||v.name;
 function index(){
  searchIndex=new Map();
  for(const group of displayGroups(vendors)){
   const records=group.records||[group];
   const names=[...new Set(records.map(v=>v.name))].join(' ');
   for(const v of records)searchIndex.set(v,{
    name:group.name,
    text:[names,v.manager,v.bankHolder,v.phone,...v.members.map(m=>m.channelId==='national-cre'?(participation?.regions[currentParticipation(m.vendorId)?.region]||m.region):m.region)].join(' ').toLowerCase(),
    phone:phoneDigits(v.phone)
   });
  }
 }
 function redraw(focus){render();if(focus)(document.querySelector(`[data-participation-${focus.kind}="${focus.id}"]`)||document.querySelector(`[data-participation-toggle="${focus.id}"]`))?.focus();}
 async function mutate(vendorId,desired,kind='toggle',retry=false){
  if(saving||!participation||$('date').value)return;
  const old=currentParticipation(vendorId);if(!old)return;
  if(desired.enabled&&!Number.isInteger(desired.region)){
   notices.set(vendorId,{text:'지역을 먼저 선택하세요.',error:true});redraw({id:vendorId,kind:'region'});$('mutation-status').textContent='지역을 먼저 선택하세요.';return;
  }
  const prior=retry?retries.get(vendorId):null;
  const body=prior?.body||{type:'participation',vendorId,...desired,expectedVersion:participation.version,requestId:crypto.randomUUID()};
  saving=true;retries.delete(vendorId);notices.set(vendorId,{text:'저장 중…'});$('mutation-status').textContent='참여 설정 저장 중…';$('reload').disabled=true;render();
  try{
   const data=await CreoPlatform.api('channels/national-cre/broadcast-bookings',{method:'POST',body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
   acceptParticipation(data);notices.set(vendorId,{text:'저장됨'});$('mutation-status').textContent='참여·지역 설정을 저장했습니다.';
   // The mutation response owns controls; a separate fresh directory refreshes
   // future broadcast links. A read failure must not turn a saved change into failure.
   try{const fresh=await CreoPlatform.api('operator-vendors');vendors=fresh.vendors;rounds=fresh.rounds||[];acceptParticipation(fresh);index();dates();}
   catch{notices.set(vendorId,{text:'저장됨 · 목록 새로고침 필요'});}
  }catch(e){
   let bodyForRetry=body;
   if(e.status===409){
    try{const latest=await CreoPlatform.api('operator-vendors');vendors=latest.vendors;rounds=latest.rounds||[];acceptParticipation(latest);index();dates();bodyForRetry=null;}
    catch{bodyForRetry=null;}
   }
   const intent=desired.enabled?(participation.regions[desired.region]||'지역 미등록')+' 참여':(participation.regions[desired.region]||'지역 미등록')+' · 참여 제외';
   retries.set(vendorId,{desired,body:bodyForRetry});notices.set(vendorId,{text:intent+' 저장 실패 · '+(e.message||'다시 시도해 주세요.'),error:true});$('mutation-status').textContent='저장하지 못했습니다. 해당 업체에서 다시 저장할 수 있습니다.';
  }finally{saving=false;$('reload').disabled=false;redraw({id:vendorId,kind});}
 }
 function intake(v,b,root){
  const round=roundIndex.get(b.date);
  const params={...(root?{vendor:root.vendorId}:{}),...(b.itemCount?{status:'approved'}:{})};
  const href=round?route('main',{channel:round.channelId,...(round.archiveId?{archive:round.archiveId}:{}),view:'intake',...params}):route('vendor-entry-review.html',{channel:'national-cre',broadcastDate:b.date,...params});
  return `<a href="${esc(href)}"${round?'':' target="_blank" rel="noopener"'}>출품 확인</a>`;
 }
 function historyMarkup(v,broadcasts,root){
  return `<ul class="vendor-broadcasts">${broadcasts.map(b=>{
   const status=b.itemCount?`경매 편성 ${b.itemCount}마리`:b.requested?'출품 신청 완료':b.rounds.length?'방송 배정 완료':'지역 배정';
   return `<li><div><strong>${esc(day(b.date)+' '+(b.region||program(b.familyId)))}</strong><span>${esc(status)}</span></div><nav aria-label="${esc(v.name+' '+day(b.date)+' 작업')}">${b.rounds.map(r=>`<a href="${esc(route('main',{channel:r.channelId,...(r.archiveId?{archive:r.archiveId}:{}),view:r.itemCount&&r.status!=='draft'?'organizer':'members',...(!r.itemCount||r.status==='draft'?{vendor:r.vendorId}:{})}))}">${r.itemCount&&r.status!=='draft'?'이 회차 정산':'참여 정보'}</a>`).join('')}${b.familyId==='national-cre'&&b.date?intake(v,b,root):''}</nav></li>`;
  }).join('')||'<li class="empty-broadcast">방송일이 배정되지 않았습니다.</li>'}</ul>`;
 }
 // A presentation group never changes the directory memberships, login scope or settlement IDs.
 // Require all five populated fields. A shared bank account alone is common across separate branches.
 function displayGroups(records){
  const norm=s=>String(s||'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
  const buckets=new Map(),result=[];
  for(const row of records){
   const fields=[norm(displayName(row)),phoneDigits(row.phone),norm(row.bankName),String(row.bankAccount||'').replace(/[\s-]/g,''),norm(row.bankHolder)];
   if(fields.some(s=>!s)||!/^\d{9,15}$/.test(fields[1])||!/^\d{8,}$/.test(fields[3])){
    result.push(row);continue;
   }
   const key=JSON.stringify(fields);
   if(!buckets.has(key)){const group=[];buckets.set(key,group);result.push(group);}
   buckets.get(key).push(row);
  }
  return result.flatMap(items=>{
   if(!Array.isArray(items))return [items];
   if(items.length<2)return items;
   const members=items.flatMap(v=>v.members);
   if(members.filter(m=>m.channelId==='national-cre').length>1||new Set(items.map(v=>norm(v.manager)).filter(Boolean)).size>1)return items;
   const original=items.find(v=>v.members.some(m=>m.channelId==='national-cre'))||items.find(v=>displayName(v)===v.name)||items[0];
   return [{...original,manager:items.find(v=>v.manager)?.manager||'',members,records:items,
    broadcasts:items.flatMap(v=>v.broadcasts).sort((a,b)=>b.date.localeCompare(a.date))}];
  });
 }
 function editLinks(v,info,family){
  if(!v.records)return info?`<a href="${esc(info)}">업체 정보 수정</a>`:'';
  return v.records.map(record=>{
   const allowed=record.members.filter(m=>(!family||m.familyId===family)&&['active','draft'].includes(m.status));
   const target=allowed.find(m=>m.channelId==='national-cre')||allowed.find(m=>m.active)||allowed[0];
   if(!target)return '';
   const href=route('channel-workspace.html',{channel:target.channelId,tab:'vendors',vendor:target.vendorId});
   return `<a href="${esc(href)}">${esc(target.channelId==='national-cre'?'전국크레자랑':target.channelName||program(target.familyId))} 정보 수정</a>`;
  }).join('');
 }
 function detailsMarkup(v,broadcasts,root,info,date,family){
  return `${date?'':historyMarkup(v,broadcasts,root)}<div class="vendor-detail"><dl><dt>담당자 · 연락처</dt><dd>${esc(v.manager||'담당자 미등록')} · ${esc(v.phone||'번호 미등록')}</dd></dl><dl><dt>입금 계좌</dt><dd>${esc([v.bankName,v.bankAccount,v.bankHolder].filter(Boolean).join(' · ')||'미등록')}</dd></dl><nav class="vendor-actions">${editLinks(v,info,family)}${root?`<a href="${esc(route('organizer-bookings.html',{channel:'national-cre',vendor:root.vendorId,action:'region'}))}">방송 지역 배정</a>`:''}</nav></div>`;
 }
 function dates(){
  const current=$('date').value,family=$('family').value,values=new Map();
  rounds.filter(r=>!r.scopeError&&(!family||r.familyId===family)).forEach(r=>{if(r.date)values.set(r.date,family?r.name||r.date:r.date);});
  vendors.forEach(v=>v.broadcasts.filter(b=>!family||b.familyId===family).forEach(b=>{if(b.date&&!values.has(b.date))values.set(b.date,b.date+(family==='national-cre'&&b.region?' '+b.region:''));}));
  $('date').innerHTML='<option value="">모든 방송일</option>'+[...values].sort(([a],[b])=>a.localeCompare(b)).map(([d,label])=>`<option value="${esc(d)}">${esc(label)}</option>`).join('');
  $('date').value=values.has(current)?current:'';
 }
 function render(){
  const search=$('search').value.trim().toLowerCase(),family=$('family').value,date=$('date').value;
  const phoneSearch=/^[+\d\s().-]+$/.test(search)?phoneDigits(search):'';
  const rows=displayGroups(vendors.filter(v=>(!family||v.members.some(m=>m.familyId===family))&&(!date||v.broadcasts.some(b=>b.date===date&&(!family||b.familyId===family)))&&(searchIndex.get(v).text.includes(search)||(phoneSearch&&searchIndex.get(v).phone.includes(phoneSearch)))));
  $('heading').textContent=(family?program(family)+' ':'')+'전체 업체';
  $('scope').textContent=date?day(date)+' 방송에 배정되거나 참여한 업체입니다.':'업체명이나 전화번호로 검색하세요.';
  $('status').textContent=rows.length+'개 업체';$('reset').hidden=!search&&!date;$('access').hidden=family!=='national-cre';
  $('permit-link').hidden=family!=='national-cre';
  const detailsByKey=new Map();
  $('rows').innerHTML=rows.map(v=>{
   const name=searchIndex.get(v)?.name||v.name;
   const members=v.members.filter(m=>!family||m.familyId===family),root=members.find(m=>m.channelId==='national-cre'),primary=root||members.find(m=>['active','draft'].includes(m.status))||members[0];
   const broadcasts=v.broadcasts.filter(b=>(!family||b.familyId===family)&&(!date||b.date===date));
   const regions=[...new Set(members.map(m=>m.region).filter(Boolean))];
   const title=family==='national-cre'?(currentParticipation(root?.vendorId)?'전크자 참여':root?.region||regions[0]||'지역 미등록'):[...new Set(members.map(m=>program(m.familyId)))].join(' · ');
   const info=primary&&['active','draft'].includes(primary.status)?route('channel-workspace.html',{channel:primary.channelId,tab:'vendors',vendor:primary.vendorId}):'';
   const digits=phoneDigits(v.phone),callable=digits.length>=8&&digits.length<=15;
   const contactName=v.manager|| (v.bankHolder?v.bankHolder+' · 예금주 기준':'담당자 미등록');
   const contact=`<div class="vendor-contact"><span>${esc(contactName)}</span>${callable?`<a href="tel:${String(v.phone).trim().startsWith('+')?'+':''}${digits}" aria-label="${esc(name+' '+v.phone+' 전화 걸기')}">${esc(v.phone)}</a>`:`<span class="vendor-phone-missing">${esc(v.phone||'전화번호 미등록')}</span>`}</div>`;
   const key=String(v.id);detailsByKey.set(key,()=>detailsMarkup(v,broadcasts,root,info,date,family));
   return `<article class="vendor-row"><header><div class="vendor-identity"><h2>${esc(name)}</h2><p>${esc(title)}${members.every(m=>!m.active)?' · 사용 중지':''}</p></div>${contact}${family==='national-cre'?controls(v,root,date):''}</header>${date?historyMarkup(v,broadcasts,root):''}<details class="vendor-disclosure" data-vendor-key="${esc(key)}"${expanded.has(key)?' open':''}><summary>${date?'계좌·업체 정보':'방송 이력 '+broadcasts.length+'건 · 계좌'}<span class="sr-only"> · ${esc(name)}</span></summary><div class="vendor-expanded"></div></details></article>`;
  }).join('')||'<p class="directory-empty">조건에 맞는 업체가 없습니다. 검색어나 방송일을 바꿔 주세요.</p>';
  for(const detail of $('rows').querySelectorAll('.vendor-disclosure')){
   const key=detail.dataset.vendorKey,content=detail.querySelector('.vendor-expanded');
   const sync=()=>{if(detail.hasAttribute('open')){expanded.add(key);if(!content.childElementCount)content.innerHTML=detailsByKey.get(key)();}else{expanded.delete(key);content.replaceChildren();}};
   detail.addEventListener('toggle',sync);if(detail.hasAttribute('open'))sync();
  }
  if(family==='national-cre'&&participation)$('scope').textContent=date?'방송 기록 조회 · 참여·지역 변경은 모든 방송일에서 가능합니다.':'준비 중 방송·홍보원고에 반영됩니다. 진행 중 방송과 정산 기록은 유지됩니다.';
 }
 async function load(){
  if(saving)return;
  const seq=++sequence;$('reload').disabled=true;$('rows').replaceChildren();$('status').textContent='업체를 불러오는 중…';$('status').setAttribute('role','status');
  try{
   const data=await CreoPlatform.api('operator-vendors');if(seq!==sequence)return;vendors=data.vendors;rounds=data.rounds||[];
   participation=data.participation||null;notices.clear();retries.clear();index();
   roundIndex=new Map();for(const r of rounds)if(r.familyId==='national-cre'&&r.date&&!r.scopeError&&!roundIndex.has(r.date))roundIndex.set(r.date,r);
   const ids=new Set(vendors.map(v=>String(v.id)));for(const key of expanded)if(!ids.has(key))expanded.delete(key);
   const current=loaded?$('family').value:query.get('program')||'',families=new Map();
   rounds.forEach(r=>{if(r.familyId)families.set(r.familyId,program(r.familyId));});
   vendors.forEach(v=>v.members.forEach(m=>families.set(m.familyId,program(m.familyId))));
   $('family').innerHTML='<option value="">전체 프로그램</option>'+[...families].map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join('');
   $('family').value=families.has(current)?current:'';
   if(!loaded&&query.get('vendor')){const wanted=vendors.find(v=>v.members.some(m=>m.channelId==='national-cre'&&m.vendorId===query.get('vendor')));if(wanted)$('search').value=wanted.name;}
   loaded=true;dates();render();
  }catch(e){if(seq===sequence){$('status').setAttribute('role','alert');$('status').textContent=e.status===401?'로그인이 만료됐습니다. 운영 홈에서 다시 로그인해 주세요.':'업체를 불러오지 못했습니다. 새로고침을 눌러 다시 시도해 주세요.';}}
  finally{if(seq===sequence)$('reload').disabled=false;}
 }
 $('reload').addEventListener('click',load);$('search').addEventListener('input',render);$('date').addEventListener('change',render);
 $('family').addEventListener('change',()=>{$('date').value='';dates();render();});
 $('reset').addEventListener('click',()=>{$('search').value='';$('date').value='';render();$('search').focus();});
 $('rows').addEventListener('click',e=>{
  const toggle=e.target.closest('[data-participation-toggle]'),retry=e.target.closest('[data-participation-retry]');
  if(toggle){const id=toggle.dataset.participationToggle,p=currentParticipation(id);if(p)mutate(id,{enabled:!p.enabled,region:p.region});}
  if(retry){const id=retry.dataset.participationRetry,p=retries.get(id);if(p)mutate(id,p.desired,'retry',true);}
 });
 $('rows').addEventListener('change',e=>{const select=e.target.closest('[data-participation-region]');if(!select)return;const id=select.dataset.participationRegion,p=currentParticipation(id),region=select.value===''?null:Number(select.value);if(p)mutate(id,{enabled:p.enabled,region},'region');});
 load();
});
