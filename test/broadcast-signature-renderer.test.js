'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{parseHTML}=require('linkedom');
const Signature=require('../public/broadcast-signature-renderer'),Themes=require('../public/broadcast-themes'),Route=require('../public/broadcast-output-route'),Regions=require('../public/broadcast-regions'),Profiles=require('../public/broadcast-profiles');
const types={'cinema-premiere':'cinema','jjun-signature':'jjun','rtb-research':'rtb','superleague-live':'league','national-show':'national'};
for(const id of ['royal-lacquer','joseon-archive','jjun-saleroom','rtb-optic','superleague-arena','gallery-white','noir-premiere','editorial-live','collector-walnut','signal-studio','sapphire-desk','carbon-grid'])types[id]=id;
const base={page:2,now:0,channel:{id:'sample',name:'전국크레자랑 · 11/30 경기',nationalRound:{date:'2026-11-30'}},state:{mode:'live'},item:{id:'a',name:'A01',vendorName:'크레용 대구본점',startPrice:100000,soldPrice:235000},traits:[{text:'암컷'},{text:'20g'}],bids:[{name:'첫 손님',amount:23.5},{name:'둘째 손님',amount:22}],parents:[{label:'부',name:'아칸',url:'/father.jpg'},{label:'모',name:'다음',url:'/mother.jpg'},{label:'동배',url:'/sibling.jpg'}],note:'먹이 반응 좋음',terms:['1만원 단위'],progress:{current:2,total:34,completed:1,remaining:33},priceEnabled:true,soldEnabled:true,summary:{kind:'vendor',offset:5,page:2,pages:2,rows:[{name:'첫 업체',total:180000},{name:'다음 업체',total:150000}]},assets:[]};
const view=patch=>parseHTML(Signature.render({...base,...patch})).document;
for(const [id,signature]of Object.entries(types)){
 test(id+' retains the data/geometry contracts while using authored components',()=>{
  const m=structuredClone({...base,signature}),before=JSON.stringify(m);const d=view(m),preset=Themes.resolve(id);
  assert.equal(preset.signature,signature);assert.equal(preset.native,true);assert.equal(Themes.layoutTheme(id),'native-studio');assert.equal(Themes.frame({broadcastTheme:id}),'');
  assert.equal(d.querySelector('.sig-scene').dataset.signature,signature);assert.equal(d.querySelector('.native-scene,.layer,.item-copy'),null);
  assert.equal(d.querySelector('.sig-lot strong').textContent,'A01');assert.equal(d.querySelector('.sig-vendor').textContent,base.item.vendorName);
  assert.equal(d.querySelector('.sig-bid-value').textContent,'23.5만');assert.equal(d.querySelector('.sig-note').textContent,base.note);
  const slots=[...d.querySelectorAll('[data-layout-slot]')].map(e=>e.dataset.layoutSlot);assert.equal(new Set(slots).size,slots.length);assert.equal(JSON.stringify(m),before);
  const board=view({signature,page:3});assert.deepEqual([...board.querySelectorAll('.sig-rank-number')].map(e=>e.textContent),['06','07']);assert.deepEqual([...board.querySelectorAll('.sig-rank-amount')].map(e=>e.textContent),['180,000원','150,000원']);
 });
}
test('P1 shows only entered panel names and display information without numbered badges or invented roles',()=>{
 for(const signature of Object.values(types)){
  const d=view({page:1,signature,state:{hostName1:'김동욱',hostName2:'곽동휘',hostRole2:'오늘도마뱀'}});
  assert.deepEqual([...d.querySelectorAll('.sig-host')].map(e=>e.textContent),['김동욱','곽동휘오늘도마뱀']);
  assert.equal(d.querySelector('.sig-host-mark'),null);
  assert.equal(d.querySelectorAll('.sig-host-role').length,1);
  assert.equal(view({page:1,signature,state:{hostRole1:'소속만 입력'}}).querySelector('.sig-host'),null);
 }
});
test('compact broadcast identity follows the actual channel rather than advertising a different theme brand',()=>{
 const national=view({page:1,signature:'jjun',channel:{id:'national-cre-20261130',name:'전국크레자랑',shortName:'11/30 경기',nationalRound:{date:'2026-11-30'}}});
 assert.equal(national.querySelector('.sig-masthead strong').textContent,'전국크레자랑');
 assert.equal(national.querySelector('.sig-masthead img'),null);
 assert.equal(national.querySelector('.sig-masthead p').textContent,'11/30 경기');
 const actualJjun=view({page:1,signature:'jjun',channel:{id:'jjunine',name:'쭌이네 경매',shortName:'12/1 특집'}});
 assert.equal(actualJjun.querySelector('.sig-masthead img').getAttribute('alt'),'쭌이네');
});
test('ranking logos prefer exact vendor identity and never attach vendor logos to buyer rankings',()=>{
 const rows=[{key:'b',name:'같은 이름',total:120000}],marks=[{id:'a',name:'같은 이름',logoUrl:'/a.png'},{id:'b',name:'같은 이름',logoUrl:'/b.png'}];
 const patch={page:3,signature:'national',vendorMarks:marks,summary:{kind:'vendor',rows}};
 assert.equal(view(patch).querySelector('.sig-rank-logo').getAttribute('src'),'/b.png');
 assert.equal(view({...patch,summary:{kind:'vendor',rows:[{name:'같은 이름',total:1000}]}}).querySelector('.sig-rank-logo'),null);
 assert.equal(view({...patch,summary:{kind:'buyer',rows}}).querySelector('.sig-rank-logo'),null);
 assert.equal(view({...patch,vendorMarks:[{id:'b',name:'같은 이름',logoUrl:'javascript:bad'}]}).querySelector('.sig-rank-logo'),null);
});

