import type { TaskRef } from "./task-panel";

export type WorkResult = {
  id: string;
  name: string;
  detail: string;
  status?: string;
  assigneeId?: string | null;
  dueDate?: string | null;
} & ({ task: TaskRef; url?: never } | { url: string; task?: never });

export type SearchScope = "All" | "Projects" | "Tasks" | "Assigned to me" | "Due today" | "Overdue" | "Completed";

// Search only within the already-authorized response. Proposed owners and
// requested dates must never turn into official assignments or deadlines.
export function narrowWork(items: WorkResult[], scope: SearchScope, userId: string, today: string) {
  if (scope === "All") return items;
  return items.filter((item) => {
    if (scope === "Projects") return !item.task;
    if (!item.task) return false;
    if (scope === "Tasks") return true;
    if (scope === "Completed") return item.status === "COMPLETED";
    if (["CANCELLED", "COMPLETED", "PENDING_ASSIGNMENT"].includes(item.status || "")) return false;
    if (scope === "Assigned to me") return !!userId && item.assigneeId === userId;
    if (!item.dueDate) return false;
    return scope === "Due today" ? item.dueDate === today : item.dueDate < today;
  });
}

export function findWork(items: WorkResult[], query: string, limit = 12) {
  const term = query.toLowerCase().trim();
  const matches = items.flatMap((item) => {
    const name = item.name.toLowerCase();
    const detail = item.detail.toLowerCase();
    const score = !term
      ? 0
      : name === term
        ? 5
        : !item.task && detail === term
          ? 4
          : name.startsWith(term)
            ? 3
            : name.includes(term)
              ? 2
              : (name + " " + detail).includes(term)
                ? 1
                : -1;
    return score < 0 ? [] : [{ item, score }];
  });
  matches.sort((a, b) => b.score - a.score);
  // Reserve room for both kinds when browsing. A search always prioritises exact hits.
  const top = matches.slice(0, limit);
  if (!term && top.length === limit) {
    const tasks = matches.filter((m) => m.item.task);
    const projects = matches.filter((m) => !m.item.task);
    const slots = Math.min(projects.length, Math.max(limit / 2, limit - tasks.length));
    top.splice(
      0,
      limit,
      ...projects.slice(0, slots),
      ...tasks.slice(0, limit - slots),
    );
  }
  const firstIsTask = !!top[0]?.item.task;
  return {
    count: matches.length,
    rows: top
      .map((m) => m.item)
      .sort(
        (a, b) =>
          Number(!!b.task === firstIsTask) - Number(!!a.task === firstIsTask),
      ),
  };
}
