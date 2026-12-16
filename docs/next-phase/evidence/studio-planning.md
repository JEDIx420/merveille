# Studio project planning and assignment requests · 16 December 2026

[Work insights](https://studio-merveille-web-staging.rhelo-bible.workers.dev/insights) and [Projects](https://studio-merveille-web-staging.rhelo-bible.workers.dev/projects) run source `f4e5541` on `codex/studio-workspace`. The protected Studio preview uses version `d043d84f-5405-4848-aa8a-dae47c1e0554`. The original team UAT deployment remains at `364b339c-36d3-4b6f-8362-1516e9cd2d19` with 100% traffic.

## Workflow decisions

- Work insights shows a next step for the signed-in person. A request creator can follow up in the assigned manager’s Inbox once per business day or withdraw an eligible request with a reason. The task retains its history under Cancelled. An open subtask, dependency or linked specialist workflow can prevent withdrawal. The manager confirms ownership and dates. Completion stays available on assigned tasks to authorized people. The drawer enters from the right and respects reduced motion.
- Project cards, board, list and project headers expose Share with client to internal users. A signed-in project overview link conveys no grant. Administrators can prepare a single-project client representative invitation without financial or contractual rights. Existing users and main clients are managed through People & access. Drafts and internal tasks remain private. Delivery is manual.
- New project setup supports suggested or custom stages. Managers can edit stages on existing projects. The ordered plan accepts 1–40 stages, preserves identifiers and protects completed and referenced work. Timeline → By stage groups tasks and distinguishes requested and confirmed dates. Its existing 200-task limit is shown when reached.
- Projects shows only occupied stage columns. Cards open directly while keeping separate controls for favorites, categories and sharing. Sixteen personal category colors include accents from [Colorways palette 177](https://jedix420.github.io/colorways/?palette=177&art=2). Project marks, the Home illustration and motion use these colors selectively. Tours and guide search describe the new actions.
- Create now opens its destination URL when the page has yet to register its local action. This fixes a missed tap during initial page load without discarding a mounted composer.

## Verification

| Area | Evidence |
| --- | --- |
| Application | TypeScript passed. 417 tests in 62 files passed. The runner excludes a private handoff rehearsal copy. All 19 workerd groups passed. |
| Compiled app | OpenNext Worker built and Wrangler dry run measured 1,850.30 KiB gzip. All 23 groups below passed locally. Browser checks used isolated D1 fixtures or mocked responses. The client sharing matrix used mocks. Separate server tests exercised invitation permissions. |
| Layout and motion | The route matrix covered 145 routes per theme at desktop, tablet and phone widths. No overflow, browser errors or contrast failures were reported. Category label pairs measured at least 5.4 to 1 in light and 5.82 to 1 in dark. Checked 320 px stage layout, drawer entry and exit, reduced motion, keyboard controls, and long card titles. |
| Retests | Reproduced a missed early Create action. After the fix, each shortcut opened 12 times in succession at 375 px. The 59 guide checks passed. A framework alert made a task retry selector ambiguous. Scoping to the task dialog and checking its error text gave 298 passing workspace assertions. |
| Hosted | 20 signed-out paths on the alias and version redirected to Cloudflare Access. In Chrome the administrator opened Follow up, saw Send reminder and Withdraw request, and closed the panel with focus restored. The panel met the right edge at 1470 px without horizontal overflow. Verified the draft’s empty client list and Invite client, the 16 colors, project Tasks header, Timeline → By stage including No stage, and Add project → Customize stages → Start from scratch. Closed the editor without applying. No live invitations, reminders or workflow changes. |
| Outstanding | Multi-person acceptance, company deployment and sign-in configuration, populated D1 and private R2 transfer and recovery, and measured Free capacity remain separate. No hosted migration, provider change, scheduled shared execution or public repository push. |

The 23 compiled groups were private-http, client-sharing, studio-calendar, studio-refresh, loading-startup, paper-flight, week-planner, light, dark, client-space, commercial-history, studio-workspace, guides, task-journey, daily-workspace, ownership-workspace, inbox-insights, task-planning, keyless-routines, search-boundaries, team-announcements, project-stages and project-portfolio.
