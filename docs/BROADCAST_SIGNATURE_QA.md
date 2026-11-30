# 송출 시그니처 방향 검수

2026-11-30. 이 문서는 새 방향의 로컬 검수와 근거를 기록한다. 실제 송출 테마를 전환했다는 뜻은 아니다.

## 구조 기준

기존 `nativeBroadcastModel`에서 개체·입찰·순위·부모사진·진행률을 추출하는 계약은 유지한다. 시그니처 방향은 별도 render mode가 P1 진행자/브랜드, P2 개체/입찰, P3 순위의 내부 DOM 구조를 고른다. 테마마다 같은 카드를 색만 바꾸는 방식은 방향 구분으로 인정하지 않는다.

모든 방향은 `data-layout-slot`과 저장된 x/y/width/height/fontScale/autoWidth/rightEdge를 유지한다. 수동 가로·세로 크기를 CSS로 덮지 않고, 자동 맞춤에서만 텍스트 길이에 맞춘다. 금액·이름·날짜는 실제 텍스트이며 장식 이미지에 굽지 않는다.

감사 시점에 `broadcast-native-layout.js`의 supports/automatic/rightAnchored/adapter 및 `auction-live.html`의 부모 사진 rotation key가 `native-studio`에 고정되어 있었다. 새 방향은 metadata의 `native:true`, `signature`, `layoutTheme:'native-studio'`로 같은 배치 계약에 연결한다. P2 부모사진 교체와 편집기의 숫자 입력·드래그 경로도 같은 renderer 분류를 사용해야 한다. 구형 테마는 기존 분기를 유지한다.

확정 ID는 `cinema-premiere`(cinema), `jjun-signature`(jjun), `rtb-research`(rtb), `superleague-live`(league)이며 새 DOM은 `.sig-scene[data-signature]`이다. 기존 `superleague-arena`는 유지한다.

후속 요청의 `national-show`(national)를 같은 구조 계약에 추가했다. P1/P2/P3은 투명한 정보 화면이고 P4는 별도 배경 소스다. 검수 비교의 P1+P4 합성은 선택적인 장면 조합을 보여 주며 P1 자체가 배경을 갖는다는 뜻이 아니다.

## 네 방향의 구분점

| 방향 | P1 | P2 | P3 | 글꼴 제안 |
| --- | --- | --- | --- | --- |
| 시네마 | 작품명 같은 강한 제목, 낮은 위치의 크레딧형 이름표 | 작은 LOT 번호 블록과 우측 정보, 하단 단정한 입찰 띠 | 세로 편집 목록과 강조된 선두 금액 | 한글 Pretendard 700, 영문/숫자 Bebas Neue; 긴 정보 Pretendard |
| 쭌이네 | 실제 공식 캐릭터+워드마크 한 번, 단정한 네임카드 | 로고 반복 없이 번호와 업체 우선, 백색/검정 정보 | 브랜드 헤더와 균형 잡힌 정산 목록 | 공식 로고 그대로, Pretendard 500/650 |
| RTB | 타이틀/진행 표시를 기능적인 헤더로 결합 | LOT와 현재 입찰을 강하게 구분한 숫자 중심 모듈 | 정렬이 강한 순위/대진 패널 | 한글 Gmarket Sans Bold, 영문/숫자 Barlow Condensed |
| 에디토리얼 스포츠 | 짧은 헤드라인과 이름/소속 분리 | 번호·속성·입찰을 서로 다른 정보 수준으로 구분 | 순위 숫자와 금액을 빠르게 스캔하는 그리드 | IBM Plex Sans KR + Barlow Condensed; 본문은 같은 한글 계열 |

위 표는 초기 구현 제안이다. 최종 쭌이네 방향은 실제 로고, ivory/navy, 자체 호스팅 Noto Serif KR Regular로 고급 경매장 인상을 강화했다. RTB/슈퍼리그는 기존 Pretendard와 추가 Bebas Neue를 사용하며 후보 Barlow/IBM Plex는 도입하지 않았다. 전크자는 기존 Gmarket Sans를 사용한다. Netflix 공식 사이트를 확인했지만 JS 전용 페이지라 이 조사에서 구체적인 타이포/레이아웃 규칙을 추출하지 않았다. Netflix 로고·폰트를 신규 자산처럼 사용하지 않는다.

