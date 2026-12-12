'use strict';
// Render the campaign's own transparent logotype layer and the floor-free P4 set.
// Input: RTB event poster v6 assets directory. No generated replacement logos.
const fs=require('node:fs'), path=require('node:path'), sharp=require('sharp'), puppeteer=require('puppeteer');
const out=path.resolve(__dirname,'../public/assets/broadcast-materials');
async function main(){
 const dir=process.argv[2]; if(!dir)throw Error('Pass the existing v6 assets directory');
 const uri=name=>'data:image/png;base64,'+fs.readFileSync(path.join(dir,name+'.png')).toString('base64');
 const bg=uri('background'),plate=uri('cover');
 const browser=await puppeteer.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  const page=await browser.newPage();
  const draw=async(width,height,html)=>{
   await page.setViewport({width,height});await page.setContent('<style>*{box-sizing:border-box}body{margin:0;overflow:hidden}div,img{position:absolute}</style>'+html);
   await page.evaluate(async()=>{await Promise.all([...document.images].map(i=>i.decode()));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
   return page.screenshot({omitBackground:true});
  };
  const mark=await draw(440,128,'<svg width="0" height="0"><defs><filter id="ink" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.4 0 0 0 -0.28"/></filter></defs></svg><img style="top:-64px;left:-214px;width:856px;filter:url(#ink)" src="'+plate+'">');
  await sharp(mark).webp({lossless:true}).toFile(path.join(out,'rtb-mark.webp'));
  await sharp(path.join(dir,'background.png')).webp({quality:93}).toFile(path.join(out,'rtb-slate.webp'));
  const studio=await draw(2560,1440,`<style>
   body{background:#031423}
   .set{inset:0;overflow:hidden;background:radial-gradient(ellipse at 50% 24%,#274861,#041423 79%)}
   .wall{height:210%;width:auto;top:-43%;left:0;opacity:.72;mix-blend-mode:luminosity;mask-image:linear-gradient(90deg,#000 38%,transparent 78%)}
   .right{left:auto;right:0;transform:scaleX(-1)}
   .jamb{inset:0 0 0 auto;width:17%;background:linear-gradient(90deg,#010d17cb,#1126378c 10%,#0003);border-left:3px solid #081118;box-shadow:inset 2px 0 #7a94ae66,-5px 0 18px #0006}
   .left{transform:scaleX(-1);left:0}
   .jamb:after{content:"";position:absolute;inset:0 auto 0 16%;width:6px;background:linear-gradient(#775c37,#fbde9d 16%,#9b7147 29%,#523925 77%,#251c18);box-shadow:-1px 0 #190d05,1px 0 #ffedc1,0 0 32px #ffd38740}
   .frieze{inset:0 32%;background:linear-gradient(110deg,#0a1e31,#031423);border-inline:2px solid #000a;box-shadow:0 0 64px #0006,inset 2px 0 #65859985,inset -2px 0 #64849a3d;overflow:hidden}
   .crest{width:117%;top:18%;right:23%;mask-image:linear-gradient(90deg,transparent 38%,black 54%,black 96%,transparent),linear-gradient(transparent,black 9%,black 59%,transparent 74%);mask-composite:intersect}
   .wash{inset:0;background:radial-gradient(ellipse 18% 100% at 50% 10%,#fedb9940,transparent 77%),radial-gradient(ellipse 17% 86% at 19% 0%,#ecc5904f,transparent 83%),radial-gradient(ellipse 17% 86% at 81% 0%,#ecc5904f,transparent 83%),linear-gradient(transparent 50%,#020e19cc)}
   .light{inset:0 0 auto;height:23px;background:#091423;border-bottom:4px solid #fff7da;box-shadow:0 2px 12px #ffdf9f,0 4px 60px #ffd496b3}
   </style><div class="set"><img class="wall" src="${bg}"><img class="wall right" src="${bg}"><div class="jamb"></div><div class="jamb left"></div><div class="frieze"><img class="crest" src="${bg}"></div><div class="wash"></div><div class="light"></div></div>`);
  await sharp(studio).webp({quality:93}).toFile(path.join(out,'rtb-signal.webp'));
  await sharp(studio).resize(560).webp({quality:90}).toFile(path.join(out,'rtb-signal-preview.webp'));
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
