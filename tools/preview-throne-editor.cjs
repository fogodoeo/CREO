'use strict';
// Isolated local editor with synthetic winners. Never connects to production.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {createFixture}=require('./vendor-portal-preview.cjs'),{normalizeChannel}=require('../platform-core');
async function create(){
 const fixture=await createFixture(),id='clab-preview';
 const channel=normalizeChannel({id,name:'씨랩 P3 배치 검수',shortName:'C-LAB',status:'active',dataAdapter:'platform',broadcastProfile:'standard',broadcastTheme:'material-clab-throne'});
 await fixture.repository.saveCatalog([channel]);
 await fixture.repository.upsertRecord(id,'broadcast',{id:'state',mode:'live',activeItemId:'sample-live',page2ParentsOn:true,page2VendorLogoOn:false,page2PhotoOn:false,page2TickerOn:false,page3On:true,page3Content:'summary',page3BuyerRankingOn:true,page3VendorRankingOn:false,quizOn:false});
 await fixture.repository.upsertRecord(id,'item',{id:'sample-live',lotNumber:7,name:'A01',vendorName:'크레에이트',status:'live',startPrice:50000,attributes:{parents:[{role:'sire',name:'검수용 부 개체',media:[{url:'/assets/broadcast-materials/demo-gecko.webp'}]}]}});
 for(let n=0;n<6;n++)await fixture.repository.upsertRecord(id,'item',{id:'sample-'+n,lotNumber:n+1,name:'검수용 가상 개체',status:'sold',winnerName:['김별빛','은하수','크레별'][n%3],winnerPhone:'0100000000'+n%3,soldPrice:[500000,300000,100000,100000,50000,30000][n]});
 const root=path.resolve(__dirname,'../public');
 const server=http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname.startsWith('/api/')){req.headers['x-creo-admin']=fixture.secret;if(await fixture.api.handle(req,res,url))return;}
  const file=path.resolve(root,'.'+(url.pathname==='/'?'/platform-layout-editor.html':decodeURIComponent(url.pathname)));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
  res.writeHead(200,{'Cache-Control':'no-store','Content-Type':mime[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
 }catch(e){res.writeHead(500).end(e.message);}});
 return {server,fixture,close:async()=>{await new Promise(r=>server.close(r));await fixture.close();}};
}
module.exports={create};
if(require.main===module)create().then(app=>{app.server.listen(8768,'127.0.0.1',()=>console.log('Isolated editor http://127.0.0.1:8768/platform-layout-editor.html?channel=clab-preview&page=3'));const close=()=>app.close().finally(()=>process.exit());process.on('SIGINT',close);process.on('SIGTERM',close);}).catch(e=>{console.error(e.message);process.exitCode=1;});
