(function(root,factory){
 'use strict';const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('./entry-note-policy'):root.EntryNotePolicy,common?require('./broadcast-material-layout'):root.CreoBroadcastMaterialLayout);
 if(common)module.exports=api;else root.CreoBroadcastMaterialContent=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(NotePolicy,Layout){
 'use strict';
 const PAGE_MS=6000,watches=new WeakMap();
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
  placeLogo(stage);
  const view=stage.ownerDocument.defaultView;if(!view?.ResizeObserver)return;
  let watch=watches.get(stage);
  if(!watch){
   watch={nodes:new Set(),pending:false};
   watch.observer=new view.ResizeObserver(()=>{if(watch.pending)return;watch.pending=true;view.requestAnimationFrame(()=>{watch.pending=false;if(stage.isConnected)placeLogo(stage);});});
   watches.set(stage,watch);
  }
  const nodes=[stage,...stage.querySelectorAll('.mob-info,.mob-parent figure')];
  for(const old of watch.nodes)if(!nodes.includes(old)){watch.observer.unobserve(old);watch.nodes.delete(old);}
  for(const node of nodes)if(!watch.nodes.has(node)){watch.observer.observe(node);watch.nodes.add(node);}
 }
 return Object.freeze({PAGE_MS,notePages,flow,hydrate});
});
