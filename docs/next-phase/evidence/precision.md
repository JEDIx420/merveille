# Studio review · 16 December 2026

[Inbox](https://studio-merveille-web-staging.rhelo-bible.workers.dev/notifications) · [My Tasks](https://studio-merveille-web-staging.rhelo-bible.workers.dev/waiting) · [Week planner](https://studio-merveille-web-staging.rhelo-bible.workers.dev/insights?view=PLANNER)

## What changed after using Asana

The signed-in workspace showed an Advanced trial. The second walkthrough used a private sample project. It covered the global Create menu, Inbox filters and tabs, task actions, workload settings, Gantt options, portfolio examples and the dashboard chart editor. The chart editor included multiple measures, filters, annotations and benchmarks. The walkthrough closed the editor without saving a chart. It also removed a newly created empty Inbox tab and reopened a fictional task after completing it. The activity history may retain these actions.

The comparison led to five changes for the studio.

| Working question | What to try in Merveille |
| --- | --- |
| How can I reach everyone in the studio? | Choose **Create → Team announcement** anywhere you have drafting access. Check **Team only**. Preview shows the audience and text. Save draft places it in Announcements for review. Only a company publisher can publish. Selected projects includes clients and consultants. Closing a blank message resets the audience. Reopening a message with work in progress on the same Inbox page keeps the text and audience. |
| Which updates will I need tomorrow? | The [Asana Inbox](https://help.asana.com/s/article/inbox) separates bookmarks from read state. Choose Save on a Merveille update, mark it read and check Saved. Filter by project, urgency and order. The browser stores references under your account and organization. Inbox shows only items in the current authorized response. |
| How do I repeat a review without rebuilding filters? | [Project views](https://help.asana.com/s/article/project-customization-and-views?language=en_US) informed reusable tabs. In My Tasks, group by project, sort by a column, save the view, and return to it from the tab above the list. Collapse groups to compare counts. On phones, open More for sections that cannot fit in the project bar. |
| What if we move a drawing review to Thursday? | The [workload comparison](https://help.asana.com/s/article/reporting-with-workload?language=en_US) suggested a planner by person or project. Pick a day in Week planner or choose a pending request. Try a date compares other confirmed deadlines across visible open work and suggests a less crowded day when available. It cannot assess hidden work, hours or availability. The manager still confirms project assignments and dates in the task. |
| What did completing the task do? | Full motion adds a paper plane to successful task creation and alternates two folded herons for eligible confirmed completions. Use Appearance → Preview task completion to see it without completing work. Reduced motion and Off are covered separately. A failed completion claim leaves the business result intact. |

The [portfolio](https://help.asana.com/s/article/portfolio-management) and [reporting](https://help.asana.com/s/article/reporting-with-dashboards) comparison also exposed gaps. Merveille still uses defined portfolio and schedule measures. A custom chart builder, multi-project capacity in hours and a project baseline comparison would require separate reporting work. The most useful next report for an architectural practice would compare planned drawing release dates with actual releases and let a manager open a delayed revision. It needs a reliable record of agreed release dates and version-specific access checks. Client approval cannot substitute for the designated consultant’s review.

## Rendered examples

These captures use fictional data on the compiled local Worker.

[Inbox at 1470 pixels](precision/inbox-1470.png) · [Inbox at 200% zoom](precision/inbox-zoom.png) · [Create on a small phone](precision/create-320.png) · [Team message preview](precision/team-preview.png) · [Pinned task view](precision/dark-1470-pinned.png) · [Weekly deadlines](precision/week-1440.png) · [Compare dates on a phone](precision/compare-390.png) · [Completion flight](precision/1440-jade.png)

## Validation

- Source `1f7200d` on `codex/studio-workspace` passed TypeScript, 346 unit tests in 54 files, 19 workerd groups, the OpenNext build and Wrangler dry run. The compressed Worker measured 1,814.24 KiB. No migration was needed.
- The [test record](precision/summary.json) lists 20 compiled groups. These include 20 private HTTP checks, 145 route cases per theme, 282 Studio checks, 129 task and layout checks, 60 Inbox and insights checks, 21 announcement checks and 50 guide and creation checks. Local browser journeys exercised migrated D1 through a separate workerd test service. Layout, animation and planner scenarios also used isolated browser fixtures. Hosted tests used a real signed-in administrator.
- The first compiled run exposed a toolbar overflow at 200% CSS zoom. With 1,440 pixels available, the page occupied 1,672 pixels. Wrapping the toolbar and allowing search to flex brought it to 1,440. The rebuilt sweep passed. A later test matched a hidden filter option called More. Scoping to the project navigation button and checking the actual pinned tab resolved the ambiguity. The full Studio group then passed in both themes.
- Chrome verified the protected Studio alias at 1,470 × 801. Inbox measured 1,470 pixels across with 16 pixels between the search input and views. Create opened an internal draft. Closing the blank dialog restored Prepare announcement. The administrator opened Saved, filtered reviews, compared another day in Week planner, checked Display and Saved views, and played the Appearance preview. No hosted tasks, dates or announcements were saved. No console errors were observed in the review tab.
- Cloudflare Studio preview `b841a6e9-c974-422a-aabc-ef7094151919` and its named alias redirected ten anonymous page and API requests each to Access. The original staging allocation remained 100% on `364b339c-36d3-4b6f-8362-1516e9cd2d19`. No scheduled shared execution, paid provider, AI or automatic WhatsApp was enabled.
- Multi-person UAT with distinct invited identities, production capacity on Cloudflare Free and populated recovery remain open. The hosted admin review does not establish end-to-end client visibility or publisher delivery.
