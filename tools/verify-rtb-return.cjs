// Synthetic P2 browser test. All requests are intercepted before leaving Chrome.
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const puppeteer=require('puppeteer'),preview=require('../public/broadcast-atelier-preview');
const base='http://rtb.test', channel='rtb-local', endpoint='/api/platform/channels/'+channel+'/broadcast';
const root=path.resolve(__dirname,'../public'),out=path.resolve(__dirname,'../outputs/rtb-return');
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function data(revision,lot,sold=false,note='수정 전'){
 const d=preview.data('material-rtb-signal');
 const item=d.items[0];Object.assign(item,{id:'rtb-'+lot,name:lot,vendorName:'크레마인',channelId:channel,note,status:sold?'sold':'live',soldPrice:sold?350000:0,winnerAlias:sold?'별빛손님':''});
 d.items=[item];d.channel.id=channel;d.broadcastEpoch='return';d.revision=revision;
 const number=Number(lot.slice(1));d.itemProgress={current:number,total:34,completed:number-1,remaining:35-number};
 Object.assign(d.state,{activeItemId:item.id,mode:sold?'sold':'live',page2Ticker:'알림톡에서 수령 방법을 선택해 주세요.'});
 d.buyerLeaders={amount:[{name:'별빛손님',total:350000,provisional:!sold}]};return d;
}
async function run(){
 fs.mkdirSync(out,{recursive:true});
 const browser=await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width:1280,height:720});
 await page.setRequestInterception(true);
 let payload=data(1,'A12'),pending=null,hold=false,reads=0;
 page.on('request',r=>{
  const u=new URL(r.url());
  if(r.method()!=='GET'){errors.push('unexpected write');return r.abort()}
  if(u.protocol==='data:')return r.continue();
  if(u.origin!==base)return r.abort();
  const reply=body=>r.respond({contentType:'application/json',body:JSON.stringify(body)});
  if(u.pathname===endpoint+'-pulse')return reply({revision:payload.revision});
  if(u.pathname===endpoint){
    reads++;if(hold){hold=false;pending=r;return}
    return reply(payload);
  }
  const f=path.resolve(root,'.'+u.pathname),contentType=mime[path.extname(f)];
  if(!f.startsWith(root+path.sep)||!contentType||!fs.existsSync(f))return r.abort();
  return r.respond({contentType,body:fs.readFileSync(f)});
 });
 const navigate=async()=>{
   await page.goto(base+'/auction-live.html?channel='+channel+'&page=2',{waitUntil:'load'});
   await page.waitForSelector('.mob-ticker');await page.evaluate(()=>{schedulePulse=()=>{};clearTimeout(pulseTimer);document.body.style.background='#f2f7fd';});
   await page.waitForFunction(()=>!pulseInFlight&&!fullRefreshInFlight);
 };
 const inspect=()=>page.evaluate(()=>{
   const visible=e=>e&&getComputedStyle(e).visibility==='visible'&&Number(getComputedStyle(e).opacity)>0;
   const entries=[...document.querySelectorAll('.mob-slot')].filter(visible);
   return {visible:entries.map(e=>e.dataset.layoutSlot),text:entries.map(e=>e.innerText).join(' '),muted:stage.dataset.rtbMuted,awaiting:p2Awaiting};
 });
 const onlyTicker=async()=>assert.deepEqual((await inspect()).visible,['p2-ticker']);
 const cut=visible=>page.evaluate(v=>{
   window.dispatchEvent(new CustomEvent('obsSourceVisibleChanged',{detail:{visible:v}}));
   window.dispatchEvent(new CustomEvent('obsSourceActiveChanged',{detail:{active:v}}));
 },visible);
 const snap=name=>page.screenshot({path:path.join(out,name+'.png')});
 const refresh=()=>page.evaluate(()=>refreshFull());
 const readHeld=async()=>{for(let j=0;j<100&&!pending;j++)await wait(20);assert(pending);const r=pending;pending=null;return r};
 const release=(r,data)=>r.respond({contentType:'application/json',body:JSON.stringify(data)});
 const settled=()=>page.waitForFunction(()=>!p2Awaiting&&!fullRefreshInFlight,{timeout:3200});
 await navigate();await wait(560);assert.match((await inspect()).text,/A12/);
 payload=data(2,'A12',true);await refresh();await wait(480);
 await snap('sold');assert.ok((await inspect()).visible.includes('p2-sold'),JSON.stringify([await inspect(),errors,await page.evaluate(()=>[error.textContent,latestData?.revision,window.CreoBroadcastCueRuntime.getState()])]));
 await wait(2700);await onlyTicker();await snap('closed');
 await refresh();await onlyTicker();await navigate();await onlyTicker();
 await cut(false);payload=data(3,'A13');await refresh();await onlyTicker();
 payload=data(4,'A13',false,'최종 수정');hold=true;const start=reads;await cut(true);
 const r=await readHeld();await wait(160);await onlyTicker();assert.equal(reads,start+1);
 await release(r,payload);await settled();await wait(640);const result=await inspect();
 assert.match(result.text,/A13/);assert.match(result.text,/최종 수정/);assert.doesNotMatch(result.text,/A12|수정 전/);await snap('final');
 // stale response, failure and retry, then a sale off camera
 await cut(false);hold=true;await cut(true);
 await release(await readHeld(),data(1,'A12'));await wait(130);await onlyTicker();
 hold=true;await page.evaluate(()=>void pollPulse());await (await readHeld()).respond({status:503,body:'unavailable'});
 await wait(100);await onlyTicker();
 payload=data(5,'A14');await page.evaluate(()=>pollPulse());await settled();await wait(620);
 assert.match((await inspect()).text,/A14/);
 await cut(false);payload=data(6,'A14',true);await cut(true);await settled();await onlyTicker();
 // A pre-cut request must not unlock the source. The replacement wins.
 payload=data(7,'A15');await refresh();hold=true;await page.evaluate(()=>void refreshFull());const pre=await readHeld();
 await cut(false);payload=data(8,'A16');hold=true;await cut(true);
 const post=await readHeld();await onlyTicker();await release(pre,data(7,'A15')).catch(()=>{});
 await release(post,payload);await settled();await wait(620);
 assert.match((await inspect()).text,/A16/);assert.deepEqual(errors,[]);
 console.log('PASS P2 sale, expiry, reload, edits under P1, delayed snapshot, stale revision, failure/retry, offscreen sale and interrupted request');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
