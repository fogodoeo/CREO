'use strict';

const crypto = require('node:crypto');
const approvedAlimtalk = require('./approved-alimtalk');
const { channelKey } = require('./platform-core');

const NOTIFICATION_STATUSES = new Set([
    'queued',
    'configuration_pending',
    'sending',
    'delivery_unknown',
    'skipped',
    'sent',
    'failed',
    'expired'
]);

const TEMPLATE_KEYS = Object.freeze([
    ...approvedAlimtalk.talkKeys,
    'buyer_parge_schedule_changed',
    'buyer_parge_booking_confirmed',
    'broadcast_booking_updated',
    'vendor_join_requested',
    'vendor_profile_reminder',
    'vendor_permit_reminder',
    'buyer_win_initial',
    'buyer_win_additional',
    'vendor_win',
    'vendor_shipping_registered',
    'operator_checkout_change',
    'operator_carrier_request',
    'organizer_shipping_reported',
    'vendor_settlement_reported',
    'vendor_payment_reported',
    'vendor_payment_method_registered',
    'vendor_card_requested',
    'buyer_card_link_ready',
    'buyer_checkout_change_reviewed',
    'buyer_payment_confirmed',
    'operator_vendor_reminder',
    'operator_buyer_reminder',
    'shipping_data_refresh_failed'
]);

const NOTIFICATION_TRANSPORTS = Object.freeze(['alimtalk', 'sms']);
const ACTION_SMS_TEMPLATE_KEYS = new Set(['vendor_profile_reminder','vendor_permit_reminder','shipping_data_refresh_failed', 'vendor_settlement_reported', 'operator_carrier_request','operator_vendor_reminder','operator_buyer_reminder']);

function notificationTransport(templateKey) {
    return ACTION_SMS_TEMPLATE_KEYS.has(templateKey) ? 'sms' : 'alimtalk';
}

// Conservative UTF-8 budget also fits the Korean SMS byte limit. Never shorten the URL.
function shortSms(label, url, item = '') {
    const link = String(url || '').trim();
    if (!/^https?:\/\/[^\s]+$/.test(link)) return '';
    const name = text(item, 100);
    const candidates = [
        `[옹동2] ${name ? `${name} ` : ''}${label}\n${link}`,
        `[옹동2] ${label}\n${link}`
    ];
    const result = candidates.find((value) => Buffer.byteLength(value, 'utf8') <= 90);
    // Empty text fails closed in the provider without interrupting checkout state changes.
    return result || '';
}

function text(value, limit = 1000) {
    return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function messageText(value, limit = 2000) {
    return String(value ?? '')
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
        .split('\n')
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, limit);
}

function phone(value) {
    const digits = String(value ?? '').replace(/[^0-9]/g, '');
    return /^01[016789][0-9]{7,8}$/.test(digits) ? digits : '';
}

function safeVariables(value = {}) {
    const result = {};
    for (const [rawKey, rawValue] of Object.entries(value && typeof value === 'object' ? value : {}).slice(0, 40)) {
        const key = text(rawKey, 40);
        if (!key) continue;
        result[key.startsWith('#{') ? key : `#{${key}}`] = text(rawValue, 1000);
    }
    return result;
}

