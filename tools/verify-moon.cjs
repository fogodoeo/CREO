'use strict';
// Local, synthetic auction only. No production requests, no mutations to the operator's data.
const fs = require('node:fs'), path = require('node:path'), puppeteer = require('puppeteer');
const {create} = require('./preview-throne.cjs');
const out = path.resolve(__dirname, '../outputs/moon-review');

async function ready(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('.th-scene img')].map(img => img.decode().catch(() => null)));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

function inspect(p, kind) {
  const $ = (s, root=document) => root.querySelector(s);
  const all = (s, root=document) => [...root.querySelectorAll(s)];
  const visible = e => e && e.offsetWidth > 0 && getComputedStyle(e).display !== 'none';
  const errors = [], check = (valid, msg) => { if (!valid) errors.push(msg); };
  const rect = el => el.getBoundingClientRect();
  const over = (a,b,gap=1) => a.right > b.left+gap && b.right > a.left+gap && a.bottom > b.top+gap && b.bottom > a.top+gap;
  const scene = $('.clab-moon');
  if (!scene) return {errors:['no theme ' + ($('#error')?.textContent || '')]};
  const sample = kind.startsWith('preview');
  check(scene.classList.contains('cm-sample') === sample, 'transparent camera vs preview');
  if (!sample && !['quiz','order'].includes(kind)) check(getComputedStyle(scene).backgroundImage === 'none', 'unexpected cover');
  check(!$('.th-crest',scene), 'old crest');
  check(!document.getAnimations().some(a => a.effect?.target?.closest('.cm-turn,.cm-pin,.cm-catch,.cm-peek')), 'reduced motion');
  check(!all('img',scene).some(img => !img.complete || !img.naturalWidth), 'missing file');
  const slots = all('.th-slot',scene).filter(visible);
  check(new Set(slots.map(e=>e.dataset.layoutSlot)).size === slots.length, 'duplicate slots');
  for (const slot of slots) {
    const b=rect(slot), id=slot.dataset.layoutSlot;
    check(b.x >= -1 && b.y >= -1 && b.bottom <= innerHeight+2 && b.right <= innerWidth+2, 'offscreen ' + id);
    for (const b2 of slots.slice(slots.indexOf(slot)+1)) {
      if (slot.matches('.th-sold,.th-banner') || b2.matches('.th-sold,.th-banner')) continue;
      check(!over(b,rect(b2),2), 'crossing ' + id + '/' + b2.dataset.layoutSlot);
    }
  }
  for (const e of all('strong, span, h1, h2, time, p, small',scene)) {
    if (!visible(e) || !e.textContent.trim() || e.matches('.th-note,.th-bid-divider')) continue;
    const box = rect(e), style = getComputedStyle(e);
    if (e.matches('.th-bid-name,.th-buyer-name') && style.textOverflow === 'ellipsis' && style.overflow === 'hidden') {
      check(box.width > 10, 'missing name ' + e.className);
      if (kind==='five' || kind==='normal') check(e.scrollWidth<=e.clientWidth+2, 'short name ellipsis ' + e.textContent);
      if (e.matches('.th-buyer-name') && kind==='long') check(box.width>=innerWidth*.065,'buyer lost to amount');
      continue;
    }
    const range=document.createRange();
    range.selectNodeContents(e);
    for (const text of range.getClientRects()) {
      if (text.width<1) continue;
      check(text.x >= -2 && text.right<=innerWidth+2 && text.y>=-2 && text.bottom<=innerHeight+2, 'clipped '+e.textContent);
      check(text.left>=box.left-3 && text.right<=box.right+3, 'spill '+e.textContent);
    }
  }
  for (const e of all('.cm-peek,.cm-fisher,.cm-wordmark,.cm-host-pin,.cm-lot-pin,.cm-medal',scene).filter(visible)) {
    const box=rect(e);
    check(box.x>=-2 && box.y>=-2 && box.right<=innerWidth+2, 'decoration outside '+e.className);
    for (const label of all('h2,.th-host-copy>* , .th-bid-value, .th-progress strong, .th-vendor,.th-lot',scene).filter(visible)) {
      const t=document.createRange(); t.selectNodeContents(label);
      check(!over(box,t.getBoundingClientRect(),2),'decoration overlaps '+label.textContent);
    }
  }
  if (kind==='off' || kind==='noslots') check(!slots.length && !$('.cm-peek,.cm-turn,.cm-catch',scene),'hidden switches');
  if (kind==='empty') check(!$('.th-host,.th-bid-name,.th-buyer-name,.th-info,.th-parent,.th-progress',scene),'stale data');
  if (p===1) {
    check($('.cm-wordmark')?.alt==='씨랩' && $('.th-program time')?.textContent==='1월 7일 목요일','date or logo');
    if (kind==='three') check(all('.th-host',scene).length===3,'third host');
  }
  if (p===2) {
    if (kind==='empty' || kind==='waiting') check(!!$('.cm-thread .cm-star'), 'no fishing float');
    if (kind==='sold' || kind==='previewSold') check($('.th-sold strong')?.textContent==='35만원','sale amount');
    if (['normal','short','two','long','five','over-five','preview'].includes(kind)) {
      check(all('.th-bid-box',scene).length===4,'missing rail');
      check(all('[data-bid-metric=live] li',scene).length===({short:1,two:2}[kind]||3),'rows');
      check(new Set(all('.th-bid-box',scene).map(e=>Math.round(rect(e).width))).size===1,'columns');
    }
    if (kind==='narrow') check(getComputedStyle($('[data-layout-slot="p2-bidders"] .th-surface')).opacity==='0.62','adjustable opacity');
    if (kind==='normal') {
      check($('.th-bid-row .th-bid-value')?.textContent==='35만원','live amount');
      check(getComputedStyle($('.th-note')).textAlign==='right', 'note edge');
      const photo=rect($('.th-parent figure>img')),name=rect($('.th-parent figcaption'));
      check(Math.abs(photo.top-name.top)<1 && Math.abs(photo.right-name.right)<1, 'parent caption alignment');
      check(Math.abs(rect($('.th-lot')).bottom-rect($('.th-vendor')).bottom)<innerWidth*.01,'item line');
    }
  }
  if (p===3 && ['normal','preview','long','moved'].includes(kind)) {
    check(all('.th-buyer-entry',scene).length===6 && all('.th-buyer-section .cm-medal',scene).length===2, 'three per ranking');
    if (kind==='moved') check(Math.abs(rect($('.th-buyer-card')).x-innerWidth*.64)<1,'placement');
  }
  return {errors:[...new Set(errors)],slots:slots.map(e=>[e.dataset.layoutSlot,...['x','y','width','height'].map(k=>Math.round(rect(e)[k]))])};
}

