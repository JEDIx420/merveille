import { priorityOrder, taskPresentation, type AssignmentPresentation } from "./task-presentation";

/** Input is the existing authorized MY_WORK response, never an organization-wide forecast. */
export type InsightTask = AssignmentPresentation & {
  id: string;
  scope: "PROJECT" | "PERSONAL";
  title: string;
  description?: string | null;
  blockerReason?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  projectCode?: string | null;
  parentTitle?: string | null;
  priority?: string;
  waitingDependencies?: number;
  unblocksCount?: number;
  plannedStartDate?: string | null;
  isMilestone?: boolean;
  reminderToday?: boolean;
  allowedActions?: Record<string, boolean>;
};
export type InsightView = "ATTENTION" | "OVERDUE" | "REVIEW" | "WEEK" | "BLOCKED" | "UNSCHEDULED" | "DEPENDENCIES" | "ALL";
const closed = new Set(["COMPLETED", "CANCELLED", "PROMOTED"]);
export function addCalendarDays(day: string, count: number) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}
export function taskInsight(task: InsightTask, today: string) {
  const pending = task.status === "PENDING_ASSIGNMENT";
  const overdue = !closed.has(task.status) && !pending && !!task.dueDate && task.dueDate < today;
  const presentation = taskPresentation(task);
  const daysLate = overdue
    ? Math.round((Date.parse(today + "T12:00:00Z") - Date.parse(task.dueDate + "T12:00:00Z")) / 86400000)
    : 0;
  const review = pending && !!task.allowedActions?.assign;
  const follow = pending && !review && !task.reminderToday && !!task.allowedActions?.followUp;
  const complete = !pending && !closed.has(task.status) && !task.waitingDependencies &&
    (task.scope === "PERSONAL" || !!task.allowedActions?.complete);
  const reason = pending
    ? review
      ? `Confirm ${presentation.person === "No person selected" ? "a person" : presentation.person} and a deadline before work starts.`
      : task.managerName && task.managerName === task.proposedAssigneeName
        ? `Awaiting confirmation from ${task.managerName}.`
        : `Waiting for ${task.managerName || "the project manager"} to confirm ${presentation.person === "No person selected" ? "a person" : presentation.person}.`
    : task.waitingDependencies
      ? `Waiting for ${task.waitingDependencies} prerequisite ${task.waitingDependencies === 1 ? "task" : "tasks"}. Open dependencies to inspect the order of work.`
    : task.status === "BLOCKED"
      ? task.blockerReason?.trim()
        ? `Blocked: ${task.blockerReason.replace(/\s+/g, " ").trim()}`
        : "Blocked work needs an update on what is preventing progress."
      : overdue
        ? `${daysLate} ${daysLate === 1 ? "day" : "days"} overdue. Update progress or discuss the deadline.`
        : task.dueDate === today
          ? "Due today. Check progress and finish the remaining work."
          : !task.dueDate
            ? task.scope === "PERSONAL"
              ? "No date yet. Choose a due date when you are ready to plan this work."
              : "No confirmed deadline. Discuss the schedule with the project manager."
            : "Upcoming work. Review the details before its due date.";
  return {
    ...presentation,
    pending,
    overdue,
    daysLate,
    review,
    reason,
    follow,
    complete,
    action: review ? "Review assignment" : follow ? "Follow up" : task.waitingDependencies ? "Review prerequisites" : task.status === "BLOCKED" ? "Review blocker" : complete ? "Complete task" : "Open task",
    target: review ? "ASSIGN" : follow ? "FOLLOW_UP" :
      complete && task.status !== "BLOCKED" ? (task.scope === "PERSONAL" ? "COMPLETED" : "COMPLETE") : undefined,
    description: task.description?.replace(/\s+/g, " ").trim() || null,
  };
}
export function buildWorkInsights(tasks: InsightTask[], today: string) {
  const open = tasks.filter((task) => !closed.has(task.status));
  const details = new Map(open.map(task => [task, taskInsight(task, today)]));
  const weekEnd = addCalendarDays(today, 6);
  const matches = (task: InsightTask, view: InsightView) => {
    const insight = details.get(task)!;
    switch (view) {
      case "ATTENTION": return !!task.waitingDependencies || !!task.unblocksCount || insight.overdue || insight.pending || task.status === "BLOCKED" || task.dueDate === today;
      case "OVERDUE": return insight.overdue;
      case "REVIEW": return insight.pending;
      case "WEEK": return !insight.pending && !!task.dueDate && task.dueDate >= today && task.dueDate <= weekEnd;
      case "BLOCKED": return task.status === "BLOCKED";
      case "UNSCHEDULED": return !insight.pending && !task.dueDate;
      case "DEPENDENCIES": return !!task.waitingDependencies || !!task.unblocksCount;
      case "ALL": return true;
    }
  };
  const attentionRank = (task: InsightTask) => {
    const i = details.get(task)!;
    return i.overdue ? 0 : task.status === "BLOCKED" ? 1 : task.dueDate === today ? 2
      : task.unblocksCount && !task.waitingDependencies && !i.pending ? 3
      : i.review ? 4 : i.pending ? 5 : 6;
  };
  const sorted = [...open].sort((a, b) => attentionRank(a) - attentionRank(b)
    || Number(pastRequest(b, today)) - Number(pastRequest(a, today))
    || (priorityOrder[a.priority || "MEDIUM"] ?? 2) - (priorityOrder[b.priority || "MEDIUM"] ?? 2)
    || (a.dueDate || "9999").localeCompare(b.dueDate || "9999")
    || a.title.localeCompare(b.title));
  const views = Object.fromEntries(
    (["ATTENTION", "OVERDUE", "REVIEW", "WEEK", "BLOCKED", "UNSCHEDULED", "DEPENDENCIES", "ALL"] as InsightView[])
      .map(view => [view, sorted.filter(task => matches(task, view))]),
  ) as Record<InsightView, InsightTask[]>;
  const days = Array.from({ length: 7 }, (_, n) => {
    const date = addCalendarDays(today, n);
    return { date, tasks: views.WEEK.filter(task => task.dueDate === date) };
  });
  const groups = new Map<string, { id: string; name: string; code: string; tasks: InsightTask[]; overdue: number; blocked: number; pending: number }>();
  for (const task of sorted) {
    const id = task.projectId || "PERSONAL";
    const group = groups.get(id) || { id, name: task.projectName || "Private tasks", code: task.projectCode || "Personal", tasks: [], overdue: 0, blocked: 0, pending: 0 };
    group.tasks.push(task);
    const i = details.get(task)!;
    if (i.overdue) group.overdue++;
    if (i.pending) group.pending++;
    if (task.status === "BLOCKED") group.blocked++;
    groups.set(id, group);
  }
  return { open: sorted, views, days, projects: [...groups.values()] };
}

