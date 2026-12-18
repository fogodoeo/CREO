'use strict';
const $=id=>document.getElementById(id), esc=CreoPlatform.escapeHtml;
const organizerCode=/^\/o\/([A-Za-z0-9_-]{24})$/.exec(location.pathname||'')?.[1]||new URLSearchParams(location.search).get('code')||'';
const reportRef=organizerCode?String(location.hash||'').slice(1):'';
const operatorQuery = new URLSearchParams(location.search);
const operatorVendor = !organizerCode && operatorQuery.get('vendor');
const deskReport = operatorVendor && operatorQuery.get('report');
let receiptArchive=new URLSearchParams(location.search).get('archive')||'',reportTarget=null,reportFocusDone=false;
let channelId=organizerCode?'':new URLSearchParams(location.search).get('channel')||'';
let route='channels/'+encodeURIComponent(channelId)+'/organizer-shipping';
window.getOrganizerClosingContext=()=>({channelId,archiveId:receiptArchive,refresh:()=>load()});
function closingAccess(allowed){document.body.dataset.closingAdmin=String(allowed&&!organizerCode);window.dispatchEvent(new CustomEvent('organizer-closing-state'));}
function organizerApi(path,options={}){if(receiptArchive&&path.startsWith('channels/'))path+=(path.includes('?')?'&':'?')+'archive='+encodeURIComponent(receiptArchive);return CreoPlatform.api(path,{cache:'no-store',...options,headers:{...options.headers,...(organizerCode?{'X-Creo-Organizer':organizerCode}:{})}})}
let state, saving=false, dirty=false, bankRevision='', editingBank=false, receiptVendor=null, receiptAttempt=null, loadRevision=0, fresh=false, accessDenied=false;
let organizerView='shipping';
let viewRenderKeys={},carrierRenderKey='',backgroundLoading=false;
let vendorFilter=null,vendorFilterScope='',pinnedVendor='';
// Compare rendered data, not response object identity or transport timestamps.
function renderKey(value){return JSON.stringify(value,(_key,row)=>row&&typeof row==='object'&&!Array.isArray(row)?Object.fromEntries(Object.keys(row).sort().map(key=>[key,row[key]])):row);}
function viewKey(view){return renderKey(view==='auction'?{channel:state.channel,round:state.round,items:state.auctionItems||[]}:{channel:state.channel,round:state.round,bank:state.bank,vendors:state.vendors.slice().sort((a,b)=>a.vendorId.localeCompare(b.vendorId)),carriers:state.carriers||[],unassignedReceipts:state.unassignedReceipts||[],unassignedReceiptCount:state.unassignedReceiptCount,includesVendorFees:state.includesVendorFees});}
const money=n=>Number(n||0).toLocaleString('ko-KR')+'원';
function roundLabel(){const r=state.round,name=r.name||state.channel.name;return name+(r.date&&!name.includes(r.date)?' · '+r.date:'');}
const date=s=>s?new Date(s).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';
const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const fields=['bankName','bankAccount','bankHolder','notificationPhone'];
function showMessage(text,retry=false){$('message').textContent=text;$('retry').hidden=!retry;}
function clearAccess(){
 closingAccess(false);
 ++loadRevision;fresh=false;accessDenied=true;state=null;receiptVendor=null;receiptAttempt=null;dirty=false;editingBank=false;bankRevision='';vendorFilter=null;vendorFilterScope='';
 viewRenderKeys={};carrierRenderKey='';
 if($('receipt-dialog').open)$('receipt-dialog').close();
 $('content').hidden=true;$('login').hidden=!!organizerCode;
 for(const id of ['vendors','carriers','receipt-detail-content','auction-items','auction-vendor','unassigned-list'])$(id).replaceChildren();
 $('unassigned-receipts').hidden=true;$('unassigned-error').hidden=true;
 $('waiver-controls').hidden=true;$('waiver-controls').open=false;$('waiver-submit').disabled=true;
 for(const id of ['waiver-info','waiver-error','waiver-total','waiver-detail'])$(id).textContent='';
 for(const id of ['auction-count','auction-total','auction-result-count','vendor-result-count'])$(id).textContent='';
 $('auction-search').value='';$('vendor-search').value='';$('vendor-stage').replaceChildren();$('vendor-reset').hidden=true;setOrganizerView('shipping');
 for(const id of ['channel','receipt-round','total','all-total','received','overpaid-total','missing-total','bank-saved-owner','bank-saved-account','bank-saved-phone','receipt-balance','receipt-error'])$(id).textContent='';
 for(const id of [...fields,'password','receipt-amount','receipt-date','receipt-memo'])$(id).value='';
 $('receipt-title').textContent='입금 확인';$('receipt-reload').hidden=true;$('receipt-error').hidden=true;
 $('edit-bank').textContent='수정';$('refresh').disabled=false;$('retry').disabled=false;
 showMessage(organizerCode?'링크를 사용할 수 없어요. 운영자에게 새 링크를 요청해 주세요.':'다시 로그인해 주세요.');
}
function readFailure(error){
 $('waiver-submit').disabled=true;
 if(error.status===401){clearAccess();return;}
 if(reportRef&&!reportTarget&&[404,409,422].includes(error.status)){fresh=false;showMessage(error.message,true);return;}
 if(error.code==='ROUND_SCOPE_MISMATCH'){clearAccess();$('login').hidden=true;showMessage(error.message,true);return;}
 fresh=false;showMessage(state?'최신 내역을 확인하지 못했어요.':'정산 내역을 불러오지 못했어요.',true);
 if(receiptVendor&&$('receipt-dialog').open){$('receipt-error').hidden=false;$('receipt-error').textContent='최신 내역을 불러온 뒤 확인해 주세요.';$('receipt-reload').hidden=false;updateReceiptBalance();}
}
function savedMessage(text,loaded){if(state)showMessage(loaded?text:text+' · 최신 내역 확인이 필요해요.',!loaded);}
function renderBank(){
 const bank=state.bank,ready=fields.every(k=>String(bank[k]||'').trim()),showForm=editingBank||!ready;
 $('bank-settings').setAttribute('data-ready',String(ready));
 $('bank-title').textContent=ready?'정산 계좌':state.includesVendorFees?'정산금 받을 계좌 등록':'배송비 받을 계좌 등록';
 $('bank-intro').hidden=!showForm;$('bank-form').hidden=!showForm;$('bank-saved').hidden=showForm;
 $('edit-bank').hidden=showForm;$('cancel-bank').hidden=!ready||!showForm;
 $('edit-bank').textContent=[bank.bankName,String(bank.bankAccount||'').slice(-4),'›'].filter(Boolean).join(' ');
 $('save').textContent=ready?'변경 내용 저장':'계좌 등록하기';
 $('bank-saved-owner').textContent=[bank.bankName,bank.bankHolder].filter(Boolean).join(' · ');
 $('bank-saved-account').textContent=bank.bankAccount||'';$('bank-saved-phone').textContent=bank.notificationPhone||'';
 if(!dirty){for(const k of fields)$(k).value=bank[k]||'';bankRevision=bank.updatedAt||'';}
}
function missingDestinationNotice(v){
 const items=v.missingDestinationItems||[];
 return items.length?`<details class="settlement-history"><summary>배송지 미입력 ${items.length}개체</summary>${items.map(i=>`<div class="settlement-pair"><b>${esc(i.name||(i.lotNumber?'#'+i.lotNumber:i.id))}</b><span class="settlement-muted">미입력</span></div>`).join('')}</details>`:'';
}
function feeRows(items,gross=false){return items.map(i=>`<div class="settlement-fee-item"><div class="settlement-pair"><b>${esc(i.name||(i.lotNumber?'#'+i.lotNumber:i.id))}</b><b>${money(i.amount+(gross?(i.supportAmount||0):0))}</b></div><div class="settlement-muted">${esc(i.carrier)} · ${esc(i.destination)}</div></div>`).join('');}
function feeDetailNotice(v){
 const items=v.shippingFeeItems||[];
 return items.length?`<details class="settlement-history settlement-fee-details"><summary class="settlement-muted">배송비 상세 · ${items.length}개체</summary>${feeRows(items)}<div class="settlement-pair settlement-fee-total"><span>합계</span><b>${money(items.reduce((n,i)=>n+i.amount,0))}</b></div></details>`:'';
}
function vendorStatus(v){return v.unassignedReceiptCount?'기존 입금 회차 확인':v.pendingReport?'확인 요청':v.overpaidAmount?'초과 입금':v.remainingAmount?(v.receivedAmount?'일부 입금':'입금 대기'):v.waiverClosed?'정산 완료 · 면제':v.missingDestinationItems?.length?(v.receivedAmount?'등록분 입금 완료':'배송비 미확정'):v.receivedAmount?'입금 완료':'정산 없음';}
function vendorBalance(v){return v.unassignedReceiptCount?'확인 필요':v.overpaidAmount?money(v.overpaidAmount)+' 초과':money(v.remainingAmount);}
function vendorStage(v){return v.unassignedReceiptCount||v.pendingReport||v.overpaidAmount?'review':v.remainingAmount?'unpaid':!v.waiverClosed&&v.missingDestinationItems?.length?'missing':'done';}
function settlementVendors(){return (state?.vendors||[]).filter(v=>v.itemCount||v.feeItems?.length||v.history?.length||v.missingDestinationItems?.length||v.unassignedReceiptCount).sort((a,b)=>Number(vendorStage(b)==='review')-Number(vendorStage(a)==='review')||Number(b.remainingAmount>0)-Number(a.remainingAmount>0)||a.vendorName.localeCompare(b.vendorName,'ko'));}
function renderVendorList(vendors=settlementVendors()){
 if(!state)return;
 const counts={all:vendors.length,review:0,unpaid:0,missing:0,done:0};vendors.forEach(v=>counts[vendorStage(v)]++);
 const scope=state.channel.id+':'+(state.round?.archiveId||'')+':'+(state.round?.date||'');
 if(scope!==vendorFilterScope){vendorFilterScope=scope;vendorFilter=null;pinnedVendor='';$('vendor-search').value='';}
 if(vendorFilter===null)vendorFilter=counts.review?'review':counts.unpaid?'unpaid':counts.missing?'missing':'all';
 $('vendor-stage').innerHTML=Object.entries({review:'확인 필요',unpaid:'미입금',missing:'배송비 미확정',done:'완료',all:'전체'}).map(([key,label])=>`<option value="${key}">${label} · ${counts[key]}개 업체</option>`).join('');$('vendor-stage').value=vendorFilter;
 const query=$('vendor-search').value.trim().toLocaleLowerCase('ko-KR');
 const visible=vendors.filter(v=>pinnedVendor?v.vendorId===pinnedVendor:
  (vendorFilter==='all'||vendorStage(v)===vendorFilter)&&(!query||[v.vendorName,v.vendorBankHolder].join(' ').toLocaleLowerCase('ko-KR').includes(query)));
 $('vendor-result-count').textContent=visible.length+'개 업체';$('vendor-reset').hidden=vendorFilter==='all'&&!query;
 $('vendors').innerHTML=visible.map(v=>`<button type="button" class="organizer-vendor-row" data-vendor="${esc(v.vendorId)}" aria-label="${esc(vendorLabel(v))} ${vendorStatus(v)} ${v.overpaidAmount?'':'잔액 '}${vendorBalance(v)}"><span><span class="organizer-vendor-name">${vendorLabelHtml(v)}</span><small class="${v.pendingReport||v.overpaidAmount?'request':v.receivedAmount&&!v.remainingAmount?'done':''}">${vendorStatus(v)}</small>${v.missingDestinationItems?.length?`<small>배송지 미입력 ${v.missingDestinationItems.length}개체</small>`:''}</span><span class="vendor-balance ${!v.remainingAmount?'complete':''}">${vendorBalance(v)}</span><span class="arrow" aria-hidden="true">›</span></button>`).join('')||`<div class="settlement-empty">${vendors.length?'조건에 맞는 업체가 없어요. 전체 업체 보기로 다시 확인해 주세요.':'정산할 내역이 없어요'}</div>`;
 $('vendors').querySelectorAll('[data-vendor]').forEach(button=>button.onclick=()=>{if(!saving)openReceipt(state.vendors.find(v=>v.vendorId===button.dataset.vendor))});
}
function renderUnassigned(){
 const rows=state.unassignedReceipts||[];$('unassigned-receipts').hidden=!rows.length;$('unassigned-error').hidden=true;
 $('unassigned-title').textContent=`기존 입금 회차 확인 · ${rows.length}건`;
 $('unassigned-list').innerHTML=rows.map((r,i)=>`<article><div class="settlement-pair"><b>${esc(r.vendorName)}</b><b>${money(r.amount)}</b></div><p>${esc(r.paidOn||date(r.reviewedAt||r.reportedAt)||'날짜 미기록')} · ${r.status==='confirmed'?'입금 확인됨':'업체 확인 요청'}${r.memo?'<br>'+esc(r.memo):''}</p><label for="receipt-scope-${i}">이 입금의 방송 회차</label><select id="receipt-scope-${i}" data-receipt-scope="${i}"><option value="">회차 선택</option>${r.rounds.map((s,j)=>`<option value="${j}">${esc(s.name+(s.date&&!s.name.includes(s.date)?' · '+s.date:''))}</option>`).join('')}</select>${!r.rounds.length?'<p>연결할 출품 기록이 없습니다. 운영자에게 확인해 주세요.</p>':''}<button class="settlement-secondary" type="button" data-assign-receipt="${i}" disabled>선택 회차에 연결</button></article>`).join('');
 $('unassigned-list').querySelectorAll('[data-receipt-scope]').forEach(el=>el.onchange=()=>{$('unassigned-list').querySelector(`[data-assign-receipt="${el.dataset.receiptScope}"]`).disabled=saving||!fresh||el.value==='';});
 $('unassigned-list').querySelectorAll('[data-assign-receipt]').forEach(el=>el.onclick=()=>assignReceipt(Number(el.dataset.assignReceipt),$('receipt-scope-'+el.dataset.assignReceipt).value));
}
async function assignReceipt(index,choice){
 if(saving||!fresh||choice==='')return;const row=state?.unassignedReceipts?.[index],round=row?.rounds[Number(choice)];if(!round)return;
 setReceiptBusy(true);$('unassigned-error').hidden=true;$('unassigned-list').querySelectorAll('button,select').forEach(el=>el.disabled=true);
 try{await organizerApi(route+'/assign-round',{method:'POST',body:JSON.stringify({receiptId:row.id,vendorId:row.vendorId,expectedAmount:row.amount,expectedStatus:row.status,targetArchiveId:round.archiveId,expectedItemIds:round.itemIds})});savedMessage('기존 입금의 회차를 연결했습니다.',await load());}
 catch(error){if(error.status===401){clearAccess();return;}$('unassigned-error').textContent=error.message;$('unassigned-error').hidden=false;}
 finally{setReceiptBusy(false);$('unassigned-list').querySelectorAll('select').forEach(el=>el.disabled=false);$('unassigned-list').querySelectorAll('[data-assign-receipt]').forEach(el=>el.disabled=!fresh||$('receipt-scope-'+el.dataset.assignReceipt).value==='');}
}
function vendorLabel(v){const holder=String(v.vendorBankHolder||'').trim();return v.vendorName+(holder&&holder!==v.vendorName?'('+holder+')':'');}
function vendorLabelHtml(v){const holder=String(v.vendorBankHolder||'').trim();return esc(v.vendorName)+(holder&&holder!==v.vendorName?'<wbr><span class="vendor-holder">('+esc(holder)+')</span>':'');}
function setOrganizerView(view){
 organizerView=view;
 $('shipping-panel').hidden=view!=='shipping';$('auction-panel').hidden=view!=='auction';
 $('show-shipping').setAttribute('aria-pressed',String(view==='shipping'));$('show-auction').setAttribute('aria-pressed',String(view==='auction'));
 $('page-title').textContent=view==='auction'?'낙찰 내역':state?.includesVendorFees?'업체 정산':'배송비 정산';
 renderSelectedView();
}
function renderSelectedView(force=false){
 if(!state)return;const key=viewKey(organizerView)+(organizerView==='shipping'?(state.waiverAction?.revision||''):'');
 if(!force&&viewRenderKeys[organizerView]===key){
  if(organizerView==='shipping'&&state.waiverAction)$('waiver-submit').disabled=!fresh||saving;
  return;
 }
 if(organizerView==='auction')renderAuctionView();else renderShippingView();
 viewRenderKeys[organizerView]=key;
}
function renderAuctionView(){
 const selectedVendor=$('auction-vendor').value;
 const auctionVendors=[...new Map((state.auctionItems||[]).map(item=>[item.vendorId,item.vendorName])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'ko'));
 $('auction-vendor').innerHTML='<option value="">전체 업체</option>'+auctionVendors.map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join('');
 $('auction-vendor').value=auctionVendors.some(([id])=>id===selectedVendor)?selectedVendor:'';
 renderAuction();
}
function renderAuction(){
 const all=state?.auctionItems||[],vendor=$('auction-vendor').value,query=$('auction-search').value.trim().toLocaleLowerCase('ko-KR');
 const selected=all.filter(item=>!vendor||item.vendorId===vendor),active=selected.filter(item=>!['cancelled','refunded'].includes(item.paymentStatus));
 $('auction-count').textContent=`${vendor?'선택 업체':'전체'} 낙찰 ${active.length}개체`;
 $('auction-total').textContent=money(active.reduce((n,item)=>n+item.amount,0));
 const visible=selected.filter(item=>!query||[item.code,item.buyerName,item.vendorName].join(' ').toLocaleLowerCase('ko-KR').includes(query));
 $('auction-result-count').textContent=query?`검색 결과 ${visible.length}개체`:`${visible.length}개체`;
 const opened=new Set([...$('auction-items').querySelectorAll('details[open]')].map(node=>node.dataset.item));
 $('auction-items').innerHTML=visible.map(item=>{
   const cancelled=['cancelled','refunded'].includes(item.paymentStatus),status={paid:'결제 확인',cancelled:'취소',refunded:'환불'}[item.paymentStatus]||'결제 대기';
   const destination=item.destination||'미입력',method={pickup:'직수령',delivery:'배송'}[item.method]||'미선택';
   return `<details class="organizer-auction-item" data-item="${esc(item.id)}"${opened.has(item.id)?' open':''}><summary><span class="auction-item-identity"><strong>${esc(item.code||'번호 미지정')}</strong><small>${esc(item.vendorName)}</small></span><span class="auction-item-result"><b>${money(item.amount)}</b><span>${cancelled?status:esc(item.buyerName)}</span></span></summary><dl class="auction-item-detail"><div><dt>낙찰자</dt><dd>${esc(item.buyerName)}</dd></div><div><dt>결제</dt><dd${item.paymentStatus==='paid'?' class="paid"':''}>${status}</dd></div><div><dt>수령 방식</dt><dd>${method}</dd></div><div><dt>수령지</dt><dd>${esc(destination)}</dd></div>${item.shippingNote?`<div><dt>메모</dt><dd>${esc(item.shippingNote)}</dd></div>`:''}${item.method==='delivery'?`<div><dt>배송비</dt><dd>${money(item.shippingFee)}</dd></div>`:''}</dl>${CreoDeliverySchedule.html(item.deliverySchedule)}</details>`;
 }).join('')||`<div class="settlement-empty">${all.length?'일치하는 내역이 없어요':'낙찰 내역이 없어요'}</div>`;
}
function render(force=false){
 $('broadcast-bookings').hidden=state.channel.id!=='national-cre';$('broadcast-bookings').href='/organizer-bookings.html?'+new URLSearchParams({channel:state.channel.id,...(organizerCode?{code:organizerCode}:{})});
 $('login').hidden=true;$('content').hidden=false;$('channel').textContent=roundLabel();
 if(force)viewRenderKeys={};
 setOrganizerView(organizerView);
 if(state.includesVendorFees){$('show-shipping').textContent='업체 정산';$('all-total-label').textContent='총 정산금';}
}
function renderWaiver(){
 const a=state.waiverAction, box=$('waiver-controls');
 box.hidden=!a||!!organizerCode;
 if(box.hidden)return;
 const undo=a.action==='reopen';
 $('waiver-title').textContent=undo?'정산 면제 내역 및 취소':'이 회차 정산 면제';
 $('waiver-submit').textContent=undo?'이 회차 면제 취소하기':'이 회차만 면제하기';
 $('waiver-submit').disabled=!fresh||saving;
 $('waiver-info').textContent=[
  roundLabel(), `${a.count}곳 · ${money(a.amount)}`,
  a.zeroCount?`배송비가 미확정인 0원 업체 ${a.zeroCount}곳 포함`:'',
  a.reportCount?(undo?`취소하면 기존 신고 ${a.reportCount}건이 확인 대기로 돌아갑니다.`:`기존 신고 ${a.reportCount}건은 입금 확인 없이 면제로 마감합니다.`):'',
  undo?'면제를 취소하면 이전 잔액을 다시 계산합니다.':'지금 남은 정산금만 면제합니다. 실제 입금과 구매자 결제 내역은 유지됩니다.'
 ].filter(Boolean).join('\n');
 $('waiver-error').hidden=true;
}
async function changeWaiver(){
 const a=state?.waiverAction;
 if(!a||!fresh||saving||organizerCode)return;
 const undo=a.action==='reopen', verb=undo?'면제를 취소할까요?':'정산금을 면제할까요?';
 if(!confirm($('waiver-info').textContent+'\n\n'+verb))return;
 saving=true;++loadRevision;$('waiver-submit').disabled=true;$('refresh').disabled=true;
 $('waiver-error').hidden=true;
 try{
  await organizerApi(route+'/waiver',{method:'POST',body:JSON.stringify({action:a.action,revision:a.revision,requestId:crypto.randomUUID()})});
  $('waiver-controls').open=false;
  vendorFilter=null;pinnedVendor='';$('vendor-search').value='';
  savedMessage(undo?'정산 면제를 취소했습니다.':'정산 면제를 완료했습니다. 확인 입금액은 그대로입니다.',await load({forceRender:true}));
  if(fresh)$('waiver-title').focus?.();
 }catch(e){
  if(e.status===401){clearAccess();return;}
  fresh=false;
  $('waiver-error').textContent=e.message+' 새로고침 후 처리 상태를 확인해 주세요.';
  $('waiver-error').hidden=false;
 }finally{
  saving=false;$('refresh').disabled=false;$('retry').disabled=false;
  $('waiver-submit').disabled=!fresh;
 }
}
function renderShippingView(){
 const sum=k=>state.vendors.reduce((n,v)=>n+(v[k]||0),0);
 $('remaining-label').textContent=state.unassignedReceiptCount?'기존 입금 회차 확인 전 잔액':'이 회차 전체 미입금';
 $('total').textContent=money(sum('remainingAmount'));$('all-total').textContent=money(sum('totalAmount'));$('received').textContent=money(sum('receivedAmount'));
 const overpaid=sum('overpaidAmount');$('overpaid-total').hidden=!overpaid;$('overpaid-total').textContent=overpaid?'초과 입금 '+money(overpaid):'';
 const hasWaiver=state.vendors.some(v=>v.waivedAt);
 $('waiver-total').hidden=!hasWaiver;
 $('waiver-total').textContent=hasWaiver?'정산 면제 '+money(sum('waivedAmount')):'';
 renderWaiver();
 const missingCount=state.vendors.reduce((n,v)=>n+(v.waiverClosed?0:(v.missingDestinationItems||[]).length),0);
 $('missing-total').hidden=!missingCount;$('missing-total').textContent=`배송지 미입력 ${missingCount}개체 · 배송비 미확정`;
 renderBank();renderUnassigned();
 const vendors=settlementVendors();renderVendorList(vendors);
 const section=$('carriers').closest?.('details');
 if(section){section.ontoggle=()=>{if(section.open&&state)renderCarriers()};if(section.open)renderCarriers();}
}
function renderCarriers(){
 const key=renderKey({vendors:state.vendors,carriers:state.carriers||[]});if(key===carrierRenderKey)return;
 const vendors=settlementVendors();
 $('carriers').innerHTML=(state.carriers||[]).map(c=>`<details class="settlement-card"><summary><b>${esc(c.carrier)}</b><b>${money(c.totalAmount)}</b></summary>${vendors.filter(v=>Object.hasOwn(c.vendorAmounts,v.vendorId)).map(v=>`<details class="settlement-history"><summary><span>${esc(v.vendorName)}</span><b>${money(c.vendorAmounts[v.vendorId])}</b></summary>${feeRows((v.carrierShippingFeeItems||v.shippingFeeItems||[]).filter(i=>i.carrier===c.carrier),true)}</details>`).join('')}</details>`).join('')||'<div class="settlement-empty">등록된 배송비가 없어요</div>';
 carrierRenderKey=key;
}
function updateReceiptBalance(){
 const amount=Number($('receipt-amount').value.replaceAll(',',''));
 $('receipt-balance').textContent=receiptVendor.unassignedReceiptCount?'이 업체의 기존 입금 회차를 먼저 확인해 주세요.':amount>receiptVendor.remainingAmount?`초과 입금 ${money(amount-receiptVendor.remainingAmount)}`:`확인 후 잔액 ${money(Math.max(0,receiptVendor.remainingAmount-(amount||0)))}`;
 $('confirm-receipt').disabled=saving||!fresh||!!receiptVendor.unassignedReceiptCount||!Number.isSafeInteger(amount)||amount<=0||amount>1000000000;
}
function openReceipt(v){
 if(!v)return;receiptVendor=structuredClone(v);receiptAttempt=null;
 $('receipt-round').textContent=roundLabel();
 $('waiver-detail').hidden=!v.waivedAt;
 $('receipt-form').hidden=!!v.waivedAt;
 $('waiver-detail').replaceChildren();
 if(v.waivedAt){
  $('receipt-title').textContent=vendorLabel(v)+' 정산 내역';
  $('review-old-receipts').hidden=true;
  const entries=[['총 배송비',v.totalAmount],['확인 입금',v.receivedAmount],['정산 면제',v.waivedAmount],['남은 금액',v.remainingAmount]];
  const reports=v.history.filter(r=>r.status==='closed_by_waiver');
  $('waiver-detail').innerHTML=`<p>${v.waiverClosed?'정산 완료 · 면제':'이전 정산 면제'} · ${esc(date(v.waivedAt))}</p>`+
   entries.map(([label,amount])=>`<div class="settlement-pair"><span>${label}</span><b>${money(amount)}</b></div>`).join('')+
   reports.map(r=>`<p>업체 신고 ${money(r.amount)} · ${esc(date(r.reportedAt))}<br>입금 확인 없이 면제로 마감했습니다.</p>`).join('')+
   (v.remainingAmount?'<p>면제 후 추가 금액이 발생했습니다. 관리자에게 면제 취소 후 재정산을 요청해 주세요.</p>':'')+
   missingDestinationNotice(v)+feeDetailNotice(v);
  if(!$('receipt-dialog').open)$('receipt-dialog').showModal();
  $('close-receipt').focus();return;
 }
 $('review-old-receipts').hidden=!v.unassignedReceiptCount;
 $('receipt-title').textContent=vendorLabel(v)+' 입금 확인';$('receipt-amount').value=Number(v.pendingReport?.amount||v.remainingAmount||0).toLocaleString('ko-KR');
 $('receipt-date').value=today();$('receipt-date').max=today();$('receipt-memo').value='';$('receipt-memo').hidden=true;$('add-receipt-memo').hidden=false;
 $('receipt-error').hidden=true;$('receipt-reload').hidden=true;$('receipt-details').open=false;
 $('receipt-detail-content').innerHTML=`<div class="settlement-pair"><span>총 배송비</span><b>${money(v.totalAmount)}</b></div><div class="settlement-pair"><span>누적 입금액</span><b>${money(v.receivedAmount)}</b></div>${v.overpaidAmount?`<div class="settlement-pair"><span>초과 입금</span><b>${money(v.overpaidAmount)}</b></div>`:''}${missingDestinationNotice(v)}${feeDetailNotice(v)}<details id="receipt-history"><summary>입금 내역 ${v.history.length}건</summary>${v.history.slice().reverse().map(r=>`<div class="receipt-history-row"><div class="settlement-pair"><b>${money(r.amount)}</b><span>${{pending:'확인 요청',confirmed:'입금 확인',rejected:'미입금',cancelled:'취소됨'}[r.status]||esc(r.status)}</span></div><small>${esc(r.paidOn||date(r.reviewedAt||r.reportedAt))} · ${r.source==='manual'?'직접 기록':'업체 요청'}</small>${r.memo?`<p>${esc(r.memo)}</p>`:''}${r.cancelledAt?`<small>취소 ${date(r.cancelledAt)}</small>`:''}${r.status==='confirmed'?`<button type="button" class="settlement-text" data-ask-cancel="${esc(r.id)}">기록 취소</button><div class="receipt-undo" data-cancel-box="${esc(r.id)}" hidden><p>이 입금 기록을 취소할까요?</p><button type="button" class="settlement-text" data-cancel="${esc(r.id)}">기록 취소하기</button></div>`:''}</div>`).join('')||'<p class="settlement-muted">입금 내역이 없어요</p>'}</details>${v.pendingReport?'<button class="settlement-text" type="button" id="reject-receipt">입금되지 않았어요</button>':''}`;
 $('receipt-detail-content').querySelectorAll('[data-ask-cancel]').forEach(b=>b.onclick=()=>{if(saving)return;[...$('receipt-detail-content').querySelectorAll('[data-cancel-box]')].find(el=>el.dataset.cancelBox===b.dataset.askCancel).hidden=false;});
 $('receipt-detail-content').querySelectorAll('[data-cancel]').forEach(b=>b.onclick=()=>cancelReceipt(b.dataset.cancel));
 if($('reject-receipt'))$('reject-receipt').onclick=rejectReceipt;
 updateReceiptBalance();if(!fresh){$('receipt-error').hidden=false;$('receipt-error').textContent='최신 내역을 불러온 뒤 확인해 주세요.';$('receipt-reload').hidden=false;}
 if(state.includesVendorFees){const content=$('receipt-detail-content');const total=content.querySelector('.settlement-pair span');if(total)total.textContent='총 정산금';content.insertAdjacentHTML('afterbegin',CreoSettlementDetail.fees(v));}
 if(!$('receipt-dialog').open)$('receipt-dialog').showModal();$('close-receipt').focus();
}
function receiptError(error){if(error.status===401){clearAccess();return;}if(error.status===409)fresh=false;$('receipt-error').hidden=false;$('receipt-error').textContent=error.message;$('receipt-reload').hidden=error.status!==409;}
function setReceiptBusy(value){saving=value;if(value)++loadRevision;$('refresh').disabled=value;$('retry').disabled=value;for(const el of $('receipt-dialog').querySelectorAll('button,input'))el.disabled=value;if(!value&&receiptVendor)updateReceiptBalance();}
async function saveReceipt(e){
 e.preventDefault();if(saving||!receiptVendor||!fresh||receiptVendor.unassignedReceiptCount||receiptVendor.waivedAt)return;
 const v=receiptVendor,body={vendorId:v.vendorId,amount:Number($('receipt-amount').value.replaceAll(',','')),paidOn:$('receipt-date').value,memo:$('receipt-memo').value.trim(),expectedReceivedAmount:v.receivedAmount,expectedTotalAmount:v.totalAmount,reportId:v.pendingReport?.id||'',expectedReportAmount:v.pendingReport?.amount||0};
 const fingerprint=JSON.stringify(body);if(!receiptAttempt||receiptAttempt.fingerprint!==fingerprint)receiptAttempt={fingerprint,requestId:crypto.randomUUID()};
 setReceiptBusy(true);$('receipt-error').hidden=true;
 try{await organizerApi(route+'/deposit',{method:'POST',body:JSON.stringify({...body,requestId:receiptAttempt.requestId})});$('receipt-dialog').close();savedMessage('입금 확인 완료',await load());}catch(error){receiptError(error)}finally{setReceiptBusy(false)}
}
async function cancelReceipt(id){
 if(saving)return;const v=receiptVendor,r=v.history.find(r=>r.id===id);if(!r)return;
 setReceiptBusy(true);try{await organizerApi(route+'/cancel',{method:'POST',body:JSON.stringify({vendorId:v.vendorId,receiptId:r.id,expectedAmount:r.amount})});const loaded=await load();if(loaded){openReceipt(state.vendors.find(row=>row.vendorId===v.vendorId));$('receipt-details').open=true;$('receipt-history').open=true;}else{$('receipt-dialog').close();}savedMessage('입금 기록 취소 완료',loaded);}catch(error){receiptError(error)}finally{setReceiptBusy(false)}
}
async function rejectReceipt(){
 if(saving||!receiptVendor.pendingReport||!confirm('입금 확인 요청을 미입금으로 처리할까요?'))return;
 const v=receiptVendor,r=v.pendingReport;setReceiptBusy(true);try{await organizerApi(route+'/review',{method:'POST',body:JSON.stringify({vendorId:v.vendorId,reportId:r.id,expectedAmount:r.amount,action:'rejected'})});$('receipt-dialog').close();savedMessage('미입금 처리 완료',await load());}catch(error){receiptError(error)}finally{setReceiptBusy(false)}
}
async function load({background=false,forceRender=false}={}){
 const revision=++loadRevision;$('retry').disabled=true;if(!state)showMessage('불러오는 중…');
 try{
  if(!channelId&&organizerCode){const access=await organizerApi('organizer-access',{method:'POST',body:JSON.stringify({code:organizerCode,...(reportRef?{reportRef}:{})})});if(revision!==loadRevision)return false;if(reportRef&&!access.reportTarget)throw Object.assign(Error('입금신고 연결을 확인하지 못했어요. 원래 알림의 링크를 다시 열어 주세요.'),{status:409});reportTarget=access.reportTarget||null;if(reportTarget)receiptArchive=reportTarget.archiveId;channelId=access.channel.id;route='channels/'+encodeURIComponent(channelId)+'/organizer-shipping'}
  if(!channelId){showMessage('주관사 전용 링크로 접속해 주세요.');return false;}
  const lookup=deskReport&&!reportFocusDone?'?'+new URLSearchParams({vendor:operatorVendor,report:deskReport}):'';
  const next=await organizerApi(route+lookup);if(revision!==loadRevision)return false;
  const archive=receiptArchive;
  if(next.channel?.id!==channelId||next.scope!=='round'||next.round?.channelId!==channelId||next.round?.archiveId!==archive)throw Object.assign(Error('회차 정보가 일치하지 않습니다. 해당 회차를 다시 열거나 다시 불러와 주세요.'),{code:'ROUND_SCOPE_MISMATCH'});
  // A user may start editing after the background read began. Do not replace that work.
  if(background&&!canBackgroundRefresh())return false;
  state=next;fresh=true;accessDenied=false;render(forceRender);closingAccess(true);showMessage(state.unassignedReceiptCount?'기존 입금 '+state.unassignedReceiptCount+'건의 회차 확인이 필요합니다. 아래 ‘기존 입금 회차 확인’을 열어 주세요. 해당 업체의 잔액은 연결 후 확정됩니다.':'');if(lookup){
   if(!next.reportTarget || next.reportTarget.vendorId!==operatorVendor){
    showMessage('신고와 업체가 일치하지 않아요. 운영 홈에서 최신 신고를 다시 확인해 주세요.',true);return true;
   }
   reportTarget=next.reportTarget;
  }else if(operatorVendor&&!reportFocusDone){
   const match=settlementVendors().find(v=>v.vendorId===operatorVendor);
   if(match)focusVendor(match);
   else showMessage('이 회차에 해당 업체의 정산 내역이 없어요.',true);
   reportFocusDone=true;
  }
  focusReport();return true;
 }catch(e){if(revision===loadRevision)readFailure(e);return false}
 finally{if(revision===loadRevision)$('retry').disabled=saving;}
}
function focusVendor(vendor){
 // Names may overlap. Keep the exact selection until the user edits a filter.
 vendorFilter='all';pinnedVendor=vendor.vendorId;$('vendor-search').value=vendor.vendorName;
 renderVendorList();
 const row=[...$('vendors').querySelectorAll('[data-vendor]')].find(el=>el.dataset.vendor===vendor.vendorId);
 row?.focus?.({preventScroll:true});
 if(row)$('total')?.closest?.('.organizer-overview')?.scrollIntoView?.({block:'start'});
 row?.scrollIntoView?.({block:'nearest'});
 // Deferred reminder controls can push the focused row below the phone viewport.
 // Correct that once after loading, unless the operator has already moved on.
 if(!row||document.readyState==='complete')return;
 const watch=new AbortController();
 for(const type of ['pointerdown','touchstart','wheel','keydown']){
  window.addEventListener(type,()=>watch.abort(),{capture:true,passive:true,signal:watch.signal});
 }
 window.addEventListener('load',()=>{
  watch.abort();
  if(!row.isConnected||document.activeElement!==row||$('receipt-dialog').open)return;
  const rect=row.getBoundingClientRect();
  if(rect.top<0||rect.bottom>window.innerHeight)row.scrollIntoView({block:'nearest'});
 },{once:true,signal:watch.signal});
}
function focusReport(){
 if(!reportTarget||reportFocusDone)return;
 const vendor=state.vendors.find(v=>v.vendorId===reportTarget.vendorId),report=vendor?.history.find(r=>r.id===reportTarget.reportId);
 if(!report){showMessage('입금신고를 찾을 수 없어요. 최신 내역을 다시 불러와 주세요.',true);return;}
 reportFocusDone=true;focusVendor(vendor);
 if(report.status==='pending'&&vendor.pendingReport?.id===report.id){openReceipt(vendor);return;}
 showMessage(`${vendor.vendorName} · ${money(report.amount)} · ${{confirmed:'이미 입금 확인된 신고예요.',rejected:'미입금으로 처리된 신고예요.',cancelled:'취소된 신고예요.',closed_by_waiver:'입금 확인 없이 정산 면제로 마감한 신고예요.'}[report.status]||'입금 내역에서 현재 상태를 확인해 주세요.'}`);
}
$('login-form').onsubmit=async e=>{e.preventDefault();try{if(!await CreoPlatform.verifyAdmin($('password').value))throw Error('비밀번호를 확인해 주세요.');$('password').value='';$('message').textContent='';await load()}catch(err){$('message').textContent=err.message}};
$('bank-form').oninput=()=>{dirty=true};
$('edit-bank').onclick=()=>{if(saving)return;editingBank=true;renderBank();$('bankName').focus()};
$('cancel-bank').onclick=()=>{if(saving)return;editingBank=false;dirty=false;renderBank();$('edit-bank').focus()};
$('bank-form').onsubmit=async e=>{e.preventDefault();if(saving)return;saving=true;++loadRevision;$('save').disabled=true;try{const body={expectedUpdatedAt:bankRevision};for(const k of fields)body[k]=$(k).value.trim();await organizerApi(route,{method:'PUT',body:JSON.stringify(body)});dirty=false;editingBank=false;savedMessage('계좌 저장 완료',await load({forceRender:true}))}catch(err){if(err.status===401)clearAccess();else showMessage(err.message)}finally{saving=false;$('save').disabled=false;$('retry').disabled=false}};
$('receipt-form').onsubmit=saveReceipt;
$('waiver-submit').onclick=changeWaiver;
$('receipt-amount').oninput=()=>{const input=$('receipt-amount');input.value=input.value.replace(/[^0-9]/g,'').slice(0,10);if(input.value)input.value=Number(input.value).toLocaleString('ko-KR');updateReceiptBalance()};
$('receipt-amount').onfocus=()=>{$('receipt-amount').select()};
$('add-receipt-memo').onclick=()=>{$('receipt-memo').hidden=false;$('add-receipt-memo').hidden=true;$('receipt-memo').focus()};
$('close-receipt').onclick=()=>{if(!saving)$('receipt-dialog').close()};
 $('review-old-receipts').onclick=()=>{if(saving)return;$('receipt-dialog').close();$('unassigned-receipts').open=true;$('unassigned-receipts').scrollIntoView?.({block:'start'});$('unassigned-title').focus();};
