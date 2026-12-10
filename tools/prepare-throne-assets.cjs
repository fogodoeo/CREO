'use strict';
const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp');
const root=path.resolve(__dirname,'..'),out=path.join(root,'public/assets/clab-throne');
const source=process.env.CLAB_GENERATED_IMAGES||'C:/Users/5600x/.codex/generated_images/01a0a54b-1059-70f0-a618-4ff6e4514803';
const promo=process.env.CLAB_TEASER_ASSETS||'C:/Users/5600x/Desktop/씨랩/왕좌_은하수_티저';
async function main(){
 fs.mkdirSync(out,{recursive:true});
 const panel=path.join(source,'exec-1f695f7e-64c4-4cf1-94ee-5e0fe163429f.png');
 const crest=path.join(source,'exec-19498c0a-0902-4249-a0e8-43e9ea49b4b7.png');
 await sharp(panel).trim({threshold:18}).resize({width:1600}).webp({quality:92}).toFile(path.join(out,'forged-plate.webp'));
 const meta=await sharp(panel).metadata();
 await sharp(panel).extract({left:Math.round(meta.width*.30),top:Math.round(meta.height*.40),width:Math.round(meta.width*.40),height:Math.round(meta.height*.20)}).resize(800,200).webp({quality:88}).toFile(path.join(out,'forged-surface.webp'));
 await sharp(crest).trim({threshold:18}).resize({width:480}).webp({quality:92}).toFile(path.join(out,'seven-blade-crest.webp'));
 await sharp(path.join(source,'exec-55c411c2-c17a-48fd-b7b6-3e5af1515be5.png')).resize(1920,1080,{fit:'cover'}).webp({quality:88}).toFile(path.join(out,'throne-studio.webp'));
 await sharp(path.join(promo,'끝_은하수.png')).resize(1920,1080,{fit:'cover'}).webp({quality:85}).toFile(path.join(out,'constellation.webp'));
 console.log(await Promise.all(fs.readdirSync(out).filter(n=>n.endsWith('.webp')).map(async n=>({file:n,...await sharp(path.join(out,n)).metadata()}))));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
