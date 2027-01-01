(async function () {
  'use strict';
  const Store = window.EntryPreviewStore, $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const uuid = () => crypto.randomUUID();
  const role = Store.live ? 'vendor' : new URLSearchParams(location.search).get('role') || 'vendor';
  const portal = Store.live && new URLSearchParams(location.search).get('portal');
  let eventId = new URLSearchParams(location.search).get('event') || Store.CHANNEL;
  const previewCode = Store.live ? Store.code : new URLSearchParams(location.search).get('code') || 'preview-bank';
  let section = new URLSearchParams(location.search).get('section') || 'home', profile = null, profileDirty = false;
  let profileEventId = '', profileSequence = 0;
  let profilePopupForSubmit = false, profileReturnFocus = null, leaveProfileOnly = false;
  const profileReady = p => portal || !window.CreoVendorNavigation.profileRequired(p);
  // A prompt is not an acknowledgement. Limit interruptions to once per
  // open document; use only the server response to decide what's missing.
  const prompted=new Set();
  const payKey=p=>p?.id?'payment:'+JSON.stringify([eventId,p.id,p.role]):'';
  const filingKey=p=>p&&Store.live&&Store.transferProfile&&window.CreoVendorTransferProfile&&
    !window.CreoVendorTransferProfile.restricted(p)?'event:'+JSON.stringify([eventId,p.id||Store.VENDOR]):'';
  const profilePromptSeen=()=>prompted.has(payKey(profile));
  function editorNavigation(editing) { $('navigation').hidden = role !== 'vendor' || editing; document.body.classList.toggle('entry-editing', editing); }
  function pageUrl(target, selectedEvent = eventId) {
    if (Store.live) return Store.pageUrl(target, selectedEvent);
    const params = new URLSearchParams({ event: selectedEvent, code: previewCode });
    if (target === 'settlement') return '/vendor-checkout.html?' + params;
    params.set('section', target); return '/entry-preview/?' + params;
  }
  const sexName = { male: '수컷', female: '암컷', unknown: '미구분' };
  const slotLabel = { sire: '부', dam: '모', sibling: '동배', hatchling: '해츨링' };
  const statusName = { draft: '작성 중', submitted: '검토 중', changes_requested: '수정 요청', approved: '편성 완료' };
  const urls = new Map();
  let state, draft = null, dirty = false, busy = false, uploading = false, parentRole, parentDraft, parentDirty = false, parentManage = false, parentListWasEmpty = false, selectedDetail, photoSet = [], photoIndex = 0, leaveAction, noticeTimer;
  let restoringRecovery = false;
  let deletingEntry = null;
  const updates = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ongdong-entry-design-updates') : null;
  const camera = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 6h4l2-3h4l2 3h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z"/><circle cx="12" cy="12.5" r="4"/></svg>';
  const parents = () => state.parents.filter(p => p.vendorId === Store.VENDOR);
  const entries = () => state.entries.filter(e => e.status !== 'deleted' && e.vendorId === Store.VENDOR && e.channelId === eventId);
  const currentEvent = () => (state.events || []).find(e => e.id === eventId);
  function rtbDay(event, short=false) {
    if(!event?.date)return '방송일 미정';
    const date=new Date(event.date+'T00:00:00Z');
    const weekday='일월화수목금토'[date.getUTCDay()];
    return short ? (date.getUTCMonth()+1)+'/'+date.getUTCDate()+'('+weekday+') 방송'
      : (date.getUTCMonth()+1)+'월 '+date.getUTCDate()+'일 '+weekday+'요일 방송';
  }
  const canDeleteEntry = entry => role === 'vendor' && !currentEvent()?.ended && entry?.version > 0 && !entry.itemId && !entry.approved && ['draft','submitted','changes_requested'].includes(entry.status) && ['draft','active'].includes(currentEvent()?.status);
  function toast(text) { window.OngMobile?.notify(text);clearTimeout(noticeTimer); $('notice').textContent = text; noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, 3000); }
  function errorAt(id, text) { const el = $(id); if (!el) { if (text) toast(text); return; } el.textContent = text || ''; el.hidden = !text; }
  function avatar(id, fallback) { return id ? `<img class="avatar" data-media-id="${esc(id)}" alt="" loading="lazy">` : `<span class="avatar initial" aria-hidden="true">${esc(fallback)}</span>`; }
  function photoUrl(id, large = false) {
    const media = state.media.find(m => m.id === id);
    if (media?.url) {
      try {
        const url = new URL(large ? media.url : media.thumbnailUrl || media.url, location.origin);
        if (url.origin === location.origin || (url.protocol === 'https:' && url.hostname.endsWith('.supabase.co'))) return url.href;
      } catch {}
      return '';
    }
    const key = `${id}:${large}`;
    if (!urls.has(key)) { const m = state.media.find(m => m.id === id); if (m) urls.set(key, URL.createObjectURL(large ? m.blob : m.thumb)); }
    return urls.get(key) || '';
  }
  function images(container) {
    container.querySelectorAll('[data-media-id]').forEach(img => { img.src = photoUrl(img.dataset.mediaId); });
    container.querySelectorAll('[data-photo]').forEach(button => {
      button.onclick = () => openPhotos(JSON.parse(button.dataset.photo), button.dataset.photoTitle || '개체 사진');
    });
  }
  function blankEntry() { return { id: uuid(), ...(panelOnly()?{auctionKind:'event'}:{}), name: '', code: '', morph: '', sex: 'unknown', weight: '', size: '', hatchDate: '', note: '', sireId: '', damId: '', siblingId: '', hatchlingId: '', photoIds: [], version: 0, status: 'draft' }; }
  async function send(command) {
    const result = await Store.send({ channelId: eventId, ...command, requestId: command.requestId || uuid() });
    state = result.state; updates?.postMessage({ version: state.version }); return result.result;
  }
  function displaySource(entry) { return role === 'buyer' ? entry.approved || entry.submission || entry : entry.submission || (entry.status === 'approved' ? entry.approved : null) || entry; }
  function keepDraft() {
    if (restoringRecovery || !Store.recovery || ((!draft || !dirty) && !parentDirty)) return;
    let parent = null;
    if (parentDirty && parentDraft && $('parent-form')) {
      parent = { ...parentDraft };
      for (const key of ['name','code','morph']) parent[key] = $('parent-' + key).value;
      parent.sex = document.querySelector('[name=parentSex]:checked')?.value || parent.sex;
    }
    Store.recovery.save({ entry: draft ? structuredClone(readDraft()) : null, parent, parentRole, parentManage, updatedAt: Date.now() })
      .catch(error => errorAt($('parent-dialog').open ? 'parent-error' : 'entry-error', error.message));
  }
  function ownParents(slot = parentRole) { return parentManage || slot === 'sibling' || slot === 'hatchling' ? parents() : parents().filter(p => p.sex === (slot === 'sire' ? 'male' : 'female')); }
  function setContext() {
    $('context').textContent = Store.live ? state?.vendor?.name || '업체' : role === 'review' ? '운영자 미리보기' : role === 'buyer' ? '구매자 미리보기' : '미리보기 업체';
    if (role !== 'vendor') $('navigation').hidden = true;
    document.title = `${role === 'review' ? '출품 검토' : role === 'buyer' ? '개체 확인' : '출품 개체'} · 옹동2`;
  }
  function entryProgramId(id) {
    return /^national-cre-\d{8}$/.test(id) && state.events.some(e => e.id === 'national-cre') ? 'national-cre' : id;
  }
  const rtbProgram=e=>/^rtb(?:-\d{8}|-preview)?$/.test(e?.id)&&typeof e.date==='string';
  function eventControls() {
    if (!currentEvent()) eventId = state.channelId || Store.CHANNEL;
    const selected = entryProgramId(eventId);
    // Intake is the primary task here. Keep the explicitly opened event selected
    // while placing open intake ahead of closed/history programs.
    const programs = state.events.filter(e => !e.opensOn && entryProgramId(e.id) === e.id).sort((a,b) =>
      Number(b.entriesOpen === true) - Number(a.entriesOpen === true) ||
      Number(b.id === selected) - Number(a.id === selected));
    const label = e => e.id === 'national-cre' ? '전국크레자랑' : e.name + (e.date ? ' · ' + e.date.slice(5).replace('-', '/') : '') + (e.entriesOpen ? '' : ' · 접수 마감');
    $('entry-event').innerHTML = programs.map(e => `<option value="${esc(e.id)}" ${e.id === selected ? 'selected' : ''}>${esc(label(e))}</option>`).join('');
    $('entry-event').disabled = busy || uploading;
    $('entry-event').parentElement.hidden = !!portal || programs.length < 2;
    $('entry-program').hidden = !!portal || !!currentEvent()?.opensOn || programs.length !== 1 || (section==='entries'&&rtbProgram(currentEvent()));
    $('entry-program').textContent = programs.length === 1 ? label(programs[0]) : '';
    window.CreoVendorNavigation.configureBooking(state.bookingSummary, pageUrl('booking'));
    const links = $('navigation').querySelectorAll('a[data-vendor-section]');
    links.forEach(link => {
      link.href = pageUrl(link.dataset.vendorSection);
      if(link.dataset.vendorSection === (section === 'profile' ? 'profile' : 'entries'))link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
    window.CreoVendorNavigation.updateStatus({entriesRequired:currentEvent()?.entriesOpen === true && entries().length === 0});
  }
  // These two tabs share the same authorized event. Leave the editor guard
  // and the live profile refresh in place without reloading all entry assets.
  function continueTab(target,resume=false){
    if(portal||draft||role!=='vendor'||!currentEvent()||!['profile','entries'].includes(target))return false;
    const url=new URL(location.href);
    const dest=new URL(pageUrl(target),url);
    if(dest.origin!==url.origin||dest.pathname!==url.pathname)return false;
    leave(()=>{
      url.searchParams.set('section',target);
      history.replaceState(history.state,'',url);
      window.OngScreens?.sync?.();
      if(target==='profile')renderProfile();else renderList(resume);
    },section==='profile');
    return true;
  }
  function mobileEntries(items=[],zone='list',edit=false,refreshing=false){
    if(!Store.live||role!=='vendor'||!window.OngEntries)return;
    const known=!refreshing&&profile&&profileEventId===eventId?profile:null;
    window.OngEntries.regular({current:currentEvent(),state,resetProfile:renderProfile,leave,items,profile:known,panel:panelOnly(),pageUrl,zone,edit,
      setup:()=>{if(profile&&profileEventId===eventId&&!profileReady(profile))openProfilePopup();else renderProfile()},
      filingKey,payKey,continueTab,resumeFiling:()=>loadProfileSummary(true),
      saveInstagram:(instagramId,previousInstagramId)=>profileApi({action:'instagram',instagramId,previousInstagramId,directoryRevision:known.directoryRevision}),
      saveBusiness:(businessRegistrationNumber,previousBusinessRegistrationNumber)=>profileApi({action:'business-registration',businessRegistrationNumber,previousBusinessRegistrationNumber,directoryRevision:known.directoryRevision}),
      ready:!!known,profileDue:!!known&&!profileReady(known),display:displaySource,photoUrl,sex:sexName,open:entry=>{
        if(currentEvent()?.entriesOpen&&!entry.changeLocked&&['draft','changes_requested','submitted','approved'].includes(entry.status)){
          if(busy||uploading)return;
          const copy=Store.recovery?.read()?.entry;
          return editEntry(copy?.reviewEdit&&copy.id===entry.id?copy:entry);
        }
        detailEntry(entry);
      }});
  }
  function renderList(resume=false) {
    window.OngMobile?.putBack();
    draft = null; dirty = false; profileDirty = false; section = 'entries'; eventControls();
    editorNavigation(false);
    const rtb=role==='vendor'&&state.entryRules?.morphStandard==='rtb-v1';
    document.body.classList.toggle('rtb-entries',rtb);
    let list = entries();
    if (role === 'review') list = list.filter(e => e.status !== 'draft');
    if (role === 'buyer') list = list.filter(e => e.status === 'approved');
    list.sort((a, b) => ({ changes_requested: 0, draft: 1, submitted: 2, approved: 3 })[a.status] - ({ changes_requested: 0, draft: 1, submitted: 2, approved: 3 })[b.status]);
    const title = role === 'review' ? '출품 검토' : role === 'buyer' ? '개체 확인' : '출품 개체';
    $('content').innerHTML = `<div class="entry-title"><div class="title-row"><h1>${title}</h1>${role === 'vendor' && !['archived','paused'].includes(currentEvent()?.status) ? '<button type="button" class="secondary" id="manage-parents">부모·혈통 관리</button>' : ''}</div>${!currentEvent()?.entriesOpen && role === 'vendor' ? '<p class="muted">출품 마감 · 낙찰·정산 내역은 계속 확인할 수 있어요</p>' : role === 'vendor' && currentEvent()?.endsOn ? `<p class="muted">${esc(currentEvent().endsOn.slice(5).replace('-', '/'))} 23:59까지 출품·수정 가능</p>` : ''}</div>
      ${role === 'vendor' && currentEvent()?.entriesOpen ? `<a class="vendor-info-summary" id="vendor-info-summary" href="${pageUrl('profile')}" ${profileEventId === eventId && profile && !profileReady(profile) ? '' : 'hidden'}><span><b>업체 정보 등록</b><small>연락처·결제 설정</small></span><span class="summary-action">등록하기 <span aria-hidden="true">›</span></span></a><div class="entry-create-actions"><button class="secondary" type="button" id="open-import">피들 링크로 가져오기</button><button class="primary" type="button" id="add-entry">＋ 직접 추가</button></div>` : ''}
      ${list.length ? `<p class="entry-count">${list.length}개체</p><div class="entry-list">${list.map(e => {
        const shown = displaySource(e);
        return `<button type="button" class="entry-row" data-entry="${esc(e.id)}">${shown.photoIds?.length ? avatar(shown.photoIds[0]) : ''}<span class="row-info">${role !== 'buyer' ? `<span class="status ${e.status}">${statusName[e.status]}</span>` : ''}<strong>${esc(e.lot || e.code)} · ${esc(shown.morph || '새 개체')}</strong><small>${[sexName[shown.sex], shown.weight ? shown.weight + 'g' : ''].filter(Boolean).map(esc).join(' · ')}</small></span><span class="chevron" aria-hidden="true">›</span></button>`;
      }).join('')}</div>` : `<div class="empty-state"><p>${role === 'review' ? '검토할 개체가 없어요' : role === 'buyer' ? '편성 완료한 개체가 여기에 표시돼요' : currentEvent()?.entriesOpen ? '첫 개체를 등록해 보세요' : '등록된 출품 개체가 없어요'}</p></div>`}
      `;
    if(role==='vendor'&&rtbProgram(currentEvent())){
      const day=document.createElement('p');
      day.className='rtb-program-day';
      day.textContent='RTB　'+rtbDay(currentEvent());
      $('content').querySelector('.entry-title').prepend(day);
      document.title='출품 개체 · RTB';
    }
    if(rtb){
      const title=$('content').querySelector('.entry-title');
      const tools=document.createElement('div');
      tools.className='rtb-list-tools';
      const event=currentEvent(),date=event?.date;
      const promo=date==='2027-01-05'&&/^rtb(?:-\d{8})?$/.test(event.id)?'/rtb-promo.html':
        !date||date==='2026-12-15'?'/rtb-promo-20261215.html':'';
      if(promo)tools.innerHTML='<a href="'+promo+'" target="_blank" rel="noopener" aria-label="RTB 홍보 자료 새 창에서 열기">홍보 자료 <span aria-hidden="true">↗</span></a>';
      if($('manage-parents')) tools.prepend($('manage-parents'));
      title.querySelector('.title-row').append(tools);
      if($('add-entry')){
        $('add-entry').textContent='＋ 개체 등록';
        $('open-import').textContent='피들에서 가져오기';
        $('content').querySelector('.entry-create-actions').prepend($('add-entry'));
      }
      const count=$('content').querySelector('.entry-count');
      if(count){
        const filters=document.createElement('div');
        filters.className='rtb-status-filters';
        filters.setAttribute('role','group');
        filters.setAttribute('aria-label','출품 상태별 보기');
        const rows=[...$('content').querySelectorAll('[data-entry]')];
        const states=['changes_requested','draft','submitted','approved'].filter(k=>list.some(e=>e.status===k));
        for(const status of ['',...states]){
          const button=document.createElement('button');
          button.type='button';
          button.setAttribute('aria-pressed',String(!status));
          button.textContent=status?statusName[status]+' '+list.filter(e=>e.status===status).length:'전체 '+list.length;
          button.onclick=()=>{
            for(const option of filters.children)option.setAttribute('aria-pressed',String(button===option));
            rows.forEach((row,index)=>row.hidden=!!status&&list[index].status!==status);
          };
          filters.append(button);
        }
        if(states.length>1) count.replaceWith(filters);
        else count.textContent='등록 개체 '+list.length;
      }
    }
    if (role==='vendor' && currentEvent()?.id==='clab-20270107' && currentEvent().date==='2027-01-07') {
      $('content').querySelector('.entry-title').insertAdjacentHTML('beforeend',
        '<div class="rtb-list-tools"><a href="/clab-promo-20270107.html" target="_blank" rel="noopener noreferrer" aria-label="씨랩 홍보 자료 새 창에서 열기">홍보 자료 <span aria-hidden="true">↗</span></a></div>');
    }
    if ($('add-entry') && panelOnly()) {
      $('add-entry').textContent='＋ 패널개체 등록';
      $('open-import').textContent='패널개체 가져오기';
      $('open-import').setAttribute('aria-label','피들에서 패널개체 가져오기');
    } else if ($('add-entry') && state.entryRules?.panelAssigned===true) {
      $('content').querySelector('.entry-create-actions').insertAdjacentHTML('afterend','<section class="entry-section panel-entry-bar"><div><h2>패널개체</h2><p class="muted">선정된 방송 패널 전용</p></div><button class="secondary" type="button" id="add-panel-entry">패널개체 등록</button></section>');
      $('add-panel-entry').onclick = async () => {
        if (await window.CreoEntryReview.confirmPanel()) editEntry({...blankEntry(), auctionKind:'event'});
      };
    }
    document.querySelectorAll('[data-entry]').forEach(button => {
      if (entries().find(e=>e.id===button.dataset.entry)?.auctionKind==='event') button.querySelector('.row-info').insertAdjacentHTML('beforeend','<small>패널 · 수수료 면제</small>');
    });
    $('add-entry')?.addEventListener('click', async () => {
      if (!panelOnly() || await window.CreoEntryReview.confirmPanel()) editEntry(blankEntry());
    });
    $('open-import')?.addEventListener('click', openImport);
    $('manage-parents')?.addEventListener('click', () => {
      parentManage = true; parentRole = 'sire'; parentDirty = false; parentListWasEmpty = parents().length === 0;
      if (parentListWasEmpty) parentForm(); else parentList();
      $('parent-dialog').showModal();
    });
    document.querySelectorAll('[data-entry]').forEach(button => button.onclick = () => {
      const entry = entries().find(e => e.id === button.dataset.entry);
      if (role === 'vendor' && currentEvent()?.entriesOpen && !entry.changeLocked && ['draft', 'changes_requested'].includes(entry.status)) editEntry(entry);
      else detailEntry(entry);
    });
    images($('content'));
    mobileEntries(list);
    if (role === 'vendor') loadProfileSummary(resume===true);
  }
  async function profileApi(body) {
    if (Store.live) return Store.profile(body);
    const params = new URLSearchParams({ code: previewCode, event: eventId });
    const response = await fetch('/api/platform/vendor-checkout' + (body ? '/settings' : '') + '?' + params, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, code: previewCode, event: eventId }) } : {});
    const payload = await response.json(); if (!response.ok) throw new Error(payload.error || '업체 정보를 불러오지 못했어요. 다시 시도해 주세요.');
    return payload.vendor;
  }
  async function loadProfileSummary(resume=false) {
    const event = eventId, sequence = ++profileSequence;
    try {
      const loaded = await profileApi(); if (event !== eventId || section !== 'entries' || sequence !== profileSequence) return;
      profile = loaded; profileEventId = event;
      updateProfileStatus();
      if(!draft)window.OngEntries?.updateProfile(profile,!profileReady(profile));
      let transferReady=!filingKey(loaded);
      if (filingKey(loaded)) {
        transferReady=await window.CreoVendorTransferProfile.ensure({key:filingKey(loaded),resume,
          following:!portal&&currentEvent()?.entriesOpen&&!profileReady(loaded)?window.OngProfile?.paymentCount(loaded):0,
          onInquiry:(data,expected)=>{if(profile===loaded&&event===eventId&&profile.directoryRevision===expected)Object.assign(profile,data)},
          request:body=>Store.transferProfile(body),
          active:()=>sequence===profileSequence&&event===eventId&&section==='entries'&&!draft&&!dirty&&!uploading});
        if (event !== eventId || section !== 'entries' || sequence !== profileSequence) return;
      }
      const open=!!currentEvent()?.entriesOpen,occupied=!!document.querySelector('dialog[open]');
      const auto=window.OngMobile?.active()?window.OngProfile?.autoPayment(profile,{
        ready:transferReady,open,portal,seen:!resume&&profilePromptSeen(),occupied,
        editing:!!(draft||dirty||profileDirty),busy:busy||uploading
      }):open&&!profilePromptSeen()&&!occupied&&!busy&&!uploading;
      if(auto&&!profileReady(profile))openProfilePopup();
    } catch {
      if (event !== eventId || section !== 'entries' || sequence !== profileSequence) return;
      // A failed refresh must not replace a known completed/incomplete state.
      if(!draft&&(resume||!profile||profileEventId!==eventId))window.OngMobile?.state()?.hintFailure?.();
      if (profileEventId !== eventId && $('vendor-info-summary')) { $('vendor-info-summary').hidden = false; $('vendor-info-summary').querySelector('.summary-action').textContent = '다시 확인 ›'; }
    }
  }
  function updateProfileStatus() {
    const ready = profileReady(profile);
    window.CreoVendorNavigation.updateStatus({profileRequired:!ready});
    if ($('vendor-info-summary')) $('vendor-info-summary').hidden = ready;
  }
  function profileCardEnabled(p) {
    return Array.isArray(p.paymentMethods) ? p.paymentMethods.includes('card') : p.cardEnabled === true;
  }
  function profileLogoMarkup(p) {
    return `<div class="section-head"><h2>업체 로고${p.logoUrl ? '' : '<span class="profile-attention-dot" aria-hidden="true"></span>'} <span class="optional">선택</span></h2><span class="muted">${p.logoUrl ? '' : '미등록'}</span></div>
      <div class="profile-logo-controls">${p.logoUrl ? `<div class="profile-logo-preview"><img src="${esc(p.logoUrl)}" alt="${esc(p.name)} 로고"><button type="button" class="profile-logo-remove" id="profile-logo-remove" aria-label="로고 삭제">×</button></div>` : ''}<label class="profile-logo-upload secondary">${p.logoUrl ? '로고 변경' : '로고 등록'}<input id="profile-logo-file" type="file" accept="image/jpeg,image/png,image/webp" aria-label="${p.logoUrl ? '로고 변경' : '로고 등록'}" aria-describedby="profile-logo-hint"></label></div>
      <p id="profile-logo-hint" class="muted">JPG·PNG·WebP · 5MB 이하</p>`;
  }
  function profileFormMarkup(p, popup = false) {
    return `<form id="profile-form" data-transfer-restricted="${window.CreoVendorTransferProfile?.restricted(p)===true}" novalidate>
        ${popup ? '' : `<section class="entry-section profile-logo-section"><div id="profile-logo-content">${profileLogoMarkup(p)}</div><p id="profile-logo-error" class="inline-error" role="alert" hidden></p><p id="profile-logo-status" class="muted" role="status"></p></section>`}
        ${window.CreoVendorContactForm.markup(p,{compact:popup})}
        <section class="entry-section">${popup ? '' : '<h2 class="profile-section-title">결제 설정</h2><div class="profile-payment-heading"><h3>계좌이체</h3><span class="muted">기본</span></div>'}
        <label class="field" for="profile-bank"><span>은행</span><input id="profile-bank" maxlength="60" value="${esc(p.bankName)}" placeholder="예: 농협" ${p.bankRegistered ? 'readonly' : ''} aria-describedby="profile-bank-error"><span class="field-error" id="profile-bank-error" hidden></span></label>
        <label class="field" for="profile-account"><span>계좌번호</span><input id="profile-account" inputmode="numeric" maxlength="40" value="${esc(p.bankAccount)}" placeholder="숫자만 입력" ${p.bankRegistered ? 'readonly' : ''} aria-describedby="profile-account-error"><span class="field-error" id="profile-account-error" hidden></span></label>
        <label class="field" for="profile-holder"><span>예금주</span><input id="profile-holder" maxlength="40" value="${esc(p.bankHolder)}" placeholder="예금주명" ${p.bankRegistered ? 'readonly' : ''} aria-describedby="profile-holder-error"><span class="field-error" id="profile-holder-error" hidden></span></label>
        ${p.bankRegistered ? '<p class="profile-account-note muted">계좌 변경은 운영자에게 요청해 주세요.</p>' : ''}
        ${popup ? '' : `<label class="profile-card-choice"><span><b>카드결제</b><small>카드결제도 받을 수 있어요</small></span><input id="profile-card" type="checkbox" switch ${profileCardEnabled(p) ? 'checked' : ''}></label>`}</section>
        ${popup||!window.OngMobile?window.OngInstagram?.field(p.instagramId)||'':''}
        <p id="profile-error" class="inline-error" role="alert" hidden></p>${popup ? '' : '<div class="form-actions"><button class="primary" type="submit" id="profile-save">저장</button></div>'}</form>`;
  }
  function bindProfileForm(popup = false) {
    if (!popup) bindProfileLogo();
    window.CreoVendorContactForm.bind($('profile-form').querySelector('.vendor-contact-settings'));
    window.OngInstagram?.bind($('profile-instagram'));
    if (Store.live && Store.transferProfile) {
      window.CreoVendorTransferProfile?.mount($('profile-form'),
        body => Store.transferProfile(body), $('profile-form').dataset.transferRestricted === 'true',filingKey(profile),(data,expected)=>{
          if(profile?.directoryRevision!==expected||profileEventId!==eventId||!$('profile-form')?.isConnected)return;
          Object.assign(profile,data);
          const other=$('profile-separate');
          if(other){other.checked=data.inquiryPhoneMode==='separate';other.dispatchEvent(new Event('change'));}
          if($('profile-inquiry'))$('profile-inquiry').value=data.inquiryPhone||'';
        });
    }
    $('profile-form').oninput = event => {
        if (event.target.id === 'profile-logo-file') return;
        profileDirty = true;
        if ($(event.target.id + '-error')) { event.target.removeAttribute('aria-invalid'); errorAt(event.target.id + '-error', ''); }
        errorAt('profile-error', '');
    };
    $('profile-form').onsubmit = async event => {
      event.preventDefault();
      const submitAfter = popup && profilePopupForSubmit;
      if (await saveProfile(!popup) && popup) {
        closeProfilePopupNow(); updateProfileStatus();
        if (!submitAfter && !draft) window.OngEntries?.updateProfile(profile,!profileReady(profile));
        if (submitAfter) await saveEntry(true);
      }
    };
  }
  function openProfilePopup(forSubmit = false) {
    if (busy || uploading || $('profile-dialog').open || $('profile-form')) return;
    profilePopupForSubmit = forSubmit; profileDirty = false; profileReturnFocus = document.activeElement;
    $('profile-dialog-content').innerHTML = profileFormMarkup(profile, true);
    $('profile-dialog-title').textContent = forSubmit ? '업체정보를 입력해 주세요' : '업체 정보 등록';
    $('profile-dialog-save').textContent = forSubmit ? '저장하고 미리보기' : '저장하고 시작';
    $('profile-dialog-save').disabled = false;
    bindProfileForm(true);
    if(window.OngMobile?.active())window.OngProfile?.firstPayment($('profile-form'),$('profile-dialog-title'),profile,payKey(profile),
      window.CreoVendorTransferProfile?.progress?.(filingKey(profile))?.continued);
    $('profile-dialog').showModal();
    prompted.add(payKey(profile));
    $('profile-dialog-title').setAttribute('tabindex', '-1'); $('profile-dialog-title').focus();
  }
  function closeProfilePopupNow() { profileDirty = false; profilePopupForSubmit = false; $('profile-dialog').close(); delete $('profile-dialog').dataset.payStep; $('profile-later').hidden=false; $('profile-dialog-content').replaceChildren(); }
  function closeProfilePopup() {
    if(busy)return;
    const form=$('profile-form');
    if(form?.pausePayment?.()){
      closeProfilePopupNow();
      if(!draft)window.OngEntries?.updateProfile(profile,!profileReady(profile));
    }else if(profileDirty)leave(closeProfilePopupNow,true);
    else closeProfilePopupNow();
  }
  async function renderProfile() {
    window.OngMobile?.putBack();
    section = 'profile'; draft = null; dirty = profileDirty = false; eventControls(); editorNavigation(false);
    $('content').innerHTML = '<div class="entry-title"><h1>업체 정보</h1></div><p class="muted" role="status">불러오는 중…</p>';
    // Do not mount editable controls for an old profile while its refresh can
    // still replace the fields underneath a user's keyboard.
    mobileEntries([],'me',false,true);
    const selectedEvent = eventId, sequence = ++profileSequence;
    try {
      const loaded = await profileApi(); if (section !== 'profile' || eventId !== selectedEvent || sequence !== profileSequence) return;
      profile = loaded; profileEventId = selectedEvent;
      updateProfileStatus();
      $('content').innerHTML = `<div class="entry-title"><h1>업체 정보</h1><p class="muted">${esc(profile.name)}</p></div>` + profileFormMarkup(profile);
      bindProfileForm();
      window.OngMobile?.putBack();mobileEntries([],'me');
      if (Store.live && location.hash === '#filing' && new URLSearchParams(location.search).has('token')) {
        history.replaceState(history.state, '', location.pathname + location.search);
        $('profile-form')?.querySelector('[data-transfer-preferences]')?.click();
      }
    } catch (e) {
      if (section !== 'profile' || eventId !== selectedEvent || sequence !== profileSequence) return;
      $('content').innerHTML = `<div class="entry-title"><h1>업체 정보</h1><p class="inline-error" role="alert">${esc(e.message)}</p><button type="button" class="secondary" id="profile-retry">다시 시도</button></div>`;
      $('profile-retry').onclick = renderProfile;
    }
  }
  async function saveProfile(refresh = true) {
    if (busy) return false;
    const data = { ...window.CreoVendorContactForm.read($('profile-form').querySelector('.vendor-contact-settings')), bankName: $('profile-bank').value.trim(), bankAccount: $('profile-account').value.trim(), bankHolder: $('profile-holder').value.trim(), cardEnabled: $('profile-card')?.checked ?? profileCardEnabled(profile) };
    let picture;
    try{
      Object.assign(data,window.OngInstagram?.read($('profile-instagram')));
      picture=window.OngProfile?.selectedLogo($('profile-form'));
    }catch(e){if(!$('profile-instagram')?.matches('[aria-invalid=true]'))errorAt('profile-error',e.message);return false}
    if (Store.live) data.directoryRevision = profile.directoryRevision;
    const checks = [['phone', /^0\d{8,10}$/.test(data.phone), '휴대폰 번호를 확인해 주세요.'], ['bank', !!data.bankName, '은행을 입력해 주세요.'], ['account', /^[0-9 -]{5,40}$/.test(data.bankAccount), '계좌번호를 확인해 주세요.'], ['holder', !!data.bankHolder, '예금주를 입력해 주세요.']];
    if($('profile-inquiry'))checks.push(['inquiry',!data.inquiryPhone||/^0\d{8,10}$/.test(data.inquiryPhone),'고객 문의 전화번호를 확인해 주세요.']);
    let first;
    for (const [id, valid, message] of checks) { $('profile-' + id).setAttribute('aria-invalid', String(!valid)); errorAt('profile-' + id + '-error', valid ? '' : message); if (!valid && !first) first = $('profile-' + id); }
    if (first) { const details=first.closest('details'); if(details)details.open=true; first.focus(); return false; }
    busy = true; ++profileSequence; const saveButton = $('profile-save') || $('profile-dialog-save'); saveButton.disabled = true; errorAt('profile-error', '');
    try {
      const selectedEvent=eventId,expected=profile.id;
      const saved=await profileApi(data);
      if(eventId!==selectedEvent||saved.id!==expected)throw Error('업체정보를 새로 열어 주세요.');
      window.OngGuide?.clearPause?.(payKey(profile));
      profile=saved;profileEventId=eventId;profileDirty=false;
      let notice='업체 정보를 저장했어요';
      if(picture){
        try{
          const logo=await window.OngProfile.attachLogo(picture,expected,saved,
            (data,directoryRevision)=>Store.logo({data,directoryRevision}));
          if(eventId===selectedEvent&&profile===saved)Object.assign(profile,logo);
        }catch{
          notice='업체 정보는 저장했어요. 로고는 업체정보에서 다시 선택해 주세요.';
        }
      }
      if(refresh)await renderProfile();
      toast(notice);return true;
    } catch (e) { errorAt('profile-error', e.message); return false; }
    finally { busy = false; saveButton.disabled = false; }
  }
  function bindProfileLogo() {
    $('profile-logo-file').onchange = event => {
      const file = event.target.files?.[0];
      if (file) saveProfileLogo(file);
    };
    if ($('profile-logo-remove')) $('profile-logo-remove').onclick = () => {
      if (!busy && confirm('업체 로고를 삭제할까요?')) saveProfileLogo(null);
    };
  }
  async function saveProfileLogo(file) {
    if (busy || uploading) return;
    const direct=$('profile-form').closest?.('[data-ong-part="index"]');
    const showLogoStatus=message=>{if(direct)toast(message)};
    errorAt('profile-logo-error', '');
    if (file && (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      errorAt('profile-logo-error', '5MB 이하의 JPG·PNG·WebP 사진을 선택해 주세요.');
      showLogoStatus('5MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.');
      $('profile-logo-file').value = ''; return;
    }
    busy = true; eventControls();
    $('profile-save').disabled = true; $('profile-logo-file').disabled = true;
    if ($('profile-logo-remove')) $('profile-logo-remove').disabled = true;
    $('profile-logo-status').textContent = file ? '로고 저장 중…' : '로고 삭제 중…';
    showLogoStatus($('profile-logo-status').textContent);
    try {
      const data = file ? await new Promise((resolve,reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(Error('사진을 읽지 못했어요. 다시 선택해 주세요.')); reader.readAsDataURL(file);
      }) : undefined;
      const body = {data, remove:!file, directoryRevision:profile.directoryRevision};
      const saved = await Store.logo(body);
      // Keep unsaved contact/payment inputs; logo saves only update these two fields.
      Object.assign(profile,{logoUrl:saved.logoUrl, directoryRevision:saved.directoryRevision});
      $('profile-logo-content').innerHTML = profileLogoMarkup(profile); bindProfileLogo();
      if(!direct)$('profile-logo-file').focus();
      $('profile-logo-status').textContent = file ? '로고를 저장했어요' : '로고를 삭제했어요';
      showLogoStatus($('profile-logo-status').textContent);
    } catch (e) {
      errorAt('profile-logo-error', e.message); $('profile-logo-status').textContent = '';
      showLogoStatus(e.message);
    } finally {
      busy = false; eventControls(); $('profile-save').disabled = false;
      $('profile-logo-file').disabled = false; $('profile-logo-file').value = '';
      if ($('profile-logo-remove')) $('profile-logo-remove').disabled = false;
    }
  }
  function radioGroup(name, label, choices, selected) {
    return `<fieldset><legend>${label}</legend><div class="segments">${choices.map(([value, text]) => `<label class="segment"><input type="radio" name="${name}" value="${value}" ${selected === value ? 'checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>`;
  }
  function editEntry(entry) {
    window.OngMobile?.putBack();
    const standard=state.entryRules?.morphStandard==='rtb-v1';
    document.body.classList.toggle('rtb-entries',standard);
    draft = structuredClone(entry); dirty = false;
    if (Store.live && ['submitted','approved'].includes(entry.status)) draft.reviewEdit = true;
    editorNavigation(true);
    const description=window.OngDescription.editor(entry,standard);
    $('content').innerHTML = `<div class="title-row"><button type="button" id="entry-back" class="icon-button" aria-label="출품 목록으로 돌아가기">←</button><h1>${draft.reviewEdit?'개체 수정':'개체 등록'}</h1>${canDeleteEntry(entry) ? '<button type="button" id="delete-entry" class="text-button danger entry-delete-trigger" aria-label="개체 삭제">삭제</button>' : ''}</div><p class="entry-caption" ${standard||entry.lot||entry.code?'':'hidden'}>${esc(entry.lot || entry.code || '')}</p>
      ${draft.reviewEdit && entry.approved?'<p class="muted">운영자 확인 후 반영돼요.</p>':''}
      ${entry.sourceUrl ? `<div class="source-link"><span>피들에서 가져온 개체</span><a href="${esc(entry.sourceUrl)}" target="_blank" rel="noopener noreferrer">원본 보기 ↗</a></div>` : ''}
      ${entry.reason ? `<div class="request-note"><b>수정 요청</b>${esc(entry.reason)}</div>` : ''}
      <form id="entry-form" class="od-compact" novalidate>
        <section class="od-body" id="entry-extras" aria-label="출품 개체">
          <div class="od-write">
            <div class="od-main-shot">
              <div id="entry-photos" class="entry-photo-row"></div>
              <input id="entry-photo-input" aria-label="출품 개체 사진" type="file" accept="image/jpeg,image/png,image/webp" hidden>
            </div>
            <label class="edit-field edit-note" for="entry-note">
              <span>비고 <small id="entry-note-count" aria-live="polite"></small></span>
              <textarea id="entry-note" name="note" rows="3" aria-describedby="note-limits entry-note-hint" placeholder="모프와 특징을 적어 주세요&#10;예) 릴리화이트&#10;헷 아잔틱 100%"></textarea>
            </label>
          </div>
          ${description.extra?'<button class="od-retained" id="kept-morph" type="button" aria-label="기존 모프 지우기">'+esc(description.extra)+' ×</button>':''}
          <small class="od-limit" id="note-limits">${standard?'한 줄 10자, 최대 3줄':'40자, 최대 3줄'}</small>
          <small id="entry-note-hint" class="entry-note-hint" role="status" hidden></small>
          <div id="photo-error" class="inline-error" role="alert" hidden></div>
          <div class="od-measure">
            <label class="edit-field"><span>성별</span><select name="sex" id="entry-sex">
              ${[['unknown','미구분'],['female','암컷'],['male','수컷']].map(([value,title])=>'<option value="'+value+'" '+(entry.sex===value?'selected':'')+'>'+title+'</option>').join('')}
            </select></label>
            <label class="edit-field" for="entry-weight"><span>체중 (g)</span><input id="entry-weight" name="weight" inputmode="decimal" maxlength="7" placeholder="예) 28" value="${esc(entry.weight)}"></label>
            <label class="edit-field" for="entry-hatch"><span>해칭일</span><input id="entry-hatch" name="hatchDate" type="date" value="${esc(entry.hatchDate)}" max="${new Date().toLocaleDateString('en-CA')}"></label>
          </div>
        </section>
        <details id="entry-family" class="od-family" ${draft.referenceCandidate?'open':''}>
          <summary>부모·동배 사진<span id="od-family-count">선택</span>${window.OngMobile?.ic('down',18)||'⌄'}</summary>
          <div class="od-roles" role="group" aria-label="부모와 동배, 해츨링"></div>
          <div id="entry-parents" class="parents"></div>
          <fieldset class="photo-access"><legend>송출</legend>
            <div>${['sire','dam'].map((role,i)=>`<label><input type="checkbox" role="switch" aria-label="${i?'모':'부'}개체 사진 송출" name="broadcastPhotos" value="${role}" ${entry.winnerOnlyPhotos?.includes(role)?'':'checked'}><span><span class="photo-role">${i?'모':'부'}개체 </span>송출</span></label>`).join('')}</div>
          </fieldset>
        </details>
        <details class="entry-preview" id="entry-live-preview"><summary>등록 내용 확인</summary><div id="entry-preview-body"></div></details>
        <p id="entry-error" class="inline-error" role="alert" tabindex="-1" hidden></p>
        <div class="form-actions"><button class="secondary" type="button" id="save-draft">${draft.reviewEdit?'수정 취소':'임시 저장'}</button><button class="primary" type="submit" id="submit-entry">${draft.reviewEdit?(entry.approved?'변경안 보내기':'수정 저장'):'출품하기'}</button></div>
      </form>`;
    $('entry-live-preview').hidden=!!Store.live;
    if (draft.auctionKind==='event') {
      $('content').querySelector('h1').textContent = draft.reviewEdit ? '패널개체 수정' : '패널개체 등록';
      $('content').querySelector('.entry-caption').insertAdjacentHTML('afterend','<p class="muted">낙찰 수수료와 개체등록비 1만 원 면제</p>');
    }
    const backToList = () => {renderList();$('content').focus();};
    $('entry-back').onclick = () => leave(backToList);
    $('delete-entry')?.addEventListener('click', () => openDelete(entry));
    $('open-import')?.addEventListener('click', () => leave(openImport));
    const savedEntry = entries().find(row => row.id === entry.id);
    const field=$('entry-note');
    field.value=description.raw;
    field.description=description;
    $('kept-morph')?.addEventListener('click',ev=>{
      ev.currentTarget.remove();field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();
    });
    field.entryNoteField=window.EntryNotePolicy.bind(field,{
      previous:savedEntry||entry.version>0?description.initial:undefined,...(standard?window.EntryNotePolicy.RTB_LIMITS:{}),
      counter:$('entry-note-count'),error:$('entry-note-hint'),onChange:result=>{
        $('entry-note-count').textContent=result.length+'/'+(standard?30:40);
        if(result.valid&&$('entry-error').textContent===window.EntryNotePolicy.MESSAGE)errorAt('entry-error','');
      }
    });
    $('entry-form').addEventListener('input', () => { dirty = true; keepDraft(); renderEntryPreview(); });
    if(standard){
      const caption=$('content').querySelector('.entry-caption');
      caption.textContent=entry.lot||entry.code||(Store.live&&window.OngEntries?'':currentEvent()?.name||'');
      caption.hidden=!caption.textContent;
      $('content').querySelector('h1').after(caption);
      $('entry-live-preview').hidden=true;
    }
    $('submit-entry').setAttribute('aria-haspopup','dialog');
    $('entry-form').onsubmit = event => { event.preventDefault(); saveEntry(true); };
    $('save-draft').onclick = () => draft.reviewEdit ? leave(backToList) : saveEntry(false);
    if($('entry-photo-input'))$('entry-photo-input').onchange = event => addEntryPhotos(event.target);
    renderEntryPhotos(); renderParents(); window.scrollTo(0, 0);
    mobileEntries([],'list',true);
  }
  function renderEntryPreview() {
    const host = $('entry-preview-body');
    if (!host || !draft || typeof Store.information !== 'function') return;
    // Preview the current inputs, including unsaved changes to a submitted entry.
    // Stored submission/approval snapshots must not override the editor values.
    const current = { ...readDraft(), vendorId: Store.VENDOR, submission: null, approved: null };
    if(Store.live)return;
    const markup = renderInformation(current);
    if (host.previewMarkup === markup) return;
    host.previewMarkup = markup; host.innerHTML = markup; images(host);
    host.querySelectorAll('[data-start]').forEach(button => button.onclick = () => openPhotos(current.photoIds, '개체 사진', Number(button.dataset.start)));
  }
  function readDraft() {
    if (!$('entry-form')) return draft;
    const form = new FormData($('entry-form'));
    for (const key of ['sex','weight','hatchDate']) draft[key] = String(form.get(key)||'');
    const note=$('entry-note'),value=note.description.values(note.value,!!$('kept-morph')||!note.description.extra);
    if(value.error)draft.note=note.value;
    else{
      draft.note=value.note;draft.morph=value.morph;
      if(value.morphSelection)draft.morphSelection=value.morphSelection;
      else delete draft.morphSelection;
    }
    draft.winnerOnlyPhotos=Array.from($('entry-form').querySelectorAll('[name="broadcastPhotos"]:not(:checked)'),input=>input.value);
    return draft;
  }
  async function saveEntry(submit, navigate = true) {
    if (busy || uploading) return false;
    if (draft?.reviewEdit && !submit) return false;
    const memo=$('entry-note'),message=memo.description.values(memo.value,!!$('kept-morph')||!memo.description.extra).error;
    if(message){errorAt('entry-error',message);memo.focus();return false;}
    readDraft();
    if(draft.referenceCandidate){
      $('entry-family').open=true;
      renderParents(false,'candidate');
      $('entry-parents').before($('entry-error'));
      errorAt('entry-error','참고 사진 구분을 선택해 주세요.');
      focusReferenceRole();
      return false;
    }
    if(state.entryRules?.morphStandard==='rtb-v1'){
      const overLimit=referenceSlots().find(slot=>{
        const name=referenceValue(slot).name.trim();
        return name.length>10 && name!==parents().find(p=>p.id===draft[slot+'Id'])?.name;
      });
      if(overLimit){
        $('entry-family').open=true;selectRole(overLimit);
        errorAt('reference-error','이름은 10자까지 입력해 주세요.');
        $('entry-parents').querySelector(`[data-role-name="${overLimit}"]`)?.focus();return false;
      }
      const pending=referenceSlots().find(slot=>referencePhotoIds(referenceValue(slot)).some(id=>state.media.find(m=>m.id===id)?.pending));
      if(submit&&pending){$('entry-family').open=true;selectRole(pending);errorAt('entry-error','참고사진 업로드를 다시 시도해 주세요.');$('entry-parents').querySelector(`[data-retry-role="${pending}"]`)?.focus();return false;}
    }
    const noteValidation = $('entry-note').entryNoteField.validate();
    if (!noteValidation.valid) { errorAt('entry-error', noteValidation.message); $('entry-note').focus(); return false; }
    if(submit&&state.entryRules?.morphStandard==='rtb-v1'){
      const message=window.CreoMorphTemplate?.submissionError(draft)||(!window.CreoMorphTemplate?'입력 화면을 다시 불러와 주세요.':'');
      if(message){errorAt('entry-error',message);$('entry-note').focus();return false;}
      if(draft.weight&&(!/^\d+(\.\d{1,2})?$/.test(draft.weight)||Number(draft.weight)<=0||Number(draft.weight)>1000)){errorAt('entry-error','체중은 0보다 크고 1,000g 이하로 입력해 주세요.');$('entry-weight').focus();return false;}
      if($('entry-hatch').validity&&!$('entry-hatch').validity.valid){errorAt('entry-error','해칭일을 다시 확인해 주세요.');$('entry-hatch').focus();return false;}
    }
    busy = true; eventControls(); $('save-draft').disabled = $('submit-entry').disabled = true; errorAt('entry-error', '');
    try {
      if (submit) {
        ++profileSequence; profile = await profileApi(); profileEventId = eventId;
        if (!profileReady(profile)) { busy = false; openProfilePopup(true); return false; }
        if (Store.live) {
          if(!window.CreoEntryReview){errorAt('entry-error','미리보기를 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.');return false;}
          if (!await window.CreoEntryReview.confirmEntries({entry:structuredClone(draft),channelId:eventId,date:currentEvent()?.date,roundLabel:window.OngMobile?.entryRound?.(currentEvent())?.label,vendor:state.vendor,standard:state.entryRules?.morphStandard==='rtb-v1',
            parents:parents(),photoUrl,submitLabel:draft.approved?'변경안 보내기':draft.reviewEdit?'수정 저장':'출품하기'}))return false;
        }
      }
      const editingReview = draft.reviewEdit === true, approved = !!draft.approved;
      const id = await send({ type: submit ? 'submit' : 'save', entry: draft, expectedVersion: draft.version, ...(editingReview?{reviewEdit:true}:{}) });
      await Store.recovery?.clear();
      dirty = false; draft = structuredClone(entries().find(e => e.id === id));
      if (navigate) {renderList();$('content').focus();} toast(editingReview?(approved?'변경안을 보냈어요. 운영자가 확인 후 반영해요':'접수 내용을 수정했어요'):submit ? '검토를 요청했어요' : '임시 저장했어요'); return true;
    } catch (e) {
      state = Store.getState?.() || state; keepDraft(); renderEntryPhotos();
      errorAt('entry-error', e.message);
      $('entry-error').focus();
      if (e.status === 409 && Store.live) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'text-button'; button.textContent = '최신 내용 다시 확인';
        button.onclick = async () => { if (!confirm('작성 중인 내용을 닫고 최신 저장 내용을 확인할까요?')) return; await Store.recovery.clear(); dirty = false; await start(); };
        $('entry-error').append(button);
      }
      return false;
    }
    finally { busy = false; eventControls(); if ($('save-draft')) $('save-draft').disabled = $('submit-entry').disabled = false; }
  }
  function renderEntryPhotos() {
    if(!$('entry-photos'))return;
    keepDraft();
    document.querySelectorAll('[data-photo-pending]').forEach(el => el.remove());
    const count=draft.photoIds.length,legacy=count>1;
    const tiles=legacy?draft.photoIds.map((id,index)=>`<div class="photo-tile">
      <button class="photo-open" type="button" data-photo-index="${index}" aria-label="개체 사진 ${index+1} 크게 보기"><img data-media-id="${esc(id)}" alt="개체 사진 ${index+1}"></button>
      <button type="button" class="entry-photo-clear" data-remove-photo="${esc(id)}" aria-label="개체 사진 ${index+1} 제외">×</button>
    </div>`).join(''):'';
    $('entry-photos').innerHTML=`<div class="entry-photo-slot">
      <button type="button" id="add-photo" class="entry-photo-trigger" aria-label="${count?'출품 개체 사진 보기':'출품 개체 사진 추가'}" ${uploading?'disabled':''}>
        ${count===1?`<img data-media-id="${esc(draft.photoIds[0])}" alt="">`:camera}<span>${count?'사진 보기':'사진 추가'}</span>
      </button>
      ${count===1?`<button type="button" class="entry-photo-clear" data-remove-photo="${esc(draft.photoIds[0])}" aria-label="출품 개체 사진 제외">×</button>`:''}
      </div><div class="entry-photo-fields">${tiles}
      ${legacy ? `<small id="photo-count" class="sr-only">기존 사진 ${count}장</small>` :
        `<button type="button" class="entry-photo-add" ${uploading?'disabled':''}>${uploading?'사진 준비 중…':count?'사진 교체':'사진 추가'}<small id="photo-count">${count} / 1</small></button>`}
      </div>`;
    $('add-photo').onclick=()=>count?openPhotos(draft.photoIds,'개체 사진',0):$('entry-photo-input').click();
    $('entry-photos').querySelector('.entry-photo-add')?.addEventListener('click',()=>$('entry-photo-input').click());
    document.querySelectorAll('[data-remove-photo]').forEach(button => button.onclick = () => { if (uploading) return; draft.photoIds = draft.photoIds.filter(id => id !== button.dataset.removePhoto); dirty = true; renderEntryPhotos(); });
    images($('entry-photos'));
    const pending = draft.photoIds.filter(id => state.media.find(m => m.id === id)?.pending);
    if (pending.length) {
      const message = document.createElement('p'); message.className = 'inline-error'; message.setAttribute('role', 'status'); message.textContent = '사진이 아직 전송되지 않았어요.';
      const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'secondary'; retry.textContent = '사진 다시 전송'; retry.disabled = uploading;
      retry.onclick = async () => {
        if (busy || uploading) return; uploading = true; retry.disabled = true; $('save-draft').disabled = $('submit-entry').disabled = true;
        try { for (const id of pending) await send({ type: 'retry-photo', id }); errorAt('photo-error', ''); }
        catch (error) { state = Store.getState?.() || state; errorAt('photo-error', error.message); }
        finally { uploading = false; $('save-draft').disabled = $('submit-entry').disabled = false; renderEntryPhotos(); }
      };
      message.append(retry); $('entry-photos').after(message);
      message.dataset.photoPending = 'true';
    }
    document.querySelectorAll('[data-photo-index]').forEach(button => button.onclick = () => openPhotos(draft.photoIds, '개체 사진', Number(button.dataset.photoIndex)));
    renderEntryPreview();
  }
  async function compress(file) {
    if (file.size > 12 * 1024 * 1024) throw new Error('12MB 이하 사진을 선택해 주세요.');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('JPG·PNG·WebP 사진을 선택해 주세요.');
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { throw new Error('사진을 읽지 못했어요. JPG·PNG·WebP 사진을 다시 선택해 주세요.'); }
    try {
      const make = async (limit, budget) => {
        const canvas = document.createElement('canvas'); let width = Math.min(limit, bitmap.width), blob;
        for (let pass = 0; pass < 6; pass++) {
          canvas.width = Math.max(1, Math.round(width)); canvas.height = Math.max(1, Math.round(bitmap.height * canvas.width / bitmap.width));
          if (canvas.height > limit) { canvas.width = Math.max(1, Math.round(canvas.width * limit / canvas.height)); canvas.height = limit; }
          canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', Math.max(.5, .84 - pass * .06)));
          if (blob && blob.size <= budget) return blob;
          width *= .8;
        }
        throw new Error('사진 용량을 줄이지 못했어요. 다른 사진을 선택해 주세요.');
      };
      return { id: uuid(), blob: await make(1600, 350000), thumb: await make(320, 40000) };
    } finally { bitmap.close(); }
  }
  function openImport() {
    if (busy || uploading || !currentEvent()?.entriesOpen) return;
    resetImportedNote();
    errorAt('import-error', ''); $('import-progress').textContent = ''; $('import-dialog').showModal();
  }
  function panelOnly() { return state?.entryRules?.panelOnly === true; }
  function resetImportedNote() {
    for (const review of [$('import-note-review'),$('import-sire-review'),$('import-dam-review')]) {
      if (review && review.dataset.source !== $('feedle-url').value.trim()) { review.remove(); $('import-submit').textContent = '가져오기'; errorAt('import-error', ''); }
    }
  }
  function reviewImportedNames(info,url) {
    resetImportedNote();
    let invalid;
    for (const slot of ['sire','dam']) {
      const parent=info?.[slot];
      if (!parent || !parent.name || parent.name.length<=10 || parents().some(p=>p.sourceId===parent.sourceId)) continue;
      const id='import-'+slot;
      if (!$(id)) {
        const label=document.createElement('label');
        label.id=id+'-review';label.className='field';label.dataset.source=url;
        label.innerHTML='<span>'+(slot==='sire'?'부':'모')+' 이름 · 최대 10자</span><input id="'+id+'" maxlength="10" autocomplete="off">';
        $('import-form').append(label);$(id).value=parent.name;
        $('import-submit').textContent='수정하고 가져오기';
      }
      const input=$(id),name=input.value.trim();
      if (!name || name.length>10) invalid||=input;
      else parent.name=name;
    }
    if (invalid) {errorAt('import-error','가져온 부모 이름을 10자 이내로 수정해 주세요.');invalid.focus();return false;}
    return true;
  }
  function importedNote(note, url) {
    const rtb = state.entryRules?.morphStandard === 'rtb-v1';
    const limits = rtb ? window.EntryNotePolicy.RTB_LIMITS : {};
    let review = $('import-note-review');
    if (review && review.dataset.source !== url) { review.remove(); review = null; $('import-submit').textContent = '가져오기'; }
    if (!review) {
      const result = window.EntryNotePolicy.inspect(note, limits);
      if (result.valid) return rtb ? result.text : note ?? '';
      const hint = rtb ? '한 줄 10자, 최대 3줄' : '40자, 최대 3줄';
      $('import-form').insertAdjacentHTML('beforeend', `<div id="import-note-review"><label class="field" for="import-note"><span>가져온 비고 <span class="optional">${hint}</span></span><textarea id="import-note" rows="3" aria-describedby="import-note-count import-note-hint"></textarea><small id="import-note-count" class="entry-note-counter" aria-live="polite"></small><small id="import-note-hint" class="entry-note-hint" role="status" hidden></small></label><p class="muted">사진·혈통 정보는 그대로 가져옵니다.</p></div>`);
      review = $('import-note-review'); review.dataset.source = url;
      $('import-note').value = String(note ?? '');
      $('import-note').entryNoteField = window.EntryNotePolicy.bind($('import-note'), { ...limits, counter: $('import-note-count'), error: $('import-note-hint'), onChange: result => { if (result.valid && $('import-error').textContent === window.EntryNotePolicy.MESSAGE) errorAt('import-error', ''); } });
      $('import-submit').textContent = '수정하고 가져오기';
    }
    const input = $('import-note'), validation = input.entryNoteField.validate();
    if (!validation.valid) { errorAt('import-error', ''); input.focus(); return null; }
    return validation.text;
  }
  async function importFeedle(event) {
    event.preventDefault(); if (busy || uploading) return;
    busy = true; $('import-submit').disabled = $('import-close').disabled = true; errorAt('import-error', '');
    $('import-progress').textContent = '개체 정보를 불러오고 있어요…';
    try {
      const url = $('feedle-url').value.trim(), pending = await Store.pendingImport?.(url);
      if (url !== $('feedle-url').value.trim()) return;
      if (pending) {
        const note = importedNote(pending.entry?.note, url); if (note === null) return;
        if (!reviewImportedNames(pending.parents,url)) return;
        const id = await send({ ...pending, entry: { ...pending.entry, ...(panelOnly()?{auctionKind:'event'}:{}), note, photoIds:(pending.entry.photoIds||[]).slice(0,1) } });
        dirty = false; $('import-dialog').close(); editEntry(entries().find(e => e.id === id)); toast('피들 정보를 가져왔어요'); return;
      }
      let info;
      if (Store.live) info = await Store.metadata($('feedle-url').value.trim());
      else { const response = await fetch('/api/preview/feedle?url=' + encodeURIComponent($('feedle-url').value.trim())); info = await response.json(); if (!response.ok) throw new Error(info.error || '피들 링크를 다시 확인해 주세요.'); }
      state = await Store.read();
      if (url !== $('feedle-url').value.trim()) return;
      const existing = entries().find(e => e.sourceId === info.sourceId);
      if (existing) {
        $('import-dialog').close();
        if (['draft', 'changes_requested'].includes(existing.status)) editEntry(existing); else detailEntry(existing);
        toast('이 경매에 이미 가져온 개체예요'); return;
      }
      if (info.species !== '크레스티드 게코') throw new Error('크레스티드 게코 링크를 선택해 주세요.');
      const note = importedNote(info.note, url); if (note === null) return;
      if (!reviewImportedNames(info,url)) return;
      info = { ...info, note };
      const media = [], mappedParents = {}, photoIds = [], warnings = [];
      const loadPhoto = async url => {
        $('import-progress').textContent = `사진 ${media.length + 1}장째를 준비하고 있어요…`;
        try {
          let blob;
          if (Store.live) blob = await Store.image(url);
          else { const response = await fetch('/api/preview/feedle-image?url=' + encodeURIComponent(url)); if (!response.ok) throw new Error('사진을 불러오지 못했어요.'); blob = await response.blob(); }
          const optimized = await compress(new File([blob], 'feedle-photo', { type: blob.type }));
          media.push(optimized); return optimized.id;
        } catch { warnings.push('일부 사진을 가져오지 못했어요. 원본을 확인하고 사진을 추가해 주세요.'); return ''; }
      };
      for (const url of info.photoUrls) { const id = await loadPhoto(url); if (id) {photoIds.push(id);break;} }
      for (const slot of ['sire', 'dam']) {
        const p = info[slot]; if (!p) continue;
        const existingParent = parents().find(x => x.sourceId === p.sourceId);
        mappedParents[slot] = existingParent || { ...p, id: uuid(), name: p.name || (slot === 'sire' ? '피들 부 개체' : '피들 모 개체'), photoId: p.imageUrl ? await loadPhoto(p.imageUrl) : '', version: 0 };
      }
      const id = await send({ type: 'import', entry: { ...blankEntry(), ...info, ...(panelOnly()?{auctionKind:'event'}:{}), photoIds }, parents: mappedParents, media });
      dirty = false; $('import-dialog').close(); editEntry(entries().find(e => e.id === id));
      if (warnings.length) errorAt('photo-error', warnings[0]);
      toast('피들 정보를 가져왔어요');
    } catch (e) { errorAt('import-error', e.message); }
    finally { busy = false; $('import-submit').disabled = $('import-close').disabled = false; $('import-progress').textContent = ''; }
  }
  async function addEntryPhotos(input) {
    if (busy || uploading) return;
    const files = Array.from(input.files || []);
    input.value = ''; errorAt('photo-error', '');
    if (!files.length) return;
    if (files.length > 1 || draft.photoIds.length > 1) return errorAt('photo-error','출품 개체 사진은 1장만 등록할 수 있어요.');
    uploading = true; $('save-draft').disabled = $('submit-entry').disabled = true; renderEntryPhotos();
    try {
      const media=await compress(files[0]);
      draft.photoIds=[await send({type:'media',media})];dirty=true;
    } catch (e) { errorAt('photo-error', e.message); }
    finally { uploading = false; $('save-draft').disabled = $('submit-entry').disabled = false; renderEntryPhotos(); }
  }
  function linkDraftParent(slot,id) {
    draft[slot+'Id']=id;
    delete draft.referencePending?.[slot];
    delete draft.referenceDetails?.[slot];
    dirty=true;
    renderParents();
  }
  function selectRole(slot){
    const host=$('entry-parents'),menu=$('entry-family').querySelector('.od-roles');
    host.dataset.active=slot;
    for(const target of host.querySelectorAll('[data-parent-slot]'))target.hidden=target.dataset.parentSlot!==slot;
    for(const button of menu.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.familyRole===slot));
    const sharing=$('entry-family').querySelector('.photo-access');
    sharing.hidden=!['sire','dam'].includes(slot);
    for(const input of sharing.querySelectorAll('input'))input.closest('label').hidden=input.value!==slot;
  }
  function renderParents(capture=true, expanded=draft.referenceCandidate?'candidate':'') {
    if(capture)keepDraft();
    const slots=['sire','dam','sibling','hatchling'], standard=state.entryRules?.morphStandard==='rtb-v1';
    if(standard&&draft.referencePending){
      draft.referenceDetails||={};
      for(const slot of Object.keys(draft.referencePending))draft.referenceDetails[slot]=referenceValue(slot);
      delete draft.referencePending;
    }
    // Keep an unclassified photo from an older local draft until its owner assigns a role.
    const rows=draft.referenceCandidate?['candidate',...slots]:slots;
    const host=$('entry-parents');
    host.innerHTML=rows.map(slot=>{
      const value=referenceValue(slot),linked=draft[slot+'Id'];
      const label=({sire:'부개체',dam:'모개체',candidate:'미분류'})[slot]||slotLabel[slot];
      const ids=referencePhotoIds(value), sire=slot==='sire', open=slot===expanded;
      const pending=ids.some(id=>state.media.find(m=>m.id===id)?.pending);
      const action=sire?(ids.length===2?'보기':'추가'):ids.length?'교체':'추가';
      const manage=!standard&&linked;
      return `<div class="entry-photo-row" data-parent-slot="${slot}">
        <div class="entry-photo-slot">
          <button type="button" class="entry-photo-trigger" data-upload-role="${slot}" aria-label="${label} 사진 ${action}${sire?' '+ids.length+' / 2':''}">
            ${!sire&&value.photoId?`<img data-media-id="${esc(value.photoId)}" alt="">`:camera}<span>${label}</span>
            ${sire?`<small class="entry-photo-count">${ids.length} / 2</small>`:''}
          </button>
          ${!sire&&value.photoId?`<button type="button" data-clear-role="${slot}" class="entry-photo-clear" aria-label="${label} 사진 제외">×</button>`:''}
        </div>
        <div class="entry-photo-identity">
          <div class="entry-photo-fields">
            <input type="text" aria-label="${label} 이름" maxlength="10" autocomplete="off" placeholder="${label} 이름" value="${esc(value.name)}" data-role-name="${slot}">
            ${standard?`<button type="button" class="text-button" data-role-info="${slot}" aria-label="${label} 상세 정보" aria-expanded="${open}">${open?'접기':'정보'}</button>`:
              manage?`<button type="button" class="text-button" data-role-manage="${slot}" aria-label="${label} 관리" aria-controls="manage-${slot}" aria-expanded="false">관리</button>`:
              `<button type="button" class="text-button" data-pick-parent="${slot}" aria-label="${label} 목록에서 선택">목록</button>`}
          </div>
          ${value.morph&&!open?`<small>${esc(value.morph)}</small>`:''}
          ${sire&&ids.length?sireThumbnails(ids):''}
        </div>
        ${pending?`<div class="entry-photo-tools"><button type="button" class="text-button" data-retry-role="${slot}">업로드 재시도</button></div>`:''}
        ${manage?`<div class="entry-photo-tools" id="manage-${slot}" hidden>
          <button type="button" class="text-button" data-pick-parent="${slot}">변경</button>
          <button type="button" class="text-button" data-edit-parent="${slot}">수정</button>
          <button type="button" class="text-button" data-unlink-parent="${slot}">해제</button>
        </div>`:''}
        ${open?referenceSettings(slot,slots):''}
      </div>`;
    }).join('')+'<input type="file" hidden id="lineage-file" accept="image/jpeg,image/png,image/webp"><p id="reference-error" class="inline-error" role="alert" hidden></p>';
    const container=$('entry-family'),menu=container.querySelector('.od-roles');
    const filled=rows.filter(slot=>{const v=referenceValue(slot);return v.name||v.morph||referencePhotoIds(v).length;});
    $('od-family-count').textContent=filled.length?filled.length+'건':'선택';
    menu.innerHTML=rows.map(slot=>{
      const label=({sire:'부개체',dam:'모개체',candidate:'미분류'})[slot]||slotLabel[slot];
      return '<button type="button" data-family-role="'+slot+'">'+esc(label)+'<span aria-label="등록됨"'+(filled.includes(slot)?'':' hidden')+'> ✓</span>'+'</button>';
    }).join('');
    menu.querySelectorAll('button').forEach(b=>b.onclick=()=>selectRole(b.dataset.familyRole));
    selectRole(expanded||rows.find(slot=>slot===host.dataset.active)||filled[0]||rows[0]);
    if(filled.length&&!container.dataset.initialized)container.open=true;
    container.dataset.initialized='true';
    const patch=(slot,changes)=>{
      const value={...referenceValue(slot),...changes};
      if(slot==='candidate')draft.referenceCandidate=value;
      else {draft.referenceDetails||={};draft.referenceDetails[slot]=value;}
      const populated=rows.filter(key=>{const v=referenceValue(key);return v.name?.trim()||v.morph||referencePhotoIds(v).length});
      $('od-family-count').textContent=populated.length?populated.length+'건':'선택';
      const mark=menu.querySelector('[data-family-role="'+slot+'"] span');
      if(mark)mark.hidden=!populated.includes(slot);
      dirty=true;
    };
    const activeDraft=draft;
    host.querySelectorAll('[data-role-name]').forEach(input=>{
      const role=input.dataset.roleName;
      input.oninput=()=>patch(role,{name:input.value});
      if(role!=='sire'&&role!=='dam')return;
      window.CreoParentPicker?.bindName?.({
        input,role,source:()=>({ownerId:Store.VENDOR||state.ownerId,parents:parents(),media:state.media}),
        isCurrent:()=>draft===activeDraft&&!busy&&!uploading&&host.dataset.active===role,
        onPick:p=>{
          linkDraftParent(role,p.id);
          host.querySelector('[data-upload-role="'+role+'"]')?.focus({preventScroll:true});
        }
      });
    });
    host.querySelectorAll('[data-upload-role],[data-sire-index]').forEach(button=>button.onclick=()=>{
      if(uploading||busy)return;
      const slot=button.dataset.uploadRole||'sire',ids=referencePhotoIds(referenceValue(slot));
      if(slot==='sire'&&ids.length===2&&!button.hasAttribute('data-sire-index'))return openPhotos(ids,'부개체 사진',0);
      const activeDraft=draft;
      const onUpload=()=>{
        if(draft!==activeDraft||uploading||busy)return;
        const file=$('lineage-file');
        draft.referenceActive=slot;
        file.dataset.index=button.dataset.sireIndex??(slot==='sire'?String(ids.length):'0');
        file.multiple=slot==='sire'&&!ids.length;
        file.click();
      };
      if(!ids.length&&(slot==='sire'||slot==='dam')&&window.CreoParentPicker?.open({
        role:slot,parents:parents(),media:state.media,trigger:button,onUpload,
        onPick:parent=>{
          if(draft!==activeDraft||uploading||busy||!parents().some(p=>p.id===parent.id))return;
          linkDraftParent(slot,parent.id);
          host.querySelector(`[data-upload-role="${slot}"]`)?.focus({preventScroll:true});
        }
      }))return;
      onUpload();
    });
    $('lineage-file').onchange=event=>{
      const field=event.target,files=Array.from(field.files||[]);
      field.value='';uploadReferencePhotos(files,Number(field.dataset.index));
    };
    host.querySelectorAll('[data-clear-role]').forEach(button=>button.onclick=()=>{
      if(busy||uploading)return;
      const slot=button.dataset.clearRole;
      const kept=referencePhotoIds(referenceValue(slot)).filter((_,i)=>i!==Number(button.dataset.index||0));
      patch(slot,photoFields(kept,slot==='sire'));renderParents(true,expanded);
      host.querySelector(`[data-upload-role="${slot}"]`).focus();
    });
    host.querySelectorAll('[data-retry-role]').forEach(button=>button.onclick=()=>{draft.referenceActive=button.dataset.retryRole;retryReferencePhoto();});
    host.querySelectorAll('[data-role-manage]').forEach(button=>button.onclick=()=>{
      const tools=$('manage-'+button.dataset.roleManage);
      tools.hidden=!tools.hidden;
      button.setAttribute('aria-expanded',String(!tools.hidden));
    });
    host.querySelectorAll('[data-role-info]').forEach(button=>button.onclick=()=>{
      if(busy||uploading)return;
      const role=button.dataset.roleInfo;
      renderParents(true,expanded===role?'':role);
      host.querySelector(`[data-role-info="${role}"]`).focus();
    });
    if(expanded)bindReferenceSettings(expanded,slots,patch);
    host.querySelectorAll('[data-pick-parent]').forEach(button=>button.onclick=()=>openParent(button.dataset.pickParent));
    host.querySelectorAll('[data-edit-parent]').forEach(button=>button.onclick=()=>openParent(button.dataset.editParent,true));
    host.querySelectorAll('[data-unlink-parent]').forEach(button=>button.onclick=()=>{
      if(busy||uploading)return;
      draft[button.dataset.unlinkParent+'Id']='';
      if(draft.referenceDetails)delete draft.referenceDetails[button.dataset.unlinkParent];
      dirty=true;renderParents();
    });
    images(host);renderEntryPreview();
  }
  function referenceValue(slot){
    if(slot==='candidate')return draft.referenceCandidate;
    const p=draft.referencePending?.[slot]?.parent||parents().find(p=>p.id===draft[slot+'Id'])||{},v=draft.referenceDetails?.[slot]||p;
    return {name:v.name||'',morph:v.morph??v.description??p.morph??'',photoId:v.photoId??p.photoId??'',
      ...(slot==='sire'?{photoId2:v.photoId2??p.photoId2??''}:{})};
  }
  function referencePhotoIds(value){return [value?.photoId,value?.photoId2].filter(Boolean);}
  function photoFields(ids,sire){return {photoId:ids[0]||'',...(sire?{photoId2:ids[1]||''}:{})};}
  function sireThumbnails(ids){
    return `<div class="entry-photo-thumbs">${ids.map((id,i)=>`<div class="entry-photo-thumb">
      <button type="button" class="entry-photo-replace" data-sire-index="${i}" aria-label="부개체 사진 ${i+1} 교체"><img data-media-id="${esc(id)}" alt=""></button>
      <button type="button" class="entry-photo-clear" data-clear-role="sire" data-index="${i}" aria-label="부개체 사진 ${i+1} 제외">×</button>
    </div>`).join('')}${ids.length<2?`<button type="button" class="entry-photo-thumb-add" data-sire-index="${ids.length}" aria-label="부개체 사진 추가">＋</button>`:''}</div>`;
  }
  function referenceSlots(){return ['sire','dam','sibling','hatchling'].filter(slot=>{const p=referenceValue(slot);return p.photoId||p.photoId2||p.name||p.morph;});}
  function focusReferenceRole(){
    const root=$('entry-parents');
    const target=root?.querySelector('[data-pick-role]:checked') || root?.querySelector('[data-pick-role]:enabled');
    target?.focus({preventScroll:true});
    if(target){
      const bounds=target.getBoundingClientRect();
      if(bounds.top<($('entry-air-title')?.closest('.entry-air-copy')?.getBoundingClientRect().bottom||0)+32||bounds.bottom>innerHeight-94){
        target.closest('fieldset').scrollIntoView({block:'center'});
      }
    }
  }
  function referenceSettings(active, slots) {
    const value=referenceValue(active), filled=referenceSlots();
    return `<div id="reference-editor-panel">
      <fieldset id="reference-role" class="reference-role-picker" ${busy||uploading?'disabled':''}>
        <legend>사진 구분</legend>
        ${slots.map(slot=>`<label class="reference-role-option">
          <input type="radio" name="referenceRole" data-pick-role="${slot}" value="${slot}"
            ${active===slot?'checked':filled.includes(slot)||value.photoId2?'disabled':''}>
          <span>${slotLabel[slot]}</span></label>`).join('')}
      </fieldset>
      <label class="reference-text-field" for="reference-morph"><span>정보 · 최대 60자</span>
        <input id="reference-morph" maxlength="60" autocomplete="off" value="${esc(value.morph)}" placeholder="예) 6개월 때 모습">
      </label>
      <div class="reference-tools"><button type="button" class="text-button" id="reference-remove">정보 삭제</button></div>
    </div>`;
  }
  function bindReferenceSettings(active, slots, patch) {
    $('reference-morph').oninput=event=>patch(active,{morph:event.target.value});
    const remove=()=>{
      if(active==='candidate')delete draft.referenceCandidate;
      else {
        draft[active+'Id']='';
        patch(active,{name:'',morph:'',...photoFields([],active==='sire')});
      }
      dirty=true;
      if($('entry-error').textContent==='참고 사진 구분을 선택해 주세요.')errorAt('entry-error','');
    };
    $('reference-role').onchange=event=>{
      const slot=event.target.dataset.pickRole;
      if(!slots.includes(slot)||slot===active||busy||uploading)return;
      if(referenceValue(active).photoId2){renderParents(false,active);errorAt('reference-error','다른 구분은 사진 1장만 등록할 수 있어요.');return;}
      if(referenceSlots().includes(slot)){renderParents(false,active);errorAt('reference-error','이미 등록한 구분이에요.');return;}
      const value=referenceValue(active);
      remove();patch(slot,value);
      renderParents(true,slot);focusReferenceRole();
    };
    $('reference-remove').onclick=()=>{
      if(busy||uploading)return;
      remove();renderParents();
      ($('entry-parents').querySelector(`[data-role-name="${active}"]`)||$('add-photo')).focus();
    };
  }
  async function uploadReferencePhotos(files,index) {
    if(busy||uploading||!files.length)return;
    readDraft();
    const active=draft.referenceActive,sire=active==='sire';
    const ids=referencePhotoIds(referenceValue(active));
    if(files.length>(sire&&!ids.length?2:1)||!Number.isInteger(index)||index<0||index>ids.length||index+files.length>(sire?2:1)){
      return errorAt('reference-error',sire?'부개체 사진은 최대 2장이에요.':'사진은 1장만 등록할 수 있어요.');
    }
    uploading=true;eventControls();if($('reference-role'))$('reference-role').disabled=true;
    $('save-draft').disabled=$('submit-entry').disabled=true;
    let failure='';
    try{
      for(const file of files){
        const photoId=await send({type:'media',media:await compress(file)});
        ids[index++]=photoId;
        const next={...referenceValue(active),...photoFields(ids,sire)};
        if(active==='candidate')draft.referenceCandidate=next;
        else {draft.referenceDetails||={};draft.referenceDetails[active]=next;}
        dirty=true;
        if(state.media.find(m=>m.id===photoId)?.pending)failure='사진 업로드를 다시 시도해 주세요.';
      }
    }catch(error){failure=error.message;}
    finally{
      uploading=false;eventControls();$('save-draft').disabled=$('submit-entry').disabled=false;
      renderParents(false);keepDraft();if(failure)errorAt('reference-error',failure);
    }
  }
  async function retryReferencePhoto(){
    if(busy||uploading)return;readDraft();
    const pending=referencePhotoIds(referenceValue(draft.referenceActive)).filter(id=>state.media.find(m=>m.id===id)?.pending);
    if(!pending.length)return;
    uploading=true;eventControls();$('save-draft').disabled=$('submit-entry').disabled=true;let failure='';
    try{for(const id of pending)await send({type:'retry-photo',id});}catch(error){failure=error.message;}
    finally{uploading=false;eventControls();$('save-draft').disabled=$('submit-entry').disabled=false;renderParents();if(failure)errorAt('reference-error',failure);}
  }

  function openParent(slot, edit = false) {
    if (busy || uploading) return;
    readDraft(); parentRole = slot; parentDirty = false; parentManage = false;
    parentListWasEmpty = ownParents().length === 0;
    errorAt('parent-error', '');
    if (edit) parentForm(parents().find(p => p.id === draft[slot + 'Id']));
    else if (parentListWasEmpty) parentForm(); else parentList();
    $('parent-dialog').showModal();
  }
  function parentList() {
    parentDraft = null; parentDirty = false;
    $('parent-title').textContent = parentManage ? '부모·혈통 관리' : `${slotLabel[parentRole] || '부모'} 선택`;
    $('parent-back').hidden = true; errorAt('parent-error', '');
    $('parent-content').innerHTML = '<label class="field" for="parent-search"><span class="muted">등록한 개체·혈통</span><input class="search-input" id="parent-search" type="search" placeholder="이름·관리번호·정보 검색" autocomplete="off"></label><div id="parent-results" class="parent-results"></div>';
    $('parent-actions').innerHTML = `<button type="button" class="secondary full" id="new-parent">＋ 새 ${parentManage ? '혈통 개체' : (slotLabel[parentRole] || '부모')} 등록</button>`;
    $('new-parent').onclick = () => parentForm();
    $('parent-search').oninput = filterParents; filterParents();
  }
  function filterParents() {
    const query = $('parent-search').value.trim().toLowerCase();
    const list = ownParents().filter(p => `${p.name} ${p.code} ${p.morph}`.toLowerCase().includes(query));
    $('parent-results').innerHTML = list.map(p => `<button type="button" class="parent-result" data-select-parent="${esc(p.id)}" ${parentManage ? '' : `aria-pressed="${draft[parentRole + 'Id'] === p.id}"`}>${avatar(p.photoId, p.sex === 'male' ? '부' : p.sex === 'female' ? '모' : '개')}<span class="row-info"><strong>${esc(p.name || p.code)}</strong><small>${[(parentManage || parentRole === 'sibling' || parentRole === 'hatchling') ? sexName[p.sex] : '', p.code, p.morph].filter(Boolean).map(esc).join(' · ')}</small></span><span class="chevron" aria-hidden="true">${!parentManage && draft[parentRole + 'Id'] === p.id ? '✓' : '›'}</span></button>`).join('') || `<p class="empty-search">${query ? '검색한 개체가 없어요' : '등록한 개체가 없어요'}</p>`;
    $('parent-results').querySelectorAll('[data-select-parent]').forEach(button => button.onclick = () => {
      if (parentManage) { const p = parents().find(p => p.id === button.dataset.selectParent); parentRole = p.sex === 'male' ? 'sire' : p.sex === 'female' ? 'dam' : 'hatchling'; parentForm(p); }
      else { linkDraftParent(parentRole,button.dataset.selectParent); $('parent-dialog').close(); }
    });
    images($('parent-results'));
  }
  function parentForm(existing) {
    const flexibleSex = parentManage || parentRole === 'sibling' || parentRole === 'hatchling';
    const selectedSex = existing ? existing.sex : parentRole === 'sire' ? 'male' : parentRole === 'dam' ? 'female' : 'unknown';
    parentDraft = existing ? structuredClone(existing) : { id: uuid(), name: '', code: '', morph: '', photoId: '', sex: selectedSex, version: 0 };
    parentDirty = false; errorAt('parent-error', '');
    $('parent-title').textContent = `${existing ? `${slotLabel[parentRole] || '부모'} 정보 수정` : `새 ${parentManage ? '혈통 개체' : (slotLabel[parentRole] || '부모')} 등록`}${flexibleSex && !existing ? '' : ' · ' + sexName[selectedSex]}`;
    $('parent-back').hidden = parentListWasEmpty;
    $('parent-content').innerHTML = `<form id="parent-form" novalidate>
      <div id="parent-photo-editor" class="parent-photo-editor"></div><input id="parent-photo-input" type="file" accept="image/jpeg,image/png,image/webp" hidden>
      ${flexibleSex && !existing ? radioGroup('parentSex', '성별', [['unknown', '미구분'], ['male', '수컷'], ['female', '암컷']], selectedSex) : ''}
      <label class="field" for="parent-name"><span>이름 · 최대 10자</span><input id="parent-name" maxlength="10" placeholder="예) 코튼" value="${esc(parentDraft.name)}" autocomplete="off" aria-describedby="parent-identity-error"></label>
      <label class="field" for="parent-code"><span>관리번호 <span class="optional">선택</span></span><input id="parent-code" maxlength="30" placeholder="예: M-01" value="${esc(parentDraft.code)}" autocomplete="off" aria-describedby="parent-identity-error"><span class="field-error" id="parent-identity-error" hidden></span></label>
      <label class="field" for="parent-morph"><span>정보 <span class="optional">선택 · 최대 60자</span></span><input id="parent-morph" maxlength="60" placeholder="예) 6개월 때 모습" value="${esc(parentDraft.morph)}" autocomplete="off"></label>
      ${existing ? '<p class="muted">연결된 모든 개체에 함께 반영돼요.</p>' : ''}</form>`;
    $('parent-actions').innerHTML = `<button type="submit" form="parent-form" class="primary full" id="save-parent">${existing ? '저장' : parentManage ? '부모 등록' : '등록하고 선택'}</button>`;
    $('parent-form').oninput = event => {
      parentDirty=true;
      if(event.target.name==='parentSex'){parentDraft.sex=event.target.value;renderParentPhoto();}
      else keepDraft();
    };
    $('parent-form').onsubmit = async event => { event.preventDefault(); await saveParent(); };
    $('parent-photo-input').onchange = async event => {
      const field=event.target,files=Array.from(field.files||[]);
      field.value='';
      if(!files.length||uploading||busy)return;
      const ids=referencePhotoIds(parentDraft),limit=parentPhotoLimit();
      let index=Number(field.dataset.index);
      if(!Number.isInteger(index)||index<0||index>ids.length||index+files.length>limit||files.length>1&&ids.length){
        return errorAt('parent-error',`사진은 최대 ${limit}장이에요.`);
      }
      uploading=true;$('save-parent').disabled=true;errorAt('parent-error','');
      try{
        for(const file of files){
          ids[index++]=await send({type:'media',media:await compress(file)});
          Object.assign(parentDraft,photoFields(ids,limit===2));parentDirty=true;
        }
      }catch(e){errorAt('parent-error',e.message);}
      finally{uploading=false;$('save-parent').disabled=false;renderParentPhoto();}
    };
    renderParentPhoto(); $('parent-content').scrollTop = 0;
  }
  function parentPhotoLimit(){
    return parentDraft.sex==='male'&&(parentManage||parentRole==='sire')?2:1;
  }
  function renderParentPhoto() {
    keepDraft();
    const host=$('parent-photo-editor'),field=$('parent-photo-input');
    const ids=referencePhotoIds(parentDraft),limit=parentPhotoLimit();
    const choose=index=>{
      if(uploading||busy)return;
      field.dataset.index=String(index);field.multiple=limit===2&&!ids.length;field.click();
    };
    host.innerHTML=`<div class="entry-photo-thumbs">${ids.map((id,i)=>`<div class="entry-photo-thumb">
      <button type="button" class="entry-photo-replace" data-parent-index="${i}" aria-label="사진 ${i+1} 교체"><img data-media-id="${esc(id)}" alt=""></button>
      <button type="button" class="entry-photo-clear" data-parent-clear="${i}" aria-label="사진 ${i+1} 제외">×</button>
    </div>`).join('')}
    ${ids.length<limit?`<button type="button" class="entry-photo-thumb-add" id="change-parent-photo" aria-label="사진 추가">${camera}</button>`:''}
    <span class="muted">${ids.length} / ${limit}</span>
    ${ids.length?`<button type="button" class="text-button" data-photo="${esc(JSON.stringify(ids))}" data-photo-title="부모 사진">크게 보기</button>`:''}</div>`;
    $('change-parent-photo')?.addEventListener('click',()=>choose(ids.length));
    host.querySelectorAll('[data-parent-index]').forEach(button=>button.onclick=()=>choose(Number(button.dataset.parentIndex)));
    host.querySelectorAll('[data-parent-clear]').forEach(button=>button.onclick=()=>{
      if(busy||uploading)return;
      ids.splice(Number(button.dataset.parentClear),1);
      Object.assign(parentDraft,photoFields(ids,true));parentDirty=true;errorAt('parent-error','');renderParentPhoto();
    });
    images(host);
    if (state.media.some(media => ids.includes(media.id)&&media.pending)) {
      const status = document.createElement('p'); status.className = 'inline-error'; status.setAttribute('role', 'status'); status.textContent = '사진 전송 대기 · 저장할 때 다시 전송해요'; host.append(status);
    }
  }
  async function saveParent() {
    if (busy || uploading) return;
    for (const key of ['name', 'code', 'morph']) parentDraft[key] = $('parent-' + key).value.trim();
    const parentSex = document.querySelector('[name=parentSex]:checked'); if (parentSex) parentDraft.sex = parentSex.value;
    if(parentDraft.photoId2&&parentDraft.sex!=='male')return errorAt('parent-error','부개체만 사진 2장을 등록할 수 있어요.');
    const tooLong = parentDraft.name.length>10 && parentDraft.name!==parents().find(p=>p.id===parentDraft.id)?.name;
    const invalid = tooLong || (!parentDraft.name && !parentDraft.code);
    $('parent-name').setAttribute('aria-invalid', String(invalid));
    errorAt('parent-identity-error', tooLong ? '이름은 10자까지 입력해 주세요.' : invalid ? '이름 또는 관리번호를 입력해 주세요.' : '');
    if (invalid) return $('parent-name').focus();
    busy = true; $('save-parent').disabled = true; errorAt('parent-error', '');
    try {
      const id = await send({ type: 'parent', parent: parentDraft, expectedVersion: parentDraft.version });
      parentDirty = false;
      if (parentManage) { await Store.recovery?.clear(); parentListWasEmpty = false; parentList(); toast('부모 정보를 저장했어요'); }
      else { linkDraftParent(parentRole,id); $('parent-dialog').close(); toast('부모를 선택했어요'); }
    } catch (e) {
      state = Store.getState?.() || state; keepDraft(); errorAt('parent-error', e.message);
      if (e.status === 409 && Store.live) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'text-button'; button.textContent = '부모 목록 다시 확인';
        button.onclick = async () => { if (!confirm('작성 중인 부모 정보를 닫고 최신 목록을 확인할까요?')) return; state = await Store.read(); parentDirty = false; parentList(); if (dirty) keepDraft(); else await Store.recovery.clear(); };
        $('parent-error').append(button);
      }
    }
    finally { busy = false; if ($('save-parent')) $('save-parent').disabled = false; }
  }
  function closeParent() {
    if (uploading || busy) return;
    if (parentDirty && !confirm('입력한 부모 정보를 저장하지 않고 닫을까요?')) return;
    parentDirty = false; $('parent-dialog').close();
    if (draft && dirty) keepDraft(); else Store.recovery?.clear();
  }
  function renderInformation(entry) {
    const shown = displaySource(entry);
    const source = Store.information(state, { ...entry, ...shown, approved: null, submission: null });
    const pics = source.photoIds || [];
    return `${pics.length ? `<div class="gallery">${pics.map((id, index) => `<button type="button" data-photo='${esc(JSON.stringify(pics))}' data-start="${index}" aria-label="개체 사진 ${index + 1} 크게 보기"><img data-media-id="${esc(id)}" alt="개체 사진 ${index + 1}" loading="lazy"></button>`).join('')}</div>` : ''}
      <div class="read-details">${[['모프', source.morph], ['성별', sexName[source.sex]], ['체중', source.weight ? `${source.weight}g` : ''], ['크기', source.size], ['해칭일', source.hatchDate]].filter(([, v]) => v).map(([key, value]) => `<div class="detail-pair"><span>${key}</span><b>${esc(value)}</b></div>`).join('')}</div>
      ${source.note ? `<p class="detail-note">${esc(source.note)}</p>` : ''}
      ${source.sire || source.dam || source.sibling || source.hatchling ? `<section class="detail-parents"><h3>혈통·참고 정보</h3>${[['부', source.sire], ['모', source.dam], ['동배', source.sibling], ['해츨링', source.hatchling]].filter(([, p]) => p).map(([label, p]) => {
        const ids=label==='부'?referencePhotoIds(p):[p.photoId].filter(Boolean);
        const content = `${ids.length?avatar(ids[0]):''}<span><b><span class="parent-label">${label}</span>${esc(p.name || p.code)}</b><small>${[p.code,p.morph,ids.length>1?'사진 2장':''].filter(Boolean).map(esc).join(' · ')}</small></span>${ids.length ? '<span class="chevron" aria-hidden="true">›</span>' : ''}`;
        return ids.length ? `<button type="button" class="detail-parent" data-photo='${esc(JSON.stringify(ids))}' data-photo-title="${label} · ${esc(p.name || p.code)}" aria-label="${label} ${esc(p.name || p.code)} 사진 ${ids.length}장 크게 보기">${content}</button>` : `<div class="detail-parent">${content}</div>`;
      }).join('')}</section>` : ''}`;
  }
  function detailEntry(entry) {
    selectedDetail = entry;
    const source = displaySource(entry);
    $('detail-title').textContent = `${entry.lot || entry.code} · ${source.morph || '개체 정보'}`;
    $('detail-content').innerHTML = `<div id="detail-information">${renderInformation(entry)}</div>`;
    errorAt('detail-error', '');
    $('detail-actions').hidden = role === 'buyer' || entry.status === 'approved';
    $('detail-actions').innerHTML = '';
    if (role === 'review' && entry.status === 'submitted') {
      $('detail-content').insertAdjacentHTML('beforeend', '<div class="entry-section" style="margin-top:28px;margin-bottom:0"><label class="field" for="review-lot"><span>경매 번호</span><input id="review-lot" placeholder="예: A01" maxlength="12" autocapitalize="characters"></label><details class="extra"><summary>수정 요청하기</summary><div><label class="field" for="review-reason"><span>수정할 내용</span><textarea id="review-reason" maxlength="200" placeholder="예: 개체의 성별을 확인해 주세요"></textarea></label><button class="secondary full" type="button" id="request-changes">수정 요청</button></div></details></div>');
      $('detail-actions').innerHTML = '<button type="button" class="primary" id="approve-entry">편성 완료</button>';
      $('approve-entry').onclick = () => review('approve');
      $('request-changes').onclick = () => review('request-changes');
    } else if (role === 'vendor' && entry.changeLocked) {
      $('detail-actions').hidden = true;
    } else if (Store.live && role === 'vendor' && ['submitted','approved'].includes(entry.status) && currentEvent()?.entriesOpen) {
      $('detail-actions').hidden=false;
      $('detail-actions').innerHTML='<button type="button" class="secondary full" id="edit-review-entry">'+(entry.approved?'변경안 작성':'개체 수정')+'</button>';
      $('edit-review-entry').onclick=()=>{
        if(busy||uploading)return;
        const saved=Store.recovery?.read()?.entry;
        $('detail-dialog').close();
        editEntry(saved?.reviewEdit&&saved.id===entry.id?saved:entry);
        $('entry-note').focus();
      };
    } else if (role === 'vendor' && entry.status === 'submitted' && currentEvent()?.entriesOpen) {
      $('detail-actions').innerHTML = '<button type="button" class="secondary full" id="withdraw-entry">검토 요청 취소하고 수정</button>';
      $('withdraw-entry').onclick = () => review('withdraw');
    } else if (role === 'vendor' && entry.status === 'approved' && currentEvent()?.entriesOpen) {
      $('detail-actions').hidden = false; $('detail-actions').innerHTML = '<button type="button" class="secondary full" id="revise-entry">수정안 작성</button>';
      $('revise-entry').onclick = () => review('revise');
    } else $('detail-actions').hidden = true;
    if (canDeleteEntry(entry)) {
      $('detail-content').insertAdjacentHTML('beforeend', '<div class="entry-delete-footer"><button type="button" class="text-button danger" id="delete-entry" aria-label="개체 삭제">개체 삭제</button></div>');
      $('delete-entry').onclick = () => openDelete(entry);
    }
    images($('detail-content'));
    $('detail-content').querySelectorAll('[data-start]').forEach(button => button.onclick = () => openPhotos(source.photoIds, '개체 사진', Number(button.dataset.start)));
    $('detail-dialog').showModal(); $('detail-content').scrollTop = 0;
  }
  async function review(type) {
    if (busy) return;
    busy = true; errorAt('detail-error', '');
    try {
      const id = await send({ type, id: selectedDetail.id, expectedVersion: selectedDetail.version, lot: $('review-lot')?.value, reason: $('review-reason')?.value });
      $('detail-dialog').close();
      if (type === 'withdraw' || type === 'revise') editEntry(entries().find(e => e.id === id)); else renderList();
      toast(type === 'approve' ? '미리보기 편성을 완료했어요' : type === 'withdraw' ? '검토 요청을 취소했어요' : '수정을 요청했어요');
    } catch (e) { errorAt('detail-error', e.message); }
    finally { busy = false; }
  }
  function openDelete(entry) {
    if (busy || uploading || !canDeleteEntry(entry)) return;
    deletingEntry = { id: entry.id, version: entry.version };
    $('delete-entry-name').textContent = [entry.code, sexName[entry.sex], entry.weight ? entry.weight + 'g' : ''].filter(Boolean).join(' · ');
    errorAt('delete-error', ''); $('delete-refresh').hidden = true;
    $('delete-dialog').showModal(); $('delete-cancel').focus();
  }
  $('delete-cancel').onclick = () => { if (!busy) $('delete-dialog').close(); };
  $('delete-dialog').addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  $('detail-dialog').addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  $('delete-confirm').onclick = async () => {
    if (busy || uploading || !deletingEntry) return;
    busy = true; errorAt('delete-error', '');
    for (const id of ['delete-confirm','delete-cancel','delete-refresh']) $(id).disabled = true;
    $('delete-confirm').textContent = '삭제 중…';
    try {
      await send({ type: 'delete', id: deletingEntry.id, expectedVersion: deletingEntry.version });
      dirty = false; draft = null; selectedDetail = null;
      $('delete-dialog').close(); $('detail-dialog').close();
      busy = false; renderList(); $('content').focus(); toast('개체를 삭제했어요');
    } catch (error) {
      errorAt('delete-error', error.message);
      $('delete-refresh').hidden = ![404,409].includes(error.status);
    } finally {
      busy = false; $('delete-confirm').textContent = '삭제';
      for (const id of ['delete-confirm','delete-cancel','delete-refresh']) $(id).disabled = false;
    }
  };
  $('delete-refresh').onclick = async () => {
    if (busy) return;
    busy = true; $('delete-refresh').disabled = true;
    try {
      state = await Store.read(); dirty = false; draft = null; selectedDetail = null;
      $('delete-dialog').close(); $('detail-dialog').close(); busy = false;
      renderList(); $('content').focus();
    } catch (error) { errorAt('delete-error', error.message); }
    finally { busy = false; $('delete-refresh').disabled = false; }
  };
  function openPhotos(ids, title, index = 0) {
    photoSet = ids.filter(id => state.media.some(m => m.id === id)); if (!photoSet.length) return;
    photoIndex = index; $('photo-title').textContent = title; renderLargePhoto(); $('photo-dialog').showModal();
  }
  function renderLargePhoto() {
    $('large-photo').src = photoUrl(photoSet[photoIndex], true); $('large-photo').alt = `${$('photo-title').textContent} ${photoIndex + 1}`;
    $('photo-position').textContent = `${photoIndex + 1} / ${photoSet.length}`;
    $('photo-prev').disabled = photoIndex === 0; $('photo-next').disabled = photoIndex === photoSet.length - 1;
  }
  function leave(action, profileOnly = false) {
    if (busy || uploading) return;
    if (!dirty && !profileDirty) return action();
    leaveProfileOnly = profileOnly;
    $('leave-save').hidden = !profileDirty && !!draft?.reviewEdit;
    $('leave-title').textContent = $('leave-save').hidden ? '수정 내용을 저장하지 않고 나갈까요?' : '작성한 내용을 남길까요?';
    $('leave-save').textContent = profileDirty ? '저장 후 나가기' : '임시 저장 후 나가기';
    leaveAction = action; errorAt('leave-error', ''); $('leave-dialog').showModal();
  }
  $('leave-save').onclick = async () => {
    if (await (profileDirty ? saveProfile(false) : saveEntry(false, false))) { $('leave-dialog').close(); leaveAction(); }
    else errorAt('leave-error', $('entry-error')?.textContent || $('profile-error')?.textContent || '입력 내용을 확인하고 다시 저장해 주세요.');
  };
  $('leave-stay').onclick = () => $('leave-dialog').close();
  $('leave-discard').onclick = async () => { if (!leaveProfileOnly) { await Store.recovery?.clear(); dirty = false; } profileDirty = false; $('leave-dialog').close(); leaveAction(); };
  $('profile-close').onclick = closeProfilePopup;
  $('profile-later').onclick = closeProfilePopup;
  $('profile-dialog').addEventListener('cancel', event => { event.preventDefault(); closeProfilePopup(); });
  $('profile-dialog').addEventListener('close', () => {
    if (!$('profile-dialog').open) $('profile-dialog-content').replaceChildren();
    if (profileReturnFocus?.isConnected) profileReturnFocus.focus();
    else ($('submit-entry') || $('add-entry'))?.focus();
  });
  $('parent-close').onclick = closeParent;
  $('parent-dialog').addEventListener('cancel', event => { event.preventDefault(); closeParent(); });
  $('parent-dialog').addEventListener('close', () => { (parentManage ? $('manage-parents') : document.querySelector(`[data-pick-parent="${parentRole}"]`))?.focus(); });
  $('parent-back').onclick = () => { if (uploading || busy) return; if (parentDirty && !confirm('입력한 부모 정보를 저장하지 않고 목록으로 돌아갈까요?')) return; parentList(); };
  $('detail-close').onclick = () => { if (!busy) $('detail-dialog').close(); };
  $('photo-close').onclick = () => $('photo-dialog').close();
  $('large-photo').onerror = () => { if ($('photo-dialog').open) $('large-photo-error').hidden = false; };
  $('large-photo').onload = () => { $('large-photo-error').hidden = true; };
  $('large-photo-retry').onclick = async () => {
    $('large-photo-retry').disabled = true;
    try { state = await Store.read(); renderLargePhoto(); }
    catch (error) { toast(error.message); }
    finally { $('large-photo-retry').disabled = false; }
  };
  $('photo-dialog').addEventListener('close', () => $('large-photo').removeAttribute('src'));
  $('photo-prev').onclick = () => { if (photoIndex > 0) { photoIndex--; renderLargePhoto(); } };
  $('photo-next').onclick = () => { if (photoIndex < photoSet.length - 1) { photoIndex++; renderLargePhoto(); } };
  $('import-form').onsubmit = importFeedle;
  $('feedle-url').addEventListener('input', resetImportedNote);
  $('feedle-url').addEventListener('change', resetImportedNote);
  $('import-close').onclick = () => { if (!busy) $('import-dialog').close(); };
  $('import-dialog').addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  $('photo-dialog').addEventListener('keydown', e => { if (e.key === 'ArrowLeft') $('photo-prev').click(); if (e.key === 'ArrowRight') $('photo-next').click(); });
  for (const id of ['parent-dialog', 'detail-dialog', 'photo-dialog', 'import-dialog', 'profile-dialog', 'delete-dialog']) {
    let beganOutside = false;
    $(id).addEventListener('pointerdown', event => { const r = $(id).getBoundingClientRect(); beganOutside = event.target === $(id) && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom); });
    $(id).addEventListener('click', event => {
      const r = $(id).getBoundingClientRect(), outside = event.target === $(id) && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom);
      if (beganOutside && outside) { if (id === 'parent-dialog') closeParent(); else if (id === 'profile-dialog') closeProfilePopup(); else if (!busy) $(id).close(); } beganOutside = false;
    });
  }
  $('navigation').addEventListener('click', event => {
    const link = event.target.closest('a'); if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); leave(() => { if(!window.OngScreens?.visit(link.href))location.href = link.href; });
  });
  $('entry-event').onchange = event => {
    const requested = event.target.value, selected = entryProgramId(eventId); event.target.value = selected;
    if (requested === selected) return;
    leave(() => {
      if (Store.live) {
        const url=pageUrl(section === 'profile' ? 'profile' : 'entries', requested);
        if(!window.OngScreens?.visit(url))location.href=url;
        return;
      }
      eventId = requested;
      const url = new URL(location.href); url.searchParams.set('event', eventId); url.searchParams.delete('edit'); history.replaceState(null, '', url);
      eventControls(); if (section === 'profile') renderProfile(); else renderList();
    });
  };
  let detachedScreen=false;
  window.addEventListener('beforeunload', event => { if (!detachedScreen&&(dirty || profileDirty || parentDirty || uploading)) { event.preventDefault(); event.returnValue = ''; } });
  window.addEventListener('vendor-before-history',event=>{if(busy||dirty||profileDirty||parentDirty||uploading)event.preventDefault()});
  window.addEventListener('ong-retire',()=>{
    detachedScreen=true;
    window.removeEventListener('focus',refreshParentInformation);
    for(const url of urls.values())URL.revokeObjectURL(url);
    updates?.close();
  },{once:true});
  window.addEventListener('pagehide', () => { for (const url of urls.values()) URL.revokeObjectURL(url); updates?.close(); });
  async function refreshParentInformation(event) {
    if (detachedScreen || !state || busy || uploading || window.OngScreens?.openingFocus?.(event)) return;
    try {
      const fresh = await Store.read();
      if(detachedScreen || busy || uploading)return;
      state = fresh;
      if (Store.live) setContext();
      window.CreoVendorNavigation.updateStatus({entriesRequired:currentEvent()?.entriesOpen === true && entries().length === 0});
      if (!draft && section === 'entries' && !document.querySelector('dialog[open]')) {
        const focused = document.activeElement, entryId = focused?.dataset.entry, elementId = focused?.id;
        renderList();
        const replacement = entryId ? [...document.querySelectorAll('[data-entry]')].find(el => el.dataset.entry === entryId) : elementId ? $(elementId) : null;
        replacement?.focus({ preventScroll: true });
      }
      if (draft && $('entry-parents')) renderParents();
      if ($('parent-dialog').open && !parentDraft && $('parent-results')) filterParents();
      if ($('detail-dialog').open && selectedDetail && $('detail-information')) {
        $('detail-information').innerHTML = renderInformation(selectedDetail); images($('detail-information'));
        const source = displaySource(selectedDetail);
        $('detail-information').querySelectorAll('[data-start]').forEach(button => button.onclick = () => openPhotos(source.photoIds, '개체 사진', Number(button.dataset.start)));
      }
    } catch (e) { if ($('detail-dialog').open) errorAt('detail-error', e.message); }
  }
  if (updates) updates.onmessage = refreshParentInformation;
  window.addEventListener('focus', refreshParentInformation);
  async function start() {
    if(portal&&section==='profile'){location.replace(pageUrl('profile'));return;}
    setContext();
    try {
      state = await Store.read();
      if (Store.live) setContext();
      eventControls();
      const recovered = Store.recovery?.read();
      if (role === 'vendor' && section !== 'profile' && recovered?.importUrl && currentEvent()?.entriesOpen) {
        renderList(); $('feedle-url').value = recovered.importUrl; openImport(); toast('가져오던 개체를 다시 확인해 주세요'); return;
      }
      if (role === 'vendor' && section !== 'profile' && recovered && currentEvent()?.entriesOpen) {
        const saved = entries().find(e => e.id === recovered.entry?.id);
        if (!saved || (!saved.changeLocked && (['draft', 'changes_requested'].includes(saved.status) || recovered.entry?.reviewEdit === true))) {
          restoringRecovery = true;
          if (recovered.entry) { editEntry(recovered.entry); dirty = true; } else renderList();
          if (recovered.parent) { parentRole = recovered.parentRole; parentManage = recovered.parentManage; parentListWasEmpty = parents().length === 0; parentForm(recovered.parent); parentDirty = true; $('parent-dialog').showModal(); }
          restoringRecovery = false; keepDraft();
          toast('작성 중인 내용을 복원했어요'); return;
        }
        await Store.recovery.clear();
      }
      if (role === 'vendor' && section === 'home' && (Store.live ? state.homeSection === 'settlement' : !currentEvent()?.entriesOpen)) { location.replace(pageUrl('settlement')); return; }
      if (role === 'vendor' && section === 'profile') await renderProfile();
      else if (role === 'vendor' && new URLSearchParams(location.search).get('edit') === 'example') editEntry(entries().find(e => e.id === 'entry-draft') || blankEntry());
      else renderList();
    } catch (e) { $('content').innerHTML = `<div class="entry-title"><h1>화면을 열 수 없어요</h1><p class="inline-error" role="alert">${esc(e.message)}</p><button type="button" class="primary" id="retry-entry">다시 시도</button></div>`; const retry=$('retry-entry');
      if(e.roundChanged){retry.textContent='내 방송 보기';retry.onclick=()=>location.assign('/vendor-access.html')}
      else retry.onclick = start; }
  }
  window.addEventListener('message', async event => {
    if (Store.live) return;
    if (event.origin !== location.origin || event.data !== 'reset-entry-preview') return;
    if ((dirty || profileDirty || parentDirty) && !confirm('작성한 내용을 포함해 출품 예시를 초기화할까요?')) return;
    if (busy || uploading) return;
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    try {
      state = (await Store.send({ type: 'reset' })).state;
      await fetch('/preview-reset', { method: 'POST' });
      prompted.clear();window.OngGuide?.clearPause?.();
      dirty = profileDirty = parentDirty = false; renderList(); toast('출품 예시를 초기화했어요');
    }
    catch (e) { toast(e.message); }
  });
  await start();
})();
