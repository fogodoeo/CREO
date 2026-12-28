'use strict';
// A date-bound 4:5 layout. Only local broadcast assets are drawn. No member
// avatars, phone numbers, shipment data or remote images enter the canvas.
(function(scope){
 const load=async path=>{
   const image=new Image();image.src='/assets/'+path;
   await image.decode();return image;
 };
 const W=1080,H=1350;
 function gradient(c,y,end,stops){
   const g=c.createLinearGradient(0,y,0,end);
   for(const [at,color] of stops)g.addColorStop(at,color);
   return g;
 }
 function line(c,x,y,end,h,color){
   c.fillStyle=color;c.fillRect(x,y,end-x,h);
 }
 function type(c,text,x,y,size,weight,ink,max=920){
   c.fillStyle=ink;c.textAlign='center';c.textBaseline='middle';
   const style=n=>weight+' '+n+'px Compact,CompactExtra,"Apple SD Gothic Neo",sans-serif';
   c.font=style(size);
   const real=c.measureText(text).width;
   if(real>max)c.font=style(size*max/real);
   c.fillText(text,x,y);
 }
 function glow(c,x,y,r,color){
   const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'rgba(0,0,0,0)');
   c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
 }
 // The national broadcast mark is delivered on an opaque RGB 0,0,0
 // background. Key it once at poster scale, keeping the dark letter fills.
 function nationalMark(logo){
   const layer=document.createElement('canvas');
   layer.width=908;layer.height=498;
   const ctx=layer.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(logo,48,194,1352,742,0,0,908,498);
   const image=ctx.getImageData(0,0,908,498),p=image.data;
   for(let i=0;i<p.length;i+=4){
     const k=Math.max(p[i],p[i+1],p[i+2]);
     if(k<20)p[i+3]=p[i+3]*k/20;
   }
   ctx.putImageData(image,0,0);return layer;
 }
 function stage(c,image){
   c.fillStyle='#070f2d';c.fillRect(0,0,W,H);
   c.drawImage(image,0,0,W,700);
   c.fillStyle=gradient(c,360,1120,[[0,'#07113c00'],[.47,'#0a1945'],[1,'#07112c']]);c.fillRect(0,360,W,H-360);
   c.save();c.globalCompositeOperation='screen';
   for(const x of [82,998]){
     const other=x<W/2?1:-1;
     c.beginPath();c.moveTo(x,120);c.lineTo(x+other*650,965);c.lineTo(x+other*190,965);c.closePath();
     c.fillStyle=gradient(c,120,950,[[0,'#fff4bb66'],[1,'#789efa00']]);c.fill();
     glow(c,x,120,158,'#ffd891');glow(c,x,120,58,'white');
   }
   for(let i=1;i<140;i++){
     const x=540+Math.cos(i*3.11)*(235+(i*91)%410),y=45+(i*117.7)%848;
     if(y>480&&Math.abs(x-540)<396)continue;
     c.save();c.translate(x,y);c.rotate(i*2);c.fillStyle=i%2?'#ffe6aeb5':'#ffffff86';
     c.fillRect(0,0,i%5+1,i%4===0?18:6);c.restore();
   }
   c.restore();
 }
 function studio(c,image){
   c.fillStyle='#101116';c.fillRect(0,0,W,H);
   if(image)c.drawImage(image,0,0,W,775);
   c.fillStyle=gradient(c,0,920,[[0,'#10111647'],[.4,'#1915218c'],[.8,'#14151c'],[1,'#101116']]);c.fillRect(0,0,W,H);
   c.save();c.globalCompositeOperation='screen';
   glow(c,585,465,585,'#6344377a');
   const gold=c.createLinearGradient(100,75,910,710);
   for(const [at,color] of [[0,'#dcb77e22'],[.27,'#f5d3a4'],[.5,'#f6d5b900'],[.8,'#fce2bd'],[1,'#edd5bd22']])gold.addColorStop(at,color);
   c.translate(540,416);c.rotate(-.37);
   for(let i=0;i<8;i++){
     c.beginPath();c.ellipse(0,0,519-i*7,205+i*13,0,0,Math.PI*2);
     c.strokeStyle=gold;c.lineWidth=i===2?5:1.4;c.globalAlpha=1-i*.095;c.stroke();
   }
   glow(c,-494,70,126,'#f6bb64');glow(c,475,-88,118,'#f6bb64');
   c.restore();
 }
 async function draw(d){
   const national=d.brand==='national',rtb=d.brand==='rtb';
   const [back,logo]=await Promise.all([
     national?load('broadcast-signature/national-show-studio.webp'):rtb?load('broadcast-atelier/rtb-optic-studio.webp'):null,
     national?load('pinball-national/national-logo.png'):rtb?load('broadcast-materials/rtb-mark.webp'):null,
     document.fonts.load('850 150px Compact','서울경기 2027'),document.fonts.load('650 50px Compact','네이버 밴드')
   ]);
   const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
   const c=canvas.getContext('2d',{alpha:false});c.imageSmoothingQuality='high';
   if(national)stage(c,back);else studio(c,back);
   const gold=national?'#ffdb91':'#f5cca3',white='#fffdf9';
   const metallic=gradient(c,740,894,[[0,'#fff5db'],[.47,'#ffe3ae'],[1,'#c79656']]);
   c.save();c.shadowBlur=30;c.shadowOffsetY=20;c.shadowColor='#0000007a';
   if(national)c.drawImage(nationalMark(logo),86,116);
   else if(rtb)c.drawImage(logo,184,310,712,207);
   else type(c,d.name,540,415,150,880,white,860);
   c.restore();
   const season=d.edition.match(/^시즌\d+/)?.[0];
   const title=d.edition.replace(/^시즌\d+\s*/,'')||'라이브 경매';
   if(season){
     line(c,328,677,429,2,'#edd3a477');line(c,651,677,752,2,'#edd3a477');
     type(c,season,540,678,53,690,gold);
   }
   type(c,title,540,season?823:791,season?157:136,870,metallic,938);
   line(c,100,960,980,2,'#ffdfbc50');
   type(c,[d.day,d.time].filter(Boolean).join('  '),540,1051,72,770,white,910);
   line(c,100,1134,980,2,'#ffdfbc50');
   if(national||rtb){
     const label='네이버 밴드에서  '+d.band+'  검색';
     type(c,label,540,1230,46,670,gold);
   }else type(c,'옹동2',540,1230,46,700,gold);
   return canvas.toDataURL('image/png');
 }
 scope.OngPoster=Object.freeze({draw});
})(window);
