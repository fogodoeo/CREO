'use strict';

// Exercises the live broadcast renderer in an isolated static origin. All test state is
// injected in memory through the display-only preview provider; no API writes.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const puppeteer=require('puppeteer'),sharp=require('sharp');
const root=path.resolve(__dirname,'..'),out=path.join(root,'outputs/material-review');
const Registry=require('../public/broadcast-themes'),Atelier=require('../public/broadcast-atelier-presets');
const retainedMaterials=['graphite-glass','cinema-scarlet','daylight-air','oled-live'];
const themeFilter=process.argv.find(v=>v.startsWith('--theme='))?.slice(8);
const themes=retainedMaterials.filter(slug=>!themeFilter||slug===themeFilter).map(slug=>Registry.resolve('material-'+slug));
const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml'};
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const box=(x,y,width,height,fontScale=1)=>({x,y,width,height,fontScale,opacity:100,visible:true});
const selected=new Set([5,9,16,18]);

function installFixture(snapshot){
 let apiValue;window.__qaClock=Date.parse('2026-12-01T11:00:00Z');Date.now=()=>window.__qaClock;
 Object.defineProperty(window,'CreoBroadcastAtelierPreview',{configurable:true,get:()=>apiValue,set(api){
  apiValue={...api,data(theme,params){
   const kind=params.get('qaCase')||'normal',long=['long','manual','compact','compound'].includes(kind),page=Number(params.get('page'))||1;
   const data=kind==='actual'?structuredClone(snapshot):api.data(theme,new URLSearchParams(long?'previewCase=long':''));
   data.channel={...data.channel,id:'jjunine-20261201',name:'쭌이네 × 크레마인 · 12월 1일',shortName:'쭌이네 × 크레마인',broadcastTheme:theme,broadcastProfile:'standard'};
   if(kind==='actual'){data.state.page1BannerOn=false;data.state.page2BannerOn=false;data.state.page3BannerOn=false;data.assets=[];window.__materialFixture=structuredClone(data);return data;}
   const names=long?['쭌이네 프리미엄 크레스티드게코 브리딩 스튜디오','크레마인 열성모프 스페셜 컬렉션','오케이게코 브리딩 하우스','크레용 대구본점','샘플 업체 5','샘플 업체 6']:['쭌이네','크레마인','오케이게코','크레용 대구본점','샘플 업체 5','샘플 업체 6'];
   const s=data.state;s.hostName1=long?'쭌이네 특별 초대 진행자':'쭌이네';s.hostRole1=long?'프리미엄 크레스티드 게코 브리딩 스튜디오':'@jjunes_95';s.hostName2=long?'크레마인 열성모프 컬렉터':'크레마인';s.hostRole2='@cre_mine';
   s.page1ProgressOn=true;s.page2ParentsOn=true;s.page2VendorLogoOn=true;s.page2VendorLogoOpacity=74;s.page2PriceOn=true;s.page2PhotoOn=false;s.page3On=true;
   s.page1Ticker='열성모프 스페셜 · 쭌이네 × 크레마인';s.page2Ticker='샘플 검수 화면 · 실제 경매 및 운영 데이터 변경 없음';
   s.layoutPlacements['p2-info']={x:44,y:5,width:52,height:18,fontScale:1,opacity:100,visible:true,rightEdge:96};
   s.layoutPlacements['p2-vendor-logo']={x:87,y:41,width:10,height:18,fontScale:1,opacity:100,visible:true};
   s.layoutPlacements['p2-price']={x:4,y:42,width:24,height:12,fontScale:1,opacity:100,visible:true};
   data.items.forEach((item,index)=>{item.channelId=data.channel.id;const vendorIndex=index===0?0:index-1;item.vendorName=names[vendorIndex];item.vendorLogoUrl=vendorIndex===1?'/qa/cremine.png':'/assets/jjunine/official-logo-alpha.png';if(index)item.soldPrice=long?987654321-(index*12500):[1580000,1240000,960000,830000,650000,420000][index-1];});
   const current=data.items[0];current.startPrice=long?123456789:50000;current.note=kind==='short'?'완료':long?'부모 정보 확인 완료\n먹이 반응 좋음 · 사진과 개체 설명을 확인한 뒤 신중하게 입찰해 주세요.':'먹이 반응 좋음';
   current.attributes.parents=[{role:'sire',name:'아칸',media:[{url:'/qa/sire.png'}]},{role:'dam',name:'모 샘플',media:[{url:'/qa/dam.png'}]},{role:'sibling',name:'동배 샘플',media:[{url:'/qa/sibling.png'}]}];
   if(long)current.bidLog=[{name:'아주 긴 낙찰자 이름 검수 샘플',amount:98765.4321},{name:'두번째 입찰자 테스트',amount:87654.321},{name:'세번째 입찰자',amount:76543.21}];
   const ratioPhoto=(w,h)=>`/qa/ratio-${w}-${h}.svg`;
   if(kind==='compound'){
    current.note='부모 정보 확인 완료\n먹이 반응 좋음 · 실물 색상과 상세 사진을 확인해 주세요.\n예약 수령 및 합배송 관련 사항은 방송 후 안내합니다.';
    current.startPrice=99990000;data.pricing={bidUnitManwon:100};
    current.bidLog.push({name:'네번째 긴 이름 입찰자 샘플',amount:65432.1},{name:'마지막 다섯번째 입찰자',amount:54321});
    current.attributes.parents=[{role:'sire',name:'아칸 프리미엄 크레스티드 게코 브리딩 스튜디오 대표 종모',media:[{url:ratioPhoto(1600,900)}]}];
   }
   if(['portrait','square','photo-only'].includes(kind))current.attributes.parents=[{role:'sire',name:kind==='photo-only'?'':'아칸 프리미엄 크레스티드 게코 브리딩 스튜디오 대표 종모',media:[{url:ratioPhoto(kind==='portrait'?800:1000,kind==='portrait'?1200:1000)}]}];
   if(kind==='name-only')current.attributes.parents=[{role:'sire',name:'아칸',media:[]}];
   if(kind==='blank'){current.vendorName='   ';delete current.vendorLogoUrl;data.assets=[];current.attributes.checklist='';current.attributes.parents=[];current.note=' \n ';current.bidLog=[];current.startPrice=0;data.pricing={bidUnitManwon:0};}
   if(kind==='manual'){s.themeLayoutPlacements={[theme]:{'p2-info':{x:60,y:7,width:36,height:26,fontScale:1.25,opacity:100,visible:true,autoWidth:false,rightEdge:97.5},'p2-bidders':{x:2,y:40,width:28,height:28,fontScale:.8,opacity:100,visible:true,autoWidth:false}}};}
   if(kind==='compact')s.themeLayoutPlacements={[theme]:{'p3-board':{x:24,y:13,width:52,height:73,fontScale:.9,opacity:100,visible:true}}};
   if(kind==='empty'){data.items=[];s.activeItemId='';s.mode='standby';}
   if(kind==='missing'){delete current.vendorLogoUrl;data.assets=[];current.attributes.parents=[];current.bidLog=[];current.note='';}
   if(kind==='sold'){s.mode='sold';current.status='sold';current.soldPrice=12345678;current.winnerAlias='낙찰자 샘플';}
   if(kind==='off')s.page3On=false;
   if(kind==='opacity')s.page2BiddersOpacity=0;
   window.__materialFixture=structuredClone(data);return data;
  }};
 }});
}

