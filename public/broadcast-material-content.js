(function(root,factory){
 'use strict';const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('./entry-note-policy'):root.EntryNotePolicy,common?require('./broadcast-material-layout'):root.CreoBroadcastMaterialLayout);
 if(common)module.exports=api;else root.CreoBroadcastMaterialContent=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(NotePolicy,Layout){
 'use strict';
 const PAGE_MS=6000,watches=new WeakMap();
 // A full stop ends a visible row; decimal numbers and dotted dates stay intact.
 // Every sentence stays on screen. No timed pages, marquee or discarded text.
 function noteLines(value){
  return NotePolicy.normalize(value).replace(/(?<!\d)\.(?!\d)|(?<=\d)\.(?!\d)/gu,'.\n').split(/\n+/).map(line=>line.trim()).filter(Boolean);
 }
 // Legacy data is never rewritten. Every original code point appears on a page.
 function notePages(value){
  const text=NotePolicy.normalize(value);if(!text.trim())return [];
  const pages=[];let points=[],lines=1;
  for(const point of text){
   if(points.length>=NotePolicy.MAX_LENGTH||point==='\n'&&lines>=NotePolicy.MAX_LINES){pages.push(points.join(''));points=[];lines=1;}
   points.push(point);if(point==='\n')lines++;
  }
  if(points.length)pages.push(points.join(''));
  return pages;
 }
 function flow(material,state={},slot='p2-info'){
  const id=material.startsWith('material-')?material:'material-'+material,base=Layout.defaults(id)?.[slot];
  const value=state.layoutPlacements?.[slot]||state.themeLayoutPlacements?.[id]?.[slot];
  const same=key=>value?.[key]==null||Math.abs(Number(value[key])-Number(base?.[key]))<=.01;
  const manual=Boolean(base&&value&&value.autoWidth!==true&&['width','height'].some(k=>!same(k)));
  const dock=Boolean(base&&(!value||['x','y','width','height'].every(same)));
  return{mode:manual?'manual':'auto',base,dock};
 }
 function placeLogo(stage){
  const logo=stage.querySelector?.('[data-content-dock="auto"]');if(!logo)return;
  const info=stage.querySelector('.mob-info'),parent=stage.querySelector('.mob-parent figure');
  const box=stage.getBoundingClientRect(),ratio=box.height/1080;if(!box.height)return;
  const original=Number(logo.dataset.contentDefaultY)||35,originalHeight=Number(logo.dataset.contentDefaultHeight)||20;
  const infoBottom=info?info.getBoundingClientRect().bottom-box.top:0;
  const nextTop=Math.max(original/100*box.height,infoBottom+18*ratio);
  const maxBottom=parent?parent.getBoundingClientRect().top-box.top-18*ratio:.96*box.height;
  const height=Math.min(originalHeight/100*box.height,Math.max(60*ratio,maxBottom-nextTop));
  logo.style.setProperty('--content-logo-y',nextTop/box.height*100+'%');
  logo.style.setProperty('--content-logo-height',height/box.height*100+'%');
 }
 function hydrate(stage){
  if(!stage?.querySelector?.('.mob-scene[data-mobile-page="2"]')||!stage.ownerDocument.body.dataset.broadcastMaterial)return;
  fitBidBlock(stage);placeLogo(stage);
  const view=stage.ownerDocument.defaultView;if(!view?.ResizeObserver)return;
  let watch=watches.get(stage);
  if(!watch){
   watch={nodes:new Set(),pending:false};
   watch.observer=new view.ResizeObserver(()=>{if(watch.pending)return;watch.pending=true;view.requestAnimationFrame(()=>{watch.pending=false;if(stage.isConnected){fitBidBlock(stage);placeLogo(stage);}});});
   watches.set(stage,watch);
  }
  const nodes=[stage,...stage.querySelectorAll('.mob-info,.mob-parent figure,.mob-bids')];
  for(const old of watch.nodes)if(!nodes.includes(old)){watch.observer.unobserve(old);watch.nodes.delete(old);}
  for(const node of nodes)if(!watch.nodes.has(node)){watch.observer.observe(node);watch.nodes.add(node);}
 }
 function bidWidthLimits(width,left=2.5,percent=18.5){
  const available=Math.max(0,width*(97-Math.max(0,left))/100);
  const base=Math.min(available,Math.max(0,width*percent/100));
  return{base,ceiling:Math.min(available,Math.max(base,width*.30))};
 }
 function fitBidBlock(stage){
  const block=stage.querySelector('[data-material-bid-block="1"]');if(!block)return;
  const view=stage.ownerDocument.defaultView,ctx=stage.ownerDocument.createElement('canvas').getContext('2d');if(!ctx)return;
  // A saved width is the starting width, including older manually sized cards.
  // Keep their left edge and grow rightward, bounded to preserve camera space.
  const width=stage.clientWidth||1920,placement=view.getComputedStyle(block);
  const number=(key,fallback)=>{const n=parseFloat(placement.getPropertyValue(key));return Number.isFinite(n)?n:fallback;};
  const {base,ceiling}=bidWidthLimits(width,number('--layout-x',2.5),number('--layout-width',18.5));
  let desired=base;
  for(const e of block.querySelectorAll('.mob-bid-name,.mob-bid-value')){
   const prior=e.style.getPropertyValue('--native-fit-scale');e.style.setProperty('--native-fit-scale','1');
   const style=view.getComputedStyle(e);ctx.font=[style.fontWeight,style.fontSize,style.fontFamily].join(' ');
   const text=[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('');
   let measured=ctx.measureText(text).width;
   const unit=e.querySelector('small');if(unit){const us=view.getComputedStyle(unit);ctx.font=[us.fontWeight,us.fontSize,us.fontFamily].join(' ');measured+=ctx.measureText(unit.textContent).width+6;}
   desired=Math.max(desired,measured+54);
   if(prior)e.style.setProperty('--native-fit-scale',prior);else e.style.removeProperty('--native-fit-scale');
  }
  const next=Math.round(Math.min(ceiling,desired))+'px';
  if(block.style.getPropertyValue('--mat-bids-width')!==next){block.style.setProperty('--mat-bids-width',next);view.CreoBroadcastNativeLayout?.fitAll(block);}
 }
 return Object.freeze({PAGE_MS,notePages,noteLines,flow,hydrate,bidWidthLimits});
});