/** Group the authorized, filtered set once. A task with several risks gets one row.
 * Keep manager decisions separated by project even if people share a display name. */
export function decisionGroups(tasks: InsightTask[], today: string) {
  type Group = { key: string; title: string; tasks: InsightTask[]; needsOwner: number };
  const groups = new Map<string, Group>();
  for (const task of tasks) {
    const detail = taskInsight(task, today);
    let title: string;
    let key: string | undefined;
    if (detail.pending) {
      title = detail.review ? "Confirm assignments" : `Waiting for ${task.managerName || "the project manager"}`;
      key = JSON.stringify([task.projectId, detail.review, task.managerName]);
    } else if (detail.overdue) title = "Overdue";
    else if (task.status === "BLOCKED") title = "Resolve a blocker";
    else if (task.waitingDependencies) title = "Waiting for prerequisites";
    else if (task.unblocksCount) title = "Work that unlocks progress";
    else if (task.dueDate === today) title = "Due today";
    else if (!task.dueDate) title = "Choose a date";
    else title = "Upcoming deadlines";

    key ??= title;
    const group: Group = groups.get(key) || { key, title, tasks: [], needsOwner: 0 };
    group.tasks.push(task);
    if (detail.pending && !task.proposedAssigneeName) group.needsOwner++;
    groups.set(key, group);
  }
  return Array.from(groups.values());
}

/** Schedule segments form a partition. In particular, a proposed date never fills a confirmed slot. */
export const scheduleLabels = {
  DATED: "Confirmed dates",
  UNDATED: "No date yet",
  PROPOSED: "Owner requested",
  MISSING: "No owner proposed",
};
export type ScheduleKey = keyof typeof scheduleLabels;
export function scheduleKey(task: InsightTask): ScheduleKey {
  if (task.status === "PENDING_ASSIGNMENT")
    return task.proposedAssigneeName ? "PROPOSED" : "MISSING";
  return task.dueDate ? "DATED" : "UNDATED";
}
export function scheduleCounts(open: InsightTask[]) {
  const counts = { DATED: 0, UNDATED: 0, PROPOSED: 0, MISSING: 0 };
  for (const task of open) counts[scheduleKey(task)]++;
  return counts;
}

export function pastRequest(task: InsightTask, today: string) {
  return task.status === "PENDING_ASSIGNMENT" && !!task.proposedDueDate && task.proposedDueDate < today;
}
