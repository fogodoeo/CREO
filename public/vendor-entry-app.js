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
  let profilePromptShown = false, profilePopupForSubmit = false, profileReturnFocus = null, leaveProfileOnly = false;
  const profilePromptKey = () => 'ongdong-entry-profile-prompt-v1:' + Store.VENDOR + ':' + previewCode;
  const profileReady = p => portal || !window.CreoVendorNavigation.profileRequired(p);
  function profilePromptSeen() { try { return profilePromptShown || localStorage.getItem(profilePromptKey()) === 'seen'; } catch { return profilePromptShown; } }
  function markProfilePromptSeen() { profilePromptShown = true; try { localStorage.setItem(profilePromptKey(), 'seen'); } catch {} }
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
  const canDeleteEntry = entry => role === 'vendor' && entry?.version > 0 && !entry.itemId && !entry.approved && ['draft','submitted','changes_requested'].includes(entry.status) && ['draft','active'].includes(currentEvent()?.status);
  function toast(text) { clearTimeout(noticeTimer); $('notice').textContent = text; noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, 3000); }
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
  function blankEntry() { return { id: uuid(), name: '', code: '', morph: '', sex: 'unknown', weight: '', size: '', hatchDate: '', note: '', sireId: '', damId: '', siblingId: '', hatchlingId: '', photoIds: [], version: 0, status: 'draft' }; }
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
    const programs = state.events.filter(e => entryProgramId(e.id) === e.id).sort((a,b) =>
      Number(b.entriesOpen === true) - Number(a.entriesOpen === true) ||
      Number(b.id === selected) - Number(a.id === selected));
    const label = e => e.id === 'national-cre' ? '전국크레자랑' : e.name + (e.date ? ' · ' + e.date.slice(5).replace('-', '/') : '') + (e.entriesOpen ? '' : ' · 접수 마감');
    $('entry-event').innerHTML = programs.map(e => `<option value="${esc(e.id)}" ${e.id === selected ? 'selected' : ''}>${esc(label(e))}</option>`).join('');
    $('entry-event').disabled = busy || uploading;
    $('entry-event').parentElement.hidden = !!portal || programs.length < 2;
    $('entry-program').hidden = !!portal || programs.length !== 1 || (section==='entries'&&rtbProgram(currentEvent()));
    $('entry-program').textContent = programs.length === 1 ? label(programs[0]) : '';
    window.CreoVendorNavigation.configureBooking(state.bookingSummary, pageUrl('booking'));
    const links = $('navigation').querySelectorAll('a[data-vendor-section]');
    links.forEach(link => {
      link.href = pageUrl(link.dataset.vendorSection);
      if(link.dataset.vendorSection === (section === 'profile' ? 'profile' : 'entries'))link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
    window.CreoVendorNavigation.updateStatus({entriesRequired:currentEvent()?.entriesOpen === true && entries().length === 0});
  }
  function renderList() {
    draft = null; dirty = false; profileDirty = false; section = 'entries'; eventControls();
    editorNavigation(false);
    const rtb=role==='vendor'&&state.entryRules?.morphStandard==='rtb-v1';
    document.body.classList.toggle('rtb-entries',rtb);
    let list = entries();
    if (role === 'review') list = list.filter(e => e.status !== 'draft');
    if (role === 'buyer') list = list.filter(e => e.status === 'approved');
    list.sort((a, b) => ({ changes_requested: 0, draft: 1, submitted: 2, approved: 3 })[a.status] - ({ changes_requested: 0, draft: 1, submitted: 2, approved: 3 })[b.status]);
    const title = role === 'review' ? '출품 검토' : role === 'buyer' ? '개체 확인' : '출품 개체';
    $('content').innerHTML = `<div class="entry-title"><div class="title-row"><h1>${title}</h1>${role === 'vendor' && !['archived','paused'].includes(currentEvent()?.status) ? '<button type="button" class="secondary" id="manage-parents">부모·혈통 관리</button>' : ''}</div>${!currentEvent()?.entriesOpen && role === 'vendor' ? '<p class="muted">출품 마감 · 낙찰·정산 내역은 계속 확인할 수 있어요</p>' : ''}</div>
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
      tools.innerHTML='<a href="/rtb-promo.html" target="_blank" rel="noopener" aria-label="RTB 홍보 자료 새 창에서 열기">홍보 자료 <span aria-hidden="true">↗</span></a>';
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
    if ($('add-entry')) {
      $('content').querySelector('.entry-create-actions').insertAdjacentHTML('afterend','<section class="entry-section panel-entry-bar"><div><h2>패널개체</h2><p class="muted">선정된 방송 패널 전용</p></div><button class="secondary" type="button" id="add-panel-entry">패널개체 등록</button></section>');
      $('add-panel-entry').onclick = async () => {
        if (await window.CreoEntryReview.confirmPanel()) editEntry({...blankEntry(), auctionKind:'event'});
      };
    }
    document.querySelectorAll('[data-entry]').forEach(button => {
      if (entries().find(e=>e.id===button.dataset.entry)?.auctionKind==='event') button.querySelector('.row-info').insertAdjacentHTML('beforeend','<small>패널 · 수수료 면제</small>');
    });
    $('add-entry')?.addEventListener('click', () => editEntry(blankEntry()));
    $('open-import')?.addEventListener('click', openImport);
    $('manage-parents')?.addEventListener('click', () => {
      parentManage = true; parentRole = 'sire'; parentDirty = false; parentListWasEmpty = parents().length === 0;
      if (parentListWasEmpty) parentForm(); else parentList();
      $('parent-dialog').showModal();
    });
    document.querySelectorAll('[data-entry]').forEach(button => button.onclick = () => {
      const entry = entries().find(e => e.id === button.dataset.entry);
      if (role === 'vendor' && currentEvent()?.entriesOpen && ['draft', 'changes_requested'].includes(entry.status)) editEntry(entry);
      else detailEntry(entry);
    });
    images($('content'));
    if (role === 'vendor') loadProfileSummary();
  }
  async function profileApi(body) {
    if (Store.live) return Store.profile(body);
    const params = new URLSearchParams({ code: previewCode, event: eventId });
    const response = await fetch('/api/platform/vendor-checkout' + (body ? '/settings' : '') + '?' + params, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, code: previewCode, event: eventId }) } : {});
    const payload = await response.json(); if (!response.ok) throw new Error(payload.error || '업체 정보를 불러오지 못했어요. 다시 시도해 주세요.');
    return payload.vendor;
  }
  async function loadProfileSummary() {
    const event = eventId, sequence = ++profileSequence;
    try {
      const loaded = await profileApi(); if (event !== eventId || section !== 'entries' || sequence !== profileSequence) return;
      profile = loaded; profileEventId = event;
      updateProfileStatus();
      if (currentEvent()?.entriesOpen && !profileReady(profile) && !profilePromptSeen() && !document.querySelector('dialog[open]') && !busy && !uploading) openProfilePopup();
    } catch {
      if (event !== eventId || section !== 'entries' || sequence !== profileSequence) return;
      // A failed refresh must not replace a known completed/incomplete state.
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
    return `<form id="profile-form" novalidate>
        ${popup ? '' : `<section class="entry-section profile-logo-section"><div id="profile-logo-content">${profileLogoMarkup(p)}</div><p id="profile-logo-error" class="inline-error" role="alert" hidden></p><p id="profile-logo-status" class="muted" role="status"></p></section>`}
        ${window.CreoVendorContactForm.markup(p,{compact:popup})}
        <section class="entry-section">${popup ? '' : '<h2 class="profile-section-title">결제 설정</h2><div class="profile-payment-heading"><h3>계좌이체</h3><span class="muted">기본</span></div>'}
        <label class="field" for="profile-bank"><span>은행</span><input id="profile-bank" maxlength="60" value="${esc(p.bankName)}" placeholder="예: 농협" ${p.bankRegistered ? 'readonly' : ''} aria-describedby="profile-bank-error"><span class="field-error" id="profile-bank-error" hidden></span></label>
        <label class="field" for="profile-account"><span>계좌번호</span><input id="profile-account" inputmode="numeric" maxlength="40" value="${esc(p.bankAccount)}" placeholder="숫자만 입력" ${p.bankRegistered ? 'readonly' : ''} aria-describedby="profile-account-error"><span class="field-error" id="profile-account-error" hidden></span></label>
        <label class="field" for="profile-holder"><span>예금주</span><input id="profile-holder" maxlength="40" value="${esc(p.bankHolder)}" placeholder="예금주명" ${p.bankRegistered ? 'readonly' : ''} aria-describedby="profile-holder-error"><span class="field-error" id="profile-holder-error" hidden></span></label>
        ${p.bankRegistered ? '<p class="profile-account-note muted">계좌 변경은 운영자에게 요청해 주세요.</p>' : ''}
        ${popup ? '' : `<label class="profile-card-choice"><span><b>카드결제</b><small>카드결제도 받을 수 있어요</small></span><input id="profile-card" type="checkbox" switch ${profileCardEnabled(p) ? 'checked' : ''}></label>`}</section>
        <p id="profile-error" class="inline-error" role="alert" hidden></p>${popup ? '' : '<div class="form-actions"><button class="primary" type="submit" id="profile-save">저장</button></div>'}</form>`;
  }
  function bindProfileForm(popup = false) {
    if (!popup) bindProfileLogo();
    window.CreoVendorContactForm.bind($('profile-form').querySelector('.vendor-contact-settings'));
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
        if (submitAfter) await saveEntry(true);
      }
    };
  }
  function openProfilePopup(forSubmit = false) {
    if (busy || uploading || $('profile-dialog').open || $('profile-form')) return;
    profilePopupForSubmit = forSubmit; profileDirty = false; profileReturnFocus = document.activeElement;
    $('profile-dialog-content').innerHTML = profileFormMarkup(profile, true);
    $('profile-dialog-title').textContent = forSubmit ? '검토 요청 전 업체 정보 등록' : '업체 정보 등록';
    $('profile-dialog-save').textContent = forSubmit ? '저장하고 검토 요청' : '저장하고 시작';
    $('profile-dialog-save').disabled = false;
    bindProfileForm(true); $('profile-dialog').showModal(); markProfilePromptSeen();
    $('profile-dialog-title').setAttribute('tabindex', '-1'); $('profile-dialog-title').focus();
  }
  function closeProfilePopupNow() { profileDirty = false; profilePopupForSubmit = false; $('profile-dialog').close(); $('profile-dialog-content').replaceChildren(); }
  function closeProfilePopup() { if (busy) return; if (profileDirty) leave(closeProfilePopupNow, true); else closeProfilePopupNow(); }
  async function renderProfile() {
    section = 'profile'; draft = null; dirty = profileDirty = false; eventControls(); editorNavigation(false);
    $('content').innerHTML = '<div class="entry-title"><h1>업체 정보</h1></div><p class="muted" role="status">불러오는 중…</p>';
    const selectedEvent = eventId, sequence = ++profileSequence;
    try {
      const loaded = await profileApi(); if (section !== 'profile' || eventId !== selectedEvent || sequence !== profileSequence) return;
      profile = loaded; profileEventId = selectedEvent;
      updateProfileStatus();
      $('content').innerHTML = `<div class="entry-title"><h1>업체 정보</h1><p class="muted">${esc(profile.name)}</p></div>` + profileFormMarkup(profile);
      bindProfileForm();
    } catch (e) {
      if (section !== 'profile' || eventId !== selectedEvent || sequence !== profileSequence) return;
      $('content').innerHTML = `<div class="entry-title"><h1>업체 정보</h1><p class="inline-error" role="alert">${esc(e.message)}</p><button type="button" class="secondary" id="profile-retry">다시 시도</button></div>`;
      $('profile-retry').onclick = renderProfile;
    }
  }
  async function saveProfile(refresh = true) {
    if (busy) return false;
    const data = { ...window.CreoVendorContactForm.read($('profile-form').querySelector('.vendor-contact-settings')), bankName: $('profile-bank').value.trim(), bankAccount: $('profile-account').value.trim(), bankHolder: $('profile-holder').value.trim(), cardEnabled: $('profile-card')?.checked ?? profileCardEnabled(profile) };
    if (Store.live) data.directoryRevision = profile.directoryRevision;
    const checks = [['phone', /^0\d{8,10}$/.test(data.phone), '휴대폰 번호를 확인해 주세요.'], ['bank', !!data.bankName, '은행을 입력해 주세요.'], ['account', /^[0-9 -]{5,40}$/.test(data.bankAccount), '계좌번호를 확인해 주세요.'], ['holder', !!data.bankHolder, '예금주를 입력해 주세요.']];
    if($('profile-inquiry'))checks.push(['inquiry',!data.inquiryPhone||/^0\d{8,10}$/.test(data.inquiryPhone),'고객 문의 전화번호를 확인해 주세요.']);
    let first;
    for (const [id, valid, message] of checks) { $('profile-' + id).setAttribute('aria-invalid', String(!valid)); errorAt('profile-' + id + '-error', valid ? '' : message); if (!valid && !first) first = $('profile-' + id); }
    if (first) { first.focus(); return false; }
    busy = true; ++profileSequence; const saveButton = $('profile-save') || $('profile-dialog-save'); saveButton.disabled = true; errorAt('profile-error', '');
    try {
      profile = await profileApi(data); profileEventId = eventId; profileDirty = false;
      if (refresh) await renderProfile(); toast('업체 정보를 저장했어요'); return true;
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
    errorAt('profile-logo-error', '');
    if (file && (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      errorAt('profile-logo-error', '5MB 이하의 JPG·PNG·WebP 사진을 선택해 주세요.');
      $('profile-logo-file').value = ''; return;
    }
    busy = true; eventControls();
    $('profile-save').disabled = true; $('profile-logo-file').disabled = true;
    if ($('profile-logo-remove')) $('profile-logo-remove').disabled = true;
    $('profile-logo-status').textContent = file ? '로고 저장 중…' : '로고 삭제 중…';
    try {
      const data = file ? await new Promise((resolve,reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(Error('사진을 읽지 못했어요. 다시 선택해 주세요.')); reader.readAsDataURL(file);
      }) : undefined;
      const body = {data, remove:!file, directoryRevision:profile.directoryRevision};
      const saved = await Store.logo(body);
      // Keep unsaved contact/payment inputs; logo saves only update these two fields.
      profile = {...profile, logoUrl:saved.logoUrl, directoryRevision:saved.directoryRevision};
      $('profile-logo-content').innerHTML = profileLogoMarkup(profile); bindProfileLogo();
      $('profile-logo-file').focus();
      $('profile-logo-status').textContent = file ? '로고를 저장했어요' : '로고를 삭제했어요';
    } catch (e) {
      errorAt('profile-logo-error', e.message); $('profile-logo-status').textContent = '';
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
    const standard=state.entryRules?.morphStandard==='rtb-v1';
    document.body.classList.toggle('rtb-entries',standard);
    draft = structuredClone(entry); dirty = false;
    if (Store.live && ['submitted','approved'].includes(entry.status)) draft.reviewEdit = true;
    editorNavigation(true);
    $('content').innerHTML = `<div class="title-row"><button type="button" id="entry-back" class="icon-button" aria-label="출품 목록으로 돌아가기">←</button><h1>${draft.reviewEdit?'개체 수정':'개체 등록'}</h1>${canDeleteEntry(entry) ? '<button type="button" id="delete-entry" class="text-button danger entry-delete-trigger" aria-label="개체 삭제">삭제</button>' : ''}</div><p class="entry-caption">${esc(entry.lot || entry.code || '출품 번호는 저장 시 자동 부여')}</p>
      ${draft.reviewEdit?`<p class="muted">${entry.approved?'변경안을 보내면 운영자 확인 후 반영돼요.':'수정 저장을 눌러야 접수 내용이 바뀌어요.'}</p>`:''}
      ${entry.sourceUrl ? `<div class="source-link"><span>피들에서 가져온 개체</span><a href="${esc(entry.sourceUrl)}" target="_blank" rel="noopener noreferrer">원본 보기 ↗</a></div>` : ''}
      ${entry.reason ? `<div class="request-note"><b>수정 요청</b>${esc(entry.reason)}</div>` : ''}
      <form id="entry-form" novalidate>
        <section class="entry-morph-section"><div class="morph-inline-heading" ${standard?'hidden':''}><label for="entry-morph">모프 <span class="optional">선택</span></label><button type="button" id="entry-morph-mode" class="text-button" aria-controls="entry-morph">직접 입력</button></div><div id="entry-morph-controls"></div><input id="entry-morph" name="morph" maxlength="60" autocomplete="off" placeholder="모프를 직접 입력하세요" value="${esc(entry.morph)}"><output id="entry-morph-result" aria-live="polite"></output></section>
        ${radioGroup('sex', '성별', [['unknown', '미구분'], ['male', '수컷'], ['female', '암컷']], entry.sex)}
        <div class="two-fields"><label class="field" for="entry-weight"><span>체중 <span class="optional">g · 선택</span></span><input id="entry-weight" name="weight" inputmode="decimal" maxlength="6" placeholder="예: 28" value="${esc(entry.weight)}"></label><label class="field" for="entry-hatch"><span>해칭일 <span class="optional">선택</span></span><input id="entry-hatch" name="hatchDate" type="date" value="${esc(entry.hatchDate)}" max="${new Date().toLocaleDateString('en-CA')}"></label></div>
        <section id="entry-extras" class="entry-media-group" aria-labelledby="entry-pictures-title">
          <h2 id="entry-pictures-title">개체 사진과 혈통 <span class="optional">선택</span></h2>
          <p class="media-guide">출품하는 개체와 부모 사진을 구분해서 올려 주세요.</p>
          <div class="entry-animal"><div class="section-head"><strong>출품 개체</strong><small id="photo-count"></small></div><div id="entry-photos" class="photo-strip"></div><input id="entry-photo-input" aria-label="출품 개체 사진" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden><div id="photo-error" class="inline-error" role="alert" hidden></div></div>
          <div id="entry-parents" class="parents"></div>
          <fieldset class="photo-access"><legend>방송 중 송출</legend>
            <p>끄면 낙찰자만 볼 수 있어요.</p>
            <div>${['sire','dam'].map((role,i)=>`<label><input type="checkbox" role="switch" name="broadcastPhotos" value="${role}" ${entry.winnerOnlyPhotos?.includes(role)?'':'checked'}><span>${i?'모':'부'}개체 사진</span></label>`).join('')}</div>
          </fieldset>
        </section>

        <label class="field" for="entry-note"><span>비고 <span class="optional">선택 · 40자, 최대 3줄</span></span><textarea id="entry-note" name="note" rows="3" aria-describedby="entry-note-count entry-note-hint" placeholder="개체 특징 등 추가로 알릴 내용">${esc(entry.note)}</textarea><small id="entry-note-count" class="entry-note-counter" aria-live="polite"></small><small id="entry-note-hint" class="entry-note-hint" role="status" hidden></small></label>
        <details class="entry-preview" id="entry-live-preview"><summary>등록한 사진과 정보 확인</summary><div id="entry-preview-body"></div></details>
        <p id="entry-error" class="inline-error" role="alert" tabindex="-1" hidden></p>
        <div class="form-actions"><button class="secondary" type="button" id="save-draft">${draft.reviewEdit?'수정 취소':'임시 저장'}</button><button class="primary" type="submit" id="submit-entry">${draft.reviewEdit?(entry.approved?'변경안 보내기':'수정 저장'):'검토 요청'}</button></div>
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
    $('entry-note').entryNoteField = window.EntryNotePolicy.bind($('entry-note'), { previous: standard?undefined:savedEntry ? savedEntry.note ?? '' : entry.version > 0 ? entry.note ?? '' : undefined, ...(standard?window.EntryNotePolicy.RTB_LIMITS:{}), counter: $('entry-note-count'), error: $('entry-note-hint'), onChange: result => { if (result.valid && $('entry-error').textContent === window.EntryNotePolicy.MESSAGE) errorAt('entry-error', ''); } });
    $('entry-form').addEventListener('input', () => { dirty = true; keepDraft(); renderEntryPreview(); });
    window.CreoMorphTemplate?.bind($('entry-morph'), $('entry-morph-controls'), {standard:state.entryRules?.morphStandard,selection:entry.morphSelection});
    if(standard){
      const form=$('entry-form'),basic=form.querySelector('[name="sex"]').closest('fieldset'),measurements=$('entry-weight').closest('.two-fields');
      form.classList.add('entry-form-compact');
      form.prepend(basic,measurements);
      const caption=$('content').querySelector('.entry-caption');
      caption.textContent=entry.lot||entry.code||(rtbProgram(currentEvent())?rtbDay(currentEvent(),true):currentEvent()?.name)||'RTB';
      $('content').querySelector('h1').after(caption);
      form.insertAdjacentHTML('afterbegin',`<section class="entry-air-copy" aria-labelledby="entry-air-title">
        <div class="air-top"><h2 id="entry-air-title"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2.5" y="4" width="19" height="14" rx="3"/><path d="M8 21h8M10 8l5 3-5 3z"/></svg>방송 표기</h2>
        <button type="button" id="entry-show-preview" aria-haspopup="dialog">P2 미리보기 <span aria-hidden="true">›</span></button></div>
        <output aria-live="polite" aria-atomic="true"><strong id="entry-air-morph"></strong><span id="entry-air-traits"></span><span id="entry-air-note" hidden></span></output>
      </section>`);
      $('entry-show-preview').onclick=()=>saveEntry(true);
      $('submit-entry').setAttribute('aria-haspopup','dialog');
      $('entry-weight').closest('label').querySelector('.optional').textContent='';
      $('entry-weight').placeholder='예) 28';
      $('entry-weight').insertAdjacentHTML('afterend','<span class="rtb-unit">g</span>');
      $('entry-hatch').closest('label').querySelector('.optional').textContent='';
      $('entry-morph').closest('section').querySelector('.optional').textContent='';
      $('entry-note').rows=3;$('entry-note').classList.add('entry-note-standard');
      const noteLabel=$('entry-note').closest('label');
      noteLabel.querySelector('.optional').textContent='한 줄 10자, 최대 3줄';
      noteLabel.querySelector('span').append($('entry-note-count'));
      $('entry-live-preview').hidden=true;
    }
    $('submit-entry').setAttribute('aria-haspopup','dialog');
    $('entry-form').onsubmit = event => { event.preventDefault(); saveEntry(true); };
    $('save-draft').onclick = () => draft.reviewEdit ? leave(backToList) : saveEntry(false);
    if($('entry-photo-input'))$('entry-photo-input').onchange = event => addEntryPhotos(event.target);
    renderEntryPhotos(); renderParents(); window.scrollTo(0, 0);
  }
  function renderEntryPreview() {
    const host = $('entry-preview-body');
    if (!host || !draft || typeof Store.information !== 'function') return;
    // Preview the current inputs, including unsaved changes to a submitted entry.
    // Stored submission/approval snapshots must not override the editor values.
    const current = { ...readDraft(), vendorId: Store.VENDOR, submission: null, approved: null };
    if($('entry-air-morph')){
      const copy=window.CreoMorphTemplate.broadcastCopy(current);
      $('entry-air-traits').textContent=copy.traits.join(' ');
      $('entry-air-morph').textContent=copy.morph;
      $('entry-air-morph').hidden=!copy.morph;
      $('entry-note').placeholder=copy.morph?'예) 먹이 반응 좋음':'예) 릴리화이트\n첫 산란 전';
      $('entry-air-note').textContent=copy.note;
      $('entry-air-note').hidden=!copy.note;
      return;
    }
    if(Store.live)return;
    const emptyPhoto = current.photoIds.length ? '' : `<div class="entry-preview-empty"><span>${camera}<br>개체 사진을 추가하면 여기에 보여요</span></div>`;
    const noParents = ['sire','dam','sibling','hatchling'].some(slot => parents().some(p => p.id === current[slot + 'Id'])) ? '' : '<p class="entry-preview-parent-empty">부·모·동배·해츨링을 연결하면 사진과 이름이 함께 보여요.</p>';
    const markup = emptyPhoto + renderInformation(current) + noParents;
    if (host.previewMarkup === markup) return;
    host.previewMarkup = markup; host.innerHTML = markup; images(host);
    host.querySelectorAll('[data-start]').forEach(button => button.onclick = () => openPhotos(current.photoIds, '개체 사진', Number(button.dataset.start)));
  }
  function readDraft() {
    if (!$('entry-form')) return draft;
    const form = new FormData($('entry-form'));
    for (const key of ['morph', 'sex', 'weight', 'hatchDate', 'note']) draft[key] = String(form.get(key) || '');
    if(state.entryRules?.morphStandard==='rtb-v1')draft.morphSelection=$('entry-morph').morphSelection||null;
    else delete draft.morphSelection;
    if(state.entryRules?.morphStandard==='rtb-v1')readReferenceDraft();
    draft.winnerOnlyPhotos=Array.from($('entry-form').querySelectorAll('[name="broadcastPhotos"]:not(:checked)'),input=>input.value);
    return draft;
  }
  async function saveEntry(submit, navigate = true) {
    if (busy || uploading) return false;
    if (draft?.reviewEdit && !submit) return false;
    readDraft();
    if(draft.referenceCandidate){
      draft.referenceActive='candidate';renderParents(false);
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
        draft.referenceActive=overLimit;renderParents(false);
        errorAt('reference-error','이름은 10자까지 입력해 주세요.');$('reference-name').focus();return false;
      }
      const pending=referenceSlots().find(slot=>state.media.find(m=>m.id===referenceValue(slot).photoId)?.pending);
      if(submit&&pending){draft.referenceActive=pending;renderParents(false);errorAt('entry-error','참고사진 업로드를 다시 시도해 주세요.');$('reference-retry')?.focus();return false;}
    }
    const noteValidation = $('entry-note').entryNoteField.validate();
    if (!noteValidation.valid) { errorAt('entry-error', noteValidation.message); $('entry-note').focus(); return false; }
    if(submit&&state.entryRules?.morphStandard==='rtb-v1'){
      const message=window.CreoMorphTemplate?.submissionError(draft)||(!window.CreoMorphTemplate?'모프 입력 화면을 다시 불러와 주세요.':'');
      if(message){errorAt('entry-error',message);if(message.startsWith('모프·헷 정보')||message.startsWith('비고')){$('entry-note').focus();}else ($('morph-source-review')?.querySelector('button')||$('entry-morph-controls').querySelector('button'))?.focus();return false;}
      if(draft.weight&&(!/^\d+(\.\d{1,2})?$/.test(draft.weight)||Number(draft.weight)<=0||Number(draft.weight)>1000)){errorAt('entry-error','체중은 0보다 크고 1,000g 이하로 입력해 주세요.');$('entry-weight').focus();return false;}
      if($('entry-hatch').validity&&!$('entry-hatch').validity.valid){errorAt('entry-error','해칭일을 다시 확인해 주세요.');$('entry-hatch').focus();return false;}
    }
    if (submit && Store.live) {
      if(!window.CreoEntryReview){errorAt('entry-error','미리보기를 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.');return false;}
      if (!await window.CreoEntryReview.confirmEntries({entry:structuredClone(draft),channelId:eventId,vendor:state.vendor,standard:state.entryRules?.morphStandard==='rtb-v1',
        parents:parents(),photoUrl,submitLabel:draft.approved?'변경안 보내기':draft.reviewEdit?'이대로 수정 저장':'이대로 검토 요청'}))return false;
    }
    busy = true; eventControls(); $('save-draft').disabled = $('submit-entry').disabled = true; errorAt('entry-error', '');
    try {
      if (submit) {
        ++profileSequence; profile = await profileApi(); profileEventId = eventId;
        if (!profileReady(profile)) { busy = false; openProfilePopup(true); return false; }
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
    $('photo-count').textContent = `${draft.photoIds.length} / 3`;
    $('entry-photos').innerHTML = draft.photoIds.map((id, index) => `<div class="photo-tile"><button class="photo-open" type="button" data-photo='${esc(JSON.stringify(draft.photoIds))}' data-photo-index="${index}" aria-label="개체 사진 ${index + 1} 크게 보기"><img data-media-id="${esc(id)}" alt="개체 사진 ${index + 1}"></button><button type="button" class="photo-remove" data-remove-photo="${esc(id)}" aria-label="개체 사진 ${index + 1} 제외">×</button></div>`).join('') + (draft.photoIds.length < 3 ? `<button class="photo-add" type="button" aria-label="출품 개체 사진 추가" id="add-photo" ${uploading ? 'disabled' : ''}>${camera}<span>${uploading ? '사진 준비 중…' : '출품 개체 사진'}</span></button>` : '');
    $('add-photo')?.addEventListener('click', () => $('entry-photo-input').click());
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
        const id = await send({ ...pending, entry: { ...pending.entry, note } });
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
      for (const url of info.photoUrls) { const id = await loadPhoto(url); if (id) photoIds.push(id); }
      for (const slot of ['sire', 'dam']) {
        const p = info[slot]; if (!p) continue;
        const existingParent = parents().find(x => x.sourceId === p.sourceId);
        mappedParents[slot] = existingParent || { ...p, id: uuid(), name: p.name || (slot === 'sire' ? '피들 부 개체' : '피들 모 개체'), photoId: p.imageUrl ? await loadPhoto(p.imageUrl) : '', version: 0 };
      }
      const id = await send({ type: 'import', entry: { ...blankEntry(), ...info, photoIds }, parents: mappedParents, media });
      dirty = false; $('import-dialog').close(); editEntry(entries().find(e => e.id === id));
      if (warnings.length) errorAt('photo-error', warnings[0]);
      toast('피들 정보를 가져왔어요');
    } catch (e) { errorAt('import-error', e.message); }
    finally { busy = false; $('import-submit').disabled = $('import-close').disabled = false; $('import-progress').textContent = ''; }
  }
  async function addEntryPhotos(input) {
    if (busy || uploading) return;
    const files = Array.from(input.files || []), room = 3 - draft.photoIds.length;
    input.value = ''; errorAt('photo-error', '');
    if (files.length > room) return errorAt('photo-error', `사진은 ${room}장 더 추가할 수 있어요. 다시 선택해 주세요.`);
    uploading = true; $('save-draft').disabled = $('submit-entry').disabled = true; renderEntryPhotos();
    try {
      for (const file of files) { const media = await compress(file); const id = await send({ type: 'media', media }); draft.photoIds.push(id); dirty = true; }
    } catch (e) { errorAt('photo-error', e.message); }
    finally { uploading = false; $('save-draft').disabled = $('submit-entry').disabled = false; renderEntryPhotos(); }
  }
  function renderParents(capture=true) {
    if(capture)keepDraft();
    const slots = ['sire', 'dam', 'sibling', 'hatchling'];
    if(state.entryRules?.morphStandard==='rtb-v1'){
      renderReferenceEditor();return;
    }
    const host=$('entry-parents');
    host.innerHTML='<div class="lineage-grid">'+slots.map(slot=>{
      const value=referenceValue(slot),label=slotLabel[slot],linked=draft[slot+'Id'];
      const pending=state.media.find(m=>m.id===value.photoId)?.pending;
      return `<div class="lineage-cell">
        <button type="button" data-upload-role="${slot}" aria-label="${label} 사진 ${value.photoId?'교체':'추가'}">
          ${value.photoId?`<img data-media-id="${esc(value.photoId)}" alt="">`:camera}
          <span><strong>${label}</strong>${value.photoId?'사진 교체':'사진 추가'}</span>
        </button>
        ${value.photoId?`<button type="button" data-clear-role="${slot}" class="photo-remove" aria-label="${label} 사진 제외">×</button>`:''}
        <input aria-label="${label} 이름" maxlength="10" placeholder="${label} 이름 (선택)" value="${esc(value.name)}" data-role-name="${slot}">
        <div class="lineage-links">
          <button type="button" class="text-button" data-pick-parent="${slot}">${linked?'다시 선택':'목록에서 선택'}</button>
          ${linked?`<button type="button" class="text-button" data-edit-parent="${slot}">수정</button><button type="button" class="text-button" data-unlink-parent="${slot}">해제</button>`:''}
          ${pending?`<button type="button" data-retry-role="${slot}">업로드 재시도</button>`:''}
        </div>
        ${value.morph?`<small>${esc(value.morph)}</small>`:''}
      </div>`;
    }).join('')+'</div><input type="file" hidden id="lineage-file" accept="image/jpeg,image/png,image/webp"><p id="reference-error" class="inline-error" role="alert" hidden></p>';
    const patch=(slot,changes)=>{draft.referenceDetails||={};draft.referenceDetails[slot]={...referenceValue(slot),...changes};dirty=true;keepDraft();};
    host.querySelectorAll('[data-role-name]').forEach(input=>input.oninput=()=>patch(input.dataset.roleName,{name:input.value}));
    host.querySelectorAll('[data-upload-role]').forEach(button=>button.onclick=()=>{if(uploading||busy)return;draft.referenceActive=button.dataset.uploadRole;$('lineage-file').click();});
    $('lineage-file').onchange=event=>uploadReferencePhoto(event.target.files?.[0],false);
    host.querySelectorAll('[data-clear-role]').forEach(button=>button.onclick=()=>{patch(button.dataset.clearRole,{photoId:''});renderParents();});
    host.querySelectorAll('[data-retry-role]').forEach(button=>button.onclick=()=>{draft.referenceActive=button.dataset.retryRole;retryReferencePhoto();});




    document.querySelectorAll('[data-pick-parent]').forEach(button => button.onclick = () => openParent(button.dataset.pickParent));
    document.querySelectorAll('[data-edit-parent]').forEach(button => button.onclick = () => openParent(button.dataset.editParent, true));
    document.querySelectorAll('[data-unlink-parent]').forEach(button => button.onclick = () => { draft[button.dataset.unlinkParent + 'Id'] = ''; if(draft.referenceDetails)delete draft.referenceDetails[button.dataset.unlinkParent]; dirty = true; renderParents(); });
    images($('entry-parents'));
    renderEntryPreview();
  }
  function referenceValue(slot){
    if(slot==='candidate')return draft.referenceCandidate;
    const p=draft.referencePending?.[slot]?.parent||parents().find(p=>p.id===draft[slot+'Id'])||{},v=draft.referenceDetails?.[slot]||p;
    return {name:v.name||'',morph:v.morph??v.description??p.morph??'',photoId:v.photoId??p.photoId??''};
  }
  function referenceSlots(){return ['sire','dam','sibling','hatchling'].filter(slot=>{const p=referenceValue(slot);return p.photoId||p.name||p.morph||draft.referenceAdded?.includes(slot);});}
  function readReferenceDraft(){
    const panel=$('reference-editor-panel');if(!panel)return;
    const key=panel.dataset.referenceKey,value={...referenceValue(key),name:$('reference-name').value,morph:$('reference-morph').value};
    if(key==='candidate')draft.referenceCandidate=value;
    else {draft.referenceDetails||={};draft.referenceDetails[key]=value;}
  }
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
  function renderReferenceEditor(){
    const slots=['sire','dam','sibling','hatchling'];
    if(draft.referencePending){draft.referenceDetails||={};for(const slot of Object.keys(draft.referencePending))draft.referenceDetails[slot]=referenceValue(slot);delete draft.referencePending;}
    const filled=referenceSlots(),keys=[...filled,...(draft.referenceCandidate?['candidate']:[])];
    const active=keys.includes(draft.referenceActive)?draft.referenceActive:keys[0]||'';draft.referenceActive=active;
    const host=$('entry-parents');host.className='parents reference-editor';
    const canAdd=!draft.referenceCandidate&&filled.length<slots.length;
    const tabs=keys.map(key=>{
      const p=referenceValue(key),label=key==='candidate'?'구분 선택':slotLabel[key];
      return `<button type="button" role="tab" id="reference-tab-${key}" data-reference-tab="${key}" aria-selected="${key===active}" aria-controls="reference-editor-panel" tabindex="${key===active?'0':'-1'}" aria-label="${esc(label+' '+p.name)}">${p.photoId?`<img data-media-id="${esc(p.photoId)}" alt="">`:camera}<span>${label}</span></button>`;
    }).join('');
    const add=canAdd?`<button type="button" id="reference-add" class="reference-add ${keys.length?'':'reference-add-empty'}" aria-label="참고사진 추가" ${uploading?'disabled':''}>${keys.length?'<span aria-hidden="true">＋</span>':camera}<span>${keys.length?'추가':'참고사진 추가'}</span></button>`:'';
    const roleOption=slot=>{
      const checked=slot===active,occupied=!checked&&filled.includes(slot);
      return `<label class="reference-role-option"><input type="radio" name="referenceRole" data-pick-role="${slot}" value="${slot}" ${checked?'checked':''}
        ${occupied?'disabled aria-label="'+slotLabel[slot]+' 이미 등록됨"':''}><span>${slotLabel[slot]}</span></label>`;
    };
    let panel='';
    if(active){
      const p=referenceValue(active),pending=state.media.find(m=>m.id===p.photoId)?.pending;
      panel=`<div id="reference-editor-panel" data-reference-key="${active}" role="tabpanel" aria-labelledby="reference-tab-${active}">
        <fieldset id="reference-role" class="reference-role-picker" ${busy||uploading?'disabled':''}>
          <legend>어떤 개체인가요?</legend>${slots.map(roleOption).join('')}
        </fieldset>
        <div class="reference-identity-row">
          <label class="reference-text-field" for="reference-name"><span>이름 · 최대 10자</span><input id="reference-name" maxlength="10" autocomplete="off" value="${esc(p.name)}" placeholder="예) 코튼"></label>
          <label class="reference-text-field" for="reference-morph"><span>정보 · 최대 60자</span><input id="reference-morph" maxlength="60" autocomplete="off" value="${esc(p.morph)}" placeholder="예) 6개월 때 모습"></label>
        </div>
        <div class="reference-tools"><button type="button" class="text-button" id="reference-change">${p.photoId?'사진 변경':'사진 추가'}</button>${pending?'<button type="button" class="text-button" id="reference-retry">업로드 재시도</button>':''}<button type="button" class="text-button" id="reference-remove">삭제</button></div>
      </div>`;
    }
    host.innerHTML=`<div class="reference-quick">${canAdd?slots.filter(key=>!filled.includes(key)).map(key=>`<button type="button" data-quick-role="${key}">＋ ${slotLabel[key]}</button>`).join(''):''}</div><div class="reference-strip">${tabs?`<div class="reference-items" role="tablist" aria-label="등록한 참고 정보">${tabs}</div>`:''}${add}</div>${panel}
      ${canAdd?'<button type="button" class="text-button" id="reference-text-only">사진 없이 입력</button>':''}
      <input type="file" id="reference-add-file" accept="image/jpeg,image/png,image/webp" hidden>
      <input type="file" id="reference-change-file" accept="image/jpeg,image/png,image/webp" hidden>
      <p id="reference-error" class="inline-error" role="alert" hidden></p>`;
    host.querySelectorAll('[data-quick-role]').forEach(b=>b.onclick=()=>{if(busy||uploading)return;readDraft();draft.referenceAdded=[...(draft.referenceAdded||[]),b.dataset.quickRole];draft.referenceActive=b.dataset.quickRole;renderParents(false);$('reference-change-file').click();});
    const switchTo=key=>{readDraft();draft.referenceActive=key;renderParents(false);$('reference-tab-'+key)?.focus();keepDraft();};
    host.querySelectorAll('[data-reference-tab]').forEach(button=>{button.onclick=()=>switchTo(button.dataset.referenceTab);button.onkeydown=event=>{const index=keys.indexOf(button.dataset.referenceTab),next=event.key==='ArrowRight'?keys[(index+1)%keys.length]:event.key==='ArrowLeft'?keys[(index+keys.length-1)%keys.length]:event.key==='Home'?keys[0]:event.key==='End'?keys.at(-1):'';if(next){event.preventDefault();switchTo(next);}};});
    if($('reference-role'))$('reference-role').onchange=event=>{
      const slot=event.target.dataset.pickRole;
      if(!slots.includes(slot)||slot===active||busy||uploading)return;
      readDraft();
      if(referenceSlots().includes(slot)){renderParents(false);errorAt('reference-error','이미 등록한 구분이에요. 다른 구분을 선택해 주세요.');return;}
      const value=referenceValue(active);draft.referenceDetails||={};
      if(active==='candidate')delete draft.referenceCandidate;
      else {draft[active+'Id']='';draft.referenceDetails[active]={name:'',morph:'',photoId:''};}
      draft.referenceAdded=[...(draft.referenceAdded||[]).filter(key=>key!==active&&key!==slot),slot];
      draft.referenceDetails[slot]=value;draft.referenceActive=slot;dirty=true;renderParents(false);
      if($('entry-error').textContent==='참고 사진 구분을 선택해 주세요.')errorAt('entry-error','');
      focusReferenceRole();keepDraft();
    };
    if($('reference-add'))$('reference-add').onclick=()=>{if(!busy&&!uploading)$('reference-add-file').click();};
    if($('reference-text-only'))$('reference-text-only').onclick=()=>{if(busy||uploading)return;readDraft();draft.referenceCandidate={name:'',morph:'',photoId:''};draft.referenceActive='candidate';dirty=true;renderParents(false);focusReferenceRole();keepDraft();};
    $('reference-add-file').onchange=event=>{if(event.target.files?.[0])uploadReferencePhoto(event.target.files[0],true);};
    $('reference-change-file').onchange=event=>{if(event.target.files?.[0])uploadReferencePhoto(event.target.files[0],false);};
    if($('reference-change'))$('reference-change').onclick=()=>{if(!busy&&!uploading)$('reference-change-file').click();};
    if($('reference-remove'))$('reference-remove').onclick=()=>{
      if(busy||uploading)return;readDraft();if(active==='candidate')delete draft.referenceCandidate;else {draft[active+'Id']='';draft.referenceDetails||={};draft.referenceDetails[active]={name:'',morph:'',photoId:''};}
      draft.referenceAdded=(draft.referenceAdded||[]).filter(key=>key!==active);
      dirty=true;renderParents(false);(host.querySelector('[aria-selected=true]')||$('reference-add'))?.focus();keepDraft();
    };
    if($('reference-retry'))$('reference-retry').onclick=()=>retryReferencePhoto();
    images(host);renderEntryPreview();
  }
  async function uploadReferencePhoto(file,adding){
    if(busy||uploading||!file)return;readDraft();const active=draft.referenceActive;
    if(adding&&(draft.referenceCandidate||referenceSlots().length>=4))return;
    uploading=true;eventControls();if($('reference-role'))$('reference-role').disabled=true;$('save-draft').disabled=$('submit-entry').disabled=true;let failure='';
    try{
      const photoId=await send({type:'media',media:await compress(file)});readDraft();
      if(adding){draft.referenceCandidate={name:'',morph:'',photoId};draft.referenceActive='candidate';}
      else if(active==='candidate')draft.referenceCandidate={...draft.referenceCandidate,photoId};
      else {draft.referenceDetails||={};draft.referenceDetails[active]={...referenceValue(active),photoId};draft.referenceActive=active;}
      dirty=true;if(state.media.find(m=>m.id===photoId)?.pending)failure='사진 업로드를 다시 시도해 주세요. 입력 내용은 유지돼요.';
    }catch(error){failure=error.message;}
    finally{uploading=false;eventControls();$('save-draft').disabled=$('submit-entry').disabled=false;renderParents(false);keepDraft();if(adding)focusReferenceRole();if(failure)errorAt('reference-error',failure);}
  }
  async function retryReferencePhoto(){
    if(busy||uploading)return;readDraft();const id=referenceValue(draft.referenceActive)?.photoId;if(!id)return;
    uploading=true;eventControls();$('save-draft').disabled=$('submit-entry').disabled=true;let failure='';
    try{await send({type:'retry-photo',id});}catch(error){failure=error.message;}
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
      else { draft[parentRole + 'Id'] = button.dataset.selectParent; if(draft.referenceDetails)delete draft.referenceDetails[parentRole]; dirty = true; renderParents(); $('parent-dialog').close(); }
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
    $('parent-form').oninput = () => { parentDirty = true; keepDraft(); };
    $('parent-form').onsubmit = async event => { event.preventDefault(); await saveParent(); };
    $('parent-photo-input').onchange = async event => {
      const file = event.target.files?.[0]; event.target.value = ''; if (!file || uploading) return;
      uploading = true; $('save-parent').disabled = true; errorAt('parent-error', '');
      try { parentDraft.photoId = await send({ type: 'media', media: await compress(file) }); parentDirty = true; renderParentPhoto(); }
      catch (e) { errorAt('parent-error', e.message); }
      finally { uploading = false; $('save-parent').disabled = false; }
    };
    renderParentPhoto(); $('parent-content').scrollTop = 0;
  }
  function renderParentPhoto() {
    keepDraft();
    $('parent-photo-editor').innerHTML = parentDraft.photoId ? `<div class="photo-tile"><button type="button" class="photo-open" data-photo='${esc(JSON.stringify([parentDraft.photoId]))}' data-photo-title="부모 사진" aria-label="부모 사진 크게 보기"><img data-media-id="${esc(parentDraft.photoId)}" alt="부모 사진"></button></div><div><button type="button" class="text-button" id="change-parent-photo">사진 변경</button><button type="button" class="text-button" id="remove-parent-photo">사진 제외</button></div>` : `<button type="button" class="photo-add" id="change-parent-photo">${camera}<span>사진 추가</span></button><span class="muted">사진은 나중에<br>추가해도 돼요</span>`;
    $('change-parent-photo').onclick = () => { if (!uploading) $('parent-photo-input').click(); };
    $('remove-parent-photo')?.addEventListener('click', () => { if (uploading) return; parentDraft.photoId = ''; parentDirty = true; renderParentPhoto(); });
    images($('parent-photo-editor'));
    if (state.media.find(media => media.id === parentDraft.photoId)?.pending) {
      const status = document.createElement('p'); status.className = 'inline-error'; status.setAttribute('role', 'status'); status.textContent = '사진 전송 대기 · 저장할 때 다시 전송해요'; $('parent-photo-editor').append(status);
    }
  }
  async function saveParent() {
    if (busy || uploading) return;
    for (const key of ['name', 'code', 'morph']) parentDraft[key] = $('parent-' + key).value.trim();
    const parentSex = document.querySelector('[name=parentSex]:checked'); if (parentSex) parentDraft.sex = parentSex.value;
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
      else { draft[parentRole + 'Id'] = id; if(draft.referenceDetails)delete draft.referenceDetails[parentRole]; dirty = true; renderParents(); $('parent-dialog').close(); toast('부모를 선택했어요'); }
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
        const content = `${p.photoId ? avatar(p.photoId) : ''}<span><b><span class="parent-label">${label}</span>${esc(p.name || p.code)}</b><small>${[p.code, p.morph].filter(Boolean).map(esc).join(' · ')}</small></span>${p.photoId ? '<span class="chevron" aria-hidden="true">›</span>' : ''}`;
        return p.photoId ? `<button type="button" class="detail-parent" data-photo='${esc(JSON.stringify([p.photoId]))}' data-photo-title="${label} · ${esc(p.name || p.code)}" aria-label="${label} ${esc(p.name || p.code)} 사진 크게 보기">${content}</button>` : `<div class="detail-parent">${content}</div>`;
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
    } else if (Store.live && role === 'vendor' && ['submitted','approved'].includes(entry.status) && currentEvent()?.entriesOpen) {
      $('detail-actions').hidden=false;
      $('detail-actions').innerHTML='<button type="button" class="secondary full" id="edit-review-entry">'+(entry.approved?'변경안 작성':'개체 수정')+'</button>';
      $('edit-review-entry').onclick=()=>{
        if(busy||uploading)return;
        const saved=Store.recovery?.read()?.entry;
        $('detail-dialog').close();
        editEntry(saved?.reviewEdit&&saved.id===entry.id?saved:entry);
        $('entry-morph').focus();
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
    event.preventDefault(); leave(() => { location.href = link.href; });
  });
  $('entry-event').onchange = event => {
    const requested = event.target.value, selected = entryProgramId(eventId); event.target.value = selected;
    if (requested === selected) return;
    leave(() => {
      if (Store.live) { location.href = pageUrl(section === 'profile' ? 'profile' : 'entries', requested); return; }
      eventId = requested;
      const url = new URL(location.href); url.searchParams.set('event', eventId); url.searchParams.delete('edit'); history.replaceState(null, '', url);
      eventControls(); if (section === 'profile') renderProfile(); else renderList();
    });
  };
  window.addEventListener('beforeunload', event => { if (dirty || profileDirty || parentDirty || uploading) { event.preventDefault(); event.returnValue = ''; } });
  window.addEventListener('pagehide', () => { for (const url of urls.values()) URL.revokeObjectURL(url); updates?.close(); });
  async function refreshParentInformation() {
    if (!state || busy || uploading) return;
    try {
      state = await Store.read();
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
        if (!saved || ['draft', 'changes_requested'].includes(saved.status) || recovered.entry?.reviewEdit === true) {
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
    } catch (e) { $('content').innerHTML = `<div class="entry-title"><h1>화면을 열 수 없어요</h1><p class="inline-error" role="alert">${esc(e.message)}</p><button type="button" class="primary" id="retry-entry">다시 시도</button></div>`; $('retry-entry').onclick = start; }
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
      profilePromptShown = false; try { localStorage.removeItem(profilePromptKey()); } catch {}
      dirty = profileDirty = parentDirty = false; renderList(); toast('출품 예시를 초기화했어요');
    }
    catch (e) { toast(e.message); }
  });
  await start();
})();
