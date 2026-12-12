'use strict';
// Actual vendor page and API, disposable SQLite + local photo storage only.
// No .env, production catalog, authentication account or notification provider is read.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { randomUUID } = require('node:crypto');
const { createFixture } = require('./vendor-portal-preview.cjs');
const { normalizeChannel } = require('../platform-core');
const { EntryPhotoStorage } = require('../entry-photo-storage');
const { createEntryPhotoProcessor } = require('../entry-photo-codec');

async function createPreview({port = 4342, photoPath = '', standard = false, normalizedDemo = false, launch = false} = {}) {
  const origin = 'http://127.0.0.1:' + port;
  const photoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'creo-morph-photos-'));
  const storage = new EntryPhotoStorage({localDir:photoDir, secret:'isolated-morph-photo-secret', fetchFn:async()=>{throw Error('External photo requests disabled');}});
  const f = await createFixture({origin, apiOptions:{entryPhotoStorage:storage}});
  const channel = normalizeChannel({id:launch?'rtb-20261215':standard?'rtb-preview':'fixture-legacy',name:'RTB · 로컬 검수',status:'active',dataAdapter:'platform',...(standard?{broadcastTheme:launch?'material-rtb-signal':'rtb-research',shippingDefaults:{deliverySchedule:{enabled:false,auctionDate:'2026-12-15'}}}:{})});
  await f.repository.saveCatalog([channel]);
  await f.repository.upsertRecord(channel.id,'setting',{id:'entry-policy',open:true,revision:1,...(standard&&!launch?{morphStandard:'rtb-v1'}:{})});
  await f.repository.upsertRecord(channel.id,'vendor',{id:'fixture-vendor',name:'RTB 가상 업체',active:true,phone:'01000000000',bankName:'테스트은행',bankAccount:'000000000',bankHolder:'가상 업체'});
  const link = await f.call(f.client(),'POST',`/api/platform/channels/${channel.id}/vendor-checkout-link`,{vendorId:'fixture-vendor'},{'x-creo-admin':f.secret});
  if (link.status !== 200) throw Error(link.body);
  const code = link.json().code, client = f.client();
  const query = new URLSearchParams({code,event:channel.id});
  const api = async (route, body) => {
    const response = await f.call(client,body?'POST':'GET','/api/platform/'+route+(body?'':'?'+query),body?{...body,code,event:channel.id}:undefined);
    if (response.status !== 200) throw Error(response.body);
    return response.json();
  };
  const admin=async(route,body,method='POST')=>{
    const response=await f.call(f.client(),method,'/api/platform/channels/'+channel.id+'/'+route,body,{'x-creo-admin':f.secret});
    if(response.status!==200)throw Error(response.body);return response.json();
  };
  await api('vendor-entries');
  const sharp = require('sharp');
  const source = photoPath ? fs.readFileSync(photoPath) : await sharp({create:{width:640,height:480,channels:3,background:'#e0e7df'}}).webp().toBuffer();
  const photo = await createEntryPhotoProcessor()('data:image/webp;base64,' + source.toString('base64'));
  const photoIds = [];
  for (let i=0;i<3;i++) {
    const id = randomUUID();
    await api('vendor-entries/photos',{id,image:'data:image/webp;base64,'+photo.full.toString('base64')});
    photoIds.push(id);
  }
  const parentIds = [];
  for (const [i, sex] of (standard?['male','female','unknown','unknown']:['male','female']).entries()) {
    const id = randomUUID();
    await api('vendor-entries',{type:'parent',requestId:randomUUID(),expectedVersion:0,parent:{id,name:['가상 부개체','가상 모개체','가상 동배','가상 해츨링'][i],code:['DEMO-SIRE','DEMO-DAM','DEMO-SIBLING','DEMO-HATCHLING'][i],sex,morph:i?'초초':'아잔틱',photoId:photoIds[(i+1)%3]}});
    parentIds.push(id);
  }
  const entryId = randomUUID();
  const sample=standard&&normalizedDemo
    ? {morph:'헷100 아잔틱 헷66 초초 릴리',morphSelection:{version:1,traits:{아잔틱:'het100',초초:'het66'},combos:['릴리화이트']},note:'먹이 반응 좋음\n탈피 직후 촬영'}
    : {morph:'세이블 / 아잔틱 / 66% 가능 헷 초초',note:'검수용 예시 · 실제 혈통 정보 아님'};
  await api('vendor-entries',{type:'save',requestId:randomUUID(),expectedVersion:0,entry:{id:entryId,...sample,sex:'female',weight:'28',hatchDate:'2026-01-10',photoIds:standard?[]:[photoIds[0]],sireId:parentIds[0],damId:parentIds[1],...(standard?{siblingId:parentIds[2],hatchlingId:parentIds[3]}:{})}});
  const root = path.resolve(__dirname,'../public');
  let failSave = false,failPhoto=false;
  const writes = [];
  const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml'};
  const server = http.createServer(async(req,res)=>{
    try {
      const url = new URL(req.url,origin);
      if (url.pathname === '/admin') {
        res.writeHead(303,{Location:'/vendor-entry-review.html?channel='+channel.id,'Cache-Control':'no-store'}); return res.end();
      }
      if (url.pathname === '/new') { res.writeHead(303,{Location:'/vendor-entries.html?'+query+'&section=entries&edit=example','Cache-Control':'no-store'}); return res.end(); }
      if (url.pathname === '/' || url.pathname === '/__preview') { res.writeHead(303,{Location:'/vendor-entries.html?'+query+'&section=entries'}); return res.end(); }
      if (url.pathname.startsWith('/api/')) {
        // Only the disposable review screen and its date picker use the synthetic admin.
        const current='/api/platform/channels/'+channel.id;
        if((req.method==='GET'&&['/api/platform/admin-check','/api/platform/channels',current+'/entries'].includes(url.pathname))||
          (req.method==='PUT'&&url.pathname===current+'/rtb-broadcast-date'&&req.headers.origin===origin))req.headers['x-creo-admin']=f.secret;
        if (req.method === 'POST') writes.push(url.pathname);
        if (failPhoto && req.method === 'POST' && url.pathname === '/api/platform/vendor-entries/photos') {failPhoto=false;res.writeHead(503,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'로컬 검수: 사진 업로드 실패'}));}
        if (failSave && req.method === 'POST' && url.pathname === '/api/platform/vendor-entries') { failSave=false; res.writeHead(503,{'Content-Type':'application/json'}); return res.end(JSON.stringify({error:'로컬 검수: 저장 실패. 입력은 유지됩니다.'})); }
        if (await f.api.handle(req,res,url)) return;
        res.writeHead(404); return res.end();
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {res.writeHead(405);return res.end();}
      const file = path.resolve(root,'.'+decodeURIComponent(url.pathname));
      if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {res.writeHead(404);return res.end();}
      let body = fs.readFileSync(file);
      if (path.extname(file) === '.html') body = body.toString('utf8').replace('<body class="vendor-page entry-page">','<body class="vendor-page entry-page"><div style="padding:8px 16px;text-align:center;background:#202631;color:white;font:13px/1.6 sans-serif">로컬 검수 · 가상 업체와 예시 사진 · 운영 서버에는 반영되지 않아요</div>');
      // Allow the bundled, trusted inline scripts in these local preview documents.
      const inline=['auction-live.html','vendor-checkout.html'].includes(path.basename(file))
        ? Array.from(body.toString('utf8').matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi),
            m=>m[1].trim()?" 'sha256-"+require('node:crypto').createHash('sha256').update(m[1].replace(/\r\n?/g,'\n')).digest('base64')+"'":'').join('')
        : '';
      res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'"+inline+"; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'"});res.end(body);
    } catch(error) {res.writeHead(500,{'Content-Type':'text/plain; charset=utf-8'});res.end('Local preview: '+error.message);}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  return {origin,entryId,parentIds,writes,read:()=>api('vendor-entries'),admin,failNextSave:()=>{failSave=true;},failNextPhoto:()=>{failPhoto=true;},restart:()=>f.restart(),async close(){await new Promise(resolve=>server.close(resolve));f.close();if(path.dirname(photoDir)!==path.resolve(os.tmpdir())||!path.basename(photoDir).startsWith('creo-morph-photos-'))throw Error('Unsafe cleanup');fs.rmSync(photoDir,{recursive:true,force:true});}};
}
if (require.main === module) createPreview({port:Number(process.argv.find(arg=>arg.startsWith('--port='))?.slice(7))||4342,standard:process.argv.includes('--standard'),normalizedDemo:!process.argv.includes('--legacy'),photoPath:process.argv.find(arg=>arg.startsWith('--photo='))?.slice(8)||''}).then(f=>{
  console.log(f.origin);process.on('SIGINT',()=>f.close().then(()=>process.exit(0)));
}).catch(error=>{console.error(error);process.exitCode=1;});
module.exports={createPreview};
