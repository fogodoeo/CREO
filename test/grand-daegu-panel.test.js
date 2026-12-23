'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fixture = require('./fixtures/grand-panel.cjs');

const daegu = 'va-f1c154d3e683440cb75da6c4a79087f4';

test('Dec 23 Daegu keeps its submitted ordinary entry and can claim one explicitly assigned extra panel', async t => {
    const { f, root, date, admin, op, assignment, getBook } = await fixture(t);
    assert.equal(date, '2026-12-23');
    const register = async (id, region, loginPhone) => {
        const r = await f.call(op, 'POST', '/api/platform/national-vendor-directory',
            { id, name: '크레용 대구본점', region, loginPhone }, admin);
        assert.equal(r.status, 200, r.body);
    };
    await register(daegu, '대구·경북', '01000000003');
    await register('same-display-name', '경기', '01000000004');
    const vendor = await f.repository.getRecord(root, 'vendor', daegu);
    await f.repository.upsertRecord(root, 'vendor', {
        ...vendor, bankName: '가상은행', bankAccount: '000000', bankHolder: '가상 업체'
    });
    const client = await f.login('01000000003');
    assert.equal((await f.post(client, 'claim', { id: daegu })).status, 200);
    const { token } = (await f.post(client, 'select', { id: daegu })).json();
    const headers = { token, event: root };
    const view = async () => (await f.call(client, 'GET', '/api/platform/vendor-bookings?' + new URLSearchParams(headers))).json();
    const send = body => f.call(client, 'POST', '/api/platform/vendor-bookings',
        { requestId: randomUUID(), date, ...body, ...headers });
    const ok = async promise => {
        const r = await promise;
        assert.equal(r.status, 200, r.body);
        return r.json();
    };
    const panel = () => ({ type: 'save-panels', submit: true, entries: [{
        expectedVersion: 0, entry: { id: randomUUID(), weight: '11', sex: 'male', hatchDate: '2026-05-10' }
    }] });
    const regular = (await ok(send({ type: 'reserve', quantity: 1 }))).reservations[0];
    await ok(send({ type: 'save-entries', submit: true, id: regular.id,
        entries: [{ slot: 0, expectedVersion: 0, entry: { sex: 'female', weight: '12', hatchDate: '2026-04-09' } }] }));
    const before = await view();
    const original = before.entryState.entries[0];
    assert.equal(original.auctionKind, 'regular');
    assert.equal(original.status, 'submitted');
    assert.equal(before.dates.find(d => d.date === date).panelLimit, 0);
    assert.equal((await send(panel())).status, 403);
    assert.equal((await assignment(1, { vendorId: 'same-display-name' })).status, 422);
    assert.equal((await assignment(2, { vendorId: daegu })).status, 422);
    const request = { vendorId: daegu, requestId: randomUUID(), expectedVersion: (await getBook()).version };
    await ok(assignment(1, request));
    assert.equal((await ok(assignment(1, request))).duplicate, true);
    const day = (await view()).dates.find(d => d.date === date);
    assert.equal(day.panelLimit, 1);
    assert.equal(day.panelAssigned, true);
    assert.ok(!day.panelOnly);
    await ok(send(panel()));
    f.restart();
    assert.equal((await send(panel())).status, 409);
    const after = await view();
    assert.deepEqual(after.entryState.entries.find(e => e.id === original.id), original);
    assert.equal(after.entryState.entries.length, 2);
    assert.equal(after.entryState.entries.find(e => e.auctionKind === 'event').status, 'submitted');
    assert.equal(after.reservations.length, 1);
    assert.equal(after.reservations[0].registrationComplete, true);
    assert.equal(after.reservations[0].quantity, 1);
    assert.equal((await getBook()).sessions.find(s => s.date === date).confirmedQuantity, 1);
});