async function settle(page){await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.complete?null:new Promise(r=>{i.addEventListener('load',r,{once:true});i.addEventListener('error',r,{once:true});})));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});await new Promise(r=>setTimeout(r,180));}
async function metrics(page){return page.evaluate(()=>{
 const rect=e=>{const b=e.getBoundingClientRect();return{x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom};};
 const nodes=[...document.querySelectorAll('[data-layout-slot]')],cs=e=>getComputedStyle(e),info=document.querySelector('.mob-info'),note=document.querySelector('.mob-note'),bid=document.querySelector('.mob-bids'),price=document.querySelector('.mob-price>strong');
 return {material:document.body.dataset.broadcastMaterial,variant:document.body.dataset.broadcastVariant,native:document.body.dataset.broadcastNative,error:document.querySelector('#error')?.textContent||'',bodyBg:cs(document.body).backgroundColor,sceneBg:cs(document.querySelector('.mob-scene')).backgroundColor,sceneImage:cs(document.querySelector('.mob-scene')).backgroundImage,
 slots:nodes.map(e=>({id:e.dataset.layoutSlot,...rect(e),opacity:cs(e).opacity,hidden:cs(e).display==='none'})),text:document.querySelector('#stage').textContent,
 fits:[...document.querySelectorAll('[data-native-fit]')].map(e=>{const range=document.createRange();range.selectNodeContents(e);const g=range.getBoundingClientRect(),bounds=e.closest('[data-native-fit-bounds]')||e.closest('[data-layout-slot]')||e;return{text:e.textContent,client:[e.clientWidth,e.clientHeight],scroll:[e.scrollWidth,e.scrollHeight],scale:cs(e).getPropertyValue('--native-fit-scale'),font:cs(e).fontSize,rect:rect(e),bounds:rect(bounds),glyph:{x:g.x,y:g.y,right:g.right,bottom:g.bottom}};}),
 images:[...document.querySelectorAll('#stage img')].map(e=>({src:e.getAttribute('src'),complete:e.complete,width:e.naturalWidth,height:e.naturalHeight,opacity:cs(e).opacity,fit:cs(e).objectFit,rect:rect(e)})),
 readability:[...document.querySelectorAll('.mob-lot,.mob-vendor,.mob-traits>span:not(.mat-skin),.mob-note>span,.mob-bid-name,.mob-bid-value,.mob-bids-head>small,.mob-parent figcaption strong')].map(e=>{const range=document.createRange();range.selectNodeContents(e);const g=range.getBoundingClientRect();return{text:e.textContent,class:e.className,fontPx:parseFloat(cs(e).fontSize),glyphHeight:g.height,phone480Px:parseFloat(cs(e).fontSize)/4,rect:rect(e)};}),
 info:info?{...rect(info),client:[info.clientWidth,info.clientHeight],scroll:[info.scrollWidth,info.scrollHeight]}:null,note:note?{...rect(note),text:note.textContent}:null,
 bids:bid?{background:cs(bid).backgroundColor,image:cs(bid).backgroundImage,shadow:cs(bid).boxShadow,before:{opacity:cs(bid,'::before').opacity,image:cs(bid,'::before').backgroundImage},after:{opacity:cs(bid,'::after').opacity,image:cs(bid,'::after').backgroundImage}}:null,
 parent:document.querySelector('.mob-parent figcaption')?.textContent||'',board:Boolean(document.querySelector('.mob-board')),price:price?{text:price.textContent,font:parseFloat(cs(price).fontSize)}:null};
 });}
