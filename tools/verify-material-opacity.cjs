'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),puppeteer=require('puppeteer'),sharp=require('sharp');
const out=path.resolve(__dirname,'../outputs/material-opacity-review'),origin=process.env.CREO_PREVIEW_ORIGIN||'http://127.0.0.1:4792';
async function main(){
 fs.mkdirSync(out,{recursive:true});const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),records=[],errors=[];
 try{
  const page=await browser.newPage();await page.setViewport({width:1920,height:1080});page.on('pageerror',e=>errors.push(e.message));await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.setRequestInterception(true);page.on('request',r=>r.url().includes('pretendardvariable-dynamic-subset.min.css')?r.respond({status:200,contentType:'text/css',body:`@font-face{font-family:'Pretendard Variable';font-weight:100 900;src:url('${origin}/roulette/PretendardVariable.be37ba89.woff2') format('woff2')}`}):r.continue());
  for(const theme of ['graphite-glass','cinema-scarlet','daylight-air','oled-live']){
   await page.goto(origin+'/auction-live.html?previewTheme=material-'+theme+'&page=2',{waitUntil:'load'});await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));});
   const expected=await page.evaluate(()=>({note:document.querySelector('.mob-note')?.textContent,photo:document.querySelector('.mat-parent-media img')?.src,visible:[...document.querySelectorAll('[data-layout-slot]')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.dataset.layoutSlot)}));
   assert.ok(expected.visible.includes('p2-progress'));assert.ok(expected.visible.includes('p2-ticker'));
   for(const value of [100,50,0]){
    const metrics=await page.evaluate(value=>{
     for(const e of document.querySelectorAll('[data-layout-slot]'))if(CreoBroadcastNativeLayout.backgroundOnly(e))CreoBroadcastNativeLayout.paintOpacity(e,{opacity:100,backgroundOpacity:value});
     const text=[...document.querySelectorAll('.mob-vendor,.mob-lot,.mob-note>span,.mob-bid-name,.mob-bid-value,.mob-parent figcaption,.mob-ticker-copy')].map(e=>({text:e.textContent,opacity:getComputedStyle(e).opacity,slotOpacity:getComputedStyle(e.closest('[data-layout-slot]')).opacity}));
     const media=document.querySelector('.mat-parent-media'),img=media?.querySelector('img'),b=media?.getBoundingClientRect();
     return{text,skins:[...document.querySelectorAll('.mat-skin')].map(e=>({opacity:getComputedStyle(e).opacity,base:Number(getComputedStyle(e).getPropertyValue('--mob-bids-opacity'))||1,bids:!!e.closest('.mob-bids')})),note:document.querySelector('.mob-note')?.textContent,photo:img?.src,photoOpacity:img?getComputedStyle(img).opacity:null,crop:media?{radius:parseFloat(getComputedStyle(media).borderTopLeftRadius),fit:getComputedStyle(img).objectFit,x:b.x,y:b.y,width:b.width,height:b.height}:null};
    },value);
    for(const text of metrics.text){assert.equal(text.opacity,'1');assert.equal(text.slotOpacity,'1');}
    for(const skin of metrics.skins)assert.ok(Math.abs(Number(skin.opacity)-value/100*(skin.bids?skin.base:1))<.001);
    assert.equal(metrics.photo,expected.photo);assert.equal(metrics.photoOpacity,'1');assert.equal(metrics.note,expected.note);assert.equal(metrics.crop.fit,'cover');assert.ok(metrics.crop.radius>=72);
    const file=path.join(out,theme+'-'+value+'.png'),buffer=await page.screenshot({path:file,omitBackground:true});
    // The transparent inside corner must remove real photo pixels, not expose a padded slab.
    const crop=metrics.crop,{data}=await sharp(buffer).ensureAlpha().extract({left:Math.ceil(crop.x+4),top:Math.ceil(crop.y+4),width:1,height:1}).raw().toBuffer({resolveWithObject:true});assert.equal(data[3],0,'photo inside corner must be transparent');
    records.push({theme,value,...metrics,file});
   }
  }
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'evidence.json'),JSON.stringify({records,errors},null,2));console.log(JSON.stringify({passed:records.length,errors}));
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
