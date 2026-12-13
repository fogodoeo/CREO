'use strict';
// Exercise the live P2 pulse/revision path offline. Its item list contains
// only the current lot, so the previous winners must come from buyerLeaders.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const preview = require('../public/broadcast-atelier-preview');
const theme = 'material-rtb-signal', slot = 'p2-buyer-amount', id = 'rtb-local';
const root = path.resolve(__dirname, '../public');
const origin = 'http://rtb.test', api = '/api/platform/channels/' + id + '/broadcast';
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
    '.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};

function fixture() {
    const data = preview.data(theme);
    data.channel.id = id;
    data.items = [{...data.items[0], channelId:id}];
    data.buyerLeaders = {amount:[]};
    data.state.page3BuyerRankingOn = false;
    return data;
}

async function measure() {
    await document.fonts.ready;
    for (let i=0; i<3; i++) await new Promise(requestAnimationFrame);
    const visible = el => el && el.offsetWidth && el.offsetHeight && getComputedStyle(el).visibility !== 'hidden' && Number(getComputedStyle(el).opacity) > 0;
    const find = key => document.querySelector('[data-layout-slot="' + key + '"]');
    const panel = find('p2-buyer-amount');
    const rows = [], issues = [];
    if (!visible(panel)) return {visible:false, rows, issues};
    const p = panel.getBoundingClientRect();
    if (p.left < -1 || p.top < -1 || p.right > innerWidth+1 || p.bottom > innerHeight+1) issues.push('outside viewport');
    for (const key of ['p2-ticker','p2-bidders','p2-sold','p2-waiting','p2-parents']) {
        const el = find(key);
        if (!visible(el)) continue;
        const r = el.getBoundingClientRect();
        if (p.left < r.right-1 && r.left < p.right-1 && p.top < r.bottom-1 && r.top < p.bottom-1) issues.push('overlaps ' + key);
    }
    const texts = [];
    const heading = panel.querySelector('h2');
    if (panel.dataset.rankDock === 'strip' && (heading?.offsetHeight > 1 || heading?.offsetWidth > 1))
        issues.push('visible heading on horizontal ranking strip');
    if (heading?.textContent.trim() !== '실시간 누적 낙찰액 (단위: 만)' ||
        heading.offsetHeight > parseFloat(getComputedStyle(heading).lineHeight)*1.4) issues.push('incorrect or wrapped heading');
    for (const li of panel.querySelectorAll('li')) {
        const read = selector => {
            const el = li.querySelector(selector);
            if (!visible(el)) {issues.push('missing ' + selector);return '';}
            const range = document.createRange();
            range.selectNodeContents(el);
            const r = el.getBoundingClientRect(),style=getComputedStyle(el);
            const clipped=el.matches('.rtb-buyer-name')&&style.whiteSpace==='nowrap'&&style.textOverflow==='clip'&&style.overflow==='hidden'&&style.clipPath!=='none';
            const t = clipped?r:range.getBoundingClientRect();
            if (t.left < Math.max(p.left,r.left)-3 || t.right > Math.min(p.right,r.right)+3 ||
                t.top < Math.max(p.top,r.top)-3 || t.bottom > Math.min(p.bottom,r.bottom)+3 ||
                el.scrollHeight > el.clientHeight+2 && el.clientHeight) issues.push('clipped ' + el.textContent+' '+[r.left,r.top,r.right,r.bottom,t.left,t.top,t.right,t.bottom,el.scrollHeight,el.clientHeight].map(Math.round).join('/'));
            if (texts.some(b => t.left < b.right-1 && b.left < t.right-1 && t.top < b.bottom-1 && b.top < t.bottom-1)) issues.push('text collision ' + el.textContent);
            texts.push(t);
            return el.textContent.trim();
        };
        const strip=panel.dataset.rankDock==='strip';
        if (!li.querySelector('.rtb-place') || !li.querySelector('.rtb-share') ||
            getComputedStyle(li).gridTemplateColumns.split(' ').length !== (strip?1:2)) issues.push('unexpected ranking column');
        if(strip&&li.querySelector('.rtb-place').getBoundingClientRect().right>li.querySelector('.rtb-buyer-total').getBoundingClientRect().left+1)issues.push('amount overlaps place');
        rows.push([read('.rtb-buyer-name'),read('.rtb-buyer-total').replace(/\s/g,'')]);
    }
    return {visible:true, rows, issues, x:p.left/innerWidth*100, y:p.top/innerHeight*100};
}

