'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{parseHTML}=require('linkedom');
const Profiles=require('../public/broadcast-profiles'),Standby=require('../public/broadcast-standby'),Notes=require('../public/broadcast-item-notes'),Summary=require('../public/broadcast-summary'),Contract=require('../public/auction-contract'),Order=require('../public/broadcast-vendor-order'),Native=require('../public/broadcast-native-renderer'),Themes=require('../public/broadcast-themes'),Signature=require('../public/broadcast-signature-renderer');
const source=fs.readFileSync(require.resolve('../public/auction-live.html'),'utf8');
const single=name=>source.split(/\r?\n/).find(line=>line.startsWith('function '+name+'('));
const adapterSource=source.slice(source.indexOf('function nativeBroadcastModel('),source.indexOf('function render(data)'));
const reconcileSource=source.slice(source.indexOf('const renderSources='),source.indexOf('const contributionCounters='));
const renderSource=source.slice(source.indexOf('function render(data)'),source.indexOf('function renderIfChanged('));
const revisionSource=source.slice(source.indexOf('function renderIfChanged('),source.indexOf('async function refreshFull('));
const plain=value=>JSON.parse(JSON.stringify(value));
function frozen(value){if(value&&typeof value==='object'){for(const child of Object.values(value))frozen(child);Object.freeze(value);}return value;}

function fixture(){
 const item={id:'lot-one',channelId:'alpha',status:'live',name:'A01',vendorId:'vendor-one',vendorName:'테스트 업체',startPrice:50000,note:'먹이 반응 좋음',attributes:{checklist:'gender:F|weight:35|birth:2025-04-12|morph:릴리화이트|memo:먹이 반응 좋음',parents:[{role:'sire',name:'아칸',media:[{url:'/fixtures/sire.webp'}]},{role:'dam',name:'스텔라',media:[{url:'/fixtures/dam.webp'}]},{role:'sibling',name:'동배 예시',media:[{url:'/fixtures/sibling.webp'}]}]},bidLog:[{name:'반복 입찰자',bidder_key:'p1',amount:10},{name:'반복 입찰자',bidder_key:'p1',amount:25},{name:'두 번째',bidder_key:'p2',amount:23},{name:'낮은 입찰',bidder_key:'p3',amount:5}]};
 return {channel:{id:'alpha',name:'테스트 방송',broadcastTheme:'native-studio',broadcastProfile:'standard',scoreboards:[]},state:{mode:'live',activeItemId:'lot-one',page2ParentsOn:true,page2BannerOn:true,page2BannerUrl:'/fixtures/banner.mp4',layoutPlacements:{'p2-info':{x:54,y:4,width:42,height:22,autoWidth:false,rightEdge:96}}},items:[item],assets:[],pricing:{bidUnitManwon:2},itemProgress:{current:2,total:10,completed:1,remaining:9},revision:1};
}
function harness(options={}){
 let now=0;const {document,window}=parseHTML('<html><body><main id="stage"></main></body></html>'),stage=document.getElementById('stage'),calls={native:0,legacy:0,releases:[],messages:[]};
 const legacy=()=>{calls.legacy++;};
 class Clock extends Date{static now(){return now;}}
 window.parent={postMessage:(message,origin)=>calls.messages.push({message,origin})};window.CreoBannerPlayer={release:node=>calls.releases.push(node),hydrate:legacy};window.CreoParentPhotos={release(){},hydrate:legacy};window.CreoBroadcastTextLayout={apply:legacy};window.CreoBroadcastItemNotes={hydrate:legacy};window.CreoAirportLayout={schedule:legacy};window.CreoClabCompat={schedule:legacy};window.CreoBroadcastAtelierLayout={schedule:legacy};
 const context=vm.createContext({document,window,stage,Date:Clock,channelId:'unrelated-preview-channel',page:options.page||2,editorMode:!!options.editor,editorP2Scene:'item',previewExamples:false,summaryStartedAt:0,lastP2View:null,lastRevision:null,location:{origin:'http://test.invalid'},CreoBroadcastProfiles:Profiles,CreoBroadcastStandby:Standby,CreoBroadcastItemNotes:Notes,CreoBroadcastSummary:Summary,CreoAuctionContract:Contract,CreoVendorOrder:Order,CreoBroadcastNative:Native,CreoBroadcastVendorMark:{hydrate(){}},CreoBroadcastSignature:Signature,CreoBroadcastThemes:Themes,CreoBroadcastNativeLayout:{apply:(_stage,state)=>{calls.native++;return state.layoutPlacements||{};},release:legacy},CreoContributionResult:{visible:()=>false},theme:channel=>Themes.apply(document,channel.broadcastTheme),applyLayoutPlacements:()=>{calls.legacy++;return {};},syncParentCaptionFont:legacy,hydrateOdometers:legacy,hydrateContributionCounters:legacy,matchMedia:()=>({matches:true}),pageOne:()=>{calls.legacy++;return '<section class="layer"></section>';},pageTwo:()=>{calls.legacy++;return '<section class="layer"><div class="item-copy">Legacy</div></section>';},profilePageThree:()=>{calls.legacy++;return '<section class="layer"></section>';},CREWART_DEFAULT_ASSETS:[]});
 context.CreoBroadcastMobile=require('../public/broadcast-mobile-renderer');
 context.CreoBroadcastIdentity=require('../public/broadcast-identity');
 context.atelierPreviewRequested=false;
 context.CreoBroadcastVendorMark={...require('../public/broadcast-vendor-mark'),hydrate(){}};
 for(const name of ['activeItem','bidSortValue','pageTwoBidRows','pageTwoInfoTraits','scoreboardRows','summaryScene','pageAssets']){assert.ok(single(name),name);vm.runInContext(single(name),context);}
 vm.runInContext(adapterSource+reconcileSource+renderSource+revisionSource,context);
 return {context,document,window,stage,calls,clock(value){now=value;},model(data,state=data.state,items=data.items,profile=Profiles.resolve(data.channel)){return context.nativeBroadcastModel(data,state,items,data.assets,data.itemProgress,profile);}};
}

