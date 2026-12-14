'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),puppeteer=require('puppeteer');
const {createPreview}=require('./vendor-morph-preview.cjs');
const launch=process.argv.includes('--launch');
const out=path.resolve(__dirname,'../outputs/vendor-entry-flow-review'+(launch?'-launch':''));
const info=launch?'.mob-info':'.sig-info',parent=launch?'.mob-parent':'.sig-parent';
const photoPath=process.argv.find(arg=>arg.startsWith('--photo='))?.slice(8)||'';
const report={checks:[],errors:[],external:[],screenshots:[]};
(async()=>{
 fs.mkdirSync(out,{recursive:true});const f=await createPreview({port:4346,photoPath,standard:true,launch});
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),page=await browser.newPage();
 page.on('pageerror',e=>report.errors.push(e.message));page.on('dialog',d=>d.accept());await page.setRequestInterception(true);
 let failPreview=false,emptyPreview=false;
 const iframeApi=[];page.on('request',r=>{const u=new URL(r.url());if(failPreview&&u.pathname.endsWith('/broadcast')){failPreview=false;return r.respond({status:503,body:'Local preview failure'});}if(emptyPreview&&u.pathname==='/auction-live.html'){emptyPreview=false;return r.respond({contentType:'text/html',body:'<!doctype html><title>Local interrupted renderer</title>'});}if(r.frame()?.url().includes('entryPreview=1')&&u.pathname.startsWith('/api/platform/channels/'))iframeApi.push(r.url());if(u.origin===f.origin||['data:','blob:','about:'].includes(u.protocol))return r.continue();report.external.push(r.url());return r.abort();});
 const tap=async s=>{await page.$eval(s,e=>e.scrollIntoView({block:'center'}));await page.tap(s);};
 const input=(s,v)=>page.$eval(s,(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));},v);
 const capture=async(name,selector)=>{
  await page.waitForFunction(()=>!document.querySelector('#notice')?.textContent);
  const target=selector&&selector!=='#entry-review-dialog'?await page.$(selector):page;
  if(target!==page)await target.evaluate(e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
  await target.screenshot({path:path.join(out,name+'.png')});
  report.screenshots.push(name+'.png');
 };
 const open=async()=>{await tap('[data-entry="'+f.entryId+'"]');if(await page.$('#edit-review-entry'))await tap('#edit-review-entry');await page.waitForSelector('#entry-form');};
 const review=async()=>{await tap('#submit-entry');await page.waitForFunction(()=>document.querySelector('#entry-review-dialog')?.open&&!document.querySelector('#entry-review-submit').disabled);return (await page.$('#entry-review-frame')).contentFrame();};
 try{
  const policy=await f.admin('entry-policy',undefined,'GET');await f.admin('entry-policy',{open:true,expectedRevision:policy.revision},'PUT');assert.equal((await f.read()).state.entryRules.morphStandard,'rtb-v1');await assert.rejects(f.admin('entry-policy',{open:true,expectedRevision:policy.revision+1,morphStandard:'bad'},'PUT'));
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:1});await page.goto(f.origin,{waitUntil:'networkidle0'});await page.waitForSelector('[data-entry]');await open();
  assert.equal(await page.$('#entry-photos'),null);assert.equal(await page.$('#entry-photo-input'),null);assert.equal(await page.$('#entry-extras'),null);
  const order=await page.evaluate(()=>['.entry-air-copy','[name="sex"]','#entry-weight','#entry-morph-controls','#entry-parents','#entry-note'].map(s=>document.querySelector(s).getBoundingClientRect().top));assert.deepEqual([...order].sort((a,b)=>a-b),order);
  assert.deepEqual(await page.$$eval('.morph-tap-options:first-of-type [data-morph-state]',els=>els.slice(0,4).map(e=>e.dataset.morphState)),['visual','het100','het66','het50']);
  assert.deepEqual(await page.$$eval('.morph-tap-group',groups=>groups.map(g=>[...g.querySelectorAll('button')].map(b=>b.textContent))),[
   ['아잔틱','헷100','헷66','헷50'],['초초','헷100','헷66','헷50']
  ]);
  assert.equal(await page.$('[data-morph-state="unknown"]'),null);assert.equal(await page.$eval('#entry-morph-result',e=>e.hidden),true);
  assert.equal(await page.$$eval('[data-reference-tab]',e=>e.length),4);
  assert.equal(await page.$eval('#entry-morph',e=>e.hidden),true);await tap('#submit-entry');assert.match(await page.$eval('#entry-error',e=>e.textContent),/선택값/);assert.equal((await f.read()).state.entries[0].status,'draft');await tap('#morph-source-review button');
  assert.equal(await page.$('#morph-source-review'),null);assert.equal(await page.$eval('#entry-air-morph',e=>e.textContent),'아잔틱 헷66 초초 세이블');
  await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('#entry-form');assert.equal(await page.$eval('#entry-morph',e=>e.morphSelection.traits.초초),'het66');
  await input('#entry-note','초초 100헷');await tap('#submit-entry');assert.equal(await page.evaluate(()=>document.activeElement.id),'entry-note');assert.match(await page.$eval('#entry-error',e=>e.textContent),/모프/);
  report.checks.push('policy persists; unsupported policy rejected; legacy confirmation required; reload preserves selection; conflicting morph note is blocked');
  await page.$$eval('.morph-state-button[aria-pressed="true"]',els=>els.forEach(e=>e.click()));await page.$$eval('[data-morph-combo]:checked',els=>els.forEach(e=>e.click()));
  assert.equal(await page.$eval('#entry-morph',e=>e.value),'');
  assert.equal(await page.$eval('#entry-air-morph',e=>e.checkVisibility()),false);
  const pied='label:has([data-morph-combo="파이드"])';
  await page.focus('[data-morph-trait="초초"][data-morph-state="het100"]');
  await page.keyboard.press('Space');assert.equal(await page.$eval('#entry-morph',e=>e.value),'헷100 초초');
  await page.keyboard.press('Enter');assert.equal(await page.$eval('#entry-morph',e=>e.value),'');
  await page.focus('[data-morph-combo="파이드"]');await page.keyboard.press('Space');
  assert.equal(await page.$eval('#entry-air-morph',e=>e.textContent),'파이드');
  await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'entry-morph-normal');
  await page.keyboard.press('Enter');assert.equal(await page.$eval('#entry-air-morph',e=>e.textContent),'노말');
  await tap(pied);assert.equal(await page.$eval('#entry-air-morph',e=>e.textContent),'파이드');
  await tap('#entry-morph-normal');assert.equal(await page.$eval('#entry-air-morph',e=>e.textContent),'노말');
  assert.equal(await page.$eval('[data-morph-combo="파이드"]',e=>e.checked),false);
  await tap('#entry-morph-reset');assert.equal(await page.evaluate(()=>document.activeElement.id),'entry-note');
  assert.equal(await page.$eval('#entry-morph',e=>e.value),'');
  await tap('[data-morph-trait="아잔틱"][data-morph-state="het100"]');await tap('[data-morph-trait="초초"][data-morph-state="het66"]');await tap('label:has([data-morph-combo="세이블"])');
  await tap(pied);
  const expected='헷100 아잔틱 헷66 초초 세이블 파이드';assert.equal(await page.$eval('#entry-morph',e=>e.value),expected);
  assert.equal(await page.$eval('#entry-air-morph',e=>e.textContent),expected);
  report.checks.push('empty selection omits the morph, normal requires an explicit choice, reset offers note-only mode');
  await input('#entry-note','');await tap('#entry-note');await page.keyboard.type('1234567890ABCDEFGHIJabcdefghijX');assert.equal(await page.$eval('#entry-note',e=>e.value),'1234567890\nABCDEFGHIJ\nabcdefghij');assert.match(await page.$eval('#entry-note-count',e=>e.textContent),/30\/30자.*3\/3줄/);
  await page.$eval('#entry-note',e=>e.setSelectionRange(11,11));await page.keyboard.press('Backspace');assert.equal(await page.$eval('#entry-note',e=>e.value.replace(/\n/g,'')),'123456789ABCDEFGHIJabcdefghij');
  await input('#entry-note','첫째\n둘째\n셋째\n넷째');await tap('#submit-entry');assert.equal(await page.$('#entry-review-dialog'),null);assert.match(await page.$eval('#entry-error',e=>e.textContent),/3줄/);
  const note='먹이 반응 매우좋음\n탈피 직후 사진촬영\n추가 특징 확인요망';await input('#entry-note',note);
  await tap('#reference-tab-sire');await input('#reference-name','');await page.focus('#reference-name');
  assert.deepEqual(await page.$$eval('.reference-identity-row label',els=>els.map(e=>[e.textContent.trim(),e.querySelector('input').maxLength])),[['이름 · 최대 10자',10],['정보 · 최대 60자',60]]);
  await page.keyboard.sendCharacter('가나다라마바사아자차카타');
  assert.equal(await page.$eval('#reference-name',e=>e.value),'가나다라마바사아자차');
  await input('#reference-name','코튼');await input('#reference-morph','6개월 때 모습');
  await page.focus('#reference-tab-sire');await page.keyboard.press('ArrowRight');assert.equal(await page.$eval('#reference-tab-dam',e=>e.getAttribute('aria-selected')),'true');
  await input('#reference-name','스노우');await input('#reference-morph','초초');
  await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('#entry-form');await tap('#reference-tab-sire');assert.equal(await page.$eval('#reference-name',e=>e.value),'코튼');await tap('#reference-tab-dam');assert.equal(await page.$eval('#reference-morph',e=>e.value),'초초');
  f.failNextSave();await tap('#save-draft');await page.waitForFunction(()=>document.querySelector('#entry-error').textContent.includes('로컬 검수'));assert.equal(await page.$eval('#entry-morph',e=>e.value),expected);await tap('#save-draft');await page.waitForFunction(()=>!document.querySelector('#entry-form'));f.restart();assert.equal((await f.read()).state.entries[0].morph,expected);await open();
  await tap('#reference-tab-sire');assert.equal(await page.$eval('#reference-name',e=>e.value),'코튼');await tap('#reference-tab-dam');assert.equal(await page.$eval('#reference-morph',e=>e.value),'초초');report.checks.push('compact reference tabs support keyboard navigation; names and details survive reload, failed save, retry and restart');
  if(photoPath){
   await tap('#reference-tab-hatchling');await tap('#reference-remove');f.failNextPhoto();
   await (await page.$('#reference-add-file')).uploadFile(photoPath);await page.waitForSelector('#reference-tab-candidate');await page.waitForFunction(()=>!document.querySelector('#submit-entry').disabled);
   await tap('#submit-entry');assert.match(await page.$eval('#entry-error',e=>e.textContent),/구분/);
   assert.equal(await page.$$eval('[data-pick-role]:enabled',els=>els.map(e=>e.dataset.pickRole).join(',')),'hatchling');
   await tap('[data-pick-role="hatchling"]');await input('#reference-name','해츨링 예시');await input('#reference-morph','생후 한 달');
   await tap('#submit-entry');assert.match(await page.$eval('#entry-error',e=>e.textContent),/업로드/);
   await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('#reference-retry');await tap('#reference-retry');await page.waitForFunction(()=>!document.querySelector('#reference-retry')&&!document.querySelector('#submit-entry').disabled);
   assert.equal(await page.$eval('#reference-name',e=>e.value),'해츨링 예시');assert.equal(await page.$('#parent-dialog[open]'),null);
   report.checks.push('photo-first add requires a role; failed upload preserves name and details through reload and explicit retry');
  }else{
   // Keep the seeded photo and exercise the same caption edits as the replacement-photo flow.
   await tap('#reference-tab-hatchling');
   await input('#reference-name','해츨링 예시');await input('#reference-morph','생후 한 달');
  }
  await page.waitForFunction(()=>[...document.querySelectorAll('#entry-parents img')].every(e=>e.complete&&e.naturalWidth));
  for(const width of [320,390,820,1440]){
   await page.setViewport({width,height:1000,isMobile:true,hasTouch:true,deviceScaleFactor:1});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.ok(await page.$$eval('.morph-state-button,.morph-chip,.reference-strip button',els=>els.filter(e=>e.checkVisibility()).every(e=>{const r=e.getBoundingClientRect();return r.width>=44&&r.height>=44;})));
   const left=await page.$eval(pied,e=>e.getBoundingClientRect().toJSON()),right=await page.$eval('#entry-morph-normal',e=>e.getBoundingClientRect().toJSON());
   assert.ok(left.right<right.left && left.top===right.top);
   assert.ok(await page.$$eval('.morph-tap-group',groups=>groups.every(g=>{
    const wrap=g.querySelector('.morph-tap-options'),box=wrap.getBoundingClientRect(),style=getComputedStyle(wrap);
    const buttons=[...g.querySelectorAll('button')].map(b=>b.getBoundingClientRect());
    return g.querySelector('legend').getBoundingClientRect().width<=1 && parseFloat(style.borderRadius)>0 &&
     style.borderTopStyle==='solid' && parseFloat(style.borderTopWidth)>0 && buttons.length===4 &&
     buttons.every(b=>b.top===buttons[0].top && b.top>box.top && b.bottom<box.bottom && b.left>box.left && b.right<box.right);
   })));
   if(width===390||width===320){await page.evaluate(()=>scrollTo(0,0));await capture('form-'+width);await capture('morph-'+width,'.entry-morph-section');await capture('photos-'+width,'#entry-parents');}
  }
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:1});
  failPreview=true;await tap('#submit-entry');await page.waitForFunction(()=>document.querySelector('#entry-review-retry')&&!document.querySelector('#entry-review-retry').hidden);assert.equal(await page.$eval('#entry-review-submit',e=>e.disabled),true);
  emptyPreview=true;await tap('#entry-review-retry');await page.waitForFunction(()=>!document.querySelector('#entry-review-retry').hidden,{timeout:20000});assert.equal(await page.$eval('#entry-review-submit',e=>e.disabled),true);assert.equal((await f.read()).state.entries[0].status,'draft');await tap('#entry-review-edit');
  report.checks.push('preview fetch and renderer timeout expose retry without submitting or losing draft');
  const before=(await f.read()).state.entries[0];const preview=await review();assert.equal((await f.read()).state.entries[0].status,'draft');assert.equal((await f.read()).state.entries[0].version,before.version);
  if(launch){
   await preview.waitForSelector('.mob-info .mat-note-static');
   assert.deepEqual(await preview.$$eval('.mob-info .mat-note-static>span',els=>els.map(el=>el.textContent)),[expected,...note.split('\n')]);
  }else{
   await preview.waitForSelector('.sig-entry-standard');assert.equal(await preview.$eval('.sig-entry-standard',e=>e.textContent),expected+'\n'+note);
   assert.equal(await preview.$eval('.sig-entry-standard',e=>getComputedStyle(e).whiteSpace),'pre-line');
  }
  const roles=[];for(let n=0;n<4;n++){
   await preview.evaluate(n=>{const real=Date.now;Date.now=()=>n*5000;render(latestData);Date.now=real;},n);
   roles.push(await preview.$eval(parent+' figcaption>span',e=>e.textContent));
  }
  assert.deepEqual(roles,['부','모','동배','해츨링']);assert.deepEqual(iframeApi,[]);
  await preview.evaluate(()=>{const real=Date.now;Date.now=()=>0;render(latestData);Date.now=real;});assert.equal(await preview.$eval(parent+' strong',e=>e.textContent),'코튼');assert.equal(await preview.$eval(launch?'.rtb-parent-morph':'.sig-parent-morph',e=>e.textContent),'6개월 때 모습');
  report.modal=await page.$eval('#entry-review-dialog',e=>{const r=e.getBoundingClientRect(),h=e.querySelector('header').getBoundingClientRect(),s=getComputedStyle(e);return {rect:{x:r.x,y:r.y,w:r.width,h:r.height},header:{y:h.y,h:h.height},scroll:e.scrollTop,css:{position:s.position,top:s.top,bottom:s.bottom,transform:s.transform},viewport:innerHeight};});
  await page.screenshot({path:path.join(out,'review-viewport-390.png')});
  // Mobile must show a readable, completely visible box even after the normal P2 entrance duration.
  assert.equal(await page.$eval('#entry-review-zoom',e=>e.getAttribute('aria-pressed')),'true');
  const fits=selector=>page.evaluate(selector=>{
   const viewport=document.getElementById('entry-review-viewport').getBoundingClientRect();
   const frame=document.getElementById('entry-review-frame'),outer=frame.getBoundingClientRect();
   const target=frame.contentDocument.querySelector(selector).getBoundingClientRect(),scale=outer.width/frame.offsetWidth;
   const x=outer.left+target.left*scale,y=outer.top+target.top*scale;
   return x>=viewport.left-1&&y>=viewport.top-1&&x+target.width*scale<=viewport.right+1&&y+target.height*scale<=viewport.bottom+1&&target.width*scale>160;
  },selector);
  assert.equal(await fits(info),true);
  await capture('review-zoom-390','#entry-review-dialog');
  await tap('#entry-review-photos');await tap('#entry-review-picks [data-role="dam"]');
  await preview.waitForFunction(selector=>document.querySelector(selector+' strong')?.textContent==='스노우',{},parent);
  assert.equal(await fits(parent),true);
  await capture('review-photo-390','#entry-review-dialog');
  await tap('#entry-review-full');
  await preview.waitForFunction(selector=>document.querySelector(selector)?.textContent.includes('/ 4'),{},parent);
  await capture('review-full-390','#entry-review-dialog');
  report.checks.push('mobile info bounds remain inside viewport, selected parent can be inspected individually and full P2 resumes all four references');
  await tap('#entry-review-edit');assert.equal(await page.$eval('#entry-note',e=>e.value),note);
  report.checks.push('real P2 iframe renders unsaved entry and three-line note with ten characters per line, rotates all four references, makes no live polling requests, and closing preserves edits without submitting');
  await review();f.failNextSave();await tap('#entry-review-submit');await page.waitForFunction(()=>document.querySelector('#entry-review-message').textContent.includes('로컬 검수'));
  assert.equal((await f.read()).state.entries[0].status,'draft');await tap('#entry-review-submit');await page.waitForFunction(()=>!document.querySelector('#entry-form'));
  let saved=(await f.read()).state.entries[0];assert.equal(saved.status,'submitted');assert.equal(saved.morph,expected);assert.equal(saved.note,note);assert.equal(saved.photoIds.length,0);assert.ok(saved.hatchlingId);
  f.restart();saved=(await f.read()).state.entries[0];assert.equal(saved.status,'submitted');
  await f.admin('entries/review',{type:'approve',requestId:randomUUID(),id:saved.id,vendorId:'fixture-vendor',expectedVersion:saved.version,lot:'A01',order:1,startPrice:100000});await f.admin('broadcast-state',{mode:'live',activeItemId:'entry-'+saved.id},'PUT');
  const live=await f.admin('broadcast',undefined,'GET'),item=live.items[0];assert.equal(item.attributes.morph_standard,'rtb-v1');assert.ok(item.attributes.photo_hatchling);assert.ok(item.attributes.photo_sibling);assert.equal(item.attributes.photo_hatchling_morph,'생후 한 달');assert.equal(item.attributes.photo_sire_morph,'6개월 때 모습');assert.equal(item.attributes.photo_hatchling_name,'해츨링 예시');
  assert.equal(require('../public/broadcast-item-notes').itemText(item,require('../public/auction-contract').parseChecklist(item.attributes.checklist)),expected+'\n'+note);
  report.checks.push('explicit confirmation alone submits; failed submit is retryable; restart/approval/public P2 preserve note lines and reference photos while specimen photo list stays empty');
  await tap('#add-entry');
  await tap('label:has(input[value="male"])');await input('#entry-weight','32');await input('#entry-hatch','2026-03-16');
  assert.equal(await page.$eval('#entry-morph',e=>e.value),'');
  const directNote='릴리화이트\n헷100 아잔틱\n첫 산란 전';
  await input('#entry-note',directNote);
  const directFrame=await review();
  if(launch){
   await directFrame.waitForSelector('.mob-info .mat-note-static');
   assert.deepEqual(await directFrame.$$eval('.mob-info .mat-note-static>span',els=>els.map(e=>e.textContent)),directNote.split('\n'));
  }else{
   await directFrame.waitForSelector('.sig-entry-standard');
   assert.equal(await directFrame.$eval('.sig-entry-standard',e=>e.textContent),directNote);
  }
  await capture('note-only-390','#entry-review-dialog');await tap('#entry-review-edit');
  report.checks.push('P2 shows the three note lines without normal or an empty morph row; paste is capped at ten characters');
  await tap('[data-morph-trait="아잔틱"][data-morph-state="het100"]');await tap('label:has([data-morph-combo="릴리화이트"])');
  await input('#entry-note','먹이 반응 좋음');
  await page.evaluate(()=>window.scrollTo(0,0));await capture('new-entry-390');
  await tap('#save-draft');await page.waitForSelector('.rtb-status-filters');
  const visibleRows=()=>page.$$eval('[data-entry]',rows=>rows.filter(r=>r.checkVisibility()).map(r=>r.dataset.entry));
  assert.equal((await visibleRows()).length,2);
  await tap('.rtb-status-filters button:nth-child(2)');
  const draftRows=await visibleRows();assert.equal(draftRows.length,1);assert.notEqual(draftRows[0],saved.id);
  await tap('.rtb-status-filters button:nth-child(3)');assert.deepEqual(await visibleRows(),[saved.id]);
  await tap('.rtb-status-filters button:first-child');assert.equal((await visibleRows()).length,2);
  report.checks.push('a new draft is kept separate and the mobile status filters show draft, reviewed and all entries');
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);report.status='passed';
 }finally{
  if(report.status!=='passed'){await capture('failure').catch(()=>{});report.body=await page.evaluate(()=>document.body.innerText).catch(()=>'');}
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));await browser.close();await f.close();
 }
 console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
