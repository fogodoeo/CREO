'use strict';
// Local, read-only browser regression. It renders fictional fixtures and never saves state.
// node tools/verify-broadcast-atelier-sizing.cjs [http://127.0.0.1:4498]
const fs=require('node:fs'),path=require('node:path'),puppeteer=require('puppeteer'),sharp=require('sharp');
const Themes=require('../public/broadcast-themes');
const origin=process.argv[2]||'http://127.0.0.1:4498';
if(!['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname))throw Error('Use a local fixture server only.');
const output=path.resolve(__dirname,'../outputs/broadcast-atelier-sizing');
const cases=[
 {id:'short-auto',text:'short',size:'normal'},
 {id:'long-auto',text:'long',size:'normal'},
 {id:'compact',text:'short',size:'compact'},
 {id:'wide',text:'long',size:'wide'},
 {id:'tall',text:'long',size:'tall'},
 {id:'manual-edit',text:'short',size:'normal',edit:{width:34,height:17,rightEdge:97.4,autoWidth:false}},
 {id:'manual-refresh',text:'short',size:'normal',edit:{width:34,height:17,rightEdge:97.4,autoWidth:false},refresh:true}
];
async function run(){
 fs.mkdirSync(output,{recursive:true});
 const chrome=process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 const browser=await puppeteer.launch({headless:true,...(fs.existsSync(chrome)?{executablePath:chrome}:{})});
 const page=await browser.newPage(),report={viewport:{width:1920,height:1080},cases:[],sceneBoxes:[],legacy:[],errors:[],api:[],failures:[],warnings:[]};let current='';
 await page.setViewport(report.viewport);await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);await page.setRequestInterception(true);
 page.on('request',request=>{
  const url=new URL(request.url());
  if(url.pathname.startsWith('/api/')){report.api.push({case:current,method:request.method(),url:request.url()});return request.abort();}
  return url.origin===origin||url.protocol==='data:'?request.continue():request.abort();
 });
 page.on('pageerror',error=>report.errors.push({case:current,error:error.message}));
 const settle=()=>page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
 const record=(okay,message,details)=>{if(!okay)report.failures.push({case:current,message,...details});};
 try{
  await page.goto(origin+'/auction-live.html?previewTheme=royal-lacquer&page=2',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.body.dataset.broadcastVariant==='royal-lacquer');
  await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important}'});
  for(const preset of Themes.presets.filter(p=>p.atelier)){
   for(const variant of cases){
    current=preset.id+'/'+variant.id;
    await page.evaluate(({theme,variant})=>{
     const data=CreoBroadcastAtelierPreview.data(theme,new URLSearchParams({previewCase:variant.text==='long'?'long':'normal',previewSize:variant.size}));
     if(variant.text==='short'){data.items[0].vendorName='가상업체';data.items[0].note='확인';}
     if(variant.edit)Object.assign(data.state.layoutPlacements['p2-info'],variant.edit);
     window.__atelierExpected={vendor:data.items[0].vendorName,note:data.items[0].note,lot:data.items[0].name,placement:structuredClone(data.state.layoutPlacements['p2-info'])};
     latestData=data;lastRevision='';renderIfChanged(latestData);
     if(variant.refresh){latestData=structuredClone(latestData);lastRevision='';renderIfChanged(latestData);}
    },{theme:preset.id,variant});
    await settle();
    const metric=await page.evaluate(()=>{
     const element=document.querySelector('[data-layout-slot="p2-info"]'),style=getComputedStyle(element),rect=element.getBoundingClientRect(),expected=window.__atelierExpected;
     const visible=selector=>[...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length);
     const clips=[];
     for(const text of visible('.vendor-tag,.broadcast-item-note>span,.item-inline-pill,.live-bid-name')){
      const range=document.createRange();range.selectNodeContents(text);
      const font=getComputedStyle(text),canvas=document.createElement('canvas').getContext('2d');canvas.font=[font.fontStyle,font.fontWeight,font.fontSize,font.fontFamily].join(' ');const ink=canvas.measureText(text.textContent);
      for(const line of range.getClientRects())for(let ancestor=text;ancestor&&ancestor.id!=='stage';ancestor=ancestor.parentElement){
       const css=getComputedStyle(ancestor),box=ancestor.getBoundingClientRect();
       // Range height includes font leading. Check painted ink, not the taller fallback-font line box.
       const fontHeight=ink.fontBoundingBoxAscent+ink.fontBoundingBoxDescent,scale=fontHeight?line.height/fontHeight:1,baseline=line.top+ink.fontBoundingBoxAscent*scale,inkTop=baseline-ink.actualBoundingBoxAscent*scale,inkBottom=baseline+ink.actualBoundingBoxDescent*scale;
       if((['hidden','clip','auto','scroll'].includes(css.overflowX)&&(line.left<box.left-2||line.right>box.right+2))||(['hidden','clip','auto','scroll'].includes(css.overflowY)&&(inkTop<box.top-2||inkBottom>box.bottom+2))){clips.push({text:text.textContent,ancestor:ancestor.className,range:{left:line.left,top:inkTop,right:line.right,bottom:inkBottom},box:box.toJSON()});break;}
      }
     }
     const children=visible('.item-inline-identity,.national-item-detail>.item-inline-traits,.broadcast-item-note').map(el=>({class:el.className,box:el.getBoundingClientRect().toJSON(),text:el.textContent,font:getComputedStyle(el).fontSize}));
     const manualBoxes=visible('[data-layout-slot][data-text-auto-width="0"]').map(el=>({slot:el.dataset.layoutSlot,box:el.getBoundingClientRect().toJSON(),placement:latestData.state.layoutPlacements[el.dataset.layoutSlot]}));
     return {theme:document.body.dataset.broadcastVariant,layoutTheme:document.body.dataset.broadcastTheme,atelier:document.body.dataset.broadcastAtelier,box:rect.toJSON(),expected,actualPlacement:latestData.state.layoutPlacements['p2-info'],mode:element.dataset.textAutoWidth,background:style.backgroundColor,backgroundImage:style.backgroundImage,border:style.borderWidth,shadow:style.boxShadow,overflow:style.overflow,right:style.right,note:document.querySelector('.broadcast-item-note')?.textContent||'',vendor:document.querySelector('.vendor-tag')?.textContent||'',lot:document.querySelector('.item-inline-identity h1')?.textContent||'',children,clips,manualBoxes,error:document.querySelector('#error').hidden?'':document.querySelector('#error').textContent};
    });
    metric.case=variant.id;report.cases.push(metric);
    record(metric.error==='','renderer error',{error:metric.error});
    record(metric.background==='rgba(0, 0, 0, 0)'&&metric.backgroundImage==='none'&&metric.border==='0px'&&metric.shadow==='none','P2 wrapper must remain transparent');
    record(metric.note.includes(metric.expected.note)&&metric.vendor.includes(metric.expected.vendor)&&metric.lot.includes(metric.expected.lot),'fixture text missing from rendered DOM');
    record(JSON.stringify(metric.actualPlacement)===JSON.stringify(metric.expected.placement),'renderer mutated the saved placement');
    for(const slot of metric.manualBoxes)for(const axis of ['width','height'])record(Math.abs(slot.box[axis]-report.viewport[axis]*slot.placement[axis]/100)<1.5,slot.slot+' manual '+axis+' ignored',{actual:slot.box[axis],expected:report.viewport[axis]*slot.placement[axis]/100});
    const manual=metric.expected.placement.autoWidth===false,right=manual?metric.expected.placement.rightEdge||98:98;
    record(Math.abs(metric.box.right-report.viewport.width*right/100)<1.5,'right anchor drift',{actual:metric.box.right,expected:report.viewport.width*right/100});
    if(manual){
     record(metric.mode==='0','manual sizing lost its flag');
     for(const [axis,dimension] of [['width','width'],['height','height']])record(Math.abs(metric.box[axis]-report.viewport[dimension]*metric.expected.placement[axis]/100)<1.5,'manual '+axis+' ignored',{actual:metric.box[axis],expected:report.viewport[dimension]*metric.expected.placement[axis]/100});
     if(metric.children.some(c=>c.box.bottom>metric.box.bottom+2||c.box.left<metric.box.left-2))report.warnings.push({case:current,message:'Text extends beyond an intentionally constrained manual box; wrapper must keep overflow visible.'});
    }else{
     record(metric.mode==='1','automatic sizing lost its flag');record(metric.box.width<=report.viewport.width*.46+1.5,'automatic info invaded the reserved center');
     record(metric.box.bottom<=report.viewport.height,'automatic info left the viewport');record(metric.clips.length===0,'automatic information is clipped',{clips:metric.clips});
    }
    if(variant.id==='short-auto'){
     const png=await page.screenshot({omitBackground:true}),pixels=await sharp(png).ensureAlpha().raw().toBuffer({resolveWithObject:true});
     const offset=(540*pixels.info.width+960)*4;metric.centerAlpha=pixels.data[offset+3];record(metric.centerAlpha===0,'central camera pixel is opaque',{alpha:metric.centerAlpha});
     await fs.promises.writeFile(path.join(output,preset.id+'-short.png'),png);
    }
   }
   const rows=report.cases.filter(row=>row.theme===preset.id),short=rows.find(row=>row.case==='short-auto'),long=rows.find(row=>row.case==='long-auto');
   record(long.box.height>=short.box.height,'long content reduced automatic height');
  }
  for(const scene of [1,3]){
   await page.goto(origin+'/auction-live.html?previewTheme=royal-lacquer&page='+scene,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('[data-layout-slot]'));
   await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important}'});
   for(const theme of Themes.presets.filter(p=>p.atelier)){
    current=theme.id+'/P'+scene+'-resize';
    const result=await page.evaluate(({id,scene})=>{
     const data=CreoBroadcastAtelierPreview.data(id,new URLSearchParams()),slot=scene===1?'p1-host-1':'p3-board',placement=scene===1?{x:5,y:72,width:37,height:16,fontScale:1,opacity:100,visible:true}:{x:15,y:10,width:70,height:78,fontScale:1,opacity:100,visible:true};
     data.state.layoutPlacements[slot]=placement;latestData=data;lastRevision='';renderIfChanged(data);const first=document.querySelector('[data-layout-slot="'+slot+'"]').getBoundingClientRect().toJSON();latestData=structuredClone(latestData);lastRevision='';renderIfChanged(latestData);const element=document.querySelector('[data-layout-slot="'+slot+'"]');
     return {theme:id,scene,slot,placement,actualPlacement:latestData.state.layoutPlacements[slot],first,refreshed:element.getBoundingClientRect().toJSON(),text:element.textContent};
    },{id:theme.id,scene});
    record(JSON.stringify(result.placement)===JSON.stringify(result.actualPlacement),'scene renderer changed saved dimensions');record(JSON.stringify(result.first)===JSON.stringify(result.refreshed),'scene dimensions changed after refresh');
    for(const axis of ['width','height'])record(Math.abs(result.refreshed[axis]-report.viewport[axis]*result.placement[axis]/100)<1.5,'P'+scene+' manual '+axis+' ignored',{actual:result.refreshed[axis],expected:report.viewport[axis]*result.placement[axis]/100});
    record(result.text.length>0,'resized scene lost its content');report.sceneBoxes.push(result);
   }
  }
  await page.goto(origin+'/auction-live.html?previewTheme=royal-lacquer&page=2',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('[data-layout-slot]'));await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important}'});
  // Old channels do not opt into atelier CSS and retain their prior geometry/styles.
  for(const preset of Themes.presets.filter(p=>!p.atelier)){
   current='legacy/'+preset.id;
   await page.evaluate(theme=>{const data=CreoBroadcastAtelierPreview.data('royal-lacquer',new URLSearchParams());data.channel.broadcastTheme=theme;data.channel.broadcastDefaults={};latestData=data;lastRevision='';renderIfChanged(data);},preset.id);await settle();
   const snapshot=()=>page.evaluate(()=>({atelier:document.body.dataset.broadcastAtelier||'',texts:[...document.querySelectorAll('.item-copy,.live-bidders,.ticker')].map(el=>{const css=getComputedStyle(el);return{class:el.className,text:el.textContent,box:el.getBoundingClientRect().toJSON(),background:css.backgroundColor,color:css.color,font:css.fontFamily};})}));
   const enabled=await snapshot();await page.evaluate(()=>document.querySelectorAll('link[href*="broadcast-atelier"]').forEach(link=>link.disabled=true));await settle();const disabled=await snapshot();
   record(JSON.stringify(enabled)===JSON.stringify(disabled),'atelier CSS changed an existing theme',{enabled,disabled});record(enabled.atelier==='','atelier flag leaked to an existing theme');report.legacy.push({theme:preset.id,equal:JSON.stringify(enabled)===JSON.stringify(disabled),elements:enabled.texts.length});
   await page.evaluate(()=>document.querySelectorAll('link[href*="broadcast-atelier"]').forEach(link=>link.disabled=false));
  }
  record(report.api.length===0,'preview attempted API access');record(report.errors.length===0,'browser script errors',{errors:report.errors});
 }catch(error){report.failures.push({case:current,message:error.stack});}
 finally{report.status=report.failures.length?'failed':'passed';fs.writeFileSync(path.join(output,'metrics.json'),JSON.stringify(report,null,2));await browser.close();}
 console.log(JSON.stringify({status:report.status,cases:report.cases.length,sceneBoxes:report.sceneBoxes.length,legacy:report.legacy.length,failures:report.failures.length,warnings:report.warnings.length,api:report.api.length,errors:report.errors.length,output}));
 if(report.failures.length){console.log(JSON.stringify(report.failures.slice(0,12),null,2));process.exitCode=1;}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