async function main() {
    const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    const browser = await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_PATH || (fs.existsSync(chrome) ? chrome : undefined)});
    try {
        const page = await browser.newPage(), errors = [];
        let data;
        page.on('pageerror', e=>errors.push(e.message));
        await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'reduce'}]);
        await page.setRequestInterception(true);
        page.on('request', r=>{
            const u = new URL(r.url());
            if (u.protocol === 'data:') return r.continue();
            if (u.origin !== origin) return r.abort();
            const json = value=>r.respond({contentType:'application/json',body:JSON.stringify(value)});
            if (u.pathname === api && u.searchParams.get('page') === '2') return json(data);
            if (u.pathname === api + '-pulse') return json({revision:data.revision});
            const file = path.resolve(root,'.'+u.pathname), contentType = mime[path.extname(file)];
            if (!file.startsWith(root+path.sep) || !contentType || !fs.existsSync(file)) return r.abort();
            return r.respond({contentType,body:fs.readFileSync(file)});
        });
        for (const width of [1920,1280]) {
            data = fixture();
            await page.setViewport({width,height:width*9/16});
            await page.goto(origin + '/auction-live.html?channel=' + id + '&page=2',{waitUntil:'load'});
            const check = async (label, expected) => {
                await page.waitForFunction(revision=>window.document.querySelector('.mob-scene') && latestData?.revision === revision, {timeout:6000}, data.revision);
                if (data.state.mode==='sold') await page.waitForFunction(()=>getComputedStyle(document.querySelector('.rtb-buyers')).visibility==='visible',{timeout:3000});
                const result = await page.evaluate(measure);
                const context = width+' '+label+' '+JSON.stringify(result);
                assert.equal(result.visible,expected.length > 0,context);
                assert.deepEqual(result.issues,[],context);
                assert.deepEqual(result.rows,expected.map(({name,total})=>[name,(total/10000).toLocaleString('ko-KR',{maximumFractionDigits:4})]),context);
                return result;
            };
            const update = async (label, amount, hidden=false) => {
                data.buyerLeaders = {amount};
                data.revision++;
                return check(label,hidden ? [] : amount);
            };
            await check('no sales',[]);
            await update('short amounts',[{name:'여름손님',total:35000},{name:'달빛손님',total:30000}]);
            const first = {name:'달빛손님',total:1200000};
            const leaders = [{name:'초록숲',total:2350000}, first, {name:'은하수',total:590000}];
            await update('first sale',[first]);
            await update('three buyers',leaders);
            const long = [{name:'크레스티드게코를사랑하는입찰자',total:12345678},...leaders.slice(0,2)];
            data.items[0].bidLog[0].name = '별빛을 닮은 아주 긴 입찰자';
            await update('long name',long);
            const original=data.items[0].bidLog;
            data.items[0].bidLog=['가','나','다'].map((s,n)=>({name:s.repeat(80),amount:45-n}));
            await update('dense bids',long);
            data.items[0].bidLog=original;
            data.state.mode = 'sold';
            Object.assign(data.items[0],{status:'sold',winnerAlias:first.name,soldPrice:1300000});
            const sold = [{...first,total:2500000},leaders[0],leaders[2]];
            await update('new winner order',sold);
            data.items[0].winnerAlias='숲'.repeat(80);
            await update('tall award',long);
            data.state.mode = 'standby';
            data.state.activeItemId = '';
            data.items = [];
            await update('between lots',sold);
            const placements = data.state.themeLayoutPlacements[theme];
            placements[slot] = {...placements[slot],visible:false};
            await update('switch off',sold,true);
            Object.assign(placements[slot],{visible:true,x:6,y:18});
            const moved = await update('custom position',sold);
            assert.ok(Math.abs(moved.x-6)<0.3 && Math.abs(moved.y-18)<0.3,JSON.stringify(moved));
            await update('cleared',[]);
            // Drive the actual reconciliation code. First pageshow/resize can
            // arrive after the stream has painted its initial list in CEF.
            await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
            const turns=await page.evaluate((fixture,leaders)=>{
                const draw=rows=>render({...fixture,buyerLeaders:{amount:rows}});
                const list=()=>[...document.querySelectorAll('.rtb-buyers li')];
                const copies=()=>document.querySelectorAll('.rtb-outgoing').length;
                const flip=[{...leaders[1],total:2700000},leaders[0],leaders[2]];
                draw(leaders);
                dispatchEvent(new PageTransitionEvent('pageshow',{persisted:false}));
                dispatchEvent(new Event('resize'));
                dispatchEvent(new CustomEvent('obsSourceActiveChanged',{detail:{active:true}}));
                draw(flip);
                const turned=copies();
                const current=list().map(el=>el.querySelector('.rtb-buyer-name').textContent);
                draw(flip);
                const duplicate=copies();
                draw(leaders);
                const interrupted=copies();
                const hide=visible=>dispatchEvent(new CustomEvent('obsSourceVisibleChanged',{detail:{visible}}));
                hide(false);draw(flip);hide(true);draw(leaders);
                return {turned,current,duplicate,interrupted,resume:copies()};
            },fixture(),leaders);
            assert.deepEqual(turns,{turned:2,current:['달빛손님','초록숲','은하수'],duplicate:2,interrupted:0,resume:0});
            await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
            console.log(width, 'RTB P2 buyer ranks, revisions, layout and reset passed');
        }
        assert.deepEqual(errors,[]);
    } finally {await browser.close();}
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
