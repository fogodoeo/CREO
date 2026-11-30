'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const puppeteer=require('puppeteer');
const {fixture,item}=require('../tools/national-settlement-fixture.cjs');
test('mobile operator: real isolated API, contact → round → delivery quote/save → payment method retry → confirmation → archive → expired auth', {timeout:90000}, async t=>{
    const f=await fixture();let browser,server;
    t.after(async()=>{await browser?.close();server?.closeAllConnections();if(server?.listening)await new Promise(resolve=>server.close(resolve));f.close();});
    const catalog=await f.repository.getCatalog();await f.repository.saveCatalog(catalog.channels.map(c=>({...c,shippingSupport:{enabled:false}})));
    const vendor=await f.repository.getRecord('national-cre','vendor','v1');
    await f.repository.upsertRecord('national-cre','vendor',{...vendor,name:'가상 모바일 업체 <안전>',manager:'테스트 담당자',paymentMethods:['bank_transfer','card']});
    assert.equal((await f.request('POST','/buyer-shipping',f.saveBody,false)).status,200);
    await f.repository.upsertRecord('national-cre','archive',{id:'past',title:'지난 방송',closedAt:'2026-10-06T00:00:00Z'});
    await f.repository.upsertRecord('national-cre','item',item('old','v1',{auctionArchiveId:'past',soldPrice:45000,attributes:{broadcastDate:'2026-10-05'}}));
    let authorized=true,loseMethodResponse=false,releaseWorkspace=null,holdWorkspace=false;
    const calls=[],errors=[],outside=[];
    server=http.createServer(async(req,res)=>{
        try {
            const url=new URL(req.url,'http://localhost');
            if(url.pathname.startsWith('/api/platform/')){
                const bytes=[];for await(const b of req)bytes.push(b);const body=bytes.length?JSON.parse(Buffer.concat(bytes).toString()):undefined;
                const record={method:req.method,path:url.pathname,query:url.search,body};calls.push(record);
                const result=await f.request(req.method,url.pathname.slice('/api/platform'.length)+url.search,body,authorized);
                record.status=result.status;
                if(holdWorkspace&&url.pathname.endsWith('/workspace')&&!url.searchParams.has('archive')){holdWorkspace=false;await new Promise(resolve=>releaseWorkspace=resolve);}
                if(loseMethodResponse&&req.method==='POST'&&url.pathname.endsWith('/buyer-payment-details')){loseMethodResponse=false;res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'응답을 확인하지 못했어요. 같은 요청으로 다시 시도해 주세요.'}));return;}
                res.writeHead(result.status||404,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(result.body);return;
            }
            const target=path.resolve(__dirname,'../public','.'+decodeURIComponent(url.pathname));
            if(!target.startsWith(path.resolve(__dirname,'../public')+path.sep)){res.writeHead(404);res.end();return;}
            const type={'.html':'text/html','.css':'text/css','.js':'application/javascript'}[path.extname(target)]||'application/octet-stream';
            if(!fs.existsSync(target)){res.writeHead(404);res.end();return;}
            const content=fs.readFileSync(target);res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(content);
        }catch(error){if(!res.headersSent)res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.message}));}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const installedChrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
    const executablePath=process.env.CHROME_PATH||(fs.existsSync(installedChrome)?installedChrome:undefined);
    browser=await puppeteer.launch({headless:true,...(executablePath?{executablePath}:{}),...(process.platform==='linux'?{args:['--no-sandbox']}: {})});
    const page=await browser.newPage(),origin='http://127.0.0.1:'+server.address().port;
    await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:1});
    page.on('pageerror',error=>errors.push(error.message));await page.setRequestInterception(true);
    page.on('request',req=>{if(!req.url().startsWith(origin)){outside.push(req.url());req.abort();}else req.continue();});
    const out=path.resolve(__dirname,'../outputs/operator-mobile-review');fs.mkdirSync(out,{recursive:true});
    const shot=async name=>{await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));return page.screenshot({path:path.join(out,name+'.png'),fullPage:true});};
    const visible=selector=>page.waitForSelector(selector,{visible:true});
    const noOverflow=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.goto(origin+'/operator-mobile.html?channel=national-cre',{waitUntil:'networkidle0'});await shot('00-initial');
    try{await visible('.vendor-open');}catch(error){throw new Error(error.message+' | '+JSON.stringify({errors,calls,text:await page.$eval('body',n=>n.textContent)}));}await noOverflow();
    assert.equal(calls.some(c=>c.method==='POST'),false);
    await page.type('#vendor-search','모바일');assert.equal(await page.$$eval('.vendor-open',nodes=>nodes.length),1);assert.equal(await page.$eval('#vendor-search',node=>document.activeElement===node),true);
    await shot('01-vendor-search-390');await page.click('.vendor-open');await visible('.buyer-open');await noOverflow();
    assert.match(await page.$eval('#summary',n=>n.textContent),/200,000원/);
    assert.equal(await page.$eval('#vendor-title',n=>n.textContent),'가상 모바일 업체 <안전>');assert.equal(await page.$('안전'),null);
    assert.match(await page.$eval('#vendor-contact a[href^="tel:"]',n=>n.href),/01000000001/);
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.__copied=text},configurable:true}));
    await page.click('[data-copy="account"]');assert.match(await page.evaluate(()=>window.__copied),/테스트은행 000-000 가상 업체/);
    await shot('02-round-390');await page.click('.buyer-open');await visible('#edit-shipping');await shot('03-buyer-390');
    const before=await f.repository.listRecords('national-cre','shipment');
    await page.click('#edit-shipping');await visible('#shipping-dialog[open]');
    const pickup=await page.$eval('#destination',node=>[...node.options].find(o=>o.text.includes('현장 수령')).value);
    await page.select('#destination',pickup);await page.click('#shipping-check');await page.waitForFunction(()=>!document.querySelector('#shipping-save').disabled);
    assert.deepEqual(await f.repository.listRecords('national-cre','shipment'),before);assert.match(await page.$eval('#shipping-quote',n=>n.textContent),/300,000/);await shot('04-shipping-quote-390');
    await page.type('#shipping-note','요청 메모');assert.equal(await page.$eval('#shipping-save',n=>n.disabled),true);
    await page.click('#shipping-check');await page.waitForFunction(()=>!document.querySelector('#shipping-save').disabled);
    // Concurrent edits must be rejected without replacing typed input or mutating shipping.
    const edited=await f.repository.getRecord('national-cre','item','a01');await f.repository.upsertRecord('national-cre','item',{...edited,description:'다른 운영자 수정'});
    await page.click('#shipping-save');await page.waitForFunction(()=>document.querySelector('#shipping-error').textContent.includes('바뀌었습니다'));
    assert.equal(await page.$eval('#shipping-note',n=>n.value),'요청 메모');assert.deepEqual(await f.repository.listRecords('national-cre','shipment'),before);
    await page.click('#shipping-dialog [data-close]');await page.click('#edit-shipping');await visible('#shipping-dialog[open]');await page.select('#destination',pickup);
    await page.click('#shipping-check');await page.waitForFunction(()=>!document.querySelector('#shipping-save').disabled);
    await page.click('#shipping-save');
    try{await page.waitForFunction(()=>!document.querySelector('#shipping-dialog').open&&document.querySelector('#buyer-dialog').open&&document.querySelector('#edit-method')&&!document.querySelector('#buyer-error').textContent);}
    catch(error){await shot('error-shipping-save');throw new Error(error.message+' | '+JSON.stringify({errors,calls:calls.slice(-5),text:await page.$eval('#shipping-dialog',n=>n.textContent),invalid:await page.$$eval(':invalid',nodes=>nodes.map(n=>n.id))}));}
    for(const row of await f.repository.listRecords('national-cre','shipment')){assert.equal(row.method,'pickup');assert.equal(row.cost,0);}
    const saveCall=calls.find(c=>c.path.endsWith('/buyer-shipping-editor')&&c.method==='POST'&&!c.body.action&&c.status===200);
    assert.equal(saveCall.body.expectedArchiveId,'');assert.equal(saveCall.body.expectedAmount,300000);assert.ok(saveCall.body.expectedVersion);
    await page.click('#edit-method');await visible('#method-dialog[open]');await page.select('#payment-method','card');loseMethodResponse=true;
    await page.click('#method-save');await page.waitForFunction(()=>document.querySelector('#method-error').textContent.includes('다시 시도'));
    await page.click('#method-save');await page.waitForFunction(()=>!document.querySelector('#method-dialog').open&&document.querySelector('#buyer-dialog').open&&document.querySelector('#confirm-payment')&&!document.querySelector('#buyer-error').textContent);
    const methodCalls=calls.filter(c=>c.path.endsWith('/buyer-payment-details')&&c.method==='POST');assert.equal(methodCalls.length,2);assert.deepEqual(methodCalls[0].body,methodCalls[1].body);
    const methods=await f.repository.listRecords('national-cre','shipment');assert.equal(methods.filter(r=>r.vendorId==='v1').every(r=>r.paymentMethod==='card'),true);assert.equal(methods.find(r=>r.vendorId==='v2').paymentMethod,'bank_transfer');
    await page.click('#confirm-payment');await visible('#payment-dialog[open]');await shot('05-payment-390');
    await page.click('#payment-confirmed');await page.click('#payment-save');await page.waitForFunction(()=>!document.querySelector('#payment-dialog').open&&document.querySelector('#buyer-dialog').open&&document.querySelector('#confirm-payment')?.disabled&&!document.querySelector('#buyer-error').textContent);
    const confirmed=await f.repository.listRecords('national-cre','shipment');assert.equal(confirmed.filter(r=>r.vendorId==='v1').every(r=>r.paymentStatus==='paid'),true);assert.notEqual(confirmed.find(r=>r.vendorId==='v2').paymentStatus,'paid');
    await page.reload({waitUntil:'networkidle0'});await visible('.buyer-open');assert.match(await page.$eval('#buyer-list',n=>n.textContent),/결제 확인 완료/);
    const options=await page.$$eval('#round-select option',nodes=>nodes.map(n=>({value:n.value,text:n.textContent})));
    const past=options.find(o=>o.text.includes('보관'));assert.ok(past);await page.select('#round-select',past.value);await page.waitForFunction(()=>document.querySelector('#summary').textContent.includes('45,000원'));
    assert.match(page.url(),/archive=past/);await page.setViewport({width:320,height:740,isMobile:true,hasTouch:true,deviceScaleFactor:1});await noOverflow();await shot('06-archive-320');
    // A late current-round response cannot replace a newly selected archive.
    holdWorkspace=true;await page.select('#round-select',options.find(o=>!o.text.includes('보관')).value);
    while(!releaseWorkspace)await new Promise(resolve=>setTimeout(resolve,10));
    await page.select('#round-select',past.value);await page.waitForFunction(()=>!document.querySelector('#round-content').hidden);releaseWorkspace();
    await page.waitForNetworkIdle();assert.match(await page.$eval('#summary',n=>n.textContent),/45,000원/);
    // Main passes channel-local vendor IDs; only an exact membership may resolve it.
    await page.goto(origin+'/operator-mobile.html?channel=national-cre&archive=past&vendor=v1',{waitUntil:'networkidle0'});
    await visible('#vendor-title');assert.equal(await page.$eval('#vendor-title',n=>n.textContent),'가상 모바일 업체 <안전>');assert.match(await page.$eval('#summary',n=>n.textContent),/45,000원/);
    assert.match(await page.$eval('#desktop-link',n=>n.href),/desktop=1/);assert.match(await page.$eval('#changes-link',n=>n.href),/archive=past/);
    authorized=false;await page.click('#refresh');await visible('#access-error');
    const text=await page.$eval('body',n=>n.textContent);assert.equal(text.includes('가상 낙찰자'),false);assert.equal(text.includes('000-000'),false);assert.equal(text.includes('테스트 담당자'),false);
    assert.match(await page.$eval('#login-link',n=>n.href),/next=/);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
    fs.writeFileSync(path.join(out,'evidence.json'),JSON.stringify({viewports:[390,320],errors,outside,readOnlyInitial:true,quoteReadOnly:true,staleShippingRejected:true,inputPreservedOnFailure:true,quoteInvalidatedOnInput:true,accountCopied:true,shipmentSave:saveCall.body,methodRetrySameRequest:true,otherVendorPaymentPreserved:true,archivePreserved:true,outOfOrderReadIgnored:true,expiredAuthCleared:true,actualSms:f.sms.length,callCount:calls.length},null,2));
});