function parseTemplateIds(value) {
    if (!value) return {};
    if (typeof value === 'object' && !Array.isArray(value)) return { ...value };
    try {
        const parsed = JSON.parse(String(value));
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
}

function templateVariables(value = {}) {
    const result = safeVariables(value);
    return Object.fromEntries(Object.entries(result).map(([key, entry]) => [key.slice(2, -1), entry]));
}

function renderTemplate(content, variables = {}) {
    const safe = safeVariables(variables);
    let rendered = String(content || '');
    for (const [key, value] of Object.entries(safe)) rendered = rendered.split(key).join(value);
    return rendered;
}

function firstConfigured(...values) {
    return values.map((value) => String(value || '').trim()).find(Boolean) || '';
}

function notificationId(channelId, eventKey, templateKey, recipientRole) {
    const digest = crypto.createHash('sha256')
        .update([channelId, eventKey, templateKey, recipientRole].map(String).join('\n'))
        .digest('base64url')
        .slice(0, 30);
    return `ntf_${digest}`;
}

function normalizeNotification(input = {}, current = {}) {
    const status = NOTIFICATION_STATUSES.has(input.status) ? input.status : (NOTIFICATION_STATUSES.has(current.status) ? current.status : 'queued');
    return {
        ...current,
        id: text(input.id || current.id, 64),
        eventKey: text(input.eventKey || current.eventKey, 120),
        itemIds: [...new Set((input.itemIds||current.itemIds||[]).filter(id=>typeof id==='string'&&id.length<=64))],
        templateKey: TEMPLATE_KEYS.includes(input.templateKey) ? input.templateKey : current.templateKey,
        transport: NOTIFICATION_TRANSPORTS.includes(input.transport)
            ? input.transport
            : (NOTIFICATION_TRANSPORTS.includes(current.transport) ? current.transport : notificationTransport(input.templateKey || current.templateKey)),
        allowSmsFallback: input.allowSmsFallback ?? current.allowSmsFallback ?? true,
        failureSmsFallback: input.failureSmsFallback ?? current.failureSmsFallback ?? false,
        recipientRole: ['buyer', 'vendor', 'operator'].includes(input.recipientRole) ? input.recipientRole : current.recipientRole,
        recipientPhone: phone(input.recipientPhone || current.recipientPhone),
        variables: safeVariables(input.variables || current.variables),
        fallbackText: messageText(input.fallbackText || current.fallbackText, 2000),
        status,
        attempts: Math.max(0, Number.parseInt(input.attempts ?? current.attempts, 10) || 0),
        providerMessageId: text(input.providerMessageId || current.providerMessageId, 120),
        providerGroupId: text(input.providerGroupId || current.providerGroupId, 120),
        lastError: text(input.lastError ?? current.lastError, 500),
        nextAttemptAt: text(input.nextAttemptAt ?? current.nextAttemptAt, 80),
        sentAt: text(input.sentAt || current.sentAt, 80),
        expiresAt: text(input.expiresAt || current.expiresAt, 80)
    };
}

class AligoNotificationProvider {
    constructor(options = {}) {
        this.apiKey = firstConfigured(options.apiKey, process.env.ALIGO_API_KEY);
        this.userId = firstConfigured(options.userId, process.env.ALIGO_USER_ID);
        this.senderKey = firstConfigured(options.senderKey, process.env.ALIGO_KAKAO_SENDER_KEY);
        this.from = phone(options.from || process.env.ALIGO_FROM_NUMBER || '');
        const definitions = parseTemplateIds(options.templates || process.env.ALIGO_KAKAO_TEMPLATES_JSON || '');
        const codes = parseTemplateIds(options.templateCodes || process.env.ALIGO_KAKAO_TEMPLATE_CODES_JSON || '');
        const contents = parseTemplateIds(options.templateContents || process.env.ALIGO_KAKAO_TEMPLATE_CONTENTS_JSON || '');
        this.templates = Object.fromEntries(TEMPLATE_KEYS.map((key) => {
            const definition = approvedAlimtalk.talkKeys.includes(key)
                ? approvedAlimtalk.templates[key] : definitions[key] || approvedAlimtalk.templates[key];
            const normalized = definition && typeof definition === 'object' && !Array.isArray(definition) ? definition : {};
            return [key, {
                code: text(normalized.code || normalized.tplCode || codes[key], 120),
                subject: text(normalized.subject || normalized.name || '옹동2 안내', 100),
                content: String(normalized.content || contents[key] || ''),
                button: normalized.button && typeof normalized.button === 'object' ? normalized.button : null
            }];
        }));
        this.fetch = options.fetchImpl || globalThis.fetch;
        this.smsEndpoint = String(options.smsEndpoint || 'https://apis.aligo.in/send/');
        this.alimtalkEndpoint = String(options.alimtalkEndpoint || 'https://kakaoapi.aligo.in/akv10/alimtalk/send/');
        this.testMode = String(options.testMode ?? process.env.ALIGO_TEST_MODE ?? '').trim().toUpperCase() === 'Y';
    }

    readiness(templateKey, transport = notificationTransport(templateKey)) {
        const missing = [];
        if (!this.apiKey) missing.push('ALIGO_API_KEY');
        if (!this.userId) missing.push('ALIGO_USER_ID');
        if (!this.from) missing.push('ALIGO_FROM_NUMBER');
        if (transport === 'alimtalk') {
            if (!this.senderKey) missing.push('ALIGO_KAKAO_SENDER_KEY');
            if (!this.templates[templateKey]?.code) missing.push(`template:${templateKey}`);
            if (!this.templates[templateKey]?.content) missing.push(`content:${templateKey}`);
        }
        return { ready: missing.length === 0, missing };
    }

    status() {
        const templates = Object.fromEntries(TEMPLATE_KEYS.map((key) => [key, {
            transport: notificationTransport(key),
            code: this.templates[key]?.code || null,
            ...this.readiness(key, notificationTransport(key))
        }]));
        return {
            provider: 'aligo',
            configured: Object.values(templates).every((entry) => entry.ready),
            smsConfigured: this.readiness('buyer_win_initial', 'sms').ready,
            profileConfigured: Boolean(this.senderKey),
            senderConfigured: Boolean(this.from),
            testMode: this.testMode,
            templates
        };
    }

    async send(notification) {
        const transport = NOTIFICATION_TRANSPORTS.includes(notification.transport)
            ? notification.transport
            : notificationTransport(notification.templateKey);
        const ready = this.readiness(notification.templateKey, transport);
        if (!ready.ready) {
            const error = new Error(`알리고 설정 대기: ${ready.missing.join(', ')}`);
            error.code = 'CONFIGURATION_PENDING';
            throw error;
        }
        if (transport === 'sms') return this.sendSms(notification);
        return this.sendAlimtalk(notification);
    }

    async postForm(endpoint, params) {
        // A timeout or unreadable response is not proof that Aligo rejected a
        // message. Preserve that distinction so a restart cannot send it twice.
        try {
            const response = await this.fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
                body: params.toString(),
                signal: AbortSignal.timeout(12_000)
            });
            const payload = await response.json();
            if (!payload || typeof payload !== 'object' || response.status >= 500) throw new Error('알리고 응답 확인 실패');
            return { response, payload };
        } catch (cause) {
            const error = new Error(`발송 결과 확인 필요: ${cause.message}`);
            error.code = 'DELIVERY_UNCERTAIN';
            throw error;
        }
    }

    async sendSms(notification, testMode = this.testMode) {
        const message = messageText(notification.fallbackText, 2000);
        const manualLms=['vendor_profile_reminder','vendor_permit_reminder','operator_vendor_reminder','operator_buyer_reminder','buyer_parge_schedule_changed'].includes(notification.templateKey);
        if (manualLms && (!message || Buffer.byteLength(message,'utf8')>2000)) throw new Error('안내 문자 본문이 없거나 너무 깁니다.');
        if (!manualLms && (!message || Buffer.byteLength(message, 'utf8') > 90)) {
            throw new Error('SMS 90바이트 초과 또는 빈 본문: 자동 LMS 전환하지 않습니다.');
        }
        const params = new URLSearchParams({
            key: this.apiKey,
            user_id: this.userId,
            sender: this.from,
            receiver: notification.recipientPhone,
            msg: message,
            msg_type: manualLms ? 'LMS' : 'SMS',
            title: '옹동2 안내',
            testmode_yn: testMode ? 'Y' : 'N'
        });
        const { response, payload } = await this.postForm(this.smsEndpoint, params);
        if (payload.result_code === undefined) throw Object.assign(new Error('알리고 SMS 접수 결과 누락'), { code: 'DELIVERY_UNCERTAIN' });
        if (!response.ok || Number(payload.result_code) !== 1 || Number(payload.error_cnt || 0) > 0) {
            throw new Error(text(payload.message || `ALIGO SMS ${response.status}`, 500));
        }
        return {
            messageId: text(payload.msg_id, 120),
            groupId: notification.id,
            statusCode: text(payload.result_code, 40)
        };
    }

    async sendAlimtalk(notification) {
        const template = this.templates[notification.templateKey];
        const variables = templateVariables(notification.variables);
        const failureFallback = notification.failureSmsFallback === true;
        const fallbackText = messageText(notification.fallbackText, 2000);
        if (failureFallback) {
            // Only the three reviewed talk messages may use their exact LMS fallback.
            // The 90-byte cap still applies to every existing short failover.
            const approved = approvedAlimtalk.templates[notification.templateKey]?.failureText;
            if (approved) {
                if (fallbackText !== renderTemplate(approved, notification.variables)
                    || /#\{[^}]+\}/.test(fallbackText) || Buffer.byteLength(fallbackText, 'utf8') > 2000) {
                    throw new Error('대화 알림 대체문자 내용을 확인해 주세요.');
                }
            } else if (!fallbackText || Buffer.byteLength(fallbackText, 'utf8') > 90) {
                throw new Error('대체문자 본문 누락 또는 90바이트 초과');
            }
        }
        const params = new URLSearchParams({
            apikey: this.apiKey,
            userid: this.userId,
            senderkey: this.senderKey,
            tpl_code: template.code,
            sender: this.from,
            receiver_1: notification.recipientPhone,
            recvname_1: text(notification.templateKey === 'buyer_inquiry_unread' ? '낙찰자' : variables.구매자명 || variables.업체명, 100),
            subject_1: template.subject,
            message_1: renderTemplate(template.content, notification.variables),
            failover: failureFallback ? 'Y' : 'N',
            testMode: this.testMode ? 'Y' : 'N'
        });
        // Aligo handles final delivery failure; do not send a second SMS from this worker.
        if (failureFallback) {
            params.set('fsubject_1', '옹동2 안내');
            params.set('fmessage_1', fallbackText);
        }
        const renderValue = value => typeof value === 'string' ? renderTemplate(value, notification.variables)
            : Array.isArray(value) ? value.map(renderValue)
            : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, renderValue(entry)])) : value;
        if (template.button) params.set('button_1', JSON.stringify(renderValue(template.button)));
        if (/#\{[^}]+\}/.test(params.get('message_1') + (params.get('button_1') || ''))) {
            throw new Error('알림톡 필수 변수 누락');
        }
        const { response, payload } = await this.postForm(this.alimtalkEndpoint, params);
        if (payload.code === undefined) throw Object.assign(new Error('알리고 알림톡 접수 결과 누락'), { code: 'DELIVERY_UNCERTAIN' });
        if (approvedAlimtalk.talkKeys.includes(notification.templateKey) && !Number(payload.info?.fcnt)
            && (!Number.isFinite(Number(payload.code)) || Number(payload.code) === 0 &&
                (!['0', 0].includes(payload.code) || !payload.info?.mid || Number(payload.info.scnt ?? 1) !== 1))) {
            throw Object.assign(new Error('대화 알림 접수 결과 확인 필요'), { code: 'DELIVERY_UNCERTAIN' });
        }
        if (!response.ok || Number(payload.code) !== 0 || Number(payload.info?.fcnt || 0) > 0) {
            throw new Error(text(payload.message || `ALIGO 알림톡 ${response.status}`, 500));
        }
        return {
            messageId: text(payload.info?.mid, 120),
            groupId: notification.id,
            statusCode: text(payload.code, 40)
        };
    }
}

