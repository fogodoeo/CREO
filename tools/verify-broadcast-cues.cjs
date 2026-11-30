'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),puppeteer=require('puppeteer');
const root=path.resolve(__dirname,'..'),out=path.join(root,'outputs/material-cue-review');fs.mkdirSync(out,{recursive:true});
const origin=process.argv.find(x=>x.startsWith('--origin='))?.slice(9)||'http://127.0.0.1:4792';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),page=await browser.newPage();
 const errors=[],writes=[],results=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width:1500,height:1100});await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
 await page.setRequestInterception(true);page.on('request',r=>{if(r.method()!=='GET'||new URL(r.url()).pathname.startsWith('/api/')){writes.push(r.url());return r.abort();}r.continue();});
 try{
  for(const theme of ['material-cinema-scarlet','material-porcelain-native','material-graphite-glass','material-signal-modern','material-daylight-air','material-bronze-vault','material-oled-live','national-stage','clab-gallery']){
   await page.goto(origin+'/broadcast-theme-gallery.html?'+new URLSearchParams({theme,page:2,key:'white'}),{waitUntil:'networkidle0'});
   const frame=page.frames().find(f=>f.url().includes('auction-live.html'));assert(frame,'Live iframe required');
   await frame.evaluate(()=>document.fonts.ready);await sleep(700);
   const inspect=()=>frame.evaluate(()=>({cue:window.CreoBroadcastCueRuntime?.getState(),slots:[...document.querySelectorAll('[data-layout-slot]')].filter(e=>['p2-info','p2-bidders','p2-price','p2-parents','p2-vendor-logo'].includes(e.dataset.layoutSlot)).map(e=>({id:e.dataset.layoutSlot,opacity:Number(getComputedStyle(e).opacity),animations:e.getAnimations().map(a=>({frames:a.effect.getKeyframes(),timing:a.effect.getTiming()}))})),notice:!!document.querySelector('[data-layout-slot="p2-sold"]')}));
   const click=cue=>page.click('[data-preview-cue="'+cue+'"]');
   const initial=await inspect();assert.equal(initial.cue?.phase,'live');
   await click('enter');await sleep(50);const entering=await inspect();assert(entering.slots.some(s=>s.animations.length),'Entry must animate');
   await sleep(700);assert((await inspect()).slots.every(s=>s.opacity===1),'Entry settles');
   await click('sold');await sleep(250);const message=await inspect();assert(message.notice,'Sold notice is shown first');assert(!message.cue.closed,'Message precedes exit');
   await sleep(1350);const ended=await inspect();assert(ended.cue.closed);assert(ended.slots.every(s=>s.opacity===0),'Rails leave after sold notice: '+JSON.stringify(ended));
   await frame.evaluate(()=>{lastRevision='';renderIfChanged(latestData);});await sleep(100);assert((await inspect()).slots.every(s=>s.opacity===0),'Refresh cannot resurrect sold information');
   await click('start');await sleep(750);const restarted=await inspect();assert.equal(restarted.cue.phase,'live');assert(restarted.slots.every(s=>s.opacity===1),'New start restores rails');
   await frame.evaluate(()=>{window.dispatchEvent(new CustomEvent('obsSourceActiveChanged',{detail:{active:false}}));window.dispatchEvent(new CustomEvent('obsSourceVisibleChanged',{detail:{visible:false}}));window.dispatchEvent(new CustomEvent('obsSourceActiveChanged',{detail:{active:true}}));window.dispatchEvent(new CustomEvent('obsSourceVisibleChanged',{detail:{visible:true}}));});
   const reentered=await inspect();assert(reentered.slots.some(s=>s.animations.length),'OBS/PRISM activation replays entry');await sleep(700);
   await page.screenshot({path:path.join(out,theme+'.png')});results.push({theme,initial,entering,message,ended,restarted,reentered});console.log('Cue verified '+theme);
  }
  assert.equal(errors.length,0,errors.join('\n'));assert.equal(writes.length,0,'Preview must not call operating API');
 }finally{await browser.close();fs.writeFileSync(path.join(out,'evidence.json'),JSON.stringify({origin,results,errors,writes},null,2));}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
