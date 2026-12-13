'use strict';
function latestItemShipments(items, shipments) {
    const sold = new Map(items.filter(i => i.status === 'sold').map(i => [i.id, i]));
    const latest = new Map();
    for (const s of shipments) {
        const item = sold.get(s.itemId);
        if (!item || s.vendorId !== item.vendorId) continue;
        const prev = latest.get(s.itemId);
        if (!prev || String(s.updatedAt || '') > String(prev.updatedAt || '')) latest.set(s.itemId, s);
    }
    return latest;
}
function shippingRows(items, shipments) {
    return [...latestItemShipments(items,shipments).values()].filter(s => s.method === 'delivery' && !['cancelled','refunded'].includes(s.paymentStatus));
}
// Panel/event shipping stays in carrier and buyer records, but is not a
// remittance owed by the vendor in channels with organizer settlement fees.
function organizerItems(items, channel) {
    return channel?.vendorSettlement?.enabled
        ? items.filter(item => !require('./auction-settlement').isEvent(item)) : items;
}
function organizerShippingRows(items, shipments, channel) {
    return shippingRows(organizerItems(items, channel), shipments);
}
function summarizeShipping(items, shipments, vendors, channel) {
    const eligible = organizerShippingRows(items, shipments, channel);
    return vendors.map(v => {
        const rows = eligible.filter(s => s.vendorId === v.id);
        const cost = s => Math.max(0, Math.round(Number(s.cost) || 0));
        return {vendorId:v.id, vendorName:v.name,
            totalAmount:rows.reduce((n,s) => n + cost(s), 0),
            collectedAmount:rows.filter(s => s.paymentStatus === 'paid').reduce((n,s) => n + cost(s), 0),
            pendingAmount:rows.filter(s => s.paymentStatus !== 'paid').reduce((n,s) => n + cost(s), 0),
            ...(rows.some(s=>s.shippingSupportDate)?{shippingSupportAmount:rows.reduce((n,s)=>n+Math.max(0,Number(s.shippingSupportAmount)||0),0)}:{}),
            itemCount:rows.length};
    });
}
function summarizeCarriers(items, shipments, vendors) {
    const vendorIds = new Set(vendors.map(v=>v.id));
    const groups = new Map();
    for (const s of shippingRows(items, shipments)) {
        if (!vendorIds.has(s.vendorId)) continue;
        const carrier = String(s.carrier || '').trim() || '배송업체 미지정';
        if (!groups.has(carrier)) groups.set(carrier,{carrier,totalAmount:0,itemCount:0,vendorAmounts:Object.create(null)});
        const row = groups.get(carrier),amount=Math.max(0,Math.round(Number(s.cost)||0))+Math.max(0,Math.round(Number(s.shippingSupportAmount)||0));
        row.totalAmount+=amount;row.itemCount++;
        row.vendorAmounts[s.vendorId]=(row.vendorAmounts[s.vendorId]||0)+amount;
    }
    return [...groups.values()].sort((a,b)=>a.carrier.localeCompare(b.carrier,'ko'));
}
function hasDestination(s) {
    // A pickup can have a zero fee or no payment time. A method alone is not a destination.
    if(s?.method==='pickup')return Boolean(String(s.address||s.destinationId||'').trim());
    if(s?.method==='delivery')return Boolean(String(s.address||'').trim()||(String(s.pargeRegion||'').trim()&&String(s.pargeShop||'').trim()));
    return false;
}
function summarizeMissingDestinations(items, shipments, vendors, channel) {
    items = organizerItems(items, channel);
    const latest = latestItemShipments(items,shipments);
    return vendors.map(v=>({vendorId:v.id,missingDestinationItems:items.filter(item=>{
        if(item.status!=='sold'||item.vendorId!==v.id)return false;
        const s=latest.get(item.id);
        if(s&&['cancelled','refunded'].includes(s.paymentStatus))return false;
        return !hasDestination(s);
    }).sort((a,b)=>(Number(a.lotNumber)||0)-(Number(b.lotNumber)||0)||String(a.id).localeCompare(String(b.id))).map(item=>({id:item.id,name:item.name||'',lotNumber:Number(item.lotNumber)||0}))}));
}
function shippingFeeDetails(items, shipments, vendors, channel) {
    const itemMap=new Map(items.map(i=>[i.id,i])),rows=organizerShippingRows(items,shipments,channel);
    return vendors.map(v=>({vendorId:v.id,shippingFeeItems:rows.filter(s=>s.vendorId===v.id).map(s=>{
        const item=itemMap.get(s.itemId);
        return {id:item.id,name:item.name||'',lotNumber:Number(item.lotNumber)||0,
            carrier:String(s.carrier||'').trim()||'배송업체 미지정',
            destination:String(s.address||'').trim()||[s.pargeRegion,s.pargeShop].filter(Boolean).join(' · ')||'배송지 미입력',
            amount:Math.max(0,Math.round(Number(s.cost)||0)),...(s.shippingSupportDate?{supportAmount:Math.max(0,Math.round(Number(s.shippingSupportAmount)||0))}:{})};
    }).sort((a,b)=>a.lotNumber-b.lotNumber||String(a.id).localeCompare(String(b.id)))}));
}
// Organizer-only projection: never expose bearer links, phone numbers, bids,
// bank accounts, or the raw shipment record through this view.
function organizerAuctionItems(items, shipments, vendors, buyerName=()=> '낙찰자') {
    const vendorMap=new Map(vendors.map(v=>[v.id,v]));
    const phone=value=>String(value||'').replace(/\D/g,'').replace(/^82(?=10)/,'0');
    const itemMap=new Map(items.map(item=>[item.id,item]));
    const latest=latestItemShipments(items,shipments.filter(s=>{
        const winner=phone(itemMap.get(s.itemId)?.winnerPhone),recipient=phone(s.recipientPhone);
        return !winner||!recipient||winner===recipient;
    }));
    return items.filter(item=>item.status==='sold').map(item=>{
        const shipment=latest.get(item.id),payment=shipment?.paymentStatus||'pending';
        const inactive=['cancelled','refunded'].includes(payment);
        return {id:item.id,code:String(item.attributes?.displayNumber||item.name||'').trim(),
            order:Number(item.lotNumber)||0,vendorId:item.vendorId||'',
            vendorName:vendorMap.get(item.vendorId)?.name||item.vendorName||'업체 미지정',
            buyerName:buyerName(item),amount:Math.max(0,Math.round(Number(item.soldPrice)||0)),
            paymentStatus:inactive?payment:payment==='paid'?'paid':'pending',
            method:shipment?.method==='pickup'?'pickup':shipment?.method==='delivery'?'delivery':'',
            destination:String(shipment?.address||'').trim()||[shipment?.pargeRegion,shipment?.pargeShop].filter(Boolean).join(' · '),
            shippingNote:String(shipment?.note||'').trim(),
            shippingFee:shipment?.method==='delivery'?Math.max(0,Math.round(Number(shipment.cost)||0)):0};
    }).sort((a,b)=>a.order-b.order||a.code.localeCompare(b.code,'ko',{numeric:true})||String(a.id).localeCompare(String(b.id)));
}
module.exports = {summarizeShipping,summarizeCarriers,summarizeMissingDestinations,shippingFeeDetails,organizerAuctionItems,hasDestination};
