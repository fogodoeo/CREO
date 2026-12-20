'use strict';
// Local synthetic P2, including a narrow saved photo and a bottom-right broadcast placement.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),puppeteer=require('puppeteer');
const {create}=require('./preview-throne.cjs');
const output=path.resolve(__dirname,'../outputs/throne-review');
async function checkTickerRotation(page,width){
 const frames=await page.evaluate(async()=>{
  const data=window.__throneFixture,state=data.state,clock=Date.now;
  const short='씨랩 노멀 특집',long='오늘의 출품 개체와 실시간 경매 진행 순서는 방송 화면에서 확인해 주세요.';
  const img=document.querySelector('.th-parent img'),frames=[];
  try{
   state.page2TickerInterval=5;
   for(const [i,lines] of [[0,[short,long]],[1,[short,long]],[2,[short,long]],[3,[short,'방송 안내']],[4,[]]]){
    Date.now=()=>i*5000;
    state.page2TickerOn=!!lines.length;
    state.page2Ticker=lines.join('\n');
    data.revision='rotation'+innerWidth+lines.length;
    renderIfChanged(data);
    const photo=document.querySelector('.th-parent img'),line=document.querySelector('.th-ticker span');
    const rect=photo.getBoundingClientRect();
    frames.push({height:rect.height,same:img===photo,text:line?.textContent,clear:!line||rect.bottom<=line.getBoundingClientRect().top});
   }
  }finally{Date.now=clock;state.page2TickerOn=true;}
  return frames;
 });
 const [first,second,third,shortOnly,disabled]=frames;
 console.log(width,'rotation heights',frames.map(f=>f.height));
 assert.ok(frames.every(f=>f.same)&&first.text!==second.text&&third.text===first.text,'same photo, rotating ticker');
 assert.ok(first.height===second.height&&third.height===first.height&&second.clear,'one stable height across short and long notices');
 assert.ok(shortOnly.height===disabled.height&&shortOnly.height>first.height,'nonoverlapping notices preserve the full photo');
}
async function main(){
 fs.mkdirSync(output,{recursive:true});
 const server=create();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-first-run']});
  const page=await browser.newPage(),errors=[],samples=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.goto('http://127.0.0.1:'+server.address().port+'/auction-live.html?previewTheme=material-clab-throne&page=2&qaCase=normal&backdrop=1',{waitUntil:'networkidle0'});
  const cases=[
   ['short','루나'],['long','아잔틱 프리미엄 브리딩 스튜디오 종모 개체 · 블루문'],
   ['dam','화이트 핀스트라이프 모개체 스텔라'],['back','루나'],
   ['max','가'.repeat(80)],['empty','']
  ];
  for(const width of [1920,1280]){
   await page.setViewport({width,height:width*9/16});
   for(const [layout,geometry] of [['auto',null],['saved',[72.67,70.33,26.81,28.27]],['ticker',[72.67,70.33,26.81,28.27]],['narrow',[82,40,14,24]],['left',[1,48,17,26]]]){
    for(const [kind,name] of cases){
     const m=await page.evaluate(async({geometry,kind,layout,name})=>{
      const data=window.__throneFixture,item=data.items[0],state=data.state;
      const placements={};
      if(geometry){
       const [x,y,width,height]=geometry;
       placements['p2-parents']={x,y,width,height,fontScale:1,opacity:100,visible:true};
      }
      if(['saved','ticker'].includes(layout))placements['p1-ticker']=placements['p2-ticker']={x:2.5,y:91.8,width:95,height:5,fontScale:1.6,visible:true};
      state.themeLayoutPlacements={'material-clab-throne':placements};
      state.page2Ticker=layout==='ticker'?'씨랩 노멀 특집 · 오늘의 출품 개체는 방송 화면에서 확인하세요 · 가상 방송 검수용 안내 문구':'씨랩 노멀 특집   ·   가상 송출 예시';
      const media=[{url:'/assets/broadcast-materials/demo-gecko.webp'}];
      item.attributes.parents=[{role:kind==='dam'?'dam':'sire',name,media}];
      data.revision=layout+kind+innerWidth;
      renderIfChanged(data);
      const parent=document.querySelector('.th-parent'),photo=parent.querySelector('img'),caption=parent.querySelector('figcaption');
      if(layout==='ticker')photo.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#fcf6db"/></svg>');
      await Promise.all([photo.decode(),document.fonts.ready]);
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const rect=e=>{const {x,y,right,bottom,width,height}=e.getBoundingClientRect();return{x,y,right,bottom,width,height};};
      const label=caption.querySelector('span'),text=caption.querySelector('strong'),count=caption.querySelector('small');
      return {photo:rect(photo),caption:rect(caption),label:label.textContent,name:text?.textContent||'',font:text&&getComputedStyle(text).fontSize,
       fits:[label,text,count].filter(Boolean).every(el=>rect(el).x>=rect(caption).x-1&&rect(el).right<=rect(caption).right+1&&el.scrollWidth<=el.clientWidth+1),
       ticker:rect(document.querySelector('.th-ticker>span')),oneLine:[text,count].filter(Boolean).every(el=>rect(el).bottom>rect(label).y&&rect(el).y<rect(label).bottom)};
     },{layout,geometry,name,kind});
     samples.push({width,layout,kind,name,...m});
     if(width===1920&&layout==='saved'&&['long','short'].includes(kind)){
      const suffix=process.argv.includes('--baseline')?'-before':'';
      await page.screenshot({path:path.join(output,'parent-31-'+kind+suffix+'.png'),clip:{x:1090,y:734,width:830,height:268}});
      if(kind==='long')await page.screenshot({path:path.join(output,'parent-31-full'+suffix+'.jpg'),quality:93});
     }
     if(layout==='saved'&&kind==='short')await checkTickerRotation(page,width);
    }
   }
  }
  const near=(a,b)=>Math.abs(a-b)<2;
  console.log(JSON.stringify(samples.filter(s=>s.width===1920&&s.layout==='saved').map(s=>[s.kind,s.caption.width,s.caption.height,s.photo.height,s.oneLine])));
  assert.deepEqual(errors,[]);
  for(const s of samples){
   const id=[s.width,s.layout,s.kind].join('/'),base=samples.find(r=>r.width===s.width&&r.layout===s.layout&&r.kind==='short');
   assert.equal(s.name,s.kind==='max'?'가'.repeat(80):cases.find(c=>c[0]===s.kind)[1],id);
   assert.equal(s.label,s.kind==='dam'?'모':'부',id);
   assert.ok(near(s.caption.y,s.photo.y),id+' aligned to the very top of the photo');
   if(s.name)assert.ok(Math.abs(parseFloat(s.font)-31*s.width/1920)<.2,id+' larger name at native scale');
   assert.ok(s.fits&&s.caption.x>=-1&&s.caption.right<=s.width+1&&s.caption.bottom<=s.width*9/16+1,id+' name and counter inside viewport');
   assert.ok(s.layout==='left'?near(s.caption.x,s.photo.x):near(s.caption.right,s.photo.right),id+' anchored to the photo');
   if(s.kind!=='max')assert.ok(s.oneLine,id+' keep the entire caption on one line');
   assert.ok(near(s.photo.height,base.photo.height)&&near(s.photo.width,base.photo.width),id+' same photo dimensions');
   assert.ok(s.caption.bottom<=s.ticker.y||s.caption.x>=s.ticker.right||s.caption.right<=s.ticker.x||s.caption.y>=s.ticker.bottom,id+' keep ticker text clear');
   if(s.layout==='ticker')assert.ok(s.photo.bottom<=s.ticker.y,id+' keep tall photos clear of long ticker text');
   if(s.name)assert.equal(s.font,base.font,id);
   if(s.kind==='long')assert.ok(s.caption.width>base.caption.width+100&&s.caption.width>s.photo.width,id+' grow beyond the photo');
   if(s.kind==='back')assert.ok(near(s.caption.width,base.caption.width),id+' contract after rotation');
  }
  console.log('PASS',samples.length,'parent caption cases');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
