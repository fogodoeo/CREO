(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.CreoCheckoutRules = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
    'use strict';

    const PAYMENT_METHODS = Object.freeze(['bank_transfer', 'card']);
    const PAYMENT_STATUSES = Object.freeze([
        'awaiting_information',
        'bank_transfer_pending',
        'bank_transfer_reported',
        'card_link_pending',
        'card_payment_pending',
        'card_payment_reported',
        'additional_payment',
        'paid',
        'on_site'
    ]);

    function clean(value) {
        return String(value ?? '').replace(/\s+/g, ' ').trim();
    }

    function vendorKey(item = {}) {
        return clean(item.vendorId || item.vendorName).slice(0, 80);
    }

    function itemOrder(left = {}, right = {}) {
        return (Number(left.lotNumber) || 0) - (Number(right.lotNumber) || 0)
            || String(left.createdAt || '').localeCompare(String(right.createdAt || ''))
            || String(left.id || '').localeCompare(String(right.id || ''));
    }

    function groupItemsByVendor(items = [], vendors = []) {
        const vendorMap = new Map(vendors.map((vendor) => [vendor.id, vendor]));
        const groups = new Map();
        items.slice().sort(itemOrder).forEach((item) => {
            const key = vendorKey(item);
            if (!key) return;
            if (!groups.has(key)) {
                groups.set(key, {
                    key,
                    vendor: vendorMap.get(item.vendorId) || vendors.find((vendor) => vendor.name === item.vendorName) || {
                        id: item.vendorId || '',
                        name: item.vendorName || '업체'
                    },
                    items: []
                });
            }
            groups.get(key).items.push(item);
        });
        return [...groups.values()];
    }

    function normalizeVendorPaymentMethods(vendor = {}) {
        const stored = Array.isArray(vendor.paymentMethods) ? vendor.paymentMethods : [];
        const allowed = [...new Set(stored.filter((method) => PAYMENT_METHODS.includes(method)))];
        if (Array.isArray(vendor.paymentMethods)) return allowed;
        const fallback = [];
        if (clean(vendor.bankName) && clean(vendor.bankAccount) && clean(vendor.bankHolder)) fallback.push('bank_transfer');
        if (vendor.cardPaymentEnabled !== false) fallback.push('card');
        return fallback.length ? fallback : ['card'];
    }

    function selectedRate(pargeRates = [], region = '', shop = '') {
        return pargeRates.find((group) => group.region === region)?.shops?.find((entry) => entry.name === shop) || null;
    }

    function broadcastDate(item = {}) { return item.broadcastDate || item.attributes?.broadcastDate || item.attributes?.vendor_entry?.broadcastDate || ''; }

    function isLaunchDelivery(id, policy) {
        return id === 'rtb-20261215' && policy?.broadcastDate === '2026-12-15' && policy.fullCarrier === 'dodosi';
    }

    function fullShippingSupport(items, policy, carrier) {
        return Boolean(policy?.enabled && policy.broadcastDate && policy.fullCarrier === 'dodosi'
            && carrier === policy.fullCarrier && items.length && items.every(item => broadcastDate(item) === policy.broadcastDate));
    }

    function sponsoredDelivery(data, carrier) {
        return isLaunchDelivery(data?.channel?.id, data?.shippingSupport)
            && fullShippingSupport(data?.items || [], data?.shippingSupport, carrier)
            && !(data.selection?.destinationId === carrier && data.shippingQuotes?.some(row => Number(row.cost) > 0));
    }

    function allocateShipping(items = [], selection = null, channel = {}, pargeRates = [], saved = []) {
        const ordered = items.slice().sort(itemOrder);
        const allocations = new Map(ordered.map((item) => [item.id, 0]));
        if (!selection || !['parge', 'dodosi'].includes(selection.destinationType) || !ordered.length) return { total: 0, allocations };
        const rate = selectedRate(pargeRates, selection.pargeRegion, selection.pargeShop);
        if (!rate) return { total: 0, allocations };
        const isJeju = String(selection.pargeRegion || '').includes('제주');
        const additionalFee = selection.destinationType === 'dodosi'
            ? Number(channel?.shippingDefaults?.dodosiAdditionalFee ?? 7000)
            : isJeju
            ? Number(channel?.shippingDefaults?.pargeJejuAdditionalFee ?? 4000)
            : Number(channel?.shippingDefaults?.pargeAdditionalFee ?? 7000);
        allocations.set(ordered[0].id, Math.max(0, Number(rate.baseCost) || 0));
        ordered.slice(1).forEach((item) => allocations.set(item.id, Math.max(0, additionalFee)));
        const combined = channel.combinedShipping;
        if (selection.destinationType === 'parge' && combined?.eligible && combined.pargeRegion === selection.pargeRegion && combined.pargeShop === selection.pargeShop) {
            // Monday already carries the base fee; Wednesday lots use the additional-animal fee.
            ordered.forEach(item => {
                const quoted = newestShipment(saved.filter(s => s.itemId === item.id && s.buyerSubmittedAt));
                allocations.set(item.id, quoted ? Math.max(0, Number(quoted.cost)||0) : Math.max(0, additionalFee));
            });
        }
        const policy = channel.shippingSupport;
        const prior = new Map();
        for (const row of saved) {
            const old = prior.get(row.itemId);
            if (allocations.has(row.itemId) && row.buyerSubmittedAt && (!old || String(row.updatedAt || '') > String(old.updatedAt || ''))) prior.set(row.itemId, row);
        }
        const eligible = policy?.enabled && policy.broadcastDate
            && (!policy.fullCarrier || (isLaunchDelivery(channel.id, policy) && policy.fullCarrier === selection.destinationType))
            && ordered.some(item => broadcastDate(item) === policy.broadcastDate);
        if (!eligible && ![...prior.values()].some(row => row.shippingSupportDate)) return {total:[...allocations.values()].reduce((sum,amount)=>sum+amount,0),allocations};
        const grossAllocations = new Map(), supportAllocations = new Map(), supportDates = new Map();
        const quotedDates = new Set(ordered.filter(item => prior.has(item.id)).map(broadcastDate));
        const seenDates = new Set();
        // Full carrier sponsorship also covers every additional lot. Leave gross carrier costs intact.
        let remaining = eligible ? (policy.fullCarrier === 'dodosi' ? Infinity : Math.max(0, Math.round(Number(policy.maxAmount) || 0))) : 0;
        for (const item of ordered) {
            const row = prior.get(item.id);
            if (!row) continue;
            const net = Math.max(0, Math.round(Number(row.cost) || 0));
            const support = row.shippingSupportDate ? Math.max(0, Math.round(Number(row.shippingSupportAmount) || 0)) : 0;
            allocations.set(item.id, net); grossAllocations.set(item.id, net + support);
            supportAllocations.set(item.id, support); supportDates.set(item.id, row.shippingSupportDate || '');
            if (row.shippingSupportDate === policy?.broadcastDate) remaining = Math.max(0, remaining - support);
        }
        for (const item of ordered) {
            if (prior.has(item.id)) continue;
            const day = broadcastDate(item);
            // Saved quotes retain their base fee when lots are reordered. A later broadcast is a new shipment.
            const gross = Math.max(0, Number(quotedDates.has(day) || seenDates.has(day) ? additionalFee : rate.baseCost) || 0);
            seenDates.add(day);
            const matches = eligible && day === policy.broadcastDate;
            const support = matches ? Math.min(gross, remaining) : 0;
            remaining -= support;
            grossAllocations.set(item.id, gross); supportAllocations.set(item.id, support);
            supportDates.set(item.id, matches ? policy.broadcastDate : ''); allocations.set(item.id, gross - support);
        }
        return {total:[...allocations.values()].reduce((a,b)=>a+b,0),allocations,grossTotal:[...grossAllocations.values()].reduce((a,b)=>a+b,0),supportTotal:[...supportAllocations.values()].reduce((a,b)=>a+b,0),grossAllocations,supportAllocations,supportDates};
    }

    function newestShipment(shipments = []) {
        return shipments.slice().sort((left, right) => String(right.buyerSubmittedAt || right.updatedAt || '')
            .localeCompare(String(left.buyerSubmittedAt || left.updatedAt || '')))[0] || null;
    }

    function confirmedAmount(shipments = []) {
        return shipments.reduce((maximum, shipment) => Math.max(maximum, Number(shipment.paymentConfirmedAmount) || 0), 0);
    }

    function derivePaymentState({ shipments = [], itemCount = 0, totalAmount = 0 } = {}) {
        const confirmed = confirmedAmount(shipments);
        const due = Math.max(0, Number(totalAmount) - confirmed);
        // A completed item can share the last selection timestamp with a new win.
        // Its old card guide must not replace the outstanding items' current guide.
        const latest = newestShipment(due > 0 ? shipments.filter(shipment => shipment.paymentStatus !== 'paid') : shipments) || newestShipment(shipments);
        const missingShipment = Number(itemCount) > shipments.length;
        if (Number(totalAmount) > 0 && confirmed >= Number(totalAmount) && !missingShipment) {
            return { status: 'paid', confirmedAmount: confirmed, additionalDue: 0, latest };
        }
        const reported = newestShipment(shipments.filter(shipment => ['bank_transfer_reported', 'card_payment_reported'].includes(shipment.paymentStatus)));
        if (reported) {
            const requested = Math.max(...shipments.filter(shipment => ['bank_transfer_reported', 'card_payment_reported'].includes(shipment.paymentStatus)).map(shipment => Number(shipment.paymentRequestedAmount) || 0));
            return { status: reported.paymentStatus, confirmedAmount: confirmed, additionalDue: due, confirmationDue: Math.max(0, requested - confirmed), latest: reported };
        }
        if (confirmed > 0 && due > 0) {
            return { status: 'additional_payment', confirmedAmount: confirmed, additionalDue: due, latest };
        }
        if (!latest?.buyerSubmittedAt || !latest?.paymentMethod) {
            return { status: 'awaiting_information', confirmedAmount: confirmed, additionalDue: due, latest };
        }
        const storedStatus = PAYMENT_STATUSES.includes(latest.paymentStatus) ? latest.paymentStatus : '';
        if (latest.paymentMethod === 'card') {
            if (storedStatus === 'card_payment_reported') return { status: storedStatus, confirmedAmount: confirmed, additionalDue: due, latest };
            if (latest.cardPaymentUrl || (latest.cardNoticeMethod === 'external' && latest.cardLinkPreparedAt)) return { status: 'card_payment_pending', confirmedAmount: confirmed, additionalDue: due, latest };
            return { status: 'card_link_pending', confirmedAmount: confirmed, additionalDue: due, latest };
        }
        if (storedStatus === 'bank_transfer_reported') return { status: storedStatus, confirmedAmount: confirmed, additionalDue: due, latest };
        return { status: 'bank_transfer_pending', confirmedAmount: confirmed, additionalDue: due, latest };
    }

    function validateCardPaymentUrl(value) {
        const raw = String(value ?? '').trim();
        if (!raw || raw.length > 1000) return '';
        try {
            const url = new URL(raw);
            if (url.protocol !== 'https:' || url.username || url.password) return '';
            if (!url.hostname || ['localhost', '127.0.0.1', '::1'].includes(url.hostname.toLowerCase())) return '';
            return url.toString();
        } catch {
            return '';
        }
    }

    return Object.freeze({
        PAYMENT_METHODS,
        PAYMENT_STATUSES,
        allocateShipping,
        isLaunchDelivery,
        fullShippingSupport,
        sponsoredDelivery,
        broadcastDate,
        confirmedAmount,
        derivePaymentState,
        groupItemsByVendor,
        itemOrder,
        newestShipment,
        normalizeVendorPaymentMethods,
        selectedRate,
        validateCardPaymentUrl,
        vendorKey
    });
});
