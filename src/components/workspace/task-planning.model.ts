import { addCalendarDays } from "@/shared/work-insights";

export interface PlanTask {
  stage_id?: string | null;
  id: string;
  title: string;
  status: string;
  planned_start_date: string | null;
  effective_due_date: string | null;
  proposed_due_date: string | null;
  assignee_name: string | null;
  proposed_assignee_name: string | null;
  is_milestone: number;
  revision: number;
  waiting_count: number;
  unblocks_count: number;
}
export interface Edge {
  id: string;
  task_id: string;
  depends_on_task_id: string;
  predecessor_title: string;
  predecessor_status: string;
  predecessor_trashed: number | null;
  task_title: string;
  task_trashed: number | null;
}
export interface Plan {
  stages?: import("@/shared/project-onboarding").ProjectStage[];
  currentStage?: string;
  tasks: PlanTask[];
  dependencies: Edge[];
  canManage: boolean;
  archived: boolean;
  truncated: boolean;
}

const closed = (t: PlanTask) => t.status === "COMPLETED" || t.status === "CANCELLED";
export function confirmed(t: PlanTask) {
  return t.status === "PENDING_ASSIGNMENT" ? null : t.effective_due_date;
}
export function schedule(plan: Plan) {
  const open = plan.tasks.filter((t) => !closed(t));
  const byId = new Map(open.map((t) => [t.id, t]));
  const before = new Map<string, Edge[]>();
  const after = new Map<string, Edge[]>();
  const conflicts = new Set<string>();
  for (const edge of plan.dependencies) {
    const task = byId.get(edge.task_id);
    if (
      !task ||
      edge.task_trashed ||
      (!edge.predecessor_trashed && edge.predecessor_status === "COMPLETED")
    )
      continue;
    const preceding = before.get(task.id) || [];
    preceding.push(edge);
    before.set(task.id, preceding);
    if (edge.predecessor_trashed) continue;
    const previous = byId.get(edge.depends_on_task_id);
    if (!previous) continue;
    const next = after.get(previous.id) || [];
    next.push(edge);
    after.set(previous.id, next);
    // Date-only precision. Finishing and handing off on the same day is possible.
    const due = confirmed(previous);
    const boundary = task.planned_start_date || confirmed(task);
    if (due && boundary && due > boundary) conflicts.add(edge.id);
  }
  const chain = (id: string) => {
    const seen = new Set([id]);
    const edges: Edge[] = [];
    function visit(current: string) {
      for (const edge of before.get(current) || []) {
        const previous = edge.depends_on_task_id;
        // Expand a shared prerequisite once, but show every handoff it unlocks.
        if (!seen.has(previous)) {
          seen.add(previous);
          if (!edge.predecessor_trashed) visit(previous);
        }
        edges.push(edge);
      }
    }
    visit(id);
    return edges;
  };
  return { open, byId, before, after, conflicts, chain };
}

/** Always use the same axis for all scheduled rows, including filtered results. */
export function timeScale(tasks: PlanTask[], today: string) {
  const dates = tasks
    .flatMap((task) => {
      const due = confirmed(task);
      if (!due) return [];
      const start = task.planned_start_date;
      return start && start < due ? [start, due] : [due];
    })
    .sort();
  if (!dates.length) return null;
  const first = dates[0],
    last = dates[dates.length - 1];
  const day = (s: string) => Date.parse(s + "T12:00:00Z") / 86400000;
  const span = day(last) - day(first) + 1;
  const pct = (s: string) => ((day(s) - day(first) + 0.5) / span) * 100;
  const ticks: string[] = [];
  const interval = Math.max(1, Math.ceil(span / 84)) * 7;
  for (let n = interval; n < span; n += interval) ticks.push(addCalendarDays(first, n));
  return { first, last, ticks, pct, today: today >= first && today <= last ? pct(today) : null };
}
