'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { parentPort } = require('node:worker_threads');

const invalid = message => Object.assign(new Error(message), { status: 422 });
let assets;
function loadAssets() {
  assets ||= Promise.all([
    fs.readFile(path.join(__dirname, 'assets/transfer/wildlife-transfer-31-9.pdf')),
    fs.readFile(path.join(__dirname, 'assets/transfer/CREOTransferSans-Regular.ttf')),
  ]).then(([template, bytes]) => ({ template, bytes, face: require('@pdf-lib/fontkit').create(bytes) }))
    .catch(error => { assets = null; throw error; });
  return assets;
}

// All positions are measured in points from the top left of the official form.
// Split at a word boundary when possible, keeping the two baselines inside one row.
function field(face, label, value, x, centerY, width, { secondLineSize = 0, center = false } = {}) {
  const text = String(value ?? '').normalize('NFC');
  if (!text.trim()) throw invalid(`${label} 항목을 입력해 주세요.`);
  const chars = Array.from(text);
  const offsets = [0];
  for (const char of chars) {
    const glyph = face.glyphForCodePoint(char.codePointAt(0));
    if (!glyph.id || !glyph.advanceWidth || /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(char)) {
      throw invalid(`${label} 항목에 PDF로 표시할 수 없는 문자가 있어요. 한글이나 영문으로 바꿔 주세요.`);
    }
    offsets.push(offsets.at(-1) + glyph.advanceWidth / face.unitsPerEm);
  }
  const total = offsets.at(-1);
  let lines = [text], size = 9.5;
  if (secondLineSize && total * secondLineSize > width) {
    size = secondLineSize;
    let split = 0, best = Infinity;
    for (let i = 1; i < chars.length; i++) {
      const longest = Math.max(offsets[i], total - offsets[i]);
      if (longest * 7 > width) continue;
      const score = Math.max(longest, width / size) + (chars[i - 1] === ' ' ? 0 : 1)
        + Math.abs(offsets[i] - total / 2) / total;
      if (score < best) { split = i; best = score; }
    }
    if (split) lines = [chars.slice(0, split).join('').trimEnd(), chars.slice(split).join('').trimStart()];
  }
  const widths = lines.map(line => face.layout(line, { calt: false, clig: false }).glyphs
    .reduce((sum, glyph) => sum + glyph.advanceWidth / face.unitsPerEm, 0));
  size = Math.min(size, Math.floor(4 * width / Math.max(...widths)) / 4);
  if (size < 7) throw invalid(`${label} 항목이 PDF 칸보다 길어요. 내용을 줄여 주세요.`);
  return lines.map((line, i) => ({
    text: line, size,
    x: x + (center ? (width - widths[i] * size) / 2 : 0),
    baseline: centerY + (0.35 + (i - (lines.length - 1) / 2) * 1.2) * size,
  }));
}

function partyFields(face, party, role, partial=false) {
  const buyer = role === 'buyer', label = buyer ? '양수인' : '양도인';
  const nameY = buyer ? 232.5 : 173.5;
  const line = (key, caption, ...placement) => partial && !Object.hasOwn(party,key)
    ? [] : field(face, label + ' ' + caption, party[key], ...placement);
  return [
    ...line('name','상호(성명)',124,nameY,244),
    ...line('phone','연락처',378,nameY,155),
    ...line('address','주소',148,buyer ? 255 : 194,385,{ secondLineSize:9 }),
  ];
}

function declarantField(face, party) {
  return field(face, '신고인 이름', party.name, 338, 473.5, 130, { secondLineSize: 9 });
}

// A saved profile must also fit the declarant line when that party signs later.
async function validateParty(party, role, {partial=false}={}) {
  const { face } = await loadAssets();
  partyFields(face, party, role, partial);
  if (!partial || Object.hasOwn(party,'name')) declarantField(face, party);
}

async function render(record) {
  const { role, parties, signatures } = record;
  if (!['buyer', 'vendor'].includes(role)) throw invalid('신고인을 확인해 주세요.');
  const signature = signatures?.[role];
  if (!signature?.startsWith('data:image/png;base64,')) throw invalid('신고인 서명을 확인해 주세요.');
  const { template, bytes, face } = await loadAssets();
  const [year, month, day] = record.date.split('-');
  const table = { center: true, secondLineSize: 8 };
  const lines = [
    ...partyFields(face, parties.vendor, 'vendor'),
    ...partyFields(face, parties.buyer, 'buyer'),
    ...field(face, '학명', record.scientificName, 124, 307.5, 111, { center: true }),
    ...field(face, '수량', record.quantity, 245, 307.5, 52, { center: true }),
    ...field(face, '용도', record.purpose, 306, 307.5, 110, table),
    ...field(face, '양도사유', record.reason, 425, 307.5, 109, table),
    ...field(face, '연도', year, 427, 456, 26, { center: true }),
    ...field(face, '월', month, 469, 456, 16, { center: true }),
    ...field(face, '일', day, 500, 456, 16, { center: true }),
    ...declarantField(face, parties[role]),
  ];
  const doc = await require('pdf-lib').PDFDocument.load(template);
  doc.registerFontkit(require('@pdf-lib/fontkit'));
  // Preserve Hangul glyph IDs and avoid contextual substitutions for address hyphens.
  const font = await doc.embedFont(bytes, { subset: false, features: { calt: false, clig: false } });
  const page = doc.getPages()[0], height = page.getHeight();
  for (const { text, x, baseline, size } of lines) {
    page.drawText(text, { x, y: height - baseline, size, font });
  }
  function tick(x, top, halfWidth) {
    const corner = { x: x - 0.6, y: height - top - 4 };
    page.drawLine({ start: { x: x - halfWidth, y: corner.y + 3 }, end: corner, thickness: 1.15 });
    page.drawLine({ start: corner, end: { x: x + halfWidth, y: corner.y + 8 }, thickness: 1.15 });
  }
  tick(role === 'buyer' ? 276.8 : 211.4, 91, 2.8);
  tick(role === 'buyer' ? 319 : 264, 440, 4.2);

  // Leave the printed signature prompt and the entire detachable certificate untouched.
  const png = await doc.embedPng(Buffer.from(signature.split(',')[1], 'base64'));
  const size = png.scaleToFit(62, 17);
  page.drawImage(png, { x: 502 - size.width / 2, y: height - 489.5 - size.height / 2, ...size });
  doc.setTitle(`지정관리 야생동물 ${role === 'buyer' ? '양수' : '양도'} 신고서 작성본`);
  doc.setAuthor('옹동2');
  doc.setSubject('별지 제31호의9서식 - 접수·신고 확인 전 작성본');
  return Buffer.from(await doc.save());
}
// No channel state, tokens or repository access inside the PDF worker.
if (parentPort && require.main===module) {
  parentPort.on('message', async ({id, operation, input}) => {
    try {
      if (operation==='validate') {
        await validateParty(input.party,input.role,input.options);
        parentPort.postMessage({id,ok:true});
      } else if (operation==='render') {
        const bytes=await render(input);
        parentPort.postMessage({id,ok:true,bytes});
      } else throw new Error('Unknown PDF operation');
    } catch (error) {
      // Only a controlled validation message may leave the worker.
      parentPort.postMessage({id,ok:false,validation:error.status===422?error.message:''});
    }
  });
} else {
  const run = require('./transfer-pdf-queue').createPdfQueue();
  module.exports = {
    render: record => run('render',record),
    validateParty: (party,role,options={}) => run('validate',{party,role,options})
  };
}
