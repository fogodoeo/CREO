'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseHTML}=require('linkedom');
const Preview=require('../public/broadcast-atelier-preview');
const Mobile=require('../public/broadcast-mobile-renderer');
const Layout=require('../public/broadcast-material-layout');
const id='material-grand-palace';
function view(page,patch={}){
 const data=Preview.data(id,new URLSearchParams({page:String(page)}));
 // The live renderer resolves the common layout before constructing its view model.
 const model={...data,channel:{...data.channel,broadcastTheme:'native-studio'},variant:id,
  page,material:Preview.resolve(id).material,progress:data.itemProgress,item:data.items[0],...patch};
 return parseHTML(Mobile.render(model)).document;
}
test('gala title, two hosts and full draw count survive native-studio normalization',()=>{
 const doc=view(1);
 assert.equal(doc.querySelector('.gala-brand').getAttribute('aria-label'),'전국 크레大자랑');
 assert.deepEqual([...doc.querySelectorAll('.mob-host-name')].map(x=>x.textContent),['김동욱','해치랩스튜디오']);
 assert.equal(doc.querySelector('.rtb-mast'),null);
 assert.match(doc.querySelector('.mob-progress-head').textContent,/남음45 \/ 50/);
 assert.equal(view(1,{progress:{mode:'remaining',total:0}}).querySelector('.gala-idle').textContent,'추첨 대기');
 const lay=Layout.resolve(id,{themeLayoutPlacements:{'material-rtb-signal':{'p2-progress':{visible:false}}}});
 assert.equal(lay['p2-progress'].visible,true);
 assert.ok(lay['p2-banner'].x+lay['p2-banner'].width<lay['p2-buyer-amount'].x);
 assert.ok(lay['p2-parents'].x>lay['p2-buyer-amount'].x+lay['p2-buyer-amount'].width);
});
test('gala P2 displays only the top three vendors, keeps the bidder separate and respects switches',()=>{
 const vendorLeaders={amount:['한강','&달빛','<새벽>','은하수'].map((name,i)=>({name,total:2000000-i*100000,provisional:!i}))};
 const props={vendorLeaders,buyerLeaders:{amount:[{name:'PRIVATE',total:888888}]},bids:[{name:'입찰별명',amount:200}]};
 const doc=view(2,props);
 assert.equal(doc.querySelector('.mob-count').textContent.includes('남음45 / 50'),true);
 assert.deepEqual([...doc.querySelectorAll('.rtb-buyer-name')].map(x=>x.textContent),['한강','&달빛','<새벽>']);
 assert.equal(doc.querySelector('.rtb-live-lead strong').textContent,'200');
 assert.equal(doc.querySelector('.mob-bid-name').textContent,'입찰별명');
 assert.doesNotMatch(doc.querySelector('.rtb-standings').textContent,/PRIVATE|낙찰자/);
 assert.equal(view(2,{...props,vendorLeaders:null}).querySelector('.rtb-buyers'),null);
 const muted=view(2,{...props,state:{page2BuyerAmountOn:false,page2BidTermsOn:false}});
 assert.ok(muted.querySelector('[data-rtb-rank-off][data-rtb-terms-off]'));
});
test('gala P3 uses page offsets, switches ranking identity, and preserves quiz and blank states',()=>{
 const summary={kind:'vendor',offset:5,page:2,pages:3,rows:[{name:'한강',total:340000}]};
 const doc=view(3,{summary});
 assert.equal(doc.querySelector('.gala-number').textContent,'6');
 assert.equal(doc.querySelector('.gala-pages').textContent,'2 / 3');
 assert.equal(doc.querySelector('.gala-board h1').textContent,'업체별 낙찰액');
 assert.match(view(3,{summary:{...summary,kind:'buyer'}}).querySelector('.gala-board h1').textContent,/낙찰자/);
 assert.ok(view(3,{summary:{...summary,rows:[]}}).querySelector('.gala-empty'));
 assert.ok(view(3,{state:{quizOn:true,quizStatus:'open'}}).querySelector('.mob-quiz'));
 assert.equal(view(3,{summary,state:{page3On:false}}).querySelector('.gala-board'),null);
});
