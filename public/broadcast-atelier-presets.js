(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreoBroadcastAtelierPresets=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 // Public design metadata only. Generated artwork contains no live auction text.
 const rows=[
  ['mobile-live','모바일 · 라이브','진행 상황과 현재 입찰을 한눈에 보는 라이브 카드','mobile-live'],
  ['mobile-collection','모바일 · 컬렉션','네이비 패스와 아이보리 개체 정보의 경매 컬렉션','mobile-collection'],
  ['mobile-focus','모바일 · 포커스','짙은 차콜과 선명한 시안으로 집중하는 개체 화면','mobile-focus'],
  ['mobile-score','모바일 · 스코어','큰 점수와 코랄 포인트가 선명한 실시간 순위','mobile-score'],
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
 const mobileIds=Object.freeze(['mobile-live','mobile-collection','mobile-focus','mobile-score']);
 const maintainedIds=Object.freeze(['pixel','national-stage','clab-gallery','national-show','cinema-premiere','superleague-live','native-studio','superleague-arena','editorial-live']);
 // Material surfaces scale independently of live text and saved placement geometry.
 const materialRows=[
  ['private-saleroom','프라이빗 살롱','상아색 명판 · 브라스 엣지 · 월넛 스튜디오'],
  ['porcelain-native','포슬린 네이티브','화이트 캡슐 · 코발트 포인트 · 부드러운 깊이'],
  ['botanical-noir','보태니컬 누아르','그린 블랙 표면 · 잎맥 포인트 · 은은한 조명'],
  ['deco-burgundy','버건디 데코','버건디 · 샴페인 라인 · 단차 있는 모서리'],
  ['graphite-glass','그래파이트 글래스','스모크 표면 · 실버 빛 · 분리된 정보 캡슐'],
  ['editorial-catalog','에디토리얼 카탈로그','경매 도록의 규칙선 · 큰 번호 · 얇은 포인트'],
  ['evergreen-members','에버그린 멤버스','포레스트 그린 · 크림 패스 · 브라스 디테일'],
  ['cobalt-museum','코발트 뮤지엄','코발트 면 · 화이트 정보 · 건축적인 정렬'],
  ['cinema-scarlet','시네마 스칼렛','차콜 표면 · 레드 라인 · 선명한 숫자'],
  ['platinum-studio','플래티넘 스튜디오','새틴 실버 · 다층 엣지 · 또렷한 대비'],
  ['amber-evening','앰버 이브닝','에스프레소 · 앰버 조명 · 따뜻한 깊이'],
  ['twilight-orchid','트와일라이트 오키드','플럼 · 라벤더 빛 · 둥근 모바일 패널'],
  ['sumi-atelier','수미 아틀리에','크림 벽 · 먹색 활자 · 주홍 포인트'],
  ['signal-modern','시그널 모던','흑백 대비 · 옐로 포인트 · 각진 정보 구조'],
  ['navy-reserve','네이비 리저브','네이비 · 아이보리 · 코퍼 엣지'],
  ['daylight-air','데이라이트 에어','밝은 스카이블루 · 가벼운 캡슐 · 부드러운 빛'],
  ['bronze-vault','브론즈 볼트','브론즈 라인 · 오프화이트 명판 · 깊은 그림자'],
  ['oled-live','OLED 라이브','블랙 · 라임 상태 표시 · 선명한 숫자'],
  ['coral-collective','코랄 컬렉티브','차콜 · 코랄 포인트 · 비대칭 엣지'],
  ['signature-duet','시그니처 듀엣','블랙과 그린 · 두 브랜드 · 크림 명판'],
  ['clab-throne','씨랩 · 열성의 왕좌','생성 스틸 명판 · 검날 문양 · 내용에 따라 펼쳐지는 정보'],
  ['rtb-signal','RTB · 시그널','블랙 · 샴페인 골드 기본, P2에서 블랙 · 화이트로 전환'],
  ['grand-palace','전국 크레大자랑 · 궁연','단청과 금박, 무작위 추첨과 실시간 낙찰 순위']
 ];
 const selectedNumbers=new Set([2,5,9,14,16,17,18,21,22,23]);
 const availableNumbers=new Set([5,9,16,18,21,22,23]);
 const selectedMaterials=materialRows.map((row,index)=>[...row,index+1]).filter(row=>selectedNumbers.has(row[3]));
 const materialIds=Object.freeze(selectedMaterials.map(([slug])=>'material-'+slug));
 const nationalIds=Object.freeze(['national-stage','clab-gallery']);
 const mobileBackgrounds={'mobile-live':'/assets/broadcast-signature/national-show-studio.webp','mobile-collection':'/assets/broadcast-signature/jjun-signature-studio.webp','mobile-focus':'/assets/broadcast-signature/rtb-research-studio.webp','mobile-score':'/assets/broadcast-signature/superleague-live-studio.webp'};
 for(const [id]of rows)if(id!=='native-studio'&&!mobileIds.includes(id)&&!signatureKinds[id])signatureKinds[id]=id;
 const presets=Object.freeze([...rows.map(([id,name,description,shape])=>{const signature=signatureKinds[id],mobile=mobileIds.includes(id);return Object.freeze({id,name,description,shape,atelier:true,native:true,...(mobile?{mobile:true,mobileStyle:id.slice(7)}:{}),...(signature?{signature}:{}),layoutTheme:'native-studio',frame:'',studio:mobileBackgrounds[id]||(signatureArtwork.has(id)?`/assets/broadcast-signature/${id}-studio.webp`:`/assets/broadcast-atelier/${id==='native-studio'?'gallery-white':id}-studio.webp`)});}),...selectedMaterials.map(([slug,name,description,conceptNumber])=>Object.freeze({id:'material-'+slug,name:['clab-throne','rtb-signal','grand-palace'].includes(slug)?name:String(conceptNumber).padStart(2,'0')+' · '+name,description,shape:slug,material:slug==='grand-palace'?'rtb-signal':slug,throne:slug==='clab-throne',conceptNumber,atelier:true,native:true,mobile:true,mobileStyle:'live',layoutTheme:'native-studio',frame:'',studio:slug==='grand-palace'?'/assets/broadcast-atelier/royal-lacquer-studio.webp':slug==='clab-throne'?'/assets/clab-throne/throne-studio.webp':'/assets/broadcast-materials/'+slug+'.webp',thumbnail:slug==='grand-palace'?'/promo-assets/jeoncre-grand-20261223-v2.thumb.webp':slug==='clab-throne'?'/assets/clab-throne/preview.webp':'/assets/broadcast-materials/'+slug+'-preview.webp'}))]);
 // Retired IDs remain resolvable for old rounds, but are not offered as choices.
 function selectionGroup(id){return presets.some(theme=>theme.id===id&&availableNumbers.has(theme.conceptNumber))?'materials':nationalIds.includes(id)?'national':'compatibility';}
 function selectionGroups(themes){
  const list=Array.isArray(themes)?themes:presets,byId=new Map(list.map(t=>[t.id,t]));
  return [{id:'materials',label:'새 방송 디자인',description:'표면·엣지·빛·그림자까지 실제 송출에 적용',themes:materialIds.map(id=>byId.get(id)).filter(theme=>theme&&availableNumbers.has(theme.conceptNumber))},
   {id:'national',label:'기존 방송 디자인',description:'전크자 기존 컬러 · 씨랩 메탈',themes:nationalIds.map(id=>byId.get(id)).filter(Boolean)}];
 }
 return Object.freeze({presets,mobileIds,maintainedIds,materialIds,nationalIds,selectionGroup,selectionGroups});
});