function createDefaultNotificationProvider() {
    return new AligoNotificationProvider();
}

class CheckoutNotificationService {
    constructor(options = {}) {
        if (!options.repository) throw new Error('repository is required');
        this.repository = options.repository;
        this.provider = options.provider || createDefaultNotificationProvider();
        this.logger = options.logger || console;
        this.now = options.now || (() => Date.now());
        this.beforeSend = options.beforeSend || (async () => {});
        this.resolveTalk = options.resolveTalk;
        this.running = false;
        this.stopping = false;
        this.idleWaiters = [];
    }

    async stopAndDrain() {
        this.stopping = true;
        if (this.running) await new Promise(resolve => this.idleWaiters.push(resolve));
    }

    finishRun() {
        this.running = false;
        for (const resolve of this.idleWaiters.splice(0)) resolve();
    }

    async enqueue(channelId, event = {}) {
        const prepared = await this.prepare(channelId, event);
        if (prepared.duplicate) return prepared;
        return { record: await this.repository.upsertRecord(channelId, 'notification', prepared.record), duplicate: false };
    }

    // Allows a business change and its notification to share one repository transaction.
    async prepare(channelId, event = {}) {
        const templateKey = TEMPLATE_KEYS.includes(event.templateKey) ? event.templateKey : '';
        let transport = NOTIFICATION_TRANSPORTS.includes(event.transport) ? event.transport : notificationTransport(templateKey);
        const recipientPhone = phone(event.recipientPhone);
        const eventKey = text(event.eventKey, 120);
        const recipientRole = ['buyer', 'vendor', 'operator'].includes(event.recipientRole) ? event.recipientRole : '';
        if (!channelId || !templateKey || !recipientPhone || !eventKey || !recipientRole) {
            throw new Error('알림 이벤트 정보가 올바르지 않습니다.');
        }
        const id = notificationId(channelId, eventKey, templateKey, recipientRole);
        const current = await this.repository.getRecord(channelId, 'notification', id);
        if (current) return { record: current, duplicate: true };
        const now = this.now();
        let readiness = this.provider.readiness(templateKey, transport);
        if (!readiness.ready && transport === 'alimtalk' && event.allowSmsFallback !== false) {
            const smsReadiness = this.provider.readiness(templateKey, 'sms');
            if (smsReadiness.ready) {
                transport = 'sms';
                readiness = smsReadiness;
            }
        }
        const record = normalizeNotification({
            id,
            eventKey,
            itemIds:event.itemIds,
            templateKey,
            transport,
            allowSmsFallback: event.allowSmsFallback !== false,
            failureSmsFallback: event.failureSmsFallback === true,
            recipientRole,
            recipientPhone,
            variables: event.variables,
            fallbackText: event.fallbackText,
            status: readiness.ready ? 'queued' : 'configuration_pending',
            attempts: 0,
            nextAttemptAt: new Date(now).toISOString(),
            expiresAt: new Date(now + 72 * 60 * 60 * 1000).toISOString(),
            lastError: readiness.ready ? '' : `설정 대기: ${readiness.missing.join(', ')}`
        });
        return { record: {...record,createdAt:new Date(now).toISOString(),updatedAt:new Date(now).toISOString()}, duplicate: false };
    }

