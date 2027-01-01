# Promo manuscript formatting

## 2027년 1월 7일 씨랩

- 업체 출품의 ‘홍보 자료’와 운영자 ‘일정·홍보 → 씨랩 홍보 원고’는 `/clab-promo-20270107.html`과 같은 세 원고(방송 소개, 참여 업체, 짧은 공지)를 쓴다. 두 메뉴에서 1월 7일 자료는 `clab-20270107` 채널과 실제 방송일이 모두 일치할 때만 제공한다.
- 픽셀 뽑기와 별빛 슬라이딩은 각각 왼쪽 방송 안내와 오른쪽 참여 업체를 이은 2:1 합본이다. 원고와 포스터는 따로 선택하며 복사·저장·확대는 화면에서 선택한 합본 한 장만 사용한다.
- 제목은 별도로 복사한다. 본문 끝에는 크레용 밴드 검색 안내와 초대 링크를 한 번만 넣는다. 홍보 자료 링크 복사는 원고와 포스터만 담긴 공개 페이지 주소를 사용한다. 업체 접속 코드와 토큰, 인스타그램 계정, 영업허가 정보는 공유하지 않는다.
- 전체 받기 ZIP에는 제목을 첫 줄에 쓴 원고 3개와 디자인별 가로 합본 1장, 정사각형 2장씩을 담는다. 원고나 초대 링크를 수정할 때는 `node tools/build-clab-promo-20270107.cjs <게시용·연결본 폴더의 상위 경로>`로 ZIP도 함께 갱신한다.

## 2027년 1월 5일 RTB

- RTB 홍보 원고와 업체 출품의 홍보 자료는 방송 소개, 시청 이벤트, 짧은 공지를 공통으로 쓴다. 12월 첫 방송 원고는 별도로 보관한다.
- 키보드 방송일과 네이버페이 이벤트를 왼쪽부터 배치한 가로 합본 한 장을 사용한다. 본문과 포스터 복사는 제목을 제외한 선택 원고와 합본만 담고 맨 아래에 밴드 링크를 한 번 둔다. 업체 태그와 허가 정보는 별도 복사한다.
- 업체 자료와 방송 달력은 RTB의 실제 방송일로 합본과 확정 시각을 선택한다. 채널 ID의 최초 날짜로 판정하지 않는다. 다른 회차에는 이 날짜의 원고나 경품을 사용하지 않는다.

## 12월 23일 지역별 포스터

- 공개 홍보 원고, 업체, 관리자 화면에서 대자랑의 ‘지역별 포스터 받기’를 연다. 원고 복사와 사진·로고 모음은 그대로 둔다. 포스터 전용 ZIP에는 업로드 순서가 붙은 이미지 파일만 담는다.
- 표지, 서울·인천, 경기, 전라·충청, 대구·경북, 부산·울산·경남, 특별 패널·후원사 순이다. 각 장은 1080×1350이며 표지의 궁궐, 금색·남색, 본고딕을 이어 쓴다. 지역 장은 실제 로고만 놓고 이름을 덧쓰지 않는다. 업체명은 대체 텍스트에 남긴다. 로고가 비어 있으면 빠진 수를 안내한다.
- 표지를 제외한 장에는 조명과 초점을 낮춘 같은 궁궐 야경을 깐다. 원형 로고에 얇은 금빛 테두리와 아래로 떨어지는 그림자를 더한다. 글자가 모서리까지 닿는 로고는 그림의 대각선 길이에 따라 여백을 둔다. 해치랩스튜디오는 원본 글자를 보존하도록 둥근 모서리의 사진으로 배치한다.
- 배포용 이미지는 가는 색 선이 유지되는 4:4:4 JPEG다. 명단이 바뀌어 다시 그린 지역 이미지에도 동일한 조판과 파일 형식을 쓴다. 원고 본문에서 복사하는 업체 모음은 기존 PNG를 유지한다.
- 홍보 대상 업체만 포함한다. 명단·지역·로고 변경 시 최신 명단을 다시 읽는다. 한 지역에 10개를 초과하면 여러 장으로 균등하게 나눈다. 특정 지역만 복사하는 본문 설정이 포스터 전체 목록에 영향을 주지 않는다.
- 화면 너비에 따라 2~4열로 미리 본다. 이미지를 누르면 한 장씩 저장할 수 있다. 모두 불러와 해상도를 확인한 뒤 ZIP을 제공한다. 다시 열기, 실패 후 재시도, 오래된 응답 무시와 키보드 초점 복귀를 확인한다.

