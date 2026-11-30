(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastAtelierPresets=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 // Public design metadata only. Generated artwork contains no live auction text.
 const rows=[
  ['national-show','전크자 · 전국 무대','실사 공개방송 무대와 회차별 지역 판넬','national'],
  ['cinema-premiere','시네마 · 프리미어','대담한 타이틀과 레드 라인의 스트리밍 방송','cinema'],
  ['jjun-signature','쭌이네 · 시그니처','공식 로고와 명조 활자의 고급 경매 방송','jjun'],
  ['rtb-research','RTB · 리서치','번호 체계와 규칙선의 연구소 에디토리얼','rtb'],
  ['superleague-live','슈퍼리그 · 라이브','점수판과 순위 레일의 스포츠 중계','league-live'],
  ['native-studio','네이티브 스튜디오','얇은 구분선과 또렷한 정보 위계','native'],
  ['royal-lacquer','전크자 · 조선 어보','주홍과 상아색, 기록 전시의 명조 활자','royal'],
  ['joseon-archive','전크자 · 조선 서고','여백과 장부선의 단정한 편집 지면','archive'],
  ['jjun-saleroom','쭌이네 · 프라이빗 살롱','공식 로고와 경매 도록의 정제된 활자','salon'],
  ['rtb-optic','RTB · 옵틱','광학 측정표와 표본 번호의 정보 구조','optic'],
  ['superleague-arena','전크자 · 슈퍼리그','큰 점수와 대비가 선명한 경기 중계','league'],
  ['gallery-white','뮤지엄 에디션','넓은 여백과 얇은 전시 캡션','museum'],
  ['noir-premiere','프리미어 누아르','영화 크레딧의 절제된 흑백 타이포','deco'],
  ['editorial-live','에디토리얼 라이브','왼쪽 제목과 오른쪽 순위의 편집 지면','editorial'],
  ['collector-walnut','컬렉터스 월넛','따뜻한 경매 도록과 중앙 제목','walnut'],
  ['signal-studio','시그널 스튜디오','공영 뉴스의 명료한 헤드라인과 자막','signal'],
  ['sapphire-desk','사파이어 데스크','금융 방송의 숫자와 데이터 위계','sapphire'],
  ['carbon-grid','카본 그리드','모듈식 기술 표와 정렬된 수치','carbon']
 ];
 const signatureKinds={'national-show':'national','cinema-premiere':'cinema','jjun-signature':'jjun','rtb-research':'rtb','superleague-live':'league'};
 const signatureArtwork=new Set(Object.keys(signatureKinds));
 for(const [id]of rows)if(id!=='native-studio'&&!signatureKinds[id])signatureKinds[id]=id;
 const presets=Object.freeze(rows.map(([id,name,description,shape])=>{const signature=signatureKinds[id];return Object.freeze({id,name,description,shape,atelier:true,native:true,...(signature?{signature}:{}),layoutTheme:'native-studio',frame:'',studio:signatureArtwork.has(id)?`/assets/broadcast-signature/${id}-studio.webp`:`/assets/broadcast-atelier/${id==='native-studio'?'gallery-white':id}-studio.webp`});}));
 return Object.freeze({presets});
});