test('native adapter scopes the active item to payload channel and reuses shared note, trait, bid and parent rules',()=>{
 const h=harness(),data=fixture();data.items.unshift({...data.items[0],channelId:'foreign',vendorName:'숨겨야 할 업체',bidLog:[{name:'타 채널 입찰',amount:999}]});frozen(data);const before=JSON.stringify(data),model=h.model(data);
 assert.equal(model.item,data.items[1]);assert.equal(model.channel,data.channel);assert.equal(model.state,data.state);assert.equal(model.assets,data.assets);assert.equal(model.progress,data.itemProgress);
 assert.deepEqual(plain(model.bids).map(row=>[row.name,row.amount]),[['반복 입찰자',25],['두 번째',23]]);assert.deepEqual(plain(model.traits).map(row=>row.text),['암컷','35g','2025-04-12']);assert.equal(model.note,'릴리화이트 · 먹이 반응 좋음');assert.deepEqual(plain(model.terms),['시작가 5만원','입찰단위 2만원']);
 assert.deepEqual(plain(model.parents).map(p=>[p.label,p.name,p.url]),[['부','아칸','/fixtures/sire.webp'],['모','스텔라','/fixtures/dam.webp'],['동배','동배 예시','/fixtures/sibling.webp']]);assert.equal(model.priceEnabled,true);assert.equal(model.soldEnabled,true);assert.equal(model.now,0);assert.equal(JSON.stringify(data),before);
});

test('throne P2 reads both settled leader lists separately from its live lot and clears missing results',()=>{
 const h=harness(),data=fixture();
 data.channel.broadcastTheme='material-clab-throne';
 const read=()=>h.context.nativeBroadcastModel(data,data.state,data.items,data.assets,data.itemProgress,Profiles.resolve(data.channel),'clab-throne');
 data.buyerLeaders=frozen({amount:[{name:'한나',total:625000}],count:[{name:'영수',count:4}]});
 const first=read();
 assert.deepEqual(plain(first.buyerLeaders),data.buyerLeaders);
 assert.deepEqual(plain(first.bids).map(b=>b.amount),[25,23,5]);
 data.buyerLeaders={amount:[{name:'한나',total:735000}],count:[]};
 assert.deepEqual(plain(read().buyerLeaders),data.buyerLeaders);
 delete data.buyerLeaders;
 assert.ok(!read().buyerLeaders);
});

