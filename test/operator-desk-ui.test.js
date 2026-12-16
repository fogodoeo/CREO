'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const puppeteer=require('puppeteer');
const {start}=require('../tools/operator-desk-preview.cjs');

async function openDesk(t){
    const app=await start();
    let browser;
    t.after(async()=>{await browser?.close();await app.close();});
    const exe='C:/Program Files/Google/Chrome/Application/chrome.exe';
    const executablePath=process.env.CHROME_PATH || (fs.existsSync(exe)?exe:undefined);
    browser=await puppeteer.launch({headless:true,executablePath,args:process.platform==='linux'?['--no-sandbox']:[]});
    const page=await browser.newPage();
    await page.setViewport({width:390,height:844,deviceScaleFactor:1});
    page.setDefaultTimeout(15000);
    return {app,page};
}

test('round desk in a phone browser: intake, winner, shipping, archived report, labels, Dodosi and auth expiry', {timeout:90000}, async t=>{
    const {app,page}=await openDesk(t);
    const errors=[],writes=[];
    let expire='',delay=null,started,ready;
    const delayed=new Promise(resolve=>{started=resolve;});
    const released=new Promise(resolve=>{ready=resolve;});
    let closingScript;
    page.on('pageerror',e=>errors.push(e.message));
    await page.setRequestInterception(true);
    page.on('request',async r=>{
        const url=r.url();
        if(url.startsWith('blob:')||url.startsWith('data:'))return r.continue();
        if(!url.startsWith(app.origin+'/'))return r.abort();
        if(r.method()!=='GET')writes.push(r.method()+' '+url);
        if(expire&&url.includes(expire))return r.respond({status:401,contentType:'application/json',body:'{"error":"auth"}'});
        if(closingScript&&url.includes('/closing-tools.js'))await closingScript;
        if(delay&&url.includes(delay)){
            delay=null;
            started();
            await released;
        }
        if(!r.isInterceptResolutionHandled())await r.continue().catch(()=>{});
    });
    const visible=selector=>page.waitForSelector(selector,{visible:true});
    const visit=async url=>{
        await page.goto(app.origin+url,{waitUntil:'domcontentloaded'});
        await visible('#desk-results details summary');
    };
    const text=selector=>page.$eval(selector,n=>n.innerText);
    const frame=async(url,selector)=>{
        await page.waitForFunction(part=>document.querySelector('#operator-frame')?.contentWindow?.location.href.includes(part),{},url);
        const f=await (await page.$('#operator-frame')).contentFrame();
        await f.waitForSelector(selector,{visible:true});
        return f;
    };
    const width=async host=>assert.equal(await host.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);

    await visit('/main?channel=rtb-20261215');
    assert.match(await text('#desk-metrics'),/6마리/);
    assert.match(await text('#desk-metrics'),/연락처 미등록 2곳/);
    assert.doesNotMatch(await page.$eval('#desk-round',n=>n.selectedOptions[0].textContent),/·\s*$/);
    await page.click('[data-tab=submitted]');
    assert.equal(await page.$$eval('#desk-results details',l=>l.length),2);
    await page.click('[data-tab=outstanding]');
    assert.equal(await page.$$eval('#desk-results details',l=>l.length),3);
    await page.click('[data-row="v:v8"] summary');
    assert.match(await page.$eval('[data-row="v:v8"] .desk-detail-link',n=>n.href), /vendor=v8&status=draft/);
    await page.click('#desk-agenda-open');
    await visible('#desk-agenda-dialog[open] .schedule-item');
    assert.equal(await page.$$eval('#desk-agenda-dialog [href*="clab-1217"]',l=>l.length),1);
    await page.click('#desk-agenda-close');
    const choose=async search=>{
        const value=await page.$eval('#desk-round',(n,match)=>[...n.options].find(o=>o.text.includes(match)).value,search);
        await page.select('#desk-round',value);
    };
    // An old in-flight read cannot overwrite a newly selected round.
    delay='channels/clab-1217/work-summary';
    await choose('씨랩');
    await delayed;
    await choose('부산');
    await visible('[data-tab=missing]');
    ready();
    await page.waitForFunction(()=>document.querySelector('#desk-metrics').innerText.includes('6,100,000원'));
    assert.equal(await app.f.repository.getActiveChannel(),'national-cre');
    assert.equal(await page.$eval('#desk-results .desk-person strong',n=>n.innerText),'온유게코');
    await page.click('#desk-results details summary');
    await page.click('[data-nudge=v2]');
    const note=await text('#desk-results details[open] .desk-nudge p');
    assert.match(note,/온유게코.*A02.*A14/);
    assert.doesNotMatch(note,/010|박겨울|원$|다른 업체/);
    await page.type('#desk-search','0202');
    await visible('#desk-results [data-row^="b:"] summary');
    assert.equal(await page.$$eval('#desk-results details',l=>l.length),1);
    await page.click('[data-tab=missing]');
    await page.click('#desk-results details summary');
    const marker=app.calls.length;
    await page.click('#desk-results details[open] .desk-detail-link');
    const buyer=await frame('operator-mobile.html','#buyer-dialog[open]');
    const info=await buyer.$eval('#buyer-dialog',n=>n.innerText);
    assert.match(info,/온유게코/);assert.match(info,/박겨울/);assert.match(info,/510,000원/);
    assert.match(info,/수령지 입력 후 확정/);
    assert.doesNotMatch(page.url(),/0202|0100000/);
    assert.ok(app.calls.slice(marker).some(call=>call.includes('buyer-checkout-preview?itemId=a02&deskVendor=v2')));
    assert.ok(!app.calls.slice(marker).some(call=>call.includes('/workspace')||call.includes('/operator-vendors')));
    await width(buyer);
    await buyer.click('#edit-shipping');
    await buyer.waitForSelector('#shipping-dialog[open]',{visible:true});
    await buyer.click('[data-close="shipping-dialog"]');
    // A price changed by another operator must invalidate this buyer's earlier preview.
    const before=await app.f.repository.getRecord('national-cre','item','a02');
    await app.f.repository.upsertRecord('national-cre','item',{...before,soldPrice:before.soldPrice+10000});
    await buyer.click('#edit-method');
    await buyer.waitForFunction(()=>document.querySelector('#buyer-error').textContent.includes('변경'));
    assert.equal(await buyer.$('#method-dialog[open]'),null);
    await app.f.repository.upsertRecord('national-cre','item',before);
    await buyer.click('[data-close="buyer-dialog"]');
    await visible('#desk-results details summary');
    assert.equal(await page.$eval('#desk-search',n=>n.value),'0202');
    assert.equal(await page.$eval('#desk-tabs [aria-pressed=true]',n=>n.dataset.tab),'missing');
    await page.click('#desk-inbox summary');
    await page.click('#desk-inbox a[href*="archive=past"]');
    const report=await frame('organizer-shipping.html','#receipt-dialog[open]');
    assert.match(await report.$eval('#receipt-title',n=>n.innerText),/온유게코/);
    assert.equal(await report.$eval('#receipt-amount',n=>n.value.replace(/\D/g,'')),'17500');
    assert.match(report.url(),/archive=past/);
    await report.click('#close-receipt');
    // A similarly named business must not appear in the exact vendor selection.
    const sibling=await app.f.repository.getRecord('national-cre','vendor','v3');
    await app.f.repository.upsertRecord('national-cre','vendor',{...sibling,name:'온유게코 별관'});
    await visit('/main?channel=national-cre');
    // The reminder panel can finish rendering after the requested vendor.
    await page.setCacheEnabled(false);
    let showClosingTools;
    closingScript=new Promise(resolve=>{showClosingTools=resolve;});
    await page.click('[data-row="v:v2"] summary');
    await page.click('[data-row="v:v2"] .desk-detail-link');
    const account=await frame('organizer-shipping.html','#vendors [data-vendor="v2"]');
    assert.equal(await account.$$eval('#vendors [data-vendor]',l=>l.length),1);
    assert.equal(await account.$('#closing-panel'),null);
    showClosingTools();
    await account.waitForFunction(()=>document.readyState==='complete'&&document.querySelector('#closing-tools')?.offsetHeight>0);
    await account.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
    assert.ok(await account.$eval('#vendors [data-vendor="v2"]',row=>{
        const rect=row.getBoundingClientRect();
        return rect.top>=0&&rect.bottom<=innerHeight;
    }));
    assert.equal(await account.$('#receipt-dialog[open]'),null);
    await account.click('#vendor-reset');
    assert.ok(await account.$('#vendors [data-vendor="v3"]'));
    await visit('/main?channel=national-cre');
    await page.click('#desk-actions a[href*="view=print"]');
    const labels=await frame('print.html','#tab-labels.active');
    assert.match(await labels.$eval('#result-count',n=>n.innerText||n.textContent),/낙찰 20건.*610만/);
    assert.equal(await labels.evaluate(()=>window._shippingLabelItems.length),15);
    assert.equal(await labels.evaluate(()=>window._shippingLabelItems.some(r=>r._platformItemId==='a21')),false);
    await width(labels);
    await page.setViewport({width:320,height:750});
    await visit('/main?channel=national-cre');
    await page.click('#desk-actions [data-more-tasks]');
    await page.click('#desk-actions a[href*="view=dodosi"]');
    await visible('#native-work #rows tr[data-row]');
    assert.match(page.url(),/dodosi-dispatch\.html/);
    assert.equal(await page.evaluate(()=>window.top===window),true);
    await width(page);
    assert.ok(await page.$eval('.dispatch-table-wrap',n=>n.scrollWidth<=n.clientWidth+1));
    await visit('/main?channel=national-cre');
    await visible('#desk-inbox summary');
    await page.type('#desk-search','010');
    expire='/api/platform/operator-reports';
    await page.click('#desk-refresh');
    await visible('#login-gate');
    assert.equal(await page.$eval('#desk-search',n=>n.value),'');
    assert.doesNotMatch(await page.$eval('#dashboard',n=>n.textContent),/온유게코|윤가람|010-0000-/);
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
});

