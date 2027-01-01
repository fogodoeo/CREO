(function(root){
 'use strict';
 let dialog,frame,viewport,message,confirm,options,payload,bounds,busy=false,sequence=0,abort,loadTimer;
 const $=id=>document.getElementById(id);
 let view='zoom',choice='',ready=false;
 const labels={sire:'부',dam:'모',sibling:'동배',hatchling:'해츨링'};
 const number=e=>e.lot||(/^[A-Za-z]\d{1,4}$/.test(e.code||'')?e.code:'');
 function parents(){return payload?.items[0]?.attributes?.parents||[];}
 function photos(){
  return parents().flatMap(p=>p.media.map((media,i)=>({
   key:p.role+(i?'-'+(i+1):''),
   label:labels[p.role]+(p.media.length>1?' '+(i+1):''),
   parent:{...p,media:[media]}
  })));
 }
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
   // Material layouts reserve extra transparent space for changing names.
   // Zoom the actual graphic, while leaving full-screen placement unmodified.
   const blocks=view==='zoom'&&layer.classList.contains('mob-info')?
     [...layer.querySelectorAll('.mob-info-head,.mob-info-main>:not(.mob-info-head),.mob-note>span,.mob-note:not(:has(span))')]:[];
   const rects=(blocks.length?blocks:[layer,...layer.querySelectorAll('*')]).filter(el=>el.getClientRects().length)
     .map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height);
   if(rects.length){
    const x=Math.min(...rects.map(r=>r.left)),y=Math.min(...rects.map(r=>r.top));
    rect={x,y,width:Math.max(...rects.map(r=>r.right))-x,height:Math.max(...rects.map(r=>r.bottom))-y};
   }
  }
  const crop=view!=='full' && rect?.width>0 && rect.height>0;
  const box=crop?{x:Math.max(0,rect.x-16),y:Math.max(0,rect.y-16),width:rect.width+32,height:rect.height+32}:{x:0,y:0,width:1920,height:1080};
  const scale=Math.min(viewport.clientWidth/box.width,crop?Math.min(1.34,Math.max(154,window.innerHeight*.44)/box.height):1);
  viewport.style.height=Math.ceil(box.height*scale)+'px';
  frame.style.transform='translate('+((viewport.clientWidth-box.width*scale)/2-box.x*scale)+'px,'+(-box.y*scale)+'px) scale('+scale+')';
  for (const id of ['full','zoom','photos']) $('entry-review-'+id).setAttribute('aria-pressed',String(view===id));
  const multiple=photos().length>1;
  $('entry-review-picks').hidden=view!=='photos'||!multiple;
  $('entry-review-caption').textContent=view==='photos'?(multiple?'방송 중 5초마다 사진 전환':''):number(options.entry)?'':'개체 번호는 편성 후 확정돼요.';
 }
 function previewPhoto(role){
  choice=role;
  const item=payload.items[0], refs=photos().filter(p=>p.key===role).map(p=>p.parent);
  const selected=role?{...payload,items:[{...item,attributes:{...item.attributes,parents:refs}}]}:payload;
  frame.contentWindow.postMessage({type:'creo-entry-preview',payload:selected,reviewId:sequence},location.origin);
  for(const button of $('entry-review-picks').children)button.setAttribute('aria-pressed',String(button.dataset.role===role));
 }
 function tabs(){
  $('entry-review-photos').hidden=!parents().length;
  const picks=$('entry-review-picks');
  picks.replaceChildren();
  for(const {key:role,label} of [{key:'',label:'자동'},...photos()]){
   const button=document.createElement('button');
   button.type='button';button.dataset.role=role;button.textContent=label;
   button.setAttribute('aria-pressed',String(!role));
   button.onclick=()=>previewPhoto(role);
   picks.append(button);
  }
 }
 function close(){if(busy)return;sequence++;clearTimeout(loadTimer);abort?.abort();dialog.close();frame.src='about:blank';payload=null;options?.onClose?.();options=null;}
 function confirmPanel(){
  const warning=document.createElement('dialog');
  warning.className='panel-registration-warning';
  warning.setAttribute('aria-labelledby','panel-warning-heading');
  warning.innerHTML=`<form method="dialog">
    <h2 id="panel-warning-heading">패널 출품이 맞나요?</h2>
    <p>방송 패널로 선정된 업체만 등록해 주세요.</p>
    <div><button type="submit" class="secondary" value="cancel" autofocus>돌아가기</button>
    <button type="submit" class="primary" value="panel">패널로 등록</button></div></form>`;
  document.body.append(warning);
  return new Promise(resolve=>{
   warning.addEventListener('close',()=>{warning.remove();resolve(warning.returnValue==='panel')},{once:true});
   warning.showModal();
  });
 }
 function init(){
  if(dialog)return;
  dialog=document.createElement('dialog');dialog.id='entry-review-dialog';dialog.className='entry-review-dialog';dialog.setAttribute('aria-labelledby','entry-review-title');
  dialog.innerHTML=`<header class="entry-review-head"><div><h2 id="entry-review-title">방송 화면 미리보기</h2><p id="entry-review-round" hidden></p></div>
    <button type="button" id="entry-review-close" class="icon-button" aria-label="미리보기 닫기">×</button></header>
   <div class="entry-review-body">
    <label id="entry-review-select" hidden>확인할 개체 <select id="entry-review-row"></select></label>
    <div class="entry-review-switch" role="group" aria-label="확인할 화면">
     <button type="button" id="entry-review-zoom" aria-pressed="true">개체 정보</button>
     <button type="button" id="entry-review-photos" aria-pressed="false" hidden>참고 사진</button>
     <button type="button" id="entry-review-full" aria-pressed="false">전체 화면</button>
    </div>
    <p id="entry-review-message" role="status"></p>
    <div id="entry-review-viewport"><iframe title="방송 화면 미리보기" tabindex="-1" id="entry-review-frame"></iframe></div>
    <div id="entry-review-picks" role="group" aria-label="참고 사진 선택" hidden></div>
    <p class="entry-review-caption" id="entry-review-caption"></p>
    <p id="entry-review-private" hidden></p>
    <button type="button" id="entry-review-retry" class="secondary" hidden>미리보기 다시 불러오기</button>
   </div>
   <footer class="entry-review-actions"><button type="button" id="entry-review-edit" class="secondary">내용 수정</button>
    <button type="button" id="entry-review-submit" class="primary" disabled>검토 요청</button></footer>`;
  document.body.append(dialog);frame=$('entry-review-frame');viewport=$('entry-review-viewport');message=$('entry-review-message');confirm=$('entry-review-submit');
  $('entry-review-close').onclick=$('entry-review-edit').onclick=close;
  $('entry-review-row').onchange=()=>{if(!busy){options.entry=options.entries[Number($('entry-review-row').value)];load();}};
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  for(const id of ['full','zoom','photos']) $('entry-review-'+id).onclick=()=>{
   if(!payload||!ready)return;
   if(choice&&id!=='photos')previewPhoto('');
   view=id;fit();
  };
  $('entry-review-retry').onclick=()=>load();
  confirm.onclick=async()=>{
   if(busy||!payload||!ready)return;busy=true;confirm.disabled=true;$('entry-review-row').disabled=$('entry-review-edit').disabled=$('entry-review-close').disabled=true;message.textContent='저장하고 있어요…';
   try{const ok=await options.onSubmit();busy=false;if(ok){close();return;}message.textContent=options.error();}catch(error){busy=false;message.textContent=error.message;}
   finally{busy=false;confirm.disabled=!payload;$('entry-review-row').disabled=$('entry-review-edit').disabled=$('entry-review-close').disabled=false;}
  };
  frame.onload=()=>{
   if(!payload||!dialog.open||!frame.contentWindow||new URL(frame.contentWindow.location.href).searchParams.get('reviewId')!==String(sequence)||!frame.contentDocument?.getElementById('stage'))return;
   // Measure the resting frame, not the first frame of the on-air slide-in.
   const style=frame.contentDocument.createElement('style');
   style.textContent='#stage,#stage *{animation:none!important;transition:none!important}';
   frame.contentDocument.head.append(style);previewPhoto('');
  };
  window.addEventListener('message',event=>{
   if(!dialog.open||event.origin!==location.origin||event.source!==frame.contentWindow||event.data?.type!=='creo-entry-preview-ready')return;
   if(!payload||event.data.reviewId!==sequence||event.data.channelId!==payload.channel.id)return;
   const token=sequence,doc=frame.contentDocument;
   bounds=event.data.bounds;
   Promise.resolve(doc?.fonts?.ready).then(()=>requestAnimationFrame(()=>{
    if(token!==sequence||!payload||!dialog.open||doc!==frame.contentDocument)return;
    fit();frame.style.visibility='visible';
    if(ready||busy)return;
    clearTimeout(loadTimer);ready=true;message.textContent='';confirm.disabled=false;
   }));
  });
  new ResizeObserver(fit).observe(viewport);
 }
 async function load(){
  const token=++sequence;clearTimeout(loadTimer);abort?.abort();abort=new AbortController();payload=null;bounds=null;view='zoom';choice='';ready=false;confirm.disabled=true;
  frame.style.visibility='hidden';frame.src='about:blank';
  $('entry-review-title').textContent='방송 화면 미리보기';
  $('entry-review-round').textContent=options.roundLabel||'';
  $('entry-review-round').hidden=!options.roundLabel;
  $('entry-review-picks').hidden=$('entry-review-photos').hidden=true;
  $('entry-review-caption').textContent='';message.textContent='방송 화면 불러오는 중…';$('entry-review-retry').hidden=true;
  viewport.style.height='120px';dialog.querySelector('.entry-review-body').scrollTop=0;
  loadTimer=setTimeout(()=>{if(token!==sequence||!dialog.open)return;sequence++;abort.abort();payload=null;frame.src='about:blank';message.textContent='방송 화면을 불러오지 못했어요.';$('entry-review-retry').hidden=false;},15000);
  try{
   const response=options.channelData?null:await fetch('/api/platform/channels/'+encodeURIComponent(options.channelId)+'/broadcast?page=2',{cache:'no-store',signal:abort.signal});
   if(response&&!response.ok)throw Error('방송 화면을 불러오지 못했어요.');
   const data=options.channelData||await response.json();if(token!==sequence||!dialog.open)return;
   if(data.channel?.id!==options.channelId)throw Error('방송 채널을 확인해 주세요.');
   const id=data.channel.id,match=/(?:^|-)(20\d\d)(\d\d)(\d\d)$/.exec(id);
   const date=data.channel.nationalRound?.date||(match?match.slice(1).join('-'):'');
   if(options.date&&date&&date!==options.date)throw Error('선택한 방송일과 일치하지 않아요. 회차를 다시 확인해 주세요.');
   const tag=/^national-cre(?:-|$)/.test(id)?'전크자':/^rtb(?:-|$)/.test(id)?'RTB':'';
   const day=String(options.date||date).match(/^\d{4}-(\d\d)-(\d\d)$/);
   if(!options.roundLabel&&tag&&day)$('entry-review-title').textContent=Number(day[1])+'.'+Number(day[2])+' '+tag+' 미리보기';
   options.channelData=data;
   const e=options.entry,copy=options.standard?root.CreoMorphTemplate.broadcastCopy(e):{morph:e.morph||''},safe=v=>String(v||'').replace(/[|:]/g,' ');
   const hidden=e.winnerOnlyPhotos||[],privacy=$('entry-review-private');
   privacy.hidden=!hidden.length;
   privacy.textContent=hidden.length?hidden.map(r=>labels[r]).join('·')+'개체 사진 · 낙찰자만 공개':'';
   const references=Object.keys(labels).flatMap(role=>{
    if(hidden.includes(role))return [];
    const p=options.parents?.find(p=>p.id===e[role+'Id']),detail=e.referenceDetails?.[role]||p;
    if(!detail)return [];
    const ids=[detail.photoId??p?.photoId];
    if(role==='sire')ids.push(detail.photoId2??p?.photoId2);
    const media=ids.filter(Boolean).map(id=>options.photoUrl(id)).filter(Boolean).map(url=>({url}));
    return media.length?[{role,name:detail.name||'',morph:detail.morph||'',media}]:[];
   });
   const item={id:'entry-preview-'+e.id,channelId:options.channelId,name:number(e)||'미정',vendorName:options.vendor?.name||'',status:'live',category:copy.morph,note:e.note||'',startPrice:0,bidLog:[],attributes:{...(options.standard?{morph_standard:'rtb-v1'}:{}),checklist:`gender:${{male:'M',female:'F',unknown:'U'}[e.sex]||'U'}|weight:${safe(e.weight?Number(e.weight):'')}|birth:${safe(e.hatchDate?.slice(2).replace(/-/g,'.'))}|morph:${safe(copy.morph)}|size:${safe(e.size)}`,parents:references}};
   payload={...data,items:[item],assets:data.assets||[],state:{...data.state,mode:'live',activeItemId:item.id,page2InfoOn:true,page2NoteOn:true,page2ParentsOn:references.length>0,page2PhotoOn:false,page2PriceOn:false,page2BiddersOn:false,page2ProgressOn:false,page2TickerOn:false,page2BannerOn:false},itemProgress:{current:0,total:0,completed:0,remaining:0}};
   tabs();
   frame.src='/auction-live.html?channel='+encodeURIComponent(options.channelId)+'&page=2&entryPreview=1&reviewId='+token;fit();
  }catch(error){if(token!==sequence||error.name==='AbortError')return;clearTimeout(loadTimer);message.textContent=error.message;$('entry-review-retry').hidden=false;}
 }
 async function open(value){
  init();if(dialog.open)return;
  options={...value,entry:value.entry||value.entries[0]};
  const rows=options.entries||[options.entry],selector=$('entry-review-row');
  selector.replaceChildren();
  rows.forEach((row,index)=>selector.add(new Option('개체 '+(row.position||index+1)+' · '+(row.weight||'—')+'g',String(index))));
  $('entry-review-select').hidden=rows.length===1;
  $('entry-review-private').hidden=true;
  confirm.textContent=value.submitLabel||(options.entry.reviewEdit?'수정 저장':'검토 요청');
  dialog.showModal();await load();
 }
 function confirmEntries(value){
  return new Promise((resolve,reject)=>{
   if(dialog?.open){resolve(false);return;}
   open({...value,onSubmit:()=>{resolve(true);return true;},onClose:()=>resolve(false)}).catch(reject);
  });
 }
 root.CreoEntryReview={open,confirmPanel,confirmEntries};
})(window);
