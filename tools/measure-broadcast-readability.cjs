'use strict';
const fs=require('node:fs'),path=require('node:path'),puppeteer=require('puppeteer');
const origin='http://127.0.0.1:4792',out=path.resolve(__dirname,'../outputs/material-review/readability');
async function main(){
 fs.mkdirSync(out,{recursive:true});
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}),rows=[];
 try{
  const page=await browser.newPage();await page.setViewport({width:1920,height:1080});await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.setRequestInterception(true);page.on('request',r=>{if(r.url().includes('pretendardvariable-dynamic-subset.min.css'))return r.respond({status:200,contentType:'text/css',body:"@font-face{font-family:'Pretendard Variable';font-weight:100 900;src:url('"+origin+"/roulette/PretendardVariable.be37ba89.woff2') format('woff2')}"});return r.continue();});
  for(const theme of ['national-stage','material-cinema-scarlet']){
   await page.goto(origin+'/auction-live.html?'+new URLSearchParams({previewTheme:theme,page:'2',previewCase:'normal'}),{waitUntil:'load'});
   await page.evaluate(async()=>{await document.fonts.ready;const d=structuredClone(latestData),i=d.items[0];i.vendorName='쭌이네';i.note='먹이 반응 좋음';i.attributes.parents=[{role:'sire',name:'아칸',media:[{url:'/assets/broadcast-materials/demo-gecko.webp'}]}];d.state.page2ParentsOn=true;render(d);});await new Promise(r=>setTimeout(r,350));
   const data=await page.evaluate(()=>{
    const rules={lot:'.mob-lot,.item-inline-identity h1',vendor:'.mob-vendor,.item-inline-identity .vendor-tag',traits:'.mob-traits>span:not(.mat-skin),.item-inline-pill',note:'.mob-note>span,.broadcast-item-note>span',bidder:'.mob-bid-name,.live-bid-name',bidValue:'.mob-bid-value,.live-bid-amount',price:'.mob-price>strong,.price>b',bidHint:'.mob-bids-head>small,.live-bid-pricing',parent:'.mob-parent figcaption,.parent-caption'};
    const records={};
    for(const [key,selector]of Object.entries(rules))records[key]=[...document.querySelectorAll(selector)].slice(0,key==='traits'?4:1).map(e=>{const s=getComputedStyle(e),r=document.createRange();r.selectNodeContents(e);const b=r.getBoundingClientRect();return{text:e.textContent,fontPx:parseFloat(s.fontSize),glyphWidth:b.width,glyphHeight:b.height,fit:s.getPropertyValue('--native-fit-scale'),infoFit:s.getPropertyValue('--mat-info-fit'),box:{w:e.clientWidth,h:e.clientHeight}};});
    const slot=document.querySelector('[data-layout-slot="p2-info"]');return{records,infoSlot:slot?{width:slot.clientWidth,height:slot.clientHeight,style:slot.getAttribute('style')}:null};
   });rows.push({theme,...data});await page.screenshot({path:path.join(out,theme+'.png'),omitBackground:true});
  }
  fs.writeFileSync(path.join(out,'comparison.json'),JSON.stringify(rows,null,2));console.log(JSON.stringify(rows,null,2));
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