async function transparentPixels(buffer,area){const metadata=await sharp(buffer).metadata(),right=Math.min(metadata.width,area.left+area.width),bottom=Math.min(metadata.height,area.top+area.height);area={left:Math.max(0,area.left),top:Math.max(0,area.top),width:right-Math.max(0,area.left),height:bottom-Math.max(0,area.top)};const{data,info}=await sharp(buffer).ensureAlpha().extract(area).raw().toBuffer({resolveWithObject:true});let painted=0;for(let i=3;i<data.length;i+=info.channels)if(data[i]>0)painted++;return{painted,pixels:info.width*info.height,area};}
function contrast(a,b){const lum=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((v,n,i)=>v+n*[.2126,.7152,.0722][i],0),x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
async function renderedContrast(page){
 // A whole-label sample missed a final white date digit outside an angled dark
 // surface. Audit every glyph, including text without data-native-fit.
 const targets=await page.evaluate(()=>{
  const result=[];
  for(const e of document.querySelectorAll('.mob-lot,.mob-vendor,.mob-traits>span,.mob-note>span,.mob-bid-name,.mob-bid-value,.mat-bid-term-label,.mat-bid-term-value,.mob-price>strong,.mob-ticker-copy,.mob-parent figcaption,.mat-board .mob-board-head h1,.mat-board .mob-board-context,.mat-summary-name,.mat-summary-amount,.mat-featured-label,.mat-featured-lot,.mat-featured-amount,.mat-board .mob-board-foot>span')){
   const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);
   while(walker.nextNode()){
    const node=walker.currentNode,s=getComputedStyle(node.parentElement);let offset=0;
    for(const char of node.textContent){const range=document.createRange();range.setStart(node,offset);offset+=char.length;range.setEnd(node,offset);if(!char.trim())continue;const b=range.getBoundingClientRect(),clips=[];
     for(let a=node.parentElement;a;a=a.parentElement){const c=getComputedStyle(a),r=a.getBoundingClientRect();if((['hidden','clip','scroll','auto'].includes(c.overflowX)&&(b.x<r.x-1||b.right>r.right+1))||(['hidden','clip','scroll','auto'].includes(c.overflowY)&&(b.y<r.y-1||b.bottom>r.bottom+1)))clips.push(a.className||a.tagName);}
     result.push({text:e.textContent,char,clips,color:s.color.match(/[\d.]+/g)?.map(Number),size:parseFloat(s.fontSize),weight:parseFloat(s.fontWeight),x:b.x,y:b.y,width:b.width,height:b.height});
    }
   }
  }return result;
 });
 const style=await page.addStyleTag({content:'.mob-scene,.mob-scene *{color:transparent!important;text-shadow:none!important}'});const buffer=await page.screenshot({omitBackground:true});await style.dispose();await page.evaluate(()=>[...document.querySelectorAll('style')].find(e=>e.textContent.includes('color:transparent!important;text-shadow:none!important'))?.remove());
 const{data,info}=await sharp(buffer).flatten({background:'#ffffff'}).raw().toBuffer({resolveWithObject:true});
 return targets.filter(t=>t.width>0&&t.height>0&&t.color).map(t=>{const samples=[];for(const dx of [.2,.5,.8])for(const dy of [.25,.5,.75]){const x=Math.max(0,Math.min(info.width-1,Math.round(t.x+t.width*dx))),y=Math.max(0,Math.min(info.height-1,Math.round(t.y+t.height*dy))),i=(y*info.width+x)*info.channels,bg=[data[i],data[i+1],data[i+2]];samples.push({background:bg,ratio:contrast(t.color,bg)});}return{...t,required:t.size>=24||t.size>=18.66&&t.weight>=700?3:4.5,minRatio:Math.min(...samples.map(s=>s.ratio)),samples};});
}

