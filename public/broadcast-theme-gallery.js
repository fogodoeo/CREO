(() => {
 'use strict';
 const api=window.CreoBroadcastAtelierPreview,$=id=>document.getElementById(id),params=new URLSearchParams(location.search),frame=$('broadcast-preview'),studio=$('studio');
 const allowed=(value,values,fallback)=>values.includes(value)?value:fallback;
 let theme=api.supported(params.get('theme'))?params.get('theme'):api.defaultTheme,page=allowed(params.get('page'),['1','2','3','4'],'1'),lastFrameUrl='',backgroundReady=false,backgroundFailed=false,frameReady=false,frameFailed=false,frameBackgroundState='';
 $('collection-title').textContent=api.themes.length+'개 테마';
 for(const t of api.themes){const option=document.createElement('option');option.value=t.id;option.textContent=t.name;$('theme').append(option);const button=document.createElement('button');button.type='button';button.className='theme-card';button.dataset.theme=t.id;button.setAttribute('aria-pressed','false');const image=document.createElement('img');image.src=t.thumbnail+'?v=20261130-rebuilt';image.alt='';image.loading='lazy';image.addEventListener('error',()=>{image.style.opacity='0';});image.addEventListener('load',()=>{image.style.opacity='1';});const name=document.createElement('strong');name.textContent=t.name;button.append(image,name);button.addEventListener('click',()=>{theme=t.id;$('theme').value=theme;render();$('preview').scrollIntoView({block:'start',behavior:'instant'});$('preview').focus({preventScroll:true});});$('theme-grid').append(button);}
 $('theme').value=theme;document.querySelector('input[name=page][value="'+page+'"]').checked=true;
 $('sample-case').value=allowed(params.get('previewCase'),['normal','long','empty'],'normal');$('sample-size').value=allowed(params.get('previewSize'),['normal','compact','wide','tall'],'normal');$('key-color').value=allowed(params.get('key'),['transparent','green','blue'],'transparent');$('background-on').checked=params.get('background')==='on';
 function status(){$('preview-status').textContent=frameFailed?'송출 샘플을 불러오지 못했어요. 새로고침해 주세요.':page==='1'&&$('background-on').checked&&backgroundFailed?'배경 이미지를 불러오지 못했어요. 새로고침해 주세요.':frameReady?page==='4'?(frameBackgroundState==='empty'?'이 테마에는 배경 이미지가 없어요.':'P4 배경·정보 레이어 · PRISM에서 별도로 켜고 끌 수 있어요.'):'샘플 화면 · 실제 경매 데이터와 연결되지 않습니다.':'샘플 화면을 불러오는 중…';}
 function background(){studio.hidden=!(page==='1'&&$('background-on').checked&&backgroundReady);$('background-on').disabled=page!=='1';$('sample-case').disabled=page==='4';$('sample-size').disabled=page==='4';$('preview-wrap').dataset.key=$('key-color').value;status();}
 function resize(){const scale=$('preview-wrap').clientWidth/1920;$('native-canvas').style.transform='scale('+scale+')';}
 function render(){
  const t=api.resolve(theme),query=new URLSearchParams({previewTheme:theme,page,previewCase:$('sample-case').value,previewSize:$('sample-size').value}),backgroundQuery=new URLSearchParams({theme});
  if(params.get('region'))backgroundQuery.set('region',params.get('region'));
  const backgroundUrl='/broadcast-background.html?'+backgroundQuery,url=page==='4'?backgroundUrl:'/auction-live.html?'+query;
  $('theme-name').textContent=t.name;$('theme-description').textContent=t.description;
  for(const b of document.querySelectorAll('[data-theme]'))b.setAttribute('aria-pressed',String(b.dataset.theme===theme));
  if(studio.getAttribute('src')!==t.background){backgroundReady=false;backgroundFailed=false;studio.hidden=true;studio.src=t.background;}
  background();resize();frame.title='P'+page+' '+t.name+' 샘플 송출';if(lastFrameUrl!==url){frameReady=false;frameFailed=false;status();frame.src=url;lastFrameUrl=url;}
  $('open-output').href=url;$('download-background').href=t.backgroundDownload;$('download-background').download=theme+'-P4-background.jpg';$('open-background').href=backgroundUrl;
  const nextQuery=new URLSearchParams({theme,page,previewCase:$('sample-case').value,previewSize:$('sample-size').value,key:$('key-color').value,background:$('background-on').checked?'on':'off'});if(params.get('region'))nextQuery.set('region',params.get('region'));history.replaceState(null,'','?'+nextQuery);
 }
 studio.addEventListener('load',()=>{backgroundReady=true;backgroundFailed=false;background();});studio.addEventListener('error',()=>{backgroundReady=false;backgroundFailed=true;background();});
 frame.addEventListener('load',()=>{const doc=frame.contentDocument,error=doc?.getElementById('error');frameBackgroundState=doc?.body?.dataset.backgroundState||'';frameFailed=page==='4'?!doc?.getElementById('background')||frameBackgroundState==='error':!doc?.getElementById('stage')||(error&&!error.hidden&&!!error.textContent);frameReady=!frameFailed;status();});
 $('theme').addEventListener('change',()=>{theme=$('theme').value;render();});for(const r of document.querySelectorAll('input[name=page]'))r.addEventListener('change',()=>{page=r.value;render();});for(const id of ['sample-case','sample-size','key-color','background-on'])$(id).addEventListener('change',render);
 new ResizeObserver(resize).observe($('preview-wrap'));render();
})();
