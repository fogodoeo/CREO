(function(root,factory){
 'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastCueMotion=api;
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const slots=new Set(['p2-info','p2-bidders','p2-price','p2-parents','p2-vendor-logo','p2-progress']);
 const EASE='cubic-bezier(.22,1,.36,1)';
 function create(stage,env={}){
  const win=env.window||stage.ownerDocument.defaultView,doc=stage.ownerDocument;
  const reduced=env.reduced||(()=>win.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const delay=env.setTimeout||win.setTimeout.bind(win),clear=env.clearTimeout||win.clearTimeout.bind(win);
  let state=null,epoch=0,closed=false,timer=null,shown=doc.visibilityState!=='hidden',sourceActive=null,sourceVisible=null,disposed=false;
  const running=new Map(),targets=new WeakMap(),listeners=[];
  const alpha=el=>{const computed=win.getComputedStyle(el),authored=computed.getPropertyValue?.('--layout-opacity')?.trim();const value=Number(authored||computed.opacity);return Number.isFinite(value)?value:1;};
  const nodes=()=>[...stage.querySelectorAll('[data-layout-slot]')].filter(e=>slots.has(e.dataset.layoutSlot)&&win.getComputedStyle(e).display!=='none');
  function cancel(){epoch++;if(timer!==null){clear(timer);timer=null;}for(const a of running.values())a.cancel?.();running.clear();}
  function play(el,frames,options){const a=el.animate?.(frames,options);if(a){running.get(el)?.cancel?.();running.set(el,a);targets.set(el,frames.at(-1).opacity);}return a;}
  function edge(el){const b=el.getBoundingClientRect(),s=stage.getBoundingClientRect();return b.left+b.width/2<s.left+s.width/2?-(b.right-s.left+36):s.right-b.left+36;}
  function ordered(){return nodes().sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top);}
  function hide(el){play(el,[{opacity:0},{opacity:0}],{duration:0,fill:'forwards'});}
  function enter(){
   cancel();closed=false;if(!shown||state?.editor||state?.phase!=='live'||!state?.key)return;
   if(reduced())return;
   const group=ordered(),sides={left:0,right:0},stamp=epoch;
   for(const el of group){const x=edge(el),side=x<0?'left':'right',index=sides[side]++,opacity=alpha(el);
    const a=play(el,[{translate:x+'px 0',opacity:0},{translate:'0px 0',opacity}],{duration:380,delay:index*65,easing:EASE,fill:'both'});
    a?.finished?.then(()=>{if(epoch===stamp&&running.get(el)===a){a.cancel();running.delete(el);}}).catch(()=>{});
   }
  }
  function leave(immediate=false){
   closed=true;const group=ordered(),sides={left:0,right:0};
   for(const el of group){if(immediate||reduced()||!shown){hide(el);continue;}const x=edge(el),side=x<0?'left':'right',index=sides[side]++,opacity=alpha(el);
    play(el,[{translate:'0px 0',opacity},{translate:x+'px 0',opacity:0}],{duration:300,delay:index*40,easing:EASE,fill:'forwards'});
   }
  }
  function sold(){
   cancel();closed=false;if(state?.editor)return;
   const notice=stage.querySelector('[data-layout-slot="p2-sold"]');
   if(notice&&!reduced()&&shown){const a=play(notice,[{opacity:0,translate:'0 12px'},{opacity:alpha(notice),translate:'0 0'}],{duration:220,easing:EASE,fill:'both'});a?.finished?.then(()=>{if(running.get(notice)===a){a.cancel();running.delete(notice);}}).catch(()=>{});}
   // The sold message reads first. This timer belongs to this lot only.
   const stamp=epoch;timer=delay(()=>{timer=null;if(stamp===epoch&&state?.phase==='sold')leave();},900);
  }
  function update(next){
   if(disposed)return;const before=state;state={...next};
   if(next.page!==2||next.editor||!['live','sold'].includes(next.phase)||!next.key){cancel();closed=false;return;}
   if(!before||before.page!==next.page||before.key!==next.key||before.phase!==next.phase||before.theme!==next.theme||before.editor!==next.editor){
    if(next.phase==='live')enter();else sold();return;
   }
   // A data refresh may replace a node; it cannot replay a cue or resurrect an exited rail.
   for(const [el,a]of running)if(el.isConnected===false){a.cancel?.();running.delete(el);}
   // A live opacity edit wins immediately, even during a staggered entrance.
   if(!closed)for(const [el,a]of running)if(Math.abs(alpha(el)-targets.get(el))>.001){a.cancel?.();running.delete(el);}
   if(closed)for(const el of nodes())if(!running.has(el))hide(el);
  }
  function visibility(){
   const next=doc.visibilityState!=='hidden'&&sourceActive!==false&&sourceVisible!==false;if(next===shown)return;
   shown=next;if(!shown){cancel();return;}if(state?.phase==='live')enter();else if(state?.phase==='sold'){cancel();leave(true);}
  }
  function listen(target,name,fn){target.addEventListener?.(name,fn);listeners.push(()=>target.removeEventListener?.(name,fn));}
  listen(win,'obsSourceActiveChanged',event=>{if(typeof event.detail?.active==='boolean'){sourceActive=event.detail.active;visibility();}});
  listen(win,'obsSourceVisibleChanged',event=>{if(typeof event.detail?.visible==='boolean'){sourceVisible=event.detail.visible;visibility();}});
  listen(doc,'visibilitychange',visibility);
  return {update,replay:enter,dispose(){cancel();disposed=true;listeners.forEach(off=>off());},getState:()=>({phase:state?.phase,key:state?.key,closed,shown})};
 }
 return Object.freeze({create});
});
