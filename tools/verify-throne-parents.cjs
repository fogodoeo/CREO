'use strict';
// Real controls and persistence, confined to the isolated preview repository.
const assert=require('node:assert/strict'),puppeteer=require('puppeteer');
const {create}=require('./preview-throne-editor.cjs');
async function main(){
 const app=await create();await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-first-run']}),page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.stack));await page.setViewport({width:1440,height:1000});
 const url=`http://127.0.0.1:${app.server.address().port}/platform-layout-editor.html?channel=clab-preview&page=2`;
 const ready=()=>page.waitForFunction(()=>[...document.querySelector('#slot').options].some(o=>o.value==='p2-parents')&&document.querySelector('#save-status').textContent==='저장된 배치');
 const preview=()=>page.frames().find(f=>f.url().includes('/auction-live.html'));
 const box=()=>preview().evaluate(()=>{const p=document.querySelector('.th-parent'),i=p.querySelector('img'),r=p.getBoundingClientRect(),b=i.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,imageH:b.height,imageW:b.width,fit:getComputedStyle(i).objectFit,placed:p.dataset.thParentPlaced};});
 const input=async(id,value)=>{await page.$eval('#'+id,(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));},value);};
 const near=(a,b,label)=>assert.ok(Math.abs(a-b)<2,`${label}: ${a} vs ${b}`);
 const save=async()=>{await page.click('#save');await ready();};
 try{
  await page.goto(url,{waitUntil:'networkidle0'});await ready();await page.select('#slot','p2-parents');const before=await box();
  await input('x',60);await input('y',40);await input('width',32);await input('height',42);
  const enlarged=await box();near(enlarged.w,614.4,'parent width follows 32%');near(enlarged.h,453.6,'parent height follows 42%');near(enlarged.y,432,'manual parent Y');assert.ok(enlarged.imageH>before.imageH+100,'photo height must grow beyond the former 190px cap');assert.equal(enlarged.fit,'contain');
  await save();await page.reload({waitUntil:'networkidle0'});await ready();const restored=await box();for(const k of ['x','y','w','h','imageH'])near(restored[k],enlarged[k],`${k} survives reload`);
  await page.select('#slot','p2-parents');const r=await page.evaluate(()=>{const f=document.querySelector('#frame'),b=f.getBoundingClientRect(),h=f.contentDocument.querySelector('.th-parent>.creo-layout-handle').getBoundingClientRect(),s=b.width/f.clientWidth;return{x:b.x+h.x*s,y:b.y+h.y*s,width:h.width*s,height:h.height*s};});
  await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+r.width/2-50,r.y+r.height/2-30,{steps:8});await page.mouse.up();const resized=await box();assert.ok(resized.w<restored.w-70,'resize handle changes width '+JSON.stringify({restored,resized,handle:r}));assert.ok(resized.h<restored.h-40,'resize handle changes height');near(resized.x,restored.x,'resizing keeps X');near(resized.y,restored.y,'resizing keeps Y');
  await save();await page.reload({waitUntil:'networkidle0'});await ready();const reloaded=await box();near(reloaded.w,resized.w,'drag width persists');near(reloaded.h,resized.h,'drag height persists');
  const state=await app.fixture.repository.getRecord('clab-preview','broadcast','state');assert.ok(state.themeLayoutPlacements['material-clab-throne']['p2-parents'].width>25);
  await page.select('#slot','p2-parents');await page.click('#reset');const reset=await box();assert.ok(reset.imageH<=191,'reset restores automatic photo flow');await save();
  const final=await app.fixture.repository.getRecord('clab-preview','broadcast','state');assert.equal(final.themeLayoutPlacements['material-clab-throne']['p2-parents'],undefined);
  await page.reload({waitUntil:'networkidle0'});await ready();const resetReload=await box();near(resetReload.w,reset.w,'reset width survives reload');near(resetReload.h,reset.h,'reset height survives reload');assert.deepEqual(errors,[]);
  console.log(JSON.stringify({numericSize:true,aboveOldCaps:true,aspectRatio:true,manualPosition:true,resizeHandle:true,saveReload:true,reset:true,errors},null,2));
 }finally{await browser.close();await app.close();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
