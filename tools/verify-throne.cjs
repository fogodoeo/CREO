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
  for(const width of [1920,1280])for(const [p,kind]of [[1,'normal'],[2,'normal'],[2,'banner'],[3,'normal'],[3,'moved'],[2,'short'],[2,'five'],[2,'over-five'],[2,'long'],[2,'narrow'],[2,'logo'],[2,'font'],[2,'empty'],[2,'sold'],[2,'price'],[2,'terms'],[2,'zero-unit'],[3,'long'],[3,'empty'],[3,'off'],[3,'quiz']]){
   await page.setViewport({width,height:width*9/16,deviceScaleFactor:1});
   await page.goto(`http://127.0.0.1:${server.address().port}/auction-live.html?previewTheme=material-clab-throne&page=${p}&qaCase=${kind}`,{waitUntil:'networkidle0'});
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
   const m=await page.evaluate(()=>{
    const rect=e=>{const b=e.getBoundingClientRect();return{x:b.x,y:b.y,w:b.width,h:b.height,r:b.right,b:b.bottom};},visible=e=>e.getBoundingClientRect().width>0&&getComputedStyle(e).display!=='none';
    const over=[],leaves=[...document.querySelectorAll('.th-scene strong,.th-scene span,.th-scene h1,.th-scene h2,.th-scene p')].filter(e=>visible(e)&&e.textContent.trim());
    for(const e of leaves){if(e.matches('.th-buyer-name,.th-bid-name')&&getComputedStyle(e).textOverflow==='ellipsis'&&getComputedStyle(e).overflow==='hidden')continue;const r=e.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(e);for(const b of range.getClientRects()){if(b.width>0&&(b.right>innerWidth+2||b.left< -2||b.bottom>innerHeight+2||b.top< -2||b.right>r.right+3||b.left<r.left-3))over.push({text:e.textContent,box:rect(e),glyph:{l:b.left,r:b.right,t:b.top,b:b.bottom}});}}
    return{error:document.querySelector('#error')?.textContent,over,slots:[...document.querySelectorAll('.th-slot')].filter(visible).map(e=>({id:e.dataset.layoutSlot,...rect(e)})),font:document.querySelector('.th-lot')&&getComputedStyle(document.querySelector('.th-lot')).fontSize,names:[...document.querySelectorAll('[data-bid-metric=live] .th-bid-name')].map(e=>({text:e.textContent,title:e.title,clipped:e.scrollWidth>e.clientWidth+1,font:getComputedStyle(e).fontSize,overflow:getComputedStyle(e).textOverflow,...rect(e)})),images:[...document.querySelectorAll('.th-scene img')].map(i=>({src:i.getAttribute('src'),ok:i.complete&&i.naturalWidth>0})),board:!!document.querySelector('.th-board'),info:!!document.querySelector('.th-info'),bodyBg:getComputedStyle(document.body).backgroundColor,allText:document.querySelector('.th-scene')?.textContent};
   });records.push({width,page:p,kind,...m});
   if(p===2&&m.names.length){
    const compact=await page.evaluate(kind=>{
     const panels=[...document.querySelectorAll('.th-bid-box')];
     if(panels.length!==4||panels.some(e=>{
      const expected=kind==='narrow'&&e.dataset.layoutSlot==='p2-bidders'?'0.62':'0.9';
      return getComputedStyle(e.querySelector('.th-surface')).opacity!==expected||getComputedStyle(e).opacity!=='1';
     }))return false;
     const groups=[...document.querySelectorAll('.th-bid-group')];
     if(groups.map(g=>g.dataset.bidMetric).join()!=='live,amount,count')return false;
     if(kind==='normal'){
      if(groups.some(g=>g.querySelectorAll('.th-bid-row').length!==3))return false;
      if(groups.map(g=>g.querySelector('.th-bid-value').textContent).join()!=='35만원,86만원,4마리')return false;
     }
     const dividers=[...document.querySelectorAll('.th-bid-divider')].map(e=>e.getBoundingClientRect().left);
     if(kind!=='narrow'&&Math.max(...dividers)-Math.min(...dividers)>1)return false;
     return [...document.querySelectorAll('.th-bid-row')].every(row=>{
      const panel=row.closest('.th-bids').getBoundingClientRect();
      const [name,slash,amount]=[...row.children].map(e=>e.getBoundingClientRect());
      return amount&&row.children[1].textContent==='/'&&name.left>=panel.left&&name.right<=slash.left&&slash.right<=amount.left&&amount.right<=panel.right+1&&
        Math.max(name.top,slash.top,amount.top)<Math.min(name.bottom,slash.bottom,amount.bottom);
     });
    },kind);
    if(!compact)failures.push({width,p,kind,error:'Check all three P2 rankings and keep each name, slash and complete value aligned in one row'});
   }
   if(m.error||m.over.length||m.images.some(i=>!i.ok))failures.push({width,p,kind,error:m.error,over:m.over,images:m.images.filter(i=>!i.ok)});
   if(kind==='empty'&&m.info||kind==='off'&&(m.board||m.slots.length))failures.push({width,p,kind,error:'Stale content'});
   if(p===3&&kind==='moved')for(const [slot,x,y]of [['p3-buyer-amount',.64,.1]]){const r=m.slots.find(s=>s.id===slot);if(!r||Math.abs(r.x-width*x)>2||Math.abs(r.y-width*9/16*y)>2)failures.push({width,p,kind,error:'Saved buyer position changed',slot,rect:r});}
   if(p===3&&['normal','long','empty'].includes(kind)){
    const overlay=await page.evaluate(()=>({cards:document.querySelectorAll('.th-buyer-card').length,rows:[...document.querySelectorAll('.th-buyer-card ol')].map(e=>e.querySelectorAll('.th-buyer-entry').length),backdrop:!!document.querySelector('.th-board-backdrop'),rank:!!document.querySelector('.th-buyer-rank'),values:[...document.querySelectorAll('.th-buyer-value')].map(e=>({text:e.textContent,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right})),width:document.querySelector('.th-buyer-panel')?.getBoundingClientRect().width,font:getComputedStyle(document.querySelector('.th-buyer-card h2')).fontSize}));
    Object.assign(m,{buyerOverlay:overlay});if(overlay.cards!==1||overlay.rows.length!==2||overlay.backdrop||overlay.rank||overlay.rows.some(n=>n>3)||overlay.width>width*.31||m.bodyBg!=='rgba(0, 0, 0, 0)'||overlay.values.some(v=>Math.abs(v.width-overlay.values[0].width)>1||Math.abs(v.right-overlay.values[0].right)>1)||kind==='normal'&&!overlay.values.some(v=>v.text==='215만원'))failures.push({width,p,kind,error:'Invalid compact buyer overlay',overlay});
   }
   if(p===2&&['normal','terms','zero-unit','font'].includes(kind)){
    const terms=await page.evaluate(()=>{const head=document.querySelector('.th-terms'),parts=[...head.children].map(e=>({text:e.textContent,x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,right:e.getBoundingClientRect().right}));return{parts,right:head.getBoundingClientRect().right,bid:document.querySelector('.th-bid-value')?.textContent};});
    if(terms.parts.length!==2||Math.abs(terms.parts[0].y-terms.parts[1].y)>1||terms.parts[0].right>=terms.parts[1].x||terms.parts[1].right>terms.right+1)failures.push({width,p,kind,error:'Pricing terms must stay on one line',terms});
    if(kind==='terms'&&(terms.parts[0].text!=='시작가215만원'||terms.parts[1].text!=='입찰단위0.5만원'||terms.bid!=='215.5만원'))failures.push({width,p,kind,error:'Incorrect manwon value',terms});
    if(kind==='zero-unit'&&terms.parts[1].text!=='입찰단위만원')failures.push({width,p,kind,error:'Zero unit changed',terms});
   }
    if(p===2&&['normal','short','font'].includes(kind)){
     const identity=await page.evaluate(()=>{const vendor=document.querySelector('.th-vendor'),lot=document.querySelector('.th-lot'),a=vendor.getBoundingClientRect(),b=lot.getBoundingClientRect(),lines=e=>{const range=document.createRange();range.selectNodeContents(e);return [...range.getClientRects()].filter(r=>r.width>0).length;};return {vendorLines:lines(vendor),lotLines:lines(lot),sideBySide:a.right<=b.left&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)};});
     if(identity.vendorLines!==1||identity.lotLines!==1||!identity.sideBySide)failures.push({width,p,kind,error:'Vendor and lot must share one line',identity});
    }
   const media=m.slots.filter(s=>['p2-info','p2-vendor-logo','p2-parents','p2-ticker','p2-bid-terms','p2-bidders','p2-buyer-amount','p2-buyer-count','p2-progress','p2-banner'].includes(s.id));
   for(let i=0;i<media.length;i++)for(const b of media.slice(i+1)){const a=media[i];if(Math.min(a.r,b.r)-Math.max(a.x,b.x)>2&&Math.min(a.b,b.b)-Math.max(a.y,b.y)>2)failures.push({width,p,kind,error:'Overlapping content',slots:[a.id,b.id]});}
   if(width===1920&&['normal','long','short','narrow','logo'].includes(kind)){
    await page.screenshot({path:path.join(out,`p${p}-${kind}.png`),omitBackground:true});
    if(p===3&&kind==='normal')await (await page.$('.th-buyer-panel')).screenshot({path:path.join(out,'p3-panel.png'),omitBackground:true});
    if(p===2&&kind==='normal'){
     const boxes=media.filter(s=>['p2-bid-terms','p2-bidders','p2-buyer-amount','p2-buyer-count'].includes(s.id));
     const x=Math.floor(boxes[0].x),y=Math.floor(boxes[0].y);
     await page.screenshot({path:path.join(out,'p2-four-panels.png'),omitBackground:true,clip:{x,y,width:Math.ceil(Math.max(...boxes.map(b=>b.r)))-x,height:Math.ceil(boxes.at(-1).b)-y}});
    }
    if(kind==='normal'&&p!==3){await page.addStyleTag({content:"body{background:linear-gradient(#07152477,#07152477),url('/assets/clab-throne/throne-studio.webp') center/cover!important}"});await page.screenshot({path:path.join(out,`p${p}-composite.jpg`)});}
   }
  }
  for(const width of [1920,1280]){
   const sample=kind=>records.find(r=>r.width===width&&r.page===2&&r.kind===kind);
   const panelWidth=r=>r.slots.find(s=>s.id==='p2-bidders').w;
   const five=sample('five'),long=sample('over-five');
   if(panelWidth(sample('normal'))>width*.14||panelWidth(sample('short'))>=panelWidth(sample('normal')))
    failures.push({width,error:'The bidder panel should fit three-letter names in 14% of the canvas and contract for short names'});
   if(five.names.length!==3||long.names.length!==3||five.names.some(n=>n.clipped)||long.names.some(n=>!n.clipped)||Math.abs(panelWidth(long)-panelWidth(five))>1)
    failures.push({width,error:'Five Hangul characters must fit. Longer names must not expand the panel.'});
   for(const kind of ['five','over-five','long','narrow']){
    const names=sample(kind).names;
    if(names.some((n,i)=>n.font!==five.names[i]?.font||n.overflow!=='ellipsis'||n.title!==n.text||n.w>5*parseFloat(n.font)+1||n.h>1.4*parseFloat(n.font)+1))
     failures.push({width,kind,error:'Keep one line and the full bidder name at the selected font size',names});
   }
   if(['long','narrow'].some(kind=>sample(kind).font!==five.font))failures.push({width,error:'Long content reduced lot font size'});
  }
  for(const width of [1920,1280]){const a=records.find(r=>r.width===width&&r.page===2&&r.kind==='normal'),b=records.find(r=>r.width===width&&r.page===2&&r.kind==='font');if(Math.abs(parseFloat(b.font)/parseFloat(a.font)-1.1)>.01||Math.abs(parseFloat(b.names[0].font)/parseFloat(a.names[0].font)-1.1)>.01)failures.push({width,error:'Explicit font controls ignored'});}
  if(errors.length)failures.push({runtimeErrors:errors});
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({records,failures},null,2));
  const tiles=await Promise.all(['p1-composite.jpg','p2-composite.jpg','p3-normal.png','p2-long.png'].map(async(p,i)=>({input:await sharp(path.join(out,p)).flatten({background:'#243648'}).resize(960,540).png().toBuffer(),left:i%2*960,top:Math.floor(i/2)*540})));
  await sharp({create:{width:1920,height:1080,channels:3,background:'#243648'}}).composite(tiles).jpeg({quality:90}).toFile(path.join(out,'contact-sheet.jpg'));
  console.log(JSON.stringify({screens:records.length,failures},null,2));if(failures.length)process.exitCode=1;
 }finally{await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
