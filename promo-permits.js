'use strict';
const path=require('node:path'),fs=require('node:fs');
const {format}=require('./public/contact-number');
// Draw only the four reviewed fields, as glyph outlines using the same
// embedded Korean font on Render and Windows. Never interpolate input into SVG.
let font;
const glyphs=new Map();
function glyph(ch){
 if(!font)font=require('@pdf-lib/fontkit').create(fs.readFileSync(path.join(__dirname,'assets/transfer/CREOTransferSans-Regular.ttf')));
 const code=ch.codePointAt(0);
 if(!glyphs.has(code)){
  const g=font.glyphForCodePoint(code);
  if(!g.id)throw Object.assign(new Error('영업 정보에 표시할 수 없는 문자가 있어요. 허가증에 적힌 일반 문자로 바꿔 주세요.'),{status:422});
  glyphs.set(code,{advance:g.advanceWidth/font.unitsPerEm,path:g.path.toSVG(),unit:font.unitsPerEm});
 }
 return glyphs.get(code);
}
const step=(c,size)=>size*(glyph(c).advance-.027);
const width=(value,size)=>Array.from(value).reduce((x,c)=>x+step(c,size),0);
function lines(value,size,limit){
 const result=[];
 let line='';
 for(const word of value.trim().split(/\s+/u)){
  if(line&&width(line+' '+word,size)>limit){result.push(line);line='';}
  if(line)line+=' ';
  for(const c of word){
   if(line&&width(line+c,size)>limit){result.push(line);line='';}
   line+=c;
  }
 }
 if(line)result.push(line);
 return result;
}
function row({name,permitNumber,address,phone}){
 const title=lines(name,40,622),permit=lines(permitNumber,31,794),street=lines(address,31,932);
 return {title,permit,street,phone:format(phone),height:title.length*50+permit.length*41+street.length*42+60};
}
function pages(records){
 const result=[];
 let used=0,group=[];
 for(const item of records){
  const r=row(item);
  if(group.length&&(used+r.height>1070||group.length===5)){result.push(group);group=[];used=0;}
  group.push(r);used+=r.height;
 }
 if(group.length)result.push(group);
 // Avoid a lone seller on the last image when a more even split fits.
 if(result.length>1){
  const last=result.at(-1),prev=result.at(-2);
  while(prev.length>last.length+1&&[prev.at(-1),...last].reduce((n,r)=>n+r.height,0)<=1070)last.unshift(prev.pop());
 }
 return result;
}
function draw(value,x,y,size,color,bold=0,right=false){
 const start=right?x-width(value,size):x;
 let pos=start,svg='<g fill="'+color+'" stroke="'+color+'" stroke-width="'+bold+'" stroke-linejoin="round">';
 for(const c of value){
  const g=glyph(c),scale=size/g.unit;
  svg+='<path transform="translate('+pos.toFixed(2)+' '+y+') scale('+scale+' -'+scale+')" vector-effect="non-scaling-stroke" d="'+g.path+'"/>';
  pos+=step(c,size);
 }
 return svg+'</g>';
}
async function render(rows,page,total){
 if(!rows?.length)throw Error('빈 영업 정보 이미지입니다.');
 const ink='#122741',gold='#f5d69b',accent='#355b66',sub='#334353';
 const content=rows.reduce((v,r)=>v+r.height,0);
 const extra=Math.min(34,Math.floor((1070-content)/rows.length));
 const height=content+extra*rows.length+280;
 let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="'+height+'" viewBox="0 0 1080 '+height+'">'+
  '<rect fill="#faf9f5" width="1080" height="'+height+'"/><path fill="'+ink+'" d="M0 0H1080V174H0Z"/>'+
  '<path fill="'+gold+'" d="M68 170H213L199 178H68Z"/>'+
  draw('야생동물 영업허가 정보',64,112,58,'#ffffff',1.55)+draw(page+' / '+total,1011,109,33,gold,.6,true);
 let y=196;
 for(const r of rows){
  const top=y+Math.round(extra/2)+55;
  svg+=draw(r.phone,1010,top-2,32,accent,.85,true);
  for(const [i,t] of r.title.entries())svg+=draw(t,68,top+50*i,40,ink,1.55);
  let z=top+r.title.length*50+4;
  svg+=draw('허가번호',69,z,29,accent,.75);
  for(const s of r.permit){svg+=draw(s,216,z,31,ink,.45);z+=41;}
  for(const s of r.street){svg+=draw(s,69,z+4,31,sub,.2);z+=42;}
  y+=r.height+extra;
  svg+='<path stroke="#c2cbd1" stroke-width="2" d="M68 '+y+'H1012"/>';
 }
 svg+=draw('전국크레자랑',69,height-32,26,ink,.85)+draw('참여 업체 등록 기준',1010,height-32,25,sub,.12,true)+'</svg>';
 return require('sharp')(Buffer.from(svg)).png({compressionLevel:7}).toBuffer();
}
// The same four public fields as the campaign sheet, in a single line.
// Keep the complete registered address and number, even on a narrow output.
async function ticker({name,permitNumber,address,phone}){
 if(![name,permitNumber,address,phone].every(v=>typeof v==='string'&&v.trim()))return null;
 const parts=[[name,'#ffda91'],[permitNumber,'#fff'],[address,'#fff'],[format(phone),'#ffda91']];
 const size=72,height=92,gap=52;
 let x=6,paths='';
 for(const [i,[text,color]] of parts.entries()){
  if(i)paths+='<path stroke="#e7c48b" stroke-width="3" d="M'+(x-gap/2)+' 22v50"/>';
  paths+=draw(text,x,72,size,color,2.65);
  x+=width(text,size)+gap;
 }
 const w=Math.ceil(x-gap+6);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+height+'">'+paths+'</svg>';
 return require('sharp')(Buffer.from(svg)).png().toBuffer();
}
module.exports={pages,render,row,ticker};
