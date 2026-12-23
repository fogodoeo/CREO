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
 assert.match(doc.querySelector('.mob-progress-head').textContent,/완료5 \/ 50/);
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
 assert.equal(doc.querySelector('.mob-count .mat-count-head').textContent,'전국크레대자랑 5/50');
 assert.deepEqual([...doc.querySelectorAll('.rtb-buyer-name')].map(x=>x.textContent),['한강','&달빛','<새벽>']);
 assert.equal(doc.querySelector('.rtb-live-lead strong').textContent,'200');
 assert.equal(doc.querySelector('.mob-bid-name').textContent,'입찰별명');
 assert.doesNotMatch(doc.querySelector('.rtb-standings').textContent,/PRIVATE|낙찰자/);
 assert.equal(view(2,{...props,vendorLeaders:null}).querySelector('.rtb-buyers'),null);
 const muted=view(2,{...props,state:{page2BuyerAmountOn:false,page2BidTermsOn:false}});
 assert.ok(muted.querySelector('[data-rtb-rank-off][data-rtb-terms-off]'));
});
test('one P2 placement rotates the completed count with valid terms without resetting on bids',()=>{
 const live={state:{mode:'live'},progress:{mode:'remaining',current:34,total:50,completed:26},terms:['시작가 500만원','입찰단위 5만원']};
 const page=view(2,{...live,bids:[{name:'푸른 숲',amount:30}]});
 const count=page.querySelector('.gala-count[data-switching]');
 assert.equal(count.dataset.layoutSlot,'p2-progress');
 assert.equal(count.querySelector('.mat-count-head').textContent,'전국크레대자랑 26/50');
 assert.equal(count.dataset.countMode,'completed');
 assert.equal(count.querySelector('strong').getAttribute('aria-label'),'완료된 개체 26 / 50');
 assert.deepEqual([...count.querySelectorAll('.gala-term')].map(e=>e.textContent),['시작가 500','입찰단위 5']);
 assert.equal(page.querySelector('.mob-bid-value').textContent,'30만원');
 for(const el of ['.mat-count-head','.gala-terms','.mob-bid-value'])assert.equal(page.querySelector(el).dataset.nativeFit,'rail');
 assert.equal(page.querySelector('.mob-bid-name').getAttribute('title'),'푸른 숲');
 assert.equal(page.querySelector('[data-layout-slot="p2-bid-terms"]'),null);
 const next=view(2,{...live,bids:[{name:'새 입찰',amount:1234.5}]});
 assert.equal(next.querySelector('.gala-count').outerHTML,count.outerHTML);
 assert.equal(next.querySelector('.mob-bid-value').textContent,'1,234.5만원');
 for(const patch of [{terms:[]},{terms:['입찰단위 만원']},{state:{mode:'sold'}},{state:{mode:'live',quizOn:true}},{state:{mode:'live',page2BidTermsOn:false}},{item:null}]){
  const other=view(2,{...live,...patch});
  assert.equal(other.querySelector('.gala-pricing,[data-switching]'),null);
  assert.ok(other.querySelector('.mat-count-head'));
 }
 const only=view(2,{...live,state:{mode:'live',page2ProgressOn:false},terms:['시작가 1,200.5만원','입찰단위 만원']});
 assert.equal(only.querySelector('.gala-pricing').textContent,'시작가 1,200.5');
 assert.equal(only.querySelector('.mat-count-head,[data-switching]'),null);
 assert.equal(view(2,{...live,state:{mode:'live',page2ProgressOn:false,page2BidTermsOn:false}}).querySelector('.gala-count'),null);
});
test('gala P1 and P2 start at zero, track the progress bar and finish at the specimen total',()=>{
 for(const completed of [0,1,48]){
  const first=view(1,{progress:{mode:'remaining',total:48,current:37,completed,remaining:48-completed}});
  assert.equal(first.querySelector('.mob-progress-head').textContent,'완료'+completed+' / 48');
  assert.equal(first.querySelector('.mob-progress').dataset.countMode,'completed');
  assert.equal(first.querySelector('.mob-progress progress').getAttribute('value'),String(completed));
  const doc=view(2,{progress:{mode:'remaining',total:48,current:37,completed,remaining:48-completed}});
  assert.equal(doc.querySelector('.gala-count strong').textContent,completed+'/48');
  assert.equal(doc.querySelector('.gala-count progress').getAttribute('value'),String(completed));
 }
});
test('the parent caption belongs to its own picture, and the specimen never airs',()=>{
 const photos=['부','모','동배','해츨링','메이팅'].map((label,i)=>({label,role:['sire','dam','sibling','hatchling','mating'][i],name:'이름'+i,url:'/reference'+i+'.png',morph:'정보 <'+i+'>'}));
 for(const [i,p]of photos.entries()){
  const doc=view(2,{item:{name:'A34',photoUrl:'/review-only.png'},parents:photos,now:5000*i,
   state:{mode:'live',page2PhotoOn:true,page2InfoOn:i!==1}});
  const frame=doc.querySelector('.mob-parent figure');
  assert.equal(frame.querySelector('img').getAttribute('src'),p.url);
  assert.equal(frame.querySelector('figcaption .gala-lineage').textContent,p.label+' '+p.name);
  assert.equal(frame.querySelector('figcaption .gala-detail').textContent,p.morph);
  assert.equal(frame.querySelector('.gala-photo-count').textContent,(i+1)+'/5');
  assert.equal(doc.querySelector('.mob-info .gala-lineage,.mob-item-photo,[src="/review-only.png"]'),null);
 }
});
test('only a visible public reference moves an active sponsor to the left. Both editor scenarios are local',()=>{
 const left='p2-banner',right='p2-solo-banner',base=Layout.defaults(id);
 assert.ok(base[right].x>base['p2-buyer-amount'].x+base['p2-buyer-amount'].width);
 const parents=[{role:'sire',label:'부',url:'/sire.webp'}];
 function check(key,{state,...opts}={}){
  const doc=view(2,{parents,state:{mode:'live',page2BannerOn:true,...state},assets:[{id:'one',kind:'banner',page:'2',imageUrl:'/sponsor.mp4'}],...opts});
  assert.equal(doc.querySelectorAll('.mob-banner').length,1);
  assert.equal(doc.querySelector('.mob-banner').dataset.layoutSlot,key);
  assert.equal(doc.querySelector('.mob-banner video').getAttribute('src'),'/sponsor.mp4');
  assert.equal(!!doc.querySelector('.mob-parent img'),key===left);
 }
 check(left);
 check(left,{state:{page2ParentRole:'sire'}});
 check(right,{state:{page2ParentRole:'dam'}});
 check(right,{state:{page2ParentsOn:false}});
 check(right,{state:{layoutPlacements:{'p2-parents':{visible:false}}}});
 check(right,{parents:[]});check(right,{parents:[{url:'javascript:void(0)'}]});check(right,{item:null});
 check(left,{editor:true,referencePreview:'family',parents:[]});
 check(right,{editor:true,referencePreview:'solo'});
 check(right,{editor:false,referencePreview:'family',parents:[]});
 check(left,{editor:false,referencePreview:'solo'});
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
