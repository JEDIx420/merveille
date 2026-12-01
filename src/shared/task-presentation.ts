/** Presentation never promotes a requested person/date into an official assignment. */
export type AssignmentPresentation = {
  status: string;
  assigneeName?: string | null;
  assigneeId?: string | null;
  proposedAssigneeName?: string | null;
  proposedAssigneeId?: string | null;
  dueDate?: string | null;
  proposedDueDate?: string | null;
  managerName?: string | null;
};
export function taskPresentation(task: AssignmentPresentation) {
  const requested = task.status === "PENDING_ASSIGNMENT";
  return {
    requested,
    person:
      task.assigneeName && task.assigneeName !== "Unassigned"
        ? task.assigneeName
        : requested && task.proposedAssigneeName
          ? task.proposedAssigneeName
          : "No person selected",
    date: task.dueDate || (requested ? task.proposedDueDate : null),
    dateRequested: !task.dueDate && requested && !!task.proposedDueDate,
    status: requested
      ? task.proposedAssigneeId
        ? "Awaiting confirmation"
        : "Needs a person"
      : task.status === "TODO"
        ? "To do"
        : task.status.replaceAll("_", " ").toLowerCase(),
  };
}
export const priorityOrder: Record<string, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};
