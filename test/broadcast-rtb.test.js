'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{parseHTML}=require('linkedom');
const Preview=require('../public/broadcast-atelier-preview'),Layout=require('../public/broadcast-material-layout'),Mobile=require('../public/broadcast-mobile-renderer');
const id='material-rtb-signal';
function render(page,patch={}){
 const d=Preview.data(id),m={page,material:'rtb-signal',channel:d.channel,state:d.state,item:d.items[0],bids:d.items[0].bidLog,terms:['시작가 5만원','입찰단위 1만원'],note:d.items[0].note,progress:d.itemProgress,parents:[{url:'/test.jpg',name:'아틀라스',label:'부'}],...patch};
 return parseHTML('<html><body>'+Mobile.render(m)+'</body></html>').document;
}
test('RTB launch uses its own studio, genuine wordmark and date on every entry point',()=>{
 const c=Preview.resolve(id),d=Preview.data(id);
 assert.equal(c.material,'rtb-signal');assert.equal(c.layoutTheme,'native-studio');
 assert.equal(d.channel.shippingDefaults.deliverySchedule.auctionDate,'2026-12-15');
 assert.equal(d.channel.shortName,'RTB');
 for(const url of [c.background,c.thumbnail,'/assets/broadcast-materials/rtb-mark.webp','/assets/broadcast-materials/rtb-slate.webp']){
  assert.equal(fs.readFileSync(path.join(__dirname,'../public',url)).toString('ascii',8,12),'WEBP');
 }
 const one=render(1);
 assert.equal(one.querySelector('.rtb-mark').getAttribute('aria-label'),'RTB');
 assert.equal(one.querySelectorAll('.mob-host').length,2);
 assert.ok(one.querySelector('.mob-progress'));
 assert.ok(!one.querySelector('.mob-host-role'));
 assert.equal(render(1,{state:{}}).querySelectorAll('.mob-host').length,0);
 assert.equal(render(3,{summary:{kind:'vendor',rows:Array.from({length:5},(_,i)=>({name:'예시 '+i,total:50000}))}}).querySelectorAll('.mat-summary-vendor').length,5);
});
test('RTB P2 has separate anchors, concurrent notes and no duplicate price or invented buyer',()=>{
 const d=Preview.data(id),layout=Layout.defaults(id);
 assert.equal(layout['p2-info'].rightEdge,97.5);
 for(const key of ['p2-info','p2-bidders','p2-sold'])assert.equal(layout[key].autoWidth,true);
 assert.equal(Layout.resolve(id,{themeLayoutPlacements:{'material-clab-throne':{'p2-info':{x:4}}}})['p2-info'].x,71);
 const two=render(2,{priceEnabled:true});
 assert.equal(two.querySelectorAll('.mat-note-static>span').length,2);
 assert.ok(two.querySelector('.mob-parent')&&two.querySelector('.mob-count progress'));
 assert.ok(!two.querySelector('.mob-price,.mob-bid-rank'));
 assert.equal(two.querySelectorAll('.mat-bid-term').length,2);
 const sold=render(2,{soldEnabled:true,state:{...d.state,mode:'sold'},item:{...d.items[0],soldPrice:1230000,winnerAlias:'여러 글자의 이름 <script>',winnerPhone:'private',winnerName:'private'}});
 assert.equal(sold.querySelector('.mob-sold-winner').textContent,'여러 글자의 이름 <script>');
 assert.equal(sold.querySelector('.mob-sold-amount').textContent,'1,230,000원');
 assert.doesNotMatch(sold.body.innerHTML,/private|<script>/);
 assert.ok(!render(2,{soldEnabled:true,state:{mode:'sold'}}).querySelector('.mob-sold-winner'));
});
test('RTB P2 rotates all five public references with their own captions and keeps authored note lines',()=>{
 const {publicItem}=require('../platform-core'),Summary=require('../public/broadcast-summary'),Notes=require('../public/broadcast-item-notes');
 const roles=['sire','dam','sibling','hatchling'],labels=['부','모','동배','해츨링','메이팅'];
 const item=publicItem({id:'lot',name:'A01',status:'live',category:'헷100 아잔틱 릴리',note:'첫 줄. 설명\n둘째 줄\n셋째 줄',attributes:{
  morph_standard:'rtb-v1',broadcast_mating_photo_id:'mate',media:[{id:'mate',url:'/mating.webp'}],
  parents:roles.map(role=>({role,name:role==='sibling'?'':role,morph:'모프 <'+role+'>',media:[{url:'/'+role+'.webp'}]}))
 }});
 const parents=Summary.parentPhotos(item),note=Notes.itemText(item,{}, {preserveLines:true});
 assert.deepEqual(parents.map(p=>p.label),labels);
 for(const [i,label] of labels.entries()){
  const page=render(2,{item,parents,note,now:i*5000});
  const caption=page.querySelector('.mob-parent figcaption'),role=roles[i]||'mating';
  assert.equal(page.querySelector('.mob-parent img').getAttribute('src'),'/'+role+'.webp');
  assert.equal(caption.querySelector('span').textContent,label);
  assert.equal(caption.querySelector('small').textContent,(i+1)+' / 5');
  assert.equal(caption.querySelector('.rtb-parent-morph')?.textContent,roles[i]?'모프 <'+role+'>':undefined);
  assert.equal(caption.querySelector('.rtb-parent-morph')?.children.length||0,0);
  assert.deepEqual([...page.querySelectorAll('.mat-note-static>span')].map(e=>e.textContent),['헷100 아잔틱 릴리','첫 줄. 설명','둘째 줄','셋째 줄']);
 }
 const long={...parents[0],name:'가'.repeat(40),morph:'나'.repeat(60)};
 const compact=render(2,{item,parents:[long],now:0}).querySelector('.mob-parent figcaption.rtb-compact');
 assert.equal(compact.querySelector('strong').textContent,long.name);
 assert.equal(compact.querySelector('.rtb-parent-morph').textContent,long.morph);
 assert.equal(render(2,{item,parents,state:{page2ParentsOn:false}}).querySelector('.mob-parent'),null);
});
test('RTB P2 shows only the three cumulative public totals, independent of the current bid, lot or P3 settings',()=>{
 const buyerLeaders={amount:[{name:'봄<빛>',total:1280000,key:'private'},...['하루','별','제외'].map((name,i)=>({name,total:810000-i}))],count:[{name:'최다 횟수',count:5}]};
 const selector='[data-layout-slot="p2-buyer-amount"]';
 const layout=Layout.defaults(id);
 assert.equal(layout['p2-buyer-amount'].visible,true);
 assert.equal(Layout.defaults('material-graphite-glass')['p2-buyer-amount'],undefined);
 for(const mode of ['standby','live','sold']){
  const page=render(2,{buyerLeaders,state:{mode,page3BuyerRankingOn:false,page2BiddersOn:false},...(mode==='standby'?{item:null}:{})});
  const panel=page.querySelector(selector);
  assert.equal(panel.querySelector('h2').textContent,'실시간 누적 낙찰액');
  assert.equal(panel.querySelector('.rtb-rank'),null);
  assert.deepEqual([...panel.querySelectorAll('li')].map(row=>row.textContent),['봄<빛>128만원','하루81만원','별80.9999만원']);
  assert.doesNotMatch(panel.innerHTML,/private|최다 횟수|제외|<빛>/);
 }
 const compact=render(2,{buyerLeaders:{amount:[35000,30000,9500].map(total=>({name:'예시',total}))}});
 assert.deepEqual([...compact.querySelectorAll('.rtb-buyer-total')].map(row=>row.textContent),['3.5만원','3만원','0.95만원']);
 assert.equal(layout['p2-buyer-amount'].width,layout['p2-bidders'].width);
 assert.ok(!render(2,{buyerLeaders:{amount:[]}}).querySelector(selector));
 assert.ok(!render(2,{buyerLeaders,material:'oled-live'}).querySelector(selector));
 assert.ok(render(2,{editor:true}).querySelector(selector));
 assert.ok(!render(1,{buyerLeaders}).querySelector(selector));
 assert.ok(!render(3,{buyerLeaders}).querySelector(selector));
});
