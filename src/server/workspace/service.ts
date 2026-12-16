import { UserPrincipal, hasCapability } from "@/server/auth/principal";
import { AuthorizationError } from "@/server/auth/policy";
import { query, queryFirst } from "@/server/db";
import { assertTaskAccess } from "@/server/domain/tasks/service";
import { getPersonalTask } from "@/server/domain/tasks/personal-service";
import { businessDateISO } from "@/shared/config";

export async function preferences(db: D1Database, actor: UserPrincipal) {
  const row = await queryFirst<any>(
    db,
    "SELECT * FROM workspace_preferences WHERE org_id=? AND user_id=?",
    [actor.orgId, actor.id],
  );
  return {
    view: row?.view_mode || "LIST",
    favorites: row ? JSON.parse(row.favorite_projects) : [],
  };
}
export async function savePreferences(
  db: D1Database,
  actor: UserPrincipal,
  input: any,
) {
  const old = await preferences(db, actor);
  const view = input.view ?? old.view;
  const favorites = input.favorites ?? old.favorites;
  if (
    !["LIST", "BOARD", "CALENDAR"].includes(view) ||
    !Array.isArray(favorites) ||
    favorites.length > 30 ||
    favorites.some((id: any) => typeof id !== "string")
  )
    throw new AuthorizationError(
      "Choose a valid workspace preference.",
      "INVALID_INPUT",
    );
  const ids = [...new Set<string>(favorites)];
  for (const id of ids) {
    const project = await queryFirst<any>(
      db,
      "SELECT org_id FROM projects WHERE id=?",
      [id],
    );
    if (
      !project ||
      project.org_id !== actor.orgId ||
      !(
        hasCapability(actor, "ADMIN") ||
        hasCapability(actor, "OWNER") ||
        actor.projectMemberships.some((m) => m.projectId === id)
      )
    )
      throw new AuthorizationError("Project unavailable.", "FORBIDDEN");
  }
  await db
    .prepare(
      `INSERT INTO workspace_preferences VALUES(?,?,?,?,?) ON CONFLICT(org_id,user_id) DO UPDATE SET view_mode=excluded.view_mode,favorite_projects=excluded.favorite_projects,updated_at=excluded.updated_at`,
    )
    .bind(actor.orgId, actor.id, view, JSON.stringify(ids), Date.now())
    .run();
  return { view, favorites: ids };
}
export async function projectProgress(
  db: D1Database,
  actor: UserPrincipal,
  projectId: string,
) {
  assertTaskAccess(actor, projectId);
  const today = businessDateISO();
  const start = new Date(today + "T00:00:00Z");
  start.setUTCDate(start.getUTCDate() - 55);
  // Rolling weeks begin at midnight in Asia/Kolkata. Read only eight buckets
  // and one summary in a single D1 snapshot, even for a large project.
  const firstMidnight = Date.parse(
    start.toISOString().slice(0, 10) + "T00:00:00+05:30",
  );
  const [summary, events] = await db.batch([
    db
      .prepare(
        `
      SELECT COUNT(t.id) AS total, COUNT(CASE WHEN t.status='COMPLETED' THEN 1 END) AS completed,
        COUNT(CASE WHEN t.status!='COMPLETED' AND t.effective_due_date<? THEN 1 END) AS overdue
      FROM projects p LEFT JOIN tasks t ON t.project_id=p.id AND t.org_id=p.org_id
        AND t.trashed_at IS NULL AND t.status!='CANCELLED'
      WHERE p.id=? AND p.org_id=? GROUP BY p.id
    `,
      )
      .bind(today, projectId, actor.orgId),
    db
      .prepare(
        `
      SELECT CAST((e.created_at-?)/604800000 AS INTEGER) AS week, COUNT(*) AS completions
      FROM task_events e JOIN tasks t ON t.id=e.task_id
      WHERE t.trashed_at IS NULL AND t.status!='CANCELLED' AND t.project_id=? AND t.org_id=?
        AND e.event_type='TASK_COMPLETED' AND e.created_at>=? AND e.created_at<?
      GROUP BY week
    `,
      )
      .bind(
        firstMidnight,
        projectId,
        actor.orgId,
        firstMidnight,
        firstMidnight + 56 * 86400000,
      ),
  ]);
  if (!summary.results.length)
    throw new AuthorizationError("Project unavailable.", "NOT_FOUND");
  const { total, completed, overdue } = summary.results[0] as {
    total: number;
    completed: number;
    overdue: number;
  };
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + i * 7);
    return { date: d.toISOString().slice(0, 10), count: 0 };
  });
  for (const e of events.results as { week: number; completions: number }[])
    weeks[e.week].count = e.completions;
  return {
    total,
    completed,
    open: total - completed,
    overdue,
    percent: total ? Math.round((completed / total) * 100) : 0,
    weeks,
    historyAvailable: events.results.length > 0,
  };
}
export async function personalDetail(
  db: D1Database,
  actor: UserPrincipal,
  id: string,
) {
  const task = await getPersonalTask(actor, id, db);
  const [checklists, comments, subtasks] = await Promise.all([
    query<any>(
      db,
      "SELECT * FROM personal_task_checklist_items WHERE personal_task_id=? ORDER BY item_order",
      [id],
    ),
    query<any>(
      db,
      "SELECT * FROM personal_task_comments WHERE personal_task_id=? ORDER BY created_at",
      [id],
    ),
    query<any>(
      db,
      "SELECT * FROM personal_tasks WHERE parent_task_id=? AND owner_user_id=? AND org_id=? AND status!='PROMOTED' AND trashed_at IS NULL",
      [id, actor.id, actor.orgId],
    ),
  ]);
  return { task, checklists, comments, subtasks, events: [], personal: true };
}
