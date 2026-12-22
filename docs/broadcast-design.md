# Broadcast caption layout

## 전국 크레大자랑 · 궁연 — 2026-12-23

- `material-grand-palace` uses Gothic lettering, enamel and gold edge details, and a rotating seal. Keep the centre of P2 clear for the camera. Preserve the caption baseline on scene changes and honour reduced motion.
- For a random draw, count all entries still in play including the current lot. A sale or pass removes one, reopening restores it. Never derive remaining lots from the selected number.
- P2 ranks vendors by confirmed sales plus the active lot's leading bid. Replace that bid on each update and remove the projection at close. P3 retains separate confirmed vendor and buyer boards.
- Keep the camera centre and the chat column clear. P2 alternates the programme name and remaining fraction with the opening price and increment in a single horizontal slot every four seconds. Each live bid uses 만원. Check the 1920 × 1080 source after reducing to 1280 × 720 and a phone-width preview.
- In the layout editor, use 혈통 사진 있음 or 혈통 사진 없음 to place the two sponsor positions independently. A visible reference uses the left placement, all other cases use the right. Keep its name and details right-aligned inside the picture. Vendor specimen photos stay in review and buyer records.
- Check an out-of-order first draw, repeat events, reopen, reload, long names and the end of the sale animation. Keep the remaining count and standings visible after the result clears.
- Measure the two rotating P2 faces and the bid against their untransformed layout. Keep one line, clip the bidder by whole characters, and apply the item scale once. PRISM resizes the composed 1080p frame to 720p. It does not reflow the text.
- P2 마감 연출 defaults to on. Toggle it on the control page or press Alt+9 in the P2 layout editor. Show 마감 카운트 시작 in the centre for up to 1.55 seconds, then dock 마감 카운트 중 at the top. The two soft rim beats repeat every 1.9 seconds. Keep the camera centre clear and the text steady. With reduced motion the rim stays static. See [countdown behaviour](countdown-start-notice.md).

## C-LAB silver plates and embedded-browser sizing — 2026-11-17

- Latest production reread shows `clab-1117` now selects `departure-blue`. Silver plates and the unzoomed host fitter therefore cover both C-LAB and night-airport presets. The airport general fitter defers host cards to the shared nameplate fitter; the remaining airport fit logic is unchanged. This preserves the user's current theme selection. Both presets passed 48 combined render cases; the final server suite passed 2,069/2,069.

- The current `clab-gallery` overlay uses silver-gray metal plates over the dark navy chroma background: surface range `#cbd4dc`–`#e4e9ed`, main ink `#17212c`, secondary ink `#394956`. Leader/detail surfaces are slightly darker silver. Native text remains live; camera canvas stays transparent. This supersedes the former dark gunmetal panel colors for this theme.
- `broadcast-clab-compat.css` loads after the theme sheets. P1 names and P2 information use self-hosted Gmarket Sans, with explicit viewport-scaled font sizes and padding. 1080p P2 sizes and configured fontScale are preserved. At 800×600 the former fixed 53.2px note size exceeded the canvas; it now scales with the source resolution.
- P1 host content no longer depends on CSS zoom applied to a flex child. Names and roles form two block rows, wrap without ellipses, and use measured glyph bounds to fit the allocated plate after rendering, font load and viewport changes. Saved placements and auction data are unchanged. Arbitrarily small boxes still cannot guarantee legibility.
- Regression renderer: `node tools/verify-clab-compat.cjs`. Synthetic records with the saved Nov17 layout, current Chrome and Chrome 115, 1920×1080 / 1280×720 / 800×600, normal/long names and notes. Chrome 115 is a compatibility check, not proof of the user's exact PRISM/CEF build. Actual PRISM source settings on the broadcasting PC are not yet available.
- Verified 24 render cases, including 190% host text setting and long roles. All measured text remains within its panel/canvas. Minimum declared contrast: main text 10.84:1, secondary text 5.14:1; silver surface against navy `#0b1d31` 11.33:1. P1/P2 screenshots inspected over the actual supplied airport background. Desktop suite retains the pre-existing niimprint dependency error (136/137 passing); no desktop files changed.

## Night airport — current 2026-11-17

