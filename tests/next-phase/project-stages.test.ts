import { beforeEach, describe, expect, it } from "vitest";
import { setupMigratedTestDb } from "../test-db";
import { createProjectDraft } from "@/server/domain/projects/draft";
import { onboardExistingProject } from "@/server/domain/projects/onboarding";
import { projectStageNames, saveProjectStages } from "@/server/domain/projects/stages";
import { getProject, updateProjectStage } from "@/server/domain/projects/service";
import { getProjectPlanning, updateTaskPlanning } from "@/server/domain/tasks/planning";
import { createTask } from "@/server/domain/tasks/service";
import type { UserPrincipal } from "@/server/auth/principal";
const org = "org_merveille_main";
const admin: UserPrincipal = {
  id: "admin",
  orgId: org,
  role: "ADMIN",
  roles: ["ADMIN"],
  email: "admin@example.invalid",
  name: "Admin",
  projectMemberships: [],
};
const draft = {
  name: "House",
  stageNames: ["Survey", "Joinery", "Snagging"],
  stage: "Joinery",
  managerUserId: "manager",
  requestKey: "draft_fictional",
};
let db: D1Database, project: string, manager: UserPrincipal;
beforeEach(async () => {
  db = await setupMigratedTestDb();
  for (const id of ["admin", "manager", "client"]) {
    await db
      .prepare("INSERT INTO users(id,email,display_name,status,created_at) VALUES(?,?,?,'ACTIVE',1)")
      .bind(id, id + "@example.invalid", id)
      .run();
    await db
      .prepare(
        "INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES(?,?,?,1,1)",
      )
      .bind("om_" + id, org, id)
      .run();
  }
  await db
    .prepare(
      "INSERT INTO role_assignments(id,org_id,user_id,role,scope,granted_at) VALUES('admin_role',?,?,'ADMIN','GLOBAL',1)",
    )
    .bind(org, admin.id)
    .run();
  project = (await createProjectDraft(admin, draft, db)).projectId;
  manager = {
    ...admin,
    id: "manager",
    role: "MANAGER",
    roles: [],
    projectMemberships: [{ projectId: project, roles: ["MANAGER"] }],
  };
});
async function read() {
  const { stages, project: p } = await getProject(manager, project, db);
  return { stages: stages as any[], currentIndex: 0, expectedRevision: p.revision };
}
describe("Project-specific stage plans", () => {
  it("preserves custom setup and ongoing handover without suggesting prior approval", async () => {
    expect((await read()).stages.map((s) => s.name)).toEqual(draft.stageNames);
    expect((await createProjectDraft(admin, draft, db)).replayed).toBe(true);
    await expect(createProjectDraft(admin, { ...draft, stageNames: ["Joinery"] }, db)).rejects.toThrow(
      /different/,
    );
    const existing = await onboardExistingProject(
      admin,
      {
        ...draft,
        requestKey: "existing",
        code: "F-01",
        siteLocation: "Demo",
        handoverNotes: "Before handover",
        commercialNotes: "Review",
      },
      db,
    );
    const data = await getProject(admin, existing.projectId, db);
    expect(data.project).toMatchObject({ stage: "Joinery", status: "DRAFT", activated_at: null });
    expect(data.stages.every((s) => s.status === "PENDING")).toBe(true);
    expect(projectStageNames(undefined)).toEqual([]);
    for (const input of [null, [" "], ["Survey", "SURVEY "], ["a_b", "a b"], [1]])
      expect(() => projectStageNames(input)).toThrow();
  });
  it("starts with no template and lets the manager add and clear unused stages later", async () => {
    const empty = await createProjectDraft(admin, {
      requestKey: "empty_draft", name: "Unplanned", managerUserId: manager.id,
    }, db);
    project = empty.projectId;
    manager.projectMemberships = [{projectId: project, roles: ["MANAGER"]}];
    const initial = await read();
    expect(initial.stages).toEqual([]);
    expect((await getProject(manager, project, db)).project.stage).toBe("");
    await saveProjectStages(db, manager, project, {...initial, stages:[{name:"Site walk"}]});
    const plan = await read();
    expect(plan.stages.map(s=>s.name)).toEqual(["Site walk"]);
    await saveProjectStages(db, manager, project, {...plan, stages:[], currentIndex:-1});
    expect((await read()).stages).toEqual([]);
    expect((await getProject(manager, project, db)).project.stage).toBe("");
  });
  it("changes order and current stage without dropping stage IDs, task links or deadlines", async () => {
    const p = await read();
    const [survey, joinery] = p.stages;
    const task = await createTask(
      manager,
      {
        projectId: project,
        title: "Detail",
        stageId: joinery.id,
        proposedAssigneeId: manager.id,
        proposedDueDate: "2027-10-12",
      },
      db,
    );
    const next = { ...p, stages: [{ ...joinery, name: "Cabinetry" }, survey, { name: "Move in" }] };
    await saveProjectStages(db, manager, project, next);
    await expect(saveProjectStages(db, manager, project, next)).rejects.toMatchObject({
      code: "CONCURRENCY_CONFLICT",
    });
    const plan = await getProjectPlanning(db, manager, project);
    expect(plan.currentStage).toBe("Cabinetry");
    expect(plan.stages.map((s) => s.name)).toEqual(["Cabinetry", "Survey", "Move in"]);
    expect(plan.tasks[0]).toMatchObject({ stage_id: joinery.id, effective_due_date: "2027-10-12" });
    const updated = await read();
    await expect(
      saveProjectStages(db, manager, project, { ...updated, stages: updated.stages.slice(1) }),
    ).rejects.toThrow(/linked/);
    const move = {
      taskId: task.id,
      expectedRevision: plan.tasks[0].revision,
      action: "SET_STAGE",
      stageId: survey.id,
    };
    await updateTaskPlanning(db, manager, project, move);
    await expect(updateTaskPlanning(db, manager, project, move)).rejects.toThrow(/changed/);
    expect((await getProjectPlanning(db, manager, project)).tasks[0]).toMatchObject({
      stage_id: survey.id,
      effective_due_date: "2027-10-12",
    });
  });
  it("preserves completed stages and rejects stale, foreign, non-manager and archived edits", async () => {
    const p = await read();
    await expect(saveProjectStages(db, admin, project, p)).rejects.toThrow();
    await expect(
      createTask(admin, { projectId: project, title: "Detail", stageId: p.stages[0].id }, db),
    ).rejects.toThrow(/manager/);
    const other = (await createProjectDraft(admin, { ...draft, requestKey: "other_project" }, db))
      .projectId;
    const foreign = (await getProject(admin, other, db)).stages[0].id;
    await expect(
      createTask(manager, { projectId: project, title: "Detail", stageId: foreign }, db),
    ).rejects.toThrow(/open stage/);
    await expect(
      saveProjectStages(db, manager, project, { ...p, stages: [{ id: foreign, name: "No" }] }),
    ).rejects.toThrow();
    await updateProjectStage(
      manager,
      project,
      { stageId: p.stages[1].id, status: "COMPLETED", expectedRevision: 1 },
      db,
    );
    const after = await read();
    await expect(
      saveProjectStages(db, manager, project, { ...after, stages: [after.stages[0]] }),
    ).rejects.toThrow(/pending/);
    await db.prepare("UPDATE projects SET is_archived=1 WHERE id=?").bind(project).run();
    await expect(saveProjectStages(db, manager, project, after)).rejects.toThrow(/read-only/);
  });
});
