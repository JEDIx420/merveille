# Loading, planning and routines verification — 1 December 2026

[Scope and diagnosis](../../design/loading-planning-routines.md). Branch `codex/studio-workspace`. Preserve the original team UAT, Free-only budget and existing business/access boundaries.

## Implemented and locally verified

Uniform anonymous startup/route/widget skeletons, shared typography, public-certificate snapshot reuse, batched fresh grant reads, concurrent-only client read sharing and bounded retryable session/task/search reads are implemented. Project Timeline, manager-controlled starts/milestones, current authorized dependency bottlenecks and transactionally enforced prerequisites add planning beyond Inbox. Keyless private Run now creates actual private tasks with preview, idempotent retry, persistent history and pause/resume. [Summary](loading-planning-routines/summary.json) records the counts and environments.

- 230 tests / 46 files, 19 actual workerd/D1 groups, Workers build and typecheck passed.
- 206 canonical-service browser checks passed: existing task/daily/ownership/Inbox journeys plus 25 planning, 27 keyless-routine and eight search-boundary checks. The tests use a disposable localhost workerd/D1 bridge, never a deployed synthetic identity.
- 58 delayed-response browser checks, 282 studio checks and 282 broader Dark/Light rendered records passed. Twenty built-Worker private HTTP checks and the documentation/diff check passed. No browser JavaScript errors, broader page overflow or button contrast failures.
- Rendered review caught and fixed native mobile date sizing, clipped single-date milestones and a mobile search dialog hidden beneath its desktop-only ancestor. Search now renders in the document modal layer, with a mobile navigation entry. Client project search skips internal tasks; a failed task read preserves permitted project results.
- Live review caught and repaired a task panel covering Timeline after navigation and requested ownership being omitted from that new view. Canonical browser regressions now verify guarded navigation/cancelled drafts and requested names/dates without inventing an official schedule. Contextual Help routes personal routines and Timeline to their actual guides.
- Deliberately lost automation responses were retried through the same preview request key: exactly one actual private task and one receipt remained. Dependency tests cover concurrent opposite links, parent/child completion order, current manager authority, stale revisions, archive/client boundaries and a database trigger protecting legacy callers too.

The [startup](loading-planning-routines/startup-dark.png), [mobile search](loading-planning-routines/search-mobile-light.png), [Timeline](loading-planning-routines/timeline-dark.png) and [manual preview](loading-planning-routines/run-preview-dark.png) screenshots contain fictional local records only. A mocked delay does not establish hosted latency or team acceptance.

## Additive staging migration

Migration `0032_task_planning.sql` applied to staging after a private SQL export (132,354 bytes; hash in summary). Existing records were preserved. The original UAT code deployment remains separate; the new prerequisite database trigger also guards older task commands when dependencies exist. No jobs/provider/Access grant changes were made.

## Hosted checkpoint

Source `3d396ec` is deployed to the protected [studio Preview](https://studio-merveille-web-staging.rhelo-bible.workers.dev), deployment `59c5029a-e73c-4fb3-a331-08578003fa2e` ([unique deployment](https://59c5029a-merveille-web-staging.rhelo-bible.workers.dev)). [Thirteen observed live outcomes](loading-planning-routines/hosted-results.json) cover Home, exact search/task opening, read-only planning authority, the repaired Timeline handoff, requested owner/date metadata and both contextual Help guides.

The real invited ADMIN saved a fictional private routine, reloaded it, inspected its preview and created one actual private task without Gemini. The task opened canonically with its displayed date and private scope. Cleanup moved it through normal recoverable Trash, where Restore was visible; the fictional routine was left paused and its run history persisted after reload. This journey began on the first new Preview; final read-only persistence, metadata, navigation and Help checks were repeated on the final deployment. Real project tasks/deadlines/assignments, access grants and external messages were unchanged. Hosted manager writes and multi-person team acceptance were not simulated.

[Sixteen anonymous Access redirects](loading-planning-routines/access-results.json) passed on the alias and unique deployment for the new views and private APIs. Original UAT remains `364b339c-36d3-4b6f-8362-1516e9cd2d19` at 100%. Jobs, scheduled/shared automation activation, Gemini, Access policies and paid plans were unchanged.

The observed baseline warm live Home reload was approximately 4.22 seconds including browser automation overhead. The reported minute-long delay was not reproduced. No cold-load/CWV/CPU improvement is claimed without measurement.

The first updated Home observation was 7.45 seconds, followed by warm observations of 4.03 and 4.54 seconds, including browser automation overhead. These do not establish a statistically supported speed improvement. Skeletons and bounded critical-read retry were separately verified with controlled delays; public-key reuse and shared simultaneous reads have executable coverage.

Unattended/shared automation activation, Gemini, complete multi-person UAT, representative Free CPU/account capacity, monitored backups, populated recovery and company installation remain separate gates.
