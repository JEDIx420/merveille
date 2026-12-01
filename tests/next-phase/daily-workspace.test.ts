import { beforeEach, it, expect } from "vitest";
import { setupMigratedTestDb } from "../test-db";
import {
  createTask,
  completeTask,
  getTask,
  listProjectTasks,
} from "@/server/domain/tasks/service";
import {
  createPersonalTask,
  updatePersonalTask,
  getMyTasksUnified,
} from "@/server/domain/tasks/personal-service";
import { taskTrash, listTrash } from "@/server/domain/tasks/trash";
import {
  listCelebrations,
  claimCelebration,
  setAppearance,
} from "@/server/experience/service";
import { updateOwnProfile } from "@/server/domain/identity/profile";
import { createProjectDraft } from "@/server/domain/projects/draft";
import type { UserPrincipal } from "@/server/auth/principal";
let db: D1Database;
const org = "org_merveille_main",
  pid = "daily-project";
function actor(id: string, role: any): UserPrincipal {
  return {
    id,
    name: id,
    email: `${id}@example.invalid`,
    orgId: org,
    role,
    roles: role === "ADMIN" ? [role] : [],
    projectMemberships:
      role === "ADMIN"
        ? []
        : [{ projectId: pid, projectRole: role, roles: [role] }],
  };
}
const manager = actor("daily-manager", "MANAGER"),
  staff = actor("daily-staff", "TEAM_MEMBER"),
  admin = actor("daily-admin", "ADMIN"),
  client = actor("daily-client", "MAIN_CLIENT");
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
      .bind(`om-${p.id}`, org, p.id)
      .run();
  }
  await db
    .prepare(
      "INSERT INTO projects(id,org_id,code,name,stage,status,created_at) VALUES(?,?,'DAILY','Fictional House','Schematic Design','DRAFT',1)",
    )
    .bind(pid, org)
    .run();
  for (const p of [manager, staff, client])
    await db
      .prepare(
        "INSERT INTO project_memberships(id,org_id,project_id,user_id,project_role,is_active,assigned_at) VALUES(?,?,?,?,?,1,1)",
      )
      .bind(`pm-${p.id}`, org, pid, p.id, p.role)
      .run();
  await db
    .prepare(
      "INSERT INTO role_assignments(id,org_id,user_id,role,scope,granted_at) VALUES('daily-admin-grant',?,?,'ADMIN','GLOBAL',1)",
    )
    .bind(org, admin.id)
    .run();
});
it("replays creation atomically without duplicate tasks, checklist items or events", async () => {
  const input = {
    requestKey: "daily-request-001",
    projectId: pid,
    title: "Review atrium",
    checklist: ["Dimensions"],
  };
  const [a, b] = await Promise.all([
    createTask(manager, input, db),
    createTask(manager, input, db),
  ]);
  expect(a.id).toBe(b.id);
  expect((await listProjectTasks(manager, pid, db)).length).toBe(1);
  expect((await getTask(manager, a.id, db)).checklists.length).toBe(1);
  await expect(
    createTask(manager, { ...input, title: "Changed" }, db),
  ).rejects.toThrow("different details");
  const privateInput = {
    title: "Private review",
    requestKey: "private-request-001",
  };
  const [p, q] = await Promise.all([
    createPersonalTask(staff, privateInput, db),
    createPersonalTask(staff, privateInput, db),
  ]);
  expect(p.id).toBe(q.id);
});
it("keeps personal celebration events owner-only, claim-once and preference/current-state checked", async () => {
  const p = await createPersonalTask(staff, { title: "Private review" }, db);
  await updatePersonalTask(
    staff,
    p.id,
    { status: "COMPLETED", expectedRevision: 1 },
    db,
  );
  const events = await listCelebrations(db, staff);
  const event = events.find((e) => e.projectName === "Private task")!;
  expect(event).toBeTruthy();
  expect(
    (await listCelebrations(db, admin)).some((e) => e.id === event.id),
  ).toBe(false);
  expect(await claimCelebration(db, admin, event.id)).toBe(false);
  expect(await claimCelebration(db, staff, event.id)).toBe(true);
  expect(await claimCelebration(db, staff, event.id)).toBe(false);
  await updatePersonalTask(
    staff,
    p.id,
    { status: "TODO", expectedRevision: 2 },
    db,
  );
  await updatePersonalTask(
    staff,
    p.id,
    { status: "COMPLETED", expectedRevision: 3 },
    db,
  );
  await setAppearance(db, staff, { theme: "dark", celebrations: "off" });
  expect(await listCelebrations(db, staff)).toEqual([]);
  const e = await db
    .prepare("SELECT id FROM personal_celebration_events WHERE revision=4")
    .first<any>();
  expect(await claimCelebration(db, staff, e.id)).toBe(false);
});
it("restores only descendants trashed in the same batch and excludes removed work from completion guards", async () => {
  const p = await createPersonalTask(staff, { title: "Parent" }, db);
  const a = await createPersonalTask(
    staff,
    { title: "Earlier removed", parentTaskId: p.id },
    db,
  );
  const b = await createPersonalTask(
    staff,
    { title: "Current child", parentTaskId: p.id },
    db,
  );
  await taskTrash(db, staff, {
    scope: "PERSONAL",
    id: a.id,
    expectedRevision: 1,
  });
  await taskTrash(db, staff, {
    scope: "PERSONAL",
    id: p.id,
    expectedRevision: 1,
  });
  expect((await getMyTasksUnified(staff, db)).items).toHaveLength(0);
  await taskTrash(db, staff, {
    scope: "PERSONAL",
    id: p.id,
    restore: true,
    expectedRevision: 2,
  });
  expect((await getMyTasksUnified(staff, db)).items.map((t) => t.id)).toEqual(
    expect.arrayContaining([p.id, b.id]),
  );
  expect((await listTrash(db, staff)).map((t) => t.id)).toEqual([a.id]);
  await updatePersonalTask(
    staff,
    b.id,
    { status: "COMPLETED", expectedRevision: 3 },
    db,
  );
  await updatePersonalTask(
    staff,
    p.id,
    { status: "COMPLETED", expectedRevision: 3 },
    db,
  );
});
it("guards project removal, private ownership, linked workflows and archived restoration", async () => {
  const p = await createTask(
    manager,
    { projectId: pid, title: "Assigned", proposedAssigneeId: staff.id },
    db,
  );
  await expect(
    taskTrash(db, staff, { scope: "PROJECT", id: p.id, expectedRevision: 1 }),
  ).rejects.toThrow("Only the manager");
  await taskTrash(db, manager, {
    scope: "PROJECT",
    id: p.id,
    expectedRevision: 1,
  });
  expect(await listProjectTasks(manager, pid, db)).toEqual([]);
  await expect(
    completeTask(manager, p.id, { expectedRevision: 2 }, db),
  ).rejects.toThrow("not found");
  const privateTask = await createPersonalTask(staff, { title: "Private" }, db);
  await expect(
    taskTrash(db, admin, {
      scope: "PERSONAL",
      id: privateTask.id,
      expectedRevision: 1,
    }),
  ).rejects.toThrow("unavailable");
  await db
    .prepare("UPDATE projects SET is_archived=1 WHERE id=?")
    .bind(pid)
    .run();
  await expect(
    taskTrash(db, manager, {
      scope: "PROJECT",
      id: p.id,
      restore: true,
      expectedRevision: 2,
    }),
  ).rejects.toThrow();
});
it("allows a creator to remove an unassigned proposal but never grants manager authority", async () => {
  const p = await createTask(
    staff,
    { projectId: pid, title: "Proposal", proposedAssigneeId: staff.id },
    db,
  );
  expect(p.status).toBe("PENDING_ASSIGNMENT");
  await taskTrash(db, staff, {
    scope: "PROJECT",
    id: p.id,
    expectedRevision: 1,
  });
  await taskTrash(db, staff, {
    scope: "PROJECT",
    id: p.id,
    restore: true,
    expectedRevision: 2,
  });
  expect((await getTask(staff, p.id, db)).task.status).toBe(
    "PENDING_ASSIGNMENT",
  );
});
it("creates a minimal setup-pending project idempotently without client or activation grants", async () => {
  const input = {
    name: "Garden studio",
    managerUserId: manager.id,
    requestKey: "draft-project-001",
  };
  const p = await createProjectDraft(admin, input, db);
  expect(await createProjectDraft(admin, input, db)).toMatchObject({
    projectId: p.projectId,
    replayed: true,
  });
  const row = await db
    .prepare("SELECT * FROM projects WHERE id=?")
    .bind(p.projectId)
    .first<any>();
  expect(row.status).toBe("DRAFT");
  expect(row.main_client_user_id).toBeNull();
  const grants = await db
    .prepare("SELECT * FROM project_memberships WHERE project_id=?")
    .bind(p.projectId)
    .all<any>();
  expect(grants.results.map((g) => g.project_role)).toEqual(["MANAGER"]);
  await expect(createProjectDraft(staff, input, db)).rejects.toThrow();
});
it("edits only the current account name and keeps identity and access unchanged", async () => {
  await updateOwnProfile(db, staff, "Studio colleague");
  const row = await db
    .prepare("SELECT email,display_name FROM users WHERE id=?")
    .bind(staff.id)
    .first<any>();
  expect(row).toMatchObject({
    display_name: "Studio colleague",
    email: staff.email,
  });
  await expect(updateOwnProfile(db, staff, " ")).rejects.toThrow();
  await expect(updateOwnProfile(db, staff, "name\ncontrol")).rejects.toThrow();
});
it("suppresses queued task reminders and rejects stale jobs inserts without rewriting delivered history", async () => {
  const t = await createTask(
    manager,
    { projectId: pid, title: "Removed work", proposedAssigneeId: staff.id },
    db,
  );
  const insert = (id: string, status: string) =>
    db
      .prepare(
        "INSERT INTO notifications(id,org_id,user_id,project_id,source_entity_type,source_entity_id,dedupe_key,channel,title,body_text,status,created_at) VALUES(?,?,?,?,'TASK',?,?,'PORTAL','Review task','Fictional reminder',?,1)",
      )
      .bind(id, org, staff.id, pid, t.id, id, status)
      .run();
  await insert("queued-daily", "QUEUED");
  await insert("delivered-daily", "DELIVERED");
  await taskTrash(db, manager, {
    id: t.id,
    scope: "PROJECT",
    expectedRevision: 1,
  });
  await insert("late-daily", "QUEUED");
  const rows = (
    await db
      .prepare("SELECT id,status FROM notifications WHERE source_entity_id=?")
      .bind(t.id)
      .all<any>()
  ).results;
  expect(rows).toEqual(
    expect.arrayContaining([
      { id: "queued-daily", status: "SUPPRESSED" },
      { id: "delivered-daily", status: "DELIVERED" },
    ]),
  );
  expect(rows).toHaveLength(2);
});
