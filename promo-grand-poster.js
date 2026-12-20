'use strict';
// The cover stays intact. Every region gets one or more 4:5 logo plates.
// Labels are metadata for screen readers and file names, never logo captions.
const fs=require('node:fs'),path=require('node:path');
const assets=path.join(__dirname,'public/promo-assets');
const typeFile=path.join(__dirname,'assets/promo-grand-1223/GalaSans.ttf');
const paper='#fff9e9',gold='#ffd287';
const MODE='grand-1223',revision='grand-regional-logos-v2';
const prefix='/promo-assets/jeoncre-grand-20261223-';
const release='1fc70d45a5ef9f5645a139b17c8a834fce93bfd1d25c0171ad780d4e3ab0970a';
const cover={src:prefix+'v1.jpg',title:'행사 안내',alt:'전국 크레大자랑 · 12월 23일 수요일 밤 8시 · 네이버 밴드 전국크레자랑'};
const regionSource=id=>prefix+'area-'+id+'-v2.jpg?v='+release.slice(0,12);
const closing={src:prefix+'partners-v2.jpg',title:'특별 패널과 후원사',
 alt:'특별 패널 해치랩스튜디오 · 후원 및 파트너 실크트리, 도도시, 크레패밀리 · 퀴즈 경품 크레패밀리 브리딩박스'};
