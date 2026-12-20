'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp');
const Grand=require('../promo-grand-poster');
const {createPromoPartners,selection}=require('../promo-partners');
const {REGIONS}=require('../national-broadcast');
const Client=require('../public/promo-grand-download');
const {zip}=require('../public/promo-image-bundle');
const template=require('../promo-templates.json').find(t=>t.id==='jeoncre-grand-20261223');
const local=src=>path.join(__dirname,'../public',src);
const posterOrigin='https://preview.example';
const counts=[9,10,9,10,9];
const signal=()=>new AbortController().signal;
function pack(version='example'){
 return {mode:Grand.MODE,catalogVersion:version,count:47,missing:0,images:[
  Grand.cover,...REGIONS.map((title,id)=>({src:Grand.regionSource(id),title,count:counts[id]})),Grand.closing
 ]};
}
test('poster grids stay within the artwork and keep whitespace even for nine and ten marks',()=>{
 for(let n=1;n<=10;n++){
  const layout=Grand.grid(n);
  assert.equal(layout.length,n);
  const rows=new Map();
  for(const [i,a] of layout.entries()){
   rows.set(a.cy,(rows.get(a.cy)||0)+1);
   assert.ok(a.cx-a.width/2>=23&&a.cx+a.width/2<=1057);
   assert.ok(a.cy-a.height/2>=152&&a.cy+a.height/2<=1254);
   for(const b of layout.slice(i+1)){
    assert.ok(Math.abs(a.cx-b.cx)>=(a.width+b.width)/2+20||
     Math.abs(a.cy-b.cy)>=(a.height+b.height)/2+20);
   }
  }
  if(n>=9)assert.deepEqual([...rows.values()],[3,n-6,3]);
 }
 for(const n of [0,11,2.1])assert.throws(()=>Grand.grid(n),/1~10/);
});
test('regional overflow splits evenly, includes every mark once, preserves order and skips missing marks',()=>{
 for(let n=1;n<=100;n++){
  const items=Array.from({length:n},(_,i)=>({region:1,logo:{},name:'업체'+i}));
  const pages=Grand.groups(items,REGIONS);
  assert.deepEqual(pages.flatMap(g=>g.items),items);
  const sizes=pages.map(p=>p.items.length);
  assert.ok(Math.max(...sizes)<=10&&Math.max(...sizes)-Math.min(...sizes)<=1);
  assert.equal(new Set(pages.map(p=>p.key)).size,pages.length);
  if(n===11)assert.deepEqual(sizes,[6,5]);
 }
 const groups=Grand.groups([{region:2,logo:null},{region:null,logo:{}},{region:0,logo:{}},{region:-1,logo:{}}],REGIONS);
 assert.deepEqual(groups.map(p=>p.title),[REGIONS[0],'전국 크레大자랑']);
 assert.throws(()=>selection({mode:Grand.MODE,regions:[0]}),/전체 지역/);
});
test('regional images contain logos only. Changing a vendor caption does not change any pixels',async()=>{
 const bytes=fs.readFileSync(local('/assets/band-app-icon-official.png'));
 const build=(name,logoBytes)=>Grand.render({area:REGIONS[1],items:[{name,logo:{}}]},{logoBytes});
 const original=await build('첫 업체',async()=>bytes);
 const renamed=await build('글자가아주많은새이름',async()=>bytes);
 assert.ok(original.equals(renamed));
 const info=await sharp(original).metadata();
 assert.deepEqual([info.width,info.height,info.format],[1080,1350,'jpeg']);
 await assert.rejects(build('빈 이미지',async()=>null),/로고/);
});
test('a wide logo fits the gold rim, keeps both ends and renders the night plate without channel clipping',async()=>{
 const bytes=Buffer.from('<svg width="600" height="180" xmlns="http://www.w3.org/2000/svg">'+
  '<rect width="600" height="180" fill="white"/><rect y="80" width="600" height="20" fill="#101113"/>'+
  '<rect width="60" height="65" fill="#ed1826"/><rect x="540" y="115" width="60" height="65" fill="#1937ed"/></svg>');
 const jpeg=await Grand.render({area:REGIONS[0],items:[{logo:{}}]},{logoBytes:async()=>bytes});
 const {cx,cy,width}=Grand.grid(1)[0];
 const image=await sharp(jpeg).removeAlpha().raw().toBuffer();
 const pixel=(x,y)=>image.subarray((1080*y+x)*3,(1080*y+x)*3+3);
 const sky=pixel(494,272);
 assert.ok(sky.every(v=>v<65)&&sky[2]>sky[0]);
 let red=0,blue=0;
 for(let v=-65;v<=65;v++)for(let u=-width/2;u<=width/2;u++){
  const [r,g,b]=pixel(cx+u,cy+v);
  if(u<-90&&v<0&&r>183&&g<60&&b<80)red++;
  if(u>90&&v>0&&b>180&&r<65&&g<95)blue++;
 }
 assert.ok(red>390&&blue>390,'Both diagonal ends of the wordmark must stay visible');
});
function fixture(){
 const records=new Map(),renders=[],stored=[];
 const vendors=require('../tools/promo-partners.json').filter(x=>x.displayOnly)
  .map(x=>({id:x.vendorId,name:x.name,active:false}));
 const mark=i=>'/api/broadcast-assets/vendor-logos/brand-'+i+'.webp';
 for(const [i,area] of REGIONS.entries())vendors.push({id:'test-'+i,name:'상호'+i,broadcastRegion:area,logoUrl:mark(i)});
 vendors.push({id:'blank',name:'로고 미등록',broadcastRegion:REGIONS[0]},
  {id:'va-1f5076c05fbd46e6a08d1228cefd6c5a',name:'AMJI',broadcastRegion:REGIONS[1],logoUrl:mark(8)});
 const options={
  vendorsFor:async()=>vendors,
  repository:{
   getRecord:async(c,k,id)=>records.get(id),
   upsertRecord:async(c,k,record)=>{records.set(record.id,record);}
  },
  storage:{put:async(c,file,data,type)=>{
   assert.equal(type,file.endsWith('.jpg')?'image/jpeg':'image/png');
   stored.push(data.toString());
   return {url:'/api/broadcast-assets/'+c+'/'+file};
  }},
  renderGrand:async g=>{renders.push(g.key);return Buffer.from(g.title);},
  render:async g=>Buffer.from('기존 '+g.title)
 };
 return {vendors,options,renders,stored,mark};
}
test('gallery suppresses AMJI and empty logos, coalesces concurrent requests, refreshes on a logo change and isolates ordinary boards',async()=>{
 const f=fixture(),api=createPromoPartners(f.options),state=await api.view();
 const req={mode:Grand.MODE,catalogVersion:state.version};
 const [first,second]=await Promise.all([api.image(req),api.image(req)]);
 assert.deepEqual(first,second);
 assert.equal(first.missing,1);
 assert.equal(first.count,5);
 assert.equal(first.images.length,7);
 assert.deepEqual(first.images[0],Grand.cover);
 assert.deepEqual(first.images.at(-1),Grand.closing);
 assert.deepEqual(first.images.slice(1,-1).map(s=>s.title),REGIONS);
 assert.ok(first.images.slice(1,-1).every(s=>s.src.endsWith('.jpg')));
 assert.doesNotMatch(JSON.stringify(first),/AMJI|로고 미등록/);
 assert.match(first.images[1].alt,/상호0/);
 assert.deepEqual(f.stored,REGIONS);
 assert.deepEqual(await createPromoPartners(f.options).image(req),first);
 assert.equal(f.renders.length,5);
 const ordinary=await api.image({...req,mode:'regions',regions:[1]});
 assert.equal(ordinary.images.length,1);
 assert.notEqual(ordinary.images[0].src,first.images[2].src);
 assert.match(ordinary.images[0].src,/\.png$/);
 f.vendors.find(v=>v.id==='test-1').logoUrl=f.mark(21);
 await assert.rejects(api.image(req),{status:409});
 const refreshed=await api.image({...req,catalogVersion:(await api.view()).version});
 assert.notEqual(first.images[2].src,refreshed.images[2].src);
 assert.equal(first.images[1].src,refreshed.images[1].src);
 assert.equal(f.renders.length,6);
});
test('a failed upload can be retried and never caches a partial regional release',async()=>{
 const f=fixture(),put=f.options.storage.put;
 let count=0;
 f.options.storage.put=async(...args)=>{if(++count===2)throw Error('storage offline');return put(...args);};
 const api=createPromoPartners(f.options),req={mode:Grand.MODE,catalogVersion:(await api.view()).version};
 await assert.rejects(api.image(req),/offline/);
 assert.equal((await api.image(req)).images.length,7);
 assert.deepEqual(f.stored,REGIONS);
 assert.equal(f.renders.length,6);
});
test('the library refreshes a stale catalogue once and rejects an archived, partial or unrelated set',async()=>{
 const current={templates:[template],partners:{version:'new',count:47}};
 let tries=0;
 const again=()=>Object.assign(Error('stale'),{status:409});
 const fresh=await Client.catalogue(async req=>{
  if(!req)return current;
  assert.equal(req.mode,Grand.MODE);
  if(++tries===1)throw again();
  return pack(req.catalogVersion);
 },signal());
 assert.deepEqual(fresh,pack('new'));
 assert.equal(tries,2);
 await assert.rejects(Client.catalogue(async req=>{if(req)throw again();return current;},signal()),{status:409});
 await assert.rejects(Client.catalogue(async()=>({...current,templates:[{...template,active:false}]}),signal()),/원고/);
 for(const bad of [pack('old'),{...fresh,images:fresh.images.slice(1,6)},{...fresh,mode:'all'}]){
  await assert.rejects(Client.catalogue(async req=>req?bad:current,signal()),/모두/);
 }
});
test('regional links refresh with the reviewed catalogue and both Gyeonggi editions show the GRRR line logo',async()=>{
 const link=new URL(Grand.regionSource(1),posterOrigin);
 assert.equal(link.searchParams.get('v'),Grand.release.slice(0,12));
 // Ninth of ten logos. The old profile photo was dark across the whole badge.
 const {cx,cy}=Grand.grid(10)[8];
 for(const [src,y] of [[link.pathname,cy],[Grand.prefix+'area-1-v1.png',1057]]){
  const logo=await sharp(local(src)).extract({left:cx-80,top:y-56,width:160,height:114})
   .flatten({background:'#fff'}).greyscale().raw().toBuffer();
  assert.ok(logo.filter(v=>v>230).length>logo.length*.65,'white field in '+src);
  assert.ok(logo.filter(v=>v<128).length>logo.length*.035,'black artwork in '+src);
 }
});
test('seven approved print assets are 4:5, named in upload order and usable in one ZIP',async()=>{
 const fetcher=async(url,options)=>{
  assert.equal(options.credentials,'omit');
  return new Response(fs.readFileSync(local(new URL(url).pathname)));
 };
 const files=await Client.prepare(pack(),signal(),fetcher,posterOrigin);
 assert.equal(files.length,7);
 assert.deepEqual(files.map(f=>f.name),['01_행사_안내.jpg',...REGIONS.map((r,i)=>'0'+(i+2)+'_'+r+'.jpg'),'07_특별_패널과_후원사.jpg']);
 for(const f of files){
  const m=await sharp(f.bytes).metadata();
  assert.deepEqual([m.width,m.height,m.format,m.chromaSubsampling],[1080,1350,'jpeg','4:4:4']);
 }
 const archive=zip(files);
 assert.equal(archive.type,'application/zip');
 assert.ok(archive.size>files.reduce((n,f)=>n+f.bytes.length,0));
});
test('never offer an incomplete ZIP on third-party links, lost requests, invalid bytes or cancellation',async()=>{
 const rogue=pack();
 rogue.images[2]={...rogue.images[2],src:'https://other.example'+rogue.images[2].src};
 const fetcher=async url=>{assert.equal(new URL(url).origin,posterOrigin);return new Response(fs.readFileSync(local(new URL(url).pathname)));};
 await assert.rejects(Client.prepare(rogue,signal(),fetcher,posterOrigin),/모두/);
 for(const bad of [()=>new Response('',{status:502}),()=>new Response('not an image response')]){
  await assert.rejects(Client.prepare(pack(),signal(),async url=>url.includes('area-3')?bad():fetcher(url),posterOrigin),/모두/);
 }
 const cancel=new AbortController();
 cancel.abort();
 await assert.rejects(Client.prepare(pack(),cancel.signal,fetcher,posterOrigin),{name:'AbortError'});
});
