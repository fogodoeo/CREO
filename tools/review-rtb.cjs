'use strict';
// Offline render of the real source pages. No controller, live channel or public data is used.
const path=require('node:path'),fs=require('node:fs'),puppeteer=require('puppeteer');
const {create}=require('./preview-throne.cjs');
const out=path.resolve(__dirname,'../outputs/rtb-review');
const assert=require('node:assert/strict');
async function main(){
 fs.mkdirSync(out,{recursive:true});
 const server=create();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const origin='http://127.0.0.1:'+server.address().port,errors=[],all=[];
 const logoDir=process.argv[2],logos=logoDir?fs.readdirSync(logoDir).filter(n=>n.endsWith('.png')).sort():[];
 try {
 const page=await browser.newPage();
 await page.setRequestInterception(true);
 page.on('request',req=>{
  const i=logos.indexOf(req.url().split('/').at(-1));
  if(i>=0)return req.respond({contentType:'image/png',body:fs.readFileSync(path.join(logoDir,logos[i]))});
  return req.url().startsWith(origin)||req.url().startsWith('data:')?req.continue():req.abort();
 });
 page.on('pageerror',e=>errors.push(e.message));
 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
 for(const width of [1920,1280])for(const [p,kinds] of [[1,['hosts']],[2,['live','long','sold','short','empty','dim','moved']],[3,['totals','ten']],[4,['studio']]]){
  await page.setViewport({width,height:width*9/16});
  await page.goto(origin+(p===4?'/broadcast-background.html?theme=material-rtb-signal':'/auction-live.html?page='+p+'&previewTheme=material-rtb-signal'),{waitUntil:'load'});
  for(const kind of kinds){
   const report=await page.evaluate(async (p,kind,logos)=>{
    if(p===4&&logos.length)window.dispatchEvent(new CustomEvent('creo-background-theme',{detail:{theme:'material-rtb-signal',channel:{id:'rtb-20261215',shortName:'RTB'},state:{page4GuestsOn:true,page4BrandOn:false,page4RegionOn:false,page4Placements:{guests:{x:50,y:10,width:52,fontScale:1}}},vendors:logos.map((name,i)=>({name,id:String(i),logoUrl:'/fixture/'+name}))}}));
    if(p!==4){
     const d=window.__throneFixture,s=d.state,lot=d.items[0],long=kind==='long',short=kind==='short',sold=kind==='sold';
     Object.assign(d.channel,{id:'rtb-20261215',name:'RTB',shortName:'RTB',shippingDefaults:{deliverySchedule:{auctionDate:'2026-12-15'}}});
     d.itemProgress={current:12,total:34,completed:11,remaining:23};
     d.items=d.items.slice(0,3);for(const item of d.items)item.channelId=d.channel.id;
     for(const [i,name]of ['쭌이네','크레마인'].entries()){
      const item=d.items[i+1];Object.assign(item,{name:'A0'+(i+1),vendorName:name,vendorId:'sample-vendor-'+i,soldPrice:[1580000,1240000][i]});
      if(d.vendors[i])Object.assign(d.vendors[i],{id:item.vendorId,name});
     }
     s.hostName1='쭌이네';s.hostName2='크레마인';s.hostRole1='';s.hostRole2='';
     s.page1Ticker='RTB 첫 방송  ·  12월 15일 화요일 밤 8시';s.page2Ticker='입찰 시 숫자만 입력해 주세요.';
     s.page2VendorLogoOn=true;s.page2ItemFontSize=39.6;s.page2BiddersFontSize=24;
     s.mode=sold?'sold':'live';s.page3BuyerRankingOn=false;s.page3VendorRankingOn=true;
     s.themeLayoutPlacements['material-rtb-signal']=kind==='moved'?{'p2-info':{x:60,y:9,width:26.5,height:22,rightEdge:91,autoWidth:true},'p2-bidders':{x:5,y:20,width:20,height:55,autoWidth:true}}:{};
     if(kind==='dim')for(const key of ['p2-info','p2-bidders','p2-ticker','p2-progress'])s.themeLayoutPlacements['material-rtb-signal'][key]={...CreoBroadcastMaterialLayout.defaults('material-rtb-signal')[key],backgroundOpacity:15};
     Object.assign(lot,{name:'A03',status:sold?'sold':'live',soldPrice:sold?1250000:0,winnerAlias:sold?'제주에서온아주긴이름의크레수집가':'',vendorName:long?'긴 이름의 크레스티드게코 브리딩 스튜디오':'크레마인',vendorLogoUrl:'/assets/broadcast-materials/cremine-logo.webp',note:short?'초초':long?'릴리화이트 100% 헷 아잔틱. 첫 산란 전. 2026.4.12 부화. 먹이 반응 좋음.':'릴리화이트 · 헷 아잔틱. 첫 산란 전.',bidLog:[{name:long?'크레스티드게코를사랑하는아주긴별명의입찰자':'별빛손님',amount:125},{name:'제주크레',amount:120},{name:'은하수',amount:117}]});
     if(kind==='empty'){lot.bidLog=[];lot.note='';lot.vendorName='';}
     if(lot.attributes.parents)lot.attributes.parents[0].name='아틀라스';
     if(kind==='ten')for(let i=2;i<10;i++){const name='예시 브리더 '+(i+1),id='vendor-'+i;d.vendors.push({id,name});d.items.push({id:'lot-'+i,name:'A'+(i+2),channelId:d.channel.id,vendorId:id,vendorName:name,soldPrice:(12-i)*100000,status:'sold',winnerAlias:'손님'+i});}
     if(kind==='hosts')document.body.style.background="url('/assets/broadcast-materials/rtb-signal.webp') center / cover";
     else document.body.style.background=p===3?'#ccd3d9':'linear-gradient(100deg,#f0f0ee,#fcfbf9 50%,#ecece8)';
     latestData=d;lastRevision='';renderIfChanged(d);
    }
    await document.fonts.ready;
    await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
    for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);
    const rect=e=>{const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round)};
    if(p===4&&logos.length&&document.querySelectorAll('.p4-guest[data-logo="true"]').length!==logos.length)throw Error('Missing guest marks');
    const boxes=Object.fromEntries([...document.querySelectorAll('[data-layout-slot]')].map(e=>[e.dataset.layoutSlot,rect(e)]));
    const issues=[];
    if(p===1){
     const card=document.querySelector('.mob-progress').getBoundingClientRect();
     const foot=document.querySelector('.mob-progress-foot').getBoundingClientRect();
     if(foot.bottom>card.bottom-2)issues.push('progress footer exceeds plate');
    }
    if(p===3){
     const result=document.querySelector('.mat-featured-result');
     if(result&&getComputedStyle(result,'::before').backgroundImage.includes('rgb(6, 25, 46)'))issues.push('legacy navy result');
    }
    for(const e of document.querySelectorAll('.mob-vendor,.mob-lot,.mat-bid-term-value,.mob-bid-name,.mob-bid-value,.mob-sold-winner,.mob-note>span,.mat-summary-name,.mat-summary-amount,.mob-host-name,.mob-ticker-copy')){
     const b=e.getBoundingClientRect(),r=document.createRange();r.selectNodeContents(e);const t=r.getBoundingClientRect();
     const css=getComputedStyle(e);
     const clippedName=e.matches('.mob-bid-name')&&css.whiteSpace==='nowrap'&&css.overflow==='hidden'&&css.textOverflow==='clip'&&css.clipPath!=='none';
     if(t.width&&(t.left< -1||t.top< -1||t.bottom>innerHeight+2||t.left<b.left-3||(!clippedName&&(t.right>innerWidth+1||t.right>b.right+3))))issues.push(e.className);
    }
    return {p,kind,width:innerWidth,boxes,issues};
   },p,kind,logos);
   all.push(report); if(report.issues.length)console.log(report.kind,width,report.issues);
   await page.screenshot({path:path.join(out,width+'-'+kind+'.png')});
  }
 }
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({all,errors},null,2));
 for(const width of [1280,1920]){
  const box=(kind,key)=>all.find(r=>r.width===width&&r.kind===kind).boxes[key];
  assert.ok(box('hosts','p1-ticker'));
  assert.deepEqual(box('hosts','p1-ticker'),box('live','p2-ticker'),'caption moved on P1/P2 cut at '+width);
 }
 console.log(all.length,'local renders',errors);
 assert.deepEqual(errors,[]);assert.ok(all.every(r=>r.issues.length===0));assert.ok(all.filter(r=>r.kind==='live').every(r=>r.boxes['p2-info']&&r.boxes['p2-bidders']));
 }finally{await browser.close();server.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
