import { addCalendarDays } from "./work-insights";

export const portfolioLabels = {
  ALL: "All projects",
  LATE: "Overdue",
  WEEK: "Next 7 days",
  UNDATED: "No deadline",
  CLEAR: "No open tasks",
  DRAFT: "Setup pending",
};
export type PortfolioFilter = keyof typeof portfolioLabels;

type Source = {
  id: string;
  status: string;
  is_archived?: boolean | number;
  task_count?: number;
  completed_count?: number;
  next_deadline?: string | null;
};

/** All retains shared projects. Operational filters only use currently readable,
 * unarchived team data. Each next_deadline is the earliest confirmed open date. */
export function portfolioOverview(
  projects: Source[],
  internal: (project: Source) => boolean,
  today: string,
) {
  const buckets: Record<PortfolioFilter, Set<string>> = {
    ALL: new Set(),
    LATE: new Set(),
    WEEK: new Set(),
    UNDATED: new Set(),
    CLEAR: new Set(),
    DRAFT: new Set(),
  };
  const weekEnd = addCalendarDays(today, 6);
  let completed = 0;
  let total = 0;
  let team = 0;
  for (const p of projects) {
    buckets.ALL.add(p.id);
    if (p.is_archived || !internal(p)) continue;
    team++;
    if (p.status === "DRAFT") buckets.DRAFT.add(p.id);
    if (p.task_count == null || p.completed_count == null) continue;
    total += p.task_count;
    completed += p.completed_count;
    if (p.task_count === p.completed_count) {
      buckets.CLEAR.add(p.id);
    } else if (!p.next_deadline) buckets.UNDATED.add(p.id);
    else if (p.next_deadline < today) buckets.LATE.add(p.id);
    else if (p.next_deadline <= weekEnd) buckets.WEEK.add(p.id);
  }
  return { buckets, completed, total, team };
}