    async list(channelId, limit = 200) {
        return (await this.repository.listRecords(channelId, 'notification'))
            .sort((left, right) => String(right.createdAt || '').localeCompare(String(left.createdAt || '')))
            .slice(0, Math.max(1, Math.min(1000, Number(limit) || 200)));
    }

    health() {
        return { running: this.running, ...this.provider.status() };
    }

    async sendOneTest(channelId, id, confirmedPhone) {
        if (this.stopping) throw new Error('서버 종료 준비 중입니다.');
        if (this.running) throw new Error('알림 처리 중입니다.');
        this.running = true;
        try {
            const current = await this.repository.getRecord(channelId, 'notification', id);
            if (approvedAlimtalk.talkKeys.includes(current?.templateKey)) throw new Error('대화 알림은 테스트 발송할 수 없어요.');
            if (!current || phone(confirmedPhone) !== current.recipientPhone) throw new Error('수신번호 확인 실패');
            if (current.status === 'sent') return { duplicate: true };
            if (current.attempts || !['queued', 'configuration_pending'].includes(current.status)) throw new Error('이미 시도한 알림은 재발송하지 않습니다.');
            if (!this.provider.readiness(current.templateKey, 'sms').ready) throw new Error('문자 API 설정 대기');
            await this.beforeSend(channelId,current);
            // Persist an in-flight marker with no automatic recovery for this explicit one-shot test.
            const sending = { ...current, status: 'sending', transport: 'sms', attempts: 1,
                nextAttemptAt: '9999-12-31T00:00:00.000Z' };
            await this.repository.upsertRecord(channelId, 'notification', sending);
            const result = await this.provider.sendSms(sending, false);
            await this.repository.upsertRecord(channelId, 'notification', { ...sending, status: 'sent',
                providerMessageId: result.messageId, sentAt: new Date(this.now()).toISOString() });
            return { accepted: true, messageId: result.messageId };
        } finally {
            this.finishRun();
        }
    }

