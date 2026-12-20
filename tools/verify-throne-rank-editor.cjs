'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),puppeteer=require('puppeteer');
const {create}=require('./preview-throne-editor.cjs');
const slots=['p2-bid-terms','p2-bidders','p2-buyer-amount','p2-buyer-count'];
const selectSlot=id=>'[data-layout-slot="'+id+'"]';
const near=(a,b,label)=>assert.ok(Math.abs(a-b)<2,label+' '+a+' vs '+b);

async function main(){
 const app=await create();
 let browser;
 try{
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-first-run']});
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  await page.setViewport({width:1440,height:1000});
  const out=path.resolve(__dirname,'../outputs/throne-review');fs.mkdirSync(out,{recursive:true});
  const url='http://127.0.0.1:'+app.server.address().port+'/platform-layout-editor.html?channel=clab-preview&page=2';
  const ready=()=>page.waitForFunction(ids=>ids.every(id=>document.querySelector('#slot option[value="'+id+'"]'))&&document.querySelector('#save-status').textContent==='저장된 배치',{timeout:12000},slots);
  const preview=()=>page.frames().find(f=>f.url().includes('/auction-live.html'));
  const input=(id,value)=>page.$eval('#'+id,(el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));},value);
  const save=async()=>{await page.click('#save');await ready();await page.reload({waitUntil:'networkidle0'});await ready();};
  const boxes=()=>preview().evaluate(ids=>ids.map(id=>{
   const el=document.querySelector('[data-layout-slot="'+id+'"]'),r=el.getBoundingClientRect();
   return {x:r.x,y:r.y,w:r.width,h:r.height,scale:Number(el.style.getPropertyValue('--layout-font-scale')),
    text:getComputedStyle(el).opacity,alpha:getComputedStyle(el.querySelector('.th-surface')).opacity,
    auto:el.dataset.textAutoWidth==='1',visible:getComputedStyle(el).display!=='none'};
  }),slots);
  const drag=async(selector,dx,dy)=>{
   const {x,y}=await page.evaluate(sel=>{
    const frame=document.querySelector('#frame'),viewport=frame.getBoundingClientRect(),scale=viewport.width/frame.clientWidth;
    const el=frame.contentDocument.querySelector(sel).getBoundingClientRect();
    return {x:viewport.x+(el.x+el.width/2)*scale,y:viewport.y+(el.y+el.height/2)*scale};
   },selector);
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:7});await page.mouse.up();
  };
  await page.goto(url,{waitUntil:'networkidle0'});await ready();
  const before=await boxes();
  for(const [i,id] of slots.entries()){
   await page.select('#slot',id);
   assert.equal(await page.$eval('#opacity-value',el=>el.textContent),'10%',id);
   assert.equal(before[i].text,'1');assert.equal(before[i].alpha,'0.9');assert.equal(before[i].auto,true);
  }
  await page.screenshot({path:path.join(out,'p2-rank-editor.png')});
  await drag(selectSlot(slots[0]),100,0);
  const moved=await boxes();
  assert.ok(moved[0].x>before[0].x+90);assert.deepEqual(moved.slice(1),before.slice(1));
  await input('opacity',30);
  await page.select('#slot',slots[1]);await input('x',23);await input('y',29);await input('font',1.1);await input('opacity',40);
  await preview().focus(selectSlot(slots[2]));await page.keyboard.down('Shift');await page.keyboard.press('ArrowRight');await page.keyboard.up('Shift');
  await input('opacity',50);await input('width',24);
  await page.select('#slot',slots[3]);
  await drag(selectSlot(slots[3])+' > .creo-layout-handle',60,14);
  await input('opacity',60);
  const changed=await boxes();
  assert.deepEqual(changed.map(b=>b.alpha),['0.7','0.6','0.5','0.4']);
  assert.ok(changed.every(b=>b.text==='1'));assert.equal(changed[1].scale,1.1);
  near(changed[1].x,23*19.2,'manual X');near(changed[1].y,29*10.8,'manual Y');
  near(changed[2].x,before[2].x+19.2,'keyboard X');near(changed[2].w,24*19.2,'manual width');
  assert.ok(changed[3].w>before[3].w+50&&changed[3].h>before[3].h+10,'resize handle');
  await save();
  const restored=await boxes();
  for(const [i,id] of slots.entries()){
   for(const field of ['x','y','w','h'])near(restored[i][field],changed[i][field],id+' '+field);
   for(const field of ['scale','text','alpha','auto','visible'])assert.equal(restored[i][field],changed[i][field],id+' '+field);
  }
  await page.select('#slot',slots[2]);await page.click('#visible');await save();
  assert.deepEqual((await boxes()).map(b=>b.visible),[true,true,false,true]);
  for(const id of slots){await page.select('#slot',id);await page.click('#reset');}
  assert.deepEqual(await boxes(),before);
  await save();assert.deepEqual(await boxes(),before);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({panels:slots.length,drag:true,numeric:true,keyboard:true,resize:true,opacity:true,visibility:true,saveReload:true,reset:true,errors}));
 }finally{await browser?.close();await app.close();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
