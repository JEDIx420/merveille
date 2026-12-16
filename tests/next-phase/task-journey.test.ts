import { respondToOwnRequest } from "@/server/domain/tasks/request-actions";
import { NotificationService } from "@/server/notifications/service";
import { describe, beforeEach, it, expect } from "vitest";
import { setupMigratedTestDb } from "../test-db";
import {
  createTask,
  cancelTask,
  assignTask,
  completeTask,
  getTask,
} from "@/server/domain/tasks/service";
import {
  getMyTasksUnified,
  createPersonalTask,
  updatePersonalTask,
  promotePersonalTaskToProject,
  listTaskDestinations,
  getPersonalTask,
} from "@/server/domain/tasks/personal-service";
import {
  claimTaskCompletion,
  setAppearance,
} from "@/server/experience/service";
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
  expect((await getMyTasksUnified(staff, db, "ASSIGNED")).items).toHaveLength(
    0,
  );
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

it("only a current manager can cancel an open task, retaining one reason even after retries", async () => {
  const task = await createTask(
    staff,
    { projectId: project, title: "Duplicate survey", priority: "URGENT" },
    db,
  );
  expect(task.status).toBe("PENDING_ASSIGNMENT");
  const managerView = await getTask(manager, task.id, db);
  expect(managerView.allowedActions.cancel).toBe(true);
  await expect(cancelTask(admin, task.id, "Duplicate", db, 1)).rejects.toThrow(
    /Only project managers/,
  );
  await expect(cancelTask(manager, task.id, " ", db, 1)).rejects.toThrow(
    /reason/,
  );
  await expect(
    cancelTask(manager, task.id, "Duplicate", db, 2),
  ).rejects.toThrow(/changed/);
  await cancelTask(manager, task.id, "  Duplicate  ", db, 1);
  await cancelTask(manager, task.id, "Repeated", db, 1);
  const view = await getTask(manager, task.id, db);
  expect(view.task).toMatchObject({ status: "CANCELLED", revision: 2 });
  expect(view.events.filter((e) => e.event_type === "TASK_CANCELLED")).toEqual([
    expect.objectContaining({ reason: "Duplicate" }),
  ]);
});
it("lists only live destinations even when over 50 unrelated newer projects exist", async () => {
  await db
    .prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<55)
    INSERT INTO projects(id,org_id,code,name,stage,status,created_at)
    SELECT 'other_'||i,?,'OTHER'||i,'Other house','Design Development','ACTIVE',i+10 FROM n`,
    )
    .bind(org)
    .run();
  expect(await listTaskDestinations(staff, db)).toEqual([
    { id: project, name: "Journey house", code: "JRN" },
  ]);
  expect(await listTaskDestinations(client, db)).toEqual([]);
  await db
    .prepare("UPDATE projects SET is_archived=1 WHERE id=?")
    .bind(project)
    .run();
  expect(await listTaskDestinations(staff, db)).toEqual([]);
});
it("moves the saved personal fields once and keeps checklist and assignment authority private", async () => {
  const personal = await createPersonalTask(
    staff,
    {
      title: "Review the plan",
      description: "Shared brief",
      checklist: ["Private note"],
      priority: "HIGH",
      dueDate: "2026-12-17",
    },
    db,
  );
  await expect(
    promotePersonalTaskToProject(
      staff,
      personal.id,
      { projectId: project, expectedRevision: 2 },
      db,
    ),
  ).rejects.toThrow(/changed/);
  const moved = await promotePersonalTaskToProject(
    staff,
    personal.id,
    { projectId: project, expectedRevision: 1 },
    db,
  );
  const detail = await getTask(manager, moved.projectTaskId, db);
  expect(detail.task).toMatchObject({
    project_name: "Journey house",
    project_code: "JRN",
    status: "PENDING_ASSIGNMENT",
    description: "Shared brief",
    priority: "HIGH",
    proposed_due_date: "2026-12-17",
    effective_due_date: null,
    assignee_user_id: null,
  });
  expect(detail.checklists).toEqual([]);
  expect(await getPersonalTask(staff, personal.id, db)).toMatchObject({
    status: "PROMOTED",
    promoted_project_task_id: moved.projectTaskId,
  });
  expect(
    await promotePersonalTaskToProject(
      staff,
      personal.id,
      { projectId: project, expectedRevision: 1 },
      db,
    ),
  ).toEqual(moved);
  await expect(
    updatePersonalTask(staff, personal.id, { status: "TODO" }, db),
  ).rejects.toThrow();
  expect((await getMyTasksUnified(staff, db)).items.map((t) => t.id)).toEqual([
    moved.projectTaskId,
  ]);
});
it("moving a personal subtask does not leave an invisible blocker on its parent", async () => {
  const parent = await createPersonalTask(
    staff,
    { title: "Private parent" },
    db,
  );
  const child = await createPersonalTask(
    staff,
    { title: "Team review", parentTaskId: parent.id },
    db,
  );
  await expect(
    updatePersonalTask(staff, parent.id, { status: "COMPLETED" }, db),
  ).rejects.toThrow(/unfinished subtasks/);
  await promotePersonalTaskToProject(
    staff,
    child.id,
    { projectId: project, expectedRevision: 1 },
    db,
  );
  expect(
    await updatePersonalTask(staff, parent.id, { status: "COMPLETED" }, db),
  ).toMatchObject({ status: "COMPLETED" });
});
it("rolls back a move and cancellation if access changes before writing", async () => {
  const personal = await createPersonalTask(
    staff,
    { title: "Private draft" },
    db,
  );
  const task = await createTask(
    staff,
    { title: "Shared item", projectId: project },
    db,
  );
  await db
    .prepare("UPDATE project_memberships SET is_active=0 WHERE project_id=?")
    .bind(project)
    .run();
  await expect(
    promotePersonalTaskToProject(
      staff,
      personal.id,
      { projectId: project },
      db,
    ),
  ).rejects.toThrow();
  await expect(
    cancelTask(manager, task.id, "Duplicate", db, 1),
  ).rejects.toThrow();
  expect(await getPersonalTask(staff, personal.id, db)).toMatchObject({
    status: "TODO",
    revision: 1,
  });
  expect(
    (await db.prepare("SELECT title,status FROM tasks").all()).results,
  ).toEqual([{ title: "Shared item", status: "PENDING_ASSIGNMENT" }]);
});
it("claims only the actor's successful task completion and honors Off", async () => {
  const { id } = await createTask(
    manager,
    {
      projectId: project,
      title: "Approval notes",
      proposedAssigneeId: staff.id,
    },
    db,
  );
  expect(await claimTaskCompletion(db, staff, id, "PROJECT")).toBe(false);
  await completeTask(staff, id, { expectedRevision: 1 }, db);
  await expect(cancelTask(manager, id, "Duplicate", db, 2)).rejects.toThrow(
    /Reopen/,
  );
  expect(await claimTaskCompletion(db, manager, id, "PROJECT")).toBe(false);
  expect(await claimTaskCompletion(db, staff, id, "PROJECT")).toBe(true);
  expect(await claimTaskCompletion(db, staff, id, "PROJECT")).toBe(false);
  const personal = await createPersonalTask(
    staff,
    { title: "Private draft" },
    db,
  );
  await updatePersonalTask(staff, personal.id, { status: "COMPLETED" }, db);
  expect(await claimTaskCompletion(db, manager, personal.id, "PERSONAL")).toBe(
    false,
  );
  await setAppearance(db, staff, { theme: "dark", celebrations: "off" });
  expect(await claimTaskCompletion(db, staff, personal.id, "PERSONAL")).toBe(
    false,
  );
  await setAppearance(db, staff, { theme: "dark", celebrations: "reduced" });
  expect(await claimTaskCompletion(db, staff, personal.id, "PERSONAL")).toBe(
    true,
  );
  expect(await claimTaskCompletion(db, staff, personal.id, "PERSONAL")).toBe(
    false,
  );
});

describe("Pending assignment decisions", () => {
  beforeEach(async () => {
    await db.prepare("UPDATE projects SET manager_user_id=? WHERE id=?").bind(manager.id,project).run();
  });
  const request = () => createTask(staff, {
    projectId: project, title: "Check timber finish", proposedAssigneeId: manager.id,
    proposedDueDate: "2026-12-04",
  }, db);
  const follow = {action:"FOLLOW_UP" as const,expectedRevision:1};
  const withdraw = {action:"WITHDRAW_REQUEST" as const,expectedRevision:1,reason:"Client changed the finish"};
  it("delivers at most one daily portal reminder, preserves proposals, and retires reminders on assignment", async () => {
    const {id} = await request();
    expect((await getTask(staff,id,db)).allowedActions).toMatchObject({followUp:true,withdrawRequest:true,assign:false,complete:false});
    expect((await getTask(manager,id,db)).allowedActions).toMatchObject({followUp:false,withdrawRequest:false,assign:true,deadline:false,complete:false});
    await respondToOwnRequest(db,staff,id,follow);
    await respondToOwnRequest(db,staff,id,follow);
    expect((await getMyTasksUnified(staff,db)).items[0]).toMatchObject({reminderToday:true});
    const pending = await getTask(staff,id,db);
    expect(pending.task).toMatchObject({status:"PENDING_ASSIGNMENT",effective_due_date:null,assignee_user_id:null,revision:1});
    expect(pending.events.filter((event:any)=>event.event_type==="TASK_FOLLOWED_UP")).toHaveLength(1);
    const inbox = await NotificationService.listUserNotifications(db, manager);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({occurrenceCount:1,context:{title:"Check timber finish",actionLabel:"Review assignment",urgency:"REVIEW"}});
    expect(await NotificationService.listUserNotifications(db, staff)).toHaveLength(0);
    await db.prepare("UPDATE project_memberships SET is_active=0 WHERE user_id=?").bind(manager.id).run();
    expect(await NotificationService.listUserNotifications(db, manager)).toHaveLength(0);
    await db.prepare("UPDATE project_memberships SET is_active=1 WHERE user_id=?").bind(manager.id).run();
    await assignTask(manager,id,{assigneeUserId:staff.id,dueDate:"2026-12-30",expectedRevision:1},db);
    expect(await NotificationService.listUserNotifications(db, manager)).toHaveLength(0);
    await expect(respondToOwnRequest(db,staff,id,withdraw)).rejects.toMatchObject({code:"INVALID_STATE"});
    await expect(respondToOwnRequest(db,staff,id,follow)).rejects.toMatchObject({code:"INVALID_STATE"});
  });
  it("withdraws only the creator's unchanged, unassigned request and keeps the reason in history", async () => {
    const {id} = await request();
    for (const other of [manager,admin,client]) {
      await expect(respondToOwnRequest(db,other,id,withdraw)).rejects.toThrow();
      await expect(respondToOwnRequest(db,other,id,follow)).rejects.toThrow();
    }
    await expect(respondToOwnRequest(db,staff,id,{...withdraw,expectedRevision:2})).rejects.toMatchObject({code:"CONCURRENCY_CONFLICT"});
    await expect(respondToOwnRequest(db,staff,id,{...withdraw,reason:" "})).rejects.toMatchObject({code:"INVALID_INPUT"});
    await respondToOwnRequest(db,staff,id,withdraw);
    const changed = await getTask(staff,id,db);
    expect(changed.task).toMatchObject({status:"CANCELLED",revision:2,trashed_at:null});
    expect(changed.events).toContainEqual(expect.objectContaining({event_type:"TASK_REQUEST_WITHDRAWN",actor_id:staff.id,reason:withdraw.reason}));
    await expect(assignTask(manager,id,{assigneeUserId:staff.id,dueDate:"2026-12-30"},db)).rejects.toMatchObject({code:"INVALID_STATE"});
    await expect(respondToOwnRequest(db,staff,id,withdraw)).rejects.toMatchObject({code:"INVALID_STATE"});
  });
  it("fails closed for revoked access, archived projects and unfinished subtasks", async () => {
    const {id} = await request();
    await db.prepare("UPDATE project_memberships SET is_active=0 WHERE user_id=?").bind(staff.id).run();
    for (const command of [follow,withdraw]) await expect(respondToOwnRequest(db,staff,id,command)).rejects.toMatchObject({code:"CONCURRENCY_CONFLICT"});
    await db.prepare("UPDATE project_memberships SET is_active=1 WHERE user_id=?").bind(staff.id).run();
    await createTask(staff,{projectId:project,parentTaskId:id,title:"Test sample"},db);
    await expect(respondToOwnRequest(db,staff,id,withdraw)).rejects.toMatchObject({code:"CONCURRENCY_CONFLICT"});
    await db.prepare("UPDATE projects SET is_archived=1 WHERE id=?").bind(project).run();
    for (const command of [follow,withdraw]) await expect(respondToOwnRequest(db,staff,id,command)).rejects.toMatchObject({code:"INVALID_STATE"});
    expect((await getTask(staff,id,db)).task.status).toBe("PENDING_ASSIGNMENT");
    expect(await NotificationService.listUserNotifications(db,manager)).toHaveLength(0);
  });
});
