'use strict';
// Actual public forms and CSS, isolated synthetic data; production APIs blocked.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),puppeteer=require('puppeteer');
const root=path.resolve(__dirname,'..'),out=path.join(root,'outputs/entry-note-review');
const date={date:'2026-12-02',regionName:'전라·충청',maxQuantityAvailable:4};
const entries=Array.from({length:4},(_,i)=>({id:i?'entry-'+i:'entry-draft',version:1,vendorId:'fixture',channelVendorId:'fixture',channelId:'clab',status:'draft',sex:'female',weight:'25',hatchDate:'2025-04-12',note:i?'':'기존 비고 '.repeat(20),photoIds:[],parents:{},code:'개체 '+(i+1)}));
const entryState={entries,events:[{id:'national-cre',name:'전국크레자랑',entriesOpen:true,status:'active'},{id:'clab',name:'씨랩',entriesOpen:true,status:'active'}],parents:[],media:[],vendor:{id:'fixture',name:'가상 업체'},ownerId:'fixture'};
const data={mode:'regional-cycle-v1',now:'2026-12-01T00:00:00Z',vendor:{id:'fixture',name:'가상 업체',region:'전라·충청'},dates:[date],reservations:[{id:'reservation',date:date.date,status:'confirmed',session:date,completed:0,entryLimit:4,entryIds:entries.map(e=>e.id),entries}],entryState};
const stub=`window.__calls=[];let recovery=null;window.EntryPreviewStore={live:true,VENDOR:'fixture',CHANNEL:'clab',token:'isolated-fixture',getState:()=>window.__fixture.entryState,read:async()=>window.__fixture.entryState,recovery:{read:()=>recovery,save:async value=>{recovery=value},clear:async()=>{recovery=null}},pageUrl:()=>'/vendor-entries.html?event=clab',send:async cmd=>{window.__calls.push(cmd);return{state:window.__fixture.entryState,result:cmd.entry.id}}};window.CreoVendorShell={mount(){},clear(){}};`;
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml'};
const evidence={cases:[],errors:[],blocked:[],writes:[]};
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{try{const url=new URL(req.url,'http://fixture');if(req.method!=='GET'){evidence.writes.push(req.url);return res.writeHead(405).end();}
 if(url.pathname==='/api/platform/vendor-bookings'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(data));}
 if(url.pathname==='/vendor-entry-api.js'){res.setHeader('Content-Type',mime['.js']);return res.end(stub);}
 if(url.pathname==='/vendor-portal-shell.js'){res.setHeader('Content-Type',mime['.js']);return res.end('window.CreoVendorShell={mount(){},clear(){}};');}
 const file=path.resolve(root,'public','.'+url.pathname);if(!file.startsWith(path.join(root,'public')+path.sep))throw Error('path');let content=fs.readFileSync(file);if(path.extname(file)==='.html')content=content.toString().replace('<head>','<head><script>window.__fixture='+JSON.stringify(data)+'</script>');res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(content);
 }catch{res.writeHead(404).end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{const page=await browser.newPage();page.on('dialog',dialog=>dialog.accept());page.on('pageerror',e=>evidence.errors.push(String(e)));await page.setRequestInterception(true);page.on('request',request=>{const url=new URL(request.url());if(url.protocol==='data:')return request.continue();if(url.origin!==base){evidence.blocked.push(request.url());return request.abort();}return request.continue();});
 for(const width of [320,390,1440])for(const kind of ['regular','national']){
 await page.setViewport({width,height:900,deviceScaleFactor:1});await page.goto(base+(kind==='national'?'/vendor-broadcast.html':'/vendor-entries.html?event=clab&section=entries&edit=example'),{waitUntil:'networkidle0'});
 if(kind==='national'){await page.click('.vendor-round-card [data-date]');await page.$eval('[data-bulk-row="0"] details',e=>e.open=true);}
 const selector=kind==='national'?'[name="note-0"]':'#entry-note';await page.waitForSelector(selector,{timeout:5000}).catch(async error=>{console.log(await page.evaluate(()=>document.body.innerText));throw error});const initial=await page.$eval(selector,e=>({value:e.value,valid:e.entryNoteField.validate().valid,hint:e.parentElement.querySelector('.entry-note-hint').textContent}));assert.equal(initial.value,entries[0].note);assert.equal(initial.valid,true);
 await page.$eval(selector,e=>{e.value='🦎'.repeat(40);e.dispatchEvent(new Event('input',{bubbles:true}));e.focus();e.setSelectionRange(e.value.length,e.value.length);});await page.keyboard.type('A');assert.equal(await page.$eval(selector,e=>Array.from(e.value).length),40);
 await page.$eval(selector,e=>{e.value='하나\n둘\n셋';e.dispatchEvent(new Event('input',{bubbles:true}));e.focus();e.setSelectionRange(e.value.length,e.value.length);});await page.keyboard.press('Enter');assert.equal(await page.$eval(selector,e=>e.value.split('\n').length),3);
 await page.$eval(selector,e=>{e.value='🦎'.repeat(41);e.dispatchEvent(new Event('input',{bubbles:true}));});await page.click(kind==='national'?'[data-action="bulk-save"]':'#save-draft');assert.equal(await page.evaluate(()=>window.__calls.length),0);
 await page.$eval(selector,e=>{e.value='릴리화이트\n부모 정보 없음';e.dispatchEvent(new Event('input',{bubbles:true}));e.scrollIntoView({block:'center'});});
 const bounds=await page.$eval(selector,e=>{const r=e.parentElement.getBoundingClientRect();return{left:r.left,right:r.right,width:innerWidth,counter:e.parentElement.querySelector('.entry-note-counter').textContent,invalid:e.getAttribute('aria-invalid'),max:e.getAttribute('maxlength')};});assert.ok(bounds.left>=0&&bounds.right<=width+1,JSON.stringify(bounds));assert.equal(bounds.invalid,null);assert.equal(bounds.max,null);
 await page.screenshot({path:path.join(out,kind+'-'+width+'.png')});evidence.cases.push({kind,width,legacy:initial,bounds});
 }
 assert.deepEqual(evidence.errors,[]);assert.deepEqual(evidence.writes,[]);evidence.status='passed';
 }finally{fs.writeFileSync(path.join(out,'evidence.json'),JSON.stringify(evidence,null,2));await browser.close();await new Promise(r=>server.close(r));}
 console.log(JSON.stringify({cases:evidence.cases.length,errors:evidence.errors,writes:evidence.writes,status:evidence.status}));
})().catch(e=>{console.error(e);process.exitCode=1;});
