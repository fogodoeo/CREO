(() => {
 'use strict';
 const $=id=>document.getElementById(id),menu=$('studio-theme'),options=$('theme-options');
 let current=null,busy=false;
 let edition;
 function syncEdition(style){
  if(!edition)return style.name;
  const moon=current?.id==='clab-20270107';
  const {preset,title,description,image,previews}=edition;
  const name=moon?'씨랩 · 새해 첫 입찰':preset.name;
  if(edition.active!==moon){
   edition.active=moon;
   title.textContent=name;
   description.textContent=moon?'1월 7일 P1~P3 · 달낚시 크레와 움직이는 별찌':preset.description;
   if(image)image.src=moon?'/assets/clab-moon/preview.webp':preset.thumbnail;
   previews.setAttribute('aria-label',name+' 미리보기');
   for(const link of previews.querySelectorAll('a[href^="/auction-live.html"]')){
    const page=link.textContent.slice(1);
    link.href='/auction-live.html?'+new URLSearchParams({previewTheme:preset.id,page,...(moon?{edition:'clab-20270107'}:{})});
    link.setAttribute('aria-label',name+' P'+page+' 미리보기 · 새 창');
   }
  }
  return style.id===preset.id?name:style.name;
 }
 const paletteNote=document.createElement('p');paletteNote.id='theme-palette-note';paletteNote.className='theme-palette-note';paletteNote.textContent='이 디자인은 전용 색상을 사용해요.';paletteNote.hidden=true;options.before(paletteNote);
 const groups=CreoBroadcastAtelierPresets.selectionGroups(CreoBroadcastThemes.presets),containers=new Map();
 menu.querySelector('.theme-gallery-link').textContent='방송 디자인 '+groups.reduce((n,g)=>n+g.themes.length,0)+'개 비교 ↗';
 for(const group of groups){const section=document.createElement(group.id==='previous'?'details':'section');section.className='theme-picker-group';section.dataset.themeGroup=group.id;const heading=document.createElement(group.id==='previous'?'summary':'h3');heading.textContent=group.label+' '+group.themes.length+'개';section.append(heading);const grid=document.createElement('div');grid.className='theme-picker-grid';section.append(grid);$('theme-styles').append(section);containers.set(group.id,grid);}
 for(const preset of CreoBroadcastPalette.presets){const button=document.createElement('button');button.type='button';button.dataset.palette=preset.id;button.setAttribute('aria-pressed','false');const dot=document.createElement('i');dot.style.background=preset.theme.secondary;dot.setAttribute('aria-hidden','true');button.append(dot,document.createTextNode(preset.name));button.onclick=()=>save({theme:preset.theme});options.append(button);}
 for(const preset of CreoBroadcastThemes.presets){
  if(!containers.has(CreoBroadcastAtelierPresets.selectionGroup(preset.id)))continue;
  const card=document.createElement('article');card.className='theme-choice';
  const button=document.createElement('button');button.type='button';button.dataset.style=preset.id;button.setAttribute('aria-pressed','false');
  const sample=document.createElement('span');sample.className='theme-style-sample';sample.dataset.style=preset.id;sample.setAttribute('aria-hidden','true');
  if(preset.atelier){const image=document.createElement('img');image.src=preset.thumbnail||(preset.mobile?'/assets/broadcast-mobile/'+preset.id+'-preview.webp':preset.studio);image.alt='';image.loading='lazy';image.width=320;image.height=180;image.addEventListener('error',()=>image.remove());sample.append(image);}
  const sampleText=document.createElement('span');sampleText.textContent='A01 · 업체명';sample.append(sampleText);
  const title=document.createElement('strong');title.textContent=preset.name;button.append(sample,title);
  const description=document.createElement('small');description.textContent=preset.description;button.append(description);
  button.onclick=()=>save(preset.id==='pixel'&&current?.broadcastTheme!=='pixel'?{broadcastTheme:preset.id,theme:CreoBroadcastPalette.presets.find(p=>p.id==='retro').theme}:{broadcastTheme:preset.id});card.append(button);
  if(preset.atelier){const links=document.createElement('nav');links.className='theme-preview-links';links.setAttribute('aria-label',preset.name+' 미리보기');for(const page of [1,2,3,4]){const link=document.createElement('a');link.href=page===4?'/broadcast-background.html?'+new URLSearchParams({theme:preset.id}):'/auction-live.html?'+new URLSearchParams({previewTheme:preset.id,page:String(page)});link.target='_blank';link.rel='noopener';link.textContent='P'+page;link.setAttribute('aria-label',preset.name+' P'+page+(page===4?' 배경':'')+' 미리보기 · 새 창');links.append(link);}const gallery=document.createElement('a');gallery.href='/broadcast-theme-gallery.html?'+new URLSearchParams({theme:preset.id});gallery.target='_blank';gallery.rel='noopener';gallery.textContent='비교';gallery.setAttribute('aria-label',preset.name+' 디자인 비교 · 새 창');links.append(gallery);card.append(links);}
  if(preset.throne)edition={preset,title,description,image:sample.querySelector('img'),previews:card.querySelector('.theme-preview-links')};
  containers.get(CreoBroadcastAtelierPresets.selectionGroup(preset.id)).append(card);
 }
 function sync(){const found=CreoBroadcastPalette.match(current?.theme),style=CreoBroadcastThemes.resolve(current?.broadcastTheme);$('theme-name').textContent=syncEdition(style)+' · '+(style.mobile?'전용 색상':found?.name||'직접 지정');$('theme-color').value=current?.theme?.primary||'#315fbb';options.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(found?.id===b.dataset.palette));b.disabled=busy||!current||!!style.mobile});$('theme-styles').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(style.id===b.dataset.style));b.disabled=busy||!current});paletteNote.hidden=!style.mobile;$('theme-color').disabled=busy||!current||!!style.mobile;$('theme-custom-apply').disabled=busy||!current||!!style.mobile;menu.dataset.busy=String(busy);}
 async function save(patch){
  if(busy||!current)return;const channelId=current.id;busy=true;$('theme-message').textContent='적용 중…';sync();
  try{
   // Visual theme and palette are independent. Catalog CAS protects other edits.
   const catalog=await CreoPlatform.api('channels');
   if(current?.id!==channelId)throw new Error('채널이 바뀌었어요. 다시 선택해 주세요.');
   const result=await CreoPlatform.api(`channels/${encodeURIComponent(channelId)}`,{method:'PUT',body:JSON.stringify({channel:patch,expectedVersion:catalog.version})});
   if(current?.id!==channelId)return;
   current={...current,theme:result.channel.theme,broadcastTheme:result.channel.broadcastTheme};
   $('control-frame').contentWindow?.postMessage({type:'creo-broadcast-theme',channelId,theme:current.theme,broadcastTheme:current.broadcastTheme},location.origin);
   $('theme-message').textContent='P1 · P2 · P3 · P4 적용됨';
  }catch(error){if(current?.id===channelId)$('theme-message').textContent=error.status===409?'다른 설정이 변경됐어요. 다시 선택해 주세요.':(error.message||'적용하지 못했어요. 다시 선택해 주세요.');}
  finally{busy=false;sync();}
 }
 $('theme-custom-apply').onclick=()=>save({theme:CreoBroadcastPalette.custom($('theme-color').value)});
 $('theme-dismiss').onclick=()=>{menu.open=false;menu.querySelector('summary').focus()};
 window.CreoStudioTheme={setChannel(channel){current=channel;$('theme-message').textContent='선택하면 모든 송출 화면에 반영돼요';const previous=$('theme-styles').querySelector('[data-theme-group="previous"]');if(previous)previous.open=CreoBroadcastAtelierPresets.selectionGroup(channel?.broadcastTheme)==='previous';sync();}};
 document.addEventListener('pointerdown',event=>{if(menu.open&&!menu.contains(event.target))menu.open=false});
 menu.addEventListener('keydown',event=>{if(event.key==='Escape'){menu.open=false;menu.querySelector('summary').focus()}});
})();
