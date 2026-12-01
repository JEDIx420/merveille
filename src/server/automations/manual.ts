import type { UserPrincipal } from "@/server/auth/principal";
import { AuthorizationError } from "@/server/auth/policy";
import { businessDateISO } from "@/shared/config";
import { validateRule } from "@/shared/studio/definitions";

const reject = (message: string, code = "INVALID_INPUT"): never => {
  throw new AuthorizationError(message, code);
};
/**
 * A manual routine is a user command, not a scheduled/publication bypass.
 * Its private task effects and run receipt share one guarded D1 transaction.
 */
export async function runPersonalRoutineNow(
  db: D1Database,
  actor: UserPrincipal,
  input: { id?: unknown; expectedRevision?: unknown; requestKey?: unknown; projectId?: unknown },
) {
  if (input.projectId != null) reject("Run now is only available for your private routines.");
  if (typeof input.id !== "string" || !input.id || input.id.length > 100 ||
      !Number.isInteger(input.expectedRevision) || Number(input.expectedRevision) < 1 ||
      typeof input.requestKey !== "string" || !/^[a-zA-Z0-9_-]{16,100}$/.test(input.requestKey))
    reject("Reload the routine before running it.");
  const id = input.id as string, revision = input.expectedRevision as number;
  const sourceKey = `manual:${input.requestKey}`;
  const runId = `manual:${id}:${revision}:${input.requestKey}`;
  const rule = await db.prepare(
    `SELECT r.* FROM automation_rules r
     JOIN users u ON u.id=r.owner_id AND u.status='ACTIVE'
     JOIN organization_memberships m ON m.user_id=u.id AND m.org_id=r.org_id AND m.is_active=1
     JOIN organizations o ON o.id=r.org_id AND o.status='ACTIVE'
     WHERE r.id=? AND r.org_id=? AND r.project_id IS NULL AND r.owner_id=?`,
  ).bind(id, actor.orgId, actor.id).first<any>();
  if (!rule) reject("This private routine is unavailable.", "NOT_FOUND");
  const receipt = async (replayed: boolean) => {
    const run = await db.prepare(
      "SELECT id FROM automation_runs WHERE id=? AND rule_id=? AND revision=? AND status='OK'",
    ).bind(runId, id, revision).first();
    if (!run) return null;
    const tasks = await db.prepare(
      `SELECT t.id,t.title,t.due_date AS dueDate FROM automation_effects e
       JOIN personal_tasks t ON t.id=e.entity_id AND t.org_id=? AND t.owner_user_id=?
       WHERE e.run_id=? ORDER BY e.action_index`,
    ).bind(actor.orgId, actor.id, runId).all<{ id: string; title: string; dueDate: string }>();
    return { ok: true, runId, tasks: tasks.results, replayed,
      notice: "Private tasks created. No recurring schedule was enabled." };
  };
  const previous = await receipt(true);
  if (previous) return previous;
  if (rule.revision !== revision) reject("This routine changed. Reload before running it.", "CONCURRENCY_CONFLICT");
  if (rule.state === "PAUSED") reject("This routine is paused. Edit and save it before running it again.", "INVALID_STATE");
  const definition = validateRule(JSON.parse(rule.draft_json));
  if (definition.trigger !== "WEEKLY" || definition.actions.some(a => a.type !== "CREATE_TASK" || (a.assigneeId && a.assigneeId !== actor.id)))
    reject("Run now supports private weekly routines that create your own tasks. Event and shared rules still require scheduled activation.");
  const now = Date.now(), guard = crypto.randomUUID(), since = now - 86400000;
  const statements: D1PreparedStatement[] = [
    db.prepare(
      `INSERT INTO command_assertions(id,ok) SELECT ?,CASE WHEN EXISTS(
       SELECT 1 FROM automation_rules r JOIN users u ON u.id=r.owner_id AND u.status='ACTIVE'
       JOIN organization_memberships m ON m.user_id=u.id AND m.org_id=r.org_id AND m.is_active=1
       JOIN organizations o ON o.id=r.org_id AND o.status='ACTIVE'
       WHERE r.id=? AND r.org_id=? AND r.project_id IS NULL AND r.owner_id=? AND r.revision=? AND r.state!='PAUSED')
       AND NOT EXISTS(SELECT 1 FROM automation_runs WHERE id=?)
       AND (SELECT COUNT(*) FROM automation_runs ar JOIN automation_rules r ON r.id=ar.rule_id WHERE r.org_id=? AND r.owner_id=? AND ar.source_key LIKE 'manual:%' AND ar.created_at>?)<20
       AND (SELECT COUNT(*) FROM automation_runs ar JOIN automation_rules r ON r.id=ar.rule_id WHERE r.org_id=? AND ar.source_key LIKE 'manual:%' AND ar.created_at>?)<50
       THEN 1 ELSE 0 END`,
    ).bind(guard, id, actor.orgId, actor.id, revision, runId, actor.orgId, actor.id, since, actor.orgId, since),
    db.prepare(
      "INSERT INTO automation_runs(id,rule_id,revision,source_key,status,detail,created_at,attempts) VALUES(?,?,?,?,'OK',?,?,1)",
    ).bind(runId, id, revision, sourceKey, `Manual run: created ${definition.actions.length} private ${definition.actions.length === 1 ? "task" : "tasks"}. No schedule was enabled.`, now),
  ];
  for (const [index, action] of definition.actions.entries()) {
    const date = new Date(now); date.setUTCDate(date.getUTCDate() + action.dueDays);
    const taskId = `auto:${runId}:${index}`;
    statements.push(
      db.prepare(
        `INSERT INTO personal_tasks(id,org_id,owner_user_id,title,description,priority,status,due_date,revision,created_at)
         VALUES(?,?,?,?,?,'MEDIUM','TODO',?,1,?)`,
      ).bind(taskId, actor.orgId, actor.id, action.title.trim(), `Created from your routine “${rule.name}”.`, businessDateISO(date), now),
      db.prepare("INSERT INTO automation_effects(run_id,action_index,entity_id,created_at) VALUES(?,?,?,?)")
        .bind(runId, index, taskId, now),
    );
  }
  statements.push(
    db.prepare(
      "INSERT INTO audit_events(id,org_id,actor_id,entity_type,entity_id,action,scope,new_state,reason,created_at) VALUES(?,?,?,'AUTOMATION',?,'RULE_MANUAL_RUN','PERSONAL',?,?,?)",
    ).bind(crypto.randomUUID(), actor.orgId, actor.id, id, JSON.stringify({ runId, revision, taskCount: definition.actions.length }), "User-triggered private task creation. Weekly schedule unchanged.", now),
    db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guard),
  );
  try { await db.batch(statements); }
  catch {
    const replay = await receipt(true);
    if (replay) return replay;
    reject("The routine changed, access was removed, or the manual-run allowance was reached. Reload and try again; no tasks were created.", "CONCURRENCY_CONFLICT");
  }
  return (await receipt(false))!;
}
