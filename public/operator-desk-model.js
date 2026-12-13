(function (root, make) {
    const api=make();
    if (typeof module==='object' && module.exports) module.exports=api;
    else root.CreoOperatorDesk=api;
})(typeof window!=='undefined'?window:globalThis,function () {
    'use strict';
    const digits=value=>String(value||'').replace(/\D/g,'');
    const fold=value=>String(value||'').normalize('NFKC').toLocaleLowerCase('ko-KR').replace(/[\s._/()[\]·&-]+/g,'');
    const formatPhone=value=>digits(value).replace(/^(01\d)(\d{3,4})(\d{4})$/,'$1-$2-$3');
    const currency=value=>Number(value).toLocaleString('ko-KR')+'원';
    const stateLabel={
        check_identity:'연결 확인', phone_required:'번호 미확인', changed:'결제 변경 확인',
        bank_transfer_reported:'입금 신고', card_payment_reported:'카드 신고', additional_payment:'추가 결제',
        card_link_pending:'카드 안내 전', card_payment_pending:'카드 결제 대기',
        bank_transfer_pending:'입금 대기', awaiting_information:'결제 정보 대기', paid:'결제 완료'
    };
    const label=row=>stateLabel[row.payment]||'결제 확인';
    const unique=value=>[...new Set(value.filter(Boolean))];
    function compile(data) {
        const vendors=new Map(data.vendors.map(v=>[v.id,{...v,rows:[],sold:[],amount:0,missing:0,pending:0}]));
        for(const tally of data.intake?.byVendor||[]){
            if(!vendors.has(tally.vendorId))vendors.set(tally.vendorId,{id:tally.vendorId,name:tally.name,rows:[],sold:[],amount:0,missing:0,pending:0,sourceOnly:true});
            vendors.get(tally.vendorId).entries=tally;
        }
        const buyers=new Map(), submitted=[], sold=[];
        let amount=0, prepared=0, passed=0, live=null;
        for (const item of data.rows) {
            const vendor=vendors.get(item.vendorId);
            if(!vendor)throw Error('업체를 불러오지 못했어요.');
            const row={...item,vendorName:vendor.name,vendorPhone:vendor.phone};
            vendor.rows.push(row);
            if(row.status==='passed')passed++;
            else if(row.status==='live')live=row;
            else if(row.status==='waiting')prepared++;
            if(row.status!=='sold')continue;
            sold.push(row);amount+=row.amount;
            vendor.sold.push(row);vendor.amount+=row.amount;
            if(row.payment==='check_identity')vendor.conflicts=(vendor.conflicts||0)+1;
            else if(!row.method)vendor.missing++;
            if(row.payment!=='paid')vendor.pending++;
            const key=/^01[016789]\d{7,8}$/.test(row.phone||'')?'phone:'+row.phone:'item:'+row.id;
            if(!buyers.has(key))buyers.set(key,{key,id:row.id,name:row.name||'이름 미확인',phone:row.phone||'',amount:0,rows:[]});
            const buyer=buyers.get(key);buyer.rows.push(row);buyer.amount+=row.amount;
        }
        for(const v of vendors.values())if(v.entries?.submitted)submitted.push(v);
        const vendorRows=[...vendors.values()].sort((a,b)=>b.amount-a.amount
            ||(b.entries?.submitted||0)-(a.entries?.submitted||0)||b.rows.length-a.rows.length||a.name.localeCompare(b.name,'ko'));
        const buyerRows=[...buyers.values()].map(b=>({...b,
            names:unique(b.rows.map(r=>r.name)), vendors:unique(b.rows.map(r=>r.vendorName)),
            missing:b.rows.filter(r=>!r.method&&r.payment!=='check_identity').length,pending:b.rows.filter(r=>r.payment!=='paid').length
        })).sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name,'ko'));
        const missing=buyerRows.filter(b=>b.missing), pending=buyerRows.filter(b=>b.pending);
        const follow=vendorRows.filter(v=>v.reported||v.balance>0||v.review);
        const expected=new Set(data.intake?.expectedVendorIds||[]);
        const outstanding=vendorRows.filter(v=>expected.has(v.id)&&!v.sourceOnly&&!v.unlinked&&!v.rows.length
            &&!v.entries?.approved&&!v.entries?.submitted&&!v.entries?.changes_requested);
        const unknown=buyerRows.filter(b=>!b.phone).length;
        const conflicts=sold.filter(row=>row.payment==='check_identity').length;
        return {amount,sold,prepared,passed,live,submitted,outstanding,unknown,conflicts,
            vendors:vendorRows,buyers:buyerRows,missing,pending,follow};
    }
    function matches(fields, query) {
        const q=String(query||'').trim();
        if(!q)return true;
        const values=fields.map(fold).filter(Boolean);
        if(/^[+\d()\s.-]+$/.test(q)&&digits(q))return values.some(s=>s.includes(digits(q)));
        return q.split(/\s+/).map(fold).every(part=>values.some(s=>s.includes(part)));
    }
    function search(index,query,tab='all') {
        const list=key=>['vendors','follow','submitted','outstanding'].includes(key);
        const byVendor=v=>matches([v.name,v.manager,v.phone,...v.rows.map(r=>r.code)],query);
        const byBuyer=b=>matches([b.phone,...b.names,...b.vendors,...b.rows.map(r=>r.code)],query);
        if(tab==='all')return {vendors:index.vendors.filter(byVendor),buyers:index.buyers.filter(byBuyer)};
        return list(tab)?{vendors:index[tab].filter(byVendor),buyers:[]}:{vendors:[],buyers:(index[tab]||[]).filter(byBuyer)};
    }
    function buyerLink(state,row) {
        if(!row.id||!row.vendorId||['check_identity','phone_required'].includes(row.payment))return '';
        const q=new URLSearchParams({channel:state.channel.id,...(state.archiveId?{archive:state.archiveId}:{}),
            vendor:row.vendorId,item:row.id,view:'shipping'});
        return '/main?'+q;
    }
    function missingNote(title,vendor) {
        const codes=unique(vendor.sold.filter(row=>!row.method && !['check_identity','phone_required'].includes(row.payment)).map(row=>row.code));
        if(!codes.length)return '';
        return [title+' 수령 방법 확인 부탁드립니다.',
            vendor.name+' 출품 개체 중 '+codes.join(', ')+'의 수령 정보가 아직 입력되지 않았습니다.',
            '낙찰자분께 낙찰 알림톡에서 수령 방법을 선택해 달라고 안내 부탁드립니다. 감사합니다.'].join('\n');
    }
    function reportLink(report) {
        if(report.scopeIssue||!report.ref||!report.vendorId||!report.channelId)return '';
        return '/main?'+new URLSearchParams({channel:report.channelId,...(report.archiveId?{archive:report.archiveId}:{}),
            view:'organizer',vendor:report.vendorId,report:report.ref});
    }
    function recommend(rounds,activeId,now=Date.now()) {
        const today=new Date(Number(now)+32400000).toISOString().slice(0,10);
        const usable=rounds.filter(r=>!r.archiveId&&!r.scopeError&&!['archived','history'].includes(r.status));
        const active=usable.find(r=>r.channelId===activeId);
        const live=usable.filter(r=>r.phase==='live');
        if(active?.phase==='live')return active;
        if(live.length===1)return live[0];
        if(active&&active.date===today)return active;
        const next=usable.filter(r=>r.date>=today&&r.phase!=='finished').sort((a,b)=>a.date.localeCompare(b.date)
            ||Number(b.channelId===activeId)-Number(a.channelId===activeId));
        return next[0]||active||usable[0];
    }
    return {compile,search,formatPhone,currency,label,reportLink,buyerLink,missingNote,recommend};
});
