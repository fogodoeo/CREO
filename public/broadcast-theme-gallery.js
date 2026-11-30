(() => {
 'use strict';
 const api=window.CreoBroadcastAtelierPreview,$=id=>document.getElementById(id),params=new URLSearchParams(location.search),frame=$('broadcast-preview'),studio=$('studio');
 const allowed=(value,values,fallback)=>values.includes(value)?value:fallback;
 let theme=api.supported(params.get('theme'))?params.get('theme'):api.defaultTheme,page=allowed(params.get('page'),['1','2','3','4'],'1'),lastFrameUrl='',backgroundReady=false,backgroundFailed=false,frameReady=false,frameFailed=false,frameBackgroundState='';
 const groups=api.groups(),mainCount=groups.filter(g=>g.id!=='previous').reduce((n,g)=>n+g.themes.length,0);
 if(!groups.some(group=>group.themes.some(p=>p.id===theme)))theme=api.defaultTheme;
 $('collection-title').textContent='추천·기존 디자인 '+mainCount+'개';
 for(const group of groups){
  const options=document.createElement('optgroup');options.label=group.label;$('theme').append(options);
  const section=document.createElement(group.id==='previous'?'details':'section');section.className='theme-group';section.dataset.themeGroup=group.id;
  const heading=document.createElement(group.id==='previous'?'summary':'h3');heading.textContent=group.label+' '+group.themes.length+'개';section.append(heading);
  const description=document.createElement('p');description.textContent=group.description;section.append(description);
  const grid=document.createElement('div');grid.className='theme-grid';section.append(grid);$('theme-grid').append(section);
  for(const t of group.themes){
   const option=document.createElement('option');option.value=t.id;option.textContent=t.name;options.append(option);
   const button=document.createElement('button');button.type='button';button.className='theme-card';button.dataset.theme=t.id;button.setAttribute('aria-pressed','false');
   const sample=document.createElement('span');sample.className='theme-card-sample';sample.setAttribute('aria-hidden','true');sample.textContent='P1 · P2 · P3';
   if(t.thumbnail){const image=document.createElement('img');image.src=t.thumbnail+'?v=20261130-mobile';image.alt='';image.loading='lazy';image.addEventListener('error',()=>{image.hidden=true;});image.addEventListener('load',()=>{image.hidden=false;});sample.append(image);}
   const name=document.createElement('strong');name.textContent=t.name;button.append(sample,name);
   button.addEventListener('click',()=>{theme=t.id;$('theme').value=theme;render();$('preview').scrollIntoView({block:'start',behavior:'instant'});$('preview').focus({preventScroll:true});});grid.append(button);
  }
 }
 $('theme').value=theme;document.querySelector('input[name=page][value="'+page+'"]').checked=true;
 $('sample-case').value=allowed(params.get('previewCase'),['normal','long','empty'],'normal');$('sample-size').value=allowed(params.get('previewSize'),['normal','compact','wide','tall'],'normal');$('key-color').value=allowed(params.get('key'),['white','dark','transparent','green','blue','photo'],api.resolve(theme)?.mobile?'white':'transparent');$('background-on').checked=params.has('background')?params.get('background')==='on':!!api.resolve(theme)?.material;
 function status(){$('preview-status').textContent=frameFailed?'송출 샘플을 불러오지 못했어요. 새로고침해 주세요.':page==='1'&&$('background-on').checked&&backgroundFailed?'배경 이미지를 불러오지 못했어요. 새로고침해 주세요.':frameReady?page==='4'?(frameBackgroundState==='empty'?'이 테마에는 배경 이미지가 없어요.':'P4 배경·정보 레이어 · PRISM에서 별도로 켜고 끌 수 있어요.'):'샘플 화면 · 실제 경매 데이터와 연결되지 않습니다.':'샘플 화면을 불러오는 중…';}
 function background(){studio.hidden=!(page==='1'&&$('background-on').checked&&backgroundReady);$('background-on').disabled=page!=='1';$('sample-case').disabled=page==='4';$('sample-size').disabled=page==='4';$('preview-wrap').dataset.key=$('key-color').value;$('preview-wrap').dataset.page=page;$('cue-controls').hidden=page!=='2';status();}
 function resize(){const scale=$('preview-wrap').clientWidth/1920;$('native-canvas').style.transform='scale('+scale+')';}
 function render(){
  const t=api.resolve(theme),query=new URLSearchParams({previewTheme:theme,page,previewCase:$('sample-case').value,previewSize:$('sample-size').value}),backgroundQuery=new URLSearchParams({theme});
  if(params.get('region'))backgroundQuery.set('region',params.get('region'));
  const backgroundUrl='/broadcast-background.html?'+backgroundQuery,url=page==='4'?backgroundUrl:'/auction-live.html?'+query;
  $('theme-name').textContent=t.name;$('theme-description').textContent=t.description;
  for(const b of document.querySelectorAll('[data-theme]'))b.setAttribute('aria-pressed',String(b.dataset.theme===theme));
  const previous=document.querySelector('[data-theme-group="previous"]');if(previous?.querySelector('[data-theme="'+theme+'"]'))previous.open=true;
  if(studio.getAttribute('src')!==(t.background||null)){backgroundReady=false;backgroundFailed=false;studio.hidden=true;if(t.background)studio.src=t.background;else studio.removeAttribute('src');}
  background();resize();frame.title='P'+page+' '+t.name+' 샘플 송출';if(lastFrameUrl!==url){frameReady=false;frameFailed=false;status();frame.src=url;lastFrameUrl=url;}
  $('open-output').href=url;$('download-background').hidden=!t.backgroundDownload;if(t.backgroundDownload)$('download-background').href=t.backgroundDownload;else $('download-background').removeAttribute('href');$('download-background').download=theme+'-P4-background.'+(t.backgroundDownload?.endsWith('.webp')?'webp':'jpg');$('open-background').href=backgroundUrl;
  const nextQuery=new URLSearchParams({theme,page,previewCase:$('sample-case').value,previewSize:$('sample-size').value,key:$('key-color').value,background:$('background-on').checked?'on':'off'});if(params.get('region'))nextQuery.set('region',params.get('region'));history.replaceState(null,'','?'+nextQuery);
 }
 studio.addEventListener('load',()=>{backgroundReady=true;backgroundFailed=false;background();});studio.addEventListener('error',()=>{backgroundReady=false;backgroundFailed=true;background();});
 frame.addEventListener('load',()=>{const doc=frame.contentDocument,error=doc?.getElementById('error');frameBackgroundState=doc?.body?.dataset.backgroundState||'';frameFailed=page==='4'?!doc?.getElementById('background')||frameBackgroundState==='error':!doc?.getElementById('stage')||(error&&!error.hidden&&!!error.textContent);frameReady=!frameFailed;status();});
 $('theme').addEventListener('change',()=>{theme=$('theme').value;render();});for(const r of document.querySelectorAll('input[name=page]'))r.addEventListener('change',()=>{page=r.value;render();});for(const id of ['sample-case','sample-size','key-color','background-on'])$(id).addEventListener('change',render);
 for(const button of document.querySelectorAll('[data-preview-cue]'))button.addEventListener('click',()=>{if(!frameReady||page!=='2')return;frame.contentWindow.postMessage({type:'creo-preview-cue',cue:button.dataset.previewCue},location.origin);});
 new ResizeObserver(resize).observe($('preview-wrap'));render();
})();
