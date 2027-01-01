'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),sharp=require('sharp');
const {parseHTML}=require('linkedom');
const vm=require('node:vm');
const Home=require('../public/operator-home-model'),Shell=require('../public/operator-shell-model');
const {programInfo}=require('../vendor-promo-kit');
const {broadcast,campaign}=require('../public/ong/jeoncre-20270104');
const href='/jeoncre-promo-20270104.html',id='national-cre-20270104';
const channel={id,status:'draft',name:'시즌4 서울·인천',dataAdapter:'platform',nationalRound:{date:broadcast.date,parentId:'national-cre'}};
test('Seoul campaign copies both pages and only the selected public text even inside a vendor sheet',async()=>{
 const {document}=parseHTML('<html><body><main></main></body></html>');
 const panel=document.querySelector('main');
 const u={ic:()=>'',e:s=>String(s),map:(rows,f)=>rows.map(f).join('')};
 let result;
 const clipboard={write:async ([item])=>{result=item.parts},writeText:async value=>{result=value}};
 class ClipboardItem{constructor(parts){this.parts=parts}}
 function Image(){const img=document.createElement('img');img.decode=async()=>{};return img}
 const window={OngMobile:u,ClipboardItem};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/ong/promo.js'),'utf8'),
   {window,document,location:{origin:'https://unit.test'},Image,Blob,URL,navigator:{clipboard}});
 const data={...broadcast,campaign,instagram:[{name:'견본',username:'never.auto.paste'}],
   permits:[{name:'견본',address:'예시',permitNumber:'SAMPLE',phone:'053-000-0000'}]};
 window.OngPromo.renderCampaign(panel,data,()=>true);
 await new Promise(done=>setImmediate(done));
 const fire=selector=>panel.onclick({target:panel.querySelector(selector)});
 assert.equal(panel.querySelectorAll('.kit-block').length,2);
 assert.equal(panel.querySelectorAll('[data-draft]').length,2);
 for(const [index,draft] of campaign.drafts.entries()){
   await fire('[data-draft="'+index+'"]');
   assert.equal(panel.querySelector('.kit-subject h3').textContent,draft.title);
   assert.match(panel.querySelector('.kit-subject .kit-region').textContent,/서울·인천편/);
   await fire('[data-copy=title]');assert.equal(result,draft.title);
   await fire('[data-copy=post]');
   const html=await result['text/html'].text(),text=await result['text/plain'].text();
   const nodes=parseHTML('<html><body>'+html+'</body></html>').document;
   assert.deepEqual([...nodes.querySelectorAll('img')].map(img=>img.getAttribute('src')),
      broadcast.posterPages.map(p=>'https://unit.test'+p.src));
   assert.equal(nodes.querySelectorAll('a').length,1);
   assert.equal(nodes.querySelector('a').getAttribute('href'),campaign.invite);
   assert.equal(text,[...draft.body,'전국크레자랑 밴드 바로가기\n'+campaign.invite].join('\n\n'));
   assert.doesNotMatch(html+text,/RTB|패널|never\.auto\.paste|SAMPLE|053-000-0000|김동욱|크레용 대구본점/);
   await fire('[data-copy=text]');assert.equal(result,text);
 }
 clipboard.write=async()=>{throw Error('no rich clipboard')};
 await fire('[data-copy=post]');assert.ok(result.endsWith(campaign.invite));
 assert.match(panel.querySelector('.kit-note').textContent,/글만 복사/);
});
function posterFixture(decode){
 const {document}=parseHTML('<main><div class="kit-cover"></div><div class="kit-save"></div></main>');
 const scope={OngMobile:{ic:()=>'',e:s=>s}};
 function Image(){
   const img=document.createElement('img');
   img.decode=()=>decode(img.getAttribute('src'));
   return img;
 }
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/ong/promo.js'),'utf8'),{document,Image,window:scope});
 const host=document.querySelector('main');
 return {host,show:(data=broadcast,valid=()=>true)=>scope.OngPromo.mountPoster(host,data,{name:'전국크레자랑'},valid)};
}
test('opening artwork keeps order when the second image loads first and retries only the missing original',async()=>{
 const calls=[];let release;
 const {host,show}=posterFixture(src=>{
   calls.push(src);
   if(calls.length===1)return new Promise((_,reject)=>{release=reject});
   return Promise.resolve();
 });
 const done=show();
 release(new Error('offline'));await done;
 const urls=broadcast.posterPages.map(p=>p.src);
 const second=host.querySelector('.kit-cover img');
 assert.equal(second.getAttribute('src'),urls[1]);
 host.querySelector('[data-art-retry]').onclick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,[...urls,urls[0]]);
 assert.deepEqual([...host.querySelectorAll('.kit-cover img')].map(i=>i.getAttribute('src')),urls);
 assert.equal(host.querySelectorAll('.kit-cover img')[1],second);
 assert.deepEqual([...host.querySelectorAll('.kit-save a')].map(i=>i.href),urls);
});
test('paired posters reject a duplicate or non-public path and never populate a closed sheet',async()=>{
 let valid=true;
 const {host,show}=posterFixture(()=>Promise.resolve());
 for(const src of [broadcast.poster,'https://other.invalid/vendor.jpg','/ong/private.png']){
   const pages=[broadcast.posterPages[0],{...broadcast.posterPages[1],src}];
   await assert.rejects(show({...broadcast,posterPages:pages}),/포스터/);
 }
 const pending=show(broadcast,()=>valid);valid=false;await pending;
 assert.equal(host.querySelectorAll('img,a').length,0);
});
test('single artwork on another broadcast continues to use its own download and wide preview',async()=>{
 const {host,show}=posterFixture(()=>Promise.resolve());
 const other=require('../public/ong/rtb-20270105').broadcast;
 await show(other);
 assert.equal(host.querySelector('.kit-cover').classList.contains('kit-wide'),true);
 assert.equal(host.querySelectorAll('.kit-save a').length,1);
 assert.equal(host.querySelector('.kit-save a').href,other.poster);
 assert.equal(host.querySelector('.kit-cover img').getAttribute('src'),other.poster);
});
test('Seoul opening has two separately downloadable squares, cover first across public, vendor and calendar surfaces',async()=>{
 const {document}=parseHTML(fs.readFileSync(require.resolve('../public'+href),'utf8'));
 assert.equal(broadcast.posterLayout,'pair');
 const pages=broadcast.posterPages;
 assert.equal(pages.length,2);assert.equal(pages[0].src,broadcast.poster);
 assert.notEqual(pages[0].src,pages[1].src);
 const links=[...document.querySelectorAll('#jeoncre-material a[download]')];
 assert.deepEqual(links.map(a=>a.getAttribute('href')),pages.map(p=>p.src));
 assert.notEqual(links[0].getAttribute('download'),links[1].getAttribute('download'));
 for(const [i,page] of pages.entries()){
   const meta=await sharp(require.resolve('../public'+page.src)).metadata();
   assert.deepEqual([meta.format,meta.width,meta.height],['jpeg',1800,1800]);
   assert.equal(links[i].querySelector('img').getAttribute('src'),page.src);
   assert.ok(page.src.endsWith('-0'+(i+1)+'.jpg'));
 }
 for(const side of ['width','height'])assert.equal(document.querySelector('[property="og:image:'+side+'"]').getAttribute('content'),'1800');
 assert.equal(document.querySelector('#jeoncre-material img').getAttribute('src'),broadcast.poster);
 assert.equal(document.querySelector('[property="og:image"]').getAttribute('content'),'https://creok.onrender.com'+broadcast.poster);
 assert.equal(document.querySelector('a[href^="https://band.us"]').getAttribute('href'),campaign.invite);
 assert.deepEqual(programInfo(null,broadcast.date,true),broadcast);
 assert.equal(programInfo(null,'2027-01-06',true).poster,undefined);
 assert.equal(programInfo({id:'rtb'},broadcast.date,false).poster,undefined);
 for(const draft of campaign.drafts){
   const text=draft.body.join('\n');
   assert.match(text,/1월 4일\(월\) 밤 8시/);
   assert.match(text,/서울·인천/);assert.match(text,/네이버 밴드 전국크레자랑/);
   assert.doesNotMatch(text,/RTB|대자랑|12월|일요일/);
 }
});
test('the operator can use January 4 copy without resurrecting posting assignments or leaking it across rounds',()=>{
 const s=Home.selection({channels:[channel]},[{channelId:id,familyId:'national-cre',date:broadcast.date}],id,'?channel='+id);
 assert.deepEqual(Shell.entry(s,'promo'),{key:'promo',href,scope:'round',group:'schedule',label:'전국크레자랑 홍보 원고'});
 assert.equal(Shell.frame(s,'promo'),href+'?embedded=1&adminShell=1');
 assert.equal(Shell.resolve(href,s)?.key,'promo');
 assert.equal(Shell.resolve('/promo-center.html?admin=1',s),null);
 for(const d of ['2026-12-23','2027-01-06','2027-01-20'])
    assert.equal(Shell.entry({...s,round:{...s.round,date:d}},'promo'),null);
 assert.equal(Shell.entry({...s,channel:{...channel,id:'national-cre-20270106'}},'promo'),null);
});
