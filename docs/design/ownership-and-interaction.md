# Ownership clarity and interaction quality — 1 December 2026

## Live diagnosis

The user selected a person and date but the list displayed “Unassigned”. Signed-in inspection confirmed that the selected person/date were persisted as a proposal; the unified read omitted those fields and the list showed only official assignment. The current account has ADMIN access, while official assignment remains the assigned project manager’s responsibility. This repair exposes the saved selection truthfully rather than silently granting manager authority or rewriting existing records.

## Research and visual direction

Reviewed official task ownership, workflow, feature and visual references:

- [Asana task ownership](https://help.asana.com/s/article/understanding-tasks?language=en-US) and [Starter feature comparison](https://asana.com/plan/starter): one accountable owner; task properties, views, templates and workflow tools belong close to the work.
- [Linear assignment demo](https://linear.app/docs/assigning-issues), [Triage](https://linear.app/docs/triage), [Display options](https://linear.app/docs/display-options), [custom views](https://linear.app/docs/custom-views): expose ownership, separate review from accepted work, consolidate view controls and save useful configurations.
- [Linear’s visual redesign case study](https://linear.app/now/how-we-redesigned-the-linear-ui): official before/concept/after screenshots and live browser visual review informed aligned navigation, neutral elevations, fewer competing controls and stronger density. Apply these principles to the existing Merveille identity; do not replace it with a copied layout.
- [Plane task properties](https://docs.plane.so/work-items/overview), [details and sub-work screenshots](https://docs.plane.so/work-items/work-item-details), [Views](https://docs.plane.so/core-concepts/views): priority, assignee, date and parent relationships should remain visible, including on mobile.
- [Motion layout](https://motion.dev/docs/react-layout-animations), [accessible motion](https://motion.dev/docs/react-accessibility), [Radix popovers](https://www.radix-ui.com/primitives/docs/components/popover): use existing libraries for short, interruptible responses, focus restoration and reduced-motion support.

Design stays dark-first charcoal (#111317 canvas, #181b20 surfaces), lavender identity accents (#baa7f0 / #6550b9), original logo and Inter hierarchy. Body/metadata remain compact and left aligned. Action responses use roughly 120–240ms, with finite check/selection/menu/panel feedback. Semantic green/amber/red continue to describe business states. Theme tokens switch together; animating only the canvas caused mixed-theme intermediate frames and was removed.

## Implemented slice

1. Requested person/date and responsible manager are returned separately from official fields. Rows, boards, calendar and details show selected values with confirmation qualifiers. Nonmanager creation says **Request assignment** and returns a matching receipt. The chosen person stays selected for consecutive tasks in the same project.
2. Proposed recipients see the request in My Work; Assigned remains official-only. Current project managers see pending review in My Work and a **Needs review** queue, with a prefilled Review assignment action. Assigning or rescheduling a parent no longer incorrectly requires completing its children; completion still does.
3. Existing priority is exposed in creation, row/card properties, filtering, grouping and sorting. Canonical writes validate Low/Medium/High/Urgent. Display consolidates grouping/sorting/density; saved views retain these settings. Due Today and genuine completion progress improve daily orientation.
4. Collapsible groups and explicit Select tasks mode add efficient bulk completion/Trash for up to 20 current filtered tasks. Each request reuses authoritative commands and revision checks; partial failure is reported. Child completion runs before its parent, and parent Trash handles its subtree once. Changing filters/scope clears hidden selections.
5. N and / focus creation/search outside editing/dialogs. Shared buttons, navigation, menus, popovers, panels, cards, drops and confirmations get finite tactile feedback. Off/Reduced/device reduction are tested. Mobile retains ownership/status beneath task titles rather than hiding them.

## Premium capability inventory

Available foundations: List/Board/Calendar, subtasks/checklists, task templates and labels, private saved views, progress charts, drawing revisions/release, manual prepared sharing and bounded automation drafts/simulation. This delivery adds review intake, priority workflows, faster selection/bulk actions and shared microinteractions.

Dependency-aware timelines/Gantt, custom-property schemas, workload/resource planning, recurring-task execution and portfolio forecasting are **future implementation slices**, not features claimed as shipped. They need their own persistence/permission/Free-runtime verification. Gemini and live rule execution remain gated; no paid fallback, accounting expansion or automation activation is included.

## Review rubric

Use an internal pass/fail scorecard for ownership/action clarity, canonical task correctness, visual consistency/contrast, accessible motion/focus and responsive performance. Grades are based on actual rendered screens and service-backed journeys, not external certification or a fabricated “premium score”. Record observed results in the linked verification checkpoint.
