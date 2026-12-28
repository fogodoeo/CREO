(() => {
 'use strict';
 const $=id=>document.getElementById(id),query=new URLSearchParams(location.search);
 // Publicly shared library links can still download the old artwork.
 // Bookmarked assignment URLs never fetch or mutate posting schedules.
 if(query.get('admin')==='1'||query.get('library')!=='1'){
   location.replace(query.get('admin')==='1'?'/main':'/vendor-access.html');
   return;
 }
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function imageURL(src){
  const url=new URL(src,location.origin);
  if(url.origin===location.origin&&/^\/promo-assets\/partners-20261007\.(png|thumb\.webp)$/.test(url.pathname))url.pathname=url.pathname.replace('partners-20261007.','partners-20261007-v4.');
  if(url.origin===location.origin&&/^\/promo-assets\/ticket(?:-seoul-incheon-v2|-wolssu-gamachi-v1|-wolssu-sponsors-v[12])?\.(png|thumb\.webp)$/.test(url.pathname))url.pathname=url.pathname.replace(/^\/promo-assets\/ticket(?:-seoul-incheon-v2|-wolssu-gamachi-v1|-wolssu-sponsors-v[12])?\./,'/promo-assets/ticket-wolssu-sponsors-v3.');
  if(url.origin===location.origin&&/^\/promo-assets\/hero-gyeongsang-20261026-28-v5\.(png|thumb\.webp)$/.test(url.pathname))url.pathname=url.pathname.replace('-v5.','-v10.');
  if(url.origin===location.origin&&/^\/promo-assets\/(weekly|easy)\.(png|thumb\.webp)$/.test(url.pathname))url.pathname=url.pathname.replace(/\.(png|thumb\.webp)$/,'-v2.$1');
  if(url.origin===location.origin&&['/promo-assets/hero.jpg','/promo-assets/hero-seoul-incheon-v2.png','/promo-assets/hero-seoul-incheon-v3.png','/promo-assets/seoul-incheon-premiere-map-v7.png'].includes(url.pathname))url.pathname='/promo-assets/hero-wolssu-v1.png';
  return url.href;
 }
 function isSharedHero(block){
  if(block.type!=='image')return false;
  const url=new URL(block.src,location.origin);
  return url.origin===location.origin&&['/promo-assets/hero.jpg','/promo-assets/hero-seoul-incheon-v2.png','/promo-assets/hero-seoul-incheon-v3.png','/promo-assets/seoul-incheon-premiere-map-v7.png','/promo-assets/hero-wolssu-v1.png','/promo-assets/hero-gyeongsang-20261026-28-v1.png','/promo-assets/hero-gyeongsang-20261026-28-v5.png','/promo-assets/hero-gyeongsang-20261026-28-v10.png'].includes(url.pathname);
 }
 function seasonTwoHero(t){
  if((t.name||'').startsWith('시즌 2 · 11.9 서울·인천'))return {type:'image',src:'/promo-assets/hero-season2-20261109-seoul-v2.png',alt:'전국크레자랑 시즌 2 · 서울·인천 편 · 11월 9일 월요일 밤 8시 · 네이버 밴드 전국크레자랑'};
  return /시즌\s*2/.test(t.name||'')||/시즌\s*2/.test(t.title||'')?{type:'image',src:'/promo-assets/hero-season2-museum-v23.png',alt:'전국크레자랑 시즌 2 · 월요일도 수요일도 도파민이 터지는 축제 · 매주 월·수 밤 8시 네이버 밴드 라이브 경매'}:null;
 }
 function episodeHero(t){return t.blocks.find(b=>b.type==='image'&&new URL(b.src,location.origin).origin===location.origin&&['/promo-assets/hero-gyeongsang-20261026-28-v1.png','/promo-assets/hero-gyeongsang-20261026-28-v5.png','/promo-assets/hero-gyeongsang-20261026-28-v10.png'].includes(new URL(b.src,location.origin).pathname));}
 function isSharedAsset(b,kind){if(b.type!=='image')return false;const u=new URL(b.src,location.origin);return u.origin===location.origin&&(kind==='ticket'?/^\/promo-assets\/ticket(?:-seoul-incheon-v2|-wolssu-gamachi-v1|-wolssu-sponsors-v[1234])?\.png$/:/^\/promo-assets\/partners-20261007(?:-v4)?\.png$/).test(u.pathname);}
 function singlePoster(t){return t.blocks.find(b=>b.type==='image'&&/^\/promo-assets\/(?:gyeonggi-ten-20261111(?:-v[5678])?\.png|jeoncre-daegu-gyeongbuk-20261118-v1\.jpg|jeoncre-busan-20261123-v3\.jpg|jeoncre-seoul-incheon-20261125-v[123]\.jpg|jeoncre-gyeonggi-20261130-v1\.jpg|jeoncre-jeolla-chungcheong-20261202-v1\.jpg|jeoncre-daegu-gyeongbuk-20261207-v2\.png|jeoncre-busan-ulsan-gyeongnam-20261209-v2\.png|jeoncre-grand-20261223-v[12]\.jpg)$/.test(new URL(b.src,location.origin).pathname));}
 function postBlocks(t,images=[]){
  if(singlePoster(t)){
   const blocks=t.blocks.slice(),link=blocks.findIndex(b=>b.href && b.href.startsWith('https://band.us/'));
   // A BAND link above the sponsors belongs with the schedule. Leave an existing closing link last.
   const hasSponsorBelow=blocks.some((b,i)=>i>link&&isSharedAsset(b,'ticket'));
   const index=link<0||hasSponsorBelow?blocks.length:link;
   blocks.splice(index,0,...images.map(i=>({...i,type:'image'})));
   return blocks;
  }
  const blocks=[],hasBoard=t.blocks.some(b=>isSharedAsset(b,'partners'));
  let inserted=false;
  for(const b of t.blocks){
   if(isSharedHero(b)||isSharedAsset(b,'ticket'))continue;
   if(isSharedAsset(b,'partners')){if(!inserted){blocks.push(...images.map(i=>({...i,type:'image'})));inserted=true;}continue;}
   if(hasBoard&&b.type==='text'&&/^※ 2026\.10\.07 기준/.test(b.text))continue;
   blocks.push(b);
   // Insert once, immediately after the paragraph introducing the participating vendors.
   if(!hasBoard&&!inserted&&b.type==='text'&&(/다양한 크레들을 선보일 예정|다양한 크레들을 선보입니다|30여 곳의 전문|전국의 전문 브리더|여러 업체의 크레|여러 지역의 전문 업체|지역별 전문 업체가 돌아가며 참여|찾아가는 라이브 경매/.test(b.text))){blocks.push(...images.map(i=>({...i,type:'image'})));inserted=true;}
  }
  if(!inserted&&images.length){const index=blocks.findIndex(b=>b.href);blocks.splice(index<0?blocks.length:index,0,...images.map(i=>({...i,type:'image'})));}const ticket={type:'image',src:'/promo-assets/ticket-wolssu-sponsors-v3.png',alt:'전국크레자랑 공식 후원 및 파트너 · 실크트리(SILKTREE) · 도도시(DoDoSi)'};const linkIndex=blocks.findIndex(b=>b.href);blocks.splice(linkIndex<0?blocks.length:linkIndex,0,ticket);


  const header=seasonTwoHero(t)||episodeHero(t)||{type:'image',src:'/promo-assets/hero-wolssu-v1.png',alt:'전국크레자랑 월쑤! 매주 월·수 밤 8시 네이버 밴드 LIVE 경매'};
  return [header,...blocks];
 }
 function thumbnailImage(t){return singlePoster(t)||seasonTwoHero(t)||episodeHero(t)||t.blocks.find(b=>b.type==='image'&&!isSharedHero(b));}
 function enablePreviewDismiss(dialog){
  let outsideStart=false;
  const outside=e=>{const r=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);};
  dialog.addEventListener('pointerdown',e=>{outsideStart=e.isPrimary&&e.button===0&&outside(e);});
  dialog.addEventListener('pointercancel',()=>{outsideStart=false;});
  dialog.addEventListener('click',e=>{const dismiss=outsideStart&&outside(e);outsideStart=false;if(dismiss)dialog.close();});
  dialog.addEventListener('close',()=>{outsideStart=false;});
 }
 let state,template,trigger,refreshSequence=0,copying=false;
 let partnerMode='all',partnerRegions=new Set(),partnerImages=[],partnerReady=false,partnerSequence=0;
 function error(message){$('error').textContent=message;$('error').hidden=!message;}
 async function request(body){
   if(body&&body.action!=='partner-image')throw Error('원고 보관함은 읽기 전용이에요.');
   const params=new URLSearchParams(body?{mode:body.mode,catalogVersion:body.catalogVersion}:{});
   for(const region of body?.regions||[])params.append('region',region);
   const response=await fetch('/api/platform/promo-library'+(body?'/partners?'+params:''),{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(body?60000:20000)});
   const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error||'원고를 불러오지 못했어요.'),{status:response.status});return data;
 }
 async function refresh(){
  const sequence=++refreshSequence;error('');$('loading').hidden=false;$('content').setAttribute('aria-busy','true');
  try{const result=await request();if(sequence!==refreshSequence)return;state=result;$('content').hidden=false;renderTemplates();}
  catch(e){if(sequence===refreshSequence)throw e;}
  finally{if(sequence===refreshSequence){$('loading').hidden=true;$('content').removeAttribute('aria-busy');}}
 }
 function renderTemplates(){
  const cards=list=>list.map(entry=>{
   const t=entry;
   const image=thumbnailImage(t),paragraphs=t.blocks.filter(b=>b.type==='text'&&b.text.trim()&&!b.href);
   const prose=paragraphs.filter(b=>b.size===16&&!b.bold&&!b.text.trim().startsWith('※'));
   const featured=t.active!==false&&t.catalogOrder===0&&!!image;
   const lead=(featured?paragraphs.slice(0,1): (prose.length?prose:paragraphs).slice(0,2)).map(b=>b.text.replace(/\s+/g,' ').trim()).join(' ');
   const excerpt=lead.length>110?lead.slice(0,110)+'…':lead;
   const thumb=image?imageURL(image.src.replace(/\.[^.]+$/,'.thumb.webp')):undefined;
   const headline=featured?esc(t.title).replace('｜','<span class="title-divider">｜</span>'):esc(t.title);
   return `<section class="template-card${featured?' template-featured':''}"><button class="template-visual" data-preview="${esc(t.id)}" aria-label="${esc(t.name)} 원고 미리보기"><span class="template-visual-fallback" aria-hidden="true"><small>전국크레자랑</small><strong>${esc(paragraphs[0]?.text||t.title)}</strong><span>${image?'이미지 미리보기':'텍스트 원고'}</span></span>${image?`<img src="${esc(thumb)}" data-original="${esc(imageURL(image.src))}" alt="" loading="${featured?'eager':'lazy'}" decoding="async">`:''}</button><div class="template-info"><span class="eyebrow">${esc(t.name)}</span><h3>${headline}</h3><p class="template-excerpt">${esc(excerpt)}</p><div class="actions"><button${featured?' class="primary"':''} data-preview="${esc(t.id)}">원고 보기·복사</button>${t.active!==false&&t.id==='jeoncre-grand-20261223'?'<button type="button" data-posters aria-haspopup="dialog">지역별 포스터 받기</button>':''}</div></div></section>`;
  }).join('')||'<p class="empty">등록된 홍보 원고가 없습니다</p>';
  const active=state.templates.filter(t=>t.active!==false).sort((a,b)=>(a.catalogOrder??100)-(b.catalogOrder??100));
  $('templates').innerHTML=cards(active);
  for(const image of document.querySelectorAll('.template-visual img'))image.addEventListener('error',()=>{if(image.dataset.original){const original=image.dataset.original;delete image.dataset.original;image.src=original;}else image.hidden=true;});
 }
 // Leave text and background colors unset so pasted posts follow the reader's theme.
 function bodyHTML(t,copying=false,images=[]){
  return postBlocks(t,images).map(b=>{
   if(b.type==='image'){
    const small=b.width===112,width=small?112:500,margin=small?'8px 0 0':'20px 0';
    return `<p align="center" style="text-align:center;margin:${margin}"><img src="${esc(imageURL(copying&&b.copySrc?b.copySrc:b.src))}" alt="${esc(b.alt)}" width="${width}" style="width:${width}px;max-width:100%;height:auto;vertical-align:middle"></p>`;
   }
   return `<p align="${b.align||'center'}" style="text-align:${b.align||'center'};font-family:NanumSquareNeo,'나눔스퀘어 네오',sans-serif;line-height:1.75;margin:0;word-break:keep-all;overflow-wrap:anywhere"><span style="font-family:NanumSquareNeo,'나눔스퀘어 네오',sans-serif;font-size:${b.size}px;font-weight:${b.bold?700:400}">${b.href?'<a href="'+esc(b.href)+'">':''}${(esc(b.text).replace(/\n/g,'<br>')||'<br>')}${b.href?'</a>':''}</span></p>`;
  }).join('');
 }
 function plainBody(t,images=[]){return postBlocks(t,images).filter(b=>b.type==='text').map(b=>b.href?b.text+'\n'+b.href:b.text).join('\n');}
 function preview(id){template=state.templates.find(t=>t.id===id);if(!template){error('보관된 원고입니다. 운영자에게 문의해 주세요.');return;}
  // Poster-only formatting must not silently turn off the participating logos.
  // Use the episode heading, never arbitrary body copy, to select one region.
  const heading=[template.name,template.title].join(' ').normalize('NFKC').replace(/[\s·ㆍ,/+\-]/g,'');
  const matches=[[/서울인천|(?:서울|인천)(?:지역)?편/,0],[/경기(?:지역)?편|경기십선/,1],[/전라충청|(?:전라|충청)(?:지역)?편/,2],[/대구경북|(?:대구|경북)(?:지역)?편/,3],[/부산울산경남|부울경|(?:부산|울산|경남)(?:지역)?편/,4]].filter(([pattern])=>pattern.test(heading)).map(([,region])=>region);
  partnerMode=matches.length===1?'regions':'all';partnerRegions=new Set(matches.length===1?matches:[]);partnerImages=[];partnerReady=false;
  $('partner-controls').closest('.partner-picker').hidden=false;
  $('post-title').textContent=template.catalogOrder===0?template.title.replace('｜','\n'):template.title;
  const hasPanelLogo=Array.isArray(template.blocks)&&template.blocks.some(b=>b.type==='image'&&b.width===112);
  if($('post-format-tip'))$('post-format-tip').hidden=hasPanelLogo;
  if($('post-panel-tip'))$('post-panel-tip').hidden=!hasPanelLogo;
  if($('show-posters'))$('show-posters').hidden=template.id!=='jeoncre-grand-20261223'||template.active===false;
  $('copy-status').textContent='';
  for(const radio of document.querySelectorAll('[name="partner-mode"]'))radio.checked=radio.value===partnerMode;
  showPartnerRegions();drawPost();trigger=document.activeElement;$('detail').showModal();$('detail').querySelector('.dialog-scroll').scrollTop=0;updatePartners();
 }
 function syncCopyButtons(){$('copy-title').disabled=copying;$('copy-body').disabled=copying||!partnerReady;$('copy-mobile-text').disabled=copying||!partnerReady;$('prepare-images').disabled=copying||!partnerReady||!!imageBundleController;$('partner-controls').disabled=copying;$('partner-refresh').disabled=copying;}
 function drawPost(){
  clearImageBundle();
  $('post-preview').innerHTML=bodyHTML(template,false,partnerImages);
  $('downloads').innerHTML=postBlocks(template,partnerImages).filter(b=>b.type==='image').map((b,i)=>`<a download target="_blank" rel="noopener" href="${esc(imageURL(b.src))}">이미지 ${i+1} 다운로드 · ${esc(b.alt)}</a>`).join('');
  syncCopyButtons();
 }
 function showPartnerRegions(){
  $('partner-regions').hidden=partnerMode!=='regions';
  const regions=state.partners?.regions||[],signature=JSON.stringify(regions),host=$('partner-region-options');
  if(host.dataset.signature!==signature){const focused=host.contains(document.activeElement)?document.activeElement.value:null;host.innerHTML=regions.map(r=>`<label><input type="checkbox" value="${r.id}">${esc(r.name)} <span>${r.count}개 브랜드</span></label>`).join('');host.dataset.signature=signature;if(focused!==null)host.querySelector(`input[value="${Number(focused)}"]`)?.focus();}
  for(const input of host.querySelectorAll('input'))input.checked=partnerRegions.has(Number(input.value));
 }
 async function updatePartners(){
  const sequence=++partnerSequence,mode=partnerMode,regions=[...partnerRegions];partnerImages=[];partnerReady=false;$('copy-status').textContent='';$('partner-refresh').hidden=false;$('partner-retry').hidden=true;$('partner-status').removeAttribute('aria-busy');drawPost();
  const current=()=>sequence===partnerSequence&&$('detail').open;
  // Hiding the logo grid must not suppress the sellers' permit information.
  if(mode==='regions'&&!regions.length){$('partner-status').textContent='소개할 지역을 한 곳 이상 선택해 주세요.';return;}
  $('partner-status').textContent='최신 참여업체로 이미지를 준비하고 있어요';$('partner-status').setAttribute('aria-busy','true');
  try{
   const latest=await request();if(!current())return;state.partners=latest.partners;showPartnerRegions();
   const result=await request({action:'partner-image',requestId:crypto.randomUUID(),catalogVersion:state.partners.version,mode:mode==='none'?'permits':mode,regions});if(!current())return;
   await Promise.all(result.images.map(i=>new Promise((resolve,reject)=>{const image=new Image(),timeout=setTimeout(()=>reject(Error('image timeout')),20000);image.onload=()=>{clearTimeout(timeout);resolve();};image.onerror=()=>{clearTimeout(timeout);reject(Error('image load'));};image.src=imageURL(i.src);})));if(!current())return;
   partnerImages=result.images;partnerReady=true;drawPost();
   const permits=result.permitCount?'영업허가 정보 '+result.permitCount+'곳 포함':'등록된 영업허가 정보 없음';
   $('partner-status').textContent=(mode==='none'?'업체 로고 제외':result.count+'개 브랜드')+' · '+permits;
  }catch(e){if(!current())return;$('partner-status').textContent=e.status?e.message:'업체 이미지를 준비하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';$('partner-retry').hidden=false;}
  finally{if(current()){$('partner-status').removeAttribute('aria-busy');syncCopyButtons();}}
 }
 async function copy(withFormatting){
  if(copying||(withFormatting&&!partnerReady))return;copying=true;syncCopyButtons();
  const t=template,html=bodyHTML(t,true,partnerImages),plain=plainBody(t,partnerImages);
  $('copy-status').textContent='';
  try {
   if(withFormatting==='plain')await navigator.clipboard.writeText(plain);
   else if(withFormatting){
    if(navigator.clipboard?.write&&window.ClipboardItem)await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([plain],{type:'text/plain'})})]);
    else {
     // Native selection copying can inject computed colors from this light preview.
     // Supply the same theme-neutral HTML in the legacy copy event instead.
     const host=document.createElement('textarea');host.value=plain;host.style.cssText='position:fixed;inset:0;opacity:0;pointer-events:none';$('detail').append(host);
     const onCopy=event=>{if(!event.clipboardData)return;event.clipboardData.setData('text/html',html);event.clipboardData.setData('text/plain',plain);event.preventDefault();};
     document.addEventListener('copy',onCopy);
     try{host.select();if(!document.execCommand('copy'))throw Error('본문을 직접 선택해 복사해 주세요.');}
     finally{document.removeEventListener('copy',onCopy);host.remove();}
    }
   }else await navigator.clipboard.writeText(t.title);
   $('copy-status').textContent=withFormatting==='plain'?'글을 복사했어요.':withFormatting?'본문을 복사했어요. 붙여넣은 뒤 이미지·로고와 서식을 확인해 주세요.':'제목을 복사했어요.';
  }catch(e){$('copy-status').textContent='복사하지 못했어요. 본문을 직접 선택해 복사하거나 PC 브라우저에서 다시 시도해 주세요.';}
  finally{copying=false;syncCopyButtons();if($('detail').open)$(withFormatting==='plain'?'copy-mobile-text':withFormatting?'copy-body':'copy-title').focus();}
 }
 let imageBundleController=null,imageBundleURL='';
 function clearImageBundle(){
  imageBundleController?.abort();imageBundleController=null;
  $('mobile-post-help').removeAttribute('aria-busy');
  if(imageBundleURL)URL.revokeObjectURL(imageBundleURL);imageBundleURL='';
  $('save-images').hidden=true;$('save-images').removeAttribute('href');$('mobile-image-status').textContent='';$('prepare-images').textContent='사진·로고 받기';
 }
 async function prepareImages(){
  if(copying||!partnerReady||imageBundleController)return;
  clearImageBundle();const controller=new AbortController(),sequence=partnerSequence;imageBundleController=controller;syncCopyButtons();
  let timedOut=false;const timeout=setTimeout(()=>{timedOut=true;controller.abort();},45000);
  $('prepare-images').textContent='사진 준비 중';$('mobile-image-status').textContent='사진과 업체 로고를 준비하고 있어요';$('mobile-post-help').setAttribute('aria-busy','true');
  try{
   const blocks=postBlocks(template,partnerImages),result=await window.CreoPromoImageBundle.prepare(blocks.filter(b=>b.type==='image').map(b=>({src:imageURL(b.src),alt:b.alt})),{signal:controller.signal,text:plainBody(template,partnerImages)});
   if(controller.signal.aborted||sequence!==partnerSequence||!$('detail').open)return;
   imageBundleURL=URL.createObjectURL(result.blob);const link=$('save-images');link.href=imageBundleURL;link.download='전국크레자랑_사진로고.zip';link.textContent='전체 '+result.count+'장 저장';link.hidden=false;
   $('mobile-image-status').textContent='저장한 ZIP을 파일 앱에서 압축 해제한 뒤 카페에 사진을 첨부해 주세요. 사진 순서와 본문도 함께 담았습니다.';link.focus();
  }catch(e){if(timedOut&&imageBundleController===controller)$('mobile-image-status').textContent='사진을 받는 시간이 길어졌어요. 연결을 확인하고 다시 시도해 주세요.';else if(!controller.signal.aborted)$('mobile-image-status').textContent=e instanceof TypeError?'사진을 준비하지 못했어요. 연결을 확인하거나 아래 이미지 따로 받기를 이용해 주세요.':e.message||'사진을 준비하지 못했어요. 아래 이미지 따로 받기를 이용해 주세요.';}
  finally{clearTimeout(timeout);if(imageBundleController===controller){imageBundleController=null;$('mobile-post-help').removeAttribute('aria-busy');$('prepare-images').textContent='사진·로고 받기';syncCopyButtons();}}
 }
 async function start(){
  $('refresh').disabled=true;
  try{await refresh();window.CreoPromoGuide?.offer()}
  catch(e){error(e.status?e.message:'연결을 확인하고 새로고침해 주세요.')}
  finally{$('refresh').disabled=false}
 }
 document.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;
   if('close'in b.dataset){b.closest('dialog').close();return;}
   if(b.dataset.preview)preview(b.dataset.preview);
 });
 enablePreviewDismiss($('detail'));
 enablePreviewDismiss($('grand-posters'));
 window.CreoGrandDownload?.mount($('grand-posters'),request,window.CreoPromoImageBundle);
 $('detail').addEventListener('close',()=>{partnerSequence++;clearImageBundle();});
 $('partner-controls').addEventListener('change',e=>{if(e.target.name==='partner-mode'){partnerMode=e.target.value;showPartnerRegions();}else if(e.target.type==='checkbox'){const id=Number(e.target.value);if(e.target.checked)partnerRegions.add(id);else partnerRegions.delete(id);}updatePartners();});
 $('partner-retry').onclick=()=>updatePartners();$('partner-refresh').onclick=()=>updatePartners();
 $('detail').addEventListener('close',()=>{if(trigger?.isConnected)trigger.focus();else $('refresh').focus()});
 $('copy-title').onclick=()=>copy(false);$('copy-body').onclick=()=>copy(true);$('refresh').onclick=()=>start();
 $('copy-mobile-text').onclick=()=>copy('plain');$('prepare-images').onclick=prepareImages;
 start();
})();
