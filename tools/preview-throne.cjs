'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'..');
function fixture(){
 let provider;
 Object.defineProperty(window,'CreoBroadcastAtelierPreview',{configurable:true,get:()=>provider,set(api){provider={...api,data(theme,params){
  const d=api.data(theme,params),kind=params.get('qaCase')||'normal',long=['long','huge','narrow','logo'].includes(kind);
  if(params.get('edition')==='clab-20270107')return d;
  d.channel={...d.channel,id:'clab-1210',name:'씨랩 · 12월 10일 열성모프 특집',shortName:'C-LAB · 열성의 왕좌',broadcastTheme:theme,broadcastProfile:'standard',shippingDefaults:{deliverySchedule:{auctionDate:'2026-12-10'}}};
  const s=d.state;s.themeLayoutPlacements={[theme]:{}};s.hostName1='김동욱';s.hostRole1='크레용 대구 본점 대표';s.hostName2='AMJI';s.hostRole2='크레용 대구 본점';s.hostName3='';s.hostRole3='';
  s.page1ProgressOn=true;s.page2ProgressOn=true;s.page1TickerOn=true;s.page2TickerOn=true;s.page1BannerOn=false;s.page2BannerOn=false;s.page3BannerOn=false;s.page1Ticker='12월 10일 목요일 밤 8시 · BAND에서 크레용 검색';s.page2Ticker='씨랩 열성모프 특집 · 검수용 가상 출품·입찰 데이터';
  s.page2PhotoOn=false;s.page2InfoOn=true;s.page2ParentsOn=true;s.page2VendorLogoOn=false;s.page2ItemFontSize=33;s.page2BiddersFontSize=20;s.page3On=true;s.page3Content='summary';
  s.page3BuyerRankingOn=true;s.page3VendorRankingOn=false;
  d.assets=[];d.items.forEach(i=>{i.channelId=d.channel.id;});
  const item=d.items[0];item.name=long?'A01 · 초초 아잔틱 릴리화이트 콤보':'A01';item.vendorName=long?'크레용 대구 본점 프리미엄 크레스티드게코 브리딩 스튜디오':'크레에이트';item.startPrice=50000;item.note=long?'부모 정보 확인 완료. 먹이 반응 양호. 실물 색상과 상세 사진을 확인한 뒤 입찰해 주세요.':'100% 헷 아잔틱 · 부모 정보 확인';
  d.pricing={...d.pricing,bidUnitManwon:kind==='zero-unit'?0:1};
  item.attributes.checklist=long?'gender:F|weight:37.8|birth:26.04.15|morph:초초 아잔틱 릴리화이트 100% 헷': 'gender:F|weight:18.2|birth:26.04.15|morph:초초';
  item.bidLog=[{name:long?'크레스티드게코를사랑하는아주긴이름의입찰자':'김별빛',amount:long?12345.6789:35},{name:long?'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnop':'은하수',amount:long?11000:32},{name:long?'부산 크레 브리딩 스튜디오 손님':'크레별',amount:long?10000:30}];
  if(kind==='five'||kind==='over-five')item.bidLog.forEach((bid,i)=>{bid.name=['가나다라마','한글다섯칸','바다하늘별'][i]+(kind==='over-five'?'여섯째이후':'');});
  if(kind==='terms'){item.startPrice=2150000;d.pricing.bidUnitManwon=0.5;item.bidLog[0].amount=215.5;}
  item.attributes.parents=[{role:'sire',name:long?'아잔틱 프리미엄 브리딩 스튜디오 종모 개체':'부 개체',media:[{url:'/assets/broadcast-materials/demo-gecko.webp'}]}];
  d.items=d.items.slice(0,1).concat(['체크메이트','YYC','더블디게코','셀렙','도레미','크레에이트','크레용 대구본점','크레용 대전점'].map((v,n)=>({...item,id:'sold-'+n,name:'A'+(n+2),vendorId:'vendor-'+n,vendorName:long&&n===3?'아주 긴 업체명 프리미엄 크레스티드 게코 스튜디오':v,status:'sold',soldPrice:long?987654321-n*15000:1560000-n*120000,vendorLogoUrl:'',attributes:{},bidLog:[]})));
  d.itemProgress={current:1,total:34,completed:0,remaining:34};
  if(params.get('page')==='2'){
   const names=long?item.bidLog.map(b=>b.name):['김민준','이서연','박지훈','윤하늘'];
   const buyers=[0,1,1,2,2,2,2,3],prices=[860000,320000,300000,100000,100000,100000,100000,50000];
   if(kind==='short'||kind==='no-sales')d.items=[item];
   else{
    d.items.slice(1).forEach((row,n)=>{
     const index=buyers[n];
     Object.assign(row,{winnerAlias:names[index]||'윤하늘',winnerPublicKey:'demo-'+index,soldPrice:long?98765432:prices[n]});
    });
    d.itemProgress={current:9,total:34,completed:8,remaining:26};
   }
   s.page2Ticker='씨랩 노멀 특집 · 검수용 가상 출품·입찰 데이터';
  }
  if(params.get('page')==='3'){
   const names=long?['크레스티드게코를사랑하는아주긴이름의낙찰자','ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnop','부산 크레 브리딩 스튜디오 손님']:['김별빛','은하수','크레별'];
   d.items=d.items.slice(1).map((i,n)=>({...i,winnerAlias:names[n<1?0:n<4?1:2],winnerPublicKey:'buyer-'+(n<1?0:n<4?1:2),soldPrice:long?987654321:(n===0?2150000:n<4?300000:100000)}));
  }
  if(kind==='narrow')s.themeLayoutPlacements={[theme]:{'p2-info':{x:70,y:3,width:25,height:8,fontScale:1,visible:true,opacity:100,rightEdge:97.5,autoWidth:false},'p2-bidders':{x:2.5,y:22.2,width:10,height:10,fontScale:1,visible:true,opacity:100,backgroundOpacity:62,autoWidth:false}}};
  if(kind==='banner'){
   s.themeLayoutPlacements={[theme]:{
    'p2-progress':{x:.3,y:.29,width:17,height:9},'p2-bidders':{x:0,y:11,width:18.5,height:65,opacity:100,autoWidth:true},
    'p2-banner':{x:.7,y:73.03,width:17,height:18},'p2-ticker':{x:2.5,y:91.8,width:95,height:5,fontScale:1.6}
   }};
   s.page2BiddersOpacity=94;s.page2BannerOn=true;s.page2BannerUrl='/assets/clab-throne/seven-blade-crest.webp';
  }
  if(kind==='empty'){d.items=[];s.activeItemId='';s.mode='standby';}
  if(kind==='moved')s.themeLayoutPlacements={[theme]:{'p3-buyer-amount':{x:64,y:10,width:22,height:30,fontScale:1,opacity:100,visible:true},'p3-buyer-count':{x:38,y:60,width:22,height:30,fontScale:1,opacity:100,visible:true}}};
  if(kind==='short'){item.name='A1';item.vendorName='YYC';item.note='완료';item.attributes.checklist='';item.attributes.parents=[];item.bidLog=[{name:'별',amount:10}];}
  if(kind==='sibling'){item.attributes.photo_sibling=item.attributes.parents[0].media[0].url;item.attributes.photo_sibling_name='동배 예시';delete item.attributes.parents;}
  if(kind==='mating'){item.attributes.photo_mating=item.attributes.parents[0].media[0].url;delete item.attributes.parents;}
  if(kind==='sold'){s.mode='sold';item.status='sold';item.soldPrice=350000;item.winnerAlias='김별빛';}
  if(kind==='off')s.page3On=false;
  if(kind==='order'){s.page3Content='vendor-order';}
  if(kind==='quiz'){s.quizOn=true;s.quizStatus='closed';s.quizQuestion='오늘 방송은 어떤 특집일까요?';s.quizAnswer='열성모프';s.quizWinner='김별빛';}
  if(kind==='price'){s.page2BiddersOn=false;s.page2PriceOn=true;}
  if(kind==='logo'){s.page2VendorLogoOn=true;item.vendorLogoUrl='/assets/clab-throne/seven-blade-crest.webp';}
  if(kind==='font'){s.page2ItemFontSize=36.3;s.page2BiddersFontSize=22;}
  if(params.get('backdrop')==='1'){addEventListener('DOMContentLoaded',()=>{document.body.style.background="linear-gradient(#09192580,#09192580),url('/assets/clab-throne/throne-studio.webp') center/cover";});}
  if(params.get('qaEdition')==='moon'){
   Object.assign(d.channel,{id:'clab-20270107',name:'씨랩 · 1월 7일',shortName:'씨랩 1월 7일',description:'',broadcastProfile:'creyon-metal',shippingDefaults:{deliverySchedule:{auctionDate:'2027-01-07'}}});
   for(const i of d.items)i.channelId=d.channel.id;
   Object.assign(s,{page1HostsOn:true,hostName1:'김별빛',hostName2:'한하늘',hostRole1:'씨랩 진행',hostRole2:'스페셜 게스트',
    page1Ticker:'네이버 밴드에서 크레용을 검색하세요',page2Ticker:'새해 첫 입찰  ·  네이버 밴드에서 크레용 검색'});
   if(!long&&kind==='normal'){item.vendorName='달빛게코';item.note='먹이 반응 양호';item.attributes.parents[0].name='겨울별';}
   if(kind==='empty'){
    d.itemProgress={current:0,completed:0,total:0};s.page1HostsOn=false;s.page1Ticker=s.page2Ticker='';
   }
   if(kind==='three'||kind==='trio-long'){s.hostName3='이겨울';s.hostRole3='브리더';}
   if(kind==='trio-long'){s.hostName3='달빛 정원 스튜디오';s.hostRole3='달빛 정원 크레 브리더';}
   if(['long','trio-long'].includes(kind)&&params.get('page')==='1'){
    s.hostName1='홍길동 특별 초대 진행자';s.hostRole1='느티나무 크레스티드 브리딩 스튜디오 대표';
    s.hostName2='김별빛 브리딩 스튜디오';s.hostRole2='게코 브리딩 연구소 스페셜 게스트';
   }
   if(kind==='two')item.bidLog.length=2;
   if(kind==='waiting'){s.activeItemId='';s.mode='standby';}
   if(kind==='noslots')Object.assign(s,{page2ParentsOn:false,page2BiddersOn:false,page2TickerOn:false,page2InfoOn:false,page2PriceOn:false,page2ProgressOn:false});
   if(kind==='quiz'){s.quizQuestion='크레가 달에서 낚은 과일은?';s.quizAnswer='블루베리';}
   if(params.get('sky')==='1')document.body.style.background="url('/assets/clab-moon/sky.webp') center/cover";
  }
  window.__throneFixture=d;return d;
 }};}});
}
function create(){return http.createServer((req,res)=>{
 try{if(req.method!=='GET')throw Error('Read-only preview');const u=new URL(req.url,'http://localhost');
  const file=path.resolve(root,'public','.'+decodeURIComponent(u.pathname==='/'?'/auction-live.html':u.pathname));if(!file.startsWith(path.join(root,'public')+path.sep))throw Error('Path');
  if(file.endsWith('auction-live.html')){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fs.readFileSync(file,'utf8').replace('<head>','<head><script>('+fixture.toString()+')();</script>'));}
  const mime={'.css':'text/css','.js':'text/javascript','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.svg':'image/svg+xml','.html':'text/html; charset=utf-8'};res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
 }catch{res.writeHead(404).end();}
});}
module.exports={create,fixture};
if(require.main===module){create().listen(8767,'127.0.0.1',()=>console.log('Read-only preview http://127.0.0.1:8767/auction-live.html?previewTheme=material-clab-throne&page=2'));}