test('RTB P2 formats bids, sale result and cumulative buyer names from the same profile without mutating the model',()=>{
 const h=harness(), data=fixture(), item=data.items[0], raw='부평//가상닉네임//010둘둘0';
 item.bidLog=[{name:raw,bidder_key:'p1',amount:20,region:'부평구'}];
 item.winnerAlias=raw;
 data.buyerLeaders={amount:[{name:raw,total:200000}]};
 frozen(data);
 const view=h.context.nativeBroadcastModel(data,data.state,data.items,[],data.itemProgress,Profiles.resolve(data.channel),'rtb-signal');
 assert.equal(view.bids[0].name,'가상닉네임 부평');
 assert.equal(view.item.winnerAlias,view.bids[0].name);
 assert.deepEqual(plain(view.buyerLeaders.amount),[{name:'가상닉네임 부평',total:200000}]);
 assert.equal(item.winnerAlias,raw);
});

test('standby adapter excludes every stale item detail and honors profile price/result restrictions',()=>{
 const h=harness(),data=fixture(),state={...data.state,mode:'standby'},model=h.model(data,state,data.items,{settings:{page2Price:false,soldEffectPage:3}});
 assert.equal(model.item,null);for(const key of ['traits','bids','terms','parents'])assert.deepEqual(plain(model[key]),[]);assert.equal(model.note,'');assert.equal(model.priceEnabled,false);assert.equal(model.soldEnabled,false);
 const missing=h.model(data,{...data.state,activeItemId:'not-found'});assert.equal(missing.item,null);assert.deepEqual(plain(missing.bids),[]);
});

test('P3 native adapter preserves channel-scoped summaries and the existing vendor-order contract',()=>{
 const h=harness({page:3}),data=fixture();data.state.page3Content='vendor-order';data.state.page3VendorOrder='테스트 업체\n두 번째 업체';data.items.push({id:'sold-one',channelId:'alpha',status:'sold',vendorId:'vendor-one',vendorName:'테스트 업체',soldPrice:170000,winnerAlias:'손님'},{id:'foreign-sale',channelId:'foreign',status:'sold',vendorName:'숨길 업체',soldPrice:999999});frozen(data);const before=JSON.stringify(data),model=h.model(data);
 assert.equal(model.contract,'vendor-order');assert.deepEqual(plain(model.summary.rows).map(row=>[row.name,row.total]),[['테스트 업체',170000]]);assert.equal(model.order[0].rows[0].current,true);assert.deepEqual(plain(model.order[1].rows).map(row=>row.name),['두 번째 업체','테스트 업체']);assert.equal(JSON.stringify(data),before);
});

test('P3 vendor marks reject a same-name asset with a different vendor ID and retain exact matches',()=>{
 const h=harness({page:3}),data=fixture();
 data.items=[{...data.items[0],status:'sold',soldPrice:170000}];
 data.assets=[{kind:'vendor',vendorId:'another-vendor',targetName:'테스트 업체',imageUrl:'/wrong-company.webp'}];
 frozen(data);const before=JSON.stringify(data),missing=h.model(data);
 assert.deepEqual(plain(missing.vendorMarks),[]);
 for(const markup of [h.context.CreoBroadcastMobile.render({...missing,mobile:'live'}),Signature.render({...missing,signature:'cinema'})]){
  const doc=parseHTML(markup).document;assert.equal(doc.querySelector('.mob-rank-logo,.sig-rank-logo'),null);assert.ok(doc.querySelector('.mob-rank-name,.sig-rank-name').textContent.includes('테스트 업체'));
 }
 assert.equal(JSON.stringify(data),before);
 const exact={...data,assets:[{...data.assets[0],vendorId:'vendor-one',imageUrl:'/correct-company.webp'}]},matched=h.model(exact);
 assert.deepEqual(plain(matched.vendorMarks),[{id:'vendor-one',name:'테스트 업체',logoUrl:'/correct-company.webp'}]);
 assert.equal(parseHTML(h.context.CreoBroadcastMobile.render({...matched,mobile:'live'})).document.querySelector('.mob-rank-logo').getAttribute('src'),'/correct-company.webp');
 const direct=h.model({...data,items:[{...data.items[0],vendorLogoUrl:'/explicit-company.webp'}]});
 assert.equal(direct.vendorMarks[0].logoUrl,'/explicit-company.webp');
});

