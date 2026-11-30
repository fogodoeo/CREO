(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./broadcast-atelier-presets'):root.CreoBroadcastAtelierPresets);if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastThemes=api})(typeof globalThis!=='undefined'?globalThis:this,function(Atelier){
 'use strict';
 // New visual concepts belong here and in broadcast-themes.css, never in auction rules.
 const presets=Object.freeze([
  Object.freeze({id:'base',name:'기본',description:'단정한 기본 박스',frame:''}),
  Object.freeze({id:'clab-boxing',name:'씨랩 · 복싱 아레나',description:'실버 명판 · 레드/블루 코너 · 지마켓 산스',frame:'',layoutTheme:'national-stage'}),
  Object.freeze({id:'pixel',name:'픽셀',description:'레트로 게임기',frame:''}),
  Object.freeze({id:'national-stage',name:'전크자 · 기존 컬러',description:'기존 청록·자주 컬러와 흰색 이름칸의 방송 자막',frame:''}),
  Object.freeze({id:'recessive-special',name:'열성모프 특집',description:'아이보리 · 차콜 · 세이지 포인트',frame:''}),
  Object.freeze({id:'jjun-boutique',name:'쭌이네 모노크롬',description:'화이트 명판 · 블랙 캐릭터 · 실버 엣지',frame:''}),
  Object.freeze({id:'clab-gallery',name:'씨랩 메탈',description:'건메탈 플레이트 · 실버 엣지 · 스틸 포인트',frame:''}),
  Object.freeze({id:'departure-blue',name:'과천 · 야간공항',description:'네이비 안내 패널 · 은은한 조명선 · 지마켓 산스',frame:''}),
  ...(Atelier?.presets||[])
 ]);
 function resolve(id){return presets.find(p=>p.id===id)||presets[0]}
 function layoutTheme(id){const theme=resolve(id);return theme.layoutTheme||theme.id}
 function apply(doc,id){const theme=resolve(id);if(doc.body){doc.body.dataset.broadcastTheme=layoutTheme(id);doc.body.dataset.broadcastVariant=theme.id;if(theme.material)doc.body.dataset.broadcastMaterial=theme.material;else delete doc.body.dataset.broadcastMaterial;if(theme.native)doc.body.dataset.broadcastNative='1';else delete doc.body.dataset.broadcastNative;if(theme.atelier&&!theme.native)doc.body.dataset.broadcastAtelier='1';else delete doc.body.dataset.broadcastAtelier;}return theme.id}
 // Always mounted so changing themes can reveal/hide the frame without remounting media.
 function frame(channel){if(resolve(channel?.broadcastTheme).native)return '';const name=String(channel?.shortName||channel?.name||'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));return '<div class="broadcast-console" aria-hidden="true"><div class="console-shell"></div><div class="screen-bezel"></div><div class="console-stripes"><i></i><i></i><i></i><i></i></div><i class="console-power"></i><i class="console-dpad"></i><div class="console-buttons"><i></i><i></i></div><div class="console-speaker"><i></i><i></i><i></i><i></i><i></i></div></div>'+`<div class="recessive-brand"><span>${name}</span><strong>열성모프 특집</strong></div>`+(resolve(channel?.broadcastTheme).atelier?atelierFrame(channel):studioFrame(channel))}
 function atelierFrame(channel){
  const esc=value=>String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=String(channel.nationalRound?.date||channel.shippingDefaults?.deliverySchedule?.auctionDate||''),parts=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date),day=parts?new Date(Date.UTC(+parts[1],+parts[2]-1,+parts[3])):null;
  const valid=day&&day.getUTCFullYear()===+parts[1]&&day.getUTCMonth()===+parts[2]-1&&day.getUTCDate()===+parts[3];
  const title=channel.shortName||channel.name||'',detail=channel.broadcastDefaults?.notice||'';
  return '<div class="atelier-stage-frame" aria-hidden="true"></div>'+`<header class="atelier-masthead"><div class="atelier-title"><strong>${esc(title)}</strong>${detail&&detail!==title?`<span>${esc(detail)}</span>`:''}</div>${valid?`<time class="atelier-date" datetime="${esc(date)}"><strong>${parts[2]}.${parts[3]}</strong><span>${'일월화수목금토'[day.getUTCDay()]}요일</span></time>`:''}</header>`;
 }
 function studioFrame(channel){
  if(!['jjun-boutique','clab-gallery','departure-blue'].includes(channel?.broadcastTheme))return '';
  const esc=value=>String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=String(channel.shippingDefaults?.deliverySchedule?.auctionDate||'');
  // The event (auction) date, never a dispatch date. A valid YYYY-MM-DD shows as MM.DD plus its weekday; anything else is shown as entered.
  const parts=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date),day=parts?new Date(Date.UTC(+parts[1],+parts[2]-1,+parts[3])):null;
  const valid=Boolean(day&&day.getUTCMonth()===+parts[2]-1&&day.getUTCDate()===+parts[3]);
  const dateLabel=valid?`${parts[2]}.${parts[3]}`:date.replaceAll('-','.'),weekday=valid?'일월화수목금토'[day.getUTCDay()]+'요일':'';
  const dateBlock=dateLabel?`<div class="studio-date"><strong>${esc(dateLabel)}</strong>${weekday?`<span>${weekday}</span>`:''}</div>`:'';
  const logo=channel.broadcastTheme==='jjun-boutique'?'<img class="jjun-brand-image" src="assets/jjunine/official-logo.png" alt="쭌이네" width="96" height="96">':'';
  return `<header class="studio-masthead"><div class="studio-plate">${logo}<div class="studio-title"><span>${esc(channel.shortName||channel.name)}</span><strong>${esc(channel.broadcastDefaults?.notice||channel.name)}</strong></div>${dateBlock}</div></header>`;
 }
 function bannerFrame(){return '<div class="banner-tv-decor" aria-hidden="true"><div class="banner-tv-controls"><i class="banner-tv-dial"></i><i class="banner-tv-dial small"></i><i class="banner-tv-speaker"></i><i class="banner-tv-led"></i></div><i class="banner-tv-foot left"></i><i class="banner-tv-foot right"></i></div>';}
 return Object.freeze({presets,resolve,layoutTheme,apply,frame,bannerFrame});
});
