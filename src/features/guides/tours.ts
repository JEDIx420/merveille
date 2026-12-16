import { hasCapability, type UserPrincipal } from "@/server/auth/principal";

export type Step = [target: string, title: string, body: string];
type Chapter = { title: string; guide: string; steps: Step[] };
const heading = "main h1";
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
    "List shows people and dates together. Board groups work by state. Calendar shows when dated work falls. Switching views keeps the same tasks.",
  ],
  [
    "task-filters",
    "Find today’s priorities",
    "Start with Today or Overdue. Return to All to include undated work. A requested date only becomes a deadline once the project manager confirms it.",
  ],
  [
    "task-tools",
    "Keep a useful setup",
    "Search by task name. Narrow results with Filters, click a column heading to sort, or group by project from Display. Pin a saved view for quick access.",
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
        "announce",
        "Reach the team",
        "Open Announcements to read studio news. If you can draft, New team announcement opens with Team only selected. You can save without choosing a project.",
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
        '[aria-label="Search Inbox"]',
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
        "Choose Overdue, Next 7 days or No deadline. Combine the summary with a stage, then open a project to review the tasks behind the dates.",
      ],
      [
        '[aria-label="Search projects"]',
        "Find a project",
        "Search by name or code. Use Filters for status, category or archived projects. Clear the filters if a project seems to be missing.",
      ],
      [
        '[aria-label="Project views"]',
        "Pick a layout",
        "Board groups projects by architectural stage. List makes it easy to scan a larger portfolio. Cards keep more context beside each project.",
      ],
      [
        "project-card",
        "Go inside a project",
        "Open a project for its working tabs. Use the star to keep it close by. Inside, choose Ask help → Tour this page for a tour of that section.",
      ],
      [
        'main a[href="/projects/new"]',
        "Start a draft",
        "Choose Add project, enter the name and select the responsible manager. Existing work has a separate handover path. A draft leaves formal approvals for later.",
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
        "Use the arrows to move between suggestions. Open the request to check the person and date. Only the assigned project manager can confirm them.",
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
        "Try a studio example for a house, interiors or a site handover. Edit the tasks and dates before saving. Run it when you are ready.",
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
        "Search for a short phrase, such as “drawing revision”. Narrow by topic or audience to focus on instructions for your role.",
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
        "main select",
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
        "Review assigned drawings",
        "Open a request and check the project, drawing number and revision. Compare the exact files before recording a decision.",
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
        "Invite one person at their exact email address. Check their existing grants before changing roles. A company role and a project assignment are separate.",
      ],
      [
        "main h2",
        "Verify delivery",
        "Check the invitation status. If Copy invitation link appears, share that link privately with the intended person. Copying alone does not send an email.",
      ],
    ],
  },
  "/enquiries": {
    title: "Leads",
    guide: "leads",
    steps: [
      [
        heading,
        "Record a lead",
        "Keep enquiries here until they are ready for a project. Check for an existing contact before adding a new one.",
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
  overview: [
    "Project overview",
    "projects",
    "Check the current stage and milestones before reviewing what changed. Project updates and released files are shared separately.",
  ],
  drawings: [
    "Drawings",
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
    "Materials",
    "materials",
    "Check each option and who can decide. A comment or an acknowledgement leaves the formal decision open.",
  ],
  changes: [
    "Changes",
    "changes",
    "Check what changed, the revision and who has authority to decide. A reply alone does not approve a change.",
  ],
  snags: [
    "Site issues",
    "materials",
    "Review the issue and evidence. A manager verifies a reported repair and can reopen work that still needs attention.",
  ],
  permits: [
    "Permits",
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
  drawings: [
    [
      '[aria-label="Drawing view"]',
      "Locate the sheet",
      "Filter by discipline. Switch between Cards and List to find the sheet by title or number.",
    ],
    [
      '[aria-label^="Open drawing "]',
      "Check the revision",
      "Open the drawing, then check the revision identifier and release state before downloading. Use the released copy for site work.",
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
  const project = path.match(/^\/projects\/([^/]+)\/([^/]+)/);
  if (project && projectTopics[project[2]]) {
    const [title, guide, body] = projectTopics[project[2]];
    return {
      title,
      guide,
      steps: [
        ['[aria-label="Project sections"]', title, body],
        [
          "project-more",
          "Find specialist tools",
          "Open More for documents, permits, changes, site issues and other records available for this project.",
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
          "Check Drawings for the current release and Updates for news. In a project, choose Ask help to learn about the current section.",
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
    ...(team &&
    (user.intakeAccess ||
      hasCapability(user, "OWNER") ||
      hasCapability(user, "ADMIN"))
      ? ["/enquiries"]
      : []),
    ...(hasCapability(user, "ADMIN") ? ["/people"] : []),
    ...(hasCapability(user, "OWNER") || hasCapability(user, "ADMIN")
      ? ["/finance"]
      : []),
    "/help",
  ];
}
