(() => {
  'use strict';
  // The venue, permit and phone form a separate approved business profile.
  // Never put form data in the directory, a draft, the URL or a client cache.
  const fields = [
    {key:'name', label:'상호', type:'text', max:30, auto:'organization'},
    {key:'permitNumber', label:'야생동물 영업허가번호', type:'text', max:60, auto:'off'},
    {key:'address', label:'영업장 주소', type:'textarea', max:100, auto:'street-address'},
    {key:'phone', label:'전화번호', type:'tel', max:24, auto:'tel'}
  ];
  const partyFields = fields.filter(c=>c.key!=='permitNumber');
  const reportKey = key => 'party'+key[0].toUpperCase()+key.slice(1);
  const reportLabel={name:'상호 또는 성명',phone:'신고용 연락처',address:'신고용 주소'};
  // The guide stages a choice until confirmation. The profile editor saves
  // the same controls directly. Keep the two forms and their revisions separate.
  function inquiryPicker(host,rows,current,draft='',prefix='contact'){
    const group=document.createElement('div');
    group.className='od-inquiry-options';
    group.setAttribute('role','radiogroup');
    group.setAttribute('aria-label','낙찰자 문의 전화');
    const entry=document.createElement('div');
    entry.className='od-inquiry-entry';
    const input=document.createElement('input');
    input.type='tel';input.inputMode='tel';input.autocomplete='off';input.maxLength=24;
    input.id=prefix==='contact'?'inquiry-phone':'setup-customInquiry';
    input.setAttribute('aria-label','문의 전화번호');
    input.placeholder='지역번호 포함';input.value=window.CreoContactNumber.format(draft);
    const message=document.createElement('p');
    message.id=prefix+'-inquiry-error';message.setAttribute('role','alert');
    input.setAttribute('aria-describedby',message.id);
    entry.id=prefix+'-inquiry-entry';entry.append(input,message);
    const clear=()=>{input.removeAttribute('aria-invalid');message.textContent=''};
    input.oninput=clear;
    input.onblur=()=>{input.value=window.CreoContactNumber.format(input.value)};
    function update(custom){
      entry.hidden=input.disabled=!custom;
      input.setAttribute('aria-required',String(custom));
      clear();
    }
    for(const {value,label,phone} of rows){
      const row=document.createElement('label');
      row.className='od-inquiry-choice';
      const radio=document.createElement('input');
      radio.type='radio';radio.name='inquiryRoute';radio.value=value;
      radio.id=prefix+'-'+(value==='custom'?'separate':value||'current');
      radio.checked=value===current;
      radio.autocomplete='off';
      const copy=document.createElement('span');
      const caption=document.createElement(phone?'small':'strong');
      caption.textContent=label;copy.append(caption);
      if(phone){
        const number=document.createElement('strong');
        number.textContent=phone;copy.append(number);
      }
      const mark=document.createElement('i');
      mark.setAttribute('aria-hidden','true');
      row.append(radio,copy,mark);
      group.append(row);
      if(value==='custom'){
        radio.setAttribute('aria-controls',entry.id);
        group.append(entry);
        radio.addEventListener('click',event=>{
          if(event.detail&&radio.checked){update(true);input.focus()}
        });
      }
      radio.onchange=()=>update(value==='custom');
    }
    host.append(group);
    update(current==='custom');
    host.closest('form').addEventListener('submit',event=>{
      if(input.disabled||window.CreoContactNumber.valid(input.value))return;
      event.preventDefault();event.stopImmediatePropagation();
      if(host instanceof HTMLDetailsElement)host.open=true;
      message.textContent='지역번호를 포함한 전화번호를 입력해 주세요.';
      input.setAttribute('aria-invalid','true');input.focus();
      message.scrollIntoView?.({block:'nearest',behavior:'instant'});
    },true);
    return ()=>({route:group.querySelector('input[type=radio]:checked').value,phone:input.value.trim()});
  }
  function fieldMarkup({key,label,type,max,auto}) {
    const id = 'vtp-' + key;
    const input = type === 'textarea' ? '<textarea rows="2"' : '<input type="'+type+'"';
    return '<div class="vtp-field" data-field="'+key+'"><div class="vtp-row"><label for="'+id+'">'+label+'</label>'+
      (key==='address'?'<button type="button" data-search hidden>주소 검색</button>' :key==='partyAddress'?'<button type="button" data-report-search hidden>주소 검색</button>':'')+
      (key==='permitNumber'||key.startsWith('party')?'':'<button type="button" data-restore="'+key+'" hidden>등록값 사용</button>')+
      '</div>'+input+' id="'+id+'" name="'+key+'" autocomplete="'+auto+'" maxlength="'+max+'" required>'+
      (type==='textarea'?'</textarea>':'')+'</div>';
  }
  const markup = '<div class="vtp-head"><h2 id="vtp-title">양도인 정보</h2>'+
    '<button type="button" data-close>닫기</button></div>'+
    '<div class="vtp-body"><p id="vtp-company"></p>'+
    '<form autocomplete="off" hidden><fieldset>'+
    '<fieldset class="vtp-choice"><legend>야생동물 영업허가 보유 여부</legend><div>'+
    '<label><input type="radio" required name="permitStatus" value="held">보유</label>'+
    '<label><input type="radio" required name="permitStatus" value="none">허가 해당사항 없음</label></div></fieldset>'+
    '<div data-details hidden><p id="vtp-help" class="vtp-copy"></p>'+fields.map(fieldMarkup).join('')+
    '<details data-report hidden><summary>양도인 정보 <span data-report-state></span></summary>'+
    partyFields.map(c=>fieldMarkup({...c,label:reportLabel[c.key],key:reportKey(c.key),auto:'off'})).join('')+
    '<button type="button" data-report-reset>허가 정보와 같게</button></details>'+
    '<p class="vtp-change" hidden></p>'+
    '<label class="vtp-field" data-inquiry hidden>낙찰자 문의 전화<select name="inquiryChoice"></select></label>'+
    '<label class="vtp-field" data-custom-inquiry hidden>문의 전화번호<input type="tel" id="vtp-customInquiry" name="customInquiry" autocomplete="off" maxlength="24" disabled required></label>'+
    '<div data-signature-host></div>'+
    '<div class="vtp-provision"><p id="vtp-terms" class="vtp-copy"></p>'+
    '<details><summary>정보 제공 및 보관 안내</summary><p class="vtp-copy" id="vtp-recipient"></p>'+
    '<p id="vtp-public-fields" class="vtp-copy" hidden></p>'+
    '<p class="vtp-copy">자동 입력 정보는 마지막 사용 후 1년간 보관해요. 신고를 마친 상대방은 법정 보관분을 제외하고 파기해야 해요. 동의를 거부하면 등록할 수 없어요. <a href="/vendor-privacy.html#wildlife-permit" target="_blank" rel="noopener">개인정보처리방침</a></p></details></div>'+
    '</div></fieldset></form>'+
    '<details data-manage hidden><summary>자동 입력 관리</summary>'+
    '<p class="vtp-copy" id="vtp-forget-help">자동 입력 정보와 서명을 삭제하고 새 홍보 이미지에서 제외해요. 기존 거래, 발급한 PDF와 이미 배포된 이미지는 그대로 남아요.</p>'+
    '<button type="button" data-forget aria-describedby="vtp-forget-help">자동 입력 정보 삭제</button></details>'+
    '<p role="status" class="vtp-status" tabindex="-1"></p><p role="alert" class="vtp-error" tabindex="-1" hidden></p></div>'+
    '<div class="vtp-actions"><button type="button" data-refresh hidden>다시 불러오기</button>'+
    '<button type="submit" data-save aria-describedby="vtp-terms" hidden>동의하고 저장</button></div>';
  // Only carry the server's company reference through sign-in, never the shared
  // link, an entered value or a signature. The portal verifies membership again.
  function signIn(company){
    let href='/vendor-access.html';
    if(company)try{
      sessionStorage.setItem('creo-filing-return',JSON.stringify({company,profile:true,until:Date.now()+600000}));
      href+='?section=filing'+(typeof company==='string'?'&company='+encodeURIComponent(company):'');
    }catch{ /* Restricted storage still permits a regular sign-in. */ }
    if(!window.OngScreens?.embedded||!window.OngScreens.depart(href))location.assign(href);
  }
  function accessState(error){
    if(error.status===401)return 'login';
    if(error.status===403)return error.filingLogin?'login':'unavailable';
    return '';
  }
  function open({opener,scopeKey,following,request,onSaved,onInquiry,onClosed,onStatus,onReadError,auto=false,initial}) {
    if (typeof request !== 'function' || document.querySelector('dialog.vendor-transfer-profile')) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'vendor-transfer-profile';
    dialog.setAttribute('aria-labelledby','vtp-title');
    dialog.setAttribute('aria-describedby','vtp-company');
    dialog.innerHTML = markup;
    document.body.append(dialog);
    const el = sel => dialog.querySelector(sel);
    const form = el('form'), submit = el('[data-save]'), cancel = el('[data-close]'), reload = el('[data-refresh]');
    const status = el('[role="status"]'), problem = el('[role="alert"]');
    form.id = 'vendor-transfer-preferences';
    submit.setAttribute('form',form.id);
    let loaded, busy = '', pending, baseline, updated=false;
    const controls = fields.map(({key,label})=>({
      key,label,input:el('#vtp-'+key),reset:el('[data-restore="'+key+'"]'),row:el('[data-field="'+key+'"]')
    }));
    const radios = [...dialog.querySelectorAll('[name=permitStatus]')];
    const report=controls.filter(c=>c.key!=='permitNumber').map(({key,input})=>({
      key,source:input,input:el('#vtp-'+reportKey(key)),separate:false
    }));
    let heldDraft=null;
    let ink;
    const mode = () => radios.find(r=>r.checked)?.value || '';
    const norm = (key,v) => key==='phone' ? window.CreoContactNumber.normalize(v) : (v||'').trim();
    const display = (key,v) => key==='phone' ? window.CreoContactNumber.format(v) : v||'';
    function syncReport(){
      const held=mode()==='held';
      el('[data-report]').hidden=!held;
      for(const c of report){
        c.input.disabled=!held;
        if(!held||!c.separate){
          if(c.input.value!==c.source.value)c.input.value=c.source.value;
          validate(c);
        }
        else if(norm(c.key,c.input.value)===norm(c.key,c.source.value))c.separate=false;
      }
      const separate=report.some(c=>c.separate);
      el('[data-report-state]').textContent=separate?'별도 입력':'허가 정보와 같음';
      el('[data-report-reset]').hidden=!separate;
    }
    const license=()=>mode()==='held'?Object.fromEntries(controls.map(c=>[c.key,norm(c.key,c.input.value)])):undefined;
    const preferences = () => {
      if(mode()==='held')return Object.fromEntries(report.filter(c=>c.separate).map(c=>[c.key,norm(c.key,c.input.value)]));
      const values={};
      for(const {key,input} of controls){
        if(key==='permitNumber')continue;
        if(loaded.profileOverrides.includes(key)&&!restored.has(key)||!loaded.registeredProfile[key]||
          norm(key,input.value)!==norm(key,loaded.registeredProfile[key]))values[key]=input.value.trim();
      }
      return values;
    };
    const restored=new Set();
    const route=el('[name=inquiryChoice]');
    const custom=el('#vtp-customInquiry');
    function syncCustom(){
      const show=!!loaded?.inquirySettings&&route.value==='custom';
      el('[data-custom-inquiry]').hidden=!show;
      custom.disabled=!show;
      custom.setCustomValidity(!show||window.CreoContactNumber.valid(custom.value)?'':'지역번호를 포함한 문의 전화번호를 입력해 주세요.');
    }
    let choiceKey='';
    function routeOptions(){
      const previous=loaded?.inquirySettings;
      el('[data-inquiry]').hidden=!previous;
      if(!previous)return;
      const filing=norm('phone',mode()==='held'?el('#vtp-partyPhone').value:el('#vtp-phone').value);
      const alert=norm('phone',loaded.registeredProfile.phone);
      const permit=mode()==='held'?norm('phone',el('#vtp-phone').value):'';
      const key=[previous.directoryRevision,filing,alert,permit].join('|');
      if(choiceKey===key)return;
      const selected=choiceKey?route.value:'';
      choiceKey=key;route.replaceChildren();
      function add(value,label,phone=''){
        const option=document.createElement('option');
        option.value=value;option.dataset.label=label;option.dataset.phone=display('phone',phone);
        option.textContent=[label,option.dataset.phone].filter(Boolean).join(' ');route.append(option);
      }
      const current=norm('phone',previous.inquiryPhone);
      add('',current?(previous.inquiryPhoneMode==='shared'?'알림 번호':'기존 번호'):'전화 비공개',current);
      const used=new Set([current]);
      for(const [key,label,number] of [['report','양도인 번호',filing],['permit','허가증 전화',permit],['shared','알림 번호',alert]]){
        if(used.has(number)||!window.CreoContactNumber.valid(number))continue;
        add(key,label,number);used.add(number);
      }
      add('custom','다른 번호 입력');
      if(current)add('private','전화 비공개');
      if(selected==='custom'||selected==='private'&&current)route.value=selected;
    }
    custom.oninput=route.onchange=()=>onEdit();
    const selectedRoute=()=>loaded?.inquirySettings&&route.value?
      {mode:route.value,directoryRevision:loaded.inquirySettings.directoryRevision,
       ...(route.value==='custom'?{phone:norm('phone',custom.value)}:{})}:undefined;
    const selection=()=>loaded?JSON.stringify([mode(),license(),preferences(),selectedRoute()]):'';
    function sync() {
      cancel.disabled = busy === 'save' || busy === 'forget';
      el('fieldset').disabled = reload.disabled = !!busy;
      syncReport();
      routeOptions();syncCustom();
      const changed = selection()!==baseline||ink?.changed;
      const registered = loaded?.businessComplete && !changed && !loaded.nationalOnly;
      submit.hidden = !loaded || !mode();
      submit.disabled = !!busy || !loaded || !!registered;
      el('[data-forget]').disabled = !!busy || !loaded || loaded.canForget===false || changed;
      submit.textContent = busy==='save'?'저장 중…':registered?'등록 완료':mode()==='held'&&!loaded?.clabPreset?'공개에 동의하고 저장':'제공에 동의하고 저장';
      if(!loaded)return;
      for(const c of controls){
        if(!c.reset)continue;
        const def=loaded.registeredProfile[c.key];
        c.reset.hidden=!def||norm(c.key,c.input.value)===norm(c.key,def)&&(!loaded.profileOverrides.includes(c.key)||restored.has(c.key));
      }
    }
    function showMode() {
      const held=mode()==='held';
      el('[data-details]').hidden=!mode();
      for(const c of controls){
        c.row.hidden=c.key==='permitNumber'&&!held;
        c.input.disabled=c.row.hidden||!mode();
        c.row.querySelector('label').textContent=held?c.label:({name:'상호 또는 성명',phone:'신고용 연락처',address:'신고용 주소'}[c.key]||c.label);
      }
      syncReport();
      el('#vtp-help').textContent=held?'허가증과 같은 정보로 입력해 주세요.':'양도·양수 신고 정보만 등록해요. 허가를 받으면 업체 정보에서 반드시 등록해 주세요.';
      el('#vtp-terms').textContent=held?(loaded.clabPreset?'이번 씨랩 방송 낙찰자에게 양도인 정보와 허가번호를 제공해요.':'낙찰자에게 양도인 정보와 허가번호를 제공해요. 허가증 정보는 옹동2 홍보에 활용돼요.'):
        '낙찰자에게만 신고 정보를 제공해요. 홍보 이미지에는 싣지 않아요.';
      const publicFields=el('#vtp-public-fields');
      publicFields.hidden=!held||!!loaded.clabPreset;
      publicFields.textContent=publicFields.hidden?'':'옹동2 홍보 이미지에는 허가증의 상호, 허가번호, 영업장 주소와 전화번호만 공개돼요.';
      el('#vtp-recipient').textContent=(loaded.clabPreset?'이번 씨랩 방송 낙찰자':'오늘부터 연결된 방송의 해당 낙찰자')+
        '에게 양도·양수 신고용으로 상호 또는 성명, 연락처, 주소'+(held?', 허가번호':'')+'를 제공해요. 로그인과 알림 번호는 바뀌지 않아요.';
    }
    function render(data) {
      loaded = data;
      restored.clear();
      el('#vtp-company').textContent=data.registeredProfile.name;
      radios.forEach(r=>r.checked=r.value===data.permitStatus);
      const change=el('.vtp-change'),published=data.publishedProfile;
      change.hidden=!published;
      change.textContent=published?'기존 제공 정보 · '+[published.name,published.permitNumber,published.address,display('phone',published.phone)].filter(Boolean).join(' · '):'';
      if(data.clabPreset)el('#vtp-forget-help').textContent='이번 씨랩 회차에 따로 입력한 정보만 삭제해요. 대표 서명과 기존 거래, 다른 방송 정보는 그대로 남아요.';
      heldDraft=null;
      const source=data.permitStatus==='held'&&data.permitProfile||data.profile;
      for(const c of controls){
        c.input.value=display(c.key,source[c.key]);
        c.input.setCustomValidity('');
      }
      for(const c of report){
        c.input.value=display(c.key,data.profile[c.key]);
        c.input.setCustomValidity('');
        c.separate=norm(c.key,c.input.value)!==norm(c.key,c.source.value);
      }
      el('[data-report]').open=false;
      el('[data-report-search]').hidden=!window.CreoTransferAddress;
      el('#vtp-permitNumber').placeholder='허가증의 번호 그대로';
      el('#vtp-address').placeholder='도로명과 건물 번호, 동·호수';
      el('[data-search]').hidden=!window.CreoTransferAddress;
      const holder=el('[data-signature-host]');
      holder.hidden=!data.canSign||!window.OngSign;
      holder.innerHTML=holder.hidden?'':window.OngSign.markup('vendor');
      ink=holder.hidden?null:window.OngSign.mount(holder,data,{revision:data.revision,saved:data.hasSignature,
        change:onEdit,valid:()=>dialog.open&&loaded===data&&!busy});
      showMode();
      choiceKey='';custom.value='';routeOptions();syncCustom();
      baseline=selection();
      el('[data-manage]').hidden=data.canForget===false||!data.reusableUntil;
      el('[data-manage]').open=false;
      form.hidden=false;
      problem.hidden=reload.hidden=true;
      onStatus?.({businessComplete:data.businessComplete,permitStatus:data.permitStatus});
      window.OngGuide?.mount(dialog,{model:data,shop:true,scopeKey,following,auto,registerInk:pad=>{ink=pad},edit:onEdit,
        isBusy:()=>!!busy,form,complete:data.businessComplete,saveButton:submit,problem});
    }
    function onEdit() {
      if(!loaded||busy)return;
      status.textContent='';
      if(reload.hidden)problem.hidden=true;
      sync();
    }
    function validate(c) {
      const v=c.input.value.trim();
      let message='';
      if(c.input.disabled){c.input.setCustomValidity('');return;}
      if(!v)message='이 항목을 입력해 주세요.';
      else if(c.key==='phone'&&!window.CreoContactNumber.valid(v))message='지역번호를 포함한 연락처를 확인해 주세요.';
      else if(c.key==='permitNumber'&&!c.input.disabled&&(!/^(?=.{3,60}$)[\p{L}0-9 .()·/–—-]+$/u.test(v.normalize('NFKC'))||!/[1-9]/.test(v.normalize('NFKC'))))
        message='허가증에 적힌 영업허가번호를 확인해 주세요.';
      c.input.setCustomValidity(message);
    }
    for(const radio of radios)radio.onchange=()=>{
      if(mode()==='none'&&!el('[data-report]').hidden){
        heldDraft=licenseValues();
        for(const c of report){c.source.value=c.input.value;c.separate=false;}
      }else if(mode()==='held'&&heldDraft){
        for(const c of controls)c.input.value=heldDraft[c.key];
        for(const c of report)c.separate=norm(c.key,c.input.value)!==norm(c.key,c.source.value);
        heldDraft=null;
      }
      showMode();controls.forEach(validate);report.forEach(validate);onEdit();
    };
    function licenseValues(){return Object.fromEntries(controls.map(c=>[c.key,c.input.value]))}
    for(const c of report)c.input.oninput=()=>{
      c.separate=norm(c.key,c.input.value)!==norm(c.key,c.source.value);
      validate(c);onEdit();
    };
    el('[data-report-reset]').onclick=()=>{
      for(const c of report)c.separate=false;
      syncReport();report.forEach(validate);onEdit();
    };
    el('[data-report-search]').onclick=()=>window.CreoTransferAddress.open(el('#vtp-partyAddress'));
    for(const c of controls){
      c.input.oninput=()=>{validate(c);onEdit();};
      if(c.reset)c.reset.onclick=()=>{
        restored.add(c.key);
        c.input.value=display(c.key,loaded.registeredProfile[c.key]);
        validate(c);onEdit();c.input.focus();
      };
    }
    el('[data-search]').onclick = () => window.CreoTransferAddress.open(el('#vtp-address'));
    async function perform(action) {
      if (busy || !dialog.open) return;
      const clearing = action==='forget',saving = action==='save'||clearing;
      let payload = {action};
      if (saving) {
        if(!clearing){
          if(!mode())return;
          controls.forEach(validate);
          report.forEach(validate);
          if(report.some(c=>!c.input.disabled&&c.input.validity?.valid===false))el('[data-report]').open=true;
        }
        if (clearing ? el('[data-forget]').disabled : submit.disabled || !form.reportValidity()) return;
        const next = clearing ? {} : preferences();
        const permitProfile=clearing?undefined:license();
        const inquiryChoice=clearing?undefined:selectedRoute();
        if (Object.hasOwn(next,'phone') && !window.CreoContactNumber.valid(next.phone)) {
          const input = el(permitProfile?'#vtp-partyPhone':'#vtp-phone');
          input.setCustomValidity('지역번호를 포함한 연락처를 확인해 주세요.');
          input.reportValidity();
          return;
        }
        let signature;
        try{if(!clearing)signature=ink?.png()}catch(e){problem.textContent=e.message;problem.hidden=false;problem.focus();return}
        const fingerprint = JSON.stringify([action,loaded.revision,loaded.registrationVersion,loaded.promotionNotice,mode(),next,permitProfile,inquiryChoice,signature]);
        if (pending?.fingerprint !== fingerprint) pending = {fingerprint,id:crypto.randomUUID()};
        payload = {action,requestId:pending.id,preferences:next,confirmForget:clearing,registrationVersion:loaded.registrationVersion,expectedRevision:loaded.revision};
        if (!clearing) Object.assign(payload,{action:'register',...(inquiryChoice?{inquiryChoice}:{}),...(permitProfile?{permitProfile}:{}),
          ...(permitProfile&&loaded.promotionNotice?{promotionNotice:loaded.promotionNotice}:{}),...(signature?{signature}:{}),permitStatus:mode(),provisionNotice:loaded.provisionNotice});
      }
      busy = action;
      sync();
      dialog.removeAttribute('data-login-required');
      status.textContent = saving?'':'신고 정보를 불러오는 중…';
      problem.hidden = true;
      try {
        const data = initial&&action==='read'?initial:await request(payload);
        initial=null;
        if (!dialog.open) return;
        pending = null;
        const guided=auto||dialog.hasAttribute("data-onboard");
        render(data);
        if(payload.inquiryChoice&&data.inquirySettings)onInquiry?.(data.inquirySettings,payload.inquiryChoice.directoryRevision);
        status.textContent = clearing?'자동 입력 정보를 삭제했어요.':saving?
          (data.permitStatus==='none'?'신고 정보를 저장했어요. 허가를 받으면 업체 정보에서 반드시 등록해 주세요.':'영업 정보와 신고 정보를 저장했어요.'):'';
        if (saving) {
          updated=true;
          cancel.textContent = '완료';
          if(guided&&!clearing&&data.businessComplete) dialog.close();
          else status.focus();
        }
        else if (document.activeElement === reload) cancel.focus();
      } catch (error) {
        if (!dialog.open) return;
        if(!loaded)onReadError?.(error);
        status.textContent = '';
        const stale = error.status===409;
        problem.textContent = (!error.status && (error.name==='TimeoutError'||error.name==='TypeError')
          ? '연결하지 못했어요. 다시 시도해 주세요.' : error.message) +
          (stale&&loaded?' 다시 불러오면 편집한 내용은 사라져요.':'');
        const needLogin=accessState(error)==='login';
        if (needLogin) {
          if(!loaded){
            dialog.setAttribute('data-login-required','');
            if(error.status===401)problem.textContent='로그인 시간이 만료됐어요.';
            else if(typeof error.filingLogin==='string')
              problem.textContent='업체 대표와 승인된 직원만 확인할 수 있어요.';
          }
          const login=document.createElement('button');
          login.type='button';
          login.setAttribute('data-filing-login','');
          login.textContent=error.status===401?'다시 로그인':'업체 로그인';
          login.onclick=()=>signIn(error.filingLogin);
          problem.append(login);
        }
        reload.hidden = needLogin||saving&&!stale;
        problem.hidden = false;
        problem.focus();
      } finally {
        busy = '';
        if(dialog.open)sync();
      }
    }
    form.onsubmit = e => {e.preventDefault(); perform('save');};
    submit.onclick = e => {e.preventDefault(); perform('save');};
    reload.onclick = () => perform('read');
    el('[data-forget]').onclick = () => {
      if(confirm('자동 입력 정보를 삭제할까요? 다음 거래에 다시 등록해야 해요.'))perform('forget');
    };
    el('[data-manage]').ontoggle = e => {
      if (e.target.open) el('[data-forget]').scrollIntoView({block:'nearest'});
    };
    function pause(){
      if(!loaded||busy||updated||!reload.hidden||!scopeKey)return;
      if(window.OngGuide?.pause?.(dialog)&&ink?.changed)window.OngMobile?.notify('다시 열면 서명은 새로 해 주세요.');
    }
    cancel.onclick = () => {if (!cancel.disabled){pause();dialog.close();}};
    dialog.oncancel = e => {if (cancel.disabled)e.preventDefault();else pause();};
    const dismiss = () => {if (dialog.open) dialog.close();};
    window.addEventListener('pagehide',dismiss,{once:true});
    dialog.onclose = () => {
      window.OngGuide?.release(dialog);
      ink?.discard();
      window.removeEventListener('pagehide',dismiss);
      loaded = pending = baseline = null;
      dialog.replaceChildren();
      dialog.remove();
      if (opener?.isConnected) opener.focus({preventScroll:true});
      if (updated) onSaved?.();
      onClosed?.();
    };
    dialog.showModal();
    perform('read');
  }
  // A once-per-view probe returns flags only. Unanswered is distinct from
  // "none". Never auto-open over an editor, a different company, or a sale.
  const checks=new Map();
  // Subscribe to flags, never to the private form. A list can be replaced
  // while its probe is pending, or while a separate editor is in use.
  const watchers=new Map();
  function progress(key){
    const row=checks.get(key);
    if(!row)return;
    if(row.auth)return {unavailable:true,loginRequired:row.auth==='login'};
    if(row.failed)return {retry:true};
    if(!row.state)return;
    return {...row.state,continued:!!row.continued,deferred:!!row.deferred,step:row.state.businessComplete?'':window.OngGuide?.paused?.(key)||''};
  }
  function watch(key,listener){
    if(!key)return;
    if(!watchers.has(key))watchers.set(key,new Set());
    const set=watchers.get(key);
    set.add(listener);
    return ()=>{set.delete(listener);if(!set.size)watchers.delete(key)};
  }
  function announce(key){
    const state=progress(key);
    for(const listener of [...(watchers.get(key)||[])])listener(state);
  }
  const bindings=new WeakMap();
  const contacts=new WeakMap();
  async function contact(button){
    const read=contacts.get(button);
    if(!read||!button.isConnected)return null;
    const result=await read();
    if(!button.isConnected||read!==contacts.get(button))return null;
    return result;
  }
  let current='',pendingCheck=Promise.resolve();
  function describe(button,state){
    if(!button)return;
    const held=state?.permitStatus==='held',ready=state?.businessComplete;
    const access=state?.unavailable?(state.loginRequired?'로그인 필요':'권한 확인'):'';
    const message=access?' · '+access:ready?(held?' · 보유 · 등록 완료':' 해당사항 없음 · 취득 후 등록'):state?.retry?' · 다시 확인':' · 보유 여부 확인';
    button.dataset.permitStatus=access?(state.loginRequired?'login':'unavailable'):ready?state.permitStatus:state?.retry?'retry':'pending';
    button.dataset.permitStep=state?.step||'';
    button.dataset.permitFollowup=ready&&state.continued?'yes':'no';
    button.dataset.permitDeferred=state?.deferred&&!ready?'yes':'no';
    const summary=button.closest?.('.profile-row')?.querySelector('[data-permit-summary]');
    if(summary){
      summary.textContent=access||(ready?(held?'보유 · 등록 완료':'허가 해당사항 없음'):'보유 여부 확인');
      button.textContent=access?'확인':ready?'수정':'설정';
    }else button.textContent='야생동물 영업허가'+message;
    button.setAttribute('aria-label','야생동물 영업허가'+message+' · 양도·양수 신고 정보 '+(summary&&ready?'수정':'설정'));
    button.setAttribute('aria-haspopup','dialog');
  }
  function ensure({key,request,button,onInquiry,following=0,active=()=>true,restricted=false,automatic=true,resume=false}){
    if(restricted||typeof request!=='function'||!key)return Promise.resolve();
    const row=checks.get(key)||{};
    checks.set(key,row);
    const valid=()=>active()&&(!button||button.isConnected&&bindings.get(button)===key);
    function reflect(){
      if(button&&valid())describe(button,progress(key));
      announce(key);
    }
    function update(s){
      // A user may finish the form before the initial status call returns.
      // Its older, flags-only response must not reopen a finished task.
      row.task=Promise.resolve();
      if(!s.businessComplete)row.continued=false;
      else if(row.state?.businessComplete===false)row.continued=true;
      row.failed=row.auth=false;
      row.state={businessComplete:s.businessComplete,permitStatus:s.permitStatus};
      if(s.businessComplete){row.deferred=false;window.OngGuide?.clearPause?.(key)}
      reflect();
    }
    function failed(err){
      row.failed=true;row.auth=accessState(err);row.state=undefined;
      row.task=null;row.prompted=false;
    }
    async function launch(auto){
      // A denied status silences only automatic prompts. An explicit tap
      // must still open the dialog and re-check the current session.
      if(!valid()||(auto&&row.auth)||document.querySelector('dialog.vendor-transfer-profile'))return;
      const mobile=window.OngMobile;
      const canInterrupt=()=>resume||mobile?.canAutoGuide?.()!==false;
      if(auto&&!canInterrupt())return;
      row.prompted=true;
      const generation=row.generation=(row.generation||0)+1;
      let initial;
      if(auto&&mobile?.active?.()&&window.OngGuide){
        // Present one ready guide. Never interrupt a different tab, an edit
        // or a manual open with a late automatic response.
        try{initial=await request({action:'read'})}
        catch(err){
          if(generation===row.generation&&valid()){
            failed(err);reflect();
          }
          return;
        }
        if(generation!==row.generation||current!==key||!valid()||!canInterrupt()||document.querySelector('dialog[open],dialog.vendor-transfer-profile'))return;
        if(initial?.businessComplete){update(initial);return true}
      }
      return new Promise(resolve=>open({opener:button||document.activeElement,scopeKey:key,following,request,onInquiry,onStatus:update,auto,initial,
        onReadError:err=>{if(generation===row.generation&&valid()){failed(err);reflect()}},
        onClosed:()=>{
          row.deferred=row.state?.businessComplete===false;
          reflect();resolve(current===key&&valid()&&row.state?.businessComplete===true)
        }}));
    }
    if(button){
      bindings.set(button,key);
      contacts.set(button,()=>active()?request({action:'contact'}):null);
      describe(button,progress(key));
      button.onclick=()=>launch(false);
    }
    if(automatic)current=key;
    if(!row.task){
      const probe=request({action:'status'}).then(s=>{
        if(probe!==row.task)return;
        if(typeof s?.businessComplete!=='boolean')throw Error('status');
        row.failed=row.auth=false;
        row.state={businessComplete:s.businessComplete,permitStatus:s.permitStatus};
        if(s.businessComplete)window.OngGuide?.clearPause?.(key);
      }).catch(err=>{
        if(probe!==row.task)return;
        failed(err);
      });
      row.task=probe;
    }
    const checking=row.task;
    const check=checking.then(()=>{
      if(checking!==row.task&&row.task!==null)return;
      if(!valid())return;
      reflect();
      if(!automatic||current!==key||row.auth||row.failed)return;
      if(row.state?.businessComplete)return true;
      if(row.prompted&&!resume||document.querySelector('dialog[open]'))return;
      return launch(true);
    });
    if(automatic)pendingCheck=check;
    return check;
  }
  // Check flags together, but choose in card order. A completed company
  // must not suppress the next company's unanswered permit. Only the
  // selected, still visible company may load the private form.
  function ensureFirst(entries){
    const eligible=entries.filter(e=>e.key&&!e.restricted&&typeof e.request==='function');
    if(!eligible.length)return Promise.resolve();
    const view={};
    current=view;
    const probes=eligible.map(entry=>ensure({...entry,automatic:false}));
    pendingCheck=(async()=>{
      for(const [i,entry] of eligible.entries()){
        await probes[i];
        if(current!==view||document.querySelector('dialog[open]'))return;
        const {key,button,active}=entry,row=checks.get(key);
        if(!row||row.prompted||row.auth||row.state?.businessComplete!==false)continue;
        if((active&&!active())||(button&&(!button.isConnected||bindings.get(button)!==key)))continue;
        return ensure({...entry,automatic:true});
      }
    })();
    return pendingCheck;
  }
  function mount(container,request,restricted,key='vendor',onInquiry) {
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
    return ensure({key,request,button,onInquiry,automatic:!container.closest('dialog')});
  }
  async function channelRequest(credentials,body){
    const response=await fetch('/api/platform/vendor-checkout/transfer-profile',{
      method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',credentials:'same-origin',
      body:JSON.stringify({...body,...credentials}),signal:AbortSignal.timeout(20000)
    });
    const data=await response.json();
    if(!response.ok)throw Object.assign(Error(data.error||'다시 시도해 주세요.'),{status:response.status,filingLogin:data.filingLogin});
    return data;
  }
  // A staff member can maintain a business profile without access to sale documents.
  const restricted = vendor => vendor?.transferProfileEditable===false ||
    (vendor?.transferRestricted===true && vendor.transferProfileEditable!==true);
  window.CreoVendorTransferProfile = {inquiryPicker,open,contact,progress,watch,mount,ensure,ensureFirst,restricted,channelRequest,priority:()=>pendingCheck};
})();
