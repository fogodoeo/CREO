'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),sharp=require('sharp');
async function main(){
 const dir=process.argv[2]?path.resolve(process.argv[2]):path.resolve(__dirname,'../outputs/transfer-document-review');await fs.mkdir(dir,{recursive:true});
 // Two synthetic test marks, never a real person's signature.
 async function mark(d) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="150"><path d="${d}" fill="none" stroke="black" stroke-width="6"/></svg>`;
  const bytes = await sharp(Buffer.from(svg)).trim().png().toBuffer();
  return 'data:image/png;base64,' + bytes.toString('base64');
 }
 const record = {
  role: 'buyer', item: { name: '가상 개체 A01' },
  parties: {
   vendor: { name: '가상출품업체', phone: '01000000001', address: '서울특별시 가상구 테스트로 10' },
   buyer: { name: '홍길동', phone: '01000000002', address: '경기도 가상시 테스트로 20' },
  },
  date: '2026-12-15', scientificName: 'Correlophus ciliatus', quantity: 1, purpose: '반려 사육', reason: '매매',
  signatures: { buyer: await mark('M35 100L100 35L70 110L170 65L135 120L260 40L230 110L400 70') },
 };
 const vendorRecord = {
  ...record, role: 'vendor', signatures: { vendor: await mark('M50 38L130 120L230 30L190 110L340 50L295 112L430 110') },
  parties: {
   ...record.parties,
   vendor: {
    name: '㈜ 가상크레스티드게코 사육연구센터 서울시 가상테스트지점',
    phone: '0200000001',
    address: '서울특별시 예시구 가상동 가상반려동물연구단지로 101-12, 가상반려동물사육연구협동조합 교육센터 별관 101동 1503호 (가상동, 테스트아파트)',
   },
  },
  purpose: '크레스티드게코 가정 내 반려동물 사육',
  reason: '반려동물 사육을 위한 크레스티드게코 한 마리 매매 계약',
 };
 const {render}=require('../transfer-pdf');
 await fs.writeFile(path.join(dir,'example-buyer.pdf'),await render(record));
 await fs.writeFile(path.join(dir,'example-vendor-long.pdf'),await render(vendorRecord));
 console.log('Synthetic transfer PDFs saved in', dir);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
