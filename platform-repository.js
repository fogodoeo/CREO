'use strict';

const crypto = require('node:crypto');
const { DEFAULT_CHANNELS, channelKey, normalizeChannel, normalizeChannelId } = require('./platform-core');

const CATALOG_KEY = 'creo_v2::catalog';
const ACTIVE_CHANNEL_KEY = 'creo_v2::active_channel';
const ALLOWED_RECORD_TYPES = new Set(['vendor', 'item', 'shipment', 'setting', 'broadcast', 'asset', 'archive', 'capture', 'notification', 'checkoutchange', 'carrierrequest']);
function jsonParse(value, fallback = null) {
    try { return JSON.parse(value); } catch { return fallback; }
}

function isProtectedKey(key) {
    return String(key || '').startsWith('creo_v2::');
}

function storedSignature(key, payload, secret) {
    return crypto.createHmac('sha256', secret).update(`${key}\n${payload}`).digest('base64url');
}

function protectStoredValue(key, value, secret) {
    const payload = String(value);
    if (!secret || !isProtectedKey(key)) return payload;
    return JSON.stringify({ v: 1, payload, sig: storedSignature(key, payload, secret) });
}

function readStoredValue(key, stored, secret) {
    const raw = String(stored ?? '');
    if (!secret || !isProtectedKey(key)) return raw;
    const envelope = jsonParse(raw, null);
    if (!envelope || envelope.v !== 1 || typeof envelope.payload !== 'string' || typeof envelope.sig !== 'string') return null;
    const expected = storedSignature(key, envelope.payload, secret);
    const left = Buffer.from(envelope.sig);
    const right = Buffer.from(expected);
    if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return null;
    return envelope.payload;
}

class SupabaseConfigRepository {
    constructor(options = {}) {
        this.url = String(options.url || process.env.SUPABASE_URL || '').replace(/\/$/, '');
        this.key = String(
            options.key
            || process.env.SUPABASE_SERVICE_ROLE_KEY
            || process.env.SUPABASE_ANON_KEY
            || ''
        );
        this.fetch = options.fetchImpl || globalThis.fetch;
        this.adminSecret = String(options.adminSecret || process.env.CREO_ADMIN_SECRET || '');
        this.integritySecret = String(options.integritySecret || process.env.CREO_DATA_SIGNING_SECRET || this.adminSecret);
        if (!this.fetch) throw new Error('fetch is required');
    }

    async request(pathname, options = {}) {
        if (!this.url || !this.key) throw new Error('Supabase server credentials are not configured');
        const response = await this.fetch(`${this.url}/rest/v1/${pathname}`, {
            ...options,
            headers: {
                apikey: this.key,
                Authorization: `Bearer ${this.key}`,
                'Content-Type': 'application/json',
                ...(options.headers || {})
            }
        });
        if (!response.ok) {
            const detail = await response.text();
            throw new Error(`Storage ${response.status}: ${detail.slice(0, 300)}`);
        }
        const text = await response.text();
        return text ? jsonParse(text, text) : null;
    }

    async getRowsByKeys(keys, options = {}) {
        if (!keys.length) return [];
        const encoded = keys.map((key) => `"${String(key).replace(/"/g, '\\"')}"`).join(',');
        const rows = await this.request(`config?select=key,value&key=in.(${encodeURIComponent(encoded)})`, options) || [];
        return rows.map((row) => ({ ...row, value: readStoredValue(row.key, row.value, this.integritySecret) }))
            .filter((row) => row.value !== null);
    }

    async listRowsByPrefix(prefix, limit = 500, offset = 0) {
        const safePrefix = String(prefix || '').slice(0, 120);
        if (!safePrefix) return [];
        const safeLimit = Math.max(1, Math.min(1000, Number(limit) || 500));
        const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
        const pattern = encodeURIComponent(`${safePrefix}*`);
        const rows = await this.request(
            `config?select=key,value&key=like.${pattern}&order=key.asc&limit=${safeLimit}&offset=${safeOffset}`
        ) || [];
        return rows
            .filter((row) => String(row.key || '').startsWith(safePrefix))
            .map((row) => ({ ...row, value: readStoredValue(row.key, row.value, this.integritySecret) }))
            .filter((row) => row.value !== null);
    }

