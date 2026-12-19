# 씨랩 · 열성의 왕좌

2026-12-10. Theme ID: `material-clab-throne`. Channel: `clab-1210`.

## Direction and assets

The user's blue iron-throne / galaxy teaser establishes the visual direction. Generated bitmap artwork supplies the forged metal plate, seven-blade crest and floor-free stone studio wall. The existing teaser supplies the galaxy. Artwork is decoration; all live names, amounts and specimen information remain escaped DOM text. No auction logic or stored specimen data is changed.

- P1: transparent camera overlay, centered event heading, two expandable metal presenter plates and a quiet lower ticker.
- P2: transparent camera overlay. Bidders grow from the left; lot/vendor/traits/notes grow from the right. The center remains available for the camera. Parent photographs and the vendor mark follow information height.
- P3: one compact transparent-overlay panel split vertically into `최다 낙찰자` and `누적 낙찰액`, each showing three buyers. Both use cumulative sold records. Visible rank numbers and repeated descriptive subtitles are omitted. Count and amount share one measured value-column width; amounts use 만원 (2,150,000원 → 215만원), preserving fractional 만원 without rounding away won. Default width is 420px at 1920×1080. Quiz/academy/tournament/vendor-order retain their specialized scenes.
- P4: matching generated medieval wall, no floor. Existing P4 logo/layer controls remain in use.

## Type, color and motion

Self-hosted Gmarket Sans Medium/Bold. At 1920×1080: lot 48px; vendor/traits 30px; note 29px; first bidder 33px and amount 55px; remaining bidders 30px and amounts 37px; host 40px/role 23px; P3 buyer names 30px/values 34px/headings 29px. The 1280×720 canvas scales proportionally. Explicit operator font controls remain effective.

Tokens: surface `#0c1925`, primary `#f0f5fa`, secondary `#b9ccdb`, amount/accent `#e6bc82`, fine borders `#667f91`. Main text stays on dark surfaces, including over a bright camera feed. Existing cue runtime supplies entrance effects; reduced motion disables animation. Unchanged specimen/parent regions retain their DOM when bids update.

## Content-flow contract

- No fit-to-box font reduction, marquee or `data-native-fit` hooks. P2 bidder names and P3 buyer names use one-line ellipsis with the full name retained in DOM/title; other content keeps its existing flow.
- Metal plate uses nine-slice borders: fixed decorative ends, extensible middle.
- Bidder panel uses content width with a 30%-of-canvas cap. Start price and bid increment share one horizontal header, separated by a thin rule. P2 bid/current/start/sold values use 만원, retaining fractional amounts (355,000원 → 35.5만원). The existing zero-increment `입찰단위 만원` placeholder stays intact. The P2 name column is capped at 5em (five Korean characters). Longer names use a single-line ellipsis and retain the full text in the title. The price stays right-aligned on one line, moving below the name when necessary. A short name cannot shrink other names or the amount.
- P3 uses the existing `p3-buyer-amount` slot for the entire combined panel, retaining its saved anchor, width, font, visibility and opacity. The old `p3-buyer-count` setting remains stored for compatibility but no longer creates a separate visible slot. Drag, X/Y, keyboard, save/reload and reset operate on the whole box. Unsaved geometry can shift up to fit the canvas; manually saved positions remain exact. Width is fixed to the operator's setting and height follows content. Both metrics share a value column measured again after font loading. Long names truncate without shrinking; extreme user geometry can still exceed the canvas.
- P3 sums sold/completed items using the existing summary's latest-record deduplication, channel filter and opaque public buyer identity. Cancelled/reopened items are excluded. Count ties use cumulative amount, then name/key; amount ties retain the existing summary order. Display only public names and values, never identity keys. Fewer than three buyers leaves fewer rows; an empty list explicitly waits for the first sale.
- Information remains anchored to its right edge. Vendor then specimen share a baseline in one horizontal identity plate; the plate expands toward the left without shrinking either font. The left 36% remains reserved for bidders. Only extreme combined names beyond the available canvas wrap within their respective fields. Trait and note surfaces keep their own operator-sized line length, so an expanded identity does not stretch the whole description. Height follows content. Notes preserve authored line breaks.
- Unplaced logo and parent-photo positions follow measured information height. Available vertical space constrains only an automatic parent image, retaining text size. Manually placed parent photographs honor the editor's X/Y/width/height, without the old 25%-width or 190px-height caps; the image fits the available area with its aspect ratio intact and the caption keeps its own height. Explicit placement may intentionally overlap other elements. Reset restores automatic flow. Editor initialization measures the automatic parent box before freezing it for manipulation; drag handles and numeric fields start from the same visible dimensions.
- Saved placement/font/opacity controls apply within this theme. Old global fixed boxes do not contaminate these defaults. Other themes are unchanged.
- Finite broadcast canvas: arbitrarily long text or extreme manually enlarged fonts can exceed available space. Tested fixtures cover real-sized long Korean/unbroken Latin names, nine-digit amounts, long notes, narrow saved boxes and 110% explicit font settings; they do not prove every possible input or the user's exact PRISM build.

## Verification and maintenance

`node tools/preview-throne.cjs` runs a read-only synthetic preview on port 8767. It does not connect to or write production auctions. `node tools/verify-throne.cjs` checks 32 P1/P2/P3 scenes at 1920×1080 and 1280×720, with screenshots and a compact contact sheet under ignored/uncommitted `outputs/throne-review/`. Checks include full names, unchanged font size under content stress, explicit font controls, glyph bounds, loaded images, parent/logo/info/ticker intersections, empty/hidden/price/sold/quiz states, independent saved buyer positions, both P3 top-three panels and runtime errors.

