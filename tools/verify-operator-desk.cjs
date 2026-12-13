'use strict';
const {start}=require('./operator-desk-preview.cjs');
const fs=require('node:fs'),path=require('node:path'),puppeteer=require('puppeteer');
const assert=require('node:assert/strict');
const review=path.resolve(__dirname,'../outputs/operator-desk');
const executablePath=process.env.CHROME_PATH||(fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined);

async function run(){
    fs.mkdirSync(review,{recursive:true});
    const app=await start({withLive:true});
    const browser=await puppeteer.launch({headless:true,executablePath,args:process.platform==='linux'?['--no-sandbox']:[]});
    try{
        const page=await browser.newPage();
        const errors=[];
        page.on('pageerror',e=>{console.log('Browser problem',e.message);errors.push(e.message);});
        page.on('response',r=>{if(r.status()>=400&&r.url().includes('/api/'))errors.push('HTTP '+r.status()+' '+r.url().slice(0,170));});
        await page.setRequestInterception(true);
        page.on('request',r=>{if(r.url().startsWith(app.origin)||r.url().startsWith('data:')||r.url().startsWith('blob:'))r.continue();else r.abort();});
        page.setDefaultTimeout(6000);
        const visit=async channel=>{
            await page.goto(app.origin+'/main?channel='+channel,{waitUntil:'domcontentloaded'});
            await page.waitForSelector('#desk-results .desk-row,#desk-results[aria-busy=false] .desk-empty',{visible:true});
            await page.evaluate(()=>document.fonts.ready);
        };
        const shot=async (name,width)=>{
            const metrics=await page.evaluate(()=>({w:document.body.offsetWidth,h:document.body.offsetHeight,
                overflow:[...document.querySelectorAll('html,body,#work-panel,#round-desk,#selection-panel,#desk-results,#desk-tabs,.operator-toolbar,.desk-row summary,.desk-contact')].filter(x=>x.clientWidth>0&&x.scrollWidth>x.clientWidth+1).map(x=>x.id||x.className),
                text:document.querySelector('#desk-metrics')?.innerText.slice(0,110)}));
            console.log(name,width,JSON.stringify(metrics));
            await page.screenshot({path:path.join(review,name+'-'+width+'.png')});
            assert.deepEqual(metrics.overflow,[],name+' '+width+'px '+metrics.overflow.join(', '));
        };
        try{
            for(const width of [390,320,768,1440]){
                await page.setViewport({width,height:width===320?750:width===390?844:width===768?970:960,deviceScaleFactor:1});
                await visit('rtb-20261215');await shot('prepare',width);
                await visit('national-cre');await shot('home',width);
                await page.click('button[data-tab=missing]');
                await page.click('#desk-results details:first-of-type summary');await shot('missing',width);
                if(width===390||width===1440){
                    await page.click('#desk-inbox summary');await shot('reports',width);
                    await visit('studio-live');await shot('live',width);
                }
            }
        }catch(error){
            console.log(await page.evaluate(()=>document.body.innerText.slice(0,470)),app.calls.slice(-6));
            await page.screenshot({path:path.join(review,'failure.png')});throw error;
        }
        assert.deepEqual(errors,[]);
        assert.deepEqual(app.calls.filter(call=>!call.startsWith('GET ')),[]);
    }finally{await browser.close();await app.close();}
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