    // Strict read-only inventory: no offset gaps or silently dropped signatures.
    async scanRowsByPrefix(prefix, options = {}) {
        const {scanOptions,pageRows}=require('./repository-scan');
        const {after,limit}=scanOptions(prefix,options);
        const query=new URLSearchParams({select:'key,value',order:'key.asc',limit:String(limit+1)});
        // PostgreSQL owns both ORDER BY and the cursor comparison. Its locale
        // can order mixed-case token keys differently from JavaScript/SQLite.
        query.append('key','like.'+prefix.replaceAll('_','\\_')+'*');
        if(after)query.append('key','gt.'+after);
        const data=await this.request('config?'+query,{signal:AbortSignal.timeout(8000)});
        if(!Array.isArray(data)||data.length>limit+1)throw new Error('Invalid inventory response');
        const seen=new Set(after?[after]:[]);
        const rows=data.map(row=>{
            if(typeof row?.key!=='string'||!row.key.startsWith(prefix)||seen.has(row.key))throw new Error('Invalid inventory order');
            seen.add(row.key);const value=readStoredValue(row.key,row.value,this.integritySecret);
            if(value===null)throw new Error('Inventory integrity check failed');
            return {key:row.key,value};
        });
        return pageRows(rows,limit);
    }

    async getRow(key) {
        const rows = await this.request(`config?select=key,value&key=eq.${encodeURIComponent(key)}&limit=1`);
        const row = rows?.[0];
        if (!row) return null;
        const value = readStoredValue(row.key, row.value, this.integritySecret);
        return value === null ? null : { ...row, value };
    }

    async upsertRows(rows) {
        if (!rows.length) return;
        await this.request('config', {
            method: 'POST',
            headers: { Prefer: 'return=minimal,resolution=merge-duplicates' },
            body: JSON.stringify(rows.map((row) => ({
                key: row.key,
                value: protectStoredValue(row.key, row.value, this.integritySecret)
            })))
        });
    }

    // Only for the direct PostgREST backend. Compare the authenticated
    // envelope suffix; putting a full encrypted signature in a URL can
    // exceed the request limit and would expose the ciphertext in logs.
    async expireTransferRow(key, expected, replacement) {
        if (!/^creo_v2::transfer-documents::(?:profile|sale-party|ink)::[A-Za-z0-9_-]{43}$/.test(key) ||
            !this.integritySecret || replacement.key !== key) throw new Error('Invalid transfer expiry request');
        const sig = storedSignature(key, expected, this.integritySecret).replaceAll('_', '\\_');
        const query = new URLSearchParams({ select:'key', key:'eq.'+key, value:'like.*'+sig+'"}' });
        const result = await this.request('config?'+query, {
            method:replacement.delete===true ? 'DELETE' : 'PATCH',
            headers:{ Prefer:'return=representation' },
            signal:AbortSignal.timeout(8000),
            ...(replacement.delete===true ? {} : {body:JSON.stringify({value:protectStoredValue(key,replacement.value,this.integritySecret)})})
        });
        if (!Array.isArray(result) || result.length>1 || (result.length && result[0].key!==key))
            throw new Error('Invalid transfer expiry response');
        return result.length===1;
    }

    async deleteRow(key) {
        await this.request(`config?key=eq.${encodeURIComponent(key)}`, {
            method: 'DELETE',
            headers: { Prefer: 'return=minimal' }
        });
    }

    async getCatalog() {
        const row = await this.getRow(CATALOG_KEY);
        const stored = jsonParse(row?.value, null);
        const source = Array.isArray(stored?.channels) && stored.channels.length ? stored.channels : DEFAULT_CHANNELS;
        const defaults = new Map(DEFAULT_CHANNELS.map((channel) => [channel.id, channel]));
        return {
            version: Number(stored?.version) || 1,
            updatedAt: stored?.updatedAt || null,
            channels: source.map((channel) => normalizeChannel(channel, defaults.get(channel.id) || {})).filter((channel) => channel.id)
        };
    }

