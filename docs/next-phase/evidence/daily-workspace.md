# Daily workspace verification — 1 December 2026

Accepted [daily-workspace amendment](../../design/daily-workspace.md), implemented on `codex/studio-workspace`. This checkpoint is separate from team acceptance and original UAT.

## Implementation

Shared compact composer with authorized project selection, visible assignment/date and bounded optional fields; stable atomic creation replay. One-level subtask composer, row completion/progress and board containment. Recoverable batch-scoped Trash/Restore with archived/specialist restrictions, state/revision guards and removal exclusions. Two-field DRAFT project creation and separate existing handover. Current-user profile editing/session refresh. Private persisted completion events, owner-only atomic claims and post-mutation effect refresh reuse the existing renderer. A dialog-contained Radix portal fixes optional field layering. Success feedback is compact and avoids duplicate completion toasts.

Migration `0031_daily_workspace.sql` adds nullable trash metadata, creation replay keys, owner-scoped private events, draft request keys and database guards. Existing applied migrations remain untouched. No purge, role selector, voice, provider activation, paid dependency or automated WhatsApp was added.

## Verification

Local checks passed: 181 unit tests in 36 files; 16 workerd groups through 31 migrations; 30 new service-backed browser checks and 32 task regressions; 280 studio checks; 264 broader dark/light rendered records with no overflow, browser JavaScript or button contrast failures; typecheck, Workers-compatible build, private HTTP and handoff checks.

The new browser journeys verify project-aware creation, retained project context, subtask assignment/completion and parent progress, keyboard popovers inside a native dialog, project list order/board containment/return to parent, actual private completion event → claim → visible confirmation and nonempty animated canvas pixels, Off/Reduced behavior, Trash/Restore, profile reload, two-field draft project creation and mobile optional controls. Atomic replay/privacy/batch restore and stale reminder suppression also have database tests. [Verification summary](daily-workspace/verification-summary.json), [new browser results](daily-workspace/daily-results.json), [task regressions](daily-workspace/task-regression-results.json), [studio results](daily-workspace/studio-results.json).

Browser review caught and resolved native-dialog popover layering and overlapping completion feedback. Test waits now follow actual focus/state settlement and profile loading rather than sampling React updates immediately. Source `88ac062` deployed to protected studio Preview `e9d3be04-c660-415c-a0ea-c80fd54df662`: https://studio-merveille-web-staging.rhelo-bible.workers.dev. Unique deployment: https://e9d3be04-merveille-web-staging.rhelo-bible.workers.dev. Migration 0031 applied to the existing staging D1 after a private 118,815-byte SQL export (mode 0600); no migrations remain pending. This is a SQL backup, not evidence of populated R2 recovery.

Ten alias/unique URL checks for My Tasks, Profile, Trash and private APIs redirect to the expected Cloudflare Access host. [Access results](daily-workspace/access-results.json). Original UAT remains version `364b339c-36d3-4b6f-8362-1516e9cd2d19` at 100%; deployment comparison passed. Jobs, Access policies/recipients, paid plans and provider settings were not changed. Database reminder guards also suppress queued notifications and ignore stale task-reminder inserts for removed work, so this rollout does not require activating or replacing jobs.

A fresh Chrome browser visit reached the expected Access email-code login page: the prior browser session expired. Signed-in hosted UI/API recheck is **pending fresh login**, not passed. No bypass, synthetic hosted principal, real-record test write or public screenshot of private content was used. Local canonical-service browser tests are not team UAT. Disposable tests use fictional identities and records; no fixture endpoints are included in the deployed app. Private export/logs remain ignored. No real hosted business record writes are used as test fixtures.

## Remaining gates

Real invited multi-person UAT; representative hosted Free CPU/account/storage headroom; monitored backup and populated remote recovery; separate company installation. Gemini and live rule execution remain disabled. Preview uses shared staging D1/private R2; it is not a disposable data sandbox. Original UAT code remains separate, with additive schema compatibility; old UAT UI does not expose the new Trash workflow.
