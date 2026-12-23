import { directDelivery } from "@/shared/studio-delivery";
import { canViewLeadPipeline } from "@/shared/lead-pipeline";
import { hasCapability, type UserPrincipal } from "@/server/auth/principal";

export type Step = [target: string, title: string, body: string];
type Chapter = { title: string; guide: string; steps: Step[] };
const heading = "main h1";
const clientShare: Step = [
  "client-share",
  "Share with a client",
  "Check who already has access, then copy the private project link. An administrator can invite a new representative. The link opens the client overview after sign-in.",
];
const tasks: Step[] = [
  [
    "task-add",
    "Start with a short task name",
    "Use Add task or press N. Keep a personal reminder private. For shared work, pick a project and the person who should take it on.",
  ],
  [
    "task-compose",
    "Check who will see the work",
    "Check the project and date before saving. More options lets you add priority, instructions or a checklist. Leave a personal task private if only you need it.",
  ],
  [
    "task-views",
    "Choose your working view",
    "On a phone, tap the current view near the bottom. Choose List for people and dates, Board for status or Calendar for the schedule.",
  ],
  [
    "task-filters",
    "Find today’s priorities",
    "Open Filters on your phone. Start with Today or Overdue. Return to All to include undated work. A requested date only becomes a deadline once the project manager confirms it.",
  ],
  [
    "task-tools",
    "Keep a useful setup",
    "Use Manage view on your phone or Display on a computer to sort and group tasks. Choose Saved views to keep a useful setup.",
  ],
  [
    "task-list",
    "Open the task behind a row",
    "Choose its name for details. A clock means the assignment needs confirmation. Use the circle on eligible work to complete it. Open the task to check unfinished prerequisites.",
  ],
];
const rules: Step[] = [
  [
    "create-rule",
    "Describe the outcome",
    "Choose a starting point and give it a name you’ll recognise. Check what triggers it, who is affected and what would change.",
  ],
  [
    "rule-library",
    "Review the example",
    "Check each task or action before saving. Test shows a sample result and leaves your work unchanged.",
  ],
  [
    "saved-rules",
    "Revisit saved work",
    "Open a saved item to check its actions and activity. Changes apply to future runs. Existing tasks stay as they are.",
  ],
];
export const chapters: Record<string, Chapter> = {
  "/overview": {
    title: "Home",
    guide: "first-day",
    steps: [
      [
        "quick-access",
        "Your shortcuts",
        "Use the bottom bar to open Home, My Tasks, Inbox, Projects or Search. Choose Create at the top to add work.",
      ],
      [
        "mobile-navigation",
        "Find the rest of the workspace",
        "Open the menu beside the logo for Work insights, Automations and your profile. Workspace tools lists the other areas you can use.",
      ],
      [
        "brief",
        "Decide what to do first",
        "Check the next action on each item. Open a task to see who can move it forward and whether a date is confirmed.",
      ],
      [
        "recent",
        "Return to a project",
        "Open a project by name or choose All projects for the full list. The label beneath the name shows its code and design stage.",
      ],
      [
        'main [data-tour="announce"]',
        "Reach the team",
        "Open Announcements to read team news. If you can draft, Announce on your phone or New team announcement on desktop opens with Team only selected. You can save without choosing a project.",
      ],
      [
        "task-add",
        "Capture a task",
        "Give the work a name, then choose a project or keep it private. The project manager confirms shared assignments and dates.",
      ],
      [
        "project-progress",
        "Check the trend",
        "Choose a time range and inspect a week. The percentage counts completed tasks. A task reopened and finished again can appear twice in the weekly history.",
      ],
    ],
  },
  "/notifications": {
    title: "Inbox",
    guide: "inbox",
    steps: [
      [
        '[aria-label="Inbox views"]',
        "Triage updates",
        "Start in Unread, switch to Needs action for unresolved work, or use All activity to revisit a reminder you marked read.",
      ],
      [
        "inbox-search",
        "Narrow the list",
        "Search for a task. Choose Filter for a project, urgency or sort order. Open a result for the task, reason and next action. Mark read clears the reminder while leaving the work open.",
      ],
      [
        "saved-updates",
        "Keep an update handy",
        "Select Save on an update to bookmark it in this browser. Return here to find it even after you mark it read.",
      ],
      [
        "news",
        "Read announcements",
        "Company news lives here, separately from task reminders. You see published messages for your audience. Authors and publishers also see drafts they can review.",
      ],
      [
        "announce",
        "Write without a project",
        "Choose Create, then Team announcement. Team only is selected. Enter a title and message, then Save draft. A company publisher confirms publication. Selected projects includes clients and consultants.",
      ],
    ],
  },
  "/waiting": {
    title: "My Tasks",
    guide: "tasks-create",
    steps: [
      [
        heading,
        "Find your work",
        "My work includes requests and work you follow. Assigned to me shows confirmed assignments. If a task is missing, check the scope and filters.",
      ],
      ...tasks,
    ],
  },
  "/projects": {
    title: "Projects",
    guide: "projects",
    steps: [
      [
        "portfolio-summary",
        "Spot gaps across projects",
        "On a phone, expand Team portfolio. Choose Overdue, Next 7 days or No deadline. Combine the summary with a stage, then open a project to review the tasks behind the dates.",
      ],
      [
        '[aria-label="Search projects"]',
        "Find a project",
        "Search by name or code. Use Filters for status, category or archived projects. Clear the filters if a project seems to be missing.",
      ],
      [
        '[aria-label="Project views"]',
        "Pick a layout",
        "Board groups projects by their current stage. List makes it easy to scan a larger portfolio. Cards keep more context beside each project.",
      ],
      [
        "project-card",
        "Go inside a project",
        "Open a project for its working tabs. Use the star to keep it close by. Choose Tour at the top of each section to explore its tools.",
      ],
      [
        "project-category",
        "Color your own project list",
        "Choose Add category, enter a label and pick a color. The preview shows how it will look on Home. You can change the color later without changing anyone else’s view.",
      ],
      clientShare,
      [
        'main a[href="/projects/new"]',
        "Start a draft",
        "Choose Add project, enter the name and select the responsible manager. Existing work has a separate handover path. A draft leaves formal approvals for later.",
      ],
    ],
  },
  "/projects/new": {
    title: "New project",
    guide: "project-setup",
    steps: [
      [
        heading,
        "Choose the right starting point",
        "Use a draft for a new project. If the work is already underway, keep the background and outstanding decisions together in an existing project handover.",
      ],
      [
        'main input[name="name"]',
        "Name the project",
        "Use a short, distinctive name the team can recognise in tasks and updates. Check Projects for a matching entry first.",
      ],
      [
        "project-manager",
        "Choose who is responsible",
        "The selected manager takes responsibility for project assignments, deadlines and releases. Check the name before creating the workspace.",
      ],
      [
        "customize-stages",
        "Choose the stages for this project",
        "Stages are optional. Add your own now or later from Overview. Suggested stages are available if useful. Clients can see stage names.",
      ],
      [
        "main form summary",
        "Add location details",
        "Expand Location if you know the location. A draft can hold tasks while the project awaits acceptance and activation.",
      ],
      [
        "main details:not(form details) > summary",
        "Start from existing records",
        "Open this section for an enquiry or a handover. Record the original scope, current stage and next action before reconciling earlier work.",
      ],
      [
        'main textarea[name="handover"]',
        "Document what remains",
        "Record both the work completed and the first outstanding actions. Handover notes alone cannot confirm approval.",
      ],
    ],
  },
  "/enquiries/new": {
    title: "New enquiry",
    guide: "leads",
    steps: [
      [
        heading,
        "Record an initial conversation",
        "Search Leads first. When this is a new prospect, add their details once so the team can follow up.",
      ],
      [
        "main form input",
        "Check the contact",
        "Enter the name and check the email and phone number against the enquiry. This record stays with the intake team.",
      ],
      [
        "main form textarea",
        "Summarise the brief",
        "Add the location, type of work, approximate area and important constraints. Record uncertainties as questions for the next call.",
      ],
    ],
  },
  "/enquiries/[id]": {
    title: "Enquiry details",
    guide: "leads",
    steps: [
      [
        heading,
        "Confirm the enquiry",
        "Check the contact, location and current status before planning another team check-in.",
      ],
      [
        "main h2",
        "Compare the brief with initial findings",
        "Review the requirements and any feasibility studies. Keep a note of missing evidence and the next decision.",
      ],
      [
        'main a[href="/enquiries"]',
        "Return to Leads",
        "Use Leads to plan a follow-up. An administrator can convert a confirmed enquiry into a project. Close lost work only once you have the reason.",
      ],
      [
        'main a[href$="/overview"]',
        "Follow the project",
        "This enquiry already has a project. Open the linked record to continue planning with the team.",
      ],
    ],
  },
  "/people/[id]": {
    title: "Account access",
    guide: "people",
    steps: [
      [
        heading,
        "Check the identity",
        "Verify the person and sign-in address before changing access. Company responsibilities and project membership are separate.",
      ],
      [
        "main form input",
        "Review each grant",
        "Check the company roles and each selected project. Preserve the person’s other responsibilities when making a change.",
      ],
      [
        "main form textarea",
        "Explain the change",
        "Give a specific reason before saving. Disabling the account stops future access while retaining the history.",
      ],
      [
        "main section h2",
        "Check access history",
        "Review earlier changes and reasons before granting access again. The last active administrator must remain in place.",
      ],
    ],
  },
  "/performance": {
    title: "Performance",
    guide: "performance",
    steps: [
      [
        heading,
        "Choose a review window",
        "Select a period to compare work across the same dates. A short window is useful for recent issues. Use a longer one to confirm patterns.",
      ],
      [
        "main h2",
        "Check what each measure counts",
        "Read the definitions before comparing results. Rework and changes requested by clients are tracked separately.",
      ],
      [
        "main table thead",
        "Follow a result to the work",
        "Consider overdue work alongside completion volume. Open a person’s details to check the supporting records before reaching conclusions.",
      ],
    ],
  },
  "/insights": {
    title: "Work insights",
    guide: "work-insights",
    steps: [
      [
        heading,
        "Plan the next handoff",
        "Inbox records activity. Here you can find work with no proposed owner, a pending decision or a deadline that needs attention.",
      ],
      [
        "schedule",
        "Read the schedule",
        "Select a segment to see the tasks behind it. No owner proposed means someone still needs to be suggested. Requested dates are separate from confirmed deadlines.",
      ],
      [
        "next-step",
        "Work through the queue",
        "Use the arrows to review suggestions. Follow up reminds the manager about your request. The manager chooses Review assignment to confirm an owner and date. Use Complete task when the work is assigned and ready.",
      ],
      [
        "planner-switch",
        "Check the week",
        "Open Week planner to see confirmed deadlines by person or project. Select a date to see which tasks overlap.",
      ],
      [
        "planner-grid",
        "Check for overlaps",
        "Compare confirmed deadlines within your open work. Select a day to see the tasks behind the count. This is a count of deadlines, not a measure of free hours.",
      ],
      [
        "planner-queue",
        "Try a different day",
        "Try a date compares deadlines without changing the task. Requested dates stay separate until the manager confirms them.",
      ],
      [
        "insight-views",
        "Change the question",
        "Review assignment requests or widen the scope to All open work. Use the project filter and search to narrow the results to one conversation.",
      ],
    ],
  },
  "/automations": {
    title: "Automations",
    guide: "automations",
    steps: [
      [
        heading,
        "Choose the outcome",
        "For a repeated checklist, start with private tasks. For a shared workflow, use a project rule to see how a proposed change would work.",
      ],
      [
        "routines",
        "Create real tasks",
        "My routines holds your saved sequences. On a ready weekly task routine, choose Run now. Review the dates, then choose Create private tasks to add them once.",
      ],
      [
        "routine-templates",
        "Adapt a starting point",
        "Try a product launch, marketing campaign or client handoff. Edit the tasks and dates before saving. Run it when you are ready.",
      ],
      [
        "project-rules",
        "Check a project rule",
        "Choose a project, then Create rule. Test rule shows the sample outcome. Save draft keeps it for review. Project rules do not run in the background.",
      ],
    ],
  },
  "/waiting/automations": {
    title: "My routines",
    guide: "automations",
    steps: [
      [
        heading,
        "Plan repeat work",
        "Start from a template or create a routine. Give each private task a name and a due date relative to the day you run it.",
      ],
      ...rules,
      [
        heading,
        "Run it once",
        "Choose Run now on a saved weekly task routine, review the exact dates and confirm Create private tasks. Check the resulting links before running it again.",
      ],
    ],
  },
  "/help": {
    title: "Help & guides",
    guide: "tours",
    steps: [
      [
        '[aria-label="Search help articles"]',
        "Find a written answer",
        "Search for a short phrase, such as “deliverable revision”. Narrow by topic or audience to focus on instructions for your role.",
      ],
      [
        "tours",
        "Learn on the actual page",
        "Pick a section to open its tour. Use Back and Next or the arrow keys. Escape closes a tour at any time.",
      ],
      [
        '[aria-label="Help article index"]',
        "Choose a guide",
        "Select a title for detailed steps. Copy guide link shares a reference to the article. Sharing a link leaves project permissions unchanged.",
      ],
    ],
  },
  "/profile": {
    title: "Profile",
    guide: "profile",
    steps: [
      [
        "main form",
        "Choose your display name",
        "Save your preferred name here. Your invited sign-in address stays the same. Contact an administrator for access changes.",
      ],
      [
        'main a[href="/trash"]',
        "Recover a task",
        "Open your Trash and use Restore beside a removed task. Check the Cancelled filter in My Tasks if you cancelled it instead.",
      ],
      [
        "profile-theme",
        "Choose a theme",
        "Dark and Light stay fixed. System follows your device. You can also change the theme in Appearance at the top of any page.",
      ],
      [
        "feedback-level",
        "Adjust feedback",
        "Select Full, Reduced or Off under Celebrations. Your device’s reduced motion setting always takes priority.",
      ],
    ],
  },
  "/archive": {
    title: "Archive",
    guide: "archive",
    steps: [
      [
        heading,
        "Find completed work",
        "The archive keeps projects available for reference. Only projects you have access to are visible.",
      ],
      [
        '[aria-label="Search archived projects"]',
        "Locate an earlier record",
        "Search for the project, then open it for the history and files available to you. Operational work stays read-only.",
      ],
    ],
  },
  "/reviews": {
    title: "Reviews",
    guide: "drawings",
    steps: [
      [
        heading,
        "Review assigned deliverables",
        "Open a request and check the project, deliverable number and revision. Compare the exact files before recording a decision.",
      ],
      [
        'main a[href*="drawings"]',
        "Check the release path",
        "Approval applies to the reviewed version only. The project manager releases an approved version to clients.",
      ],
    ],
  },
  "/people": {
    title: "People & access",
    guide: "people",
    steps: [
      [
        heading,
        "Check the invitation",
        "Return here from People & access in the main sidebar. Check the person’s exact email and existing roles before inviting them. Company roles and project assignments are separate.",
      ],
      [
        "main h2",
        "Verify delivery",
        "Check the invitation status. Invitation emailed means Resend accepted the message. If Copy invitation link appears, share it privately with the intended person.",
      ],
    ],
  },
  "/enquiries": {
    title: "Leads & deals",
    guide: "leads",
    steps: [
      [
        heading,
        "Record a lead",
        "Keep enquiries here until they are ready for a project. Check for an existing contact before adding a new one.",
      ],
      [
        "deals",
        "Track deals",
        "Select Deals to see open opportunities in Discussion and Proposal alongside Won deals. Choose Board to compare stages, or All to see the full pipeline.",
      ],
      [
        '[aria-label="Search leads"]',
        "Plan the follow-up",
        "Find the lead, check its latest note and set a next action. For a spreadsheet, inspect the import preview and correct duplicates before confirming.",
      ],
    ],
  },
  "/finance": {
    title: "Commercial history",
    guide: "commercial-history",
    steps: [
      [
        heading,
        "Separate issued and received amounts",
        "Issued invoices show billed amounts. Confirmed receipts show recorded payments. Keep new accounting entries in the external system.",
      ],
      [
        '[aria-label="Financial records"]',
        "Inspect the record",
        "Choose a register and check the period and underlying records before comparing totals. Access depends on your existing grants.",
      ],
    ],
  },
  "/trash": {
    title: "Trash",
    guide: "trash",
    steps: [
      [
        heading,
        "Recover a removed task",
        "Look for the original title and project. If you cancelled the work, check Cancelled in My Tasks instead.",
      ],
      [
        'main article button, [data-tour="empty-trash"]',
        "Restore to its original location",
        "When a removed task appears here, check its project and choose Restore. Restore a parent before its subtasks.",
      ],
    ],
  },
};
const projectTopics: Record<string, [string, string, string]> = {
  onboarding: [
    "Project setup",
    "existing-handover",
    "Check the starting stage and any handover notes. The original account preserves the history while formal approvals and activation remain separate.",
  ],
  overview: [
    "Project overview",
    "projects",
    "Check the current stage and milestones before reviewing what changed. Project updates and released files are shared separately.",
  ],
  drawings: [
    "Deliverables",
    "drawings",
    "Match the number and revision. A designated consultant reviews that exact version, then the manager releases it. A new draft leaves the current release in place.",
  ],
  progress: [
    "Progress",
    "work-insights",
    "Compare completed and open work. Check the weekly trend for recently completed tasks and reopenings. This measures task activity only.",
  ],
  updates: [
    "Updates",
    "updates",
    "Check the latest published update and its date. The manager reviews and publishes information for clients, separately from internal discussions.",
  ],
  timeline: [
    "Timeline",
    "dependencies",
    "Use Schedule for dates and Dependencies for linked work. Choose Date conflicts, then Trace dependencies to inspect the sequence.",
  ],
  documents: [
    "Documents",
    "files",
    "Check each document’s name, date and revision before previewing or downloading the file.",
  ],
  selections: [
    "Selections",
    "materials",
    "Check each option and who can decide. A comment or an acknowledgement leaves the formal decision open.",
  ],
  changes: [
    "Changes",
    "changes",
    "Check what changed, the revision and who has authority to decide. A reply alone does not approve a change.",
  ],
  snags: [
    "Issues",
    "materials",
    "Review the issue and evidence. A manager verifies a reported repair and can reopen work that still needs attention.",
  ],
  permits: [
    "Approvals",
    "materials",
    "Check references and recorded evidence. Confirm actual permission with the authority before relying on it.",
  ],
  finance: [
    "Commercial history",
    "commercial-history",
    "Review the historical record available to you. New billing is handled outside the workspace.",
  ],
  automations: [
    "Project rules",
    "automations",
    "Choose Create rule and a template. Testing shows the sample outcome. Saving a draft leaves the project unchanged.",
  ],
  tasks: [
    "Project tasks",
    "assignment",
    "Check the requested person and date before assigning work. The project manager confirms the official owner and deadline.",
  ],
};
const projectSteps: Record<string, Step[]> = {
  onboarding: [
    [
      'main ol a[href="/people"]',
      "Confirm project responsibilities",
      "Check the main client, consultants and staff. Ask the administrator to correct access before adding sensitive records.",
    ],
    [
      'main ol a[href$="/documents"]',
      "Gather the originals",
      "Attach the agreement and supporting documents. Check each audience before sharing.",
    ],
    [
      directDelivery ? 'main ol a[href$="/overview"]' : 'main ol a[href$="/finance"]',
      directDelivery ? "Activate the project" : "Verify the accepted version",
      directDelivery ? "The assigned project manager can activate this project from Overview when the team is ready." : "For external billing, the administrator confirms clearance against the exact quotation the main client accepted. The assigned manager reviews activation separately.",
    ],
  ],
  overview: [
    [
      "main h1",
      "Read the project summary",
      "Confirm the project name and stage. Review the latest update before opening individual deliverables or decisions.",
    ],
    [
      'main a[aria-label^="Download "]',
      "Use a released deliverable",
      "Check the revision and issue date before downloading. Ask the project manager if the revision you expected is missing.",
    ],
    [
      'main [aria-label^="View photo "]',
      "Inspect a project photo",
      "Choose a thumbnail for a larger view. Compare its date with the latest published update.",
    ],
  ],
  documents: [
    [
      heading,
      "Check the audience",
      "Files inherit project access restrictions. If you need a current deliverable for implementation, confirm its released revision in Deliverables.",
    ],
    [
      'main button[aria-pressed="true"]',
      "Filter the register",
      "Choose a file category to narrow the list. Return to All Files to check other categories before requesting another copy.",
    ],
  ],
  updates: [
    [
      heading,
      "Read the latest report",
      "Use Updates Feed to compare dates, project photos and reported progress. Look for the next milestone or pending decision.",
    ],
    [
      "update-add",
      "Prepare a progress update",
      "Summarise what changed, attach relevant evidence and send it for manager review. Clients see the published update.",
    ],
    [
      "private-note",
      "Keep internal notes separate",
      "Use Private Note for working observations that belong with the team. Check the audience before saving.",
    ],
  ],
  selections: [
    [
      "materials-choices",
      "Compare the options",
      "Check the room, finish and available options. Only the person with decision authority can make the formal selection.",
    ],
    [
      "materials-library",
      "Look up inspiration",
      "Use Reference Library for examples and preferences. Return to Selections to check the recorded decision.",
    ],
  ],
  changes: [
    [
      heading,
      "Review the scope",
      "Check what the request adds or removes and whether it affects the schedule.",
    ],
    [
      'main [aria-label="Request details"]',
      "Check the exact revision",
      directDelivery ? "The main client can accept or decline the scope. Once accepted, the project manager can authorize the work." : "Compare the description, price and time impact with the agreed scope. The manager authorises additional work after the required acceptance and clearance.",
    ],
  ],
  snags: [
    [
      heading,
      "Follow an issue",
      "Use the location and description to identify the issue. Check its assignee and latest repair evidence before following up.",
    ],
    [
      "report-issue",
      "Report the problem clearly",
      "Give one issue per report, describe its exact location, and attach evidence. A manager verifies a submitted repair before closure.",
    ],
  ],
  permits: [
    [
      heading,
      "Read the last observation",
      "Match the external reference, observation date and supporting document. Ask for an updated check if the record is old.",
    ],
    [
      "permit-record",
      "Record a manual check",
      "Copy the observed status and reference from the authority’s record. Attach the source evidence and keep the observation date accurate.",
    ],
  ],
  finance: [
    [
      heading,
      "Review the commercial record",
      "Check the scope revision and recorded amounts separately. Ask the manager about any difference between the agreement and the historical record.",
    ],
  ],
  drawings: [
    [
      '[aria-label="Deliverable view"]',
      "Locate the sheet",
      "Filter by workstream. Switch between Cards and List to find the sheet by title or number.",
    ],
    [
      '[aria-label^="Open deliverable "]',
      "Check the revision",
      "Open the deliverable, then check the revision identifier and release state before downloading. Use the released copy for implementation.",
    ],
  ],
  progress: [
    [
      '[aria-label="History range"]',
      "Choose a time range",
      "Compare the last four or eight weeks. The project percentage counts currently completed tasks, including subtasks.",
    ],
    [
      '[aria-label="Choose a week"]',
      "Inspect a week",
      "Choose a bar to see how many completions were recorded that week. Reopened work counts again if it is completed again.",
    ],
  ],
  timeline: [
    [
      "timeline-stages",
      "Plan tasks by stage",
      "Choose By stage to see the project in order. The assigned manager can add a task within a stage or move existing work. Check Schedule for dates.",
    ],
    [
      "schedule-options",
      "Find a conflict",
      "Start with Schedule. Switch to Dependencies to see linked tasks, then Date conflicts to find work planned before its prerequisites finish.",
    ],
    [
      '[aria-label="Search project planning"]',
      "Follow one handoff",
      "Find a task or person, then use Trace dependencies on linked work. Open the source task to review what needs to finish first.",
    ],
  ],
};
export function chapterFor(path: string, user: UserPrincipal): Chapter {
  const team = isInternal(user);
  const admin = hasCapability(user, "ADMIN");
  const owner = hasCapability(user, "OWNER");
  const project = path.match(/^\/projects\/([^/]+)\/([^/]+)/);
  const projectId = project?.[1];
  const projectTeam =
    projectId &&
    (admin ||
      owner ||
      hasCapability(user, "MANAGER", projectId) ||
      hasCapability(user, "TEAM_MEMBER", projectId));
  if (
    (path === "/performance" && !owner) ||
    (!team &&
      [
        "/insights",
        "/automations",
        "/waiting",
        "/waiting/automations",
        "/trash",
        "/projects/new",
      ].includes(path)) ||
    (project &&
      !projectTeam &&
      ["timeline", "tasks", "progress", "automations", "onboarding"].includes(
        project[2],
      )) ||
    (path.startsWith("/people") && !admin) ||
    (path.startsWith("/enquiries") && !canViewLeadPipeline(user)) ||
    (path === "/finance" && (directDelivery || (!owner && !admin)))
  ) {
    return {
      title: "Workspace access",
      guide: "access",
      steps: [
        [
          "main h1,main [role=alert]",
          "Check your access",
          "If you expected to see this page, ask the administrator to check your invited address and current permissions.",
        ],
      ],
    };
  }
  if (path === "/settings/notifications") return chapters["/notifications"];
  if (path === "/enquiries/new") return chapters[path];
  if (/^\/(people|enquiries)\/[^/]+$/.test(path))
    return chapters[path.replace(/[^/]+$/, "[id]")];
  if (project?.[2] === "materials") project[2] = "selections";
  if (project && Object.hasOwn(projectTopics, project[2])) {
    const [title, guide, body] = projectTopics[project[2]];
    const intro = project[2] === "overview" && !projectTeam;
    return {
      title,
      guide: intro
        ? hasCapability(user, "CONSULTANT", projectId)
          ? "consultant-start"
          : "client-start"
        : guide,
      steps: [
        ['[aria-label="Project sections"]', title, body],
        [
          "project-more",
          "Find specialist tools",
          "Open More for documents, approvals, changes, issues and other records available for this project.",
        ],
        [
          '[aria-label="For your review"]',
          "Check a request",
          "Open the request to see what needs a response. Check the revision and your authority before making a formal decision.",
        ],
        [
          '[aria-label="Project information"]',
          "Check project details",
          "Use the project information alongside the published updates to see who is responsible and which stage is current.",
        ],
        ...(projectTeam && project[2] === "overview" ? [[
          "project-stages",
          "Set the order of work",
          "The assigned manager can choose Add stages or Edit stages to name and reorder stages for this project. Use Tasks by stage to organize the work on the timeline.",
        ] as Step] : []),
        ...(projectTeam ? [clientShare] : []),
        ...(projectSteps[project[2]] || []),
        ...(project[2] === "tasks"
          ? [
              [
                "task-add",
                "Plan several tasks",
                "Add task starts in this project. Press Ctrl + Enter or ⌘ + Enter to save and start another here. Check the person and date for each task.",
              ] as Step,
              ...tasks.slice(1),
            ]
          : project[2] === "automations"
            ? rules
            : []),
      ],
    };
  }
  if (path === "/projects" && !isInternal(user))
    return {
      title: "Your projects",
      guide: user.projectMemberships.some((m) =>
        (m.roles || [m.projectRole]).includes("CONSULTANT"),
      )
        ? "consultant-start"
        : "client-start",
      steps: [
        [
          heading,
          "Open a shared project",
          "Choose a project you have been invited to. Open its overview to see the latest information shared with you.",
        ],
        [
          'main a[href^="/projects/"]',
          "Find the right revision",
          "Check Deliverables for the current release and Updates for news. In a project, choose Tour to learn about the current section.",
        ],
        [
          '[aria-label="Find a project"]',
          "Narrow your list",
          "Find a project by name and star a favourite for your next visit.",
        ],
      ],
    };
  return (
    chapters[path] || {
      title: "Workspace",
      guide: "first-day",
      steps: [
        [
          heading,
          "Start with this page",
          "Review the current section and the actions available to you. The workspace shows options based on your project access.",
        ],
      ],
    }
  );
}
export function isInternal(user: UserPrincipal) {
  return (
    hasCapability(user, "ADMIN") ||
    hasCapability(user, "OWNER") ||
    user.projectMemberships.some((m) =>
      (m.roles || [m.projectRole]).some((r) =>
        ["TEAM_MEMBER", "STAFF", "MANAGER"].includes(r || ""),
      ),
    )
  );
}
export function tourRoutes(user: UserPrincipal) {
  const team = isInternal(user);
  return [
    ...(team ? ["/overview", "/waiting"] : []),
    "/projects",
    "/notifications",
    ...(team ? ["/insights", "/automations", "/waiting/automations"] : []),
    ...(!team &&
    user.projectMemberships.some((m) =>
      (m.roles || [m.projectRole]).includes("CONSULTANT"),
    )
      ? ["/reviews"]
      : []),
    "/profile",
    "/archive",
    ...(team ? ["/trash"] : []),
    ...(canViewLeadPipeline(user) ? ["/enquiries"] : []),
    ...(hasCapability(user, "ADMIN") ? ["/people", "/projects/new"] : []),
    ...(hasCapability(user, "OWNER") ? ["/performance"] : []),
    ...(!directDelivery && (hasCapability(user, "OWNER") || hasCapability(user, "ADMIN"))
      ? ["/finance"]
      : []),
    "/help",
  ];
}
