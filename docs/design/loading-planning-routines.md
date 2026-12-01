# Loading, planning and usable private routines — 1 December 2026

This implements the latest request on `codex/studio-workspace`, continuing the [studio workspace](studio-workspace.md) and [Inbox/Help slice](inbox-insights-and-help.md). Cloudflare Free, canonical records, manager authority, private tasks and the original team UAT remain applicable.

## Diagnosis and delivery

The reported minute-long initial wait was not reproduced in the observed warm live Home reload: the browser reached its task and progress content in approximately 4.22 seconds, including automation overhead. This is a single warm observation, not a cold-load benchmark or Core Web Vitals result. No browser tracing capability was available in the connected live browser.

Source inspection found repeated public-certificate network work during JWT verification, serial independent grant reads, duplicate concurrent Home task reads and unbounded client waits. Reuse only trusted public JWKS data for ten minutes, with key-rotation refresh/cooldown and five-second network timeout; keep each verification, resolver, identity and permission lookup request-local. Batch current D1 grant reads. Within one mounted client session, share only simultaneous identical GETs, never retain private response data after completion. A workspace mutation invalidates sharing. Bound critical session/task reads to fifteen seconds and provide retry.

Use one accessible skeleton vocabulary for startup, route transitions, lists, cards, details, forms, Inbox and charts. Startup contains original branding and anonymous shapes until the actual session resolves. Each scaffold announces loading once; decorations are hidden from assistive technology. Quiet finite motion respects Reduced/Off and the operating-system preference. Skeleton chart bars represent loading decoration, not measurements.

Use shared typography tokens across both current and retained specialist pages: page title 24px, section title 18px, card title 16px, body/control 14px, secondary text 13px, caption 12px. Keep mobile text inputs at 16px. Do not change root/rem layout dimensions or the original brand typeface.

## Planning beyond an Inbox

Inbox explains events and next actions. Work insights now also identifies unfinished work that unlocks other tasks. Project Timeline shows actual planned starts, confirmed deadlines, milestone diamonds, waiting prerequisites and a searchable dependency lens. Undated work remains explicitly unscheduled; dates never shift automatically.

Only a current project manager can edit planning. Same-project dependencies reject self-links, cycles and conflicts with parent/child completion order. A task cannot start or complete until its prerequisites are complete. Removed/cancelled prerequisites require a manager to remove/review the link. Completed and archived planning is read-only. Client/consultant views do not gain internal planning or lead visibility. Limit planning to 200 tasks/links per view/project and ten prerequisites per task; disclose truncation.

## Routines without an AI key

Templates and structured fields remain the primary creation path. Save a personal weekly routine, inspect the task preview and choose **Run now** to create up to three actual private tasks. Confirmation explains the effects; direct task links and persistent run history prove the result. Stable request keys, revision/current-access guards, bounded manual allowances and one D1 transaction prevent duplicate or partial work. Pause disables new manual runs; editing and saving resumes manual availability as DRAFT.

This is an explicit user command. It does not activate unattended schedules, shared event rules, external messages or Gemini. Those retain the separate measured Free-plan/provider/team gates in the [automation rollout](../operations/studio-automation-rollout.md). No paid plan/provider, automatic date changes, permission grants or production provisioning are introduced.

## Research and selected value

- [Asana Timeline task/dependency guidance](https://help.asana.com/s/article/managing-tasks-and-dependencies-with-timeline) and [planning with Timeline](https://help.asana.com/s/article/plan-and-execute-projects-with-timeline) support viewing order, dates and milestones together. Apply those patterns to confirmed architectural work; do not fabricate duration or forecasts.
- [Jira Timeline guidance](https://support.atlassian.com/jira-software-cloud/docs/what-is-the-timeline-and-how-do-i-use-it/) supports exposing planned work and relationships in a schedule. Use a focused project view plus named bottlenecks rather than another notification list.
- [Cloudflare D1 batch contract](https://developers.cloudflare.com/d1/worker-api/d1-database/) supports ordered transactional statements and fewer round trips. Installed JOSE 6.1.3 source/types define the public-key snapshot cache, timeout, rotation and cooldown behavior; no upgrade was needed.

This is a coherent useful feature slice, not a claim of parity with every paid Asana/Jira capability. Implementation, local/runtime/browser evidence, hosted verification and real multi-person acceptance are recorded separately in the [delivery evidence](../next-phase/evidence/loading-planning-routines.md).
