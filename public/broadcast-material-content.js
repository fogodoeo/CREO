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
 // The strip stays anchored. Only the copy inside a changed cell rolls.
 // Keep the previous rendered labels local to this scene, never to a buyer ID.
 const rankTurns=new WeakMap();
 function makeStripTurn(view){
  const doc=view.document,media=view.matchMedia?.('(prefers-reduced-motion: reduce)');
  const effects=new Set(),copies=new Set();
  let last=null,lastChange=-Infinity,active=true,visible=true;
  function stop(){
   for(const fx of effects)fx.cancel();
   effects.clear();
   for(const copy of copies)copy.remove();
   copies.clear();
  }
  function reset(){stop();last=null;lastChange=-Infinity;}
  function source(e){
   if(e.type==='pageshow'&&!e.persisted)return;
   if(e.type==='resize'){stop();return;}
   if(e.type==='obsSourceActiveChanged'){
    if(typeof e.detail?.active!=='boolean'||active===e.detail.active)return;
    active=e.detail.active;
   }
   if(e.type==='obsSourceVisibleChanged'){
    if(typeof e.detail?.visible!=='boolean'||visible===e.detail.visible)return;
    visible=e.detail.visible;
   }
   reset();
  }
  const events=['obsSourceActiveChanged','obsSourceVisibleChanged','pagehide','pageshow','resize'];
  for(const name of events)view.addEventListener?.(name,source);
  doc.addEventListener?.('visibilitychange',reset);
  media?.addEventListener?.('change',reset);
  function release(){
   reset();
   for(const name of events)view.removeEventListener?.(name,source);
   doc.removeEventListener?.('visibilitychange',reset);
   media?.removeEventListener?.('change',reset);
  }
  function roll(el,from,to,out=false){
   const fx=el.animate([
    {transform:'translateY('+from+'px)',opacity:out?1:0},
    {opacity:out ? .56 : .96,offset:out ? .55 : .42},
    {transform:'translateY('+to+'px)',opacity:out?0:1}
   ],{id:'rtb-cell-turn',duration:300,easing:'cubic-bezier(.25,.64,.26,1)',fill:'backwards'});
   effects.add(fx);
   fx.onfinish=fx.oncancel=()=>{effects.delete(fx);if(out){el.remove();copies.delete(el);}};
  }
  function update(panel,m){
   if(!panel||panel.dataset.rankDock!=='strip'||!panel.hasAttribute('data-rank-open')||
     !active||!visible||doc.hidden||media?.matches||m.item?.soldPrice||m.state?.mode==='sold'){
    reset();return;
   }
   const list=panel.querySelector('ol');
   if(!list?.children.length||typeof list.animate!=='function'){reset();return;}
   const key=JSON.stringify([m.channel?.id,m.item?.id,m.state?.mode]);
   if(last?.panel===panel&&last.key===key)return;
   const before=last,rows=Array.from(list.children);
   const names=rows.map(li=>li.querySelector('.rtb-buyer-name')?.textContent);
   last={panel,key,rows,names};
   stop();
   if(!before||before.key!==key||before.rows.length!==rows.length)return;
   const now=view.performance.now(),rapid=now-lastChange<300;
   lastChange=now;
   if(!rapid)for(const [index,li] of rows.entries()){
    const bar=li.querySelector('.rtb-share');
    if(!bar?.animate)continue;
    const old=Number(before.rows[index].style.getPropertyValue('--rtb-ratio'));
    const next=Number(li.style.getPropertyValue('--rtb-ratio'));
    if(!Number.isFinite(old+next)||old===next)continue;
    const fx=bar.animate([{transform:'scaleX('+old+')'},{transform:'scaleX('+next+')'}],
     {duration:380,easing:'cubic-bezier(.2,.8,.2,1)'});
    effects.add(fx);fx.onfinish=fx.oncancel=()=>effects.delete(fx);
   }
   if(rapid||!names.some((name,i)=>name!==before.names[i]))return;
   const height=rows[0].offsetHeight;
   if(!height)return;
   try{
    rows.forEach((li,i)=>{
     if(names[i]===before.names[i])return;
     const previous=before.names.indexOf(names[i]);
     const dir=previous<0||previous>i?1:-1;
     const outgoing=doc.createElement('div');
     outgoing.className='rtb-outgoing';
     outgoing.setAttribute('aria-hidden','true');
     for(const selector of ['.rtb-buyer-name','.rtb-buyer-total']){
      const prev=before.rows[i].querySelector(selector),next=li.querySelector(selector);
      if(!prev||!next)continue;
      outgoing.append(prev.cloneNode(true));
      roll(next,dir*height,0);
     }
     li.append(outgoing);copies.add(outgoing);
     roll(outgoing,0,-dir*height,true);
    });
   }catch{stop();} // A source that cannot animate still shows the current result.
  }
  return {update,release};
 }
 function createRankCue(view,effects){
  const clock=effects?.clock||view;
  let signature=null,channelId,active=false,timer=null,node=null,muted=false;
  const clear=()=>{if(timer!==null)clock.clearTimeout(timer);timer=null;};
  const motion=()=>!view.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function close(){
   active=false;timer=null;
   if(!node)return;
   delete node.dataset.rankOpen;
   if(motion()){
    node.dataset.rankLeaving='1';
    const delay=effects?.leave?.(node)||170;
    timer=clock.setTimeout(()=>{if(node)delete node.dataset.rankLeaving;timer=null;},delay);
   }
  }
  return (element,model,preview=false)=>{
   const id=model?.channel?.id,rows=(model?.vendorLeaders||model?.buyerLeaders)?.amount?.slice(0,3)||[];
   // Manual hiding owns the transition. Don't spin a second cue timer or
   // run rank-change effects behind it. Keep the open marker for the exit.
   const revealing=muted&&channelId===id;
   muted=!!element&&model?.state?.page2BuyerAmountOn===false;
   if(muted){
    clear();
    if(node&&(active||node.dataset.rankLeaving))effects?.cancel?.(node);
    node=element;channelId=id;active=false;signature=null;
    delete node.dataset.rankLeaving;
    return;
   }
   const next=JSON.stringify(rows.map(r=>[r.name,r.total,!!r.provisional]));
   if(channelId!==id||!element||preview||!rows.length){
    clear();active=false;channelId=id;signature=null;
    if(effects&&node){effects.cancel?.(node);delete node.dataset.rankLeaving;delete node.dataset.rankOpen;}
   }
   node=element;
   if(!node){signature='[]';return;}
   const changed=next!==signature;
   if(preview){
    node.dataset.rankOpen='1';
   }else if(changed&&rows.length&&(revealing||signature!==null||rows.some(r=>r.provisional))){
    clear();
    delete node.dataset.rankLeaving;
    node.dataset.rankOpen='1';
    if(!active&&!revealing&&motion()&&!effects?.enter?.(node))node.querySelector('.rtb-standings')?.animate?.(
     [{transform:'translateY(10%)',opacity:0},{transform:'translateX(0)',opacity:1}],
     {duration:240,easing:'cubic-bezier(.2,.8,.2,1)'});
    active=true;timer=clock.setTimeout(close,5000);
   }else if(active)node.dataset.rankOpen='1';
   else delete node.dataset.rankOpen;
   signature=next;
  };
 }
 function hydrate(stage,model,rankEffects){
  const view=stage?.ownerDocument?.defaultView;
  if(view&&model&&stage.ownerDocument.body.dataset.broadcastMaterial==='rtb-signal'&&model.page===2){
   if(!rankCues.has(stage))rankCues.set(stage,createRankCue(view,rankEffects));
   const panel=stage.querySelector('.rtb-buyers:not([data-layout-hidden="1"])');
   const pinned=panel?.dataset.rankDock==='strip'&&!panel.hasAttribute('data-rank-swap');
   rankCues.get(stage)(panel,model,pinned||model.editor||stage.ownerDocument.body.dataset.atelierPreview==='1');
   if(!rankTurns.has(stage))rankTurns.set(stage,makeStripTurn(view));
   rankTurns.get(stage).update(model.state?.page2BuyerAmountOn===false?null:panel,model);
  }else if(rankCues.has(stage)){
   rankCues.get(stage)(null);rankCues.delete(stage);
   rankTurns.get(stage)?.release();rankTurns.delete(stage);
  }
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
 // End the single-line leader at a complete glyph, without an ellipsis.
 // Keep the full public alias for the result card and accessibility tree.
 let glyphs;
 function clipLeader(name,gala=false){
  if(!name?.firstChild||!name.clientWidth)return;
  let text=name.textContent;
  if(gala&&name.title){
   // A bracketed shop prefix can otherwise be the only visible part of a
   // bidder's alias. Keep the complete public alias in the accessible label.
   if(text!==name.title)name.textContent=text=name.title;
   if(name.scrollWidth>name.clientWidth){
    const short=text.replace(/^\[[^\]]+\]\s*(?=\S)/u,'');
    if(short!==text){name.setAttribute('aria-label',text);name.textContent=text=short;}
   }
  }
  if(name.scrollWidth<=name.clientWidth){name.style.removeProperty('clip-path');return;}
  const box=name.getBoundingClientRect(),range=name.ownerDocument.createRange();
  if(!box.width)return;
  const stops=typeof Intl.Segmenter==='function'?
   Array.from((glyphs||=new Intl.Segmenter('ko',{granularity:'grapheme'})).segment(text),s=>s.index):Array.from(text.matchAll(/./gu),s=>s.index);
  let a=0,b=stops.length,edge=0;
  range.setStart(name.firstChild,0);
  while(a<b){
   const mid=(a+b)>>1;
   range.setEnd(name.firstChild,stops[mid]);
   const w=range.getBoundingClientRect().width;
   if(w<=box.width-.5){edge=w;a=mid+1;}else b=mid;
  }
  const end=stops[a-1]||0,breakAt=text.lastIndexOf(' ',end);
  if(breakAt>0&&end-breakAt<=3){
   range.setEnd(name.firstChild,breakAt);
   const w=range.getBoundingClientRect().width;
   if(w>box.width*(gala ? .62 : .72))edge=w;
  }
  name.style.clipPath='inset(0 '+(100*(1-edge/box.width))+'% 0 0)';
 }
 // A long price may be fitted in the last pass. Measure the alias only
 // after the price has settled and the flex row has given back spare width.
 function finish(container){
  if(container?.ownerDocument?.body?.dataset?.broadcastVariant!=='material-grand-palace')return;
  const block=container.closest?.('[data-material-bid-block]')||container.querySelector?.('[data-material-bid-block]');
  if(block)clipLeader(block.querySelector('.mob-bid-name'),true);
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
   const defaults=rtbDefaults||(rtbDefaults=Layout.defaults('material-rtb-signal'));
   // Wide rectangles show a horizontal strip. Preserve an operator's narrow
   // layout as a vertical table. Measure slots, not the entrance transforms.
   const strip=parseFloat(ranks.style.getPropertyValue('--layout-width'))>=45;
   ranks.dataset.rankDock=strip?'strip':'side';
   if(strip){
    const totals=Array.from(ranks.querySelectorAll('li > .rtb-buyer-total'));
    for(const el of totals)el.style.removeProperty('font-size');
    const sizes=totals.map(el=>el.clientWidth&&el.scrollWidth>el.clientWidth?
     Math.floor(parseFloat(el.ownerDocument.defaultView.getComputedStyle(el).fontSize)*el.clientWidth/el.scrollWidth*10)/10:0);
    totals.forEach((el,i)=>{if(sizes[i])el.style.fontSize=sizes[i]+'px';});
    for(const el of ranks.querySelectorAll('li > .rtb-buyer-name'))clipLeader(el);
   }else for(const el of ranks.querySelectorAll('li > .rtb-buyer-total,li > .rtb-buyer-name')){
    el.style.removeProperty('font-size');el.style.removeProperty('clip-path');
   }
   const terms=!scene.hasAttribute('data-rtb-terms-off')&&scene.querySelector('.rtb-terms:not([data-layout-hidden="1"])');
   const swap=terms&&ranks.offsetTop<terms.offsetTop+terms.offsetHeight&&terms.offsetTop<ranks.offsetTop+ranks.offsetHeight&&
    ranks.offsetLeft<terms.offsetLeft+terms.offsetWidth&&terms.offsetLeft<ranks.offsetLeft+ranks.offsetWidth;
   if(swap)ranks.dataset.rankSwap='1';else delete ranks.dataset.rankSwap;
   if(sold&&Math.abs(parseFloat(sold.style.getPropertyValue('--layout-y'))-defaults['p2-sold'].y)<.01){
    const bottom=strip&&ranks.offsetTop>scene.clientHeight*.68?ranks.offsetTop-12*scale:scene.clientHeight*.91;
    sold.style.setProperty('--rtb-award-limit',Math.max(0,bottom-sold.offsetHeight)+'px');
   }else sold?.style.removeProperty('--rtb-award-limit');
  }
  if(!ranks)sold?.style.removeProperty('--rtb-award-limit');
  const block=scene.querySelector('[data-material-bid-block="1"]');if(!block)return;
  const gala=scene.ownerDocument.body.dataset.broadcastVariant==='material-grand-palace';
  if(rtb&&!gala)clipLeader(block.querySelector('.mob-bid-name'));
  const number=(key,fallback)=>{const n=parseFloat(block.style.getPropertyValue(key));return Number.isFinite(n)?n:fallback;};
  const {base,ceiling}=bidWidthLimits(100,number('--layout-x',2.5),number('--layout-width',18.5));
  block.style.setProperty('--mat-bids-min',base+'%');
  block.style.setProperty('--mat-bids-max',ceiling+'%');
  // Only dense rails (e.g. three maximum-length aliases) need the compact
  // rhythm. A normal bid immediately restores the operator's chosen size.
  delete block.dataset.bidDense;
  delete block.dataset.bidCondensed;
  if(gala){
   if(block.querySelector('.mob-bid-row'))block.dataset.galaBid='1';else delete block.dataset.galaBid;
   block.style.removeProperty('--gala-bid-top');
  }
  const ticker=scene.querySelector('.mob-ticker');
  let bottom=ticker?.offsetHeight?ticker.offsetTop:scene.clientHeight*.98;
  if(ranks?.offsetHeight&&ranks.offsetTop>block.offsetTop&&
     ranks.offsetLeft<block.offsetLeft+block.offsetWidth&&block.offsetLeft<ranks.offsetLeft+ranks.offsetWidth){
   bottom=Math.min(bottom,ranks.offsetTop);
   if(gala){
    const label=ranks.querySelector('.gala-vendor-label');
    if(label?.offsetHeight&&block.offsetLeft<ranks.offsetLeft+label.offsetLeft+label.offsetWidth&&
       ranks.offsetLeft+label.offsetLeft<block.offsetLeft+block.offsetWidth){
     bottom=Math.min(bottom,ranks.offsetTop+label.offsetTop);
    }
   }
  }
  if(gala){
   // Lift the single row clear of the ranking strip instead of shrinking
   // it like a three-row rail. Never write the adjustment to the layout.
   block.style.setProperty('--gala-bid-top',Math.max(0,bottom-8*scale-block.offsetHeight)+'px');
   return;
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
 return Object.freeze({PAGE_MS,notePages,noteLines,flow,hydrate,bidWidthLimits,prepare,finish,logoDock,createRankCue});
});
