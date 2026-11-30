(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastAtelierPresets=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 // Public design metadata only. Generated artwork contains no live auction text.
 const rows=[
  ['national-show','전크자 · 전국 무대','실사 공개방송 무대와 회차별 지역 판넬','national'],
  ['cinema-premiere','시네마 · 프리미어','대담한 타이틀과 레드 라인의 스트리밍 방송','cinema'],
  ['jjun-signature','쭌이네 · 시그니처','공식 로고와 흑백 경매 카탈로그','jjun'],
  ['rtb-research','RTB · 리서치','번호 체계와 규칙선의 연구소 에디토리얼','rtb'],
  ['superleague-live','슈퍼리그 · 라이브','점수판과 순위 레일의 스포츠 중계','league-live'],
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
 const signatureKinds={'national-show':'national','cinema-premiere':'cinema','jjun-signature':'jjun','rtb-research':'rtb','superleague-live':'league'};
 const presets=Object.freeze(rows.map(([id,name,description,shape])=>{const signature=signatureKinds[id],native=id==='native-studio'||Boolean(signature);return Object.freeze({id,name,description,shape,atelier:true,...(native?{native:true}:{}),...(signature?{signature}:{}),layoutTheme:native?'native-studio':'national-stage',frame:native?'':`/assets/broadcast-atelier/${id}-frame.webp`,studio:signature?`/assets/broadcast-signature/${id}-studio.webp`:`/assets/broadcast-atelier/${id==='native-studio'?'gallery-white':id}-studio.webp`});}));
 return Object.freeze({presets});
});