test('P3 renderers never borrow a same-name logo from another identified ranking row',()=>{
 const h=harness({page:3}),data=fixture();
 data.items=[{...data.items[0],status:'sold',soldPrice:170000,vendorLogoUrl:'/vendor-one.webp'},{...data.items[0],id:'lot-two',vendorId:'vendor-two',status:'sold',soldPrice:90000}];
 frozen(data);const before=JSON.stringify(data),model=h.model(data);
 assert.deepEqual(plain(model.vendorMarks),[{id:'vendor-one',name:'테스트 업체',logoUrl:'/vendor-one.webp'}]);
 for(const render of [m=>h.context.CreoBroadcastMobile.render({...m,mobile:'live'}),m=>Signature.render({...m,signature:'cinema'})]){
  const doc=parseHTML(render(model)).document,rows=[...doc.querySelectorAll('.mob-rank-row,.sig-rank-row')];
  assert.equal(rows.length,2);assert.equal(rows[0].querySelector('img').getAttribute('src'),'/vendor-one.webp');assert.equal(rows[1].querySelector('img'),null);assert.match(rows[1].textContent,/90,000/);
  // Legacy summary keys use the name when no vendor ID was recorded.
  const legacy={...model,summary:{...model.summary,rows:[{key:'테스트 업체',name:'테스트 업체',total:90000}]}};
  assert.equal(parseHTML(render(legacy)).document.querySelector('img').getAttribute('src'),'/vendor-one.webp');
 }
 assert.equal(JSON.stringify(data),before);
});

test('competition native adapters select the profile group board even when another scoreboard is selected',()=>{
 for(const [profile,metric,unit]of [['cdcup-tournament','soldAmount','원'],['crewart-academy','points','점']]){
  const h=harness({page:3}),data=fixture();data.channel.broadcastProfile=profile;data.channel.groups=[{id:'one',name:'1팀'},{id:'two',name:'2팀'}];data.channel.scoreboards=[{id:'vendors',dimension:'vendor',metric:'soldCount',unit:'건'},{id:'teams',dimension:'group',metric,unit}];data.state.scoreboardId='vendors';data.items=[{id:'a',channelId:'alpha',status:'sold',vendorName:'별도 업체명',groupId:'one',soldPrice:30000,points:5},{id:'b',channelId:'alpha',status:'sold',vendorName:'다른 업체명',groupId:'two',soldPrice:20000,points:3}];frozen(data);const model=h.model(data);
  assert.equal(model.contract,profile==='cdcup-tournament'?'tournament':'academy');assert.equal(model.scoreUnit,unit);assert.deepEqual(plain(model.scoreRows).map(r=>[r.name,r.total]),[['1팀',metric==='points'?5:30000],['2팀',metric==='points'?3:20000]]);
 }
 const h=harness({page:3}),data=fixture();data.channel.broadcastProfile='crewart-academy';data.channel.groups=[{id:'one',name:'기숙사'}];data.items=[{id:'a',channelId:'alpha',status:'sold',groupId:'one',soldPrice:30000,points:7}];const fallback=h.model(data);assert.equal(fallback.scoreUnit,'점');assert.equal(fallback.scoreRows[0].total,7);
});

