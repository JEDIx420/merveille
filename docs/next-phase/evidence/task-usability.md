# Task usability repair — 30 November 2026

Branch: `codex/studio-workspace`. Implements the accepted task-usability addition to [studio workspace](../../design/studio-workspace.md). Previous polish and remediation evidence remains historical.

## Repairs and contracts

- Project and personal creation share a visible title/person/date composer. Optional description, custom checklist, template and permitted labels persist together. Retry and empty-member states replace silent participant failures. Failed creation retains the entered draft.
- `POST /api/projects/:id/tasks` and `POST /api/my-tasks` accept bounded `checklist` and controlled `labels` additions. Shared labels remain manager-only. Proposed assignees must be active internal project members. Manager authority remains independent of ADMIN/OWNER.
- Migration 0030 adds nullable `proposed_assignee_user_id`, `proposed_due_date` and a creator-work index. Non-manager suggestions do not become official dates/assignments. Creation records a proposal event; the existing manager assignment command confirms/clears suggestions, preserving that event history.
- `GET /api/my-tasks?scope=MY_WORK|ASSIGNED|CREATED|FOLLOWING` validates scope. Default My work includes assigned/created/followed tasks within current internal access plus owner-only personal work. Following excludes private tasks. Archived/revoked projects remain unavailable. Named views retain the selected scope.
- Completion circles and board completion call existing canonical commands directly with expected revision, reconcile optimistic state and block duplicate activation. Failure restores/refetches the current record with an error. Pending assignments have a separate indicator. Project reopening retains manager/reason requirements. Optional completion notes remain available in details.
- Participant/load request sequencing prevents stale responses from replacing a newer scope/project. Mobile date fields receive a full row; reduced/off motion, labels, semantic colors and the original logo are preserved.

## Verification

173 unit tests/35 files, 16 actual workerd/D1 groups, typecheck and Workers build passed. The 280 studio browser checks and 264 broader dark/light screen records passed without page overflow, JavaScript or button-contrast failures.

The new **32 service-backed browser checks** use a built OpenNext frontend, a localhost-only test bridge, canonical application task services and a disposable migrated D1. Browser session identity is a fixture; task persistence/transitions are real workerd/D1 operations. This is stronger than a fixed-success API mock, but does not establish hosted Access integration or real multi-person UAT.

Covered manager creation/assignment, persisted checklists, creator visibility, Assigned scope, ADMIN without manager capability, participant retry, failed-creation draft retention, pending suggestions, manager confirmation, duplicate completion activation (one audit event), actual stale-revision recovery, unfinished subtasks, personal completion/reopening/privacy, external denial, membership revocation and zero eligible members. Both themes were inspected at 1440/768/390px. Selected screenshots contain fictional records only.

Results: [journeys](task-usability/journey-results.json), [studio regression](task-usability/studio-results.json), [verification summary](task-usability/verification-summary.json).

## Reproduction — agent/operator only

Build with `npm run build:worker` and start `npx wrangler dev --local --port 3021`. In a separate terminal, migrate the disposable fixture DB using `npx wrangler d1 migrations apply DB --local --force --config tests/task-journey/wrangler.jsonc --persist-to .private/task-journey-state`, then start its Worker with `npx wrangler dev --local --config tests/task-journey/wrangler.jsonc --persist-to .private/task-journey-state --port 3035 --inspector-port 9335`. Run `npm run test:task:browser`. The bridge refuses non-localhost requests, uses fake local binding IDs and is absent from the application bundle. Seed cleanup affects only this disposable local test database; never target staging bindings.

## Hosted and rollout

Migration 0030 applied after a fresh nonempty private SQL export with mode 0600. Only the three additive schema operations were pending. No existing business task, assignment or balance was rewritten. The studio Preview shares the staging D1/private R2; original team UAT code is not replaced. Source `b9fd86e` deployed as protected studio Preview `10c608d1-0073-4ede-b00a-f4dc42a2c866`. Signed-in read-only browser review confirmed the previously missing existing creator task in My work and Created by me, an enabled suggested-assignee selector with eligible members, populated optional creation fields and unavailable completion for unrelated work. Eight anonymous alias/unique page/API requests redirected to the expected Access issuer. Original UAT deployment inventories matched before/after (version `364b339c-36d3-4b6f-8362-1516e9cd2d19`). No real task was created/completed or permission changed for hosted demonstrations. See [hosted verification](task-usability/hosted-verification.json). Live automations, provider setup, jobs and paid plans remain unchanged; multi-person UAT, hosted Free workload and recovery/company-installation gates remain separate.
