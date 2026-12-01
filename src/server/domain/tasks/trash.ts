import { hasCapability, type UserPrincipal } from "@/server/auth/principal";
import {
  AuthorizationError,
  assertProjectOrganisation,
  canReadInternalNotes,
} from "@/server/auth/policy";
import { ArchiveService } from "../archive/service";
import { atomicGuard } from "@/server/db/atomic";
import { FinanceService } from "../finance/service";
export async function taskTrash(
  db: D1Database,
  actor: UserPrincipal,
  input: {
    id: string;
    scope: string;
    restore?: boolean;
    expectedRevision: number;
  },
) {
  const personal = input.scope === "PERSONAL";
  if (!personal && input.scope !== "PROJECT")
    throw new AuthorizationError("Invalid task scope.", "INVALID_INPUT");
  const table = personal ? "personal_tasks" : "tasks";
  const task = await db
    .prepare(`SELECT * FROM ${table} WHERE id=? AND org_id=?`)
    .bind(input.id, actor.orgId)
    .first<any>();
  if (!task) throw new AuthorizationError("Task unavailable.", "NOT_FOUND");
  if (personal) {
    if (task.owner_user_id !== actor.id)
      throw new AuthorizationError("Task unavailable.", "NOT_FOUND");
  } else {
    await assertProjectOrganisation(db, actor, task.project_id);
    await ArchiveService.assertProjectNotArchived(db, task.project_id);
    if (
      !canReadInternalNotes(actor, task.project_id) ||
      !(
        hasCapability(actor, "MANAGER", task.project_id) ||
        (task.creator_user_id === actor.id &&
          task.status === "PENDING_ASSIGNMENT" &&
          !task.assignee_user_id)
      )
    )
      throw new AuthorizationError(
        "Only the manager or the creator of an unassigned proposal can move this task to Trash.",
        "FORBIDDEN",
      );
  }
  if (task.snag_id || task.change_request_id || task.status === "PROMOTED")
    throw new AuthorizationError(
      "Use the linked workflow to cancel this task.",
      "INVALID_STATE",
    );
  if (
    !!task.trashed_at !== !!input.restore ||
    task.revision !== input.expectedRevision
  )
    throw new AuthorizationError(
      "Task changed. Reload before continuing.",
      "CONCURRENCY_CONFLICT",
    );
  if (!input.restore && !personal) {
    const linked = await db
      .prepare(
        "SELECT id FROM tasks WHERE parent_task_id=? AND trashed_at IS NULL AND (snag_id IS NOT NULL OR change_request_id IS NOT NULL)",
      )
      .bind(task.id)
      .first();
    if (linked)
      throw new AuthorizationError(
        "A subtask belongs to a specialist workflow. Handle it there first.",
        "INVALID_STATE",
      );
  }
  if (input.restore && task.parent_task_id) {
    const parent = await db
      .prepare(`SELECT trashed_at,status FROM ${table} WHERE id=?`)
      .bind(task.parent_task_id)
      .first<any>();
    if (
      parent &&
      ["COMPLETED", "CANCELLED", "PROMOTED"].includes(parent.status) &&
      !["COMPLETED", "CANCELLED"].includes(task.status)
    )
      throw new AuthorizationError(
        "Reopen the parent before restoring an unfinished subtask.",
        "INVALID_STATE",
      );
    if (parent?.trashed_at)
      throw new AuthorizationError(
        "Restore the parent task first.",
        "INVALID_STATE",
      );
  }
  if (!personal && !hasCapability(actor, "MANAGER", task.project_id)) {
    const otherChild = await db
      .prepare(
        `SELECT id FROM tasks WHERE parent_task_id=? AND ${input.restore ? "trash_batch=?" : "trashed_at IS NULL"} AND NOT(creator_user_id=? AND status='PENDING_ASSIGNMENT' AND assignee_user_id IS NULL)`,
      )
      .bind(task.id, ...(input.restore ? [task.trash_batch] : []), actor.id)
      .first();
    if (otherChild)
      throw new AuthorizationError(
        "The project manager must handle this task and its assigned subtasks.",
        "FORBIDDEN",
      );
  }
  const batch = input.restore ? task.trash_batch : crypto.randomUUID(),
    now = Date.now();
  const selection = input.restore
    ? "(id=? OR parent_task_id=?) AND trash_batch=?"
    : "(id=? OR parent_task_id=?) AND trashed_at IS NULL";
  const params = input.restore ? [task.id, task.id, batch] : [task.id, task.id];
  const plan = [
    FinanceService.activeGuard(db, actor),
    atomicGuard(
      db,
      `EXISTS(SELECT 1 FROM ${table} WHERE id=? AND org_id=? AND revision=? AND ${input.restore ? "trashed_at IS NOT NULL" : "trashed_at IS NULL"})`,
      [task.id, actor.orgId, input.expectedRevision],
    ),
  ];
  if (!personal)
    plan.push(
      atomicGuard(
        db,
        `EXISTS(SELECT 1 FROM project_memberships WHERE org_id=? AND project_id=? AND user_id=? AND is_active=1 AND project_role='MANAGER') OR EXISTS(SELECT 1 FROM tasks WHERE id=? AND creator_user_id=? AND status='PENDING_ASSIGNMENT' AND assignee_user_id IS NULL AND (EXISTS(SELECT 1 FROM project_memberships WHERE org_id=? AND project_id=? AND user_id=? AND is_active=1 AND project_role IN ('MANAGER','TEAM_MEMBER','STAFF')) OR EXISTS(SELECT 1 FROM role_assignments WHERE org_id=? AND user_id=? AND scope='GLOBAL' AND role IN ('ADMIN','OWNER') AND revoked_at IS NULL)))`,
        [
          actor.orgId,
          task.project_id,
          actor.id,
          task.id,
          actor.id,
          actor.orgId,
          task.project_id,
          actor.id,
          actor.orgId,
          actor.id,
        ],
      ),
    );
  if (!personal)
    plan.push(
      atomicGuard(
        db,
        "EXISTS(SELECT 1 FROM projects WHERE id=? AND org_id=? AND is_archived=0)",
        [task.project_id, actor.orgId],
      ),
    );
  if (!personal && !input.restore)
    plan.push(
      atomicGuard(
        db,
        "NOT EXISTS(SELECT 1 FROM tasks WHERE parent_task_id=? AND trashed_at IS NULL AND (snag_id IS NOT NULL OR change_request_id IS NOT NULL))",
        [task.id],
      ),
    );
  if (!personal && !hasCapability(actor, "MANAGER", task.project_id))
    plan.push(
      atomicGuard(
        db,
        `NOT EXISTS(SELECT 1 FROM tasks WHERE parent_task_id=? AND ${input.restore ? "trash_batch=?" : "trashed_at IS NULL"} AND NOT(creator_user_id=? AND status='PENDING_ASSIGNMENT' AND assignee_user_id IS NULL))`,
        [task.id, ...(input.restore ? [task.trash_batch] : []), actor.id],
      ),
    );
  plan.push(
    db
      .prepare(
        `UPDATE ${table} SET trashed_at=?,trashed_by=?,trash_batch=?,revision=revision+1 WHERE org_id=? AND ${selection}`,
      )
      .bind(
        input.restore ? null : now,
        input.restore ? null : actor.id,
        input.restore ? null : batch,
        actor.orgId,
        ...params,
      ),
  );
  plan.push(
    FinanceService.audit(
      db,
      actor,
      personal ? "PERSONAL_TASK" : "TASK",
      task.id,
      input.restore ? "TASK_RESTORED" : "TASK_TRASHED",
      { batch },
    ),
  );
  await FinanceService.commit(db, plan);
  return { ok: true };
}
export async function listTrash(db: D1Database, actor: UserPrincipal) {
  const personal = await db
    .prepare(
      "SELECT id,title,revision,trashed_at,parent_task_id,'PERSONAL' AS scope FROM personal_tasks WHERE org_id=? AND owner_user_id=? AND trashed_at IS NOT NULL ORDER BY trashed_at DESC LIMIT 100",
    )
    .bind(actor.orgId, actor.id)
    .all<any>();
  const project = await db
    .prepare(
      "SELECT t.*,p.name AS project_name FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.org_id=? AND t.trashed_at IS NOT NULL AND p.is_archived=0 ORDER BY t.trashed_at DESC LIMIT 100",
    )
    .bind(actor.orgId)
    .all<any>();
  return [
    ...personal.results,
    ...project.results
      .filter(
        (t) =>
          canReadInternalNotes(actor, t.project_id) &&
          (hasCapability(actor, "MANAGER", t.project_id) ||
            (t.creator_user_id === actor.id &&
              t.status === "PENDING_ASSIGNMENT" &&
              !t.assignee_user_id)),
      )
      .map((t) => ({
        id: t.id,
        title: t.title,
        revision: t.revision,
        trashed_at: t.trashed_at,
        parent_task_id: t.parent_task_id,
        scope: "PROJECT",
        projectName: t.project_name,
      })),
  ];
}