const q=n=>Math.round(n*100)/100;
function lettering(){
 const fontkit=require('@pdf-lib/fontkit'),main=fontkit.create(fs.readFileSync(typeFile));
 const fonts=new Map(),cache=new Map();
 function glyph(char,w){
  const id=char+w;
  if(cache.has(id))return cache.get(id);
  if(!fonts.has(w))fonts.set(w,main.getVariation({wght:w}));
  const item=fonts.get(w).glyphForCodePoint(char.codePointAt(0));
  if(!item.id)throw Error('대자랑 글꼴에 없는 글자입니다. '+char);
  const g={item,units:main.unitsPerEm};
  cache.set(id,g);
  return g;
 }
 function text(value,cx,cy,px,w=700,color=paper,max=1010,tracking=-.045){
  const parts=[];let x=0,left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const char of Array.from(String(value).normalize('NFC').trim())){
   if(/\s/.test(char)){x+=px*.237;continue;}
   const {item,units}=glyph(char,w),s=px/units,box=item.bbox;
   if(!Number.isFinite(box.minX))continue;
   left=Math.min(left,x+s*box.minX);right=Math.max(right,x+s*box.maxX);
   top=Math.min(top,-s*box.maxY);bottom=Math.max(bottom,-s*box.minY);
   const fill=typeof color==='function'?color(char):color;
   parts.push('<path transform="translate('+q(x)+' 0) scale('+s+' -'+s+')" fill="'+fill+'" d="'+item.path.toSVG()+'"/>');
   x+=item.advanceWidth*s+tracking*px;
  }
  if(!parts.length)return '';
  const size=Math.min(1,max/(right-left)),dx=q(cx-(left+right)/2*size),dy=q(cy-(top+bottom)/2*size);
  return '<g transform="translate('+dx+' '+dy+') scale('+size+')">'+parts.join('')+'</g>';
 }
 return text;
}
const rowsPerPage=[null,[1],[2],[3],[2,2],[3,2],[3,3],[2,3,2],[3,2,3],[3,3,3],[3,4,3]];
function grid(n){
 if(!Number.isSafeInteger(n)||n<1||n>10)throw Error('포스터 한 장에 로고는 1~10개까지만 들어갑니다.');
 const rows=rowsPerPage[n];
 const result=[],dy=Math.min(963/rows.length,402);
 for(const [row,cells] of rows.entries()){
  const step=Math.min(1010/cells,n>6?323:408);
  const size=Math.min(n===10?214:n>=7?236:284,step-38,dy*.80);
  for(let i=0;i<cells;i++)result.push({
   cx:540+step*(i-(cells-1)/2),cy:687+dy*(row-(rows.length-1)/2),
   width:size,height:size
  });
 }
 return result;
}
function groups(items,regions){
 const pages=[];
 for(let i=0;i<=regions.length;i++){
  const area=i<regions.length?regions[i]:'전국 크레大자랑';
  const regional=items.filter(v=>v.logo&&(i===regions.length?
   !Number.isInteger(v.region)||v.region>=regions.length:v.region===i));
  const count=Math.ceil(regional.length/10);
  // Balance overflow (11 brands become 6 + 5, not 10 + 1).
  for(let j=0;j<count;j++){
   const list=regional.slice(Math.ceil(j*regional.length/count),Math.ceil((j+1)*regional.length/count));
   pages.push({key:revision+'-'+i+'-'+j,area,region:i,items:list,
    title:area+(count>1?' '+(j+1):''),columns:Math.max(...rowsPerPage[list.length])});
  }
 }
 return pages;
}
const backdrop=path.join(__dirname,'assets/promo-grand-1223/palace-night.png');
function background(){
 return `<defs>
  <linearGradient id="wash" x2="0" y2="1"><stop stop-color="#030813" stop-opacity=".08"/><stop offset=".4" stop-color="#081021" stop-opacity=".34"/><stop offset=".65" stop-color="#0b101d" stop-opacity=".28"/><stop offset=".87" stop-color="#100919" stop-opacity=".45"/><stop offset="1" stop-color="#050910" stop-opacity=".93"/></linearGradient>
  <linearGradient id="edge" x1="0" y1="0" x2=".43" y2="1"><stop stop-color="#fffbe6"/><stop offset=".22" stop-color="#efd5a4"/><stop offset=".48" stop-color="#a48360"/><stop offset=".73" stop-color="#573422"/><stop offset=".9" stop-color="#dea866"/><stop offset="1" stop-color="#f8dfae"/></linearGradient>
  <linearGradient id="lip" x1="0" y1="0" x2=".2" y2="1"><stop stop-color="#faf5ea"/><stop offset=".27" stop-color="#cdac73" stop-opacity=".6"/><stop offset=".57" stop-color="#4e2f17" stop-opacity=".65"/><stop offset="1" stop-color="#27190c"/></linearGradient>
  <linearGradient id="silk"><stop stop-color="#efb054" stop-opacity="0"/><stop offset=".36" stop-color="#eab668" stop-opacity=".77"/><stop offset=".5" stop-color="#fff0c0"/><stop offset=".64" stop-color="#eab668" stop-opacity=".77"/><stop offset="1" stop-color="#efb054" stop-opacity="0"/></linearGradient>
  <radialGradient id="lift"><stop stop-color="#08030b" stop-opacity=".8"/><stop offset=".58" stop-color="#05030a" stop-opacity=".63"/><stop offset="1" stop-color="#000104" stop-opacity="0"/></radialGradient>
  <radialGradient id="gleam" cx=".49" cy=".46" r=".55"><stop offset=".67" stop-color="#fff" stop-opacity="0"/><stop offset=".86" stop-color="#734823" stop-opacity=".028"/><stop offset=".97" stop-color="#41220a" stop-opacity=".17"/><stop offset="1" stop-color="#fff2d8" stop-opacity=".18"/></radialGradient>
  <linearGradient id="rim" x1=".22" y1="0" x2=".78" y2="1"><stop stop-color="#fff8d5"/><stop offset=".26" stop-color="#f6d8a2" stop-opacity=".39"/><stop offset=".48" stop-color="#513720" stop-opacity=".7"/><stop offset=".74" stop-color="#a37f52"/><stop offset=".97" stop-color="#ffebc8"/></linearGradient>
  <linearGradient id="glass" x1=".3" y1="0" x2=".55" y2="1"><stop stop-color="#fcdbab" stop-opacity=".39"/><stop offset=".4" stop-color="#1f2333" stop-opacity=".26"/><stop offset=".78" stop-color="#110e16" stop-opacity=".6"/><stop offset="1" stop-color="#dfa965" stop-opacity=".49"/></linearGradient>
  <radialGradient id="ember"><stop stop-color="#ffd194" stop-opacity=".42"/><stop offset="1" stop-color="#e39142" stop-opacity="0"/></radialGradient>
 </defs>
 <rect width="1080" height="1350" fill="url(#wash)"/>`;
}
function motif(cx,y,k){
 return '<g transform="translate('+cx+' '+y+') scale('+k+')" fill="url(#edge)"><path d="M0-10 7 0 0 10-7 0Z"/><circle cx="13" cy="0" r="1.8"/><circle cx="-13" cy="0" r="1.8"/></g>';
}
function heading(text,value,y,px,half,color=paper){
 const x=540-half;
 return '<path d="M'+(x-151)+' '+y+'l130 .05M'+(1101-x)+' '+y+'l130 .05" stroke="url(#silk)" stroke-width="1.8"/>'+
 motif(x,y,.9)+motif(1080-x,y,.9)+text(value,540,y,px,850,c=>c==='·'?gold:color,half*2-62,-.041);
}
function placement(png,cx,cy,w,h){
 return '<image x="'+q(cx-w/2)+'" y="'+q(cy-h/2)+'" width="'+q(w)+'" height="'+q(h)+'" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,'+png.toString('base64')+'"/>';
}
async function mark(buffer,options){
 const sharp=require('sharp');
 let source=sharp(buffer,{limitInputPixels:16000000}).rotate();
 if(options.crop){
  const [left,top,width,height]=options.crop;
  source=source.extract({left,top,width,height});
 }
 let input=await source.resize(640,640,{fit:'inside',withoutEnlargement:true}).png().toBuffer();
 if(options.circle){
  const mask=Buffer.from('<svg width="480" height="480"><circle cx="240" cy="240" r="240" fill="white"/></svg>');
  input=await sharp(input).resize(480,480).composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
 }
 let image=sharp(input);
 if(options.trim!==false&&!options.circle)image=image.trim({background:'#fff',threshold:15});
 const {data,info}=await image.png().toBuffer({resolveWithObject:true});
 // Estimate the extent of the artwork, including off-centre lettering.
 // A wordmark or a diagonal illustration must fit the circle at its corners.
 const ground=/^#[a-f\d]{6}$/i.test(options.squareBackground||'')?options.squareBackground:null;
 const bytes=await sharp(data).flatten({background:ground||'#fff'}).toColourspace('srgb').resize(64,64,{fit:'fill'}).removeAlpha().raw().toBuffer();
 const at=(x,y)=>bytes.subarray((y*64+x)*3,(y*64+x+1)*3);
 const corners=[at(0,0),at(62,1),at(1,62),at(62,62)];
 const median=[0,1,2].map(i=>corners.map(pixel=>pixel[i]).sort((a,b)=>a-b)[2]);
 const delta=p=>Math.max(...median.map((m,i)=>Math.abs(p[i]-m)));
 const white=median.every(c=>c>235);
 const bg=ground||(white?'#fff':'#'+Buffer.from(median).toString('hex'));
 const max=Math.max(info.width,info.height),w=info.width/max,h=info.height/max;
 let reach=1;
 for(let y=0;y<64;y++)for(let x=0;x<64;x++)if(delta(at(x,y))>44){
  reach=Math.max(reach,Math.hypot((Math.abs(x-31.5)+.5)*w/32,(Math.abs(y-31.5)+.5)*h/32));
 }
 return {data,w,h,reach,bg};
}
async function badge(buffer,{cx,cy,width,height},options,id){
 const logo=await mark(buffer,options);
 const rad=options.panel?Math.min(width,height)*.158:width/2;
 const frame=(grow,attrs,dy=0)=>'<rect x="'+q(-width/2-grow)+'" y="'+q(-height/2-grow+dy)+'" width="'+q(width+grow*2)+'" height="'+q(height+grow*2)+'" rx="'+q(rad+grow)+'" '+attrs+'/>';
 const n=Math.min(width,height);
 // Only photographs and artwork reviewed edge-to-edge can fill the frame.
 // Future uploads use the content-aware inset by default.
 const bleed=options.panel||options.bleed||options.file==='21.png'||options.file==='11.png';
 const size=bleed?Math.max(width/logo.w,height/logo.h):n*.92/logo.reach;
 const mask='mask'+id;
 return '<g transform="translate('+cx+' '+cy+')">'+
  '<ellipse cy="'+q(height*.092)+'" rx="'+q(width*.73)+'" ry="'+q(height*.68)+'" fill="url(#lift)" opacity=".94"/>'+
  '<ellipse cy="'+q(height*.63)+'" rx="'+q(width*.37)+'" ry="'+q(height*.075)+'" fill="url(#lift)" opacity=".45"/>'+
  '<ellipse cy="'+q(height*.593)+'" rx="'+q(width*.34)+'" ry="'+q(height*.052)+'" fill="url(#ember)" opacity=".62"/>'+
  frame(7.3,'fill="url(#glass)" stroke="url(#rim)" stroke-width="1.5"')+
  frame(4.3,'fill="#180e08" fill-opacity=".5"',1.8)+frame(2.8,'fill="url(#edge)"')+frame(1.35,'fill="url(#lip)"')+
  '<clipPath id="'+mask+'">'+frame(0,'')+'</clipPath><g clip-path="url(#'+mask+')">'+
  frame(0,'fill="'+logo.bg+'"')+placement(logo.data,0,0,size*logo.w,size*logo.h)+frame(0,'fill="url(#gleam)"')+'</g>'+
  frame(.45,'fill="none" stroke="url(#edge)" stroke-width="1" stroke-opacity=".75"')+'</g>';
}
async function render(group,{logoBytes,master=false}={}){
 const sharp=require('sharp'),text=lettering(),closing=group.closing;
 const layers=['<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1080 1350" width="2160" height="2700">',background()];
 const fixed=name=>fs.readFileSync(path.join(assets,name));
 const title=closing?'특별 패널':group.area;
 layers.push(heading(text,title,147,91,title.length>6?331:title.length<=2?133:title.includes('·')?234:243));
 if(closing){
  layers.push(await badge(fixed('hatch-lab-studio.png'),{cx:540,cy:398,width:345,height:339},{panel:true,trim:false},'panel'),
   heading(text,'후원 및 파트너',674,53,198),
   await badge(fixed('sponsor-silktree.jpg'),{cx:224,cy:868,width:236,height:236},{},'silk'),
   await badge(fixed('sponsor-dodosi-original.png'),{cx:540,cy:868,width:236,height:236},{},'dodosi'),
   await badge(fixed('sponsor-crefamily1.jpg'),{cx:856,cy:868,width:236,height:236},{},'fam'),
   text('방송 중 퀴즈 경품',540,1079,35,730,gold,570),
   text('크레패밀리 브리딩박스',540,1151,63,850,paper,978));
 }else{
  const cells=grid(group.items.length);
  // Limit media fetches and preserve the catalogue order.
  for(let start=0;start<group.items.length;start+=3){
   const marks=await Promise.all(group.items.slice(start,start+3).map(async(item,j)=>{
    const bytes=await logoBytes(item.logo);
    if(!bytes)throw Error('참여업체 로고를 불러오지 못했어요.');
    return badge(bytes,cells[start+j],item.logo,start+j);
   }));
   layers.push(...marks);
  }
 }
 layers.push('<rect x="65" y="1220" width="950" height="1.5" fill="url(#silk)"/>',
  placement(fixed('../assets/band-app-icon-official.png'),139,1279,56,56),
  text('전국 크레大자랑',351,1279,50,870,c=>c==='大'?gold:paper,321),
  motif(545,1279,.84),text('12월 23일 수요일 밤 8시',777,1279,42,760,gold,397),'</svg>');
 const canvas=await sharp(backdrop).resize(2160,2700).composite([{input:Buffer.from(layers.join(''))}]).removeAlpha().raw().toBuffer({resolveWithObject:true});
 const {width,height,channels}=canvas.info;
 const image=sharp(canvas.data,{raw:{width,height,channels}}).removeAlpha();
 if(master)return image.png({compressionLevel:7}).toBuffer();
 return image.resize(1080,1350).jpeg({quality:97,chromaSubsampling:'4:4:4',mozjpeg:true}).toBuffer();
}
module.exports={render,grid,groups,cover,closing,regionSource,MODE,prefix,release};