    // A read receipt may arrive while the worker resolves a checkout. Claim the
    // queue row AND check that the encrypted room has not changed, in one commit.
    async claimTalk(channelId, previous, next, plan = {}) {
        const key = channelKey(channelId, 'notification', previous.id);
        const row = { key, value: JSON.stringify(next) };
        if (!this.repository.compareAndSwapRows) return false;
        return this.repository.compareAndSwapRows(key, JSON.stringify(previous),
            plan.button ? [row, plan.button] : [row], plan.guards || []);
    }

    // Start a single, already committed inquiry outside the HTTP transaction.
    // If busy or restarting, the normal worker will pick up the same durable row.
    wakeFirstInquiry(channelId, id) {
        if (!this.resolveTalk || this.stopping || this.provider.testMode) return;
        setImmediate(() => this.flushChannel(channelId, 1, { firstInquiryId: id })
            .catch(() => this.logger.warn?.('[checkout-notification] first inquiry deferred', channelId)));
    }

    async flushChannel(channelId, limit = 20, options = {}) {
        // Dry runs must never consume real auction events or mark them delivered.
        if (this.provider.testMode) return { skipped: true, processed: 0 };
        if (this.running || this.stopping) return { skipped: true, processed: 0 };
        this.running = true;
        let processed = 0;
        try {
            const now = this.now();
            const records = options.firstInquiryId
                ? [await this.repository.getRecord(channelId, 'notification', options.firstInquiryId)]
                    .filter(r => r?.templateKey === 'vendor_inquiry_created')
                : await this.repository.listRecords(channelId, 'notification');
            const candidates = records
                .filter(record=>!options.allowedTemplates||options.allowedTemplates.includes(record.templateKey))
                .filter(r => r.status !== 'failed' || !approvedAlimtalk.talkKeys.includes(r.templateKey) || r.attempts < 3)
                .filter((record) => ['queued', 'configuration_pending', 'failed'].includes(record.status)
                    || (record.status === 'sending' && (!record.nextAttemptAt || Date.parse(record.nextAttemptAt) <= now)))
                .filter((record) => !record.nextAttemptAt || Date.parse(record.nextAttemptAt) <= now)
                .sort((left, right) => String(left.createdAt || '').localeCompare(String(right.createdAt || '')))
                .slice(0, Math.max(1, Math.min(100, Number(limit) || 20)));
            for (const storedCurrent of candidates) {
                if (this.stopping) break;
                let current = normalizeNotification(storedCurrent, storedCurrent);
                const talk = approvedAlimtalk.talkKeys.includes(current.templateKey);
                if (current.status === 'sending') {
                    const abandoned = normalizeNotification({
                        ...current, status: 'delivery_unknown', nextAttemptAt: '',
                        lastError: '이전 발송이 중단되었습니다. 알리고 발송내역 확인이 필요합니다.'
                    }, current);
                    if (talk) await this.claimTalk(channelId, storedCurrent, abandoned);
                    else await this.repository.upsertRecord(channelId, 'notification', abandoned);
                    processed += 1;
                    continue;
                }
                if (current.expiresAt && Date.parse(current.expiresAt) <= this.now()) {
                    if (talk) await this.claimTalk(channelId, storedCurrent, { ...current, status: 'skipped', nextAttemptAt: '', lastError: '' });
                    else await this.repository.upsertRecord(channelId, 'notification', normalizeNotification({ ...current, status: 'expired' }, current));
                    processed += 1;
                    continue;
                }
                if (talk) current = { ...current, transport: 'alimtalk', allowSmsFallback: false, failureSmsFallback: true };
                let readiness = this.provider.readiness(current.templateKey, current.transport);
                if (!readiness.ready && current.transport === 'alimtalk' && current.allowSmsFallback !== false) {
                    const smsReadiness = this.provider.readiness(current.templateKey, 'sms');
                    if (smsReadiness.ready) {
                        current = normalizeNotification({ ...current, transport: 'sms' }, current);
                        readiness = smsReadiness;
                    }
                }
                if (!readiness.ready) {
                    const pending = normalizeNotification({
                        ...current,
                        status: 'configuration_pending',
                        lastError: `설정 대기: ${readiness.missing.join(', ')}`,
                        nextAttemptAt: new Date(now + 60_000).toISOString()
                    }, current);
                    if (talk) await this.claimTalk(channelId, storedCurrent, pending);
                    else await this.repository.upsertRecord(channelId, 'notification', pending);
                    processed += 1;
                    continue;
                }
                let plan;
                if (talk) {
                    try {
                        if (!this.resolveTalk) throw new Error('Missing conversation resolver');
                        plan = await this.resolveTalk(channelId, current);
                    } catch {
                        await this.claimTalk(channelId, storedCurrent, { ...current, status: 'failed',
                            nextAttemptAt: new Date(this.now() + 60_000).toISOString(), lastError: '대화 상태를 다시 확인합니다.' });
                        processed += 1;
                        continue;
                    }
                    if (!plan?.delivery || this.now() >= Date.parse(current.expiresAt)) {
                        const retry = plan?.dueAt && plan.dueAt < Date.parse(current.expiresAt);
                        await this.claimTalk(channelId, storedCurrent, { ...current, status: retry ? 'queued' : 'skipped',
                            nextAttemptAt: retry ? new Date(plan.dueAt).toISOString() : '', lastError: '' }, { guards: plan?.guards });
                        processed += 1;
                        continue;
                    }
                }
                const attempt = normalizeNotification({
                    ...current,
                    status: 'sending',
                    attempts: (Number(current.attempts) || 0) + 1,
                    lastError: '',
                    nextAttemptAt: new Date(this.now() + 2 * 60_000).toISOString()
                }, current);
                if (talk && (this.stopping || !await this.claimTalk(channelId, storedCurrent, attempt, plan))) continue;
                const sending = talk ? attempt : await this.repository.upsertRecord(channelId, 'notification', attempt);
                let acceptedResult;
                try {
                    if (!talk) await this.beforeSend(channelId,sending);
                    acceptedResult = await this.provider.send(talk ? { ...sending, ...plan.delivery } : sending);
                    await this.repository.upsertRecord(channelId, 'notification', normalizeNotification({
                        ...sending,
                        status: 'sent',
                        providerMessageId: acceptedResult.messageId,
                        providerGroupId: acceptedResult.groupId,
                        sentAt: new Date(this.now()).toISOString(),
                        nextAttemptAt: ''
                    }, sending));
                } catch (error) {
                    const configurationPending = error.code === 'CONFIGURATION_PENDING';
                    const uncertain = Boolean(acceptedResult) || error.code === 'DELIVERY_UNCERTAIN';
                    const inactiveLink = error.code === 'BUYER_LINK_INACTIVE';
                    const attempts = Number(sending.attempts) || 1;
                    const backoffMs = Math.min(30 * 60_000, 15_000 * Math.pow(2, Math.min(6, attempts - 1)));
                    await this.repository.upsertRecord(channelId, 'notification', normalizeNotification({
                        ...sending,
                        status: uncertain ? 'delivery_unknown' : inactiveLink ? 'expired' : (configurationPending ? 'configuration_pending' : 'failed'),
                        ...(acceptedResult ? { providerMessageId: acceptedResult.messageId, providerGroupId: acceptedResult.groupId } : {}),
                        lastError: talk ? (uncertain ? '알리고 발송 내역을 확인해 주세요.' : '대화 알림 접수 실패') : error.message,
                        nextAttemptAt: uncertain || inactiveLink || (talk && attempts >= 3 && !configurationPending)
                            ? '' : new Date(this.now() + (configurationPending ? 60_000 : backoffMs)).toISOString()
                    }, sending));
                    this.logger.warn?.('[checkout-notification] delivery failed', channelId, current.id, talk ? 'talk' : error.message);
                }
                processed += 1;
            }
            return { skipped: false, processed };
        } finally {
            this.finishRun();
        }
    }
}

module.exports = {
    ACTION_SMS_TEMPLATE_KEYS,
    AligoNotificationProvider,
    CheckoutNotificationService,
    NOTIFICATION_STATUSES,
    TEMPLATE_KEYS,
    createDefaultNotificationProvider,
    notificationTransport,
    normalizeNotification,
    notificationId,
    renderTemplate,
    messageText,
    parseTemplateIds,
    safeVariables,
    shortSms
};
