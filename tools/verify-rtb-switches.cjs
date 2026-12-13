'use strict';
// Local SQLite fixture, actual editor iframe, CSS and pointer capture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const puppeteer = require('puppeteer');
const { create } = require('./preview-throne-editor.cjs');
const id = 'clab-preview', theme = 'material-rtb-signal';

async function main() {
    const app = await create(), repo = app.fixture.repository;
    let browser;
    try {
        const catalog = await repo.getCatalog(), channel = catalog.channels.find(c=>c.id===id);
        await repo.saveCatalog([{ ...channel, name:'RTB 검수', broadcastTheme:theme }], catalog.version);
        const item = await repo.getRecord(id,'item','sample-live');
        await repo.upsertRecord(id,'item',{ ...item, note:'먹이 반응 좋음. 2025.4.12 부화.',
            bidLog:[{name:'가상 최상위 입찰자',amount:213},{name:'구름',amount:212}] });
        await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
        const origin='http://127.0.0.1:'+app.server.address().port;
        const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
        browser=await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_PATH||(fs.existsSync(chrome)?chrome:undefined)});
        const context=await browser.createBrowserContext();
        const page=await context.newPage(), errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('dialog',d=>d.accept());
        await page.setViewport({width:1500,height:1000});
        await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
        const air=await browser.newPage();
        air.on('pageerror',e=>errors.push(e.message));
        await air.setViewport({width:1280,height:720});
        for(const view of [page,air]){
        await view.setRequestInterception(true);
        view.on('request',r=>{
            const url=new URL(r.url());
            if(url.pathname.endsWith('/pretendardvariable-dynamic-subset.min.css'))return r.respond({contentType:'text/css',body:"@font-face{font-family:'Pretendard Variable';font-weight:100 900;src:url('"+origin+"/roulette/PretendardVariable.be37ba89.woff2') format('woff2')}"});
            return url.origin===origin||url.protocol==='data:'?r.continue():r.abort();
        });
        }
        const ready=async()=>{
            await page.waitForFunction(()=>document.querySelector('#save-status').textContent==='저장된 배치'&&document.querySelector('#slot option[value="p2-bidders"]'),{timeout:10000});
            await page.evaluate(async()=>{await document.querySelector('#frame').contentDocument.fonts.ready;});
        };
        const state=()=>repo.getRecord(id,'broadcast','state');
        const path=require('node:path'),out=path.resolve(__dirname,'../outputs/rtb-switches');
        fs.mkdirSync(out,{recursive:true});
        await repo.upsertRecord(id,'broadcast',{...await state(),page2TickerOn:true,page2Ticker:'방송 안내'});
        await page.goto(origin+'/platform-layout-editor.html?channel='+id+'&page=2',{waitUntil:'domcontentloaded'});
        await page.bringToFront();
        await ready().catch(async e=>{console.error(errors,await page.$eval('#save-status',el=>el.textContent),page.frames().map(f=>f.url()));throw e;});
        const controls=await (await page.$('#settings-frame')).contentFrame();
        const preview=await (await page.$('#frame')).contentFrame();
        await page.waitForSelector('#rtb-quick',{visible:true,timeout:6000});
        assert.equal(await controls.$eval('#rtb-live-controls',el=>el.hidden),true);
        await page.screenshot({path:path.join(out,'controls.png')});
        const url=origin+'/auction-live.html?channel='+id+'&page=2';
        await air.bringToFront();
        await air.goto(url,{waitUntil:'domcontentloaded'});
        const entries=[['page2BidTermsOn','.rtb-terms','data-rtb-terms-off',-1],['page2BuyerAmountOn','.rtb-buyers','data-rtb-rank-off',1]];
        for(const view of [preview,air]){
            await view.waitForSelector('.rtb-terms',{visible:true,timeout:6000});
            await view.waitForSelector('.rtb-buyers',{visible:true,timeout:6000});
            await view.waitForSelector('.mob-ticker',{visible:true,timeout:6000});
            await view.evaluate(()=>{
                window.originalTicker=document.querySelector('.mob-ticker');
                window.trips=[];
                document.addEventListener('transitionrun',e=>{
                    if(e.propertyName!=='translate'||!e.target.matches('.rtb-terms,.rtb-buyers'))return;
                    const a=e.target.getAnimations().find(a=>a.transitionProperty==='translate');
                    if(a)window.trips.push([e.target.matches('.rtb-terms')?'terms':'rank',...a.effect.getKeyframes().map(k=>k.translate)]);
                });
            });
        }
        await new Promise(resolve=>setTimeout(resolve,950));
        await air.screenshot({path:path.join(out,'on.png')});
        const check=async(view,i,on)=>{
            const [,selector,attr]=entries[i];
            await view.waitForFunction((sel,key,visible)=>{
                const el=document.querySelector(sel);
                return el&&el.closest('.mob-scene').hasAttribute(key)===!visible&&
                    getComputedStyle(el).visibility===(visible?'visible':'hidden')&&Number(getComputedStyle(el).opacity)===(visible?1:0);
            },{timeout:5500},selector,attr,on).catch(async e=>{
                console.error('missing toggle',view.url(),selector,on,await state(),await view.evaluate(sel=>{
                    const el=document.querySelector(sel);
                    return [window.trips,el?.outerHTML.slice(0,220),el?.closest('.mob-scene')?.outerHTML.slice(0,150),el&&getComputedStyle(el).opacity,el&&getComputedStyle(el).visibility];
                },selector),errors);throw e;
            });
        };
        const flip=async(i,on)=>{
            const [key]=entries[i];
            await page.click('[data-display="'+key+'"]');
            await Promise.all([check(preview,i,on),check(air,i,on)]);
            assert.equal((await state())[key],on);
            assert.equal(await page.$eval('[data-display="'+key+'"]',el=>el.checked),on);
            for(const view of [air,preview])assert.equal(await view.evaluate(()=>window.originalTicker===document.querySelector('.mob-ticker')),true);
        };
        await flip(0,false);await check(air,1,true);
        await flip(1,false);
        await air.screenshot({path:path.join(out,'off.png')});
        const before=await air.$eval('.rtb-buyers',el=>el.textContent);
        await repo.upsertRecord(id,'item',{...await repo.getRecord(id,'item','sample-live'),bidLog:[{name:'가상 새 입찰자',amount:670}]});
        // Direct fixture writes bypass the API's in-memory pulse counter.
        const pulse=await fetch(origin+'/api/platform/channels/'+id+'/broadcast-state',{
            method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({page2TickerOn:true})
        });
        assert.equal(pulse.status,200);
        await air.waitForFunction(old=>document.querySelector('.rtb-buyers')?.textContent!==old,{timeout:7000},before);
        await check(air,1,false);await check(air,0,false);
        await flip(1,true);await check(air,0,false);
        assert.match(await air.$eval('.rtb-buyers',el=>el.innerText),/670/);
        await flip(0,true);
        for(const view of [air,preview]){
            const trips=await view.evaluate(()=>window.trips);
            console.log(view===air?'live':'preview',trips);
            for(const [key,sign] of [['terms',-1],['rank',1]]){
                const pair=trips.filter(t=>t[0]===key);
                assert.equal(pair.length,2,key+' should animate once each way');
                const y=val=>parseFloat(val.split(' ').pop());
                assert.ok(y(pair[0].at(-1))*sign>0&&y(pair[1][1])*sign>0,key+' direction');
            }
        }
        const shortcut=async number=>{
            await page.keyboard.down('Alt');await page.keyboard.press('Digit'+number);await page.keyboard.up('Alt');
        };
        const photo=async role=>{
            for(const view of [preview,air])await view.waitForFunction(label=>{
                const el=document.querySelector('.mob-parent figcaption span');
                return label?el?.textContent===label:!el;
            },{timeout:5200},role);
        };
        for(const i of [0,1]){
            await shortcut(i+1);await check(air,i,false);
            assert.equal((await state())[entries[i][0]],false);
            await shortcut(i+1);await check(air,i,true);
            assert.equal((await state())[entries[i][0]],true);
        }
        await shortcut(3);await photo('');assert.equal((await state()).page2ParentsOn,false);
        await shortcut(4);await photo('부');assert.equal((await state()).page2ParentRole,'sire');
        await shortcut(5);await photo('');assert.equal((await state()).page2ParentRole,'dam');
        await shortcut(4);await photo('부');
        await shortcut(6);await photo('');assert.equal((await state()).page2ParentRole,'sibling');
        await shortcut(0);await photo('부');assert.equal((await state()).page2ParentRole,'all');
        await page.select('[data-display="rtbFinish"]','mono');
        for(const view of [preview,air])await view.waitForSelector('body[data-rtb-finish="mono"]',{timeout:5200});
        await air.screenshot({path:path.join(out,'mono.png')});
        await page.setViewport({width:390,height:844});
        await page.screenshot({path:path.join(out,'mobile.png')});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        await page.reload({waitUntil:'domcontentloaded'});await ready();
        await page.waitForFunction(()=>document.querySelector('[data-display="rtbFinish"]').value==='mono',{timeout:4500});
        assert.deepEqual(errors,[]);
        console.log('RTB editor and live toggles OK');
    } finally {await browser?.close();await app.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
