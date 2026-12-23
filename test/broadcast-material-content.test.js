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

test('gala bidder clears the ranking label at 400% without changing saved placement or shrinking the name',()=>{
 const {document}=parseHTML(`<html><body data-broadcast-material="rtb-signal" data-broadcast-variant="material-grand-palace">
  <div class="mob-scene" data-mobile-page="2">
   <div data-material-bid-block="1" data-bid-dense="2" data-bid-condensed="1"
        style="--layout-y:76.28%;--layout-font-scale:4"><div class="mob-bid-row"></div></div>
   <div class="rtb-buyers" style="--layout-width:54.4%"><span class="gala-vendor-label"></span></div>
   <div class="mob-ticker"></div>
  </div></body></html>`);
 const scene=document.querySelector('.mob-scene'),block=scene.querySelector('[data-material-bid-block]');
 const ranks=scene.querySelector('.rtb-buyers');
 Object.assign(scene,{clientWidth:1920,clientHeight:1080});
 Object.assign(block,{offsetLeft:442,offsetTop:824,offsetWidth:1038,offsetHeight:214});
 Object.assign(ranks,{offsetLeft:438,offsetTop:883,offsetWidth:1044,offsetHeight:121});
 Object.assign(ranks.firstElementChild,{offsetLeft:0,offsetTop:-27,offsetWidth:220,offsetHeight:45});
 Object.assign(scene.querySelector('.mob-ticker'),{offsetTop:1006,offsetHeight:74});
 const verify=(top)=>{
  Content.prepare(scene);
  assert.equal(block.style.getPropertyValue('--gala-bid-top'),top+'px');
  assert.equal(block.style.getPropertyValue('--layout-y'),'76.28%');
  assert.equal(block.style.getPropertyValue('--layout-font-scale'),'4');
  assert.equal(block.dataset.bidDense,undefined);
  assert.equal(block.dataset.bidCondensed,undefined);
 };
 verify(883-27-8-214);
 assert.equal(block.dataset.galaBid,'1');
 // The narrower waiting panel fits alongside the label.
 block.firstElementChild.remove();
 Object.assign(block,{offsetLeft:775,offsetWidth:372,offsetHeight:68});
 verify(883-8-68);
 assert.equal(block.dataset.galaBid,undefined);
 ranks.dataset.layoutHidden='1';
 verify(1006-8-68);
});

test('material names keep full escaped text without font fitting while amounts still fit',()=>{
 const name='가상 긴 입찰자 <이름> "테스트"',model={page:2,channel:{},state:{},item:{id:'one',name:'A01'},bids:[{name,amount:12345}]};
 const material=parseHTML(Mobile.render({...model,material:'oled-live'})).document;
 const element=material.querySelector('.mob-bid-name');assert.equal(element.textContent,name);assert.equal(element.getAttribute('title'),name);assert.equal(element.hasAttribute('data-native-fit'),false);
 assert.equal(material.querySelector('.mob-bid-value').getAttribute('data-native-fit'),'box');
 assert.equal(parseHTML(Mobile.render({...model,mobile:Mobile.kinds[0]})).document.querySelector('.mob-bid-name').getAttribute('data-native-fit'),'box');
});
test('only the confirmed public alias appears as the sold winner, never a high bidder or legal name',()=>{
 const alias='크레손님 <금빛> "별명" '+('가'.repeat(30));
 const model={page:2,material:'oled-live',state:{mode:'sold'},channel:{},item:{id:'one',name:'A01',vendorName:'판매 업체',soldPrice:987654321,winnerName:'비공개 실명',winnerAlias:alias},bids:[{name:'첫번째 입찰자',amount:100}],soldEnabled:true};
 const sold=overrides=>parseHTML(Mobile.render({...model,...overrides})).document.querySelector('.mob-sold');
 const result=sold();
 assert.equal(result.querySelector('.mob-sold-winner').textContent,alias);
 assert.equal(result.querySelector('.mob-sold-winner').hasAttribute('data-native-fit'),false);
 assert.equal(result.querySelector('.mob-sold-amount').textContent,'987,654,321원');
 assert.equal(result.querySelector('p').textContent,'판매 업체');
 assert.doesNotMatch(result.textContent,/비공개 실명|첫번째 입찰자/);
 const missing=sold({item:{...model.item,winnerAlias:'  ',vendorName:' '}});
 assert.equal(missing.querySelector('.mob-sold-winner,p'),null);
 assert.doesNotMatch(missing.textContent,/비공개 실명|첫번째 입찰자/);
 assert.equal(sold({state:{mode:'sold',page2SoldOn:false}}),null);
 assert.equal(sold({state:{mode:'live'}}),null);
});
test('editor moves, font reloads and resolution changes update adaptive bounds without changing saved placements',()=>{
 const source='<html><body data-broadcast-material="oled-live"><main><section class="mob-scene" data-mobile-page="2"><div data-material-bid-block="1"></div></section></main></body></html>';
 const {document}=parseHTML(source),stage=document.querySelector('main'),scene=document.querySelector('section'),rail=document.querySelector('div');
 Object.assign(scene,{clientWidth:1920,clientHeight:1080});
 Content.prepare(stage);
 assert.equal(scene.style.getPropertyValue('--mat-p2-scale'),'1');
 assert.equal(rail.style.getPropertyValue('--mat-bids-min'),'18.5%');
 assert.equal(rail.style.getPropertyValue('--mat-bids-max'),'30%');
 rail.style.setProperty('--layout-x','80%');rail.style.setProperty('--layout-width','24%');
 Object.assign(scene,{clientWidth:1280,clientHeight:720});
 Content.prepare(rail);
 assert.equal(Number(scene.style.getPropertyValue('--mat-p2-scale')),2/3);
 assert.equal(rail.style.getPropertyValue('--mat-bids-min'),'17%');
 assert.equal(rail.style.getPropertyValue('--mat-bids-max'),'17%');
 assert.equal(rail.style.getPropertyValue('--layout-width'),'24%');
 rail.style.setProperty('--layout-x','5%');Content.prepare(rail);
 assert.equal(rail.style.getPropertyValue('--mat-bids-min'),'24%');
 assert.equal(rail.style.getPropertyValue('--mat-bids-max'),'30%');
});
test('a crowded right lane puts the automatic logo alongside the photo then restores it for the next lot',()=>{
 const defaultLogo={x:87,y:39,width:10.5,height:16},parent={x:76.5,y:61,width:21,height:29};
 const info={x:62.5,y:3,width:35,height:52};
 const dock=Content.logoDock(defaultLogo,info,parent,91);
 assert.ok(dock.x>60&&dock.x+defaultLogo.width<parent.x);
 assert.equal(dock.y+dock.height,90);
 assert.equal(dock.height,16);
 assert.deepEqual(Content.logoDock(defaultLogo,{...info,height:20},parent,91),{x:87,y:39,height:16});
 assert.equal(Content.logoDock(defaultLogo,info,null,91).x,87);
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
 assert.deepEqual(Content.noteLines('확인...2025.04.12 부화.3.5g'),['확인...','2025.04.12 부화.','3.5g']);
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
