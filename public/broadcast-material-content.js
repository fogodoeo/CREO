(function(root,factory){
 'use strict';const common=typeof module==='object'&&module.exports;
 const api=factory(common?require('./entry-note-policy'):root.EntryNotePolicy,common?require('./broadcast-material-layout'):root.CreoBroadcastMaterialLayout);
 if(common)module.exports=api;else root.CreoBroadcastMaterialContent=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(NotePolicy,Layout){
 'use strict';
 const PAGE_MS=6000,watches=new WeakMap();
 let rtbDefaults;
 // A full stop ends a visible row; decimal numbers and dotted dates stay intact.
 // Every sentence stays on screen. No timed pages, marquee or discarded text.
 function noteLines(value){
  return NotePolicy.normalize(value).replace(/\.+/gu,(dots,index,text)=>{
   if(dots==='.'&&/\d/u.test(text[index-1])&&/\d/u.test(text[index+1]))return dots;
   return dots+'\n';
  }).split(/\n+/).map(line=>line.trim()).filter(Boolean);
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
 // Work in stage percentages. A docked mark can share the bottom edge of the
 // reference photo instead of squeezing into a slit below a long description.
 function logoDock({x,y,width,height},info,parent,limit=96){
  const gap=100/60,gutter=gap*9/16;
  const meets=(left,box)=>box&&left<box.x+box.width+gutter&&left+width+gutter>box.x;
  const below=left=>meets(left,info)?info.y+info.height+gap:0;
  const top=Math.max(y,below(x));
  const above=meets(x,parent)&&parent.y+parent.height+gap>top?parent.y-gap:limit;
  const available=Math.min(limit,above)-top;
  if(available>=height*.75)return{x,y:top,height:Math.min(height,available)};
  if(parent){
   const left=parent.x-gutter-width,base=Math.min(limit,parent.y+parent.height);
   if(left>=50&&base-below(left)>=height)return{x:left,y:base-height,height};
  }
  // A manually placed reference photo may already occupy the centre. Keep
  // the logo away from the camera and use the next free vertical interval.
  const after=meets(x,parent)?parent.y+parent.height+gap:0;
  if(limit-Math.max(top,after)>=height)return{x,y:Math.max(top,after),height};
  if(available>0)return{x,y:top,height:Math.min(height,available)};
  const left=Math.min(x,info?info.x-gutter-width:x,parent?parent.x-gutter-width:x);
  return{x:Math.max(50,left),y:Math.min(y,limit-height),height};
 }
 function placeLogo(stage){
  const logo=stage.querySelector?.('[data-content-dock="auto"]');if(!logo)return;
  const width=stage.clientWidth,height=stage.clientHeight;if(!width||!height)return;
  // offset metrics ignore cue translations and the editor's preview zoom.
  const slot=selector=>{
   const element=stage.querySelector(selector);if(!element?.offsetHeight)return null;
   const figure=element.querySelector('figure')||element;
   return{x:(element.offsetLeft+element.offsetWidth-figure.offsetWidth)/width*100,
    y:(element.offsetTop+element.offsetHeight-figure.offsetHeight)/height*100,
    width:figure.offsetWidth/width*100,height:figure.offsetHeight/height*100};
  };
  const data=logo.dataset,base={x:Number(data.contentDefaultX),y:Number(data.contentDefaultY),width:Number(data.contentDefaultWidth),height:Number(data.contentDefaultHeight)};
  const dock=logoDock(base,slot('.mob-info'),slot('.mob-parent'),(slot('.mob-ticker')?.y??98)-100/60);
  for(const key of ['x','y','height'])logo.style.setProperty('--content-logo-'+key,dock[key]+'%');
 }
 // One expiry per output. Neither pulses nor ticker/parent rotations trigger
 // a new entrance. A higher bid replaces the current table in place.
 const rankCues=new WeakMap();
 function createRankCue(view){
  let signature=null,channelId,active=false,timer=null,node=null;
  const clear=()=>{if(timer!==null)view.clearTimeout(timer);timer=null;};
  const motion=()=>!view.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function close(){
   active=false;
   if(!node)return;
   delete node.dataset.rankOpen;
   if(motion()){
    node.dataset.rankLeaving='1';
    timer=view.setTimeout(()=>{if(node)delete node.dataset.rankLeaving;timer=null;},170);
   }
  }
  return (element,model,preview=false)=>{
   const id=model?.channel?.id,rows=model?.buyerLeaders?.amount?.slice(0,3)||[];
   const next=JSON.stringify(rows.map(r=>[r.name,r.total,!!r.provisional]));
   if(channelId!==id||!element||preview||!rows.length){
    clear();active=false;channelId=id;signature=null;
   }
   node=element;
   if(!node){signature='[]';return;}
   const changed=next!==signature;
   if(preview){
    node.dataset.rankOpen='1';
   }else if(changed&&rows.length&&(signature!==null||rows.some(r=>r.provisional))){
    clear();
    delete node.dataset.rankLeaving;
    node.dataset.rankOpen='1';
    if(!active&&motion())node.querySelector('.rtb-standings')?.animate?.(
     [{transform:'translateX(115%)',opacity:0},{transform:'translateX(0)',opacity:1}],
     {duration:240,easing:'cubic-bezier(.2,.8,.2,1)'});
    active=true;timer=view.setTimeout(close,5000);
   }else if(active)node.dataset.rankOpen='1';
   else delete node.dataset.rankOpen;
   signature=next;
  };
 }
 function hydrate(stage,model){
  const view=stage?.ownerDocument?.defaultView;
  if(view&&model&&stage.ownerDocument.body.dataset.broadcastMaterial==='rtb-signal'&&model.page===2){
   if(!rankCues.has(stage))rankCues.set(stage,createRankCue(view));
   rankCues.get(stage)(stage.querySelector('.rtb-buyers:not([data-layout-hidden="1"])'),model,
    model.editor||stage.ownerDocument.body.dataset.atelierPreview==='1');
  }else if(rankCues.has(stage)){rankCues.get(stage)(null);rankCues.delete(stage);}
  if(!stage?.querySelector?.('.mob-scene[data-mobile-page="2"]')||!stage.ownerDocument.body.dataset.broadcastMaterial)return;
  placeLogo(stage);
  if(!view?.ResizeObserver)return;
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
 function bidWidthLimits(width,left=2.5,percent=18.5){
  const available=Math.max(0,width*(97-Math.max(0,left))/100);
  const base=Math.min(available,Math.max(0,width*percent/100));
  return{base,ceiling:Math.min(available,Math.max(base,width*.30))};
 }
 // Keep the photo and the last note apart for unusually long vendor names.
 // Manual rectangles use the native layout fitter instead.

 function fitRtbVendor(scene,scale){
  const info=scene.querySelector('.mob-info');
  if(!info)return;
  delete info.dataset.vendorDense;
  if(info.dataset.contentFlow!=='auto')return;
  const photo=scene.querySelector('.mob-parent:not([data-layout-hidden="1"])');
  if(!photo?.offsetHeight||photo.offsetTop<=info.offsetTop||
     info.offsetLeft>=photo.offsetLeft+photo.offsetWidth||info.offsetLeft+info.offsetWidth<=photo.offsetLeft)return;
  const limit=photo.offsetTop-12*scale;
  if(info.offsetTop+info.offsetHeight>limit){
   info.dataset.vendorDense='1';
   if(info.offsetTop+info.offsetHeight>limit)info.dataset.vendorDense='2';
  }
 }
 // Use intrinsic CSS widths. The browser measures the actual shaped glyphs,
 // tracking, currency unit, gaps and each theme's padding in the same pass.
 // Recalculate limits on live updates, editor drags, resize and font load.
 function prepare(container){
  const scene=container.closest?.('.mob-scene[data-mobile-page="2"]')||container.querySelector?.('.mob-scene[data-mobile-page="2"]');
  if(!scene||!scene.ownerDocument.body.dataset.broadcastMaterial)return;
  const scale=Math.min(scene.clientWidth/1920,scene.clientHeight/1080);
  if(scale>0)scene.style.setProperty('--mat-p2-scale',String(scale));
  const rtb=scene.ownerDocument.body.dataset.broadcastMaterial==='rtb-signal';
  if(rtb)fitRtbVendor(scene,scale);
  const ranks=scene.querySelector('.rtb-buyers:not([data-layout-hidden="1"])');
  const sold=scene.querySelector('.mob-sold');
  if(ranks){
   const width=parseFloat(ranks.style.getPropertyValue('--layout-width'));
   const left=parseFloat(ranks.style.getPropertyValue('--layout-x'));
   const defaults=rtbDefaults||(rtbDefaults=Layout.defaults('material-rtb-signal')),base=defaults['p2-buyer-amount'];
   const y=parseFloat(ranks.style.getPropertyValue('--layout-y'));
   const automatic=Math.abs(width-base.width)<.01&&Math.abs(left-base.x)<.01&&Math.abs(y-base.y)<.01&&
    Math.abs(parseFloat(ranks.style.getPropertyValue('--layout-height'))-base.height)<.01;
   if(automatic){
    const info=scene.querySelector('.mob-info:not([data-layout-hidden="1"])');
    const photo=scene.querySelector('.mob-parent:not([data-layout-hidden="1"])');
    const gap=10*scale;
    const min=info?info.offsetTop+info.offsetHeight+gap:0;
    const max=(photo?.offsetTop||scene.clientHeight*.92)-gap;
    const compact=!sold&&photo&&max-min<190*scale;
    const height=(sold?base.height:compact?defaults['p2-parents'].height:Math.min(base.height,100*(max-min)/scene.clientHeight))*scene.clientHeight/100;
    const top=sold?scene.clientHeight*.025:compact?photo.offsetTop:Math.max(min,Math.min(scene.clientHeight*y/100,max-height));
    ranks.style.setProperty('--rtb-rank-top',top+'px');
    ranks.style.setProperty('--rtb-rank-height',height+'px');
    ranks.dataset.rankDock='1';
    ranks.dataset.rankCompact=compact?'1':'0';
   }else{
    delete ranks.dataset.rankDock;delete ranks.dataset.rankCompact;
   }
   if(sold&&Math.abs(parseFloat(sold.style.getPropertyValue('--layout-y'))-defaults['p2-sold'].y)<.01){
    sold.style.setProperty('--rtb-award-limit',Math.max(0,scene.clientHeight*.91-sold.offsetHeight)+'px');
   }else sold?.style.removeProperty('--rtb-award-limit');
  }
  if(!ranks)sold?.style.removeProperty('--rtb-award-limit');
  const block=scene.querySelector('[data-material-bid-block="1"]');if(!block)return;
  const number=(key,fallback)=>{const n=parseFloat(block.style.getPropertyValue(key));return Number.isFinite(n)?n:fallback;};
  const {base,ceiling}=bidWidthLimits(100,number('--layout-x',2.5),number('--layout-width',18.5));
  block.style.setProperty('--mat-bids-min',base+'%');
  block.style.setProperty('--mat-bids-max',ceiling+'%');
  // Only dense rails (e.g. three maximum-length aliases) need the compact
  // rhythm. A normal bid immediately restores the operator's chosen size.
  delete block.dataset.bidDense;
  delete block.dataset.bidCondensed;
  const ticker=scene.querySelector('.mob-ticker');
  let bottom=ticker?.offsetHeight?ticker.offsetTop:scene.clientHeight*.98;
  if(ranks?.offsetHeight&&ranks.offsetTop>block.offsetTop&&
     ranks.offsetLeft<block.offsetLeft+block.offsetWidth&&block.offsetLeft<ranks.offsetLeft+ranks.offsetWidth){
   bottom=Math.min(bottom,ranks.offsetTop);
  }
  if(block.offsetTop+block.offsetHeight>bottom-8*scale){
   block.dataset.bidDense='1';
   if(ranks&&block.offsetTop+block.offsetHeight>bottom-8*scale){
    block.dataset.bidDense='2';
    // Wide Latin aliases can still wrap to a fifth line. Keep the vertical
    // letter size and the price intact, and condense only the bidder names.
    if(rtb&&block.offsetTop+block.offsetHeight>bottom-8*scale)block.dataset.bidCondensed='1';
   }
  }
 }
 return Object.freeze({PAGE_MS,notePages,noteLines,flow,hydrate,bidWidthLimits,prepare,logoDock,createRankCue});
});
