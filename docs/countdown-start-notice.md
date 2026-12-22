# P2 countdown display

## 전국 크레大자랑

For `material-grand-palace`, 마감 연출 controls the centre announcement, the top status and the red edge together. It defaults to on. The P2 editor can preview 마감 카운트 locally. Changing the switch stores only `page2ClosingOn`. Use the control page switch or press Alt+9 while the P2 layout editor is focused. The switch never starts, pauses or cancels an auction timer.

P2 shows 마감 카운트 시작 for up to 1.55 seconds, then 마감 카운트 중 at the top. A soft double beat repeats every 1.9 seconds. Only the rim opacity changes. Reduced motion gives a steady rim. Switching off removes the message and rim immediately. Switching on again during the same close resumes the top status. No automatic speedup or sound.

An accepted bid or extension does not replay the announcement or restart the animation. Explicit cancellation, a sale, pass, standby, item change or hold clears the closing effect. The next start on a reopened lot can announce again. A quiz suppresses the effect. P1 and P3 do not display it. Other themes retain the short centre notice only.

## Signals and lifetime

- Administrator authentication is required for `PUT /api/platform/channels/:id/countdown-display`. The normal packet has `notice: "start"`, `sessionId`, increasing `sequence`, `itemId` and `running`. Validate the active item under the channel lock.
- Only the gala accepts older packets without the marker. Match a cached live lot from a committed transition or verified snapshot. Ignore unknown lots. Recurring packets take no additional auction lock and do not re-read item records. Repeated starts produce no additional revision.
- Some legacy publishers send `running:false` when locking, before a result. Keep the gala status until the lot ends unless the publisher explicitly supplies `phase` of `cancel`, `cancelled`, `canceled` or `idle`. If an older client cancels without a reason while the lot stays live, turn off 마감 연출 manually.
- The public P2 snapshot exposes only an event ID, item ID and remaining milliseconds for the three-second start window. `countdownClosingItemId` is independent of this window. No user identity, bids, countdown time or auction result are stored by this feature.
- The active effect is memory-only. On server restart the next live signal can restore it. The pulse includes the process epoch so equal revision numbers cannot leave an old edge on screen. The browser remembers the event within the tab, uses one monotonic deadline and skips an almost expired intro.

## Verification

Use the synthetic cases in `test/countdown-start-notice.test.js`, `test/platform-api.test.js` and `test/broadcast-ordering.test.js`. Exercise mouse, keyboard, repeated bids, cancellation and sale in a local browser. Compare the 1920 × 1080 source at 1280 × 720 and phone width. Production checks are read-only.
