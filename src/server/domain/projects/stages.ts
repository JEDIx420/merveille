import type { UserPrincipal } from "@/server/auth/principal";
import { hasCapability } from "@/server/auth/principal";
import { AuthorizationError } from "@/server/auth/policy";
import { query, queryFirst } from "@/server/db";
import { atomicGuard } from "@/server/db/atomic";
import { FinanceService } from "../finance/service";
import { stageNamesError, type ProjectStage } from "@/shared/project-onboarding";

const invalid = (message: string) => new AuthorizationError(message, "INVALID_INPUT");
const stale = () =>
  new AuthorizationError("The project changed. Refresh before editing stages.", "CONCURRENCY_CONFLICT");

export function projectStageNames(input: unknown): string[] {
  if (input === undefined) return [];
  if (!Array.isArray(input)) throw invalid("Choose the project's stages.");
  const error = stageNamesError(input);
  if (error) throw invalid(error);
  return input.map((name) => name.trim());
}

/** Keep the identifiers referenced by tasks and publications. New rows never inherit a completion. */
export async function saveProjectStages(
  db: D1Database,
  actor: UserPrincipal,
  projectId: string,
  input: {
    expectedRevision: number;
    stages: { id?: string; name: string; revision?: number }[];
    currentIndex: number;
  },
) {
  if (!hasCapability(actor, "MANAGER", projectId))
    throw new AuthorizationError("Only the project manager can edit stages.", "FORBIDDEN");
  const project = await queryFirst<{ revision: number; stage: string }>(
    db,
    `SELECT p.revision,p.stage FROM projects p JOIN project_memberships m ON m.project_id=p.id AND m.org_id=p.org_id
     WHERE p.id=? AND p.org_id=? AND p.is_archived=0 AND m.user_id=? AND m.is_active=1 AND m.project_role='MANAGER'`,
    [projectId, actor.orgId, actor.id],
  );
  if (!project) throw new AuthorizationError("Project unavailable or read-only.", "FORBIDDEN");
  if (project.revision !== input.expectedRevision) throw stale();
  if (!Array.isArray(input.stages)) throw invalid("Provide an ordered list of stages.");
  const names = projectStageNames(input.stages.map((row) => row?.name));
  const existing = await query<ProjectStage>(
    db,
    "SELECT * FROM project_stages WHERE project_id=? ORDER BY stage_order",
    [projectId],
  );
  const remaining = new Map(existing.map((row) => [row.id, row]));
  const rows = input.stages.map(({ id, revision }, i) => {
    const name = names[i];
    if (id === undefined) return { id: crypto.randomUUID(), name };
    const old = remaining.get(id);
    if (!old || old.revision !== revision) throw stale();
    if (old.status === "COMPLETED" && old.name !== name)
      throw invalid("Keep the original name of a completed stage.");
    remaining.delete(id);
    return { id, name };
  });
  const current = rows[input.currentIndex];
  const stage = current?.name ?? "";
  if (
    !Number.isInteger(input.currentIndex) ||
    (rows.length === 0 ? input.currentIndex !== -1 : !current ||
      existing.some((s) => s.id === current.id && s.status === "COMPLETED"))
  )
    throw invalid("Choose an open stage as the current stage.");
  if ([...remaining.values()].some((s) => s.status !== "PENDING" || s.actual_completion_date || s.planned_completion_date || s.planned_start_date))
    throw invalid("Only unused, pending stages with no dates can be removed.");
  const payload = JSON.stringify(rows);
  // A commercial schedule may reference a stage by name, even on an older project.
  const inUse = `SELECT 1 FROM project_stages s LEFT JOIN json_each(?) j ON s.id=json_extract(j.value,'$.id')
    WHERE s.project_id=? AND (
      (j.value IS NULL AND (EXISTS (SELECT 1 FROM tasks WHERE stage_id=s.id)
        OR EXISTS (SELECT 1 FROM project_updates WHERE stage_id=s.id)))
      OR (s.name IS NOT json_extract(j.value,'$.name') AND EXISTS (
        SELECT 1 FROM payment_schedules ps JOIN payment_schedule_items pi ON pi.schedule_id=ps.id
        WHERE ps.project_id=s.project_id AND pi.target_stage_name=s.name))
    )`;
  if (await queryFirst(db, inUse, [payload, projectId]))
    throw invalid("A stage is linked to existing records. Keep it or move its tasks first.");
  const now = Date.now();
  const plan = [
    FinanceService.activeGuard(db, actor),
    atomicGuard(
      db,
      `EXISTS (SELECT 1 FROM projects p JOIN project_memberships m ON m.project_id=p.id AND m.org_id=p.org_id
      WHERE p.id=? AND p.org_id=? AND p.is_archived=0 AND p.revision=? AND m.user_id=? AND m.is_active=1 AND m.project_role='MANAGER')
      AND NOT EXISTS (${inUse}) AND (SELECT COUNT(*) FROM project_stages WHERE project_id=?)=?
      AND (SELECT COUNT(*) FROM project_stages s JOIN json_each(?) j ON s.id=json_extract(j.value,'$.id')
           WHERE s.project_id=? AND s.revision=json_extract(j.value,'$.revision'))=?`,
      [
        projectId,
        actor.orgId,
        project.revision,
        actor.id,
        payload,
        projectId,
        projectId,
        existing.length,
        JSON.stringify(existing.map(({ id, revision }) => ({ id, revision }))),
        projectId,
        existing.length,
      ],
    ),
    db
      .prepare(
        "DELETE FROM project_stages WHERE project_id=? AND id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(?))",
      )
      .bind(projectId, payload),
    db
      .prepare(
        `INSERT INTO project_stages(id, project_id, stage_order, name)
      SELECT json_extract(value,'$.id'),?,key+1,json_extract(value,'$.name') FROM json_each(?) WHERE true
      ON CONFLICT(id) DO UPDATE SET stage_order=excluded.stage_order,name=excluded.name,revision=project_stages.revision+1,
        status=CASE WHEN status='IN_PROGRESS' AND id<>? THEN 'PENDING' ELSE status END
      WHERE project_stages.project_id=excluded.project_id`,
      )
      .bind(projectId, payload, current?.id ?? null),
    db
      .prepare("UPDATE projects SET stage=?, revision=revision+1 WHERE id=? AND org_id=?")
      .bind(stage, projectId, actor.orgId),
    db
      .prepare(
        "INSERT INTO project_events(id,project_id,actor_id,event_type,old_state,new_state,reason,created_at) VALUES (?,?,?,'STAGES_EDITED',?,?,?,?)",
      )
      .bind(
        crypto.randomUUID(),
        projectId,
        actor.id,
        project.stage,
        stage,
        stage ? "Stage plan updated. Current stage · " + stage : "Unused stages cleared",
        now,
      ),
    FinanceService.audit(db, actor, "PROJECT", projectId, "STAGES_EDITED", {
      from: existing.map(({ id, name }) => ({ id, name })),
      to: rows,
      current: current?.id ?? null,
    }),
  ];
  await FinanceService.commit(db, plan);
  return { stage: stage, revision: project.revision + 1 };
}
