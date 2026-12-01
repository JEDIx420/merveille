# Ownership and interaction verification — 1 December 2026

[Design/research and scope](../../design/ownership-and-interaction.md). Work on `codex/studio-workspace`; no migration, role grant, provider activation or real-record rewrite.

## Diagnosis and implementation

Signed-in browser inspection reproduced the report: the user-selected person/date existed in task details as a proposal but My Tasks rendered only null official fields as “Unassigned”. The repair keeps official and requested fields separate while exposing the saved choice in list/board/calendar/details and a creation receipt. Current project managers receive a review queue and prefilled confirmation; proposed recipients see requests in My Work, while Assigned remains official-only.

New priority creation/filter/group/sort, consolidated Display, private saved-view compatibility, collapsible groups, keyboard shortcuts, progress/column counts and bounded bulk completion/Trash use existing canonical commands. Filters clear hidden selection; only Select mode shows selection checkboxes. Parent/child bulk operations respect completion order and subtree Trash. Current person/date confirmation and fresh membership guards remain authoritative.

Shared finite motion covers controls, navigation, menus, panels, rows, completion and board drops. Off/Reduced/device-reduction assertions cover compiled styles. The review found and fixed mixed-theme inherited text transitions (quiet mode now means no transitions), plus mobile hiding of the essential owner/status. Priority inputs are validated in canonical services. Parent assignment/deadline editing no longer incorrectly uses the unfinished-child completion guard.

## Local evidence

- 190 tests / 38 files, typecheck and Workers-compatible build passed.
- 18 real local built-Worker private HTTP checks passed; no authenticated writes or hosted fixture controls.
- 16 workerd groups with current migrated disposable D1 passed.
- [44 new canonical-service browser checks](ownership-interaction/ownership-results.json), [32 task regressions](ownership-interaction/task-regression-results.json), [30 daily regressions](ownership-interaction/daily-regression-results.json).
- [280 studio checks](ownership-interaction/studio-results.json), 264 broader dark/light rendered records with no overflow/JavaScript/button-contrast failures.
- [Summary](ownership-interaction/summary.json). Screenshots are fictional local fixtures, never real hosted identities or project records.

Internal rubric: ownership/action clarity, task correctness, theme/motion consistency and responsive owner visibility passed targeted rendered/service checks. This is an internal review, not an external certification. Real multi-person UAT and representative Free CPU/headroom/recovery gates remain separate.

## Hosted checkpoint

Source `ff4b278` is deployed to protected [studio Preview](https://studio-merveille-web-staging.rhelo-bible.workers.dev), deployment `fe5e2ecd-fa5c-4574-a24e-9791e7726240` ([unique URL](https://fe5e2ecd-merveille-web-staging.rhelo-bible.workers.dev)). No migration was required.

Real invited-identity browser verification passed the scoped [hosted journey](ownership-interaction/hosted-results.json): the original reported task now shows its already saved requested person/date in the list and detail. A new fictional request preserved person, requested date and priority through option changes, creation feedback and a full page reload. Both temporary fictional requests were moved to recoverable Trash and verified there; existing operational tasks were not changed. Profile name/preferences, two-required-field project onboarding and consolidated Display controls were inspected without profile/project writes.

One extension automation `fill` changed only the native date DOM value without updating React state. Native keyboard date entry proved state, persistence and reload; this tool artifact did not justify a product patch or an application pass on the failed first attempt.

[Ten anonymous Access checks](ownership-interaction/access-results.json) passed across alias and unique deployment for My Tasks, profile, Trash, session and Trash API. Original UAT comparison confirmed `364b339c-36d3-4b6f-8362-1516e9cd2d19` remains at 100%. Jobs, Access recipients/policies and paid plans were unchanged. Live rules/Gemini remain disabled.

The actual signed-in principal has ADMIN but no project MANAGER grant. Hosted manager confirmation was not exercised or bypassed; canonical-service browser fixtures verify that separate path. Multi-person team acceptance, representative Free CPU/account headroom, monitored backups/populated recovery and company installation remain open gates.