async function main(){
  fs.mkdirSync(out,{recursive:true});
  const server=create();
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port;
  let browser;
  const records=[], errors=[];
  try {
    browser=await puppeteer.launch({headless:true, ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),
      args:['--disable-background-networking','--disable-sync','--no-first-run','--disable-extensions']});
    const page=await browser.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    const client=await page.createCDPSession();
    await client.send('Network.enable');
    await client.send('Network.setBlockedURLs',{urls:['https://cdn.jsdelivr.net/*']});
    page.on('request',r=>{
      if(r.url().startsWith('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@') && r.resourceType()==='stylesheet')return;
      if(!r.url().startsWith(url+'/') || r.url().includes('/api/')) errors.push('unexpected request '+r.url().split('?')[0].slice(0,80));
    });
    page.on('response',r=>{if(r.status()>=400 && !r.url().endsWith('/favicon.ico')) errors.push(r.status()+' '+r.url());});
    await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
    const cases={
      1:['normal','empty','long','three','trio-long','preview'],
      2:['normal','short','two','five','over-five','narrow','long','empty','waiting','no-sales','price','font','sibling','mating','sold','terms','zero-unit','noslots','preview','previewSold'],
      3:['normal','long','empty','off','moved','quiz','order','preview']
    };
    const widths=process.argv.includes('--quick')?[1920]:[1920,1280,854];
    for(const width of widths){
      await page.setViewport({width,height:Math.round(width*9/16),deviceScaleFactor:1});
      for(const [number,variants] of Object.entries(cases)) for(const kind of variants) {
        const p=Number(number);
        const query=new URLSearchParams({previewTheme:'material-clab-throne',page:number});
        if(kind.startsWith('preview')) {
          query.set('edition','clab-20270107'); if(kind==='previewSold')query.set('previewCase','sold');
        }else{ query.set('qaEdition','moon');query.set('qaCase',kind);query.set('sky','1'); }
        await page.goto(url+'/auction-live.html?'+query,{waitUntil:'load'});
        await ready(page);
        const record={width,p,kind,...await page.evaluate(inspect,p,kind)};
        if(record.errors.length)console.log(width,p,kind,JSON.stringify(record.errors).slice(0,420));
        records.push(record);
        if(width===1920 || record.errors.length) await page.screenshot({path:path.join(out,width+'-p'+p+'-'+kind+'.png')});
      }
      console.log(width,'checked',records.length);
    }
    const bad=records.filter(r=>r.errors.length);
    console.log('screen checks',records.length,'failed',bad.length,'runtime errors',errors.length,errors.slice(0,3));
    fs.writeFileSync(path.join(out,'screens.json'),JSON.stringify({records,errors},null,2));
    if(bad.length||errors.length)process.exitCode=1;
  } finally {
    await browser?.close();
    server.close();
  }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={inspect,ready};
