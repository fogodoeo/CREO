'use strict';

// The real P2 page with local static files and generated preview lots only.
// No external requests, credentials, production snapshots or running server.
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const puppeteer=require('puppeteer');
const root=path.resolve(__dirname,'../public'),origin='http://broadcast.test';
const output=path.resolve(__dirname,'../outputs/adaptive-p2');
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
const themes=process.argv.slice(2).length?process.argv.slice(2):['rtb-signal','graphite-glass','cinema-scarlet','daylight-air','oled-live'];

async function frame(page,theme,kind){
 return page.evaluate(async (id,kind)=>{
  const data=CreoBroadcastAtelierPreview.data(id,new URLSearchParams());
  const lot=data.items[0],layout=data.state.themeLayoutPlacements[id],manual=kind==='manual';
  const alias='아주긴입찰자별명과함께하는크레스티드게코열성모프브리딩스튜디오';
  const long=kind==='long'||manual||kind==='sold';
  lot.vendorLogoUrl='/assets/broadcast-materials/cremine-logo.webp';
  data.state.page2VendorLogoOn=true;
  lot.vendorName=long?'가상 크레스티드게코 프리미엄 브리딩 스튜디오':'예시';
  lot.note=long?'먹이 반응 좋음.2025.4.12 부화. 현재 체중 32.5g.':'확인';
  lot.bidLog=long?[{name:alias,amount:98765.4321},{name:'두번째 손님',amount:200},{name:'세번째 손님',amount:195}]:[{name:'손님',amount:20}];
  if(kind==='empty'){lot.note='';lot.vendorName='';lot.bidLog=[];lot.attributes.checklist='';}
  if(kind==='dense')lot.bidLog=['가','나','다'].map((c,i)=>({name:c.repeat(80),amount:303-i}));
  if(manual){
   Object.assign(layout['p2-info'],{x:70,y:7,rightEdge:94,width:24,height:9,autoWidth:false});
   Object.assign(layout['p2-bidders'],{x:6,y:18,width:20,autoWidth:false});
   Object.assign(layout['p2-vendor-logo'],{x:70,y:74,width:6,height:9});
  }
  if(kind==='sold'){
   data.state.mode='sold';Object.assign(lot,{status:'sold',winnerAlias:alias,soldPrice:987654321});
  }
  latestData=data;lastRevision='';renderIfChanged(data);
  await document.fonts.ready;
  for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
  const el=selector=>document.querySelector(selector);
  const rect=node=>{if(!node)return null;const {x,y,width,height,right,bottom}=node.getBoundingClientRect();return{x,y,width,height,right,bottom};};
  const check='.mob-lot,.mob-vendor,.mob-traits>span,.mob-note>span,.mob-bid-name,.mob-bid-value,.mat-bid-term-value,.mob-sold-winner,.mob-sold-amount';
  const clips=[];
  for(const node of document.querySelectorAll(check)){
   const range=document.createRange();range.selectNodeContents(node);
   const text=range.getBoundingClientRect(),area=rect(node.closest('.mob-bid-row,.mob-bids-head,.mob-info,.mob-sold'));
   // Deliberately offset decorative pseudo-elements can increase scrollWidth.
   // Inspect the actual glyphs against both the text box and its card.
   const box=rect(node);
   if(text.left<Math.max(area.x,box.x)-2||text.right>Math.min(area.right,box.right)+2||text.top<area.y-2||text.bottom>area.bottom+2)clips.push(node.textContent);
  }
  const font=s=>el(s)?parseFloat(getComputedStyle(el(s)).fontSize):0;
  return {alias,clips,bids:rect(el('.mob-bids')),info:rect(el('.mob-info')),sold:rect(el('.mob-sold')),amount:el('.mob-bid-value')?.textContent,logo:rect(el('.p2-vendor-logo')),parent:rect(el('.mob-parent figure')),
   notes:[...document.querySelectorAll('.mob-note>span')].map(n=>n.textContent),name:el('.mob-bid-name')?.textContent,
   bidderFont:font('.mob-bid-name'),noteFont:font('.mob-note>span'),winner:el('.mob-sold-winner')?.textContent,winnerFont:font('.mob-sold-winner'),
   settled:el('.mob-sold-amount')?.textContent,anchor:layout['p2-info'].rightEdge};
 },'material-'+theme,kind);
}

