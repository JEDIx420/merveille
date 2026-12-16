import { beforeEach, describe, it, expect } from "vitest";
import { setupMigratedTestDb } from "../test-db";
import { UserPrincipal } from "@/server/auth/principal";
import {
  preferences,
  savePreferences,
  projectProgress,
  personalDetail,
} from "@/server/workspace/service";
import {
  createTask,
  completeTask,
  getTask,
  startTask,
} from "@/server/domain/tasks/service";
import {
  createPersonalTask,
  updatePersonalTask,
  addTaskChecklistItem,
} from "@/server/domain/tasks/personal-service";
import {listProjects} from "@/server/domain/projects/service";
import { saveProjectCategory } from "@/server/workspace/project-category";
import { studioPreferences } from "@/server/workspace/studio";
import { taskTrash } from "@/server/domain/tasks/trash";
import { cancelTask, reopenTask } from "@/server/domain/tasks/service";
import { POST as disabledVoice } from "@/app/api/voice/dictate/route";
const org = "org_merveille_main",
  project = "simple_project";
const principal = (id: string, role: string): UserPrincipal => ({
  id,
  name: id,
  email: `${id}@example.invalid`,
  orgId: org,
  role: role as any,
  roles: [],
  projectMemberships: [
    { projectId: project, projectRole: role as any, roles: [role as any] },
  ],
});
const manager = principal("simple_manager", "MANAGER"),
  staff = principal("simple_staff", "TEAM_MEMBER"),
  client = principal("simple_client", "MAIN_CLIENT");
