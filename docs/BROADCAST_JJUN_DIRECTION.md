# 쭌이네 시그니처 송출 디자인

## 방향 — 2026-11-30 소더비 경매 방송 요청 반영

사용자 요구는 소더비처럼 격식 있는 고급 경매 방송이다. 이전 굵은 고딕·검정/흰 표 구성에서 수정했다. 실제 쭌이네 로고를 작은 서명처럼 두고, 정식 명조의 LOT·업체명·금액과 넉넉한 행 간격으로 경매의 위계를 만든다. 가짜 금박·베벨·금속 테두리·발광·전체 화면 프레임은 배제한다.

[Sotheby’s 공식 Important Watches 경매 페이지](https://www.sothebys.com/en/buy/auction/2026/important-watches-ge2604?locale=en)를 실제 Chrome1440×1000에서 확인했다. 밝은 표면, 얇은 선, 네이비 정보 요소, 큰 세리프 제목과 작은 산세리프 메타정보의 대비를 참고했다. DOM에서 제목은 Mercury Display325, 설명은 Benton Sans였다. 해당 경매는 종료 상태였으므로 현재 실시간 입찰 콘솔을 확인했다는 뜻은 아니다. 증거: `outputs/jjun-signature-review/sothebys-official-auction.png`.

소더비 상호·로고·상용폰트는 복사하지 않는다. 위 편집 원칙을 쭌이네 실제 데이터와 한국어 환경에 적용한 별도 브랜드 디자인이다.

## 적용 범위와 원본

`jjun-signature`의 `.sig-scene[data-signature="jjun"]`에만 적용한다. 구현은 `public/broadcast-signature-jjun.css`. 기존 테마나 실서비스 채널 선택은 바꾸지 않는다.

실제 로고는 검정 선화 캐릭터와 굵은 한글 워드마크다. 열린 원을 이루는 꼬리·정면의 눈·둥근 발이 특징이며, 전체 도형을 보존한다.

- 보존 원본: `public/assets/jjunine/official-logo.png`, 4724×4724 RGB. 먹선x894–3830/y547–4097로 여백이 크다.
- 기존 투명본: `C:/Users/5600x/Desktop/쭌이네/안내영상_최종소스/assets/jjunine-logo-alpha.png`, 1158×1400. 같은 파일이 cremaine-talkshow-v10에도 있다.
- 웹 복사본: `public/assets/jjunine/official-logo-alpha.png`. 변환 없이 복사. SHA256 `80fb30ff0c0508cb9c681f084a3c99ea8555a5c707692fb8369c1f625ae95b1d`.
- 원본/투명본을 나란히 렌더해 전체 도형 보존 확인: `outputs/jjun-signature-review/source-check.png`.

P1로고64×78px, P2진행량42×51px, P3표제54×66px. 반복 워터마크·이미지 생성·색변환·심벌 크롭은 하지 않는다.

## 팔레트와 자체호스팅 서체

| 역할 | 값 |
| --- | --- |
| 아이보리 표면 | `#fcfaf5` |
| 네이비 잉크/강조 | `#102c3b` |
| 보조 정보 | `#596771` |
| 얇은 구분선 | `#d2d6d8` |
| P3첫 행의 옅은 면 | `#eff0ed` |

측정 대비: 네이비/아이보리13.93:1, 보조색/아이보리5.59:1, 네이비/옅은 면12.70:1. 사용자 투명도 설정과 실제 카메라 합성은 별도 검수 대상이다. 모서리는 직각이며 그림자는 카메라 위 구분에 필요한 낮은 농도만 사용한다.

큰 한국어 제목·업체명·진행자명·LOT·금액은 **Jjun Catalogue Serif400**. 역할·특성·비고·금액 단위는 로컬 Pretendard 계열이다. 숫자는 lining/tabular로 정렬한다.

Google Fonts 공식 [Noto Serif KR](https://github.com/google/fonts/tree/main/ofl/notoserifkr)의 OFL원본을 사용했다. 로컬 시스템의 non-release파일은 사용하지 않았다.

- 원본: `https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifkr/NotoSerifKR%5Bwght%5D.ttf`
- 원본 SHA256: `11f8d5de6f1b79195efba3828aaa2ec95c1178f5ae976fb23c8d53250a9938f3`
- fontTools로400고정, 전체 완성형한글·자모·Latin·문장부호·통화기호를 남긴 WOFF2. 변경본 이름은 Jjun Catalogue Serif로 구분했으며 윤곽은 바꾸지 않았다.
- 파일: `public/assets/jjunine/fonts/JjunCatalogueSerif-Regular.woff2`, 1,169,568bytes, 14,091glyphs.
- 같은 폴더 `OFL-NotoSerifKR.txt`에 [공식 OFL원문](https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifkr/OFL.txt) 포함.
- 상세 해시/범위: `outputs/jjun-signature-review/font-audit.json`.

쭌이네 테마 사용 시 자체 서버에서만 로드한다. 일반 운영 UI나 다른 테마의 서체를 바꾸지 않는다. 명조는400만 사용하며 가짜 굵기를 합성하지 않는다.

## P1

작은 정품 로고, 40px명조 방송명, 18px보조일자. 진행자 명판은42px명조 이름과23px고딕 역할이다. 순번은52px의 좁은 영역에서29px명조로 이름보다 작게 읽힌다. 진행률은 직선과 수치. 카메라 중앙에 장식·로고를 놓지 않는다. 기존 host/ticker/progress slot과 저장 좌표를 유지한다.

## P2

우측 첫 줄은 네이비 LOT번호와 아이보리 업체명. 번호54px명조, 업체36px명조, 특성26px고딕. 작은 보조영문은 공용 renderer정책에 따라 숨긴다.

비고는26px고딕/줄높이1.5. 컨테이너는 투명하고 각 글줄의 span에만 면을 둔다. 두 글자면 그 길이만큼 우측에 붙고 여러 줄도 오른쪽 정렬한다. 임의 최소폭·전체 너비 배경은 금지한다.

입찰목록은 최고 입찰만 네이비/아이보리 반전이다. 입찰자명32px고딕과49px명조 금액을 구분한다. 명조의 실제 ascender/descender에 맞춰 금액 줄높이는1.5이며 fitting과 연동한다. 부·모·동배 정보는 사진 아래 캡션. 낙찰금은 큰 명조, 단위·설명은 작은 고딕, 결과 상단선은2px.

## P3

작은 정품 로고 옆에44px명조 제목, 19px회차, 23px페이지. 2px상단선과 표제 구분선만 사용하며 전체를 여러 카드로 쪼개지 않는다. 순위30px, 업체34px, 금액44px명조와 작은 고딕 단위. 첫 행은 옅은 회색으로 절제하고 같은 기준선·금액 정렬을 우선한다. 진행순서는1부/2부 두 열, 현재 행은 네이비와 명시적인 진행 중으로 표시한다.

## 검수와 유지 동작

모든 실시간 이름·금액·번호는 HTML텍스트다. CSS는 slot좌표·width/height·rightEdge·opacity·visible·저장값을 강제하지 않는다. 공용 scale/fitting/감소모션을 사용한다. 실제 PRISM 합성이나 실서비스 테마 선택은 바꾸지 않는다.

독립 로컬 Chrome1920×1080에서 P1긴 이름/역할, P2두 글자 비고/긴 문구/수동크기, P3긴 업체명5화면을 렌더했다. `node outputs/jjun-signature-review/verify.cjs` 통과. 같은 폴더 `render-evidence.json`, `P*.png` 참조.

fit텍스트 넘침0, 페이지오류0, API호출0, 쓰기0, 누락자산0. 두 글자 비고79.42px폭과 우측정렬 확인. 수동36%×26%/rightEdge97.5%는 실제691.19×280.80px/오른쪽1872px로 보존됐다. 이 수동크기에서 긴2줄 비고의 면은 슬롯 아래로 약11.8px 이어지지만 잘리지 않는다. 더 작은 수동높이에 대한 전체 내용축소는 공용 배치의 별도 고려사항이다.

기존 우드/황동 `jjun-saleroom-studio.jpg`는 새 정체성과 맞지 않아 재사용 비추천. P1배경은 무광 갤러리 벽·비대칭 자연광·한쪽의 작은 진열공간이 어울린다. 바닥·문자·추가 로고·금속 장식·전체 화면 프레임은 배제한다.
