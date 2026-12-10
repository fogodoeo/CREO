'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),puppeteer=require('puppeteer');
const {create}=require('./preview-throne-editor.cjs');
async function main(){
 const app=await create();await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-first-run']}),page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.stack));await page.setViewport({width:1440,height:1000});
 const url=`http://127.0.0.1:${app.server.address().port}/platform-layout-editor.html?channel=clab-preview&page=3`,out=path.resolve(__dirname,'../outputs/throne-review');fs.mkdirSync(out,{recursive:true});
 const ready=()=>page.waitForFunction(()=>document.querySelector('#slot')?.options.length===3&&document.querySelector('#save-status').textContent==='저장된 배치');
 const preview=()=>page.frames().find(f=>f.url().includes('/auction-live.html'));
 const boxes=()=>preview().evaluate(()=>Object.fromEntries([...document.querySelectorAll('.th-buyer-panel')].map(e=>{const r=e.getBoundingClientRect();return[e.dataset.buyerMetric,{x:r.x,y:r.y,w:r.width,h:r.height,pointer:getComputedStyle(e).pointerEvents}]})));
 const input=async(id,value)=>{await page.$eval('#'+id,(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));},value);};
 const save=async()=>{await page.click('#save');await ready();};
 const closeTo=(a,b,label)=>assert.ok(Math.abs(a-b)<2,label+': '+a+' vs '+b);
 try{
  await page.goto(url,{waitUntil:'networkidle0'});await ready();let before=await boxes();
  assert.equal(before.amount.pointer,'auto');assert.equal(before.count.pointer,'auto');
  const handle=await preview().$('[data-layout-slot="p3-buyer-amount"]'),r=await handle.boundingBox();
  await page.mouse.move(r.x+60,r.y+25);await page.mouse.down();await page.mouse.move(r.x+200,r.y+80,{steps:8});await page.mouse.up();
  let moved=await boxes();assert.ok(moved.amount.x>before.amount.x+100);assert.ok(moved.amount.y>before.amount.y+40);assert.deepEqual(moved.count,before.count);
  await save();await page.reload({waitUntil:'networkidle0'});await ready();let restored=await boxes();closeTo(restored.amount.x,moved.amount.x,'drag X survives reload');closeTo(restored.amount.y,moved.amount.y,'drag Y survives reload');assert.deepEqual(restored.count,before.count);
  await page.select('#slot','p3-buyer-count');await input('x',45);await input('y',64);moved=await boxes();closeTo(moved.count.x,864,'independent X');closeTo(moved.count.y,691.2,'independent Y');closeTo(moved.amount.x,restored.amount.x,'peer remains in place');
  await save();await page.reload({waitUntil:'networkidle0'});await ready();restored=await boxes();closeTo(restored.count.x,moved.count.x,'count X survives reload');closeTo(restored.count.y,moved.count.y,'count Y survives reload');
  await preview().focus('[data-layout-slot="p3-buyer-count"]');await page.keyboard.down('Shift');await page.keyboard.press('ArrowLeft');await page.keyboard.up('Shift');moved=await boxes();closeTo(moved.count.x,restored.count.x-19.2,'keyboard movement');
  await save();const stored=await app.fixture.repository.getRecord('clab-preview','broadcast','state');assert.ok(stored.themeLayoutPlacements['material-clab-throne']['p3-buyer-amount']);assert.equal(stored.themeLayoutPlacements['material-clab-throne']['p3-buyer-count'].x,44);
  await page.screenshot({path:path.join(out,'p3-position-editor.png')});
  await page.select('#slot','p3-buyer-count');await page.click('#reset');const reset=await boxes();closeTo(reset.count.x,48,'reset count X');closeTo(reset.count.y,500.04,'reset count Y');closeTo(reset.amount.x,moved.amount.x,'reset preserves other panel');await save();
  const final=await app.fixture.repository.getRecord('clab-preview','broadcast','state');assert.equal(final.themeLayoutPlacements['material-clab-throne']['p3-buyer-count'],undefined);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({drag:true,independentCoordinates:true,keyboard:true,saveReload:true,independentReset:true,errors},null,2));
 }finally{await browser.close();await app.close();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
