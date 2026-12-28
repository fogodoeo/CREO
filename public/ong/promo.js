'use strict';
// Loaded from the vendor pages only after a tap. All credentials stay inside
// the existing first-party POST. Never put session URLs in shared material.
(function(scope){
 const u=scope.OngMobile;if(!u)return;
 const {e,ic,day,map}=u;
 function copyFor(d){
   const name=[d.name,d.edition].filter(Boolean).join(' ');
   const tags=d.instagram.map(v=>'@'+v.username).join(' ');
   const permitText=d.permits.map(v=>[v.name,'허가번호 '+v.permitNumber,v.address,v.phone].join('\n')).join('\n\n');
   const permits=permitText?'야생동물 영업허가 정보\n\n'+permitText:'';
   const date=[d.day,d.time].filter(Boolean).join(' ');
   const where=d.band?'네이버 밴드에서 ‘'+d.band+'’ 검색':'';
   const summary=[name,date,where].filter(Boolean).join('\n');
   return {name,tags,permits,all:[summary,tags,permits].filter(Boolean).join('\n\n')};
 }
 async function request(entry){
   if(entry.load)return entry.load();
   const auth=await entry.auth();
   const res=await fetch('/api/platform/vendor-checkout/promo-kit',{
     method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({...auth,event:entry.event,date:entry.date}),signal:AbortSignal.timeout(15000)
   });
   const data=await res.json();
   if(!res.ok)throw Error(data.error||'이 방송의 자료를 불러오지 못했어요.');
   return data;
 }
 function copyBlock(type,title,count,preview,body){
   if(!count)return '';
   return '<section class="kit-block"><details><summary><strong>'+title+' <span>'+count+'곳</span></strong>'+ic('down',16)+
      '<span class="kit-preview">'+e(preview)+'</span></summary><div class="kit-text">'+body+'</div></details>'+
      '<button type="button" class="kit-copy" data-copy="'+type+'" aria-label="'+title+' 복사">'+ic('copy',17)+'복사</button></section>';
 }
 function markup(data,copy){
   const instagram=copyBlock('tags','인스타그램',data.instagram.length,copy.tags,
     map(data.instagram,v=>'<p><b>'+e(v.name)+'</b> <span>@'+e(v.username)+'</span></p>'));
   const permits=copyBlock('permits','영업허가 정보',data.permits.length,data.permits.map(v=>v.name).join(', '),
     map(data.permits,v=>'<p><b>'+e(v.name)+'</b><br>허가번호 '+e(v.permitNumber)+'<br>'+e(v.address)+'<br>'+e(v.phone)+'</p>'));
   return '<div class="kit-head"><div class="kit-cover" aria-busy="true">'+u.stageArt('announce','promo')+'</div>'+
     '<div class="kit-info"><h3>'+e(data.name)+(data.edition?'<br>'+e(data.edition):'')+'</h3><p>'+e([data.day,data.time].filter(Boolean).join(' '))+'</p><div class="kit-save"></div></div></div>'+
     instagram+permits+
     '<details class="kit-preview-text"><summary>원고 미리보기'+ic('down',17)+'</summary><p>'+e(copy.all)+'</p></details>'+
     '<button type="button" class="cta kit-all" data-copy="all">'+ic('copy',20)+'원고 전체 복사</button>'+
     '<div class="kit-note" role="status" aria-live="polite"></div><div class="kit-fallback"></div>';
 }
 function manualCopy(panel,value){
   const target=panel.querySelector('.kit-fallback');
   const field=document.createElement('textarea');
   field.readOnly=true;field.value=value;field.setAttribute('aria-label','복사할 내용');
   target.replaceChildren(field);field.focus({preventScroll:true});field.select();
   field.setSelectionRange(0,value.length);
   try{if(document.execCommand('copy')){field.remove();return true}}catch{}
   field.scrollIntoView({block:'nearest'});return false;
 }
 function showImage(host,src,name){
   if(!host.isConnected)return;
   const overlay=document.createElement('dialog');
   overlay.className='od-big-photo kit-full';overlay.setAttribute('aria-label',name+' 홍보 포스터');
   overlay.innerHTML='<img alt=""><button type="button" aria-label="포스터 닫기">'+ic('x',24)+'</button>';
   const img=overlay.querySelector('img');img.alt=name+' 홍보 포스터';img.src=src;
   overlay.onclick=ev=>{if(ev.target!==img)overlay.close()};
   overlay.onclose=()=>overlay.remove();
   host.append(overlay);overlay.showModal();
 }
 async function mountPoster(host,data,copy,valid){
   const holder=host.querySelector('.kit-cover'),actions=host.querySelector('.kit-save');
   try{
     let url=data.poster;
     if(!url){
       await import(u.base+'promo-art.js?v='+u.version);
       if(!valid())return;
       url=await scope.OngPoster.draw(data);
     }else if(!/^\/promo-assets\/[a-zA-Z0-9_/-]+\.(?:png|jpe?g|webp)$/.test(url))throw Error('poster');
     if(!valid())return;
     const image=new Image();image.alt=copy.name+' 포스터 크게 보기';image.src=url;
     await image.decode();
     if(!valid())return;
     const zoom=document.createElement('button');zoom.type='button';zoom.setAttribute('aria-haspopup','dialog');zoom.append(image);
     zoom.onclick=()=>showImage(host,url,copy.name);
     holder.replaceChildren(zoom);
     const link=document.createElement('a');link.href=url;
     link.download=data.date+' '+copy.name.replace(/[\\/:*?"<>|]/g,'')+'.'+(data.poster?data.poster.split('.').pop():'png');
     link.innerHTML=ic('download',18)+'포스터 저장';actions.replaceChildren(link);
   }catch{
     if(!valid())return;
     holder.innerHTML='<button type="button" data-art-retry>'+ic('refresh',21)+'다시 불러오기</button>';
     holder.firstChild.onclick=()=>{holder.firstChild.disabled=true;mountPoster(host,{...data,poster:''},copy,valid)};
   }finally{if(valid())holder.setAttribute('aria-busy','false')}
 }
 function open(panel,options){
   let generation=0;
   const picker=options.length>1?'<label class="kit-pick"><select aria-label="홍보할 방송">'+
     map(options,(v,i)=>'<option value="'+i+'">'+e(day(v.date)+'  '+v.name)+'</option>')+'</select>'+ic('down',18)+'</label>':'';
   panel.innerHTML=picker+'<div class="kit-content"></div>';
   const content=panel.querySelector('.kit-content'),select=panel.querySelector('select');
   async function render(){
     const key=++generation,option=options[Number(select?.value||0)];
     const current=()=>panel.isConnected&&key===generation&&panel.closest('dialog[open]');
     content.onclick=null;
     content.innerHTML='<p class="muted" role="status">자료를 불러오고 있어요</p>';
     try{
       const data=await request(option);
       if(!current())return;
       if(data.date!==option.date)throw Error('방송일을 다시 확인해 주세요.');
       const copy=copyFor(data);
       content.innerHTML=markup(data,copy);
       mountPoster(content,data,copy,current);
       const note=content.querySelector('.kit-note');
       content.onclick=async ev=>{
         const b=ev.target.closest('button[data-copy]');if(!b||!current())return;
         const type=b.dataset.copy,value=copy[type];if(!value)return;
         const label={tags:'인스타 아이디를',permits:'영업허가 정보를',all:'전체 원고를'}[type];
         content.querySelector('.kit-fallback').replaceChildren();
         let copied=true;
         try{await navigator.clipboard.writeText(value)}
         catch{if(!current())return;copied=manualCopy(content,value)}
         if(!current())return;
         note.textContent=copied?label+' 복사했어요.':'선택한 내용을 길게 눌러 복사해 주세요.';
         if(copied){
           if(!b.copyTimer)b.restoreHTML=b.innerHTML;
           b.classList.add('copied');
           b.innerHTML=ic('tick',17)+(type==='all'?'원고 복사 완료':'복사됨');
           clearTimeout(b.copyTimer);
           b.copyTimer=setTimeout(()=>{
             b.classList.remove('copied');b.innerHTML=b.restoreHTML;b.copyTimer=null;
             if(note.textContent===label+' 복사했어요.')note.textContent='';
           },1900);
         }
       };
     }catch(err){
       if(!current())return;
       content.innerHTML='<p class="muted" role="alert">'+e(/[가-힣]/.test(err.message)?err.message:'연결을 확인하고 다시 시도해 주세요.')+
         '</p><button type="button" class="kit-retry">다시 불러오기</button>';
       content.querySelector('.kit-retry').onclick=render;
     }
   }
   if(select)select.onchange=render;
   render();
 }
 scope.OngPromo=Object.freeze({open,mountPoster});
})(window);
