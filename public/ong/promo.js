'use strict';
// The public campaign uses the same poster and copy controls as the vendor sheet.
// All credentials stay inside the vendor POST. Never share session URLs.
(function(scope){
 const u=scope.OngMobile;if(!u)return;
 const {e,ic,day,map}=u;
 const posterPath=/^\/promo-assets\/[a-zA-Z0-9_/-]+\.(?:png|jpe?g|webp)$/;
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
 function publicationBlocks(data,copy){
   const instagram=copyBlock('tags','인스타그램',data.instagram.length,copy.tags,
     map(data.instagram,v=>'<p><b>'+e(v.name)+'</b> <span>@'+e(v.username)+'</span></p>'));
   const permits=copyBlock('permits','영업허가 정보',data.permits.length,data.permits.map(v=>v.name).join(', '),
     map(data.permits,v=>'<p><b>'+e(v.name)+'</b><br>허가번호 '+e(v.permitNumber)+'<br>'+e(v.address)+'<br>'+e(v.phone)+'</p>'));
   return instagram+permits;
 }
 function markup(data,copy){
   return '<div class="kit-head"><div class="kit-cover" aria-busy="true">'+u.stageArt('announce','promo')+'</div>'+
     '<div class="kit-info"><h3>'+e(data.name)+(data.edition?'<br>'+e(data.edition):'')+'</h3><p>'+e([data.day,data.time].filter(Boolean).join(' '))+'</p><div class="kit-save"></div></div></div>'+
     publicationBlocks(data,copy)+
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
 function showPair(host,pages,selected){
   if(!host.isConnected)return;
   const overlay=document.createElement('dialog');
   overlay.className='od-big-photo kit-full kit-reader';
   overlay.setAttribute('aria-label','홍보 포스터 크게 보기');
   overlay.innerHTML='<div class="kit-strip">'+pages.map(p=>'<img src="'+e(p.src)+'" alt="'+e(p.alt)+'" draggable="false">').join('')+'</div>'+
     '<div class="kit-switch" role="group" aria-label="포스터 선택">'+pages.map(p=>'<button type="button">'+e(p.label)+'</button>').join('')+'</div>'+
     '<button type="button" autofocus aria-label="포스터 닫기">'+ic('x',24)+'</button>';
   const strip=overlay.querySelector('.kit-strip'),buttons=[...overlay.querySelectorAll('.kit-switch button')];
   function indicate(next){
     selected=next;
     buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===selected)));
   }
   function seek(next,smooth){
     indicate(Math.max(0,Math.min(pages.length-1,next)));
     strip.scrollTo({left:strip.clientWidth*selected,behavior:smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
   }
   buttons.forEach((b,i)=>b.onclick=()=>seek(i,true));
   strip.onscroll=()=>{if(strip.clientWidth)indicate(Math.round(strip.scrollLeft/strip.clientWidth))};
   overlay.onkeydown=ev=>{
     if(ev.key!=='ArrowLeft'&&ev.key!=='ArrowRight')return;
     ev.preventDefault();seek(selected+(ev.key==='ArrowLeft'?-1:1),false);
   };
   overlay.onclick=ev=>{if(ev.target===overlay||ev.target.closest('button[autofocus]'))overlay.close()};
   overlay.onclose=()=>overlay.remove();
   host.append(overlay);overlay.showModal();seek(selected,false);
 }
 function posterPages(data){
   if(data.posterLayout!=='pair')return [{src:data.poster,alt:data.posterAlt}];
   const pages=data.posterPages;
   if(!Array.isArray(pages)||pages.length!==2||pages[0]?.src!==data.poster||
      pages[0]?.src===pages[1]?.src||pages.some(p=>!posterPath.test(p?.src)||!p.label||!p.alt))
     throw Error('포스터 두 장을 다시 불러와 주세요.');
   return pages;
 }
 async function mountPoster(host,data,copy,valid){
   const holder=host.querySelector('.kit-cover'),actions=host.querySelector('.kit-save');
   if(data.posterLayout!=='pair')return mountPage(host,data,copy,valid,holder,actions);
   const pages=posterPages(data);
   holder.classList.add('kit-pair');holder.replaceChildren();actions.replaceChildren();
   holder.setAttribute('aria-busy','true');
   await Promise.all(pages.map(({src,alt,label},i)=>{
     const slot=document.createElement('div'),save=document.createElement('div');
     const tag=String(i+1).padStart(2,'0')+' '+label;
     slot.className='kit-page-slot';slot.setAttribute('aria-label',tag);slot.setAttribute('role','group');
     holder.append(slot);actions.append(save);
     return mountPage(host,{...data,poster:src,posterAlt:alt},{name:copy.name+' '+tag},valid,slot,save,tag);
   }));
   if(valid())holder.setAttribute('aria-busy','false');
 }
 async function mountPage(host,data,copy,valid,holder,actions,tag=''){
   holder.setAttribute('aria-busy','true');
   if(data.posterLayout==='wide')holder.classList.add('kit-wide');
   try{
     let url=data.poster;
     if(!url){
       await import(u.base+'promo-art.js?v='+u.version);
       if(!valid())return;
       url=await scope.OngPoster.draw(data);
     }else if(!posterPath.test(url))throw Error('poster');
     if(!valid())return;
     const image=new Image();image.alt=(data.posterAlt||copy.name)+' 포스터 크게 보기';image.src=url;
     await image.decode();
     if(!valid())return;
     const zoom=document.createElement('button');zoom.type='button';zoom.setAttribute('aria-haspopup','dialog');zoom.append(image);
     zoom.onclick=()=>{
       if(tag&&host.querySelectorAll('.kit-page-slot img').length===2)
         return showPair(host,data.posterPages,data.posterPages.findIndex(page=>page.src===url));
       showImage(host,url,copy.name);
     };
     holder.replaceChildren(zoom);
     const link=document.createElement('a');link.href=url;
     link.download=data.date+' '+copy.name.replace(/[\\/:*?"<>|]/g,'')+'.'+(data.poster?data.poster.split('.').pop():'png');
     link.innerHTML=ic('download',18)+e(tag?tag+' 저장':'포스터 저장');actions.replaceChildren(link);
   }catch{
     if(!valid())return;
     holder.innerHTML='<button type="button" data-art-retry>'+ic('refresh',21)+'다시 불러오기</button>';
     if(tag)holder.firstChild.setAttribute('aria-label',tag+' 다시 불러오기');
     holder.firstChild.onclick=()=>{
       holder.firstChild.disabled=true;
       const retry=data.posterLayout==='wide'||tag?data:{...data,poster:''};
       mountPage(host,retry,copy,valid,holder,actions,tag);
     };
   }finally{if(valid())holder.setAttribute('aria-busy','false')}
 }
 // Only the selected public draft and approved artwork may enter rich text.
 // The vendor's optional tag and permit blocks have their own copy actions.
 function renderCampaign(panel,data,valid){
   const {invite,inviteLabel,drafts,posters=[data]}=data.campaign,extra=copyFor(data);
   if(!posterPath.test(data.poster)||!posters.length||posters.some(p=>!posterPath.test(p.poster))||
     !/^https:\/\/band\.us\/n\/[a-zA-Z0-9]+$/.test(invite))throw Error('자료를 다시 불러와 주세요.');
   const paired=posterPages(data).length===2;
   const picker=posters.length>1?'<div class="kit-choices kit-posters" role="group" aria-label="포스터 선택">'+
     map(posters,(p,i)=>'<button type="button" data-poster="'+i+'" aria-pressed="'+(i===0)+'">'+e(p.label)+'</button>')+'</div>':'';
   // A dedicated public page is safe to share. Never copy the signed vendor URL.
   const link=/^\/[a-z0-9-]+-promo-\d{8}\.html$/.test(data.campaign.page)?new URL(data.campaign.page,location.origin).href:'';
   const bundle=/^\/promo-assets\/[a-z0-9_/-]+\.zip$/.test(data.campaign.bundle)?data.campaign.bundle:'';
   const share=link||bundle?'<div class="kit-share">'+
     (bundle?'<a href="'+e(bundle)+'" download="'+e(data.date+' '+extra.name+' 홍보 자료.zip')+'">'+ic('download',18)+'전체 받기 (ZIP)</a>':'')+
     (link?'<button type="button" data-copy="link">'+ic('link',18)+'자료 링크 복사</button>':'')+
     '</div><div class="kit-note kit-link-note" role="status"></div>':'';
   panel.innerHTML='<div class="kit-campaign'+(paired?' kit-two':'')+'">'+
     picker+
     '<div class="kit-cover" aria-busy="true"><span role="status">포스터 준비 중</span></div>'+
     '<div class="kit-line"><strong>'+e(data.day+' '+data.time)+'</strong><div class="kit-save"></div></div>'+
     '<div class="kit-choices" role="group" aria-label="원고 선택">'+
       map(drafts,(v,i)=>'<button type="button" data-draft="'+i+'" aria-pressed="'+(i===0)+'">'+e(v.label)+'</button>')+'</div>'+
     '<div class="kit-subject"><h3></h3><button type="button" data-copy="title">'+ic('copy',16)+'제목 복사</button></div>'+
     '<div class="kit-actions"><button type="button" class="cta kit-all" data-copy="post">'+ic('copy',18)+'본문과 포스터 복사</button>'+
       '<button type="button" data-copy="text">글만 복사</button></div>'+
     '<div class="kit-note" role="status"></div><div class="kit-fallback"></div>'+
     '<article aria-label="홍보 본문"></article>'+share+'</div>'+publicationBlocks(data,extra);
   const $=s=>panel.querySelector(s),fallback=$('.kit-fallback');
   function clearNotes(){
     for(const note of panel.querySelectorAll('.kit-note'))note.textContent='';
     fallback.replaceChildren();
   }
   let index=0,revision=0,artRevision=0,pages,text,body;
   function changePoster(i){
     const key=++artRevision;
     const art={...data,...posters[i]};
     ++revision;pages=posterPages(art);
     for(const b of panel.querySelectorAll('[data-poster]'))b.setAttribute('aria-pressed',String(Number(b.dataset.poster)===i));
     // Invalidate both the previous image and its download while the new choice decodes.
     $('.kit-cover').innerHTML='<span role="status">포스터 준비 중</span>';
     $('.kit-save').replaceChildren();
     clearNotes();
     const name=art.label?extra.name+' '+art.label:extra.name;
     mountPoster(panel,art,{name},()=>valid()&&key===artRevision);
   }
   function choose(i){
     ++revision;index=i;
     const draft=drafts[i],tail=inviteLabel||(data.brand==='national'?'전국크레자랑 밴드 바로가기':extra.name+' 바로가기');
     for(const b of panel.querySelectorAll('[data-draft]'))b.setAttribute('aria-pressed',String(Number(b.dataset.draft)===i));
     const subject=$('.kit-subject h3');
     subject.textContent=draft.title;
     if(paired&&draft.title.includes('·')){
       // Keep a compound region together without adding invisible characters to copied titles.
       const words=draft.title.split(/(\S+·\S+)/u);
       subject.replaceChildren(...words.map((word,i)=>{
         if(i%2===0)return word;
         const region=document.createElement('span');region.className='kit-region';region.textContent=word;
         return region;
       }));
     }
     text=[...draft.body,tail+'\n'+invite].join('\n\n');
     const paragraphs=draft.body.map(p=>e(p).replaceAll('\n','<br>'));
     paragraphs.push(e(tail).replaceAll('\n','<br>')+'<br><a href="'+e(invite)+'" target="_blank" rel="noopener noreferrer">'+e(invite)+'</a>');
     $('article').innerHTML=paragraphs.map(p=>'<p>'+p+'</p>').join('');
     body=paragraphs.map(p=>'<p align="center" style="font-family:sans-serif;font-size:17px;line-height:1.65;word-break:keep-all">'+p+'</p>').join('');
     clearNotes();
   }
   choose(0);
   changePoster(0);
   panel.onclick=async ev=>{
     const b=ev.target.closest('button[data-draft],button[data-poster],button[data-copy]');if(!b||!valid())return;
     if(b.hasAttribute('data-poster')){
       if(b.getAttribute('aria-pressed')!=='true')changePoster(Number(b.dataset.poster));
       return;
     }
     if(b.hasAttribute('data-draft')){choose(Number(b.dataset.draft));return}
     const type=b.dataset.copy,parts={post:text,text,title:drafts[index].title,link,tags:extra.tags,permits:extra.permits};
     const value=parts[type];if(!value)return;
     const key=++revision,current=()=>key===revision&&valid();
     const note=$(type==='link'?'.kit-link-note':'.kit-note');
     clearNotes();
     if(type==='post'&&navigator.clipboard?.write&&scope.ClipboardItem&&panel.querySelectorAll('.kit-cover img').length===pages.length){
       try{
         const poster=pages.map(({src,alt})=>'<img src="'+e(new URL(src,location.origin).href)+'" alt="'+e(alt)+'" width="'+(paired?450:900)+'" style="max-width:'+(paired?'50':'100')+'%;height:auto;vertical-align:top">').join('');
         const html='<p align="center">'+poster+'</p>'+body;
         await navigator.clipboard.write([new scope.ClipboardItem({
           'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([value],{type:'text/plain'})
         })]);
         if(current())note.textContent=paired?'본문과 포스터 두 장을 복사했어요. 사진이 빠지면 표지부터 첨부해 주세요.':'본문과 포스터를 복사했어요. 사진이 빠지면 포스터를 따로 첨부해 주세요.';
         return;
       }catch{if(!current())return}
     }
     let copied=true;
     try{await navigator.clipboard.writeText(value)}
     catch{if(!current())return;copied=manualCopy(panel,value)}
     if(!current())return;
     const labels={title:'제목을',text:'본문을',link:'홍보 자료 링크를',tags:'인스타 아이디를',permits:'영업허가 정보를'};
     note.textContent=copied?(type==='post'?'글만 복사했어요. 포스터를 저장해 따로 첨부해 주세요.':labels[type]+' 복사했어요.'):
       '선택된 글을 직접 복사해 주세요.'+(type==='post'?' 포스터는 따로 첨부해 주세요.':'');
   };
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
       if(data.campaign)return renderCampaign(content,data,current);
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
 scope.OngPromo=Object.freeze({open,mountPoster,renderCampaign});
})(window);
