'use strict';
// Combined RTB overlay stress cases. Serve the real page and an isolated
// one-lot P2 feed through request interception. No network or saved auctions.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const puppeteer = require('puppeteer');
const preview = require('../public/broadcast-atelier-preview');
const morph = require('../public/entry-morph-template');
const root = path.resolve(__dirname, '../public');
const motion = process.argv.includes('--motion');
const output = path.resolve(__dirname, motion?'../outputs/rtb-stress-motion':'../outputs/rtb-stress');
const origin = 'http://rtb.test', channel = 'rtb-local', api = '/api/platform/channels/'+channel+'/broadcast';
const mime = {'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
const notes = ['부모사진확인해주세요','개체건강상태매우좋음','먹이반응우수한개체임'];
const traits = morph.format({combos:['릴리화이트','카푸치노','세이블','프라푸치노'],traits:{아잔틱:'het100',초초:'het100'}});
const name = '크레스티드게코를사랑하는입찰자';
const leaders = ['봄','별','달'].map((s,i)=>({name:s+name.slice(1),total:98765432-10000000*i}));
assert.ok(notes.every(x=>x.length===10) && leaders.every(row=>row.name.length===15));

function fixture(profile, kind, revision) {
    const data = preview.data('material-rtb-signal');
    data.channel.id = channel;
    data.revision = revision;
    data.broadcastEpoch = 'rtb-stress';
    const state = data.state, sold = kind.startsWith('sold'), normal = kind==='short'||kind==='reset';
    const item = data.items[0];
    if (kind==='wide-live'||kind==='sold-wide') {
        item.id='rtb-wide-bid';item.name='A02';state.activeItemId=item.id;
    }
    data.items = [item];
    item.channelId = channel;
    if (profile==='default') {
        state.page2ItemFontSize = 33;
        state.page2BiddersFontSize = 20;
    }
    state.page2VendorLogoOn = true;
    item.vendorLogoUrl = '/assets/broadcast-materials/cremine-logo.webp';
    state.page2Ticker = '입찰 시 숫자만 입력해 주세요. 낙찰 후에는 알림톡으로 수령 방법을 선택해 주세요.';
    data.buyerLeaders = {amount:normal ? [] : leaders.map((row,i)=>i?row:{...row,total:row.total+revision,provisional:!sold})};
    if (normal) {
        item.bidLog = [{name:'봄',amount:5}];
        item.note = '확인';
        return data;
    }
    item.vendorName = '별빛 크레스티드게코 프리미엄 브리딩 스튜디오';
    item.category = traits;
    item.attributes.morph_standard = 'rtb-v1';
    item.attributes.checklist = 'gender:F|weight:37.8|birth:2025-04-12|morph:'+traits;
    item.note = notes.join('\n');
    Object.assign(item.attributes.parents[0],{name:'밤하늘을 밝히는 오로라 크레스티드게코 브리딩 라인',morph:traits});
    // Valid maximum lengths accepted by vendor-entries.js. The caption must
    // leave the reference photo visible even when both fields are filled.
    if (kind==='caption') Object.assign(item.attributes.parents[0],{name:'긴이름한글'.repeat(8),morph:'긴모프예시'.repeat(12)});
    item.bidLog = ['별','봄','달'].map((s,i)=>({
        name:(s+'빛가득한여름날에크레스티드게코를사랑하는사람들').repeat(4).slice(0,kind==='long'?24:80),
        amount:9876-i*100
    }));
    if (kind==='example') {
        item.vendorName='크레마인';
        item.category='헷100 아잔틱 릴리';
        item.attributes.checklist='gender:F|weight:37.8|birth:25.04.12|morph:'+item.category;
        item.note='먹이 반응 매우좋음\n탈피 직후 사진촬영\n부모사진확인해주세요';
        Object.assign(item.attributes.parents[0],{name:'오로라',morph:'아잔틱 릴리'});
        item.bidLog=[{name:'달빛아래크레스티드게코를키우는사람',amount:58},{name:'초록숲',amount:55},{name:'겨울정원',amount:53}];
        data.buyerLeaders.amount=[{name:'크레를 사랑하는 여름',total:1590000},{name:'겨울정원',total:960000},{name:'초록숲',total:345000}];
    }
    if (kind==='wide'||kind==='wide-live'||kind==='mixed'||kind==='sold-wide') {
        const pattern=kind==='mixed'?'WWWW밍키M#M카페WW':'W';
        item.bidLog.forEach((bid,i)=>{bid.name=String.fromCharCode(65+i)+pattern.repeat(80).slice(0,79);});
        item.vendorName=(kind==='mixed'?'아주긴상점한글이름입니다':'W').repeat(80).slice(0,80);
    }
    if (sold) {
        state.mode = 'sold';
        Object.assign(item,{status:'sold',winnerAlias:item.bidLog[0].name,soldPrice:98760000});
    }
    return data;
}

async function inspect({sold, normal}) {
    await document.fonts.ready;
    await Promise.all([...document.images].map(img=>img.decode().catch(()=>{})));
    for (let i=0; i<4; i++) await new Promise(requestAnimationFrame);
    const scale = innerWidth/1920, issues = [], boxes = {}, sizes = {};
    const q = selector=>document.querySelector(selector);
    const rect = e=>e.getBoundingClientRect();
    const visible = e=>e && e.offsetWidth && e.offsetHeight && e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
    const crosses = (a,b)=>a.left<b.right-1 && a.right>b.left+1 && a.top<b.bottom-1 && a.bottom>b.top+1;
    const safe = {left:innerWidth*.23,right:innerWidth*.62,top:innerHeight*.13,bottom:innerHeight*.80};
    const areas = sold ? {sold:'.mob-sold'} :
        {count:'.mob-count',info:'.mob-info',bids:'.mob-bids',terms:'.rtb-terms',parent:'.mob-parent figure',logo:'.p2-vendor-logo'};
    if (!normal) {
        areas.leaders = '.rtb-standings';
        if(rect(q('.rtb-standings h2')).height>1)issues.push('standings header takes up camera space');
        const podium=[...document.querySelectorAll('.rtb-standings li')].map(rect);
        if(podium.length===3&&!(podium[1].left<podium[0].left&&podium[0].right<podium[2].right&&podium[0].width>podium[1].width))issues.push('lead is not centred');
        if (q('.rtb-standings').textContent.includes('입찰 반영 중')) issues.push('duplicate ranking label');
        if (!visible(q('.p2-vendor-logo'))) delete areas.logo;
    }
    else if (q('.rtb-standings')) issues.push('stale leaders');
    areas.ticker = '.mob-ticker';
    for (const [key,selector] of Object.entries(areas)) {
        const el = q(selector);
        if (!visible(el)) {issues.push('missing '+key);continue;}
        const r = rect(el);
        if (r.left<-1 || r.right>innerWidth+1 || r.top<-1 || r.bottom>innerHeight+1) issues.push('outside viewport '+key);
        if(key==='leaders' && (r.left<innerWidth*.228-1 || r.right>innerWidth*.772+1 || r.top<innerHeight*.80||r.bottom>innerHeight*.92+1)) issues.push('ranking outside lower strip');
        if((key==='bids'||key==='count') && (r.right>innerWidth*.225||r.bottom>innerHeight*.243)) issues.push('chat covered by '+key);
        // The terms and standings now coexist on opposite edges.
        if (key==='terms') {
            if (r.top<0 || r.bottom>innerHeight*.08 || Math.abs((r.left+r.right)/2-innerWidth/2)>1) issues.push('terms outside upper centre');
        }else if (key!=='sold' && crosses(r,safe)) issues.push('camera covered by '+key);
        for (const [other,b] of Object.entries(boxes)) if (crosses(r,b)) issues.push('overlap '+other+'/'+key);
        boxes[key] = r.toJSON();
    }
    if (!sold) {
        for (const selector of ['.mob-parent img','.p2-vendor-logo img']) {
            const img = q(selector);
            if (!img?.naturalWidth || rect(img).height < innerHeight*.07) issues.push('missing or tiny '+selector);
        }
    }
    const fields = sold ? {'.mob-sold-winner':32,'.mob-sold-amount':45,'.mob-sold p':24} :
        {'.mob-vendor':28,'.mob-lot':32,'.mob-note>span':27,'.mob-traits>span':24,'.mat-bid-term-value':20,
         '.mob-bid-name':27,'.mob-bid-value':26,'.mob-parent figcaption strong':18,...(normal?{}:{'.rtb-parent-morph':16})};
    if (!normal) Object.assign(fields,{'.rtb-buyer-name':21,'.rtb-buyer-total':22});
    fields['.mob-ticker-copy'] = 20;
    const texts = [];
    for (const [selector,min] of Object.entries(fields)) {
        const nodes = [...document.querySelectorAll(selector)];
        if (!nodes.length) issues.push('missing '+selector);
        for (const el of nodes) {
            const fs = parseFloat(getComputedStyle(el).fontSize);
            sizes[selector] = Math.min(sizes[selector]??Infinity,Math.round(fs/scale*10)/10);
            if (!visible(el)) {issues.push('hidden '+selector);continue;}
            const range = document.createRange();
            range.selectNodeContents(el);
            const b=rect(el),css=getComputedStyle(el);
            const overflowingName=selector==='.rtb-buyer-name'&&el.scrollWidth>el.clientWidth;
            if(overflowingName&&(css.whiteSpace!=='nowrap'||css.textOverflow!=='clip'||css.overflow!=='hidden'||css.clipPath==='none'))issues.push('ranking name not clipped at glyph boundary');
            const text=overflowingName?b:range.getBoundingClientRect();
            const card = rect(el.closest('.mob-bid-row,.mob-bids-head,.rtb-terms,.mob-info,.mob-sold,.rtb-standings,figcaption,.mob-ticker'));
            if(selector==='.mob-bid-name'){
                const style=getComputedStyle(el);
                if(style.whiteSpace!=='nowrap'||style.textOverflow!=='clip'||style.overflow!=='hidden'||
                   b.bottom>card.bottom+1||b.right>card.right+1||b.top<rect(q('.mob-bid-value')).bottom-1||
                   el.scrollWidth>el.clientWidth&&style.clipPath==='none')issues.push('leading name must end on a glyph below the price');
                texts.push({text:b,selector});continue;
            }
            if (text.left<Math.max(b.left,card.left)-3 || text.right>Math.min(b.right,card.right)+3 ||
                text.top<Math.max(b.top,card.top)-3 || text.bottom>Math.min(b.bottom,card.bottom)+3 ||
                el.clientHeight && el.scrollHeight>el.clientHeight+2 && getComputedStyle(el).overflowY==='hidden') issues.push('clipped '+selector);
            for (const prev of texts) if (crosses(text,prev.text)) issues.push('glyph overlap '+prev.selector+'/'+selector);
            texts.push({text,selector});
        }
        if (sizes[selector]<min) issues.push('small '+selector+' '+sizes[selector]);
    }
    const strings = selector=>[...document.querySelectorAll(selector)].map(el=>el.textContent.trim());
    return {boxes,sizes,issues:[...new Set(issues)],bids:strings('.mob-bid-name'),values:strings('.mob-bid-value'),
        photoHeight:q('.mob-parent img')?.getBoundingClientRect().height,
        parentName:q('.mob-parent figcaption strong')?.textContent,parentMorph:q('.rtb-parent-morph')?.textContent,
        names:strings('.rtb-buyer-name'),totals:strings('.rtb-buyer-total'),notes:strings('.mob-note>span'),
        winner:q('.mob-sold-winner')?.textContent,award:q('.mob-sold-amount')?.textContent};
}

async function main() {
    const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
    const browser = await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_PATH || (fs.existsSync(chrome)?chrome:undefined)});
    const report = {}, failures = [];
    try {
        fs.mkdirSync(output,{recursive:true});
        const page = await browser.newPage();
        let data, revision = 0;
        page.on('pageerror',e=>failures.push(e.message));
        await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:motion?'no-preference':'reduce'}]);
        await page.setRequestInterception(true);
        page.on('request',r=>{
            const u = new URL(r.url());
            if (u.protocol==='data:') return r.continue();
            if (u.origin!==origin) return r.abort();
            const json = value=>r.respond({contentType:'application/json',body:JSON.stringify(value)});
            if (u.pathname===api && u.searchParams.get('page')==='2') return json(data);
            if (u.pathname===api+'-pulse') return json({revision});
            const file = path.resolve(root,'.'+u.pathname), contentType = mime[path.extname(file)];
            if (!file.startsWith(root+path.sep) || !contentType || !fs.existsSync(file)) return r.abort();
            return r.respond({contentType,body:fs.readFileSync(file)});
        });
        const money = n=>n.toLocaleString('ko-KR',{maximumFractionDigits:4});
        for (const width of [1920,1280]) for (const profile of ['default','gallery']) {
            await page.setViewport({width,height:width*9/16});
            let initial;
            for (const kind of ['short','example','long','dense','caption','wide','mixed','sold','sold-wide','reset']) {
                const key = [width,profile,kind].join('-'), normal=kind==='short'||kind==='reset', sold=kind.startsWith('sold');
                // Each award has a real live predecessor. A second "sold"
                // snapshot of the same lot must not restart the expiry timer.
                if(kind==='sold-wide'){
                    data=fixture(profile,'wide-live',++revision);
                    await page.waitForFunction(n=>latestData?.revision===n&&document.querySelector('.mob-lot')?.textContent==='A02'&&window.CreoBroadcastCueRuntime.getState().phase==='live',{timeout:6000},revision);
                }
                data = fixture(profile,kind,++revision);
                if (kind==='short') {
                    await page.goto(origin+'/auction-live.html?channel='+channel+'&page=2',{waitUntil:'load'});
                    await page.evaluate(()=>{document.body.style.background='#fafaf8';});
                }
                await page.waitForFunction(n=>document.querySelector('.mob-scene') && latestData?.revision===n,{timeout:10000},revision);
                if (sold) await page.waitForFunction(()=>window.CreoBroadcastCueRuntime.getState().closed,{timeout:6000});
                if (sold) await page.waitForFunction(()=>getComputedStyle(document.querySelector('.rtb-buyers')).visibility==='visible',{timeout:3000});
                if (motion) await page.waitForFunction(()=>!document.getAnimations().some(a=>
                    a.effect?.target?.matches?.('[data-layout-slot],.rtb-standings') && a.playState==='running' &&
                    Number.isFinite(a.effect.getComputedTiming().endTime)),{timeout:6000});
                const result = report[key] = await page.evaluate(inspect,{normal,sold});
                const item=data.items[0],rows=data.buyerLeaders.amount;
                const compare = (label,actual,expected)=>{if (JSON.stringify(actual)!==JSON.stringify(expected)) result.issues.push(label);};
                compare('leader names',result.names,rows.map(r=>r.name));
                compare('leader amounts',result.totals,rows.map(r=>money(r.total/10000)));
                if (sold) {
                    compare('winner',result.winner,item.winnerAlias);
                    compare('award',result.award,money(item.soldPrice)+'원');
                } else {
                    compare('vendor name',await page.$eval('.mob-vendor',el=>el.textContent),item.vendorName);
                    compare('bid names',result.bids,[item.bidLog[0].name]);
                    compare('bid amounts',result.values,[money(item.bidLog[0].amount*10000)+'원']);
                    compare('notes',result.notes,normal?['확인']:[item.category,...item.note.split('\n')]);
                    compare('parent name',result.parentName,item.attributes.parents[0].name);
                    compare('parent morph',result.parentMorph,item.attributes.parents[0].morph);
                }
                if (kind==='short') initial=result.boxes;
                if (kind==='reset') compare('reset geometry',result.boxes,initial);
                if (result.issues.length) failures.push(key+' '+result.issues.join(', '));
                console.log(key,result.issues.length?result.issues.join(', '):'passed');
                await page.screenshot({path:path.join(output,key+'.png')});
            }
        }
    } finally {
        await browser.close();
        fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2));
    }
    assert.deepEqual(failures,[]);
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
