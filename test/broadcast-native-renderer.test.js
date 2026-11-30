'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{parseHTML}=require('linkedom');
const Native=require('../public/broadcast-native-renderer'),Themes=require('../public/broadcast-themes');

function model(patch={}){
 return {page:2,now:0,editor:false,channel:{id:'fixture',shortName:'전국크레자랑',nationalRound:{date:'2026-11-30'}},state:{mode:'live',hostName1:'진행자',hostRole1:'진행',hostName2:'패널',hostRole2:'함께'},item:{name:'A01',vendorName:'테스트 업체',startPrice:10000,soldPrice:235000,photoUrl:'/fixtures/item.jpg'},traits:[{text:'암컷'},{text:'35g'}],note:'부모 정보 확인 완료',bids:[{name:'첫 입찰자',amount:23.5},{name:'다음 입찰자',amount:22}],terms:['1만원 시작','1만원 단위'],progress:{current:3,total:10,completed:2,remaining:8},parents:[{label:'부',name:'아칸',url:'/fixtures/father.jpg'},{label:'모',name:'스텔라',url:'/fixtures/mother.jpg'},{label:'동배',name:'',url:'/fixtures/sibling.jpg'}],priceEnabled:true,soldEnabled:true,assets:[],summary:{kind:'vendor',page:2,pages:3,offset:8,rows:[{name:'첫 업체',total:120000},{name:'둘째 업체',total:80000}]},...patch};
}
function view(input){return parseHTML(Native.render(input)).document;}
function content(document){return document.querySelector('.native-scene').textContent;}
function slots(document){return [...document.querySelectorAll('[data-layout-slot]')].map(n=>n.dataset.layoutSlot);}
function frozen(value){if(value&&typeof value==='object'){for(const v of Object.values(value))frozen(v);Object.freeze(value);}return value;}

test('native bidder background preserves the separate opacity control including zero',()=>{
 for(const [value,want]of [[undefined,'.96'],[0,'0'],[75,'0.75'],[100,'1']]){
  const doc=view(model({state:{mode:'live',page2BiddersOpacity:value}}));
  assert.equal(Number(doc.querySelector('.native-bids').style.getPropertyValue('--native-bids-opacity')),Number(want));
 }
});

test('native scene uses independent components and preserves the shared placement slot contract',()=>{
 const expected={1:['p1-progress','p1-host-1','p1-host-2'],2:['p2-progress','p2-info','p2-bidders','p2-parents','p2-price','p2-photo'],3:['p3-board']};
 for(const page of [1,2,3]){
  const input=frozen(model({page})),before=JSON.stringify(input),doc=view(input);
  assert.equal(doc.querySelector('.native-scene').dataset.nativeScene,String(page));assert.deepEqual(slots(doc),expected[page]);
  assert.equal(new Set(slots(doc)).size,slots(doc).length,'one editable instance for each slot');
  for(const node of doc.querySelectorAll('[class]'))for(const cls of node.classList)assert.ok(cls.startsWith('native-')||cls==='is-active',cls);
  assert.equal(doc.querySelector('.item-copy,.host-card,.summary-board,.broadcast-console,.atelier-masthead,.studio-masthead'),null);
  assert.equal(JSON.stringify(input),before);
 }
 const doc={body:{dataset:{broadcastAtelier:'1',broadcastProfile:'standard'}}};Themes.apply(doc,'native-studio');
 assert.equal(doc.body.dataset.broadcastTheme,'native-studio');assert.equal(doc.body.dataset.broadcastNative,'1');assert.equal(doc.body.dataset.broadcastAtelier,undefined);assert.equal(Themes.frame({broadcastTheme:'native-studio'}),'');
 Themes.apply(doc,'royal-lacquer');assert.equal(doc.body.dataset.broadcastNative,undefined);assert.equal(doc.body.dataset.broadcastAtelier,'1');
});

