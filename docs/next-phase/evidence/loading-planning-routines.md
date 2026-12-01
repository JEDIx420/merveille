# Loading, planning and routines verification — 1 December 2026

[Scope and diagnosis](../../design/loading-planning-routines.md). Branch `codex/studio-workspace`. Preserve the original team UAT, Free-only budget and existing business/access boundaries.

## Implemented and locally verified

Uniform anonymous startup/route/widget skeletons, shared typography, public-certificate snapshot reuse, batched fresh grant reads, concurrent-only client read sharing and bounded retryable session/task/search reads are implemented. Project Timeline, manager-controlled starts/milestones, current authorized dependency bottlenecks and transactionally enforced prerequisites add planning beyond Inbox. Keyless private Run now creates actual private tasks with preview, idempotent retry, persistent history and pause/resume. [Summary](loading-planning-routines/summary.json) records the counts and environments.

- 229 tests / 46 files, 19 actual workerd/D1 groups, Workers build and typecheck passed.
- 205 canonical-service browser checks passed: existing task/daily/ownership/Inbox journeys plus 24 planning, 27 keyless-routine and eight search-boundary checks. The tests use a disposable localhost workerd/D1 bridge, never a deployed synthetic identity.
- 58 delayed-response browser checks, 282 studio checks and 282 broader Dark/Light rendered records passed. Twenty built-Worker private HTTP checks and the documentation/diff check passed. No browser JavaScript errors, broader page overflow or button contrast failures.
- Rendered review caught and fixed native mobile date sizing, clipped single-date milestones and a mobile search dialog hidden beneath its desktop-only ancestor. Search now renders in the document modal layer, with a mobile navigation entry. Client project search skips internal tasks; a failed task read preserves permitted project results.
- Deliberately lost automation responses were retried through the same preview request key: exactly one actual private task and one receipt remained. Dependency tests cover concurrent opposite links, parent/child completion order, current manager authority, stale revisions, archive/client boundaries and a database trigger protecting legacy callers too.

The [startup](loading-planning-routines/startup-dark.png), [mobile search](loading-planning-routines/search-mobile-light.png), [Timeline](loading-planning-routines/timeline-dark.png) and [manual preview](loading-planning-routines/run-preview-dark.png) screenshots contain fictional local records only. A mocked delay does not establish hosted latency or team acceptance.

## Additive staging migration

Migration `0032_task_planning.sql` applied to staging after a private SQL export (132,354 bytes; hash in summary). Existing records were preserved. The original UAT code deployment remains separate; the new prerequisite database trigger also guards older task commands when dependencies exist. No jobs/provider/Access grant changes were made.

## Hosted checkpoint

Deployment and real invited-identity browser checks are pending. This section will record the protected Preview version and observed outcomes before delivery.

The observed baseline warm live Home reload was approximately 4.22 seconds including browser automation overhead. The reported minute-long delay was not reproduced. No cold-load/CWV/CPU improvement is claimed without measurement.

Unattended/shared automation activation, Gemini, complete multi-person UAT, representative Free CPU/account capacity, monitored backups, populated recovery and company installation remain separate gates.
