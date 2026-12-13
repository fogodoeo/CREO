(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./auction-contract') : root.CreoAuctionContract,
        typeof module === 'object' && module.exports ? require('./mobile-phone') : root.CreoMobilePhone);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.CreoOperatorMobile = api;
})(typeof window !== 'undefined' ? window : globalThis, function (AuctionContract,MobilePhone) {
    'use strict';
    const digits = value => String(value || '').replace(/\D/g, '');
    const roundKey = round => JSON.stringify([round.channelId, round.archiveId || '']);
    function roundsFor(vendor) {
        const seen = new Map();
        for (const broadcast of vendor.broadcasts || []) for (const round of broadcast.rounds || []) {
            const membership = vendor.members.find(row => row.channelId === round.channelId && row.vendorId === round.vendorId);
            if (!membership) continue;
            const value = {...round, date:broadcast.date || '', familyId:broadcast.familyId, region:broadcast.region || ''};
            seen.set(roundKey(value), {...value, key:roundKey(value)});
        }
        return [...seen.values()].sort((a,b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'ko'));
    }
    function matchesVendor(vendor, query) {
        const text = String(query || '').trim().toLocaleLowerCase('ko-KR');
        if (!text) return true;
        const target = [vendor.name,vendor.manager,vendor.bankHolder,vendor.phone,...(vendor.members || []).map(m=>m.region)].join(' ').toLocaleLowerCase('ko-KR');
        return target.includes(text) || (/^[+\d\s().-]+$/.test(text) && digits(vendor.phone).includes(digits(text)));
    }
    function rowsFor(workspace, round) {
        const latest = new Map();
        for (const shipment of workspace.shipments || []) {
            if(shipment.vendorId && shipment.vendorId !== round.vendorId)continue;
            const prior = latest.get(shipment.itemId);
            const diff=String(shipment.updatedAt||'').localeCompare(String(prior?.updatedAt||''));
            if (!prior || diff>0 || (!diff&&String(shipment.id||'')>String(prior.id||''))) latest.set(shipment.itemId, shipment);
        }
        const all = [...new Map([...(workspace.items || []),...(round.archiveId ? workspace.archivedItems || [] : [])].map(i=>[i.id,i])).values()];
        return all.filter(item => item.vendorId === round.vendorId && (item.auctionArchiveId || '') === (round.archiveId || '')
            && AuctionContract.isSoldItem(item))
            .map(item => {
                const shipment=latest.get(item.id)||null;
                const phone=MobilePhone.normalizeMobilePhone(item.winnerPhone);
                const conflict=AuctionContract.differentSale(item,shipment) ||
                    (!!shipment?.recipientPhone && (!phone || MobilePhone.normalizeMobilePhone(shipment.recipientPhone)!==phone));
                return {item,shipment:conflict?null:shipment,...(conflict?{conflict:true}:{})};
            });
    }
    function buyersFor(rows) {
        const groups = new Map();
        for (const row of rows) {
            const phone = MobilePhone.normalizeMobilePhone(row.item.winnerPhone);
            // Missing or partial numbers are never evidence that two buyers are the same.
            const key = phone ? 'phone:'+phone : 'item:'+row.item.id;
            if (!groups.has(key)) groups.set(key,{key,name:row.item.winnerName || row.item.winnerAlias || '성함 미입력',phone,rows:[]});
            groups.get(key).rows.push(row);
        }
        return [...groups.values()];
    }
    function totals(rows) {
        const active = rows.filter(row=>!['cancelled','refunded'].includes(row.shipment?.paymentStatus));
        return {count:active.length, amount:active.reduce((sum,row)=>sum+(Number(row.item.soldPrice)||0),0),
            shipping:active.reduce((sum,row)=>sum+(Number(row.shipment?.cost)||0),0),
            pending:active.filter(row=>row.shipment?.paymentStatus !== 'paid').length};
    }
    function paymentBlock(checkout, group) {
        if (!group) return '선택한 업체의 결제 내역을 찾지 못했어요.';
        if (checkout.readOnly) return '마감된 거래입니다.';
        if (group.payment.status === 'paid') return '결제 확인 완료';
        if (checkout.changeRequest?.state === 'pending') return '변경 요청을 먼저 확인해 주세요.';
        if (!checkout.selection || !group.payment.method) return '수령지·결제수단을 먼저 등록해 주세요.';
        if (group.payment.cardLinkCancellationRequired) return '이전 카드 안내 취소 확인이 필요해요.';
        return '';
    }
    function paymentBody(checkout, group, itemId) {
        const blocked = paymentBlock(checkout, group);
        if (blocked) throw new Error(blocked);
        if (!group.items.some(item=>item.id===itemId) || !checkout.editVersion || !Number.isFinite(group.totals.totalAmount)) throw new Error('거래 내역을 다시 불러와 주세요.');
        return {itemId,vendorKey:group.key,expectedVersion:checkout.editVersion,expectedAmount:group.totals.totalAmount,shippingAmountReviewed:Boolean(group.payment.shippingChangedAfterReport)};
    }
    function shippingDraft(selection, destinations, custom = {}) {
        const destination = destinations.find(row=>row.id===selection.destinationId);
        if (!destination) throw new Error('수령 방식을 선택해 주세요.');
        if (destination.type === 'pickup') return {type:'직접수령',company:'',region:destination.label,hub:''};
        if (['parge','dodosi'].includes(destination.type)) {
            if (!selection.pargeRegion || !selection.pargeShop) throw new Error('지역과 수령 지점을 선택해 주세요.');
            return {type:'배송',company:destination.type==='parge'?'파르게':'도도시',region:selection.pargeRegion,hub:selection.pargeShop};
        }
        if (!custom.company?.trim() || !custom.address?.trim()) throw new Error('배송사와 주소를 입력해 주세요.');
        return {type:'배송',company:custom.company.trim(),address:custom.address.trim(),region:'',hub:''};
    }
    function shippingBody(round, itemId, checkout, quote, shipping, note) {
        if (!checkout.editVersion || quote.operatorAdjustment?.canSave === false || !Number.isFinite(quote.totals?.totalAmount)) throw new Error(quote.operatorAdjustment?.reason || '변경 금액을 먼저 확인해 주세요.');
        return {itemId,expectedArchiveId:round.archiveId || '',expectedVersion:checkout.editVersion,expectedAmount:quote.totals.totalAmount,shipping,note};
    }
    function methodBody(round, payload, paymentMethod, confirmations={}) {
        const op=payload.operatorPayment;
        if(!op?.canEdit)throw new Error(op?.reason||'결제수단을 변경할 수 없어요.');
        if(!payload.editVersion||!op.allowedMethods.includes(paymentMethod)||!Number.isFinite(op.amount))throw new Error('결제수단과 최신 내역을 확인해 주세요.');
        const changed=op.method!==paymentMethod;
        if(changed&&op.requiresCardCancellation&&(!confirmations.cancelled||!confirmations.unpaid))throw new Error('기존 카드 안내 취소와 미승인을 모두 확인해 주세요.');
        return {itemId:op.itemId,expectedArchiveId:round.archiveId||'',expectedVersion:payload.editVersion,paymentMethod,expectedAmount:op.amount,
            confirmedCardLinksCancelled:Boolean(confirmations.cancelled),confirmedUnpaid:Boolean(confirmations.unpaid)};
    }
    function createWriter(api, requestId) {
        const attempts = new Map();
        return (path, body) => {
            const key = JSON.stringify([path,body]);
            let attempt = attempts.get(key);
            if (!attempt) {attempt = {body:JSON.stringify({...body,requestId:requestId()})};attempts.set(key,attempt);}
            if (attempt.pending) return attempt.pending;
            // Keep the exact request on a timeout/retry; never silently rebase a stale version.
            attempt.pending = Promise.resolve().then(()=>api(path,{method:'POST',body:attempt.body})).finally(()=>{attempt.pending=null;});
            return attempt.pending;
        };
    }
    return {digits,roundKey,roundsFor,matchesVendor,rowsFor,buyersFor,totals,paymentBlock,paymentBody,shippingDraft,shippingBody,methodBody,createWriter};
});
