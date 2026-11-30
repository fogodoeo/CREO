(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastAtelierPresets=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 // Public design metadata only. Generated artwork contains no live auction text.
 const rows=[
  ['native-studio','네이티브 스튜디오','얇은 구분선과 또렷한 정보 위계','native'],
  ['royal-lacquer','전크자 · 조선 어보','주칠과 금속 공예의 궁중 명패','royal'],
  ['joseon-archive','전크자 · 조선 서고','한지와 먹선, 서책의 단정한 방송','archive'],
  ['jjun-saleroom','쭌이네 · 프라이빗 살롱','월넛과 샴페인 브라스의 경매장','salon'],
  ['rtb-optic','RTB · 옵틱','스모크 글라스와 분광 엣지','optic'],
  ['superleague-arena','전크자 · 슈퍼리그','우승 트로피처럼 깎인 경기 그래픽','league'],
  ['gallery-white','뮤지엄 에디션','화이트 스톤과 은색 전시 명판','museum'],
  ['noir-premiere','프리미어 누아르','블랙 글라스와 아르데코 실버','deco'],
  ['editorial-live','에디토리얼 라이브','인쇄물과 알루미늄의 방송 편집국','editorial'],
  ['collector-walnut','컬렉터스 월넛','목공예와 가죽의 수장고','walnut'],
  ['signal-studio','시그널 스튜디오','방송기기의 에나멜과 둥근 명판','signal'],
  ['sapphire-desk','사파이어 데스크','방송국의 적층 아크릴과 조명선','sapphire'],
  ['carbon-grid','카본 그리드','정밀 가공과 속도감 있는 캡션','carbon']
 ];
 const presets=Object.freeze(rows.map(([id,name,description,shape])=>Object.freeze({id,name,description,shape,atelier:true,...(id==='native-studio'?{native:true}:{}),layoutTheme:id==='native-studio'?'native-studio':'national-stage',frame:id==='native-studio'?'':`/assets/broadcast-atelier/${id}-frame.webp`,studio:`/assets/broadcast-atelier/${id==='native-studio'?'gallery-white':id}-studio.webp`})));
 return Object.freeze({presets});
});
