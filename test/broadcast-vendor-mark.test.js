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
test('independent logo has its own slot, on switch and image opacity including zero',()=>{
 const item={vendorName:'현재 업체',vendorLogoUrl:'/logo.webp'};
 for(const [value,expected]of [[undefined,'1'],['','1'],['  ','1'],[0,'0'],[45,'0.45'],[100,'1'],[-20,'0'],[150,'1'],['invalid','1']]){
  const state={page2InfoOn:false,page2VendorTagOn:false,page2VendorLogoOpacity:value},before=JSON.stringify(state);
  const doc=parseHTML(Mark.slot(item,[],state,'native-slot')).document,slot=doc.querySelector('[data-layout-slot="p2-vendor-logo"]');
  assert.ok(slot.classList.contains('native-slot'));assert.equal(slot.querySelector('img').style.opacity,expected);assert.equal(slot.style.opacity,undefined);assert.equal(JSON.stringify(state),before);
 }
 assert.equal(Mark.slot(item,[],{page2VendorLogoOn:false}),'');assert.equal(Mark.slot(null,assets),'');assert.equal(Mark.slot({vendorName:'미등록'},assets),'');
});
test('native P2 logo follows the current item in a separate slot and leaves information markup unchanged',()=>{
 const state={mode:'live'},item={name:'A01',vendorName:'크레용 대구본점',vendorLogoUrl:'/logos/daegu.webp'},model={page:2,state,item,assets,traits:[{text:'암컷'},{text:'23g'}],note:'긴 비고 '.repeat(50)};
 const doc=parseHTML(Native.render(model)).document,info=doc.querySelector('.native-info'),logo=doc.querySelector('[data-layout-slot="p2-vendor-logo"]');
 assert.match(info.textContent,/A01.*크레용 대구본점.*암컷.*23g/);assert.equal(info.querySelector('.p2-vendor-mark'),null);assert.equal(logo.querySelector('img').getAttribute('src'),'/logos/daegu.webp');assert.equal(logo.parentElement,info.parentElement);assert.equal(doc.querySelector('.p2-vendor-identity'),null);
 assert.equal(info.outerHTML,parseHTML(Native.render({...model,state:{page2VendorLogoOn:false}})).document.querySelector('.native-info').outerHTML);
 const next=parseHTML(Native.render({...model,item:{name:'B01',vendorName:'다른 업체',vendorLogoUrl:'/logos/next.webp'}})).document;assert.equal(next.querySelector('.p2-vendor-mark img').getAttribute('src'),'/logos/next.webp');assert.doesNotMatch(next.querySelector('.native-info').textContent,/크레용/);
 for(const state of [{page2VendorTagOn:false},{page2InfoOn:false},{page2InfoOn:false,page2VendorTagOn:false}])assert.ok(parseHTML(Native.render({...model,state})).document.querySelector('[data-layout-slot="p2-vendor-logo"]'));
 for(const patch of [{state:{page2VendorLogoOn:false}},{item:{name:'B01',vendorName:'미등록'}},{item:null,editor:true}])assert.equal(parseHTML(Native.render({...model,...patch})).document.querySelector('[data-layout-slot="p2-vendor-logo"]'),null);
});
test('national P2 keeps its text and right-aligned note independent from the logo layer',()=>{
 const source=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8'),functions=source.slice(source.indexOf('function pageTwoInfoTraits('),source.indexOf('function pageTwoParents('));
 const context=vm.createContext({CreoBroadcastItemNotes:require('../public/broadcast-item-notes'),CreoAuctionContract:require('../public/auction-contract'),esc:String});vm.runInContext(functions,context);
 const item={name:'E02',vendorName:'현재 업체',vendorLogoUrl:'/logo.webp',attributes:{checklist:'gender:F|weight:40'},note:'긴 비고 '.repeat(20)};
 const doc=parseHTML(context.pageTwoInlineInfo(item,'<span class="vendor-tag">현재 업체</span>',true,true,false,{},true)+Mark.slot(item)).document;
 assert.match(doc.querySelector('.item-copy').textContent,/E02.*현재 업체.*암컷.*40g/);assert.equal(doc.querySelector('.item-copy .p2-vendor-mark'),null);assert.ok(doc.querySelector('.national-item-detail .broadcast-item-note'));assert.ok(doc.querySelector('[data-layout-slot="p2-vendor-logo"]'));
 assert.equal(doc.querySelector('.p2-vendor-identity'),null);
});
test('failed logo removes only its independent slot and repeated hydration preserves loaded DOM',()=>{
 const {document,window}=parseHTML('<div id="stage"><div data-layout-slot="p2-info">현재 정보</div>'+Mark.slot({vendorLogoUrl:'/failed-slot-test.webp'})+'</div>'),stage=document.getElementById('stage'),img=stage.querySelector('img'),info=stage.firstElementChild;
 Mark.hydrate(stage);Mark.hydrate(stage);assert.equal(stage.querySelector('img'),img);assert.equal(stage.firstElementChild,info);
 img.dispatchEvent(new window.Event('error',{bubbles:true}));assert.equal(stage.querySelector('[data-layout-slot="p2-vendor-logo"]'),null);assert.equal(stage.firstElementChild,info);assert.equal(info.textContent,'현재 정보');assert.equal(Mark.slot({vendorLogoUrl:'/failed-slot-test.webp'}),'');Mark.release(stage);
});
test('an image that failed before hydration leaves no stale editor slot',()=>{
 const {document}=parseHTML('<div id="stage">'+Mark.slot({vendorLogoUrl:'/already-failed-slot-test.webp'})+'</div>'),stage=document.getElementById('stage'),img=stage.querySelector('img');
 Object.defineProperties(img,{complete:{value:true},naturalWidth:{value:0}});Mark.hydrate(stage);assert.equal(stage.children.length,0);Mark.release(stage);
});
