# Inbox, work insights and Help verification — 1 December 2026

[Audit, design and accepted implementation scope](../../design/inbox-insights-and-help.md). Work on `codex/studio-workspace`; preserve the protected studio Preview, original UAT, existing authority and provider gates.

## Implementation

Historical and new Inbox reminders resolve current authorized task/source context rather than generic escalation text. Repeated source reminders are grouped, exact canonical task panels open directly, search/project/action filters narrow the view, and grouped read leaves work/history intact. Current deadline, active membership, archived/trashed/resolved source and manager-release eligibility are checked. A request-local SELECT-only batching adapter bounds the D1 roundtrips without a cross-request cache.

Work insights and the Home briefing expose named tasks, actual descriptions/blockers, requested versus official ownership, deadlines and authority-specific next steps. Seven lenses, a confirmed seven-day deadline outlook and project drilldowns describe the current authorized MY_WORK scope, never whole-team workload or fabricated forecasts.

Help & guides provides 37 searchable practical guides, role starts, category/audience filters, related articles and shareable links. Sidebar and contextual Help make it visible from the work. Outdated advance-payment onboarding copy was corrected to the existing exact-version external-clearance/manager-activation contract; no business guards were changed.

No migration, paid plan, inference provider, external message, role grant or production provisioning. Live automation/Gemini remain disabled.

## Verification checkpoint

Local and hosted results are recorded separately in [summary](inbox-insights-help/summary.json). Screenshots committed here use fictional local fixtures only. Actual invited identities and customer records remain out of public artifacts.

Rendered review found and repaired Help index text overlap (flex compression) and retained useful mobile context. Database tests verify task details and grouped read without completing work, stale deadline/access suppression and a busy Inbox within the Free query allowance. No mocked test establishes hosted or team acceptance.

## Local results

- 206 tests / 41 files, 17 actual workerd/D1 groups, typecheck and Workers build passed.
- [40 focused canonical-service browser checks](inbox-insights-help/browser-results.json), 106 existing task/daily/ownership regressions and [280 studio checks](inbox-insights-help/studio-results.json) passed. The final compiled studio run includes 200% CSS zoom.
- 276 broader Dark/Light rendered records passed with no overflow, unreadable controls, unhealthy views, button contrast failures or JavaScript errors. Twenty built-Worker private HTTP checks passed.
- The busy-Inbox workerd case verifies 60 distinct obligations within 10 read invocations. Request-local reads do not carry revoked access across requests.
- Rendered review and executable assertions repaired Help flex compression/text overlap, mobile input text below 16px and header overflow at 200% zoom. No actual hosted customer screenshots are stored here.

## Hosted checkpoint

Source `9a28c1b` is deployed to the protected [studio Preview](https://studio-merveille-web-staging.rhelo-bible.workers.dev/notifications), deployment `98295576-02aa-4204-9251-6a3284c14f19` ([unique deployment](https://98295576-merveille-web-staging.rhelo-bible.workers.dev)). No migration was required.

[Real invited-identity browser review](inbox-insights-help/hosted-results.json) verified the reported historical reminder now names the actual task, owner and deadline with a grounded overdue next step. Five repeats were grouped into one item. Open task reached the correct canonical panel and matched its source. Contextual Help opened the intended article; searching and selecting a practical guide worked, with all 37 guides visible. Work insights and the Home briefing named the current requested work and responsible manager. The hosted checks were read-only: no task, access grant or Inbox read flag was changed.

[Twelve anonymous Access redirects](inbox-insights-help/access-results.json) passed across alias and unique deployment for Inbox, Help, insights and their private APIs. The original UAT version `364b339c-36d3-4b6f-8362-1516e9cd2d19` remains at 100%. Jobs, paid plans, Access policy/recipients and storage bindings were unchanged. Gemini and live automation remain disabled.

## Remaining gates

Real multi-person manager/recipient/client/consultant UAT remains separate from these developer checks. Representative Free CPU/account capacity, monitored backups, populated recovery and company installation remain open. This slice does not activate live rules/Gemini or claim complete paid-Asana feature parity.