(async()=>{
 const browser=await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_PATH||(fs.existsSync(chrome)?chrome:undefined)});
 try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.setRequestInterception(true);
  page.on('request',request=>{
   const url=new URL(request.url());
   if(url.protocol==='data:')return request.continue();
   if(url.pathname.endsWith('/pretendardvariable-dynamic-subset.min.css'))return request.respond({contentType:'text/css',body:"@font-face{font-family:'Pretendard Variable';font-weight:100 900;src:url('"+origin+"/roulette/PretendardVariable.be37ba89.woff2') format('woff2')}"});
   const file=path.resolve(root,'.'+url.pathname);
   if(url.origin!==origin||!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return request.abort();
   return request.respond({contentType:mime[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  fs.mkdirSync(output,{recursive:true});
  for(const theme of themes){
   await page.goto(origin+'/auction-live.html?previewTheme=material-'+theme+'&page=2',{waitUntil:'load'});
   for(const width of [1920,1280]){
    const height=width*9/16,ratio=width/1920;
    await page.setViewport({width,height});
    const frames={};
    for(const kind of ['short','long','manual','sold','dense','empty','reset']){
     const f=frames[kind]=await frame(page,theme,kind),key=[theme,width,kind].join('-');
     if(process.env.P2_DEBUG)console.log(key,f);
     if(process.env.P2_SHOTS)await page.screenshot({path:path.join(output,key+'.png'),omitBackground:true});
     assert.deepEqual(f.clips,[],key+' clipped glyphs');
     assert.ok(Math.abs(f.info.right-width*f.anchor/100)<2,key+' right edge');
     assert.ok(f.bids.width<=width*.30+2&&f.bids.bottom<=height*.925,key+' bidder bounds');
     assert.ok(f.info.width<=width*.35+2&&f.info.bottom<=height*.6,key+' specimen bounds');
     if(kind==='long'||kind==='manual'){
      assert.equal(f.name,f.alias);assert.equal(f.amount,'987,654,321원');
      assert.ok(f.bidderFont>=28*ratio&&f.noteFont>=27*ratio,key+' type floor');
      assert.deepEqual(f.notes,['먹이 반응 좋음.','2025.4.12 부화.','현재 체중 32.5g.']);
     }
     if(kind==='manual'){
      assert.ok(f.logo&&Math.abs(f.logo.x-width*.7)<2&&Math.abs(f.logo.y-height*.74)<2,key+' manual logo');
      assert.ok(Math.abs(f.info.y-height*.07)<2&&Math.abs(f.bids.x-width*.06)<2,key+' manual position');
     }
     if(kind==='long')assert.ok(f.logo&&f.parent&&f.logo.height>height*.10&&(f.logo.right<f.parent.x||f.logo.bottom<f.parent.y),key+' logo collision');
     if(kind==='dense')assert.ok(f.bidderFont>=27.9*ratio&&f.name.length===80,key+' dense rail');
     if(kind==='sold'){
      assert.equal(f.winner,f.alias);assert.equal(f.settled,'987,654,321원');
      assert.ok(f.winnerFont>=32*ratio&&Math.abs(f.sold.x+f.sold.width/2-width/2)<2&&f.sold.bottom<=height*.925,key+' sold bounds');
     }
     if(kind==='empty'){assert.deepEqual(f.notes,[]);assert.equal(f.name,undefined);assert.equal(f.sold,null);}
    }
    assert.ok(frames.long.bids.width>frames.short.bids.width&&frames.long.info.width>frames.short.info.width,theme+' did not expand');
    assert.deepEqual(frames.short.bids,frames.reset.bids);assert.deepEqual(frames.short.info,frames.reset.info);
    console.log(theme,width,'7 cases passed');
   }
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
