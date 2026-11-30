'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const Mark=require('../public/broadcast-vendor-mark'),Native=require('../public/broadcast-native-renderer');
const assets=[{kind:'vendor',targetName:'크레용',imageUrl:'/logos/creyon.webp'},{kind:'vendor',targetName:'크레용 대구본점',imageUrl:'/logos/daegu.webp',vendorId:'daegu'}];
test('vendor mark only resolves the current vendor, with explicit item URL taking precedence',()=>{
 assert.equal(Mark.resolve({vendorName:'크레용 대구본점',vendorLogoUrl:'/logos/direct.webp'},assets),'/logos/direct.webp');
 assert.equal(Mark.resolve({vendorId:'daegu',vendorName:'별칭'},assets),'/logos/daegu.webp');
 assert.equal(Mark.resolve({vendorName:'크레용 대구본점'},assets),'/logos/daegu.webp');
 assert.equal(Mark.resolve({vendorName:'크레용 서울점'},assets),'');
 assert.equal(Mark.resolve({vendorId:'another-company',vendorName:'크레용 대구본점'},assets),'');
 assert.equal(Mark.resolve({},assets),'');
 assert.equal(Mark.resolve({vendorName:'크레용'},[...assets,{...assets[0],imageUrl:'/duplicate.webp'}]),'');
});
test('vendor mark rejects executable and protocol-relative URLs and escapes labels',()=>{
 for(const vendorLogoUrl of ['javascript:alert(1)','data:image/svg+xml,x','//foreign.test/x','/\\foreign.test/x','https://example.test/\nlogo'])assert.equal(Mark.markup({vendorLogoUrl}),'');
 const doc=parseHTML(Mark.markup({vendorLogoUrl:'/logo.webp?q="test"',vendorName:'<script>"'})).document;
 assert.equal(doc.querySelector('img').getAttribute('src'),'/logo.webp?q="test"');assert.equal(doc.querySelector('img').getAttribute('alt'),'<script>" 로고');assert.equal(doc.querySelector('script'),null);
});
test('square size is driven by primary content and capped independently from long notes',()=>{
 assert.equal(Mark.sizeFor(118),118);assert.equal(Mark.sizeFor(900),180);assert.equal(Mark.sizeFor(900,1.9),342);assert.equal(Mark.sizeFor(300,.5),90);assert.equal(Mark.sizeFor(0),0);
});
test('native P2 logo follows current item and excludes the note from its sizing reference',()=>{
 const state={mode:'live'},item={name:'A01',vendorName:'크레용 대구본점',vendorLogoUrl:'/logos/daegu.webp'},model={page:2,state,item,assets,traits:[{text:'암컷'},{text:'23g'}],note:'긴 비고 '.repeat(50)};
 const doc=parseHTML(Native.render(model)).document,copy=doc.querySelector('.p2-vendor-copy');
 assert.ok(copy);assert.match(copy.textContent,/A01.*크레용 대구본점.*암컷.*23g/);assert.equal(copy.querySelector('.native-note'),null);assert.equal(doc.querySelector('.p2-vendor-mark img').getAttribute('src'),'/logos/daegu.webp');
 const next=parseHTML(Native.render({...model,item:{name:'B01',vendorName:'다른 업체',vendorLogoUrl:'/logos/next.webp'}})).document;assert.equal(next.querySelector('.p2-vendor-mark img').getAttribute('src'),'/logos/next.webp');assert.doesNotMatch(next.querySelector('.native-info').textContent,/크레용/);
 for(const patch of [{state:{page2VendorTagOn:false}},{item:{name:'B01',vendorName:'미등록'}},{state:{page2InfoOn:false}}])assert.equal(parseHTML(Native.render({...model,...patch})).document.querySelector('.p2-vendor-mark'),null);
});
test('national P2 primary two rows share the mark while notes keep their own right-aligned surface',()=>{
 const source=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8'),functions=source.slice(source.indexOf('function pageTwoInfoTraits('),source.indexOf('function pageTwoParents('));
 const context=vm.createContext({CreoBroadcastItemNotes:require('../public/broadcast-item-notes'),CreoAuctionContract:require('../public/auction-contract'),esc:String});vm.runInContext(functions,context);
 const item={name:'E02',vendorName:'현재 업체',attributes:{checklist:'gender:F|weight:40'},note:'긴 비고 '.repeat(20)},mark=Mark.markup({...item,vendorLogoUrl:'/logo.webp'});
 const doc=parseHTML(context.pageTwoInlineInfo(item,'<span class="vendor-tag">현재 업체</span>',true,true,false,{},true,mark)).document;
 assert.match(doc.querySelector('.p2-vendor-copy').textContent,/E02.*현재 업체.*암컷.*40g/);assert.equal(doc.querySelector('.p2-vendor-copy .broadcast-item-note'),null);assert.ok(doc.querySelector('.national-item-detail .broadcast-item-note'));
 assert.equal(parseHTML(context.pageTwoInlineInfo(item,'',true,true)).document.querySelector('.p2-vendor-identity'),null,'missing mark preserves existing markup');
});
