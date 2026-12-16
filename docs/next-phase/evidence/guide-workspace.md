# Studio walkthroughs and project planning · 16 December 2026

[Open Help](https://studio-merveille-web-staging.rhelo-bible.workers.dev/help) · [Work insights](https://studio-merveille-web-staging.rhelo-bible.workers.dev/insights) · [Automations](https://studio-merveille-web-staging.rhelo-bible.workers.dev/automations)

## What the comparison showed

The signed-in Asana workspace identified the plan as an Advanced trial. We explored its project setup, overview, list and task types, fields, filters, grouping, sorting, board, timeline, calendar, dashboard, Gantt, workload, forms, automations, messages, knowledge and help. Exploring a control did not verify every feature or integration. Three private samples used eleven unassigned fictional tasks. No teammate was invited. No existing project was edited.

The most useful interaction was entering several related tasks without losing the project. For Merveille a second concern matters just as much. An unconfirmed date can look like a missed commitment. The revised interface keeps that distinction visible during entry, planning and follow-up.

| Feedback | What changed | How to verify |
| --- | --- | --- |
| Awkward task controls | The composer handles blank titles inline. Date shortcuts, priority, checklist previews and separate menus keep the common path short. | Open My Tasks, choose Add task and select a project. Use Create & add another or Request & add another. The keyboard shortcut is Ctrl or ⌘ with Enter. Check each new owner and date. |
| Project menus | More opens a positioned panel for the project’s specialist sections. The choice of sections follows access. | Open a project, open More, press Escape and check focus returns to More. Repeat on a phone. |
| What is at risk? | Team portfolio filters accessible work by the earliest confirmed open deadline, missing dates, setup or no open work. Work insights shows a schedule breakdown and a suggested next step linked to its source task. | Filter by stage and deadline. Compare a past requested date against an overdue confirmed task. Only the latter contributes to overdue. Check a week in Project progress to review completion activity. |
| How can I announce something without a project? | A shortcut on Home and Inbox opens Team only for a new message. Reopening unfinished work preserves its audience. Selected projects warns that clients and consultants are included. | Check the radio selection before saving. A company administrator or company manager can prepare a draft. The company manager capability is required to publish. A project assignment alone does not grant it. |
| Automation setup was unclear | Six editable starting points show actual tasks and proposed dates. Studio examples covers house design, material selection and site handover. | Choose Use template and save a routine. Run now opens a review. Create private tasks makes a single set for the owner. Review history before repeating. Project rules can be tested and saved as drafts. Background and shared execution remain disabled. |
| Completion effects | A short accent follows the confirmation, including inside the task panel. | Complete eligible work. Compare Full, Reduced and Off in Appearance. Device motion preferences take precedence. |
| New users need help in context | The Help library has 41 articles, role-aware tour choices and quick answers. Ask help uses rule matching and local text search. It cannot read records or change work. | Ask “How do I post without a project?” and open the matching guide. Try an unrelated question. Close and reopen to see the thread clear. Choose Tour this page and use Next, Back, arrow keys, Finish or Escape. |

## Rendered examples

These screenshots use the compiled local Worker with fictional data. No hosted customer records or Asana screenshots are included.

[Help library](guide-workspace/help.png) · [Answer with guide](guide-workspace/answer.png) · [Phone walkthrough](guide-workspace/phone-tour.png) · [Work insights](guide-workspace/insights.png) · [Studio examples](guide-workspace/routines.png)

## Verification and boundaries

- Source `24e6441` on `codex/studio-workspace` passed type checking, 339 tests across 53 files, 19 workerd groups, the OpenNext build and Wrangler dry run. Compressed upload size was 1,799 KiB. No migration was needed.
- The [final run](guide-workspace/summary.json) passed all 18 compiled groups, including 20 HTTP checks, 145 browser cases in each theme, 282 Studio checks, 112 layout checks, 58 delayed-load checks and four client layouts. Service-backed journeys used a separate migrated local D1 test worker. Other browser groups used isolated responses. No hosted sign-in was simulated.
- During testing, a narrow dialog split its Close label across lines. The shared dialog now reserves space for it. The color tests confused normalized sRGB with 8-bit RGB. Both suites now scale CSS color-mix values before calculating contrast. The tests also wait for the closing task menu and select List explicitly before checking grouping.
- An early development run detected a non-GET request without recording its path. It did not recur after adding request logging, keyboard coverage and initial tour focus. Both compiled Help runs recorded zero writes. The final 26 checks include a timeline tour, phone task navigation and a client Inbox without preparation controls.
- Wrangler published Studio preview `ac35e8ca-cebe-4b57-9f7f-2122b8e581b9`. The alias and version URL each redirected ten anonymous requests to Cloudflare Access. The existing team deployment `364b339c-36d3-4b6f-8362-1516e9cd2d19` retained 100% of traffic before and after.
- The signed-in administrator opened Help in Chrome, asked for instructions on posting without a project and navigated the My Tasks tour in both directions. The Display popover, task entry controls, Home announcement shortcut, Team only default, history range, insight suggestions, assignment and portfolio filters, project More menu with Escape and Site Handover editor were verified. No live Merveille task, announcement or routine was submitted.
- The hosted check covers one administrator. Separate invited users still need to confirm publication, client visibility and withdrawal of access. Production traffic capacity under Cloudflare Free and populated backup recovery remain open. Scheduled execution, external AI and automatic WhatsApp remain disabled.
