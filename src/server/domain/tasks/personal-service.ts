import { businessDateISO } from "@/shared/config";
import { unresolvedDependencySQL, blocksTaskSQL } from "./planning";
import { assertTaskPriority } from "./priority";
import { creationRequest } from "./creation-request";
import { taskExtras } from "@/shared/task-creation";
import { taskTemplates } from "@/shared/studio/definitions";
import { taskActions } from "./actions";
import { ArchiveService } from "../archive/service";
import { isBusinessDate } from "@/shared/validation";
/**
 * Private Personal Tasks, Canonical Subtasks, Checklists, and Collaborators (Stage N01, NAC-003).
 * Personal tasks belong strictly to their owner; colleagues/managers/admins cannot inspect them.
 * Promoting a personal task into a project uses canonical project task commands without
 * silently turning personal dates into official manager deadlines.
 */

import { UserPrincipal, hasCapability } from "@/server/auth/principal";
import {
  assertProjectAccess,
  AuthorizationError,
  canReadInternalNotes,
} from "@/server/auth/policy";
import { query, queryFirst, execute } from "@/server/db";
import { createTask, computeIsOverdue } from "./service";

export interface CreatePersonalTaskInput {
  requestKey?: string;
  checklist?: string[];
  labels?: string[];
  template?: string;
  title: string;
  description?: string;
  priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  dueDate?: string;
  sectionLabel?: string;
  parentTaskId?: string;
  sourceExternalId?: string;
}

// Reuse the same live destination check when the owner shares a private task.
// ?1 is the organization and ?2 the user. The project alias must be p.
const destinationAccess = `
  p.org_id=?1 AND p.is_archived=0
  AND EXISTS (SELECT 1 FROM organization_memberships o JOIN users u ON u.id=o.user_id
              WHERE o.org_id=?1 AND o.user_id=?2 AND o.is_active=1 AND u.status='ACTIVE')
  AND (EXISTS (SELECT 1 FROM project_memberships m
               WHERE m.project_id=p.id AND m.org_id=?1 AND m.user_id=?2 AND m.is_active=1
                 AND m.project_role IN ('MANAGER','TEAM_MEMBER','STAFF'))
       OR EXISTS (SELECT 1 FROM role_assignments r WHERE r.org_id=?1 AND r.user_id=?2
                  AND r.scope='GLOBAL' AND r.role IN ('ADMIN','OWNER') AND r.revoked_at IS NULL))`;

export async function listTaskDestinations(
  actor: UserPrincipal,
  db: D1Database,
) {
  // Filtering after a global limit used to hide older projects from their own team.
  const projects = await query<{ id: string; code: string; name: string }>(
    db,
    `SELECT p.id,p.code,p.name FROM projects p WHERE ${destinationAccess}
     ORDER BY p.name COLLATE NOCASE, p.code`,
    [actor.orgId, actor.id],
  );
  return projects.filter((p) => canReadInternalNotes(actor, p.id));
}

export async function listPersonalTasks(actor: UserPrincipal, db: D1Database) {
  return query<any>(
    db,
    `SELECT *, (SELECT labels_json FROM studio_task_labels l WHERE l.task_id=personal_tasks.id AND l.org_id=personal_tasks.org_id AND l.task_scope='PERSONAL') AS studio_labels FROM personal_tasks
     WHERE owner_user_id = ? AND org_id = ? AND status != 'PROMOTED' AND trashed_at IS NULL
     ORDER BY CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date ASC, created_at DESC`,
    [actor.id, actor.orgId],
  );
}

