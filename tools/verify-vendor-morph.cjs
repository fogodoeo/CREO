'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),puppeteer=require('puppeteer');
const {createPreview}=require('./vendor-morph-preview.cjs');
const photoPath=process.argv.find(arg=>arg.startsWith('--photo='))?.slice(8)||'';
const out=path.resolve(__dirname,'../outputs/vendor-morph-mobile-review');
const report={checks:[],pageErrors:[],externalRequests:[],screenshots:[]};
const check=name=>report.checks.push(name);
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const f=await createPreview({port:4343,photoPath});
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const page=await browser.newPage();
 page.on('pageerror',e=>report.pageErrors.push(e.message));page.on('dialog',dialog=>dialog.accept());
 await page.setRequestInterception(true);
 page.on('request',request=>{const u=new URL(request.url());if(['data:','blob:'].includes(u.protocol)||u.origin===f.origin)return request.continue();report.externalRequests.push(request.url());return request.abort();});
 const input=async(selector,value)=>page.$eval(selector,(el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},value);
 const click=async selector=>{await page.$eval(selector,e=>e.scrollIntoView({block:'center'}));await page.tap(selector);};
 const tapState=(trait,state)=>click('[data-morph-trait="'+trait+'"][data-morph-state="'+state+'"]');
 const capture=async(name,selector)=>{await page.waitForFunction(()=>!document.querySelector('#notice')?.textContent);if(selector)await page.$eval(selector,e=>e.scrollIntoView({block:'start'}));const target=selector?await page.$(selector):page;await target.screenshot({path:path.join(out,name+'.png')});report.screenshots.push(name+'.png');};
 const openEntry=async()=>{await click('[data-entry="'+f.entryId+'"]');if(await page.$('#edit-review-entry'))await click('#edit-review-entry');await page.waitForSelector('#entry-form');};
 const value=()=>page.$eval('#entry-morph',e=>e.value),preview=()=>page.$eval('#entry-preview-body',e=>e.textContent);
 try {
  await page.setViewport({width:390,height:844,deviceScaleFactor:1,isMobile:true,hasTouch:true});await page.goto(f.origin,{waitUntil:'networkidle0'});await page.waitForSelector('[data-entry]');await openEntry();
  assert.equal(await page.$$eval('.morph-template-dialog',e=>e.length),0);assert.equal(await page.$eval('#entry-live-preview',e=>e.open),false);
  assert.equal(await page.$eval('#entry-extras',e=>e.open),false);assert.equal(await page.$$eval('#entry-morph-controls select',e=>e.length),0);
  await capture('tap-input-390','.entry-morph-section');check('mobile form shows direct tap targets, no picker, and collapses extra information and preview');
  await tapState('초초','het50');assert.equal(await value(),'세이블 / 아잔틱 / 헷50 초초');
  await tapState('초초','het100');assert.equal(await value(),'세이블 / 아잔틱 / 헷100 초초');
  await tapState('초초','het100');assert.equal(await value(),'세이블 / 아잔틱');
  assert.equal(await page.$('[data-morph-state="unknown"]'),null);
  await click('#entry-morph-mode');await input('#entry-morph','세이블 / 아잔틱 / 초초 미확인');await click('#entry-morph-mode');
  const pied='label:has([data-morph-combo="파이드"])';
  await click(pied);assert.equal(await value(),'세이블 / 파이드 / 아잔틱 / 초초 미확인');
  await click(pied);assert.equal(await value(),'세이블 / 아잔틱 / 초초 미확인');
  await tapState('초초','het66');
  assert.match((await f.read()).state.entries[0].morph,/66%/);check('touch selects or clears one state per trait, preserves other traits, and does not write server before save');
  await click('#entry-morph-mode');assert.equal(await page.evaluate(()=>document.activeElement.id),'entry-morph');
  await input('#entry-morph','기존 업체 문구 66헷?');await click('#entry-morph-mode');assert.equal(await value(),'기존 업체 문구 66헷?');
  await click('#entry-morph-mode');assert.equal(await value(),'기존 업체 문구 66헷?');
  await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('#entry-form');
  assert.equal(await value(),'기존 업체 문구 66헷?');assert.equal(await page.$eval('#entry-morph',e=>e.hidden),false);check('manual text and mode switches preserve exact text; reload opens unrecognized text in manual mode');
  await input('#entry-morph','세이블 / 아잔틱 / 66% 가능 헷 초초');await click('#entry-morph-mode');
  await click('label:has([data-morph-combo="세이블"])');await click('label:has([data-morph-combo="프라푸치노"])');
  const expected='프라푸치노 / 아잔틱 / 헷66 초초';assert.equal(await value(),expected);
  await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('#entry-form');assert.equal(await value(),expected);
  assert.equal(await page.$eval('[data-morph-trait="초초"][data-morph-state="het66"]',e=>e.getAttribute('aria-pressed')),'true');check('chip selection and independent het state survive existing draft recovery');
  await click('#entry-live-preview summary');assert.match(await preview(),/가상 부개체/);assert.match(await preview(),/가상 모개체/);
  await page.waitForFunction(()=>[...document.querySelectorAll('#entry-preview-body img')].every(i=>i.complete&&i.naturalWidth));check('one preview disclosure shows selected entry and both parent photos');
  await click('#entry-extras summary');await click('[data-edit-parent="sire"]');await page.waitForSelector('#parent-form');await input('#parent-name','가상 부개체 수정');await click('#save-parent');
  await page.waitForFunction(()=>!document.querySelector('#parent-dialog').open);assert.match(await preview(),/가상 부개체 수정/);
  await click('[data-unlink-parent="dam"]');assert.doesNotMatch(await preview(),/가상 모개체/);
  await click('[data-pick-parent="dam"]');await click('[data-select-parent="'+f.parentIds[1]+'"]');assert.match(await preview(),/가상 모개체/);check('parent changes and unlink/reselect update preview without a separate apply step');
  if(photoPath){await (await page.$('#entry-photo-input')).uploadFile(photoPath);await page.waitForFunction(()=>document.querySelector('#photo-count').textContent==='2 / 3'&&!document.querySelector('#submit-entry').disabled);assert.equal(await page.$$eval('#entry-preview-body .gallery img',e=>e.length),2);await page.$$eval('[data-remove-photo]',e=>e.at(-1).click());assert.equal(await page.$$eval('#entry-preview-body .gallery img',e=>e.length),1);check('photo upload and removal use isolated local storage and update preview');}
  f.failNextSave();await click('#save-draft');await page.waitForFunction(()=>document.querySelector('#entry-error')?.textContent.includes('로컬 검수'));assert.equal(await value(),expected);
  await click('#save-draft');await page.waitForFunction(()=>!document.querySelector('#entry-form'));
  let state=(await f.read()).state;assert.equal(state.entries.length,1);assert.equal(state.entries[0].morph,expected);assert.equal(state.entries[0].sireId,f.parentIds[0]);assert.equal(state.entries[0].damId,f.parentIds[1]);assert.equal(state.entries[0].photoIds.length,1);
  f.restart();assert.equal((await f.read()).state.entries[0].morph,expected);check('save failure retains edits; retry and API restart keep one entry and existing photo/parent identities');
  await openEntry();await click('#submit-entry');await page.waitForFunction(()=>!document.querySelector('#entry-form'));assert.equal((await f.read()).state.entries[0].status,'submitted');
  await openEntry();await tapState('초초','het50');assert.match(await preview(),/헷50 초초/);assert.equal((await f.read()).state.entries[0].morph,expected);check('submitted edit preview uses current input while server submission stays unchanged until save');
  await input('#entry-note','가'.repeat(41));assert.equal(await page.$eval('#entry-extras',e=>e.open),false);
  await click('#submit-entry');assert.equal(await page.$eval('#entry-extras',e=>e.open),true);assert.equal(await page.evaluate(()=>document.activeElement.id),'entry-note');
  await input('#entry-note','검수용 예시 · 실제 혈통 정보 아님');await click('#entry-extras summary');check('invalid hidden note opens extra information and focuses the field without submitting');
  for(const width of [1440,1024,820,390,320]){
   await page.setViewport({width,height:900,deviceScaleFactor:1,isMobile:true,hasTouch:true});
   const bounds=await page.$eval('.entry-morph-section',e=>{const r=e.getBoundingClientRect();return{left:r.left,right:r.right,width:innerWidth,scroll:document.documentElement.scrollWidth};});
   assert.ok(bounds.left>=0&&bounds.right<=width+1&&bounds.scroll<=width,JSON.stringify(bounds));
   const targets=await page.$$eval('.morph-state-button,.morph-chip',els=>els.map(e=>{const r=e.getBoundingClientRect();return{w:r.width,h:r.height};}));assert.ok(targets.every(r=>r.w>=44&&r.h>=44),JSON.stringify(targets));
   if(width===390||width===320){await capture('inline-'+width,'.entry-morph-section');await page.evaluate(()=>scrollTo(0,0));await capture('editor-'+width);}
  }check('320/390/820/1024/1440px: page fits; every morph choice has at least a 44px touch target');
  await page.setViewport({width:390,height:900,isMobile:true,hasTouch:true});await click('#entry-live-preview summary');await capture('preview-mobile','#entry-live-preview');
  await click('#entry-live-preview summary');assert.equal(await page.$eval('#entry-live-preview',e=>e.open),false);check('preview opens and closes without changing form contents');
  await page.setViewport({width:720,height:500,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));await capture('zoom-equivalent-200','.entry-morph-section');
  check('720 CSS px at 2x renders controls without horizontal overflow; native browser zoom not tested');
  await page.$eval('[data-morph-trait="초초"][data-morph-state="het100"]',e=>e.focus());await page.keyboard.press('Space');assert.match(await value(),/헷100 초초/);await page.keyboard.press('Enter');assert.doesNotMatch(await value(),/초초/);check('native buttons also support Space and Enter without opening a picker');
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.externalRequests,[]);report.status='passed';
 }finally{
  if(report.status!=='passed'){await capture('failure').catch(()=>{});report.body=await page.evaluate(()=>document.body.innerText).catch(()=>'');}
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));await browser.close();await f.close();
 }
 console.log(JSON.stringify({status:report.status,checks:report.checks.length,pageErrors:report.pageErrors,externalRequests:report.externalRequests,output:out}));
})().catch(e=>{console.error(e);process.exitCode=1;});