- User selected the aircraft-free nighttime terminal background and requested matching P1/P2/P3. Stable `departure-blue` ID now displays as `과천 · 야간공항`. `broadcast-airport.css` overrides earlier embroidery styling: smooth navy `#0b1d31`, cool off-white `#eef4f9`, muted blue-gray, thin warm guide-light borders. Gmarket Sans Medium/Bold remain self-hosted. No stitched raster borders or engraved text filter in the current appearance; old unique assets are retained.
- Font sizes and panel padding scale together against a 1920px canvas. Vendor names wrap; notes retain independent fitted surfaces; right caption maximum is 38% to clear the centre wall logo. Bidders have stable shared amount columns and common type size. P3 amounts align right. Existing saved placements remain authoritative; no production records are rewritten for preview.
- `broadcast-airport-layout.js` measures actual glyph bounds after rendering/fonts/viewport changes. It wraps first and decreases text scale only when content does not fit the allocated panel or safe canvas height. P2 note growth stays above the bottom ticker area. No ellipsis or hidden text is used to pretend content fits. This cannot make arbitrary overlapping custom placements or unlimited copy readable; the tested range below is the claim, not a universal guarantee.
- Actual Chrome checks: 90 P1/P2/P3 scenes at 1920/1280/676 widths, normal/190% type settings, normal/long/empty/sold/waiting data. Includes long Korean/Latin bidder names, long vendor/note and ten-digit amounts. Shared national/C-LAB caption checks remain in `verify-separated-captions.cjs`; airport checks moved to `verify-airport-layout.cjs`. Live field updates checked by compatibility-named `verify-embroidered-live.cjs`. Quiet scene changes have no inherited entrance movement that could destabilize fit measurements.
- Repeated the same 90 scenes with actual Nov17 saved placement/profile values and synthetic auction data (180 scene checks total). Legacy right edge >100% and ticker beyond the safe bottom are clamped only in rendering; saved coordinates stay unchanged. Leaving the airport theme removes temporary clamp styles. National/C-LAB: 192 caption cases passed. Server syntax/full 2,069-test suite passed; an initial timing-sensitive buyer-library test passed focused and full serial reruns. Desktop suite: 136/137 passed, same unrelated niimprint BleTransport dependency error as previous release; desktop code unchanged.

## Deep navy embroidery — implemented 2026-11-17, latest

- Typography update: all P1/P2/P3 live text in `departure-blue` uses self-hosted Gmarket Sans Medium/Bold WOFF2, replacing both serif prices/titles and Pretendard captions. Explicit font weights retain hierarchy; synthetic bold is disabled. Other channel themes keep their established fonts. User authorized deployment of this theme and shared C-LAB caption updates.
- Release verification: `npm run check` passed; full Node suite passed 2,053/2,053 with concurrency 4 (an initial parallel run had one transient server-smoke fetch failure; focused rerun also passed). Desktop suite ran 137 tests: 136 passed, one unrelated printer test failed because installed niimprint lacks BleTransport. No desktop code or API contract changed. Chrome P1/P2/P3 and loaded Gmarket Medium/Bold were inspected; live field and intaglio pixel verification passed.
- User approved moving the embroidered/debossed concept into actual broadcast UI. Current preset name: `과천 · 딥네이비 옥션`; compatibility ID remains `departure-blue`. This supersedes both gallery-ivory and airport-blue appearance below.
- `broadcast-embroidery.css` follows the shared caption styles. Generated `assets/gallery-auction/embroidered-frame.png` is used as a nine-slice border (88px slices, 22px display edges) so ornament corners retain their shape when panels resize. A separate small `navy-weave.webp` tile provides the face texture. All displayed auction fields remain live DOM text.
- `engraved-text.svg#intaglio` adds an inner upper shadow and inner lower highlight to glyphs, creating a shallow recessed appearance. Text uses brighter silver than the dark concept image for broadcast readability. There are no continuously animated textures or model/API calls during broadcasting.
- Background is a separate 1920×1080 navy wall with embroidered CREYON emblem/wordmark; no floor or furniture. The production stage stays transparent. This image is composited behind the camera in PRISM and is not hardcoded into the channel renderer.
- Verified actual Chrome P1/P2/P3, 676px downsample, 288 note-layout cases, and `tools/verify-embroidered-live.cjs` for changed native text/traits/bids, disappearance of old notes, loaded frame, transparent stage and actual pixel difference with the intaglio filter toggled. Synthetic records only; no production edits or deployment in this task. Live-stream compression and the user's actual camera framing remain untested.

## Gallery auction revision — 2026-11-17, latest

