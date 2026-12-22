(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const query = new URLSearchParams(location.search);
  const input = Object.fromEntries(['code','token','itemId','round','event','collection'].map(k => [k, query.get(k) || '']));
  const vendor = !input.collection && query.get('role') === 'vendor';
  const title = vendor ? '양도신고서' : '양수신고서';
  const other = vendor ? '낙찰자' : '출품업체';
  const endpoint = '/api/platform/' + (input.collection
    ? 'buyer-collection/' + encodeURIComponent(input.collection)
    : vendor ? 'vendor-checkout' : 'buyer-shipping') + '/transfer';
  const back = new URL(input.collection ? '/buyer-library.html' : vendor ? '/vendor-checkout.html' : '/buyer-shipping.html', location.origin);
  if (!input.collection) {
    for (const key of ['code','token','round','event']) if (input[key]) back.searchParams.set(key,input[key]);
    if (vendor && query.get('portal')) back.searchParams.set('portal',query.get('portal'));
    if (!vendor) back.hash = 'items';
  }
  $('back').href = back.href;
  $('back').textContent = input.collection ? '내 보관함' : vendor ? '낙찰·정산' : '내 개체';
  document.title = $('title').textContent = title;
  $('role-label').textContent = vendor ? '양도인 · 출품업체' : '양수인 · 낙찰자';
  $('name-label').textContent = vendor ? '상호 또는 성명' : '실명';
  $('address-label').textContent = vendor ? '업체 신고용 주소' : '신고용 주소';
  $('phone-help').textContent = vendor ? '로그인·알림 수신·낙찰자 문의 번호는 바뀌지 않아요.' : '알림톡이나 배송을 받을 번호는 바뀌지 않아요.';
  $('other-title').textContent = vendor ? '양수인 · 낙찰자' : '양도인 · 출품업체';
  $('document-title').textContent = title + ' PDF';

  const canvas = $('signature'), ctx = canvas.getContext('2d');
  ctx.lineWidth = 4.5;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = '#141820';
  let data, csrf = '', busy = '', editingSignature = false, hasInk = false, stroke;
  let lastRequest, previewRevision, blobUrl, reviewVersion, editingRegistered = false;
  const fields = () => Object.fromEntries(['name','phone','address'].map(k => [k,$(k).value.trim()]));
  const restored = new Set();
  const dirty = () => editingSignature || hasInk || restored.size > 0 || (!vendor && $('remember').checked !== !!data.remember)
    || Object.entries(fields()).some(([key,value]) => value !== (data.profile[key] || ''));
  const pdfUrl = revision => endpoint + '/pdf?' + new URLSearchParams({...input, revision});
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const row = (label,value) => '<dt>' + label + '</dt><dd>' + esc(value) + '</dd>';
  const partyRows = (p,isVendor) => p ? row(isVendor ? '상호·성명' : '이름',p.name) + (isVendor && p.permitNumber ? row('야생동물 영업허가번호',p.permitNumber) : '') + row('연락처',window.CreoContactNumber.format(p.phone)) + row('주소',p.address) : '';
  const phoneValid = window.CreoContactNumber.valid;
  function profileIssue(p) {
    if (!p.name?.trim()) return ['name',vendor ? '상호 또는 성명을 입력해 주세요.' : '낙찰자 본인의 실명을 입력해 주세요.'];
    if (p.name.length > 30) return ['name','상호 또는 성명은 30자 이내로 입력해 주세요.'];
    if (!phoneValid(p.phone) || p.phone.length > 24) return ['phone','지역번호를 포함한 연락처를 확인해 주세요.'];
    if (!p.address?.trim()) return ['address','신고용 주소를 입력해 주세요.'];
    if (p.address.length > 100) return ['address','신고용 주소를 100자 이내로 줄여 주세요.'];
    return null;
  }
  function restorableFields() {
    return (data.profileOverrides || []).filter(k => data.registeredProfile?.[k]);
  }
  function updateDraftSummary() {
    $('draft-summary').textContent = $('details').open ? '작성일·용도·양도 사유'
      : [$('date').value || '작성일 미입력',$('purpose').value.trim() || '용도 미입력',$('reason').value.trim() || '사유 미입력'].join(' · ');
    $('details-action').textContent = $('details').open ? '접기' : '수정';
  }
  function toggleWorkflow(expanded) {
    $('workflow').hidden = data.readOnly || !expanded;
    $('reissue').setAttribute('aria-expanded', String(expanded));
    $('reissue').textContent = expanded ? '작성 화면 접기' : '새 버전 작성';
  }
  $('reissue').onclick = () => toggleWorkflow($('workflow').hidden);
  $('details').ontoggle = updateDraftSummary;
  $('details').addEventListener('invalid',() => { $('details').open = true; },true);

  function request(body) {
    const key = JSON.stringify(body);
    if (lastRequest?.key !== key) lastRequest = {key,id:CreoCheckoutClient.requestId()};
    return {...body, requestId:lastRequest.id};
  }
  async function api(url, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(url, {
        method: body ? 'POST' : 'GET', cache:'no-store', credentials:'same-origin', signal:controller.signal,
        ...(body ? {
          headers:{'Content-Type':'application/json',...(csrf ? {'X-Buyer-CSRF':csrf} : {})},
          body:JSON.stringify({...input,...request(body)})
        } : {})
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw Object.assign(Error(result.error || '처리하지 못했어요. 다시 시도해 주세요.'), {status:response.status,filingLogin:result.filingLogin});
      }
      if (url.startsWith(endpoint + '/pdf?')) {
        const pdf = await response.blob();
        if (pdf.type !== 'application/pdf' || !pdf.size) throw Error('PDF 파일을 다시 불러와 주세요.');
        return pdf;
      }
      const result = await response.json();
      if (body) lastRequest = null;
      return result;
    } catch (error) {
      if (error.name === 'AbortError') throw Error('연결이 늦어지고 있어요. 다시 시도해 주세요.');
      if (error instanceof TypeError) throw Error('인터넷 연결을 확인하고 다시 시도해 주세요.');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  function flags() {
    $('close-review').disabled = $('create').disabled = $('retry-preview').disabled = !!busy;
    $('signature-consent').disabled = $('reload').disabled = $('refresh-review').disabled = !!busy;
    $('create').textContent = busy === 'create' ? 'PDF 만드는 중…' : '서명한 PDF 만들기';
    if (!data) return;
    const locked = !!busy || data.readOnly;
    const same = $('same').checked, savedInk = !!data.signature && !editingSignature;
    const canSummarize = (vendor || data.hasReusable) && !data.profileSaved && !profileIssue(data.profile);
    const summary = same || (canSummarize && !editingRegistered);
    const ready = data.ready && same && savedInk && !dirty();
    $('reissue').disabled = !!busy;
    $('preview-existing').disabled = !!busy;
    $('issued-revision').disabled = !!busy;
    $('same').disabled = locked || !data.profileSaved;
    $('profile-title').textContent = vendor ? '업체 신고 정보' : '내 신고 정보';
    $('edit-registered').hidden = !canSummarize;
    $('edit-registered').disabled = locked;
    $('edit-registered').setAttribute('aria-expanded', String(editingRegistered));
    $('edit-registered').textContent = editingRegistered ? '수정 취소' : '정보 수정';
    $('profile-fields').disabled = locked || summary;
    $('profile-fields').hidden = summary;
    $('saved-fields').hidden = !summary;
    $('restore-registration').hidden = !vendor || !restorableFields().length;
    $('restore-phone').hidden = !vendor || !data.registeredProfile?.phone ||
      ($('phone').value === data.registeredProfile.phone && !restorableFields().includes('phone'));
    $('use-recent').hidden = !data.reusableProfile;
    $('profile-help').hidden = same;
    $('profile-help').textContent = !vendor
      ? summary ? '지난번에 저장한 내 정보예요. 이번 거래에 사용할 내용을 확인해 주세요.'
        : '수령인이 닉네임이거나 다른 사람이라면 본인 실명으로 바꿔 주세요.'
      : !summary ? '양도 신고에 사용할 상호, 연락처와 주소를 확인해 주세요.'
        : data.registrationChanged ? '업체 정보가 바뀌었어요. 신고에 사용할 내용을 확인해 주세요.'
          : '연락처나 주소가 다르면 신고서용으로만 바꿀 수 있어요.';
    const issue = vendor && !summary && profileIssue(fields());
    if (issue) $('profile-help').textContent = issue[1];
    $('saved-signature').hidden = !savedInk;
    $('signature-editor').hidden = savedInk;
    $('edit-signature').hidden = !data.signature;
    $('edit-signature').textContent = editingSignature ? '기존 서명으로 복원' : '다시 서명';
    $('edit-signature').disabled = $('signature-file').disabled = $('refresh-other').disabled = locked;
    $('clear-signature').disabled = locked || !hasInk;
    $('save').hidden = $('sharing').hidden = (same && savedInk && !dirty()) || data.readOnly;
    $('save').disabled = $('reload-profile').disabled = $('remember').disabled = locked;
    const signing = same && data.profileSaved;
    $('share-details').hidden = $('share-terms').hidden = signing;
    $('save').setAttribute('aria-describedby', signing ? 'reuse-help' : 'share-target share-terms reuse-help');
    $('save').textContent = busy === 'save' ? '저장 중…' : signing ? '내 서명 저장' : '정보 제공에 동의하고 저장';
    $('reuse-unchanged').hidden = !data.reusableUntil || $('remember').checked;
    $('forget').disabled = locked;
    $('document-section').hidden = !ready;
    $('document-fields').disabled = locked;
    $('review').disabled = locked || !ready;
    $('review').textContent = data.document ? '새 신고서 내용 확인' : '신고 내용 확인';
    $('review').className = 'primary';
    $('refresh-other').textContent = busy === 'refresh' ? '확인 중…' : '상태 새로고침';
  }
  function setBusy(action) { busy = action; flags(); }
  function profileError(text = '', stale = false) {
    $('error').textContent = text;
    $('error-wrap').hidden = !text;
    $('reload-profile').hidden = !stale;
    if (text) { $('status').textContent = ''; $('error').focus(); }
  }
  function changed() {
    profileError();
    $('status').textContent = '';
    flags();
  }
  function clearCanvas() {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    hasInk = false;
    stroke = null;
  }
  function restoreFields() {
    restored.clear();
    for (const k of ['name','phone','address']) {
      $(k).value = data.profile[k] || '';
      $(k).setCustomValidity('');
    }
  }
  const version = $('issued-revision');
  function selectRevision() {
    const latest = data.document;
    const selected = Number(version.value);
    $('existing').href = pdfUrl(selected);
    $('existing').download = title + '_' + data.item.id + '_v' + selected + '.pdf';
    // Only the most recent snapshot carries a date in the summary response.
    const date = selected === latest.revision && latest.revision > 1 ? latest.date + ' 작성 · ' : '';
    $('issued-help').textContent = date + (data.readOnly
      ? '보관된 거래예요. 작성한 신고서만 확인할 수 있어요.'
      : '작성 당시 정보와 서명이 담긴 PDF예요. 관할 기관에 직접 제출해 주세요.');
  }
  version.onchange = selectRevision;
  function renderVersions(latest) {
    $('document-date').hidden = latest.revision > 1;
    $('document-date').textContent = latest.date + ' · 버전 ' + latest.revision;
    version.hidden = latest.revision === 1;
    if (version.options.length !== latest.revision) {
      version.replaceChildren();
      for (let n = latest.revision; n >= 1; n--) {
        version.add(new Option('버전 ' + n + (n === latest.revision ? ' (최신)' : ''),String(n)));
      }
    }
    selectRevision();
  }
  function render(next, {keepProfile = false, keepDraft = false} = {}) {
    data = next;
    $('item').textContent = data.item.name;
    $('item-details').textContent = [data.item.vendorName,data.item.morph].filter(Boolean).join(' · ');
    if (data.sharing) {
      const {recipient,lots} = data.sharing;
      $('share-target').textContent = (recipient===other ? other : other+' '+recipient) + ' · 대상 ' + lots.length + '마리 확인';
      $('share-lots').textContent = lots.join(' · ');
    }
    $('defaults').hidden = !data.reusableUntil || data.readOnly;
    if (!$('defaults').hidden) $('auto-until').textContent = '자동 입력 만료 예정일은 '+
      new Date(data.reusableUntil).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'long'})+'이에요.';
    $('forget-status').textContent = '';
    $('reissue').hidden = !data.document || data.readOnly;
    toggleWorkflow(!data.document || (keepDraft && !$('workflow').hidden));
    $('issued').hidden = $('existing').hidden = !data.document;
    if (data.document) renderVersions(data.document);
    if (!keepProfile) {
      restoreFields();
      clearCanvas();
      editingSignature = editingRegistered = false;
      $('remember').checked = !!data.remember;
      $('share-details').open = false;
      $('same-label').hidden = !data.profileSaved;
      $('same').checked = data.profileSaved;
      $('saved-fields').innerHTML = partyRows(data.profile,vendor);
      if (data.signature) $('saved-signature').src = data.signature;
      else $('saved-signature').removeAttribute('src');
      profileError();
    }
    $('counterparty').innerHTML = partyRows(data.counterparty,!vendor);
    $('counterparty').hidden = !data.counterparty;
    $('waiting').textContent = data.counterparty ? '' : (vendor?'낙찰자가':'출품업체가') + ' 이 거래에 정보를 제공하면 PDF를 만들 수 있어요.';
    $('refresh-error').textContent = '';
    if (!keepDraft) {
      const now = new Date();
      $('date').value = data.document?.date || new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
      $('purpose').value = data.document?.purpose || '반려 사육';
      $('reason').value = data.document?.reason || '매매';
      $('species-confirm').checked = false;
      $('details').open = false;
    }
    updateDraftSummary();
    $('content').hidden = false;
    flags();
  }

  async function load(action = 'load') {
    if (busy) return;
    setBusy(action);
    const refresh = action === 'refresh';
    $('load-error').hidden = true;
    $('owner-login').hidden = true;
    $('loading').hidden = !!data;
    $('status').textContent = '';
    try {
      if (input.collection) {
        const session = await api('/api/platform/buyer-account/session');
        if (!session.authenticated) throw Error('내 보관함에 다시 로그인해 주세요.');
        csrf = session.csrfToken;
      }
      const next = await api(endpoint + '?' + new URLSearchParams(input));
      const keepProfile = refresh && !next.readOnly && (dirty() || editingRegistered || (data.profileSaved && !$('same').checked));
      if (keepProfile && (data.profileRevision !== next.profileRevision || data.registrationVersion !== next.registrationVersion)) {
        profileError('다른 화면에서 내 정보가 바뀌었어요. 다시 불러오면 지금 입력한 내용은 사라져요.',true);
        return;
      }
      render(next,{keepProfile,keepDraft:action !== 'load'});
      if (refresh && data.counterparty) $('waiting').textContent = other + '의 최신 정보를 불러왔어요.';
    } catch (error) {
      if (refresh) {
        $('refresh-error').textContent = error.message;
        $('refresh-error').focus();
      } else {
        $('load-error').hidden = false;
        const message = $('load-error').querySelector('p');
        message.textContent = error.message;
        if (vendor && error.status===403 && error.filingLogin) {
          const login = $('owner-login');
          login.hidden = false;
          login.onclick = () => {
            const company = error.filingLogin;
            const target = new URL('/vendor-access.html',location.origin);
            if(typeof company==='string'){
              target.searchParams.set('company',company);
              target.searchParams.set('section','profile');
            }
            // Only keep the short link and item selection, never party details,
            // signatures, a caller-supplied return URL or a long login token.
            if (/^[\w-]{8,24}$/.test(input.code)) {
              try {
                const {code,itemId,event,round} = input;
                sessionStorage.setItem('creo-filing-return',JSON.stringify({company,code,itemId,event,round,until:Date.now()+600000}));
                target.searchParams.set('section','filing');
              } catch { /* Continue to owner settings if tab storage is disabled. */ }
            }
            location.assign(target);
          };
        }
        message.focus();
      }
    } finally {
      $('loading').hidden = true;
      setBusy('');
    }
  }
  $('reload').onclick = () => load(data ? 'replace' : 'load');
  $('reload-profile').onclick = () => load('replace');
  if (window.CreoTransferAddress && $('address-search')) {
    $('address-search').hidden = false;
    $('address-search').onclick = () => window.CreoTransferAddress.open($('address'));
  }
  $('refresh-other').onclick = () => load('refresh');
  $('same').onchange = () => {
    if ($('same').checked) restoreFields();
    changed();
  };
  $('edit-registered').onclick = () => {
    editingRegistered = !editingRegistered;
    if (!editingRegistered) restoreFields();
    changed();
  };
  function useCompany(keys) {
    for (const k of keys) {
      restored.add(k);
      $(k).value = data.registeredProfile[k];
      $(k).setCustomValidity('');
    }
    changed();
    $('status').textContent = keys.length === 1 && keys[0] === 'phone' ? '연락처만 업체 번호로 불러왔어요.' : '업체 정보를 불러왔어요. 저장하면 신고서에 적용돼요.';
  }
  $('restore-registration').onclick = () => useCompany(restorableFields());
  $('restore-phone').onclick = () => useCompany(['phone']);
  $('use-recent').onclick = () => {
    restored.clear();
    for (const k of ['name','phone','address']) {
      $(k).value = data.reusableProfile[k] || '';
      $(k).setCustomValidity('');
    }
    changed();
  };
  $('remember').onchange = changed;
  $('forget').onclick = async () => {
    if (busy || data.readOnly || !data.reusableUntil) return;
    const status = $('forget-status');
    if (dirty()) {
      status.textContent = '수정 중인 신고 정보를 먼저 저장하거나 수정을 취소해 주세요.';
      status.focus();
      return;
    }
    setBusy('forget');
    try {
      const next = await api(endpoint,{action:'forget',confirmForget:true,expectedRevision:data.profileRevision});
      render(next,{keepDraft:true});
      $('defaults').open = false;
      status.textContent = '자동 입력 정보를 삭제했어요. 이미 제공한 정보와 발급본은 유지돼요.';
    } catch (error) {
      status.textContent = error.message;
    } finally { setBusy(''); status.focus(); }
  };
  $('profile-fields').oninput = e => { restored.delete(e.target.id); e.target.setCustomValidity(''); changed(); };

  function point(event) {
    const r = canvas.getBoundingClientRect();
    return {x:(event.clientX-r.left)*canvas.width/r.width, y:(event.clientY-r.top)*canvas.height/r.height};
  }
  canvas.onpointerdown = e => {
    if (busy || data.readOnly || stroke || e.button !== 0) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    stroke = {id:e.pointerId,last:point(e)};
  };
  canvas.onpointermove = e => {
    if (stroke?.id !== e.pointerId || busy) return;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(stroke.last.x,stroke.last.y);
    ctx.lineTo(p.x,p.y);
    ctx.stroke();
    stroke.last = p;
    if (!hasInk) { hasInk = true; changed(); }
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (stroke?.id === e.pointerId) stroke = null;
  };
  $('edit-signature').onclick = () => {
    clearCanvas();
    editingSignature = !editingSignature;
    changed();
  };
  $('clear-signature').onclick = () => { clearCanvas(); changed(); };
  $('signature-file').onchange = async () => {
    const file = $('signature-file').files[0];
    $('signature-file').value = '';
    if (!file || busy) return;
    if (file.size > 5*1024*1024) return profileError('서명 이미지는 5MB 이하로 선택해 주세요.');
    setBusy('image');
    try {
      const img = await createImageBitmap(file);
      const ratio = Math.min(canvas.width/img.width,canvas.height/img.height);
      clearCanvas();
      ctx.drawImage(img,(canvas.width-img.width*ratio)/2,(canvas.height-img.height*ratio)/2,img.width*ratio,img.height*ratio);
      img.close();
      hasInk = true;
      changed();
      $('status').textContent = '선택한 서명을 확인한 뒤 저장해 주세요.';
    } catch {
      profileError('이미지를 읽지 못했어요. PNG 또는 JPG로 다시 선택해 주세요.');
    } finally { setBusy(''); }
  };
  function invalid(id,message) {
    if ($('details').contains($(id))) $('details').open = true;
    $(id).setCustomValidity(message);
    $(id).reportValidity();
  }
  function signaturePng() {
    // Textured photos can exceed the API's encoded PNG limit even when under 5 MB.
    let png = canvas.toDataURL('image/png');
    for (const width of [600,450,320]) {
      if (png.length <= 350000) break;
      const scaled = document.createElement('canvas');
      scaled.width = width;
      scaled.height = Math.round(width * canvas.height / canvas.width);
      scaled.getContext('2d').drawImage(canvas,0,0,width,scaled.height);
      png = scaled.toDataURL('image/png');
    }
    return png;
  }
  $('profile-form').onsubmit = async e => {
    e.preventDefault();
    if (busy || data.readOnly || $('save').hidden) return;
    const profile = fields();
    const issue = profileIssue(profile);
    if (issue) return invalid(...issue);
    const signing = data.profileSaved && $('same').checked;
    if (!hasInk && (editingSignature || (signing && !data.signature))) {
      return profileError(editingSignature ? '다시 서명하거나 기존 서명을 복원해 주세요.' : '서명 칸에 직접 그리거나 서명 이미지를 선택해 주세요.');
    }
    setBusy('save');
    profileError();
    $('status').textContent = '';
    try {
      const next = await api(endpoint, {
        action:'profile', profile, expectedRevision:data.profileRevision,
        shareConfirmed:true,sharingVersion:data.sharing.version,
        ...(signing ? {signatureOnly:true,sourceVersion:data.sourceVersion} : {}),
        remember:$('remember').checked,
        ...(vendor ? {registrationVersion:data.registrationVersion,restoreFields:[...restored]} : {}),
        ...(hasInk ? {signature:signaturePng()} : {})
      });
      render(next,{keepDraft:true});
      $('status').textContent = signing ? '내 서명을 저장했어요.' : data.signature
        ? '이번 거래에 제공할 정보와 내 서명을 저장했어요.' + (data.remember ? ' 다음에는 자동으로 채워져요.' : '')
        : '상대에게 제공할 신고 정보를 저장했어요. 내 PDF를 만들려면 서명을 추가해 주세요.';
      $('status').focus();
    } catch (error) {
      const stale = error.status === 409;
      profileError(error.message + (stale ? ' 다시 불러오면 지금 입력한 내용은 사라져요.' : ''),stale);
    } finally { setBusy(''); }
  };

  const dialog = $('review-dialog');
  function checkReviewScroll() {
    const body = $('review-body');
    const scrollable = dialog.open && !body.hidden && body.scrollHeight > body.clientHeight + 1;
    $('show-signature').hidden = !scrollable;
    body.tabIndex = scrollable ? 0 : -1;
  }
  window.addEventListener('resize',checkReviewScroll);
  $('show-signature').onclick = () => {
    $('review-body').scrollTop = $('review-body').scrollHeight;
    $('review-signed').focus();
  };
  function showDialog(heading, result) {
    $('review-title').textContent = heading;
    $('review-body').hidden = $('confirm-form').hidden = result;
    $('pdf-result').hidden = !result;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    $('review-body').scrollTop = 0;
    checkReviewScroll();
    $('review-title').focus();
  }
  $('document-fields').oninput = e => e.target.setCustomValidity('');
  $('document-form').onsubmit = e => {
    e.preventDefault();
    if (busy || $('review').disabled) return;
    if (!$('purpose').value.trim()) return invalid('purpose','사육 용도를 입력해 주세요.');
    if (!$('reason').value.trim()) return invalid('reason','양도 사유를 입력해 주세요.');
    reviewVersion = data.sourceVersion;
    $('review-body').innerHTML =
      '<h3>양도인 · 출품업체</h3><div><dl>' + partyRows(vendor ? data.profile : data.counterparty,true) + '</dl></div>' +
      '<h3>양수인 · 낙찰자</h3><div><dl>' + partyRows(vendor ? data.counterparty : data.profile,false) + '</dl></div>' +
      '<h3>신고 내용</h3><dl>' + row('개체',data.item.name) + row('종·수량','크레스티드게코 1마리') +
      row('작성일',$('date').value) + row('용도',$('purpose').value.trim()) + row('양도 사유',$('reason').value.trim()) + '</dl>' +
      '<h3 id="review-signed" tabindex="-1">신고인 ' + esc(data.profile.name) + '</h3><img src="' + esc(data.signature) + '" alt="이번 신고서에 사용할 내 서명">';
    $('signature-consent').checked = false;
    $('create-error').textContent = '';
    $('refresh-review').hidden = true;
    $('create').hidden = false;
    showDialog(title + ' 확인',false);
  };

  function clearPreview() {
    $('pdf-preview').removeAttribute('src');
    $('download').removeAttribute('href');
    $('open-pdf').removeAttribute('href');
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = '';
  }
  async function preview(revision) {
    setBusy('preview');
    previewRevision = revision;
    clearPreview();
    $('preview-error').textContent = '';
    $('pdf-status').textContent = '버전 ' + revision + ' · PDF를 불러오는 중…';
    $('retry-preview').hidden = $('open-pdf').hidden = $('pdf-preview').hidden = true;
    $('download').href = pdfUrl(revision);
    showDialog(title + ' PDF',true);
    try {
      const pdf = await api(pdfUrl(revision));
      blobUrl = URL.createObjectURL(pdf);
      $('pdf-preview').src = $('download').href = $('open-pdf').href = blobUrl;
      $('download').download = title + '_' + data.item.id + '_v' + revision + '.pdf';
      $('open-pdf').hidden = false;
      $('pdf-preview').hidden = navigator.pdfViewerEnabled === false;
      $('pdf-status').textContent = '버전 ' + revision + ' · PDF를 확인하고 관할 기관에 직접 제출해 주세요.';
    } catch (error) {
      $('pdf-status').textContent = '버전 ' + revision + ' · 신고서는 저장됐어요.';
      $('preview-error').textContent = [401,403,404].includes(error.status)
        ? error.message : '미리보기를 열지 못했어요. 다시 보거나 PDF를 내려받아 주세요.';
      $('retry-preview').hidden = false;
    } finally { setBusy(''); }
  }
  $('preview-existing').onclick = () => preview(Number(version.value));
  $('retry-preview').onclick = () => preview(previewRevision);
  $('confirm-form').onsubmit = async e => {
    e.preventDefault();
    if (busy || $('create').hidden || !reviewVersion) return;
    setBusy('create');
    $('create-error').textContent = '';
    try {
      const next = await api(endpoint, {
        action:'create',date:$('date').value,scientificName:'Correlophus ciliatus',
        purpose:$('purpose').value.trim(),reason:$('reason').value.trim(),
        sourceVersion:reviewVersion,useSignature:$('signature-consent').checked
      });
      render(next);
      $('status').textContent = '';
      // A successful create is final. Retrying preview must fetch that revision without a second POST.
      await preview(next.issuedRevision || next.document.revision);
    } catch (error) {
      if (error.status === 409) {
        $('create').hidden = true;
        $('refresh-review').hidden = false;
      }
      $('create-error').textContent = error.message;
      $('create-error').focus();
    } finally { setBusy(''); }
  };
  $('refresh-review').onclick = () => { dialog.close(); load('refresh'); };
  dialog.oncancel = e => { if (busy) e.preventDefault(); };
  $('close-review').onclick = () => { if (!busy) dialog.close(); };
  dialog.onclose = () => {
    if (dialog.open) return;
    if (!$('pdf-result').hidden) $('existing').focus();
    $('review-body').replaceChildren();
    reviewVersion = null;
    clearPreview();
  };
  window.addEventListener('pagehide',() => {
    dialog.close();
    clearPreview();
    clearCanvas();
    data = lastRequest = null;
    csrf = '';
    $('saved-signature').removeAttribute('src');
    $('existing').removeAttribute('href');
    version.replaceChildren();
    $('profile-form').reset();
    $('document-form').reset();
    for (const id of ['saved-fields','counterparty','review-body','status','share-target','share-lots']) $(id).replaceChildren();
    $('content').hidden = true;
  });
  window.addEventListener('pageshow',e => { if (e.persisted) load(); });
  load();
})();
