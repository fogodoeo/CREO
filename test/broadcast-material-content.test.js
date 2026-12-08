const test=require('node:test'),assert=require('node:assert/strict');
const Content=require('../public/broadcast-material-content');
const Layout=require('../public/broadcast-material-layout');
const Mobile=require('../public/broadcast-mobile-renderer');
const {parseHTML}=require('linkedom');

test('bidder width grows from the saved width but stops at the camera and viewport bounds',()=>{
 assert.deepEqual(Content.bidWidthLimits(1920),{base:355.2,ceiling:576});
 assert.deepEqual(Content.bidWidthLimits(1920,3.5,24),{base:460.8,ceiling:576});
 assert.deepEqual(Content.bidWidthLimits(1280,3.5,24),{base:307.2,ceiling:384});
 assert.deepEqual(Content.bidWidthLimits(1920,80,24),{base:326.4,ceiling:326.4});
});

test('material names keep full escaped text without font fitting while amounts still fit',()=>{
 const name='가상 긴 입찰자 <이름> "테스트"',model={page:2,channel:{},state:{},item:{id:'one',name:'A01'},bids:[{name,amount:12345}]};
 const material=parseHTML(Mobile.render({...model,material:'oled-live'})).document;
 const element=material.querySelector('.mob-bid-name');assert.equal(element.textContent,name);assert.equal(element.getAttribute('title'),name);assert.equal(element.hasAttribute('data-native-fit'),false);
 assert.equal(material.querySelector('.mob-bid-value').getAttribute('data-native-fit'),'box');
 assert.equal(parseHTML(Mobile.render({...model,mobile:Mobile.kinds[0]})).document.querySelector('.mob-bid-name').getAttribute('data-native-fit'),'box');
});
test('legacy note pages preserve all Unicode code points and explicit lines',()=>{
 for(const value of ['가'.repeat(98),'첫째\n둘째\n셋째\n넷째\n다섯째','🦎'.repeat(82),'색상 확인\n'+('먹이 반응 좋음 '.repeat(7))]){
  const pages=Content.notePages(value);assert.equal(pages.join(''),value);
  for(const page of pages){assert.ok(Array.from(page).length<=40);assert.ok(page.split('\n').length<=3);}
 }
 assert.deepEqual(Content.notePages(' \n '),[]);
});
test('default or position-only material placement grows naturally; explicit sizes fit',()=>{
 const base=Layout.defaults('material-cinema-scarlet')['p2-info'];
 assert.equal(Content.flow('cinema-scarlet').mode,'auto');
 assert.equal(Content.flow('cinema-scarlet',{layoutPlacements:{'p2-info':{...base,y:10,rightEdge:95}}}).mode,'auto');
 assert.equal(Content.flow('cinema-scarlet',{layoutPlacements:{'p2-info':{...base,height:30}}}).mode,'manual');
 assert.equal(Content.flow('cinema-scarlet',{layoutPlacements:{'p2-info':{...base,height:30,autoWidth:true}}}).mode,'auto');
 assert.equal(Content.flow('cinema-scarlet',{themeLayoutPlacements:{'material-cinema-scarlet':{'p2-info':{...base,width:38}}}}).mode,'manual');
});
test('all note sentences remain visible at once without timed page changes',()=>{
 const note='2025.04.12 출생. 3.5g 입니다. 먹이 반응 좋음.';
 const model={material:'cinema-scarlet',page:2,channel:{},state:{page2BiddersOn:false,page2VendorLogoOn:false},item:{id:'one',name:'A01',vendorName:'업체'},note,traits:[]};
 const before=Mobile.render({...model,now:0});
 for(const n of [0,1,2,3]){
  const html=Mobile.render({...model,now:n*6000});assert.equal(html,before);
  for(const part of Content.noteLines(note))assert.ok(html.includes(`<span>${part}</span>`));
  assert.ok(!html.includes('mat-note-page'));
 }
 assert.equal(model.note,note);
});
test('sentence layout preserves decimals, dotted dates and explicit newlines',()=>{
 assert.deepEqual(Content.noteLines('2025.04.12 출생. 3.5g 입니다.\n먹이 반응 좋음.'),['2025.04.12 출생.','3.5g 입니다.','먹이 반응 좋음.']);
 assert.deepEqual(Content.noteLines('  \n '),[]);
 assert.deepEqual(Content.noteLines('좋음.확인 완료.'),['좋음.','확인 완료.']);
});
test('blank vendor, traits and notes leave no empty plate',()=>{
 const html=Mobile.render({material:'cinema-scarlet',page:2,channel:{},state:{page2BiddersOn:false,page2VendorLogoOn:false},item:{id:'one',name:'A01',vendorName:'  '},note:' \n ',traits:[{text:' '}]});
 assert.ok(!html.includes('class="mob-vendor"'));assert.ok(!html.includes('class="mob-traits"'));assert.ok(!html.includes('class="mob-note"'));
});
test('material bid header preserves pricing values and omits absent terms',()=>{
 const model={material:'oled-live',page:2,channel:{},state:{page2VendorLogoOn:false},item:{id:'one',name:'A01'},bids:[],terms:['시작가 12,345.6789만원','입찰단위 0.5만원']};
 const html=Mobile.render(model);
 assert.ok(!html.includes('현재 입찰'));
 for(const value of ['시작가','12,345.6789만원','입찰단위','0.5만원'])assert.ok(html.includes('>'+value+'<'));
 assert.ok(!Mobile.render({...model,terms:[]}).includes('class="mob-bids-head'));
});

test('material bidder cards retain only three complete names and amounts across updates',()=>{
 const bids=[{name:'첫 번째 긴 입찰자 이름',amount:12345.6789},{name:'둘째',amount:500},{name:'셋째',amount:50},{name:'넷째',amount:5}],before=structuredClone(bids);
 const model={material:'oled-live',page:2,channel:{},state:{page2VendorLogoOn:false},item:{id:'one',name:'A01'},terms:['입찰단위 만원']};
 for(const count of [0,1,2,3,4]){
  const html=Mobile.render({...model,bids:bids.slice(0,count)});
  assert.equal((html.match(/class="mob-bid-row"/g)||[]).length,Math.min(3,count));
  assert.ok(html.includes('>입찰단위<')&&html.includes('>만원<'));
  if(count)assert.ok(html.includes('첫 번째 긴 입찰자 이름')&&html.includes('123,456,789'));
  assert.ok(!html.includes('넷째'));
 }
 assert.deepEqual(bids,before);
 assert.ok(!Mobile.render({...model,item:null,bids:[]}).includes('mob-bid-row'));
});
