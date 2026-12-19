'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{parseHTML}=require('linkedom');
const fs=require('node:fs'),vm=require('node:vm');
const Theme=require('../public/broadcast-themes'),Layout=require('../public/broadcast-material-layout'),Throne=require('../public/broadcast-throne');
const model={page:2,now:0,channel:{id:'clab-1210',name:'씨랩'},state:{mode:'live'},item:{id:'a',name:'A01',vendorName:'크레에이트',startPrice:50000,soldPrice:350000},bids:[{name:'긴 이름 테스트 <img onerror=alert(1)>',amount:35},{name:'둘째',amount:32},{name:'셋째',amount:30}],traits:[{text:'암컷'},{text:'18.2g'}],note:'첫 문장\n둘째 문장',terms:['시작가 5만원','입찰단위 1만원'],parents:[{label:'부',name:'아버지',url:'/sire.png'},{label:'모',name:'어머니',url:'/dam.png'}],progress:{current:1,total:34,completed:0},priceEnabled:true,soldEnabled:true,assets:[]};
const view=patch=>parseHTML(Throne.render({...model,...patch})).document;
test('throne preserves full bidder names, amounts and notes as escaped live text without fitting hooks',()=>{
 const before=JSON.stringify(model),d=view({});
 assert.equal(d.querySelector('.th-bid-name').textContent,model.bids[0].name);
 assert.equal(d.querySelector('.th-bid-name').getAttribute('title'),model.bids[0].name);
 assert.equal(d.querySelector('.th-bid-value').textContent,'35만원');
 assert.equal(d.querySelector('.th-note').textContent,model.note);
 assert.equal(d.querySelectorAll('[data-native-fit],[data-native-info-fit],img[onerror]').length,0);
 assert.equal(d.querySelectorAll('.th-bid-row').length,3);assert.equal(d.querySelector('.th-price'),null);
 assert.equal(JSON.stringify(model),before);
});
test('throne uses independent theme geometry without inheriting legacy fixed boxes',()=>{
 assert.equal(Theme.resolve('material-clab-throne').throne,true);
 const original={layoutPlacements:{'p2-info':{width:10,height:5}},themeLayoutPlacements:{'material-clab-throne':{'p2-bidders':{x:5,y:20,width:25,height:10}}}};
 const resolved=Layout.resolve('material-clab-throne',original);assert.equal(resolved['p2-info'].width,26.5);assert.equal(resolved['p2-bidders'].x,5);
 resolved['p2-bidders'].x=90;assert.equal(original.themeLayoutPlacements['material-clab-throne']['p2-bidders'].x,5);
});
test('empty, disabled, sold and stand-alone price states never leak previous lot UI',()=>{
 assert.equal(view({item:null}).querySelector('.th-info,.th-bids,.th-parent,.th-price,.th-sold'),null);
 assert.equal(view({page:3,state:{page3On:false}}).querySelector('.th-board,.th-board-backdrop'),null);
 assert.equal(view({state:{page2InfoOn:false}}).querySelector('.th-info'),null);
 assert.equal(view({state:{page2NoteOn:false}}).querySelector('.th-note'),null);
 const solo=view({state:{page2BiddersOn:false}});assert.equal(solo.querySelector('.th-bids'),null);assert.equal(solo.querySelector('.th-price strong').textContent,'35만원');
 assert.equal(view({state:{mode:'sold'}}).querySelector('.th-sold strong').textContent,'35만원');
});
test('two named hosts keep their supplied roles, parents rotate and P3 money stays numeric',()=>{
 const d=view({page:1,state:{hostName1:'김동욱',hostRole1:'크레용 대구 본점 대표',hostName2:'AMJI',hostRole2:'크레용 대구 본점'}});
 assert.equal(d.querySelectorAll('.th-host').length,2);assert.equal(d.querySelector('.th-host-copy span').textContent,'크레용 대구 본점 대표');
 assert.match(view({now:5000}).querySelector('figcaption').textContent,/모어머니/);
 const p3=view({page:3,buyerLeaders:{amount:[{name:'김별빛',total:987654321},{name:'정수',total:2150000},{name:'소수',total:2155000}],count:[{name:'김별빛',count:3}]}});
 assert.equal(p3.querySelector('[data-buyer-metric="amount"] .th-buyer-value').textContent,'98,765.4321만원');
 assert.deepEqual([...p3.querySelectorAll('[data-buyer-metric="amount"] .th-buyer-value')].slice(1).map(e=>e.textContent),['215만원','215.5만원']);
 assert.equal(p3.querySelector('[data-buyer-metric="count"] .th-buyer-value').textContent,'3마리');
 assert.equal(p3.querySelector('.th-board-backdrop,.th-board'),null);
 assert.equal(p3.querySelectorAll('.th-buyer-card').length,1);
 assert.equal(p3.querySelectorAll('.th-buyer-section').length,2);
 assert.equal(p3.querySelector('.th-buyer-rank'),null);
 assert.equal(view({page:3,state:{page3BuyerRankingOn:false}}).querySelector('.th-buyer-panel'),null);
});

