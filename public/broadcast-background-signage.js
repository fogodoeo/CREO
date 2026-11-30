(() => {
 'use strict';
 const canvas=document.querySelector('.background-canvas'),region=document.getElementById('region-label');if(!canvas||!region)return;
 const defaults=Object.freeze({page4BackgroundOn:true,page4BrandOn:true,page4RegionOn:true,page4GuestsOn:false,page4GuestNames:'',page4CenterX:50,page4CenterY:42,page4CenterWidth:24,page4FontScale:1});
 const limits={page4CenterX:[10,90],page4CenterY:[10,90],page4CenterWidth:[12,60],page4FontScale:[.5,2]};
 function normalize(value={}){const result={...defaults};for(const key of Object.keys(defaults)){if(typeof defaults[key]==='boolean')result[key]=value[key]===undefined?defaults[key]:value[key]!==false;else if(limits[key]){const number=Number(value[key]);result[key]=Number.isFinite(number)&&value[key]!==''?Math.max(limits[key][0],Math.min(limits[key][1],number)):defaults[key];}else result[key]=String(value[key]||'').slice(0,500);}return result;}
 function guestNames(text){return [...new Set(String(text||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean))];}
 const info=document.createElement('section');info.id='p4-info';info.hidden=true;info.setAttribute('aria-label','중앙 방송 안내');
 const brand=document.createElement('div');brand.id='p4-brand';const logo=document.createElement('img');logo.id='p4-brand-logo';logo.hidden=true;const title=document.createElement('h1');title.id='p4-brand-title';brand.append(logo,title);
 const guests=document.createElement('section');guests.id='p4-guests';const caption=document.createElement('h2');caption.textContent='함께하는 업체';const names=document.createElement('ul');guests.append(caption,names);info.append(brand,region,guests);canvas.append(info);
 const brandNames={'national-show':'전국\n크레자랑','cinema-premiere':'CREO\nLIVE AUCTION','rtb-research':'RTB','superleague-live':'SUPER\nLEAGUE'};
 const failedLogos=new Set();
 function safeLogo(value){const raw=String(value||'').trim();if(!raw)return '';try{return ['http:','https:'].includes(new URL(raw,location.origin).protocol)?raw:'';}catch{return '';}}
 let fitQueued=false;
 function fit(){fitQueued=false;if(info.hidden)return;info.style.setProperty('--p4-fit','1');const y=Number.parseFloat(info.style.getPropertyValue('--p4-y'))||42,room=canvas.clientHeight*Math.min(.88,y/50,(100-y)/50);info.style.maxHeight=room+'px';const fits=()=>info.scrollHeight<=room+1&&info.scrollWidth<=info.clientWidth+1;if(fits())return;let low=.05,high=1;for(let n=0;n<12;n++){const scale=(low+high)/2;info.style.setProperty('--p4-fit',String(scale));if(fits())low=scale;else high=scale;}info.style.setProperty('--p4-fit',String(low));}
 const queueFit=()=>{if(!fitQueued){fitQueued=true;requestAnimationFrame(fit);}};
 function draw(detail={}){
  const {theme,channel,state,region:regionOverride,layer='all'}=detail,config=normalize(state);
  const isNational=theme==='national-show',isJjun=theme==='jjun-signature',channelText=channel?.shortName||channel?.name||'';
  info.dataset.theme=theme||'';info.style.setProperty('--p4-x',config.page4CenterX+'%');info.style.setProperty('--p4-y',config.page4CenterY+'%');info.style.setProperty('--p4-width',config.page4CenterWidth+'%');info.style.setProperty('--p4-font',config.page4FontScale);
  const candidate=safeLogo(channel?.logoUrl)||(isJjun?'/assets/jjunine/official-logo-alpha.png':''),logoUrl=failedLogos.has(candidate)?'':candidate;
  brand.hidden=!config.page4BrandOn;logo.hidden=!logoUrl;title.hidden=!!logoUrl;title.textContent=brandNames[theme]||channelText||'LIVE AUCTION';
  if(logoUrl){if(logo.getAttribute('src')!==logoUrl)logo.src=logoUrl;logo.alt=isJjun?'쭌이네':channelText||'방송 로고';}else logo.removeAttribute('src');
  const label=channel?window.CreoBroadcastRegions.resolve(channel):window.CreoBroadcastRegions.identify(regionOverride||'경기');region.textContent=label;region.hidden=!config.page4RegionOn||!isNational||!label;region.setAttribute('aria-label',label?label+' 지역편':'');
  const list=guestNames(config.page4GuestNames),signature=list.join('\n');if(names.dataset.names!==signature){names.replaceChildren(...list.map(text=>{const li=document.createElement('li');li.textContent=text;return li;}));names.dataset.names=signature;}
  guests.hidden=!config.page4GuestsOn||!list.length;names.dataset.count=String(list.length);
  info.hidden=layer==='background'||!(theme||channel)||brand.hidden&&region.hidden&&guests.hidden;
  canvas.dataset.infoOnly=String(layer==='info'||!config.page4BackgroundOn);
  queueFit();
 }
 window.CreoP4Composition=Object.freeze({defaults,normalize,guestNames,draw});
 window.addEventListener('creo-background-theme',event=>draw(event.detail));
 new ResizeObserver(queueFit).observe(canvas);logo.addEventListener('load',queueFit);logo.addEventListener('error',()=>{failedLogos.add(logo.getAttribute('src'));logo.hidden=true;title.hidden=false;queueFit();});document.fonts?.ready.then(queueFit);
})();
