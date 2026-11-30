(() => {
 'use strict';
 const canvas=document.querySelector('.background-canvas'),region=document.getElementById('region-label');if(!canvas||!region)return;
 const defaults=Object.freeze({page4BackgroundOn:true,page4BrandOn:true,page4RegionOn:true,page4GuestsOn:false,page4GuestNames:'',page4CenterX:50,page4CenterY:42,page4CenterWidth:24,page4FontScale:1});
 const limits={page4CenterX:[10,90],page4CenterY:[10,90],page4CenterWidth:[12,60],page4FontScale:[.5,2]};
 function normalize(value={}){const result={...defaults};for(const key of Object.keys(defaults)){if(typeof defaults[key]==='boolean')result[key]=value[key]===undefined?defaults[key]:value[key]!==false;else if(limits[key]){const number=Number(value[key]);result[key]=Number.isFinite(number)&&value[key]!==''?Math.max(limits[key][0],Math.min(limits[key][1],number)):defaults[key];}else result[key]=String(value[key]||'').slice(0,500);}result.page4Placements=window.CreoP4Layout.fromState(value);return result;}
 function guestNames(text){return [...new Set(String(text||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean))];}
 const info=document.createElement('section');info.id='p4-info';info.hidden=true;info.setAttribute('aria-label','중앙 방송 안내');
 const brand=document.createElement('div');brand.id='p4-brand';const logo=document.createElement('img');logo.id='p4-brand-logo';logo.hidden=true;const title=document.createElement('h1');title.id='p4-brand-title';brand.append(logo,title);
 const guests=document.createElement('section');guests.id='p4-guests';guests.hidden=true;guests.setAttribute('aria-label','참여 업체');const caption=document.createElement('h2');caption.textContent='참여 업체';const names=document.createElement('ul');guests.append(caption,names);info.append(brand,region,guests);canvas.append(info);
 const layers={brand,region,guests},labels={brand:'메인 로고',region:'지역',guests:'참여 업체'},query=new URLSearchParams(location.search),editor=query.get('editor')==='1'&&window.parent!==window;
 let placements=window.CreoP4Layout.normalize(),selected='brand',outline=null,handle=null;
 for(const [key,node] of Object.entries(layers)){node.classList.add('p4-layer');node.dataset.p4Layer=key;if(editor){node.tabIndex=0;node.setAttribute('aria-label',labels[key]+' 위치 이동');}}
 const nationalThemes=new Set(['national-show','national-stage','royal-lacquer','joseon-archive']),jjunThemes=new Set(['jjun-signature','jjun-saleroom']);
 const brandNames={'national-show':'전국\n크레자랑','national-stage':'전국\n크레자랑','royal-lacquer':'전국\n크레자랑','joseon-archive':'전국\n크레자랑','cinema-premiere':'CREO\nLIVE AUCTION','rtb-research':'RTB','rtb-optic':'RTB','superleague-live':'SUPER\nLEAGUE','superleague-arena':'SUPER\nLEAGUE','native-studio':'CREO','gallery-white':'CREO','noir-premiere':'CREO','editorial-live':'CREO','collector-walnut':'CREO','signal-studio':'CREO','sapphire-desk':'CREO','carbon-grid':'CREO'};
 const failedLogos=new Set();
 function safeLogo(value){const raw=String(value||'').trim();if(!raw)return '';try{return ['http:','https:'].includes(new URL(raw,location.origin).protocol)?raw:'';}catch{return '';}}
 let fitQueued=false;
 function fitElement(element,property,room){if(element.hidden)return;element.style.setProperty(property,'1');element.style.maxHeight=room+'px';const fits=()=>element.scrollHeight<=room+1&&element.scrollWidth<=element.clientWidth+1;if(fits())return;let low=.05,high=1;for(let n=0;n<12;n++){const scale=(low+high)/2;element.style.setProperty(property,String(scale));if(fits())low=scale;else high=scale;}element.style.setProperty(property,String(low));}
 function position(key){const node=layers[key],p=placements[key];node.style.setProperty('--p4-width',p.width+'%');node.style.setProperty('--p4-font',p.fontScale);node.style.left=p.x+'%';node.style.top=p.y+'%';}
 function outlineBox(){if(!outline)return;const node=layers[selected];outline.hidden=info.hidden||node.hidden;if(outline.hidden)return;const box=node.getBoundingClientRect(),root=canvas.getBoundingClientRect();outline.style.left=box.left-root.left+'px';outline.style.top=box.top-root.top+'px';outline.style.width=box.width+'px';outline.style.height=box.height+'px';outline.dataset.label=labels[selected];handle.setAttribute('aria-label',labels[selected]+' 너비 조절');}
 function fit(){fitQueued=false;for(const [key,node] of Object.entries(layers)){if(node.hidden)continue;position(key);fitElement(node,'--p4-fit',canvas.clientHeight*(key==='guests'?.15:key==='region'?.25:.45));const box=node.getBoundingClientRect(),root=canvas.getBoundingClientRect(),halfW=box.width/2,halfH=box.height/2;node.style.left=Math.max(halfW,Math.min(root.width-halfW,root.width*placements[key].x/100))+'px';node.style.top=Math.max(halfH,Math.min(root.height-halfH,root.height*placements[key].y/100))+'px';}outlineBox();}
 const queueFit=()=>{if(!fitQueued){fitQueued=true;requestAnimationFrame(fit);}};
 function draw(detail={}){
  const {channel,state,region:regionOverride,layer='all'}=detail,config=normalize(state),theme=detail.theme||((channel?.nationalRound||String(channel?.id||'').startsWith('national-cre'))?'national-show':'');
  const isNational=nationalThemes.has(theme),isJjun=jjunThemes.has(theme),channelText=channel?.shortName||channel?.name||'';
  info.dataset.theme=theme||'';guests.dataset.theme=theme||'';placements=config.page4Placements;for(const key of Object.keys(layers))position(key);
  const candidate=safeLogo(channel?.logoUrl)||(isJjun?'/assets/jjunine/official-logo-alpha.png':''),logoUrl=failedLogos.has(candidate)?'':candidate;
  brand.hidden=!config.page4BrandOn;logo.hidden=!logoUrl;title.hidden=!!logoUrl;title.textContent=brandNames[theme]||channelText||'LIVE AUCTION';
  if(logoUrl){if(logo.getAttribute('src')!==logoUrl)logo.src=logoUrl;logo.alt=isJjun?'쭌이네':channelText||'방송 로고';}else logo.removeAttribute('src');
  const label=channel?window.CreoBroadcastRegions.resolve(channel):window.CreoBroadcastRegions.identify(regionOverride||(isNational?'경기':''));region.textContent=label;region.hidden=!config.page4RegionOn||!label;region.setAttribute('aria-label',label?label+' 지역편':'');
  const list=guestNames(config.page4GuestNames),signature=list.join('\n');if(names.dataset.names!==signature){names.replaceChildren(...list.map(text=>{const li=document.createElement('li');li.textContent=text;return li;}));names.dataset.names=signature;}
  guests.hidden=layer==='background'||!(theme||channel)||!config.page4GuestsOn||!list.length;names.dataset.count=String(list.length);
  info.hidden=layer==='background'||!(theme||channel)||brand.hidden&&region.hidden&&guests.hidden;
  canvas.dataset.infoOnly=String(layer==='info'||!config.page4BackgroundOn);
  queueFit();
 }
 if(editor){
  canvas.dataset.editor='true';outline=document.createElement('div');outline.id='p4-edit-outline';outline.hidden=true;handle=document.createElement('button');handle.id='p4-width-handle';handle.type='button';handle.textContent='↔';outline.append(handle);canvas.append(outline);
  const notify=type=>window.parent.postMessage({type,channelId:query.get('channel')||'',layer:selected,placement:{...placements[selected]}},location.origin);
  const select=key=>{if(!layers[key])return;selected=key;outlineBox();};
  function change(next){placements=window.CreoP4Layout.normalize({...placements,[selected]:next});position(selected);fit();notify('creo-p4-layer-change');}
  function start(event,key,resizing=false){if(event.button!==0)return;event.preventDefault();select(key);notify('creo-p4-layer-select');const target=event.currentTarget,root=canvas.getBoundingClientRect(),box=layers[key].getBoundingClientRect(),initial={...placements[key],x:(box.left+box.width/2-root.left)/root.width*100,y:(box.top+box.height/2-root.top)/root.height*100},startX=event.clientX,startY=event.clientY;target.setPointerCapture(event.pointerId);const move=e=>{if(e.pointerId!==event.pointerId)return;const dx=(e.clientX-startX)/root.width*100,dy=(e.clientY-startY)/root.height*100;change(resizing?{...initial,width:initial.width+dx*2}:{...initial,x:initial.x+dx,y:initial.y+dy});};const end=e=>{if(e.pointerId!==event.pointerId)return;target.removeEventListener('pointermove',move);target.removeEventListener('pointerup',end);target.removeEventListener('pointercancel',end);if(target.hasPointerCapture(event.pointerId))target.releasePointerCapture(event.pointerId);};target.addEventListener('pointermove',move);target.addEventListener('pointerup',end);target.addEventListener('pointercancel',end);}
  for(const [key,node] of Object.entries(layers)){node.addEventListener('pointerdown',event=>start(event,key));node.addEventListener('focus',()=>{select(key);notify('creo-p4-layer-select');});node.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();select(key);const step=event.shiftKey?10:1,p={...placements[key]};p[event.key==='ArrowLeft'||event.key==='ArrowRight'?'x':'y']+=event.key==='ArrowLeft'||event.key==='ArrowUp'?-step:step;change(p);});}
  handle.addEventListener('pointerdown',event=>start(event,selected,true));handle.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();change({...placements[selected],width:placements[selected].width+(event.key==='ArrowLeft'?-1:1)*(event.shiftKey?10:1)});});
  window.addEventListener('message',event=>{if(event.origin!==location.origin||event.source!==window.parent||event.data?.type!=='creo-p4-preview'||event.data.channelId!==(query.get('channel')||''))return;select(event.data.selectedLayer);});
 }
 window.CreoP4Composition=Object.freeze({defaults,normalize,guestNames,draw});
 window.addEventListener('creo-background-theme',event=>draw(event.detail));
 new ResizeObserver(queueFit).observe(canvas);logo.addEventListener('load',queueFit);logo.addEventListener('error',()=>{failedLogos.add(logo.getAttribute('src'));logo.hidden=true;title.hidden=false;queueFit();});document.fonts?.ready.then(queueFit);
})();
