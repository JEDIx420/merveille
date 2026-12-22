import { assertDependenciesResolved, dependenciesResolvedSQL, unresolvedDependencySQL, blocksTaskSQL } from "./planning";
import { assertTaskPriority } from "./priority";
import { creationRequest } from "./creation-request";
import { taskExtras } from "@/shared/task-creation";
import { taskTemplates } from "@/shared/studio/definitions";
import { taskActions } from "./actions";
import { businessDateISO } from "@/shared/config";
import { isBusinessDate } from "@/shared/validation";
import { assertProjectOrganisation } from "@/server/auth/policy";
/**
 * Project Tasks, Deadlines, Completion History, and Internal Evidence Domain Service.
 * Enforces manager deadline authority, staff creation/completion, manager reopening,
 * optimistic concurrency, and strict internal confidentiality (clients/consultants denied).
 */

import { UserPrincipal, hasCapability } from "@/server/auth/principal";
import {
  assertProjectAccess,
  AuthorizationError,
  canReadInternalNotes,
} from "@/server/auth/policy";
import { query, queryFirst, execute } from "@/server/db";
import { recordAuditEvent } from "../identity/service";
import { ArchiveService } from "../archive/service";

export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type TaskStatus =
  | "PENDING_ASSIGNMENT"
  | "TODO"
  | "IN_PROGRESS"
  | "BLOCKED"
  | "COMPLETED"
  | "CANCELLED";

export interface CreateTaskInput {
  requestKey?: string;
  checklist?: string[];
  labels?: string[];
  template?: string;
  projectId: string;
  stageId?: string;
  changeRequestId?: string;
  snagId?: string;
  parentTaskId?: string;
  title: string;
  description?: string;
  priority?: TaskPriority;
  proposedAssigneeId?: string;
  proposedDueDate?: string; // YYYY-MM-DD
}

export interface AssignTaskInput {
  assigneeUserId: string;
  dueDate: string; // YYYY-MM-DD
  priority?: TaskPriority;
  reason?: string;
  expectedRevision?: number;
}

export interface ChangeDeadlineInput {
  dueDate: string; // YYYY-MM-DD
  reason: string;
  expectedRevision?: number;
}

export interface CompleteTaskInput {
  completionNote?: string;
  expectedRevision?: number;
}

export interface ReopenTaskInput {
  reason: string;
  category:
    | "CORRECTION_DEFECT"
    | "CLIENT_SCOPE_CHANGE"
    | "EXTERNAL_DEPENDENCY"
    | "ADMINISTRATIVE";
  newDueDate?: string;
  expectedRevision?: number;
}

export interface BlockTaskInput {
  reason: string;
  expectedRevision?: number;
}

