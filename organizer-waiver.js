'use strict';

// A closed broadcast may be settled without collecting shipping charges.
// The waiver is scoped to this round's sold IDs. It is never a bank deposit.
const crypto = require('node:crypto');
const {family} = require('./operation-rounds');
const {summarizeMissingDestinations} = require('./shipping-settlement');

function fail(message) {
    throw Object.assign(Error(message), {status:409});
}
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const isWaiver = r => r.kind === 'round-waiver';

function project(row) {
    const adjustments = row.history.filter(isWaiver);
    if (!adjustments.length) return row;
    row.history = row.history.filter(r => !isWaiver(r));
    const active = adjustments.filter(r => r.status === 'waived');
    if (!active.length) return row;
    if (active.length !== 1 || !Number.isSafeInteger(active[0].amount) || active[0].amount < 0) {
        fail('정산 면제 내역을 확인해 주세요. 금액 또는 중복 기록에 문제가 있습니다.');
    }
    const waiver = active[0];
    row.waivedAmount = Math.min(row.remainingAmount, waiver.amount);
    row.remainingAmount -= row.waivedAmount;
    row.waiverClosed = row.remainingAmount === 0;
    row.waivedAt = waiver.reviewedAt;
    return row;
}

function eligible(channel, data, now) {
    const date = data.round?.date;
    const today = new Date(now + 9 * 3600000).toISOString().slice(0,10);
    return family(channel) === 'clab' && !channel.vendorSettlement?.enabled
        && data.round.channelId === channel.id && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < today
        && !data.items.some(i => i.status === 'live');
}

// Preview and write use the same scope. A changed destination, receipt,
// reported amount, vendor or item selection invalidates the entire preview.
function plan(channel, data, current, ledger, now) {
    if (!eligible(channel, data, now) || current.unassignedReceiptCount) return null;
    const missing = new Map(summarizeMissingDestinations(data.items, data.shipments, data.vendors, channel)
        .map(row => [row.vendorId, row.missingDestinationItems.map(i => i.id).sort()]));
    const ids = new Set(data.items.map(i=>i.id));
    const scope = ledger.filter(r => r.itemIds?.length && r.itemIds.every(id => ids.has(id)));
    const active = scope.filter(r => isWaiver(r) && r.status === 'waived');
    const action = active.length ? 'reopen' : 'close';
    const rows = [];
    for (const vendor of current.vendors) {
        const {vendorId, vendorName, totalAmount, receivedAmount, remainingAmount, pendingReport} = vendor;
        const itemIds = data.items.filter(i => i.status === 'sold' && i.vendorId === vendorId).map(i => i.id).sort();
        const unknown = missing.get(vendorId) || [];
        const existing = active.find(r => r.vendorId === vendorId);
        if (action === 'reopen' ? !existing : !(remainingAmount || (unknown.length && !receivedAmount))) continue;
        if (!itemIds.length || vendor.overpaidAmount || vendor.unassignedReceiptCount
            || !Number.isSafeInteger(remainingAmount) || remainingAmount < 0
            || vendor.history.filter(r => r.status === 'pending').length > 1
            || (pendingReport && (existing || !pendingReport.id || pendingReport.amount !== remainingAmount))) return null;
        rows.push({vendorId,vendorName,itemIds,unknown,totalAmount,receivedAmount,
            amount:existing?.amount ?? remainingAmount, reportId:existing?.reportId || pendingReport?.id || ''});
    }
    if (!rows.length || (active.length && active.length !== rows.length)) return null;
    rows.sort((a,b)=>a.vendorId.localeCompare(b.vendorId));
    const revision = digest([channel.id, data.round.archiveId, data.round.date, action, rows, ledger]);
    return {rows, preview:{action,revision,count:rows.length,amount:rows.reduce((sum,r)=>sum+r.amount,0),
        zeroCount:rows.filter(r=>!r.amount).length, reportCount:rows.filter(r=>r.reportId).length}};
}

function apply(channel, data, current, ledger, body, now) {
    if (!eligible(channel,data,now)) fail('방송이 종료된 씨랩·크레용 회차를 선택해 주세요.');
    const {action,revision,requestId} = body || {};
    if (!['close','reopen'].includes(action) || typeof requestId !== 'string' || !/^[\w-]{8,80}$/.test(requestId)
        || !/^[0-9a-f]{64}$/.test(revision)) fail('정산 화면을 새로고침한 뒤 다시 시도해 주세요.');
    const signature = digest([channel.id,data.round.archiveId,data.round.date,action,revision]);
    const previous = ledger.find(r => isWaiver(r) && (r.batchId === requestId || r.undoId === requestId));
    if (previous) {
        if ((previous.batchId === requestId ? previous.signature : previous.undoSignature) !== signature)
            fail('이미 사용한 요청입니다. 새로고침해 주세요.');
        return {duplicate:true};
    }
    const next = plan(channel,data,current,ledger,now);
    if (!next || next.preview.revision !== revision || next.preview.action !== action)
        fail('정산 내역이 변경됐습니다. 새로고침 후 금액을 다시 확인해 주세요.');
    const at = new Date(now).toISOString();
    const result = ledger.map(r => ({...r}));
    for (const row of next.rows) {
        const {vendorId,vendorName,itemIds,amount,reportId} = row;
        const report = reportId && result.find(r => r.id === reportId && r.vendorId === vendorId);
        if (action === 'close') {
            if (reportId) {
                if (report?.status !== 'pending' || report.amount !== amount) fail('업체의 입금 신고를 다시 확인해 주세요.');
                // Keep the original request, amount, date and notification link.
                Object.assign(report,{status:'closed_by_waiver',waiverBatch:requestId});
            }
            result.push({id:'waiver-'+crypto.randomUUID(),kind:'round-waiver',status:'waived',vendorId,vendorName,
                itemIds,amount,reportId,batchId:requestId,signature,reviewedAt:at,source:'admin'});
        } else {
            const entry = result.find(r => isWaiver(r) && r.status === 'waived' && r.vendorId === vendorId
                && r.itemIds?.length && r.itemIds.every(id=>data.items.some(i=>i.id===id)));
            if (!entry) fail('면제 기록을 찾을 수 없어요. 새로고침해 주세요.');
            if (reportId) {
                if (report?.status !== 'closed_by_waiver' || report.waiverBatch !== entry.batchId)
                    fail('업체의 입금 신고 내역을 다시 확인해 주세요.');
                report.status='pending';
                delete report.waiverBatch;
            }
            Object.assign(entry,{status:'waiver_cancelled',cancelledAt:at,undoId:requestId,undoSignature:signature});
        }
    }
    return {duplicate:false,ledger:result};
}

module.exports={project,eligible,plan,apply};
