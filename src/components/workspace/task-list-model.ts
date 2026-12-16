import { formatBusinessDate } from "@/shared/config";
import {
  taskPresentation,
  priorityOrder,
  type AssignmentPresentation,
} from "@/shared/task-presentation";

/** Selection follows rendered group order, including the visible portion of a grouped list. */
export function visibleGroupTasks<T>(
  groups: ReadonlyMap<string, T[]>,
  collapsed: readonly string[],
): T[] {
  return Array.from(groups).flatMap(([name, rows]) =>
    collapsed.includes(name) ? [] : rows,
  );
}

export function matchesTaskFilter(
  task: AssignmentPresentation & { allowedActions?: { assign?: boolean } },
  filter: string,
  today: string,
) {
  const { status, dueDate } = task;
  if (filter === "CANCELLED") return status === "CANCELLED";
  if (status === "CANCELLED") return false;
  if (filter === "ALL") return true;
  if (filter === "COMPLETED") return status === "COMPLETED";
  if (status === "COMPLETED") return false;
  if (filter === "REVIEW")
    return status === "PENDING_ASSIGNMENT" && !!task.allowedActions?.assign;
  if (filter === "OPEN") return true;
  // A proposed date can be shown on the calendar but is not a confirmed deadline.
  if (!dueDate) return false;
  if (filter === "TODAY") return dueDate === today;
  if (filter === "OVERDUE") return dueDate < today;
  return filter === "UPCOMING" && dueDate > today;
}

export function assignmentLine(task: AssignmentPresentation): string {
  const { date, dateRequested, requested } = taskPresentation(task);
  if (!requested) return "";
  const reviewer = task.managerName || "The project manager";
  const dateText = date ? formatBusinessDate(date) : "";
  if (!task.proposedAssigneeName) {
    return [
      reviewer + " needs to choose an owner.",
      dateText && (dateRequested ? "Requested for " : "Due ") + dateText + ".",
    ]
      .filter(Boolean)
      .join(" ");
  }
  const person = task.proposedAssigneeName;
  const due = date ? (dateRequested ? " for " : ", due ") + dateText : "";
  if (person === task.managerName)
    return "Awaiting " + person + "’s confirmation" + due + ".";
  return person + " requested" + due + ". " + reviewer + " to confirm.";
}

export const sortColumns = [
  ["TITLE", "Task name", "A to Z", "Z to A"],
  ["ASSIGNEE", "Assignee", "A to Z", "Z to A"],
  ["DUE", "Due date", "Earliest first", "Latest first"],
  ["PRIORITY", "Priority", "Urgent first", "Low first"],
  ["STATUS", "Status", "A to Z", "Z to A"],
] as const;

type Sortable = AssignmentPresentation & {
  title: string;
  priority?: string;
};
const natural = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
/** Sort the same labels the list shows. Keep blank cells last in either direction. */
export function taskComparator(key: string, reverse: boolean) {
  const direction = reverse ? -1 : 1;
  return (a: Sortable, b: Sortable) => {
    if (key === "TITLE") return direction * natural.compare(a.title, b.title);
    if (key === "PRIORITY")
      return (
        direction *
        ((priorityOrder[a.priority || "MEDIUM"] ?? priorityOrder.MEDIUM) -
          (priorityOrder[b.priority || "MEDIUM"] ?? priorityOrder.MEDIUM))
      );
    const left = taskPresentation(a),
      right = taskPresentation(b);
    if (key === "STATUS")
      return direction * natural.compare(left.status, right.status);
    const x =
      key === "ASSIGNEE"
        ? left.person === "No person selected"
          ? null
          : left.person
        : left.date;
    const y =
      key === "ASSIGNEE"
        ? right.person === "No person selected"
          ? null
          : right.person
        : right.date;
    return x && y ? direction * natural.compare(x, y) : Number(!x) - Number(!y);
  };
}

/** Never merge distinct projects sharing a display name, or count a proposed date as late. */
export function taskGroup(
  task: AssignmentPresentation & { projectId?: string; priority?: string },
  group: string,
  today: string,
): string {
  switch (group) {
    case "PROJECT":
      return task.projectId ? "project:" + task.projectId : "private";
    case "STATUS":
      return taskPresentation(task).status;
    case "PRIORITY":
      return (task.priority || "MEDIUM").toLowerCase();
    case "ASSIGNEE":
      return taskPresentation(task).person;
    case "DUE":
      if (taskPresentation(task).dateRequested) return "Requested dates";
      if (!task.dueDate) return "No due date";
      if (task.status === "COMPLETED" || task.status === "CANCELLED")
        return "Closed";
      if (task.dueDate < today) return "Overdue";
      return task.dueDate === today ? "Today" : "Upcoming";
    default:
      return "";
  }
}
