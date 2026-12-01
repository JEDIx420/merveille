import { beforeEach, expect, it } from "vitest";
import { setupMigratedTestDb } from "../test-db";
import {
  createTask,
  assignTask,
  changeTaskDeadline,
  completeTask,
  getTask,
  listProjectTasks,
} from "@/server/domain/tasks/service";
import {
  createPersonalTask,
  updatePersonalTask,
  getMyTasksUnified,
} from "@/server/domain/tasks/personal-service";
import type { UserPrincipal } from "@/server/auth/principal";

const org = "org_merveille_main",
  project = "assignment_project";
const principal = (id: string, role: any, name: string): UserPrincipal => ({
  id,
  name,
  email: `${id}@example.invalid`,
  orgId: org,
  role,
  roles: role === "ADMIN" ? ["ADMIN"] : [],
  projectMemberships:
    role === "ADMIN"
      ? []
      : [{ projectId: project, projectRole: role, roles: [role] }],
});
const manager = principal("assignment_manager", "MANAGER", "Fictional manager");
const staff = principal(
  "assignment_staff",
  "TEAM_MEMBER",
  "Fictional designer",
);
const admin = principal("assignment_admin", "ADMIN", "Fictional administrator");
let db: D1Database;
beforeEach(async () => {
  db = await setupMigratedTestDb();
  for (const p of [manager, staff, admin]) {
    await db
      .prepare(
        "INSERT INTO users(id,email,display_name,status,created_at) VALUES(?,?,?,'ACTIVE',1)",
      )
      .bind(p.id, p.email, p.name)
      .run();
    await db
      .prepare(
        "INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES(?,?,?,1,1)",
      )
      .bind(`om_${p.id}`, org, p.id)
      .run();
  }
  await db
    .prepare(
      "INSERT INTO projects(id,org_id,code,name,stage,status,manager_user_id,created_at) VALUES(?,?,'ASG','Fictional studio','Schematic Design','ACTIVE',?,1)",
    )
    .bind(project, org, manager.id)
    .run();
  for (const p of [manager, staff])
    await db
      .prepare(
        "INSERT INTO project_memberships(id,org_id,project_id,user_id,project_role,is_active,assigned_at) VALUES(?,?,?,?,?,1,1)",
      )
      .bind(`pm_${p.id}`, org, project, p.id, p.role)
      .run();
});

it("retains the chosen person and date throughout My Work and project reads without converting ADMIN into MANAGER", async () => {
  const task = await createTask(
    admin,
    {
      projectId: project,
      title: "Review garden room",
      proposedAssigneeId: staff.id,
      proposedDueDate: "2026-12-08",
      priority: "HIGH",
    },
    db,
  );
  const item = (await getMyTasksUnified(admin, db)).items.find(
    (t) => t.id === task.id,
  )!;
  expect(item).toMatchObject({
    assigneeId: null,
    assigneeName: "Unassigned",
    dueDate: null,
    proposedAssigneeId: staff.id,
    proposedAssigneeName: staff.name,
    proposedDueDate: "2026-12-08",
    assignmentPending: true,
    managerName: manager.name,
    priority: "HIGH",
    allowedActions: { complete: false, start: false, assign: false },
  });
  const detail = await getTask(admin, task.id, db);
  expect(detail.task).toMatchObject({
    assignee_user_id: null,
    effective_due_date: null,
    proposed_assignee_user_id: staff.id,
    proposed_assignee_name: staff.name,
    proposed_due_date: "2026-12-08",
    manager_name: manager.name,
  });
  expect((await listProjectTasks(admin, project, db))[0]).toMatchObject({
    manager_name: manager.name,
    proposed_assignee_name: staff.name,
  });
  await expect(
    assignTask(
      admin,
      task.id,
      { assigneeUserId: staff.id, dueDate: "2026-12-08", expectedRevision: 1 },
      db,
    ),
  ).rejects.toThrow("Only project managers");
});

it("shows requested work to its proposed recipient in My Work but keeps Assigned to me official-only", async () => {
  const task = await createTask(
    admin,
    {
      projectId: project,
      title: "Requested design review",
      proposedAssigneeId: staff.id,
    },
    db,
  );
  expect((await getMyTasksUnified(staff, db)).items.map((t) => t.id)).toEqual([
    task.id,
  ]);
  expect((await getMyTasksUnified(staff, db, "ASSIGNED")).items).toHaveLength(
    0,
  );
  expect((await getMyTasksUnified(staff, db, "CREATED")).items).toHaveLength(0);
  expect((await getMyTasksUnified(staff, db, "FOLLOWING")).items).toHaveLength(
    0,
  );
  await expect(
    completeTask(staff, task.id, { expectedRevision: 1 }, db),
  ).rejects.toThrow();
  await assignTask(
    manager,
    task.id,
    { assigneeUserId: staff.id, dueDate: "2026-12-08", expectedRevision: 1 },
    db,
  );
  expect(
    (await getMyTasksUnified(staff, db, "ASSIGNED")).items[0],
  ).toMatchObject({
    assigneeId: staff.id,
    assigneeName: staff.name,
    proposedAssigneeId: null,
    proposedAssigneeName: null,
    proposedDueDate: null,
    assignmentPending: false,
    allowedActions: { complete: true },
  });
});

