# Expressive studio workspace and bounded automations

Accepted 28 November 2026. Extends the simple workspace amendment; voice stays retired and specialist authority is unchanged.

Design: charcoal #111317 / panel #181B20 / raised #20242B, white on #F7F8FA in Light; Inter 14px body, 22–24px page titles, 4/8/12/16/24/32 spacing. Restrained lavender/sky/teal/coral project identity, initials avatars, contextual edits, grouped task views, saved personal views, connected detail panels. Preserve original logo, semantic statuses, Dark/Light/System, reduced/off motion and private records.

Deliver practical task/checklist templates, controlled labels and personal saved views. Project More and personal settings expose template/manual/generic-AI rule drafting: trigger → conditions → up to three actions → local entity binding → side-effect-free simulation → authorized publication. Staff draft; project managers publish; personal rules stay private. Routine task creation/assignment/date calculation is delegated; drawing approval/release, publication, commercial clearance and client decisions remain human.

Rules execute deterministically without AI using bounded existing 15-minute jobs. Versioned immutable publications, current authority/state checks, atomic idempotent effects, explicit system audit and loop prevention are required. Initial ceilings: 20 active rules/project, 100/org, three actions/rule. AI is optional server-side generic drafting only, no project/person/document context sent; show outbound text. Verify supplied Gemini free project/model/quota before activation. No paid fallback. Provider outage leaves the manual builder and existing rules working.

Keep current staging UAT baseline. Separate preview and local/Workers/browser evidence precede promotion; team acceptance and actual Free CPU/quota measurements remain separate gates.

Research: [Asana plans](https://asana.com/pricing), [rules](https://help.asana.com/s/article/automate-work-with-rules?language=en_US), [AI Studio](https://help.asana.com/s/article/ai-studio), [Asana celebrations](https://medium.com/asana-design/cause-for-celebration-dd4cfbb01fa0), [Motion](https://github.com/motiondivision/motion), [dnd-kit](https://github.com/clauderic/dnd-kit), [Radix](https://github.com/radix-ui/primitives), [Gemini terms](https://ai.google.dev/gemini-api/terms), [structured output](https://ai.google.dev/gemini-api/docs/structured-output), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/). Prices and provider availability were research observations, not purchased services or guarantees.

## Portfolio and control polish — accepted 28 November 2026

Projects defaults to an architectural-stage Board, with locally remembered List/Cards alternatives. All six canonical stages stay visible, including empty lanes. Stage placement is read-only: managers follow Review stage to the existing guarded progression workflow. Project cards expose stage and operational status separately, with bounded identity/title, a pinned favorite, manager and explicitly styled task progress. Retain unknown historical stages rather than hiding their projects.

Search, Filters and segmented views share compact geometry. Native keyboard-select behavior remains, with consistently padded custom chevrons. Radix popovers hold filters, density and saved views, restoring trigger focus on Escape. Correct checkbox flex sizing; mobile task entry receives its own row. Group/Sort stay visible; density moves into View options. The same shared task controls serve Home and project Tasks; retained specialist selects use the common chevron treatment.

Automations is visible in primary internal navigation and authorized project tabs. `/automations` chooses private routines or currently permitted, non-archived project scopes using existing server policy predicates and APIs. Clients/consultants gain no rule access. Live execution and optional Gemini retain their actual activation gates; no migration, inference activation, jobs deployment or production promotion is included.

Use fictional populated boards, long titles, zero/one/many projects, two themes, responsive layouts, keyboard focus and 200% CSS zoom to evaluate the actual rendered result. Passing functional checks alone does not establish team acceptance of visual polish.

## Task usability repair — accepted 30 November 2026

Replace the empty permission-dependent task-details popup with a shared composer: visible title, person and date; optional description, checklist, template and authorized labels. Managers set official assignments/deadlines; other internal users submit separately persisted suggestions for manager confirmation. Show participant loading/retry/no-members states. Preserve the draft on failure and show created work immediately.

My Tasks defaults to My work (assigned, created or explicitly followed project work plus private tasks), with Assigned to me / Created by me / Following scopes. These remain bounded by current internal project access and owner-only private task access; All is a status filter within the selected scope. Named views preserve scope.

Eligible ordinary tasks complete directly from the circle or board completion transition, without a mandatory note or detail panel. Titles open details. Pending-assignment tasks show a distinct non-completion indicator. Keep archive, authority, revision and unfinished-subtask checks; keep manager/reason-controlled project reopening. Private completion/reopening is direct. Reconcile optimistic state with the server and prevent duplicate activation. Preserve reduced/off motion and semantic pending/success colors.
