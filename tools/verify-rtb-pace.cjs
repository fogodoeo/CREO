'use strict';
// Offline only. Compare the on-air web scene with the pre-change revision,
// then exercise its unmodified 700ms pulse, stale and failed refresh paths.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const puppeteer=require('puppeteer');
const preview=require('../public/broadcast-atelier-preview');
const root=path.resolve(__dirname,'../public'),out=path.resolve(__dirname,'../outputs/rtb-pace');
const origin='http://rtb.test',id='rtb-local',api='/api/platform/channels/'+id+'/broadcast';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
 '.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const reference='3d48d62430e4485e6852976f56325b9abddffcb3';
const changed=['auction-live.html','broadcast-summary.js','broadcast-material-content.js','broadcast-material-layout.js',
 'broadcast-mobile-renderer.js','broadcast-native-layout.js','broadcast-rtb.css'];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const count=Number(process.env.RTB_ROUNDS||450);
const soak=Number(process.env.RTB_PULSES||60);

function fixture(){
 const d=preview.data('material-rtb-signal');
 d.channel.id=id;d.revision=1;d.broadcastEpoch='pace-local';
 d.items=[{...d.items[0],channelId:id,startPrice:12500000,vendorName:'크레마인',
  vendorLogoUrl:'/assets/broadcast-materials/cremine-logo.webp',note:'부모사진확인해주세요\n개체건강상태매우좋음\n먹이반응우수한개체임'}];
 d.pricing={bidUnitManwon:5};
 d.items[0].bidLog=Array.from({length:100},(_,n)=>({name:'손님'+String.fromCharCode(65+n%26),amount:1250+n,
  timestamp:new Date(1700000000000+n*1000).toISOString()}));
 Object.assign(d.state,{page2VendorLogoOn:true,page2ItemFontSize:33,page2BiddersFontSize:20,
  page2Ticker:'입찰은 만원 단위입니다.\n낙찰 후 알림톡에서 수령 방법을 선택해 주세요.\n입찰 전 개체 정보를 확인해 주세요.',page2TickerInterval:2});
 d.buyerLeaders={amount:[{name:'달빛',total:920000},{name:'여름',total:780000},{name:'아침',total:490000}]};
 return d;
}