it("lets the manager assign and revise a parent while open children remain, preserving the completion guard", async () => {
  const parent = await createTask(
    admin,
    {
      projectId: project,
      title: "Garden room package",
      proposedAssigneeId: staff.id,
    },
    db,
  );
  const child = await createTask(
    admin,
    {
      projectId: project,
      title: "Check door opening",
      parentTaskId: parent.id,
      proposedAssigneeId: staff.id,
    },
    db,
  );
  await assignTask(
    manager,
    parent.id,
    { assigneeUserId: staff.id, dueDate: "2026-12-08", expectedRevision: 1 },
    db,
  );
  await changeTaskDeadline(
    manager,
    parent.id,
    {
      dueDate: "2026-12-10",
      reason: "Coordinate consultant review",
      expectedRevision: 2,
    },
    db,
  );
  expect((await getTask(manager, parent.id, db)).task).toMatchObject({
    status: "TODO",
    original_due_date: "2026-12-08",
    effective_due_date: "2026-12-10",
    revision: 3,
  });
  expect((await getTask(manager, child.id, db)).task.status).toBe(
    "PENDING_ASSIGNMENT",
  );
  await expect(
    completeTask(manager, parent.id, { expectedRevision: 3 }, db),
  ).rejects.toThrow("subtasks");
});

it("removes proposed work after membership revocation or archival", async () => {
  const task = await createTask(
    admin,
    {
      projectId: project,
      title: "Restricted request",
      proposedAssigneeId: staff.id,
    },
    db,
  );
  expect((await getMyTasksUnified(staff, db)).items).toHaveLength(1);
  await db
    .prepare("UPDATE project_memberships SET is_active=0 WHERE user_id=?")
    .bind(staff.id)
    .run();
  expect((await getMyTasksUnified(staff, db)).items).toHaveLength(0);
  expect((await getMyTasksUnified(admin, db)).items.map((t) => t.id)).toContain(
    task.id,
  );
  await db
    .prepare("UPDATE projects SET is_archived=1 WHERE id=?")
    .bind(project)
    .run();
  expect((await getMyTasksUnified(admin, db)).items).toHaveLength(0);
});

it("includes actionable pending review in the current manager's My Work without treating it as assigned", async () => {
  const task = await createTask(
    staff,
    {
      projectId: project,
      title: "Manager needs to review",
      proposedAssigneeId: staff.id,
    },
    db,
  );
  const review = (await getMyTasksUnified(manager, db)).items;
  expect(review).toHaveLength(1);
  expect(review[0]).toMatchObject({
    id: task.id,
    assignmentPending: true,
    assigneeId: null,
    allowedActions: { assign: true, complete: false },
  });
  expect((await getMyTasksUnified(manager, db, "ASSIGNED")).items).toHaveLength(
    0,
  );
  await db
    .prepare("UPDATE project_memberships SET is_active=0 WHERE user_id=?")
    .bind(manager.id)
    .run();
  expect((await getMyTasksUnified(manager, db)).items).toHaveLength(0);
});

it("rejects unsupported priorities in every canonical write before changing records", async () => {
  await expect(
    createTask(
      admin,
      {
        projectId: project,
        title: "Malformed priority",
        priority: "critical" as any,
      },
      db,
    ),
  ).rejects.toThrow("valid task priority");
  expect(await listProjectTasks(admin, project, db)).toHaveLength(0);
  await expect(
    createPersonalTask(
      staff,
      { title: "Malformed private priority", priority: "critical" as any },
      db,
    ),
  ).rejects.toThrow("valid task priority");
  const personal = await createPersonalTask(
    staff,
    { title: "Private review", priority: "LOW" },
    db,
  );
  await expect(
    updatePersonalTask(staff, personal.id, { priority: "critical" as any }, db),
  ).rejects.toThrow("valid task priority");
  expect((await getMyTasksUnified(staff, db)).items[0].priority).toBe("LOW");
  const task = await createTask(
    manager,
    {
      projectId: project,
      title: "Official review",
      proposedAssigneeId: staff.id,
      priority: "HIGH",
    },
    db,
  );
  await expect(
    assignTask(
      manager,
      task.id,
      {
        assigneeUserId: staff.id,
        dueDate: "2026-12-08",
        priority: "critical" as any,
        expectedRevision: 1,
      },
      db,
    ),
  ).rejects.toThrow("valid task priority");
  expect((await getTask(manager, task.id, db)).task).toMatchObject({
    priority: "HIGH",
    revision: 1,
  });
  await assignTask(
    manager,
    task.id,
    {
      assigneeUserId: staff.id,
      dueDate: "2026-12-08",
      priority: "URGENT",
      expectedRevision: 1,
    },
    db,
  );
  expect((await getTask(manager, task.id, db)).task).toMatchObject({
    priority: "URGENT",
    revision: 2,
  });
});
