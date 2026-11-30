'use strict';
// Inspect real gallery iframe typography, including non-fit text and clipping ancestors.
const fs=require('node:fs'),path=require('node:path'),puppeteer=require('puppeteer'),sharp=require('sharp');
const destination=path.resolve(__dirname,'../outputs/material-review/gallery-clipping');
const url=process.argv.find(v=>/^https?:/.test(v))||'http://127.0.0.1:4792/broadcast-theme-gallery.html?theme=material-cinema-scarlet&page=2&previewCase=normal&previewSize=normal&key=white&background=on';
const contrast=(a,b)=>{const luminance=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0),x=luminance(a),y=luminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
async function main(){
 fs.mkdirSync(destination,{recursive:true});
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-first-run']});
 try{
  const page=await browser.newPage();await page.setViewport({width:1440,height:1200,deviceScaleFactor:1});await page.goto(url,{waitUntil:'networkidle0'});
  const handle=await page.$('#broadcast-preview'),frame=await handle.contentFrame();await frame.waitForSelector('.mob-info');await frame.evaluate(()=>document.fonts.ready);await new Promise(r=>setTimeout(r,350));
  const result=await frame.evaluate(()=>{
   const rect=b=>({x:b.x,y:b.y,right:b.right,bottom:b.bottom,width:b.width,height:b.height});
   return [...document.querySelectorAll('.mob-info *')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>{
    const range=document.createRange();range.selectNodeContents(e);const glyph=range.getBoundingClientRect(),style=getComputedStyle(e),ancestors=[];
    for(let a=e;a;a=a.parentElement){const s=getComputedStyle(a),b=a.getBoundingClientRect();ancestors.push({tag:a.tagName,class:a.className,rect:rect(b),overflowX:s.overflowX,overflowY:s.overflowY,clipPath:s.clipPath,borderRadius:s.borderRadius,transform:s.transform,padding:s.padding,clientWidth:a.clientWidth,scrollWidth:a.scrollWidth});}
    return{text:e.textContent,rect:rect(e.getBoundingClientRect()),glyph:rect(glyph),font:style.font,fontSize:style.fontSize,ancestors};
   });
  });
  const gallery=await page.evaluate(()=>{const e=document.querySelector('#broadcast-preview'),r=e.getBoundingClientRect();return{frame:{x:r.x,y:r.y,width:r.width,height:r.height},transform:getComputedStyle(document.querySelector('#native-canvas')).transform}});
  const glyphs=await frame.evaluate(()=>{
   const rows=[],walker=document.createTreeWalker(document.querySelector('.mob-info'),NodeFilter.SHOW_TEXT);
   while(walker.nextNode()){
    const node=walker.currentNode,e=node.parentElement,s=getComputedStyle(e),text=node.textContent;
    if(!text.trim())continue;
    let offset=0;
    for(const char of text){const range=document.createRange();range.setStart(node,offset);offset+=char.length;range.setEnd(node,offset);if(!char.trim())continue;const b=range.getBoundingClientRect(),clips=[];
     for(let a=e;a;a=a.parentElement){const c=getComputedStyle(a),r=a.getBoundingClientRect();if((['hidden','clip','scroll','auto'].includes(c.overflowX)&&(b.x<r.x-1||b.right>r.right+1))||(['hidden','clip','scroll','auto'].includes(c.overflowY)&&(b.y<r.y-1||b.bottom>r.bottom+1)))clips.push(a.className||a.tagName);}
     rows.push({text,char,x:b.x,y:b.y,width:b.width,height:b.height,color:s.color.match(/[\d.]+/g)?.map(Number),font:parseFloat(s.fontSize),weight:parseFloat(s.fontWeight),clips});
    }
   }return rows;
  });
  await page.screenshot({path:path.join(destination,'gallery.png'),fullPage:true});
  const mask=await frame.addStyleTag({content:'.mob-info,.mob-info *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important}'});
  const buffer=await page.screenshot({path:path.join(destination,'masked-gallery.png')});await mask.evaluate(e=>e.remove());
  const {data,info}=await sharp(buffer).removeAlpha().raw().toBuffer({resolveWithObject:true}),scale=gallery.frame.width/1920;
  const coverage=glyphs.map(g=>{const samples=[];for(const dx of [.2,.5,.8])for(const dy of [.3,.5,.7]){const x=Math.max(0,Math.min(info.width-1,Math.round(gallery.frame.x+(g.x+g.width*dx)*scale))),y=Math.max(0,Math.min(info.height-1,Math.round(gallery.frame.y+(g.y+g.height*dy)*scale))),i=(y*info.width+x)*info.channels,bg=[data[i],data[i+1],data[i+2]];samples.push({x,y,bg,contrast:contrast(g.color,bg)});}return{...g,required:g.font>=24||g.font>=18.66&&g.weight>=700?3:4.5,minRatio:Math.min(...samples.map(s=>s.contrast)),samples};});
  const failures=coverage.filter(g=>g.clips.length||g.minRatio<g.required).map(g=>({text:g.text,char:g.char,contrast:Number(g.minRatio.toFixed(2)),required:g.required,clips:g.clips}));
  const evidence={url,gallery,result,coverage,failures};
  fs.writeFileSync(path.join(destination,'metrics.json'),JSON.stringify(evidence,null,2));
  console.log(JSON.stringify({url,glyphCount:coverage.length,failures,dateCoverage:coverage.filter(r=>r.text==='2025-04-12').map(g=>({char:g.char,contrast:Number(g.minRatio.toFixed(2)),clips:g.clips}))},null,2));
  if(failures.length)process.exitCode=1;
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
