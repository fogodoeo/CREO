# 방송 시그니처 테마 조사

조사일: 2026-11-30. GitHub 원본 코드·라이선스와 프로젝트 공식 문서를 직접 확인했다. 라이브러리 설치, 제품 코드 변경, 실제 방송 설정 변경은 하지 않았다. 아래 적용 방향은 조사 결과를 CREOK 구조에 맞춰 해석한 제안이며, 구현·실측 완료를 뜻하지 않는다.

## 권장 조합

**독립 DOM 렌더러 + 실제 브랜드 로고 + 로컬 폰트 + CSS 프레임 + 필요한 순간의 짧은 모션**을 기본으로 한다. 단순한 입장·퇴장은 브라우저 Web Animations API로 충분하다. 여러 요소의 순서를 관리해야 한다면 `motion/mini` 한 가지를 검토한다. React 템플릿, PixiJS 엔진, NodeCG 서버를 테마 하나 때문에 추가하지 않는다.

프리미엄 인상은 효과의 수보다 로고 비율, 큰 제목과 작은 설명의 위계, 여백, 대비, 전환 타이밍에서 만든다. “Netflix 같은 영화적 분위기”는 어두운 화면에서의 선명한 위계와 절제된 전환으로 해석한다. Netflix 로고·인트로·브랜드 자산을 가져오는 제안은 아니다. 쭌이네는 확인된 `public/assets/jjunine/official-logo.png`를 원본 비율로 사용하고, 생성 이미지나 비슷한 글꼴로 로고를 다시 그리지 않는다.

## 확인한 6개 소스와 적용 판단

