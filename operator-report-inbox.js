'use strict';

const {reference} = require('./organizer-report-link');
const {scopeWorkspace, itemDate, displayName} = require('./operation-rounds');
const PREFIX = 'creo_organizer_shipping_ledger::';

// Reference values are navigation handles only. The existing review API checks
// the actual round, vendor, ledger ID, amount and payment state before a write.
function findTarget(vendors, ref, vendorId) {
    if (!/^[\w-]{12}$/.test(ref || '') || !vendorId) return null;
    const found = vendors.filter(v => v.vendorId === vendorId)
        .flatMap(v => (v.history || []).filter(r => r.vendorId === vendorId && reference(r.id) === ref));
    return found.length === 1 ? {vendorId, reportId:found[0].id} : null;
}

function project(channel, ledger, items, archives, vendors) {
    const byId = new Map(items.map(i => [i.id, i]));
    const history = new Map(archives.filter(a => a.closedAt).map(a => [a.id, a]));
    const names = new Map(vendors.map(v => [v.id, v.name]));
    let current;
    try { current = scopeWorkspace(channel, {items}); } catch { current = null; }
    const activeIds = new Set(current?.items.map(i => i.id));
    const counts = new Map();
    for (const r of ledger) {
        const key = JSON.stringify([r.vendorId,reference(r.id)]);
        counts.set(key, (counts.get(key) || 0) + 1);
    }
    return ledger.filter(r => r.status === 'pending').map(r => {
        const ids = Array.isArray(r.itemIds) ? [...new Set(r.itemIds)] : [];
        const linked = ids.map(id => byId.get(id));
        const archiveId = linked[0]?.auctionArchiveId || '';
        const valid = ids.length ? linked.every(i => i && i.vendorId === r.vendorId
            && (archiveId ? history.has(archiveId) && i.auctionArchiveId === archiveId : activeIds.has(i.id)))
            : !history.size && !!current;
        const exact = !!(valid && names.has(r.vendorId) && r.id
            && counts.get(JSON.stringify([r.vendorId,reference(r.id)])) === 1);
        const dates = new Set(linked.filter(Boolean).map(itemDate).filter(Boolean));
        const date = !valid ? '' : archiveId ? dates.size === 1 ? [...dates][0] : '' : current.round.date;
        const amount = Number(r.amount);
        return {channelId:channel.id, channelName:displayName(channel,date,history.get(archiveId)?.title || channel.name),
            archiveId:valid ? archiveId : '', date, vendorId:r.vendorId || '',
            vendorName:String(r.vendorName || names.get(r.vendorId) || '업체 미확인'),
            amount:Number.isSafeInteger(amount) && amount > 0 ? amount : null,
            reportedAt:r.reportedAt || '', ref:exact ? reference(r.id) : '', scopeIssue:!exact};
    });
}

// Query ledgers in bounded batches. Only channels with a pending report need
// their items and archived round boundaries fetched. Never load buyer profiles.
async function inbox(repository, channels) {
    const visible = channels.filter(c => !c.id.startsWith('checkout-test-'));
    const reports = [], unavailable = [], pending = [];
    for (let start = 0; start < visible.length; start += 30) {
        const chunk = visible.slice(start,start + 30);
        const rows = await repository.getRowsByKeys(chunk.map(c => PREFIX + c.id));
        const values = new Map(rows.map(row => [row.key, row.value]));
        for (const channel of chunk) {
            if (!values.has(PREFIX + channel.id)) continue;
            try {
                const ledger = JSON.parse(values.get(PREFIX + channel.id));
                if (!Array.isArray(ledger)) throw Error();
                if (ledger.some(r => r.status === 'pending')) pending.push({channel,ledger});
            } catch { unavailable.push(channel.id); }
        }
    }
    for (let start = 0; start < pending.length; start += 3) {
        await Promise.all(pending.slice(start,start + 3).map(async ({channel,ledger}) => {
            try {
                const [items,archives,vendors] = await Promise.all(['item','archive','vendor']
                    .map(type => repository.listRecords(channel.id,type)));
                reports.push(...project(channel,ledger,items,archives,vendors));
            } catch { unavailable.push(channel.id); }
        }));
    }
    reports.sort((a,b) => String(b.reportedAt).localeCompare(String(a.reportedAt))
        || a.channelId.localeCompare(b.channelId) || a.vendorName.localeCompare(b.vendorName,'ko'));
    return {reports,unavailable:unavailable.sort()};
}

module.exports = {inbox,project,findTarget};
