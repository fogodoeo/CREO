(function () {
  'use strict';
  const $=id=>document.getElementById(id), client=window.CreoPlatform, esc=client.escapeHtml, View=window.CreoCheckoutItemView;
  const viewer=View.createViewer({document,origin:location.origin});
  const dialog=$('review-dialog');
  $('review-form').querySelectorAll('input,textarea,select').forEach(input=>input.setAttribute('aria-describedby','review-error'));
  const params=new URLSearchParams(location.search),Intake=window.CreoEntryIntake;
  let channelId=params.get('channel')||'', data=null, status=['submitted','draft','changes_requested','approved'].includes(params.get('status'))?params.get('status'):'submitted', vendorId=params.get('vendor')||'', selected=null;
  let broadcastDate='',dateInitialized=false,requestedDate=params.get('broadcastDate'),channels=[];
  function chooseChannel(id){const channel=channels.find(c=>c.id===id),source=Intake.sourceChannel(channel||{id});channelId=source.channelId;if(source.date)requestedDate=source.date;}
  const selectedRound=()=>channels.find(c=>c.nationalRound?.parentId===channelId&&c.nationalRound.date===(broadcastDate||requestedDate));
  let busy=false, loading=false, sequence=0, reviewMode='approve', opener=null, pending=null, outside=false;
  let preferredPart='1부', checked=new Map(), batchPending=null;
  const Numbering=window.CreoEntryNumbering;
  const key=row=>row.group.vendor.id+':'+row.entry.id;
  const visibleRows=()=>rows().filter(row=>Intake.onDate(row,broadcastDate)&&row.entry.status===status&&(!vendorId||row.group.vendor.id===vendorId)).sort((a,b)=>status==='approved'?(data.allocation.find(i=>i.id===a.entry.itemId)?.order||0)-(data.allocation.find(i=>i.id===b.entry.itemId)?.order||0):a.group.vendor.name.localeCompare(b.group.vendor.name,'ko')||a.entry.entryNumber-b.entry.entryNumber);
  const endpoint=()=>`channels/${encodeURIComponent(channelId)}/entries`;
  const readEndpoint=()=>endpoint()+(broadcastDate?'?'+new URLSearchParams({broadcastDate}):'');
  const canReview=()=>data&&['draft','active'].includes(data.channel.status);
  const canAssign=()=>canReview()&&(channelId!=='national-cre'||Boolean(broadcastDate&&data.auctionTarget?.date===broadcastDate&&data.auctionTarget.writable));
  const source=entry=>entry.submission||entry.approved||entry;
  const rows=()=>data?.groups.flatMap(group=>group.entries.map(entry=>({entry,group})))||[];
  function error(id,message){$(id).textContent=message||'';$(id).hidden=!message;}
  function notice(message){$('notice').textContent=message;}
  function setBusy(value){
    busy=value;
    updateRtbDayControls();
    for(const id of ['toggle-intake','prepare-round','review-event','review-vendor','review-date','refresh','change-review-mode','confirm-review','close-review','reload-entry','batch-part','approve-selected','arrange-vendors','print-entry-labels','select-all'])$(id).disabled=value;
    $('entry-list').querySelectorAll('input,button').forEach(el=>el.disabled=value||(status==='draft'&&el.matches('input')));
    $('filters').querySelectorAll('button').forEach(el=>el.disabled=value);
    $('review-form').querySelectorAll('input,textarea,select').forEach(input=>{input.disabled=value;});
    updateSelection();
  }
  function setLinks(){
    $('workspace-link').href=channelId?'/channel-workspace.html?channel='+encodeURIComponent(data?.auctionTarget?.channelId||selectedRound()?.id||channelId):'/channel-manager.html';
    $('workspace-link').textContent=channelId?'경매 운영':'경매 관리';
  }
  function syncFilters(){const url=new URL(Intake.reviewUrl(channelId,broadcastDate,vendorId,status),location.origin);history.replaceState(null,'',url);}
  function renderDates(){
    const dates=[...new Set([...Intake.dates(data),...channels.filter(c=>c.nationalRound?.parentId===channelId).map(c=>c.nationalRound.date),...(broadcastDate?[broadcastDate]:[])])].sort();
    $('review-date-field').hidden=!!data?.rtbBroadcast||!dates.length;
    $('review-date').innerHTML='<option value="">전체 방송 · 조회</option>'+dates.map(day=>`<option value="${day}">${day}${day===Intake.today()?' · 오늘':''}</option>`).join('');
    $('review-date').value=broadcastDate;
  }
  function itemView(row){
    const s=source(row.entry), group=row.group;
    const photos=ids=>(ids||[]).map(id=>group.media.find(m=>m.id===id)).filter(Boolean);
    const parents=['sire','dam','sibling','hatchling'].map(role=>{
      const parent=group.parents.find(p=>p.id===s[role+'Id']);
      if(parent)return {role,name:parent.name||parent.code,morph:parent.morph,media:photos(role==='sire'?[parent.photoId,parent.photoId2]:[parent.photoId])};
      return s.parents?.find(p=>p.role===role)||null;
    }).filter(Boolean);
    const media=photos(s.photoIds);
    return {id:row.entry.id,name:s.morph,media:media.length?media:s.media||[],parents};
  }
  function renderList(){
    const all=rows(), visible=visibleRows();
    checked=new Map([...checked].filter(([id,version])=>visible.some(r=>key(r)===id&&r.entry.version===version)));
    $('filters').querySelectorAll('[data-status]').forEach(button=>{
      button.setAttribute('aria-pressed',String(button.dataset.status===status));
      button.querySelector('span').textContent=all.filter(row=>Intake.onDate(row,broadcastDate)&&row.entry.status===button.dataset.status&&(!vendorId||row.group.vendor.id===vendorId)).length;
    });
    $('entry-list').innerHTML=visible.length?visible.map(row=>{
      const entry=row.entry,s=source(entry),item=itemView(row),pictures=View.pictures(item,location.origin),picture=pictures.find(p=>p.group==='개체'&&p.thumbnailUrl);
      const traits=[{male:'수컷',female:'암컷',unknown:'미구분'}[s.sex]||'성별 미입력',s.weight?s.weight+'g':'체중 미입력',s.hatchDate?'출생 '+s.hatchDate:''].filter(Boolean).join(' · ');
      const names=window.CreoEntryLabelPrint.parentNames(row);
      const [sireCount,damCount]=['부','모'].map(role=>pictures.filter(p=>p.group===role).length);
      const photoStatus=sireCount>1?`부 ${sireCount}장 · 모 ${damCount}장`:`부모사진 ${Number(!!sireCount)+Number(!!damCount)}/2`;
      const allocation=data.allocation.find(i=>i.id===entry.itemId);
      return `<article class="entry-row">${status==='draft'?'':`<label class="entry-check"><input type="checkbox" data-check="${esc(key(row))}" aria-label="${esc(row.group.vendor.name+' '+(entry.lot||entry.code))} 선택" ${checked.has(key(row))?'checked':''}></label>`}${picture?`<img src="${esc(picture.thumbnailUrl)}" alt="" loading="lazy">`:''}<div class="row-text"><small>${allocation&&status==='approved'?`<span class="order-badge">${allocation.order}번째</span> `:''}${esc(row.group.vendor.name)}${entry.broadcastDate&&!broadcastDate?' · '+esc(entry.broadcastDate):''}${entry.approved&&entry.status==='submitted'?' · 변경안':''}${entry.vendorCorrectedAt&&status==='approved'?' · 업체 수정':''}</small><strong class="entry-identity">${esc(entry.lot||entry.code)} · ${esc(s.morph||'모프 미입력')}</strong><p class="entry-summary">${esc(traits)}</p>${names?`<p class="entry-parents">${esc(names)}</p>`:''}<span class="entry-photo-status">${photoStatus}</span></div><button class="row-detail secondary" type="button" data-entry="${esc(entry.id)}" data-vendor="${esc(row.group.vendor.id)}" aria-label="${esc(row.group.vendor.name+' '+(entry.lot||entry.code))} 상세">상세</button></article>`;
    }).join(''):`<p class="empty">${{submitted:'검토할 개체가 없어요',draft:'작성 중인 개체가 없어요',changes_requested:'수정 요청한 개체가 없어요',approved:'검토 대기에서 개체를 선택해 출품해 주세요'}[status]}</p>`;
    $('entry-list').querySelectorAll('[data-entry]').forEach(button=>{
      const row=visible.find(r=>r.entry.id===button.dataset.entry&&r.group.vendor.id===button.dataset.vendor);
      if(row?.entry.auctionKind==='event')button.closest('.entry-row').querySelector('.row-text').insertAdjacentHTML('beforeend','<p class="entry-summary">패널 · 낙찰 수수료·등록비 면제</p>');
    });
    $('selection-bar').hidden=!visible.length||status==='draft';$('batch-bar').hidden=!canAssign()||['changes_requested','draft'].includes(status);
    $('approve-selected').hidden=status!=='submitted';$('arrange-vendors').hidden=status!=='approved';
    updateSelection();
  }
  function updateSelection(){
    const visible=visibleRows(),count=visible.filter(r=>checked.has(key(r))).length;
    const part=$('batch-part').value,{targets,scoped}=Intake.arrangement(data,broadcastDate,part,Numbering.partOf);
    $('selection-count').textContent=count+'마리 선택';$('select-all').checked=!!visible.length&&count===visible.length;$('select-all').indeterminate=count>0&&count<visible.length;
    $('batch-bar').hidden=!canAssign()||!['submitted','approved'].includes(status)||(status==='submitted'&&!count);
    $('print-entry-labels').hidden=!count;
    $('approve-selected').disabled=busy||loading||!canAssign()||!count;
    $('print-entry-labels').disabled=busy||loading||!count;
    $('arrange-vendors').disabled=busy||loading||!canAssign()||targets.length<2||!scoped;
    $('select-all').disabled=busy||loading||!visible.length;
    $('batch-hint').textContent=status==='approved'?(!scoped?'방송일을 선택하고 새로고침해 주세요.':`${part} 전체 ${targets.length}마리 · 경매 번호 유지`):'직접 지정은 상세에서 · 일괄 배정은 선택한 접두사로 자동 번호를 매겨요.';
    $('prepare-round').disabled=busy||loading;
  }
  function updateRtbDayControls(){
    const info=data?.rtbBroadcast;
    if(!info)return;
    const field=$('rtb-day'),button=$('rtb-save-day');
    const writable=canReview();
    field.disabled=busy||!writable;
    button.hidden=!writable;
    button.disabled=busy||!writable||!field.value||field.value===info.date;
  }
  function renderRtbDay(){
    const info=data?.rtbBroadcast;
    $('rtb-broadcast').hidden=!info;
    if(!info)return;
    const fixed=/^rtb-(\d{4})(\d{2})(\d{2})$/.exec(channelId);
    const field=$('rtb-day');
    field.value=info.date||(fixed?fixed.slice(1).join('-'):'');
    $('rtb-participation').textContent='활성 업체 '+info.vendorCount+'곳 자동 참여';
    error('rtb-day-status','');error('rtb-day-error','');
    updateRtbDayControls();
  }
  $('rtb-day').oninput=()=>{
    error('rtb-day-status','');error('rtb-day-error','');
    updateRtbDayControls();
  };
  $('rtb-broadcast').onsubmit=async event=>{
    event.preventDefault();
    const info=data?.rtbBroadcast,date=$('rtb-day').value;
    if(!info||busy||loading||!canReview()||!date||date===info.date||$('rtb-day').disabled)return;
    error('rtb-day-status','');error('rtb-day-error','');setBusy(true);
    try{
      const saved=await client.api('channels/'+encodeURIComponent(channelId)+'/rtb-broadcast-date',{
        method:'PUT',body:JSON.stringify({date,expectedVersion:info.version})
      });
      // Re-read effective intake as the same save can open a new date.
      setBusy(false);
      if(await load())error('rtb-day-status',saved.date+' 방송일을 업체 페이지에 반영했어요.');
    }catch(e){
      error('rtb-day-error',e.message);
    }finally{setBusy(false);}
  };
  function render(){
    renderRtbDay();
    $('intake').hidden=!data;
    $('round-context').hidden=!data||channelId!=='national-cre';
    $('prepare-round').hidden=!data||!broadcastDate||data.auctionTarget?.prepared!==false;
    $('round-state').textContent=!broadcastDate?'편성할 방송일을 선택해 주세요.':data?.auctionTarget?.prepared===false?broadcastDate+' 회차를 준비하면 출품을 등록할 수 있어요.':data?.auctionTarget?.writable?broadcastDate+' 방송 경매에 등록됩니다.':broadcastDate+' 방송 기록 · 조회만 가능';
    renderDates();
    if(!data){$('entry-list').innerHTML='<p class="empty">검토할 경매를 선택해 주세요</p>';$('selection-bar').hidden=true;$('batch-bar').hidden=true;updateSelection();return;}
    const {open,endsOn,ended,closesAt}=data.policy;
    const deadline=closesAt&&Date.parse(closesAt);
    const taking=open&&canReview()&&!ended&&(!closesAt||Date.now()<deadline);
    const until=endsOn&&(!closesAt||deadline>=Date.parse(endsOn+'T23:59:59.999+09:00'));
    $('intake-status').textContent=ended?'방송 종료':taking&&until?endsOn.slice(5).replace('-','/')+' 23:59까지 접수':taking?'접수 중':'접수 마감';
    $('workflow-form').hidden=!canReview();$('deadline-field').hidden=channelId==='national-cre';
    $('entry-deadline').value=data.policy.closesAt?new Date(Date.parse(data.policy.closesAt)+9*3600000).toISOString().slice(0,16):'';
    const clab=/^(?:clab|creyon)(?:-|$)/.test(channelId);
    $('fulfillment-owner').value=data.policy.fulfillment||(clab?'organizer':'vendor');
    $('settlement-contact').value=data.policy.settlementContact??(clab?'크레용':'');
    $('toggle-intake').textContent=data.policy.open?'접수 마감':'접수 시작';
    $('toggle-intake').hidden=!canReview()||!!ended||!!closesAt&&Date.now()>=deadline;
    $('review-vendor').innerHTML='<option value="">전체 업체</option>'+data.groups.map(group=>`<option value="${esc(group.vendor.id)}">${esc(group.vendor.name)}</option>`).join('');
    if(!data.groups.some(group=>group.vendor.id===vendorId))vendorId='';
    $('review-vendor').value=vendorId;
    renderList();
  }
  async function load(){
    if(busy)return false;
    if(!dateInitialized){broadcastDate=Intake.initialDate({channel:{id:channelId}},requestedDate);dateInitialized=true;}
    const current=++sequence,requested=channelId,requestedDay=broadcastDate;
    loading=true;data=null;render();error('list-message','');$('refresh').disabled=true;updateSelection();
    try{
      if(!requested){data=null;render();return true;}
      const next=await client.api(readEndpoint());
      if(current!==sequence||requested!==channelId)return false;
      if(next.channel?.id!==requested)throw Error('다른 경매의 응답입니다. 다시 불러와 주세요.');
      // RTB uses the whole current program. A date on an incoming link is not an entry-level filter.
      if(next.rtbBroadcast)broadcastDate='';
      if(channelId==='national-cre'&&requestedDay&&next.auctionTarget?.date!==requestedDay)throw Error('다른 방송일의 응답입니다. 새로고침해 주세요.');
      data=next;$('review-event').value=channelId;setLinks();render();return true;
    }catch(e){
      if(current===sequence){error('list-message',e.message);if(e.status===401){$('login-section').hidden=false;$('review-section').hidden=true;}}
      return false;
    }finally{if(current===sequence){loading=false;$('refresh').disabled=false;updateSelection();}}
  }
  function renderInformation(row){
    const s=source(row.entry), item=itemView(row), pictures=View.pictures(item,location.origin);
    const children=pictures.filter(p=>p.group==='개체');
    const photo=(p,label)=>`<button type="button" class="entry-photo" data-photo="${pictures.indexOf(p)}" aria-label="${esc(label)} 사진 보기"><img src="${esc(p.thumbnailUrl||p.url)}" alt="" loading="lazy"></button>`;
    const pairs=[['모프',s.morph||'미입력'],['성별',{male:'수컷',female:'암컷',unknown:'미구분'}[s.sex]||'미입력'],['체중',s.weight?s.weight+'g':'미입력'],['크기',s.size],['출생일',s.hatchDate]];
    $('entry-information').innerHTML=(children.length?`<div class="entry-photos">${children.map(p=>photo(p,'개체')).join('')}</div>`:'')+`<dl class="facts">${pairs.filter(([,v])=>v).map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><section class="parent-information"><h3>부모 정보</h3>${['sire','dam'].map(role=>{
      const parent=item.parents.find(p=>p.role===role),label=role==='sire'?'부':'모';
      const photos=pictures.filter(p=>p.group===label).slice(0,role==='sire'?2:1);
      const thumbnails=photos.map((p,i)=>photo(p,[label+'개체',parent?.name,photos.length>1?i+1:''].filter(Boolean).join(' '))).join('');
      return `<div>${thumbnails}<p><span class="parent-role">${label}개체</span><strong>${esc(parent?.name||'이름 미등록')}</strong><small>${photos.length>1?'사진 2장':photos.length?'사진 등록됨':'사진 미등록'}${parent?.morph?' · '+esc(parent.morph):''}</small></p></div>`;
    }).join('')}${['sibling','hatchling'].map(role=>{const parent=item.parents.find(p=>p.role===role),label=role==='sibling'?'동배':'해츨링',picture=pictures.find(p=>p.group===label);return parent||picture?`<div>${picture?photo(picture,label+' '+(parent?.name||'')):''}<p><span class="parent-role">${label}</span><strong>${esc(parent?.name||'이름 미등록')}</strong><small>${picture?'사진 등록됨':'사진 미등록'}${parent?.morph?' · '+esc(parent.morph):''}</small></p></div>`:'';}).join('')}</section>${s.note?`<details class="entry-note-details"><summary>비고</summary><p class="entry-note">${esc(s.note)}</p></details>`:''}`;
    $('entry-information').querySelectorAll('[data-photo]').forEach(button=>button.onclick=()=>viewer.open(item,button,pictures[Number(button.dataset.photo)]));
  }
  function showMode(mode){
    reviewMode=mode;pending=null;
    $('allocation-fields').hidden=mode!=='approve';$('reason-fields').hidden=mode==='approve';
    $('review-target').hidden=mode!=='approve';
    $('change-review-mode').textContent=mode==='approve'?'수정 요청':'출품 등록으로';
    $('confirm-review').textContent=mode==='approve'?(selected?.entry.approved?'변경안 반영':'출품 등록'):'수정 요청 보내기';
    error('review-error','');
  }
  function summarizeAllocation(){
    const code=$('lot-code').value.trim(),order=$('lot-order').value,price=Number($('lot-price').value);
    $('allocation-summary').textContent=[code||'번호 입력',order?order+'번째':'순서 입력',Number.isSafeInteger(price)&&price>=0?'시작가 '+price.toLocaleString('ko-KR')+'원':'시작가 입력'].join(' · ');
    $('review-target').textContent=$('allocation-summary').textContent;
  }
  function openEntry(row,button){
    selected=row;opener=button||opener;pending=null;
    $('review-company').textContent=row.group.vendor.name;
    $('review-title').textContent=row.entry.lot||row.entry.code;
    $('revision-note').hidden=!(row.entry.approved&&row.entry.status==='submitted');
    renderInformation(row);showMode(canAssign()?'approve':'request-changes');$('change-review-mode').hidden=!canAssign();
    const reviewable=canReview()&&row.entry.status==='submitted';
    $('review-form').hidden=!reviewable;$('review-actions').hidden=!reviewable;$('reload-entry').hidden=true;
    const existing=data.allocation.find(item=>item.id===row.entry.itemId);
    const numbering=window.CreoEntryNumbering.initial({allocation:data.allocation,existing,lot:row.entry.lot||row.entry.sheetLot,teamBased:!!data.channel.groups?.length,preferred:row.entry.auctionKind==='event'?'이벤':preferredPart});
    $('lot-part').value=Numbering.parts.includes(numbering.mode)?numbering.mode:'manual';$('lot-code').value=numbering.code;
    $('lot-order').value=numbering.order;
    $('lot-price').value=existing?.startPrice??row.entry.sheetStartPrice??0;$('lot-team').value=existing?.teamName||row.group.vendor.teamName||'';$('review-reason').value='';
    const groups=data.channel.groups||[];
    $('lot-team-label').hidden=groups.length>0;$('lot-group-label').hidden=!groups.length;
    $('lot-group').innerHTML='<option value="">팀 없음</option>'+groups.map(group=>`<option value="${esc(group.id)}">${esc(group.name)}</option>`).join('');
    $('lot-group').value=existing?.groupId??row.group.vendor.groupId??'';
    $('allocation-fields').open=true;summarizeAllocation();
    $('review-form').querySelectorAll('[aria-invalid]').forEach(el=>el.removeAttribute('aria-invalid'));
    if(row.entry.status==='changes_requested'){
      const reason=document.createElement('p');reason.className='entry-note';reason.textContent=row.entry.reason||'';$('entry-information').append(reason);
    }
    if(!dialog.open)dialog.showModal();$('review-title').focus();
  }
  function closeEntry(){if(busy||viewer.isOpen())return;dialog.close();}
  $('close-review').onclick=closeEntry;
  dialog.addEventListener('cancel',event=>{if(busy||viewer.isOpen())event.preventDefault();});
  dialog.addEventListener('close',()=>{selected=null;pending=null;if(opener?.isConnected)opener.focus();else $('refresh').focus();});
  function isOutside(event){const r=dialog.getBoundingClientRect();return event.target===dialog&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom);}
  dialog.addEventListener('pointerdown',event=>{outside=isOutside(event);});
  dialog.addEventListener('click',event=>{if(outside&&isOutside(event))closeEntry();outside=false;});
  $('entry-list').onclick=event=>{
    const button=event.target.closest('[data-entry]');if(!button||busy||loading)return;
    const row=rows().find(row=>row.entry.id===button.dataset.entry&&row.group.vendor.id===button.dataset.vendor);if(row)openEntry(row,button);
  };
  $('entry-list').onchange=event=>{const id=event.target.dataset.check,row=visibleRows().find(r=>key(r)===id);if(!row||busy||status==='draft')return;if(event.target.checked)checked.set(id,row.entry.version);else checked.delete(id);batchPending=null;updateSelection();};
  $('select-all').onchange=event=>{for(const row of visibleRows()){if(event.target.checked)checked.set(key(row),row.entry.version);else checked.delete(key(row));}batchPending=null;renderList();};
  $('filters').onclick=event=>{const button=event.target.closest('[data-status]');if(!button||busy)return;status=button.dataset.status;checked.clear();batchPending=null;syncFilters();renderList();};
  $('review-vendor').onchange=event=>{vendorId=event.target.value;checked.clear();batchPending=null;syncFilters();renderList();};
  $('review-date').onchange=event=>{if(busy)return;broadcastDate=event.target.value;checked.clear();batchPending=null;syncFilters();return load();};
  $('lot-part').onchange=()=>{
    const part=$('lot-part').value;preferredPart=part;pending=null;
    if(part!=='manual')$('lot-code').value=window.CreoEntryNumbering.nextCode(part,data.allocation);
    summarizeAllocation();
    error('review-error','');
  };
  $('lot-code').oninput=()=>{
    if($('lot-part').value!=='manual'&&Numbering.partOf($('lot-code').value)!==$('lot-part').value)$('lot-part').value='manual';
  };
  $('change-review-mode').onclick=()=>{showMode(reviewMode==='approve'?'request-changes':'approve');(reviewMode==='approve'?$('allocation-fields').querySelector('summary'):$('review-reason')).focus();};
  $('review-form').oninput=event=>{pending=null;event.target.removeAttribute('aria-invalid');error('review-error','');summarizeAllocation();};
  $('review-form').onsubmit=async event=>{
    event.preventDefault();if(busy||!selected||selected.entry.status!=='submitted')return;
    if(reviewMode==='approve'&&!canAssign())return;
    error('review-error','');
    const lot=Numbering.normalize($('lot-code').value),order=Number($('lot-order').value),startPrice=Number($('lot-price').value),reason=$('review-reason').value.trim();
    const checks=reviewMode==='approve'?[['lot-code',Numbering.valid(lot),'경매 번호를 직접 입력해 주세요. 예: A01'],['lot-order',Number.isInteger(order)&&order>0&&order<=10000,'진행 순서는 1~10,000 사이로 입력해 주세요.'],['lot-price',$('lot-price').value!==''&&Number.isSafeInteger(startPrice)&&startPrice>=0,'시작가를 0원 이상으로 입력해 주세요.']]:[['review-reason',Boolean(reason),'수정할 내용을 입력해 주세요.']];
    const invalid=checks.find(([,valid])=>!valid);if(invalid){if(reviewMode==='approve')$('allocation-fields').open=true;$(invalid[0]).setAttribute('aria-invalid','true');error('review-error',invalid[2]);$(invalid[0]).focus();return;}
    const team=(data.channel.groups||[]).length?{groupId:$('lot-group').value,teamName:''}:{groupId:'',teamName:$('lot-team').value.trim()};
    const command={vendorId:selected.group.vendor.id,type:reviewMode,id:selected.entry.id,expectedVersion:selected.entry.version,...(broadcastDate?{broadcastDate}:{}),...(reviewMode==='approve'?{lot,order,startPrice,...team}:{reason})};
    const signature=JSON.stringify(command);
    if(!pending||pending.signature!==signature)pending={signature,requestId:crypto.randomUUID()};
    setBusy(true);
    try{
      await client.api(endpoint()+'/review',{method:'POST',body:JSON.stringify({...command,requestId:pending.requestId})});
      const approved=reviewMode==='approve';setBusy(false);dialog.close();notice(approved?(broadcastDate?broadcastDate+' 방송 경매에 등록했어요':'경매 대기 목록에 반영했어요'):'업체 출품 화면에 수정 요청을 남겼어요');await load();
    }catch(e){
      error('review-error',e.message);
      // Keep the same request id on a transport failure so retrying is safe.
      // A newer entry must be explicitly re-opened before any version changes.
      if(e.status===409){$('reload-entry').hidden=false;}
      $('review-error').focus();
    }finally{setBusy(false);}
  };
  $('reload-entry').onclick=async()=>{
    if(busy||!selected)return;const id=selected.entry.id,owner=selected.group.vendor.id;
    if(await load()){const row=rows().find(row=>row.entry.id===id&&row.group.vendor.id===owner);if(row)openEntry(row);else{dialog.close();notice('출품 상태가 변경됐어요. 목록을 확인해 주세요.');}}
  };
  $('batch-part').onchange=()=>{preferredPart=$('batch-part').value;batchPending=null;updateSelection();};
  async function runBatch(type){
    if(busy||loading||!data||!canAssign())return;
    const part=$('batch-part').value,selection=visibleRows().filter(r=>checked.has(key(r)));
    if(type==='approve-many'&&status!=='submitted')return;
    if(type==='arrange'&&!Intake.arrangement(data,broadcastDate,part,Numbering.partOf).scoped){error('list-message','다른 방송일의 편성이 있어요. 전체 방송을 선택해 확인해 주세요.');return;}
    if(type==='approve-many'&&!selection.length){error('list-message','출품할 개체를 체크해 주세요.');$('select-all').focus();return;}
    const fields=type==='approve-many'?{entries:selection.map(r=>({id:r.entry.id,vendorId:r.group.vendor.id,expectedVersion:checked.get(key(r))}))}:{items:data.allocation.filter(i=>Numbering.partOf(i.code)===part).map(i=>({id:i.id,updatedAt:i.updatedAt}))};
    const command={type,part,...(broadcastDate?{broadcastDate}:{}),...fields},signature=JSON.stringify(command);
    if(!batchPending||batchPending.signature!==signature)batchPending={signature,body:{...command,requestId:crypto.randomUUID()}};
    error('list-message','');setBusy(true);
    try{
      const result=await client.api(endpoint()+'/batch',{method:'POST',body:JSON.stringify(batchPending.body)});
      const completedChannel=channelId;
      checked.clear();batchPending=null;status='approved';vendorId='';setBusy(false);
      const refreshed=await load();if(channelId!==completedChannel)return;
      if(refreshed){for(const row of rows())if(row.entry.status==='approved'&&result.itemIds.includes(row.entry.itemId))checked.set(key(row),row.entry.version);renderList();}
      notice(!refreshed?'편성은 저장됐어요. 새로고침해 목록을 확인해 주세요.':type==='approve-many'?`${broadcastDate?broadcastDate+' 방송에 ':''}${result.count}마리 등록 완료`:`${part} 교차 배치 완료 · ${checked.size}마리 라벨 출력 준비`);
    }catch(e){
      error('list-message',e.message);
      if(e.status===409){
        const previous=new Map(checked),scope=[channelId,broadcastDate,vendorId,status];
        batchPending=null;checked.clear();setBusy(false);
        if(!await load()||scope.some((value,i)=>value!==[channelId,broadcastDate,vendorId,status][i]))return;
        let changed=[];
        if(type==='approve-many'&&channelId==='national-cre'){
          // A vendor may have corrected a submission mid-review. Never approve
          // that revision silently or discard the other reviewed selections.
          for(const row of visibleRows())if(previous.get(key(row))===row.entry.version)checked.set(key(row),row.entry.version);
          changed=selection.filter(row=>!checked.has(key(row)));
          renderList();
        }
        const names=changed.slice(0,3).map(r=>r.group.vendor.name+' '+(r.entry.lot||r.entry.code)).join(', ');
        const more=changed.length>3?' 외 '+(changed.length-3)+'마리':'';
        error('list-message',changed.length?names+more+' 변경됨 · 다시 확인해 주세요. 기존 '+checked.size+'마리 선택 유지':e.message);
      }
    }
    finally{setBusy(false);}
  }
  $('approve-selected').onclick=()=>runBatch('approve-many');
  $('arrange-vendors').onclick=()=>runBatch('arrange');
  const labelPrinter=window.CreoEntryLabelPrint.create({document,client,endpoint:readEndpoint,channel:()=>channelId,scope:()=>channelId+'@'+broadcastDate});
  $('print-entry-labels').onclick=()=>{
    if(busy||loading)return;
    const selection=visibleRows().filter(row=>checked.has(key(row)));
    if(!selection.length){error('list-message','라벨을 출력할 개체를 체크해 주세요.');$('select-all').focus();return;}
    error('list-message','');labelPrinter.open(selection,data.allocation,$('print-entry-labels'));
  };
  $('toggle-intake').onclick=async()=>{
    if(busy||loading||!data||!canReview())return;
    const next=!data.policy.open;setBusy(true);
    try{await client.api(`channels/${encodeURIComponent(channelId)}/entry-policy`,{method:'PUT',body:JSON.stringify({open:next,expectedRevision:data.policy.revision})});setBusy(false);await load();notice(next?'업체 출품 접수를 시작했어요':'출품 접수를 마감했어요. 제출된 개체는 계속 검토할 수 있어요.');}
    catch(e){error('list-message',e.message);setBusy(false);if(e.status===409)await load();}
    finally{setBusy(false);}
  };
  $('refresh').onclick=load;
  $('workflow-form').onsubmit=async event=>{
    event.preventDefault();if(busy||loading||!data||!canReview())return;
    const body={open:data.policy.open,keepIntake:true,expectedRevision:data.policy.revision,fulfillment:$('fulfillment-owner').value,settlementContact:$('settlement-contact').value,closesAt:channelId==='national-cre'?'':$('entry-deadline').value?$('entry-deadline').value+':00+09:00':''};
    setBusy(true);try{await client.api(`channels/${encodeURIComponent(channelId)}/entry-policy`,{method:'PUT',body:JSON.stringify(body)});setBusy(false);await load();notice('설정 저장 완료');}catch(e){error('list-message',e.message);setBusy(false);if(e.status===409)await load();}finally{setBusy(false);}
  };
  $('prepare-round').onclick=async()=>{
    if(busy||loading||!data||channelId!=='national-cre'||!broadcastDate||data.auctionTarget?.prepared!==false)return;
    setBusy(true);error('list-message','');
    try{await client.api('national-rounds',{method:'POST',body:JSON.stringify({action:'prepare',date:broadcastDate})});setBusy(false);await load();notice('회차를 준비했어요. 이제 개체를 선택해 등록하세요.');}
    catch(e){error('list-message',e.message);}finally{setBusy(false);}
  };
  $('review-event').onchange=event=>{
    if(busy)return;data=null;vendorId='';status='submitted';broadcastDate='';requestedDate=null;chooseChannel(event.target.value);dateInitialized=false;preferredPart='1부';$('batch-part').value='1부';checked.clear();batchPending=null;notice('');
    const url=new URL(location.href);url.searchParams.set('channel',event.target.value);['broadcastDate','vendor','status'].forEach(key=>url.searchParams.delete(key));history.replaceState(null,'',url);setLinks();render();load();
  };
  $('login-form').onsubmit=async event=>{
    event.preventDefault();const button=event.submitter;button.disabled=true;error('login-error','');
    try{if(!await client.verifyAdmin($('password').value))throw Error('비밀번호를 확인해 주세요.');$('password').value='';await start();}
    catch(e){error('login-error',e.message);}finally{button.disabled=false;}
  };
  async function start(){
    try{
      if(!await client.verifyAdmin()){$('login-section').hidden=false;$('review-section').hidden=true;return;}
      $('login-section').hidden=true;$('review-section').hidden=false;
      const catalog=await client.api('channels?includeArchived=1');
      channels=catalog.channels.filter(channel=>channel.dataAdapter==='platform');
      $('review-event').innerHTML='<option value="">프로그램 선택</option>'+channels.filter(channel=>channel.nationalRound?.parentId!=='national-cre').map(channel=>`<option value="${esc(channel.id)}">${esc(channel.id==='national-cre'?'전국크레자랑':channel.name)}${channel.status==='archived'?' · 지난 경매':''}</option>`).join('');
      if(channelId&&!channels.some(channel=>channel.id===channelId)){data=null;render();throw Error('요청한 경매를 찾을 수 없어요. 경매를 다시 선택해 주세요.');}
      chooseChannel(channelId);$('review-event').value=selectedRound()?.id||channelId;setLinks();await load();
    }catch(e){error($('review-section').hidden?'login-error':'list-message',e.message);}
  }
  // Returning to this frame must not replace a checkbox during the first click.
  // Refresh is explicit; version checks reject stale approval/printing requests.
  start();
})();