$('receipt-dialog').oncancel=e=>{if(saving)e.preventDefault()};
let receiptBackdropPressed=false;
function isReceiptBackdrop(e){const dialog=$('receipt-dialog'),r=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);}
$('receipt-dialog').onpointerdown=e=>{receiptBackdropPressed=isReceiptBackdrop(e)};
$('receipt-dialog').onclick=e=>{const dismiss=receiptBackdropPressed&&isReceiptBackdrop(e);receiptBackdropPressed=false;if(dismiss&&!saving)$('receipt-dialog').close()};
$('receipt-reload').onclick=async()=>{if(saving)return;const id=receiptVendor.vendorId;if(await load())openReceipt(state.vendors.find(v=>v.vendorId===id))};
$('refresh').onclick=()=>{if(!saving)load()};
$('refresh-auction').onclick=()=>{if(!saving)load()};
$('show-shipping').onclick=()=>setOrganizerView('shipping');
$('show-auction').onclick=()=>setOrganizerView('auction');
$('auction-vendor').onchange=renderAuction;
$('auction-search').oninput=renderAuction;
$('vendor-search').oninput=()=>{pinnedVendor='';renderVendorList()};
$('vendor-stage').onchange=()=>{pinnedVendor='';vendorFilter=$('vendor-stage').value;renderVendorList()};
$('vendor-reset').onclick=()=>{pinnedVendor='';vendorFilter='all';$('vendor-search').value='';renderVendorList();$('vendor-search').focus()};
$('retry').onclick=()=>{if(!saving)load()};
load();
function canBackgroundRefresh(){return !accessDenied&&!document.hidden&&!saving&&!dirty&&!editingBank&&!$('receipt-dialog').open&&!document.querySelector('details[open]')&&!document.activeElement?.closest?.('#vendors,#auction-items,#unassigned-list,#carriers');}
async function refreshInBackground(){
 if(backgroundLoading||!canBackgroundRefresh())return;
 backgroundLoading=true;try{await load({background:true})}finally{backgroundLoading=false}
}
setInterval(refreshInBackground,15000);
document.addEventListener?.('visibilitychange',()=>{if(!document.hidden)void refreshInBackground()});