test('channel, host, item, bidder, note, photo captions and summaries render untrusted text literally',()=>{
 const text='<img src=x onerror="bad()"> & \'quoted\' <script>bad()</script>',channel={shortName:text,nationalRound:{date:'2026-11-30'}};
 const samples=[
  model({page:1,channel,state:{hostName1:text,hostRole1:text,page1Ticker:text}}),
  model({channel,item:{name:text,vendorName:text,startPrice:0,photoUrl:'/fixtures/photo.jpg?title="quoted"'},traits:[{text}],note:text,bids:[{name:text,amount:1}],terms:[text],parents:[{label:text,name:text,url:'/fixtures/parent.jpg'}]}),
  model({page:3,channel,summary:{kind:'buyer',page:1,pages:1,offset:0,rows:[{name:text,total:100}]}}),
  model({page:3,channel,state:{quizOn:true,quizStatus:'closed',quizQuestion:text,quizAnswer:text,quizWinner:text}})
 ];
 for(const input of samples){const doc=view(input);assert.ok(content(doc).includes(text));assert.equal(doc.querySelector('script'),null);assert.equal(doc.querySelector('img[src="x"]'),null);for(const node of doc.querySelectorAll('*'))for(const attr of node.attributes)assert.doesNotMatch(attr.name,/^on/i);}
 const doc=view(samples[1]);assert.equal(doc.querySelector('.native-info h1').textContent,text);assert.equal(doc.querySelector('.native-note').textContent,text);assert.equal(doc.querySelector('.native-parent img').getAttribute('alt'),text+' '+text);assert.equal(doc.querySelector('.native-item-photo img').getAttribute('src'),'/fixtures/photo.jpg?title="quoted"');
});

test('P1 respects each display toggle and formats the auction date instead of a dispatch date',()=>{
 const input=model({page:1,channel:{name:'테스트',nationalRound:{date:'2026-11-30'},shippingDefaults:{deliverySchedule:{auctionDate:'2026-12-02',departureDate:'2026-12-06'}}},state:{hostName1:'진행',page1HostsOn:false,page1ProgressOn:false,page1BannerOn:false,page1BannerUrl:'/fixtures/banner.jpg',page1TickerOn:false,page1Ticker:'숨김'}}),doc=view(input);
 assert.deepEqual(slots(doc),[]);assert.equal(doc.querySelector('.native-program-eyebrow').textContent,'11.30 월요일');
 assert.equal(Native.dateLabel({shippingDefaults:{deliverySchedule:{auctionDate:'2026-12-02'}}}),'12.2 수요일');
 for(const date of ['2026-02-29','2026-02-30','2026-13-01','invalid',''])assert.equal(Native.dateLabel({nationalRound:{date}}),'');
 assert.equal(Native.dateLabel({nationalRound:{date:'2028-02-29'}}),'2.29 화요일');
});

test('P2 waiting never renders stale information, bids, price, sold result or reference photographs',()=>{
 const doc=view(model({item:null,state:{mode:'sold',page2Ticker:'안내',page2BannerUrl:'/fixtures/banner.jpg'}}));
 assert.deepEqual(slots(doc),['p2-progress','p2-banner','p2-ticker','p2-waiting']);
 assert.equal(doc.querySelector('.native-info,.native-bids,.native-parent,.native-price,.native-sold,.native-item-photo'),null);
 assert.match(doc.querySelector('.native-waiting').textContent,/다음 개체를 준비/);
});

test('P2 display switches are independent and disabling the vendor tag does not hide the lot number',()=>{
 const state={mode:'live',page2VendorTagOn:false,page2NoteOn:false,page2ParentsOn:false,page2PhotoOn:false,page2PriceOn:false,page2BiddersOn:false,page2ProgressOn:false},doc=view(model({state}));
 assert.deepEqual(slots(doc),['p2-info']);assert.equal(doc.querySelector('.native-info h1').textContent,'A01');assert.equal(doc.querySelector('.native-vendor-name,.native-note'),null);assert.deepEqual([...doc.querySelectorAll('.native-info-traits span')].map(n=>n.textContent),['암컷','35g']);
 const hidden=view(model({state:{...state,page2InfoOn:false}}));assert.deepEqual(slots(hidden),[]);
});

