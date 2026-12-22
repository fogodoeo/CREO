'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const National=require('./national-broadcast'),curated=require('./tools/promo-partners.json');
const ASSETS=path.join(__dirname,'public/promo-assets/partner-logos');
const VERSION='partners-layout-6-current-promotion-brands';
const Grand=require('./promo-grand-poster');
// A panelist can retain an active channel account without being advertised
// as an exhibitor. A missing region or logo alone is not a panel role.
const PANEL_ONLY_VENDOR_IDS=new Set([
 'va-1f5076c05fbd46e6a08d1228cefd6c5a', // AMJI
]);
const fail=(message,status=422)=>Object.assign(Error(message),{status});
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const curatedId=v=>v.vendorId||v.url?.match(/vendor-logos\/((?:va|nv)-[a-f0-9]+)/)?.[1];
const approved=curated.map(v=>({...v,vendorId:curatedId(v),fingerprint:hash(fs.readFileSync(path.join(ASSETS,v.file)))}));
const origins=new Set(approved.filter(v=>v.url).map(v=>new URL(v.url).origin));
if(process.env.SUPABASE_URL)origins.add(new URL(process.env.SUPABASE_URL).origin);
function storedLogoName(value){return String(value||'').match(/^\/api\/(?:broadcast-assets|media\/public\/broadcast-assets)\/vendor-logos\/([\w-][\w.-]*\.(?:webp|png|jpe?g|gif))$/i)?.[1]||'';}
function safeLogoURL(value){if(storedLogoName(value))return value;try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&origins.has(u.origin)&&/^\/storage\/v1\/object\/public\/broadcast-assets\/vendor-logos\/[\w.-]+$/.test(u.pathname)?u.href:'';}catch{return '';}}
function sameLogo(a,b){const key=value=>{const safe=safeLogoURL(value);return safe?(storedLogoName(safe)||new URL(safe).pathname.split('/').pop()):'';};return !!key(a)&&key(a)===key(b);}
function makeCatalog(vendors){
 const items=[],seen=new Set();
 // Approved promotion-only brands do not create login, booking or settlement records.
 // A later registration (including an inactive one) owns its membership and region.
 const sameName=(a,b)=>String(a||'').trim().normalize('NFKC').toLowerCase()===String(b||'').trim().normalize('NFKC').toLowerCase();
 const supplements=approved.filter(x=>x.displayOnly&&!vendors.some(v=>v.id===x.vendorId||sameName(v.name,x.name)))
  .map(x=>({id:x.vendorId,name:x.name,broadcastRegion:x.region}));
 for(const v of [...vendors,...supplements]){
  if(!v.id||seen.has(v.id)||v.active===false||v.deletedAt||PANEL_ONLY_VENDOR_IDS.has(v.id))continue;
  seen.add(v.id);
  // Once a split brand has its own record, even an inactive one, the old
  // combined registration must no longer create an extra copy of that brand.
  // Promotion-only aliases must not restore a former brand after an ownership
  // change. Keep approved registered aliases and legacy split brands intact.
  const overrides=approved.filter(x=>(x.vendorId===v.id&&(!x.displayOnly||sameName(v.name,x.name)))||(x.legacyVendorId===v.id&&!vendors.some(v=>v.id===x.vendorId))||(x.displayOnly&&sameName(v.name,x.name)));
  for(const x of overrides.length?overrides:[null]){
   const region=National.regionForVendor(v)??National.regionForVendor({broadcastRegion:x?.region});
   // Participation exclusion keeps the account/history active, but must not
   // advertise that vendor in either all-partner or regional selections.
   if(region===-1)continue;
   const useLocal=x&&(!v.logoUrl||!x.url||sameLogo(v.logoUrl,x.url)||overrides.length>1);
   const logo=useLocal?{file:x.file,crop:x.crop,circle:x.circle,squareBackground:x.squareBackground,fingerprint:x.fingerprint}:safeLogoURL(v.logoUrl)?{url:safeLogoURL(v.logoUrl)}:null;
   items.push({key:v.id+(overrides.length>1?':'+x.name:''),vendorId:v.id,name:x?.name||String(v.name||'').slice(0,80),region:Number.isInteger(region)?region:null,logo});
  }
 }
 // Keep the approved display order, including 도즈게코 first. New registrations follow.
 const rank=new Map(approved.map((x,i)=>[x.vendorId+':'+x.name,i]));
 items.sort((a,b)=>(rank.get(a.vendorId+':'+a.name)??999)-(rank.get(b.vendorId+':'+b.name)??999)||a.key.localeCompare(b.key));
 return {version:hash(JSON.stringify([VERSION,items])),items};
}
function publicCatalog(catalog){
 const items=catalog.items.map(({key,name,region,logo})=>({key,name,region,hasLogo:!!logo}));
 return {version:catalog.version,items,count:items.length,vendorCount:new Set(catalog.items.map(v=>v.vendorId)).size,regions:National.REGIONS.map((name,id)=>({id,name,count:items.filter(v=>v.region===id).length})),unassigned:items.filter(v=>v.region===null).length};
}
function selection(body){
 if(body.mode===Grand.MODE){
  if(body.regions?.length)throw fail('대자랑 포스터는 전체 지역 기준입니다.');
  return {mode:Grand.MODE,regions:[]};
 }
 if(!['all','regions'].includes(body.mode))throw fail('업체 소개 방식을 선택해 주세요.');
 if(body.mode==='all')return {mode:'all',regions:[]};
 if(!Array.isArray(body.regions)||!body.regions.length||body.regions.length>5||body.regions.some(r=>!Number.isInteger(r)||r<0||r>4))throw fail('소개할 지역을 한 곳 이상 선택해 주세요.');
 return {mode:'regions',regions:[...new Set(body.regions)].sort((a,b)=>a-b)};
}
async function logoBytes(logo,fetcher=fetch,storage){
 if(!logo)return null;
 if(logo.file)return fs.readFileSync(path.join(ASSETS,logo.file));
 let url=safeLogoURL(logo.url);if(!url)return null;
 const storedName=storedLogoName(url);
 if(storedName){
  // Resolve through the configured asset store, never fetch an arbitrary host
  // or loop back through the application's own HTTP server.
  url=await storage?.view?.('vendor-logos',storedName);
  if(!url){
   const local=await storage?.localFile?.('vendor-logos',storedName);
   if(local){if(local.stat.size>3*1024*1024)throw Error('logo size');return fs.readFileSync(local.target);}
   if(storage?.remote)url=`${storage.supabaseUrl}/storage/v1/object/public/${encodeURIComponent(storage.bucket)}/vendor-logos/${encodeURIComponent(storedName)}`;
   else throw Error('logo storage unavailable');
  }
 }
 const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(7000)});
 if(!response.ok)throw Error('logo fetch');
 if(Number(response.headers.get('content-length')||0)>3*1024*1024)throw Error('logo size');
 const chunks=[];let size=0;
 for await(const chunk of response.body){size+=chunk.length;if(size>3*1024*1024)throw Error('logo size');chunks.push(chunk);}
 return Buffer.concat(chunks);
}
function createPromoPartners({repository,vendorsFor,storage,permitsFor,render=require('./promo-partner-render').render,renderGrand=require('./promo-grand-poster').render,now=Date.now}){
 const pending=new Map();
 const catalog=async()=>makeCatalog(await vendorsFor());
 // A permit image is revocable. No contact fields in partner JSON, object
 // storage, URLs, the permanent logo cache, or responses for an old version.
 const Permits=require('./promo-permits');
 const activeReads=new Map();
 async function permitPages(current,regions){
  if(!permitsFor)return [];
  const ids=[...new Set(current.items.filter(i=>!regions.length||regions.includes(i.region)).map(i=>i.vendorId))];
  const key=JSON.stringify(ids);
  if(!activeReads.has(key))activeReads.set(key,Promise.resolve().then(()=>permitsFor(ids)).finally(()=>activeReads.delete(key)));
  const rows=await activeReads.get(key);
  if(!rows.length)return [];
  const groups=Permits.pages(rows),version=hash(JSON.stringify(['permit-v1',current.version,regions,rows]));
  const query=regions.length?'?'+regions.map(r=>'region='+r).join('&'):'';
  return groups.map((group,index)=>{
   const file='permit-'+version+'-'+(index+1)+'.png';
   const title='야생동물 영업허가 정보 '+(index+1)+' / '+groups.length;
   return {file,group,info:{src:'/api/platform/promo-library/'+file+query,title,alt:title,
     count:0,permitCount:group.length,kind:'business-permits'}};
  });
 }
 async function permitImage(filename,regions){
  const chosen=selection({mode:regions.length?'regions':'all',regions});
  const pages=await permitPages(await catalog(),chosen.regions);
  const i=pages.findIndex(p=>p.file===filename);
  if(i<0)throw fail('업체 영업 정보가 바뀌었어요. 원고를 다시 열어 주세요.',404);
  if(!pending.has(filename)){
   const task=Permits.render(pages[i].group,i+1,pages.length);
   pending.set(filename,task);
   task.finally(()=>pending.delete(filename)).catch(()=>{});
  }
  return pending.get(filename);
 }
 async function image(body){
  const permitsOnly=body.mode==='permits';
  const chosen=selection(permitsOnly?{mode:body.regions?.length?'regions':'all',regions:body.regions}:body),current=await catalog();
  if(body.catalogVersion!==current.version)throw fail('업체 명단이 변경됐어요. 최신 명단을 불러온 뒤 다시 선택해 주세요.',409);
  if(current.items.length>100)throw fail('참여업체가 많아요. 운영자에게 이미지 구성을 요청해 주세요.');
  if(permitsOnly){
   const permits=await permitPages(current,chosen.regions);
   return {mode:'permits',catalogVersion:current.version,regions:chosen.regions,count:0,
    images:permits.map(p=>p.info),permitCount:permits.reduce((sum,p)=>sum+p.group.length,0)};
  }
  const grand=chosen.mode===Grand.MODE;
  const groups=grand?Grand.groups(current.items,National.REGIONS):chosen.mode==='all'
   ?[{key:'all',title:'전국크레자랑과 함께하는 업체들',items:current.items,columns:4}]
   :chosen.regions.map(id=>({key:'region-'+id,title:National.REGIONS[id]+' 참여업체',items:current.items.filter(v=>v.region===id),columns:3}));
  const populated=groups.filter(g=>g.items.length);
  if(!populated.length)throw fail(grand?'포스터에 넣을 업체 로고가 없어요.':'선택한 지역에 등록된 참여업체가 없습니다. 다른 지역을 선택해 주세요.');
  const images=grand?[Grand.cover]:[];
  for(const group of populated){
   // Reviewed plates are valid for this exact catalogue only.
   if(grand&&current.version===Grand.release){
    images.push({src:Grand.regionSource(group.region),title:group.title,
     alt:group.title+' · '+group.items.map(item=>item.name).join(', '),count:group.items.length,columns:group.columns});
    continue;
   }
   if(!storage)throw fail('업체 이미지 저장소에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.',503);
   const id='promo-partners-'+hash(JSON.stringify([VERSION,group]));
   let stored=await repository.getRecord('national-cre','setting',id);
   if(!stored){
    if(!pending.has(id)){
     const task=(async()=>{
      const bytes=await (grand?renderGrand:render)(group,{logoBytes:logo=>logoBytes(logo,fetch,storage)});
      const name=id+'-'+crypto.randomUUID()+(grand?'.jpg':'.png');
      const saved=await storage.put('national-cre',name,bytes,grand?'image/jpeg':'image/png');
      const value={id,url:saved.url,title:group.title,names:group.items.map(v=>v.name),count:group.items.length,columns:group.columns,createdAt:now()};
      await repository.upsertRecord('national-cre','setting',value);
      return value;
     })();
     pending.set(id,task);task.finally(()=>pending.delete(id)).catch(()=>{});
    }
    stored=await pending.get(id);
   }
   images.push({src:stored.url,alt:stored.title+' · '+stored.names.join(', '),count:stored.count,columns:stored.columns,...(grand?{title:stored.title}:{})});
  }
  const shown=populated.flatMap(group=>group.items);
  const permits=await permitPages(current,chosen.regions);
  images.push(...permits.map(p=>p.info));
  if(grand)images.push(Grand.closing);
  return {catalogVersion:current.version,mode:chosen.mode,regions:chosen.regions,images,
   ...(permits.length?{permitCount:permits.reduce((sum,p)=>sum+p.group.length,0)}:{}),
   count:shown.length,vendorCount:new Set(shown.map(v=>v.vendorId)).size,...(grand?{missing:current.items.length-shown.length}:{})};
 }
 return {view:async()=>publicCatalog(await catalog()),image,permitImage};
}
module.exports={createPromoPartners,makeCatalog,publicCatalog,selection,safeLogoURL,logoBytes,curatedId};