test('P2 photo switch persists after reload and remains scoped to each show, including RTB role selection', {timeout:90000}, async t=>{
    const {app,page}=await openDesk(t);
    const writes=[],errors=[];
    const api='/api/platform',photos='[data-display="page2ParentsOn"]',role='[data-display="page2ParentRole"]';
    page.on('pageerror',e=>errors.push(e.message));
    await page.setRequestInterception(true);
    page.on('request',async r=>{
        const url=new URL(r.url());
        if(['data:','blob:'].includes(url.protocol))return r.continue();
        if(url.origin!==app.origin)return r.abort();
        if(r.method()==='GET')return r.continue();
        // The preview is read only. Exercise a real PUT against this test's temporary DB only.
        if(r.method()!=='PUT'||!/^\/api\/platform\/channels\/(national-cre|rtb-20261215)\/broadcast-state$/.test(url.pathname)){
            errors.push(r.method()+' '+url.pathname);return r.abort();
        }
        try{
            const payload=JSON.parse(r.postData());
            writes.push([url.pathname.split('/')[4],payload]);
            const result=await app.f.request('PUT',url.pathname.slice(api.length),payload);
            return await r.respond({status:result.status,contentType:'application/json',body:result.body});
        }catch(err){errors.push(err.message);return r.abort().catch(()=>{});}
    });
    async function editor(channel){
        if(channel)await page.goto(app.origin+'/main?channel='+channel+'&view=broadcast&panel=p2',{waitUntil:'domcontentloaded'});
        else await page.reload({waitUntil:'domcontentloaded'});
        const frame=await page.waitForFrame(f=>f.url().includes('/platform-layout-editor.html'));
        await frame.waitForSelector(photos,{visible:true});
        return frame;
    }
    async function save(id,perform){
        await editorFrame.evaluate(()=>{
            window.quickSaved=false;
            window.addEventListener('message',e=>{
                if(e.data?.type==='creo-broadcast-settings-saved')window.quickSaved=true;
            });
        });
        const [result]=await Promise.all([page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/'+id+'/broadcast-state')),perform()]);
        assert.equal(result.status(),200);
        await editorFrame.waitForFunction(()=>window.quickSaved);
        return app.f.repository.getRecord(id,'broadcast','state');
    }
    const nc='national-cre',rtb='rtb-20261215';
    let editorFrame=await editor(nc);
    assert.equal(await editorFrame.$eval(photos,n=>n.checked),true);
    assert.ok(await editorFrame.$eval(role,n=>n.hidden&&n.disabled));
    assert.equal((await save(nc,()=>editorFrame.click(photos))).page2ParentsOn,false);
    editorFrame=await editor();
    assert.equal(await editorFrame.$eval(photos,n=>n.checked),false);
    editorFrame=await editor(rtb);
    assert.equal(await editorFrame.$eval(photos,n=>n.checked),true);
    assert.equal((await save(rtb,()=>editorFrame.select(role,'sire'))).page2ParentRole,'sire');
    editorFrame=await editor();
    assert.equal(await editorFrame.$eval(role,n=>n.value),'sire');
    assert.equal((await app.f.repository.getRecord(nc,'broadcast','state')).page2ParentsOn,false);
    assert.equal(await app.f.repository.getActiveChannel(),nc);
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[[nc,{page2ParentsOn:false}],[rtb,{page2ParentRole:'sire',page2ParentsOn:true}]]);
});

test('RTB gift review only loads on demand, filters on mobile, closes and clears on auth expiry', {timeout:45000},async t=>{
    const {app,page}=await openDesk(t);
    let expired=false;
    const requests=[];
    await page.setRequestInterception(true);
    page.on('request',r=>{
        if(!r.url().startsWith(app.origin+'/'))return r.abort();
        if(!r.url().endsWith('/giftbiz-review'))return r.continue();
        requests.push(r.method());
        const data={campaign:'rtb-20261215',totalPeople:1,cash:914000,checkedAt:'2026-12-16T12:00:00Z',
            groups:[{title:'낙찰',price:10000,count:1,sent:0,stock:1,active:true,rows:[{name:'시·자',code:'A01',tail:'0001'}]}],
            held:[{code:'A16',title:'장수크레',reason:'낙찰 혜택 별도 보류',price:10000}]};
        return r.respond({status:expired?401:200,contentType:'application/json',body:JSON.stringify(expired?{}:data)});
    });
    await page.goto(app.origin+'/main?channel=rtb-20261215',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('[data-rtb-gifts]',{visible:true});
    assert.deepEqual(requests,[]);
    await page.click('[data-rtb-gifts]');
    await page.waitForSelector('#rtb-gift-review .gift-list summary',{visible:true});
    await page.click('.gift-list summary');
    await page.type('.gift-list input','A01');
    assert.equal(await page.$$eval('.gift-roster li',rows=>rows.length),1);
    await page.type('.gift-list input','2');
    assert.equal(await page.$$eval('.gift-roster li',rows=>rows.length),0);
    assert.ok(await page.$eval('.gift-body',n=>n.scrollWidth<=n.clientWidth+1));
    expired=true;
    await page.click('.gift-foot button');
    await page.waitForFunction(()=>document.querySelector('.gift-body').textContent.includes('로그인'));
    assert.equal(await page.$('.gift-roster'),null);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#rtb-gift-review',{hidden:true});
    await page.goto(app.origin+'/main?channel=clab-1217',{waitUntil:'domcontentloaded'});
    await page.waitForSelector('#desk-actions a');
    assert.equal(await page.$('[data-rtb-gifts]'),null);
    assert.deepEqual(requests,['GET','GET']);
});