test('bid refresh preserves unchanged specimen and parent DOM; standby removes them',()=>{
 const html=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8');
 const {document}=parseHTML('<html><body><main id="stage"></main></body></html>');
 const ctx=vm.createContext({document,window:{},stage:document.getElementById('stage')});
 vm.runInContext(html.slice(html.indexOf('const renderSources='),html.indexOf('const contributionCounters=')),ctx);
 ctx.reconcileStage(Throne.render(model));
 const scene=ctx.stage.querySelector('.th-scene'),info=ctx.stage.querySelector('.th-info'),parent=ctx.stage.querySelector('.th-parent');
 ctx.reconcileStage(Throne.render({...model,bids:[{name:'새 입찰자',amount:40}]}));
 assert.equal(ctx.stage.querySelector('.th-scene'),scene);
 assert.equal(ctx.stage.querySelector('.th-info'),info);
 assert.equal(ctx.stage.querySelector('.th-parent'),parent);
 assert.match(ctx.stage.querySelector('.th-bids').textContent,/새 입찰자40만원/);
 ctx.reconcileStage(Throne.render({...model,item:null}));
 assert.equal(ctx.stage.querySelector('.th-info,.th-parent,.th-bids'),null);
});

test('P3 combined buyer card retains the amount anchor and ignores the old separate count anchor',()=>{
 const theme='material-clab-throne',amount={x:64,y:12,width:22,height:30,fontScale:1,opacity:100,visible:true};
 const doc=view({page:3,state:{themeLayoutPlacements:{[theme]:{'p3-buyer-amount':amount,'p3-buyer-count':{...amount,x:12}}}}});
 assert.equal(doc.querySelectorAll('.th-buyer-panel[data-layout-slot]').length,1);
 assert.equal(doc.querySelector('[data-layout-slot="p3-buyer-amount"]').dataset.thBuyerPlaced,'1');
 assert.equal(doc.querySelector('[data-layout-slot="p3-buyer-count"]'),null);
 assert.equal(doc.querySelector('[data-layout-slot="p3-board"]'),null);
 const material=require('../public/broadcast-material-layout'),defaults=material.defaults(theme);assert.notDeepEqual(defaults['p3-buyer-amount'],defaults['p3-buyer-count']);
 assert.equal(material.resolve(theme,{themeLayoutPlacements:{[theme]:{'p3-buyer-amount':amount}}})['p3-buyer-amount'].x,64);
});

test('P3 buyer controls describe simultaneous top three and leave other themes intact',()=>{
 const html=fs.readFileSync(require.resolve('../public/auction-control.html'),'utf8'),{document}=parseHTML(html);
 let theme='material-clab-throne';
 const ctx=vm.createContext({document,$:id=>document.getElementById(id),selectedChannel:()=>({broadcastTheme:theme})});
 vm.runInContext(html.slice(html.indexOf('function syncThroneRankingSettings(){'),html.indexOf('const compactPageFields=')),ctx);
 ctx.syncThroneRankingSettings();const root=document.getElementById('standard-rankings');
 assert.match(root.querySelector('[name="page3BuyerRankingOn"]').closest('label').textContent,/최다 낙찰자·누적 낙찰액/);
 assert.equal(root.querySelector('[name="page3VendorRankingOn"]').closest('label').style.display,'none');
 assert.match(root.querySelector(':scope>small').textContent,/동시 표시/);
 theme='clab-gallery';ctx.syncThroneRankingSettings();
 assert.notEqual(root.querySelector('[name="page3VendorRankingOn"]').closest('label').style.display,'none');
 assert.match(root.querySelector(':scope>small').textContent,/번갈아 표시/);
});

test('parent resizing is theme-scoped and remains manual after parent rotation',()=>{
 const size={x:60,y:40,width:32,height:42,fontScale:1,visible:true};
 assert.equal(view({}).querySelector('.th-parent').dataset.thParentPlaced,'0');
 assert.equal(view({state:{themeLayoutPlacements:{'material-oled-live':{'p2-parents':size}}}}).querySelector('.th-parent').dataset.thParentPlaced,'0');
 for(const now of [0,5000]){
  const d=view({now,state:{themeLayoutPlacements:{'material-clab-throne':{'p2-parents':size}}}});
  assert.equal(d.querySelector('.th-parent').dataset.thParentPlaced,'1');
  assert.equal(d.querySelector('.th-parent img').getAttribute('src'),now?'/dam.png':'/sire.png');
 }
});

test('parent auto flow avoids the vendor mark, but an operator placement removes automatic size and position limits',()=>{
 const {document:d}=parseHTML('<html><body><main>'+Throne.render(model)+'</main></body></html>'),scene=d.querySelector('.th-scene'),parent=d.querySelector('.th-parent'),stage=d.querySelector('main');
 Object.defineProperties(stage,{clientWidth:{value:1920},clientHeight:{value:1080}});
 const info=d.querySelector('.th-info');Object.defineProperties(info,{offsetTop:{value:32},offsetHeight:{value:600}});
 const logo=d.createElement('div');logo.className='th-vendor-logo';Object.defineProperty(logo,'offsetHeight',{value:108});scene.append(logo);
 Object.defineProperty(parent.querySelector('figcaption'),'offsetHeight',{value:50});
 d.defaultView.getComputedStyle=el=>el.style;
 Throne.hydrate(stage);assert.equal(parent.style.getPropertyValue('--th-parent-top'),'782px');assert.equal(parent.style.getPropertyValue('--th-parent-image-height'),'190px');
 parent.dataset.thParentPlaced='1';Throne.hydrate(stage);
 assert.ok(!parent.style.getPropertyValue('--th-parent-top'));assert.ok(!parent.style.getPropertyValue('--th-parent-image-height'));
 parent.dataset.thParentPlaced='0';Throne.hydrate(stage);assert.equal(parent.style.getPropertyValue('--th-parent-top'),'782px');
});
