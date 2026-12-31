(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./broadcast-themes'):root.CreoBroadcastThemes,typeof module==='object'&&module.exports?require('./broadcast-atelier-presets'):root.CreoBroadcastAtelierPresets,typeof module==='object'&&module.exports?require('./broadcast-material-layout'):root.CreoBroadcastMaterialLayout);if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastAtelierPreview=api;})(typeof globalThis!=='undefined'?globalThis:this,function(Registry,Atelier,MaterialLayout){
'use strict';
// Display-only samples. Brand artwork is real; auction values and bidders are fictional.
const legacyThemes=Object.freeze([{"id":"national-show","name":"전크자 · 전국 무대","description":"실사 공개방송 무대와 회차별 지역 판넬","panel":"#f9fbff","raised":"#fff","text":"#173d6c","muted":"#526880","accent":"#163f75","signature":true},{"id":"cinema-premiere","name":"시네마 · 프리미어","description":"대담한 타이틀과 레드 라인의 스트리밍 방송","panel":"#141414","raised":"#242424","text":"#ffffff","muted":"#b9b9b9","accent":"#ed1c24","signature":true},{"id":"jjun-signature","name":"쭌이네 · 시그니처","description":"공식 로고와 명조 활자의 고급 경매 방송","panel":"#fcfaf5","raised":"#f5f1e8","text":"#102c3b","muted":"#58636a","accent":"#102c3b","signature":true},{"id":"rtb-research","name":"RTB · 리서치","description":"번호 체계와 규칙선의 연구소 에디토리얼","panel":"#f7f8f0","raised":"#e9edde","text":"#171c18","muted":"#515a50","accent":"#d5ef64","signature":true},{"id":"superleague-live","name":"슈퍼리그 · 라이브","description":"점수판과 순위 레일의 스포츠 중계","panel":"#091d39","raised":"#102d50","text":"#ffffff","muted":"#c2cbd7","accent":"#c9fa39","signature":true},{"id":"native-studio","name":"네이티브 스튜디오","description":"얇은 구분선과 또렷한 정보 위계","panel":"#f5f5f7","raised":"#ffffff","text":"#1d1d1f","muted":"#6e6e73","accent":"#007aff"},{"id":"royal-lacquer","name":"전크자 · 조선 어보","description":"주홍과 상아색, 기록 전시의 명조 활자","panel":"#351512","raised":"#58231b","text":"#fff4db","muted":"#e2c8a7","accent":"#e4bc68"},{"id":"joseon-archive","name":"전크자 · 조선 서고","description":"여백과 장부선의 단정한 편집 지면","panel":"#e9dfc5","raised":"#f7efd9","text":"#25251f","muted":"#575549","accent":"#6b392e"},{"id":"jjun-saleroom","name":"쭌이네 · 프라이빗 살롱","description":"공식 로고와 경매 도록의 정제된 활자","panel":"#17201d","raised":"#27362e","text":"#fff5e3","muted":"#d1c1a6","accent":"#d9b376"},{"id":"rtb-optic","name":"RTB · 옵틱","description":"광학 측정표와 표본 번호의 정보 구조","panel":"#171820","raised":"#292b38","text":"#f2f6ff","muted":"#bac4d8","accent":"#b9c9f6"},{"id":"superleague-arena","name":"전크자 · 슈퍼리그","description":"큰 점수와 대비가 선명한 경기 중계","panel":"#101a27","raised":"#25394d","text":"#f5f7fb","muted":"#c1ccd8","accent":"#f2be72"},{"id":"gallery-white","name":"뮤지엄 에디션","description":"넓은 여백과 얇은 전시 캡션","panel":"#eeede8","raised":"#faf9f4","text":"#222a2c","muted":"#546064","accent":"#486c76"},{"id":"noir-premiere","name":"프리미어 누아르","description":"영화 크레딧의 절제된 흑백 타이포","panel":"#151416","raised":"#29262b","text":"#faf2e8","muted":"#d0bfc0","accent":"#dcc5ad"},{"id":"editorial-live","name":"에디토리얼 라이브","description":"왼쪽 제목과 오른쪽 순위의 편집 지면","panel":"#e5e6df","raised":"#f6f6ec","text":"#172d3e","muted":"#4e5e65","accent":"#bf4b33"},{"id":"collector-walnut","name":"컬렉터스 월넛","description":"따뜻한 경매 도록과 중앙 제목","panel":"#32251e","raised":"#4b382a","text":"#f9edd8","muted":"#d4bfa2","accent":"#dfb775"},{"id":"signal-studio","name":"시그널 스튜디오","description":"공영 뉴스의 명료한 헤드라인과 자막","panel":"#e6dbc4","raised":"#fff1d6","text":"#272b30","muted":"#5e5a50","accent":"#b54d24"},{"id":"sapphire-desk","name":"사파이어 데스크","description":"금융 방송의 숫자와 데이터 위계","panel":"#102a43","raised":"#254b66","text":"#f2f7fc","muted":"#bdd2e2","accent":"#b4e1ee"},{"id":"carbon-grid","name":"카본 그리드","description":"모듈식 기술 표와 정렬된 수치","panel":"#171b20","raised":"#303740","text":"#f5f5f0","muted":"#bac1c8","accent":"#f0a55b"},{"id":"national-stage","name":"전크자 · 기존 컬러","description":"기존 청록·자주 컬러와 흰색 이름칸의 방송 자막","panel":"#ffffff","raised":"#ffffff","text":"#173d6c","muted":"#526880","accent":"#17aaaf","classic":true}].map(t=>Object.freeze({...t,background:t.classic?'/assets/broadcast-signature/national-show-studio.webp':t.signature?'/assets/broadcast-signature/'+t.id+'-studio.webp':'/assets/broadcast-atelier/'+(t.id==='native-studio'?'gallery-white':t.id)+'-studio.webp',backgroundDownload:t.classic?'/assets/broadcast-signature/national-show-studio.jpg':t.signature?'/assets/broadcast-signature/'+t.id+'-studio.jpg':'/assets/broadcast-atelier/'+(t.id==='native-studio'?'gallery-white':t.id)+'-studio.jpg',thumbnail:t.signature?'/assets/broadcast-signature/'+t.id+'-preview.webp':'/assets/broadcast-atelier/'+t.id+'-preview.webp',frame:''})));
const mobileColors={
 'material-grand-palace':{panel:'#101b29',raised:'#22374a',text:'#fff7e7',muted:'#eedabc',accent:'#ffcd77'},
 'material-rtb-signal':{panel:'#242427',raised:'#393838',text:'#fffcf5',muted:'#e5e1dc',accent:'#f4d8a4'},
 'mobile-live':{panel:'#f5f7fb',raised:'#ffffff',text:'#14253d',muted:'#506075',accent:'#155eef'},
 'mobile-collection':{panel:'#102844',raised:'#faf8f2',text:'#142a43',muted:'#526274',accent:'#175cd3'},
 'mobile-focus':{panel:'#101820',raised:'#1b2a34',text:'#f7fbff',muted:'#becdd8',accent:'#52e5ef'},
 'mobile-score':{panel:'#f7f9fc',raised:'#ffffff',text:'#122845',muted:'#526478',accent:'#c93932'}
};
const registry=Registry?.presets||legacyThemes;
const themes=Object.freeze(registry.map(p=>{
 const previous=legacyThemes.find(t=>t.id===p.id),mobile=mobileColors[p.id],background=p.material||mobile?p.studio:(previous?.background||'');
 return Object.freeze({panel:'#f5f5f7',raised:'#ffffff',text:'#1d1d1f',muted:'#6e6e73',accent:'#007aff',...previous,...p,...(mobile||{}),background,backgroundDownload:p.material?background:mobile?background.replace(/\.webp$/,'.jpg'):(previous?.backgroundDownload||''),thumbnail:p.thumbnail||(mobile?'/assets/broadcast-mobile/'+p.id+'-preview.webp':(previous?.thumbnail||'')),frame:''});
}));
const groups=()=>Atelier?.selectionGroups?Atelier.selectionGroups(themes):[{id:'maintained',label:'테마',description:'',themes}];
const supported=id=>themes.some(t=>t.id===id),resolve=id=>themes.find(t=>t.id===id)||null;
const box=(x,y,width,height,fontScale=1)=>({x,y,width,height,fontScale,opacity:100,visible:true});
function data(id,params){
 const concept=resolve(id);if(!concept)return null;params=params||new URLSearchParams();
 const variant=params.get('previewCase'),long=variant==='long',empty=variant==='empty',size=params.get('previewSize')||'normal';
 const channelId='atelier-preview',vendorNames=long?['느티나무 크레스티드 브리딩 스튜디오','달빛 정원 프리미엄 게코 하우스','푸른 숲 파충류 연구소','은하수 게코 브리딩','별빛 크레 컬렉션','봄날 도마뱀']:['느티게코','달빛크레','푸른숲','은하수','별빛크레','봄날게코'];
 if(concept.material){vendorNames.splice(2);if(!long){vendorNames[0]='쭌이네';vendorNames[1]='크레마인';}}
 const placements={'p1-host-1':box(4,76,43,11),'p1-host-2':box(53,76,43,11),'p1-ticker':box(4,90,92,7),'p2-progress':box(4,5,9,9),'p2-info':box(44,5,52,18),'p2-bidders':box(4,61,26,25),'p2-parents':box(79,63,17,22),'p2-ticker':box(4,90,92,7),'p2-waiting':box(35,29,30,25),'p3-board':box(18,9,64,79)};
 if(size==='compact'){placements['p1-host-1']=box(7,78,36,9,.85);placements['p1-host-2']=box(57,78,36,9,.85);placements['p2-info']=box(54,5,42,15,.85);placements['p2-bidders']=box(4,65,24,21,.85);placements['p3-board']=box(24,13,52,73,.9);}
 if(size==='wide'){placements['p1-host-1']=box(4,78,44,9);placements['p1-host-2']=box(52,78,44,9);placements['p2-info']=box(33,5,63,14);placements['p2-bidders']=box(4,65,32,21);placements['p3-board']=box(9,15,82,71);}
 if(size==='tall'){placements['p1-host-1']=box(8,68,35,19);placements['p1-host-2']=box(57,68,35,19);placements['p2-info']=box(58,5,38,26,.85);placements['p2-bidders']=box(4,48,24,38,.9);placements['p3-board']=box(27,5,46,84,.85);}
 if(['compact','wide','tall'].includes(size)){for(const slot of ['p2-info','p2-progress','p2-bidders'])placements[slot].autoWidth=false;placements['p2-info'].rightEdge=placements['p2-info'].x+placements['p2-info'].width;}
 const channel={id:channelId,name:concept.name,shortName:'경매 미리보기',description:'샘플 방송 화면',status:'active',dataAdapter:'platform',broadcastProfile:'standard',broadcastTheme:id,broadcastDefaults:{layoutPreset:'standard-v1'},shippingDefaults:{deliverySchedule:{enabled:true,auctionDate:'2026-12-15'}},theme:{primary:concept.accent,secondary:concept.muted,background:concept.panel,surface:concept.raised,text:concept.text},features:{broadcast:true,scoreboards:true},scoreboards:[],overlay:{skin:'clean',layout:'balanced'}};
 const state={mode:empty?'standby':'live',activeItemId:empty?'':'sample-live',page1HostsOn:true,hostName1:empty?'':long?'홍길동 특별 초대 진행자':'홍길동',hostRole1:empty?'':long?'느티나무 크레스티드 브리딩 스튜디오 대표':'느티게코',hostName2:empty?'':long?'김별빛 브리딩 스튜디오':'김별빛',hostRole2:empty?'':long?'게코 브리딩 연구소 스페셜 게스트':'별빛크레',hostName3:'',page1TickerOn:true,page1Ticker:'매주 새로운 만남 · 라이브 경매',page1TickerInterval:30,page1BannerOn:false,page2InfoOn:true,page2NoteOn:true,page2VendorTagOn:true,page2ProgressOn:true,page2BiddersOn:true,page2BiddersFontSize:24,page2ItemFontSize:36,page2ParentsOn:false,page2PhotoOn:false,page2PriceOn:false,page2SoldOn:true,page2TickerOn:true,page2Ticker:'입찰 시 숫자만 입력해 주세요.',page2TickerInterval:30,page2BannerOn:false,page3On:true,page3Content:'summary',page3VendorRankingOn:true,page3BuyerRankingOn:false,page3RankingInterval:30,page3Title:'업체별 낙찰금액',page3BannerOn:false,layoutPlacements:placements};
 const items=empty?[]:[{id:'sample-live',channelId,status:'live',name:'A01',lotNumber:1,vendorId:'sample-vendor-0',vendorName:vendorNames[0],startPrice:50000,note:long?'부모 정보 확인 완료 · 먹이 반응 좋음 · 사진과 개체 설명을 확인한 뒤 신중하게 입찰해 주세요.':'먹이 반응 좋음',attributes:{checklist:'gender:F|weight:28|birth:2025-04-12'},bidLog:[{name:long?'별빛을 닮은 아주 긴 입찰자':'별빛손님',amount:35},{name:long?'오늘도 행복한 게코생활':'봄날손님',amount:32},{name:'새벽손님',amount:30}]},...vendorNames.map((vendorName,i)=>({id:'sample-sold-'+i,channelId,status:'sold',name:'B'+String(i+1).padStart(2,'0'),vendorId:'sample-vendor-'+i,vendorName,soldPrice:[1580000,1240000,960000,830000,650000,420000][i],winnerAlias:'샘플 손님 '+(i+1)}))];
 if(concept.throne){state.page3BuyerRankingOn=true;state.page3VendorRankingOn=false;}
 const assets=[];
 if(concept.material){
  channel.name=channel.shortName='쭌이네 × 크레마인';
  channel.shippingDefaults.deliverySchedule.auctionDate='2026-12-01';
  if(!long&&!empty){state.hostName1='쭌이네';state.hostName2='크레마인';state.hostRole1=state.hostRole2='';}
  state.page2PriceOn=true;state.page2ParentsOn=true;state.page1ProgressOn=false;state.page2ProgressOn=true;state.page2TickerOn=true;
  state.page1Ticker='쭌이네 × 크레마인 라이브 경매';
  if(items[0]){items[0].attributes.parents=[{role:'sire',name:'사진 예시',media:[{url:'/assets/broadcast-materials/demo-gecko.webp'}]}];if(!long)items[0].bidLog.push({name:'가을손님',amount:28},{name:'여름손님',amount:26});}
  const layout=MaterialLayout?.defaults(id)||{};
  if(size!=='normal'){for(const slot of ['p1-host-1','p1-host-2','p2-info','p2-bidders','p3-board'])layout[slot]=placements[slot];}
  state.themeLayoutPlacements={[id]:layout};state.layoutPlacements=JSON.parse(JSON.stringify(layout));
  assets.push({id:'sample-logo-0',kind:'vendor',vendorId:'sample-vendor-0',targetName:vendorNames[0],imageUrl:'/assets/jjunine/official-logo-alpha.png'},{id:'sample-logo-1',kind:'vendor',vendorId:'sample-vendor-1',targetName:vendorNames[1],imageUrl:'/assets/broadcast-materials/cremine-logo.webp'});
 }
 if(concept.throne&&params.get('edition')==='clab-20270107'){
  channel.moonPreview=true;
  channel.name=channel.shortName='씨랩 · 새해 첫 입찰';
  channel.shippingDefaults.deliverySchedule.auctionDate='2027-01-07';
  state.page1ProgressOn=true;
  state.page1Ticker=state.page2Ticker='새해 첫 입찰  ·  네이버 밴드에서 크레용 검색';
  state.page2ItemFontSize=33;state.page2BiddersFontSize=20;
  assets.length=0;
  if(!empty&&!long){
   Object.assign(state,{hostName1:'김별빛',hostRole1:'씨랩 진행',hostName2:'한하늘',hostRole2:'스페셜 게스트'});
   Object.assign(items[0],{name:'A01',vendorName:'달빛게코',note:'먹이 반응 양호',startPrice:50000});
   items[0].attributes.parents[0].name='겨울별';
   items[0].bidLog=[{name:'김별빛',amount:35},{name:'은하수',amount:32},{name:'크레별',amount:30}];
   const sample=items[1];
   items.length=1;
   items.push(...['크레별','크레별','은하수','은하수','은하수','김별빛'].map((winnerAlias,i)=>({...sample,id:'moon-'+i,winnerAlias,soldPrice:[180000,190000,110000,95000,70000,650000][i]})));
   if(variant==='sold'){state.mode='sold';items[0].status='sold';items[0].soldPrice=350000;items[0].winnerAlias='김별빛';}
  }
 }
 const gala=id==='material-grand-palace';
 if(gala){
  channel.name=channel.shortName='전국 크레大자랑';
  channel.shippingDefaults.deliverySchedule.auctionDate='2026-12-23';
  state.page1ProgressOn=true;
  state.page1Ticker=state.page2Ticker='출품 순서는 현장 추첨으로 정합니다.\n입찰 금액은 만원 단위로 입력해 주세요.';
  if(!empty&&!long)Object.assign(state,{hostName1:'김동욱',hostRole1:'크레용 대구본점 대표',hostName2:'해치랩스튜디오',hostRole2:'특별 패널'});
  if(items.length){
   items[0].name='A34';
   items[0].vendorId='sample-live-vendor';
   items[0].vendorName=long?'느티나무 대자랑 브리딩 스튜디오':'달빛크레';
   items[0].startPrice=2000000;
   items[0].bidLog[0].amount=245;
   if(!long)items[0].note='릴리화이트 · 헷 아잔틱. 첫 산란 전.';
   items.push(...['푸른숲','은하수','별빛크레'].map((vendorName,i)=>({...items[1],id:'sample-gala-'+i,vendorId:'sample-gala-brand-'+i,vendorName,name:'A0'+(i+3),winnerAlias:'별빛손님 '+(i+1),soldPrice:960000-i*130000})));
  }
 }
 if(id==='material-rtb-signal'){
  channel.name=channel.shortName='RTB';
  channel.shippingDefaults.deliverySchedule.auctionDate='2026-12-15';
  state.page1ProgressOn=true;
  state.page1Ticker='RTB 첫 방송  ·  12월 15일 화요일 밤 8시';
  if(items.length&&params.get('page')==='2'){
   items[1].winnerAlias=long?'제주에서온아주긴이름의크레수집가':'달빛손님';
   items[2].winnerAlias='여름손님';
   items.push({...items[1],id:'sample-sold-2',name:'B03',soldPrice:long?10765678:310000},
              {...items[2],id:'sample-sold-3',name:'B04',winnerAlias:'푸른숲',soldPrice:780000});
  }
  if(items[0]&&!long)items[0].note='릴리화이트 · 헷 아잔틱. 첫 산란 전.';
 }
 return {channel,state,items,vendors:vendorNames.map((name,i)=>({id:'sample-vendor-'+i,name})),assets,pricing:{bidUnitManwon:1},itemProgress:gala?{mode:'remaining',current:empty?0:34,total:empty?0:50,completed:empty?0:5,remaining:empty?0:45}:empty?{current:0,total:0,completed:0,remaining:0}:{current:12,total:34,completed:11,remaining:23},revision:1,broadcastEpoch:'atelier-static-preview'};
}
return Object.freeze({themes,groups,supported,resolve,data,defaultTheme:'material-graphite-glass'});
});
