# P2 countdown start notice

The desktop publishes a best-effort start signal only when an operator begins or resumes a countdown. P2 shows `마감 카운트 시작` at the center for at most three seconds. Cancelling, leaving the live item, or reaching the lock boundary hides it. P1, P3 and layout editing do not show the notice.

`PUT /api/platform/channels/:id/countdown-display` accepts the new `notice: "start"` marker together with the existing `sessionId`, increasing `sequence`, `itemId` and `running` fields. Administrator authentication is required. Older recurring heartbeat clients still receive `{disabled:true}` and cannot trigger notices.

The server validates the current live item under the channel lock and keeps only an ephemeral notice. It changes no auction, bid, countdown timing or stored item record. Duplicate and out-of-order requests cannot replay the notice. P2's public `state.countdownStart` contains only a random event ID, item ID and remaining milliseconds; publisher identity is not exposed. Notices expire after three seconds and disappear on a server restart.

The browser retains the event ID for the current tab so polling, ordinary rerenders and a reload do not replay it. Browser expiry uses a monotonic clock. A new countdown or extension has a new event ID and can display once again. Desktop network publishing runs in a bounded background queue and never delays bid acceptance; failures are not retried.

Focused tests: `test/countdown-start-notice.test.js`, the countdown cases in `test/platform-api.test.js`, and desktop `test_countdown_display.py`. Local visual checks cover 1920×1080 and 1280×720. Production verification is read-only; no test countdown is started on a live auction.