function createEventId() {
  return `tev_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

/**
 * Check that actor can view/manage internal practice tasks (AC-015).
 * Clients and consultants are strictly denied.
 */
export function assertTaskAccess(actor: UserPrincipal, projectId: string) {
  assertProjectAccess(actor, projectId);

  if (!canReadInternalNotes(actor, projectId)) {
    throw new AuthorizationError(
      "Tasks and completion history are internal practice records.",
      "FORBIDDEN",
    );
  }
}

/**
 * Check if a task is overdue based on current date.
 */
export function computeIsOverdue(task: {
  status: string;
  effective_due_date: string | null;
}): boolean {
  if (
    task.status === "COMPLETED" ||
    task.status === "CANCELLED" ||
    !task.effective_due_date
  ) {
    return false;
  }
  const today = businessDateISO();
  return task.effective_due_date < today;
}

/**
 * Create a new task (REQ-TSK-001, AC-013).
 * Staff can propose tasks; managers can directly assign and set official deadline.
 */
export async function createTask(
  actor: UserPrincipal,
  input: CreateTaskInput,
  db: D1Database,
  onCreate?: (taskId: string) => D1PreparedStatement[],
) {
  const plan: D1PreparedStatement[] = [];
  let extras: ReturnType<typeof taskExtras>;
  try {
    extras = taskExtras(input);
  } catch (e: any) {
    throw new AuthorizationError(e.message, "INVALID_INPUT");
  }
  if (extras.labels.length && !hasCapability(actor, "MANAGER", input.projectId))
    throw new AuthorizationError(
      "Only the project manager can set shared labels.",
      "FORBIDDEN",
    );

  assertTaskAccess(actor, input.projectId);
  await assertProjectOrganisation(db, actor, input.projectId);
  await ArchiveService.assertProjectNotArchived(db, input.projectId);
  assertTaskPriority(input.priority);

  if (
    typeof input.title !== "string" ||
    !input.title.trim() ||
    input.title.length > 300
  ) {
    throw new AuthorizationError("Task title is required.", "INVALID_INPUT");
  }

  if (
    input.description !== undefined &&
    (typeof input.description !== "string" || input.description.length > 10000)
  )
    throw new AuthorizationError(
      "Keep the task description under 10,000 characters.",
      "INVALID_INPUT",
    );

  if (input.proposedDueDate && !isBusinessDate(input.proposedDueDate))
    throw new AuthorizationError("Choose a valid deadline.", "INVALID_INPUT");

  const request = await creationRequest(db, actor, input, "PROJECT");
  const replay = await request?.replay();
  if (replay) {
    const t = await getTask(actor, replay, db);
    return { id: replay, status: t.task.status };
  }

  if (input.stageId != null) {
    if (!hasCapability(actor, "MANAGER", input.projectId))
      throw new AuthorizationError("Only managers can plan project stages.", "FORBIDDEN");
    const guard = crypto.randomUUID();
    const openStage = `SELECT 1 FROM project_stages s JOIN projects p ON p.id=s.project_id
      JOIN project_memberships m ON m.project_id=p.id AND m.org_id=p.org_id
      JOIN organization_memberships om ON om.org_id=p.org_id AND om.user_id=m.user_id AND om.is_active=1
      JOIN users u ON u.id=m.user_id AND u.status='ACTIVE'
      WHERE p.org_id=? AND p.id=? AND p.is_archived=0 AND s.id=? AND s.status!='COMPLETED'
        AND m.user_id=? AND m.project_role='MANAGER' AND m.is_active=1`;
    const args = [actor.orgId, input.projectId, input.stageId, actor.id];
    if (typeof input.stageId !== "string" || !(await queryFirst(db, openStage, args)))
      throw new AuthorizationError("Choose an open stage in this project.", "INVALID_INPUT");
    plan.push(db.prepare(`INSERT INTO command_assertions(id,ok) VALUES (?, EXISTS (${openStage}))`).bind(guard, ...args),
      db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guard));
  }

  if (input.parentTaskId) {
    const parent = await queryFirst<{
      id: string;
      project_id: string;
      parent_task_id: string | null;
    }>(
      db,
      `SELECT id, project_id, parent_task_id FROM tasks WHERE id = ? AND org_id = ? AND trashed_at IS NULL`,
      [input.parentTaskId, actor.orgId],
    );
    if (!parent || parent.project_id !== input.projectId) {
      throw new AuthorizationError(
        "Parent task not found in this project.",
        "NOT_FOUND",
      );
    }
    if (parent.parent_task_id) {
      throw new AuthorizationError(
        "Subtasks are limited to one level.",
        "INVALID_INPUT",
      );
    }
  }

  if (input.proposedAssigneeId) {
    const member = await queryFirst(
      db,
      `SELECT m.id FROM project_memberships m JOIN users u ON u.id=m.user_id JOIN organization_memberships o ON o.user_id=m.user_id AND o.org_id=m.org_id WHERE m.org_id=? AND m.project_id=? AND m.user_id=? AND m.is_active=1 AND m.project_role IN ('MANAGER','TEAM_MEMBER','STAFF') AND u.status='ACTIVE' AND o.is_active=1`,
      [actor.orgId, input.projectId, input.proposedAssigneeId],
    );
    if (!member)
      throw new AuthorizationError(
        "Choose an active internal project member.",
        "INVALID_ASSIGNEE",
      );
  }
  const taskId = `tsk_${crypto.randomUUID()}`;
  const now = Date.now();

  const isManager = hasCapability(actor, "MANAGER", input.projectId);
  const initialStatus: TaskStatus =
    isManager && input.proposedAssigneeId ? "TODO" : "PENDING_ASSIGNMENT";
  const officialAssignee = isManager ? input.proposedAssigneeId || null : null;
  const officialDueDate = isManager ? input.proposedDueDate || null : null;

  plan.push(
    db
      .prepare(
        `INSERT INTO tasks (id, org_id, project_id, stage_id, change_request_id, snag_id, parent_task_id, title, description, priority, status, creator_user_id, assignee_user_id, original_due_date, effective_due_date, reopen_count, revision, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)`,
      )
      .bind(
        ...[
          taskId,
          actor.orgId,
          input.projectId,
          input.stageId || null,
          input.changeRequestId || null,
          input.snagId || null,
          input.parentTaskId || null,
          input.title.trim(),
          input.description || null,
          input.priority || "MEDIUM",
          initialStatus,
          actor.id,
          officialAssignee,
          officialDueDate,
          officialDueDate,
          now,
        ],
      ),
  );

  // Record creation event
  plan.push(
    db
      .prepare(
        `INSERT INTO task_events (id, task_id, actor_id, event_type, new_state, reason, created_at)
     VALUES (?, ?, ?, 'TASK_CREATED', ?, 'Task proposed by practice member', ?)`,
      )
      .bind(...[createEventId(), taskId, actor.id, initialStatus, now]),
  );

  if (input.template) {
    const template = taskTemplates.find((t) => t.name === input.template);
    if (!template)
      throw new AuthorizationError(
        "Choose a supported task template.",
        "INVALID_INPUT",
      );
    for (const [i, label] of template.checklist.entries())
      plan.push(
        db
          .prepare(
            "INSERT INTO task_checklist_items(id,task_id,label,is_completed,item_order,created_at) VALUES(?,?,?,0,?,?)",
          )
          .bind(`tpl:${taskId}:${template.name}:${i}`, taskId, label, i, now),
      );
  }
  plan.push(
    db
      .prepare(
        "UPDATE tasks SET proposed_assignee_user_id=?,proposed_due_date=? WHERE id=?",
      )
      .bind(
        isManager ? null : input.proposedAssigneeId || null,
        isManager ? null : input.proposedDueDate || null,
        taskId,
      ),
  );
  if (!isManager && (input.proposedAssigneeId || input.proposedDueDate))
    plan.push(
      db
        .prepare(
          "INSERT INTO task_events(id,task_id,actor_id,event_type,new_state,reason,created_at) VALUES(?,?,?,'TASK_ASSIGNMENT_PROPOSED','PENDING_ASSIGNMENT',?,?)",
        )
        .bind(
          crypto.randomUUID(),
          taskId,
          actor.id,
          JSON.stringify({
            suggestedAssigneeId: input.proposedAssigneeId || null,
            suggestedDueDate: input.proposedDueDate || null,
          }),
          now,
        ),
    );
  for (const [i, label] of extras.checklist.entries())
    plan.push(
      db
        .prepare(
          "INSERT INTO task_checklist_items(id,task_id,label,is_completed,item_order,created_at) VALUES(?,?,?,0,?,?)",
        )
        .bind(crypto.randomUUID(), taskId, label, 100 + i, now),
    );
  if (extras.labels.length)
    plan.push(
      db
        .prepare(
          "INSERT INTO studio_task_labels(task_scope,task_id,org_id,labels_json) VALUES('PROJECT',?,?,?)",
        )
        .bind(taskId, actor.orgId, JSON.stringify(extras.labels)),
    );
  if (request) plan.push(request.insert(taskId));
  if (onCreate) plan.push(...onCreate(taskId));
  try {
    await db.batch(plan);
  } catch (error) {
    const replay = await request?.replay();
    if (!replay) throw error;
    const t = await getTask(actor, replay, db);
    return { id: replay, status: t.task.status };
  }
  return { id: taskId, status: initialStatus };
}

/**
 * Assign task to an assigned team member with official manager deadline (AC-013).
 * Guarded: Only the assigned project manager can set or change official assignments.
 */
export async function assignTask(
  actor: UserPrincipal,
  taskId: string,
  input: AssignTaskInput,
  db: D1Database,
) {
  const plan: D1PreparedStatement[] = [];

  const task = await queryFirst<any>(
    db,
    "SELECT * FROM tasks WHERE id = ? AND trashed_at IS NULL",
    [taskId],
  );
  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");

  assertTaskAccess(actor, task.project_id);
  await assertProjectOrganisation(db, actor, task.project_id);
  await ArchiveService.assertProjectNotArchived(db, task.project_id);
  if (task.org_id !== actor.orgId)
    throw new AuthorizationError("Task not found.", "NOT_FOUND");

  if (!hasCapability(actor, "MANAGER", task.project_id)) {
    throw new AuthorizationError(
      "Only project managers can assign tasks or set official deadlines.",
      "FORBIDDEN",
    );
  }

  if (["CANCELLED", "COMPLETED"].includes(task.status))
    throw new AuthorizationError("Only open work can be assigned.", "INVALID_STATE");
  assertTaskPriority(input.priority);

  // Concurrency check
  if (input.expectedRevision && task.revision !== input.expectedRevision) {
    throw new AuthorizationError(
      "Task was modified concurrently. Refresh and retry.",
      "CONCURRENCY_CONFLICT",
    );
  }


  // Validate assignee project membership
  const membership = await queryFirst(
    db,
    "SELECT m.id FROM project_memberships m JOIN users u ON u.id=m.user_id JOIN organization_memberships o ON o.user_id=u.id AND o.org_id=m.org_id WHERE m.project_id=? AND m.user_id=? AND m.is_active=1 AND m.project_role IN ('STAFF','TEAM_MEMBER','MANAGER') AND u.status='ACTIVE' AND o.is_active=1",
    [task.project_id, input.assigneeUserId],
  );
  if (!membership) {
    throw new AuthorizationError(
      "Assignee is not an active member of this project.",
      "INVALID_ASSIGNEE",
    );
  }

  const now = Date.now();
  if (!isBusinessDate(input.dueDate))
    throw new AuthorizationError("Choose a valid deadline.", "INVALID_INPUT");
  if (task.planned_start_date && input.dueDate < task.planned_start_date)
    throw new AuthorizationError("Move or clear the planned start in Dependencies before choosing an earlier deadline.", "INVALID_INPUT");
  const originalDueDate = task.original_due_date || input.dueDate;
  const newStatus: TaskStatus =
    task.status === "PENDING_ASSIGNMENT" ? "TODO" : task.status;

  const guardId = crypto.randomUUID();
  plan.push(
    db
      .prepare(
        `INSERT INTO command_assertions(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.id=? AND t.org_id=? AND t.revision=? AND p.is_archived=0) THEN 1 ELSE 0 END`,
      )
      .bind(guardId, task.id, actor.orgId, task.revision),
  );
  plan.push(
    db
      .prepare(
        `UPDATE tasks
     SET assignee_user_id = ?, original_due_date = ?, effective_due_date = ?, priority = COALESCE(?, priority), status = ?, proposed_assignee_user_id=NULL, proposed_due_date=NULL, revision = revision + 1
     WHERE id = ?`,
      )
      .bind(
        ...[
          input.assigneeUserId,
          originalDueDate,
          input.dueDate,
          input.priority || null,
          newStatus,
          taskId,
        ],
      ),
  );

  plan.push(
    db
      .prepare(
        `INSERT INTO task_events (id, task_id, actor_id, event_type, old_state, new_state, reason, created_at)
     VALUES (?, ?, ?, 'TASK_ASSIGNED', ?, ?, ?, ?)`,
      )
      .bind(
        ...[
          createEventId(),
          taskId,
          actor.id,
          task.assignee_user_id || "UNASSIGNED",
          input.assigneeUserId,
          input.reason || `Assigned with due date ${input.dueDate}`,
          now,
        ],
      ),
  );

  plan.push(
    db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guardId),
  );
  await db.batch(plan);
  return {
    success: true,
    taskId,
    assigneeId: input.assigneeUserId,
    dueDate: input.dueDate,
    status: newStatus,
  };
}

/**
 * Revise official task deadline (AC-013).
 * Manager-only action; prior due dates and reason are preserved in task_events.
 */
export async function changeTaskDeadline(
  actor: UserPrincipal,
  taskId: string,
  input: ChangeDeadlineInput,
  db: D1Database,
) {
  const plan: D1PreparedStatement[] = [];

  const task = await queryFirst<any>(
    db,
    "SELECT * FROM tasks WHERE id = ? AND trashed_at IS NULL",
    [taskId],
  );
  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");

  assertTaskAccess(actor, task.project_id);
  await assertProjectOrganisation(db, actor, task.project_id);
  await ArchiveService.assertProjectNotArchived(db, task.project_id);
  if (task.org_id !== actor.orgId)
    throw new AuthorizationError("Task not found.", "NOT_FOUND");
  if (!input.reason?.trim())
    throw new AuthorizationError("A reason is required.", "INVALID_INPUT");

  if (!hasCapability(actor, "MANAGER", task.project_id)) {
    throw new AuthorizationError(
      "Only project managers can change official task deadlines.",
      "FORBIDDEN",
    );
  }

  if (!["TODO", "IN_PROGRESS", "BLOCKED"].includes(task.status))
    throw new AuthorizationError("Confirm an assignment before changing a deadline.", "INVALID_STATE");

  if (input.expectedRevision && task.revision !== input.expectedRevision) {
    throw new AuthorizationError(
      "Task was modified concurrently. Refresh and retry.",
      "CONCURRENCY_CONFLICT",
    );
  }


  if (!isBusinessDate(input.dueDate))
    throw new AuthorizationError("Choose a valid deadline.", "INVALID_INPUT");
  if (task.planned_start_date && input.dueDate < task.planned_start_date)
    throw new AuthorizationError("Move or clear the planned start in Dependencies before choosing an earlier deadline.", "INVALID_INPUT");
  const now = Date.now();
  const guardId = crypto.randomUUID();
  plan.push(
    db
      .prepare(
        `INSERT INTO command_assertions(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.id=? AND t.org_id=? AND t.revision=? AND p.is_archived=0) THEN 1 ELSE 0 END`,
      )
      .bind(guardId, task.id, actor.orgId, task.revision),
  );
  plan.push(
    db
      .prepare(
        "UPDATE tasks SET effective_due_date = ?, revision = revision + 1 WHERE id = ?",
      )
      .bind(...[input.dueDate, taskId]),
  );

  plan.push(
    db
      .prepare(
        `INSERT INTO task_events (id, task_id, actor_id, event_type, old_state, new_state, reason, created_at)
     VALUES (?, ?, ?, 'TASK_DEADLINE_CHANGED', ?, ?, ?, ?)`,
      )
      .bind(
        ...[
          createEventId(),
          taskId,
          actor.id,
          task.effective_due_date || "NONE",
          input.dueDate,
          input.reason,
          now,
        ],
      ),
  );

  plan.push(
    db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guardId),
  );
  await db.batch(plan);
  return { success: true, taskId, effectiveDueDate: input.dueDate };
}

/**
 * Start work on a task.
 */
export async function startTask(
  actor: UserPrincipal,
  taskId: string,
  db: D1Database,
  expectedRevision?: number,
) {
  const plan: D1PreparedStatement[] = [];

  const task = await queryFirst<any>(
    db,
    "SELECT * FROM tasks WHERE id = ? AND trashed_at IS NULL",
    [taskId],
  );
  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");

  if (expectedRevision !== undefined && task.revision !== expectedRevision)
    throw new AuthorizationError(
      "Task changed. Reload before saving.",
      "CONCURRENCY_CONFLICT",
    );
  assertTaskAccess(actor, task.project_id);
  await assertProjectOrganisation(db, actor, task.project_id);
  await ArchiveService.assertProjectNotArchived(db, task.project_id);
  if (task.org_id !== actor.orgId)
    throw new AuthorizationError("Task not found.", "NOT_FOUND");
  if (
    task.assignee_user_id !== actor.id &&
    !hasCapability(actor, "MANAGER", task.project_id)
  )
    throw new AuthorizationError(
      "Only the assigned person or manager may update this task.",
    );
  if (!["TODO", "IN_PROGRESS", "BLOCKED"].includes(task.status))
    throw new AuthorizationError(
      "Task cannot be changed in its current state.",
      "INVALID_STATE",
    );

  if (task.change_request_id) {
    const cr = await queryFirst<any>(
      db,
      "SELECT status FROM change_requests WHERE id = ?",
      [task.change_request_id],
    );
    if (
      !cr ||
      (cr.status !== "AUTHORIZED" &&
        cr.status !== "IN_PROGRESS" &&
        cr.status !== "COMPLETED")
    ) {
      throw new AuthorizationError(
        "Cannot start task linked to unauthorized change request. Manager authorization and payment confirmation required.",
        "CHANGE_REQUEST_NOT_AUTHORIZED",
      );
    }
  }

  if (task.snag_id) {
    const snag = await queryFirst<any>(db, "SELECT * FROM snags WHERE id = ?", [
      task.snag_id,
    ]);
    if (snag && snag.is_charged_work) {
      if (!snag.change_request_id) {
        throw new AuthorizationError(
          "Charged issue resolution requires an authorized change request before starting work",
          "CHANGE_REQUEST_REQUIRED",
        );
      }
      const cr = await queryFirst<any>(
        db,
        "SELECT status FROM change_requests WHERE id = ?",
        [snag.change_request_id],
      );
      if (
        !cr ||
        (cr.status !== "AUTHORIZED" &&
          cr.status !== "IN_PROGRESS" &&
          cr.status !== "COMPLETED")
      ) {
        throw new AuthorizationError(
          "Charged issue resolution work remains blocked until change request is authorized and paid",
          "CHANGE_REQUEST_NOT_AUTHORIZED",
        );
      }
    }
  }

  await assertDependenciesResolved(db, task);
  const now = Date.now();
  const guardId = crypto.randomUUID();
  plan.push(
    db
      .prepare(
        `INSERT INTO command_assertions(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.id=? AND t.org_id=? AND t.revision=? AND p.is_archived=0 AND ${dependenciesResolvedSQL("t")}) THEN 1 ELSE 0 END`,
      )
      .bind(guardId, task.id, actor.orgId, task.revision),
  );
  plan.push(
    db
      .prepare(
        "UPDATE tasks SET status = 'IN_PROGRESS', revision = revision + 1 WHERE id = ?",
      )
      .bind(...[taskId]),
  );

  plan.push(
    db
      .prepare(
        `INSERT INTO task_events (id, task_id, actor_id, event_type, old_state, new_state, reason, created_at)
     VALUES (?, ?, ?, 'TASK_STARTED', ?, 'IN_PROGRESS', 'Work started', ?)`,
      )
      .bind(...[createEventId(), taskId, actor.id, task.status, now]),
  );

  plan.push(
    db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guardId),
  );
  await db.batch(plan);
  return { success: true, taskId, status: "IN_PROGRESS" };
}

/**
 * Complete a task (AC-014).
 * Assignee or manager marks task as completed.
 */
export async function completeTask(
  actor: UserPrincipal,
  taskId: string,
  input: CompleteTaskInput,
  db: D1Database,
) {
  const plan: D1PreparedStatement[] = [];

  const task = await queryFirst<any>(
    db,
    "SELECT * FROM tasks WHERE id = ? AND trashed_at IS NULL",
    [taskId],
  );
  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");

  assertTaskAccess(actor, task.project_id);
  await assertProjectOrganisation(db, actor, task.project_id);
  await ArchiveService.assertProjectNotArchived(db, task.project_id);
  if (task.org_id !== actor.orgId)
    throw new AuthorizationError("Task not found.", "NOT_FOUND");
  if (
    task.assignee_user_id !== actor.id &&
    !hasCapability(actor, "MANAGER", task.project_id)
  )
    throw new AuthorizationError(
      "Only the assigned person or manager may update this task.",
    );
  if (!["TODO", "IN_PROGRESS", "BLOCKED"].includes(task.status))
    throw new AuthorizationError(
      "Task cannot be changed in its current state.",
      "INVALID_STATE",
    );

  if (input.expectedRevision && task.revision !== input.expectedRevision) {
    throw new AuthorizationError(
      "Task was modified concurrently. Refresh and retry.",
      "CONCURRENCY_CONFLICT",
    );
  }

  const openSubtasks = await queryFirst<{ cnt: number }>(
    db,
    `SELECT COUNT(*) as cnt FROM tasks WHERE parent_task_id = ? AND trashed_at IS NULL AND status NOT IN ('COMPLETED', 'CANCELLED')`,
    [task.id],
  );
  if ((openSubtasks?.cnt ?? 0) > 0) {
    throw new AuthorizationError(
      "Complete or cancel all subtasks before completing this task.",
      "HAS_UNFINISHED_SUBTASKS",
    );
  }

  await assertDependenciesResolved(db, task);
  const now = Date.now();
  const guardId = crypto.randomUUID();
  plan.push(
    db
      .prepare(
        `INSERT INTO command_assertions(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.id=? AND t.org_id=? AND t.revision=? AND p.is_archived=0 AND ${dependenciesResolvedSQL("t")}) THEN 1 ELSE 0 END`,
      )
      .bind(guardId, task.id, actor.orgId, task.revision),
  );
  plan.push(
    db
      .prepare(
        "UPDATE tasks SET status = 'COMPLETED', completed_at = ?, completed_by_user_id = ?, revision = revision + 1 WHERE id = ?",
      )
      .bind(...[now, actor.id, taskId]),
  );

  plan.push(
    db
      .prepare(
        `INSERT INTO task_events (id, task_id, actor_id, event_type, old_state, new_state, reason, created_at)
     VALUES (?, ?, ?, 'TASK_COMPLETED', ?, 'COMPLETED', ?, ?)`,
      )
      .bind(
        ...[
          createEventId(),
          taskId,
          actor.id,
          task.status,
          input.completionNote || "Work completed by assignee",
          now,
        ],
      ),
  );

  plan.push(
    db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guardId),
  );
  await db.batch(plan);
  return { success: true, taskId, status: "COMPLETED", completedAt: now };
}

/**
 * Reopen a completed task (AC-014).
 * Guarded: Only the assigned project manager can reopen completed work.
 * Preserves original completion and records rework event with reason and category.
 */
export async function reopenTask(
  actor: UserPrincipal,
  taskId: string,
  input: ReopenTaskInput,
  db: D1Database,
) {
  const plan: D1PreparedStatement[] = [];

  const task = await queryFirst<any>(
    db,
    "SELECT * FROM tasks WHERE id = ? AND trashed_at IS NULL",
    [taskId],
  );
  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");

  assertTaskAccess(actor, task.project_id);
  await assertProjectOrganisation(db, actor, task.project_id);
  await ArchiveService.assertProjectNotArchived(db, task.project_id);
  if (task.org_id !== actor.orgId)
    throw new AuthorizationError("Task not found.", "NOT_FOUND");
  if (task.status !== "COMPLETED" || !input.reason?.trim())
    throw new AuthorizationError(
      "Only completed work may be reopened with a reason.",
      "INVALID_STATE",
    );

  if (!hasCapability(actor, "MANAGER", task.project_id)) {
    throw new AuthorizationError(
      "Only project managers can reopen completed tasks.",
      "FORBIDDEN",
    );
  }

  if (input.expectedRevision && task.revision !== input.expectedRevision) {
    throw new AuthorizationError(
      "Task was modified concurrently. Refresh and retry.",
      "CONCURRENCY_CONFLICT",
    );
  }

  const openSubtasks = await queryFirst<{ cnt: number }>(
    db,
    `SELECT COUNT(*) as cnt FROM tasks WHERE parent_task_id = ? AND trashed_at IS NULL AND status NOT IN ('COMPLETED', 'CANCELLED')`,
    [task.id],
  );
  if ((openSubtasks?.cnt ?? 0) > 0) {
    throw new AuthorizationError(
      "Complete or cancel all subtasks before completing this task.",
      "HAS_UNFINISHED_SUBTASKS",
    );
  }

  const now = Date.now();
  const effectiveDueDate = input.newDueDate || task.effective_due_date;
  if (task.planned_start_date && effectiveDueDate && effectiveDueDate < task.planned_start_date)
    throw new AuthorizationError("The new deadline cannot precede the saved planned start.", "INVALID_INPUT");

  const guardId = crypto.randomUUID();
  plan.push(
    db
      .prepare(
        `INSERT INTO command_assertions(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.id=? AND t.org_id=? AND t.revision=? AND p.is_archived=0) THEN 1 ELSE 0 END`,
      )
      .bind(guardId, task.id, actor.orgId, task.revision),
  );
  plan.push(
    db
      .prepare(
        `UPDATE tasks
     SET status = 'TODO', effective_due_date = ?, reopen_count = reopen_count + 1, revision = revision + 1
     WHERE id = ?`,
      )
      .bind(...[effectiveDueDate, taskId]),
  );

  plan.push(
    db
      .prepare(
        `INSERT INTO task_events (id, task_id, actor_id, event_type, old_state, new_state, reason, created_at)
     VALUES (?, ?, ?, 'TASK_REOPENED', 'COMPLETED', 'TODO', ?, ?)`,
      )
      .bind(
        ...[
          createEventId(),
          taskId,
          actor.id,
          `[${input.category}] ${input.reason}`,
          now,
        ],
      ),
  );

  plan.push(
    db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guardId),
  );
  await db.batch(plan);
  return {
    success: true,
    taskId,
    status: "TODO",
    reopenCount: task.reopen_count + 1,
  };
}

/**
 * Block a task with a reason.
 */
export async function blockTask(
  actor: UserPrincipal,
  taskId: string,
  input: BlockTaskInput,
  db: D1Database,
) {
  const plan: D1PreparedStatement[] = [];

  const task = await queryFirst<any>(
    db,
    "SELECT * FROM tasks WHERE id = ? AND trashed_at IS NULL",
    [taskId],
  );
  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");

  assertTaskAccess(actor, task.project_id);
  await assertProjectOrganisation(db, actor, task.project_id);
  await ArchiveService.assertProjectNotArchived(db, task.project_id);
  if (task.org_id !== actor.orgId)
    throw new AuthorizationError("Task not found.", "NOT_FOUND");
  if (
    task.assignee_user_id !== actor.id &&
    !hasCapability(actor, "MANAGER", task.project_id)
  )
    throw new AuthorizationError(
      "Only the assigned person or manager may update this task.",
    );
  if (!["TODO", "IN_PROGRESS", "BLOCKED"].includes(task.status))
    throw new AuthorizationError(
      "Task cannot be changed in its current state.",
      "INVALID_STATE",
    );

  if (!input.reason?.trim())
    throw new AuthorizationError(
      "Add a reason for blocking this task.",
      "INVALID_INPUT",
    );
  if (
    input.expectedRevision !== undefined &&
    task.revision !== input.expectedRevision
  )
    throw new AuthorizationError(
      "Task changed. Reload before saving.",
      "CONCURRENCY_CONFLICT",
    );
  const now = Date.now();
  const guardId = crypto.randomUUID();
  plan.push(
    db
      .prepare(
        `INSERT INTO command_assertions(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.id=? AND t.org_id=? AND t.revision=? AND p.is_archived=0) THEN 1 ELSE 0 END`,
      )
      .bind(guardId, task.id, actor.orgId, task.revision),
  );
  plan.push(
    db
      .prepare(
        "UPDATE tasks SET status = 'BLOCKED', blocker_reason = ?, revision = revision + 1 WHERE id = ?",
      )
      .bind(...[input.reason, taskId]),
  );

  plan.push(
    db
      .prepare(
        `INSERT INTO task_events (id, task_id, actor_id, event_type, old_state, new_state, reason, created_at)
     VALUES (?, ?, ?, 'TASK_BLOCKED', ?, 'BLOCKED', ?, ?)`,
      )
      .bind(
        ...[createEventId(), taskId, actor.id, task.status, input.reason, now],
      ),
  );

  plan.push(
    db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guardId),
  );
  await db.batch(plan);
  return { success: true, taskId, status: "BLOCKED", reason: input.reason };
}

/**
 * Cancel a task (manager-only).
 */
export async function cancelTask(
  actor: UserPrincipal,
  taskId: string,
  reason: string,
  db: D1Database,
  expectedRevision?: number,
) {
  const plan: D1PreparedStatement[] = [];

  const task = await queryFirst<any>(
    db,
    "SELECT * FROM tasks WHERE id = ? AND trashed_at IS NULL",
    [taskId],
  );
  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");

  assertTaskAccess(actor, task.project_id);
  await assertProjectOrganisation(db, actor, task.project_id);
  await ArchiveService.assertProjectNotArchived(db, task.project_id);
  if (task.org_id !== actor.orgId)
    throw new AuthorizationError("Task not found.", "NOT_FOUND");

  if (!hasCapability(actor, "MANAGER", task.project_id)) {
    throw new AuthorizationError(
      "Only project managers can cancel tasks.",
      "FORBIDDEN",
    );
  }

  if (
    typeof reason !== "string" ||
    !reason.trim() ||
    reason.trim().length > 1000
  )
    throw new AuthorizationError(
      "Add a cancellation reason up to 1,000 characters.",
      "INVALID_INPUT",
    );
  if (task.status === "CANCELLED") {
    // A retried request must not append another cancellation or change its reason.
    return { success: true, taskId, status: "CANCELLED" };
  }
  if (task.status === "COMPLETED")
    throw new AuthorizationError(
      "Reopen this completed task before cancelling it.",
      "INVALID_STATE",
    );
  if (expectedRevision !== undefined && expectedRevision !== task.revision)
    throw new AuthorizationError(
      "This task changed. Review it before cancelling.",
      "CONCURRENCY_CONFLICT",
    );

  const guardId = crypto.randomUUID();
  plan.push(
    db
      .prepare(
        `INSERT INTO command_assertions(id,ok)
       SELECT ?,CASE WHEN EXISTS(
         SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id AND p.org_id=t.org_id
         JOIN project_memberships pm ON pm.org_id=p.org_id AND pm.project_id=p.id
         JOIN organization_memberships om ON om.user_id=pm.user_id AND om.org_id=pm.org_id
         JOIN users u ON u.id=om.user_id
         WHERE t.id=? AND t.org_id=? AND t.project_id=? AND t.revision=?
           AND t.status NOT IN ('CANCELLED','COMPLETED') AND t.trashed_at IS NULL AND p.is_archived=0
           AND pm.user_id=? AND pm.project_role='MANAGER' AND pm.is_active=1
           AND om.is_active=1 AND u.status='ACTIVE'
       ) THEN 1 ELSE 0 END`,
      )
      .bind(
        guardId,
        task.id,
        actor.orgId,
        task.project_id,
        task.revision,
        actor.id,
      ),
    db
      .prepare(
        "UPDATE tasks SET status = 'CANCELLED', revision = revision + 1 WHERE id = ?",
      )
      .bind(taskId),
    db
      .prepare(
        `INSERT INTO task_events (id, task_id, actor_id, event_type, old_state, new_state, reason, created_at)
       VALUES (?, ?, ?, 'TASK_CANCELLED', ?, 'CANCELLED', ?, ?)`,
      )
      .bind(
        createEventId(),
        taskId,
        actor.id,
        task.status,
        reason.trim(),
        Date.now(),
      ),
    db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guardId),
  );
  try {
    await db.batch(plan);
  } catch (error) {
    if (
      error instanceof Error &&
      /CHECK constraint failed: (?:command_assertions|ok)/.test(error.message)
    )
      throw new AuthorizationError(
        "This task or your access changed. Refresh before cancelling.",
        "CONCURRENCY_CONFLICT",
      );
    throw error;
  }
  return { success: true, taskId, status: "CANCELLED" };
}

/**
 * Add an internal comment to a task (AC-015).
 */
export async function addTaskComment(
  actor: UserPrincipal,
  taskId: string,
  commentText: string,
  attachmentFileId?: string,
  db?: D1Database,
) {
  const plan: D1PreparedStatement[] = [];

  if (!db) throw new Error("Database instance required");

  const task = await queryFirst<any>(
    db,
    "SELECT * FROM tasks WHERE id = ? AND trashed_at IS NULL",
    [taskId],
  );
  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");

  assertTaskAccess(actor, task.project_id);
  await assertProjectOrganisation(db, actor, task.project_id);
  await ArchiveService.assertProjectNotArchived(db, task.project_id);
  if (task.org_id !== actor.orgId)
    throw new AuthorizationError("Task not found.", "NOT_FOUND");

  const commentId = `cm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const now = Date.now();

  const guardId = crypto.randomUUID();
  plan.push(
    db
      .prepare(
        `INSERT INTO command_assertions(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.id=? AND t.org_id=? AND t.revision=? AND p.is_archived=0) THEN 1 ELSE 0 END`,
      )
      .bind(guardId, task.id, actor.orgId, task.revision),
  );
  plan.push(
    db
      .prepare(
        `INSERT INTO task_comments (id, task_id, author_id, comment_text, attachment_file_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        ...[
          commentId,
          taskId,
          actor.id,
          commentText,
          attachmentFileId || null,
          now,
        ],
      ),
  );

  plan.push(
    db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guardId),
  );
  await db.batch(plan);
  return { commentId, taskId };
}

/**
 * Get task details, events history, and comments (AC-014, AC-015).
 */
export async function getTask(
  actor: UserPrincipal,
  taskId: string,
  db: D1Database,
) {
  const task = await queryFirst<any>(
    db,
    `SELECT t.*, ${unresolvedDependencySQL()} AS unresolved_dependencies, ${blocksTaskSQL()} AS unblocks_count, (SELECT manager.display_name FROM projects p JOIN users manager ON manager.id=p.manager_user_id WHERE p.id=t.project_id AND p.org_id=t.org_id) AS manager_name, (SELECT title FROM tasks parent WHERE parent.id=t.parent_task_id AND parent.org_id=t.org_id) AS parent_title,
            (SELECT labels_json FROM studio_task_labels l WHERE l.task_id=t.id AND l.org_id=t.org_id AND l.task_scope='PROJECT') AS studio_labels,
            p.name as project_name, p.code as project_code,
            c.display_name as creator_name,
            a.display_name as assignee_name,
           suggested.display_name as proposed_assignee_name,
            cmp.display_name as completed_by_name,
            s.name as stage_name
     FROM tasks t JOIN projects p ON p.id = t.project_id AND p.org_id = t.org_id
     LEFT JOIN users c ON c.id = t.creator_user_id
     LEFT JOIN users a ON a.id = t.assignee_user_id
     LEFT JOIN users suggested ON suggested.id = t.proposed_assignee_user_id
     LEFT JOIN users cmp ON cmp.id = t.completed_by_user_id
     LEFT JOIN project_stages s ON s.id = t.stage_id AND s.project_id = t.project_id
     WHERE t.id = ? AND t.trashed_at IS NULL`,
    [taskId],
  );

  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");

  assertTaskAccess(actor, task.project_id);
  await assertProjectOrganisation(db, actor, task.project_id);

  const events = await query(
    db,
    `SELECT te.*, u.display_name as actor_name
     FROM task_events te
     LEFT JOIN users u ON u.id = te.actor_id
     WHERE te.task_id = ?
     ORDER BY te.created_at ASC`,
    [taskId],
  );

  const comments = await query(
    db,
    `SELECT tc.*, u.display_name as author_name, f.file_name as attachment_name
     FROM task_comments tc
     LEFT JOIN users u ON u.id = tc.author_id
     LEFT JOIN files f ON f.id = tc.attachment_file_id
     WHERE tc.task_id = ?
     ORDER BY tc.created_at ASC`,
    [taskId],
  );

  const checklists = await query(
    db,
    `SELECT * FROM task_checklist_items WHERE task_id = ? ORDER BY item_order ASC, created_at ASC`,
    [taskId],
  );

  const subtasks = await query(
    db,
    `SELECT t.*, ${unresolvedDependencySQL()} AS unresolved_dependencies, ${blocksTaskSQL()} AS unblocks_count, (SELECT manager.display_name FROM projects p JOIN users manager ON manager.id=p.manager_user_id WHERE p.id=t.project_id AND p.org_id=t.org_id) AS manager_name, (SELECT title FROM tasks parent WHERE parent.id=t.parent_task_id AND parent.org_id=t.org_id) AS parent_title, (SELECT labels_json FROM studio_task_labels l WHERE l.task_id=t.id AND l.org_id=t.org_id AND l.task_scope='PROJECT') AS studio_labels, a.display_name as assignee_name, suggested.display_name as proposed_assignee_name
     FROM tasks t
     LEFT JOIN users a ON a.id = t.assignee_user_id
     LEFT JOIN users suggested ON suggested.id = t.proposed_assignee_user_id
     WHERE t.parent_task_id = ? AND t.trashed_at IS NULL
     ORDER BY t.created_at ASC`,
    [taskId],
  );

  const collaborators = await query(
    db,
    `SELECT tc.user_id, tc.created_at, u.display_name, u.email
     FROM task_collaborators tc
     JOIN users u ON u.id = tc.user_id
     WHERE tc.task_id = ?
     ORDER BY tc.created_at ASC`,
    [taskId],
  );

  const isOverdue = computeIsOverdue(task);

  return {
    task: { ...task, isOverdue },
    allowedActions: taskActions(
      actor,
      task,
      !!(
        await queryFirst<any>(
          db,
          "SELECT is_archived FROM projects WHERE id=?",
          [task.project_id],
        )
      )?.is_archived,
    ),
    events,
    comments,
    checklists,
    subtasks: subtasks.map((t: any) => ({
      ...t,
      allowedActions: taskActions(actor, t),
    })),
    collaborators,
  };
}

/**
 * List tasks for an authorized project with filters (AC-015).
 */
export async function listProjectTasks(
  actor: UserPrincipal,
  projectId: string,
  db: D1Database,
  options: { status?: string; assigneeId?: string } = {},
) {
  assertTaskAccess(actor, projectId);
  await assertProjectOrganisation(db, actor, projectId);

  let sql = `
    SELECT t.*, ${unresolvedDependencySQL()} AS unresolved_dependencies, ${blocksTaskSQL()} AS unblocks_count,
           (SELECT manager.display_name FROM projects p JOIN users manager ON manager.id=p.manager_user_id WHERE p.id=t.project_id AND p.org_id=t.org_id) AS manager_name,
            (SELECT labels_json FROM studio_task_labels l WHERE l.task_id=t.id AND l.org_id=t.org_id AND l.task_scope='PROJECT') AS studio_labels,
           c.display_name as creator_name,
           a.display_name as assignee_name,
           suggested.display_name as proposed_assignee_name,
           s.name as stage_name
    FROM tasks t
    LEFT JOIN users c ON c.id = t.creator_user_id
    LEFT JOIN users a ON a.id = t.assignee_user_id
     LEFT JOIN users suggested ON suggested.id = t.proposed_assignee_user_id
    LEFT JOIN project_stages s ON s.id = t.stage_id AND s.project_id = t.project_id
    WHERE t.trashed_at IS NULL AND t.project_id = ?
  `;
  const params: any[] = [projectId];

  if (options.status && options.status !== "ALL") {
    sql += " AND t.status = ?";
    params.push(options.status);
  }

  if (options.assigneeId) {
    sql += " AND t.assignee_user_id = ?";
    params.push(options.assigneeId);
  }

  sql += " ORDER BY t.created_at DESC";

  const rows = await query<any>(db, sql, params);

  const project = await queryFirst<any>(
    db,
    "SELECT is_archived FROM projects WHERE id=?",
    [projectId],
  );
  return rows.map((r) => ({
    ...r,
    isOverdue: computeIsOverdue(r),
    allowedActions: taskActions(actor, r, !!project?.is_archived),
  }));
}