test('Grand Palace keeps both the ad playhead and scoreboard clock while photos move or bids change',()=>{
 const h=harness(),data=fixture();data.channel.broadcastTheme='material-grand-palace';
 h.context.CreoBroadcastMaterialLayout=require('../public/broadcast-material-layout');
 data.itemProgress={mode:'remaining',total:50,completed:26,current:34};
 data.state.page2ParentsOn=true;data.state.page2BannerOn=true;
 data.state.page2BannerUrl='/ad.mp4';
 h.context.render(data);
 const video=h.stage.querySelector('.mob-banner video'),rail=h.stage.querySelector('.gala-count');
 assert.ok(video&&rail);
 assert.equal(video.parentElement.dataset.layoutSlot,'p2-banner');
 video.currentTime=2.25;video.pause=()=>assert.fail('ad interrupted');
 data.state.page2ParentsOn=false;data.items[0].bidLog=[{amount:30,name:'새 입찰자'}];h.context.render(data);
 assert.equal(h.stage.querySelector('video'),video);assert.equal(h.stage.querySelector('.gala-count'),rail);
 assert.equal(video.parentElement.dataset.layoutSlot,'p2-solo-banner');
 data.state.page2ParentsOn=true;h.context.render(data);
 assert.equal(h.stage.querySelector('video'),video);assert.equal(video.currentTime,2.25);
 assert.equal(video.parentElement.dataset.layoutSlot,'p2-banner');
});

test('native render branch uses its layout adapter exclusively and does not mutate stored data or placements',()=>{
 const h=harness({editor:true}),data=frozen(fixture()),before=JSON.stringify(data);h.context.render(data);
 assert.equal(h.calls.native,1);assert.equal(h.calls.legacy,0);assert.ok(h.stage.querySelector('.native-scene'));assert.equal(h.stage.querySelector('.item-copy,.layer'),null);assert.equal(h.document.body.dataset.broadcastNative,'1');assert.equal(h.document.body.dataset.broadcastAtelier,undefined);
 assert.equal(h.stage.querySelector('.native-info h1').textContent,'A01');assert.equal(h.calls.messages.length,1);assert.equal(h.calls.messages[0].origin,'http://test.invalid');assert.equal(h.calls.messages[0].message.type,'creo-layout-ready');assert.deepEqual(plain(h.calls.messages[0].message.placements),plain(data.state.layoutPlacements));assert.equal(JSON.stringify(data),before);
});

test('photo-phase reconciliation preserves the playing banner node, current time and edited layout attributes',()=>{
 const h=harness(),data=fixture();h.context.render(data);const scene=h.stage.querySelector('.native-scene'),banner=h.stage.querySelector('[data-layout-slot="p2-banner"]'),video=banner.querySelector('video'),info=h.stage.querySelector('[data-layout-slot="p2-info"]'),firstPhoto=h.stage.querySelector('.native-parent');let paused=0,loaded=0;video.pause=()=>paused++;video.load=()=>loaded++;video.currentTime=3.75;info.style.setProperty('--layout-width','37%');info.dataset.layoutCustom='1';
 h.clock(5000);h.context.render(data);
 assert.equal(h.stage.querySelector('.native-scene'),scene);assert.equal(h.stage.querySelector('[data-layout-slot="p2-banner"]'),banner);assert.equal(h.stage.querySelector('.native-banner video'),video);assert.equal(video.currentTime,3.75);assert.equal(paused,0);assert.equal(loaded,0);assert.equal(h.stage.querySelector('[data-layout-slot="p2-info"]'),info);assert.equal(info.style.getPropertyValue('--layout-width'),'37%');assert.equal(info.dataset.layoutCustom,'1');assert.notEqual(h.stage.querySelector('.native-parent'),firstPhoto);assert.equal(h.stage.querySelector('.native-parent img').getAttribute('src'),'/fixtures/dam.webp');
 const changed={...data,state:{...data.state,page2BannerUrl:'/fixtures/new-banner.mp4'}};h.context.render(changed);assert.notEqual(h.stage.querySelector('.native-banner video'),video);assert.equal(paused,1);assert.equal(loaded,1);assert.equal(video.hasAttribute('src'),false);
});