| 소스 | 실제 확인한 내용·라이선스 | CREOK 적용 판단 |
| --- | --- | --- |
| **Motion** | [`motion/mini` 진입점](https://github.com/motiondivision/motion/blob/main/packages/motion/src/mini.ts)은 DOM mini 모듈을 내보낸다. [내부 구현 진입점](https://github.com/motiondivision/motion/blob/main/packages/framer-motion/src/dom-mini.ts)에서 WAAPI 기반 animate export를 확인했다. [공식 animate 문서](https://motion.dev/docs/animate), [MIT LICENSE](https://github.com/motiondivision/motion/blob/main/LICENSE.md). | 첫 번째 선택 라이브러리 후보. 로고·구분선·정보 블록의 입장만 연출한다. 프레임마다 또는 데이터 재조회마다 실행하지 않는다. 단순 opacity/transform만 필요하면 의존성 없이 WAAPI로 구현한다. |
| **Anime.js** | [`package.json`](https://github.com/juliangarnier/anime/blob/master/package.json)에 `animation`, `timeline`, `svg`, `waapi` 등 개별 export가 있다. [WAAPI 실제 구현](https://github.com/juliangarnier/anime/blob/master/src/waapi/waapi.js), [공식 animation 문서](https://animejs.com/documentation/animation), [MIT LICENSE](https://github.com/juliangarnier/anime/blob/master/LICENSE.md). | SVG 경로·정교한 순차 타이틀이 핵심일 때 Motion의 **대안**. 필요한 모듈만 묶는다. 두 모션 라이브러리를 함께 추가하지 않는다. |
| **CSS Backgrounds and Borders** | [W3C `border-image-slice` 규격](https://drafts.csswg.org/css-backgrounds-3/#border-image-slice)은 이미지를 모서리 4개·변 4개·중앙으로 나눈다. `fill`이 없으면 중앙 이미지는 투명 처리된다. 라이브러리 패키지가 아닌 브라우저 CSS 기능이다. | 가로·세로 크기가 변하는 장식 프레임의 기본 방식. 장식 없는 테마는 보통의 CSS border로 충분하다. `fill` 없이 중앙을 비우고, 고정된 모서리 폭과 늘어나는 변을 사용한다. |
| **PixiJS NineSliceSprite** | [공식 API](https://pixijs.download/v8.22.0/docs/scene.NineSliceSprite.html), [NineSliceSprite 소스](https://github.com/pixijs/pixijs/blob/dev/src/scene/sprite-nine-slice/NineSliceSprite.ts), [NineSliceGeometry 소스](https://github.com/pixijs/pixijs/blob/dev/src/scene/sprite-nine-slice/NineSliceGeometry.ts)의 상하좌우 폭과 geometry 갱신을 확인했다. [MIT LICENSE](https://github.com/pixijs/pixijs/blob/dev/LICENSE). | 모서리 보존 방식의 참고 구현. 현재 한글·금액·배치 편집이 DOM 기반이므로 프레임을 위해 WebGL 엔진을 도입할 필요가 없다. 향후 별도 canvas 장면이 필요할 때 재검토한다. |
| **NodeCG** | [원본 README](https://github.com/nodecg/nodecg/blob/main/README.md)는 HTML·CSS·JavaScript 방송 그래픽과 데이터 전달을 분리한다. [공식 개념 문서](https://www.nodecg.dev/docs/concepts-and-terminology/)와 [manifest 문서](https://www.nodecg.dev/docs/manifest/)에서 graphics/dashboard 구분을 확인했다. [MIT LICENSE](https://github.com/nodecg/nodecg/blob/main/LICENSE). | 방송 시스템의 구조 참고. CREOK의 API·원장을 권위 있는 데이터로 유지하고 P1~P3는 표시만 담당한다. 이미 있는 관리 화면과 통신을 NodeCG로 교체하지 않는다. |
| **Pretendard** | [실제 variable CSS](https://github.com/orioncactus/pretendard/blob/main/packages/pretendard/dist/web/variable/pretendardvariable.css)에 WOFF2 variable 파일·weight 범위·font-display가 선언돼 있다. [LICENSE](https://github.com/orioncactus/pretendard/blob/main/LICENSE)는 SIL Open Font License 1.1이다. | 한글 이름·세부 정보·금액의 기준 글꼴로 로컬 파일을 유지한다. 로고와 정보 폰트를 분리한다. 금액에는 tabular-nums를 적용하고 실제 폰트가 로드된 상태에서 측정한다. |

저장소의 `main`·`master`·`dev`는 움직이는 참조다. 도입 시에는 그때 확인한 릴리스 버전과 무결성 해시를 기록한다. 이 조사에서는 저장소 브랜치 버전을 npm 최신 배포 버전으로 간주하지 않았고, 문서의 번들 크기를 CREOK 실측값으로 보고하지 않았다.

## 화면에 적용할 설계

- **P1:** 실제 로고와 방송 제목이 중심이다. 로고·제목·진행자 정보는 서로 다른 위계로 두고 카메라 중앙을 덮지 않는다. 쭌이네는 기존 로고의 형태가 출발점이며 임의의 입체 배지나 금속 장식을 추가하는 것이 목적이 아니다.
- **P2:** 번호·업체명·개체 정보·가격의 읽는 순서를 먼저 고정한다. 중앙은 투명하게 두고 비고는 오른쪽 기준선에서 필요한 만큼만 확장한다. 금액 갱신은 즉시 읽혀야 하며 긴 숫자 롤링이나 매번 재입장하는 효과를 쓰지 않는다.
- **P3:** 순위·진행 순서가 표의 정렬로 읽혀야 한다. 순위, 업체명, 금액의 열을 고정하고 현재 업체 표시는 색과 짧은 문자로 함께 전달한다. 영상 같은 배경이 정보보다 먼저 보이면 장식을 줄인다.

테마별 차이는 색상만 바꾸는 것이 아니라 로고 영역, 제목 비율, 구분선, 표의 밀도, 전환 순서에서 만든다. 실제 데이터 계약과 수동 배치 키는 공유한다. 새 테마 선택이 현재 방송의 채널·개체·업체·정산 값이나 저장된 위치·가로·세로를 바꾸면 안 된다.

## 크기 변경과 모션 구현 원칙

장식 이미지는 글자·로고·금액을 포함하지 않는다. 프레임이 필요할 때만 투명 가장자리 자산을 사용하고, 9-slice의 모서리 폭을 이미지 제작 단계에서 정한다. 전체 박스를 `scale()`해 글자와 장식을 함께 늘리지 않는다. 프레임 위에 놓는 내용은 별도 DOM이며 사용자가 지정한 폭·높이 안에서 실제 글자 크기와 줄바꿈을 계산한다. 모서리 폭보다 작은 박스에서는 장식을 생략하는 최소 크기 정책이 필요하다.

모션 상태는 `channelId + itemId + scene/phase` 같은 의미 있는 전환 키로 판정한다. 같은 응답을 다시 받았다는 이유로 애니메이션을 재실행하지 않는다. 애니메이션은 별도 내부 장식 노드에 적용해 저장된 배치 transform과 충돌하지 않게 한다. 부·모·동배 사진 전환에서도 동일한 video 노드와 재생 상태를 보존한다.

새 장면의 짧은 등장만 기본 180~280ms로 시작해 검수한다. 이는 프로젝트용 제안값이며 라이브러리의 강제 규칙이 아니다. 지속적인 스캔선·부유·발광·줌은 기본값으로 두지 않는다. reduced-motion에서는 이동 효과를 제거하고 내용을 즉시 표시한다. 장식 로딩이 늦거나 실패해도 이름·금액·조작 상태가 먼저 표시돼야 한다.

## 도입 전 검수·배포 기록

1. P1~P3 기본 상태, 긴 업체명·진행자명·비고, 큰 낙찰 금액, 빈 대기 화면을 실제 1920×1080으로 렌더링한다. 갤러리 축소 화면만으로 합격 처리하지 않는다.
2. 수동 가로·세로 변경 후 저장·새로고침, 오른쪽 기준선 유지, 폰트 로드 전후 넘침, P2 중앙 투명도를 확인한다. 데이터 재조회와 사진 전환으로 DOM·video를 불필요하게 재생성하지 않는지 검사한다.
3. 모션 라이브러리를 선택했다면 번들 전송량과 장면 전환 프레임 시간을 **추가 전후** 비교한다. PRISM 실제 브라우저 소스에서 alpha·폰트·영상 합성을 확인하기 전에는 송출 호환성을 확정하지 않는다.
4. MIT 코드를 재배포할 때 원본 저작권·허가 고지를 동봉한다. Pretendard 파일은 OFL과 고지를 유지하고 수정 시 Reserved Font Name 조건을 확인한다. 코드 라이선스가 데모 이미지·브랜드 로고의 사용 권리까지 대신한다고 보지 않는다. 공식 라이선스 파일을 배포 기록에 함께 보관한다.

**이번 조사에서 설치한 패키지: 없음.** 가장 작은 다음 단계는 한 브랜드의 P1·P2·P3를 독립 DOM으로 완성하고, 실제 로고와 실측된 타이포·여백만으로 충분한지 먼저 검수하는 것이다.

## 후속 구현: RTB·슈퍼리그 표시 규칙

후속 작업에서는 `public/broadcast-signature-specials.css`에 두 방향을 구현했다. 공용 signature 렌더러와 배치 계산은 다른 모듈이 담당하며 이 파일은 `.sig-scene[data-signature="rtb"]` 또는 `league` 아래에만 적용된다.

- **RTB:** 종이색 표면, 잉크색 본문, 산성 라임색 강조. 번호 셀과 세로 구분선으로 진행자·LOT·순위를 정리하고 P3는 얇은 행 구분선을 쓰는 목록형 구성이다. 부연 글자는 짙은 회녹색으로 유지한다. 라임색을 흰 표면의 작은 본문색으로 사용하지 않는다.
- **슈퍼리그:** 짙은 남청색 표면, 밝은 본문, 라임색 숫자 레일. 진행자 번호·LOT·1위는 독립 색상 칸으로 구분하고 P3는 행마다 평평한 띠를 둔다. 제공된 로컬 `Signature Display`(Bebas Neue) 정규 400을 숫자·영문 마크에 쓰고 한글은 Pretendard 계열을 유지한다. 폭을 눌러 글자를 인위적으로 변형하지 않는다.
- **공통:** 이미지 테두리·발광·반복 모션을 추가하지 않았다. 기존 수동 위치·폭·높이, 입찰창 배경 투명도 변수를 보존한다. 긴 이름이 CSS grid의 최소 콘텐츠 높이 때문에 이름표 밖으로 나가지 않도록 진행자 행을 `minmax(0,1fr)`로 제한하고 공용 글자 맞춤을 적용한다. Bebas 입찰 숫자는 실제 글리프 높이를 확보하도록 `line-height:1.35`를 사용한다.

선언된 불투명 표면 기준 계산값은 RTB 본문 16.16:1·보조 6.71:1, 슈퍼리그 본문 16.27:1·보조 9.63:1이다. 입찰창을 투명하게 설정한 경우에는 카메라 배경에 따라 대비가 달라지므로 이 값을 그대로 인용하면 안 된다.

`outputs/signature-specials-review/render.cjs`의 오프라인 합성 검수에서 두 테마 × P1~P3 × 기본/긴 문구 **12개 화면**을 렌더링했다. 로컬 폰트 로딩 후 글자 상자 가로·세로 넘침과 진행자 내용의 외부 이탈을 검사했고 오류가 없었다. 모든 scene 배경이 투명했다. 스크린샷과 측정값은 같은 디렉터리에 남겼다. 이 검수는 실제 저장·드래그·PRISM 송출 검수를 대체하지 않으며, 서버 API나 라이브 데이터에 접근하지 않는다.
