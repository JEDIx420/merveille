import { addCalendarDays, type InsightTask } from "./work-insights";

/** A projection of the viewer's authorized open work. One deadline = one task,
 * even if the task runs over several days. Requested dates never fill a slot. */
export type PlannerGroup = "person" | "project";

function groupKey(task: InsightTask, group: PlannerGroup, viewer: string) {
  if (group === "person") return task.scope === "PERSONAL" ? viewer : task.assigneeId;
  return task.scope === "PERSONAL" ? "PERSONAL" : task.projectId;
}

function deadline(task: InsightTask) {
  return task.status === "PENDING_ASSIGNMENT" ? null : task.dueDate;
}

type PlannerRow = {
  key: string;
  name: string;
  tasks: InsightTask[];
  cells: InsightTask[][];
};

export function weekPlan(
  open: InsightTask[],
  today: string,
  start: string,
  group: PlannerGroup,
  viewer: string,
) {
  const dates = Array.from({ length: 7 }, (_, index) => addCalendarDays(start, index));
  const rows = new Map<string, PlannerRow>();
  const week: InsightTask[] = [];
  const overdue: InsightTask[] = [];
  const requests: InsightTask[] = [];
  const undated: InsightTask[] = [];
  let next = "",
    previous = "";
  for (const task of open) {
    const date = deadline(task);
    if (!date) {
      (task.status === "PENDING_ASSIGNMENT" ? requests : undated).push(task);
      continue;
    }
    if (date < today) overdue.push(task);
    if (date > dates[6] && (!next || next > date)) next = date;
    if (date < start && previous < date) previous = date;
    const index = dates.indexOf(date);
    if (index < 0) continue;
    week.push(task);
    const key = groupKey(task, group, viewer) || "";
    const row: PlannerRow = rows.get(key) || {
      key,
      name:
        group === "person"
          ? key === viewer
            ? "You"
            : key
              ? task.assigneeName || "Assigned person"
              : "No assigned owner"
          : task.scope === "PERSONAL"
            ? "Private tasks"
            : task.projectName || "Project",
      cells: dates.map(() => []),
      tasks: [],
    };
    row.cells[index].push(task);
    row.tasks.push(task);
    rows.set(key, row);
  }

  const groups = [...rows.values()].sort(
    (a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name),
  );
  const overlaps = groups.flatMap((row) => row.cells.filter((cell) => cell.length > 1).flat());
  return { dates, groups, next, previous, queues: { week, overlaps, requests, undated, overdue } };
}

/** What-if comparison only. No age, performance, availability or effort is inferred.
 * Exclude the selected record from its current slot when comparing dates. */
export function compareDate(open: InsightTask[], task: InsightTask, date: string, viewer: string) {
  const pending = task.status === "PENDING_ASSIGNMENT";
  const person = pending ? task.proposedAssigneeId : groupKey(task, "person", viewer);
  const project = groupKey(task, "project", viewer);
  const other = open.filter((t) => !(task.scope === t.scope && task.id === t.id) && deadline(t) === date);
  const samePerson = other.filter((t) => person && groupKey(t, "person", viewer) === person);
  const sameProject = other.filter((t) => project && groupKey(t, "project", viewer) === project);
  return {
    person: !person
      ? null
      : person === viewer
        ? "You"
        : pending
          ? task.proposedAssigneeName
          : task.assigneeName,
    samePerson,
    sameProject,
    other,
  };
}

/** Offer a day in this same window only when it would remove an overlap.
 * Count the requested person's deadlines first, falling back to the project
 * when no person has been proposed. Do not assume working days or hours. */
export function compareWeek(open: InsightTask[], task: InsightTask, dates: string[], viewer: string) {
  const entries = dates.map((date) => {
    const comparison = compareDate(open, task, date, viewer);
    return {
      date,
      ...comparison,
      count: comparison.person ? comparison.samePerson.length : comparison.sameProject.length,
    };
  });
  const lightest = [...entries].sort((a, b) => a.count - b.count || a.other.length - b.other.length)[0];
  return { entries, lightest };
}
