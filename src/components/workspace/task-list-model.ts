import { formatBusinessDate } from "@/shared/config";
import {
  taskPresentation,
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
