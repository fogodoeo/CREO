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
test('RTB only the chosen relative can air and switching photos leaves ordinary auctions alone',()=>{
 const parents=['sire','dam','sibling','hatchling','mating'].map((role,index)=>({role,label:['부','모','동배','해츨링','메이팅'][index],name:role,url:'/'+role+'.webp',morph:'생후 한 달'}));
 for(const row of parents){
  const state={page2ParentRole:row.role};
  for(const now of [0,5001,11000]){
   const d=render(2,{parents,state,now});
   assert.equal(d.querySelector('.mob-parent img').getAttribute('src'),row.url);
   assert.equal(d.querySelector('.rtb-parent-morph').textContent,row.morph);
  }
  const partial=parents.filter(p=>p!==row);
  assert.equal(render(2,{parents:partial,state}).querySelector('.mob-parent'),null);
  assert.equal(render(2,{parents:partial,state,editor:true}).querySelector('.mob-parent img'),null);
  assert.equal(render(2,{parents,editor:true,state:{...state,page2ParentsOn:false}}).querySelector('.mob-parent'),null);
 }
 for(const material of ['rtb-signal','oled-live']){
  assert.equal(render(2,{material,parents,now:5100,state:{page2ParentRole:material==='rtb-signal'?'all':'sire'}}).querySelector('.mob-parent img').getAttribute('src'),parents[1].url);
 }
});
test('missing public aliases cannot enter the cumulative ranking as undefined or null',()=>{
 const summary=require('../public/broadcast-summary');
 const items=[undefined,null,'','정상'].map((winnerAlias,i)=>({id:String(i),winnerAlias,winnerName:'비공개',soldPrice:10000,status:'sold'}));
 assert.deepEqual(summary.projectedTop(items,'').amount,[{name:'정상',total:10000}]);
});
test('RTB launch side panel migrates to a podium once, preserving arbitrary operator placements',()=>{
 const rank={x:78.63353983561198,y:31.69747938933196,width:21.5,height:20.5,backgroundOpacity:72};
 const read=placements=>Layout.resolve(id,{themeLayoutPlacements:{[id]:placements}})['p2-buyer-amount'];
 const converted=read({'p2-buyer-amount':rank});
 assert.equal(converted.x,22.8);assert.equal(converted.backgroundOpacity,72);
 assert.deepEqual(read({'p2-buyer-amount':converted}),converted);
 assert.deepEqual(read({'p2-buyer-amount':rank,'p2-bid-terms':{x:42}}),rank);
 const moved={...rank,x:74};assert.deepEqual(read({'p2-buyer-amount':moved}),moved);
});
test('RTB P2 display controls only mask the requested layer and keep updating the hidden totals',()=>{
 for(const terms of [true,false])for(const rank of [true,false]){
  const state={mode:'live',page2BuyerAmountOn:rank,page2BidTermsOn:terms};
  for(const total of [110000,220000]){
   const doc=render(2,{state,buyerLeaders:{amount:[{name:'샘플',total}]}}),scene=doc.querySelector('.mob-scene');
   assert.equal(scene.hasAttribute('data-rtb-rank-off'),!rank);
   assert.equal(scene.hasAttribute('data-rtb-terms-off'),!terms);
   assert.equal(scene.querySelectorAll('.rtb-terms .mat-bid-term').length,2);
   assert.equal(scene.querySelector('.rtb-buyer-total').textContent,String(total/10000));
   assert.ok(scene.querySelector('.mob-parent'));
  }
  for(const [page,patch]of [[1,{state}],[2,{state,material:'clab-metal'}],[2,{state:{}}]])
   assert.equal(render(page,patch).querySelector('[data-rtb-rank-off],[data-rtb-terms-off]'),null);
 }
});
test('RTB P2 has separate anchors, concurrent notes and no duplicate price or invented buyer',()=>{
 const d=Preview.data(id),layout=Layout.defaults(id);
 assert.equal(layout['p2-info'].rightEdge,99.4);
 for(const key of ['p2-info','p2-bidders','p2-sold'])assert.equal(layout[key].autoWidth,true);
 assert.equal(Layout.resolve(id,{themeLayoutPlacements:{'material-clab-throne':{'p2-info':{x:4}}}})['p2-info'].x,72.9);
 const two=render(2,{priceEnabled:true});
 assert.equal(two.querySelectorAll('.mat-note-static>span').length,2);
 assert.ok(two.querySelector('.mob-parent')&&two.querySelector('.mob-count progress'));
 assert.ok(!two.querySelector('.mob-price,.mob-bid-rank'));
 assert.equal(two.querySelectorAll('.mat-bid-term').length,2);
 assert.equal(two.querySelectorAll('[data-layout-slot="p2-bid-terms"] .mat-bid-term').length,2);
 assert.equal(two.querySelector('.mob-bids .mat-bid-terms'),null);
 assert.ok(render(2,{state:{page2BiddersOn:false}}).querySelector('.rtb-terms'));
 assert.equal(layout['p2-bid-terms'].x+layout['p2-bid-terms'].width/2,50);
 assert.ok(layout['p2-bid-terms'].y+layout['p2-bid-terms'].height<layout['p2-ticker'].y);
 const sold=render(2,{soldEnabled:true,state:{...d.state,mode:'sold'},item:{...d.items[0],soldPrice:1230000,winnerAlias:'여러 글자의 이름 <script>',winnerPhone:'private',winnerName:'private'}});
 assert.equal(sold.querySelector('.mob-sold-winner').textContent,'여러 글자의 이름 <script>');
 assert.equal(sold.querySelector('.mob-sold-amount').textContent,'1,230,000원');
 assert.equal(sold.querySelector('.mob-sold-state'),null);
 assert.doesNotMatch(sold.querySelector('.mob-sold').textContent,/낙찰 완료/);
 assert.ok(render(2,{material:'oled-live',soldEnabled:true,state:{mode:'sold'}}).querySelector('.mob-sold-state'));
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
test('RTB P2 shows only the three supplied totals, independent of the bid panel, lot or P3 settings',()=>{
 const buyerLeaders={amount:[{name:'봄<빛>',total:1280000,key:'private'},...['하루','별','제외'].map((name,i)=>({name,total:810000-i}))],count:[{name:'최다 횟수',count:5}]};
 const selector='[data-layout-slot="p2-buyer-amount"]';
 const layout=Layout.defaults(id);
 assert.equal(layout['p2-buyer-amount'].visible,true);
 assert.equal(Layout.defaults('material-graphite-glass')['p2-buyer-amount'],undefined);
 for(const mode of ['standby','live','sold']){
  const page=render(2,{buyerLeaders,state:{mode,page3BuyerRankingOn:false,page2BiddersOn:false},...(mode==='standby'?{item:null}:{})});
  const panel=page.querySelector(selector);
  assert.equal(panel.querySelector('h2').textContent,'실시간 누적 낙찰액 (단위: 만)');
  assert.equal(panel.querySelector('.rtb-rank'),null);
  assert.deepEqual([...panel.querySelectorAll('li')].map(row=>row.textContent),['1봄<빛>128','2하루81','3별80.9999']);
  assert.doesNotMatch(panel.innerHTML,/private|최다 횟수|제외|<빛>/);
 }
 const compact=render(2,{buyerLeaders:{amount:[35000,30000,9500].map(total=>({name:'예시',total}))}});
 assert.deepEqual([...compact.querySelectorAll('.rtb-buyer-total')].map(row=>row.textContent),['3.5','3','0.95']);
 const strip=layout['p2-buyer-amount'];
 assert.equal(strip.width,54.4);
 assert.equal(strip.x+strip.width/2,50);
 assert.ok(strip.x+strip.width<layout['p2-parents'].x && strip.y>=80);
 assert.ok(strip.y+strip.height<layout['p2-ticker'].y);
 const previous={x:76,y:38,width:21.5,height:20.5,backgroundOpacity:63};
 assert.deepEqual(Layout.resolve(id,{themeLayoutPlacements:{[id]:{'p2-buyer-amount':previous}}})['p2-buyer-amount'],{...previous,x:22.8,y:80.8,width:54.4,height:11.2});
 const moved={...previous,x:69};
 assert.deepEqual(Layout.resolve(id,{themeLayoutPlacements:{[id]:{'p2-buyer-amount':moved}}})['p2-buyer-amount'],moved);
 assert.ok(!render(2,{buyerLeaders:{amount:[]}}).querySelector(selector));
 assert.ok(!render(2,{buyerLeaders,material:'oled-live'}).querySelector(selector));
 assert.ok(render(2,{editor:true}).querySelector(selector));
 assert.ok(!render(1,{buyerLeaders}).querySelector(selector));
 assert.ok(!render(3,{buyerLeaders}).querySelector(selector));
});
test('RTB terms have no currency suffix, one leading row, a timed ticker index and no extra live ranking label',()=>{
 const page=render(2,{now:5200,state:{mode:'live',page2Ticker:'하나\n둘\n셋',page2TickerInterval:5},
  terms:['시작가 1,250만원','입찰단위 5만원'],buyerLeaders:{amount:[{name:'별빛',total:510000,provisional:true}]}});
 assert.deepEqual([...page.querySelectorAll('.mat-bid-term-value')].map(e=>e.textContent),['1,250','5']);
 assert.equal(page.querySelectorAll('.mob-bid-row').length,1);
 assert.equal(page.querySelector('.mob-ticker-copy').textContent,'둘');
 assert.equal(page.querySelector('.rtb-ticker-index').textContent,'');
 assert.equal(page.querySelector('.rtb-ticker-index .is-current'),page.querySelector('.rtb-ticker-index').children[1]);
 assert.equal(page.querySelector('.rtb-standings h2').textContent,'실시간 누적 낙찰액 (단위: 만)');
 assert.doesNotMatch(page.querySelector('.rtb-standings').textContent,/입찰 반영 중/);
 assert.equal(page.querySelector('.rtb-live-lead .rtb-buyer-total').textContent,'51');
 const other=render(2,{material:'oled-live'});
 assert.equal(other.querySelectorAll('.mob-bid-row').length,3);
 assert.equal(other.querySelector('.rtb-ticker-index'),null);
 assert.equal(other.querySelector('.mat-bid-term-value').textContent,'5만원');
 const saved={'p2-buyer-amount':{x:2.5,y:69,width:18.5,height:21.5,opacity:70},'p2-bidders':{x:7,y:15,width:30,height:50}};
 const actual=Layout.resolve(id,{themeLayoutPlacements:{[id]:saved}});
 assert.equal(actual['p2-buyer-amount'].x,22.8);assert.equal(actual['p2-buyer-amount'].opacity,70);
 assert.deepEqual(actual['p2-bidders'],saved['p2-bidders']);assert.equal(saved['p2-buyer-amount'].x,2.5);
});
test('RTB edge layout preserves operator changes and only migrates old default rectangles',()=>{
 const saved={'p2-info':{x:71,y:3,width:26.5,height:24,rightEdge:96.5},
  'p2-parents':{x:76.5,y:61,width:21,height:29,opacity:52},
  'p2-bid-terms':{x:42,y:85.25,width:24,height:5.75}};
 const result=Layout.resolve(id,{themeLayoutPlacements:{[id]:saved}});
 assert.deepEqual(result['p2-info'],saved['p2-info']);
 assert.deepEqual(result['p2-bid-terms'],saved['p2-bid-terms']);
 assert.equal(result['p2-parents'].opacity,52);
 assert.equal(result['p2-parents'].x,78.4);
 assert.equal(saved['p2-parents'].x,76.5);
 const d=Layout.defaults(id);
 assert.deepEqual(d['p1-ticker'],d['p2-ticker']);
 assert.equal(d['p2-progress'].x,d['p2-ticker'].x);
 assert.equal(d['p2-info'].rightEdge,d['p2-parents'].x+d['p2-parents'].width);
 assert.equal(d['p2-bid-terms'].y,d['p2-info'].y);
});
test('RTB independently omits missing start and bid increment, without empty labels',()=>{
 const notes=require('../public/broadcast-item-notes');
 for(const [startPrice,bidUnitManwon,expected] of [[0,0,[]],[0,5,['입찰단위5']],[2000000,0,['시작가200']],[2000000,5,['시작가200','입찰단위5']]]){
  const terms=notes.pricingTerms({startPrice},{bidUnitManwon},{showZeroUnit:true});
  const scene=render(2,{terms});
  assert.deepEqual(Array.from(scene.querySelectorAll('.rtb-terms .mat-bid-term'),el=>el.textContent),expected);
  assert.equal(!!scene.querySelector('.rtb-terms'),expected.length>0);
 }
});
test('RTB P1 and P2 light only the current caption dot and hide single-caption indicators',()=>{
 for(const page of [1,2]){
  const key='page'+page+'Ticker';
  const show=(value,now)=>render(page,{now,state:{[key]:value,[key+'Interval']:1}});
  assert.equal(show('한 줄',0).querySelector('.rtb-ticker-index'),null);
  for(const [step,expected] of [[0,'가'],[1,'나'],[2,'다'],[3,'가']]){
   const doc=show('가\n나\n  \n다',step*1000),dots=doc.querySelector('.rtb-ticker-index');
   assert.equal(doc.querySelector('.mob-ticker-copy').textContent,expected);
   assert.equal(dots.children.length,3);assert.equal(dots.textContent,'');
   assert.equal(dots.querySelectorAll('.is-current').length,1);
   assert.equal(dots.children[step%3],dots.querySelector('.is-current'));
  }
  const many=show(Array.from({length:20},(_,i)=>'문구 '+i).join('\n'),16000);
  const dots=many.querySelector('.rtb-ticker-index');
  assert.equal(dots.children.length,7);assert.equal(dots.getAttribute('aria-label'),'자막 20개 중 17번째');
  assert.equal(dots.querySelectorAll('.is-current').length,1);
 }
});

test('rank cue keeps one timer during a burst and never reopens on a stale tick',()=>{
 const timers=new Set();let plays=0;
 const cue=require('../public/broadcast-material-content').createRankCue({
  setTimeout(fn,delay){const ref={fn,delay};timers.add(ref);return ref;},clearTimeout(ref){timers.delete(ref);}
 });
 const run=delay=>{assert.equal(timers.size,1);const [ref]=timers;assert.equal(ref.delay,delay);timers.delete(ref);ref.fn();};
 const node=()=>({dataset:{},querySelector(){return{animate(){plays++;}};}});
 let el=node();
 const model=(total,provisional=true)=>({channel:{id:'live'},buyerLeaders:{amount:[{name:'봄',total,provisional}]}});
 cue(el,model(1,false));assert.equal(timers.size,0);
 for(let n=1;n<=500;n++){el=node();cue(el,model(n));assert.equal(timers.size,1);assert.equal(el.dataset.rankOpen,'1');}
 const [last]=timers;cue(el,model(500));assert.ok(timers.has(last));assert.equal(plays,1);
 run(5000);assert.equal(el.dataset.rankLeaving,'1');run(170);cue(el,model(500));
 assert.equal(el.dataset.rankOpen,undefined);assert.equal(timers.size,0);
 cue(el,model(500,false));assert.equal(plays,2);
 cue(null);assert.equal(timers.size,0);
});
test('RTB animated table leaves on its own clock, reverses on new bids, and clears on cut',()=>{
 const timers=new Map(),events=[],el={dataset:{}};
 const clock={setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout(fn){timers.delete(fn);}};
 const cue=require('../public/broadcast-material-content').createRankCue({},{
  clock,enter(){events.push('in');return true;},leave(){events.push('out');return 370;},cancel(){events.push('cancel');}
 });
 function tick(delay){
  assert.equal(timers.size,1);
  const [[fn,ms]]=timers;assert.equal(ms,delay);timers.delete(fn);fn();
 }
 const model=(total,id='demo')=>({channel:{id},buyerLeaders:{amount:[{name:'초록숲',total,provisional:true}]}});
 cue(el,model(1));cue(el,model(2));const [deadline]=timers.keys();
 cue(el,model(2));assert.ok(timers.has(deadline));tick(5000);
 assert.deepEqual(el.dataset,{rankLeaving:'1'});
 cue(el,model(3));assert.deepEqual(el.dataset,{rankOpen:'1'});
 tick(5000);tick(370);cue(el,model(3));assert.deepEqual(el.dataset,{});
 assert.equal(timers.size,0);
 cue(el,model(4));tick(5000);cue(null);
 assert.deepEqual(el.dataset,{});assert.equal(timers.size,0);
 assert.deepEqual(events,['in','out','in','out','in','out','cancel']);
 cue(el,model(4));cue(el,model(4,'another'));assert.equal(timers.size,1);
 assert.deepEqual(events.slice(-3),['in','cancel','in']);
 cue(null);assert.equal(timers.size,0);
});
test('RTB manual off suspends timed side cues and manual on reveals even unchanged settled totals',()=>{
 const timers=new Map(),events=[],node={dataset:{}};
 const cue=require('../public/broadcast-material-content').createRankCue({},{
  clock:{setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout(fn){timers.delete(fn);}},
  enter(){events.push('in');return true;},leave(){events.push('out');return 170;},cancel(){events.push('cancel');}
 });
 const feed=(on,total)=>cue(node,{state:{page2BuyerAmountOn:on},channel:{id:'rtb'},buyerLeaders:{amount:[{name:'회차',total}]}});
 feed(true,1);feed(true,2);assert.equal(timers.size,1);
 for(let i=2;i<=200;i++)feed(false,i);
 assert.equal(timers.size,0);assert.deepEqual(events,['in','cancel']);
 feed(true,200);assert.equal(node.dataset.rankOpen,'1');
 assert.deepEqual([...timers.values()],[5000]);assert.deepEqual(events,['in','cancel']);
 cue(null);assert.equal(timers.size,0);
});
test('RTB reduced motion skips rank slide hooks and still expires',()=>{
 let timer;
 const cue=require('../public/broadcast-material-content').createRankCue({matchMedia:()=>({matches:true})},{
  clock:{setTimeout(fn,ms){assert.equal(ms,5000);timer=fn;return fn;},clearTimeout(){timer=null;}},
  enter:()=>assert.fail('unexpected entrance'),leave:()=>assert.fail('unexpected exit')
 });
 const el={dataset:{}};
 cue(el,{channel:{id:'demo'},buyerLeaders:{amount:[{name:'한별',total:1,provisional:true}]}});
 assert.equal(el.dataset.rankOpen,'1');timer();assert.deepEqual(el.dataset,{});
});
test('leading bid honours exact won, last timestamp ties, duplicates and invalid rows',()=>{
 const {leadingBid}=require('../public/broadcast-summary');
 const a={name:'새벽',amount:15,timestamp:'2026-01-01T02:00:00Z'},b={name:'별',price:15,timestamp:'2026-01-01T01:00:00Z'};
 assert.equal(leadingBid([a,b,b]).bid,a);
 assert.equal(leadingBid([null,{amount:Infinity},{amount:-5},{amount_won:0,amount:100}]),null);
 assert.equal(leadingBid([{amount:999,amountWon:35000},a]).won,150000);
 assert.equal(leadingBid([{amount:50,isQuiz:true}]).won,0);
});
