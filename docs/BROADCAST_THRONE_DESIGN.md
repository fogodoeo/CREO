# 씨랩 · 열성의 왕좌

2026-12-10. Theme ID: `material-clab-throne`. Channel: `clab-1210`.

## Direction and assets

The user's blue iron-throne / galaxy teaser establishes the visual direction. Generated bitmap artwork supplies the forged metal plate, seven-blade crest and floor-free stone studio wall. The existing teaser supplies the galaxy. Artwork is decoration; all live names, amounts and specimen information remain escaped DOM text. No auction logic or stored specimen data is changed.

- P1: transparent camera overlay, centered event heading, two expandable metal presenter plates and a quiet lower ticker.
- P2: transparent camera overlay. Bidders grow from the left; lot/vendor/traits/notes grow from the right. The center remains available for the camera. Parent photographs and the vendor mark follow information height.
- P3: two compact transparent-overlay panels, simultaneously showing the top three buyers by cumulative winning amount and specimen count. Default width is 420px at 1920×1080, matching the P2 bidder scale. No full-screen galaxy, vendor ranking or alternating pages in the standard summary. Quiz/academy/tournament/vendor-order retain their specialized scenes.
- P4: matching generated medieval wall, no floor. Existing P4 logo/layer controls remain in use.

## Type, color and motion

Self-hosted Gmarket Sans Medium/Bold. At 1920×1080: lot 48px; vendor/traits 30px; note 29px; first bidder 33px and amount 55px; remaining bidders 30px and amounts 37px; host 40px/role 23px; P3 buyer names 30px/values 34px/headings 29px. The 1280×720 canvas scales proportionally. Explicit operator font controls remain effective.

Tokens: surface `#0c1925`, primary `#f0f5fa`, secondary `#b9ccdb`, amount/accent `#e6bc82`, fine borders `#667f91`. Main text stays on dark surfaces, including over a bright camera feed. Existing cue runtime supplies entrance effects; reduced motion disables animation. Unchanged specimen/parent regions retain their DOM when bids update.

## Content-flow contract

- No fit-to-box font reduction, ellipsis, marquee or `data-native-fit` hooks.
- Metal plate uses nine-slice borders: fixed decorative ends, extensible middle.
- Bidder panel uses content width with a 30%-of-canvas cap. Long names wrap independently; currency stays on one line. A short name cannot shrink other names or the amount.
- P3 uses the same content-width cap and preserves font size. Names wrap and values can move to a new line. A tall board moves upward to keep its bottom inside the canvas. The existing `p3-board` placement/opacity/font controls apply to the combined panels.
- P3 sums sold/completed items using the existing summary's latest-record deduplication, channel filter and opaque public buyer identity. Cancelled/reopened items are excluded. Count ties use cumulative amount, then name/key; amount ties retain the existing summary order. Display only public names and values, never identity keys. Fewer than three buyers leaves fewer rows; an empty list explicitly waits for the first sale.
- Information remains anchored to its right edge. It has independent identity, trait and optional note surfaces. Height follows content. Notes preserve authored line breaks and wrap at word boundaries where possible.
- Logo and parent-photo positions follow measured information height. Available vertical space constrains only the parent image, retaining the text size. Parent captions and the lower ticker must not overlap.
- Saved placement/font/opacity controls apply within this theme. Old global fixed boxes do not contaminate these defaults. Other themes are unchanged.
- Finite broadcast canvas: arbitrarily long text or extreme manually enlarged fonts can exceed available space. Tested fixtures cover real-sized long Korean/unbroken Latin names, nine-digit amounts, long notes, narrow saved boxes and 110% explicit font settings; they do not prove every possible input or the user's exact PRISM build.

## Verification and maintenance

`node tools/preview-throne.cjs` runs a read-only synthetic preview on port 8767. It does not connect to or write production auctions. `node tools/verify-throne.cjs` checks 30 P1/P2/P3 scenes at 1920×1080 and 1280×720, with screenshots and a compact contact sheet under ignored/uncommitted `outputs/throne-review/`. Checks include full names, unchanged font size under content stress, explicit font controls, glyph bounds, loaded images, parent/logo/info/ticker intersections, empty/hidden/price/sold/quiz states, both P3 top-three panels and runtime errors.

`test/broadcast-throne.test.js` covers escaping, amount units, independent layout state, visibility, parent rotation, host roles, summary values, theme-specific buyer controls and unchanged DOM across bid updates. `test/broadcast-summary.test.js` covers independent amount/count leaders, namesakes, ties, duplicate/reordered/reloaded data and cancellations. Existing material presets retain their own tests. Review P1/P2 on the generated wall and the transparent P3 overlay in a real browser before release.

Artwork provenance is recorded in `public/assets/clab-throne/manifest.json`. Keep unique generated originals and the promo source. Rebuild compressed WebP with `tools/prepare-throne-assets.cjs`; environment variables may override the local original-image directories. Keep a single latest preview rather than numbered copies.

### Buyer-overlay release check, 2026-12-10

Release-risk verification: 46 focused tests, 16 control/save regression tests, `npm run check`, and all 2,526 repository tests pass. Synthetic rendering: 30 scenes with no glyph overflow or runtime failures. Real browser review confirms normal and long-name P3 layouts, independent amount/count ordering and transparent canvas. Strict UTF-8 and diff checks pass. Duplicate/reordered/reloaded records, same-name identities, cancelled items and channel isolation are covered; no production auction records were used for tests. Desktop suite: 136/137 pass, with the existing unrelated `niimprint` / `BleTransport` import failure. No desktop code or server auction/persistence contracts changed. Actual PRISM engine remains an external verification limit.
