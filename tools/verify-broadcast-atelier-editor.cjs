'use strict';
// Uses the actual editor and pointer events; every API response is an in-memory fixture.
// No request or save is allowed to reach a server API.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),puppeteer=require('puppeteer');
const Preview=require('../public/broadcast-atelier-preview'),Atelier=require('../public/broadcast-atelier-presets');
const origin=process.argv[2]||'http://127.0.0.1:4498';if(!['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname))throw Error('Local fixture server required.');
const output=path.resolve(__dirname,'../outputs/broadcast-atelier-editor');
async function main(){
 fs.mkdirSync(output,{recursive:true});
 const browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'}),page=await browser.newPage(),report={themes:[],errors:[],unexpectedApi:[],writes:[],reads:0};let fixture=null,current='';
 await page.setViewport({width:1600,height:1000});await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await page.setRequestInterception(true);
 page.on('request',async request=>{
  const url=new URL(request.url());
  if(url.pathname==='/auction-control.html')return request.respond({status:200,contentType:'text/html',body:'<!doctype html><title>Fixture settings</title>'});
  if(url.pathname==='/api/platform/channels/atelier-editor/broadcast'&&request.method()==='GET'){report.reads++;return request.respond({status:200,contentType:'application/json',body:JSON.stringify(fixture)});}
  if(url.pathname==='/api/platform/channels/atelier-editor/broadcast-state'&&request.method()==='PUT'){
   const patch=JSON.parse(request.postData());fixture.state={...fixture.state,...patch};fixture.revision++;report.writes.push({theme:current,patch});return request.respond({status:200,contentType:'application/json',body:JSON.stringify({state:fixture.state})});
  }
  if(url.pathname.startsWith('/api/')){report.unexpectedApi.push({method:request.method(),url:request.url()});return request.abort();}
  return url.origin===origin||url.protocol==='data:'?request.continue():request.abort();
 });
 page.on('pageerror',error=>report.errors.push({theme:current,error:error.message}));page.on('dialog',dialog=>dialog.accept());
 const ready=()=>page.waitForFunction(()=>document.querySelector('#save-status')?.textContent==='저장된 배치');
 const details=()=>page.evaluate(()=>{const doc=document.querySelector('#frame').contentDocument,el=doc.querySelector('[data-layout-slot="p2-info"]'),r=el.getBoundingClientRect();return{width:Number(document.querySelector('#width').value),height:Number(document.querySelector('#height').value),auto:document.querySelector('#auto-width').checked,saveDisabled:document.querySelector('#save').disabled,mode:el.dataset.textAutoWidth,rect:r.toJSON(),theme:doc.body.dataset.broadcastVariant};});
 try{
  for(const theme of Atelier.presets){
   current=theme.id;fixture=Preview.data(theme.id,new URLSearchParams());fixture.channel.id='atelier-editor';fixture.items.forEach(item=>item.channelId='atelier-editor');
   await page.goto(origin+'/platform-layout-editor.html?channel=atelier-editor&page=2',{waitUntil:'domcontentloaded'});await ready();await page.select('#slot','p2-info');
   const frame=await (await page.$('#frame')).contentFrame();await frame.evaluate(()=>document.fonts.ready);
   const before=await details(),box=await page.evaluate(()=>{const frame=document.querySelector('#frame'),doc=frame.contentDocument,outer=frame.getBoundingClientRect(),inner=doc.querySelector('[data-layout-slot="p2-info"]>.creo-layout-handle').getBoundingClientRect(),scale=outer.width/doc.documentElement.clientWidth;return{x:outer.x+inner.x*scale,y:outer.y+inner.y*scale,width:inner.width*scale,height:inner.height*scale};});assert.ok(box&&box.width>0);
   const x=box.x+box.width/2,y=box.y+box.height/2;report.lastAttempt={theme:theme.id,before,handle:box};
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-45,y+35,{steps:8});await page.mouse.up();
   const dragged=await details();report.lastAttempt.dragged=dragged;assert.equal(dragged.auto,false);assert.equal(dragged.mode,'0');assert.equal(dragged.saveDisabled,false);assert.ok(dragged.width>before.width,'left handle must enlarge a right-anchored box');assert.ok(dragged.height>before.height,'downward drag must enlarge its height');assert.ok(Math.abs(dragged.rect.right-before.rect.right)<1.5,'resizing must retain the right anchor');
   const readsBefore=report.reads,writesBefore=report.writes.length;await page.click('#save');await page.waitForFunction(()=>document.querySelector('#save-status')?.textContent==='저장된 배치');assert.equal(report.writes.length,writesBefore+1);assert.ok(report.reads>readsBefore,'saving reloads the renderer snapshot');await page.select('#slot','p2-info');
   const saved=await details(),savedBox=structuredClone(fixture.state.layoutPlacements['p2-info']);assert.equal(saved.mode,'0');assert.ok(Math.abs(saved.rect.width-dragged.rect.width)<1.5);assert.ok(Math.abs(saved.rect.height-dragged.rect.height)<1.5);
   await page.reload({waitUntil:'domcontentloaded'});await ready();await page.select('#slot','p2-info');const reloaded=await details();assert.equal(reloaded.theme,theme.id);assert.equal(reloaded.auto,false);assert.ok(Math.abs(reloaded.rect.width-saved.rect.width)<1.5);assert.ok(Math.abs(reloaded.rect.height-saved.rect.height)<1.5);assert.deepEqual(fixture.state.layoutPlacements['p2-info'],savedBox);
   for(const [id,value] of [['width','35'],['height','18']]){await page.focus('#'+id);await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.type(value);await page.keyboard.press('Tab');}
   const numeric=await details();assert.equal(numeric.width,35);assert.equal(numeric.height,18);assert.ok(Math.abs(numeric.rect.width-1920*.35)<1.5);assert.ok(Math.abs(numeric.rect.height-1080*.18)<1.5);assert.equal(numeric.auto,false);await page.click('#save');await ready();
   if(['royal-lacquer','rtb-optic','superleague-arena'].includes(theme.id))await page.screenshot({path:path.join(output,theme.id+'-editor.png')});
   report.themes.push({id:theme.id,before,dragged,saved,reloaded,numeric,savedBox});
  }
  assert.equal(report.errors.length,0);assert.equal(report.unexpectedApi.length,0);assert.equal(report.writes.length,Atelier.presets.length*2);report.status='passed';
 }catch(error){report.status='failed';report.failure={theme:current,error:error.stack};await page.screenshot({path:path.join(output,'failure.png')});process.exitCode=1;}
 finally{fs.writeFileSync(path.join(output,'evidence.json'),JSON.stringify(report,null,2));await browser.close();}
 console.log(JSON.stringify({status:report.status,themes:report.themes.length,writes:report.writes.length,reads:report.reads,unexpectedApi:report.unexpectedApi,errors:report.errors,failure:report.failure,output}));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
