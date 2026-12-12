'use strict';
// One RTB program, its existing vendor, and the real local review and entry pages.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const puppeteer=require('puppeteer');
const {createPreview}=require('./vendor-morph-preview.cjs');
(async()=>{
 const f=await createPreview({port:4393,standard:true,normalizedDemo:true,launch:true});
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const p=await browser.newPage(),out=path.resolve(__dirname,'../outputs/rtb-broadcast-date');
 fs.mkdirSync(out,{recursive:true});
 const errors=[],external=[],requests=[];
 p.setDefaultTimeout(9000);
 p.on('pageerror',e=>errors.push(e.message));
 await p.setRequestInterception(true);
 p.on('request',r=>{
  const u=new URL(r.url());
  if(u.origin===f.origin||['data:','about:','blob:'].includes(u.protocol)){
   requests.push([r.method(),u.pathname]);return r.continue();
  }
  external.push(u.origin);return r.abort();
 });
 const shot=async name=>{
  await p.evaluate(()=>document.fonts.ready);
  await p.screenshot({path:path.join(out,name+'.png')});
 };
 const open=async(route,q)=>{await p.goto(f.origin+route,{waitUntil:'networkidle0'});await p.waitForSelector(q,{visible:true});};
 const view=async w=>p.setViewport({width:w,height:844,deviceScaleFactor:1,isMobile:true,hasTouch:true});
 const checkSize=async sel=>{
  for(const w of [320,390,820,1100]){
   await view(w);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+w);
   assert.ok(await p.$$eval(sel,els=>els.length>0&&els.every(e=>e.getBoundingClientRect().height>=44)),sel);
  }
  await view(390);
 };
 const nav=async(section,to)=>{
  await Promise.all([p.waitForNavigation({waitUntil:'domcontentloaded'}),p.tap('[data-vendor-section="'+section+'"]')]);
  await p.waitForSelector(to,{visible:true});
 };
 const value=q=>p.$eval(q,e=>e.value);
 const text=q=>p.$eval(q,e=>e.innerText);
 try{
  await view(390);
  await open('/admin','#rtb-day');
  assert.equal(await value('#rtb-day'),'2026-12-15');
  assert.match(await text('#rtb-participation'),/1곳 자동 참여/);
  assert.equal(await text('[data-status="draft"] span'),'1');
  await checkSize('#rtb-day,#rtb-save-day');
  await shot('operator');
  await p.$eval('#rtb-day',e=>{e.value='2026-12-22';e.dispatchEvent(new Event('input',{bubbles:true}));});
  await p.tap('#rtb-save-day');await p.waitForSelector('#rtb-day-status',{visible:true});
  assert.match(await text('#rtb-day-status'),/2026-12-22/);
  f.restart();
  await open('/vendor-entry-review.html?channel=rtb-20261215&broadcastDate=2026-12-15','#rtb-day');
  assert.equal(await value('#rtb-day'),'2026-12-22');
  assert.equal(await text('[data-status="draft"] span'),'1');
  await open('/','.rtb-program-day');
  assert.match(await text('.rtb-program-day'),/12월 22일 화요일 방송/);
  assert.equal(await p.$('[data-vendor-section="booking"]'),null);
  assert.doesNotMatch(await text('body'),/예약|신청|지역|마릿수/);
  await checkSize('#add-entry');
  await shot('vendor');
  await p.tap('#add-entry');
  await p.waitForSelector('#entry-form',{visible:true});
  await shot('entry');
  assert.match(await text('.entry-caption'),/12\/22/);
  await p.tap('#entry-back');await p.waitForSelector('#add-entry',{visible:true});
  await nav('settlement','.vendor-bottom-nav [data-vendor-section="entries"]');
  await p.waitForNetworkIdle();
  assert.equal(await p.$('[data-vendor-section="booking"]'),null);
  await nav('entries','.rtb-program-day');
  const state=(await f.read()).state;
  assert.equal(state.bookingSummary.enabled,false);
  assert.equal(state.entries.length,1);assert.equal(state.entries[0].id,f.entryId);
  assert.equal(state.events.find(e=>e.id===state.channelId).date,'2026-12-22');
  assert.equal(requests.filter(([m,path])=>m==='PUT'&&path.endsWith('/rtb-broadcast-date')).length,1);
  assert.equal(requests.filter(([,path])=>path.includes('booking')).length,0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS: date changed, reload and stale link, current entry retained, no booking or application, direct registration, settlement and return; 320/390/820/1100');
 }catch(e){console.error(e.message,errors,external,(await text('body')).slice(0,440));await shot('failed');throw e;}
 finally{await browser.close();await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