- 전크자 패널 전용 업체인 AMJI는 전체·지역별 출품업체 목록과 로고 이미지에서 제외한다. 홍보 명단을 만들 때 전크자 업체 ID로 구분한다. 일반 업체는 로고나 지역이 비어 있어도 유지하며 패널의 로그인, 출품 권한, 회차 배정은 변경하지 않는다.
- 12월 23일 전국 크레大자랑은 본고딕(Noto Sans KR)으로 조판한 4:5 포스터와 같은 비율의 640px WebP 썸네일을 사용한다. 목록에서 우선순위 0인 공개 포스터는 넓은 화면에서는 이미지 옆에 소개와 복사 버튼을 놓고, 너비 620px 이하에서는 세로로 배치한다. 기본 선택은 전체 참여업체이며 업체 수와 명단은 고정하지 않는다.
- 대자랑 원고는 포스터, 짧은 파사모 본문, 특별 패널, 퀴즈, 일시, 밴드 링크, 후원 배너, 참여업체 이미지 순서로 보여 준다. 본문에 ‘특별 패널 해치랩스튜디오’를 한 줄로 쓰고 바로 아래에 첨부 원본 로고를 가로 112px로 배치한다. 로고는 참여업체 이미지 선택과 무관하게 본문과 함께 복사한다. 크레패밀리는 브리딩박스 퀴즈와 후원 배너에서 소개하고 인스타그램 링크는 넣지 않는다. 패널과 후원사는 출품업체 수에 합산하지 않는다.
- 공개 목록은 사용 안내와 업체 페이지 링크를 한 줄에 모으고, 제목과 설명의 반복을 줄여 모바일 첫 화면에 포스터와 일정을 함께 보여 준다. 관리자와 업체의 일정 안내는 유지한다.

- 2026-12-06: 지역별 원고를 열면 제목·원고 이름에 명확히 표시된 해당 지역 업체 로고를 기본으로 포함한다. 공통 원고나 여러 지역을 소개하는 원고는 전체 업체가 기본이다. 포스터 한 장을 사용하는 구성도 업체 로고를 자동으로 끄지 않는다. 사용자가 선택한 `넣지 않음`·전체·지역별 옵션은 현재 미리보기에서 유지하며 다른 원고를 열면 그 원고에 맞는 기본값으로 시작한다. 이미지 준비 실패 시 로고 없는 상태로 완료·복사했다고 처리하지 않는다.
- 2026-12-06: 12월 7일·9일 포스터 목록에는 원본과 같은 비율의 작은 WebP 썸네일을 제공한다. 본문·복사·다운로드는 기존 원본 이미지를 유지한다.

- 2026-11-23 follow-up: Sponsor v3 pairs the existing SILKTREE logo with the supplied `도도시.ai` first-artboard color logo (PDF-compatible vector rendered at 3×, not AI-generated). Current Busan manuscript explicitly includes this banner before the BAND CTA and a short carrier-change notice: new shipments use Dodosi; already accepted Parge shipments retain their original handling. No automatic banner insertion into other single-poster manuscripts.

- 2026-11-23: Remove PARGE from the shared sponsor banner; center the original SILKTREE logo in the existing card style. Preview, formatted copy and downloads resolve legacy ticket URLs to the new v2 asset. Preserve original assets for already-published posts. The current Busan single-poster manuscript remains unchanged and does not gain a sponsor banner.

- 2026-11-11 경기십선 원고는 포스터 한 장과 본문만 포함한다. 같은 포스터를 카드 썸네일·미리보기·복사·다운로드에 사용하며, 이전 시즌 메인 포스터·전체 업체 보드·협찬 배너를 자동으로 덧붙이지 않는다. 이 원고의 업체 이미지 선택은 숨긴다. 기존 보관 원고의 구성은 유지한다.

- Partner boards follow explicit registered brand IDs. 셀렙 uses its own registration; the old 도레미·셀렙 split is only a fallback while that registration does not exist. Inactive/deleted individual registrations never reappear through the old split. The existing combined source still supplies 도레미's approved crop.
- Registered CREOK asset URLs resolve through the configured logo store, including the migrated media proxy. External image hosts are not generally allowed. 숲속도마뱀 더숲부산 uses a preserved copy of its registered original logo and the confirmed 부산·울산·경남 promotion region only when its main registration has no region; an explicit registered region wins. Neither rule edits vendor accounts, reservations or settlement records.
- Keep the existing white logo board, native image proportions, 4-column full board / 3-column regional board and 500px responsive manuscript width. Updated catalogs produce new immutable image URLs; previously copied posts retain their old images.

- The October 26/28 Gyeongsang manuscript uses its approved episode poster as the first image and catalog thumbnail. Render it once, at the existing 500px responsive width with its original aspect ratio. Other manuscripts keep their existing shared hero. Preview and formatted clipboard output use the same block order.

- The management interface currently uses its existing light theme.
- Manuscript text is intended to be pasted into external editors. Its HTML must not set foreground colors, background colors, text fill colors, or a color scheme. The destination decides its light/dark text and link colors.
- Keep size, weight, centered alignment, line spacing, images and links. Use size and weight for emphasis.
- Stored legacy `color: ink/green` metadata remains compatible with old records but is not emitted in manuscript HTML.
- Both ClipboardItem and the legacy copy-event path must provide the same color-neutral markup. Do not copy computed styles from the preview selection.
- Standalone export documents may declare `color-scheme: light dark` on their outer document so browser system colors adapt. The article content itself stays color-neutral.
- Verify actual copy/paste into both light and dark backgrounds; existing posts must be re-pasted or have their formatting cleared in the destination editor.
