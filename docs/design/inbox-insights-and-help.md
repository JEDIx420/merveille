# Actionable Inbox, work insights and self-service help

Accepted implementation request, 1 December 2026. Continue the existing studio workspace; preserve original team UAT and all approval, privacy, Free-only and provider gates.

## Audit findings and why the gaps remained

| Journey | Observed cause | Correction |
| --- | --- | --- |
| Understand an admin reminder | Scanner replaced source text with generic escalation wording; the read returned stored strings without current source details | Hydrate authorized current title, short description, project, owner, deadline, status and exact destination, including historical rows |
| Recognize repeated work | Daily durable reminders appeared as unrelated full-size cards | Group repeated reminders by recipient/source, retain their history and show occurrence count; grouped read never completes the task |
| Reach the right work | Stored task destinations opened a project task area without a task identifier | Reconstruct exact canonical task links from the authorized source |
| Trust the reminder | Changed deadlines, revoked access and missing manager-release handling could leave confusing old activity | Check current source obligation/state/membership; add exact approved-version manager release eligibility |
| Scan a busy Inbox | Several reads per row could exceed the Free invocation query budget | Request-scoped read batching and repeated-query reuse; test real workerd/D1 and bound the result set |
| Plan a day | Home defaulted to Upcoming and a creation/list surface; overdue work lacked orientation | Named-task Home briefing, action-prioritized Work insights, confirmed deadline outlook and scoped project drilldowns |
| Learn the application | No in-app guide library; short labels did not explain requested versus official assignment or specialist workflows | Searchable field guide, contextual entry points, role starts, related guides and permission-appropriate workflow links |

Earlier checks validated individual task commands, typography and rendering. They did not assert semantic usefulness of each notification, the exact destination, repeated-item comprehension or novice self-service. This delivery adds those acceptance checks; previous passes do not prove them.

## Design and research

Preserve the original logo, charcoal surfaces, lavender interaction accent, shared Inter scale and semantic state colors. Use a compact activity ledger with task names as the strongest text, restrained urgency tags, real one-line context and visible next actions. Distinguish task due dates from reminder timestamps. Grouping reduces repeated reading; decorative motion must not compete with the work. Shared finite feedback, keyboard focus, responsive owner/date/context and Off/Reduced/device reduction remain.

- [Asana Inbox](https://help.asana.com/s/article/inbox): source-linked activity, direct task details, filtering and batching informed contextual rows and grouped reminders.
- [Linear Inbox](https://linear.app/docs/inbox): priority attention, searchable fields and work opened in context informed Needs action, search and exact task panels.
- [Plane Inbox](https://docs.plane.so/communication-and-collaboration/inbox): named work items, readable properties and grouped work activity informed task-first notification hierarchy.
- [Asana My Tasks](https://help.asana.com/s/article/my-tasks?language=en_US), [Linear Triage](https://linear.app/docs/triage) and [custom views](https://linear.app/docs/custom-views): personal planning and clear intake informed action lenses and assignment review.
- [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/), retrieved 1 December: Free has 50 queries per invocation, and a D1 batch counts once toward that query limit. Each SQL statement still observes its own limits. No account plan change is authorized or required for this slice; representative CPU/capacity gates stay separate.

These are researched interaction patterns adapted to Merveille, not claims that every competitor feature has shipped.

## Coherent premium feature slice

1. Contextual Inbox: named work, summaries, owner/date/status, current next action, exact task panels, repeated-reminder grouping, search/project filters, Needs action and bounded mark-shown-read. Existing issued finance and lead privacy remain distinct.
2. Work insights: seven lenses (attention, overdue, assignment requests, next seven days, blocked, no deadline, all open work), genuine task descriptions, requested/confirmed ownership, authority-specific next steps, confirmed-deadline day drilldowns and personal-work project summaries. The view explicitly describes its scope; it is not a whole-team workload or generated forecast.
3. Help & guides: 37 practical guides spanning first-day role journeys, task creation/assignment/completion/subtasks, priorities/views/bulk, Inbox/insights, projects/drawings/approvals/publication, leads/manual sharing, access/profile/Trash/appearance, automation drafts, shortcuts and troubleshooting. Full-text search, categories, audience filters, shareable guide URLs and related guides support self-service without a provider key.

No new schema, paid inference, external messaging, access grants, production provisioning or live automation activation. Dependencies/Gantt/resource forecasting remain separate implementation slices rather than falsely advertised features. The specialist/history tools and existing simple onboarding remain available.

## Acceptance rubric

A new user should identify **what**, **where**, **who**, **when** and **next step** from each actionable item; open the exact source; distinguish reading from completion; and find a practical answer without changing identity or permissions. Validate current authorization and stale-source behavior with canonical services and D1, then inspect rendered desktop/mobile Dark/Light screens and the real protected Preview. Team acceptance remains separate from developer verification.
