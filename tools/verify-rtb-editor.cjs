'use strict';
// Local SQLite fixture, actual editor iframe, CSS and pointer capture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const puppeteer = require('puppeteer');
const { create } = require('./preview-throne-editor.cjs');
const id = 'clab-preview', theme = 'material-rtb-signal';
const slots = ['p2-info', 'p2-bidders'];
const near = (a,b,label) => assert.ok(Math.abs(a-b)<3, label+' '+a+' vs '+b);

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
        const page=await browser.newPage(), errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('dialog',d=>d.accept());
        await page.setViewport({width:1500,height:1000});
        await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
        await page.setRequestInterception(true);
        page.on('request',r=>{
            const url=new URL(r.url());
            if(url.pathname.endsWith('/pretendardvariable-dynamic-subset.min.css'))return r.respond({contentType:'text/css',body:"@font-face{font-family:'Pretendard Variable';font-weight:100 900;src:url('"+origin+"/roulette/PretendardVariable.be37ba89.woff2') format('woff2')}"});
            return url.origin===origin||url.protocol==='data:'?r.continue():r.abort();
        });
        const ready=async()=>{
            await page.waitForFunction(()=>document.querySelector('#save-status').textContent==='저장된 배치'&&document.querySelector('#slot option[value="p2-bidders"]'),{timeout:10000});
            await page.evaluate(async()=>{await document.querySelector('#frame').contentDocument.fonts.ready;});
        };
        const state=()=>repo.getRecord(id,'broadcast','state');
        const read=async slot=>{
            await page.select('#slot',slot);
            return page.evaluate(async key=>{
                await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
                const f=document.querySelector('#frame'),v=f.contentDocument,outer=f.getBoundingClientRect(),scale=outer.width/v.documentElement.clientWidth;
                const node=v.querySelector('[data-layout-slot="'+key+'"]'),r=node.getBoundingClientRect();
                return {x:r.x,y:r.y,right:r.right,w:r.width,h:r.height,
                    px:outer.x+(r.x+r.width/2)*scale,py:outer.y+(r.y+Math.min(r.height/2,50))*scale,scale,
                    auto:document.querySelector('#auto-width').checked,mode:node.dataset.textAutoWidth,flow:node.dataset.contentFlow,
                    variant:v.body.dataset.broadcastVariant};
            },slot);
        };
        const check=async (key,expected,label)=>{
            const actual=await read(key);
            if(process.env.P2_DEBUG)console.log(label,key,actual);
            assert.equal(actual.variant,theme);
            assert.equal(actual.auto,true,label+' '+key+' checkbox');assert.equal(actual.mode,'1',label+' '+key+' auto');
            if(key==='p2-info')assert.equal(actual.flow,'auto');
            for(const name of ['x','y','w','h','right'])near(actual[name],expected[name],label+' '+key+' '+name);
        };
        const saveReload=async()=>{
            await page.click('#save');await ready();
            await page.reload({waitUntil:'domcontentloaded'});await ready();
        };
        await page.goto(origin+'/platform-layout-editor.html?channel='+id+'&page=2',{waitUntil:'domcontentloaded'});
        await ready();
        const ranks='p2-buyer-amount';
        const guide='p2-bid-terms',startBids=await read('p2-bidders'),startGuide=await read(guide);
        assert.equal(await page.$eval('#slot',el=>el.selectedOptions[0].textContent),'시작가 · 입찰단위');
        await page.mouse.move(startGuide.px,startGuide.py);await page.mouse.down();
        await page.mouse.move(startGuide.px-120*startGuide.scale,startGuide.py+95*startGuide.scale,{steps:6});await page.mouse.up();
        await saveReload();
        const movedGuide=await read(guide);
        near(movedGuide.x,startGuide.x-120,'terms x');near(movedGuide.y,startGuide.y+95,'terms y');
        const kept=await read('p2-bidders');
        near(kept.x,startBids.x,'bidders independent x');near(kept.y,startBids.y,'bidders independent y');
        await read(guide);await page.click('#reset');await saveReload();
        near((await read(guide)).y,startGuide.y,'terms reset');
        assert.equal(await page.$eval('#example-option',el=>el.hidden),false);
        const initialRank=await read(ranks);
        assert.equal(await page.$eval('#slot',el=>el.selectedOptions[0].textContent),'낙찰자별 누적 낙찰액');
        assert.equal(await page.$eval('#frame',el=>el.contentDocument.querySelectorAll('.rtb-buyers li').length),3);
        await page.mouse.move(initialRank.px,initialRank.py);await page.mouse.down();
        await page.mouse.move(initialRank.px+70*initialRank.scale,initialRank.py-40*initialRank.scale,{steps:5});await page.mouse.up();
        await page.click('#visible');
        await saveReload();
        assert.equal((await read(ranks)).w,0,'hidden after reload');
        await page.click('#visible');
        const position=await read(ranks);
        assert.equal(await page.$eval('#opacity-label',el=>el.textContent),'배경 투명도');
        near(position.x,initialRank.x+70,'leaderboard x');near(position.y,initialRank.y-40,'leaderboard y');
        assert.equal((await state()).themeLayoutPlacements[theme][ranks].visible,false);
        await page.click('#reset');await saveReload();
        near((await read(ranks)).x,initialRank.x,'leaderboard reset');
        assert.equal((await state()).themeLayoutPlacements[theme][ranks],undefined);
        const initial={},moved={};
        for(const key of slots){
            const r=initial[key]=await read(key);
            const dx=key==='p2-info'?-100:110,dy=60;
            await page.mouse.move(r.px,r.py);await page.mouse.down();
            await page.mouse.move(r.px+dx*r.scale,r.py+dy*r.scale,{steps:6});await page.mouse.up();
            moved[key]={...r,x:r.x+dx,right:r.right+dx,y:r.y+dy};
            await check(key,moved[key],'drag');
        }
        await saveReload();
        const stored=await state();
        for(const key of slots){
            await check(key,moved[key],'reload');
            assert.equal(stored.themeLayoutPlacements[theme][key].autoWidth,true);
        }
        for(const key of slots){
            await page.select('#slot',key);await page.click('#reset');
            await check(key,initial[key],'reset');
        }
        await saveReload();
        const final=await state();
        for(const key of slots){
            await check(key,initial[key],'reset reload');
            assert.equal(final.themeLayoutPlacements[theme][key],undefined);
        }
        await page.select('#slot','p2-info');
        const manual=await page.evaluate(async()=>{
            for(const [name,value] of [['width',33],['height',30]]){
                const input=document.getElementById(name);input.value=value;input.dispatchEvent(new Event('input'));
            }
            await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
            const node=document.querySelector('#frame').contentDocument.querySelector('[data-layout-slot="p2-info"]');
            return [node.dataset.contentFlow, node.style.getPropertyValue('--mat-info-fit'), node.dataset.contentGrow==='1'];
        });
        assert.deepEqual(manual,['manual','1',false],'the editor grip must not shrink the text');
        assert.equal(final.activeItemId,'sample-live');assert.equal(final.mode,'live');assert.deepEqual(errors,[]);
        console.log(JSON.stringify({theme,slots,move:true,autoWidth:true,saveReload:true,reset:true,manual,errors}));
    } finally {await browser?.close();await app.close();}
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
