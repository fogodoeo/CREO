'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),puppeteer=require('puppeteer');
const {create}=require('./preview-throne-editor.cjs');
async function main(){
 const app=await create();await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-first-run']}),page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.stack));await page.setViewport({width:1440,height:1000});
 const url=`http://127.0.0.1:${app.server.address().port}/platform-layout-editor.html?channel=clab-preview&page=3`,out=path.resolve(__dirname,'../outputs/throne-review');fs.mkdirSync(out,{recursive:true});
 const ready=()=>page.waitForFunction(()=>document.querySelector('#slot')?.options.length===2&&document.querySelector('#save-status').textContent==='저장된 배치');
 const preview=()=>page.frames().find(f=>f.url().includes('/auction-live.html'));
 const boxes=()=>preview().evaluate(()=>Object.fromEntries([...document.querySelectorAll('.th-buyer-panel')].map(e=>{const r=e.getBoundingClientRect();return['combined',{x:r.x,y:r.y,w:r.width,h:r.height,pointer:getComputedStyle(e).pointerEvents}]})));
 const input=async(id,value)=>{await page.$eval('#'+id,(e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));},value);};
 const save=async()=>{await page.click('#save');await ready();};
 const closeTo=(a,b,label)=>assert.ok(Math.abs(a-b)<2,label+': '+a+' vs '+b);
 try{
  await page.goto(url,{waitUntil:'networkidle0'});await ready();let before=await boxes();
  assert.equal(before.combined.pointer,'auto');assert.equal(Object.keys(before).length,1);
  const handle=await preview().$('[data-layout-slot="p3-buyer-amount"]'),r=await handle.boundingBox();
  await page.mouse.move(r.x+60,r.y+25);await page.mouse.down();await page.mouse.move(r.x+200,r.y+80,{steps:8});await page.mouse.up();
  let moved=await boxes();assert.ok(moved.combined.x>before.combined.x+100);assert.ok(moved.combined.y>before.combined.y+40);
  await save();await page.reload({waitUntil:'networkidle0'});await ready();let restored=await boxes();closeTo(restored.combined.x,moved.combined.x,'drag X survives reload');closeTo(restored.combined.y,moved.combined.y,'drag Y survives reload');
  await page.select('#slot','p3-buyer-amount');await input('x',45);await input('y',30);moved=await boxes();closeTo(moved.combined.x,864,'combined X');closeTo(moved.combined.y,324,'combined Y');
  await save();await page.reload({waitUntil:'networkidle0'});await ready();restored=await boxes();closeTo(restored.combined.x,moved.combined.x,'X survives reload');closeTo(restored.combined.y,moved.combined.y,'Y survives reload');
  await preview().focus('[data-layout-slot="p3-buyer-amount"]');await page.keyboard.down('Shift');await page.keyboard.press('ArrowLeft');await page.keyboard.up('Shift');moved=await boxes();closeTo(moved.combined.x,restored.combined.x-19.2,'keyboard movement');
  await save();const stored=await app.fixture.repository.getRecord('clab-preview','broadcast','state');assert.equal(stored.themeLayoutPlacements['material-clab-throne']['p3-buyer-amount'].x,44);
  await page.screenshot({path:path.join(out,'p3-position-editor.png')});
  await page.select('#slot','p3-buyer-amount');await page.click('#reset');const reset=await boxes();closeTo(reset.combined.x,48,'reset X');closeTo(reset.combined.y,162,'reset Y');await save();
  const final=await app.fixture.repository.getRecord('clab-preview','broadcast','state');assert.equal(final.themeLayoutPlacements['material-clab-throne']['p3-buyer-amount'],undefined);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({drag:true,combinedCoordinates:true,keyboard:true,saveReload:true,reset:true,errors},null,2));
 }finally{await browser.close();await app.close();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
