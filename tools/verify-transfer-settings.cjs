'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const puppeteer=require('puppeteer');
const {registeredFixture,ok}=require('./transfer-cycle-fixture.cjs');
const root=path.resolve(__dirname,'../public'),dir=path.resolve(__dirname,'../outputs/transfer-document-review/settings');
const chrome=process.env.CREO_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function main() {
    await fs.mkdir(dir,{recursive:true});
    let f,browser,currentPage;
    const errors=[],results=[];
    const server=http.createServer(async(req,res)=>{
        try {
            const url=new URL(req.url,f.origin);
            if(url.pathname.startsWith('/api/')) {
                if(await f.api.handle(req,res,url))return;
                res.writeHead(404);res.end();return;
            }
            const file=url.pathname.startsWith('/w/')?await f.api.vendorEntryPage({code:url.pathname.slice(3),
                section:url.searchParams.get('section')||'',event:url.searchParams.get('event')||''}):url.pathname;
            const local=path.resolve(root,'.'+file);
            const kind={'.js':'application/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'}[path.extname(local)];
            if(!kind||!local.startsWith(root+path.sep)){res.writeHead(404);res.end();return;}
            const bytes=await fs.readFile(local);
            res.writeHead(200,{'Content-Type':kind+'; charset=utf-8','Cache-Control':'no-store'});
            res.end(bytes);
        } catch(e) { if(e.code!=='ENOENT')errors.push(e.message);res.writeHead(404);res.end(); }
    });
    try{
        await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
        const origin='http://127.0.0.1:'+server.address().port;
        f=await registeredFixture({origin,auctionId:'clab-1217'});
        browser=await puppeteer.launch({headless:true,executablePath:chrome});
        async function pageFor(width,actor) {
            const ctx=await browser.createBrowserContext();
            const page=await ctx.newPage();
            currentPage=page;
            await page.setViewport({width,height:width<=320?620:850,isMobile:width<768,hasTouch:width<768});
            await page.setRequestInterception(true);
            page.on('request',r=>{
                const u=new URL(r.url());
                if(/^https?:/.test(u.protocol)&&u.origin!==origin)return r.abort();
                return r.continue();
            });
            page.on('pageerror',e=>errors.push(new URL(page.url()).pathname+' after '+results.at(-1)+': '+e.message));
            page.setDefaultTimeout(6000);
            if(actor)await ctx.setCookie(...Object.entries(actor.jar).map(([name,value])=>({name,value,url:origin})));
            return page;
        }
        const select=async(page,s)=>page.waitForSelector(s,{visible:true});
        async function click(page,s){await select(page,s);await page.click(s);}
        async function shot(page,label,fullPage=false){
            await page.evaluate(()=>document.fonts.ready);
            const size=await page.evaluate(()=>{
                const dialog=document.querySelector('dialog[open]');
                return {width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,
                    dialog:dialog?dialog.scrollWidth-dialog.clientWidth:0,
                    clipped:dialog?[...dialog.querySelectorAll('button,label,input,textarea')].filter(el=>el.offsetWidth&&
                        (el.getBoundingClientRect().left<0||el.getBoundingClientRect().right>innerWidth+1)).length:0};
            });
            await page.screenshot({path:path.join(dir,label+'.png'),fullPage});
            assert.ok(size.overflow<=1&&size.dialog<=1&&size.clipped===0,label+': '+JSON.stringify(size));
            results.push(label);
        }
        const start=origin+'/vendor-access.html?section=profile&company='+f.companyId;
        const compact=await pageFor(320,f.owner);
        await compact.goto(start);
        await select(compact,'#setup-bank-form');
        await select(compact,'dialog[open] input[value="held"]');
        assert.equal(await compact.$eval('.vendor-transfer-profile [data-details]',el=>el.hidden),true);
        await shot(compact,'initial-320');
        await click(compact,'input[name="permitStatus"][value="none"]');
        assert.equal(await compact.$eval('#vtp-permitNumber',el=>el.disabled),true);
        await compact.type('#vtp-phone','12');
        await click(compact,'[data-save]');
        assert.ok(await compact.$eval('#vtp-phone',e=>!e.validity.valid));
        await compact.keyboard.press('Escape');
        await compact.waitForFunction(()=>!document.querySelector('.vendor-transfer-profile')&&document.activeElement.id==='edit-transfer-profile');
        await compact.close();
        await f.settings();
        const seller=await f.launch();
        const clab=await pageFor(390);
        const clabLink=origin+'/vendor-entries.html?'+new URLSearchParams({section:'profile',event:f.event,code:seller.code});
        await clab.goto(clabLink);
        await click(clab,'input[name="permitStatus"][value="none"]');
        assert.doesNotMatch(await clab.$eval('.vendor-transfer-profile',e=>e.textContent),/씨랩 공유 링크/);
        assert.match(await clab.$eval('#vtp-recipient',e=>e.textContent),/이번 씨랩 방송의 낙찰자/);
        assert.doesNotMatch(await clab.evaluate(()=>document.body.innerText),/양도로 10|01000000008/);
        await select(clab,'#vtp-address');
        await clab.type('#vtp-address','가상시 씨랩로 12');
        await click(clab,'[data-save]');
        await select(clab,'button[data-permit-status="none"]');
        await clab.waitForSelector('.vendor-transfer-profile',{hidden:true});
        await clab.reload();
        await click(clab,'[data-transfer-preferences]');
        await select(clab,'#vtp-address');
        assert.equal(await clab.$eval('#vtp-address',el=>el.value),'가상시 씨랩로 12');
        assert.equal((await f.ownerPost('transfer-profile')).profile.address,'가상시 양도로 10');
        await shot(clab,'clab-link-390');
        await clab.close();
        // A first-time vendor can fill the separate transfer form from the
        // existing short URL, with neither a phone nor a settlement account.
        const vendorId='clab-first-visit';
        await f.repository.upsertRecord(f.event,'vendor',{id:vendorId,name:'가상 신규업체',active:true,phone:''});
        const {code}=await f.admin('POST','/channels/'+f.event+'/vendor-checkout-link',{vendorId});
        const fresh=await pageFor(320);
        const shortLink=origin+'/w/'+code;
        await fresh.goto(shortLink);
        await click(fresh,'input[name="permitStatus"][value="none"]');
        await select(fresh,'#vtp-phone');
        assert.equal(await fresh.$eval('[data-restore="phone"]',input=>input.hidden),true);
        await fresh.type('#vtp-phone','01000000009');
        assert.equal(await fresh.$eval('.vendor-transfer-profile',e=>!!e.querySelector('#vtp-auto')),false);
        await fresh.type('#vtp-address','가상시 신규로 101');
        await click(fresh,'[data-save]');
        await fresh.waitForSelector('.vendor-transfer-profile',{hidden:true});
        await select(fresh,'#profile-dialog[open]');
        await shot(fresh,'clab-empty-saved-320');
        await select(fresh,'#profile-dialog[open]');
        assert.equal(await fresh.$eval('#profile-phone',el=>el.value),'');
        await click(fresh,'#profile-close');
        await fresh.goto(shortLink+'?section=profile&event='+f.event);
        await select(fresh,'[data-transfer-preferences]');
        assert.equal(await fresh.$eval('[data-transfer-preferences]',el=>{
            const b=el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));
        }),true,'the sticky profile save action must not intercept the first tap on a short screen');
        await shot(fresh,'clab-short-profile-320');
        await click(fresh,'[data-transfer-preferences]');
        await select(fresh,'#vtp-phone');
        assert.equal(await fresh.$eval('#vtp-phone',el=>el.value),'010-0000-0009');
        assert.equal(await fresh.$eval('.vendor-transfer-profile [data-save]',el=>
            el.getBoundingClientRect().bottom<=el.closest('dialog').getBoundingClientRect().bottom),true);
        await shot(fresh,'clab-empty-reopened-320');
        await fresh.close();
        const sale=await f.sell(seller);
        await require('./transfer-register-check.cjs')({f,sale,origin,pageFor,click,select,shot,dir});
        const page=await pageFor(390,f.owner);
        await page.goto(start);
        await select(page,'#edit-inquiry');
        await select(page,'input[name="permitStatus"][value="held"]');
        await shot(page,'question-390');
        await click(page,'input[name="permitStatus"][value="held"]');
        await select(page,'#vtp-phone');
        assert.equal(await page.$eval('#vtp-phone',el=>el.value),'010-0000-0008');
        await page.type('#vtp-permitNumber','2026-001');
        await shot(page,'filing-390');
        await click(page,'[data-restore="phone"]');
        await click(page,'[data-save]');
        await page.waitForSelector('.vendor-transfer-profile',{hidden:true});
        await select(page,'button[data-permit-status="held"]');
        await shot(page,'profile-390',true);
        const saved=await f.ownerPost('transfer-profile');
        assert.equal(saved.profile.phone,'01000000004');
        assert.equal(saved.profile.address,'가상시 양도로 10');
        assert.equal((await f.profile()).inquiryPhone,'0212340005');
        await shot(page,'reset-390');
        await page.reload();
        await select(page,'button[data-permit-status="held"]');
        assert.equal(await page.$('.vendor-transfer-profile'),null);
        await click(page,'#edit-inquiry');
        await select(page,'#inquiry-phone');
        await shot(page,'inquiry-390');
        await page.keyboard.press('Escape');
        await page.goto(origin+'/vendor-entries.html?section=profile&event='+f.event+'&code='+seller.code);
        await select(page,'[data-transfer-preferences]');
        await shot(page,'entry-profile-390',true);
        await click(page,'[data-transfer-preferences]');
        await select(page,'#vtp-phone');
        await shot(page,'entry-settings-390');
        await page.close();
        f.advance(120000);
        const anon=await pageFor(390);
        // Exercise the return path without an existing representative login.
        await anon.goto(origin+'/vendor-checkout.html?'+new URLSearchParams({code:sale.vendorCode,event:f.event}));
        await click(anon,'details.buyer-detail:not([open]) > summary');
        const link='a[href*="transfer-document"]';
        await select(anon,link);
        await anon.$eval(link,el=>el.scrollIntoView({block:'center',behavior:'instant'}));
        await shot(anon,'sale-notice-390');
        assert.equal(await anon.$eval(link,el=>{
            const b=el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));
        }),true,'report link must stay above the navigation bar');
        await click(anon,link);
        await select(anon,'#owner-login');
        assert.doesNotMatch(await anon.evaluate(()=>document.body.innerText),/양도로 10|01000000008/);
        await shot(anon,'owner-required-390');
        assert.equal(await anon.$eval('#owner-login',el=>{
            const r=el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }),true,'owner login must accept the first tap during navigation');
        await click(anon,'#owner-login');
        await click(anon,'#phone-login');
        await select(anon,'#phone');
        await anon.type('#phone','01000000001');
        await click(anon,'#phone-form button');
        await select(anon,'#otp-code');
        await anon.type('#otp-code',f.sms.at(-1).fallbackText.match(/\d{6}/)[0]);
        await click(anon,'#verify-form .primary');
        await select(anon,'#content');
        assert.equal(new URL(anon.url()).searchParams.get('itemId'),sale.itemId);
        assert.equal(await anon.evaluate(()=>sessionStorage.getItem('creo-filing-return')),null);
        assert.equal(await anon.$eval('#address',e=>e.value),'가상시 씨랩로 12');
        await shot(anon,'resume-owner-390',true);
        const desk=await pageFor(1280,f.owner);
        await desk.goto(start);
        await select(desk,'#edit-transfer-profile[data-permit-status="held"]');
        await click(desk,'#edit-transfer-profile');
        await select(desk,'#vtp-address');
        await shot(desk,'filing-1280');
        await click(desk,'[data-manage] summary');
        await select(desk,'[data-manage][open] [data-forget]:enabled');
        await desk.waitForFunction(()=>{
            const button=document.querySelector('[data-forget]'),r=button.getBoundingClientRect();
            return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        });
        desk.once('dialog',dialog=>dialog.accept());
        await click(desk,'[data-forget]');
        await desk.waitForFunction(()=>document.querySelector('.vtp-status')?.textContent.includes('삭제했어요'));
        const cleared=await f.ownerPost('transfer-profile');
        assert.equal(cleared.reusableUntil,null);
        assert.equal(cleared.profile.phone,'01000000004');
        assert.notEqual(cleared.profile.address,'가상시 양도로 10');
        assert.equal((await f.profile()).inquiryPhone,'0212340005');
        const staff=await f.login('01000000006');
        const application=ok(await f.post(staff,'join',{companyId:f.companyId,name:'가상 직원',sharingConsent:true}));
        await f.ownerPost('join-response',{id:application.id,action:'approve'});
        const member=await pageFor(390,staff);
        await member.goto(origin+'/vendor-access.html');
        const none='dialog[open] input[name="permitStatus"][value="none"]';
        await select(member,none);
        assert.equal(await member.$eval(none,el=>el.closest('label').textContent.trim()),'허가 해당사항 없음');
        await shot(member,'staff-first-390');
        await click(member,none);
        await select(member,'#vtp-address');
        if(!await member.$eval('#vtp-address',el=>el.value))await member.type('#vtp-address','가상시 신고로 21');
        await click(member,'[data-save]');
        await member.waitForFunction(()=>!document.querySelector('dialog.vendor-transfer-profile'));
        assert.equal((await f.ownerPost('transfer-profile')).permitStatus,'none');
        await member.goto(start);
        await select(member,'#edit-transfer-profile[data-permit-status="none"]');
        assert.equal(await member.$eval('[data-permit-summary]',el=>el.textContent),'허가 해당사항 없음');
        assert.equal(await member.$eval('#edit-transfer-profile',el=>el.textContent),'수정');
        assert.equal(await member.$('#edit-contact,#edit-bank,#edit-inquiry,#request-deletion,dialog[open]'),null);
        await shot(member,'staff-profile-390',true);
        await click(member,'#edit-transfer-profile');
        await click(member,'input[name="permitStatus"][value="held"]');
        await select(member,'#vtp-permitNumber');
        await member.type('#vtp-permitNumber','제2026-123호');
        assert.equal(await member.$eval('[data-manage]',el=>el.hidden),true);
        await shot(member,'staff-edit-390');
        await click(member,'[data-save]');
        await select(member,'#edit-transfer-profile[data-permit-status="held"]');
        const checked=await f.ownerPost('transfer-profile');
        assert.equal(checked.profile.permitNumber,'제2026-123호');
        assert.equal(checked.permitStatus,'held');
        await member.reload();
        await select(member,'#edit-transfer-profile[data-permit-status="held"]');
        assert.equal(await member.$('dialog[open]'),null);
        assert.deepEqual(errors,[]);
        console.log('PASS '+results.length+' screens: '+results.join(', '));
    } catch(e) {
        if(currentPage&&!currentPage.isClosed()){
            await currentPage.screenshot({path:path.join(dir,'debug.png')}).catch(()=>{});
            console.error(results,errors,await currentPage.evaluate(()=>[location.pathname,document.body?.innerText?.slice(-350)]).catch(()=>null));
        }
        throw e;
    } finally {
        await browser?.close();
        server.closeAllConnections();
        await new Promise(resolve=>server.close(resolve));
        f?.close();
    }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
