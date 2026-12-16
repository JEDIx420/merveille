import {
  AlarmClock,
  ClipboardList,
  FileStack,
  FolderSync,
  HardHat,
  House,
  SwatchBook,
  ListChecks,
  Ruler,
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
  icon: typeof Ruler;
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
    id: "site-visit",
    name: "Site visit",
    icon: HardHat,
    description: "From site notes to follow-up",
    definition: privateSet([
      ["Check the latest drawings before the visit", 0],
      ["Record site photos and measurements", 1],
      ["List changes for the project manager", 2],
    ]),
  },
  {
    id: "drawing-package",
    name: "Drawing package",
    icon: FileStack,
    description: "Prepare a revision for review",
    definition: privateSet([
      ["Check dimensions against the site notes", 0],
      ["Update revision numbers and sheet index", 1],
      ["Prepare the consultant review set", 1],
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
    id: "courtyard-house",
    name: "Courtyard House",
    icon: House,
    description: "Plan a courtyard layout",
    definition: privateSet([
      ["Confirm the site dimensions", 0],
      ["Sketch two courtyard layout options", 1],
      ["Check daylight in the adjoining rooms", 2],
    ]),
  },
  {
    id: "studio-interiors",
    name: "Studio Interiors",
    icon: SwatchBook,
    description: "Organise material selections",
    definition: privateSet([
      ["Compare timber and stone samples", 0],
      ["Prepare the materials board", 1],
      ["Record the selected finishes", 2],
    ]),
  },
  {
    id: "site-handover",
    name: "Site Handover",
    icon: ListChecks,
    description: "Check the site and records",
    definition: privateSet([
      ["Photograph open site issues", 0],
      ["Verify repairs against the issue list", 1],
      ["Collect the released drawing register", 2],
    ]),
  },
];
const weekly = {
  ...ruleTemplates[0],
  id: "weekly-review",
  icon: Ruler,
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
    DRAWING_RELEASED: "A drawing is released",
    TASK_COMPLETED: "A task is completed",
    DUE_SOON: "A task is due in two days",
    OVERDUE: "A task is overdue",
  }[definition.trigger];
  return definition.condition.label
    ? label + " · " + definition.condition.label
    : label;
}
