# Promo manuscript formatting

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