    async saveCatalog(channels, expectedVersion = null) {
        const current = await this.getCatalog();
        if (expectedVersion !== null && Number(expectedVersion) !== current.version) {
            const error = new Error('다른 화면에서 채널 설정이 변경되었습니다. 새로고침 후 다시 시도해 주세요.');
            error.code = 'VERSION_CONFLICT';
            throw error;
        }
        const payload = {
            version: current.version + 1,
            updatedAt: new Date().toISOString(),
            channels: channels.map((channel) => normalizeChannel(channel)).filter((channel) => channel.id)
        };
        await this.upsertRows([{ key: CATALOG_KEY, value: JSON.stringify(payload) }]);
        return payload;
    }

    async getActiveChannel() {
        const rows = await this.getRowsByKeys([ACTIVE_CHANNEL_KEY, 'active_event_module']);
        const map = new Map(rows.map((row) => [row.key, row.value]));
        return normalizeChannelId(map.get(ACTIVE_CHANNEL_KEY) || map.get('active_event_module') || 'cdcup') || 'cdcup';
    }

    async setActiveChannel(channelId) {
        const id = normalizeChannelId(channelId);
        if (!id) throw new Error('Invalid channel id');
        await this.upsertRows([{ key: ACTIVE_CHANNEL_KEY, value: id }]);
        return id;
    }

    // Probe only for the existence of a shipment, without fetching personal
    // fields. A nonempty or uncertain answer uses the ordinary signed reads.
    async hasShipmentRows(channels) {
        if (!channels.length || channels.length > 20) throw new Error('Invalid shipment scope count');
        const filters = channels.map(id => {
            if (!id || normalizeChannelId(id) !== id) throw new Error('Invalid shipment scope');
            return 'key.like.' + encodeURIComponent(channelKey(id, 'shipment') + '::%');
        });
        const rows = await this.request('config?select=key&or=(' + filters.join(',') + ')&limit=1');
        if (!Array.isArray(rows)) throw new Error('Invalid shipment lookup');
        return rows.length > 0;
    }

    async listRecords(channelId, type) {
        const channel = normalizeChannelId(channelId);
        if (!channel || !ALLOWED_RECORD_TYPES.has(type)) throw new Error('Invalid record scope');
        const prefix = channelKey(channel, type, '');
        const like = encodeURIComponent(`${prefix}::%`);
        const rows = await this.request(`config?select=key,value&key=like.${like}&order=key.asc`) || [];
        return rows.map((row) => readStoredValue(row.key, row.value, this.integritySecret))
            .filter((value) => value !== null)
            .map((value) => jsonParse(value, null))
            .filter(Boolean);
    }

    async getRecord(channelId, type, id = 'state') {
        const row = await this.getRow(channelKey(channelId, type, id));
        return jsonParse(row?.value, null);
    }

    async upsertRecord(channelId, type, record) {
        if (!record?.id) throw new Error('record id is required');
        const channel = normalizeChannelId(channelId);
        if (!channel || !ALLOWED_RECORD_TYPES.has(type)) throw new Error('Invalid record scope');
        const payload = {
            ...record,
            id: String(record.id),
            channelId: channel,
            updatedAt: new Date().toISOString(),
            createdAt: record.createdAt || new Date().toISOString()
        };
        await this.upsertRows([{ key: channelKey(channel, type, payload.id), value: JSON.stringify(payload) }]);
        return payload;
    }

    async deleteRecord(channelId, type, id) {
        await this.deleteRow(channelKey(channelId, type, id));
    }

    async verifyAdmin(password) {
        const supplied = String(password || '');
        if (!supplied) return false;
        const crypto = require('node:crypto');
        const left = Buffer.from(supplied);
        const right = Buffer.from(this.adminSecret);
        return left.length === right.length && crypto.timingSafeEqual(left, right);
    }

    async health() {
        const catalog = await this.getCatalog();
        return { ok: true, channels: catalog.channels.length, catalogVersion: catalog.version, adminConfigured: Boolean(this.adminSecret) };
    }
}

module.exports = {
    ACTIVE_CHANNEL_KEY,
    ALLOWED_RECORD_TYPES,
    CATALOG_KEY,
    SupabaseConfigRepository,
    protectStoredValue,
    readStoredValue
};