let db: D1Database;
beforeEach(async () => {
  db = await setupMigratedTestDb();
  for (const p of [manager, staff, client]) {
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
      "INSERT INTO projects(id,org_id,code,name,status,stage,created_at) VALUES(?,?,?,'Fictional studio project','ACTIVE','Design Development',1)",
    )
    .bind(project, org, "SIMPLE")
    .run();
  for(const p of [manager,staff,client]) await db.prepare('INSERT INTO project_memberships(id,org_id,project_id,user_id,project_role,is_active,assigned_at) VALUES(?,?,?,?,?,1,1)').bind('pm_'+p.id,org,project,p.id,p.projectMemberships[0].projectRole).run();
});
describe("Simpler workspace boundaries", () => {
  it("keeps sort direction and cross-project grouping personal and validates the view", async () => {
    const view = {
      name: "Studio by project", view: "LIST", filter: "ALL", group: "PROJECT",
      density: "COMPACT", search: "", sort: "ASSIGNEE", reverse: true, pinned: true,
    };
    await studioPreferences(db, staff, "personal", { views: [view] });
    expect((await studioPreferences(db, staff, "personal")).views).toEqual([view]);
    expect((await studioPreferences(db, manager, "personal")).views).toEqual([]);
    await expect(studioPreferences(db, staff, project, { views: [view] })).rejects.toThrow(/valid saved views/);
    await expect(studioPreferences(db, staff, "personal", { views: [{ ...view, reverse: "false" }] })).rejects.toThrow(/valid saved views/);
    await expect(studioPreferences(db, staff, "personal", { views: [{ ...view, pinned: "false" }] })).rejects.toThrow(/valid saved views/);
    const legacy = { ...view, group: "NONE", sort: "PRIORITY", reverse: undefined };
    await studioPreferences(db, staff, project, { views: [legacy] });
    expect((await studioPreferences(db, staff, project)).views[0].sort).toBe("PRIORITY");
  });
  it("keeps category names and colors private across projects, users and saved views", async () => {
    const category = { name: "Residential refit", color: "teal" };
    await saveProjectCategory(db, staff, project, { ...category, name: " Residential  refit " });
    await studioPreferences(db, staff, project, { views: [] });
    await savePreferences(db, staff, { favorites: [project], view: "CALENDAR" });
    expect((await listProjects(staff, db))[0]).toMatchObject({ category });
    expect((await listProjects(staff, db, { includeHandoff: true }))[0]).toMatchObject({ category });
    expect((await listProjects(manager, db))[0]).not.toHaveProperty("category");
    expect((await listProjects(client, db))[0]).not.toHaveProperty("category");
    const former = { ...client, id: staff.id };
    expect((await listProjects(former, db))[0]).not.toHaveProperty("category");
    expect((await listProjects(former, db))[0]).not.toHaveProperty("category_json");
    await expect(saveProjectCategory(db, former, project, category)).rejects.toThrow(/internal/);
    await saveProjectCategory(db, staff, project, null);
    expect((await listProjects(staff, db))[0]).not.toHaveProperty("category");
    expect(await preferences(db, staff)).toEqual({ favorites: [project], view: "CALENDAR" });
  });
  it("rejects invalid categories and rechecks current project access on save", async () => {
    for (const value of [undefined, {}, { name: " ", color: "sky" }, { name: "x".repeat(41), color: "teal" }, { name: "Office", color: "unsafe" }])
      await expect(saveProjectCategory(db, staff, project, value)).rejects.toThrow(/color/);
    const category = { name: "Office", color: "sky" };
    await expect(saveProjectCategory(db, { ...staff, orgId: "elsewhere" }, project, category)).rejects.toThrow(/unavailable/);
    await db.prepare("UPDATE project_memberships SET is_active=0 WHERE user_id=?").bind(staff.id).run();
    await expect(saveProjectCategory(db, staff, project, category)).rejects.toThrow(/unavailable/);
    await db.prepare("UPDATE projects SET is_archived=1 WHERE id=?").bind(project).run();
    await expect(saveProjectCategory(db, manager, project, category)).rejects.toThrow(/archived/);
  });
  it("keeps Home, progress and portfolio totals aligned after completion, reopening, cancellation and Trash", async () => {
    const work = await createTask(manager, {
      projectId: project, title: "Review sign-off", proposedAssigneeId: staff.id, proposedDueDate: "2023-01-01",
    }, db);
    const other = await createTask(manager, {
      projectId: project, title: "Spare", proposedAssigneeId: manager.id,
    }, db);
    await cancelTask(manager, other.id, "Duplicate", db, 1);
    const verify = async (total: number, completed: number, overdue: number, completions: number) => {
      for (const includeHandoff of [false, true]) {
        const [row] = await listProjects(staff, db, { includeHandoff });
        expect(row).toMatchObject({ task_count: total, completed_count: completed });
      }
      const progress = await projectProgress(db, staff, project);
      expect(progress).toMatchObject({ total, completed, overdue, open: total - completed });
      expect(progress.weeks.at(-1)?.count).toEqual(completions);
    };
    await verify(1, 0, 1, 0);
    await completeTask(staff, work.id, { expectedRevision: 1 }, db);
    await verify(1, 1, 0, 1);
    await reopenTask(manager, work.id, { expectedRevision: 2, category: "ADMINISTRATIVE", reason: "Review once more" }, db);
    await verify(1, 0, 1, 1);
    await completeTask(staff, work.id, { expectedRevision: 3 }, db);
    await verify(1, 1, 0, 2);
    await taskTrash(db, manager, { scope: "PROJECT", id: work.id, expectedRevision: 4 });
    await verify(0, 0, 0, 0);
    await expect(projectProgress(db, { ...staff, orgId: "elsewhere" }, project)).rejects.toThrow(/unavailable/);
  });
  it("persists separate personal view/favorites and rejects unavailable project IDs", async () => {
    expect(await preferences(db, staff)).toEqual({
      view: "LIST",
      favorites: [],
    });
    await savePreferences(db, staff, { view: "BOARD", favorites: [project] });
    expect((await preferences(db, staff)).view).toBe("BOARD");
    expect((await preferences(db, manager)).favorites).toEqual([]);
    await expect(
      savePreferences(db, staff, { favorites: ["not_assigned"] }),
    ).rejects.toThrow("Project unavailable");
    await expect(
      savePreferences(db, staff, { view: "INVALID" }),
    ).rejects.toThrow("valid workspace");
  });
  it("progress uses project tasks, excludes cancellation, and never exposes private personal work", async () => {
    const t = await createTask(
      manager,
      { projectId: project, title: "Issue plan", proposedAssigneeId: staff.id },
      db,
    );
    await completeTask(
      staff,
      t.id,
      { completionNote: "Checked and finished", expectedRevision: 1 },
      db,
    );
    await createTask(
      manager,
      { projectId: project, title: "Coordinate details" },
      db,
    );
    await createPersonalTask(staff, { title: "Private note" }, db);
    const d = await projectProgress(db, staff, project);
    expect(d.total).toBe(2);
    expect(d.completed).toBe(1);
    expect(d.percent).toBe(50);
    const clientProjects=await listProjects(client,db);
    expect(clientProjects).toHaveLength(1);
    expect(clientProjects[0]).not.toHaveProperty("task_count");
    expect(clientProjects[0]).not.toHaveProperty("member_names");
    expect(d.weeks.reduce((s, w) => s + w.count, 0)).toBe(1);
    await expect(projectProgress(db, client, project)).rejects.toThrow(
      /internal/,
    );
    await expect(
      projectProgress(db, { ...staff, projectMemberships: [] }, project),
    ).rejects.toThrow();
  });
  it("shows the next confirmed handoff only on the internal portfolio", async () => {
    const portfolio = async (p: UserPrincipal) => (await listProjects(p, db, { includeHandoff: true }))[0];
    await createTask(staff, { projectId: project, title: "Proposed", proposedAssigneeId: manager.id, proposedDueDate: "2027-02-01" }, db);
    expect(await portfolio(staff)).toMatchObject({
      handoff_requested: manager.name, handoff_requested_date: "2027-02-01",
      handoff_assignee: null, next_deadline: null,
    });
    expect(await portfolio(client)).not.toHaveProperty("handoff_requested");
    const next = await createTask(manager, { projectId: project, title: "Issue plans", proposedAssigneeId: staff.id, proposedDueDate: "2027-02-02" }, db);
    await createTask(manager, { projectId: project, title: "Issue elevations", proposedAssigneeId: manager.id, proposedDueDate: "2027-02-03" }, db);
    await createPersonalTask(staff, { title: "Private work" }, db);
    expect(await portfolio(staff)).toMatchObject({
      task_count: 3, handoff_id: next.id, handoff_title: "Issue plans",
      handoff_assignee: staff.name, next_deadline: "2027-02-02",
    });
    expect(await portfolio(client)).not.toHaveProperty("handoff_title");
    expect((await listProjects(staff, db))[0]).not.toHaveProperty("handoff_title");
    await completeTask(staff, next.id, { completionNote: "Done", expectedRevision: 1 }, db);
    expect(await portfolio(manager)).toMatchObject({ completed_count: 1, handoff_title: "Issue elevations" });
  });
  it("only an owner can read personal details/comments and stale personal updates fail", async () => {
    const t = await createPersonalTask(staff, { title: "Private sketch" }, db);
    await db
      .prepare("INSERT INTO personal_task_comments VALUES(?,?,?,?)")
      .bind("comment", t.id, "Private comment", 1)
      .run();
    expect((await personalDetail(db, staff, t.id)).comments[0].body_text).toBe(
      "Private comment",
    );
    await expect(personalDetail(db, manager, t.id)).rejects.toThrow(/private/);
    await updatePersonalTask(
      staff,
      t.id,
      { status: "IN_PROGRESS", expectedRevision: 1 },
      db,
    );
    await expect(
      updatePersonalTask(
        staff,
        t.id,
        { status: "COMPLETED", expectedRevision: 1 },
        db,
      ),
    ).rejects.toThrow(/concurrently/);
    await expect(
      updatePersonalTask(staff, t.id, { dueDate: "bad" }, db),
    ).rejects.toThrow(/valid date/);
  });
  it("action metadata retains manager authority and archived task extensions stay read-only", async () => {
    const t = await createTask(
      manager,
      {
        projectId: project,
        title: "Prepare elevations",
        proposedAssigneeId: staff.id,
      },
      db,
    );
    expect((await getTask(staff, t.id, db)).allowedActions.assign).toBe(false);
    expect((await getTask(manager, t.id, db)).allowedActions.assign).toBe(true);
    await startTask(staff, t.id, db, 1);
    await expect(startTask(staff, t.id, db, 1)).rejects.toThrow(/changed/);
    await db
      .prepare("UPDATE projects SET is_archived=1 WHERE id=?")
      .bind(project)
      .run();
    expect((await getTask(manager, t.id, db)).allowedActions.complete).toBe(
      false,
    );
    await expect(
      addTaskChecklistItem(staff, t.id, "New archived item", db),
    ).rejects.toThrow(/archived/i);
  });
  it("retired voice endpoint rejects before parsing audio or obtaining any AI binding", async () => {
    const r = await disabledVoice();
    expect(r.status).toBe(410);
    expect((await r.json()).code).toBe("VOICE_DISABLED");
  });
});