async function main(){
 fs.mkdirSync(out,{recursive:true});
 const sourceFile=path.join(out,'jjunine-readonly-snapshot.json');
 if(!fs.existsSync(sourceFile)||process.argv.includes('--refresh-snapshot')){const response=await fetch('https://creok.onrender.com/api/platform/channels/jjunine-20261201/broadcast?page=2');if(!response.ok)throw Error('Read-only snapshot failed: '+response.status);fs.writeFileSync(sourceFile,JSON.stringify(await response.json(),null,2));}
 const snapshot=JSON.parse(fs.readFileSync(sourceFile,'utf8')),beforeHash=sha(fs.readFileSync(sourceFile));
 const routes=new Map([['/qa/cremine.png',path.join('C:/Users/5600x/Desktop/전크자/output/stinger-logos-1080/ai-restored-v2','크레마인_AI복원_1080x1080.png')],['/qa/sire.png',path.join(root,'outputs/p2-vendor-logo-review/media/photo_sire.png')],['/qa/dam.png',path.join(root,'outputs/p2-vendor-logo-review/media/photo_dam.png')],['/qa/sibling.png',path.join(root,'outputs/p2-vendor-logo-review/media/photo_sire.png')]]);
 for(const [w,h]of [[1600,900],[800,1200],[1000,1000]]){const file=path.join(out,`ratio-${w}-${h}.svg`);fs.writeFileSync(file,`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#d4e7f0"/><rect x="12" y="12" width="${w-24}" height="${h-24}" fill="none" stroke="#14384b" stroke-width="20"/><circle cx="${w/2}" cy="${h/2}" r="${Math.min(w,h)/3}" fill="#e89635"/><text x="50%" y="52%" text-anchor="middle" font-size="${Math.min(w,h)/10}" fill="#142837">${w}:${h}</text></svg>`);routes.set(`/qa/ratio-${w}-${h}.svg`,file);}
 const server=http.createServer((req,res)=>{try{if(req.method!=='GET')throw Error('GET only');const pathname=decodeURIComponent(new URL(req.url,'http://local').pathname),file=routes.get(pathname)||path.resolve(root,'public','.'+pathname);if(!routes.has(pathname)&&!file.startsWith(path.join(root,'public')+path.sep))throw Error('Path');res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await puppeteer.launch({headless:true,executablePath:chrome,args:['--no-first-run']});const page=await browser.newPage();await page.setViewport({width:1920,height:1080,deviceScaleFactor:1});await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
 const errors=[],blocked=[],records=[],failures=[],httpErrors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))httpErrors.push({url:r.url().replace(origin,''),status:r.status()});});
 await page.setRequestInterception(true);page.on('request',r=>{const u=new URL(r.url());if(r.method()==='GET'&&u.pathname.endsWith('/pretendardvariable-dynamic-subset.min.css'))return r.respond({status:200,contentType:'text/css',body:"@font-face{font-family:'Pretendard Variable';font-weight:100 900;src:url('"+origin+"/roulette/PretendardVariable.be37ba89.woff2') format('woff2')}"});if(r.method()==='GET'&&u.origin===origin&&!u.pathname.startsWith('/api/'))return r.continue();if(u.protocol==='data:')return r.continue();blocked.push({method:r.method(),path:u.pathname});return r.abort();});
 await page.evaluateOnNewDocument(installFixture,snapshot);
 const check=(condition,label,record)=>{if(!condition)failures.push({theme:record.theme,case:record.case,page:record.page,label});};
 try{
  for(const theme of themes){
   const cases=[...([1,2,3].map(page=>({page,kind:'normal'}))),{page:2,kind:'long'},{page:2,kind:'manual'},...(selected.has(theme.conceptNumber)?[{page:1,kind:'long'},{page:3,kind:'long'},{page:3,kind:'compact'},{page:2,kind:'empty'},{page:2,kind:'missing'},{page:2,kind:'sold'},{page:3,kind:'off'},{page:2,kind:'opacity'},{page:2,kind:'short'},{page:2,kind:'actual'}]:[]),...(process.argv.includes('--extended')?['compound','portrait','square','blank','photo-only','name-only'].map(kind=>({page:2,kind})):[])].filter(c=>!process.argv.includes('--quick')||['normal','manual','opacity'].includes(c.kind));
   for(const c of cases){
    await page.goto(origin+'/auction-live.html?'+new URLSearchParams({previewTheme:theme.id,page:c.page,qaCase:c.kind}),{waitUntil:'load'});await settle(page);
    const record={theme:theme.id,number:theme.conceptNumber,case:c.kind,page:c.page,metrics:await metrics(page)},m=record.metrics;
    check(m.material===theme.material,'Material selector missing',record);check(!m.error,'Runtime error: '+m.error,record);if(c.page!==3||!m.board)check(m.sceneBg==='rgba(0, 0, 0, 0)'&&m.sceneImage==='none','P1/P2 and disabled P3 must remain transparent',record);
    check(new Set(m.slots.map(s=>s.id)).size===m.slots.length,'Duplicate slots',record);
    for(const f of m.fits)if(f.rect.width&&f.rect.height)check(f.glyph.x>=f.rect.x-3&&f.glyph.right<=f.rect.right+3&&f.glyph.y>=f.bounds.y-3&&f.glyph.bottom<=f.bounds.bottom+3,'Text overflow: '+f.text,record);
    for(const img of m.images)check(img.complete&&img.width>0,'Missing asset: '+img.src,record);
    if(c.kind==='off')check(!m.board,'P3 off still renders board',record);
    if(c.kind==='empty')check(!m.info&&!m.slots.some(s=>['p2-bidders','p2-vendor-logo','p2-parents','p2-price'].includes(s.id)),'Empty scene leaks prior content',record);
    if(c.kind==='missing')check(!m.note&&!m.slots.some(s=>['p2-vendor-logo','p2-parents'].includes(s.id)),'Missing data leaves stale decoration',record);
    if(c.kind==='blank')check(!m.note&&!m.readability.some(r=>r.class==='mob-vendor')&&!m.slots.some(s=>['p2-vendor-logo','p2-parents'].includes(s.id))&&!m.text.includes('undefined')&&!m.text.includes('null'),'Blank fields leave orphan content',record);
    if(c.kind==='name-only')check(!m.slots.some(s=>s.id==='p2-parents'),'Missing reference photo creates an empty image card',record);
    if(['compound','portrait','square','photo-only'].includes(c.kind)){const parent=m.slots.find(s=>s.id==='p2-parents'),photo=m.images.find(i=>i.src?.startsWith('/qa/ratio-'));check(Boolean(parent&&photo)&&photo.fit==='cover','Reference photo must crop inside its curved frame',record);if(parent)check(parent.x>=0&&parent.y>=0&&parent.right<=1920&&parent.bottom<=1080,'Reference photo extends outside broadcast frame',record);}
    if(c.kind==='manual'){check(Math.abs(m.info.width-691.2)<2&&Math.abs(m.info.height-280.8)<2,'Manual info width/height not preserved',record);check(Math.abs(m.info.right-1872)<2,'Manual right anchor not preserved',record);check(m.info.scroll[0]<=m.info.client[0]+2&&m.info.scroll[1]<=m.info.client[1]+2,'Manual info content overflow',record);}
    if(c.kind==='short')check(m.note&&m.note.width<m.info.width*.5,'Short note expanded to whole info width',record);
    if(c.kind==='opacity'){
     check(m.text.includes('별빛손님'),'Opacity hid live bid text',record);
     const b=m.slots.find(s=>s.id==='p2-bidders'),testStyle=await page.addStyleTag({content:'.mob-bids,.mob-bids *{color:transparent!important;text-shadow:none!important}.mob-scene>:not(.mob-bids){visibility:hidden!important}'});
     const alpha=await transparentPixels(await page.screenshot({omitBackground:true}),{left:Math.floor(b.x)-16,top:Math.floor(b.y)-16,width:Math.ceil(b.width)+32,height:Math.ceil(b.height)+32});record.opacityPaint=alpha;
     await page.evaluate(()=>[...document.querySelectorAll('style')].find(e=>e.textContent.startsWith('.mob-bids,.mob-bids *{color:transparent'))?.remove());await testStyle.dispose();check(alpha.painted===0,'Bids opacity 0 leaves decorated pixels',record);
    }
    if(c.kind==='normal'&&c.page===2){
     const compact=await page.evaluate(()=>({rank:!!document.querySelector('.mob-bid-rank'),price:!!document.querySelector('.mob-price'),amount:document.querySelector('.mob-bid-value')?.textContent,width:document.querySelector('.mob-bids')?.getBoundingClientRect().width,graph:document.querySelector('.mat-count-track')?.getAttribute('value'),names:[...document.querySelectorAll('.mob-bid-name')].map(e=>{const range=document.createRange();range.selectNodeContents(e);return range.getClientRects().length;})}));
     record.compactBids=compact;check(!compact.rank&&!compact.price,'Duplicate rank/current-price UI remains',record);check(compact.amount==='350,000원','Highest live bid is incorrect',record);check(compact.width<=1920*.22+1,'Bid block entered camera space',record);check(compact.graph==='11','Compact progress graph missing',record);check(compact.names.every(lines=>lines===1),'Short bid names must occupy one line',record);
    }
    if((c.kind==='normal'&&[2,3].includes(c.page))||(c.page===2&&['long','manual','short','compound','portrait','square','photo-only'].includes(c.kind))){record.contrast=await renderedContrast(page);for(const pair of record.contrast){check(!pair.clips.length,'Clipped glyph '+pair.char+' in '+pair.text,record);check(pair.minRatio>=pair.required,'Contrast '+pair.minRatio.toFixed(2)+' < '+pair.required+': '+pair.text+' ['+pair.char+']',record);}}
    const file=path.join(out,`${String(theme.conceptNumber).padStart(2,'0')}-${theme.material}-P${c.page}-${c.kind}.png`);const buffer=await page.screenshot({path:file,omitBackground:true});record.screenshot=file;
    if(c.page===2&&['normal','long','manual','short'].includes(c.kind)){record.camera=await transparentPixels(buffer,{left:680,top:370,width:700,height:260});check(record.camera.painted===0,'Middle camera corridor is painted',record);}
    if(c.kind==='normal'&&c.page===2){
     await page.evaluate(()=>{window.__qaScene=document.querySelector('.mob-scene');window.__qaMark=document.querySelector('.p2-vendor-mark img');window.__qaClock+=5000;renderIfChanged(latestData);});await settle(page);
     record.rotation=await page.evaluate(()=>({sceneStable:window.__qaScene===document.querySelector('.mob-scene'),logoStable:window.__qaMark===document.querySelector('.p2-vendor-mark img'),caption:document.querySelector('.mob-parent figcaption')?.textContent}));
     check(record.rotation.sceneStable&&record.rotation.logoStable&&record.rotation.caption.includes('모'),'Parent rotation recreated scene/logo or failed',record);
    }
    if(c.kind==='compound'){
     const noteData=await page.evaluate(()=>{
      const item=window.__materialFixture.items[0],checklist=CreoAuctionContract.parseChecklist(item.attributes?.checklist||item.checklist||'');
      const expected=CreoBroadcastItemNotes.itemText(item,checklist,{preserveLines:true}),pages=CreoBroadcastMaterialContent.noteLines(expected);
      return {expected,pages,clock:window.__qaClock,pageMs:CreoBroadcastMaterialContent.PAGE_MS};
     });
     record.noteRotation=[];
     for(let index=0;index<noteData.pages.length;index++){
      await page.evaluate(({clock,index,count,pageMs})=>{window.__qaClock=clock-clock%(pageMs*count)+index*pageMs;renderIfChanged(latestData);},{clock:noteData.clock,index,count:noteData.pages.length,pageMs:noteData.pageMs});await settle(page);
      const phase=await page.evaluate(()=>({text:[...document.querySelectorAll('.mob-note>span')].map(e=>e.textContent).join(''),indicator:document.querySelector('.mat-note-page')?.textContent||'',font:parseFloat(getComputedStyle(document.querySelector('.mob-note>span')).fontSize)}));
      record.noteRotation.push(phase);check(phase.text===noteData.pages.join(''),'Static note lost a sentence',record);check(phase.font>=28,'Long note shrank below readable font floor',record);
     }
     check(record.noteRotation.every(p=>p.text===noteData.pages.join('')&&!p.indicator),'Notes must remain fully visible without a page indicator',record);
     for(const row of m.readability)if(['mob-vendor','mob-bid-name','mob-bid-value'].includes(row.class))check(row.fontPx>=(row.class==='mob-bid-name'?20:28),'Compound content shrank below readable font floor: '+row.text,record);
    }
    records.push(record);
   }
   console.log('Verified '+theme.conceptNumber+' '+theme.material);
  }
  const normal=records.filter(r=>r.case==='normal');
  for(const p of [1,2,3]){const rows=normal.filter(r=>r.page===p);const tiles=await Promise.all(rows.map(async(r,i)=>({input:await sharp(r.screenshot).flatten({background:'#ebedf0'}).resize(480,270).png().toBuffer(),left:(i%4)*480,top:Math.floor(i/4)*270})));await sharp({create:{width:1920,height:Math.ceil(rows.length/4)*270,channels:3,background:'#ebedf0'}}).composite(tiles).png().toFile(path.join(out,'selected-4-P'+p+'.png'));}
  if(process.argv.includes('--publish-thumbnails')){const dir=path.join(root,'public/assets/broadcast-materials');fs.mkdirSync(dir,{recursive:true});for(const r of normal.filter(r=>r.page===2))await sharp(r.screenshot).flatten({background:'#eff0ef'}).resize(960,540).webp({quality:88}).toFile(path.join(dir,r.theme.slice(9)+'-preview.webp'));}
  check(sha(fs.readFileSync(sourceFile))===beforeHash,'Source snapshot changed',{theme:'all',page:0,case:'safety'});check(!blocked.length,'Unexpected external/API requests',{theme:'all',page:0,case:'safety'});check(!errors.length,'Browser errors',{theme:'all',page:0,case:'runtime'});check(!httpErrors.length,'HTTP asset errors',{theme:'all',page:0,case:'assets'});
  const result={createdAt:new Date().toISOString(),snapshot:{file:sourceFile,hash:beforeHash,channel:snapshot.channel?.id,itemCount:snapshot.items?.length},coverage:{themes:themes.length,renderCount:records.length,viewport:'1920×1080',fixture:'Current channel metadata with explicitly synthetic rehearsal items; actual standby also rendered with remote banners excluded',cameraCorridor:'P2 700×260 central transparent rectangle, P1/P2 transparent canvas. P3 alone has an authorized themed background when its summary is enabled.'},errors,httpErrors,blocked,failures,records};fs.writeFileSync(path.join(out,'evidence.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({renders:records.length,failures,errors,httpErrors,blocked}));if(failures.length)process.exitCode=1;
 }finally{await browser.close();await new Promise(r=>server.close(r));}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={installFixture,box};
