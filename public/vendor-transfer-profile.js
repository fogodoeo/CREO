(() => {
  'use strict';
  // Mount only on demand. No personal data in the shared checkout model,
  // attributes, URL, draft storage, clipboard, analytics or background polling.
  const fields = [
    { key:'name', label:'상호 또는 성명', type:'text', max:30 },
    { key:'phone', label:'신고용 연락처', type:'tel', max:24 },
    { key:'address', label:'신고용 주소', type:'textarea', max:100 }
  ];
  function fieldMarkup({key,label,type,max}) {
    const prefix = 'vtp-' + key;
    const input = type === 'textarea' ? '<textarea rows="2"' : '<input type="'+type+'"';
    return '<div class="vtp-field">' +
      '<div class="vtp-row"><label for="'+prefix+'">'+label+'</label>'+
      (key==='address'?'<button type="button" data-search hidden>주소 검색</button>':'')+
      '<label class="vtp-option"><input type="checkbox" id="'+prefix+'-own" aria-label="'+label+' 따로 입력" aria-controls="'+prefix+'">따로 입력</label></div>'+
      '<p id="'+prefix+'-default"></p>'+input+' id="'+prefix+'" autocomplete="off" maxlength="'+max+'" aria-describedby="'+prefix+'-default" required disabled hidden>'+
      (type==='textarea'?'</textarea>':'')+'</div>';
  }
  const markup = '<div class="vtp-head"><h2 id="vtp-title">양도·양수 신고 정보</h2>'+
    '<button type="button" data-close>닫기</button></div>'+
    '<p class="vtp-copy" id="vtp-help">양도인 정보예요. 빈칸과 업체 정보에서 달라진 항목만 입력하세요. 로그인·알림 번호는 그대로예요.</p>'+
    '<form autocomplete="off" hidden><fieldset>'+fields.map(fieldMarkup).join('')+
    '<div class="vtp-provision"><strong>낙찰자에게 제공되는 정보</strong>'+
    '<p class="vtp-copy" id="vtp-terms"></p><p class="vtp-copy">동의를 거부할 수 있어요. 이 경우 신고 정보를 등록할 수 없어요. 자동 입력 정보는 마지막 사용 후 1년간 보관해요.</p>'+
    '<p class="vtp-change" hidden></p></div></fieldset></form>'+
    '<details data-manage hidden><summary>자동 입력 관리</summary>'+
    '<p class="vtp-copy" id="vtp-forget-help">다음 거래에 쓸 정보와 서명만 삭제해요. 업체 등록 정보, 상대에게 제공한 정보와 발급한 PDF는 그대로 남아요.</p>'+
    '<button type="button" data-forget aria-describedby="vtp-forget-help">자동 입력 정보 삭제</button></details>'+
    '<p role="status" class="vtp-status" tabindex="-1"></p><p role="alert" class="vtp-error" tabindex="-1" hidden></p>'+
    '<div class="vtp-actions"><button type="button" data-refresh hidden>다시 불러오기</button>'+
    '<button type="submit" data-save aria-describedby="vtp-terms" hidden>제공에 동의하고 등록</button></div>';
  function open({opener,request,onSaved}) {
    if (typeof request !== 'function' || document.querySelector('dialog.vendor-transfer-profile')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'vendor-transfer-profile';
    dialog.setAttribute('aria-labelledby','vtp-title');
    dialog.setAttribute('aria-describedby','vtp-help');
    dialog.innerHTML = markup;
    document.body.append(dialog);
    const el = sel => dialog.querySelector(sel);
    const form = el('form'), submit = el('[data-save]'), cancel = el('[data-close]'), reload = el('[data-refresh]');
    const status = el('[role="status"]'), problem = el('[role="alert"]');
    form.id = 'vendor-transfer-preferences';
    submit.setAttribute('form',form.id);
    let loaded, busy = '', pending, baseline, updated=false;
    const controls = fields.map(({key})=>({
      key, choice:el('#vtp-'+key+'-own'), input:el('#vtp-'+key), display:el('#vtp-'+key+'-default')
    }));
    const preferences = () => Object.fromEntries(controls.filter(c=>c.choice.checked).map(c=>[c.key,c.input.value.trim()]));
    const selection = () => JSON.stringify(preferences());
    function sync() {
      cancel.disabled = busy === 'save' || busy === 'forget';
      el('fieldset').disabled = reload.disabled = !!busy;
      const changed = selection()!==baseline;
      const registered = loaded?.registeredForSales && !changed && !loaded.publishedProfile;
      submit.disabled = !!busy || !loaded || !!registered;
      el('[data-forget]').disabled = !!busy || !loaded || changed;
      submit.textContent = busy==='save'?'저장 중…':registered?'등록 완료':'제공에 동의하고 등록';
    }
    function displayControl(c) {
      const v = c.key==='phone' ? window.CreoContactNumber.format(loaded.registeredProfile.phone) : loaded.registeredProfile[c.key];
      c.input.hidden = c.input.disabled = !c.choice.checked;
      c.choice.closest('label').hidden = !v;
      c.display.hidden = !v;
      c.display.textContent = c.choice.checked ? (v?'업체 등록값 · '+v:'') : v;
      c.display.classList.toggle('vtp-copy', c.choice.checked || !v);
      if(c.key==='address'){
        el('[data-search]').hidden = c.input.hidden || !window.CreoTransferAddress;
        c.input.placeholder='도로명과 건물 번호, 동·호수';
        c.input.autocomplete='street-address';
      }
    }
    function render(data) {
      loaded = data;
      el('#vtp-terms').textContent=(data.clabPreset?'이번 씨랩 방송의 낙찰자':'오늘부터 연결된 방송에서 내 개체를 낙찰받은 분')+
        '에게 신고용 상호·성명, 연락처, 주소를 제공해요. 상대는 신고 후 파기해야 해요. 법정 보관 기간은 예외예요.';
      const change=el('.vtp-change'),published=data.publishedProfile;
      change.hidden = !published;
      change.textContent = published?'현재 제공 중인 정보는 '+[published.name,window.CreoContactNumber.format(published.phone),published.address].join(' · ')+'입니다. 저장하면 위 내용으로 바뀌어요.':'';
      if (data.clabPreset) {
        el('#vtp-forget-help').textContent='이번 씨랩 회차에 따로 입력한 정보만 삭제해요. 대표 서명과 기존 거래, 다른 방송 정보는 그대로 남아요.';
      }
      for (const c of controls) {
        c.choice.checked = !data.registeredProfile[c.key] || data.profileOverrides.includes(c.key);
        c.input.value = data.profile[c.key] || '';
        c.input.setCustomValidity('');
        displayControl(c);
      }
      baseline = selection();
      el('[data-manage]').hidden = !data.reusableUntil;
      el('[data-manage]').open = false;
      form.hidden = submit.hidden = false;
      problem.hidden = reload.hidden = true;
    }
    function onEdit() {
      if (!loaded || busy) return;
      status.textContent = '';
      if (reload.hidden) problem.hidden = true;
      sync();
    }
    for (const c of controls) {
      c.choice.onchange = () => {
        displayControl(c);
        onEdit();
        if (c.choice.checked) { c.input.focus(); c.input.select(); }
      };
      c.input.oninput = () => {
        const invalid = c.key==='phone' && c.input.value && !window.CreoContactNumber.valid(c.input.value);
        c.input.setCustomValidity(invalid?'지역번호를 포함한 연락처를 확인해 주세요.':'');
        onEdit();
      };
    }
    el('[data-search]').onclick = () => window.CreoTransferAddress.open(el('#vtp-address'));
    async function perform(action) {
      if (busy || !dialog.open) return;
      const clearing = action==='forget',saving = action==='save'||clearing;
      let payload = {action};
      if (saving) {
        if (clearing ? el('[data-forget]').disabled : submit.disabled || !form.reportValidity()) return;
        const next = clearing ? {} : preferences();
        if (Object.hasOwn(next,'phone') && !window.CreoContactNumber.valid(next.phone)) {
          const input = el('#vtp-phone');
          input.setCustomValidity('지역번호를 포함한 연락처를 확인해 주세요.');
          input.reportValidity();
          return;
        }
        const fingerprint = JSON.stringify([action,loaded.revision,loaded.registrationVersion,next]);
        if (pending?.fingerprint !== fingerprint) pending = {fingerprint,id:crypto.randomUUID()};
        payload = {action,requestId:pending.id,preferences:next,confirmForget:clearing,registrationVersion:loaded.registrationVersion,expectedRevision:loaded.revision};
        if (!clearing) Object.assign(payload,{action:'register',provisionNotice:loaded.provisionNotice});
      }
      busy = action;
      sync();
      status.textContent = saving?'':'신고 정보를 불러오는 중…';
      problem.hidden = true;
      try {
        const data = await request(payload);
        if (!dialog.open) return;
        pending = null;
        render(data);
        status.textContent = clearing?'자동 입력 정보를 삭제했어요.':saving?
          '신고 정보를 저장했어요. 해당 낙찰자에게 바로 제공돼요.':'';
        if (saving) { updated=true; status.focus(); cancel.textContent = '완료'; }
        else if (document.activeElement === reload) cancel.focus();
      } catch (error) {
        if (!dialog.open) return;
        status.textContent = '';
        const stale = error.status===409;
        problem.textContent = (!error.status && (error.name==='TimeoutError'||error.name==='TypeError')
          ? '연결하지 못했어요. 다시 시도해 주세요.' : error.message) +
          (stale&&loaded?' 다시 불러오면 편집한 내용은 사라져요.':'');
        if (error.status===403 && error.filingLogin) {
          const login=document.createElement('button');
          login.type='button';
          login.textContent='대표 계정으로 로그인';
          login.onclick=()=>{
            const company=error.filingLogin;
            if(typeof company==='string'){
              location.assign('/vendor-access.html?section=profile&company='+encodeURIComponent(company));
              return;
            }
            try {
              sessionStorage.setItem('creo-filing-return',JSON.stringify({company,profile:true,until:Date.now()+600000}));
              location.assign('/vendor-access.html?section=filing');
            } catch { location.assign('/vendor-access.html'); }
          };
          problem.append(login);
        }
        reload.hidden = saving&&!stale;
        problem.hidden = false;
        problem.focus();
      } finally {
        busy = '';
        sync();
      }
    }
    form.onsubmit = e => {e.preventDefault(); perform('save');};
    submit.onclick = e => {e.preventDefault(); perform('save');};
    reload.onclick = () => perform('read');
    el('[data-forget]').onclick = () => perform('forget');
    el('[data-manage]').ontoggle = e => {
      if (e.target.open) el('[data-forget]').scrollIntoView({block:'nearest'});
    };
    cancel.onclick = () => {if (!cancel.disabled) dialog.close();};
    dialog.oncancel = e => {if (cancel.disabled) e.preventDefault();};
    const dismiss = () => {if (dialog.open) dialog.close();};
    window.addEventListener('pagehide',dismiss,{once:true});
    dialog.onclose = () => {
      window.removeEventListener('pagehide',dismiss);
      loaded = pending = baseline = null;
      dialog.replaceChildren();
      dialog.remove();
      if (opener?.isConnected) opener.focus({preventScroll:true});
      if (updated) onSaved?.();
    };
    dialog.showModal();
    perform('read');
  }
  function mount(container,request,restricted) {
    if (!container) return;
    let button = container.querySelector('[data-transfer-preferences]');
    if (restricted) {button?.remove();return;}
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.dataset.transferPreferences = '';
      button.textContent = '양도·양수 신고 정보 설정';
      button.setAttribute('aria-haspopup','dialog');
      // Keep the action in the first viewport, above both sticky footers.
      container.prepend(button);
    }
    button.onclick = () => open({opener:button,request});
  }
  window.CreoVendorTransferProfile = {open,mount};
})();
