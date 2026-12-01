# Loading, planning and private routines — 1 December 2026

The [current slice](../design/loading-planning-routines.md) adds shared loading skeletons/typography, project Timeline, manager-controlled dependencies/milestones and named dependency bottlenecks. Dependency prerequisites are enforced by canonical commands and the database. Task and Help links explain the next step without adding a required task-creation form.

**My routines → Create rule → Weekly site review → Save draft → Run now** works without Gemini. The confirmation previews up to three private tasks and dates. A successful manual run creates actual private work, opens its canonical task links and records history. Retry the same open preview after a connection failure to reuse its request key. Pause prevents new runs; Edit & resume saves a new DRAFT revision. Limits: twenty manual runs/person and fifty/organization in a rolling day. Manual execution is explicit; no recurring schedule, shared rule, provider or external message is activated.

Unattended scheduling, shared event execution and Gemini retain the separate measured Free-plan/provider/team gates below. [Current evidence](../next-phase/evidence/loading-planning-routines.md) separates local checks, hosted checks and team acceptance. The older rollout checkpoints below are history; their “all live execution unavailable” wording predates private Run now.

# Daily workspace update — 1 December 2026

On the protected studio Preview, Home/My Tasks creation now offers **Project** (Private by default), assignee and due date. Optional details are in **More options**. Selecting a project shares the new task with that team; a nonmanager only proposes assignment/date. Task and subtask completion circles act directly when authorized. Open a task to add assigned subtasks, review child progress or use **Task actions → Move to Trash**. Restore under **Workspace tools → Trash**, also linked from Profile. Specialist cancellation/review rules remain.

**Add project** starts with name and explicitly selected manager. Stage/site are optional; enquiries and detailed existing-project handover remain under secondary disclosure. New projects are Setup pending, not commercially cleared or activated. The sidebar account name opens **Profile & preferences** for display-name, theme and celebration changes. Email and permissions remain managed by the administrator.

Use fictional records and real invited team identities for UAT. Gemini/live rule execution remain disabled. Current [daily-workspace evidence](../next-phase/evidence/daily-workspace.md) separates local verification, hosted review and team acceptance. The prior studio handoff is retained below.

# Studio workspace rollout

The studio upgrade is reviewed separately from the team's existing UAT build. The protected studio Preview uses the **existing staging D1 records and private R2 files**. It is a separate code/configuration deployment, not a disposable data sandbox. Use fictional work for testing. Existing staging at `https://merveille-web-staging.rhelo-bible.workers.dev` retains its current deployment.

Studio Preview: https://studio-merveille-web-staging.rhelo-bible.workers.dev

## What the team can test now

1. Sign in using their individually invited email code. There is no shared login or role switch.
2. Open Projects and a permitted project. Try task List, Board and Calendar; use Group / Sort / Labels and save a named personal view. On a phone, open View options. Drag with the handle or use the status selector; consequential changes still use the authorized task command.
3. Use the visible assignee/date controls and More options while adding a task to choose a site visit, drawing coordination, consultant follow-up or client-update checklist. Managers manage shared assignment/deadlines; other internal users submit suggestions pending manager confirmation. My Tasks defaults to My work and includes created tasks; Assigned to me / Created by me / Following make the scope explicit. Personal tasks remain private. Eligible completion is one click; project reopening still uses the manager/reason workflow.
4. Open a permitted task, try the labels/checklist menu, comments and contextual edits. Check read-only access with a different invited account. Never give Jay a project-manager role just to test a button.
5. Use Find anything or Cmd/Ctrl K to find authorized projects/tasks. Test Escape, keyboard focus and reduced/off motion.
6. Open Automations in the sidebar, then My routines or an authorized project. Project navigation also has an Automations tab. Pick a template, bind a permitted person locally, Test rule and Save draft. Simulation does not create tasks or notifications. Staff draft shared rules; only the manager publishes. Current Preview deliberately leaves live execution unavailable.
7. Compare the task/drawing journeys against the team's Asana work. Record time, mistakes and polish feedback; target 4/5 pilot users completing normal work unaided and a supported routine configured in under two minutes. Automated fixtures do not establish those results.

Dark/Light/System, original artwork, versioned consultant approval then manager drawing release, manual WhatsApp and restricted history remain. No external message is automatically sent. The Preview does not copy the staging Access administration secret; use the original staging People & access workflow for real invitations.

## Operator-only deployment and activation

The account is Workers Free, confirmed in the account's current-plan screen on 28 November 2026. Existing Worker Access protects all traffic, including Previews, with the existing invited-account policy and audience. Routing was enabled only after checking this coverage; no user or admission rule was added.

Migration `0029_studio_workspace.sql` is additive and compatible with the old build. A private staging SQL export preceded its application. It adds personal views/labels, versioned rule drafts/publications, run/effect history and the AI draft allowance. Recovery pauses restored rules before file copies.

Reproduce the current Preview after building and checking Access coverage:

```sh
npm run build:worker
STUDIO_PREVIEW_ORIGIN=https://studio-merveille-web-staging.rhelo-bible.workers.dev node scripts/write-studio-preview-config.mjs
npx wrangler preview --config .private/studio-preview.wrangler.jsonc --worker-name merveille-web-staging --name studio --ignore-base-config --json
```

The generated configuration explicitly binds staging resources and disables live automations/Gemini. Do not deploy that private configuration as the Worker's production deployment. Do not copy raw command output containing account metadata or export URLs to public evidence.

Before activating rules: measure authenticated routes and representative jobs/effects in the actual Free environment, including concurrent/retry/busy scans and account-wide headroom. Local workerd is necessary but is not a hosted CPU distribution. Keep `AUTOMATIONS_ENABLED` absent/false in web/jobs until that gate passes and the current UAT checkpoint permits promotion. Then use the same verified flag in both configurations, regenerate bindings and deploy the bounded runner through the existing jobs workflow. No paid upgrade or fallback is permitted.

The runner processes at most three rules/samples per scan and three committed effects per invocation; its fixed schedule is checked on the existing 15-minute cadence. Indexed persisted schedules and immutable publications survive retries. A run's first successful actions remain committed if a later action fails; replay does not repeat those effects. Transient failures get up to five attempts; state/authority changes block the run for review. Automation-created tasks do not chain into other rules. Initial caps are 20 active rules per project, 100 active per organization and 200 total stored rules per organization. These bounds are not a claim that an unmeasured complete account workload fits Free.

## Optional Gemini setup

No Gemini key is currently installed in staging or copied into the Preview. Store a supplied, approved key privately in platform secrets; never in chat, source, client bundles or public logs. Verify its project is eligible for the documented free model and check the actual project quota before setting `GEMINI_FREE_VERIFIED=true` and `GEMINI_MODEL=gemini-3.5-flash-lite`. Lower the initial 10 drafts/person/day and 50/org/day caps if the supplied project requires it; do not enable billing or a model fallback.

Only the generic text shown to and confirmed by the user goes to Gemini, with a fixed closed schema. No project, person, document, task or financial context is automatically loaded for the request. Real bindings happen locally afterward. The address/link check is defense in depth, not guaranteed anonymization; the user must remove confidential literals. Validate every model result again. Unsupported output, outages and quota exhaustion leave templates/manual drafting and existing deterministic rules usable.

Carry forward multi-person UAT, populated remote recovery, scheduled backup monitoring and separate-company installation gates. This rollout does not mark them passed or provision production.
