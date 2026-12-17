# Studio launch recovery · 17 December 2026

[Open the protected phone build](https://studio-merveille-web-staging.rhelo-bible.workers.dev/overview?release=20261217-1) · [Phone walkthrough](../../../walkthrough.md)

## What happened

The earlier one-off launch had no network trace. In local tests of the previous build, interrupting the main script left the opening screen visible after 19 seconds on both WebKit and Chromium. The session request had never started, so its timeout could never help. Separately, a stalled session, network failure or 503 could show a misleading sign-in prompt. These are reproducible causes of a similar experience. We cannot tell which affected the original launch.

## Changes in c43432b

- A small startup check runs before React. On a failed script or 14-second startup stall it retries the initial workspace once per tab. Persistent failures expose Try again. The guard stops at mount and only operates on the unauthenticated loading placeholder. It cannot submit an invitation or repeat a write.
- The service worker limits the wait for document headers to 18 seconds. Connection recovery uses a generic, uncached page. API requests, Cloudflare Access and form submissions remain outside this handling. Studio still requires a connection.
- The session read retries a temporary failure once within a roughly 15-second combined budget. Expiry returns to the requested local path after authentication. Disabled and unregistered accounts receive their own messages. Recovery from the back-forward cache, reconnecting and returning after a minute away recheck the session. Losing access removes the mounted workspace. A temporary connection failure preserves an open draft. A changed build offers a manual reload after saving.
- Closed navigation and project tabs no longer eagerly load every destination. This limits background traffic and avoids cancelled section preloads seen during rapid WebKit navigation. Increment the public release label in `src/shared/studio-release.ts` when shipping a changed UI.

## Compiled checks

The repository was built with `npm run build:worker` and served in local workerd at `http://127.0.0.1:8818`. Browser fixtures used fictional data on loopback. The task journey bridge used a separate, local D1 database.

- TypeScript, 423 unit tests, 19 workerd groups and 28 broader browser and HTTP groups passed during the repair. The standard dark and light suites each recorded 145 checks. The final touch run covered 180 screens in 12 Chromium and WebKit configurations with light, dark, full and reduced motion coverage.
- `npm run test:launch:browser` passed 20 scenarios across iPhone 13 WebKit and Pixel 7 Chromium profiles. These cover broken, stalled and repeatedly blocked scripts, three session faults, deep-link reauthentication, sign-out, one explicit invitation acceptance, preserving a draft, update notification, revoked access and switching project sections in a single document. Identity provider returns and invitation data were simulated.
- The compiled loading regression passed 58 assertions. The installability and reconnect suite passed three consecutive times on the final build after an earlier timeout. Chromium checked the manifest, icons, service worker, offline fallback, empty Cache Storage and return online. Both engines exercised the installation guide, simulated standalone state, keyboard viewport, search and view controls.
- The route audit uses `BROWSER_PHONE=iphone` or `BROWSER_PHONE=android`, `BROWSER_THEME=dark` or `light`, a private `BROWSER_OUTPUT` directory and `BASE_URL` pointing to the local Worker with `node scripts/check-browser.mjs`. WebKit reported cancelled reads when a test destroyed the page during the deferred celebration request. The audit now waits for that response on eligible routes. The separate tab test uses taps without forced document teardown. All four final combinations passed 38 checks each, with no recorded page errors, horizontal overflow or button contrast failures.

## Hosted checks and limits

Cloudflare named preview `studio` on `merveille-web-staging` runs version `a10c8de2-43b9-4817-9abe-73ed71e8124d`, displayed as **Studio · 2026.12.17.1**. The local dry run measured 1,864.09 KiB compressed. Cloudflare reported 148 ms startup. The original team deployment remained at 100% on `364b339c-36d3-4b6f-8362-1516e9cd2d19`. No migration, new grant, provider activation, paid change or production routing change was made.

All 32 anonymous probes across the alias and version host redirected to Cloudflare Access. In an existing authenticated Chrome session, the release label and installation guide were visible. Four intentional test loads at 390, 412, 320 and 390 pixels each reached the briefing and navigation without intervention. My Tasks, Inbox, Projects, Home and focused Search worked at phone width. Chrome reported no console errors during this check. No live project edits or new emails were needed.

There was no attached physical iPhone or Android. OS installation, first-run mailbox code delivery, device-specific keyboard and safe areas, and switching cellular networks still require real-device acceptance. Existing multi-person UAT, sustained Free-plan capacity and populated recovery gates remain open.
