import {
  AlarmClock,
  ClipboardList,
  FileStack,
  FolderSync,
  CircleDot,
  LayoutDashboard,
  SwatchBook,
  ListChecks,
  Workflow,
  Tags,
  TimerReset,
} from "lucide-react";
import { formatBusinessDate } from "@/shared/config";
import {
  ruleTemplates,
  type RuleDefinition,
} from "@/shared/studio/definitions";

type Action = RuleDefinition["actions"][number];
export type RoutineTemplate = {
  id: string;
  name: string;
  description: string;
  definition: RuleDefinition;
  icon: typeof Workflow;
};

const privateSet = (tasks: [string, number][]): RuleDefinition => ({
  ...ruleTemplates[0].definition,
  actions: tasks.map(([title, dueDays]) => ({
    type: "CREATE_TASK",
    title,
    dueDays,
  })),
});

// Each starter is a complete, editable definition under the same three-action limit as saved rules.
export const privateStarters: RoutineTemplate[] = [
  {
    id: "team-kickoff",
    name: "Team kickoff",
    icon: CircleDot,
    description: "Set goals and assign next steps",
    definition: privateSet([
      ["Share the agenda and goals", 0],
      ["Capture decisions and open questions", 1],
      ["Assign owners and due dates", 2],
    ]),
  },
  {
    id: "content-review",
    name: "Content review",
    icon: FileStack,
    description: "Prepare a revision for review",
    definition: privateSet([
      ["Compare the draft with the brief", 0],
      ["Check links and proofread the copy", 1],
      ["Share the draft with reviewers", 1],
    ]),
  },
  {
    id: "client-meeting",
    name: "Client meeting",
    icon: ClipboardList,
    description: "Plan the agenda and next steps",
    definition: privateSet([
      ["Prepare options for the client meeting", 0],
      ["Summarise decisions and open questions", 1],
    ]),
  },
];

export const studioExamples: RoutineTemplate[] = [
  {
    id: "product-launch",
    name: "Product launch",
    icon: LayoutDashboard,
    description: "Coordinate the release",
    definition: privateSet([
      ["Agree on release criteria", 0],
      ["Review the launch checklist", 1],
      ["Share the release notes", 2],
    ]),
  },
  {
    id: "campaign",
    name: "Marketing campaign",
    icon: SwatchBook,
    description: "Plan a campaign with your team",
    definition: privateSet([
      ["Define an audience and a goal", 0],
      ["Draft the campaign brief", 1],
      ["Schedule the first post", 2],
    ]),
  },
  {
    id: "delivery",
    name: "Client handoff",
    icon: ListChecks,
    description: "Wrap up a project",
    definition: privateSet([
      ["Resolve outstanding issues", 0],
      ["Confirm the final versions", 1],
      ["Share the handoff checklist", 2],
    ]),
  },
];
const weekly = {
  ...ruleTemplates[0],
  id: "weekly-review",
  icon: Workflow,
  description: "One review task, due in two days",
};
const eventStarters: RoutineTemplate[] = [
  {
    ...ruleTemplates[1],
    id: "reminder",
    icon: AlarmClock,
    description: "Remind the owner two days before a deadline",
  },
  {
    ...ruleTemplates[2],
    id: "handoff",
    icon: FolderSync,
    description: "Prepare a review after a coordination task closes",
  },
  {
    id: "attention",
    name: "Flag overdue work",
    icon: Tags,
    description: "Mark overdue tasks as Needs attention",
    definition: {
      ...weekly.definition,
      trigger: "OVERDUE",
      actions: [
        {
          type: "LABEL",
          title: "Flag overdue work",
          label: "Needs attention",
          dueDays: 0,
        },
      ],
    },
  },
];

export const projectTemplates: RoutineTemplate[] = [
  eventStarters[0],
  {
    ...ruleTemplates[3],
    id: "release",
    icon: TimerReset,
    description: "Remind a teammate to prepare a client update",
  },
  eventStarters[1],
  eventStarters[2],
  weekly,
];
export const privateTemplates = [
  ...privateStarters,
  weekly,
  ...studioExamples,
  ...eventStarters,
];

export function manualEligible(definition: RuleDefinition, actorId?: string) {
  return (
    definition.trigger === "WEEKLY" &&
    definition.actions.every(
      (a) =>
        a.type === "CREATE_TASK" && (!a.assigneeId || a.assigneeId === actorId),
    )
  );
}
export function dueLabel(days: number, now = new Date()) {
  if (!Number.isInteger(days) || days < 0 || days > 90)
    return "Choose 0–90 days";
  const due = new Date(now);
  due.setUTCDate(due.getUTCDate() + days);
  return "Due " + formatBusinessDate(due);
}
export function describeAction(
  action: Action,
  members: { id: string; name: string }[],
  project: boolean,
) {
  if (action.type === "LABEL") return "Apply label to the matching task";
  const who = !project
    ? "You"
    : action.assigneeId
      ? members.find((m) => m.id === action.assigneeId)?.name ||
        "Check project member"
      : action.type === "CREATE_TASK"
        ? "Choose a teammate"
        : "Task owner or rule author";
  if (action.type === "REMIND") return "Reminder · " + who;
  const days = action.dueDays;
  return (
    who +
    " · " +
    (days === 0
      ? "Due the same day"
      : days === 1
        ? "Due the next day"
        : "Due in " + days + " days")
  );
}

export function triggerLabel(definition: RuleDefinition) {
  const day = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ][definition.weekday];
  const label = {
    WEEKLY:
      "Every " +
      day +
      " at " +
      String(definition.hour).padStart(2, "0") +
      ":00 IST",
    DRAWING_RELEASED: "A deliverable is released",
    TASK_COMPLETED: "A task is completed",
    DUE_SOON: "A task is due in two days",
    OVERDUE: "A task is overdue",
  }[definition.trigger];
  return definition.condition.label
    ? label + " · " + definition.condition.label
    : label;
}
