document.addEventListener('DOMContentLoaded', () => {
    'use strict';
    const $ = id => document.getElementById(id), M = CreoOperatorMobile, C = CreoCheckoutClient;
    const esc = CreoPlatform.escapeHtml, money = C.money;
    const query = new URLSearchParams(location.search);
    const focusItem=query.get('from')==='desk'?query.get('item'):'';
    const deskHome='/main?'+new URLSearchParams({channel:query.get('channel')||'',...(query.get('archive')?{archive:query.get('archive')}:{})});
    const embedded=Boolean(focusItem&&query.get('adminShell')==='1'&&window.parent!==window);
    function notifyShell(type,extra={}){
        if(embedded)window.parent.postMessage({type,...extra},location.origin);
    }
    function returnHome(){
        if(busy)return;
        if(embedded)notifyShell('creo:operator-link',{href:deskHome});
        else location.assign(deskHome);
    }
    let directory = [], selected = null, rounds = [], round = null, workspace = null, buyers = [];
    let generation = 0, detailGeneration = 0, busy = false, currentBuyer = null, checkout = null, group = null;
    let shippingState = null, paymentState = null, methodState = null, toastTimer, directoryLoaded = false, stale = false;
    const endpoint = suffix => `channels/${encodeURIComponent(round.channelId)}/${suffix}`;
    const status = (message, error = false) => { $('status').textContent=message; $('status').setAttribute('role',error?'alert':'status'); };
    function clearPrivate() {
        ++generation; ++detailGeneration;
        directory=[];selected=round=workspace=checkout=group=currentBuyer=null;rounds=[];buyers=[];shippingState=paymentState=methodState=null;
        for (const id of ['vendor-list','vendor-contact','summary','buyer-list','buyer-detail','buyer-actions','buyer-title','buyer-round','buyer-error','payment-detail','payment-error','shipping-buyer','shipping-scope','shipping-error','shipping-quote','hub-results','method-buyer','method-amount','method-reason','method-error','toast']) $(id).replaceChildren();
        for (const id of ['buyer-dialog','shipping-dialog','payment-dialog','method-dialog']) if ($(id).open) $(id).close();
        for (const input of document.querySelectorAll('input,textarea,select')) input.value='';
        $('directory').hidden=true;$('vendor-detail').hidden=true;$('access-error').hidden=false;
        $('login-link').href='/operator-login.html?'+new URLSearchParams({next:location.pathname+location.search});
        status('로그인이 만료됐습니다. 다시 로그인해 주세요.',true);
        notifyShell('creo:operator-auth-expired');
    }
    async function api(path, options={}) {
        try { return await CreoPlatform.api(path,{cache:'no-store',...options}); }
        catch(error) { if(error.status===401 || error.status===403) clearPrivate(); throw error; }
    }
    const write = M.createWriter(api, ()=>C.requestId());
    function toast(message) { clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,4500); }
    function route(view, extra={}) { return '/main?'+new URLSearchParams({channel:round?.channelId||query.get('channel')||'national-cre',...(round?.archiveId?{archive:round.archiveId}:{}),view,desktop:'1',...extra}); }
    function updateUrl() {
        const params=new URLSearchParams();
        if(selected)params.set('vendor',selected.id);
        if(round){params.set('channel',round.channelId);if(round.archiveId)params.set('archive',round.archiveId);}
        else {if(query.get('channel'))params.set('channel',query.get('channel'));if(query.get('archive'))params.set('archive',query.get('archive'));}
        history.replaceState(null,'',location.pathname+(params.size?'?'+params:''));
        $('desktop-link').href=round?route('vendors',{vendor:round.vendorId}):'/main?'+new URLSearchParams({...Object.fromEntries(params),desktop:'1'});
    }
    function call(phone, label='전화') {
        const n=M.digits(phone);
        return n.length>=9&&n.length<=15?`<a class="action" href="tel:${n}">${esc(label)}</a>`:'';
    }
    function dateLabel(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value||'')?`${Number(value.slice(5,7))}/${Number(value.slice(8))}`:value||'날짜 미정'; }
    function roundLabel(value) { return `${dateLabel(value.date)} · ${value.name || value.region || value.channelId}${value.archiveId?' · 보관':''}`; }
    function lot(item) { return item.displayNumber || item.lotCode || item.attributes?.displayNumber || item.attributes?.lotCode || item.code || (/^[A-Z]\d{2,5}$/i.test(item.name||'')?item.name:'') || (item.lotNumber?'#'+item.lotNumber:'번호 미지정'); }
    function rowsMarkup(rows) {return rows.map(({item,shipment})=>`<li><div><span>${esc(lot(item))}${item.name&&item.name!==lot(item)?' · '+esc(item.name):''}</span><strong>${money(item.soldPrice)}</strong></div><small>${esc(C.paymentStatusMeta(shipment?.paymentStatus,'vendor').label)}</small></li>`).join('');}
    function renderDirectory() {
        const visible=directory.filter(v=>M.matchesVendor(v,$('vendor-search').value));
        $('vendor-count').textContent=visible.length+'개 업체';
        $('vendor-list').innerHTML=visible.map(v=>`<article class="vendor-row"><button class="vendor-open" type="button" data-vendor="${esc(v.id)}"><strong>${esc(v.name)}</strong><span>${esc([v.manager||v.bankHolder,v.phone].filter(Boolean).join(' · ')||'연락처 미등록')}</span></button>${call(v.phone)}</article>`).join('')||'<p class="empty">일치하는 업체가 없어요.</p>';
    }
    function renderContact() {
        const v=selected,account=[v.bankName,v.bankAccount,v.bankHolder].filter(Boolean).join(' ');
        $('vendor-contact').innerHTML=`<div class="contact-card"><h1 id="vendor-title">${esc(v.name)}</h1><p class="muted">${esc(v.manager||v.bankHolder||'담당자 미등록')}</p><div class="contact-actions">${call(v.phone,v.phone||'전화')}${v.phone?'<button type="button" data-copy="phone">번호 복사</button>':'<p class="muted">전화번호 미등록</p>'}</div><div class="bank"><span>${esc([v.bankName,v.bankHolder].filter(Boolean).join(' · ')||'입금 계좌')}</span><strong>${esc(v.bankAccount||'계좌 미등록')}</strong>${v.bankAccount?'<button type="button" data-copy="account" aria-label="입금 계좌 복사">복사</button>':''}</div></div>`;
        $('vendor-contact').querySelector('[data-copy="phone"]')?.addEventListener('click',()=>copy(v.phone));
        $('vendor-contact').querySelector('[data-copy="account"]')?.addEventListener('click',()=>copy(account));
    }
    async function copy(text) {
        try {await navigator.clipboard.writeText(text);toast('복사했어요.');}
        catch (_) {toast('길게 눌러 복사해 주세요.');}
    }
    async function selectVendor(id, preferred={}) {
        if(busy)return;
        selected=directory.find(v=>v.id===id);if(!selected)return;
        ++generation;workspace=null;buyers=[];
        rounds=M.roundsFor(selected);round=rounds.find(r=>r.channelId===preferred.channelId&&(r.archiveId||'')===(preferred.archiveId||''))||rounds[0]||null;
        $('directory').hidden=true;$('vendor-detail').hidden=false;renderContact();
        $('round-select').replaceChildren(...(rounds.length?rounds.map(r=>new Option(roundLabel(r),r.key)):[new Option('참여한 방송이 없어요','')]));
        $('round-select').disabled=!rounds.length;$('round-select').value=round?.key||'';
        $('buyer-search').value=preferred.buyerSearch||'';updateUrl();window.scrollTo(0,0);
        if(round)await loadRound();else {$('round-content').hidden=true;status('업체 연락처와 계좌를 확인할 수 있어요.');}
    }
    async function loadDirectory(initial=false) {
        if(busy)return;
        const seq=++generation;$('refresh').disabled=true;status('업체를 불러오는 중…');
        try {
            const result=await api('operator-vendors');if(seq!==generation)return;
            directory=result.vendors||[];directoryLoaded=true;$('access-error').hidden=true;
            let id=selected?.id||(initial?query.get('vendor'):'');
            if(id&&!directory.some(v=>v.id===id)){
                const exact=directory.filter(v=>v.members.some(m=>m.channelId===query.get('channel')&&m.vendorId===id));
                id=exact.length===1?exact[0].id:'';
            }
            if(id&&directory.some(v=>v.id===id)){await selectVendor(id,{channelId:round?.channelId||query.get('channel'),archiveId:round?.archiveId||query.get('archive')||'',buyerSearch:initial?query.get('winner')||'':$('buyer-search').value});}
            else {selected=round=null;$('directory').hidden=false;$('vendor-detail').hidden=true;if(initial)$('vendor-search').value=query.get('company')||'';renderDirectory();updateUrl();status('');}
        }catch(error){if(error.status!==401&&error.status!==403)status('업체를 불러오지 못했어요. 새로고침해 주세요.',true);}
        finally{$('refresh').disabled=false;}
    }
    async function loadRound() {
        const seq=++generation,selectedRound=round;
        workspace=null;buyers=[];$('round-content').hidden=true;$('buyer-list').replaceChildren();status('낙찰 내역을 불러오는 중…');$('refresh').disabled=true;
        try {
            const data=await api(`channels/${encodeURIComponent(selectedRound.channelId)}/workspace?`+new URLSearchParams({scope:'round',...(selectedRound.archiveId?{archive:selectedRound.archiveId}:{})}));
            if(seq!==generation||selectedRound!==round)return;
            if(data.channel?.id!==round.channelId || (data.round?.archiveId||'')!==(round.archiveId||'') || (round.date&&data.round?.date&&round.date!==data.round.date))throw new Error('선택한 회차와 내역이 일치하지 않아요. 업체 목록에서 방송일을 다시 선택해 주세요.');
            workspace=data;buyers=M.buyersFor(M.rowsFor(data,round));stale=false;
            const total=M.totals(buyers.flatMap(b=>b.rows));
            $('summary').innerHTML=`<div><dl><dt>낙찰금액 · ${total.count}개체</dt><dd>${money(total.amount)}</dd></dl></div><div><dl><dt>저장된 배송비</dt><dd>${money(total.shipping)}</dd></dl></div><div><dl><dt>결제 미완료</dt><dd>${total.pending}개체</dd></dl></div>`;
            $('round-content').hidden=false;$('round-link').href=route('shipping',{company:selected.name});
            $('changes-link').href='/checkout-changes.html?'+new URLSearchParams({channel:round.channelId,...(round.archiveId?{archive:round.archiveId}:{})});
            renderBuyers();status('');
        }catch(error){if(seq===generation&&error.status!==401&&error.status!==403)status(error.message||'내역을 불러오지 못했어요. 새로고침해 주세요.',true);}
        finally{if(seq===generation)$('refresh').disabled=false;}
    }
    function renderBuyers() {
        const q=$('buyer-search').value.trim().toLocaleLowerCase('ko-KR');
        const visible=buyers.filter(b=>[b.name,b.phone,...b.rows.flatMap(r=>[lot(r.item),r.item.name])].join(' ').toLocaleLowerCase('ko-KR').includes(q));
        $('buyer-count').textContent=visible.length+'명';
        $('buyer-list').innerHTML=visible.map(b=>{
            const total=M.totals(b.rows),statuses=[...new Set(b.rows.map(r=>r.shipment?.paymentStatus||''))],meta=statuses.length===1?C.paymentStatusMeta(statuses[0],'vendor'):{label:total.pending?'일부 결제 미완료':'결제 확인 완료',tone:total.pending?'blue':'green'};
            const destinations=[...new Set(b.rows.map(r=>r.shipment?.address).filter(Boolean))];
            return `<button type="button" class="buyer-open" data-buyer="${esc(b.key)}"><span class="buyer-top"><strong>${esc(b.name)}</strong><b>${money(total.amount)}</b></span><p>${esc(b.rows.map(r=>lot(r.item)).join(' · '))} · ${b.rows.length}개체</p><p>${esc(destinations.join(' / ')||'수령지 미입력')}</p><span class="badges"><span class="badge" data-tone="${esc(meta.tone)}">${esc(meta.label)}</span><span class="badge">배송비 ${money(total.shipping)}</span></span></button>`;
        }).join('')||'<p class="empty">'+(buyers.length?'검색 결과가 없어요.':'등록된 낙찰 내역이 없어요.')+'</p>';
    }
    function basicDetail(buyer) {
        return `${call(buyer.phone,buyer.phone||'전화')}<p class="muted" style="margin-top:18px">낙찰금액</p><p class="detail-total">${money(M.totals(buyer.rows).amount)}</p><ul class="detail-items">${rowsMarkup(buyer.rows)}</ul>`;
    }
    function showDialog(id) {const dialog=$(id);if(!dialog.open)dialog.showModal();}
    function activeGroup(payload,itemId) {return payload.vendors?.find(v=>v.items.some(i=>i.id===itemId));}
    function detailMarkup() {
        const payment=group.payment,totals=group.totals,selection=checkout.selection;
        const shipment=currentBuyer.rows.find(row=>row.shipment)?.shipment;
        const destination=checkout.destinations.find(d=>d.id===selection?.destinationId);
        const address=selection?.destinationType==='pickup'?destination?.label||shipment?.address:selection?.pargeShop?[selection.pargeRegion,selection.pargeShop].filter(Boolean).join(' · '):shipment?.address;
        const schedule=checkout.deliverySchedule;
        return basicDetail(currentBuyer)+`<dl class="detail-rows"><div><dt>배송비</dt><dd>${!selection?.destinationId&&!address?'수령지 입력 후 확정':money(totals.shippingAmount)}</dd></div>${totals.discountAmount?`<div><dt>할인</dt><dd>${money(totals.discountAmount)}</dd></div>`:''}<div><dt>결제금액</dt><dd><strong>${!selection?.destinationId&&!address?'미확정':money(totals.totalAmount)}</strong></dd></div><div><dt>결제</dt><dd>${esc(C.paymentStatusMeta(payment.status,'vendor').label)} · ${esc({bank_transfer:'계좌이체',card:'카드'}[payment.method]||'수단 미입력')}</dd></div><div><dt>수령지</dt><dd>${esc(address||'미입력')}</dd></div>${schedule?`<div><dt>배송 예정</dt><dd>${schedule.status==='estimated'?esc([schedule.dispatchDate?'발송 '+dateLabel(schedule.dispatchDate):'',schedule.arrivalDate?'수령 '+dateLabel(schedule.arrivalDate):''].filter(Boolean).join(' / ')):'일정 확인 중'}</dd></div>`:''}${group.shippingNote?`<div><dt>메모</dt><dd>${esc(group.shippingNote)}</dd></div>`:''}<div><dt>입금 계좌</dt><dd>${esc([payment.account?.bankName,payment.account?.accountNumber,payment.account?.holder].filter(Boolean).join(' · ')||'미등록')}</dd></div></dl><button id="edit-method" type="button"${checkout.readOnly?' disabled':''}>결제수단 변경</button>${focusItem?'':'<a class="text-link" href="'+esc(route('shipping',{company:selected.name,winner:currentBuyer.name}))+'">거래 전체 관리</a>'}`;
    }
    function checkoutUrl(itemId){
        return endpoint('buyer-checkout-preview')+'?'+new URLSearchParams({itemId,
            ...(focusItem?{deskVendor:round.vendorId,archive:round.archiveId}:{})});
    }
    async function loadFocus(){
        if(busy)return;
        const seq=++generation;
        round={channelId:query.get('channel')||'',vendorId:query.get('vendor')||'',archiveId:query.get('archive')||''};
        buyers=[];currentBuyer=null;group=checkout=null;directoryLoaded=false;
        $('desktop-link').href=deskHome;$('refresh').disabled=true;
        $('directory').hidden=true;$('vendor-detail').hidden=true;
        if($('buyer-dialog').open){
            $('buyer-actions').replaceChildren();$('buyer-detail').replaceChildren();
            $('buyer-error').textContent='저장된 내역을 확인하는 중…';
        }
        status('선택한 낙찰 내역을 확인하는 중…');
        try{
            const payload=await api(checkoutUrl(focusItem));
            if(seq!==generation)return;
            const info=payload.deskBuyer;
            if(!info||info.channelId!==round.channelId||info.vendorId!==round.vendorId||
                info.archiveId!==round.archiveId||info.rows?.[0]?.item?.id!==focusItem||
                activeGroup(payload,focusItem)?.id!==round.vendorId)throw Error('해당 업체의 낙찰 내역을 찾지 못했어요. 운영 홈에서 다시 선택해 주세요.');
            round.date=info.date;round.name=info.vendorName;
            selected={id:info.vendorId,name:info.vendorName};
            buyers=[{key:focusItem,name:info.name,phone:info.phone,rows:info.rows}];
            $('access-error').hidden=true;status('');
            await openBuyer(focusItem,payload);
        }catch(error){
            if(seq!==generation||error.status===401||error.status===403)return;
            status(error.message||'낙찰 내역을 다시 확인해 주세요.',true);
            if($('buyer-dialog').open)$('buyer-error').textContent='저장한 내용을 불러오지 못했어요. 닫고 다시 열어 주세요.';
            else {
                const back=document.createElement('button');
                back.type='button';back.textContent='운영 홈으로';back.onclick=returnHome;
                $('status').append(document.createElement('br'),back);
            }
        }finally{if(seq===generation)$('refresh').disabled=false;}
    }
    async function openBuyer(key,initial) {
        if(busy)return;const buyer=buyers.find(b=>b.key===key);if(!buyer)return;
        const seq=++detailGeneration;currentBuyer=buyer;checkout=group=null;
        $('buyer-title').textContent=buyer.name;$('buyer-round').textContent=roundLabel(round);
        $('buyer-detail').innerHTML=basicDetail(buyer);$('buyer-error').textContent='최신 결제·수령 정보를 확인하는 중…';$('buyer-actions').replaceChildren();showDialog('buyer-dialog');
        if(buyer.rows.some(row=>row.conflict)){
            $('buyer-error').textContent='수령인과 낙찰자 연락처가 달라요. 낙찰 내역에서 먼저 확인해 주세요.';return;
        }
        try{
            const payload=initial||await api(checkoutUrl(buyer.rows[0].item.id));
            if(seq!==detailGeneration||currentBuyer!==buyer||!$('buyer-dialog').open)return;
            checkout=payload;group=activeGroup(payload,buyer.rows[0].item.id);if(!group)throw new Error('해당 업체의 결제 내역을 찾지 못했어요.');
            $('buyer-detail').innerHTML=detailMarkup();
            const block=M.paymentBlock(checkout,group);$('buyer-error').textContent=group.payment.status==='paid'?'':block;
            $('buyer-actions').innerHTML=`<button id="edit-shipping" type="button"${checkout.readOnly?' disabled':''}>수령 변경</button><button id="confirm-payment" type="button" class="primary"${block?' disabled':''}>${group.payment.status==='paid'?'결제 완료':'결제 확인'}</button>`;
            $('edit-shipping').onclick=openShipping;$('confirm-payment').onclick=openPayment;
            $('edit-method').onclick=openMethod;
        }catch(error){if(seq===detailGeneration&&error.status!==401&&error.status!==403){$('buyer-error').textContent=error.message||'최신 내역을 불러오지 못했어요.';$('buyer-actions').innerHTML='<button type="button" id="retry-buyer">다시 불러오기</button>';$('retry-buyer').onclick=()=>openBuyer(key);}}
    }
    function options(select,values,value,placeholder) {select.replaceChildren(new Option(placeholder,''),...values.map(v=>new Option(v.label,v.value)));select.value=value||'';}
    function shippingSelection(){return {destinationId:$('destination').value,pargeRegion:$('region').value,pargeShop:$('hub').value};}
    function draft(){return M.shippingDraft(shippingSelection(),shippingState.destinations,{company:$('custom-company').value,address:$('custom-address').value});}
    function invalidateQuote(){if(!shippingState)return;++shippingState.revision;shippingState.quote=null;shippingState.key='';$('shipping-save').disabled=true;$('shipping-quote').replaceChildren();$('shipping-error').textContent='';}
    function fillHubs(value='') {const carrier=shippingState.checkout.carriers[$('destination').value];const shops=carrier?.regions.find(r=>r.region===$('region').value)?.shops||[];options($('hub'),shops.map(s=>({value:s.name,label:s.name})),value,'수령 지점 선택');}
    function fillRegions(region='',hub='') {
        const carrier=shippingState.checkout.carriers[$('destination').value];
        $('carrier-fields').hidden=!carrier;$('custom-fields').hidden=$('destination').value!=='operator-custom';$('hub-search').value='';$('hub-results').replaceChildren();
        options($('region'),(carrier?.regions||[]).map(r=>({value:r.region,label:r.region})),region,'지역 선택');fillHubs(hub);
    }
    function checkFocusedBuyer(payload){
        if(!focusItem)return;
        if(!checkout?.editVersion||payload.editVersion!==checkout.editVersion||
            payload.round?.key!==checkout.round?.key||activeGroup(payload,focusItem)?.id!==round.vendorId||
            (payload.round?.archiveId||'')!==round.archiveId){
            throw Error('낙찰 또는 결제 정보가 변경됐어요. 창을 닫고 다시 선택해 주세요.');
        }
    }
    async function openShipping() {
        if(busy)return;const buyer=currentBuyer,seq=++detailGeneration;
        $('buyer-error').textContent='수령 정보를 확인하는 중…';
        try {
            const payload=await api(endpoint('buyer-shipping-editor')+'?'+new URLSearchParams({itemId:buyer.rows[0].item.id,archive:round.archiveId||''}));
            if(seq!==detailGeneration||buyer!==currentBuyer||!$('buyer-dialog').open)return;
            checkFocusedBuyer(payload);
            const selectedGroup=activeGroup(payload,buyer.rows[0].item.id),shipment=buyer.rows.find(r=>r.shipment)?.shipment;
            shippingState={checkout:payload,destinations:[...payload.destinations],itemId:buyer.rows[0].item.id,revision:0,quote:null,key:''};
            if(!shippingState.destinations.some(d=>d.id==='operator-custom'))shippingState.destinations.push({id:'operator-custom',type:'custom',label:'기타 배송'});
            const selectedId=payload.selection?.destinationId || (shipment?.method==='delivery'&&!['파르게','도도시'].includes(shipment.carrier)?'operator-custom':'');
            options($('destination'),shippingState.destinations.map(d=>({value:d.id,label:(d.type==='pickup'?'직수령 · ':'')+d.label})),selectedId,'수령 방식 선택');
            $('shipping-buyer').textContent=buyer.name;$('shipping-note').value=selectedGroup?.shippingNote||'';
            $('custom-company').value=shipment?.carrier||'';$('custom-address').value=shipment?.address||'';
            $('shipping-scope').textContent=payload.vendors.length>1?`합배송 ${payload.vendors.length}개 업체 · ${payload.items.length}개체의 수령지가 함께 바뀝니다.`:`${payload.items.length}개체의 수령 정보를 변경합니다.`;
            fillRegions(payload.selection?.pargeRegion,payload.selection?.pargeShop);invalidateQuote();$('buyer-error').textContent='';showDialog('shipping-dialog');
        }catch(error){if(seq===detailGeneration&&error.status!==401&&error.status!==403)$('buyer-error').textContent=error.message;}
    }
    async function quoteShipping() {
        if(busy||!shippingState)return;let shipping;
        try{shipping=draft();}catch(error){$('shipping-error').textContent=error.message;return;}
        const state=shippingState,revision=state.revision,note=$('shipping-note').value,key=JSON.stringify([shipping,note]);
        $('shipping-check').disabled=true;$('shipping-error').textContent='금액 확인 중…';
        try{
            const quote=await api(endpoint('buyer-shipping-editor'),{method:'POST',body:JSON.stringify({action:'quote',itemId:state.itemId,expectedArchiveId:round.archiveId||'',expectedVersion:state.checkout.editVersion,requestId:C.requestId(),shipping,note})});
            if(shippingState!==state||state.revision!==revision||!$('shipping-dialog').open)return;
            state.quote=quote;state.key=key;
            $('shipping-quote').innerHTML=`변경 후 합배송 전체 결제금액<strong>${money(quote.totals.totalAmount)}</strong><p class="muted">배송비 ${money(quote.totals.shippingAmount)}</p>`;
            $('shipping-save').disabled=quote.operatorAdjustment?.canSave===false;$('shipping-error').textContent=quote.operatorAdjustment?.reason||'';
        }catch(error){if(shippingState===state&&state.revision===revision&&error.status!==401&&error.status!==403)$('shipping-error').textContent=error.message;}
        finally{$('shipping-check').disabled=false;}
    }
    const savedControls=new Map();
    function setBusy(value) {
        busy=value;
        notifyShell('creo:operator-dirty',{dirty:value,busy:value});
        if(value){
            for(const control of document.querySelectorAll('dialog[open] :is(button,input,select,textarea)')){
                if(!savedControls.has(control))savedControls.set(control,control.disabled);
                control.disabled=true;
            }
        }else{
            for(const [control,disabled] of savedControls)control.disabled=disabled;
            savedControls.clear();
        }
        $('refresh').disabled=value;
    }
    async function saved(message) {
        if(focusItem){
            for(const id of ['payment-dialog','shipping-dialog','method-dialog'])if($(id).open)$(id).close();
            shippingState=paymentState=methodState=null;
            notifyShell('creo:operator-data-changed',{channelId:round.channelId});
            await loadFocus();toast(message);return;
        }
        const key=currentBuyer?.key;
        for(const id of ['payment-dialog','shipping-dialog','method-dialog','buyer-dialog'])if($(id).open)$(id).close();
        shippingState=paymentState=methodState=null;await loadRound();toast(message);
        if(workspace&&buyers.some(b=>b.key===key))await openBuyer(key);
    }
    async function saveShipping(event) {
        event.preventDefault();if(busy||!shippingState?.quote)return;
        const state=shippingState;let body;
        try {const shipping=draft(),note=$('shipping-note').value;if(state.key!==JSON.stringify([shipping,note]))throw new Error('변경 금액을 다시 확인해 주세요.');body=M.shippingBody(round,state.itemId,state.checkout,state.quote,shipping,note);}
        catch(error){$('shipping-error').textContent=error.message;return;}
        setBusy(true);let success=false;
        try{await write(endpoint('buyer-shipping-editor'),body);success=true;}
        catch(error){if(error.status!==401&&error.status!==403)$('shipping-error').textContent=error.message||'저장 여부를 확인하지 못했어요. 같은 내용으로 다시 저장해 주세요.';}
        finally{setBusy(false);if(shippingState?.quote?.operatorAdjustment?.canSave===false)$('shipping-save').disabled=true;}
        if(success)await saved('수령 정보를 저장했어요.');
    }
    async function openPayment() {
        if(busy)return;const buyer=currentBuyer,seq=++detailGeneration;
        $('buyer-error').textContent='최신 결제금액을 확인하는 중…';
        try{
            const fresh=await api(checkoutUrl(buyer.rows[0].item.id));
            if(seq!==detailGeneration||buyer!==currentBuyer||!$('buyer-dialog').open)return;
            if(focusItem && fresh.deskBuyer?.phone!==buyer.phone)throw Error('낙찰자가 바뀌었어요. 운영 홈에서 다시 선택해 주세요.');
            checkFocusedBuyer(fresh);
            const vendor=activeGroup(fresh,buyer.rows[0].item.id),body=M.paymentBody(fresh,vendor,buyer.rows[0].item.id);
            paymentState={body};$('payment-confirmed').checked=false;$('payment-error').textContent='';
            const amount=vendor.payment.confirmationDue??vendor.payment.additionalDue??vendor.totals.totalAmount;
            $('payment-detail').innerHTML=`<p>${esc(buyer.name)} · ${esc(vendor.name)}</p><p class="muted">${esc(roundLabel(round))}</p><p class="detail-total">${money(amount)}</p><p>${vendor.payment.method==='card'?'카드':'계좌이체'} · ${vendor.items.length}개체</p>${vendor.payment.shippingChangedAfterReport?`<p class="notice">배송지 변경으로 결제금액이 ${money(vendor.payment.reportedAmount)}에서 ${money(vendor.totals.totalAmount)}으로 바뀌었어요. 변경 금액과 실제 결제 내역을 확인해 주세요.</p>`:''}`;
            $('buyer-error').textContent='';showDialog('payment-dialog');
        }catch(error){if(seq===detailGeneration&&error.status!==401&&error.status!==403)$('buyer-error').textContent=error.message;}
    }
    async function savePayment(event) {
        event.preventDefault();if(busy||!paymentState||!$('payment-confirmed').checked)return;
        setBusy(true);let result;
        try{result=await write(endpoint('buyer-shipping-payment'),paymentState.body);}
        catch(error){if(error.status!==401&&error.status!==403)$('payment-error').textContent=error.message||'저장 여부를 확인하지 못했어요. 같은 요청으로 다시 시도해 주세요.';}
        finally{setBusy(false);}
        if(result)await saved(result.notification?.failed?'결제 확인 완료 · 알림 결과 확인 필요':'결제 확인 완료');
    }
    function syncMethod() {
        if(!methodState)return;
        const op=methodState.operatorPayment,checks=op.requiresCardCancellation&&op.method!==$('payment-method').value;
        $('method-card-checks').hidden=!checks;
        $('card-cancelled').required=checks;$('card-unpaid').required=checks;
        $('method-save').disabled=!op.canEdit||!$('payment-method').value;
    }
    async function openMethod() {
        if(busy)return;const buyer=currentBuyer,seq=++detailGeneration;
        $('buyer-error').textContent='결제수단을 확인하는 중…';
        try{
            const payload=await api(endpoint('buyer-payment-details')+'?'+new URLSearchParams({itemId:buyer.rows[0].item.id,archive:round.archiveId||''}));
            if(seq!==detailGeneration||buyer!==currentBuyer||!$('buyer-dialog').open)return;
            checkFocusedBuyer(payload);
            methodState=payload;const op=payload.operatorPayment;
            $('method-buyer').textContent=buyer.name+' · '+(activeGroup(payload,op.itemId)?.name||selected.name);
            options($('payment-method'),op.allowedMethods.map(method=>({value:method,label:method==='card'?'카드':'계좌이체'})),op.method,'선택');
            $('payment-method').disabled=!op.canEdit;$('method-amount').textContent=money(op.amount);
            $('card-cancelled').checked=false;$('card-unpaid').checked=false;$('method-error').textContent='';
            $('method-reason').textContent=op.reason||'';$('method-reason').hidden=!op.reason;syncMethod();
            $('buyer-error').textContent='';showDialog('method-dialog');
        }catch(error){if(seq===detailGeneration&&error.status!==401&&error.status!==403)$('buyer-error').textContent=error.message;}
    }
    async function saveMethod(event) {
        event.preventDefault();if(busy||!methodState)return;let body;
        try{body=M.methodBody(round,methodState,$('payment-method').value,{cancelled:$('card-cancelled').checked,unpaid:$('card-unpaid').checked});}
        catch(error){$('method-error').textContent=error.message;return;}
        setBusy(true);let result;
        try{result=await write(endpoint('buyer-payment-details'),body);}
        catch(error){if(error.status!==401&&error.status!==403)$('method-error').textContent=error.message||'저장 여부를 확인하지 못했어요. 같은 요청으로 다시 시도해 주세요.';}
        finally{setBusy(false);syncMethod();}
        if(result)await saved('결제수단을 저장했어요.');
    }
    $('vendor-list').onclick=event=>{const button=event.target.closest('[data-vendor]');if(button)selectVendor(button.dataset.vendor,{channelId:query.get('channel'),archiveId:query.get('archive')||''});};
    $('buyer-list').onclick=event=>{const button=event.target.closest('[data-buyer]');if(button)openBuyer(button.dataset.buyer);};
    $('vendor-search').oninput=renderDirectory;$('buyer-search').oninput=renderBuyers;
    $('vendor-back').onclick=()=>{if(busy)return;++generation;selected=round=workspace=null;buyers=[];$('vendor-detail').hidden=true;$('directory').hidden=false;renderDirectory();updateUrl();status('');$('vendor-search').focus();};
    $('round-select').onchange=()=>{if(busy)return;round=rounds.find(r=>r.key===$('round-select').value)||null;updateUrl();$('buyer-search').value='';if(round)loadRound();};
    $('refresh').onclick=()=>focusItem?loadFocus():round?loadRound():loadDirectory();
    for(const button of document.querySelectorAll('[data-close]'))button.onclick=()=>{if(!busy)$(button.dataset.close).close();};
    for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    // Native close events are queued; an earlier close must not cancel a freshly reopened detail.
    $('buyer-dialog').addEventListener('close',()=>{if(!$('buyer-dialog').open)++detailGeneration;});
    $('shipping-dialog').addEventListener('close',()=>{if(shippingState)++shippingState.revision;});
    $('destination').onchange=()=>{invalidateQuote();fillRegions();};$('region').onchange=()=>{invalidateQuote();fillHubs();};$('hub').onchange=invalidateQuote;
    for(const id of ['shipping-note','custom-company','custom-address'])$(id).oninput=invalidateQuote;
    $('hub-search').oninput=()=>{
        const carrier=shippingState?.checkout.carriers[$('destination').value],q=$('hub-search').value.trim().toLocaleLowerCase('ko-KR');
        const hits=q?(carrier?.regions||[]).flatMap(r=>(r.shops||[]).map(s=>({region:r.region,name:s.name}))).filter(s=>q.split(/\s+/).every(word=>(s.region+' '+s.name).toLocaleLowerCase('ko-KR').includes(word))).slice(0,8):[];
        $('hub-results').innerHTML=hits.map(s=>`<button type="button" data-region="${esc(s.region)}" data-hub="${esc(s.name)}"><span>${esc(s.name)}<small>${esc(s.region)}</small></span><span>선택</span></button>`).join('')||(q?'<p class="muted">일치하는 지점이 없어요.</p>':'');
    };
    $('hub-results').onclick=event=>{const button=event.target.closest('[data-hub]');if(!button)return;invalidateQuote();fillRegions(button.dataset.region,button.dataset.hub);};
    $('shipping-check').onclick=quoteShipping;$('shipping-form').onsubmit=saveShipping;$('payment-form').onsubmit=savePayment;
    $('payment-method').onchange=syncMethod;$('method-form').onsubmit=saveMethod;
    window.addEventListener('beforeunload',event=>{if(busy){event.preventDefault();event.returnValue='';}});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){stale=true;return;}if(stale&&directoryLoaded&&!busy){if(document.querySelector('dialog[open]'))toast('내용이 바뀌었을 수 있어요. 저장 시 다시 확인합니다.');else if(round)loadRound();}});
    if(focusItem){
        document.body.classList.add('desk-focus');
        $('buyer-dialog').addEventListener('close',()=>{if(!$('buyer-dialog').open&&$('access-error').hidden)returnHome();});
        loadFocus();
    }else loadDirectory(true);
});