test('native photo rotation refreshes at its boundary without polling writes or replaying unchanged media',()=>{
 const h=harness(),data=fixture();h.context.renderIfChanged(data);const video=h.stage.querySelector('video');video.currentTime=1.25;video.pause=()=>assert.fail('unchanged banner paused');video.load=()=>assert.fail('unchanged banner reloaded');
 h.clock(4999);h.context.renderIfChanged(data);assert.equal(h.calls.native,1);h.clock(5000);h.context.renderIfChanged(data);assert.equal(h.calls.native,2);assert.equal(h.stage.querySelector('video'),video);assert.equal(video.currentTime,1.25);assert.equal(h.stage.querySelector('.native-parent img').getAttribute('src'),'/fixtures/dam.webp');
 const disabled={...data,state:{...data.state,page2ParentsOn:false},revision:2};h.context.renderIfChanged(disabled);const calls=h.calls.native;h.clock(10000);h.context.renderIfChanged(disabled);assert.equal(h.calls.native,calls);assert.equal(h.stage.querySelector('.native-parent'),null);assert.equal(h.calls.legacy,0);assert.deepEqual(h.calls.messages,[]);
});

for(const id of ['cinema-premiere','jjun-signature','rtb-research','superleague-live','national-show'])test(id+' integrates with actual adapters, retains media, and cannot mutate the source',()=>{
 const h=harness(),data=fixture();data.channel.broadcastTheme=id;frozen(data);const before=JSON.stringify(data);
 h.context.renderIfChanged(data);const scene=h.stage.querySelector('.sig-scene'),banner=h.stage.querySelector('.sig-banner video'),info=h.stage.querySelector('.sig-info');assert.ok(scene);assert.ok(banner);banner.currentTime=2.25;banner.pause=()=>assert.fail('unchanged banner paused');banner.load=()=>assert.fail('unchanged banner reloaded');
 assert.equal(info.querySelector('.sig-lot strong').textContent,'A01');assert.equal(info.querySelector('.sig-vendor').textContent,'테스트 업체');assert.equal(h.stage.querySelector('.sig-bid-value').textContent,'25만');
 h.clock(5000);h.context.renderIfChanged(data);assert.equal(h.stage.querySelector('.sig-scene'),scene);assert.equal(h.stage.querySelector('.sig-banner video'),banner);assert.equal(banner.currentTime,2.25);assert.equal(h.stage.querySelector('.sig-info'),info);assert.equal(h.stage.querySelector('.sig-parent img').getAttribute('src'),'/fixtures/dam.webp');assert.equal(h.calls.native,2);assert.equal(h.calls.legacy,0);assert.equal(JSON.stringify(data),before);
});

for(const id of ['mobile-live','mobile-collection','mobile-focus','mobile-score'])test(id+' preserves independent media and layout nodes during live updates',()=>{
 const h=harness(),data=fixture();data.channel.broadcastTheme=id;data.items[0].vendorLogoUrl='/fixtures/vendor.webp';frozen(data);const before=JSON.stringify(data);
 h.context.renderIfChanged(data);const scene=h.stage.querySelector('.mob-scene'),video=h.stage.querySelector('.mob-banner video'),info=h.stage.querySelector('.mob-info'),logoSlot=h.stage.querySelector('[data-layout-slot="p2-vendor-logo"]'),logo=logoSlot.querySelector('.p2-vendor-mark img');
 assert.ok(scene);assert.equal(info.querySelector('.mob-lot').textContent,'A01');assert.equal(h.stage.querySelector('.mob-bid-value').textContent,'25만');
 video.currentTime=2.25;video.pause=()=>assert.fail('unchanged video paused');video.load=()=>assert.fail('unchanged video reloaded');
 h.clock(5000);h.context.renderIfChanged(data);
 assert.equal(h.stage.querySelector('.mob-scene'),scene);assert.equal(h.stage.querySelector('.mob-banner video'),video);assert.equal(video.currentTime,2.25);assert.equal(h.stage.querySelector('.mob-info'),info);assert.equal(h.stage.querySelector('[data-layout-slot="p2-vendor-logo"]'),logoSlot);assert.equal(logoSlot.querySelector('.p2-vendor-mark img'),logo);assert.equal(info.querySelector('.p2-vendor-mark'),null);assert.equal(h.stage.querySelector('.mob-parent img').getAttribute('src'),'/fixtures/dam.webp');
 assert.equal(h.calls.native,2);assert.equal(h.calls.legacy,0);assert.equal(JSON.stringify(data),before);
});
