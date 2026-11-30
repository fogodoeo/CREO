'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{parseHTML}=require('linkedom');
const Mobile=require('../public/broadcast-mobile-renderer');
const base={page:2,now:0,channel:{id:'national-cre-20261125',name:'전국크레자랑',shortName:'11/25 서울·인천',nationalRound:{date:'2026-11-25'}},state:{mode:'live'},item:{id:'a',name:'A01',vendorId:'v',vendorName:'오케이게코',vendorLogoUrl:'/okay.webp',startPrice:10000,soldPrice:235000},traits:[{text:'암컷'},{text:'20g'}],note:'비고',bids:[{name:'첫 입찰자',amount:23.5},{name:'다음 입찰자',amount:22}],parents:[{label:'부',name:'아칸',url:'/sire.jpg'},{label:'모',url:'/dam.jpg'},{label:'동배',url:'/sibling.jpg'}],terms:['1만원 단위'],progress:{current:2,total:30,completed:1,remaining:29},priceEnabled:true,soldEnabled:true,assets:[],vendorMarks:[{id:'v',name:'오케이게코',logoUrl:'/okay.webp'}],summary:{kind:'vendor',offset:5,page:2,pages:2,rows:[{key:'v',name:'오케이게코',total:235000}]}};
const view=patch=>parseHTML(Mobile.render({...base,...patch})).document;
for(const mobile of Mobile.kinds){
 test(`${mobile}: item, bids, prices, identity and notes preserve source data`,()=>{
  const input=structuredClone({...base,mobile}),before=JSON.stringify(input),d=view(input);
  assert.equal(d.querySelector('.mob-lot').textContent,'A01');assert.equal(d.querySelector('.mob-vendor').textContent,'오케이게코');
  assert.equal(d.querySelector('[data-layout-slot="p2-vendor-logo"] img').getAttribute('src'),'/okay.webp');assert.equal(d.querySelector('.mob-info .p2-vendor-mark,.p2-vendor-identity'),null);
  assert.equal(d.querySelector('.mob-bid-value').textContent,'23.5만');assert.equal(d.querySelector('.mob-price strong').textContent,'10,000원');
  const sold=view({mobile,state:{mode:'sold'}});assert.equal(sold.querySelector('.mob-sold-amount').textContent,'235,000원');
  const slots=[...d.querySelectorAll('[data-layout-slot]')].map(e=>e.dataset.layoutSlot);assert.equal(new Set(slots).size,slots.length);assert.equal(JSON.stringify(input),before);
 });
 test(`${mobile}: display switches and empty states cannot expose stale items`,()=>{
  const d=view({mobile,item:null});assert.ok(d.querySelector('.mob-waiting'));assert.equal(d.querySelector('.mob-info,.mob-bids,.mob-price,.mob-sold,.mob-parent,.mob-item-photo'),null);
  const state={mode:'sold',page2InfoOn:false,page2ProgressOn:false,page2BiddersOn:false,page2ParentsOn:false,page2PriceOn:false,page2SoldOn:false};
  assert.equal(view({mobile,state}).querySelector('.mob-info,.mob-bids,.mob-price,.mob-sold,.mob-parent,.mob-count'),null);
  const hidden=view({mobile,state:{page2VendorTagOn:false,page2NoteOn:false}});assert.equal(hidden.querySelector('.mob-vendor,.mob-note'),null);assert.equal(hidden.querySelector('.mob-lot').textContent,'A01');assert.ok(hidden.querySelector('[data-layout-slot="p2-vendor-logo"]'));
  const logoOnly=view({mobile,state:{page2InfoOn:false,page2VendorTagOn:false,page2VendorLogoOpacity:45}});assert.equal(logoOnly.querySelector('.mob-info'),null);assert.equal(logoOnly.querySelector('[data-layout-slot="p2-vendor-logo"] img').style.opacity,'0.45');
  const logoOff=view({mobile,state:{page2VendorLogoOn:false}});assert.equal(logoOff.querySelector('[data-layout-slot="p2-vendor-logo"]'),null);assert.equal(logoOff.querySelector('.mob-info').outerHTML,view({mobile}).querySelector('.mob-info').outerHTML);
  const forbidden=view({mobile,priceEnabled:false,soldEnabled:false,state:{mode:'sold'}});assert.equal(forbidden.querySelector('.mob-price,.mob-sold'),null);
 });
 test(`${mobile}: current item and references switch without stale media`,()=>{
  const b=view({mobile,item:{...base.item,id:'b',vendorName:'다음 업체',vendorLogoUrl:'/next.webp'}});assert.equal(b.querySelector('.p2-vendor-mark img').getAttribute('src'),'/next.webp');
  assert.equal(view({mobile,item:{...base.item,vendorLogoUrl:''}}).querySelector('.p2-vendor-mark'),null);
  for(const [now,label,url] of [[0,'부','/sire.jpg'],[5000,'모','/dam.jpg'],[10000,'동배','/sibling.jpg']]){const d=view({mobile,now});assert.equal(d.querySelector('.mob-parent img').getAttribute('src'),url);assert.equal(d.querySelector('figcaption>span').textContent,label);}
 });
 test(`${mobile}: P1 uses actual brand and only entered panel data`,()=>{
  const d=view({mobile,page:1,state:{hostName1:'김동욱',hostRole1:'크레용 대구본점',hostName2:'곽동휘'}});
  assert.equal(d.querySelector('.mob-program strong').textContent,'전국크레자랑');assert.equal(d.querySelector('.mob-program-detail').textContent,'11/25 서울·인천');
  assert.deepEqual([...d.querySelectorAll('.mob-host')].map(e=>e.textContent),['김동욱크레용 대구본점','곽동휘']);assert.equal(d.querySelectorAll('.mob-host-role').length,1);
  assert.equal(view({mobile,page:1,state:{page1HostsOn:false,hostName1:'숨김'}}).querySelector('.mob-host'),null);
 });
 test(`${mobile}: P3 retains ranking offsets, unit, pagination and buyer privacy`,()=>{
  const d=view({mobile,page:3});assert.equal(d.querySelector('.mob-rank-number').textContent,'6');assert.equal(d.querySelector('.mob-rank-amount').textContent,'235,000원');assert.equal(d.querySelector('.mob-board-page').textContent,'2 / 2');assert.equal(d.querySelector('.mob-rank-logo').getAttribute('src'),'/okay.webp');
  assert.equal(view({mobile,page:3,summary:{...base.summary,kind:'buyer'}}).querySelector('.mob-rank-logo'),null);
  const academy=view({mobile,page:3,contract:'academy',scoreRows:[{name:'A',total:12}],scoreUnit:'점'});assert.equal(academy.querySelector('.mob-rank-amount').textContent,'12점');
  assert.equal(view({mobile,page:3,state:{page3On:false}}).querySelector('.mob-board'),null);
 });
}
test('literal text, unsafe URLs and duplicate vendor names cannot inject markup or guess a logo',()=>{
 const value='<img onerror=alert(1) src=x>';const d=view({item:{...base.item,name:value,vendorName:value,vendorLogoUrl:'javascript:evil'},note:value,bids:[{name:value,amount:1}]});
 assert.equal(d.querySelector('[onerror],.p2-vendor-mark'),null);assert.equal(d.querySelector('.mob-lot').textContent,value);assert.equal(d.querySelector('.mob-note').textContent,value);
 const ambiguous=view({page:3,summary:{kind:'vendor',rows:[{name:'같은 업체',total:1}]},vendorMarks:[{id:'a',name:'같은 업체',logoUrl:'/a.jpg'},{id:'b',name:'같은 업체',logoUrl:'/b.jpg'}]});assert.equal(ambiguous.querySelector('.mob-rank-logo'),null);
});