- User rejected the airport/blue direction for the broadcast. The current preset is **과천 · 갤러리 옥션**. Internal ID `departure-blue` stays stable, but it now renders a fine-art auction design: ivory `#e7e0d3`, charcoal `#28241f`, bronze `#765b3b`, 2px corners, serif event heading and prices, quieter sans-serif supporting information. This supersedes the blue-hour styling below.
- Separate generated chroma background: warm stone gallery wall, walnut sides, artwork/sculpture confined to the edges and an open presenter area. Production browser remains transparent. The local preview serves the current gallery image using the existing asset route.
- The C-LAB metal style and Nov16 shared information hierarchy remain intact. No auction state or production channel was modified. Updated P1/P2/P3 were visually inspected; 288 caption cases passed after restyling.

## Goodbye blue hour + shared C-LAB captions — 2026-11-17

- `departure-blue` (굿바이 · 블루 아워) is a visual preset, independent of auction profiles. P1 host labels, P2 information/bids and P3 rankings share navy `#102d4d`, ivory `#f5eee2`, muted blue `#c5d8e8`, a fine blue-gray edge and an 8px radius. The event heading uses a restrained serif. Titles and event dates come from channel configuration, never hardcoded into the theme.
- Keep the live canvas transparent. The airport image is a separate PRISM background underneath the chroma-keyed camera and browser overlay. No background image or additional video load is embedded in the production renderer.
- `clab-gallery` and `departure-blue` reuse the Nov16 national P2 hierarchy: lot/vendor, traits, then a separately fitted note. C-LAB retains its gunmetal surfaces. Notes wrap at their configured size; short notes only paint their own text width and empty/hidden notes leave no box. Existing note deduplication and pricing text remain authoritative.
- Automatic caption width is limited to 46%; manual width and font scaling remain editable. Keep existing right edge (`x + width`) when migrating a saved C-LAB layout; persist that edge on the first resize. National defaults and bidder behavior are unchanged.
- Verification: `tools/verify-separated-captions.cjs` covers 288 synthetic render cases across national/C-LAB/departure, 1920/1280/676 widths, automatic/manual sizing, normal/reduced motion and short/long/unbroken/empty notes. `tools/capture-departure.cjs` renders full P1/P2/P3 and C-LAB P2 with synthetic data only. Neither tool changes production auction records.
- Local visual preview: `node tools/preview-departure.cjs`, then `/auction-live.html?channel=preview-departure&page=1` on port 4417 (pages 2/3 available; `preview-clab` for C-LAB). The preview alone adds the airport image for compositing review.

## National stage, page 1 — 2026-11-09

- Show one compact progress object at the top right (4% inset, 28% width), above the presenter area. Reuse paper/ink, mint edging and the existing ribbon for the progress fill.
- The main number is the current lot's ordinal / total; the bar and footer use completed / total. A final lot still in progress must not show a full bar. Preserve the server's definition of completed (including passed/cancelled), never treat the ordinal as a sold count.
- Show preparation/empty and fully completed states explicitly. Refresh through the existing channel-scoped broadcast/pulse feed, without new timers, requests, animated loops or auction writes.
- `p1-progress` is a regular layout-editor object: position, width, text size, visibility and opacity can be saved independently. Height follows content. Other broadcast themes and P2 remain unchanged.
- Verify with `node tools/verify-national-progress-layout.cjs` (empty, preparation, mid-auction, final live lot, completion, font sizes, 1920/1280/676 px and editor hiding) and `node --test test/broadcast-p1-progress.test.js` (counts, theme scope, layout persistence and public-feed refresh).

## National stage, page 2 — 2026-11-16

- Keep the established white/ink identity tile, mint border and teal–violet ribbon tokens.
- Use a fitted white identity header (lot number then vendor), a separate fitted traits ribbon, and optional right-aligned notes below. The outer card and detail containers are transparent: short notes never paint the width of the header or traits. Wrapped note lines each paint only their inline fragment with `box-decoration-break: clone`, leaving the camera visible to their left.
- Automatic width is capped at 46% of the canvas, anchored to the saved right edge, including when notes exist. Manual width remains adjustable. Preserve the established note/trait font scale; notes wrap without panning, shrinking, clipping or ellipses. Only overlong vendor names use the existing fit fallback. Hidden/empty notes leave no extra surface. Pricing terms and stored text are unchanged.
- Preserve saved positioning and font scaling, including lower captions that grow upward.
- Bidder ribbons share a name column and an amount column across both rows. Amount length must not move the column boundary independently for each bidder.
- Use equal row tracks and tabular numbers. Preserve long names by allowing wrapping; both rows retain equal heights. Do not change amount formatting, bid ordering, acceptance or auction state to achieve alignment.
- Automatic text sizing uses CSS subgrid for the shared amount column in the Chromium broadcast source. Manual-width mode follows the same column alignment.

