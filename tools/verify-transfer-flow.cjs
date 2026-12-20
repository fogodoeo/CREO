'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),puppeteer=require('puppeteer');
const {start}=require('./transfer-preview.cjs');
async function mockUpload(el) {
    const canvas=document.createElement('canvas');
    canvas.width=800; canvas.height=344;
    const ctx=canvas.getContext('2d'), pixels=ctx.createImageData(800,344);
    // Synthetic textured paper, with a dark zigzag stroke.
    let seed=11;
    for(let i=0;i<pixels.data.length;i+=4) {
      for(let c=0;c<3;c++) { seed=(1664525*seed+1013904223)>>>0; pixels.data[i+c]=224+(seed>>>27); }
      pixels.data[i+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    ctx.lineWidth=7;ctx.moveTo(80,250);ctx.lineTo(220,60);ctx.lineTo(420,270);ctx.lineTo(670,90);ctx.stroke();
    const file=new File([await new Promise(resolve=>canvas.toBlob(resolve))],'sample.png',{type:'image/png'});
    const transfer=new DataTransfer();transfer.items.add(file);el.files=transfer.files;
    el.dispatchEvent(new Event('change',{bubbles:true}));
    return file.size;
  }
async function main(){
 const fixture=await start(4389),dir=path.resolve(__dirname,'../outputs/transfer-document-review/ui');await fs.mkdir(dir,{recursive:true});
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-sandbox']}),page=await browser.newPage(),errors=[],external=[];
 let failPreview=false,creates=0,saves=0;
 const vendorVersions=[];
 const revisions=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(10000);
 await page.setRequestInterception(true);
 page.on('request',r=>{
  const url=new URL(r.url());
  if(/^https?:/.test(url.protocol)&&url.origin!==fixture.origin){external.push(url.origin);return r.abort();}
  if(url.pathname.endsWith('/transfer')&&r.method()==='POST'){
   const body=JSON.parse(r.postData());
   if(body.action==='create')creates++;
   if(body.action==='profile'){
    saves++;
    if(url.pathname.includes('/vendor-checkout/'))vendorVersions.push(!!body.registrationVersion);
   }
  }
  if(url.pathname.endsWith('/transfer/pdf')){
   revisions.push(url.searchParams.get('revision'));
   if(failPreview){failPreview=false;return r.respond({status:503,contentType:'application/json',body:'{}'});}
  }
  return r.continue();
 });
 await page.setViewport({width:390,height:844,deviceScaleFactor:1});
 const go=async route=>{await page.goto(fixture.origin+route,{waitUntil:'networkidle0'});await page.waitForSelector('#content:not([hidden])');};
 const set=async(id,value)=>{await page.$eval('#'+id,(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);};
 const shot=async(name,fullPage=true)=>{
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth||[...document.querySelectorAll('dialog[open],fieldset')].some(e=>e.scrollWidth>e.clientWidth+1)),false,name);
  await page.screenshot({path:path.join(dir,name+'.png'),fullPage});
 };
 async function save(){
  await page.click('#save');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('저장했어요'));
  assert.equal(await page.$eval('#same',e=>e.checked),true);
 }
 async function download(role){
  await page.waitForSelector('#download[href^="blob:"]');
  const pdf=await page.$eval('#download',async el=>Array.from(new Uint8Array(await (await fetch(el.href)).arrayBuffer())));
  assert.equal(Buffer.from(pdf).subarray(0,5).toString(),'%PDF-');
  await fs.writeFile(path.join(dir,'browser-'+role+'.pdf'),Buffer.from(pdf));
  await page.click('#close-review');
  await page.waitForSelector('#existing:not([hidden])');
  assert.equal(await page.$eval('#existing',a=>new URL(a.href).searchParams.get('revision')),'1');
 }
 async function draw(){const r=await page.$eval('#signature',el=>{el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};});await page.mouse.move(r.x+25,r.y+r.h*.7);await page.mouse.down();await page.mouse.move(r.x+80,r.y+r.h*.2,{steps:8});await page.mouse.move(r.x+120,r.y+r.h*.8,{steps:8});await page.mouse.move(r.x+210,r.y+r.h*.3,{steps:8});await page.mouse.up();}
 try{
  const registered=await fixture.f.repository.getRecord('national-cre','vendor','v1');
  const setRegisteredAddress=address=>fixture.f.repository.upsertRecord('national-cre','vendor',{...registered,address});
  await setRegisteredAddress('');
  await go(fixture.routes.vendor);
  assert.equal(await page.$eval('#profile-fields',e=>e.hidden),false);
  assert.equal(await page.$eval('#address',e=>e.value),'');
  await shot('vendor-needs-address');
  await set('address','서울특별시 가상구 수정로 1');
  await setRegisteredAddress(registered.address);
  await page.click('#refresh-other');
  await page.waitForSelector('#reload-profile:not([hidden])');
  assert.equal(await page.$eval('#address',e=>e.value),'서울특별시 가상구 수정로 1');
  await page.click('#reload-profile');
  await page.waitForSelector('#edit-registered:not([hidden])');
  await go(fixture.routes.vendor);
  assert.equal(await page.$eval('#profile-fields',e=>e.hidden),true);
  assert.equal(await page.$eval('#remember',el=>el.checked),false);
  assert.match(await page.$eval('#reuse-help',el=>el.innerText),/1년/);
  await page.click('#remember');
  assert.deepEqual(await page.$$eval('#saved-fields dd',els=>els.map(e=>e.textContent)),[registered.name,'010-0000-0001',registered.address]);
  assert.equal(await page.$eval('#save',el=>el.getBoundingClientRect().bottom<=innerHeight),true);
  assert.equal(saves,0);assert.equal(creates,0);
  await shot('vendor-start');
  await page.click('#edit-registered');
  assert.equal(await page.$eval('#profile-fields',e=>e.hidden),false);
  await page.setViewport({width:640,height:960,deviceScaleFactor:1});
  await page.evaluate(()=>document.body.style.zoom='2');
  await shot('vendor-zoom-200');
  assert.equal(await page.$eval('#phone',el=>el.scrollWidth<=el.clientWidth),true);
  await page.evaluate(()=>document.body.style.zoom='');
  await page.setViewport({width:390,height:844,deviceScaleFactor:1});
  await set('address','서울특별시 가상구 수정로 2');
  await page.click('#refresh-other');
  await page.waitForSelector('#refresh-other:enabled');
  assert.equal(await page.$eval('#address',e=>e.value),'서울특별시 가상구 수정로 2');
  await page.click('#edit-registered');
  assert.equal(await page.$eval('#address',e=>e.value),registered.address);
  await draw();await save();
  assert.equal(saves,1);
  const vendorSignature=await page.$eval('#saved-signature',el=>el.src);
  assert.equal(await page.$eval('#review',e=>e.disabled),true);
  assert.equal(await page.$eval('#document-section',e=>e.hidden),true);
  await shot('vendor-waiting');
  await setRegisteredAddress('서울특별시 가상구 변경로 3');
  await page.click('#refresh-other');await page.waitForSelector('#edit-registered:not([hidden])');
  assert.match(await page.$eval('#saved-fields',e=>e.textContent),/변경로 3/);
  assert.match(await page.$eval('#profile-help',e=>e.textContent),/바뀌/);
  assert.equal(await page.$eval('#saved-signature',el=>el.src),vendorSignature);
  await shot('vendor-registration-changed');
  await page.click('#edit-registered');await set('address','서울특별시 가상구 수정로 4');await save();
  assert.match(await page.$eval('#saved-fields',e=>e.textContent),/수정로 4/);
  await page.click('#same');await page.click('#restore-registration');
  assert.equal(await page.$eval('#address',e=>e.value),'서울특별시 가상구 변경로 3');
  await save();
  await setRegisteredAddress(registered.address);
  await page.click('#refresh-other');await page.waitForSelector('#edit-registered:not([hidden])');
  await save();
  assert.equal(await page.$eval('#address',e=>e.value),registered.address);
  assert.equal(await page.$eval('#saved-signature',el=>el.src),vendorSignature);
  assert.equal(vendorVersions.length,4);assert.ok(vendorVersions.every(Boolean));
  await go(fixture.routes.buyer);assert.equal(await page.$eval('#name',e=>e.value),'가상 구매자');assert.equal(await page.$eval('#address',e=>e.value),'');
  await shot('buyer-start');
  assert.equal(await page.$eval('#remember',el=>el.checked),false);
  await page.click('#remember');
  await set('address','경기도 가상시 검수로 20');
  await save();
  assert.match(await page.$eval('#status',e=>e.textContent),/상대에게 제공할 신고 정보를 저장/);
  assert.equal(await page.$eval('#saved-signature',e=>e.hidden),true);
  const touch=await page.createCDPSession(),rect=await page.$eval('#signature',e=>{e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};});
  for(const [i,p]of [[25,.7],[80,.2],[120,.8],[210,.3]].entries())await touch.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:rect.x+p[0],y:rect.y+rect.h*p[1]}]});await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.evaluate(()=>fetch('/__preview/fail-next'));await page.click('#save');await page.waitForSelector('#error-wrap:not([hidden])');assert.equal(await page.$eval('#address',e=>e.value),'경기도 가상시 검수로 20');
  await shot('save-error');await save();
  const savedSignature=await page.$eval('#saved-signature',el=>el.src);
  assert.match(savedSignature,/^data:image\/png/);
  await page.click('#edit-signature');await page.click('#save');
  await page.waitForSelector('#error-wrap:not([hidden])');
  await page.click('#edit-signature');await page.click('#same');await set('name','다시 쓸 이름');await page.click('#same');
  assert.equal(await page.$eval('#name',e=>e.value),'가상 구매자');
  assert.equal(await page.$eval('#saved-signature',el=>el.src),savedSignature);
  assert.equal(await page.$eval('#review',e=>e.disabled),false);
  assert.equal(creates,0);
  const beforeReuse=saves;
  for(const [role,signature] of [['vendor',vendorSignature],['buyer',savedSignature]]){
   await go(fixture.routes[role].replace('itemId=a01','itemId=a02'));
   assert.equal(await page.$eval('#saved-signature',el=>el.src),signature);
   assert.equal(await page.$eval('#profile-fields',el=>el.hidden),true);
   assert.equal(await page.$eval('#review',e=>e.disabled),false);
   assert.equal(await page.$eval('#review-dialog',el=>el.open),false);
   assert.equal(await page.$eval('#species-confirm',e=>e.checked),false);
   assert.equal(await page.$eval('#signature-consent',e=>e.checked),false);
   await shot(role+'-second-item');
  }
  assert.equal(creates,0);assert.equal(saves,beforeReuse);
  await go(fixture.routes.buyer);
  await page.click('#details summary');await set('reason','유상 매매');
  await page.click('#refresh-other');await page.waitForSelector('#refresh-other:enabled');
  assert.equal(await page.$eval('#reason',e=>e.value),'유상 매매');
  await page.click('#details summary');
  await page.waitForFunction(()=>document.querySelector('#draft-summary').textContent.includes('유상 매매'));
  for(const width of [320,390,520,820,1440]){
   await page.setViewport({width,height:844,deviceScaleFactor:1});
   await shot('form-'+width);
  }
  await page.setViewport({width:320,height:640,deviceScaleFactor:1});
  await page.focus('#species-confirm');await page.keyboard.press('Space');await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'review');
  await page.keyboard.press('Enter');await page.waitForSelector('#review-dialog[open]');await shot('review-320',false);
  assert.equal(await page.$eval('#create',el=>el.getBoundingClientRect().bottom<=innerHeight),true);
  await page.focus('#show-signature');await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'review-signed');
  await page.keyboard.press('Escape');await page.waitForSelector('#review-dialog:not([open])');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'review');
  await page.setViewport({width:390,height:844,deviceScaleFactor:1});await page.click('#review');await page.waitForSelector('#review-dialog[open]');await shot('review-390',false);
  failPreview=true;
  await page.click('#signature-consent');await page.click('#create');
  await page.waitForSelector('#retry-preview:not([hidden])');
  assert.equal(creates,1);
  await shot('pdf-retry',false);
  await page.click('#retry-preview');await download('buyer');
  assert.equal(creates,1);
  assert.deepEqual(revisions,['1','1']);
  assert.equal(await page.$eval('#workflow',e=>e.hidden),true);
  await page.click('#reissue');
  await page.click('#same');await set('name','가상 새 이름');await page.click('#save');await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('저장했어요'));await page.evaluate(()=>fetch('/__preview/restart'));await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('#content:not([hidden])');assert.equal(await page.$eval('#name',e=>e.value),'가상 새 이름');assert.equal(await page.$eval('#saved-signature',e=>e.hidden),false);assert.equal(await page.$eval('#existing',e=>e.hidden),false);
  await page.click('#preview-existing');await page.waitForSelector('#download[href^="blob:"]');
  await page.waitForNetworkIdle({idleTime:800});await shot('buyer-pdf',false);await page.click('#close-review');
  assert.equal(creates,1);
  await shot('buyer-existing');
  await page.setViewport({width:1440,height:980,deviceScaleFactor:1});
  await go(fixture.routes.vendor);
  await page.click('#species-confirm');await page.click('#review');await shot('review-desktop',false);
  await page.click('#signature-consent');await page.click('#create');await download('vendor');
  assert.equal(creates,2);assert.deepEqual(revisions,['1','1','1','1']);
  assert.equal(await page.$eval('#issued-revision',e=>e.hidden),true);
  await page.setViewport({width:320,height:710,deviceScaleFactor:1});
  await page.click('#reissue');await page.click('#details summary');
  await set('date','2026-12-08');await page.click('#species-confirm');await page.click('#review');
  await page.click('#signature-consent');await page.click('#create');
  await page.waitForSelector('#download[href^="blob:"]');await page.click('#close-review');
  assert.equal(await page.$eval('#issued-revision',e=>e.value),'2');
  assert.match(await page.$eval('#issued-help',e=>e.textContent),/2026-12-08/);
  await page.select('#issued-revision','1');
  assert.doesNotMatch(await page.$eval('#issued',e=>e.innerText),/2026-12-08/);
  assert.equal(await page.$eval('#existing',a=>new URL(a.href).searchParams.get('revision')),'1');
  await shot('vendor-previous-version');
  await page.click('#preview-existing');await download('vendor-previous');
  assert.equal(creates,3);assert.deepEqual(revisions.slice(-2),['2','1']);
  await page.click('#reissue');
  await page.click('#edit-signature');
  assert.ok(await page.$eval('#signature-file',mockUpload)>512*1024);
  await page.waitForSelector('#clear-signature:enabled');
  await save();
  assert.equal(await page.$eval('#error-wrap',e=>e.hidden),true);
  await page.click('#defaults summary');
  await page.click('#forget');
  await page.waitForFunction(()=>document.querySelector('#forget-status').textContent.includes('삭제했어요'));
  assert.equal(await page.$eval('#defaults',e=>e.hidden),true);
  assert.deepEqual(await page.$eval('#issued-revision',e=>[e.value,...Array.from(e.options,o=>o.value)]),['1','2','1']);
  assert.ok(await page.$eval('#saved-signature',el=>el.src.startsWith('data:image/png')));
  await page.setViewport({width:390,height:844,deviceScaleFactor:1});
  await page.goto(fixture.origin+fixture.routes.items,{waitUntil:'networkidle0'});
  const first=await page.waitForSelector('.buyer-compact-item');
  const link=await first.waitForSelector('.collection-document-link[href*="transfer-document"]');
  const toggle=await first.waitForSelector('[data-expand-item]',{visible:true});
  assert.equal(await link.isVisible(),false);
  await toggle.click();
  assert.equal(await link.isVisible(),true);
  assert.match(await link.evaluate(el=>el.textContent),/양수 신고서 PDF/);
  await toggle.click();
  assert.equal(await link.isVisible(),false);
  await toggle.click();
  const openDocument=async (element,role)=>{
   await Promise.all([page.waitForNavigation({waitUntil:'networkidle0'}),element.click()]);
   assert.equal(new URL(page.url()).searchParams.get('role'),role);
   await page.waitForSelector('#item',{visible:true});
   assert.equal(await page.$eval('#load-error',e=>e.hidden),true);
  };
  await openDocument(link,'buyer');
  await page.goto(fixture.origin+fixture.routes.checkout,{waitUntil:'networkidle0'});
  const summary=await page.waitForSelector('details.buyer-detail:not([open]) > summary');
  await summary.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await summary.click();
  assert.equal(await summary.evaluate(el=>el.closest('details').open),true);
  const vendorLink=await page.waitForSelector('.checkout-vendor-item-info a[href*="transfer-document"]',{visible:true});
  await vendorLink.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await openDocument(vendorLink,'vendor');
  await page.goto(fixture.origin+fixture.routes.promo,{waitUntil:'networkidle0'});
  await page.click('#templates button[data-edition="original"]');
  await page.waitForSelector('#preview[open] #vendor',{visible:true});
  const band='https://band.us/n/aba7bax9XdB1b', greeting='안녕하세요, 크레마인입니다.';
  const common='안녕하세요, 파사모 회원님들.';
  assert.equal(await page.$eval('#greeting',e=>e.textContent),common);
  await page.select('#vendor','크레마인');
  assert.equal(await page.$eval('#greeting',e=>e.textContent),greeting);
  assert.deepEqual(await page.$$eval('#draft-body img',imgs=>imgs.map(img=>img.naturalWidth && img.src.split('/').pop().split('-')[0])),['launch','event','partners']);
  // Capture the actual clipboard payloads without touching the system clipboard.
  await page.evaluate(()=>{
   Object.defineProperty(navigator,'clipboard',{value:{
    async write([item]){
     const html=await (await item.getType('text/html')).text();
     const body=new DOMParser().parseFromString(html,'text/html').body;
     window.copiedPost={
      text:body.textContent,plain:await (await item.getType('text/plain')).text(),
      links:[...body.querySelectorAll('a[href]')].map(a=>[a.href,a.textContent.trim()]),
      posters:[...body.querySelectorAll('img[src^="data:image/png;base64,"]')].map(img=>img.alt)
     };
    },
    async writeText(text){window.copiedPlain=text;}
   }});
  });
  await page.click('#copy-all');
  await page.waitForSelector('#copy-all:enabled');
  await page.click('#downloads summary');
  await page.click('#copy-text');
  await page.waitForSelector('#copy-text:enabled');
  const {post,plain,roster}=await page.evaluate(()=>({
   post:window.copiedPost,plain:window.copiedPlain,
   roster:[...document.querySelectorAll('#vendor option')].filter(o=>o.value).map(o=>o.text)
  }));
  assert.ok(post && plain);
  assert.equal(post.plain,plain);
  assert.match(plain,/12월 15일.*밤 8시/);
  assert.match(plain,/1부·2부 각각 시청 시간 상위 50분께/);
  assert.match(plain,/5,000원씩[\s\S]*두 번 다 50위 안에 드시면/);
  assert.match(plain,/개체당 네이버페이 1만 원/);
  assert.match(plain,/신세계상품권 50만 원/);
  assert.match(plain,/1·2부 합산 낙찰액 1위/);
  assert.ok(plain.endsWith('화요일 밤 8시, RTB 첫 방송에서 뵙겠습니다.\n\nRTB 네이버 밴드 바로가기\n'+band));
  for(const body of [post.text,plain]){
   assert.equal(body.split(band).length-1,1);
   assert.ok(body.includes(greeting));
   assert.ok(!body.includes(common));
  }
  assert.deepEqual(post.links.filter(([href])=>href===band),[[band,band]]);
  assert.equal(post.posters.length,3);
  assert.equal(new Set(roster).size,10);
  await page.select('#vendor','');
  assert.equal(await page.$eval('#greeting',e=>e.textContent),common);
  for(const name of roster)assert.ok(plain.includes(name) && post.posters.at(-1).includes(name));
  await page.click('#downloads summary');
  for(const width of [320,390,820]){await page.setViewport({width,height:844,deviceScaleFactor:1});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(dir,'promo-'+width+'.png'),fullPage:true});}
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(fixture.f.sms.length,0);console.log(JSON.stringify({passed:['missing registration and stale draft','registered vendor summary and direct signing','changed registration and override restoration','second sale reuse without automatic creation','draft retained through refresh','unsigned profile and waiting','mobile signature and saved reuse','save failure retry preserves input','restore signature and saved fields','320/390/520/820/1440 layout and 200% CSS zoom','keyboard review and Escape','preview retry without duplicate creation','buyer and vendor signed PDFs','profile edit snapshot and restart','prior version retrieval after reissue','textured signature photo upload','buyer/vendor entry links','RTB promo assets and copy'],errors,externalRequests:external.length,notifications:fixture.f.sms.length}));
 }finally{await browser.close();await fixture.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
