'use strict';
// Synthetic local rendering only: a long note must not stretch the vendor plate.
const assert=require('node:assert/strict'),puppeteer=require('puppeteer');
const {create}=require('./preview-throne.cjs');
async function main(){
 const server=create();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await puppeteer.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--no-first-run']});
 const page=await browser.newPage(),results=[];
 try{
  for(const width of [1920,1280]){
   await page.setViewport({width,height:width*9/16});
   await page.goto(`http://127.0.0.1:${server.address().port}/auction-live.html?previewTheme=material-clab-throne&page=2`,{waitUntil:'networkidle0'});
   await page.evaluate(()=>document.fonts.ready);
   const rows=await page.evaluate(()=>{
    const head=document.querySelector('.th-identity'),vendor=head.querySelector('.th-vendor'),lot=head.querySelector('.th-lot'),note=document.querySelector('.th-note>span');
    const read=()=>{const r=head.getBoundingClientRect(),v=vendor.getBoundingClientRect(),l=lot.getBoundingClientRect(),c=getComputedStyle(head);return{width:r.width,right:r.right,content:v.width+l.width+parseFloat(c.columnGap)+parseFloat(c.paddingLeft)+parseFloat(c.paddingRight),font:getComputedStyle(vendor).fontSize,lotFont:getComputedStyle(lot).fontSize,lotLines:(()=>{const range=document.createRange();range.selectNodeContents(lot);return range.getClientRects().length;})()};};
    vendor.textContent='셀렙';const short=read();
    note.textContent='부모 계보와 자세한 개체 설명이 길어져도 업체명 상자는 글자에 맞게 유지됩니다.';const longNote=read();
    vendor.textContent='크레용 대구본점';const longVendor=read();
    vendor.textContent='셀렙';const restored=read();
    return{short,longNote,longVendor,restored};
   });
   const near=(a,b)=>assert.ok(Math.abs(a-b)<2,`${a} != ${b}`);
   for(const row of Object.values(rows)){near(row.width,row.content);assert.equal(row.font,rows.short.font);assert.equal(row.lotFont,rows.short.lotFont);assert.equal(row.lotLines,1);near(row.right,rows.short.right);}
   near(rows.short.width,rows.longNote.width);near(rows.short.width,rows.restored.width);assert.ok(rows.longVendor.width>rows.short.width+40*width/1920);
   results.push({viewport:width,...rows});
  }
  console.log(JSON.stringify({passed:true,results},null,2));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