## 자산 감사

- 쭌이네: `public/assets/jjunine/official-logo.png`, 4724×4724, 845,890 bytes. 검정 캐릭터와 '쭌이네'가 흰 배경에 있는 실제 파일을 확인했다. `NOVEMBER_STUDIO_DESIGN.md`에 원본 보존 기록이 있다. 글자를 재생성하거나 로고를 다시 그리지 않는다. 작은 슬롯에 전체 이미지를 넣으면 내부 여백으로 심볼이 작아지므로 실제 표시 크기를 검수한다.
- RTB: `public/assets` 파일명 검색에서 공식 로고는 확인하지 못했다. 기존 `rtb-optic` 프레임/배경은 공식 로고 근거가 아니다. 별도 제공 전까지 RTB는 텍스트로만 표시한다.
- Pretendard: `public/roulette/PretendardVariable.be37ba89.woff2` 2,057,688 bytes. 내부 이름 Pretendard Variable, version 1.309, weight axis 45–930. 프로젝트 OFL 사본 `public/roulette/PRETENDARD-LICENSE.txt` 및 원본 [LICENSE](https://raw.githubusercontent.com/orioncactus/pretendard/main/LICENSE)를 확인했다.
- Gmarket Sans: `public/assets/gallery-auction/GmarketSansMedium.woff2` 512,496 bytes / Bold 591,104 bytes. 원본 naming/copyright와 OFL 본문이 font name table에 들어 있다. `SOURCES.md`에 기존 사용자 TTF의 압축 변환 경로를 기록하고 있다. [공식 배포 안내](https://corp.gmarket.com/fonts/)의 OFL 안내를 확인했다. 추가 폰트 다운로드 없이 사용할 수 있다.
- [Bebas Neue OFL](https://raw.githubusercontent.com/google/fonts/main/ofl/bebasneue/OFL.txt)을 확인하고 공식 Google Fonts의 원본 Regular 400 TTF와 라이선스를 `public/assets/broadcast-signature/fonts/`에 함께 추가한다. 한글과 긴 이름은 기존 Pretendard를 유지한다. [Barlow Condensed OFL](https://raw.githubusercontent.com/google/fonts/main/ofl/barlowcondensed/OFL.txt), [IBM Plex Sans KR OFL](https://raw.githubusercontent.com/google/fonts/main/ofl/ibmplexsanskr/OFL.txt), [Noto Serif KR OFL](https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifkr/OFL.txt)는 후보 감사만 했으며 내려받지 않았다.

실시간 송출 글꼴은 self-hosted로 고정하고 운영체제별 시스템 폰트 차이가 생기지 않게 한다. 영문 전용 display face를 한글에 강제하지 않는다. 두 가족 이내에서 제목/숫자와 한국어 정보를 분리하고, 금액에는 표 숫자 정렬을 검사한다. 가짜 굵기·가로 압축 대신 실제 weight와 font metrics를 사용한다.

로컬 글꼴 metadata 검사: Bebas Neue 원본은 Version 2.000이며 0–9 모두 advance width 400/1000으로 숫자폭이 같다. Pretendard와 Gmarket의 기본 숫자폭은 서로 다르므로 tabular 기능 또는 실측 금액 열 정렬을 확인한다. 상세 결과는 `outputs/signature-review/font-audit.json`에 남겼다. Bebas 원본 TTF는 61,400 bytes, SHA-256 `08e4623805102d819f58601e46e345648846075e363b2ceb23313c2d1c83ec73`이다.

## 로컬 검수 경계

`outputs/signature-review/verify.cjs`는 localhost만 허용한다. 기존 `outputs/native-studio-review`의 읽기 전용 11/25 P1/P2/P3와 11/30 대기 스냅샷을 재사용한다. 스냅샷 원본 해시를 실행 전후 대조한다. 사진/배너는 이미 확보한 정확한 미디어 캐시로만 응답하며 모든 외부 요청·API 데이터 요청·쓰기 요청을 차단한다. 공통 head의 알려진 기존 jsdelivr Pretendard CSS는 빈 스타일시트로 응답하고 `blockedLegacyFontCss`에 별도 기록한다. 로컬 글꼴만으로 보이는지 확인하기 위함이다.

실제 기본 사례는 `channel.broadcastTheme`만 변경한다. 진행 상태 재현은 `state.mode='live'` 변경을 별도 이름으로 표시한다. 긴 문구 사례는 가상 데이터다. 수동 배치/보드 크기 사례는 복사본의 해당 placement만 바꾸고 원본 파일과 라이브 저장값은 보존한다. 실제 스냅샷·캡처를 public 자산에 복사하지 않는다.

```text
node outputs/signature-review/verify.cjs --themes=native-studio --smoke
node outputs/signature-review/verify.cjs --themes=cinema-premiere,jjun-signature,rtb-research,superleague-live
node outputs/signature-review/verify.cjs
node outputs/signature-review/motion.cjs
node outputs/signature-review/modes.cjs
```

테마당 실제 P1/P2(낙찰완료)/P3, 진행 상태 재현, 11/30 대기, 가상 긴 문구 P1/P2/P3, 수동 P2, 실제 P3 좁게/넓게/세로 총 12개 사례를 검수한다. 쭌이네는 별도 읽기 전용 실제 스냅샷 P1/P2/P3 세 사례를 더 검수한다. P2는 실제 B21 개체에 로컬 `mode='live'`만 적용한 재현이며 실제 방송 상태로 표기하지 않는다. 쭌이네 원본 배너/개체 사진은 스냅샷에 들어 있는 정확한 URL 두 개만 별도로 GET하여 비공개 캐시에 저장했다. 브라우저 검수는 이 캐시로 응답하고 API 네트워크를 차단한다.

Motion 검수는 `auction-live.html`의 실제 `renderIfChanged`/reconcile와 자체 호스팅 Motion 모듈을 연결한 상태에서 수행한다. 같은 key, 같은 key의 문구 수정으로 DOM 교체, 새 개체, 새 낙찰, 변경된 낙찰금액을 각각 실행한다. opacity/transform을 속성별 WAAPI로 나누는 Motion mini의 구현에 맞춰 opacity 호출 하나를 진입 cue 하나로 센다. 감소 모션/편집기에서는 cue가 0이어야 한다. 부모사진의 0/4999/5000/10000ms 위상 경계를 검사하고 info/bids/sold DOM 참조가 보존되는지 확인한다.

## 통과 기준

- 실제 진행자, 업체명, E02 정보, 150,000원 낙찰가, P3 업체별 총액이 일치한다.
- P2 진행 상태의 중앙 384×324 영역(1920×1080 기준 x768/y324)은 모든 픽셀 alpha 0이다. 낙찰 완료 카드는 의도된 상태 표시이므로 이 검사에서 분리한다.
- 수동 P2 width 36%, height 26%, rightEdge 97.5%가 실제 DOM 크기와 일치하고 저장값을 바꾸지 않는다.
- 긴 이름/소속/비고와 P3 크기 변화에서 텍스트가 잘리거나 금액과 겹치지 않는다. P1 이름표·P2 입찰표와 ticker 사이를 최소 10px 확보한다.
- 레이아웃 숫자만으로 승인하지 않는다. 실제 캡처에서 네 방향의 구조, 핵심 정보 위계, 한국어 가독성, 밝고 어두운 카메라 배경 위의 대비를 확인한다.
- 선택기/갤러리의 390·500·1440px, 44px 조작, 16px 모바일 입력, 키보드 이름/초점과 상태 안내를 별도로 확인한다.
- 기존 native·구형 테마 및 실제 편집기의 이동/가로·세로/저장·재진입은 인접 회귀로 확인한다. 모든 공식 브랜드 자산의 출처와 원본 비율을 보존한다.

## 검수 결과

- 실제·긴문구·수동크기: 5테마 63렌더, 783검사 통과. `outputs/signature-review/runs/2026-11-30T01-16-18.440Z/evidence.json`.
- 연결된 모션·부모사진: 5테마 × 일반/감소 모션/편집기 15사례, 180검사 통과. `outputs/signature-review/motion/2026-11-30T01-16-18.300Z/evidence.json`.
- 업체순서 18칸·긴 퀴즈: 10렌더, 205검사 통과. `outputs/signature-review/modes/2026-11-30T01-16-18.282Z/evidence.json`.
- 위 실행들의 데이터 API·쓰기·외부 요청·스크립트 오류는 0이다. 원본 스냅샷 해시가 일치한다. 실제 카메라의 모든 장면에 대한 가독성까지 입증한 것은 아니다.

시네마와 슈퍼리그 초기 P2 긴 문구 검수에서 Bebas 금액의 글리프가 line-height 1.15보다 커서 client/scroll 높이가 3–4px 달랐다. 단위 문자의 높이만 줄여서는 해결되지 않았다. 해당 두 테마의 금액 줄높이를 1.35로 조정한 뒤 원래 글자 크기에서 넘침이 사라졌다. 회귀는 특정 CSS 문자열이 아니라 실제 브라우저의 텍스트 높이를 검사한다. 원인 분리 기록은 `outputs/signature-review/bid-fit-evidence.json`이다.

실제 시네마 P1, 쭌이네 P2/P3, RTB P2, 슈퍼리그 P3, 전크자 P1 및 P4 합성 접촉시트를 눈으로 확인했다. 실제 쭌이네 P1의 Instagram handle 끝 한 글자 줄바꿈은 handle만 한 줄 맞춤하도록 보정했으며 1렌더/10검사와 실제 캡처로 확인했다(`runs/2026-11-30T01-21-25.173Z`).

## P4 독립 레이어 후속 검수

P4의 배경/메인 로고/지역명/참여 업체 토글은 서로 독립적이다. 업체명은 명시적으로 입력한 값만 사용하며 hostName을 가져오지 않는다. 채널의 안전한 http(s)/상대 logoUrl을 먼저 쓰고, 없으면 쭌이네 공식 자산 또는 텍스트 브랜드를 사용한다. `layer=all|background|info`로 배경과 안내 소스를 분리한다. 정보 전용은 이미지 로딩 없이 투명하며 배경 이미지가 실패해도 안내를 표시할 수 있다.

운영 UI는 native dialog를 사용한다. 메인 로고·지역·참여 업체는 각각 독립 좌표/폭/글자 배율을 가지며, 기본 업체 위치는 최상단이다. 선택한 레이어를 드래그하고 오른쪽 아래 핸들로 폭을 바꾸거나 숫자로 조절한다. 화살표 키는 1%, Shift+화살표는 10% 이동한다. 화면 가장자리의 실제 표시 위치는 잘리지 않게 보정하며 저장한 좌표는 보존한다. 편집 테두리·핸들은 editor=1인 iframe에만 있다.

저장 전 iframe의 변경사항은 같은 출처·현재 iframe·현재 채널이 모두 일치할 때만 전달한다. 별도 `broadcast-background-settings` API에 기존 9개 P4 필드와 `page4Placements`, `expectedVersion`만 저장한다. 409는 입력을 유지하고 다시 불러오도록 안내한다. 다른 채널로 바뀐 뒤 도착한 응답을 무시한다. 경매 mode/activeItemId/입찰값을 보내지 않는다. 기존 national-stage에서도 채널이 전크자이면 정보 전용 로고·지역을 표시하므로 테마 변경 없이 사용할 수 있다.

- `test/broadcast-p4-composer.test.js`: 저장 범위/CAS/409/늦은 응답/소스 복사/독립 토글/명시 업체명/로고 우선/안전 URL·텍스트/현재 iframe 메시지 검증/기존 전크자 fallback 총 8개 통과. 인접 preview 및 공용 layout 회귀와 합쳐 28개 통과.
- `p4-composer/2026-11-30T01-50-21.912Z/evidence.json`: 실제 Chrome의 로고·업체 드래그, 지역 폭 핸들, 실제 저장 버튼→PUT→재로드 좌표 유지, 다른 레이어 불변, 소수 좌표 native validation, 키보드·글자 조절, CAS·409, 1440/390px, 소스 분리, 하단 중앙 투명, 500자·화면 가장자리 무잘림 등 26검사 통과. 쓰기는 격리된 응답기로만 처리했으며 실제 API 쓰기는 없다.
- `p4/2026-11-30T01-51-24.285Z/evidence.json`: 독립 레이어 적용 후 5개 P4 + 전크자 5지역 + 실제 11/30 채널 복사본의 우선순위/5초 pulse 11렌더, 66검사 통과. fixed 소스는 API 0, channel 소스는 로컬 mock GET 2건이다.
- 공개 5개 썸네일은 가상 P1 + 별도 P4 합성으로 640×360 WebP를 생성했다. 실제 진행자/낙찰 데이터는 넣지 않았다.

모바일 미리보기가 흰색으로 바뀌는 브라우저 color-scheme 차이를 발견해 iframe 영역만 `normal`로 맞췄다. 검수에서 실제 캡처 픽셀로 투명 체크 배경을 확인했다. 500자 단일 업체명·배율 2의 극단값은 화면 높이 15% 안에서 줄바꿈과 최대 가독 크기 이진 탐색으로 축소하며 문자열을 자르지 않는다. 업체 띠는 별도 대비 면을 유지한다. 내용이 극단적으로 길면 글씨가 작아지는 점은 남는다. 최신 2인 구도·390px 설정·긴 업체명·가장자리 캡처를 눈으로 확인했다. 2인 그림의 인물은 명시된 대역으로 실제 카메라 촬영 검수는 아니다.

비공개 로컬 비교는 `outputs/signature-review/index.html`과 `actual-contact-sheet.jpg`에 있다. 실제 데이터 캡처는 public 경로에 두지 않는다. 공개 카드 썸네일은 가상 P1 자료로만 만든다.

## 18개 독립 구조와 기존 컬러 미리보기

기존 12개 컬렉션도 native 레이아웃을 사용하므로 컬렉션 18개 모두 raster frame을 반환하지 않는 계약으로 회귀 검사를 갱신했다. 채널 이름·날짜는 실제 컴포넌트의 DOM 텍스트에서 확인하고 escaping, 저장 좌표·개체·다른 채널 보존, CAS와 재시작 검증을 유지했다. 기존 `national-stage`는 legacy 구조로 따로 보존하며 갤러리의 19번째 `전크자 · 기존 컬러`로 제공한다. 실제 테마 레지스트리에 중복 등록하지 않는다. 샘플 진행자 역할은 자동 역할 문구 대신 가상 업체명을 쓴다.

- 집중 회귀: atelier integration/layout/preview, native renderer, themes, P4 composer 49개 통과.
- `p4-collection/2026-11-30T01-59-56.326Z/evidence.json`: P4 19종에서 로고·지역·업체 레이어, 독립 토글, 내용·경계 넘침과 이미지 로딩 152개 검사 통과. 실제 Chrome 캡처 접촉시트를 확인했다. 밝은 배경의 글씨색, 어두운 쭌이네 살롱의 공식 로고 대비 면, 기본 로고와 지역의 겹침, 글꼴 줄상자를 보정했다.
- 같은 실행에서 기존 컬러 P1/P2/P3이 legacy 렌더러를 유지하는 것과 실제 화면을 확인했다. 갤러리용 `national-stage-preview.webp`는 이 가상 P1 캡처로 생성했다. API 요청·외부 요청·브라우저 오류·누락 자산 모두 0이다.
- `classic-gallery/evidence.json`: 실제 갤러리 1440px·390px에서 19개 카드·기존 컬러 선택·P1→P2 전환·가로 넘침 없음·썸네일 새 버전 주소를 확인했다. API·브라우저 오류·누락 자산 0이다. HTML의 preview/presets/themes/gallery JS와 P4 CSS 버전도 `20261130-rebuilt`로 갱신했다.
