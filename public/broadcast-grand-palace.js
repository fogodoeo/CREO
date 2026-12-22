// A small, isolated gilt seal. A cylinder with camera-space face normals and
// a reeded edge. The relief is painted in local face coordinates. No WebGL
// context or permanent animation loop is needed on a PRISM browser source.
(()=>{
 'use strict';
 if(!window.customElements||customElements.get('creo-gala-seal'))return;
 const TAU=Math.PI*2,steps=52,radius=99,depth=14;
 const stamp=new Path2D('M5 18H27V4H38V18H59V28H39Q42 44 62 52L56 62Q39 55 32 39Q25 55 8 62L2 52Q22 44 26 28H5Z');
 function metal(ctx,angle,reverse=false){
  const a=angle*.64-.78,c=Math.cos(a)*99,s=Math.sin(a)*99;
  const gradient=ctx.createLinearGradient(-c,-s,c,s);
  const colors=['#94602e','#fac676','#fff2bd','#c58134','#ffd78b','#fff4c4','#b4702a'];
  if(reverse)colors.reverse();
  colors.forEach((color,i)=>gradient.addColorStop(i/6,color));
  return gradient;
 }
 function paint(ctx,angle){
  const c=Math.cos(angle),s=Math.sin(angle),d=Math.abs(c);
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,256,256);
  ctx.translate(128,128);ctx.rotate(-.065*s);
  // Orthographic projection of just the near half of the cylinder.
  if(Math.abs(s)>.001)for(let j=0;j<steps;j++){
   const a=TAU*j/steps,b=TAU*(j+1)/steps,n=(a+b)/2;
   if(-Math.cos(n)*s<0)continue;
   const light=Math.max(0,-.78*Math.sin(n)+.38*Math.cos(n)*c-.2*Math.cos(n)*s);
   const v=24+light*39+Math.pow(light,12)*32+(j%2)*8;
   ctx.beginPath();
   for(const [t,z]of [[a,-1],[a,1],[b,1],[b,-1]])ctx.lineTo(radius*Math.cos(t)*c+z*depth*s,radius*Math.sin(t));
   ctx.closePath();ctx.fillStyle='hsl(36 75% '+Math.min(94,v)+'%)';ctx.fill();ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=.7;ctx.stroke();
  }
  if(d<.003)return;
  ctx.translate(Math.sign(c)*depth*s,0);ctx.scale(d,1);
  const gold=metal(ctx,angle),edge=metal(ctx,angle,true);
  const disc=(r,color)=>{ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fillStyle=color;ctx.fill();};
  disc(100,'#633c1e');disc(98,gold);disc(92,edge);disc(86,'#754221');disc(83,gold);
  const lacquer=ctx.createRadialGradient(-42*s-24,-58,2,0,0,100);
  lacquer.addColorStop(0,'#dc5439');lacquer.addColorStop(.56,'#a12a20');lacquer.addColorStop(1,'#520d1b');
  disc(78,lacquer);
  ctx.fillStyle=gold;
  for(let i=0;i<16;i++){
   ctx.rotate(TAU/16);
   ctx.beginPath();ctx.moveTo(-3,68);ctx.lineTo(0,i%4?71:75);ctx.lineTo(3,68);ctx.lineTo(0,65);ctx.fill();
  }
  ctx.save();ctx.scale(1.83,1.83);ctx.translate(-32,-32);
  ctx.fillStyle='#682515';ctx.translate(-2*s,2);ctx.fill(stamp);ctx.translate(2*s,-2);
  ctx.fillStyle=gold;ctx.strokeStyle='#fff5c5';ctx.lineWidth=.55;ctx.stroke(stamp);ctx.fill(stamp);ctx.restore();
  const x=130*s;
  const shine=ctx.createLinearGradient(x-55,-16,x+55,16);
  shine.addColorStop(0,'#fffae500');shine.addColorStop(.5,'#fff8db4a');shine.addColorStop(1,'#fffae500');
  disc(96,shine);
 }
 class GalaSeal extends HTMLElement{
  connectedCallback(){
   if(this.shadowRoot)return;
   const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
   const ctx=canvas.getContext('2d');if(!ctx)return;
   canvas.style.cssText='display:block;width:100%;height:100%';
   this.attachShadow({mode:'open'}).append(canvas);
   this.draw=angle=>paint(ctx,angle);
   this.draw(0);
   if(!this.closest('.mob-count'))this.spin();
  }
  spin(){
   if(!this.draw||this.closest('[data-layout-editor]')||document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
   cancelAnimationFrame(this.frame);
   const start=performance.now(),duration=this.closest('.mob-count')?690:1080;
   const tick=time=>{
    if(!this.isConnected)return;
    const t=Math.min(1,Math.max(0,(time-start)/duration));
    this.draw(-TAU*Math.pow(1-t,2.65)+Math.sin(Math.PI*t)*.065);
    if(t<1&&!document.hidden)this.frame=requestAnimationFrame(tick);
    else if(t<1)this.draw(0);
   };
   this.frame=requestAnimationFrame(tick);
  }
  disconnectedCallback(){cancelAnimationFrame(this.frame);this.draw?.(0);}
 }
 customElements.define('creo-gala-seal',GalaSeal);
})();
