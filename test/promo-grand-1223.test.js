'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const sharp=require('sharp');
const seed=require('../promo-templates.json');
const {createPromoCenter}=require('../promo-center');
const grand=seed.find(t=>t.id==='jeoncre-grand-20261223');
const panel='/promo-assets/hatch-lab-studio.png';
const poster='/promo-assets/jeoncre-grand-20261223-v1.jpg',sponsor='/promo-assets/ticket-wolssu-sponsors-v4.png';
const origin='https://creok.onrender.com';
const source=fs.readFileSync(require.resolve('../public/promo-center.js'),'utf8');
const ctx=vm.createContext({URL,location:{origin},esc:v=>String(v)});
vm.runInContext(source.slice(source.indexOf(' function imageURL('),source.indexOf('\n let state,template,')),ctx);
vm.runInContext(source.slice(source.indexOf(' function bodyHTML('),source.indexOf('\n function preview(')),ctx);

test('December 23 grand event starts with a single matching 4:5 poster and a small decodable cover',async()=>{
 assert.equal(seed.filter(t=>t.id===grand.id).length,1);
 assert.equal(grand.active,true);
 assert.equal(grand.catalogOrder,0);
 assert.equal(grand.blocks[0].src,poster);
 assert.match(grand.blocks[0].alt,/전국 크레大자랑.*12월 23일 수요일 밤 8시/);
 assert.doesNotMatch([grand.name,grand.title,grand.blocks[0].alt].join(' '),/패널|해치랩/);
 assert.equal(ctx.thumbnailImage(grand).src,poster);
 assert.equal(require('../promo-media.json')[poster],origin+poster);
 const file=path.join(__dirname,'../public',poster),thumb=file.replace('.jpg','.thumb.webp');
 for(const [p,width,height,format] of [[file,1080,1350,'jpeg'],[thumb,640,800,'webp']]){
  const meta=await sharp(p).metadata();
  assert.deepEqual([meta.width,meta.height,meta.format],[width,height,format]);
  assert.ok((await sharp(p).resize(16).raw().toBuffer()).length>0);
 }
 assert.ok(fs.statSync(thumb).size<fs.statSync(file).size/3);
});

test('sponsors stay on the banner, with only BAND and cafe links allowed in copy',()=>{
 const {normalizeTemplate}=require('../promo-center');
 const profile='https://www.instagram.com/crefamily1/';
 const links=grand.blocks.filter(b=>b.href);
 assert.deepEqual(links.map(b=>b.href),['https://band.us/n/a6a6beMe97Ucc']);
 assert.match(grand.blocks.find(b=>b.src===sponsor).alt,/실크트리 · 도도시 · 크레패밀리/);
 const make=href=>normalizeTemplate({...grand,blocks:[{type:'text',text:'크레패밀리',href}]});
 for(const good of ['https://band.us/n/link','https://cafe.naver.com/cre/12'])
  assert.equal(make(good).blocks[0].href,good);
 for(const other of [profile,profile+'?redirect=other',profile+'other','https://www.instagram.com/another/','https://www.instagram.com.example.com/crefamily1/'])
  assert.throws(()=>make(other),{status:422});
});

test('the submitted Hatch Lab logo is a compact body image, independent of the large poster and sponsor artwork',async()=>{
 const {normalizeTemplate}=require('../promo-center');
 const src=fs.readFileSync(path.join(__dirname,'../public',panel));
 assert.equal(require('node:crypto').createHash('sha256').update(src).digest('hex'),'70f57f56ab2fc4cfcb91003c0428eb9b574c2050d5d6bfc29e2226ef6ae68226');
 const meta=await sharp(src).metadata();
 assert.deepEqual([meta.width,meta.height,meta.format],[414,406,'png']);
 const normalized=normalizeTemplate({...grand,blocks:grand.blocks.map(b=>({...b,width:9999}))});
 const images=normalized.blocks.filter(b=>b.type==='image');
 assert.deepEqual(images.map(i=>i.width),[500,112,500]);
 assert.equal(images[1].copySrc,origin+panel);
 assert.equal(ctx.thumbnailImage(normalized).src,poster);
 assert.equal(normalized.blocks.findIndex(b=>b.src===panel),normalized.blocks.findIndex(b=>b.text==='특별 패널 해치랩스튜디오')+1);
});

