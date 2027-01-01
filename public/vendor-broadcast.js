(() => {
 'use strict';
 const $=s=>document.querySelector(s),Store=window.EntryPreviewStore,sheet=$('#sheet'),q=new URLSearchParams(location.search);
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labels={draft:'작성 중',changes_requested:'수정 필요',submitted:'접수 완료',approved:'경매 편성 완료'};
 const dateLabel=d=>new Date(d+'T20:00:00+09:00').toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'long'});
 const pending=e=>!e||!['submitted','approved'].includes(e.status),uid=()=>crypto.randomUUID();
 const koreanDay=value=>new Date(Date.parse(value)+9*3600000).toISOString().slice(0,10);
 let state,month='',selected='',slot=0,busy=false,draft=null,dirty=false,recovery={},recoveryQueue=Promise.resolve(),photoBusy=false,lastTrigger=null;
  const removed=new Map(),photoUrls=new Map(),editingSubmitted=new Set();
 let bulkDrafts=null,auctionPhotoItem=null,auctionPhotoPending=null,panelMode=false,pendingPanelId='';
  const auctionPhotoUndo=new Map(),auctionNameDrafts=new Map();
 const auctionItems=(date=selected)=>(state?.entryState.auctionItems||[]).filter(item=>item.date===date&&!item.archived);
  const rowHasData=row=>!!(row.sex||row.weight||row.hatchDate||row.note||row.photoIds?.length||row.parents?.sire?.photoId2||['sire','dam','sibling','hatchling'].some(side=>row.parents?.[side]?.photoId||row.parents?.[side]?.name?.trim()));
  const registrationOpen=r=>!!r?.session&&!r.participationBlocked&&!r.session?.participationBlocked&&!r.session?.paused&&!r.session?.opensOn&&r.date>=koreanDay(state.now)&&(!r.session.entriesDueAt||Date.parse(r.session.entriesDueAt)>Date.parse(state.now));
  function entryParents(e){return Object.fromEntries(['sire','dam','sibling','hatchling'].map(side=>{const p=state.entryState.parents.find(p=>p.id===e?.[side+'Id']);return [side,{name:p?.name||'',...(p?.morph?{morph:p.morph}:{}),photoId:p?.photoId||'',...(side==='sire'&&p?.photoId2?{photoId2:p.photoId2}:{})}]}))}
 function message(s){
  const target=sheet.open&&sheet.querySelector('#sheet-body .step-footer')?sheet.querySelector('#sheet-body .step-footer'):null;
  if(target){
   let status=sheet.querySelector('.entry-saved');
   if(!status){status=document.createElement('p');status.className='entry-saved';status.setAttribute('role','status');target.before(status);}
   status.textContent=s;if(status.timer)clearTimeout(status.timer);status.timer=setTimeout(()=>status.remove(),2800);
   return;
  }
  $('#notice').textContent=s;setTimeout(()=>{$('#notice').textContent=''},4500);
 }
 function params(){return {...(Store.code?{code:Store.code}:{token:Store.token}),event:'national-cre'}}
 function reservation(date=selected){
  if(panelMode){const entries=panelEntries(date),session=state.dates.find(d=>d.date===date);return {id:'panel:'+date,date,session,participationBlocked:session?.participationBlocked||panelLimit(date)===0,entries,entryIds:entries.map(e=>e.id),entryLimit:entries.length,completed:entries.filter(e=>['submitted','approved'].includes(e.status)).length};}
  return state.reservations.find(r=>r.date===date&&r.status==='confirmed');
 }
 const panelEntries=date=>(state.entryState.entries||[]).filter(e=>e.channelId==='national-cre'&&e.channelVendorId===state.vendor.id&&e.broadcastDate===date&&e.auctionKind==='event'&&e.status!=='deleted').sort((a,b)=>a.entryNumber-b.entryNumber);
 const panelLimit=date=>{
  const session=state.dates.find(d=>d.date===date);
  return session?.panelAssigned===true&&Number.isInteger(session.panelLimit)?Math.max(session.panelLimit,0):0;
 };
 const intakeOpen=()=>{
  const event=state.entryState.events?.find(e=>e.id===(state.channel?.id||'national-cre'));
  return !!event?.entriesOpen&&['active','draft'].includes(state.channel?.status||event.status||'active');
 };
 function panelAvailable(date){
  const session=state.dates.find(d=>d.date===date);
  return panelLimit(date)>0&&registrationOpen({date,session});
 }
 function canAddPanel(date){
  return panelAvailable(date)&&intakeOpen()&&!auctionItems(date).some(i=>i.auctionKind==='event')&&panelEntries(date).length<panelLimit(date);
 }
 function panelLink(date=selected){
  const assigned=auctionItems(date).filter(x=>x.auctionKind==='event');
  if(assigned.length)return `<section class="panel-registration"><button type="button" class="secondary" data-panel-date="${esc(date)}">패널개체 ${assigned.length}마리 보기</button></section>`;
  const rows=panelEntries(date),canAdd=canAddPanel(date);
  if(!canAdd&&!rows.length)return '';
  const canEdit=panelAvailable(date)&&(rows.some(e=>e.status==='submitted')||intakeOpen()&&(rows.some(e=>e.status!=='approved')||rows.length<panelLimit(date))||auctionItems(date).some(i=>i.auctionKind==='event'&&i.correction));
  const existing=rows.length?`<button type="button" class="secondary" data-panel-date="${esc(date)}">패널 개체 ${canEdit?'보기·수정':'기존 자료 보기'} (${rows.length}마리)</button>`:'';
  const add=canAdd?`<button type="button" class="secondary" data-panel-date="${esc(date)}" data-panel-create="1">패널 개체 ${rows.length?'추가':'등록'}</button>`:'';
  return '<section class="panel-registration">'+existing+add+'</section>';
 }
 function privacyControls(roles=[],attrs='',disabled=false){
  return `<fieldset class="photo-access" ${disabled?'disabled':''}><legend>송출</legend>
   <div>${['sire','dam'].map((role,i)=>`<label><input type="checkbox" role="switch" aria-label="${i?'모':'부'}개체 사진 송출" data-photo-access="${role}" ${attrs} ${roles.includes(role)?'':'checked'}><span><span class="photo-role">${i?'모':'부'}개체 </span>송출</span></label>`).join('')}</div></fieldset>`;
 }
 const privacySelection=el=>Array.from(el.querySelectorAll('[data-photo-access]:not(:checked)'),input=>input.dataset.photoAccess);
 function entryDestination(date){
  const d=state.dates.find(v=>v.date===date);
  return d&&window.CreoVendorWork&&window.OngMobile?.entryRound?.({date,name:window.CreoVendorWork.nationalTitle(d)})?.label||'';
 }
 async function reviewRows(rows){
  if(!window.CreoEntryReview)throw Error('미리보기를 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.');
  return window.CreoEntryReview.confirmEntries({
   entries:rows.map(({row,i})=>({...structuredClone(row),position:i+1,referenceDetails:structuredClone(row.parents)})),
   vendor:state.vendor,date:selected,roundLabel:entryDestination(selected),channelId:state.dates.find(d=>d.date===selected)?.previewChannelId||'national-cre',
   photoUrl:id=>{const m=photo(id);return m?.thumbnailUrl||m?.url||photoUrls.get(id);},
   submitLabel:rows.length>1?rows.length+'마리 저장':editingSubmitted.has(rows[0].row.id)?'수정 저장':'출품 등록'
  });
 }
 function openPanels(date){if(selected!==date)pendingPanelId='';selected=date;panelMode=true;
  const assigned=listedItems();
  if(assigned.length)openAuctionList();
  else openBulk();}
 async function addPanel(date){
  if(!canAddPanel(date))return;
  if(selected!==date)pendingPanelId='';
  selected=date;pendingPanelId||=uid();
  state=await request({type:'save-panels',date,submit:false,entries:[{entry:{id:pendingPanelId},expectedVersion:0}]});
  pendingPanelId='';
  openPanels(date);sheet.querySelector('.bulk-row:last-child select')?.focus();
 }
 function entry(r=reservation(),i=slot){return r?.entries[i]||null}
 const entryLimit=r=>r.entryLimit??Math.min(4,r.entryIds.length);
 const policyText=d=>`${d.regionName} ${d.regionVendorCount}개 업체 · 업체당 ${d.vendorEntryLimit??4}마리`;
 const mineDate=d=>d?.allRegions?!d.participationBlocked:d?.regionName===state.vendor.region;
  function editable(e=entry(),i=slot){
   if(i>=entryLimit(reservation())||!registrationOpen(reservation()))return false;
   const event=state.entryState.events.find(e=>e.id==='national-cre');
   if(e?.status==='submitted')return editingSubmitted.has(e.id)&&(event?.entriesOpen||['active','draft'].includes(event?.status||state.channel?.status));
   return (!e||['draft','changes_requested'].includes(e.status))&&event?.entriesOpen;
  }
 function task(d){
  if(d.participationBlocked||d.paused)return false;
  if(d.panelAssigned&&panelAvailable(d.date)&&intakeOpen()&&!panelEntries(d.date).some(e=>['submitted','approved'].includes(e.status))&&!auctionItems(d.date).some(i=>i.auctionKind==='event'))return true;
  if(auctionItems(d.date).some(i=>i.auctionKind!=='event'))return false;
  return mineDate(d)&&CreoVendorTasks.broadcastNeedsAction(d,state.reservations.find(r=>r.date===d.date&&r.status==='confirmed'),state.now,intakeOpen());
 }
 async function request(body){
  let requestId,storageKey='national-broadcast-request:'+Store.VENDOR,payload;
  if(body){payload=JSON.stringify(body);let saved;try{saved=JSON.parse(sessionStorage.getItem(storageKey)||'null')}catch{}
   requestId=saved?.payload===payload?saved.id:uid();sessionStorage.setItem(storageKey,JSON.stringify({payload,id:requestId}));
  }
  const url='/api/platform/vendor-bookings'+(body?'':'?'+new URLSearchParams(params()));
  let response;try{response=await ((!body&&window.OngFirstRead?.(url))||fetch(url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},cache:'no-store',...(body?{body:JSON.stringify({...body,requestId,...params()})}:{}),signal:AbortSignal.timeout(30000)}))}catch{throw Error('연결하지 못했어요. 작성 내용은 유지돼요. 다시 시도해 주세요.')}
  const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error||'다시 시도해 주세요.'),{status:response.status});
  if(body)sessionStorage.removeItem(storageKey);
  if(body?.type==='save-panels'&&body.submit||['delete-panel','reopen-panel'].includes(body?.type)){
   window.dispatchEvent(new Event('vendor-tasks-changed'));
  }
  return data;
 }
 function persistRecovery(){const value={nationalDrafts:structuredClone(recovery)};recoveryQueue=recoveryQueue.catch(()=>{}).then(()=>Store.recovery.save(value));return recoveryQueue}
  function fields(){const f=$('#entry-step-form');if(!f)return draft;const data=Object.fromEntries(new FormData(f));return {...draft,winnerOnlyPhotos:privacySelection(f),sex:data.sex||'',weight:String(data.weight||''),hatchDate:data.hatchDate||'',note:data.note||'',parents:Object.fromEntries(['sire','dam','sibling','hatchling'].map(side=>[side,{...draft.parents?.[side],name:data[side+'-name']??draft.parents?.[side]?.name??''}]))}}
 function capture(){if($('#bulk-entry-form')){captureBulk();return}if(!editable()||!draft)return;draft=fields();dirty=true;recovery[draft.id]={...draft};persistRecovery().catch(e=>{$('#step-error').textContent=e.message})}
 function photo(id){return state.entryState.media.find(m=>m.id===id)||Store.getState().media.find(m=>m.id===id)}
 function photoStatus(id,readonly,label,index){
  if(readonly||!photo(id)?.pending)return '';
  return `<div class="photo-pending" role="status"><p>${esc(label)}을 아직 전송하지 못했어요.</p><button type="button" data-action="retry-draft-photo" data-photo-id="${esc(id)}" ${Number.isInteger(index)?`data-index="${index}"`:''} aria-label="${esc(label)} 다시 전송">다시 전송</button></div>`;
 }
 function draftPhotoIds(row){
  return [...(row.photoIds||[]),...Object.values(row.parents||{}).map(p=>p.photoId),row.parents?.sire?.photoId2].filter(Boolean);
 }
 async function retryDraftPhoto(id,index){
  const bulk=Number.isInteger(index)&&!!bulkDrafts;
  if(bulk?!bulkEditable(index):!editable())return;
  const row=bulk?bulkDrafts[index]:draft;
  if(!row||!draftPhotoIds(row).includes(id))return;
  capture();const scroll=$('.bulk-scroll')?.scrollTop;let failure;
  try{await Store.send({type:'retry-photo',id})}catch(error){failure=error}
  state.entryState.media=Store.getState().media;
  if(bulk){openBulk();$(`[data-bulk-row="${index}"] details`).open=true;$('.bulk-scroll').scrollTop=scroll;}
  else openDate(selected,slot);
  const target=bulk?$(`[data-bulk-row="${index}"]`):sheet;
  target.querySelector('[data-action="retry-draft-photo"]')?.focus();
  if(failure)throw failure;
  target.querySelector('input[type=file]')?.focus();
  message('사진을 전송했어요. 입력창에서 저장을 완료해 주세요.');
 }
 function photoBlock(readonly){
  return `<fieldset class="parent-photo-fields"><legend>사진</legend>${draftPhotos(draft,readonly)}</fieldset>`;
 }
 function setBusy(value){busy=value;sheet.querySelectorAll('button').forEach(el=>el.disabled=value);const scroll=sheet.querySelector('.entry-step-scroll');if(scroll)scroll.inert=value;$('#refresh').disabled=value}
 function auctionItem(id,channelId){return auctionItems().find(item=>item.id===id&&(item.channelId||'national-cre')===(channelId||'national-cre'))}
 function auctionParentKey(item,side){return (item.channelId||'national-cre')+':'+item.id+':'+side}
 function photoRow({side,label,prefix,url,info,readonly,upload,name,nameAttrs,actions,actionPrefix,undo,uploadId,urls=[]}){
  const camera='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 6h4l2-3h4l2 3h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z"/><circle cx="12" cy="12.5" r="4"/></svg>';
  const full=prefix+label,verb=url?'교체':'추가',count=urls.length;
  if(!url&&!count&&(side==='sire'||side==='dam'))upload+=' data-parent-picker';
  const heading=readonly?(count?'등록됨':'미등록'):'사진 '+verb;
  const field=side==='animal'
   ?count>1?`<span class="entry-photo-note">기존 사진 ${count}장</span>`:`<label class="entry-photo-add" ${readonly?'':`for="${uploadId}"`}>${heading}<small>${count} / 1</small></label>`
   :`<input type="text" aria-label="${full} 이름" placeholder="${label} 이름" maxlength="10" autocomplete="off" value="${esc(name)}" ${nameAttrs} ${readonly?'readonly':''}>`;
  const detail=info?'<small class="entry-parent-info">'+esc(info)+'</small>':'';
  const undoAction=undo&&!readonly?`<button type="button" class="photo-undo" data-action="${actionPrefix}undo-photo" ${actions} data-side="${side}" aria-label="${full} 사진 삭제 취소">삭제 취소</button>`:'';
  if(side==='sire'||(side==='animal'&&count>1)){
   const n=count,canEdit=!readonly&&side==='sire',canAdd=canEdit&&n<2;
   const thumbs=urls.map((src,i)=>`<div class="entry-photo-thumb">
    <label class="entry-photo-replace"><img src="${esc(src)}" alt="${full} 사진 ${i+1}">
     ${canEdit?`<input type="file" accept="image/jpeg,image/png,image/webp" ${upload} data-photo-index="${i}" aria-label="${full} 사진 ${i+1} 교체">`:''}</label>
    ${readonly?'':`<button type="button" class="entry-photo-clear" data-action="${actionPrefix}remove-photo" ${actions} data-side="${side}" data-photo-index="${i}" aria-label="${full} 사진 ${i+1} 삭제">×</button>`}
   </div>`).join('');
   return `<div class="entry-photo-row" data-photo-kind="${side}">
    <div class="entry-photo-slot">
     <label class="entry-photo-trigger">${camera}<span>${label}</span>${side==='sire'?`<small class="entry-photo-count">${n} / 2</small>`:''}
      ${canAdd?`<input type="file" id="${uploadId}" accept="image/jpeg,image/png,image/webp" ${upload} ${n?'':'multiple'} aria-label="${full} 사진 추가, ${n}장 등록, 최대 2장">`:''}</label>
    </div>
    <div class="entry-photo-identity"><div class="entry-photo-fields">${field}${undoAction}</div>${detail}
     ${n?`<div class="entry-photo-thumbs">${thumbs}${canAdd?`<label class="entry-photo-thumb-add" for="${uploadId}" aria-hidden="true">＋</label>`:''}</div>`:''}
    </div>
   </div>`;
  }
  return `<div class="entry-photo-row" data-photo-kind="${side}">
   <div class="entry-photo-slot">
    <label class="entry-photo-trigger">${url?`<img src="${esc(url)}" alt="${full} 사진">`:camera}<span>${label}</span>
     ${readonly?'':`<input type="file" ${uploadId?`id="${uploadId}"`:''} accept="image/jpeg,image/png,image/webp" ${upload} aria-label="${full} 사진 ${verb}">`}</label>
    ${url&&!readonly?`<button type="button" class="entry-photo-clear" data-action="${actionPrefix}remove-photo" ${actions} data-side="${side}" aria-label="${full} 사진 삭제">×</button>`:''}
   </div>
   <div class="entry-photo-identity"><div class="entry-photo-fields">${field}${undoAction}</div>${detail}</div>
  </div>`;
 }
 function listedItems(){
  return auctionItems().filter(i=>panelMode?i.auctionKind==='event':i.auctionKind!=='event')
   .sort((a,b)=>String(a.displayNumber).localeCompare(String(b.displayNumber),'en',{numeric:true}));
 }
 function lotSummary(item){
  const t=item.traits||{},image=item.media?.[0],src=image?.thumbnailUrl||image?.url;
  const sex=({male:'수컷',female:'암컷',unknown:'미구분'})[t.sex]||'';
  const facts=[sex,t.weight?t.weight+'g':'',t.hatchDate?.replaceAll('-','.')].filter(Boolean).join('  ');
  const note=t.morph||item.correction?.note?.split('\n')[0]||'';
  return `<span class="lot-thumb">${src?'<img loading="lazy" decoding="async" alt="" src="'+esc(src)+'">':''}</span>
   <span class="lot-summary"><span class="lot-name"><strong>${esc(item.displayNumber)}</strong>${note?'<span>'+esc(note)+'</span>':''}</span>
    <span class="lot-facts" aria-label="성별, 체중(g), 출생년월일">${esc(facts)}</span></span>
   <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>`;
 }
 function filterLots(input){
  const compact=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  const q=compact(input.value),table=input.closest('.auction-photo-table');
  let count=0;
  for(const row of table.querySelectorAll('.auction-photo-row')){
   const terms=compact(row.dataset.terms);
   row.hidden=!!q&&!( /^\d+$/.test(q)?terms.split('|',1)[0]:terms).includes(q);
   if(!row.hidden)count++;
  }
  table.querySelector('[role=status]').textContent=q?(count?'검색 결과 '+count+'마리':'검색 결과가 없어요'):'';
  table.querySelector('[data-reset-search]').hidden=!input.value;
 }
 async function openCorrection(id,channelId){
  if(auctionPhotoPending)throw Error('사진 저장을 먼저 완료해 주세요.');
  await saveAuctionNames();
  auctionPhotoItem=null;
  const item=auctionItem(id,channelId);
  if(!item?.correction||!window.CreoAssignedEdit)throw Error('개체 정보를 다시 불러와 주세요.');
  let newPhotoId='';
  async function refresh(next){
   state=next;
   await Store.read({state:state.entryState});
   refreshAuctionPhotos();renderCalendar();$('#step-error').textContent='';
  }
  window.CreoAssignedEdit.open({
   item,today:koreanDay(state.now),
   bindParent:bindParentName,
   pickParent:(role,trigger,onUpload,onPick)=>{
    const scope=state.entryState,owner=Store.VENDOR||scope.ownerId;
    if(!owner)return false;
    const parents=scope.parents.filter(p=>p.vendorId===owner);
    return window.CreoParentPicker?.open({role,trigger,parents,media:scope.media,onUpload,
     onPick:p=>{if(trigger.isConnected&&scope===state.entryState&&parents.includes(p))onPick(p,scope.media)}});
   },
   uploadReference:async(side,file)=>(await uploadSelection({files:[file],dataset:{}},side,0)).photoId,
   upload:async input=>{
    // Keep the original file input intact if validation or an upload fails.
    const {photoId}=await uploadSelection({files:input.files,dataset:{}},'animal',0);
    newPhotoId=photoId;return photoId;
   },
   save:async(changes,parentChanges)=>{
    for(const group of Object.values(parentChanges||{})){
     for(const photoId of [group.photoId,group.photoId2])if(photoId&&photo(photoId)?.pending){
      const result=await Store.send({type:'retry-photo',id:photoId});
      state.entryState.media=result.state.media;
     }
    }
    if(newPhotoId&&changes.photoId===newPhotoId&&photo(newPhotoId)?.pending){
     const result=await Store.send({type:'retry-photo',id:newPhotoId});
     state.entryState.media=result.state.media;
    }
    const next=await request({type:'correct-assigned',itemId:id,itemChannelId:channelId,entryId:item.correction.entryId,revisions:item.correction.revisions,expectedVersion:item.correction.version,expectedUpdatedAt:item.updatedAt,changes,parentChanges});
    await refresh(next);
    message(item.displayNumber+' 개체 정보를 수정했어요.');
   },
   reload:async()=>refresh(await request()),
   restoreFocus:()=>{
    const button=[...sheet.querySelectorAll('[data-action="correct-assigned"]')].find(b=>b.dataset.item===id&&b.dataset.itemChannel===channelId);
    (button||sheet.querySelector('[data-action="close"]'))?.focus({preventScroll:true});
   }
  });
 }
 function auctionPhotoList(items=auctionItems()){
  const lookup=items.length>=8?`<div class="lot-find"><input type="search" autocomplete="off" enterkeyhint="search" aria-label="번호, 모프, 부모 이름 검색" placeholder="번호, 모프, 부모 이름 검색" data-lot-query><button type="button" aria-label="검색어 지우기" data-reset-search hidden>×</button><span role="status"></span></div>`:'';
  return `<div class="auction-photo-table" id="auction-photo-table">${lookup}${items.map(item=>{
   const number=esc(item.displayNumber);
   const terms=[item.displayNumber,item.traits?.morph,item.correction?.note,...(item.parents||[]).map(p=>p.name)].filter(Boolean).join('|');
   const start=`<section class="auction-photo-row" aria-label="${number}" data-terms="${esc(terms)}" data-lot-key="${esc(JSON.stringify([item.channelId||'national-cre',item.id]))}">`;
   if(item.canEdit&&item.correction)return start+`<button type="button" class="auction-correction lot-line" data-action="correct-assigned" data-item="${esc(item.id)}" data-item-channel="${esc(item.channelId||'national-cre')}" aria-haspopup="dialog">${lotSummary(item)}</button></section>`;
   return start+`<details class="lot-more"><summary class="lot-line">${lotSummary(item)}</summary><div class="auction-photo-tools">${[['sire','부'],['dam','모'],['sibling','동배'],['hatchling','해츨링']].map(([side,label])=>{
    const parent=item.parents?.find(p=>p.role===side),media=parent?.media?.[0],url=media?.thumbnailUrl||media?.url,key=auctionParentKey(item,side),name=auctionNameDrafts.get(key)?.name??parent?.name??'',identity=`data-item="${esc(item.id)}" data-item-channel="${esc(item.channelId||'national-cre')}"`;
    return photoRow({side,info:parent?.morph,label:side==='sire'||side==='dam'?label+'개체':label,prefix:number+' ',url,readonly:!item.canEdit,
     upload:`data-auction-parent="${side}" ${identity}`,name,nameAttrs:item.canEdit?`data-auction-name="${side}" ${identity}`:'',
     actions:identity,actionPrefix:'auction-',undo:auctionPhotoUndo.has(key),uploadId:'auction-'+side+'-'+esc(item.channelId||'national-cre')+'-'+esc(item.id),
     urls:side==='sire'?(parent?.media||[]).map(m=>m.thumbnailUrl||m.url):[]});
   }).join('')}</div>${privacyControls(item.winnerOnlyPhotos,`data-auction-access="${esc(item.id)}" data-item-channel="${esc(item.channelId||'national-cre')}"`,!item.canEdit)}${!item.canEdit?'<span class="auction-readonly">보기 전용</span>':''}</details></section>`;
  }).join('')}${auctionPhotoPending?`<button type="button" class="text" data-action="auction-retry-photo">저장 다시 시도</button>`:''}<button type="button" class="secondary auction-name-save" data-action="auction-save-names" ${auctionNameDrafts.size?'':'hidden'}>이름 저장</button></div>`;
 }
 function openAuctionList(){
  draft=null;bulkDrafts=null;auctionPhotoItem=null;dirty=false;
  modal(dateLabel(selected),`<div class="entry-step-scroll bulk-scroll"><div class="entry-progress"><h3>${panelMode?'패널 개체':'방송 개체'}</h3><span>${listedItems().length}마리</span></div>${auctionPhotoList(listedItems())}</div><p class="form-error" id="step-error" role="alert"></p><div class="step-footer"><button class="primary" data-action="close">닫기</button></div>`,true);
  sheet.classList.add('bulk-sheet');
 }
 function refreshAuctionPhotos(){
  const table=$('#auction-photo-table');
  if(table){
   const query=table.querySelector?.('[data-lot-query]')?.value;
   const expanded=new Set([...(table.querySelectorAll?.('.lot-more[open]')||[])].map(d=>d.closest('section').dataset.lotKey));
   const scroll=table.closest?.('.bulk-scroll'),top=scroll?.scrollTop;
   table.outerHTML=auctionPhotoList(listedItems());
   const next=$('#auction-photo-table');
   bindParentInputs(next);
   if(query){const field=next.querySelector('[data-lot-query]');if(field){field.value=query;filterLots(field)}}
   if(expanded.size)for(const d of next.querySelectorAll('.lot-more'))d.open=expanded.has(d.closest('section').dataset.lotKey);
   if(scroll)scroll.scrollTop=top;
  }
  if(auctionPhotoItem)auctionPhotoItem=auctionItem(auctionPhotoItem.id,auctionPhotoItem.channelId);
 }
  async function saveAuctionPhoto(side,changes){return saveAuctionParent(side,changes)}
  function updateAuctionPhotoUndo(item,side,changes){
   if(changes.photoId===undefined&&changes.photoId2===undefined)return;
   const key=auctionParentKey(item,side),saved=item.parentPhotoIds||{};
   auctionPhotoUndo.delete(key);
   if(changes.photoId||changes.photoId2)return;
   if(changes.photoId2===''){
    if(saved.sire2)auctionPhotoUndo.set(key,{photoId2:saved.sire2});
   }else if(saved[side]){
    // Deleting the first photo promotes the second. Undo must restore both slots.
    if(side==='sire'&&item.parents?.find(p=>p.role==='sire')?.media?.[1]&&!saved.sire2)return;
    auctionPhotoUndo.set(key,{photoId:saved[side],...(side==='sire'?{photoId2:saved.sire2||''}:{})});
   }
  }
  async function saveAuctionParent(side,changes){
  const item=auctionPhotoItem;if(!item?.canEdit)return;
   const nameDraft=auctionNameDrafts.get(auctionParentKey(item,side)),body={referenceVersion:nameDraft?.referenceVersion||item.correction?.references?.[side],...changes,itemId:item.id,itemChannelId:item.channelId||'national-cre',side,...(nameDraft?{name:nameDraft.name}:{}),expectedUpdatedAt:nameDraft?.expectedUpdatedAt||item.updatedAt};
   const pending=JSON.stringify(auctionPhotoPending)===JSON.stringify(body)?auctionPhotoPending:body;
  auctionPhotoPending=pending;
  for(const id of [pending.photoId,pending.photoId2])if(id&&Store.getState().media.find(m=>m.id===id)?.pending)await Store.send({type:'retry-photo',id});
   state=await request({type:'parent-photos',...pending});auctionPhotoPending=null;
   auctionNameDrafts.delete(auctionParentKey(item,side));
   updateAuctionPhotoUndo(item,side,pending);
   const updated=auctionItem(item.id,item.channelId);
   for(const row of auctionNameDrafts.values())if(row.itemId===item.id&&row.itemChannelId===pending.itemChannelId&&row.expectedUpdatedAt===pending.expectedUpdatedAt)row.expectedUpdatedAt=updated.updatedAt;
   await Store.read({state:state.entryState});refreshAuctionPhotos();$('#step-error').textContent='';renderCalendar();message('부·모·동배·해츨링 정보를 저장했어요');
 }
  async function saveAuctionNames(){for(const row of [...auctionNameDrafts.values()]){auctionPhotoItem=auctionItem(row.itemId,row.itemChannelId);if(!auctionPhotoItem?.canEdit)throw Error('개체 상태가 변경됐어요. 최신 자료를 불러와 주세요.');await saveAuctionParent(row.side,{name:row.name})}}
  function captureAuctionName(input){
   const item=auctionItem(input.dataset.item,input.dataset.itemChannel),side=input.dataset.auctionName;if(!item?.canEdit)return;
   const key=auctionParentKey(item,side),name=input.value,previous=auctionNameDrafts.get(key);
   if(name===(item.parents?.find(p=>p.role===side)?.name||''))auctionNameDrafts.delete(key);
   else auctionNameDrafts.set(key,{itemId:item.id,itemChannelId:item.channelId||'national-cre',side,name,referenceVersion:previous?.referenceVersion||item.correction?.references?.[side],expectedUpdatedAt:previous?.expectedUpdatedAt||item.updatedAt});
   const save=$('[data-action="auction-save-names"]');if(save)save.hidden=!auctionNameDrafts.size;
  }
 function auctionPhotoError(error){
  $('#step-error').textContent=error.message;
  if(error.status===409)$('#step-error').insertAdjacentHTML('beforeend',' <button type="button" class="text" data-action="auction-photo-refresh">최신 자료 불러오기</button>');
 }
 function modal(title,body,editing=false){
  const label=selected&&title===dateLabel(selected)?entryDestination(selected):'';
  $('#sheet-title').textContent=label||title;$('#sheet-body').innerHTML=body;sheet.className='broadcast-sheet'+(editing?' entry-sheet':'');
  sheet.querySelectorAll('textarea[data-entry-note]').forEach(input=>{
   const index=Number(input.dataset.entryNote),previous=reservation()?.entries[index];
   input.entryNoteField=window.EntryNotePolicy.bind(input,{previous:previous?previous.note??'':undefined,counter:$('#note-count-'+index),error:$('#note-hint-'+index),onChange:result=>{const error=$('#step-error');if(result.valid&&error&&[window.EntryNotePolicy.MESSAGE,`개체 ${index+1}: ${window.EntryNotePolicy.MESSAGE}`].includes(error.textContent))error.textContent='';}});
  });
  window.OngNational?.formatForm(sheet);
  bindParentInputs(sheet);
  window.OngMobile?.dock(sheet,close);
  if(!sheet.open){lastTrigger=document.activeElement;sheet.showModal()}
 }
 function permitKey(v){
  const permit=window.CreoVendorTransferProfile;
  return v&&Store.live&&Store.transferProfile&&permit&&!permit.restricted(v.vendor)?
   'event:'+JSON.stringify([v.channel.id,v.vendor.id]):'';
 }
 function checkFiling(v,button,resume=false){
  const key=permitKey(v);if(!key||v!==state)return;
  return window.CreoVendorTransferProfile.ensure({key,button,resume,request:body=>Store.transferProfile(body),
   active:()=>v===state&&(!button||button.isConnected)&&!sheet.open});
 }
 function panelHome(){
  return state.dates.find(d=>d.panelOnly&&d.panelAssigned&&d.date>=koreanDay(state.now));
 }
 function renderPanelHome(d){
  const booked=auctionItems(d.date).filter(i=>i.auctionKind==='event');
  const current=booked[0]||panelEntries(d.date)[0];
  const open=registrationOpen({date:d.date,session:d})&&['draft','active'].includes(state.channel.status)&&
   state.entryState.events?.find(e=>e.id===state.channel.id)?.entriesOpen!==false;
  const label=booked.length?'방송 등록 완료':current?labels[current.status]||'등록 내역':open?'등록 가능':'접수 마감';
  const canRevise=current?.status==='submitted'&&registrationOpen({date:d.date,session:d})&&['draft','active'].includes(state.channel.status);
  const canUpdate=canRevise||open&&current?.status!=='approved'||auctionItems(d.date).some(i=>i.auctionKind==='event'&&i.correction);
  const button=current?(canUpdate?'패널개체 보기·수정':'패널개체 보기'):'패널개체 추가';
  $('#main h1').textContent='패널 출품';
  const content=$('#calendar-content');
  content.innerHTML=`<section class="my-broadcasts" aria-label="특별 패널 출품">
   <article class="vendor-round-card panel-round">
    <h2>${esc(d.regionName)}</h2><p class="round-region">${esc(dateLabel(d.date))} 오후 8시</p>
    <div class="profile-row panel-permit"><div>야생동물 영업허가<small data-permit-summary>보유 여부 확인</small></div><button class="text" type="button" id="panel-permit">설정</button></div>
    <p class="round-status">패널개체 ${booked.length||d.panelLimit}마리 · ${esc(label)}</p>
    ${current||open?`<button type="button" class="primary" data-panel-date="${esc(d.date)}"${current?'':' data-panel-create="1"'}>${button}</button>`:''}
   </article>
  </section>`;
  const permit=$('#panel-permit');
  if(permitKey(state))checkFiling(state,permit);
  else permit.closest('.panel-permit').remove();
 }
 function showEntries(){
  window.OngNational?.show({state,photo,recovery,auctionItems,panelEntries,startRegistration,entryLimit,registrationOpen,intakeOpen,panelAvailable,canAddPanel,
   filingKey:()=>permitKey(state),resumeFiling:()=>checkFiling(state,panelHome()?$('#panel-permit'):null,true),
   current:()=>selected,openDate,openPanels,
   openAssigned(date,item){
    selected=date;panelMode=item.auctionKind==='event';openAuctionList();
    if(item.canEdit&&item.correction)run(()=>openCorrection(item.id,item.channelId||'national-cre'));
   },
   addPanelEntry(date){
    if(!canAddPanel(date)||sheet.open)return;
    return run(async()=>{
     await window.CreoVendorTransferProfile?.priority();
     if(!panelEntries(date).length&&!await window.CreoEntryReview.confirmPanel())return;
     if(!sheet.open)await addPanel(date);
    });
   }
  });
 }
 function renderCalendar(){
  window.OngMobile?.putBack();
  const panel=panelHome();
  if(panel){renderPanelHome(panel);showEntries();return;}
  $('#main h1').textContent='출품 관리';
   const calendarOpen=$('#all-broadcast-dates')?.open,deliveryOpen=$('#vendor-delivery')?.open;
  const months=[...new Set(state.dates.map(d=>d.date.slice(0,7)))];
  if(!months.includes(month))month=months[0];
  const [year,m]=month.split('-').map(Number),count=new Date(Date.UTC(year,m,0)).getUTCDate(),offset=new Date(Date.UTC(year,m-1,1)).getUTCDay();
  let cells='<span aria-hidden="true"></span>'.repeat(offset);
  for(let n=1;n<=count;n++){const k=month+'-'+String(n).padStart(2,'0'),d=state.dates.find(d=>d.date===k),mine=mineDate(d)||d?.panelAssigned,attention=d&&task(d);
   const regionLabel=d?.allRegions?'대자랑':d&&({'서울·인천':'서울\n인천','전라·충청':'전라\n충청','대구·경북':'대구\n경북','부산·울산·경남':'부울경'}[d.regionName]||d.regionName);
    cells+=`<button class="day ${d?'event':''} ${mine?'mine':''} ${k===selected?'selected':''}" ${d?`data-date="${k}" aria-label="${m}월 ${n}일 ${d.regionName} 방송${attention?', 개체 등록 필요':mine?', 내 출품 보기':''}"`:'disabled'}><span>${n}</span>${attention?'<i class="calendar-attention" aria-hidden="true"></i>':''}${d?`<small class="calendar-region">${esc(regionLabel)}</small>${mine?'<small class="calendar-mine">내 방송</small>':''}`:''}</button>`;
  }
   $('#calendar-content').innerHTML=`${roundCards()}<details id="all-broadcast-dates" class="vendor-secondary" ${calendarOpen?'open':''}><summary>전체 방송 달력</summary><section class="broadcast-calendar" aria-label="방송 달력"><div class="calendar-head"><h2>${year}년 ${m}월</h2><div><button class="icon" style="display:inline-grid" data-month="-1" aria-label="이전 달" ${month===months[0]?'disabled':''}>‹</button><button class="icon" style="display:inline-grid" data-month="1" aria-label="다음 달" ${month===months.at(-1)?'disabled':''}>›</button></div></div><div class="week" aria-hidden="true">${'일월화수목금토'.split('').map(s=>'<div>'+s+'</div>').join('')}</div><div class="dates">${cells}</div></section></details><details id="vendor-delivery" class="vendor-secondary" ${deliveryOpen?'open':''}><summary>개체 보내는 방법·운송 일정</summary><p class="inbound-notice">받는 사람은 <strong>전크자</strong>로 적어주세요.</p><div id="vendor-inbound"></div></details>`;
  for(const card of document.querySelectorAll('.vendor-round-card')){
   const date=card.querySelector('[data-date]')?.dataset.date;
   const d=state.dates.find(d=>d.date===date);
   if(date>=koreanDay(state.now)&&(d?.participationBlocked||state.reservations.some(r=>r.date===date&&r.participationBlocked))){
    card.querySelector('.round-status').textContent='참여 보류 · 등록 자료는 보관됩니다.';
    const button=card.querySelector('button[data-date]');button.textContent='기존 출품 내역 보기';button.classList.remove('registration-task');button.removeAttribute('data-start-registration');card.querySelector('.parent-task')?.remove();
   }
   if(d?.panelAssigned&&(d.panelOnly||!d.allRegions)&&d.regionName!==state.vendor.region&&!state.reservations.some(r=>r.date===date&&r.status==='confirmed')&&!auctionItems(date).some(i=>i.auctionKind!=='event')){
    card.querySelector('.round-status').textContent=!panelAvailable(date)||!intakeOpen()&&!panelEntries(date).length?'패널 참여 · 접수 마감':`패널 참여 · ${panelEntries(date).length} / ${panelLimit(date)}마리 등록`;
    card.querySelector('button[data-date]').remove();
    card.querySelector('.parent-task')?.remove();
   }else if(d?.paused&&!d.participationBlocked&&date>=koreanDay(state.now)){
    card.querySelector('.round-status').textContent='접수 마감';
    const button=card.querySelector('button[data-date]');
    button.textContent='출품 내역 보기';button.classList.remove('registration-task');button.removeAttribute('data-start-registration');
    card.querySelector('.parent-task')?.remove();
   }
   if(date&&(date>=koreanDay(state.now)||panelEntries(date).length))card.insertAdjacentHTML('beforeend',panelLink(date));
  }
  if(!window.OngNational)renderInbound();
  showEntries();
 }
  function roundCards(){
   const rounds=CreoVendorTasks.vendorBroadcasts(state),upcoming=rounds.filter(r=>!r.past),past=rounds.filter(r=>r.past&&(r.reservation||r.count)).reverse();
   const card=r=>`<article class="vendor-round-card" aria-label="${esc(dateLabel(r.date)+' '+r.region)}"><p class="round-eyebrow">${r.past?'지난 방송':'내 방송일'}</p><h2>${esc(dateLabel(r.date))}</h2><p class="round-region">${esc(r.region)}${r.allRegions?'':'편'} · 오후 8시</p><p class="round-status">${r.past?'방송 종료 · '+r.count+'마리':r.assigned?'방송 등록 완료 · '+r.count+'마리':r.complete?'출품 접수 완료 · '+r.submitted+'마리':r.needsChanges?'수정할 개체가 있어요':r.reservation?r.submitted+' / '+r.entryLimit+'마리 접수 · 작성 중':r.canStart?'업체당 '+r.entryLimit+'마리':!intakeOpen()?'접수 마감':'접수 일정 확인이 필요해요.'}</p><button type="button" class="primary ${!r.complete&&!r.past?'registration-task':''}" data-date="${r.date}"${!r.past&&r.canStart&&!r.reservation&&!r.assigned?' data-start-registration="true"':''}>${r.past?'출품 내역 보기':r.assigned?'방송 개체 보기':r.complete?'등록한 개체 보기·수정':r.reservation?'개체 등록 이어하기':r.canStart?'개체 등록 시작':'방송 정보 보기'}</button>${r.count&&!r.past&&!r.assigned?`<button type="button" class="parent-task" data-date="${r.date}" data-photos="true"><span><strong>부·모·동배·해츨링 사진·이름 ${r.past?'보기':'등록'}</strong><small>${r.missingSire||r.missingDam?`부 사진 ${r.missingSire}마리 · 모 사진 ${r.missingDam}마리 미등록`:'부·모 사진 등록됨'}</small></span><span aria-hidden="true">›</span></button>`:''}</article>`;
   return `<section class="my-broadcasts" aria-label="내 출품 관리">${upcoming.map(card).join('')||(!past.length?'<p class="vendor-empty">방송 8일 전부터 출품할 수 있어요. 일정은 전체 달력에서 확인해 주세요.</p>':'')}${past.length?`<details class="vendor-secondary"><summary>지난 출품 내역 · ${past.length}회</summary>${past.map(card).join('')}</details>`:''}</section>`;
  }
 function renderInbound(){window.CreoInbound?.render({state,month,redraw:renderCalendar,openDate,save:async(carrier,originId)=>{state=await request({type:'inbound-origin',carrier,originId,expectedVersion:state.version})}})}
 async function load(){
  $('#load-error').textContent='';$('#refresh').disabled=true;
  const legacyInbound=!window.OngNational;
  try{
   const next=await request();
   if(next.mode!=='regional-cycle-v1'){location.replace('/vendor-bookings.html?'+new URLSearchParams(params()));return}
   if(q.get('event')&&q.get('event')!==next.channel.id){const canonical=new URL(location.href);canonical.searchParams.set('event',next.channel.id);location.replace(canonical.href);return;}
   await Store.read({state:{...next.entryState,bookingSummary:{enabled:true,mode:next.mode}}});recovery=Store.recovery.read()?.nationalDrafts||{};state=next;
   if(!month)month=(state.dates.find(d=>d.date>=koreanDay(state.now)&&(mineDate(d)||d.panelAssigned))||state.dates[0]).date.slice(0,7);
   $('#company-name').textContent=state.vendor.name;
   if(!panelHome())checkFiling(next);
   $('#nav-broadcast').href=location.pathname+location.search;$('#nav-settlement').href=Store.pageUrl('settlement');$('#nav-profile').href=Store.pageUrl('profile');window.CreoVendorShell.mount($('.channel-vendor-nav'),{active:'booking',companyName:state.vendor.name});$('.channel-vendor-nav').hidden=false;
   $('#channel-picker').href='/vendor-access.html?'+new URLSearchParams({section:'channels',...(q.get('portal')?{company:q.get('portal')}:{})});
   renderCalendar();
   if(legacyInbound&&!state.inboundScheduleReview)window.CreoInbound?.ready().then(()=>{if(state&&!panelHome())renderCalendar()});
  }catch(e){
   $('#load-error').textContent=e.message;
   if(!state||e.status===401){state=null;$('#calendar-content').innerHTML='';$('.channel-vendor-nav').hidden=true;}
   if(e.status===401)$('#load-error').insertAdjacentHTML('beforeend',' <a class="text" href="/vendor-access.html">다시 로그인</a>');
  }finally{$('#refresh').disabled=false}
 }
 function startRegistration(date){
  if(busy||photoBusy)return;
  const d=state.dates.find(d=>d.date===date);if(!d||d.participationBlocked||d.paused||d.opensOn)return;
  openDate(date);
  if(reservation(date)||d.maxQuantityAvailable<(d.vendorEntryLimit??4))return;
  return run(async()=>{state=await request({type:'reserve',date,quantity:d.vendorEntryLimit??4});openDate(date);renderCalendar();sheet.querySelector('[name="sex-0"]')?.focus();});
 }
 function openDate(date,index){
  panelMode=false;
  const d=state.dates.find(d=>d.date===date),r=reservation(date);if(!d)return;
  if(d.opensOn){message(dateLabel(d.opensOn)+'부터 출품할 수 있어요.');return;}
  selected=date;
  if(d.panelAssigned&&(d.panelOnly||!d.allRegions)&&d.regionName!==state.vendor.region&&!r&&!auctionItems(date).some(i=>i.auctionKind!=='event')){openPanels(date);return;}
  if(auctionItems(date).some(i=>i.auctionKind!=='event')){openAuctionList();return}
  auctionPhotoItem=null;
  if(r&&index===undefined){openBulk();return}
  bulkDrafts=null;
  if(!r){modal(dateLabel(date),`<div class="broadcast-empty"><p class="eyebrow">${esc(d.regionName)} · 오후 8시</p><h3>${mineDate(d)?'개체 미등록':esc(d.regionName)+' 방송'}</h3><p class="muted">${esc(d.reason||policyText(d))}</p></div>${d.maxQuantityAvailable>=(d.vendorEntryLimit??4)?'<button class="primary" data-action="reserve">출품 개체 등록</button>':''}<p class="form-error" id="step-error" role="alert"></p>`);return}
  slot=index??r.entries.findIndex(pending);if(slot<0)slot=0;
  const e=entry(),saved=recovery[r.entryIds[slot]],canEdit=editable(e);
  draft=saved&&canEdit?structuredClone(saved):{id:r.entryIds[slot],version:e?.version||0,sex:e?.sex||'',weight:e?.weight||'',hatchDate:e?.hatchDate||'',photoIds:e?.photoIds||[],winnerOnlyPhotos:e?.winnerOnlyPhotos||[],note:e?.note||'',parents:entryParents(e)};
  dirty=!!(saved&&canEdit);const conflict=dirty&&draft.version!==(e?.version||0);
  modal(dateLabel(date),`<form id="entry-step-form" novalidate><div class="entry-step-scroll"><div class="entry-progress"><h3>출품 개체</h3><span>${r.completed}마리 제출</span></div><div class="entry-steps" aria-label="출품 개체">${r.entries.slice(0,entryLimit(r)).map((e,i)=>`<button type="button" data-slot="${i}" aria-label="개체 ${i+1}, ${labels[e?.status]||'미등록'}" ${slot===i?'aria-current="step"':''}><span>${i+1}</span><small>${labels[e?.status]||'미등록'}</small></button>`).join('')}</div>
   ${e?.reason?`<p class="entry-reason">${esc(e.reason)}</p>`:''}${conflict?'<p class="entry-reason">다른 화면에서 변경됐어요. 작성 내용을 확인한 뒤 최신 자료를 불러와 주세요.</p><button type="button" class="text" data-action="discard">최신 자료 불러오기</button>':''}
   <fieldset class="sex-options" ${canEdit&&!conflict?'':'disabled'}><legend>성별</legend><div>${[['female','암컷'],['male','수컷'],['unknown','미구분']].map(([v,l])=>`<label><input type="radio" name="sex" required value="${v}" ${draft.sex===v?'checked':''}><span>${l}</span></label>`).join('')}</div></fieldset>
   <div class="step-basics"><label class="field">체중<span class="weight-input"><input name="weight" type="number" required min=".01" max="1000" step=".01" inputmode="decimal" value="${esc(draft.weight)}" ${canEdit&&!conflict?'':'readonly'}><span>g</span></span></label><label class="field">출생년월일<input name="hatchDate" type="date" required max="${koreanDay(state.now)}" value="${esc(draft.hatchDate)}" ${canEdit&&!conflict?'':'readonly'}></label></div>
   <label class="field step-extra">비고 <span class="muted">(선택 · 40자, 최대 3줄)</span><textarea name="note" data-entry-note="${slot}" aria-describedby="note-count-${slot} note-hint-${slot}" rows="3" placeholder="모프, 특징 등" ${canEdit&&!conflict?'':'readonly'}>${esc(draft.note)}</textarea><small id="note-count-${slot}" class="entry-note-counter" aria-live="polite"></small><small id="note-hint-${slot}" class="entry-note-hint" role="status" hidden></small></label>${photoBlock(!canEdit||conflict)}${privacyControls(draft.winnerOnlyPhotos,"",!canEdit||conflict)}
   <p id="step-error" class="form-error" role="alert"></p>${!canEdit?`<p class="server-status">${labels[e?.status]||'개체 등록이 마감됐어요.'}</p>`:''}
    </div><div class="step-footer">${slot?'<button type="button" class="secondary" data-action="prev">이전</button>':''}${canEdit&&!conflict?`<button class="primary" type="submit">${r.completed>=entryLimit(r)-1?'제출하기':'제출하고 다음'}</button>`:e?.status==='submitted'&&registrationOpen(r)?'<button class="primary" type="button" data-action="reopen">수정하기</button>':'<button class="primary" type="button" data-action="next">다음</button>'}</div></form>`,true);
  sheet.querySelector('[aria-current=step]')?.focus({preventScroll:true});
 }
 function bulkEditable(i){return editable(entry(reservation(),i),i)}
 function sidePhotoIds(row,side){
  if(side==='animal')return row.photoIds||[];
  const p=row.parents?.[side];
  return [p?.photoId,side==='sire'?p?.photoId2:''].filter(Boolean);
 }
 function setDraftPhotos(row,side,ids){
  if(side==='animal')row.photoIds=ids;
  else row.parents[side]={...row.parents[side],photoId:ids[0]||'',...(side==='sire'?{photoId2:ids[1]||''}:{})};
  removed.delete(row.id+side);
 }
 function editPhotoRemoval(row,side,remove,index=0){
  const key=row.id+side;
  if(remove){
   const previous=sidePhotoIds(row,side);
   if(!previous[index])return;
   setDraftPhotos(row,side,previous.filter((_,i)=>i!==index));
   removed.set(key,previous);
  }else if(removed.has(key)){
   setDraftPhotos(row,side,removed.get(key));
  }
 }
 function draftPhotos(row,readonly,i){
  const bulk=Number.isInteger(i),prefix=bulk?`개체 ${i+1} `:'',index=bulk?`data-index="${i}"`:'';
  return `<div class="bulk-photo-grid">${[['animal','출품 개체'],['sire','부개체'],['dam','모개체'],['sibling','동배'],['hatchling','해츨링']].map(([side,label])=>{
   const ids=sidePhotoIds(row,side),urls=ids.map(id=>{const m=photo(id);return m?.thumbnailUrl||m?.url||photoUrls.get(id)});
   return photoRow({side,label,prefix,url:urls[0],urls,readonly,uploadId:`${side}-photo-${bulk?i:'single'}`,
    upload:bulk?`data-bulk-photo="${side}" ${index}`:`data-photo="${side}"`,info:row.parents?.[side]?.morph,name:row.parents?.[side]?.name,
    nameAttrs:`name="${side}-name${bulk?'-'+i:''}"`,actions:index,actionPrefix:bulk?'bulk-':'',undo:removed.has(row.id+side)})
    +ids.map((id,idx)=>photoStatus(id,readonly,prefix+label+(ids.length>1?' '+(idx+1)+'번':'')+' 사진',i)).join('');
  }).join('')}</div>`;
 }
  function bulkDetails(row,i,readonly){
  const photos=draftPhotoIds(row).length;
  const extra=[photos?'사진 '+photos+'장':'',row.note||['sire','dam','sibling','hatchling'].some(side=>row.parents?.[side]?.name)?'정보 있음':''].filter(Boolean).join(' · ');
   return `<details class="bulk-details" open><summary aria-label="개체 ${i+1} 사진${extra?', '+extra:''}"><span>사진</span><small>${photos?`${photos}장`:''}</small><span class="bulk-caret" aria-hidden="true">⌄</span></summary><div class="bulk-extra">${readonly&&reservation().entries[i]?.status==='submitted'&&registrationOpen(reservation())?`<button type="button" class="secondary parent-edit" data-action="bulk-reopen" data-index="${i}" data-photos="true">사진·이름 수정</button>`:''}${draftPhotos(row,readonly,i)}${privacyControls(row.winnerOnlyPhotos,`data-index="${i}"`,readonly)}<label class="bulk-field bulk-note"><span>비고 <small>선택 · 40자, 최대 3줄</small></span><textarea name="note-${i}" data-entry-note="${i}" aria-label="개체 ${i+1} 비고" aria-describedby="note-count-${i} note-hint-${i}" rows="3" placeholder="모프, 특징 등" ${readonly?'readonly':''}>${esc(row.note)}</textarea><small id="note-count-${i}" class="entry-note-counter" aria-live="polite"></small><small id="note-hint-${i}" class="entry-note-hint" role="status" hidden></small></label></div></details>`;
 }
 function openBulk(){
  const r=reservation();draft=null;
   for(const e of r.entries)if(e?.status==='submitted'&&recovery[e.id])editingSubmitted.add(e.id);
  bulkDrafts=r.entryIds.slice(0,entryLimit(r)).map((id,i)=>{
   const e=r.entries[i],saved=recovery[id];
   return saved&&bulkEditable(i)?structuredClone(saved):{id,version:e?.version||0,sex:e?.sex||'',weight:e?.weight||'',hatchDate:e?.hatchDate||'',winnerOnlyPhotos:e?.winnerOnlyPhotos||[],note:e?.note||'',photoIds:e?.photoIds||[],parents:entryParents(e)};
  });
  dirty=bulkDrafts.some((row,i)=>bulkEditable(i)&&!!recovery[row.id]);
   modal(dateLabel(selected),`<form id="bulk-entry-form" novalidate><div class="entry-step-scroll bulk-scroll"><div class="entry-progress"><h3>${panelMode?'패널 개체':CreoVendorTasks.broadcastRegistrationComplete(r)?'개체 등록 완료':'출품 개체'}</h3><span>${r.completed?r.completed+'마리 접수':entryLimit(r)+'마리'}</span></div>
   <p class="muted">${panelMode?'패널 전용 · 낙찰 수수료 및 개체등록비 1만 원 면제':esc(policyText(r.session))}</p>
   ${r.date>=koreanDay(state.now)&&(r.participationBlocked||r.session?.participationBlocked)?'<p class="entry-reason">현재 참여가 보류된 방송입니다. 등록 자료는 보관됩니다.</p>':''}
   ${panelMode&&!window.OngNational?`<div class="panel-actions"><button type="button" class="secondary" data-action="panel-back">${state.dates.find(d=>d.date===selected)?.regionName===state.vendor.region?'일반 출품 보기':'방송 목록으로'}</button></div>`:''}
   <div class="bulk-columns" aria-hidden="true"><span>개체</span><span>성별</span><span>체중(g)</span><span>출생년월일</span></div>
   <div class="bulk-rows">${bulkDrafts.map((row,i)=>{
    const e=r.entries[i];
    if(e?.status==='approved'&&listedItems().some(item=>item.id===e.itemId||item.correction?.entryId===e.id))return '';
    const conflict=bulkEditable(i)&&row.version!==(e?.version||0),readonly=!bulkEditable(i)||conflict;
    return `<section class="bulk-row" data-bulk-row="${i}" aria-labelledby="bulk-label-${i}"><h4 class="bulk-number" id="bulk-label-${i}" aria-label="개체 ${i+1}">${i+1}</h4>
    <label class="bulk-field"><span>성별</span><select name="sex-${i}" aria-label="개체 ${i+1} 성별" ${readonly?'disabled':''}><option value="">선택</option>${[['female','암컷'],['male','수컷'],['unknown','미구분']].map(([v,l])=>`<option value="${v}" ${row.sex===v?'selected':''}>${l}</option>`).join('')}</select></label>
    <label class="bulk-field"><span>체중 (g)</span><input name="weight-${i}" aria-label="개체 ${i+1} 체중 (g)" type="number" inputmode="decimal" min=".01" max="1000" step=".01" placeholder="g" value="${esc(row.weight)}" ${readonly?'readonly':''}></label>
    <label class="bulk-field bulk-date"><span>출생년월일</span><input name="hatchDate-${i}" aria-label="개체 ${i+1} 출생년월일" type="date" max="${koreanDay(state.now)}" value="${esc(row.hatchDate)}" ${readonly?'readonly':''}></label>
     <div class="bulk-row-state"><span>${e?.status==='submitted'&&editingSubmitted.has(e.id)?'수정 중 · 기존 접수 유지':labels[e?.status]||''}</span>${e?.status==='submitted'&&!editingSubmitted.has(e.id)&&registrationOpen(r)?`<button type="button" class="text" data-action="bulk-reopen" data-index="${i}" aria-label="개체 ${i+1} 수정">개체 정보 수정</button>`:''}</div>
    ${bulkDetails(row,i,readonly)}${panelMode&&registrationOpen(r)&&e?.status!=='approved'?`<button type="button" class="text" data-action="panel-delete" data-index="${i}" aria-label="패널 개체 ${i+1} 삭제">패널 개체 삭제</button>`:''}${e?.reason?`<p class="entry-reason">${esc(e.reason)}</p>`:''}${conflict?`<p class="entry-reason">다른 화면에서 변경된 개체예요.</p><button type="button" class="text bulk-latest" data-action="bulk-latest" data-index="${i}">최신 자료 불러오기</button>`:''}</section>`;
   }).join('')}</div><p id="step-error" class="form-error" role="alert"></p>
   ${panelMode?'':retainedEntries(r)}${listedItems().length?'<h3 class="auction-photo-heading">편성된 개체</h3>'+auctionPhotoList(listedItems()):''}
   </div><div class="step-footer"></div></form>`,true);
  renderBulkActions();
  sheet.classList.add('bulk-sheet');
 }
 function retainedEntries(r){
  return r.entryIds.slice(entryLimit(r)).map((id,j)=>{
   const i=entryLimit(r)+j,e=r.entries[i],row=recovery[id]||e;
   if(!row)return '';
    return `<details class="bulk-details"><summary>개체 ${i+1} 기존 자료 보관</summary><p class="muted">현재 등록 한도는 ${entryLimit(r)}마리입니다. 기존 자료는 삭제하지 않고 보관합니다.${e?.status==='approved'?' 이미 승인된 개체는 운영자에게 확인해 주세요.':''}</p><p>${esc(labels[e?.status]||'이 기기에 임시 저장')} · ${esc(row.sex==='male'?'수컷':row.sex==='female'?'암컷':'미구분')} · ${esc(row.weight||'미입력')}g · ${esc(row.hatchDate||'출생일 미입력')}</p>${bulkDetails({...row,parents:row.parents||entryParents(e)},i,true)}${e?.status==='submitted'&&registrationOpen(r)?`<button type="button" class="text" data-action="bulk-withdraw" data-index="${i}">개체 ${i+1} 제출 철회</button>`:''}</details>`;
  }).join('');
 }
 function renderBulkActions(){
  const hasEdits=bulkDrafts.some((row,i)=>bulkEditable(i)&&rowHasData(row));
  const canSubmit=hasEdits||(!CreoVendorTasks.broadcastRegistrationComplete(reservation())&&bulkDrafts.some((_,i)=>bulkEditable(i)));
   const replacing=bulkDrafts.some(row=>editingSubmitted.has(row.id));
   $('#bulk-entry-form .step-footer').innerHTML=canSubmit?(replacing?'<button type="button" class="secondary" data-action="bulk-cancel-edit">변경 취소</button><button type="submit" class="primary">변경사항 저장</button>':'<button type="button" class="secondary" data-action="bulk-save">나중에 이어 쓰기</button><button type="submit" class="primary">출품 등록 완료</button>'):'<button type="button" class="primary" data-action="close">닫기</button>';
 }
 function captureBulk(){
  if(!bulkDrafts)return;
  for(const [i,row] of bulkDrafts.entries()){
   if(!bulkEditable(i)||row.version!==(reservation().entries[i]?.version||0))continue;
   for(const key of ['sex','weight','hatchDate','note'])row[key]=$(`[name="${key}-${i}"]`)?.value||'';
   for(const side of ['sire','dam','sibling','hatchling'])row.parents[side]={...row.parents[side],name:$(`[name="${side}-name-${i}"]`)?.value??row.parents[side]?.name??''};
   row.winnerOnlyPhotos=privacySelection($(`[data-bulk-row="${i}"]`));
   recovery[row.id]=structuredClone(row);
  }
  dirty=true;renderBulkActions();persistRecovery().catch(e=>{$('#step-error').textContent=e.message});
 }
 async function commitBulk(submit){
  await saveAuctionNames();
  if(!bulkDrafts||(!dirty&&!submit))return true;
  captureBulk();await recoveryQueue;
   const rows=bulkDrafts.map((row,i)=>({row,i})).filter(({row,i})=>bulkEditable(i)&&(submit||reservation().entries[i]?.status!=='submitted')&&(rowHasData(row)||!!reservation().entries[i]));
   if(!panelMode&&submit&&reservation().completed+rows.filter(({i})=>reservation().entries[i]?.status!=='submitted').length<entryLimit(reservation())){const empty=bulkDrafts.findIndex(row=>!rowHasData(row));$(`[name="sex-${empty}"]`)?.focus();throw Error(entryLimit(reservation())+'마리의 정보를 모두 입력해 주세요.');}
  if(!rows.length){if(submit)throw Error('등록할 개체 정보를 입력해 주세요.');dirty=false;return true}
  for(const {row,i} of rows){
   if(row.version!==(reservation().entries[i]?.version||0))throw Error(`개체 ${i+1}: 최신 자료를 불러온 뒤 다시 저장해 주세요.`);
   const noteInput=$(`[name="note-${i}"]`),noteValidation=noteInput.entryNoteField.validate();
   if(!noteValidation.valid){noteInput.closest('details').open=true;noteInput.focus();throw Error(`개체 ${i+1}: ${noteValidation.message}`);}
   if(submit){for(const key of ['sex','weight','hatchDate']){const input=$(`[name="${key}-${i}"]`);input.required=true;if(!input.checkValidity()){input.setAttribute('aria-invalid','true');input.focus();input.reportValidity();throw Error(`개체 ${i+1}: 성별·체중·출생년월일을 확인해 주세요.`)}input.removeAttribute('aria-invalid')}}
   for(const id of draftPhotoIds(row)){if(Store.getState().media.find(m=>m.id===id)?.pending)await Store.send({type:'retry-photo',id})}
  }
   if(submit&&!await reviewRows(rows))return false;
   state=await request({type:panelMode?'save-panels':'save-entries',id:reservation().id,...(panelMode?{date:selected}:{}),submit,entries:rows.map(({row,i})=>({slot:i,expectedVersion:row.version,...(reservation().entries[i]?.status==='submitted'?{replaceSubmitted:true}:{}),entry:{...(panelMode?{id:row.id}:{}),winnerOnlyPhotos:row.winnerOnlyPhotos,sex:row.sex,weight:row.weight,hatchDate:row.hatchDate,note:row.note,photoIds:row.photoIds||[]},parents:row.parents}))});
   for(const {row} of rows){delete recovery[row.id];editingSubmitted.delete(row.id);for(const side of ['animal','sire','dam','sibling','hatchling'])removed.delete(row.id+side)}
  await persistRecovery();dirty=false;return true;
 }
 async function commit(submit){
  if($('#bulk-entry-form'))return commitBulk(submit);
  await saveAuctionNames();
  if(!draft||!editable()||(!dirty&&!submit))return true;
  capture();await recoveryQueue;
   if(!submit&&entry()?.status==='submitted')return true;
  const r=reservation(),id=draft.id;
  const noteInput=$('[name="note"]'),noteValidation=noteInput.entryNoteField.validate();
  if(!noteValidation.valid){noteInput.focus();throw Error(noteValidation.message);}
  for(const id of draftPhotoIds(draft)){if(Store.getState().media.find(m=>m.id===id)?.pending)await Store.send({type:'retry-photo',id})}
   if(submit&&!await reviewRows([{row:draft,i:slot}]))return false;
   state=await request({type:'save-entry',id:r.id,slot,expectedVersion:draft.version,submit,...(entry()?.status==='submitted'?{replaceSubmitted:true}:{}),entry:{photoIds:draft.photoIds||[],winnerOnlyPhotos:draft.winnerOnlyPhotos,sex:draft.sex,weight:draft.weight,hatchDate:draft.hatchDate,note:draft.note},parents:draft.parents});
   delete recovery[id];editingSubmitted.delete(id);for(const side of ['animal','sire','dam','sibling','hatchling'])removed.delete(id+side);await persistRecovery();dirty=false;return true;
 }
 async function run(work){if(busy||photoBusy)return;setBusy(true);try{await work()}catch(e){const error=$('#step-error')||$('#load-error');if(auctionPhotoItem&&$('#step-error'))auctionPhotoError(e);else error.textContent=e.message;if(e.message.includes('계좌'))error.insertAdjacentHTML('beforeend',` <a class="text" href="${esc(Store.pageUrl('profile'))}">업체 정보</a>`)}finally{setBusy(false)}}
 async function close(){await run(async()=>{await commit(false);sheet.close();renderCalendar()})}
 async function imageBlob(file){
  if(!file.type.startsWith('image/')||file.size>10*1024*1024)throw Error('10MB 이하 사진을 선택해 주세요.');
  const url=URL.createObjectURL(file),img=new Image();
  try{await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(Error('JPG 또는 PNG 사진을 선택해 주세요.'));img.src=url});const scale=Math.min(1,800/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const blob=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.72));if(!blob||blob.size>350000)throw Error('사진 크기를 줄여 다시 선택해 주세요.');return blob}finally{URL.revokeObjectURL(url)}
 }
 async function uploadSelection(input,side,count){
  const files=Array.from(input.files),replace=input.dataset.photoIndex!==undefined;
  input.value='';
  const start=side==='sire'?(replace?Number(input.dataset.photoIndex):count):0;
  const room=side==='sire'&&!replace?2-count:1;
  if(files.length>room||side==='animal'&&count>1)throw Error(side==='sire'?'부개체 사진은 2장까지 등록할 수 있어요.':'사진은 1장만 등록할 수 있어요.');
  const label=({animal:'출품 개체',sire:'부',dam:'모',sibling:'동배',hatchling:'해츨링'})[side];
  const changes={};
  // Validate both files before staging, so a bad second image cannot replace the first one.
  const images=[];
  for(const file of files)images.push(await imageBlob(file));
  for(const [index,blob] of images.entries()){
   const id=uid(),url=URL.createObjectURL(blob);photoUrls.set(id,url);
   const result=await Store.send({type:'media',media:{id,blob,url,thumbnailUrl:url,label}});
   state.entryState.media=result.state.media;
   changes[start+index===0?'photoId':'photoId2']=id;
  }
  return changes;
 }
   document.addEventListener('input',e=>{
   if(e.target.hasAttribute('data-lot-query')){
    if(!e.isComposing){filterLots(e.target);e.target.closest('.bulk-scroll').scrollTop=0}
    return;
   }
   if(e.target.dataset.auctionName){captureAuctionName(e.target);return}if(e.target.type!=='file'&&e.target.closest('#entry-step-form,#bulk-entry-form')){if(!e.target.hasAttribute('data-entry-note'))e.target.removeAttribute('aria-invalid');capture()}});
 document.addEventListener('change',async e=>{
  if(e.target.dataset.auctionAccess){
   const input=e.target,side=input.dataset.photoAccess;
   if(busy||photoBusy){input.checked=!input.checked;return;}
   auctionPhotoItem=auctionItem(input.dataset.auctionAccess,input.dataset.itemChannel);
   if(!auctionPhotoItem?.canEdit){input.checked=!input.checked;return;}
   const winnerOnly=!input.checked;
   await run(async()=>{try{await saveAuctionParent(side,{winnerOnly});}catch(err){input.checked=winnerOnly;throw err;}});
   return;
  }
  if(e.target.type==='file')await applyPhotoSelection(e.target);
 });
 function bindParentName(role,input,onPick){
  const scope=state.entryState;
  window.CreoParentPicker?.bindName?.({
   role,input,onPick,
   source:()=>({ownerId:Store.VENDOR||scope.ownerId,parents:scope.parents,media:scope.media}),
   isCurrent:()=>!busy&&!photoBusy&&scope===state.entryState&&input.closest('dialog')?.open&&
     !input.closest('[hidden],[inert]')
  });
 }
 function bindParentInputs(container){
  for(const row of container.querySelectorAll('[data-photo-kind="sire"],[data-photo-kind="dam"]')){
   const file=row.querySelector('input[type=file]'),name=row.querySelector('input[type=text]');
   if(file&&name)bindParentName(row.dataset.photoKind,name,parent=>applyPhotoSelection(file,parent));
  }
 }
 let directUpload=null;
 document.addEventListener('click',event=>{
  const input=event.target;
  if(input===directUpload||!input.matches?.('input[data-parent-picker]'))return;
  const scope=state.entryState,owner=Store.VENDOR||scope.ownerId;
  const current=()=>sheet.open&&sheet.contains(input)&&!busy&&!photoBusy&&scope===state.entryState;
  if(!current()){event.preventDefault();return}
  if(!owner)return;
  const role=input.dataset.auctionParent||input.dataset.bulkPhoto||input.dataset.photo;
  const parents=scope.parents.filter(parent=>parent.vendorId===owner);
  const opened=window.CreoParentPicker?.open({
   role,parents,media:scope.media,trigger:input,
   onPick:parent=>{
    if(current()&&parents.includes(parent))return applyPhotoSelection(input,parent);
   },
   onUpload:()=>{
    if(!current())return;
    directUpload=input;
    try{input.click()}finally{directUpload=null}
   }
  });
  // Keep the native picker and user gesture when the vendor has no saved parent here.
  if(opened)event.preventDefault();
 });
 async function applyPhotoSelection(input,parent){
  if(busy||photoBusy||!sheet.open||!sheet.contains(input)||(!parent&&!input.files?.length))return;
  const bulk=!!input.dataset.bulkPhoto,i=Number(input.dataset.index);
  const side=input.dataset.auctionParent||input.dataset.bulkPhoto||input.dataset.photo;
  const selectedParent=parent?{name:parent.name||'',photoId:parent.photoId||'',...(side==='sire'?{photoId2:parent.photoId2||''}:{}),
   selectedParentId:parent.id,selectedParentVersion:parent.version||0}:null;
  if(input.dataset.auctionParent){
   auctionPhotoItem=auctionItem(input.dataset.item,input.dataset.itemChannel);
   if(!auctionPhotoItem?.canEdit)return;
   photoBusy=true;setBusy(true);
   try{
    if(selectedParent){
     const name=input.closest('.entry-photo-row').querySelector('[data-auction-name]');
     name.value=selectedParent.name;captureAuctionName(name);
    }
    const count=auctionPhotoItem.parents?.find(parent=>parent.role===side)?.media?.length||0;
    await saveAuctionPhoto(side,selectedParent||await uploadSelection(input,side,count));
   }
   catch(error){refreshAuctionPhotos();auctionPhotoError(error);}
   finally{photoBusy=false;setBusy(false)}return;
  }
  if(!side||(bulk?!bulkEditable(i):!editable()))return;
  capture();photoBusy=true;setBusy(true);
  const row=bulk?bulkDrafts[i]:draft,scroll=$('.bulk-scroll')?.scrollTop;
  const step=$('.entry-step-scroll'),top=step?.scrollTop;
  try{
   const ids=sidePhotoIds(row,side),changes=selectedParent||await uploadSelection(input,side,ids.length);
   if(selectedParent)row.parents[side]={...selectedParent,...(parent.morph?{morph:parent.morph}:{})};
   const pickedIds=selectedParent?[changes.photoId,changes.photoId2]:[changes.photoId||ids[0],changes.photoId2||ids[1]];
   setDraftPhotos(row,side,pickedIds.filter(Boolean));
   recovery[row.id]=structuredClone(row);await persistRecovery();dirty=true;
   if(bulk){openBulk();$('.bulk-scroll').scrollTop=scroll}
   else openDate(selected,slot);
   if(side!=='animal')window.OngNational?.showRole(sheet,side,bulk?i:undefined);
   if(top!=null&&$('.entry-step-scroll'))$('.entry-step-scroll').scrollTop=top;
  }
  catch(error){$('#step-error').textContent=error.message}finally{photoBusy=false;setBusy(false)}
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||busy||photoBusy)return;
  if(b.hasAttribute('data-reset-search')){
   const field=b.closest('.lot-find').querySelector('input');field.value='';filterLots(field);field.closest('.bulk-scroll').scrollTop=0;field.focus();return;
  }
  if(b.dataset.panelDate){
   const date=b.dataset.panelDate;
   if(sheet.open)return;
   run(async()=>{
    if(b.dataset.panelCreate){
     if(!canAddPanel(date))return;
     await window.CreoVendorTransferProfile?.priority();
     if(!b.isConnected||sheet.open)return;
     if(!panelEntries(date).length&&!await window.CreoEntryReview.confirmPanel())return;
     if(b.isConnected&&!sheet.open)await addPanel(date);
     return;
    }
    if(panelEntries(date).length||auctionItems(date).some(i=>i.auctionKind==='event'))openPanels(date);
   });return;
  }
   if(b.dataset.date){if(b.dataset.startRegistration){startRegistration(b.dataset.date);return}const r=reservation(b.dataset.date),index=Math.max(0,r?.entries.findIndex(e=>e&&['draft','submitted','changes_requested'].includes(e.status))??0);if(b.dataset.photos&&r?.entries[index]?.status==='submitted')editingSubmitted.add(r.entries[index].id);openDate(b.dataset.date);if(b.dataset.photos){const details=sheet.querySelector(`[data-bulk-row="${index}"] :is(.bulk-details,.od-family)`);if(details){details.open=true;details.querySelector('summary')?.focus()}else sheet.querySelector('[data-auction-parent]')?.focus()}return}
  if(b.dataset.month){const months=[...new Set(state.dates.map(d=>d.date.slice(0,7)))],next=months[months.indexOf(month)+Number(b.dataset.month)];if(next){month=next;renderCalendar()}return}
  if(b.dataset.slot!==undefined){run(async()=>{await commit(false);openDate(selected,Number(b.dataset.slot))});return}
  const action=b.dataset.action;
  if(action==='correct-assigned'){run(()=>openCorrection(b.dataset.item,b.dataset.itemChannel));return;}
  if(action==='panel-back'){if(state.dates.find(d=>d.date===selected)?.regionName!==state.vendor.region){close();return;}run(async()=>{await commit(false);openDate(selected)});return;}
  if(action==='panel-delete'){const id=reservation().entries[Number(b.dataset.index)]?.id;if(!id||!confirm('이 패널개체를 삭제할까요? 일반 출품 개체는 유지됩니다.'))return;run(async()=>{await commit(false);const entry=panelEntries(selected).find(e=>e.id===id);state=await request({type:'delete-panel',date:selected,entryId:id,expectedVersion:entry.version});delete recovery[id];await persistRecovery();if(panelEntries(selected).length)openPanels(selected);else sheet.close();renderCalendar();});return;}
  if(action==='retry-draft-photo'){run(()=>retryDraftPhoto(b.dataset.photoId,b.dataset.index===undefined?undefined:Number(b.dataset.index)));return}
  if(action==='auction-photo-refresh'){run(async()=>{state=await request();auctionPhotoPending=null;for(const [key,row] of auctionNameDrafts){
   const item=auctionItem(row.itemId,row.itemChannelId),version=item?.correction?.references?.[row.side];
   if(!item?.canEdit||row.referenceVersion&&row.referenceVersion.name!==version?.name)auctionNameDrafts.delete(key);
   else{row.expectedUpdatedAt=item.updatedAt;row.referenceVersion=version;}
  }refreshAuctionPhotos();$('#step-error').textContent=''});return}
  if(action==='auction-retry-photo'){auctionPhotoItem=auctionItem(auctionPhotoPending.itemId,auctionPhotoPending.itemChannelId);run(()=>saveAuctionParent(auctionPhotoPending.side,auctionPhotoPending));return}
  if(action==='auction-remove-photo'||action==='auction-undo-photo'){
   auctionPhotoItem=auctionItem(b.dataset.item,b.dataset.itemChannel);if(!auctionPhotoItem?.canEdit)return;
   run(async()=>{
    const side=b.dataset.side,key=auctionParentKey(auctionPhotoItem,side);
    if(action==='auction-undo-photo'){
     const restore=auctionPhotoUndo.get(key);
     if(restore)await saveAuctionPhoto(side,restore);
     return;
    }
    const second=side==='sire'&&b.dataset.photoIndex==='1';
    await saveAuctionPhoto(side,second?{photoId2:''}:{photoId:''});
   });return;
  }
  if(action==='auction-save-names'){run(saveAuctionNames);return}
  if(action==='bulk-save'){run(async()=>{await commitBulk(false);openBulk();renderCalendar();message('입력한 개체를 저장했어요')});return}
   if(action==='bulk-reopen'){run(async()=>{captureBulk();const i=Number(b.dataset.index);editingSubmitted.add(reservation().entries[i].id);openBulk();if(b.dataset.photos){const details=$(`[data-bulk-row="${i}"] details`);details.open=true;details.querySelector('input[type=file]')?.focus()}else $(`[name="sex-${i}"]`)?.focus()});return}
   if(action==='bulk-cancel-edit'){run(async()=>{for(const e of reservation().entries)if(e?.status==='submitted'){delete recovery[e.id];editingSubmitted.delete(e.id)}await persistRecovery();openBulk()});return}
   if(action==='bulk-withdraw'){const i=Number(b.dataset.index);if(!confirm(`개체 ${i+1}의 제출을 철회할까요? 기존 정보는 작성 중으로 보관됩니다.`))return;run(async()=>{state=await request({type:panelMode?'reopen-panel':'reopen-entry',id:reservation().id,slot:i,...(panelMode?{date:selected,entryId:reservation().entries[i].id}:{}),expectedVersion:reservation().entries[i].version});openBulk();renderCalendar()});return}
  if(action==='bulk-latest'){run(async()=>{const i=Number(b.dataset.index);captureBulk();delete recovery[bulkDrafts[i].id];await persistRecovery();await load();openBulk()});return}
  if(action==='bulk-remove-photo'||action==='bulk-undo-photo'){
   const i=Number(b.dataset.index),side=b.dataset.side;if(!bulkEditable(i))return;
   run(async()=>{captureBulk();const row=bulkDrafts[i],scroll=$('.bulk-scroll').scrollTop;
    editPhotoRemoval(row,side,action==='bulk-remove-photo',Number(b.dataset.photoIndex||0));
    recovery[row.id]=structuredClone(row);await persistRecovery();openBulk();if(side!=='animal')window.OngNational?.showRole(sheet,side,i);$('.bulk-scroll').scrollTop=scroll;
   });return;
  }
  if(action==='close'){close();return}
  if(action==='remove-photo'||action==='undo-photo'){run(async()=>{capture();editPhotoRemoval(draft,b.dataset.side,action==='remove-photo',Number(b.dataset.photoIndex||0));recovery[draft.id]=structuredClone(draft);await persistRecovery();openDate(selected,slot);window.OngNational?.showRole(sheet,b.dataset.side)});return}
  if(action==='discard'){run(async()=>{delete recovery[draft.id];await persistRecovery();dirty=false;await load();openDate(selected,slot)});return}
  if(action==='reserve')startRegistration(selected);
  if(action==='prev'||action==='next')run(async()=>{await commit(false);openDate(selected,action==='prev'?Math.max(0,slot-1):slot<entryLimit(reservation())-1?slot+1:undefined)});
   if(action==='reopen')run(async()=>{editingSubmitted.add(entry().id);openDate(selected,slot)});
 });
 document.addEventListener('submit',e=>{
  if(e.target.id==='bulk-entry-form'){
   e.preventDefault();if(busy||photoBusy)return;captureBulk();
   for(const [i,row] of bulkDrafts.entries()){
    if(!bulkEditable(i))continue;
    for(const key of ['sex','weight','hatchDate']){
     const input=$(`[name="${key}-${i}"]`);
     input.required=rowHasData(row);
     if(input.required&&!input.checkValidity()){input.setAttribute('aria-invalid','true');input.focus();input.reportValidity();$('#step-error').textContent=`개체 ${i+1}: 성별·체중·출생년월일을 확인해 주세요.`;return}
    }
   }
   run(async()=>{
    const modifying=bulkDrafts.some(row=>editingSubmitted.has(row.id));
    if(!await commitBulk(true))return;
    if(panelMode)openPanels(selected);else openDate(selected);
    renderCalendar();message(modifying?'변경사항을 저장했어요':'입력한 개체를 제출했어요');
   });return;
  }
  if(e.target.id!=='entry-step-form')return;e.preventDefault();if(!e.target.reportValidity())return;run(async()=>{if(!await commit(true))return;const r=reservation(),missing=r.entries.slice(0,entryLimit(r)).findIndex(pending);openDate(selected,CreoVendorTasks.broadcastRegistrationComplete(r)||missing<0?undefined:missing);renderCalendar()})});
  $('#close').onclick=close;sheet.addEventListener('cancel',e=>{e.preventDefault();close()});sheet.addEventListener('close',()=>{draft=null;bulkDrafts=null;panelMode=false;auctionPhotoItem=null;dirty=false;editingSubmitted.clear();(lastTrigger?.isConnected?lastTrigger:$('#refresh')).focus()});
 const preventLeaving=e=>{if(busy||photoBusy||auctionNameDrafts.size)e.preventDefault()};
 window.addEventListener('vendor-before-history',preventLeaving);
 window.addEventListener('vendor-before-screen',preventLeaving);
 $('#refresh').onclick=load;window.addEventListener('beforeunload',e=>{if(busy||photoBusy||auctionNameDrafts.size){e.preventDefault();e.returnValue=''}});
 load();
})();
