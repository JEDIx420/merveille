import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupMigratedTestDb } from "../test-db";
import { activateProject, getProject } from "@/server/domain/projects/service";
import { onboardExistingProject } from "@/server/domain/projects/onboarding";
import { advanceStudioScope } from "@/server/domain/changes/studio-scope";
import { ChangesService } from "@/server/domain/changes/service";
import type { UserPrincipal } from "@/server/auth/principal";

vi.mock("@/shared/studio-delivery", () => ({ directDelivery: true }));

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
  project = (await onboardExistingProject(admin, {
    name: "House", managerUserId: "manager", mainClientUserId: "client", requestKey: "handover",
    code: "E-01", siteLocation: "Site", handoverNotes: "Surveyed",
  }, db)).projectId;
  manager = {
    ...admin,
    id: "manager",
    role: "MANAGER",
    roles: [],
    projectMemberships: [{ projectId: project, roles: ["MANAGER"] }],
  };
});

describe("Studio delivery", () => {
  it("requires a current manager, without creating a plan or posting commercial data", async () => {
    const data = await getProject(manager, project, db, {includeSetup:true});
    expect(data.stages).toEqual([]);
    expect(data.project.stage).toBe("");
    const rev = data.project.revision;
    await expect(activateProject(admin, project, db, rev)).rejects.toThrow();
    await expect(activateProject(manager, project, db, rev + 1)).rejects.toThrow();
    await expect(activateProject(manager, project, db, rev)).resolves.toMatchObject({ status:"ACTIVE" });
    await activateProject(manager, project, db, rev);
    expect((await getProject(manager, project, db)).project.status).toBe("ACTIVE");
    expect(await db.prepare("SELECT COUNT(*) AS n FROM project_events WHERE event_type='PROJECT_ACTIVATED'").first()).toEqual({n:1});
    for (const table of ["quotations","invoices","external_commercial_clearances","receipts"])
      expect(await db.prepare("SELECT COUNT(*) AS n FROM " + table).first()).toEqual({n:0});
  });
  it("keeps main-client scope approval and manager authorization separate from pricing", async () => {
    const client: UserPrincipal = {
      ...admin, id:"client", role:"MAIN_CLIENT", roles:[],
      projectMemberships:[{projectId:project,roles:["MAIN_CLIENT"],contractualAuthority:true}],
    };
    const {id} = await ChangesService.createChangeRequest(db, manager, {
      title:"Extra storage", description:"Add a cabinet", sourceType:"DISCUSSION", projectId:project,
    });
    const act = (actor: UserPrincipal, action:string, expectedStatus:string, versionNumber=1) =>
      advanceStudioScope(db, actor, project, {changeRequestId:id, action, expectedStatus, versionNumber});
    await expect(act(manager, "issue_estimate", "REQUESTED")).rejects.toThrow();
    await expect(act(manager, "authorize", "REQUESTED")).rejects.toThrow();
    await act(manager, "request_review", "REQUESTED");
    await expect(act(manager, "accept_scope", "SCOPE_REVIEW")).rejects.toThrow();
    await expect(act(client, "accept_scope", "SCOPE_REVIEW", 2)).rejects.toThrow();
    await act(client, "accept_scope", "SCOPE_REVIEW");
    await expect(act(client, "authorize", "SCOPE_ACCEPTED")).rejects.toThrow();
    await expect(act(manager, "authorize", "SCOPE_ACCEPTED")).resolves.toMatchObject({status:"AUTHORIZED"});
    await act(manager, "start_work", "AUTHORIZED");
    await expect(act(manager, "complete_work", "IN_PROGRESS")).resolves.toMatchObject({status:"COMPLETED"});
    expect(await db.prepare("SELECT COUNT(*) AS n FROM change_request_versions").first()).toEqual({n:0});
  });
});