test('grand manuscript keeps the short copy, panel, quiz and BAND link together above the sponsor and participant boards',async()=>{
 const library=await createPromoCenter({repository:{getRowsByKeys:async()=>[]}}).library();
 const t=library.templates.find(t=>t.id===grand.id);
 const original=JSON.stringify(t);
 assert.equal(t.blocks[0].copySrc,origin+poster);
 const plain=ctx.plainBody(t);
 for(const str of ['업체당 딱 한 마리','NFS','특별 패널 해치랩스튜디오','방송 중간중간 퀴즈','크레패밀리 브리딩박스','한눈팔지 마세요','12월 23일(수) 밤 8시'])assert.ok(plain.includes(str));
 assert.doesNotMatch(plain,/부울경|대구·경북|파르게|12월 [79]일|\[업체명\]|인스타|instagram|crefamily1|메이팅|배송|알림톡/);
 assert.equal(plain.split('크레패밀리').length,2);
 const copyText=plain.replace(/https?:\/\/\S+/g,'').trim();
 assert.ok(copyText.length<=165);
 assert.ok(copyText.split('\n').filter(line=>!/퀴즈|브리딩박스|한눈팔지/.test(line)).join('\n').length<=135);
 assert.ok(plain.endsWith('https://band.us/n/a6a6beMe97Ucc'));
 for(const groups of [[],['all'],['one','two']]){
  const selected=groups.map(id=>({src:'/logos-'+id+'.png',alt:id}));
  const blocks=ctx.postBlocks(t,selected);
  assert.deepEqual(Array.from(blocks.filter(b=>b.type==='image'),b=>b.src),[poster,panel,sponsor,...selected.map(i=>i.src)]);
  const join=blocks.findIndex(b=>b.href==='https://band.us/n/a6a6beMe97Ucc');
  assert.equal(blocks[join-1].text,'12월 23일(수) 밤 8시');
  assert.equal(blocks[join+1].src,sponsor);
  for(const copy of [false,true]){
   const html=ctx.bodyHTML(t,copy,selected);
   assert.equal((html.match(/<img /g)||[]).length,3+groups.length);
   assert.equal((html.match(/jeoncre-grand-20261223-v1\.jpg/g)||[]).length,1);
   assert.doesNotMatch(html,/hero-wolssu|hero-season2|\.thumb\.webp|partners-20261007/);
   assert.ok(html.indexOf(poster)<html.indexOf('업체당 딱 한 마리'));
   assert.doesNotMatch(html,/instagram|인스타|crefamily1|20261223-v2/);
   assert.equal(html.split('특별 패널 해치랩스튜디오').length,2);
   assert.equal(html.split(panel).length,2);
   assert.match(html,/hatch-lab-studio\.png"[^>]+width="112"[^>]+width:112px/);
   assert.ok(html.indexOf('특별 패널 해치랩스튜디오')<html.indexOf(panel));
   assert.ok(html.indexOf(panel)<html.indexOf('크레패밀리 브리딩박스'));
   assert.ok(html.indexOf('크레패밀리 브리딩박스')<html.indexOf('https://band.us/'));
   assert.ok(html.indexOf('https://band.us/')<html.indexOf(sponsor));
   for(const i of selected)assert.ok(html.indexOf(i.src)>html.indexOf(sponsor));
  }
 }
 assert.equal(JSON.stringify(t),original);
});

test('a previous post with the BAND link at the bottom still ends in the join link',()=>{
 const a=grand.blocks.find(b=>b.src===poster),b=grand.blocks.find(b=>b.src===sponsor),join=grand.blocks.find(b=>b.href);
 const l=ctx.postBlocks({blocks:[a,b,join]},[{src:'/logos.png',alt:'참가 업체'}]);
 assert.equal(l.at(-2).src,'/logos.png');
 assert.equal(l.at(-1).href,join.href);
});

test('an existing library gains the grand poster once, keeping operator edits and publication history',async()=>{
 const archived=seed.filter(t=>t.id!==grand.id).map(t=>({...t,active:false}));
 const previous={...archived[0],id:'regional-preview',title:'지난 지역편',active:true,version:3};
 const before={revision:42,catalogVersion:require('../promo-catalog-migration.json').version,templates:[...archived,previous],assignments:[{id:'past',templateId:previous.id,publication:{title:previous.title}}],copies:[{templateId:previous.id}],audit:[],requests:[]};
 let raw=JSON.stringify(before),writes=0;
 const repository={
  getRowsByKeys:async([key])=>[{key,value:raw}],
  compareAndSwapRows:async(key,expected,[row])=>{
   assert.equal(row.key,key);
   assert.equal(expected,raw);
   if(!writes++){const concurrent=JSON.parse(raw);concurrent.revision++;concurrent.templates.at(-1).title='지역편 수정';raw=JSON.stringify(concurrent);return false;}
   raw=row.value;
   return true;
  }
 };
 const read=async()=> (await createPromoCenter({repository}).library()).templates;
 for(let i=0;i<2;i++){
  const visible=(await read()).sort((a,b)=>(a.catalogOrder??100)-(b.catalogOrder??100));
  assert.deepEqual(visible.map(t=>t.id),[grand.id,previous.id]);
  assert.equal(visible[1].title,'지역편 수정');
 }
 const stored=JSON.parse(raw);
 assert.equal(stored.revision,44);
 assert.deepEqual(stored.assignments,before.assignments);
 assert.deepEqual(stored.copies,before.copies);
 stored.templates.find(t=>t.id===grand.id).active=false;
 raw=JSON.stringify(stored);
 assert.deepEqual((await read()).map(t=>t.id),[previous.id]);
 assert.equal(writes,2);
});

test('featured mobile heading splits at the schedule without changing the original copied title',()=>{
 const nodes=new Map(['templates','archive-templates','archive-summary','archived-templates'].map(id=>[id,{querySelectorAll:()=>[]}]));
 const card=vm.createContext({admin:false,library:true,$:id=>nodes.get(id),document:{querySelectorAll:()=>[]},state:{templates:[seed[0],grand]},imageURL:ctx.imageURL,thumbnailImage:ctx.thumbnailImage,esc:ctx.esc});
 vm.runInContext(source.slice(source.indexOf(' function renderTemplates('),source.indexOf(' function bodyHTML(')),card);
 const title=grand.title;
 card.renderTemplates();
 const html=nodes.get('templates').innerHTML;
 assert.equal((html.match(/template-featured/g)||[]).length,1);
 assert.ok(html.indexOf(grand.id)<html.indexOf(seed[0].id));
 assert.ok(html.includes(title.replace('｜','<span class="title-divider">｜</span>')));
 assert.equal(grand.title,title);
});