test('P2 vendor logo follows the current item independently from information and vendor text',()=>{
 for(const signature of Object.values(types)){
  const first={...base.item,vendorId:'first',vendorLogoUrl:'/first.png'},second={...base.item,id:'b',vendorId:'second',vendorName:'다음 업체',vendorLogoUrl:'/second.png'};
  const a=view({signature,item:first}),b=view({signature,item:second,note:'긴 비고 '.repeat(70)});
  assert.equal(a.querySelector('.p2-vendor-mark img').getAttribute('src'),'/first.png');
  assert.equal(b.querySelector('.p2-vendor-mark img').getAttribute('src'),'/second.png');
  assert.equal(b.querySelector('.sig-info .sig-vendor').textContent,'다음 업체');
  assert.equal(b.querySelector('.sig-info .p2-vendor-mark'),null);
  assert.equal(b.querySelector('.sig-note').parentElement.dataset.layoutSlot,'p2-info');
  assert.equal(view({signature,item:base.item}).querySelector('.p2-vendor-identity'),null);
  const hiddenText=view({signature,item:first,state:{page2VendorTagOn:false}});assert.equal(hiddenText.querySelector('.sig-vendor'),null);assert.ok(hiddenText.querySelector('[data-layout-slot="p2-vendor-logo"]'));
  const logoOnly=view({signature,item:first,state:{page2InfoOn:false,page2VendorLogoOpacity:45}});assert.equal(logoOnly.querySelector('.sig-info'),null);assert.equal(logoOnly.querySelector('[data-layout-slot="p2-vendor-logo"] img').style.opacity,'0.45');
  const logoOff=view({signature,item:first,state:{page2VendorLogoOn:false}});assert.equal(logoOff.querySelector('[data-layout-slot="p2-vendor-logo"]'),null);assert.equal(logoOff.querySelector('.sig-info').outerHTML,a.querySelector('.sig-info').outerHTML);
  assert.equal(view({signature,item:null}).querySelector('.p2-vendor-mark'),null);
 }
});
test('parent rotation includes named father mother and sibling while preserving media safety',()=>{
 for(const [now,label,src]of [[0,'부','/father.jpg'],[5000,'모','/mother.jpg'],[10000,'동배','/sibling.jpg']]){const d=view({now,signature:'jjun'});assert.equal(d.querySelector('.sig-parent img').getAttribute('src'),src);assert.equal(d.querySelector('.sig-parent figcaption>span').textContent,label);}
 assert.equal(view({parents:[{label:'부',url:'javascript:bad'}]}).querySelector('.sig-parent'),null);
});
test('standby and switches never leak stale item details or disabled profile features',()=>{
 const empty=view({item:null});assert.ok(empty.querySelector('.sig-waiting'));assert.equal(empty.querySelector('.sig-info,.sig-parent,.sig-bids,.sig-price,.sig-sold'),null);
 const sold=view({state:{mode:'sold'},priceEnabled:false,soldEnabled:false});assert.equal(sold.querySelector('.sig-price,.sig-sold'),null);
 const disabled=view({state:{page2InfoOn:false,page2BiddersOn:false,page2ParentsOn:false,page2PriceOn:false}});assert.equal(disabled.querySelector('.sig-info,.sig-bids,.sig-parent,.sig-price'),null);
 for(const value of [0,75,100])assert.equal(Number(view({state:{page2BiddersOpacity:value}}).querySelector('.sig-bids').style.getPropertyValue('--sig-bids-opacity')),value/100);
});
test('display-only content is escaped and handles remain one fitted line',()=>{
 const attack='<img src=x onerror=alert(1)>';const d=view({item:{...base.item,name:attack,vendorName:attack},note:attack,bids:[{name:attack,amount:12}]});
 assert.equal(d.querySelector('.sig-lot strong').textContent,attack);assert.equal(d.querySelector('.sig-vendor').textContent,attack);assert.equal(d.querySelector('.sig-bid-name').textContent,attack);assert.equal(d.querySelector('[onerror]'),null);
 const p1=view({page:1,state:{hostName1:'진행자',hostRole1:'@cre.coa05'}});assert.equal(p1.querySelector('.sig-handle').textContent,'@cre.coa05');
});
test('P4 routes independently of the P1-P3 contract and never changes auction state',()=>{
 assert.equal(Route.destination('?page=2&channel=alpha'),'');assert.equal(Route.destination('?page=4&channel=alpha'),'/broadcast-background.html?channel=alpha');
 assert.equal(Route.destination('?page=4&previewTheme=national-show&channel=production'),'/broadcast-background.html?theme=national-show');
 for(const profile of ['standard','cdcup-tournament','crewart-academy','creyon-metal'])assert.equal(Profiles.broadcastTarget({id:'alpha',broadcastProfile:profile},4),'broadcast-background.html?channel=alpha');
 assert.match(Profiles.broadcastTarget({id:'alpha',broadcastProfile:'standard'},2),/auction-live\.html\?channel=alpha&page=2/);
});
test('regional signage uses explicit region first and safely resolves older public round titles',()=>{
 for(const [text,label]of [['시즌3 · 11/25 서울·인천','서울·인천'],['전국크레자랑 · 11/30 경기','경기'],['12/02 전라,충청편','전라·충청'],['12/07 경북편','대구·경북'],['부산 울산 경남편','부울경']])assert.equal(Regions.resolve({name:text}),label);
 assert.equal(Regions.resolve({nationalRound:{regionId:'gyeonggi'},name:'서울·인천'}),'경기');
 assert.equal(Regions.resolve({id:'national-cre-20261130',name:'새 회차'}),'','never infer region from a date');
 assert.equal(Regions.resolve({name:'서울 경기 통합'}),'','ambiguous multi-region names stay blank');
 assert.equal(Regions.identify('<img onerror=evil>'),'');
});
