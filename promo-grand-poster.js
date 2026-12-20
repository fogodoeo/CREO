'use strict';
// The cover stays intact. Every region gets one or more 4:5 logo plates.
// Labels are metadata for screen readers and file names, never logo captions.
const fs=require('node:fs'),path=require('node:path');
const assets=path.join(__dirname,'public/promo-assets');
const typeFile=path.join(__dirname,'assets/promo-grand-1223/GalaSans.ttf');
const scale=2;
const paper='#fff9e9',gold='#ffd287',ink='#131e28',bronze='#77512c';
const MODE='grand-1223',revision='grand-regional-logos-v1';
const prefix='/promo-assets/jeoncre-grand-20261223-';
const release='fc44ba53d39876ff7b031c12432e7eef0bca9d5fcbf60c72a9e196e40323b52f';
const cover={src:prefix+'v1.jpg',title:'행사 안내',alt:'전국 크레大자랑 · 12월 23일 수요일 밤 8시 · 네이버 밴드 전국크레자랑'};
const closing={src:prefix+'partners-v1.png',title:'특별 패널과 후원사',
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
 function text(value,cx,cy,px,w=700,color=ink,max=1010,tracking=-.045){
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
 const result=[],dy=Math.min(1065/rows.length,422);
 for(const [row,cells] of rows.entries()){
  const step=Math.min(1014/cells,n>6?334:408);
  const size=Math.min(n===10?220:n>=7?236:284,step-42,dy*.71);
  for(let i=0;i<cells;i++)result.push({
   cx:540+step*(i-(cells-1)/2),cy:702+dy*(row-(rows.length-1)/2),
   width:Math.min(step-36,size*1.28),height:size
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
function star(x,y,r){
 return '<path transform="translate('+x+' '+y+') scale('+r+')" d="M0-1Q.1-.1 1 0Q.1.1 0 1Q-.1.1-1 0Q-.1-.1 0-1" fill="#ffe2a9"/>';
}
function ornaments(){
 let ticks='',stars='',windows='';
 for(let k=0;k<56;k++){
  const long=k%4===0,len=long?120:63+(31*k)%48;
  ticks+='<path transform="rotate('+q(360/56*k)+')" d="M0 -'+(len*.3)+'L0 -'+len+'" stroke="#ffcd78" stroke-width="'+(long?1.6:.85)+'" stroke-dasharray="2.5 2 7 3 13 1" opacity="'+q(.21+.51*((k*41)%19)/19)+'"/>';
 }
 for(let i=0;i<55;i++)stars+=star((i*67)%227,(i*43)%143,1.1+(i%9===0?3:i%3)*.92);
 for(let n=0;n<12;n++)windows+='<path fill="url(#lantern)" d="M'+(26+n*14)+' 119h10v19h-10Z"/>'+
  '<path fill="none" stroke="#482a23" stroke-width=".65" d="M'+(31+n*14)+' 119v20m-5-10h10m-10-5h10m-10 10h10"/>';
 let cornice='';
 for(let x=-9;x<=9;x++)cornice+='<path d="M'+(108+x*7.8)+' 54l'+q(x*2.5)+' '+q(28-10*(x/9)**2)+'" stroke="#b58750" opacity=".45" stroke-width=".65"/>';
 const half='<g clip-path="url(#left)"><g transform="translate(36 57)">'+ticks+'</g><g opacity=".69">'+stars+'</g>'+
 '<ellipse fill="url(#radiance)" cx="108" cy="141" rx="160" ry="132"/>'+
 '<g fill="#071421" stroke="#ac7745" stroke-width="1.4"><path d="M10 143V111H205V143"/><path d="M35 110V83H181V110"/>'+
 '<path d="M15 66Q44 78 64 51L152 51Q172 78 202 66Q188 88 108 85Q28 88 15 66Z"/>'+
 '<path d="M-11 90Q23 114 44 92L171 92Q194 114 227 90Q215 119 108 115Q-1 119-11 90Z"/>'+
 '<path d="M66 50L150 50M108 50V42M25 113V143M193 113V143"/></g>'+
 '<path stroke="#447476" stroke-width="2" d="M30 116h156M41 88h134"/>'+cornice+
 '<g opacity=".88">'+windows+'</g><path fill="#081626" d="M0 137L210 141L242 140L268 159H0Z"/></g>';
 return '<defs><linearGradient id="night" x2="0" y2="1"><stop stop-color="#020c14"/><stop offset=".67" stop-color="#0a2131"/><stop offset="1" stop-color="#38262b"/></linearGradient>'+
 '<linearGradient id="rule"><stop stop-color="#c1904b"/><stop offset=".5" stop-color="#ffe3a2"/><stop offset="1" stop-color="#c1904b"/></linearGradient>'+
 '<linearGradient id="lantern" x2="0" y2="1"><stop stop-color="#d77a38"/><stop offset=".6" stop-color="#ffe89e"/><stop offset="1" stop-color="#eb9856"/></linearGradient>'+
 '<radialGradient id="radiance"><stop stop-color="#ff983d" stop-opacity=".8"/><stop offset="1" stop-color="#fa813c" stop-opacity="0"/></radialGradient>'+
 '<clipPath id="left"><rect width="290" height="150"/></clipPath></defs>'+
 '<rect width="1080" height="1350" fill="white"/><rect width="1080" height="150" fill="url(#night)"/>'+half+
 '<g transform="translate(1080 0) scale(-1 1)">'+half+'</g><rect y="148" width="1080" height="4" fill="url(#rule)"/>';
}
const rule=(x1,x2,y)=>'<path stroke="#cba877" stroke-width="1.5" d="M'+x1+' '+y+'H'+x2+'"/>';
const diamond=(cx,y)=>'<path fill="#bc8749" transform="translate('+cx+' '+y+')" d="M-6 0L0 -6L6 0L0 6Z"/>';
function section(text,name,cx,cy,half,pad){
 return rule(cx-half,cx-pad-14,cy)+diamond(cx-pad,cy)+text(name,cx,cy,51,840,bronze,pad*2-30)+
  diamond(cx+pad,cy)+rule(cx+pad+14,cx+half,cy);
}
function placement(png,cx,cy,w,h){
 return '<image x="'+q(cx-w/2)+'" y="'+q(cy-h/2)+'" width="'+q(w)+'" height="'+q(h)+'" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,'+png.toString('base64')+'"/>';
}
async function badge(buffer,cx,cy,w,h,options={}){
 const sharp=require('sharp');
 let source=sharp(buffer,{limitInputPixels:16000000}).rotate();
 if(options.crop){
  const [left,top,width,height]=options.crop;
  source=source.extract({left,top,width,height});
 }
 // Rasterise only the placed instance. Transparent and white padding should
 // not reduce a logotype to an unreadable dot beside a square brand.
 let image=await source.resize(512,512,{fit:'inside',withoutEnlargement:true}).png().toBuffer();
 if(options.circle){
  const n=320,mask=Buffer.from('<svg width="320" height="320"><circle cx="160" cy="160" r="160" fill="white"/></svg>');
  image=await sharp(image).resize(n,n).composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
 }
 let mark=sharp(image);
 if(options.trim!==false&&!options.circle)mark=mark.trim({background:'#fff',threshold:15});
 const png=await mark.resize(Math.round(w*scale),Math.round(h*scale),{fit:'inside'}).png().toBuffer();
 return placement(png,cx,cy,w,h);
}
async function render(group,{logoBytes,master=false}={}){
 const sharp=require('sharp'),text=lettering(),closing=group.closing;
 const layers=['<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1080 1350" width="2160" height="2700">',ornaments()];
 const fixed=(name,...pos)=>badge(fs.readFileSync(path.join(assets,name)),...pos);
 layers.push(text(closing?'특별 패널':group.area,540,75,75,870,c=>c==='·'?gold:paper,563,-.042));
 if(closing){
  layers.push(await fixed('hatch-lab-studio.png',540,396,386,374,{trim:false}),
   section(text,'후원 및 파트너',540,685,458,194),
   await fixed('sponsor-silktree.jpg',192,875,260,191),
   await fixed('sponsor-dodosi-original.png',540,875,288,145),
   await fixed('sponsor-crefamily1.jpg',888,875,227,203),
   '<rect x="0" y="1060" width="1080" height="194" fill="#fbf6ea"/>',
   text('방송 중 퀴즈 경품',540,1110,33,770,bronze,540),
   text('크레패밀리 브리딩박스',540,1187,63,850,ink,972));
 }else{
  const cells=grid(group.items.length);
  // Fetch a few marks at a time while keeping the on-page order deterministic.
  for(let start=0;start<group.items.length;start+=3){
   const marks=await Promise.all(group.items.slice(start,start+3).map(async(item,j)=>{
    const {cx,cy,width,height}=cells[start+j],bytes=await logoBytes(item.logo);
    if(!bytes)throw Error('참여업체 로고를 불러오지 못했어요.');
    return badge(bytes,cx,cy,width,height,item.logo);
   }));
   layers.push(...marks);
  }
 }
 layers.push('<rect y="1254" width="1080" height="96" fill="#0d1a27"/><rect y="1254" width="1080" height="3" fill="url(#rule)"/>',
  await fixed('../assets/band-app-icon-official.png',194,1304,49,49,{trim:false}),
  text('전국 크레大자랑',372,1304,42,870,c=>c==='大'?gold:paper,289),diamond(553,1304),
  text('12월 23일 수요일 밤 8시',748,1304,34,750,gold,354),'</svg>');
 const image=sharp(Buffer.from(layers.join(''))).flatten({background:'#fff'});
 if(!master)image.resize(1080,1350);
 return image.png({compressionLevel:7}).toBuffer();
}
module.exports={render,grid,groups,cover,closing,MODE,prefix,release};
