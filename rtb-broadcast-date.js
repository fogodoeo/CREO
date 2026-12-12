'use strict';
const { date: validDate } = require('./delivery-schedule-core');
const { currentItems } = require('./auction-rounds');

const fail = (message, status = 409) => Object.assign(new Error(message), { status });

function isRtb(channel) {
    return channel?.dataAdapter === 'platform' && !channel.nationalRound && /^rtb(?:-\d{8}|-preview)?$/.test(channel.id);
}

function summary(channel, version, vendors) {
    if (!isRtb(channel)) return undefined;
    return {
        date: channel.shippingDefaults?.deliverySchedule?.auctionDate || '',
        version,
        vendorCount: vendors.filter(vendor => vendor.active !== false && !vendor.deletedAt).length
    };
}

// Caller holds the channel mutation lock and has reloaded the catalog.
// Existing vendor memberships and entries follow the current round in place.
async function saveDate(repository, catalog, channelId, input, isSoldItem) {
    const channel = catalog.channels.find(c => c.id === channelId);
    if (!isRtb(channel)) throw fail('RTB 방송을 다시 선택해 주세요.', 404);
    if (!['draft', 'active'].includes(channel.status)) throw fail('이 회차의 방송일은 변경할 수 없어요.');
    const date = typeof input?.date === 'string' && validDate(input.date);
    if (!date) throw fail('방송일을 확인해 주세요.', 422);
    // The launch date in an RTB channel ID is part of its permanent links.
    // All round consumers read the configured auctionDate before that fallback.
    if (input.expectedVersion !== catalog.version) throw fail('채널 정보가 바뀌었어요. 새로고침 후 다시 확인해 주세요.');

    const schedule = channel.shippingDefaults?.deliverySchedule || {};
    const [broadcast, items] = await Promise.all([
        repository.getRecord(channelId, 'broadcast', 'state'),
        repository.listRecords(channelId, 'item')
    ]);
    const active = currentItems(items).filter(item => !item.attributes?.roundTargetChannelId);
    if (broadcast?.mode === 'live' || active.some(item => item.status === 'live' || isSoldItem(item))) {
        throw fail('진행 중이거나 낙찰된 개체가 있어 방송일을 변경할 수 없어요.');
    }
    if (active.some(item => [item.broadcastDate, item.attributes?.broadcastDate, item.attributes?.vendor_entry?.broadcastDate]
        .some(assigned => assigned && assigned !== date))) {
        throw fail('다른 방송일로 지정된 개체가 있어요. 현재 회차를 확인해 주세요.');
    }
    if ([schedule.pargeDispatchDate, schedule.dodosiDispatchDate].some(dispatch => dispatch && dispatch <= date)) {
        throw fail('방송일은 지정된 발송일보다 빨라야 해요.');
    }
    if (schedule.auctionDate === date) return { date, version: catalog.version };
    const updated = {
        ...channel, updatedAt: new Date().toISOString(),
        shippingDefaults: { ...channel.shippingDefaults, deliverySchedule: { ...schedule, auctionDate: date } }
    };
    const saved = await repository.saveCatalog(catalog.channels.map(c => c.id === channelId ? updated : c), catalog.version);
    return { date, version: saved.version };
}

module.exports = { isRtb, summary, saveDate };
