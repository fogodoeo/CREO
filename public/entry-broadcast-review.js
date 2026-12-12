(function(root){
 'use strict';
 let dialog,frame,viewport,message,confirm,options,payload,bounds,busy=false,sequence=0,abort,loadTimer;
 const $=id=>document.getElementById(id);
 let view='zoom',choice='',ready=false;
 const labels={sire:'부',dam:'모',sibling:'동배',hatchling:'해츨링'};
 function parents(){return payload?.items[0]?.attributes?.parents||[];}
 function fit(){
  if(!frame||!payload||!dialog.open)return;
  // The broadcast renderer also uses the Web Animations API for its entrance.
  // Complete those finite animations only in this isolated review frame.
  for(const animation of frame.contentDocument?.getAnimations?.()||[]){
   if(animation.effect?.target?.matches?.('[data-layout-slot]')&&Number.isFinite(animation.effect.getComputedTiming().endTime)) animation.finish();
  }
  const selector=view==='photos'?'[data-layout-slot="p2-parents"]':'[data-layout-slot="p2-info"]';
  const layer=frame.contentDocument?.querySelector(selector);
  let rect=layer?.getBoundingClientRect() || bounds;
  if(layer){
   const rects=[layer,...layer.querySelectorAll('*')].filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect());
   if(rects.length){
    const x=Math.min(...rects.map(r=>r.left)),y=Math.min(...rects.map(r=>r.top));
    rect={x,y,width:Math.max(...rects.map(r=>r.right))-x,height:Math.max(...rects.map(r=>r.bottom))-y};
   }
  }
  const crop=view!=='full' && rect?.width>0 && rect.height>0;
  const box=crop?{x:Math.max(0,rect.x-16),y:Math.max(0,rect.y-16),width:rect.width+32,height:rect.height+32}:{x:0,y:0,width:1920,height:1080};
  const scale=Math.min(viewport.clientWidth/box.width,crop?1.34:1);
  viewport.style.height=Math.ceil(box.height*scale)+'px';
  frame.style.transform='translate('+((viewport.clientWidth-box.width*scale)/2-box.x*scale)+'px,'+(-box.y*scale)+'px) scale('+scale+')';
  for (const id of ['full','zoom','photos']) $('entry-review-'+id).setAttribute('aria-pressed',String(view===id));
  $('entry-review-picks').hidden=view!=='photos'||parents().length<2;
  $('entry-review-caption').textContent=view==='photos'?(choice?'선택한 사진을 보고 있어요. 방송에서는 5초마다 바뀌어요.':parents().length>1?'사진은 5초마다 바뀌어요.':'방송에 표시될 참고 사진이에요.'):'개체 번호는 편성 후 확정돼요.';
 }
 function previewPhoto(role){
  choice=role;
  const item=payload.items[0], refs=parents().filter(p=>!role||p.role===role);
  const selected=role?{...payload,items:[{...item,attributes:{...item.attributes,parents:refs}}]}:payload;
  frame.contentWindow.postMessage({type:'creo-entry-preview',payload:selected},location.origin);
  for(const button of $('entry-review-picks').children)button.setAttribute('aria-pressed',String(button.dataset.role===role));
 }
 function tabs(){
  $('entry-review-photos').hidden=!parents().length;
  const picks=$('entry-review-picks');
  picks.replaceChildren();
  for(const role of ['',...parents().map(p=>p.role)]){
   const button=document.createElement('button');
   button.type='button';button.dataset.role=role;button.textContent=labels[role]||'자동';
   button.setAttribute('aria-pressed',String(!role));
   button.onclick=()=>previewPhoto(role);
   picks.append(button);
  }
 }
 function close(){if(busy)return;sequence++;clearTimeout(loadTimer);abort?.abort();dialog.close();frame.src='about:blank';payload=null;}
 function init(){
  if(dialog)return;
  dialog=document.createElement('dialog');dialog.id='entry-review-dialog';dialog.className='entry-review-dialog';dialog.setAttribute('aria-labelledby','entry-review-title');
  dialog.innerHTML=`<header class="entry-review-head"><h2 id="entry-review-title">송출 미리보기</h2>
    <button type="button" id="entry-review-close" class="icon-button" aria-label="미리보기 닫기">×</button></header>
   <div class="entry-review-body">
    <div class="entry-review-switch" role="group" aria-label="확인할 화면">
     <button type="button" id="entry-review-zoom" aria-pressed="true">개체 정보</button>
     <button type="button" id="entry-review-photos" aria-pressed="false" hidden>참고 사진</button>
     <button type="button" id="entry-review-full" aria-pressed="false">P2 전체</button>
    </div>
    <p id="entry-review-message" role="status"></p>
    <div id="entry-review-viewport"><iframe title="작성한 개체의 P2 송출 미리보기" tabindex="-1" id="entry-review-frame"></iframe></div>
    <div id="entry-review-picks" role="group" aria-label="참고 사진 선택" hidden></div>
    <p class="entry-review-caption" id="entry-review-caption"></p>
    <button type="button" id="entry-review-retry" class="secondary" hidden>미리보기 다시 불러오기</button>
   </div>
   <footer class="entry-review-actions"><button type="button" id="entry-review-edit" class="secondary">내용 수정</button>
    <button type="button" id="entry-review-submit" class="primary" disabled>이대로 검토 요청</button></footer>`;
  document.body.append(dialog);frame=$('entry-review-frame');viewport=$('entry-review-viewport');message=$('entry-review-message');confirm=$('entry-review-submit');
  $('entry-review-close').onclick=$('entry-review-edit').onclick=close;
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  for(const id of ['full','zoom','photos']) $('entry-review-'+id).onclick=()=>{
   if(!payload||!ready)return;
   if(choice&&id!=='photos')previewPhoto('');
   view=id;fit();
  };
  $('entry-review-retry').onclick=()=>load();
  confirm.onclick=async()=>{
   if(busy||!payload||!ready)return;busy=true;confirm.disabled=true;$('entry-review-edit').disabled=$('entry-review-close').disabled=true;message.textContent='검토 요청을 보내고 있어요…';
   try{const ok=await options.onSubmit();busy=false;if(ok){close();return;}message.textContent=options.error();}catch(error){busy=false;message.textContent=error.message;}
   finally{busy=false;confirm.disabled=!payload;$('entry-review-edit').disabled=$('entry-review-close').disabled=false;}
  };
  frame.onload=()=>{
   if(!payload||!dialog.open||!frame.contentDocument?.getElementById('stage'))return;
   // Measure the resting frame, not the first frame of the on-air slide-in.
   const style=frame.contentDocument.createElement('style');
   style.textContent='#stage,#stage *{animation:none!important;transition:none!important}';
   frame.contentDocument.head.append(style);previewPhoto('');
  };
  window.addEventListener('message',event=>{
   if(!dialog.open||event.origin!==location.origin||event.source!==frame.contentWindow||event.data?.type!=='creo-entry-preview-ready')return;
   if(!payload)return;
   const token=sequence,doc=frame.contentDocument;
   bounds=event.data.bounds;
   Promise.resolve(doc?.fonts?.ready).then(()=>requestAnimationFrame(()=>{
    if(token!==sequence||!payload||!dialog.open||doc!==frame.contentDocument)return;
    fit();
    if(ready||busy)return;
    clearTimeout(loadTimer);ready=true;message.textContent='';confirm.disabled=false;
   }));
  });
  new ResizeObserver(fit).observe(viewport);
 }
 async function load(){
  const token=++sequence;clearTimeout(loadTimer);abort?.abort();abort=new AbortController();payload=null;bounds=null;view='zoom';choice='';ready=false;confirm.disabled=true;
  $('entry-review-picks').hidden=$('entry-review-photos').hidden=true;
  $('entry-review-caption').textContent='';message.textContent='송출 화면을 불러오고 있어요…';$('entry-review-retry').hidden=true;
  viewport.style.height='120px';dialog.querySelector('.entry-review-body').scrollTop=0;
  loadTimer=setTimeout(()=>{if(token!==sequence||!dialog.open)return;sequence++;abort.abort();payload=null;frame.src='about:blank';message.textContent='송출 화면을 불러오지 못했어요. 다시 시도해 주세요.';$('entry-review-retry').hidden=false;},15000);
  try{
   const response=await fetch('/api/platform/channels/'+encodeURIComponent(options.channelId)+'/broadcast?page=2',{cache:'no-store',signal:abort.signal});
   if(!response.ok)throw Error('송출 화면을 불러오지 못했어요. 다시 시도해 주세요.');
   const data=await response.json();if(token!==sequence||!dialog.open)return;
   if(data.channel?.id!==options.channelId)throw Error('송출 채널을 다시 확인해 주세요.');
   const e=options.entry,copy=root.CreoMorphTemplate.broadcastCopy(e),safe=v=>String(v||'').replace(/[|:]/g,' ');
   const references=['sire','dam','sibling','hatchling'].flatMap(role=>{const p=options.parents.find(p=>p.id===e[role+'Id']),detail=e.referenceDetails?.[role]||p,url=detail&&options.photoUrl(detail.photoId??p?.photoId);return url?[{role,name:detail.name||'',morph:detail.morph||'',media:[{url}]}]:[];});
   const item={id:'entry-preview-'+e.id,channelId:options.channelId,name:e.lot||'미정',vendorName:options.vendor?.name||'',status:'live',category:copy.morph,note:e.note||'',startPrice:0,bidLog:[],attributes:{morph_standard:'rtb-v1',checklist:`gender:${{male:'M',female:'F',unknown:'U'}[e.sex]||'U'}|weight:${safe(e.weight?Number(e.weight):'')}|birth:${safe(e.hatchDate?.slice(2).replace(/-/g,'.'))}|morph:${safe(copy.morph)}`,parents:references}};
   payload={...data,items:[item],assets:data.assets||[],state:{...data.state,mode:'live',activeItemId:item.id,page2InfoOn:true,page2NoteOn:true,page2ParentsOn:references.length>0,page2PhotoOn:false,page2PriceOn:false,page2BiddersOn:false,page2ProgressOn:false,page2TickerOn:false,page2BannerOn:false},itemProgress:{current:0,total:0,completed:0,remaining:0}};
   tabs();
   frame.src='/auction-live.html?channel='+encodeURIComponent(options.channelId)+'&page=2&entryPreview=1';fit();
  }catch(error){if(token!==sequence||error.name==='AbortError')return;clearTimeout(loadTimer);message.textContent=error.message;$('entry-review-retry').hidden=false;}
 }
 root.CreoEntryReview={async open(value){init();options=value;confirm.textContent=value.entry.reviewEdit?'이대로 수정 요청':'이대로 검토 요청';dialog.showModal();await load();}};
})(window);
