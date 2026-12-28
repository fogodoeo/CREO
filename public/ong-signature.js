// The pad belongs to a single form instance. No ink is written to web storage.
(function(scope){
 'use strict';
 const width=800,height=286,drafts=new WeakMap();
 function markup(role){
   const label=role==='vendor'?'양도인 서명':'양수인 서명';
   return `<section class="od-sign" data-signature-field aria-label="${label}">
     <div class="od-sign-top"><strong>${label}</strong>
       <div><button type="button" data-sign-file>이미지 선택</button><button type="button" data-sign-reset disabled>다시 쓰기</button></div>
     </div>
     <div class="od-sign-paper"><span aria-hidden="true">여기에 서명해 주세요</span>
       <canvas width="800" height="286" aria-label="${label} 입력란"></canvas>
     </div>
     <input type="file" accept="image/png,image/jpeg,image/webp" hidden>
     <div class="od-sign-meta" role="status"></div>
     <div class="od-sign-error" role="alert"></div>
   </section>`;
 }
 function mask(pixels){
   const bytes=new Uint8ClampedArray(width*height);
   let left=width,right=0,top=height,bottom=0,n=0;
   for(let i=0;i<bytes.length;i++){
     const j=i*4;
     if(!pixels[j+3])continue;
     const l=(3*pixels[j]+6*pixels[j+1]+pixels[j+2])/10;
     const a=Math.min(255,Math.max(0,(227-l)*1.6))*pixels[j+3]/255;
     if(a<28)continue;
     bytes[i]=a;if(a<70)continue;
     const x=i%width,y=Math.floor(i/width);
     left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);n++;
   }
   return n>=80&&n<bytes.length*.46&&right-left>=20&&bottom-top>=10?bytes:null;
 }
 function restore(ctx,bytes){
   ctx.clearRect(0,0,width,height);
   if(!bytes)return;
   const pic=ctx.createImageData(width,height);
   for(let i=0;i<bytes.length;i++)pic.data[i*4+3]=bytes[i];
   ctx.putImageData(pic,0,0);
 }
 function mount(root,owner,options={}){
   const field=root.querySelector('[data-signature-field]');
   if(!field||!owner)return null;
   const $=s=>field.querySelector(s),pad=$('canvas'),reset=$('[data-sign-reset]'),file=$('input[type=file]'),pick=$('[data-sign-file]');
   const ctx=pad.getContext('2d',{willReadFrequently:true}),error=$('.od-sign-error');
   let draft=drafts.get(owner);
   if(!draft||draft.revision!==options.revision){
     draft={revision:options.revision,original:options.initial||null,dirty:false,bytes:null};
     drafts.set(owner,draft);
   }
   const current=()=>field.isConnected&&drafts.get(owner)===draft&&(!options.valid||options.valid());
   const label=$('.od-sign-meta');
   let pointer=null,loading=false;
   function show(){
     const visible=!!(draft.dirty?draft.bytes:draft.original);
     field.classList.toggle('od-signed',visible||pointer!==null);
     reset.disabled=loading||!visible;
     pick.disabled=loading;
     label.textContent=loading?'이미지를 확인하고 있어요':draft.dirty&&draft.bytes?'정보와 함께 저장돼요':options.saved?'저장한 서명 사용':'';
   }
   function clear(){
     if(!current()||loading||pointer!==null)return;
     draft.bytes=null;draft.dirty=false;error.textContent='';
     restore(ctx,draft.original);show();
     options.change?.(false);
   }
   function pen(ev){
     const r=pad.getBoundingClientRect();
     return [(ev.clientX-r.left)*width/r.width,(ev.clientY-r.top)*height/r.height];
   }
   function sample(){return mask(ctx.getImageData(0,0,width,height).data)}
   for(const event of ['touchstart','touchmove'])pad.addEventListener(event,ev=>{if(ev.cancelable)ev.preventDefault()},{passive:false});
   pad.addEventListener('pointerdown',ev=>{
     if(!current()||loading||pointer!==null||!ev.isPrimary||ev.button!==0)return;
     pointer=ev.pointerId;pad.setPointerCapture(pointer);
     if(!draft.dirty)ctx.clearRect(0,0,width,height);
     error.textContent='';draft.dirty=true;show();
     ctx.beginPath();ctx.moveTo(...pen(ev));ctx.strokeStyle='#151e2c';ctx.lineWidth=6;ctx.lineJoin='round';ctx.lineCap='round';
   });
   pad.addEventListener('pointermove',ev=>{
     if(pointer!==ev.pointerId)return;
     const list=ev.getCoalescedEvents?.();for(const point of list?.length?list:[ev])ctx.lineTo(...pen(point));
     ctx.stroke();ctx.beginPath();ctx.moveTo(...pen(ev));
   });
   function stop(ev){
     if(pointer!==ev.pointerId)return;
     if(ev.type==='pointerup'){ctx.lineTo(...pen(ev));ctx.stroke()}
     pointer=null;ctx.beginPath();draft.bytes=sample();
     if(!draft.bytes){draft.dirty=false;restore(ctx,draft.original)}
     show();options.change?.(draft.dirty);
   }
   for(const event of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(event,stop);
   pick.onclick=()=>file.click();
   reset.onclick=clear;
   file.onchange=async()=>{
     const image=file.files[0];file.value='';
     if(!image||!current()||loading||pointer!==null)return;
     if(!['image/png','image/jpeg','image/webp'].includes(image.type)||image.size>5*1024*1024){
       error.textContent='5MB 이하의 PNG, JPG, WebP 파일을 선택해 주세요.';return;
     }
     let bitmap;loading=true;error.textContent='';show();
     try{
       bitmap=await createImageBitmap(image);
       if(!current())return;
       if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>32000000)throw Error();
       const temp=document.createElement('canvas');temp.width=width;temp.height=height;
       const cc=temp.getContext('2d'),scale=Math.min((width-32)/bitmap.width,(height-32)/bitmap.height);
       const w=bitmap.width*scale,h=bitmap.height*scale;
       cc.drawImage(bitmap,(width-w)/2,(height-h)/2,w,h);
       const bytes=mask(cc.getImageData(0,0,width,height).data);
       if(!bytes)throw Error();
       draft.dirty=true;draft.bytes=bytes;restore(ctx,bytes);options.change?.(true);
     }catch{if(current())error.textContent='서명이 선명한 이미지를 선택해 주세요.'}
     finally{bitmap?.close();loading=false;if(current())show()}
   };
   restore(ctx,draft.dirty?draft.bytes:draft.original);show();
   const read=()=>{
     if(!current()||pointer!==null||loading)throw Error('서명을 마친 뒤 저장해 주세요.');
     if(!draft.dirty)return null;
     if(!draft.bytes)throw Error('조금 더 크게 서명해 주세요.');
     return draft.bytes;
   };
   const png=()=>{
     const bytes=read();if(!bytes)return undefined;
     const output=document.createElement('canvas');output.width=width;output.height=height;
     restore(output.getContext('2d'),bytes);
     let data=output.toDataURL('image/png');
     if(data.length>345000){
       const small=document.createElement('canvas');small.width=480;small.height=172;
       small.getContext('2d').drawImage(output,0,0,480,172);data=small.toDataURL('image/png');
     }
     if(data.length>345000)throw Error('서명을 직접 그려 주세요.');
     return data;
   };
   return {read,png,get changed(){return draft.dirty},revision:draft.revision,discard(){drafts.delete(owner);restore(ctx,null)}};
 }
 scope.OngSign={markup,mount};
})(window);
