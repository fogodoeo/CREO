'use strict';

const {normalizePhone} = require('./band-membership');
const {latestShipments, buildReport} = require('./settlement-report');
const {hasDestination} = require('./shipping-settlement');
const {fromItems} = require('./public/round-phase');
const {differentSale} = require('./public/auction-contract');
const text = value => String(value ?? '').trim();
const pair = (vendorId, phone) => JSON.stringify([vendorId, phone]);

// The operator can search names and call a business or a winner. Keep the
// checkout address, bank, receipts, ink, notification and token data off /main.
function project({channel, data, settlement, winnerPhone = i => i.winnerPhone,
    winnerName = i => i.winnerName || i.winnerAlias, now = Date.now()}) {
    const itemMap = new Map(data.items.map(item => [item.id, item]));
    const latest = latestShipments(itemMap, data.shipments);
    const vendors = new Map(data.vendors.map(v => [v.id, v]));
    const unknown = new Set(), mismatch = new Set();
    const items = [];
    for (const item of itemMap.values()) {
        if (!['waiting','live','sold','passed'].includes(item.status)) continue;
        if (!vendors.has(item.vendorId)) {
            unknown.add(item.vendorId);
            vendors.set(item.vendorId, {id:item.vendorId, name:item.vendorName || '업체 미연결'});
        }
        if (item.status !== 'sold') { items.push(item); continue; }
        const phone = normalizePhone(winnerPhone(item));
        const shipment = latest.get(item.id);
        if (differentSale(item,shipment) || (shipment?.recipientPhone && (!phone || normalizePhone(shipment.recipientPhone) !== phone))) {
            // Never associate a previous customer's checkout with a new buyer.
            latest.delete(item.id);
            mismatch.add(item.id);
        }
        items.push({...item, winnerPhone:phone, _buyerName:winnerName(item)});
    }
    const projected = [...vendors.values()];
    const report = buildReport({channel, items, shipments:[...latest.values()],
        vendors:projected, organizer:settlement, round:data.round});
    const buyers = new Map(report.buyers.filter(b => b.phone).map(b => [pair(b.vendorId,b.phone),b]));
    const amounts = new Map(settlement.vendors.map(v => [v.vendorId, v]));
    const used = new Set(items.map(i => i.vendorId));
    const history = Boolean(data.round.archiveId);
    const contacts = projected.filter(v => used.has(v.id) || (!history && v.active !== false)
        || amounts.get(v.id)?.pendingReport || amounts.get(v.id)?.remainingAmount > 0).map(v => {
        const account = amounts.get(v.id);
        return {
            id:text(v.id), name:text(v.name) || '업체 미연결', manager:text(v.manager),
            phone:normalizePhone(v.phone), unlinked:unknown.has(v.id),
            balance:account?.remainingAmount ?? null,
            review:!!(account?.unassignedReceiptCount || account?.overpaidAmount),
            reported:!!account?.pendingReport
        };
    });
    const rows = [];
    let inactiveCount = 0;
    for (const item of report.items) {
        const basic = {id:item.id, code:item.code, vendorId:item.vendorId, status:item.status};
        if (item.status !== 'sold') { rows.push(basic); continue; }
        if (item.inactive) { inactiveCount++; continue; }
        const buyer = buyers.get(pair(item.vendorId,item.phone));
        const shipment = latest.get(item.id);
        const problem = mismatch.has(item.id) || unknown.has(item.vendorId);
        const changed = shipment?.cardLinkCancellationRequired || shipment?.shippingChangedAfterReport;
        rows.push({...basic, amount:item.netSoldAmount, name:item.buyerName, phone:item.phone,
            method:hasDestination(shipment) ? item.method : '', shipping:item.shippingAmount,
            payment:problem ? 'check_identity' : changed ? 'changed' : buyer?.status || 'phone_required'});
    }
    return {phase:history ? 'finished' : fromItems(items, data.round.date, channel.status, now),
        date:data.round.date || '', vendors:contacts, rows, inactiveCount};
}

// This projection is exclusively for the guarded admin preview. It lets a
// single result open without downloading the company directory or all lots.
function focus(context, itemId, vendorId, archiveId, buyerName) {
    const fail = () => {throw Object.assign(Error('선택한 회차나 업체의 낙찰 내역이 바뀌었어요. 운영 홈에서 다시 선택해 주세요.'),{status:409});};
    const anchor = context.bundleItems.find(i => i.id === itemId);
    const vendor = context.vendors.find(v => v.id === vendorId);
    if (!vendor || !anchor || anchor.vendorId !== vendorId || (context.round.archiveId || '') !== archiveId
        || (anchor.auctionArchiveId || '') !== archiveId || anchor.attributes?.roundTargetChannelId) fail();
    const lots = context.bundleItems.filter(i => i.vendorId === vendorId);
    const latest = latestShipments(new Map(lots.map(i=>[i.id,i])),context.shipments);
    const rows = [];
    for (const lot of lots) {
        if ((lot.auctionArchiveId || '') !== archiveId || lot.status !== 'sold') fail();
        const s = latest.get(lot.id);
        if (differentSale(lot,s)) fail();
        if (s?.recipientPhone && normalizePhone(s.recipientPhone) !== context.anchorPhone) fail();
        if (['cancelled','refunded'].includes(s?.paymentStatus)) continue;
        const item = {id:lot.id, code:lot.attributes?.displayNumber || lot.name, name:lot.name, soldPrice:lot.soldPrice};
        const shipment = s ? {paymentStatus:s.paymentStatus,method:s.method,carrier:s.carrier,address:s.address,cost:s.cost} : null;
        rows.push({item,shipment});
    }
    const i = rows.findIndex(r=>r.item.id===itemId);
    if (i < 0) fail();
    if (i > 0) rows.unshift(rows.splice(i,1)[0]);
    return {channelId:context.channel.id,archiveId,vendorId,vendorName:vendor.name,
        date:anchor.attributes?.broadcastDate || context.channel.nationalRound?.date || context.channel.shippingDefaults?.deliverySchedule?.auctionDate || '',
        name:buyerName(anchor),phone:context.anchorPhone,rows};
}

module.exports = {project,focus};