async function burst({n,candidate}){
 clearTimeout(pulseTimer);
 const d=latestData,log=d.items[0].bidLog,prior=d.buyerLeaders.amount;
 const times=[],frames=[],long=[],faults=[],heapSamples=[];
 const observer=new PerformanceObserver(entries=>long.push(...entries.getEntries().map(e=>e.duration)));
 observer.observe({type:'longtask'});
 const nextFrame=()=>new Promise(requestAnimationFrame);
 const pick=(list,q)=>Math.round([...list].sort((a,b)=>a-b)[Math.ceil(list.length*q)-1]*100)/100;
 const stats=a=>({p50:pick(a,.5),p95:pick(a,.95),p99:pick(a,.99),max:pick(a,1)});
 const el=s=>document.querySelector(s);
 function check(ok,reason){if(!ok&&faults.length<5)faults.push(reason);}
 let previous,initialNodes,peakNodes=0,entrances=0,fits=0;
 const animate=Element.prototype.animate;
 Element.prototype.animate=function(...args){
  if(this.matches('.rtb-standings'))entrances++;
  return animate.apply(this,args);
 };
 await document.fonts.ready;
 await new Promise(resolve=>setTimeout(resolve,600));
 const content=window.CreoBroadcastMaterialContent;
 window.CreoBroadcastMaterialContent={...content,prepare(container){fits++;content.prepare(container);}};
 window.gc?.();const memoryStart=performance.memory?.usedJSHeapSize;
 for(let i=0;i<n;i++){
  const stamp=await nextFrame();
  if(i>0&&i%500!==0)frames.push(stamp-previous);
  previous=stamp;
  const name=i%17===0?'달빛별빛아래크레스티드게코와함께하는아주긴이름':i%2?'달빛':'여름';
  const amount=1350+i*5;
  log.shift();log.push({name,amount,timestamp:new Date(1700000100000+i*1000).toISOString()});
  const total=amount*10000+(prior.find(r=>r.name===name)?.total||0);
  if(candidate)d.buyerLeaders.amount=[{name,total,provisional:true},...prior.filter(r=>r.name!==name)].slice(0,3);
  d.revision++;
  const t0=performance.now();renderIfChanged(d);
  const bids=el('.mob-bids');
  void bids.offsetHeight;
  times.push(performance.now()-t0);
  if(candidate){
   check(document.querySelectorAll('.mob-bid-row').length===1&&el('.mob-bid-name').textContent===name,'wrong leading bid '+i);
   check(el('.rtb-live-lead .rtb-buyer-total')?.textContent===(total/10000).toLocaleString('ko-KR'),'stale rank '+i);
   check(el('.rtb-buyers')?.dataset.rankOpen==='1','missed cue '+i);
   check(el('.mob-bid-value')?.textContent===(amount*10000).toLocaleString('ko-KR')+'원','stale bid price '+i);
   if(i%10===0){
    const terms=[...document.querySelectorAll('.mat-bid-term-value')];
    check(terms.map(e=>e.textContent).join('|')==='1,250|5'&&terms[0].offsetTop===terms[1].offsetTop,'pricing');
    const range=document.createRange();range.selectNodeContents(el('.mob-ticker-copy'));
    const rect=range.getBoundingClientRect();
    check(Math.abs((rect.left+rect.right-innerWidth)/2)<2,'ticker centre');
    check(el('.rtb-ticker-index').getBoundingClientRect().left>innerWidth*.87,'ticker index');
    check(bids.getBoundingClientRect().bottom<innerHeight*.3,'bid depth');
    const previous=bids;renderIfChanged(d);check(el('.mob-bids')===previous,'duplicate render');
   }
  }
  const nodes=document.getElementsByTagName('*').length;
  initialNodes??=nodes;peakNodes=Math.max(nodes,peakNodes);
  if((i+1)%500===0){window.gc?.();heapSamples.push(performance.memory?.usedJSHeapSize);}
 }
 await nextFrame();await nextFrame();observer.disconnect();Element.prototype.animate=animate;
 window.CreoBroadcastMaterialContent=content;
 window.gc?.();
 return {count:n,layoutPasses:fits,renderAndLayoutMs:stats(times),frameGapMs:stats(frames),over50ms:long.length,
  frameGapsOver100ms:frames.filter(v=>v>100).length,entrances,initialNodes,peakNodes,
  finalNodes:document.getElementsByTagName('*').length,heapDelta:performance.memory?.usedJSHeapSize-memoryStart,heapSamples,faults};
}
async function run(){
 fs.mkdirSync(out,{recursive:true});
 const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_PATH||(fs.existsSync(chrome)?chrome:undefined),
  args:['--js-flags=--expose-gc','--enable-precise-memory-info']});
 const report=[],errors=[];
 try {
  for(const kind of ['reference','candidate','pulse']){
   const old=kind==='reference',data=fixture(),page=await browser.newPage();
   const previous=old?Object.fromEntries(changed.map(f=>[f,execFileSync('git',['show',reference+':public/'+f],{cwd:root})])):{};
   let full=0,pulses=0,fail=false,stale=false;
   await page.setViewport({width:1920,height:1080});
   await page.setRequestInterception(true);
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{
    const u=new URL(r.url());
    if(u.protocol==='data:')return r.continue();
    if(u.origin!==origin)return r.abort();
    const json=value=>r.respond({contentType:'application/json',body:JSON.stringify(value)});
    if(u.pathname===api+'-pulse'){pulses++;return json({revision:data.revision});}
    if(u.pathname===api){
     full++;
     if(fail)return r.respond({status:503,body:'offline'});
     if(stale)return json({...data,revision:1,buyerLeaders:{amount:[]}});
     return json(data);
    }
    const file=path.resolve(root,'.'+u.pathname),contentType=mime[path.extname(file)];
    if(!file.startsWith(root+path.sep)||!contentType||!fs.existsSync(file))return r.abort();
    return r.respond({contentType,body:previous[u.pathname.slice(1)]||fs.readFileSync(file)});
   });
   await page.goto(origin+'/auction-live.html?channel='+id+'&page=2',{waitUntil:'load'});
   await page.waitForFunction(()=>document.querySelector('.mob-bids'));
   if(kind!=='pulse'){
    const result=await page.evaluate(burst,{n:count,candidate:!old});
    report.push({kind,...result,full,pulses});
    console.log(JSON.stringify(report.at(-1)));
    assert.deepEqual(result.faults,[]);assert.equal(full,1);assert.equal(result.peakNodes,result.initialNodes);
    if(!old)assert.equal(result.entrances,0,'pinned podium should never restart its entrance per bid');
   }else{
    const check=async()=>page.waitForFunction(n=>latestData?.revision===n&&!fullRefreshInFlight,{timeout:5000,polling:40},data.revision);
    await page.evaluate(()=>{document.body.style.background='#fafaf8';window.slow=[];
     new PerformanceObserver(e=>slow.push(...e.getEntries().map(r=>r.duration))).observe({type:'longtask'});});
    const start=Date.now();let worst=0;
    for(let i=0;i<soak;i++){
     const name=i%2?'달빛':'여름',amount=1350+i*5;
     const log=data.items[0].bidLog;log.shift();log.push({name,amount});
     data.buyerLeaders.amount=[{name,total:amount*10000+(i%2?920000:780000),provisional:true},
      i%2?{name:'여름',total:780000}:{name:'달빛',total:920000},{name:'아침',total:490000}];
     data.revision++;const t=Date.now();await check();worst=Math.max(worst,Date.now()-t);
     const actual=await page.evaluate(()=>[document.querySelector('.mob-bid-name')?.textContent,
      document.querySelector('.rtb-live-lead .rtb-buyer-name')?.textContent]);
     assert.deepEqual(actual,[name,name]);
     if(i===2)await page.screenshot({path:path.join(out,'live.png')});
    }
    const last=data.revision;data.revision++;fail=true;
    await page.waitForFunction(()=>!error.hidden,{timeout:4000});
    assert.equal(await page.evaluate(()=>latestData.revision),last);
    fail=false;stale=true;await sleep(1100);
    assert.equal(await page.evaluate(()=>latestData.revision),last);
    stale=false;await check();
    const stable=full;
    await page.waitForSelector('.rtb-buyers[data-rank-open][data-rank-dock="strip"]',{visible:true,timeout:2500});
    await sleep(1800);assert.equal(full,stable);
    assert.equal(await page.evaluate(()=>document.querySelector('.rtb-buyers').checkVisibility({checkVisibilityCSS:true})),true);
    await page.screenshot({path:path.join(out,'settled.png')});
    const long=await page.evaluate(()=>slow);
    await page.reload({waitUntil:'load'});await check();
    assert.equal(await page.evaluate(()=>document.querySelectorAll('.rtb-live-lead').length),1);
    report.push({kind,updates:soak,elapsedMs:Date.now()-start,worstPollMs:worst,full,pulses,over50ms:long.length,recovery:true});
    console.log(JSON.stringify(report.at(-1)));
   }
   await page.close();
  }
  assert.deepEqual(errors,[]);
 }finally{
  fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify({report,errors},null,2));
  await browser.close();
 }
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});
