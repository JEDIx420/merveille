import { AuthorizationError } from "@/server/auth/policy";
import type { UserPrincipal } from "@/server/auth/principal";
import { businessDateISO } from "@/shared/config";
import { queryFirst } from "@/server/db";
import { assertTaskAccess } from "./service";
import { taskActions } from "./actions";

/** A request remains a canonical project task. Neither action assigns work,
 * creates an official deadline, or invokes an external provider. */
export async function respondToOwnRequest(
  db: D1Database,
  actor: UserPrincipal,
  taskId: string,
  input: { action: "FOLLOW_UP" | "WITHDRAW_REQUEST"; expectedRevision: number; reason?: string },
) {
  const t = await queryFirst<any>(db,
    `SELECT t.*, p.manager_user_id, p.is_archived, u.display_name AS manager_name
     FROM tasks t JOIN projects p ON p.id=t.project_id AND p.org_id=t.org_id
     LEFT JOIN users u ON u.id=p.manager_user_id
     WHERE t.id=? AND t.org_id=? AND t.trashed_at IS NULL`, [taskId, actor.orgId]);
  if (!t) throw new AuthorizationError("Request not found.", "NOT_FOUND");
  assertTaskAccess(actor, t.project_id);
  if (t.creator_user_id !== actor.id)
    throw new AuthorizationError("Only the creator can update this request.", "FORBIDDEN");
  const withdraw = input.action === "WITHDRAW_REQUEST";
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (withdraw && (!reason || reason.length > 1000))
    throw new AuthorizationError("Give a withdrawal reason of up to 1,000 characters.", "INVALID_INPUT");
  const allowed = taskActions(actor, t, !!t.is_archived);
  if (withdraw ? !allowed.withdrawRequest : !allowed.followUp || t.manager_user_id === actor.id)
    throw new AuthorizationError("This request is no longer available for that action.", "INVALID_STATE");
  if (t.revision !== input.expectedRevision)
    throw new AuthorizationError("Review the updated request before trying again.", "CONCURRENCY_CONFLICT");

  const guard = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const now = Date.now();
  const receipt = crypto.randomUUID();
  const key = JSON.stringify(["ASSIGNMENT_REQUEST", actor.orgId, taskId, t.manager_user_id, businessDateISO(new Date(now))]);
  const safeguard = withdraw
    ? `AND t.change_request_id IS NULL AND t.snag_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM tasks c WHERE c.parent_task_id=t.id AND c.trashed_at IS NULL AND c.status NOT IN ('COMPLETED','CANCELLED'))
       AND NOT EXISTS (SELECT 1 FROM task_dependencies d WHERE d.org_id=t.org_id AND d.project_id=t.project_id AND (d.task_id=t.id OR d.depends_on_task_id=t.id))`
    : `AND p.manager_user_id=? AND EXISTS (
       SELECT 1 FROM project_memberships m JOIN organization_memberships o ON o.user_id=m.user_id AND o.org_id=m.org_id
       JOIN users manager ON manager.id=m.user_id
       WHERE m.org_id=t.org_id AND m.project_id=t.project_id AND m.user_id=p.manager_user_id AND m.project_role='MANAGER'
         AND m.is_active=1 AND o.is_active=1 AND manager.status='ACTIVE')`;
  // Recheck the creator, live grants, pending state and project inside the same D1 batch as the write.
  const plan = [
    db.prepare(`INSERT INTO command_assertions(id,ok) SELECT ?,CASE WHEN EXISTS(
      SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id AND p.org_id=t.org_id
      JOIN organization_memberships om ON om.org_id=t.org_id AND om.user_id=t.creator_user_id
      JOIN users u ON u.id=om.user_id
      WHERE t.id=? AND t.org_id=? AND t.project_id=? AND t.revision=? AND t.creator_user_id=?
       AND t.status='PENDING_ASSIGNMENT' AND t.assignee_user_id IS NULL AND t.trashed_at IS NULL
       AND p.is_archived=0 AND u.status='ACTIVE' AND om.is_active=1
       AND (EXISTS(SELECT 1 FROM project_memberships m WHERE m.org_id=t.org_id AND m.project_id=t.project_id
           AND m.user_id=u.id AND m.is_active=1 AND m.project_role IN ('MANAGER','TEAM_MEMBER','STAFF'))
         OR EXISTS(SELECT 1 FROM role_assignments r WHERE r.org_id=t.org_id AND r.user_id=u.id
           AND r.scope='GLOBAL' AND r.role IN ('ADMIN','OWNER') AND r.revoked_at IS NULL))
       ${safeguard}
      ) THEN 1 ELSE 0 END`)
      .bind(guard,taskId,actor.orgId,t.project_id,t.revision,actor.id,...(withdraw?[]:[t.manager_user_id])),
  ];
  if (withdraw) {
    plan.push(
      db.prepare("UPDATE tasks SET status='CANCELLED', revision=revision+1 WHERE id=? AND org_id=?").bind(taskId,actor.orgId),
      db.prepare(`INSERT INTO task_events(id,task_id,actor_id,event_type,old_state,new_state,reason,created_at)
        VALUES (?,?,?,'TASK_REQUEST_WITHDRAWN','PENDING_ASSIGNMENT','CANCELLED',?,?)`).bind(eventId,taskId,actor.id,reason,now),
    );
  } else {
    plan.push(
      db.prepare(`INSERT INTO notifications(id,org_id,user_id,project_id,source_entity_type,source_entity_id,dedupe_key,channel,title,body_text,target_url,status,created_at,delivered_at)
        VALUES(?,?,?,?,'ASSIGNMENT_REQUEST',?,?,'PORTAL','Assignment requested','Confirm an owner and deadline.',?,'DELIVERED',?,?)
        ON CONFLICT(dedupe_key) DO NOTHING`)
        .bind(receipt,actor.orgId,t.manager_user_id,t.project_id,taskId,key,
          `/projects/${encodeURIComponent(t.project_id)}/tasks?taskId=${encodeURIComponent(taskId)}`,now,now),
      db.prepare(`INSERT INTO task_events(id,task_id,actor_id,event_type,old_state,new_state,reason,created_at)
        SELECT ?,?,?,'TASK_FOLLOWED_UP','PENDING_ASSIGNMENT','PENDING_ASSIGNMENT','Added a reminder to the project manager’s Inbox.',?
        WHERE EXISTS(SELECT 1 FROM notifications WHERE id=?)`).bind(eventId,taskId,actor.id,now,receipt),
    );
  }
  plan.push(db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guard));
  try {
    await db.batch(plan);
  } catch (error) {
    if (error instanceof Error && /CHECK constraint failed: (?:command_assertions|ok)/.test(error.message))
      throw new AuthorizationError(withdraw
        ? "Refresh the task. Open subtasks, dependencies or a change in access can prevent withdrawal."
        : "Refresh the task and check that the project has an active manager.", "CONCURRENCY_CONFLICT");
    throw error;
  }
  return { taskId, status: withdraw ? "CANCELLED" : "PENDING_ASSIGNMENT" };
}
