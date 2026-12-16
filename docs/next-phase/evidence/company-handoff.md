# Studio tours, controls and company handoff · 16 December 2026

**Protected review** — [Open Home](https://studio-merveille-web-staging.rhelo-bible.workers.dev/overview). Source `7b09ea4` on `codex/studio-workspace`, Studio preview `98d4cfab-450b-4fdb-ae9b-8478df3a5ec7`. Team UAT remained on `364b339c-36d3-4b6f-8362-1516e9cd2d19` at 100% before and after. The review uses existing staging bindings. No hosted database migration, Access modification, production launch or account transfer occurred.

## What changed

- Home uses two equal grid tracks. Needs your decision gets a separate row. The briefing stretches to the full row height. Priority shared the correct grid cell size but its label was 8.5 CSS pixels above the others. The label now uses the same vertical alignment as its neighbors.
- **✓ Tour** opens a guided walkthrough of the visible page, with Back, Next, Finish and an exit. Unavailable actions are skipped. Ask help remains separate. Inbox search has room at narrow widths.
- App controls cover dropdowns, editable expense headings, calendars, months and times. Large lists have search. Selected and focused states, keyboard travel, dismissal, required validation and portal placement are covered by local checks. Browser autofill, password managers, operating-system file dialogs and external identity pages remain controlled by their providers.
- Task creation rotates between two folded planes. Confirmed completions rotate jade and saffron birds, a butterfly and a sailboat. Session storage keeps a design index only. Preview rotates independently. Motion respects Off, reduced motion, hidden tabs and denied claims.
- [Company setup](../../operations/company-install.md), [Google and email codes](../../operations/company-access.md) and [source and record transfer](../../operations/company-transfer.md) are separate operator procedures. Migration 0033 supports verified destination identity changes. It has no portal endpoint.

## Verification

| Layer | Result |
| --- | --- |
| Source | TypeScript, 402 tests in 60 files, whitespace checks and handoff validation. The source regression checks all TSX files for native dropdowns and date controls. |
| Workers | 19 isolated workerd groups passed including R2 byte recovery and identity quarantine. OpenNext built and preview dry run packaged 324 assets, 1,829.27 KiB gzip. |
| Compiled local browser and HTTP checks | All 21 groups below passed. Both theme sweeps covered 145 route and viewport combinations each with zero reported overflow, contrast failures or browser errors. Studio refresh passed 184 checks. Guides passed 59 checks. Calendar covered 320, 390 and 1440 px. Five motion journeys exercised rotation, refresh, reduced motion and Off. |
| Test boundaries | Fictional browser fixtures were used for layout and motion. Service journeys used local migrated D1 and workerd. Acknowledging a live record or making a live announcement was unnecessary. |
| Hosted | 20 signed-out requests across the alias and version URL redirected to Access. Chrome at 1470 × 801 showed two equal 577.46 × 190 px cards at y=158. Inspected the aligned header text and opened the custom Track project list, Home tour with Back, seven My Tasks steps through Finish and the date menu. The calendar fit the viewport and Escape closed it. No record saved. |
| Company rehearsal | Generated and verified fictional, dual-provider Worker configs. Dry runs packaged web and jobs at 1,829.27 KiB and 22.59 KiB gzip. Applied 33 migrations locally and round-tripped a fictional Wrangler D1 dump into another isolated target. Schema and rows matched across 114 tables, 40 rows, one fictional committed file size and no pending migrations. Separate SQLite test rejected a changed record, missing key, incorrect size and database attachment. |
| Still required | Owner-approved private repository, credentials, host and exact policy, live Google and OTP tests, actual data scope, real R2 copies and byte verification, populated restore, Free capacity measurements, operator acceptance and distinct invited team identities. No live provider, nightly backup or new account has been activated. |

Compiled checks used private-http, studio-calendar, studio-refresh, loading-startup, paper-flight, week-planner, light, dark, client-space, commercial-history, studio-workspace, task-journey, daily-workspace, ownership-workspace, inbox-insights, task-planning, keyless-routines, search-boundaries, team-announcements, project-portfolio and guides. Hosted browser coverage was limited to the current administrator. A single signed-in session cannot establish company acceptance.
