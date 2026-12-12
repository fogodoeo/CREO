'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const fontkit = require('@pdf-lib/fontkit');
const { PDFDocument, decodePDFRawStream } = require('pdf-lib');
const { render, validateParty } = require('../transfer-pdf');

const face = fontkit.create(fs.readFileSync(path.join(__dirname, '../assets/transfer/CREOTransferSans-Regular.ttf')));
const parties = {
  vendor: { name: '가상출품업체'.repeat(6), phone: '01000000001', address: '가상시테스트'.repeat(16) + '101호' },
  buyer: { name: '홍길동'.normalize('NFD'), phone: '01000000002', address: '가상시 테스트로 101-23' },
};
const record = {
  parties, date: '2024-02-29', scientificName: 'Correlophus ciliatus', quantity: 1,
  purpose: '반려사육'.repeat(5), reason: '개체매매계약'.repeat(5), item: { name: '표시하지 않을 별칭 🦎' },
};

async function mark(width, height) {
  const bytes = await sharp({ create: { width, height, channels: 4, background: '#111' } }).png().toBuffer();
  return 'data:image/png;base64,' + bytes.toString('base64');
}

// Read the actual PDF operators written over the original form. Do not depend on
// a desktop PDF viewer, rasterizer or a particular system font in the CI suite.
function overlay(doc) {
  const page = doc.getPages()[0];
  const stream = doc.context.lookup(page.node.Contents().asArray().at(-1));
  return Buffer.from(decodePDFRawStream(stream).decode()).toString('ascii');
}

function checkField(rows, text, [left, top, right, bottom]) {
  const lines = rows.filter(row => row.x >= left && row.x < right && row.baseline >= top && row.baseline < bottom);
  const expected = Array.from(text.normalize('NFC'), char => face.glyphForCodePoint(char.codePointAt(0)).id);
  assert.deepEqual(lines.flatMap(line => line.ids), expected, text);
  let lastBottom = top;
  for (const { ids, size, x, baseline } of lines) {
    const end = x + ids.reduce((v, id) => v + face.getGlyph(id).advanceWidth, 0) * size / face.unitsPerEm;
    assert.ok(size >= 7 && end <= right, 'text fits horizontally');
    assert.ok(baseline - face.ascent * size / face.unitsPerEm >= lastBottom, 'text clears preceding line');
    lastBottom = baseline - face.descent * size / face.unitsPerEm;
    assert.ok(lastBottom <= bottom, 'text clears row boundary');
  }
}

for (const role of ['buyer', 'vendor']) {
  test(`official ${role} PDF keeps all fields, ticks and the correct signature in their designated areas`, async () => {
    const signatures = { buyer: await mark(80, 120), vendor: await mark(500, 80) };
    const doc = await PDFDocument.load(await render({ ...record, role, signatures }));
    assert.equal(doc.getPageCount(), 1);
    assert.deepEqual(doc.getPages()[0].getSize(), { width: 595, height: 841 });
    assert.match(doc.getTitle(), role === 'buyer' ? /양수 신고서 작성본/ : /양도 신고서 작성본/);
    const layer = overlay(doc);
    const rows = Array.from(layer.matchAll(/([\d.]+) Tf\s+[\d.]+ TL\s+1 0 0 1 ([\d.]+) ([\d.]+) Tm\s+<([\dA-F]+)> Tj/g),
      ([, size, x, y, encoded]) => ({
        size: +size, x: +x, baseline: 841 - y, ids: encoded.match(/.{4}/g).map(hex => parseInt(hex, 16)),
      }));
    assert.equal(rows.length, (layer.match(/ Tj/g) || []).length);
    assert.ok(rows.every(row => row.baseline > 153 && row.baseline < 500), 'receipt and certificate left blank');
    checkField(rows, parties.vendor.name, [120, 166.5, 372, 180]);
    checkField(rows, parties.vendor.phone, [374, 166.5, 538, 180]);
    checkField(rows, parties.vendor.address, [143, 181, 538, 207]);
    checkField(rows, parties.buyer.name, [120, 224, 372, 241]);
    checkField(rows, parties.buyer.phone, [374, 224, 538, 241]);
    checkField(rows, parties.buyer.address, [143, 242, 538, 268]);
    checkField(rows, record.scientificName, [120, 297, 240, 318]);
    checkField(rows, '1', [241, 297, 301, 318]);
    checkField(rows, record.purpose, [302, 297, 420, 318]);
    checkField(rows, record.reason, [421, 297, 538, 318]);
    checkField(rows, '2024', [420, 447, 456, 462]);
    checkField(rows, '02', [466, 447, 488, 462]);
    checkField(rows, '29', [498, 447, 519, 462]);
    checkField(rows, parties[role].name, [332, 462, 472, 499]);

    const ticks = Array.from(layer.matchAll(/([\d.]+) ([\d.]+) l\s+S/g), ([, x, y]) => [+x, 841 - y]);
    assert.equal(ticks.length, 4);
    const [title, body] = role === 'buyer' ? [276.8, 319] : [211.4, 264];
    assert.ok(ticks.slice(0, 2).every(([x, y]) => Math.abs(x - title) < 4 && y >= 86 && y <= 96));
    assert.ok(ticks.slice(2).every(([x, y]) => Math.abs(x - body) < 7 && y >= 435 && y <= 445));
    assert.equal((layer.match(/ Do/g) || []).length, 1);
    const [, x, y, w, h] = layer.match(/1 0 0 1 ([\d.]+) ([\d.]+) cm\s+1 0 0 1 0 0 cm\s+([\d.]+) 0 0 ([\d.]+) 0 0 cm/).map(Number);
    assert.ok(x >= 470 && x + w <= 535 && 841 - y - h >= 480 && 841 - y < 500);
    assert.ok(Math.abs(w / h - (role === 'buyer' ? 80 / 120 : 500 / 80)) < 0.001);
  });
}

test('profile preflight rejects unprintable text or excessive width before saving', async () => {
  await validateParty(parties.vendor, 'vendor');
  await validateParty(parties.buyer, 'buyer');
  await assert.rejects(validateParty({ ...parties.buyer, name: '가상🦎' }, 'buyer'), { status: 422, message: /양수인 상호/ });
  await assert.rejects(validateParty({ ...parties.vendor, address: '㎯'.repeat(100) }, 'vendor'), { status: 422, message: /양도인 주소/ });
  await assert.rejects(validateParty({ ...parties.vendor, name: '가상\u200B업체' }, 'vendor'), { status: 422, message: /양도인 상호/ });
  await assert.rejects(validateParty({ ...parties.buyer, name: '\u3164' }, 'buyer'), { status: 422, message: /양수인 상호/ });
});

test('renderer never borrows a signature from the other party or silently drops unsupported text', async () => {
  const signatures = { buyer: await mark(140, 70) };
  await assert.rejects(render({ ...record, role: 'vendor', signatures }), { status: 422, message: /서명/ });
  await assert.rejects(render({ ...record, role: 'other', signatures }), { status: 422, message: /신고인/ });
  await assert.rejects(render({ ...record, role: 'buyer', signatures, reason: '🦎' }), { status: 422, message: /양도사유/ });
});
