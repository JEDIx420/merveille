# Studio on mobile · 16 December 2026

## What changed

The former phone header crowded actions into a single row of icons. Task metadata was hard to compare, and secondary project actions could fall outside the available width. After scrolling, task creation feedback could appear 133 pixels above the visible screen. A simulated keyboard dismissal moved the help send button between pressing and releasing it.

The updated header labels Search, Theme, Tour and Ask help. Role-specific shortcuts sit at the bottom and the menu opens the full authorized navigation. Home uses the studio drawing and balanced briefing layout. Task rows expose owner, dates, priority and status. A scheduled calendar day opens its agenda. Project sections move into More as width shrinks. Project switching and authorized client sharing stay in reach. The Inbox, Work insights, week planner, automation controls and client pages adapt to narrow screens.

Creation feedback and paper flight follow the visible viewport. Completion feedback clears the bottom controls. The app respects motion preferences and retains cached settings when loading preferences fails. Help keeps the question field and send action together during keyboard changes and starts long answers at the first line.

## Implementation and local verification

Source `ddb6982fd02f314f1a6305d84998a776990141f8` on `codex/studio-workspace`. The patch changes presentation, navigation and tests. It preserves account, assignment and publication checks.

- TypeScript, 422 tests in 62 files, 19 isolated workerd groups and the OpenNext Worker build passed.
- All 26 existing compiled browser and integration groups passed on the integrated build. Nine groups passed again after keyboard changes. After the final Help adjustments, both mobile scripts and the 64 guide checks passed on the uploaded build. The broader dark and light runs each reported 145 route checks with no overflow, browser errors or contrast failures.
- Run `npm run test:mobile:browser` against the local compiled Worker at port 8818. The two scripts use isolated fictional responses and accept only loopback URLs. Their results cover UI behavior. They do not establish server authorization or real email delivery.
- Chromium and WebKit touch emulation covered 320 × 568, 390 × 844 and 768 × 1024 in dark and light themes, with full and reduced motion represented. All 180 screen checks across 12 configurations completed without page overflow or browser errors. Additional task checks covered board, calendar, agenda and creation at widths up to 430 pixels and on tablet.
- In both engines the mobile menu matched desktop links for administrator, team member, main client, client representative and consultant fixtures. Landscape at 844 × 390, a 375 × 667 tour and a simulated keyboard with 334 pixels of visible height and a 42 pixel offset were checked. The question submitted on tap and the first line of the answer stayed visible.

## Hosted verification

The [Studio preview](https://studio-merveille-web-staging.rhelo-bible.workers.dev/overview) on `merveille-web-staging` now points to version `63145f9d-04c2-46bc-b5b5-05442a269a84`. Wrangler 4.167.0 reported 1,853.53 KiB compressed in the dry run. Comparing the deployment before and after confirmed the separate team UAT allocation stayed at 100% on `364b339c-36d3-4b6f-8362-1516e9cd2d19`.

All ten signed-out paths on both the named preview and the version URL redirected to Cloudflare Access. In an existing client session in Chrome, the project library and a project with a long title fit at 390 pixels. At 320 × 640 the remaining sections were reachable through More without page overflow. The tour advanced from step one to two of five and closed. The browser viewport was restored. This check made no changes to project records, invitations, account grants, providers or scheduled execution.

## Open acceptance checks

Physical iPhone and Android testing remains open, particularly keyboard transitions, safe areas, collapsing browser bars and motion on slower devices. Hosted review used a client session. Staff coverage in this pass used local fixtures. Multi-person acceptance, Free-plan runtime and workload capacity, a second mailbox, live Google sign-in, company installation and populated recovery remain separate checks. The preview uses the existing staging resources.