test('P2 reference photos rotate available father, mother and sibling images with separate readable captions',()=>{
 const parents=[{label:'누락',name:'제외',url:''},...model().parents,{label:'위험',url:'javascript:bad()'}];
 for(const [now,label,path,name,index]of [[0,'부','father','아칸',0],[5000,'모','mother','스텔라',1],[10000,'동배','sibling','',2],[15000,'부','father','아칸',0]]){
  const doc=view(model({now,parents})),photo=doc.querySelector('.native-parent');
  assert.equal(photo.querySelector('img').getAttribute('src'),'/fixtures/'+path+'.jpg');assert.equal(photo.querySelector('figcaption>span').textContent,label);assert.equal(photo.querySelector('figcaption strong')?.textContent||'',name);
  const dots=[...photo.querySelectorAll('.native-photo-pages i')];assert.equal(dots.length,3);assert.equal(dots.findIndex(d=>d.classList.contains('is-active')),index);assert.equal(photo.querySelector('.native-photo-pages').getAttribute('aria-hidden'),'true');
 }
 assert.equal(view(model({parents:[]})).querySelector('.native-parent'),null);
 assert.match(view(model({parents:[],editor:true})).querySelector('.native-parent').textContent,/부 · 모 · 동배 사진/);
 assert.equal(view(model({state:{page2ParentsOn:false}})).querySelector('.native-parent'),null);
});

test('start price, sold amount and quiz bids retain their meaning without changing stored amounts',()=>{
 const live=view(model());assert.equal(live.querySelector('.native-price').textContent,'시작가10,000원');assert.equal(live.querySelector('.native-bid-value').textContent,'23.5만');assert.equal(live.querySelector('.native-sold'),null);
 const sold=view(model({state:{mode:'sold'}}));assert.equal(sold.querySelector('.native-price').textContent,'낙찰가235,000원');assert.match(sold.querySelector('.native-sold').textContent,/낙찰 완료A01235,000원테스트 업체/);
 const noPrice=view(model({priceEnabled:false,soldEnabled:false,state:{mode:'sold'}}));assert.equal(noPrice.querySelector('.native-price,.native-sold'),null);
 const noSold=view(model({state:{mode:'sold',page2SoldOn:false}}));assert.equal(noSold.querySelector('.native-sold'),null);assert.ok(noSold.querySelector('.native-price'));
 const quiz=view(model({bids:[{name:'정답자',isQuiz:true,amount:999}]}));assert.equal(quiz.querySelector('.native-bid-value').textContent,'정답');
 assert.match(view(model({bids:[]})).querySelector('.native-bids').textContent,/첫 입찰을 기다리고/);
});

test('media accepts HTTPS or root-relative sources, rejects executable URLs and keeps video banners muted',()=>{
 for(const source of ['javascript:bad()','data:text/html,bad','//unknown.invalid/a.png','file:///a.png','relative.png']){
  assert.equal(Native.url(source),'');const doc=view(model({item:{name:'A01',photoUrl:source},parents:[{label:'부',url:source}],state:{page2BannerUrl:source}}));assert.equal(doc.querySelector('img,video'),null);
 }
 for(const source of ['https://media.invalid/a.png','/fixtures/a.png'])assert.equal(Native.url(source),source);
 const video=view(model({state:{page2BannerUrl:'/fixtures/banner.MP4?version=1'}})).querySelector('.native-banner video');assert.ok(video);for(const key of ['autoplay','muted','playsinline','loop'])assert.equal(video.hasAttribute(key),true);
 const assets=frozen([{kind:'banner',page:'1',sortOrder:0,imageUrl:'/fixtures/other-page.png'},{kind:'banner',page:'all',sortOrder:2,imageUrl:'/fixtures/second.png'},{kind:'banner',page:'2',sortOrder:1,imageUrl:'/fixtures/first.png'}]);
 assert.equal(view(model({assets})).querySelector('.native-banner img').getAttribute('src'),'/fixtures/first.png');assert.equal(view(model({assets,now:6000})).querySelector('.native-banner img').getAttribute('src'),'/fixtures/second.png');
 assert.equal(view(model({editor:false})).querySelector('.native-banner'),null);assert.match(view(model({editor:true})).querySelector('.native-banner').textContent,/배너 이미지/);
});

