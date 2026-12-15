# Studio workspace redesign · 15 December 2026

Source `74a7908` on `codex/studio-workspace`. The review target is the protected [Studio preview](https://studio-merveille-web-staging.rhelo-bible.workers.dev/overview). The existing team UAT assignment and production are separate.

## What to try

- [Home](https://studio-merveille-web-staging.rhelo-bible.workers.dev/overview) places the daily briefing beside recent projects on a laptop. The progress section lets you change which accessible internal project to track. Collapse the sidebar for more space, or search with Command K or Control K. An exact task title outranks partial project names. Arrow keys and Enter open a result.
- [My Tasks](https://studio-merveille-web-staging.rhelo-bible.workers.dev/waiting) opens on the work. Press N or select Add task. Personal work stays private. A project manager can assign directly. Other eligible contributors request a person and date. Review shows those suggestions before confirmation. Switching pages keeps the creation draft in memory within the signed-in tab. Reloading or closing the tab can discard it.
- Open a task to change labels, review dependencies and edit subtasks. The Labels menu opens inside the modal. Escape first closes the menu and returns focus. Selecting a different task with unsaved edits asks before discarding them. Bulk actions are limited to the first 20 selected, visible tasks and their existing permissions.
- [Inbox](https://studio-merveille-web-staging.rhelo-bible.workers.dev/notifications) pairs an update list with a reading pane when there are several items. Use the phone picker or keyboard to move between updates. [Work insights](https://studio-merveille-web-staging.rhelo-bible.workers.dev/insights) separates confirmed deadline clusters, requests that need your decision and work waiting on others. Open a project Timeline to trace prerequisites, milestones, unscheduled work and conflicting dates. Displaying a conflict leaves both dates intact.
- [Projects](https://studio-merveille-web-staging.rhelo-bible.workers.dev/projects) prioritizes occupied stages and shows the next internal task handoff where permitted. Overview checks the current accepted quotation and its clearance. A drawing review opens the exact authorized revision. Compare two available revisions side by side, with linked zoom and pan for images. PDFs use independent browser controls. Manager withdrawal checks the expected current release. The client view excludes submission notes.
- [Automations](https://studio-merveille-web-staging.rhelo-bible.workers.dev/automations) shows personal Run now separately from project drafts and tests. The most recent available run and outcome appear on the rule. Scheduled execution, shared automatic effects, AI drafting and WhatsApp dispatch remain off. The [guides](https://studio-merveille-web-staging.rhelo-bible.workers.dev/help) cover these interactions.

## What fits before scrolling

Top of the first title button in CSS pixels and number of complete rows. The original audit used the signed-in workspace. New results use a fictional populated list at the same viewport sizes, so the number of rows will vary with the actual titles, labels and results.

| Surface | Viewport | Prior title top | New title top | Complete rows |
| --- | --- | ---: | ---: | ---: |
| My Tasks | 1470 × 745 | 675 | 208 | 9 |
| Project Tasks | 1470 × 745 | 801 | 249 | 9 |
| My Tasks | 390 × 844 | 928 | 229 | 5 |
| Project Tasks | 390 × 844 | — | 277 | 5 |

All [Home](studio-refresh/home.png), [laptop list](studio-refresh/dark-1470-my-tasks.png), [phone project](studio-refresh/dark-390-project-tasks.png), [light Labels menu](studio-refresh/light-390-labels.png) and [Inbox](studio-refresh/inbox-split-dark.png) captures here show fictional local fixtures. No live identity, drawing or private project was exported.

## Local verification

Built with `npm run build:worker` and served with local Wrangler. The preview dry run reported 1,771.59 KiB compressed. The release uses the existing database schema. No migration is required. The tests in `tests/test-db.ts` use a SQLite adapter that now maps numbered D1 bindings correctly on the installed Node version. The independent workerd suite uses actual D1 semantics.

- `npm run typecheck`, `npm test` (244 tests), `npm run test:workerd` (19 groups), and `HTTP_ORIGIN=http://localhost:8787 npm run test:http` against the local Worker (20 private requests, root and login). A separate initial run using a different origin correctly encountered a forbidden response before the unauthenticated check.
- Playwright ran against the compiled Worker. The isolated local task-journey bridge used migrated D1 and canonical services. Task journey 32, daily workspace 30, ownership 44, Inbox and insights 50, planning 30, keyless routines 27, and search boundaries 8. These checks include error rollback, retry, assignment, completion, animated pixels, quiet modes, privacy, lost access and restore from Trash.
- Local browser fixtures verified Studio refresh (112 assertions), Studio workspace (282), and delayed loading and retry (58). They exercise 200% zoom, mobile overflow, keyboard operation, selection limits, comment and planning draft protection, menu hit testing and focus, task creation drafts and pinned views. The browser suite uses isolated fictional responses for specialist routes and drawing comparisons.
- The wider route and viewport sweep returned 145 light and 145 dark records. Both runs reported zero horizontal overflow, browser errors or contrast check failures. These sampled checks do not establish complete accessibility conformance.
- The [comparison capture](studio-refresh/drawing-comparison.png) shows a fictional consultant-approved revision and its current release with linked image zoom. The local tests cover revision selection and access boundaries.

## Protected Studio release

On 15 December, Wrangler published version `3a8f9577-88b8-4acc-85f0-47d3724f09dd` to the named Studio preview. The original team UAT allocation was checked before and after publication. Version `364b339c-36d3-4b6f-8362-1516e9cd2d19` retained 100% of traffic. No production rollout, database upgrade, scheduled job, provider activation or access change was made.

Anonymous requests to seven workspace pages and three private API paths on both the Studio alias and version URL returned Cloudflare Access sign-in redirects in all 20 cases. A signed-in Chrome check then exercised the following on the Studio alias.

- Home rendered the briefing, recent projects, personal tasks and project progress. The live canvas measured `#191919`, with Inter and 14px task titles.
- The first My Tasks title began at 208px at 1470 × 745 and 229px at 390 × 844. All five available titles were fully visible without horizontal overflow at both sizes. The browser viewport was restored.
- Add task opened on demand. Switching from private to project mode showed the request workflow. The person picker enabled after loading eligible choices. The editor was closed without saving. Opening an existing task, expanding Labels and pressing Escape closed just the menu and returned focus to the trigger. Board and List both opened.
- Projects opened the task list. Timeline showed unscheduled work. The Date conflicts filter showed the no-conflicts state. Drawings and Inbox showed empty states for this visit. The All activity filter responded. Work insights displayed the assignment queue. Automations displayed personal routines. Workspace search returned results and Help search found the assignment guide. No console errors were observed during the walkthrough.

## Remaining verification

Hosted checks were read-only in one invited account. Care was taken to leave existing records and assignments intact. Saving, manager confirmation, task completion, restore, populated Inbox, private routine execution and revision comparison were tested in isolated local journeys for this release. The next team exercise is to use fictional work with distinct invited contributors, a project manager and a designated reviewer. Verify the request and confirmation, the resulting Inbox context, and the exact version under review and release. Team acceptance, production-scale Free CPU and storage headroom, backup and populated recovery remain separate gates.
