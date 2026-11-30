'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{parseHTML}=require('linkedom');
const Themes=require('../public/broadcast-themes'),Atelier=require('../public/broadcast-atelier-presets'),Preview=require('../public/broadcast-atelier-preview'),Mobile=require('../public/broadcast-mobile-renderer');
const model={page:2,now:0,channel:{id:'jjunine-20261201',name:'쭌이네 × 크레마인'},state:{mode:'live'},item:{id:'current',name:'A01',vendorId:'brand',vendorName:'쭌이네',vendorLogoUrl:'/logo.png',startPrice:123456789,soldPrice:987654321},traits:[{text:'암컷'},{text:'28g'}],note:'두 줄 비고\n가격과 개체 정보 보존',bids:[{name:'아주 긴 입찰자 닉네임',amount:98765.4321}],parents:[{label:'부',name:'아칸',url:'/sire.png'},{label:'모',url:'/dam.png'},{label:'동배',url:'/sibling.png'}],terms:['1만원 단위'],progress:{current:2,total:20,completed:1,remaining:19},priceEnabled:true,soldEnabled:true,assets:[],summary:{kind:'vendor',offset:0,page:1,pages:1,rows:[{key:'brand',name:'쭌이네',total:987654321}]},vendorMarks:[{id:'brand',name:'쭌이네',logoUrl:'/logo.png'}]};

test('selected material presets use a live renderer, supported preview, and independent material selector',()=>{
 assert.equal(Atelier.materialIds.length,7);assert.equal(new Set(Atelier.materialIds).size,7);
 assert.deepEqual(Atelier.materialIds.map(id=>Themes.resolve(id).conceptNumber),[2,5,9,14,16,17,18]);
 assert.deepEqual(Atelier.selectionGroups(Themes.presets).flatMap(g=>g.themes.map(t=>t.id)),[...Atelier.materialIds,'national-stage','clab-gallery']);
 const {document}=parseHTML('<html><body></body></html>');
 for(const id of Atelier.materialIds){const p=Themes.resolve(id);assert.equal(p.id,id);assert.equal(p.native,true);assert.equal(p.mobile,true);assert.equal(p.mobileStyle,'live');assert.equal(Themes.layoutTheme(id),'native-studio');assert.ok(Preview.supported(id));Themes.apply(document,id);assert.equal(document.body.dataset.broadcastMaterial,p.material);assert.equal(document.body.dataset.broadcastVariant,id);assert.equal(Themes.frame({broadcastTheme:id}),'');}
 Themes.apply(document,'national-stage');assert.equal(document.body.dataset.broadcastMaterial,undefined);
});

test('material choices retain executable P1/P2/P3 information rather than flattened concept artwork',()=>{
 for(const id of Atelier.materialIds){const p=Themes.resolve(id),before=JSON.stringify(model);const doc=page=>parseHTML(Mobile.render({...model,mobile:p.mobileStyle,material:p.material,page,state:{...model.state,hostName1:'쭌이네',hostRole1:'@jjunes_95'}})).document;
  assert.equal(doc(1).querySelector('.mob-host-name').textContent,'쭌이네');const two=doc(2);assert.equal(two.querySelector('.mob-lot').textContent,'A01');assert.equal(two.querySelector('.mob-bid-value').textContent,'987,654,321원');assert.equal(two.querySelector('.mob-price strong').textContent,'987,654,321원');assert.equal(two.querySelector('.mob-price>span').textContent,'현재가');assert.equal(two.querySelector('.mob-note').textContent,model.note);assert.equal(two.querySelector('[data-layout-slot="p2-vendor-logo"] img').getAttribute('src'),'/logo.png');assert.equal(doc(3).querySelector('.mat-summary-amount').textContent,'987,654,321원');assert.equal(JSON.stringify(model),before);
 }
});

test('material P3 off, reference rotation and missing item cannot leak stale content',()=>{
 for(const id of Atelier.materialIds){const p=Themes.resolve(id),view=patch=>parseHTML(Mobile.render({...model,mobile:p.mobileStyle,material:p.material,...patch})).document;
  assert.equal(view({page:3,state:{page3On:false}}).querySelector('.mob-board'),null);
  assert.equal(view({item:null}).querySelector('.mob-info,.mob-bids,.mob-price,.mob-parent,.p2-vendor-mark'),null);
  for(const [now,label]of [[0,'부'],[5000,'모'],[10000,'동배']])assert.equal(view({now}).querySelector('figcaption>span').textContent,label);
  assert.equal(view({page:3,summary:{...model.summary,kind:'buyer'}}).querySelector('.mat-summary-logo'),null);
 }
});
