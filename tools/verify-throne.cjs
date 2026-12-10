'use strict';
const fs=require('node:fs'),path=require('node:path'),puppeteer=require('puppeteer'),sharp=require('sharp');
const {create}=require('./preview-throne.cjs');
const root=path.resolve(__dirname,'..'),out=path.join(root,'outputs/throne-review');
async function main(){
 fs.mkdirSync(out,{recursive:true});const server=create();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-first-run']}),page=await browser.newPage();
 const failures=[],records=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
 try{
  for(const width of [1920,1280])for(const [p,kind]of [[1,'normal'],[2,'normal'],[3,'normal'],[3,'moved'],[2,'short'],[2,'long'],[2,'narrow'],[2,'logo'],[2,'font'],[2,'empty'],[2,'sold'],[2,'price'],[3,'long'],[3,'empty'],[3,'off'],[3,'quiz']]){
   await page.setViewport({width,height:width*9/16,deviceScaleFactor:1});
   await page.goto(`http://127.0.0.1:${server.address().port}/auction-live.html?previewTheme=material-clab-throne&page=${p}&qaCase=${kind}`,{waitUntil:'networkidle0'});
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
   const m=await page.evaluate(()=>{
    const rect=e=>{const b=e.getBoundingClientRect();return{x:b.x,y:b.y,w:b.width,h:b.height,r:b.right,b:b.bottom};},visible=e=>e.getBoundingClientRect().width>0&&getComputedStyle(e).display!=='none';
    const over=[],leaves=[...document.querySelectorAll('.th-scene strong,.th-scene span,.th-scene h1,.th-scene h2,.th-scene p')].filter(e=>visible(e)&&e.textContent.trim());
    for(const e of leaves){const r=e.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(e);for(const b of range.getClientRects()){if(b.width>0&&(b.right>innerWidth+2||b.left< -2||b.bottom>innerHeight+2||b.top< -2||b.right>r.right+3||b.left<r.left-3))over.push({text:e.textContent,box:rect(e),glyph:{l:b.left,r:b.right,t:b.top,b:b.bottom}});}}
    return{error:document.querySelector('#error')?.textContent,over,slots:[...document.querySelectorAll('.th-slot')].filter(visible).map(e=>({id:e.dataset.layoutSlot,...rect(e)})),font:document.querySelector('.th-lot')&&getComputedStyle(document.querySelector('.th-lot')).fontSize,names:[...document.querySelectorAll('.th-bid-name')].map(e=>({text:e.textContent,font:getComputedStyle(e).fontSize,overflow:getComputedStyle(e).textOverflow,...rect(e)})),images:[...document.querySelectorAll('.th-scene img')].map(i=>({src:i.getAttribute('src'),ok:i.complete&&i.naturalWidth>0})),board:!!document.querySelector('.th-board'),info:!!document.querySelector('.th-info'),bodyBg:getComputedStyle(document.body).backgroundColor,allText:document.querySelector('.th-scene')?.textContent};
   });records.push({width,page:p,kind,...m});
   if(m.error||m.over.length||m.images.some(i=>!i.ok))failures.push({width,p,kind,error:m.error,over:m.over,images:m.images.filter(i=>!i.ok)});
   if(kind==='empty'&&m.info||kind==='off'&&(m.board||m.slots.length))failures.push({width,p,kind,error:'Stale content'});
   if(p===3&&kind==='moved')for(const [slot,x,y]of [['p3-buyer-amount',.64,.1],['p3-buyer-count',.38,.6]]){const r=m.slots.find(s=>s.id===slot);if(!r||Math.abs(r.x-width*x)>2||Math.abs(r.y-width*9/16*y)>2)failures.push({width,p,kind,error:'Saved buyer position changed',slot,rect:r});}
   if(p===3&&['normal','long','empty'].includes(kind)){
    const overlay=await page.evaluate(()=>({cards:document.querySelectorAll('.th-buyer-card').length,rows:[...document.querySelectorAll('.th-buyer-card ol')].map(e=>e.querySelectorAll('.th-buyer-entry').length),backdrop:!!document.querySelector('.th-board-backdrop'),width:document.querySelector('.th-buyer-panel')?.getBoundingClientRect().width,font:getComputedStyle(document.querySelector('.th-buyer-card h2')).fontSize}));
    Object.assign(m,{buyerOverlay:overlay});if(overlay.cards!==2||overlay.backdrop||overlay.rows.some(n=>n>3)||overlay.width>width*.31||m.bodyBg!=='rgba(0, 0, 0, 0)')failures.push({width,p,kind,error:'Invalid compact buyer overlay',overlay});
   }
    if(p===2&&['normal','short','font'].includes(kind)){
     const identity=await page.evaluate(()=>{const vendor=document.querySelector('.th-vendor'),lot=document.querySelector('.th-lot'),a=vendor.getBoundingClientRect(),b=lot.getBoundingClientRect(),lines=e=>{const range=document.createRange();range.selectNodeContents(e);return [...range.getClientRects()].filter(r=>r.width>0).length;};return {vendorLines:lines(vendor),lotLines:lines(lot),sideBySide:a.right<=b.left&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)};});
     if(identity.vendorLines!==1||identity.lotLines!==1||!identity.sideBySide)failures.push({width,p,kind,error:'Vendor and lot must share one line',identity});
    }
   const media=m.slots.filter(s=>['p2-info','p2-vendor-logo','p2-parents','p2-ticker'].includes(s.id));
   for(let i=0;i<media.length;i++)for(const b of media.slice(i+1)){const a=media[i];if(Math.min(a.r,b.r)-Math.max(a.x,b.x)>2&&Math.min(a.b,b.b)-Math.max(a.y,b.y)>2)failures.push({width,p,kind,error:'Overlapping content',slots:[a.id,b.id]});}
   if(width===1920&&['normal','long','short','narrow','logo'].includes(kind)){
    await page.screenshot({path:path.join(out,`p${p}-${kind}.png`),omitBackground:true});
    if(kind==='normal'&&p!==3){await page.addStyleTag({content:"body{background:linear-gradient(#07152477,#07152477),url('/assets/clab-throne/throne-studio.webp') center/cover!important}"});await page.screenshot({path:path.join(out,`p${p}-composite.jpg`)});}
   }
  }
  for(const width of [1920,1280]){const normal=records.find(r=>r.width===width&&r.page===2&&r.kind==='normal');for(const r of records.filter(r=>r.width===width&&r.page===2&&['long','narrow'].includes(r.kind)))if(r.font!==normal.font||r.names.some((n,i)=>n.font!==normal.names[i]?.font||n.overflow==='ellipsis'))failures.push({width,kind:r.kind,error:'Long content reduced text size or uses ellipsis'});}
  for(const width of [1920,1280]){const a=records.find(r=>r.width===width&&r.page===2&&r.kind==='normal'),b=records.find(r=>r.width===width&&r.page===2&&r.kind==='font');if(Math.abs(parseFloat(b.font)/parseFloat(a.font)-1.1)>.01||Math.abs(parseFloat(b.names[0].font)/parseFloat(a.names[0].font)-1.1)>.01)failures.push({width,error:'Explicit font controls ignored'});}
  if(errors.length)failures.push({runtimeErrors:errors});
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({records,failures},null,2));
  const tiles=await Promise.all(['p1-composite.jpg','p2-composite.jpg','p3-normal.png','p2-long.png'].map(async(p,i)=>({input:await sharp(path.join(out,p)).flatten({background:'#243648'}).resize(960,540).png().toBuffer(),left:i%2*960,top:Math.floor(i/2)*540})));
  await sharp({create:{width:1920,height:1080,channels:3,background:'#243648'}}).composite(tiles).jpeg({quality:90}).toFile(path.join(out,'contact-sheet.jpg'));
  console.log(JSON.stringify({screens:records.length,failures},null,2));if(failures.length)process.exitCode=1;
 }finally{await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
