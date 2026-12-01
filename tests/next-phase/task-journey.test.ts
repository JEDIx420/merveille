import { beforeEach, it, expect } from "vitest";
import { setupMigratedTestDb } from "../test-db";
import {
  createTask,
  assignTask,
  completeTask,
  getTask,
} from "@/server/domain/tasks/service";
import {
  getMyTasksUnified,
  createPersonalTask,
} from "@/server/domain/tasks/personal-service";
import type { UserPrincipal } from "@/server/auth/principal";
const org = "org_merveille_main",
  project = "journey_project";
const person = (id: string, role: any, roles: any[] = []): UserPrincipal => ({
  id,
  name: id,
  email: `${id}@example.invalid`,
  orgId: org,
  role,
  roles,
  projectMemberships:
    role === "ADMIN"
      ? []
      : [{ projectId: project, roles: [role], projectRole: role }],
});
const manager = person("journey_manager", "MANAGER"),
  staff = person("journey_staff", "TEAM_MEMBER"),
  admin = person("journey_admin", "ADMIN", ["ADMIN"]),
  client = person("journey_client", "MAIN_CLIENT");
let db: D1Database;
beforeEach(async () => {
  db = await setupMigratedTestDb();
  for (const p of [manager, staff, admin, client]) {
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
      .bind("om_" + p.id, org, p.id)
      .run();
  }
  await db
    .prepare(
      "INSERT INTO projects(id,org_id,code,name,stage,status,created_at) VALUES(?,?,'JRN','Journey house','Design Development','ACTIVE',1)",
    )
    .bind(project, org)
    .run();
  for (const p of [manager, staff, client])
    await db
      .prepare(
        "INSERT INTO project_memberships(id,org_id,project_id,user_id,project_role,is_active,assigned_at) VALUES(?,?,?,?,?,1,1)",
      )
      .bind("pm_" + p.id, org, project, p.id, p.role)
      .run();
});
it("keeps ADMIN suggestions separate and visible to their creator, then manager confirms", async () => {
  const t = await createTask(
    admin,
    {
      projectId: project,
      title: "Review courtyard",
      proposedAssigneeId: staff.id,
      proposedDueDate: "2026-12-04",
      checklist: ["Review dimensions"],
    },
    db,
  );
  let row = (await getTask(admin, t.id, db)).task;
  expect(row.assignee_user_id).toBeNull();
  expect(row.proposed_assignee_user_id).toBe(staff.id);
  expect(row.effective_due_date).toBeNull();
  expect((await getMyTasksUnified(admin, db)).items.map((t) => t.id)).toContain(
    t.id,
  );
  expect((await getMyTasksUnified(admin, db, "ASSIGNED")).items).toHaveLength(
    0,
  );
  const requested = (await getMyTasksUnified(staff, db)).items;
  expect(requested).toHaveLength(1);
  expect(requested[0]).toMatchObject({
    id: t.id,
    assigneeId: null,
    proposedAssigneeId: staff.id,
    proposedAssigneeName: staff.name,
    assignmentPending: true,
    allowedActions: { complete: false, start: false },
  });
  expect((await getMyTasksUnified(staff, db, "ASSIGNED")).items).toHaveLength(0);
  await expect(
    assignTask(
      admin,
      t.id,
      { assigneeUserId: staff.id, dueDate: "2026-12-04" },
      db,
    ),
  ).rejects.toThrow(/Only project managers/);
  await assignTask(
    manager,
    t.id,
    { assigneeUserId: staff.id, dueDate: "2026-12-04", expectedRevision: 1 },
    db,
  );
  row = (await getTask(staff, t.id, db)).task;
  expect(row.proposed_assignee_user_id).toBeNull();
  expect((await getMyTasksUnified(staff, db, "ASSIGNED")).items).toHaveLength(
    1,
  );
  await completeTask(staff, t.id, { expectedRevision: 2 }, db);
  expect((await getTask(staff, t.id, db)).task.status).toBe("COMPLETED");
});
it("rejects ineligible suggested assignees and atomically creates extras", async () => {
  await expect(
    createTask(
      admin,
      { projectId: project, title: "Invalid", proposedAssigneeId: client.id },
      db,
    ),
  ).rejects.toThrow(/active internal/);
  const t = await createTask(
    manager,
    {
      projectId: project,
      title: "Design",
      proposedAssigneeId: staff.id,
      labels: ["Architecture"],
      checklist: ["Check plan"],
    },
    db,
  );
  expect((await getTask(manager, t.id, db)).checklists).toHaveLength(1);
  expect(
    (
      await db
        .prepare("SELECT labels_json FROM studio_task_labels WHERE task_id=?")
        .bind(t.id)
        .first<any>()
    ).labels_json,
  ).toContain("Architecture");
  await expect(
    createTask(
      staff,
      { projectId: project, title: "Denied labels", labels: ["Architecture"] },
      db,
    ),
  ).rejects.toThrow(/manager/);
});
it("creator views respect membership revocation and never include another person's private task", async () => {
  const t = await createTask(
    staff,
    { projectId: project, title: "Suggested work" },
    db,
  );
  await createPersonalTask(
    manager,
    { title: "Private manager work", labels: ["Coordination"] },
    db,
  );
  expect(
    (await getMyTasksUnified(staff, db, "CREATED")).items.map((t) => t.id),
  ).toEqual([t.id]);
  await db
    .prepare("UPDATE project_memberships SET is_active=0 WHERE user_id=?")
    .bind(staff.id)
    .run();
  expect((await getMyTasksUnified(staff, db)).items).toHaveLength(0);
});