test('ticker cycles complete lines at configured intervals and zero-total progress stays meaningful',()=>{
 for(const [now,expected]of [[0,'첫 안내'],[1999,'첫 안내'],[2000,'두 번째 안내'],[4000,'첫 안내']])assert.equal(view(model({now,state:{page2Ticker:'첫 안내\n\n두 번째 안내',page2TickerInterval:2}})).querySelector('.native-ticker-copy').textContent,expected);
 const doc=view(model({page:1,progress:{current:0,total:0,completed:0,remaining:0}})),bar=doc.querySelector('progress');assert.equal(bar.getAttribute('max'),'1');assert.equal(bar.getAttribute('value'),'0');assert.equal(bar.getAttribute('aria-label'),'총 0개 중 0개 완료');
});

test('P3 summary keeps pagination rank offsets, names and totals, including empty and disabled states',()=>{
 const input=frozen(model({page:3})),before=JSON.stringify(input),doc=view(input);
 assert.equal(doc.querySelector('[data-native-board]').dataset.nativeBoard,'ranking');assert.equal(doc.querySelector('.native-board-heading h1').textContent,'업체별 낙찰금액');assert.equal(doc.querySelector('.native-board-page').textContent,'2 / 3');assert.equal(doc.querySelector('ol').getAttribute('start'),'9');
 assert.deepEqual([...doc.querySelectorAll('.native-ranking-number')].map(n=>n.textContent),['9','10']);assert.deepEqual([...doc.querySelectorAll('.native-ranking-amount')].map(n=>n.textContent),['120,000원','80,000원']);assert.equal(JSON.stringify(input),before);
 const buyer=view(model({page:3,summary:{kind:'buyer',page:1,pages:1,offset:0,rows:[]}}));assert.equal(buyer.querySelector('.native-board-heading h1').textContent,'낙찰자별 낙찰금액');assert.equal(buyer.querySelector('.native-board-page'),null);assert.match(content(buyer),/낙찰 내역을 기다리고/);
 assert.equal(view(model({page:3,state:{page3On:false,quizOn:true}})).querySelector('[data-layout-slot]'),null);assert.equal(view(model({page:3,summary:null})).querySelector('[data-layout-slot]'),null);
});

test('P3 order, quiz and scoreboard contracts use native components without rewriting their input',()=>{
 const order=[{part:1,rows:[{order:1,name:'첫 업체',current:false},{order:2,name:'진행 업체',current:true}]},{part:2,rows:[]}],ordered=view(model({page:3,contract:'vendor-order',order}));
 assert.equal(ordered.querySelector('[data-native-board]').dataset.nativeBoard,'order');assert.equal(ordered.querySelector('[aria-current="step"] strong').textContent,'진행 업체');assert.equal(ordered.querySelector('[aria-current="step"] small').textContent,'진행 중');assert.match(content(ordered),/등록된 업체가 없어요/);
 const open=view(model({page:3,contract:'vendor-order',state:{quizOn:true,quizStatus:'open',quizQuestion:'질문?',quizAnswer:'숨길 정답'},order}));assert.ok(open.querySelector('.native-quiz'));assert.equal(open.querySelector('.native-order-columns,.native-quiz-result'),null);assert.doesNotMatch(content(open),/숨길 정답/);
 const closed=view(model({page:3,state:{quizOn:true,quizStatus:'closed',quizQuestion:'질문?',quizAnswer:'정답',quizWinner:'첫 응답자'}}));assert.match(closed.querySelector('.native-quiz-result').textContent,/첫 정답자 · 첫 응답자/);
 const rows=[{name:'가팀',total:10},{name:'나팀',total:8},{name:'다팀',total:6}],tournament=view(model({page:3,contract:'tournament',scoreRows:rows,scoreUnit:'점'}));assert.equal(tournament.querySelectorAll('.native-match').length,2);assert.match(content(tournament),/대진표/);assert.match(content(tournament),/대기/);
 const academy=view(model({page:3,contract:'academy',scoreRows:rows,scoreUnit:'점',state:{page3Title:'기여 순위'}}));assert.equal(academy.querySelector('.native-board-heading h1').textContent,'기여 순위');assert.equal(academy.querySelectorAll('.native-ranking-row').length,3);assert.equal(academy.querySelector('.native-ranking-amount').textContent,'10점');
 assert.match(content(view(model({page:3,contract:'academy',scoreRows:[]}))),/집계 내역을 기다리고/);
});