## Verification

## Archived countdown status — 2026-10-18

The following lease design has been retired. Use the current [P2 countdown behaviour](countdown-start-notice.md).

- P2 shows only `낙찰 카운트 중` with a steady warm amber light above the bidder ribbons, aligned to their right edge. The ink surface and paper text follow the existing national palette. No flashing, countdown digits or closing deadline.
- The badge is separate from the bidder grid, so row heights and price alignment stay unchanged. It follows the saved bidder position and stays within the canvas at small sizes.
- The desktop countdown publishes an authenticated, channel/item-bound display lease every five seconds while running. Cancel, lock, sold and changing items hide it. A lost desktop connection expires within 15 seconds; browser-side expiry also works during a web connection outage. No auction result or bid acceptance logic is changed.
- The server update must be deployed before updating the laptop's `band_monitor_app.py`, `platform_manager.py` and new `countdown_display.py` from CDCUP. An old desktop sends no display signal.

Run `node tools/verify-national-note-surfaces.cjs` for 96 synthetic browser cases at 1920, 1280 and 676 px: automatic/manual width, normal/reduced motion, 100%/190% font scale, one-character/long/unbroken/empty notes. Check transparency, short-note width, right alignment, wrapping, full text and stable font size. It never uses production auction records. The older caption-layout tool also covers bidder alignment. Focused logic tests cover note visibility, empty/single bidders, ranking updates and other themes.

## C-LAB iron throne — 2026-12-10

material-clab-throne uses generated nine-slice forged plates, a seven-blade crest and the teaser galaxy. Names and information grow in width/height without automatic font reduction. See [BROADCAST_THRONE_DESIGN.md](BROADCAST_THRONE_DESIGN.md) for tokens, content-flow rules, source assets and verification. Other themes retain their existing behavior.

P3 standard summary now shows simultaneous buyer TOP 3 panels for cumulative winning amount and specimen count, on a transparent canvas at P2 bidder scale (420px default width at 1920×1080). It reuses authoritative sold-item deduplication and public buyer identities. Long names wrap without shrinking, values stay legible, and empty results explicitly wait for the first sale. Specialized P3 modes retain their own scenes.

The amount and count panels now have separate draggable layout slots. Their saved X/Y coordinates are authoritative and do not move when names or totals update. Use the existing P3 layout editor to move either panel, then save; keyboard arrows and numeric coordinates are also available.

## P2 adaptive content in mobile material themes

RTB Signal and the shared mobile material renderer use one sizing policy. Artwork belongs to the theme. Keep the text in HTML and use `--mob-scale` for specimen, bid and sale typography. It includes the 1920×1080 reference scale and the editor's chosen text size. Preserve the layout slot, placement metadata and public text fields when restyling. National and C-LAB legacy renderers and the separate Throne renderer keep their own geometry.

- The bid rail starts at the saved width and expands from its saved left edge. The widest actual name, amount or pricing term sets the intrinsic width, up to 30% of the picture or a wider operator preset. A 3% right margin bounds it. Longer names wrap above the price. Never ellipsize a bidder or infer the sale winner from bid order.
- The automatic specimen panel keeps its right anchor. It hugs its content up to 35% or the wider configured width. Each sentence has its own right-aligned note background. Periods within decimal numbers and dotted dates stay together. Manual rectangles honor the requested size while copy fits. Below 87.5% of the base text scale, a shallow rectangle expands vertically instead. Explicitly chosen smaller font scales remain available.
- The sold panel keeps the operator's horizontal midpoint and top edge, with a 2% horizontal safe margin. It grows up to 60% or the larger saved width. Use only the public `winnerAlias` from the broadcast response. Leave it out if absent.
- Run `node tools/verify-broadcast-adaptive.cjs` for synthetic Chrome checks at 1920×1080 and 1280×720. Optional arguments restrict the material slugs. Set `P2_SHOTS=1` to retain transparent PNGs under `outputs/adaptive-p2`. This check intercepts network requests locally and uses no auction records.
