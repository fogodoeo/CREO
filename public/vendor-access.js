(() => {
 'use strict';
 const $=id=>document.getElementById(id),q=new URLSearchParams(location.search),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 if(location.pathname==='/hatch-lab'){
  q.delete('company');q.set('section','hatch-lab');
  document.title='해치랩 스튜디오 · 패널 출품';
 }
 const fmt=p=>window.CreoContactNumber?.format(p)||String(p||'');
 const businessFmt=value=>String(value||'').replace(/^(\d{3})(\d{2})(\d{5})$/,'$1-$2-$3');
 let state,screen='login',busy=false,company=q.get('company')||sessionStorage.getItem('vendor-setup-company')||'',profile,otp,registration={},joinCompany,setupCompany,setupRequestId,searchSequence=0,directoryRegion='',workRows=[],joinAuctions=[],joinAuction,joinVendors=[],joinVendor,auctionRequestId='';
 if(q.get('company')&&!window.OngScreens?.staging?.())sessionStorage.setItem('vendor-setup-company',company);
 const field=(label,id,attrs='')=>`<label class="field" for="${id}">${label}<input id="${id}" ${attrs}></label>`;
 const heading=(title,sub='')=>`<div class="intro"><h1>${title}</h1>${sub?`<p class="muted">${sub}</p>`:''}</div>`;
 const action=(id,text,cls='primary')=>`<button type="button" id="${id}" class="${cls}">${text}</button>`;
 function error(message){if(window.OngMobile?.active())window.OngMobile.notify(message);const el=$($('editor').open?'editor-error':$('register-error')?'register-error':$('setup-error')?'setup-error':'page-error');el.textContent=message||'';el.hidden=!message;if(!message&&$('page-error'))$('page-error').hidden=true;}
 async function request(route,body,direct=false){const url='/api/platform/vendor-access/'+route;
  if(!direct&&route==='select'&&window.OngScreens?.select)return window.OngScreens.select(body,()=>request('select',body,true));
  const res=await ((!body&&window.OngFirstRead?.(url))||fetch(url,{method:body?'POST':'GET',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json','x-vendor-csrf':state?.csrfToken||''},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)}));const data=await res.json();if(!res.ok)throw Object.assign(Error(data.error||'다시 시도해 주세요.'),{status:res.status,existingCompany:data.existingCompany});return data;}
 async function run(work){if(busy)return;busy=true;error('');document.body.setAttribute('aria-busy','true');document.querySelectorAll('button,input,select').forEach(el=>{el.dataset.wasDisabled=String(el.disabled);el.disabled=true;});let invalid;try{await work();}catch(e){if(!state){state={};go('unavailable');}error(e.name==='TimeoutError'||e instanceof TypeError?'연결을 확인하고 다시 시도해 주세요.':e.message);if(e.status===422&&['phone','verify'].includes(screen)){invalid=$(screen==='phone'?'phone':'otp-code');invalid?.setAttribute('aria-invalid','true');invalid?.setAttribute('aria-describedby','page-error');}}finally{busy=false;document.body.removeAttribute('aria-busy');document.querySelectorAll('[data-was-disabled]').forEach(el=>{el.disabled=el.dataset.wasDisabled==='true';delete el.dataset.wasDisabled;});invalid?.focus();}}
 function go(next){screen=next;error('');render();$(next==='verify'?'otp-code':next==='phone'?'phone':'main')?.focus({preventScroll:true});window.scrollTo(0,0);}
 async function refresh(withWork=false){
  state=(!withWork&&window.OngScreens?.takeSession?.())||await request(withWork?'session?home=1':'session');
  return state;
 }
 async function resumeFiling(){
  if(q.get('section')!=='filing'&&q.get('from')!=='kakao')return false;
  const key='creo-filing-return';
  let target;
  try { target=JSON.parse(sessionStorage.getItem(key)||'null'); } catch { return false; }
  if(!target)return false;
  const channelOnly=!!target.company&&typeof target.company==='object';
  const profileOnly=target.profile===true&&!target.code&&!target.register&&!target.itemId&&
   (channelOnly?!!(target.company.channelId&&target.company.vendorId):typeof target.company==='string'&&!!target.company);
  if(!(target.until>Date.now())||(!profileOnly&&!/^[-\w]{8,24}$/.test(target.code||''))){
   sessionStorage.removeItem(key);return false;
  }
  if(channelOnly){
   if(q.has('company'))return false;
   const {channelId,vendorId}=target.company;
   const selected=state.participations?.find(p=>p.channelId===channelId&&p.vendorId===vendorId);
   if(!selected){go('filing-owner');return true;}
   if(profileOnly){
    const session=await request('select',{channelId,vendorId});
    sessionStorage.removeItem(key);
    location.replace(window.CreoVendorWork.destination(selected,session.token,'profile')+'#filing');
    return true;
   }
  }else{
   if(company!==target.company)return false;
   const selected=state.companies?.find(c=>c.id===company);
   // Editing an assigned company's profile is distinct from signing or
   // retrieving a transaction document. Keep the latter owner-only.
   if(profileOnly){
    if(!['owner','staff'].includes(selected?.role)){go('filing-member');return true;}
    if(selected.role==='owner'&&selected.canClaim)await request('claim',{id:company});
    await loadProfile();
    if(company===target.company&&screen==='profile'){
     sessionStorage.removeItem(key);
     $('edit-transfer-profile')?.click();
    }
    return true;
   }
   if(selected?.role!=='owner'){go('filing-owner');return true;}
   if(selected.canClaim)await request('claim',{id:company});
  }
  const {code,itemId,event,round}=target;
  sessionStorage.removeItem(key);
  if(target.register===true){
   location.replace('/vendor-checkout.html?'+new URLSearchParams({code,event,round})+'#transfer');
   return true;
  }
  location.replace('/transfer-document.html?'+new URLSearchParams({role:'vendor',code,itemId,event,round}));
  return true;
 }
 function openVendorScreen(href){
  if(!window.OngScreens?.visit(href))location.href=href;
 }
 async function navigate(section='home',id=company,chat=false){
  if(section==='profile'){openVendorScreen('/vendor-access.html?section=profile&company='+encodeURIComponent(id));return;}
  let target=null;
  if(section==='home'&&q.get('section')==='hatch-lab'&&state.companies?.some(c=>c.id===id&&c.panelPage==='hatch-lab'))section='booking';
  const tasksForTab=async()=>{
   if(section!=='home'&&section!=='settlement')return null;
   if(section==='settlement'){
    const current=await window.CreoVendorShell?.settlementRoute?.(id);
    if(current)return current;
   }
   return request('tasks?company='+encodeURIComponent(id));
  };
  const [data,tasks]=await Promise.all([request('select',{id}),tasksForTab()]);
  if(tasks){if(section==='home')section=tasks.defaultSection==='settlement'?'settlement':'booking';if(section==='settlement')target=tasks.settlementTarget;}
  const params=new URLSearchParams({event:target?.channelId||'national-cre',token:data.token,portal:id});
  if(target?.round)params.set('round',target.round);if(section==='entries')params.set('section','entries');
  openVendorScreen((section==='booking'?'/vendor-broadcast.html':section==='settlement'?'/vendor-checkout.html':'/vendor-entries.html')+'?'+params+(chat?'#chat':''));
 }
 async function enter(){await refresh(!q.get('section')&&!q.get('company')&&!company);const initial=state.work;delete state.work;if(!state.available){go('unavailable');return;}if(!state.authenticated){go('login');return;}if(state.phoneVerificationRequired){go('verify-required');return;}if(q.get('section')==='hatch-lab'){
   const linked=state.companies.find(c=>c.panelPage==='hatch-lab');
   if(!linked){go('panel-account');return;}
   await chooseCompany(linked.id);return;
  }
  if(!q.has('section')&&!q.has('company')&&(q.has('entryChannel')||q.has('entryVendor')))return enterInvitation(initial);
  if(await resumeFiling())return;
  if(state.requestResults?.length){go('request-result');return;}if(!q.get('section')&&!q.get('company')&&!company&&(state.companies.length||state.participations?.length)){await openWork(initial);return;}if(q.get('section')==='companies'&&state.companies.length){go('companies');return;}if(q.get('section')==='profile'&&state.companies.some(c=>c.id===company)){const c=state.companies.find(c=>c.id===company);if(c.canClaim)await request('claim',{id:company});await loadProfile();return;}if(state.companies.some(c=>c.id===company)){await chooseCompany(company);return;}if(state.ownerSetups?.length){go('owner-pending');return;}if(company){const selected=(await request('search?id='+encodeURIComponent(company))).companies[0];if(selected){await selectDirectoryCompany(selected);return;}company='';sessionStorage.removeItem('vendor-setup-company');}if(state.participations?.length){await openWork();return;}if(state.companies.length===1){await chooseCompany(state.companies[0].id);return;}if(state.companies.length){go('companies');return;}if(state.requests.length){go('pending');return;}await openAuctions();}
 // A link is a pointer, never proof of membership. Work rows are rebuilt
 // from the verified account on this visit and select rechecks the IDs.
 async function enterInvitation(initial){
  const channelId=q.get('entryChannel'),vendorId=q.get('entryVendor'),date=q.get('entryDate');
  const closed=()=>go('entry-closed');
  if(!channelId||!vendorId||channelId.length>128||vendorId.length>128||
     q.getAll('entryChannel').length!==1||q.getAll('entryVendor').length!==1||q.getAll('entryDate').length>1||
     date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))return closed();
  const member=state.participations?.find(p=>p.channelId===channelId&&p.vendorId===vendorId);
  if(member){
    const model=window.CreoVendorWork;
    workRows=model.workRows(initial?.rows?initial:await request('work'));
    const assigned=model.upcoming(model.ordered(workRows)).filter(r=>
      (!date||date===r.date)&&(r.kind==='national'?
      !!date&&r.companyId===member.nationalCompanyId:r.channelId===channelId&&r.vendorId===vendorId));
    if(assigned.length!==1)return closed();
    const r=assigned[0];
    return openWorkRow(r.index,r.kind==='national'?'booking':'entries',{date:r.date});
  }
  const {slot}=await request('entry-invitation?'+new URLSearchParams({channel:channelId,vendor:vendorId}));
  if(slot&&(!date||date===slot.date))return chooseResult({slot});
  // Preserve self-registration only for channels which already offer it.
  joinAuctions=(await request('auctions')).auctions;
  joinAuction=joinAuctions.find(a=>a.kind==='channel'&&a.id===channelId&&(!date||a.date===date));
  if(!joinAuction)return closed();
  joinVendors=(await request('auction-companies?channel='+encodeURIComponent(channelId))).companies;
  const candidate=joinVendors.find(v=>v.id===vendorId&&v.canConnect);
  return candidate?chooseResult(candidate,true):closed();
 }
 async function loadProfile(){return openProfileFor(company)}
 async function openProfileFor(id){
  if(globalThis.OngScreens?.profile&&globalThis.OngMobile?.state()?.zone&&
     (screen==='work'||screen==='profile'&&company!==id)&&
     globalThis.OngScreens.profile('/vendor-access.html?section=profile&company='+encodeURIComponent(id),state))return;
  const fresh=await request('profile',{companyId:id});
  if(globalThis.OngMobile?.tabSuperseded?.())return;
  sessionStorage.removeItem('vendor-setup-company');
  company=id;profile=fresh;go('profile');
 }
  async function chooseCompany(id){let selected=state.companies?.find(c=>c.id===id);if(!selected){await refresh();selected=state.companies?.find(c=>c.id===id);}if(!state.authenticated||state.phoneVerificationRequired||!selected)throw Error('업체 연결을 확인하고 다시 선택해 주세요.');if(selected.canClaim){await request('claim',{id});selected.canClaim=false;}company=id;sessionStorage.removeItem('vendor-setup-company');if(selected.setupRequired||q.has('review')){await loadProfile();return;}if(q.get('section')==='channels'){go('channels');return;}await navigate('home');}
 async function selectDirectoryCompany(selected){
  directoryRegion=selected.region;
  if(selected.connected){await chooseCompany(selected.id);return;}
  if(selected.canClaim){await request('claim',{id:selected.id});await chooseCompany(selected.id);return;}
  if(selected.ownerSetup){setupCompany=selected;setupRequestId=crypto.randomUUID();company=selected.id;go('owner-setup');return;}
  if(!selected.canJoin){await openDirectory(selected.region);throw Error('등록된 대표 번호로 먼저 로그인해 주세요. 번호가 다르면 운영자에게 문의해 주세요.');}
  joinCompany=selected;go('join');
 }
 function bind(id,fn){if($(id))$(id).onclick=()=>run(fn);}
 function form(id,fn){if($(id))$(id).onsubmit=e=>{e.preventDefault();run(fn);};}
 async function openWork(initial){
  if(!initial?.rows&&!window.OngMobile?.state()?.zone)go('work-loading');
  try{const data=initial?.rows?initial:await request('work');workRows=window.CreoVendorWork.workRows(data);go('work');}
  catch(e){go('work-error');throw e;}
 }
 function workHtml(){
  const model=window.CreoVendorWork,rows=model.ordered(workRows).filter(r=>!r.opensOn||r.hasSales||r.settlementAttention||r.setupRequired||r.canClaim),current=rows.filter(r=>!model.isHistory(r)),history=rows.filter(model.isHistory);
  const card=r=>{
   const settlement=model.primarySection(r)==='settlement';
   return `<article class="work-card"><div class="work-card-top"><span class="work-status" data-rank="${r.work.rank}">${esc(r.work.label)}</span>${r.date?`<time datetime="${esc(r.date)}">${esc(r.date.replaceAll('-','.'))}</time>`:''}</div><h2>${esc(r.name)}</h2><p class="work-vendor">${esc(r.vendorName)}${r.specialPanel?' · 특별 패널':r.region?' · '+esc(r.region):''}</p><p class="work-description">${esc(r.work.description)}</p>${r.setupRequired||r.canClaim?`<button class="primary" data-work="${r.index}" data-section="setup">${r.specialPanel?'패널 출품 시작':'업체 확인하고 시작'}</button>`:`<div class="work-actions"><button class="${settlement?'secondary':'primary'}" data-work="${r.index}" data-section="${r.kind==='national'?'booking':'entries'}">${r.specialPanel?'패널개체 등록·확인':r.kind==='national'?'방송일·출품 등록':r.entriesOpen?'출품 등록':'출품 내역'}</button><button class="${settlement?'primary':'secondary'}" data-work="${r.index}" data-section="settlement">낙찰·정산${r.settlementCount?' · '+Number(r.settlementCount):''}</button></div>`}${r.bookingAttention&&r.settlementAttention?`<p class="field-note">다음 방송 출품 ${Number(r.bookingCount)}회</p>`:''}<div class="work-card-footer"><button class="text-button" data-work="${r.index}" data-section="profile">업체 정보</button>${r.unavailable?'<span class="danger-text">상태 확인 필요</span>':''}</div></article>`;
  };
  return heading('내 경매')+
   `<div class="work-heading"><h2>진행·확인할 경매 ${current.length}</h2>${action('reload-work','새로고침','text-button')}</div>`+
   (current.length?current.map(card).join(''):`<p class="empty">${workRows.some(r=>r.opensOn)?'방송 8일 전부터 출품할 수 있어요.':history.length?'진행·확인할 경매가 없어요. 지난 내역은 아래에서 볼 수 있어요.':'연결된 경매가 없어요.'}</p>`)+
   (history.length?`<details class="work-past"><summary>지난 경매 ${history.length}</summary>${history.map(card).join('')}</details>`:'')+
   `<details class="work-help"><summary>경매가 안 보이나요?</summary>${action('work-auctions','다른 업체 연결','secondary')}<a class="help-link" href="tel:01049278600">운영자에게 문의</a></details>`;
 }
 async function openWorkRow(index,section,target,chat=false){
  const row=workRows[index];if(!row)throw Error('경매 목록을 새로고침해 주세요.');
  if(row.kind==='national'){
   if(section==='setup'){await chooseCompany(row.companyId);return;}
   if(section==='profile'){await openProfileFor(row.companyId);return;}
   if(section==='booking'&&target?.date){
    const data=await request('select',{id:row.companyId});
    openVendorScreen(window.CreoVendorWork.destination(row,data.token,'booking',target));return;
   }
   if(section==='settlement'&&!target)target=row.settlementTarget;
   if(target){const data=await request('select',{id:row.companyId});openVendorScreen(window.CreoVendorWork.destination(row,data.token,'settlement',target)+(chat?'#chat':''));return;}
   await navigate(section,row.companyId,chat);return;
  }
  const data=await request('select',{channelId:row.channelId,vendorId:row.vendorId});
  openVendorScreen(window.CreoVendorWork.destination(row,data.token,section,section==='settlement'?(target||row.settlementTarget):target)+(chat?'#chat':''));
 }
 // Every result is an existing selection flow, never a grant by typed text.
 let opening=null,knownName='',searchTimer;
 const foldedName=value=>String(value||'').normalize('NFKC').replace(/[\s\p{Cf}]/gu,'').toLowerCase();
 const eventHint=slot=>(window.OngMobile?.roundName(slot.auction,slot.date)??slot.auction)+'　'+Number(slot.date.slice(5,7))+'월 '+Number(slot.date.slice(8))+'일'+(slot.panel?' 패널':'');
 const finder=()=>'<div class="od-finder">'+field('업체명','store-lookup','type="search" maxlength="40" autocomplete="off" placeholder="업체명 검색"')+'</div>';
 async function chooseResult(item,local=false){
     if(item.slot){opening=item.slot;go('opening');return;}
     if(local){
       joinVendor=item;auctionRequestId=crypto.randomUUID();
       if(item.connected)return finishAuctionJoin(item.id);
       return go(item.canConnect?'auction-connect':'auction-protected');
     }
     if(item.registered){
       knownName=item.name;
       const owned=state.participations?.find(row=>foldedName(row.vendorName||row.name)===foldedName(knownName));
       if(owned)return openWork();
       return go('known-vendor');
     }
     return selectDirectoryCompany(item);
 }
 function mountFinder(){
   clearTimeout(searchTimer);
   ++searchSequence;
   const input=$('store-lookup')||$('search')||$('company-name')||$('auction-vendor-name');
   if(!input)return;
   const start=screen,local=input.id==='auction-vendor-name';
   const results=$('search-results')||document.createElement('div');
   if(!results.id){
     results.id='suggestions';results.className='result-list od-suggestions';
     input.closest('label').after(results);
   }
   input.setAttribute('aria-controls',results.id);
   results.setAttribute('aria-live','polite');
   const choose=item=>chooseResult(item,local);
   function find(immediate=false){
     const seq=++searchSequence,term=foldedName(input.value);
     const current=()=>seq===searchSequence&&input.isConnected&&start===screen&&term===foldedName(input.value);
     clearTimeout(searchTimer);results.replaceChildren();
     if(!term)return;
     searchTimer=setTimeout(async()=>{
       if(!current())return;
       try{
         const choices=local?joinVendors.filter(v=>foldedName(v.name).includes(term)).slice(0,10):
           (await request('search?include=names&q='+encodeURIComponent(input.value.trim()))).companies;
         if(!current())return;
         if(!choices.length){
           if(input.id==='search')results.textContent='일치하는 업체가 없어요.';
           return;
         }
         for(const item of choices){
           const button=document.createElement('button');button.type='button';button.className='result';
           const hint=item.slot?eventHint(item.slot):item.region||(item.connected?'내 업체':'등록된 업체');
           button.innerHTML='<span><strong>'+esc(item.name)+'</strong><small>'+esc(hint)+'</small></span><span class="chevron" aria-hidden="true">›</span>';
           button.onclick=()=>{if(current())run(()=>choose(item));};results.append(button);
         }
       }catch(err){if(current())results.textContent='업체를 다시 검색해 주세요.';}
     },immediate||local?0:170);
   }
   input.addEventListener('input',e=>{if(!e.isComposing)find();});
   input.addEventListener('compositionend',()=>find());
   if($('search-form'))$('search-form').onsubmit=e=>{e.preventDefault();find(true);};
   if(input.value)find();
 }
 async function openAuctions(){
  go('auctions-loading');
  try{const data=await request('auctions');joinAuctions=data.auctions;opening=null;go('auctions');}catch(e){go('auctions-error');throw e;}
 }
 async function selectAuction(id){
  joinAuction=joinAuctions.find(a=>a.id===id);if(!joinAuction)throw Error('경매를 다시 선택해 주세요.');
  if(joinAuction.kind==='national'){await openDirectory();return;}
  go('auction-vendors-loading');
  try{joinVendors=(await request('auction-companies?channel='+encodeURIComponent(id))).companies;go('auction-vendors');}catch(e){go('auctions-error');throw e;}
 }
 async function finishAuctionJoin(vendorId){
  const {id:channelId,date}=joinAuction;
  const data=await request('select',{channelId,vendorId});
  const params=new URLSearchParams({event:channelId,token:data.token,section:'entries'});
  if(date)params.set('date',date);
  const href='/vendor-entries.html?'+params;
  if(!window.OngScreens?.embedded||!window.OngScreens.depart(href))location.href=href;
 }
 function render(){
  window.OngMobile?.putBack();$('main').classList.remove('ong-flow');
  document.body.classList.toggle('work-screen',screen.startsWith('work'));
  $('back').hidden=(screen==='channels'&&state.companies.length<2)||(['login','profile','companies','verify-required','unavailable'].includes(screen));$('account').hidden=!state?.authenticated;$('main').classList.toggle('has-nav',screen==='profile');$('main').classList.toggle('login-screen',screen==='login');document.querySelector('.portal-nav')?.remove();
  if(screen!=='profile')window.CreoVendorShell?.clear();
  const html={
   'auctions-loading':()=>heading('참가할 경매 선택')+'<p role="status">경매를 불러오는 중…</p>',
   'auctions-error':()=>heading('경매를 불러오지 못했어요')+action('reload-auctions','다시 불러오기'),
   auctions:()=>heading('업체 연결')+finder()+'<h2 class="od-small-title">참가할 경매 선택</h2>'+(joinAuctions.length?joinAuctions.map(a=>`<button type="button" class="choice" data-join-auction="${esc(a.id)}"><span><strong>${esc(a.name)}</strong><small>${a.kind==='national'?'지역별 방송 · 업체 등록':a.date?esc(a.date.replaceAll('-','.'))+' · 출품 접수 중':'출품 접수 중'}</small></span><span class="chevron" aria-hidden="true">›</span></button>`).join(''):'<p class="empty">지금 참가할 수 있는 경매가 없어요.</p>'),
   opening:()=>heading(esc(opening.name),esc(eventHint(opening)))+
    '<form id="open-request"><p class="setup-company">대표 번호 '+esc(fmt(state.phone))+'</p><div class="actions"><button class="primary">내 업체로 연결하고 출품하기</button></div></form>'+action('opening-list','다른 업체 찾기','secondary'),
   'known-vendor':()=>heading(esc(knownName))+'<p>등록된 대표 번호로 로그인해 주세요.</p>'+action('opening-list','다른 업체 찾기','secondary'),
   'auction-vendors-loading':()=>heading(esc(joinAuction.name))+'<p role="status">업체를 불러오는 중…</p>',
   'auction-vendors':()=>heading('업체 선택',esc(joinAuction.name))+(joinVendors.length?joinVendors.map(v=>`<button type="button" class="result" data-join-vendor="${esc(v.id)}"><span><strong>${esc(v.name)}</strong><small>${v.connected?'내 업체 · 출품 등록':v.canConnect?'대표 번호 연결':'연결 확인 필요'}</small></span><span class="chevron" aria-hidden="true">›</span></button>`).join(''):'<p class="empty">첫 참가 업체를 등록해 주세요.</p>')+action('auction-new-vendor','새 업체 등록','secondary'),
   'auction-connect':()=>heading(joinVendor?'대표 번호 연결':'업체 등록',esc(joinAuction.name))+`<form id="auction-join-form">${joinVendor?'<p class="setup-company"><strong>'+esc(joinVendor.name)+'</strong></p>':field('업체명','auction-vendor-name','maxlength="40" autocomplete="organization" required')}<p class="muted">대표 번호 ${esc(fmt(state.phone))}</p><label class="check"><input id="auction-owner-consent" type="checkbox" required><span>이 업체의 대표이며, 이 번호로 연결해요.</span></label><div class="actions"><button class="primary">연결하고 출품 등록</button></div></form>`,
   'auction-protected':()=>heading('대표 번호를 확인해 주세요',esc(joinVendor.name))+'<p class="muted">등록된 대표 번호로 로그인하거나 운영자에게 연결을 요청해 주세요.</p><a class="help-link" href="tel:01049278600">운영자에게 문의</a>'+action('auction-back-vendors','업체 목록으로','secondary'),
   'entry-closed':()=>heading('이 링크로는 출품할 수 없어요')+
    (state.companies.length||state.participations?.length?action('reload-work','내 방송 보기'):'')+
    action('work-auctions','내 업체 찾기','secondary'),
   'work-loading':()=>heading('내 경매')+'<p role="status">출품·낙찰·정산 상태를 확인하고 있어요…</p>',
   'filing-owner':()=>heading('대표 계정으로 로그인해 주세요','이 계정에서는 해당 업체의 신고 정보와 서명을 볼 수 없어요.')+action('filing-switch','다른 계정으로 로그인')+action('filing-exit','내 경매로 이동','text-button'),
   'filing-member':()=>heading('업체 계정으로 로그인해 주세요','해당 업체의 대표와 승인된 직원만 양도인 정보를 확인할 수 있어요.')+action('filing-switch','다른 계정으로 로그인')+action('filing-exit','내 경매로 이동','text-button'),
   'work-error':()=>heading('내 경매를 불러오지 못했어요','연결을 확인하고 다시 시도해 주세요.')+action('reload-work','다시 불러오기'),
   work:workHtml,
   directory:()=>heading('전국크레자랑 업체 선택')+finder()+`<label class="field" for="directory-region">지역<select id="directory-region"><option value="">지역 선택</option>${state.regions.map(r=>`<option ${r===directoryRegion?'selected':''}>${esc(r)}</option>`).join('')}</select></label><div id="directory-results" class="result-list" aria-live="polite"></div>`+(state.preregisteredOnly?'':`<div class="register-option"><span>업체가 없나요?</span>${action('new-company','새 업체 등록','text-button')}</div>`),
   unavailable:()=>heading('접속을 준비하고 있어요','잠시 후 다시 열어 주세요.')+action('retry','다시 확인'),
   'panel-account':()=>heading('해치랩 스튜디오','등록된 대표 또는 승인된 직원 계정으로 로그인해 주세요.')+action('filing-switch','다른 계정으로 로그인')+'<a class="help-link" href="/vendor-access.html">내 경매로</a>',
   login:()=>(q.get('section')==='hatch-lab'?heading('해치랩 스튜디오','전국 크레 대자랑 · 특별 패널 출품'):heading('업체 로그인'))+`<div class="login-actions">${state.kakaoAvailable?`<form id="kakao-form" method="post" action="/api/platform/buyer-account/start"><input type="hidden" name="returnTo" value="vendor"><button class="kakao"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.5 2 10.8c0 2.8 1.9 5.3 4.8 6.7l-1.1 4 4.6-2.8 1.7.1c5.5 0 10-3.6 10-8S17.5 3 12 3Z"/></svg>카카오로 시작하기</button></form>`:''}${state.smsAvailable?action('phone-login','전화번호로 로그인',state.kakaoAvailable?'secondary':'primary'):'<p class="muted">문자 로그인을 준비 중이에요. 잠시 후 다시 시도해 주세요.</p>'}<label class="check"><input id="remember" type="checkbox"${sessionStorage.getItem('vendor-remember')==='false'?'':' checked'}>로그인 유지</label></div>`,
   phone:()=>heading('전화번호로 로그인')+`<form id="phone-form">${field('휴대전화 번호','phone','type="tel" inputmode="tel" autocomplete="tel-national" placeholder="010-0000-0000" maxlength="13" required')}<div class="actions"><button class="primary">인증번호 받기</button></div></form>`,
   verify:()=>heading('인증번호를 입력해 주세요',esc(fmt(otp.phone))+'로 문자를 보냈어요')+`<form id="verify-form">${field('인증번호','otp-code','type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required')}<p class="field-note" id="otp-time"></p><div class="actions"><button class="primary">확인</button>${action('resend','인증번호 다시 받기','text-button')}</div></form>`,
   choice:()=>heading('어떻게 시작할까요?')+`<button id="new-company" class="choice"><span><strong>업체 등록하기</strong><small>처음 참여하는 업체예요</small></span><span class="chevron">›</span></button><button id="find-company" class="choice"><span><strong>직원으로 참여하기</strong><small>등록된 업체와 함께 관리해요</small></span><span class="chevron">›</span></button>`,
   register:()=>heading('새 업체 등록')+`<form id="register-form">${field('업체명','company-name',`value="${esc(registration.name||'')}" maxlength="40" autocomplete="organization" required`)}<label class="field" for="region">지역<select id="region" required><option value="">지역 선택</option>${state.regions.map(r=>`<option ${registration.region===r?'selected':''}>${esc(r)}</option>`).join('')}</select></label>${field('업체 연락처','contact',`type="tel" inputmode="tel" value="${esc(registration.phone||state.phone||'')}" maxlength="13" autocomplete="tel-national" required`)}<p class="field-note">낙찰·예약 알림을 받아요. 양도 신고용 번호는 등록 후 업체 정보에서 따로 설정할 수 있어요.</p><details id="register-inquiry"><summary><span>낙찰자 문의 전화</span><strong></strong></summary></details><p id="register-error" class="error" role="alert" hidden></p><div id="register-recovery"></div><div class="actions"><button id="register-submit" class="primary">등록하기</button></div></form>`,
   search:()=>heading('함께할 업체를 찾아주세요')+`<form id="search-form">${field('업체명','search','type="search" placeholder="업체명 검색" maxlength="40" required')}<div class="actions"><button class="secondary">검색</button></div></form><div id="search-results" class="result-list" aria-live="polite"></div>`,
   join:()=>heading(esc(joinCompany.name)+'에<br>참여할까요?',esc(joinCompany.region))+`<form id="join-form">${field('이름','staff-name','autocomplete="name" placeholder="대표가 알아볼 수 있는 이름" maxlength="40" required')}<div class="actions"><button class="primary">참여 요청하기</button></div></form>`,
   pending:()=>`<div class="pending-mark" aria-hidden="true">✓</div>`+heading('대표의 승인을 기다려요',esc(state.requests[0]?.name||'업체')+'에 참여를 요청했어요')+`<p class="field-note">${({sent:'대표에게 알림을 보냈어요.',queued:'대표에게 알림을 보내는 중이에요.',sending:'대표에게 알림을 보내는 중이에요.'})[state.requests[0]?.notificationStatus]||'알림 발송을 확인 중이에요. 대표는 업체 정보에서 승인할 수 있어요.'}</p><div class="actions">${action('check-approval','승인 확인')}${action('cancel-join','요청 취소','text-button')}</div>`,
   'verify-required':()=>heading('전화번호를 확인해 주세요')+action('verify-phone','전화번호 인증'),
   'owner-setup':()=>heading('대표 번호 연결',esc(setupCompany.name))+`<p><strong>${esc(fmt(state.phone))}</strong></p><p class="muted">이 번호로 로그인하고 업체 정보를 관리할 수 있어요. 처음 연결은 바로 완료돼요.</p><form id="owner-setup-form"><label class="check"><input id="owner-consent" type="checkbox" required><span>이 업체의 대표이며, 이 번호로 연결하는 데 동의해요.</span></label><div class="actions"><button class="primary">이 번호로 연결하기</button>${action('setup-other-phone','다른 번호로 인증','text-button')}</div></form>`,
   'owner-pending':()=>heading('대표 번호 연결을 마쳐 주세요')+(state.ownerSetups||[]).map(r=>`<div class="review-request"><strong>${esc(r.companyName)}</strong><small>${esc(fmt(r.phone))}</small><button class="primary" data-complete-setup="${esc(r.id)}" type="button">이 번호로 연결하기</button><button class="text-button" data-cancel-setup="${esc(r.id)}" type="button">연결 신청 취소</button></div>`).join('')+`<div class="actions">${action('check-owner-setup','연결 상태 확인','text-button')}${action('setup-directory','다른 업체 찾기','text-button')}</div>`,
   'request-result':()=>heading(state.requestResults[0].kind==='owner-setup'?'대표 연결 요청을 확인해 주세요':state.requestResults[0].status==='removed'?'업체 연결이 해제됐어요':'참여 요청이 거절됐어요',esc(state.requestResults[0].name))+`<p class="muted">${state.requestResults[0].kind==='owner-setup'?(state.requestResults[0].status==='superseded'?'이미 다른 대표 계정이 연결됐어요. 운영자에게 확인해 주세요.':'연결 요청이 반려됐어요. 대표자 이름과 번호를 운영자에게 확인한 뒤 다시 신청해 주세요.'):state.requestResults[0].status==='removed'?'다시 참여하려면 대표의 승인이 필요해요.':'업체 대표에게 확인한 뒤 다시 요청해 주세요.'}</p>`+action('ack-result','확인'),
   companies:()=>heading('업체를 선택해 주세요')+state.companies.map(c=>`<button class="result" data-company="${esc(c.id)}"><span><strong>${esc(c.name)}${c.profileAttention?dot():''}</strong><small>${esc(c.region)}${c.setupRequired?' · 정보 등록 필요':c.approvalCount?' · 직원 승인 '+c.approvalCount+'건':''}</small></span><span class="chevron">›</span></button>`).join('')+action('other-company','다른 업체 찾기','text-button'),
    channels:()=>heading('참여 프로그램',esc(state.companies.find(c=>c.id===company)?.name||''))+`<button type="button" id="open-national" class="choice"><span><strong>전국크레자랑</strong><small>내 방송일과 출품 개체 관리</small></span><span class="chevron" aria-hidden="true">›</span></button>`,
   profile:()=>profileHtml()
  };
  $('main').innerHTML=(html[screen]||html.login)();
  if(screen.startsWith('work'))$('back').hidden=true;
  if(screen==='auctions'&&!state.companies.length&&!state.participations?.length)$('back').hidden=true;
  const permitChecks=[];
  if(screen==='work')for(const card of document.querySelectorAll('.work-card')){
   const row=workRows[Number(card.querySelector('[data-work]')?.dataset.work)];if(!row)continue;
   const companyMember=row.kind==='national'&&state.companies?.some(c=>c.id===row.companyId&&['owner','staff'].includes(c.role)&&!c.canClaim);
   if(companyMember||(!permitChecks.length&&row.kind==='channel'&&!row.finished&&!state.companies?.length)){
    const button=document.createElement('button');
    button.type='button';button.className='text-button';button.dataset.workPermit='';
    card.querySelector('.work-vendor').after(button);
    const key=companyMember?'company:'+row.companyId:'event:'+JSON.stringify([row.channelId,row.vendorId]);
    let selection;
    const send=companyMember?body=>request('transfer-profile',{...body,companyId:row.companyId}):async body=>{
      selection ||= request('select',{channelId:row.channelId,vendorId:row.vendorId}).catch(e=>{selection=null;throw e;});
      return window.CreoVendorTransferProfile.channelRequest({token:(await selection).token,event:row.channelId},body);
    };
    permitChecks.push({key,button,index:Number(card.querySelector('[data-work]').dataset.work),request:send,
      active:()=>screen==='work'&&button.isConnected&&!['sales','chat'].includes(window.OngMobile?.state()?.zone)});
   }
   if(row.kind==='national'){
    if(row.seasonResponse?.visible){
     const button=document.createElement('button');button.type='button';button.className='secondary';button.dataset.seasonCompany=row.companyId;
     button.textContent='시즌3 참가 여부 · '+({accepted:'참가',declined:'불참',pending:'미응답'}[row.seasonResponse.status]||'미응답');
     button.onclick=async()=>{try{const status=await request('tasks?company='+encodeURIComponent(row.companyId));await window.CreoVendorShell?.showSeason(row.companyId,{...status,vendorName:row.vendorName});window.CreoVendorShell?.openSeason();}catch(e){error(e.message);}};
     card.append(button);
    }
   }
   const detail=document.createElement('div');detail.className='work-rounds';
   for(const r of (row.broadcasts||[]).filter(r=>!r.past)){
    const line=document.createElement('p');line.textContent=`${r.date.slice(5).replace('-','/')} ${r.region} · ${r.complete?'등록 완료':r.count?'작성 중':'출품 등록'}`;detail.append(line);
   }
   if(row.workflow){const info=document.createElement('details'),title=document.createElement('summary'),line=document.createElement('p');info.className='work-responsibility';title.textContent='배송·정산 담당';line.textContent=`배송: ${row.workflow.fulfillment==='organizer'?'주관 업체':'참여 업체'}${row.workflow.settlementContact?' · 정산: '+row.workflow.settlementContact:''}`;info.append(title,line);card.querySelector('.work-card-footer').after(info);}
   if(detail.childElementCount)card.querySelector('.work-actions')?.before(detail);
   if(row.workRounds?.length){
    const rounds=document.createElement('details');rounds.className='work-history';
    const title=document.createElement('summary');title.textContent='방송별 낙찰·정산 '+row.workRounds.length;rounds.append(title);
    for(const round of row.workRounds){const button=document.createElement('button');button.type='button';button.className='result';button.textContent=`${round.date||'방송일 미지정'} · ${round.actionCount?'확인 '+round.actionCount+'건':round.waitingCount?'대기 '+round.waitingCount+'건':'내역 보기'}`;button.onclick=()=>run(()=>openWorkRow(Number(card.querySelector('[data-work]').dataset.work),'settlement',round));rounds.append(button);}
    card.append(rounds);
   }
  }
  if(screen==='work'){
   const current=company&&permitChecks.find(item=>item.key==='company:'+company);
   window.CreoVendorTransferProfile?.ensureFirst(current?[current]:permitChecks);
   const next=workRows.find(r=>r.kind==='national'&&r.seasonResponse?.visible&&r.seasonResponse.open&&r.seasonResponse.canRespond&&r.seasonResponse.status==='pending'&&!r.seasonResponse.seenAt);
   if(next)window.CreoVendorShell?.showSeason(next.companyId,next);
  }
  bind('reload-work',openWork);bind('work-auctions',openAuctions);bind('reload-auctions',openAuctions);
  bind('opening-list',openAuctions);
  form('open-request',async()=>{
    const {id,date}=opening||{};if(!id)return;
    const data=await request('opening-request',{id,consent:true});
    if(!data.connected||!data.channelId||!data.vendorId)throw Error('연결 상태를 다시 확인해 주세요.');
    await refresh();joinAuction={id:data.channelId,date};await finishAuctionJoin(data.vendorId);
  });
  for(const b of document.querySelectorAll('[data-join-auction]'))b.onclick=()=>run(()=>selectAuction(b.dataset.joinAuction));
  for(const b of document.querySelectorAll('[data-join-vendor]'))b.onclick=()=>run(async()=>{
   joinVendor=joinVendors.find(v=>v.id===b.dataset.joinVendor);
   if(joinVendor.connected){await finishAuctionJoin(joinVendor.id);return;}
   auctionRequestId=crypto.randomUUID();go(joinVendor.canConnect?'auction-connect':'auction-protected');
  });
  bind('auction-new-vendor',()=>{joinVendor=null;auctionRequestId=crypto.randomUUID();go('auction-connect');});
  bind('auction-back-vendors',()=>selectAuction(joinAuction.id));
  form('auction-join-form',async()=>{const result=await request('auction-join',{channelId:joinAuction.id,vendorId:joinVendor?.id||'',name:joinVendor?.name||$('auction-vendor-name').value,requestId:auctionRequestId,consent:$('auction-owner-consent').checked});await refresh();await finishAuctionJoin(result.vendorId);});
  for(const b of document.querySelectorAll('[data-work]'))b.onclick=()=>run(()=>openWorkRow(Number(b.dataset.work),b.dataset.section));
  if(['login','phone','register','join','profile','choice','directory'].includes(screen)){
   const footer=document.createElement('div');footer.className='privacy-links';
   footer.innerHTML='<a href="/vendor-privacy.html" target="_blank" rel="noopener">개인정보처리방침<span class="sr-only"> (새 창)</span></a><a href="tel:01049278600">문의</a>';
   $('main').append(footer);
  }
  if(screen==='join'){
   const consent=document.createElement('div');consent.className='privacy-consent';
   consent.innerHTML=`<p>${esc(joinCompany.name)} 대표에게 이름과 로그인 번호를 제공해요. 참여 승인·소속 관리에 사용하며 소속 관리가 끝나거나 동의를 철회할 때까지 이용해요. 거부하면 참여 요청을 보낼 수 없어요.</p><label class="check"><input id="sharing-consent" type="checkbox" required>개인정보 제공에 동의해요 (필수)</label>`;
   $('join-form').querySelector('.actions').before(consent);
  }
  bind('retry',enter);bind('phone-login',()=>{sessionStorage.setItem('vendor-remember',String($('remember').checked));go('phone');});
  bind('verify-phone',()=>go('phone'));
  bind('open-national',()=>navigate('home'));
  bind('other-company',openDirectory);
  if($('directory-region'))$('directory-region').onchange=()=>run(loadDirectory);
  if($('kakao-form'))$('kakao-form').onsubmit=()=>{
   sessionStorage.setItem('vendor-remember',String($('remember').checked));
   sessionStorage.removeItem('vendor-pending-profile');
   sessionStorage.removeItem('vendor-pending-panel');
   sessionStorage.removeItem('vendor-pending-entry');
   if(!q.has('section')){
     const target={};
     for(const key of ['entryChannel','entryVendor','entryDate','company']){
       if(q.getAll(key).length===1&&q.get(key)&&q.get(key).length<=128)target[key]=q.get(key);
     }
     if(target.company||target.entryChannel&&target.entryVendor)
       sessionStorage.setItem('vendor-pending-entry',JSON.stringify({target,until:Date.now()+900000}));
   }
   if(q.get('section')==='hatch-lab')sessionStorage.setItem('vendor-pending-panel','hatch-lab');
   if(q.get('section')==='profile'&&company&&company===q.get('company'))sessionStorage.setItem('vendor-pending-profile',company);
  };
  form('phone-form',async()=>{await sendOtp($('phone').value,'login');});
  bind('filing-switch',async()=>{await request('logout',{});await refresh();go('login');});
  bind('filing-exit',async()=>{sessionStorage.removeItem('creo-filing-return');sessionStorage.removeItem('vendor-setup-company');await openWork();});
  form('verify-form',async()=>{const data=await request('verify',{challenge:otp.challenge,code:$('otp-code').value,remember:sessionStorage.getItem('vendor-remember')!=='false'});if(otp.purpose==='login'){await enter();}else{registration.proof=data.proof;registration.verifiedPhone=otp.phone;go('register');}});
  bind('resend',()=>sendOtp(otp.phone,otp.purpose));bind('new-company',()=>{registration={region:directoryRegion,requestId:crypto.randomUUID()};go('register');});bind('find-company',()=>go('search'));
  if($('contact')){$('contact').oninput=()=>{$('register-submit').textContent=needsContactVerification($('contact').value.replace(/[\s-]/g,''))?'연락처 인증':'등록하기';};$('contact').oninput();}
  const readInquiry=$('register-form')&&inquiryEditor(registration,$('register-inquiry'),$('contact'));
  form('register-form',async()=>{
   const phone=$('contact').value.replace(/[\s-]/g,'');registration={...registration,name:$('company-name').value.trim(),region:$('region').value,phone,...readInquiry()};directoryRegion=registration.region;
   try{
    if(needsContactVerification(phone)){await sendOtp(phone,'register');return;}
    const result=await request('register',registration);await chooseCompany(result.id);
   }catch(e){
    if(screen==='register'&&e.existingCompany){$('register-recovery').innerHTML=action('existing-company','기존 업체 선택','secondary');bind('existing-company',()=>openDirectory(e.existingCompany.region));}
    if(screen==='register'&&e.status===422){delete registration.proof;delete registration.verifiedPhone;$('contact').oninput();}
    throw e;
   }
  });
  mountFinder();
  form('join-form',async()=>{await request('join',{companyId:joinCompany.id,name:$('staff-name').value.trim(),sharingConsent:$('sharing-consent').checked});await refresh();go('pending');});
  bind('check-approval',enter);bind('cancel-join',async()=>{await request('join-response',{id:state.requests[0].id,action:'cancel'});await refresh();await openDirectory();});
  bind('ack-result',async()=>{await request('request-result',{id:state.requestResults[0].id});await enter();});
  form('owner-setup-form',async()=>{const r=await request('owner-setup',{action:'request',companyId:setupCompany.id,requestId:setupRequestId,consent:$('owner-consent').checked});if(r.connected){await chooseCompany(r.id);return;}await enter();});
  bind('setup-other-phone',()=>{sessionStorage.setItem('vendor-setup-company',company);go('phone');});
  bind('check-owner-setup',enter);bind('setup-directory',()=>openDirectory());
  for(const button of document.querySelectorAll('[data-complete-setup]'))button.onclick=()=>run(async()=>{const r=state.ownerSetups.find(r=>r.id===button.dataset.completeSetup);const result=await request('owner-setup',{action:'request',companyId:r.companyId,requestId:r.id,consent:true});if(result.connected){await chooseCompany(result.id);return;}await enter();});
  for(const button of document.querySelectorAll('[data-cancel-setup]'))button.onclick=()=>run(async()=>{const r=state.ownerSetups.find(r=>r.id===button.dataset.cancelSetup);await request('owner-setup',{action:'cancel',companyId:r.companyId,id:r.id});await refresh();company='';sessionStorage.removeItem('vendor-setup-company');await openDirectory();});
  for(const b of document.querySelectorAll('[data-company]'))b.onclick=()=>run(()=>chooseCompany(b.dataset.company));
  if(screen==='profile')bindProfile();if(screen==='verify'){tick();$('otp-code').focus();}
  if(window.OngAccess){
    const profilePage=()=>{
      const u=window.OngMobile;
      const c=state.companies.find(c=>c.id===company);
      const tools='',action=cmd=>{
        if(cmd==='dock:shop'){
          const choices=state.companies.map((account,i)=>u.row('switch:'+i,'store',account.name,account.region,
            account.id===company?u.ic('tick',20):u.chevron)).join('');
          return u.sheet('업체 선택',choices+u.row('link','plus','다른 업체 연결')+
            u.row('business:more','person','계정 관리')+u.row('exit','person','로그아웃'));
        }
        if(cmd.startsWith('switch:')){
          const account=state.companies[Number(cmd.split(':')[1])];u.closeSheet();
          if(!account||account.id===company)return;
          if(account.canClaim||account.setupRequired)return run(()=>chooseCompany(account.id));
          return run(()=>openProfileFor(account.id));
        }
        if(cmd==='link'){u.closeSheet();return run(openAuctions)}
        if(cmd==='exit'){u.closeSheet();return $('account').click()}
        if(cmd==='dock:me')return;
        if(cmd==='dock:list')return run(()=>navigate('booking',company));
        if(cmd==='dock:sales'||cmd==='dock:chat')return run(()=>navigate('settlement',company,cmd==='dock:chat'));
        if(cmd==='dock:jobs'&&window.OngScreens?.staging&&window.OngScreens.visit('/vendor-access.html'))return;
        return run(openWork);
      };
      const saveInstagram=async (instagramId,previousInstagramId)=>{
        const companyId=company;
        await request('profile',{companyId,action:'instagram',instagramId,previousInstagramId,revision:profile.revision});
        return request('profile',{companyId});
      };
      if(window.OngProfile?.index({p:profile,name:c?.name,id:company,tools,action,saveInstagram,node:$('main'),portal:true,switchShop:true}))return;
      if(u.page({role:'shop',zone:'me',name:c?.name,logo:profile?.logoUrl,body:'<div class="wrap personal-file">'+u.frameLead('업체정보','shop')+'<slot name="native"></slot></div>',tools,action}))u.slot($('main'));
    };
    window.OngAccess({screen,state,opening,knownName,eventHint,openWork,openAuctions,openDirectory,run,request,choose:chooseResult,joinAuctions,selectAuction,
        company,workRows,permitChecks,openWorkRow,profilePage,special:q.get('section')==='hatch-lab'});
  }
 }
 function needsContactVerification(phone){return phone!==state.phone&&registration.verifiedPhone!==phone;}
 async function openDirectory(region=directoryRegion){directoryRegion=region;go('directory');if(directoryRegion)await loadDirectory();}
 async function loadDirectory(){
  const region=$('directory-region').value,host=$('directory-results');
  directoryRegion=region;
  if(!region){host.replaceChildren();return;}
  host.textContent='업체를 불러오는 중…';
  try{
   const data=await request('search?region='+encodeURIComponent(region));
   host.innerHTML=data.companies.length?data.companies.map(c=>`<button class="result" data-directory="${esc(c.id)}"><span><strong>${esc(c.name)}</strong><small>${c.connected?'연결된 업체':c.canClaim?'대표로 시작':c.ownerSetup?'대표 번호 연결하기':c.canJoin?'직원 참여 요청':'대표 연결 전'}</small></span><span class="chevron" aria-hidden="true">›</span></button>`).join(''):'<p class="empty">등록된 업체가 없어요.</p>';
   for(const button of host.querySelectorAll('[data-directory]'))button.onclick=()=>run(async()=>{
    const selected=data.companies.find(c=>c.id===button.dataset.directory);
    await selectDirectoryCompany(selected);
   });
  }catch(e){host.innerHTML=action('directory-retry','다시 불러오기','secondary');bind('directory-retry',loadDirectory);throw e;}
 }
 async function sendOtp(phone,purpose){const data=await request('otp',{phone,purpose});otp={...data,phone:phone.replace(/[\s-]/g,''),purpose,sentAt:Date.now()};go('verify');}
 function tick(){if(screen!=='verify'||!$('otp-time'))return;const seconds=Math.max(0,180-Math.floor((Date.now()-otp.sentAt)/1000));$('otp-time').textContent=seconds?`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')} 안에 입력해 주세요`:'인증번호가 만료됐어요. 다시 받아 주세요.';$('resend').disabled=Date.now()-otp.sentAt<60000||busy;}
 const dot=()=>'<i class="attention-dot" aria-hidden="true"></i>';
 function inquiryEditor(source,host,contact){
  const shared=source.inquiryPhoneMode!=='separate',phone=shared?'':source.inquiryPhone||'';
  const options=[
   {value:'shared',label:'업체 연락처',phone:contact?fmt(contact.value)||'업체 연락처 사용':fmt(source.phone)},
   {value:'custom',label:'다른 번호 입력'},
   {value:'private',label:'전화 비공개'}
  ];
  const chosen=window.CreoVendorTransferProfile.inquiryPicker(host,options,shared?'shared':phone?'custom':'private',phone);
  if(contact){
   const update=()=>{
    const {route,phone}=chosen(),main=fmt(contact.value);
    host.querySelector('#contact-shared+span strong').textContent=main||'업체 연락처 사용';
    host.querySelector('summary strong').textContent=route==='private'?'전화 비공개':
      route==='custom'?fmt(phone)||'다른 번호 입력':main||'업체 연락처 사용';
   };
   contact.addEventListener('input',update);
   host.addEventListener('input',update);
   update();
  }
  return ()=>{
   const {route,phone}=chosen();
   return {inquiryPhoneMode:route==='shared'?'shared':'separate',inquiryPhone:route==='custom'?phone:''};
  };
 }
 function transferButton(){
  return action('edit-transfer-profile','양도·양수 신고 정보 설정','text-button');
 }
 function setupHtml(){
  const contact=(profile.required||[]).includes('contact');
  return heading(contact?'연락처 등록':'정산 계좌 등록',contact?'낙찰·예약 안내를 받을 번호예요.':'낙찰 대금을 받을 계좌예요.')+
   `<div class="setup-company"><strong>${esc(profile.name)}</strong><span>${esc(profile.region)}</span>${profile.phone?`<span>연락처 ${esc(fmt(profile.phone))}</span>`:''}</div>`+
   (contact?`<div class="actions">${action('edit-contact','연락처 인증하기')}</div>`:`<form id="setup-bank-form">${field('은행','setup-bank-name',`value="${esc(profile.bankName)}" maxlength="60" autocomplete="off" required`)}${field('계좌번호','setup-bank-account',`value="${esc(profile.bankAccount)}" inputmode="numeric" maxlength="40" autocomplete="off" required`)}${field('예금주','setup-bank-holder',`value="${esc(profile.bankHolder)}" maxlength="40" autocomplete="off" required`)}${window.OngInstagram?.field(profile.instagramId)||''}<div class="actions"><button class="primary">저장하고 출품 관리로</button></div></form>`)+
   '<p id="setup-error" class="error" role="alert" hidden></p>'+
   transferButton()+
   `<div class="account-actions">${action('choose-company','업체 선택','text-button')}${action('refresh-profile','새로고침','text-button')}${action('profile-logout','로그아웃','text-button')}</div>`;
 }
 function profileHtml(){
  const owner=profile.role==='owner',required=profile.required||[],deletion=profile.deletion;
  if(owner&&profile.setupRequired)return setupHtml();
  return `<div class="profile-title">${heading(profile.setupRequired?'업체 정보를 완성해 주세요':'업체 정보')}</div>${profile.setupRequired?`<p class="setup-note">${required.map(k=>({contact:'연락처',bank:'정산 계좌'}[k])).join(' · ')} 등록 필요</p>`:''}
   <dl class="profile-rows">
    <div class="profile-row"><div><dt>업체명</dt><dd>${esc(profile.name)}</dd></div></div>
    <div class="profile-row"><div><dt>지역</dt><dd>${esc(profile.region)}</dd></div></div>
    <div class="profile-row"><div><dt>업체 연락처${owner&&required.includes('contact')?dot():''}</dt><dd>${esc(fmt(profile.phone))||'미등록'}<small>낙찰·예약 알림 수신</small></dd></div>${owner?action('edit-contact',profile.phone?'변경':'등록','text-button'):''}</div>
    ${owner?`<div class="profile-row"><div><dt>낙찰자 문의 번호</dt><dd>${profile.inquiryPhoneMode==='shared'?'업체 연락처와 같음':esc(fmt(profile.inquiryPhone))||'전화번호 비공개'}</dd></div>${action('edit-inquiry','변경','text-button')}</div>`:''}
    ${owner||profile.role==='staff'?`<div class="profile-row"><div><dt>영업허가 및 양도·양수 신고 정보</dt><dd data-permit-summary>허가 여부 확인</dd></div>${action('edit-transfer-profile','설정','text-button')}</div>`:''}
    <div class="profile-row"><div><dt>사업장 주소 <span class="optional">선택</span></dt><dd>${esc(profile.address)||'미등록'}</dd></div>${owner?action('edit-address',profile.address?'변경':'등록','text-button'):''}</div>
    ${owner?`<div class="profile-row"><div><dt>사업자등록번호 <span class="optional">선택</span></dt><dd>${esc(businessFmt(profile.businessRegistrationNumber))||'미등록'}</dd></div>${action('edit-business-registration',profile.businessRegistrationNumber?'변경':'등록','text-button')}</div><div class="profile-row"><div><dt>정산 계좌${required.includes('bank')?dot():''}</dt><dd>${profile.bankAccount?`${esc(profile.bankName)} ${esc(profile.bankAccount)}<small>${esc(profile.bankHolder)}</small>`:'미등록'}</dd></div>${action('edit-bank',profile.bankAccount?'변경':'등록','text-button')}</div>`:''}
    <div class="profile-row"><div><dt>업체 로고</dt><dd>${profile.logoUrl?`<div class="logo-preview"><img src="${esc(profile.logoUrl)}" alt="${esc(profile.name)} 로고">${owner?'<button id="remove-logo" class="logo-remove" type="button" aria-label="로고 삭제">×</button>':''}</div>`:'미등록 <small>선택</small>'}</dd></div>${owner?`<label class="logo-upload text-button">${profile.logoUrl?'변경':'등록'}<input id="logo-file" type="file" accept="image/jpeg,image/png,image/webp" aria-label="업체 로고 ${profile.logoUrl?'변경':'등록'}"></label>`:''}</div>
   </dl>${owner?`<div class="actions">${action('profile-next',profile.setupRequired?(required.includes('contact')?'연락처 등록':'정산 계좌 등록'):'방송 보기')}</div><details class="group profile-more"${profile.requests.length?' open':''}><summary>직원 관리${profile.requests.length?' · 승인 대기 '+profile.requests.length+'건':''}</summary>${profile.requests.map(r=>`<div class="request"><p>${esc(r.name)}</p><small>${esc(fmt(r.phone))} · 승인 필요</small><div class="request-actions"><button class="secondary" data-respond="reject" data-id="${esc(r.id)}">거절</button><button class="primary" data-respond="approve" data-id="${esc(r.id)}">승인</button></div></div>`).join('')}${profile.members.filter(m=>!m.owner).map(m=>`<div class="member"><span>${esc(m.name)}<small>직원</small></span><button type="button" class="text-button danger-text" data-remove-member="${esc(m.id)}" aria-label="${esc(m.name)} 직원 연결 해제">연결 해제</button></div>`).join('')}${!profile.members.some(m=>!m.owner)&&!profile.requests.length?'<p class="field-note">연결된 직원이 없어요.</p>':''}</details>`:''}
   <div class="account-actions">${action('choose-company','업체 선택','text-button')}${action('refresh-profile','새로고침','text-button')}${action('profile-logout','로그아웃','text-button')}</div>
   ${owner?`<section class="deletion-section">${deletion?.status==='pending'?`<p>업체 삭제 승인 대기</p>${action('cancel-deletion','요청 취소','text-button')}`:`${deletion?.status==='rejected'?`<p>삭제 요청 반려 · ${esc(deletion.note)}</p>`:''}${action('request-deletion','업체 삭제 요청','text-button danger-text')}`}</section>`:''}`;
 }
 function bindProfile(){
  bind('edit-contact',()=>openEditor('contact'));bind('edit-bank',()=>openEditor('bank'));bind('edit-address',()=>openEditor('address'));bind('edit-business-registration',()=>openEditor('business-registration'));bind('refresh-profile',loadProfile);bind('choose-company',async()=>{await refresh();go('companies');});
  $('edit-business-registration')?.setAttribute('aria-label','사업자등록번호 '+(profile.businessRegistrationNumber?'변경':'등록'));
  bind('edit-inquiry',()=>openEditor('inquiry'));
  if($('edit-inquiry'))$('edit-inquiry').setAttribute('aria-label','낙찰자 문의 번호 변경');
  const transfer=$('edit-transfer-profile');
  if(transfer){
   transfer.setAttribute('aria-label','양도·양수 신고 정보 설정');
   transfer.setAttribute('aria-haspopup','dialog');
   const companyId=company;
   window.CreoVendorTransferProfile?.ensure({key:'company:'+companyId,button:transfer,
    following:profile.setupRequired?window.OngProfile?.paymentCount(profile):0,
    onInquiry:(update,expected)=>{
      if(screen==='profile'&&company===companyId&&profile.revision===expected)
       Object.assign(profile,{revision:update.directoryRevision,inquiryPhoneMode:update.inquiryPhoneMode,inquiryPhone:update.inquiryPhone});
    },
    active:()=>screen==='profile'&&company===companyId,request:body=>request('transfer-profile',{...body,companyId})});
  }
  window.CreoVendorShell?.showSeason(company,profile);
  bind('profile-next',()=>profile.setupRequired?openEditor(profile.required.includes('contact')?'contact':'bank'):navigate('home'));
  window.OngInstagram?.bind($('profile-instagram'));
  form('setup-bank-form',async()=>{
    const companyId=company,setup=$('setup-bank-form');
    const picture=window.OngProfile?.selectedLogo(setup);
    await request('profile',{companyId,action:'bank',...window.OngInstagram?.read($('profile-instagram')),
      revision:profile.revision,bankName:$('setup-bank-name').value.trim(),
      bankAccount:$('setup-bank-account').value.trim(),bankHolder:$('setup-bank-holder').value.trim()});
    const active=()=>screen==='profile'&&company===companyId&&setup.isConnected;
    if(!active())return;
    if(picture){
      try{
        const saved=await request('profile',{companyId});
        if(!active())return;
        await window.OngProfile.attachLogo(picture,companyId,saved,
          (data,revision)=>request('logo',{companyId,revision,data}));
      }catch(err){
        if(!active())return;
        await loadProfile();
        error('계좌는 저장했어요. '+(err.status===409?'등록된 로고를 확인해 주세요.':'로고를 다시 선택해 주세요.'));
        return;
      }
    }
    if(!active())return;
    await loadProfile();
    if(company===companyId&&!profile.setupRequired)await navigate('home',companyId);
  });
  $('profile-logout').onclick=()=>$('account').click();
  for(const button of document.querySelectorAll('[data-remove-member]'))button.onclick=()=>{if(busy)return;const m=profile.members.find(m=>m.id===button.dataset.removeMember);if(!m)return;$('editor-error').hidden=true;$('editor-title').textContent='직원 연결을 해제할까요?';$('editor-content').innerHTML=`<p class="privacy-note">${esc(m.name)} 님은 이 업체에 더 이상 접속할 수 없어요.</p><div class="actions"><button id="confirm-remove-member" type="button" class="primary danger">연결 해제</button></div>`;$('editor').showModal();bind('confirm-remove-member',async()=>{await request('remove-member',{companyId:company,memberId:m.id});$('editor').close();await loadProfile();});};
  if($('logo-file'))$('logo-file').onchange=e=>{const file=e.target.files[0];if(!file)return;run(async()=>{if(file.size>5*1024*1024)throw Error('5MB 이하의 사진을 선택해 주세요.');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('사진을 읽지 못했어요. 다시 선택해 주세요.'));reader.readAsDataURL(file);});await request('logo',{companyId:company,revision:profile.revision,data});await loadProfile();});};
  bind('remove-logo',()=>{if(!confirm('업체 로고를 삭제할까요?'))return;return request('logo',{companyId:company,revision:profile.revision,remove:true}).then(loadProfile);});
  bind('request-deletion',()=>{
   $('editor-error').hidden=true;
   $('editor-title').textContent='업체 삭제를 요청할까요?';$('editor-content').innerHTML='<p class="privacy-note">관리자 승인 후 모든 연결 채널에서 업체 접속이 종료돼요. 기존 거래 기록은 보관돼요.</p><p class="privacy-note">방송 참여만 취소하려면 해당 방송에서 취소해 주세요.</p><div class="actions"><button id="confirm-deletion" class="primary danger">삭제 요청</button></div>';$('editor').showModal();
   const requestId=crypto.randomUUID();bind('confirm-deletion',async()=>{await request('deletion',{companyId:company,action:'request',requestId});$('editor').close();await loadProfile();});
  });
  bind('cancel-deletion',async()=>{await request('deletion',{companyId:company,action:'cancel',id:profile.deletion.id});await loadProfile();});
  for(const b of document.querySelectorAll('[data-respond]'))b.onclick=()=>run(async()=>{await request('join-response',{id:b.dataset.id,action:b.dataset.respond});await loadProfile();});
  if(profile.role==='owner'&&profile.setupRequired){$('main').classList.remove('has-nav');return;}
  const icons=['<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 11h18m-13 5 3 3 5-5"/>','<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h4"/>','<path d="m4 4 2-1 3 2 3-2 3 2 3-2 2 1v17l-2-1-3 1-3-1-3 1-3-1-2 1Z"/><path d="M8 8h8M8 12h5M8 16h8"/>','<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>'];
  const nav=document.createElement('nav');nav.className='portal-nav';nav.dataset.company=company;nav.innerHTML=['booking','settlement','profile'].map(s=>`<button type="button" data-nav="${s}" data-vendor-section="${s}"></button>`).join('');document.body.append(nav);window.CreoVendorShell.mount(nav,{active:'profile',companyName:profile.name});nav.onclick=e=>{const b=e.target.closest('[data-nav]');if(b&&b.dataset.nav!=='profile')run(()=>navigate(b.dataset.nav));};
 }
 function openEditor(type){error('');$('editor-error').hidden=true;$('editor-title').textContent=type==='contact'?'업체 연락처 변경':'정산 계좌';
  if(type==='inquiry'){
   $('editor-title').textContent='낙찰자 문의 전화';
   $('editor-content').innerHTML='<form id="edit-form" class="od-inquiry-form"><div id="inquiry-options"></div><div class="actions"><button class="primary">저장</button></div></form>';
   const readInquiry=inquiryEditor(profile,$('inquiry-options'));
   $('editor').showModal();
   form('edit-form',async()=>{
    await request('profile',{companyId:company,action:'inquiry',revision:profile.revision,...readInquiry()});
    $('editor').close();
    await loadProfile();
   });
   return;
  }
  if(type==='business-registration'){
   $('editor-title').textContent='사업자등록번호';$('editor-content').innerHTML=`<form id="edit-form">${field('사업자등록번호 (선택)','business-registration-number',`type="text" value="${esc(businessFmt(profile.businessRegistrationNumber))}" inputmode="numeric" autocomplete="off" maxlength="24" placeholder="123-45-67890" aria-describedby="business-registration-hint"`)}<p id="business-registration-hint" class="field-note">숫자 10자리 · 비워 두고 저장하면 삭제돼요.</p><div class="actions"><button class="primary">저장</button></div></form>`;
   $('editor').showModal();const input=$('business-registration-number');input.focus();input.addEventListener('input',()=>{input.removeAttribute('aria-invalid');input.setAttribute('aria-describedby','business-registration-hint');});
   form('edit-form',async()=>{try{const value=input.value.replace(/[\s-]/g,'');if(value&&!/^\d{10}$/.test(value))throw Object.assign(Error('사업자등록번호 10자리를 입력해 주세요.'),{status:422});await request('profile',{companyId:company,action:'business-registration',revision:profile.revision,businessRegistrationNumber:value});$('editor').close();await loadProfile();}catch(e){if(e.status===422){input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby','business-registration-hint editor-error');setTimeout(()=>input.focus(),0);}throw e;}});return;
  }
  if(type==='address'){
   $('editor-title').textContent='사업장 주소';$('editor-content').innerHTML=`<form id="edit-form">${field('주소 (선택)','business-address',`value="${esc(profile.address)}" autocomplete="street-address" maxlength="240" placeholder="도로명 주소와 상세 주소"`)}<div class="actions"><button class="primary">저장</button></div></form>`;
   $('editor').showModal();form('edit-form',async()=>{await request('profile',{companyId:company,action:'address',revision:profile.revision,address:$('business-address').value});$('editor').close();await loadProfile();});return;
  }
  $('editor-content').innerHTML=`<form id="edit-form"><div class="od-editor-fields">${type==='contact'?field('업체 연락처','edit-phone',`type="tel" inputmode="tel" value="${esc(profile.phone)}" maxlength="13" required`):field('은행','bank-name',`value="${esc(profile.bankName)}" maxlength="60" required`)+field('계좌번호','bank-account',`value="${esc(profile.bankAccount)}" inputmode="numeric" maxlength="40" required`)+field('예금주','bank-holder',`value="${esc(profile.bankHolder)}" maxlength="40" required`)}</div><div class="actions"><button class="primary">${type==='contact'?'인증번호 받기':'저장'}</button></div></form>`;
  $('editor').showModal();form('edit-form',async()=>{if(type==='bank'){await request('profile',{companyId:company,action:'bank',revision:profile.revision,bankName:$('bank-name').value,bankAccount:$('bank-account').value,bankHolder:$('bank-holder').value});$('editor').close();await loadProfile();return;}
   const phone=$('edit-phone').value.replace(/[\s-]/g,''),sent=await request('otp',{phone,purpose:'contact'});$('editor-content').innerHTML=`<p class="muted">${esc(fmt(phone))}로 문자를 보냈어요</p><form id="contact-verify">${field('인증번호','contact-code','inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required')}<div class="actions"><button class="primary">확인하고 변경</button></div></form>`;$('contact-code').focus();form('contact-verify',async()=>{const proof=await request('verify',{challenge:sent.challenge,code:$('contact-code').value});await request('profile',{companyId:company,action:'contact',phone,proof:proof.proof,revision:profile.revision});$('editor').close();await loadProfile();});
  });
 }
 $('close-editor').onclick=()=>{if(!busy)$('editor').close();};$('editor').addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 $('editor').addEventListener('close',()=>{if($('editor-title').textContent==='사업자등록번호')$('edit-business-registration')?.focus();});
 function previousScreen(){
  if(screen==='phone')return 'login';
  if(screen==='verify')return otp?.purpose==='register'?'register':'phone';
  if(screen==='directory')return state?.companies?.length?'companies':'login';
  return 'companies';
 }
 $('back').onclick=()=>{if(busy)return;if(['opening','known-vendor'].includes(screen)){run(openAuctions);return;}if(screen==='directory'){run(openAuctions);return;}if(['auctions','auctions-error'].includes(screen)){run(openWork);return;}if(screen.startsWith('auction-')){run(()=>screen==='auction-vendors'||screen==='auction-vendors-loading'?openAuctions():selectAuction(joinAuction.id));return;}if(['register','join','pending','search','owner-setup','owner-pending'].includes(screen)){run(()=>openDirectory());return;}go(previousScreen());};
 $('account').onclick=()=>run(async()=>{await request('logout',{});company='';sessionStorage.removeItem('vendor-setup-company');await refresh();go('login');});
 const verifyTimer=setInterval(tick,1000);
 window.addEventListener('ong-retire',()=>clearInterval(verifyTimer),{once:true});
 window.addEventListener('vendor-season-changed',event=>{
  const {companyId,seasonResponse}=event.detail||{},row=workRows.find(r=>r.kind==='national'&&r.companyId===companyId);
  if(row)row.seasonResponse=seasonResponse;
  for(const button of document.querySelectorAll('[data-season-company]'))if(button.dataset.seasonCompany===companyId)button.textContent='시즌3 참가 여부 · '+({accepted:'참가',declined:'불참',pending:'미응답'}[seasonResponse?.status]||'미응답');
 });
  run(async()=>{
   if(q.get('from')==='kakao'){
    const target=sessionStorage.getItem('vendor-pending-profile');
   const panel=sessionStorage.getItem('vendor-pending-panel')==='hatch-lab'&&!q.has('company')&&!q.has('section')&&!q.has('error');
   sessionStorage.removeItem('vendor-pending-panel');
    sessionStorage.removeItem('vendor-pending-profile');
    await refresh();
    await request('kakao',{remember:sessionStorage.getItem('vendor-remember')!=='false'});
    // Only restore the same local profile request. enter() still checks membership.
    const resume=target&&target===company&&!q.has('company')&&!q.has('section')&&!q.has('error');
    if(resume){q.set('section','profile');q.set('company',company);}
    if(panel)q.set('section','hatch-lab');
   let pending;
   try{pending=JSON.parse(sessionStorage.getItem('vendor-pending-entry')||'null')}catch{}
   sessionStorage.removeItem('vendor-pending-entry');
   const restored=new URLSearchParams();
   if(!resume&&!panel&&!q.has('company')&&!q.has('section')&&!q.has('error')&&pending?.until>Date.now()){
     for(const key of ['company','entryChannel','entryVendor','entryDate']){
       const val=pending.target?.[key];
       if(typeof val==='string'&&val&&val.length<=128){q.set(key,val);restored.set(key,val)}
     }
     if(restored.size)company=restored.get('company')||'';
   }
   history.replaceState(null,'',panel?'/hatch-lab':'/vendor-access.html'+(resume?'?section=profile&company='+encodeURIComponent(company):restored.size?'?'+restored:''));
   }
   await enter();
   if(q.has('error'))error('카카오 로그인을 완료하지 못했어요. 다시 시도해 주세요.');
  });
})();