`node tools/preview-throne-editor.cjs` opens an isolated SQLite editor on port 8768 with synthetic winners and local-only test authentication. `node tools/verify-throne-editor.cjs` checks actual pointer input, combined-panel X/Y, keyboard movement, save/reload, reset and runtime errors. It reproduces the former pointer-events inheritance bug; editable throne slots explicitly enable pointer input only inside the editor. Broadcast output remains noninteractive. Existing API tests retain compatibility coverage for both legacy slot keys.

`node tools/verify-throne-parents.cjs` reproduces the parent sizing regression (32% requested but capped at 25% before the fix), then checks numeric dimensions, resize-handle input in the scaled iframe, unchanged position, aspect-preserving fit, save/reload, and reset. All data and settings remain in the isolated local repository. The ordinary render fixture omits saved geometry; explicitly saved cases are tested separately.

`test/broadcast-throne.test.js` covers escaping, amount units, independent layout state, visibility, parent rotation, host roles, summary values, theme-specific buyer controls and unchanged DOM across bid updates. `test/broadcast-summary.test.js` covers independent amount/count leaders, namesakes, ties, duplicate/reordered/reloaded data and cancellations. Existing material presets retain their own tests. Review P1/P2 on the generated wall and the transparent P3 overlay in a real browser before release.

Artwork provenance is recorded in `public/assets/clab-throne/manifest.json`. Keep unique generated originals and the promo source. Rebuild compressed WebP with `tools/prepare-throne-assets.cjs`; environment variables may override the local original-image directories. Keep a single latest preview rather than numbered copies.

### Buyer-overlay release check, 2026-12-10

Release-risk verification: 46 focused tests, 16 control/save regression tests, `npm run check`, and all 2,526 repository tests pass. Synthetic rendering: 30 scenes with no glyph overflow or runtime failures. Real browser review confirms normal and long-name P3 layouts, independent amount/count ordering and transparent canvas. Strict UTF-8 and diff checks pass. Duplicate/reordered/reloaded records, same-name identities, cancelled items and channel isolation are covered; no production auction records were used for tests. Desktop suite: 136/137 pass, with the existing unrelated `niimprint` / `BleTransport` import failure. No desktop code or server auction/persistence contracts changed. Actual PRISM engine remains an external verification limit.

### Independent-position follow-up

The two geometry keys are now explicitly allowed by the existing broadcast-state sanitizer. No bidding, settlement or identity behavior changed. Verification: 32 focused tests, `npm run check`, all 2,528 repository tests, and the isolated real-browser editor regression pass. Pointer dragging, numeric coordinates, keyboard movement, independent peers and save/reload were also checked manually in the browser. Desktop remains 136/137 due to the same existing printer dependency error. Production verification is read-only; test coordinates are confined to the isolated local preview.

### P2 identity and parent-size follow-up

Release-risk checks: 28 focused tests, `npm run check`, all 2,530 repository tests, and 32 rendered scenes at 1920×1080 and 1280×720 pass. The isolated parent-control regression confirms numeric sizes above both former caps, actual resize-handle input, fixed X/Y, save/reload and reset; the adjacent P3 editor regression also passes. Real browser review confirms the vendor/lot baseline and saved 32% × 42% parent area. Names retain their font sizes under content stress. UTF-8 and diff checks pass. Desktop remains 136/137 because of the pre-existing `niimprint` dependency failure; no desktop or auction/persistence code changed. PRISM itself was not directly exercised. Production verification checks deployed assets and the editor read-only; all resize tests use local synthetic records.

### P2 vendor plate width

The vendor/lot plate now sizes to its own text, independently of wider traits or notes, while preserving its right edge and type sizes. `tools/verify-throne-identity.cjs` checks short → long → short vendor names and longer notes at 1920×1080 and 1280×720. The local rendered preview and all nine throne unit tests pass. The precheck/check/postcheck syntax commands, all 2,530 server tests, 150 desktop tests, UTF-8 and diff checks pass. Tests use synthetic local records; no auction state or parent-photo data was changed.

### Uploaded sibling photos on P2

Public sibling photos now use the hydrated parent media, matching sire/dam, and include their display name. Previously the public payload copied the unhydrated legacy field, which could retain a private storage reference and disappear from P2. Three regressions cover hydration through public projection and P2 rendering, removal/invalid private references, and independent photo/name updates. All 36 focused tests and 2,533 server tests pass; the desktop suite remains at 150 passing tests from this release check. A local browser confirms the flat public sibling fields render the image and name. No auction records are written by this change.

### Selected mating attachment

An operator can select an existing specimen attachment with `attributes.broadcast_mating_photo_id`; its matching `attributes.media` row retains the upload ID. Public P2 data exposes only that selected, hydrated URL as `photo_mating`, and the reference-photo carousel labels it `메이팅`. It does not replace the primary specimen photo or add a parent/sibling relationship. Missing, removed and unresolved references remain absent. Three new regression tests cover the complete hydration/projection/render path and coexistence with all three parent roles. The focused 23 tests, all 2,536 server tests, 150 desktop tests, syntax and UTF-8 checks pass. The local browser confirms the explicit mating caption and image; auction records are never used as test fixtures.

### Compact P2 prices and combined P3 buyer panel

The operator reviewed both local previews and authorized web deployment. P2 pricing terms stay on one line, with bid/current/sold amounts expressed in 만원. P3 combines the two cumulative rankings without visible rank numerals and aligns both value columns. Release checks pass: 36 synthetic rendered scenes at 1080p/720p, fractional and zero-increment cases, combined-panel drag/numeric/keyboard/save/reload/reset, all 2,536 server tests, 150 desktop tests, syntax and strict UTF-8 checks. No production records or auction-state settings are modified by this release. Existing browser sources need a reload to receive the new asset versions; PRISM itself was not exercised locally.
