'use strict';

// This module only sees authenticated rooms. Persist a receipt for the transaction,
// never the message, attachment, a recipient number or an access token in the queue.
const { channelKey } = require('./platform-core');
const { normalizePhone } = require('./band-membership');
const { checkoutItem } = require('./checkout-item-data');
const { itemOrder } = require('./checkout-core');
const { operationalId } = require('./legacy-sale');
const { templates, talkKeys } = require('./approved-alimtalk');
const { notificationId, normalizeNotification, renderTemplate, safeVariables } = require('./checkout-notifications');

const WAIT = 30 * 60_000;
const FIRST = 'vendor_inquiry_created';
const BUTTON_PREFIX = 'creo_inquiry_button_v1::';
const iso = millis => new Date(millis).toISOString();
const recipient = (room, role) => role === 'buyer' ? room.phone : normalizePhone(room.vendor.phone);
const clean = value => String(value || '').replace(/[#{}\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();

function createTalkNotices({ repository, now, seal, unpack, digest, active, eligible, delivery, openMs }) {
    // A per-notification, role-bound opaque button fits the approved /w/ and /d/
    // paths. Existing checkout codes stay out of Aligo and the notification log.
    const alias = id => 'tc_' + Buffer.from(digest(['talk-button', id]), 'hex').toString('base64url').slice(0, 20);
    const buttonKey = id => BUTTON_PREFIX + alias(id);
    const proof = (room, role, no, key) => digest([
        'talk-notice', room.id, room.channelId, room.round, role, no, key, recipient(room, role),
        room.items.map(i => [i.id, operationalId(i) || i.soldAt || i.completedAt || 'legacy']).sort()
    ]);

    function plan(room, data, rows) {
        if (!delivery || !repository.compareAndSwapRows || room.channelId.startsWith('checkout-test-')) return;
        const m = data.messages.at(-1);
        const role = m.by === 'buyer' ? 'vendor' : 'buyer';
        const phone = recipient(room, role);
        if (!phone) return;
        const batches = data.batches ||= {};
        const batch = batches[role];
        // No old message is backfilled. A continuous unread run gets a single
        // timer, even when the sender keeps typing or the worker has restarted.
        if (batch && batch.last > (data.seen[role] || 0)) {
            batch.last = m.no;
            return;
        }
        batches[role] = { first: m.no, last: m.no };
        const close = room.start + openMs;
        function schedule(templateKey, at, expires) {
            if (at >= expires) return;
            const eventKey = 'talk:' + room.id + ':' + m.no;
            const id = notificationId(room.channelId, eventKey, templateKey, role);
            const row = {
                ...normalizeNotification({
                    id, eventKey, templateKey, recipientRole: role, itemIds: room.ids,
                    transport: 'alimtalk', allowSmsFallback: false, failureSmsFallback: true,
                    nextAttemptAt: iso(at), expiresAt: iso(expires)
                }),
                channelId: room.channelId, createdAt: iso(m.at), updatedAt: iso(m.at),
                recipientPhoneLast4: phone.slice(-4),
                talk: { roomId: room.id, vendorId: room.vendor.id, round: room.round, first: m.no,
                    proof: proof(room, role, m.no, templateKey) }
            };
            rows.push({ key: channelKey(room.channelId, 'notification', id), value: JSON.stringify(row) });
            (data.noticeIds ||= []).push(id);
            return id;
        }
        const immediate = m.no === 1 && m.by === 'buyer' ? schedule(FIRST, m.at, Math.min(close, m.at + WAIT)) : null;
        schedule(role + '_inquiry_unread', m.at + WAIT, close);
        return immediate;
    }

    // Update the admin queue with the receipt, even if the reminder is not due
    // yet. A worker that has already claimed the row must finish its own write.
    async function readReceipt(room, data, role) {
        const batch = data.batches?.[role];
        if (!batch || !repository.compareAndSwapRows) return [];
        const seen = data.seen[role] || 0;
        const templates = [];
        if (role === 'vendor' && batch.first === 1 && seen >= 1) templates.push(FIRST);
        if (seen >= batch.last) templates.push(role + '_inquiry_unread');
        if (!templates.length) return [];
        const eventKey = 'talk:' + room.id + ':' + batch.first;
        const keys = templates.map(key => notificationId(room.channelId, eventKey, key, role))
            .filter(id => data.noticeIds?.includes(id)).map(id => channelKey(room.channelId, 'notification', id));
        if (!keys.length) return [];
        const changes = [];
        for (const guard of await repository.getRowsByKeys(keys)) {
            let item;
            try { item = JSON.parse(guard.value); } catch { continue; }
            if (item?.talk?.roomId !== room.id || !['queued','configuration_pending','failed'].includes(item.status)) continue;
            changes.push({guard, row:{key:guard.key, value:JSON.stringify({...item, status:'skipped',
                updatedAt:iso(now()), nextAttemptAt:'', lastError:''})}});
        }
        return changes;
    }

    async function current(record) {
        const { channelId, recipientRole: role, templateKey: key, talk: ref, itemIds } = record;
        if (!ref || !talkKeys.includes(key) || !key.startsWith(role + '_') || !itemIds?.length ||
            !channelId || channelId.startsWith('checkout-test-')) return null;
        const source = await delivery.context(channelId, ref, itemIds);
        if (!source || source.channel.id !== channelId || source.round.key !== ref.round) return null;
        const room = eligible(source, 'vendor').find(r => r.id === ref.roomId);
        if (!room || !active(room) || room.ids.length !== itemIds.length ||
            proof(room, role, ref.first, key) !== ref.proof) return null;
        return { room, guards: source.guards };
    }

    async function resolve(channelId, record) {
        if (!delivery || record.channelId !== channelId) return null;
        const match = await current(record);
        if (!match) return null;
        const { room, guards } = match;
        const { recipientRole: role, templateKey: key, talk: ref } = record;
        const row = await repository.getRow(room.key);
        const data = unpack(row);
        if (!data || data.batches?.[role]?.first !== ref.first || !data.noticeIds?.includes(record.id)) return null;
        guards.push({ key: room.key, value: row.value });
        const seen = data.seen?.[role] || 0;
        const incoming = data.messages.find(m => m.by !== role && m.no >= ref.first && m.no > seen);
        if (!incoming || (key === FIRST && incoming.no !== 1)) return null;
        // Reading part of a batch must not trigger a 30-minute warning for a
        // newer bubble that is only seconds old.
        if (key !== FIRST && incoming.at + WAIT > now()) return { dueAt: incoming.at + WAIT, guards };
        const code = await delivery.credential(room, role, true, guards);
        if (!code || !active(room)) return null;
        const items = [...room.items].sort(itemOrder);
        const lot = clean(checkoutItem(items[0]).displayNumber) || '낙찰 개체';
        const date = iso(room.start + 9 * 3_600_000).slice(0, 10).split('-');
        const variables = safeVariables({
            업체명: clean(room.vendor.name).slice(0, 80) || '판매업체',
            방송일: Number(date[1]) + '월 ' + Number(date[2]) + '일',
            개체번호: lot + (items.length > 1 ? ' 외 ' + (items.length - 1) + '마리' : ''),
            [role === 'buyer' ? '접속코드' : '업체접속코드']: alias(record.id)
        });
        return {
            delivery: { recipientPhone: recipient(room, role), variables,
                fallbackText: renderTemplate(templates[key].failureText, variables) },
            guards,
            button: seal(buttonKey(record.id), {
                id: record.id, channelId, recipientRole: role, templateKey: key, itemIds: record.itemIds,
                talk: ref, credentialTag: digest(['credential', code]), expires: room.start + openMs
            })
        };
    }

    async function destination(role, token) {
        if (!delivery || !/^tc_[a-zA-Z0-9_-]{20}$/.test(token)) return '';
        const record = unpack(await repository.getRow(BUTTON_PREFIX + token));
        if (!record || record.recipientRole !== role || record.expires <= now() || alias(record.id) !== token) return '';
        const match = await current(record);
        if (!match || !await repository.getRow(match.room.key)) return '';
        const code = await delivery.credential(match.room, role, false);
        if (!code || digest(['credential', code]) !== record.credentialTag) return '';
        const query = new URLSearchParams({ code, round: match.room.round, thread: match.room.id });
        if (role === 'vendor') query.set('event', record.channelId);
        return (role === 'vendor' ? '/vendor-checkout.html?' : '/buyer-shipping.html?') + query + '#chat';
    }

    async function purge(data) {
        for (const id of data.noticeIds || []) await repository.deleteRow(buttonKey(id));
    }
    return { plan, readReceipt, resolve, destination, purge };
}
module.exports = { createTalkNotices };