export async function createPersonalTask(
  actor: UserPrincipal,
  input: CreatePersonalTaskInput,
  db: D1Database,
) {
  assertTaskPriority(input.priority);
  if (!input.title?.trim() || input.title.length > 300) {
    throw new AuthorizationError("Task title is required.", "INVALID_INPUT");
  }

  if (
    input.description !== undefined &&
    (typeof input.description !== "string" || input.description.length > 10000)
  )
    throw new AuthorizationError(
      "Keep the description under 10,000 characters.",
      "INVALID_INPUT",
    );
  if (input.dueDate && !isBusinessDate(input.dueDate))
    throw new AuthorizationError("Choose a valid date.", "INVALID_INPUT");
  if (input.parentTaskId) {
    const parent = await queryFirst<any>(
      db,
      `SELECT id, owner_user_id, parent_task_id FROM personal_tasks WHERE id = ? AND org_id = ? AND trashed_at IS NULL AND status!='PROMOTED'`,
      [input.parentTaskId, actor.orgId],
    );
    if (!parent || parent.owner_user_id !== actor.id) {
      throw new AuthorizationError(
        "Personal parent task not found.",
        "NOT_FOUND",
      );
    }
    if (parent.parent_task_id) {
      throw new AuthorizationError(
        "Only one visible nesting level is supported for subtasks.",
        "INVALID_INPUT",
      );
    }
  }

  const request = await creationRequest(db, actor, input, "PERSONAL");
  const replay = await request?.replay();
  if (replay) return getPersonalTask(actor, replay, db);
  const id = `ptsk_${crypto.randomUUID()}`;
  const now = Date.now();
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO personal_tasks (
      id, org_id, owner_user_id, title, description, priority, status, due_date, section_label, parent_task_id, source_external_id, revision, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'TODO', ?, ?, ?, ?, 1, ?)`,
      )
      .bind(
        ...[
          id,
          actor.orgId,
          actor.id,
          input.title.trim(),
          input.description?.trim() || null,
          input.priority || "MEDIUM",
          input.dueDate || null,
          input.sectionLabel?.trim() || null,
          input.parentTaskId || null,
          input.sourceExternalId || null,
          now,
        ],
      ),
  ];
  if (input.template) {
    const template = taskTemplates.find((t) => t.name === input.template);
    if (!template)
      throw new AuthorizationError(
        "Choose a supported task template.",
        "INVALID_INPUT",
      );
    for (const [i, label] of template.checklist.entries())
      statements.push(
        db
          .prepare(
            "INSERT INTO personal_task_checklist_items(id,personal_task_id,label,is_completed,item_order,created_at) VALUES(?,?,?,0,?,?)",
          )
          .bind(`tpl:${id}:${template.name}:${i}`, id, label, i, now),
      );
  }
  let extras: ReturnType<typeof taskExtras>;
  try {
    extras = taskExtras(input);
  } catch (e: any) {
    throw new AuthorizationError(e.message, "INVALID_INPUT");
  }
  for (const [i, label] of extras.checklist.entries())
    statements.push(
      db
        .prepare(
          "INSERT INTO personal_task_checklist_items(id,personal_task_id,label,is_completed,item_order,created_at) VALUES(?,?,?,0,?,?)",
        )
        .bind(crypto.randomUUID(), id, label, 100 + i, now),
    );
  if (extras.labels.length)
    statements.push(
      db
        .prepare(
          "INSERT INTO studio_task_labels(task_scope,task_id,org_id,labels_json) VALUES('PERSONAL',?,?,?)",
        )
        .bind(id, actor.orgId, JSON.stringify(extras.labels)),
    );
  if (request) statements.push(request.insert(id));
  try {
    await db.batch(statements);
  } catch (error) {
    const replay = await request?.replay();
    if (replay) return getPersonalTask(actor, replay, db);
    throw error;
  }

  return queryFirst<any>(db, `SELECT * FROM personal_tasks WHERE id = ?`, [id]);
}

export async function getPersonalTask(
  actor: UserPrincipal,
  personalTaskId: string,
  db: D1Database,
) {
  const task = await queryFirst<any>(
    db,
    `SELECT * FROM personal_tasks WHERE id = ? AND org_id = ? AND trashed_at IS NULL`,
    [personalTaskId, actor.orgId],
  );
  if (!task) {
    throw new AuthorizationError("Task not found.", "NOT_FOUND");
  }
  if (task.owner_user_id !== actor.id) {
    throw new AuthorizationError(
      "Personal tasks are strictly private to their owner.",
      "FORBIDDEN",
    );
  }
  return task;
}

export async function updatePersonalTask(
  actor: UserPrincipal,
  personalTaskId: string,
  patch: {
    title?: string;
    description?: string | null;
    status?: "TODO" | "IN_PROGRESS" | "BLOCKED" | "COMPLETED" | "CANCELLED";
    priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
    dueDate?: string | null;
    sectionLabel?: string | null;
    expectedRevision?: number;
  },
  db: D1Database,
) {
  const existing = await getPersonalTask(actor, personalTaskId, db);
  if (existing.status === "PROMOTED")
    throw new AuthorizationError(
      "This task has moved to a project.",
      "INVALID_STATE",
    );
  assertTaskPriority(patch.priority);
  if (
    patch.title !== undefined &&
    (typeof patch.title !== "string" ||
      !patch.title.trim() ||
      patch.title.length > 300)
  )
    throw new AuthorizationError(
      "Choose a task title up to 300 characters.",
      "INVALID_INPUT",
    );
  if (
    patch.expectedRevision !== undefined &&
    existing.revision !== patch.expectedRevision
  ) {
    throw new AuthorizationError(
      "Task was updated concurrently. Reload before saving.",
      "CONCURRENCY_CONFLICT",
    );
  }

  if (patch.status === "COMPLETED") {
    const openChild = await queryFirst<{ cnt: number }>(
      db,
      `SELECT COUNT(*) as cnt FROM personal_tasks
       WHERE parent_task_id = ? AND trashed_at IS NULL AND status NOT IN ('COMPLETED', 'CANCELLED', 'PROMOTED')`,
      [personalTaskId],
    );
    if ((openChild?.cnt ?? 0) > 0) {
      throw new AuthorizationError(
        "Complete or cancel unfinished subtasks before completing the parent task.",
        "HAS_UNFINISHED_SUBTASKS",
      );
    }
  }

  if (
    patch.status &&
    !["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED", "CANCELLED"].includes(
      patch.status,
    )
  )
    throw new AuthorizationError(
      "Choose a valid task status.",
      "INVALID_INPUT",
    );
  if (patch.dueDate && !isBusinessDate(patch.dueDate))
    throw new AuthorizationError("Choose a valid date.", "INVALID_INPUT");
  const nextStatus = patch.status ?? existing.status;
  const completedAt =
    nextStatus === "COMPLETED" ? existing.completed_at || Date.now() : null;

  const updated = await execute(
    db,
    `UPDATE personal_tasks
     SET title = ?, description = ?, status = ?, priority = ?, due_date = ?, section_label = ?, completed_at = ?, revision = revision + 1
     WHERE id = ? AND owner_user_id = ? AND revision = ?`,
    [
      patch.title?.trim() || existing.title,
      patch.description !== undefined
        ? patch.description
        : existing.description,
      nextStatus,
      patch.priority ?? existing.priority,
      patch.dueDate !== undefined ? patch.dueDate : existing.due_date,
      patch.sectionLabel !== undefined
        ? patch.sectionLabel
        : existing.section_label,
      completedAt,
      personalTaskId,
      actor.id,
      existing.revision,
    ],
  );
  if (!updated.meta.changes)
    throw new AuthorizationError(
      "Task changed. Reload before saving.",
      "CONCURRENCY_CONFLICT",
    );

  return getPersonalTask(actor, personalTaskId, db);
}

/**
 * Deliberate, reviewed transition from a private personal task into a shared project task (NAC-003).
 * Uses canonical createTask() so staff proposals remain PENDING_ASSIGNMENT for manager review.
 */
export async function promotePersonalTaskToProject(
  actor: UserPrincipal,
  personalTaskId: string,
  input: {
    projectId: string;
    priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
    expectedRevision?: number;
  },
  db: D1Database,
) {
  const personal = await getPersonalTask(actor, personalTaskId, db);
  if (typeof input.projectId !== "string" || !input.projectId.trim())
    throw new AuthorizationError(
      "Choose a project to share the task.",
      "INVALID_INPUT",
    );
  assertProjectAccess(actor, input.projectId);
  if (!canReadInternalNotes(actor, input.projectId)) {
    throw new AuthorizationError(
      "Only internal project members can create project tasks.",
      "FORBIDDEN",
    );
  }
  if (personal.status === "PROMOTED") {
    // A lost response may be retried from the original draft. Only return a
    // still-accessible result for that same project and original revision.
    if (input.expectedRevision === personal.revision - 1) {
      const moved = await queryFirst<{ id: string; status: string }>(
        db,
        `SELECT t.id,t.status FROM tasks t JOIN projects p ON p.id=t.project_id AND p.org_id=t.org_id
         WHERE ${destinationAccess} AND p.id=?3 AND t.id=?4 AND t.trashed_at IS NULL`,
        [
          actor.orgId,
          actor.id,
          input.projectId,
          personal.promoted_project_task_id,
        ],
      );
      if (moved)
        return {
          personalTaskId,
          projectTaskId: moved.id,
          status: moved.status,
        };
    }
    throw new AuthorizationError(
      "This task has already moved to a project.",
      "CONFLICT",
    );
  }
  if (
    input.expectedRevision !== undefined &&
    input.expectedRevision !== personal.revision
  )
    throw new AuthorizationError(
      "Your task changed. Review the details before moving it.",
      "CONCURRENCY_CONFLICT",
    );

  const guard = crypto.randomUUID();
  const manager = hasCapability(actor, "MANAGER", input.projectId);
  // Keep private comments, labels, checklists and subtasks out of the shared project.
  // If the owner edits this task or loses access, roll back the entire creation.
  const created = await createTask(
    actor,
    {
      projectId: input.projectId,
      title: personal.title,
      description: personal.description || undefined,
      priority: input.priority || personal.priority || "MEDIUM",
      proposedDueDate: personal.due_date || undefined,
    },
    db,
    (taskId) => [
      db
        .prepare(
          `INSERT INTO command_assertions(id,ok) SELECT ?3,CASE WHEN
          EXISTS (SELECT 1 FROM personal_tasks WHERE org_id=?1 AND owner_user_id=?2 AND id=?4
                  AND revision=?5 AND trashed_at IS NULL AND status!='PROMOTED')
          AND EXISTS (SELECT 1 FROM projects p WHERE p.id=?6 AND ${destinationAccess})
          AND (?7=0 OR EXISTS (SELECT 1 FROM project_memberships m WHERE m.org_id=?1 AND m.user_id=?2
               AND m.project_id=?6 AND m.is_active=1 AND m.project_role='MANAGER'))
          THEN 1 ELSE 0 END`,
        )
        .bind(
          actor.orgId,
          actor.id,
          guard,
          personalTaskId,
          personal.revision,
          input.projectId,
          Number(manager),
        ),
      db
        .prepare(
          "UPDATE personal_tasks SET status='PROMOTED', promoted_project_task_id=?, revision=revision+1 WHERE id=? AND owner_user_id=?",
        )
        .bind(taskId, personalTaskId, actor.id),
      db
        .prepare(
          `INSERT INTO audit_events(id,org_id,actor_id,entity_type,entity_id,action,scope,new_state,created_at)
         VALUES(?,?,?,'PERSONAL_TASK',?,'PERSONAL_TASK_PROMOTED_TO_PROJECT','PROJECT',?,?)`,
        )
        .bind(
          crypto.randomUUID(),
          actor.orgId,
          actor.id,
          personalTaskId,
          JSON.stringify({ projectId: input.projectId, projectTaskId: taskId }),
          Date.now(),
        ),
      db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guard),
    ],
  ).catch((error: unknown) => {
    if (
      error instanceof Error &&
      /CHECK constraint failed: (?:command_assertions|ok)/.test(error.message)
    )
      throw new AuthorizationError(
        "This task or your access changed. Check the project and try again.",
        "CONCURRENCY_CONFLICT",
      );
    throw error;
  });
  return { personalTaskId, projectTaskId: created.id, status: created.status };
}

/**
 * Canonical task extensions: checklists, 1-level subtasks, and project-scoped collaborators.
 */
export async function addTaskChecklistItem(
  actor: UserPrincipal,
  taskId: string,
  label: string,
  db: D1Database,
) {
  const task = await queryFirst<any>(
    db,
    `SELECT id, project_id, org_id FROM tasks WHERE id = ? AND org_id = ? AND trashed_at IS NULL`,
    [taskId, actor.orgId],
  );
  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");
  await ArchiveService.assertProjectNotArchived(db, task.project_id);
  if (!canReadInternalNotes(actor, task.project_id)) {
    throw new AuthorizationError("Forbidden", "FORBIDDEN");
  }
  if (!label?.trim()) {
    throw new AuthorizationError(
      "Checklist item label is required.",
      "INVALID_INPUT",
    );
  }

  const countRow = await queryFirst<{ cnt: number }>(
    db,
    `SELECT COUNT(*) as cnt FROM task_checklist_items WHERE task_id = ?`,
    [taskId],
  );
  const id = `chk_${crypto.randomUUID()}`;
  await execute(
    db,
    `INSERT INTO task_checklist_items (id, task_id, label, is_completed, item_order, created_at)
     VALUES (?, ?, ?, 0, ?, ?)`,
    [id, taskId, label.trim(), (countRow?.cnt ?? 0) + 1, Date.now()],
  );
  return { id, taskId, label: label.trim(), isCompleted: false };
}

export async function toggleTaskChecklistItem(
  actor: UserPrincipal,
  itemId: string,
  isCompleted: boolean,
  db: D1Database,
) {
  const item = await queryFirst<any>(
    db,
    `SELECT c.*, t.project_id, t.org_id FROM task_checklist_items c JOIN tasks t ON t.id = c.task_id WHERE c.id = ?`,
    [itemId],
  );
  if (!item || item.org_id !== actor.orgId) {
    throw new AuthorizationError("Checklist item not found.", "NOT_FOUND");
  }
  await ArchiveService.assertProjectNotArchived(db, item.project_id);
  if (!canReadInternalNotes(actor, item.project_id)) {
    throw new AuthorizationError("Forbidden", "FORBIDDEN");
  }
  await execute(
    db,
    `UPDATE task_checklist_items SET is_completed = ? WHERE id = ?`,
    [isCompleted ? 1 : 0, itemId],
  );
  return { id: itemId, isCompleted };
}

export async function addTaskCollaborator(
  actor: UserPrincipal,
  taskId: string,
  collaboratorUserId: string,
  db: D1Database,
) {
  const task = await queryFirst<any>(
    db,
    `SELECT id, project_id, org_id FROM tasks WHERE id = ? AND org_id = ? AND trashed_at IS NULL`,
    [taskId, actor.orgId],
  );
  if (!task) throw new AuthorizationError("Task not found.", "NOT_FOUND");
  await ArchiveService.assertProjectNotArchived(db, task.project_id);
  if (!canReadInternalNotes(actor, task.project_id)) {
    throw new AuthorizationError("Forbidden", "FORBIDDEN");
  }

  // Collaborator MUST already be an active internal member of the project (cannot grant access)
  const member = await queryFirst<any>(
    db,
    `SELECT project_role FROM project_memberships
     WHERE project_id = ? AND user_id = ? AND is_active = 1
       AND project_role IN ('MANAGER', 'PROJECT_MANAGER', 'TEAM_MEMBER', 'STAFF', 'ARCHITECT', 'DIRECTOR')`,
    [task.project_id, collaboratorUserId],
  );
  if (!member) {
    throw new AuthorizationError(
      "Collaborator must already be an active internal member of this project.",
      "FORBIDDEN",
    );
  }

  await execute(
    db,
    `INSERT OR IGNORE INTO task_collaborators (task_id, user_id, added_by_user_id, created_at)
     VALUES (?, ?, ?, ?)`,
    [taskId, collaboratorUserId, actor.id, Date.now()],
  );
  return { taskId, userId: collaboratorUserId };
}

/**
 * Unified My Tasks read combining assigned project tasks (only for active project memberships)
 * and the owner's private personal tasks.
 */
export async function getMyTasksUnified(
  actor: UserPrincipal,
  db: D1Database,
  scope: "MY_WORK" | "ASSIGNED" | "CREATED" | "FOLLOWING" = "MY_WORK",
) {
  const projectRead = query<any>(
    db,
    `SELECT DISTINCT t.*,
       CASE WHEN t.status='PENDING_ASSIGNMENT' THEN EXISTS(
         SELECT 1 FROM notifications n WHERE n.dedupe_key=json_array('ASSIGNMENT_REQUEST',t.org_id,t.id,p.manager_user_id,?)
       ) ELSE 0 END AS reminder_today, ${unresolvedDependencySQL()} AS unresolved_dependencies, ${blocksTaskSQL()} AS unblocks_count, (SELECT title FROM tasks parent WHERE parent.id=t.parent_task_id AND parent.org_id=t.org_id) AS parent_title, (SELECT labels_json FROM studio_task_labels l WHERE l.task_id=t.id AND l.org_id=t.org_id AND l.task_scope='PROJECT') AS studio_labels, p.name as project_name, p.code as project_code, u.display_name as assignee_name, suggested.display_name as proposed_assignee_name, manager.display_name as manager_name
     FROM tasks t
     JOIN projects p ON p.id = t.project_id

     LEFT JOIN users u ON u.id = t.assignee_user_id
     LEFT JOIN users suggested ON suggested.id = t.proposed_assignee_user_id
     LEFT JOIN users manager ON manager.id = p.manager_user_id
     WHERE t.trashed_at IS NULL AND t.org_id = ?
       AND (?=1 OR EXISTS(SELECT 1 FROM project_memberships pm WHERE pm.org_id=t.org_id AND pm.project_id=t.project_id AND pm.user_id=? AND pm.is_active=1 AND pm.project_role IN ('MANAGER','TEAM_MEMBER','STAFF')))
       AND ((? IN ('MY_WORK','ASSIGNED') AND t.assignee_user_id=?) OR (? IN ('MY_WORK','CREATED') AND t.creator_user_id=?) OR (? IN ('MY_WORK','FOLLOWING') AND EXISTS(SELECT 1 FROM task_collaborators tc WHERE tc.task_id=t.id AND tc.user_id=?)) OR (?='MY_WORK' AND t.status='PENDING_ASSIGNMENT' AND t.proposed_assignee_user_id=?) OR (?='MY_WORK' AND t.status='PENDING_ASSIGNMENT' AND EXISTS(SELECT 1 FROM project_memberships review_manager WHERE review_manager.org_id=t.org_id AND review_manager.project_id=t.project_id AND review_manager.user_id=? AND review_manager.is_active=1 AND review_manager.project_role='MANAGER')))
       AND p.is_archived = 0 AND p.org_id=t.org_id
     ORDER BY CASE WHEN t.effective_due_date IS NULL THEN 1 ELSE 0 END, t.effective_due_date ASC, t.created_at DESC`,
    [
      businessDateISO(),
      actor.orgId,
      hasCapability(actor, "ADMIN") || hasCapability(actor, "OWNER") ? 1 : 0,
      actor.id,
      scope,
      actor.id,
      scope,
      actor.id,
      scope,
      actor.id,
      scope,
      actor.id,
      scope,
      actor.id,
    ],
  );

  const [projectTasks, personal] = await Promise.all([
    projectRead,
    scope === "FOLLOWING" ? [] : listPersonalTasks(actor, db),
  ]);

  const items = [
    ...projectTasks.map((t) => ({
      id: t.id,
      scope: "PROJECT" as const,
      projectId: t.project_id,
      projectCode: t.project_code,
      projectName: t.project_name,
      parentTaskId: t.parent_task_id,
      parentTitle: t.parent_title,
      title: t.title,
      description: t.description?.slice(0, 360) || null,
      waitingDependencies: t.unresolved_dependencies || 0,
      unblocksCount: t.unblocks_count || 0,
      plannedStartDate: t.planned_start_date || null,
      isMilestone: !!t.is_milestone,
      blockerReason:
        t.status === "BLOCKED" ? t.blocker_reason?.slice(0, 360) || null : null,
      status: t.status,
      priority: t.priority,
      dueDate: t.effective_due_date,
      isOverdue: computeIsOverdue(t),
      sectionLabel: t.section_label || null,
      labels: JSON.parse(t.studio_labels || "[]"),
      assigneeName: t.assignee_name || "Unassigned",
      assigneeId: t.assignee_user_id,
      proposedAssigneeId: t.proposed_assignee_user_id,
      proposedAssigneeName: t.proposed_assignee_name || null,
      proposedDueDate: t.proposed_due_date,
      managerName: t.manager_name || null,
      assignmentPending: t.status === "PENDING_ASSIGNMENT",
      revision: t.revision,
      allowedActions: taskActions(actor,t),
      reminderToday: !!t.reminder_today,
      link: `/projects/${t.project_id}/tasks?taskId=${t.id}`,
    })),
    ...personal.map((pt) => ({
      id: pt.id,
      scope: "PERSONAL" as const,
      projectId: null,
      projectCode: "PERSONAL",
      projectName: "Personal (Private)",
      parentTaskId: pt.parent_task_id,
      title: pt.title,
      description: pt.description?.slice(0, 360) || null,
      status: pt.status,
      priority: pt.priority,
      dueDate: pt.due_date,
      isOverdue: computeIsOverdue({
        status: pt.status,
        effective_due_date: pt.due_date,
      }),
      sectionLabel: pt.section_label || null,
      assigneeName: actor.name,
      labels: JSON.parse(pt.studio_labels || "[]"),
      revision: pt.revision,
      link: `/waiting?personalTaskId=${pt.id}`,
    })),
  ];

  return { items };
}

/**
 * Authorized Team-Member Task View (NAC-003 / 02-simple-workspace.md).
 * Shows only shared project tasks assigned to targetUserId in projects where actor also holds
 * internal read access. Never exposes private personal_tasks or out-of-scope projects.
 */
export async function getTeamMemberProjectTasks(
  actor: UserPrincipal,
  targetUserId: string,
  db: D1Database,
) {
  const isInternalActor =
    hasCapability(actor, "ADMIN") ||
    hasCapability(actor, "OWNER") ||
    actor.projectMemberships.some((m) =>
      (m.roles || [m.projectRole]).some((r) =>
        [
          "MANAGER",
          "PROJECT_MANAGER",
          "TEAM_MEMBER",
          "STAFF",
          "ARCHITECT",
          "DIRECTOR",
        ].includes(r || ""),
      ),
    );
  if (!isInternalActor) {
    throw new AuthorizationError(
      "Team task views are restricted to internal practice members.",
      "FORBIDDEN",
    );
  }

  const rows = await query<any>(
    db,
    `SELECT DISTINCT t.*, ${unresolvedDependencySQL()} AS unresolved_dependencies, ${blocksTaskSQL()} AS unblocks_count, (SELECT title FROM tasks parent WHERE parent.id=t.parent_task_id AND parent.org_id=t.org_id) AS parent_title, (SELECT labels_json FROM studio_task_labels l WHERE l.task_id=t.id AND l.org_id=t.org_id AND l.task_scope='PROJECT') AS studio_labels, p.name as project_name, p.code as project_code, u.display_name as assignee_name, suggested.display_name as proposed_assignee_name, manager.display_name as manager_name
     FROM tasks t
     JOIN projects p ON p.id = t.project_id
     JOIN project_memberships target_pm ON target_pm.project_id = t.project_id AND target_pm.user_id = ? AND target_pm.is_active = 1
     LEFT JOIN users u ON u.id = t.assignee_user_id
     LEFT JOIN users suggested ON suggested.id = t.proposed_assignee_user_id
     LEFT JOIN users manager ON manager.id = p.manager_user_id
     WHERE t.trashed_at IS NULL AND t.org_id = ? AND p.is_archived = 0
       AND (t.assignee_user_id = ? OR EXISTS (SELECT 1 FROM task_collaborators tc WHERE tc.task_id = t.id AND tc.user_id = ?))
     ORDER BY CASE WHEN t.effective_due_date IS NULL THEN 1 ELSE 0 END, t.effective_due_date ASC`,
    [targetUserId, actor.orgId, targetUserId, targetUserId],
  );

  // Filter strictly to projects the viewing actor has internal permission to read
  const visible = rows.filter((t) => canReadInternalNotes(actor, t.project_id));
  return {
    targetUserId,
    items: visible.map((t) => ({
      id: t.id,
      scope: "PROJECT" as const,
      projectId: t.project_id,
      projectCode: t.project_code,
      projectName: t.project_name,
      parentTaskId: t.parent_task_id,
      parentTitle: t.parent_title,
      title: t.title,
      status: t.status,
      priority: t.priority,
      waitingDependencies: t.unresolved_dependencies || 0,
      unblocksCount: t.unblocks_count || 0,
      plannedStartDate: t.planned_start_date,
      isMilestone: !!t.is_milestone,
      dueDate: t.effective_due_date,
      isOverdue: computeIsOverdue(t),
      labels: JSON.parse(t.studio_labels || "[]"),
      assigneeName: t.assignee_name || "Unassigned",
      assigneeId: t.assignee_user_id,
      proposedAssigneeId: t.proposed_assignee_user_id,
      proposedAssigneeName: t.proposed_assignee_name || null,
      proposedDueDate: t.proposed_due_date,
      managerName: t.manager_name || null,
      assignmentPending: t.status === "PENDING_ASSIGNMENT",
      revision: t.revision,
      allowedActions: taskActions(actor, t),
      link: `/projects/${t.project_id}/tasks?taskId=${t.id}`,
    })),
  };
}
