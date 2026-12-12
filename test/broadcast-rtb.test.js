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
test('RTB P2 shows only the three cumulative public totals, independent of the current bid, lot or P3 settings',()=>{
 const buyerLeaders={amount:[{name:'봄<빛>',total:1280000,key:'private'},...['하루','별','제외'].map((name,i)=>({name,total:810000-i}))],count:[{name:'최다 횟수',count:5}]};
 const selector='[data-layout-slot="p2-buyer-amount"]';
 const layout=Layout.defaults(id);
 assert.equal(layout['p2-buyer-amount'].visible,true);
 assert.equal(Layout.defaults('material-graphite-glass')['p2-buyer-amount'],undefined);
 for(const mode of ['standby','live','sold']){
  const page=render(2,{buyerLeaders,state:{mode,page3BuyerRankingOn:false,page2BiddersOn:false},...(mode==='standby'?{item:null}:{})});
  const panel=page.querySelector(selector);
  assert.deepEqual([...panel.querySelectorAll('li')].map(row=>row.textContent),['1봄<빛>128만원','2하루81만원','3별80.9999만원']);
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
