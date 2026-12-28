(() => {
  'use strict';
  // Keep filing details in this dialog only, never in the checkout model,
  // browser history, drafts, analytics, or revision polling.
  const fields = [['name','성명·상호'],['phone','연락처'],['address','주소']];
  const partyFields=p=>p.permitNumber?[['name','상호'],['permitNumber','영업허가번호'],['address','영업장 주소'],['phone','전화번호']]:fields;
  const esc = value => window.CreoCheckoutClient.escapeHtml(String(value??''));
  const phone = value => window.CreoContactNumber.format(value);
  const requests = new Map();
  function loadScript(path) {
    if (!requests.has(path)) {
      requests.set(path,new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src=path; script.onload=resolve;
        script.onerror=()=>{requests.delete(path);script.remove();reject(new Error('엑셀 기능을 불러오지 못했어요. 다시 눌러 주세요.'));};
        document.head.append(script);
      }));
    }
    return requests.get(path);
  }
  async function workbook() {
    if(!window.XLSX) await loadScript('/assets/vendor/xlsx.mini.min.js');
    if(!window.CreoTransferWorkbook) await loadScript('/transfer-workbook.js?v=20261222-permit');
    if(!window.XLSX||!window.CreoTransferWorkbook)throw new Error('엑셀을 준비하지 못했어요. 다시 시도해 주세요.');
    return window.CreoTransferWorkbook;
  }
  function signIn(company,client,scope) {
    const target=new URL('/vendor-access.html',location.origin);
    if(typeof company==='string')target.searchParams.set('company',company);
    const {code}=client.credential();
    if (/^[\w-]{8,24}$/.test(code)) {
      try {
        sessionStorage.setItem('creo-filing-return',JSON.stringify({company,code,event:scope.event,round:scope.round,register:true,until:Date.now()+600000}));
        target.searchParams.set('section','filing');
      } catch { /* The main vendor login still works without tab storage. */ }
    }
    location.assign(target);
  }
  function counterparty(p,role,heading) {
    if(!p)return '<p class="tfr-muted">'+heading+' 미등록</p>';
    return '<h4>'+heading+'</h4><dl>'+partyFields(p).map(([key,label])=>
      '<div><dt>'+label+'</dt><dd><span>'+esc(key==='phone'?phone(p[key]):p[key])+'</span>'+
      '<button type="button" data-copy="'+role+'.'+key+'" aria-label="'+heading+' '+label+' 복사">복사</button></dd></div>'
    ).join('')+'</dl>';
  }
  function listRow(row,index,buyer,href,opened) {
    const other=buyer?row.vendor:row.buyer;
    const label=buyer?row.vendorName:row.buyer?.name||row.buyerLabel;
    const state=!row.buyer&&!row.vendor?'양측 미등록':!row.vendor?'양도인 미등록':!row.buyer?'양수인 미등록':'정보 등록됨';
    return '<details class="tfr-lot" data-row="'+index+'"'+(opened?' open':'')+'>'+
      '<summary><span><b>'+esc(row.name)+'</b> '+esc(label)+'</span><small class="'+(row.buyer&&row.vendor?'tfr-good':'tfr-pending')+'">'+state+'</small></summary>'+
      '<div class="tfr-body">'+(row.morph?'<p class="tfr-muted">'+esc(row.morph)+'</p>':'')+
      counterparty(other,buyer?'vendor':'buyer',buyer?'양도인':'양수인')+
      counterparty(row[buyer?'buyer':'vendor'],buyer?'buyer':'vendor',buyer?'내 양수 정보':'내 양도 정보')+
      '<div class="tfr-actions">'+(other?'<button type="button" data-copy="'+(buyer?'vendor':'buyer')+'.all">'+(buyer?'양도인':'양수인')+' 한 번에 복사</button>':'')+
      '<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(row.name)+' '+(buyer?'양수':'양도')+' 신고서 PDF 열기">'+(buyer?'양수':'양도')+' 신고서 PDF</a></div></div></details>';
  }
  function recipients(rows) {
    const groups=new Map();
    for(const row of rows){
      if(!groups.has(row.vendorId))groups.set(row.vendorId,{name:row.vendorName,lots:[]});
      groups.get(row.vendorId).lots.push(row.name);
    }
    return Array.from(groups.values(),v=>'<li><b>'+esc(v.name)+'</b> '+esc(v.lots.join(' · '))+'</li>').join('');
  }
  function editForm(data,missing) {
    const reuse=data.reusableProfile?'<button type="button" data-reuse>저장한 정보 불러오기</button>':'';
    return '<form class="tfr-form"><fieldset>'+
      '<div class="tfr-bar"><h3>양수인 정보</h3>'+reuse+'</div>'+
      '<div class="tfr-identity"><label>본인 실명<input name="name" autocomplete="name" maxlength="30" required placeholder="실명 입력"></label>'+
      '<label>신고용 연락처<input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="24" required></label></div>'+
      '<div class="tfr-bar"><label for="tfr-address">신고용 주소</label><button type="button" data-address>주소 검색</button></div>'+
      '<textarea id="tfr-address" name="address" autocomplete="street-address" maxlength="100" required rows="2" placeholder="도로명과 건물 번호, 동·호수" aria-describedby="tfr-hint"></textarea>'+
      '<label class="tfr-check"><input name="remember" type="checkbox">다음 거래에 자동 입력 (선택)</label>'+
      '<p class="tfr-muted">마지막 사용 후 1년간 보관해요.'+(data.reusableUntil?' 선택을 해제하면 기존 자동 입력 정보는 그대로 남아요.':'')+'</p>'+
      '<div class="tfr-agree"><h3>정보를 받을 업체</h3>'+
      (missing.length && missing.length<data.rows.length?'<label class="tfr-check"><input name="all" type="checkbox">이미 등록한 건도 함께 수정</label>':'')+
      '<ul data-recipients></ul><p class="tfr-muted">등록하면 위 업체에 신고용 <strong>실명, 연락처, 주소</strong>가 바로 제공돼요. 업체는 신고 후 파기해야 해요. 법정 보관 기간은 예외예요. 동의를 거부할 수 있어요. 이 경우 신고 정보를 등록할 수 없어요.</p></div>'+
      (window.OngSign?.markup('buyer')||'')+
      '<button type="submit" class="tfr-primary"></button></fieldset></form>';
  }
  function open(opener,{role,data,client,start,scopeKey,refreshHint},afterSave) {
    if (document.querySelector('dialog.transfer-register-dialog'))return;
    const buyer=role==='buyer';
    const scope={event:data.channel.id,round:data.round?.key||client.getRound()||''};
    const request=body=>client.request('/transfer-register',{...scope,...body});
    const dialog=document.createElement('dialog');
    dialog.className='transfer-register-dialog';
    dialog.setAttribute('aria-labelledby','tfr-title');
    dialog.innerHTML='<div class="tfr-bar tfr-head"><h2 id="tfr-title">'+(buyer?'양수인 정보':'양도·양수 신고 내역')+'</h2><button type="button" data-close>닫기</button></div>'+
      '<p role="status" tabindex="-1"></p><div role="alert" tabindex="-1" hidden></div><div data-pane></div>';
    document.body.append(dialog);
    const el=selector=>dialog.querySelector(selector),content=el('[data-pane]'),status=el('[role=status]'),problem=el('[role=alert]');
    let ink,model,busy='',editing=false,pending,copyTimer,filter='all';
    function busyWith(action) {
      busy=action;
      el('[data-close]').disabled=busy==='save'||busy==='forget';
      content.querySelectorAll('button,fieldset,select').forEach(n=>{n.disabled=!!busy;});
      dialog.setAttribute('aria-busy',String(!!busy));
    }
    function error(e) {
      if(!dialog.open)return;
      problem.hidden=false;
      status.textContent='';
      const retry=!!e.status&&[401,403,404,409].includes(e.status);
      if([401,403,404].includes(e.status)){window.OngGuide?.release(dialog);content.replaceChildren();model=pending=null;}
      problem.textContent=!e.status && (e.name==='TypeError'||e.name==='TimeoutError')?'연결하지 못했어요. 다시 시도해 주세요.':e.message;
      if(!buyer&&e.status===403&&e.filingLogin){
        const login=document.createElement('button');
        login.type='button';
        login.textContent='대표 계정으로 로그인';
        login.onclick=()=>signIn(e.filingLogin,client,scope);
        problem.append(login);
      }else if(retry||!model){
        const reload=document.createElement('button');
        reload.type='button';
        reload.textContent='다시 불러오기';
        reload.onclick=()=>perform('read');
        problem.append(reload);
      }
      problem.focus();
    }
    const missing=()=>model.rows.filter(row=>!row.buyer);
    function fill(profile) {
      const f=el('form').elements;
      for(const [key] of fields) f.namedItem(key).value=key==='phone'?phone(profile[key]):profile[key]||'';
      f.namedItem('phone').setCustomValidity('');
    }
    function renderLots(){
      const rows=model.rows;
      const filtered=rows.map((row,index)=>({row,index})).filter(({row})=>filter==='all'||(filter==='missing'?!row.buyer:row.vendor&&row.buyer));
      el('[data-lots]').innerHTML=filtered.map(({row,index})=>listRow(row,index,buyer,
        window.CreoCheckoutClient.transferHref(role,row.id,data),filtered.length===1&&!editing)).join('')||
        '<p class="tfr-muted">조건에 맞는 개체가 없어요.</p>';
    }
    function render() {
      window.OngGuide?.release(dialog);
      const rows=model.rows,unfilled=missing(),complete=rows.filter(r=>r.buyer&&r.vendor).length;
      const total=rows.length;
      const overview=buyer?'양수 정보 '+(total-unfilled.length)+' / '+total+'건':'양수인 등록 '+(total-unfilled.length)+'건 · 미등록 '+unfilled.length+'건';
      content.innerHTML='<div class="tfr-bar tfr-summary"><strong>'+overview+'</strong>'+
        (buyer?'<button type="button" data-edit>'+(editing?'내역 보기':unfilled.length?'양수 정보 입력':'정보 수정')+'</button>':'<button type="button" data-config>내 양도 정보</button>')+'</div>'+
        (editing?editForm(model,unfilled):'')+
        '<div class="tfr-bar tfr-list-title"><h3>신고 자료</h3>'+
        '<div><button type="button" data-reload>새로고침</button><button type="button" data-excel>전체 엑셀</button></div></div>'+
        '<p class="tfr-muted">개체를 눌러 정보를 복사하거나 PDF를 작성하세요. 신고는 직접 제출해 주세요.</p>'+
        (!buyer?'<div class="tfr-filters" role="group" aria-label="신고 자료 필터">'+
         [['all','전체 '+total],['missing','양수인 미등록 '+unfilled.length],['ready','양측 등록 '+complete]].map(([k,v])=>'<button type="button" data-filter-lot="'+k+'" aria-pressed="'+(filter===k)+'">'+v+'</button>').join('')+'</div>':'')+
        '<div data-lots></div>'+
        (buyer&&model.reusableUntil?'<details class="tfr-manage"><summary>자동 입력 관리</summary><p class="tfr-muted">다음 거래에 쓸 정보와 서명만 지워요. 이미 제공한 거래 정보와 발급한 PDF는 유지돼요.</p><button type="button" data-forget>자동 입력 정보 삭제</button></details>':'');
      renderLots();
      ink=null;
      if(!editing)return;
      const form=el('form');
      fill(model.profile);
      const f=form.elements;
      f.namedItem('remember').checked=model.remember||(!model.reusableUntil&&unfilled.length===rows.length);
      ink=window.OngSign?.mount(form,model,{revision:model.revision,saved:model.hasSignature,
       valid:()=>dialog.open&&editing&&!busy&&form.isConnected});
      f.namedItem('phone').oninput=e=>e.target.setCustomValidity('');
      function recipientsChanged() {
        const all=!unfilled.length||f.namedItem('all')?.checked===true;
        const target=all?rows:unfilled;
        el('[data-recipients]').innerHTML=recipients(target);
        form.dataset.scope=all?'all':'missing';
        el('[type=submit]').textContent='정보 제공에 동의하고 '+target.length+'건 '+(all?'수정':'등록');
      }
      if(f.namedItem('all'))f.namedItem('all').onchange=recipientsChanged;
      recipientsChanged();
      form.onsubmit=event=>{
        event.preventDefault();
        const profile=Object.fromEntries(fields.map(([key])=>[key,f.namedItem(key).value.trim()]));
        if(!window.CreoContactNumber.valid(profile.phone)){
          const input=f.namedItem('phone');
          input.setCustomValidity('지역번호를 포함한 연락처를 확인해 주세요.');
          input.reportValidity();
          return;
        }
        let signature;
        try{signature=ink?.png()}catch(e){problem.textContent=e.message;problem.hidden=false;problem.focus();return}
        perform('save',{...(signature?{signature}:{}),target:form.dataset.scope,profile,remember:f.namedItem('remember').checked,
           expectedRevision:model.revision,shareConfirmed:true,sharingVersion:model.sharingVersion});
      };
      window.OngGuide?.mount(dialog,{model,form,scopeKey,auto:start!=='edit',registerInk:pad=>{ink=pad},isBusy:()=>!!busy,
        complete:!unfilled.length,saveButton:el('[type=submit]'),problem});
    }
    function fieldsChanged() {
      const form=el('form');
      return !!form && (ink?.changed||fields.some(([key])=>{
        const input=form.elements.namedItem(key);
        const value=key==='phone'?phone(model.profile[key]):model.profile[key]||'';
        return input.value!==value;
      }) || form.elements.namedItem('remember').checked!==(model.remember||(!model.reusableUntil&&missing().length===model.rows.length)));
    }
    function discard() {
      return !fieldsChanged() || confirm('저장하지 않은 양수 정보가 있어요. 입력한 내용을 지울까요?');
    }
    async function perform(action,params={}) {
      if(busy||!dialog.open)return;
      clearTimeout(copyTimer);
      problem.hidden=true;
      busyWith(action);
      status.textContent=action==='read'?'신고 정보를 확인하고 있어요.':action==='excel'?'최신 정보로 엑셀을 만들고 있어요.':'저장 중…';
      try{
        if(action==='excel'){
          const writer=await workbook();
          if(!dialog.open)return;
          const latest=await request({action:'read'});
          if(!dialog.open)return;
          writer.download(window.XLSX,latest);
          status.textContent='전체 '+latest.rows.length+'건의 엑셀을 만들었어요. 미등록 정보는 빈칸이에요.';
          if(!fieldsChanged()){model=latest;render();}
          status.focus();
          return;
        }
        let payload={action,...params};
        if(action!=='read'){
          const fingerprint=JSON.stringify(payload);
          if(pending?.fingerprint!==fingerprint)pending={fingerprint,id:window.CreoCheckoutClient.requestId()};
          payload.requestId=pending.id;
        }
        const result=await request(payload);
        if(!dialog.open)return;
        pending=null;
        model=result;
        const closeGuide=buyer&&action==='save'&&dialog.hasAttribute('data-onboard');
        editing=buyer&&action==='read'&&(start==='edit'||start!=='documents'&&missing().length>0);
        filter='all';
        render();
        status.textContent=action==='save'?'양수 정보를 저장했어요.':action==='forget'?'자동 입력 정보를 삭제했어요.':'';
        if(buyer)afterSave(!missing().length);
        if(closeGuide){dialog.close();window.OngMobile?.notify('양수인 정보를 저장했어요.');return}
        dialog.scrollTop=0;
        if(action!=='read')status.focus();
      }catch(e){error(e);}
      finally{if(dialog.open)busyWith('');}
    }
    async function copy(button) {
      const section=button.closest('[data-row]');
      const [role,key]=button.dataset.copy.split('.'),p=model.rows[Number(section.dataset.row)][role];
      const value=key==='all'?partyFields(p).map(([k])=>p[k]).join('\n'):p[key];
      try{
        await navigator.clipboard.writeText(value);
      }catch{
        try{
          const input=document.createElement('textarea');
          input.value=value;
          dialog.append(input);
          input.focus({preventScroll:true});input.select();
          const success=document.execCommand('copy');
          input.remove();
          button.focus({preventScroll:true});
          if(!success)throw new Error();
        }catch{
          error(new Error('복사를 허용하지 않는 브라우저예요. 필요한 값을 길게 눌러 복사해 주세요.'));
          return;
        }
      }
      if(!button.isConnected)return;
      const original=button.dataset.original||button.textContent;
      button.dataset.original=original;
      button.textContent='복사됨';
      clearTimeout(copyTimer);
      status.textContent='클립보드에 복사했어요.';
      copyTimer=setTimeout(()=>{if(dialog.open&&!busy)status.textContent='';},1500);
      setTimeout(()=>{button.textContent=original;},1400);
    }
    const close=()=>{dialog.close();release();};
    function leaveForm(){
      if(el('[data-close]').disabled)return;
      if(buyer&&editing&&problem.hidden&&window.OngGuide?.pause?.(dialog)){
        if(ink?.changed)window.OngMobile?.notify('다시 열면 서명은 새로 해 주세요.');
        close();
        refreshHint();
      }else if(discard())close();
    }
    el('[data-close]').onclick=leaveForm;
    dialog.oncancel=e=>{e.preventDefault();leaveForm();};
    content.onclick=event=>{
      if(busy){event.preventDefault();return;}
      const button=event.target.closest('button');
      if(!button)return;
      const a=button.dataset;
      if('address' in a)window.CreoTransferAddress.open(el('#tfr-address'));
      if('reuse' in a)fill(model.reusableProfile);
      if('edit' in a&&discard()){
        ink?.discard();
        editing=!editing;
        render();
        if(editing)el('form').elements.namedItem('name').focus();
        else el('[data-edit]').focus();
      }
      if('config' in a)window.CreoVendorTransferProfile.open({opener:button,request:body=>client.request('/transfer-profile',{...scope,...body}),
        onSaved:()=>perform('read')});
      if('reload' in a&&discard())perform('read');
      if('excel' in a)perform('excel');
      if('forget' in a&&discard()&&confirm('다음 거래용 자동 입력 정보와 저장된 내 서명을 삭제할까요?'))
        perform('forget',{confirmForget:true,expectedRevision:model.revision});
      if('filterLot' in a){
        filter=a.filterLot;
        content.querySelectorAll('[data-filter-lot]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.filterLot===filter)));
        renderLots();
      }
      if('copy' in a)copy(button);
    };
    const release=()=>{
      window.OngGuide?.release(dialog);
      ink?.discard();
      dialog.onclose=null;
      clearTimeout(copyTimer);
      model=pending=null;
      dialog.replaceChildren();
      dialog.remove();
      window.removeEventListener('pagehide',release);
      if(opener.isConnected)opener.focus({preventScroll:true});
    };
    dialog.onclose=release;
    window.addEventListener('pagehide',release,{once:true});
    dialog.showModal();
    perform('read');
  }
  const statusRequests=new WeakMap();
  // A quiet refresh replaces the model even when it is the same transaction.
  // Complete a pending check against the latest mounted view only.
  const currentView=new WeakMap();
  function mount(container,options) {
    if(!container)return;
    const {role,data,client}=options,buyer=role==='buyer';
    const eligible=buyer?data.items?.some(row=>!row.transferUnavailable):!data.vendor?.transferRestricted;
    const round=data.round?.key||client.getRound?.()||'';
    const paid=!!(buyer&&!data.readOnly&&data.vendors?.length&&data.vendors.every(v=>v.payment?.status==='paid'));
    const ids=(data.items||[]).filter(i=>!buyer||!i.transferUnavailable).map(i=>i.id).sort();
    const key=JSON.stringify([role,data.channel?.id,round,data.vendor?.id,!!data.readOnly,paid,ids]);
    const scopeKey='buyer:'+key;
    if(buyer&&container.dataset.scope&&(!eligible||container.dataset.scope!==key))
      window.OngGuide?.clearPause?.('buyer:'+container.dataset.scope);
    if(!eligible||!data.channel?.id){delete container.dataset.registered;statusRequests.delete(container);currentView.delete(container);container.hidden=true;container.replaceChildren();delete container.dataset.scope;return;}
    if(container.dataset.scope!==key){
      container.dataset.scope=key;
      delete container.dataset.registered;statusRequests.delete(container);
      container.className='transfer-register-launch';
      container.innerHTML='<button type="button" data-open-register aria-haspopup="dialog"><span>'+
        (buyer?'양수인 정보':'양도·양수 신고 내역')+'</span><small>'+(buyer?'업체 정보 · PDF · 엑셀':'낙찰자별 조회 · PDF · 엑셀')+'</small></button>';
    }
    container.hidden=false;
    const button=container.querySelector('[data-open-register]');
    const usable=buyer||data.buyers?.some(b=>b.items?.length);
    currentView.set(container,data);
    const refreshHint=()=>{
      if(buyer&&container.dataset.scope===key&&button.isConnected)window.OngTrades?.filingUpdated?.(currentView.get(container));
    };
    const saved=registered=>{
      if(!buyer||container.dataset.scope!==key||!button.isConnected)return;
      statusRequests.delete(container);
      if(registered)window.OngGuide?.clearPause?.(scopeKey);
      const value=registered?'yes':'no';
      if(container.dataset.registered===value)return;
      container.dataset.registered=value;
      button.querySelector('span').textContent=registered?'양수 정보 확인·수정':'양수인 정보';
      refreshHint();
    };
    if(paid&&window.OngTrades&&!container.dataset.registered&&!statusRequests.has(container)){
      const checking={};statusRequests.set(container,checking);
      const failed=()=>{
        if(statusRequests.get(container)!==checking||container.dataset.scope!==key||!button.isConnected)return;
        container.dataset.registered='retry';
        refreshHint();
      };
      client.request('/transfer-register',{action:'status',event:data.channel.id,round})
       .then(result=>{
         if(statusRequests.get(container)!==checking)return;
         if(typeof result?.registered==='boolean')saved(result.registered);else failed();
       }).catch(failed).finally(()=>{if(statusRequests.get(container)===checking)statusRequests.delete(container)});
    }
    if(!usable){
      button.querySelector('span').textContent='양도 정보 설정';
      button.querySelector('small').textContent='신고용 연락처와 주소';
    }else if(!buyer){
      button.querySelector('span').textContent='양도·양수 신고 내역';
      button.querySelector('small').textContent='낙찰자별 조회 · PDF · 엑셀';
    }
    button.onclick=()=>usable?open(button,{...options,scopeKey,refreshHint,start:button.dataset.start},saved):
      window.CreoVendorTransferProfile.open({opener:button,request:body=>client.request('/transfer-profile',{event:data.channel.id,...body})});
    if(!buyer&&location.hash==='#transfer'){
      history.replaceState(null,'',location.pathname+location.search);
      queueMicrotask(async()=>{
        await window.CreoVendorTransferProfile?.priority?.();
        if(button.isConnected&&!document.querySelector('dialog[open]'))button.click();
      });
    }
  }
  window.CreoTransferRegister={mount};
})();
