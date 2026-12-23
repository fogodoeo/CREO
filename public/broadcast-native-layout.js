(function(root,factory){
 'use strict';
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.CreoBroadcastNativeLayout=api;
})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const textSlots=new Set(['p2-info','p2-progress','p2-bidders','p2-price','p2-sold']);
 const throneTextSlots=new Set(['p2-bid-terms','p2-buyer-amount','p2-buyer-count']);
 const watches=new WeakMap();
 const finite=(value,fallback)=>value!==null&&value!==''&&Number.isFinite(Number(value))?Number(value):fallback;
 const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
 const maxFontScale=(variant,slot)=>variant==='material-grand-palace'&&slot==='p2-bidders'?4:2.5;
 const supports=(theme,slot,variant)=>theme==='native-studio'&&(textSlots.has(slot)||(variant==='material-clab-throne'&&throneTextSlots.has(slot)));
 const automatic=(theme,slot,value,variant)=>supports(theme,slot,variant)&&value?.autoWidth!==false;
 const rightAnchored=(theme,slot)=>theme==='native-studio'&&slot==='p2-info';
 // National placements without an explicit edge already used the 98% camera-safe anchor.
 const rightEdge=value=>clamp(finite(value?.rightEdge,98),4,120);
 const move=(theme,slot,value,dx,dy)=>({...value,...(rightAnchored(theme,slot)?{rightEdge:rightEdge(value)+dx}:{x:value.x+dx}),y:value.y+dy});
 const resize=(theme,slot,value,dx,dy)=>({...value,...(rightAnchored(theme,slot)?{rightEdge:rightEdge(value)}:{}),width:value.width+(rightAnchored(theme,slot)?-dx:dx),height:value.height+dy});
 const set=(element,key,value)=>element.style?.setProperty(key,String(value));
 const backgroundOnly=element=>Boolean(element?.ownerDocument?.body?.dataset?.broadcastMaterial)&&!/(?:photo|logo|banner|frame|effect)$/.test(element?.dataset?.layoutSlot||'');
 function paintOpacity(element,value){
  const background=backgroundOnly(element),opacity=clamp(finite(value?.opacity,100),0,100)/100;
  element.dataset.layoutOpacityTarget=background?'background':'element';
  set(element,'--layout-opacity',background?1:opacity);
  set(element,'--layout-background-opacity',background?clamp(finite(value?.backgroundOpacity,value?.opacity??100),0,100)/100:1);
 }

 function fit(element){
  if(!element?.style)return 1;
  set(element,'--native-fit-scale',1);
  const bounds=element.closest?.('[data-native-fit-bounds]')||element.closest?.('[data-layout-slot]');
  const limits=()=>{
   const computed=bounds&&bounds!==element?element.ownerDocument?.defaultView?.getComputedStyle?.(bounds):null;
   const space=(size,start,end)=>Math.max(0,size-(parseFloat(computed?.[start])||0)-(parseFloat(computed?.[end])||0));
   const boundWidth=bounds?space(bounds.clientWidth,'paddingLeft','paddingRight'):0;
   const boundHeight=bounds?space(bounds.clientHeight,'paddingTop','paddingBottom'):0;
   return{width:boundWidth?Math.min(element.clientWidth,boundWidth):element.clientWidth,height:boundHeight?Math.min(element.clientHeight,boundHeight):element.clientHeight};
  };
  const {width,height}=limits();
  const rail=element.dataset?.nativeFit==='rail',box=element.dataset?.nativeFit==='box';
  if(!width||(rail||box)&&!height)return 1;
  // Right-aligned nowrap text can overflow on the left without increasing scrollWidth.
  const glyphs=()=>{const range=element.ownerDocument?.createRange?.();if(!range)return null;range.selectNodeContents(element);return range.getBoundingClientRect?.()||null;};
  // Font changes can resize flex/grid tracks. Reusing the initial width would
  // approve glyphs that no longer fit the final, narrower content box. Keep the
  // original height ceiling so intrinsic line-height cannot recursively shrink.
  const fits=()=>{
   const {width}=limits();
   // A rotating face has a projected bounding rect. Its flex children remain
   // in normal flow, so use only the untransformed layout for these rows.
   if(rail)return element.scrollWidth<=width+1&&element.scrollHeight<=height+1;
   const text=glyphs();
   return element.scrollWidth<=width+1&&(!text||text.width<=width+1)&&(!box||element.scrollHeight<=height+1&&(!text||text.height<=height+1));
  };
  if(fits())return 1;
  let low=clamp(finite(element.dataset?.nativeFitMin,.25),.1,1),high=1;
  for(let n=0;n<12;n++){
   const scale=(low+high)/2;set(element,'--native-fit-scale',scale);
   if(fits())low=scale;else high=scale;
  }
  const scale=Math.floor(low*1000)/1000;
  set(element,'--native-fit-scale',scale);
  return scale;
 }
 function fitInfo(element){
  if(element?.dataset?.nativeInfoFit!=='1')return 1;
  delete element.dataset.contentGrow;
  set(element,'--mat-info-fit',1);
  if(element.dataset?.contentFlow==='auto')return 1;
  if(element.dataset?.textAutoWidth!=='0'||element.dataset?.layoutCustom!=='1')return 1;
  const box=element.getBoundingClientRect(),children=[...element.children].filter(child=>!child.classList?.contains('creo-layout-handle'));
  if(!box.width||!box.height||!children.length)return 1;
  const fits=()=>children.every(child=>{const b=child.getBoundingClientRect();return b.right<=box.right+1&&b.left>=box.left-1&&b.bottom<=box.bottom+1&&child.scrollWidth<=child.clientWidth+1;});
  if(fits())return 1;
  // The manual rectangle is a target. At its legibility floor, an adaptive
  // card may grow vertically rather than reduce the copy to thumbnail type.
  const floor=finite(element.dataset.contentFitMin,0);
  const requested=finite(element.style.getPropertyValue?.('--layout-font-scale'),1);
  let low=floor?clamp(floor/Math.max(1,requested),.18,1):.18,high=1;
  if(floor){
   set(element,'--mat-info-fit',low);
   if(!fits()){element.dataset.contentGrow='1';return low;}
  }
  for(let n=0;n<12;n++){const scale=(low+high)/2;set(element,'--mat-info-fit',scale);if(fits())low=scale;else high=scale;}
  const scale=Math.floor(low*1000)/1000;set(element,'--mat-info-fit',scale);return scale;
 }
 function fitAll(container){
  container?.ownerDocument?.defaultView?.CreoBroadcastMaterialContent?.prepare?.(container);
  for(const element of container?.querySelectorAll?.('[data-native-info-fit]')||[])fitInfo(element);
  if(container?.matches?.('[data-native-info-fit]'))fitInfo(container);
  if(container?.matches?.('[data-native-fit]'))fit(container);
  for(const element of container?.querySelectorAll?.('[data-native-fit]')||[])fit(element);
  container?.ownerDocument?.defaultView?.CreoBroadcastMaterialContent?.finish?.(container);
 }
 function scheduleFit(element){
  const view=element?.ownerDocument?.defaultView;
  if(view?.requestAnimationFrame)view.requestAnimationFrame(()=>{if(element.isConnected!==false)fitAll(element);});
  else fitAll(element);
 }
 function paint(element,value,fitSoon=true){
  if(!element?.dataset)return;
  const slot=element.dataset.layoutSlot;
  element.dataset.nativeLayout='1';
  if(supports('native-studio',slot,element.ownerDocument?.body?.dataset?.broadcastVariant))element.dataset.textAutoWidth=value?.autoWidth===false?'0':'1';
  else delete element.dataset.textAutoWidth;
  if(slot==='p2-info'){
   set(element,'--text-anchor-right',rightEdge(value)+'%');
   element.dataset.nativeLower=finite(value?.y,0)>=50?'1':'0';
   if(element.dataset.contentFlow!==undefined){
    const defaultWidth=finite(element.dataset.contentDefaultWidth,NaN),defaultHeight=finite(element.dataset.contentDefaultHeight,NaN);
    if(!value||value.autoWidth===true)element.dataset.contentFlow='auto';
    else if(Number.isFinite(defaultWidth)&&Number.isFinite(defaultHeight))element.dataset.contentFlow=Math.abs(finite(value.width,defaultWidth)-defaultWidth)<=.01&&Math.abs(finite(value.height,defaultHeight)-defaultHeight)<=.01?'auto':'manual';
   }
  }
  if(slot==='p2-vendor-logo'&&element.dataset.contentDock!==undefined){
   const defaults=Object.fromEntries(['x','y','width','height'].map(key=>[key,finite(element.dataset['contentDefault'+key[0].toUpperCase()+key.slice(1)],NaN)]));
   if(!value)element.dataset.contentDock='auto';
   else if(Object.values(defaults).every(Number.isFinite))element.dataset.contentDock=Object.keys(defaults).every(key=>Math.abs(finite(value[key],defaults[key])-defaults[key])<=.01)?'auto':'manual';
  }
  set(element,'--text-anchor-y',clamp(finite(value?.y,0),0,96)+'vh');
  if(!value){
   delete element.dataset.layoutCustom;
   delete element.dataset.layoutHidden;
   for(const key of ['x','y','width','height','font-scale','opacity','background-opacity','content-width','content-height'])element.style?.removeProperty('--layout-'+key);
   delete element.dataset.layoutOpacityTarget;
   if(fitSoon)scheduleFit(element);
   return;
  }
  const coords={x:clamp(finite(value.x,0),0,96),y:clamp(finite(value.y,0),0,96),width:clamp(finite(value.width,30),1,100),height:clamp(finite(value.height,10),1,100)};
  element.dataset.layoutCustom='1';
  element.dataset.layoutHidden=value.visible===false?'1':'0';
  for(const [key,number]of Object.entries(coords))set(element,'--layout-'+key,number+'%');
  const variant=element.ownerDocument?.body?.dataset?.broadcastVariant;
  set(element,'--layout-font-scale',clamp(finite(value.fontScale,1),.5,maxFontScale(variant,slot)));
  paintOpacity(element,value);
  // Generic editor paint still writes these aliases; native CSS intentionally uses exact dimensions.
  set(element,'--layout-content-width',coords.width+'%');
  set(element,'--layout-content-height',coords.height+'%');
  if(fitSoon)scheduleFit(element);
 }
 function resolve(stage,state,page){
  const placements={...(state?.layoutPlacements||{})},legacy=placements['p1-hosts'];
  if(Number(page)===1&&legacy){
   const slots=['p1-host-1','p1-host-2','p1-host-3'].filter(slot=>stage.querySelector?.(`[data-layout-slot="${slot}"]`));
   if(!slots.length)return placements;
   const width=Math.max(1,finite(legacy.width,53)),gap=Math.min(1,width/(slots.length*8)),cardWidth=Math.max(1,(width-gap*(slots.length-1))/slots.length),baseX=finite(legacy.x,0);
   slots.forEach((slot,index)=>{if(!placements[slot])placements[slot]={...legacy,x:baseX+(slots.length-1-index)*(cardWidth+gap),width:cardWidth};});
  }
  return placements;
 }
 function observe(stage,elements){
  const view=stage.ownerDocument?.defaultView;
  if(!view?.ResizeObserver)return;
  let watch=watches.get(stage);
  if(!watch){
   watch={elements:new Set(),sizes:new WeakMap(),pending:false};
   const schedule=()=>{if(watch.pending)return;watch.pending=true;view.requestAnimationFrame(()=>{watch.pending=false;if(stage.isConnected!==false)fitAll(stage);});};
   watch.observer=new view.ResizeObserver(entries=>{
    let changed=false;
    for(const {target}of entries){const size=target.clientWidth+':'+target.clientHeight;if(watch.sizes.get(target)!==size){watch.sizes.set(target,size);changed=true;}}
    if(changed)schedule();
   });
   watch.observer.observe(stage);
   stage.ownerDocument.fonts?.ready.then(schedule);
   watches.set(stage,watch);
  }
  for(const old of watch.elements)if(!elements.includes(old)){watch.observer.unobserve(old);watch.elements.delete(old);}
  for(const element of elements)if(!watch.elements.has(element)){
   // RTB replaces the bid and rank nodes on a price change. apply() just
   // fitted them. Only a different size warrants a second full-scene fit.
   if(stage.ownerDocument?.body?.dataset?.broadcastMaterial==='rtb-signal'&&
      ['p2-bidders','p2-buyer-amount'].includes(element.dataset.layoutSlot)){
    watch.sizes.set(element,element.clientWidth+':'+element.clientHeight);
   }
   watch.observer.observe(element);watch.elements.add(element);
  }
 }
 function apply(stage,state,page){
  const placements=resolve(stage,state,page),prefix='p'+Number(page)+'-';
  const elements=[...(stage?.querySelectorAll?.('[data-layout-slot]')||[])].filter(element=>element.dataset.layoutSlot.startsWith(prefix));
  const sharedTickerScale=clamp(finite(placements['p1-ticker']?.fontScale??placements['p2-ticker']?.fontScale,1),.5,2.5);
  const ticker=placements['p'+Number(page)+'-ticker'];
  const maxBottom=state?.['page'+Number(page)+'TickerOn']!==false&&ticker?.visible!==false?clamp(finite(ticker?.y,98),0,98):98;
  for(const element of elements){
   const slot=element.dataset.layoutSlot;
   paint(element,placements[slot],false);
   if(slot.endsWith('-ticker'))set(element,'--layout-font-scale',sharedTickerScale);
   if(slot==='p2-bidders'||slot==='p2-parents')set(element,'--p2-info-font-scale',clamp(finite(placements['p2-info']?.fontScale,1),.5,2.5));
   if(slot.startsWith('p1-host-')||slot==='p2-bidders')set(element,'--native-max-bottom',maxBottom+'%');
  }
  fitAll(stage);
  observe(stage,elements);
  return placements;
 }
 function release(stage){
  const watch=watches.get(stage);
  if(!watch)return;
  watch.observer.disconnect();
  watches.delete(stage);
 }
 function adapter(legacy){
  const api={...legacy};
  for(const [name,method]of Object.entries({supports,automatic,rightAnchored,move,resize}))api[name]=(theme,...args)=>theme==='native-studio'?method(theme,...args):legacy[name](theme,...args);
  api.rightEdge=(value,theme)=>theme==='native-studio'?rightEdge(value):legacy.rightEdge(value,theme);
  api.apply=(element,theme,slot,value)=>{
   if(theme!=='native-studio')return legacy.apply(element,theme,slot,value);
   element.dataset.layoutSlot=slot;
   paint(element,value);
  };
  return Object.freeze(api);
 }
 return Object.freeze({apply,paint,paintOpacity,backgroundOnly,resolve,fit,fitAll,release,adapter,supports,automatic,rightAnchored,rightEdge,move,resize,maxFontScale});
});
