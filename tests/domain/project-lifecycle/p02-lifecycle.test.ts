import { createLead, listLeads, moveLeadToTrash, updateLeadStage } from "@/server/domain/enquiries/leads-service";
import { describe, it, expect, beforeEach } from "vitest";
import { setupMigratedTestDb } from "../../test-db";
import { execute, query, queryFirst } from "@/server/db";
import { FinanceService } from "@/server/domain/finance/service";
import { UserPrincipal } from "@/server/auth/principal";
import {
  createEnquiry,
  recordFeasibilityStudy,
  closeEnquiry,
  convertEnquiryToProject,
  linkDealToProject,
  listEnquiries,
  getEnquiry,
} from "@/server/domain/enquiries/service";
import {
  listProjects,
  getProject,
  activateProject,
  updateProjectStage,
  pauseProject,
  resumeProject,
} from "@/server/domain/projects/service";

describe("Phase P02: Project Portfolios, Lifecycle, and Enquiry Intake", () => {
  let db: D1Database;
  const orgId = "org_merveille_main";

  // Principals
  const adminUser: UserPrincipal = {
    id: "usr_admin_001",
    email: "admin@merveilledesigns.com",
    name: "Merveille Admin",
    orgId,
    role: "ADMIN", roles: ["ADMIN"],
    projectMemberships: [],
    isSynthetic: false,
  };

  const managerUser: UserPrincipal = {
    id: "usr_mgr_p02",
    email: "lead.architect.p02@merveilledesigns.com",
    name: "Lead Architect",
    orgId,
    role: "MANAGER", roles: [], intakeAccess: true,
    projectMemberships: [{ projectId: "prj_1" , projectRole: "MANAGER" }, { projectId: "prj_2" , projectRole: "MANAGER" }, { projectId: "prj_demo" , projectRole: "MANAGER" }, { projectId: "prj_gate" , projectRole: "MANAGER" }],
    isSynthetic: false,
  };

  const mainClientUser: UserPrincipal = {
    id: "usr_client_multi",
    email: "george.kurian@clientfamily.com",
    name: "George Kurian",
    orgId,
    role: "MAIN_CLIENT", roles: [],
    projectMemberships: [{ projectId: "prj_1" , projectRole: "MAIN_CLIENT", contractualAuthority: true }, { projectId: "prj_2" , projectRole: "MAIN_CLIENT", contractualAuthority: true }, { projectId: "prj_demo" , projectRole: "MAIN_CLIENT", contractualAuthority: true }, { projectId: "prj_gate" , projectRole: "MAIN_CLIENT", contractualAuthority: true }],
    isSynthetic: false,
  };

  const clientRepUser: UserPrincipal = {
    id: "usr_rep_single",
    email: "mathew.kurian@clientfamily.com",
    name: "Mathew Kurian",
    orgId,
    role: "CLIENT_REP", roles: [],
    projectMemberships: [{ projectId: "prj_1" , projectRole: "CLIENT_REP" }],
    isSynthetic: false,
  };

  beforeEach(async () => {
    db = await setupMigratedTestDb();

    // Seed org (if not already seeded by migration)
    await execute(
      db,
      "INSERT OR IGNORE INTO organizations (id, name, created_at) VALUES (?, ?, ?)",
      [orgId, "Merveille Designs", Date.now()]
    );

    // Seed users
    const users = [adminUser, managerUser, mainClientUser, clientRepUser];
    for (const u of users) {
      await execute(
        db,
        "INSERT OR IGNORE INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'ACTIVE', ?)",
        [u.id, u.email, u.name, Date.now()]
      );
      await execute(
        db,
        "INSERT OR IGNORE INTO organization_memberships (id, org_id, user_id, is_active, created_at) VALUES (?, ?, ?, 1, ?)",
        [`om_${u.id}`, orgId, u.id, Date.now()]
      );
    }
  });

  it("replays intake after a lost response without creating a second card or follow-up", async () => {
    const input = { requestKey:crypto.randomUUID(),contactName:"Test",contactEmail:"case@example.invalid",siteLocation:"Sample" };
    const first = await createEnquiry(managerUser,input,db);
    expect(await createEnquiry(managerUser,input,db)).toEqual(first);
    await expect(createEnquiry(managerUser,{...input,siteLocation:"Changed"},db)).rejects.toMatchObject({code:"CONFLICT"});
    const lead = {requestKey:crypto.randomUUID(),name:"Example",requirement:"Review",nextAction:"Check"};
    const saved = await createLead(managerUser,lead,db);
    expect(await createLead(managerUser,lead,db)).toEqual(saved);
    expect(await listEnquiries(managerUser,db)).toHaveLength(2);
    expect(await query(db,"SELECT id FROM lead_followups WHERE enquiry_id=?",[saved.id])).toHaveLength(1);
    expect(await query(db,"SELECT id FROM audit_events WHERE entity_id=?",[first.id])).toHaveLength(1);
  });

  it("removes a duplicate from the pipeline without losing history or allowing stale edits", async () => {
    const {id} = await createLead(managerUser,{name:"Example",requirement:"Sample",nextAction:"Call"},db);
    await updateLeadStage(managerUser,id,"LOST","Duplicate",db);
    await expect(moveLeadToTrash(mainClientUser,db,id,2,false)).rejects.toMatchObject({code:"FORBIDDEN"});
    await expect(moveLeadToTrash(managerUser,db,id,1,false)).rejects.toMatchObject({code:"CONFLICT"});
    await moveLeadToTrash(managerUser,db,id,2,false);
    expect(await listLeads(managerUser,db,{})).toHaveLength(0);
    expect(await listEnquiries(managerUser,db)).toHaveLength(0);
    expect(await listLeads(managerUser,db,{filter:"TRASH"})).toHaveLength(1);
    await expect(updateLeadStage(managerUser,id,"NEW",undefined,db)).rejects.toThrow();
    await expect(getEnquiry(managerUser,id,db)).rejects.toThrow();
    await moveLeadToTrash(adminUser,db,id,3,true);
    const [lead] = await listLeads(managerUser,db,{});
    expect(lead).toMatchObject({status:"LOST",lead_stage:"LOST",decline_reason:"Duplicate",next_action_text:"Call"});
    await updateLeadStage(managerUser,id,"WON",undefined,db);
    await expect(moveLeadToTrash(managerUser,db,id,5,false)).rejects.toThrow();
  });

  it("finds the same lead by outreach source or email without exposing it to clients", async () => {
    const { id } = await createLead(managerUser, { name: "Sample", requirement: "Launch", sourceLabel: "Intro sent", email: "team@example.invalid" }, db);
    await createLead(managerUser, { name: "Another", requirement: "Launch", sourceLabel: "Accepted" }, db);
    for (const term of ["INTRO sent", "Team@example.invalid"]) {
      expect((await listLeads(managerUser, db, { query: term })).map((lead) => lead.id)).toEqual([id]);
      await expect(listLeads(mainClientUser, db, { query: term })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  describe("Link an existing project to a won deal", () => {
    const input = { projectId: "existing", revision: 1 };
    beforeEach(async () => {
      await execute(db, "INSERT INTO projects (id,org_id,code,name,status,created_at) VALUES ('existing',?,'PV1','Product launch','ACTIVE',1)", [orgId]);
    });

    it("links once, preserves status and membership, and hides project IDs outside the project", async () => {
      const { id } = await createLead(managerUser, { name: "Sample", requirement: "Launch", stage: "WON" }, db);
      const project = await queryFirst(db, "SELECT * FROM projects WHERE id='existing'");
      const link = () => linkDealToProject(adminUser, id, input, db);
      expect(await link()).toMatchObject({ replayed: false });
      expect(await link()).toMatchObject({ replayed: true });
      expect(await query(db, "SELECT actor_id FROM audit_events WHERE action='DEAL_PROJECT_LINKED' AND entity_id=?", [id]))
        .toEqual([{ actor_id: adminUser.id }]);
      expect(await queryFirst(db, "SELECT * FROM projects WHERE id='existing'")).toEqual(project);
      expect(await query(db, "SELECT * FROM project_memberships WHERE project_id='existing'")).toHaveLength(0);
      expect((await getEnquiry(adminUser, id, db)).enquiry).toMatchObject({
        status: "OPEN", lead_stage: "WON", revision: 2, linked_project_id: "existing",
      });
      expect((await getEnquiry(managerUser, id, db)).enquiry).toMatchObject({ linked_project_id: null, project_linked: true });
      expect((await listLeads(managerUser, db))[0]).toMatchObject({ linked_project_id: null, project_linked: true });
      await expect(getEnquiry(mainClientUser, id, db)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(updateLeadStage(managerUser, id, "NEW", undefined, db)).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(closeEnquiry(managerUser, id, { status: "LOST", reason: "Test" }, db)).rejects.toMatchObject({ code: "CONFLICT" });
      await execute(db, "INSERT INTO projects (id,org_id,code,name,status,created_at) VALUES ('other',?,'PV2','Other project','DRAFT',1)", [orgId]);
      await expect(linkDealToProject(adminUser, id, { projectId: "other", revision: 2 }, db)).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("rejects non-admins, stale or ineligible deals, hidden projects and revoked roles", async () => {
      const { id } = await createLead(managerUser, { name: "Sample", requirement: "Launch", stage: "PROPOSAL" }, db);
      const link = (revision = 2) => linkDealToProject(adminUser, id, { ...input, revision }, db);
      await expect(link(1)).rejects.toMatchObject({ code: "CONFLICT" });
      await updateLeadStage(managerUser, id, "WON", undefined, db);
      await expect(link(1)).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(link(0)).rejects.toMatchObject({ code: "INVALID_INPUT" });
      await expect(linkDealToProject(managerUser, id, { ...input, revision: 2 }, db)).rejects.toMatchObject({ code: "ADMIN_REQUIRED" });
      await execute(db, "UPDATE projects SET is_archived=1 WHERE id='existing'");
      await expect(link()).rejects.toMatchObject({ code: "NOT_FOUND" });
      await execute(db, "INSERT INTO organizations (id, name, created_at) VALUES ('other','Other',1)");
      await execute(db, "UPDATE projects SET is_archived=0,org_id='other' WHERE id='existing'");
      await expect(link()).rejects.toMatchObject({ code: "NOT_FOUND" });
      await execute(db, "UPDATE projects SET org_id=? WHERE id='existing'", [orgId]);
      await execute(db, "UPDATE role_assignments SET revoked_at=2 WHERE user_id=?", [adminUser.id]);
      await expect(link()).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(await queryFirst(db, "SELECT linked_project_id,revision FROM enquiries WHERE id=?", [id]))
        .toEqual({ linked_project_id: null, revision: 2 });
      expect(await query(db, "SELECT * FROM audit_events WHERE action='DEAL_PROJECT_LINKED'")).toHaveLength(0);
    });

    it("rolls back the link if recording its audit event fails", async () => {
      const { id } = await createLead(managerUser, { name: "Sample", requirement: "Launch", stage: "WON" }, db);
      await execute(db, `CREATE TRIGGER block_test_link BEFORE INSERT ON audit_events
        WHEN NEW.action='DEAL_PROJECT_LINKED' BEGIN SELECT RAISE(ABORT, 'test'); END`);
      await expect(linkDealToProject(adminUser, id, input, db)).rejects.toMatchObject({ code: "CONFLICT" });
      expect(await queryFirst(db, "SELECT linked_project_id,revision FROM enquiries WHERE id=?", [id]))
        .toEqual({ linked_project_id: null, revision: 1 });
    });
  });

  describe("AC-009: Enquiry Closed Lost/Declined Without Active Project", () => {
    it("records feasibility studies and closes enquiry lost or declined without creating a project", async () => {
      // 1. Practice member records enquiry
      const { id: enqId } = await createEnquiry(
        managerUser,
        {
          contactName: "Sunil Varma",
          contactEmail: "sunil@example.com",
          siteLocation: "Kumarakom, Kottayam",
          requirementsText: "Lakefront holiday villa with local vernacular styling",
        },
        db
      );

      // Verify open status
      const enqBefore = await getEnquiry(managerUser, enqId, db);
      expect(enqBefore.enquiry.status).toBe("OPEN");
      expect(enqBefore.studies).toHaveLength(0);

      // 2. Record feasibility study
      await recordFeasibilityStudy(
        managerUser,
        enqId,
        {
          observations: "Site lies in strict CRZ zone along Vembanad Lake",
          siteConstraints: "50m CRZ buffer restricts permanent construction on lake frontage",
          recommendations: "Recommend stilt-supported wooden pavilions or acquiring adjacent land",
        },
        db
      );

      const enqWithStudy = await getEnquiry(managerUser, enqId, db);
      expect(enqWithStudy.enquiry.status).toBe("FEASIBILITY_REVIEW");
      expect(enqWithStudy.studies).toHaveLength(1);
      expect(enqWithStudy.studies[0].recommendations).toContain("stilt-supported wooden pavilions");

      // 3. Close enquiry as DECLINED due to regulatory feasibility
      const closeResult = await closeEnquiry(
        managerUser,
        enqId,
        {
          status: "DECLINED",
          reason: "Environmental buffer and CRZ setbacks preclude requested built footprint",
        },
        db
      );

      expect(closeResult.hasActiveProject).toBe(false);
      expect(closeResult.status).toBe("DECLINED");

      // 4. Verify in DB: Status is DECLINED, reason recorded, linked_project_id is NULL
      const enqClosed = await queryFirst<any>(db, "SELECT * FROM enquiries WHERE id = ?", [enqId]);
      expect(enqClosed.status).toBe("DECLINED");
      expect(enqClosed.decline_reason).toBe("Environmental buffer and CRZ setbacks preclude requested built footprint");
      expect(enqClosed.linked_project_id).toBeNull();

      // 5. Ensure NO projects were created in the database
      const projectCount = await queryFirst<{ count: number }>(db, "SELECT count(*) as count FROM projects");
      expect(projectCount?.count).toBe(0);
    });
  });

  describe("AC-011: Multi-Project Client Visibility and Singular Client Authority", () => {
    it("ensures main client sees all their projects, rep sees only assigned, and rep cannot assume main client authority", async () => {
      // 1. Create Project 1 (assigned to mainClientUser and clientRepUser)
      await execute(
        db,
        `INSERT INTO projects (id, org_id, code, name, site_location, main_client_user_id, manager_user_id, stage, status, is_archived, revision, created_at)
         VALUES ('prj_1', ?, 'PRJ-2026-001', 'Kurian Waterfront Villa', 'Kochi', ?, ?, 'Schematic Design', 'ACTIVE', 0, 1, ?)`,
        [orgId, mainClientUser.id, managerUser.id, Date.now()]
      );

      // Project 1 memberships
      await execute(
        db,
        "INSERT INTO project_memberships (id, org_id, project_id, user_id, project_role, is_active, assigned_at) VALUES ('pm_1', ?, 'prj_1', ?, 'MAIN_CLIENT', 1, ?)",
        [orgId, mainClientUser.id, Date.now()]
      );
      await execute(
        db,
        "INSERT INTO project_memberships (id, org_id, project_id, user_id, project_role, is_active, assigned_at) VALUES ('pm_2', ?, 'prj_1', ?, 'CLIENT_REP', 1, ?)",
        [orgId, clientRepUser.id, Date.now()]
      );

      // 2. Create Project 2 (assigned to mainClientUser ONLY, NOT clientRepUser)
      await execute(
        db,
        `INSERT INTO projects (id, org_id, code, name, site_location, main_client_user_id, manager_user_id, stage, status, is_archived, revision, created_at)
         VALUES ('prj_2', ?, 'PRJ-2026-002', 'Kurian Plantation Retreat', 'Wayanad', ?, ?, 'Schematic Design', 'ACTIVE', 0, 1, ?)`,
        [orgId, mainClientUser.id, managerUser.id, Date.now()]
      );

      await execute(
        db,
        "INSERT INTO project_memberships (id, org_id, project_id, user_id, project_role, is_active, assigned_at) VALUES ('pm_3', ?, 'prj_2', ?, 'MAIN_CLIENT', 1, ?)",
        [orgId, mainClientUser.id, Date.now()]
      );

      // 3. Test portfolio visibility: Main client must see BOTH projects
      const mainClientProjects = await listProjects(mainClientUser, db);
      expect(mainClientProjects).toHaveLength(2);
      const codes = mainClientProjects.map((p: any) => p.code);
      expect(codes).toContain("PRJ-2026-001");
      expect(codes).toContain("PRJ-2026-002");

      // 4. Test portfolio visibility: Client Representative must see ONLY Project 1
      const repProjects = await listProjects(clientRepUser, db);
      expect(repProjects).toHaveLength(1);
      expect(repProjects[0].code).toBe("PRJ-2026-001");

      // 5. Representative trying to access Project 2 detail is blocked
      await expect(getProject(clientRepUser, "prj_2", db)).rejects.toThrow("You are not assigned to this project");
    });
  });

  describe("AC-012: Manager Stage Progression, Optimistic Concurrency, and Pause/Resume", () => {
    it("handles stage completion, auto-stage advancement, optimistic concurrency conflict, and pause/resume", async () => {
      // 1. Create project with two stages
      await execute(
        db,
        `INSERT INTO projects (id, org_id, code, name, site_location, main_client_user_id, manager_user_id, stage, status, is_archived, revision, created_at)
         VALUES ('prj_demo', ?, 'PRJ-DEMO', 'Demo House', 'Kochi', ?, ?, 'Schematic Design', 'ACTIVE', 0, 1, ?)`,
        [orgId, mainClientUser.id, managerUser.id, Date.now()]
      );

      await execute(
        db,
        `INSERT INTO project_stages (id, project_id, stage_order, name, status, revision)
         VALUES ('stg_1', 'prj_demo', 1, 'Schematic Design', 'IN_PROGRESS', 1),
                ('stg_2', 'prj_demo', 2, 'Design Development', 'PENDING', 1)`
      );

      // 2. Manager completes Stage 1
      const updateRes = await updateProjectStage(
        managerUser,
        "prj_demo",
        {
          stageId: "stg_1",
          status: "COMPLETED",
          actualCompletionDate: "2026-02-15",
          expectedRevision: 1,
        },
        db
      );

      expect(updateRes.success).toBe(true);
      expect(updateRes.status).toBe("COMPLETED");

      // Verify stage 1 is completed and project stage auto-advanced to Stage 2 ("Design Development")
      const projAfterStage = await queryFirst<any>(db, "SELECT stage FROM projects WHERE id = 'prj_demo'");
      expect(projAfterStage.stage).toBe("Design Development");

      // 3. Optimistic concurrency conflict test: Trying to update stg_1 with expectedRevision 1 should fail because revision was incremented to 2
      await expect(
        updateProjectStage(
          managerUser,
          "prj_demo",
          {
            stageId: "stg_1",
            status: "IN_PROGRESS",
            expectedRevision: 1, // Stale!
          },
          db
        )
      ).rejects.toThrow("Stage revision conflict");

      // 4. Pause project with reason
      const pauseRes = await pauseProject(
        managerUser,
        "prj_demo",
        { reason: "Waiting on municipal building permit approval" },
        db
      );
      expect(pauseRes.status).toBe("PAUSED");

      const pausedProj = await queryFirst<any>(db, "SELECT status, pause_reason FROM projects WHERE id = 'prj_demo'");
      expect(pausedProj.status).toBe("PAUSED");
      expect(pausedProj.pause_reason).toBe("Waiting on municipal building permit approval");

      // 5. Resume project with reason
      const resumeRes = await resumeProject(
        managerUser,
        "prj_demo",
        { reason: "Municipal permit cleared by local body" },
        db
      );
      expect(resumeRes.status).toBe("ACTIVE");

      const resumedProj = await queryFirst<any>(db, "SELECT status, pause_reason FROM projects WHERE id = 'prj_demo'");
      expect(resumedProj.status).toBe("ACTIVE");
      expect(resumedProj.pause_reason).toBeNull();

      // Check event log history
      const events = await query(db, "SELECT * FROM project_events WHERE project_id = 'prj_demo' ORDER BY created_at ASC");
      expect(events.length).toBeGreaterThanOrEqual(3); // STAGE_COMPLETED, PROJECT_PAUSED, PROJECT_RESUMED
    });
  });

  describe("AC-010 Commercial Gate Baseline Activation", () => {
    it("blocks activation when quotation or advance is missing, and activates when both are confirmed", async () => {
      // 1. Create draft project without commercial gates
      await execute(
        db,
        `INSERT INTO projects (id, org_id, code, name, site_location, main_client_user_id, manager_user_id, stage, status, is_archived, revision, created_at)
         VALUES ('prj_gate', ?, 'PRJ-GATE', 'Gated Residence', 'Thrissur', ?, ?, 'Schematic Design', 'DRAFT', 0, 1, ?)`,
        [orgId, mainClientUser.id, managerUser.id, Date.now()]
      );

      // Legacy timestamps must never substitute for accepted commercial records.
      await expect(activateProject(managerUser,"prj_gate",db)).rejects.toThrow(/missing accepted quotation/);
      await execute(db,"UPDATE projects SET quote_accepted_at=1,advance_confirmed_at=1 WHERE id='prj_gate'");
      await expect(activateProject(managerUser,"prj_gate",db)).rejects.toThrow(/missing accepted quotation/);
      await execute(db,`INSERT INTO quotations(id,org_id,project_id,version_number,title,total_amount_minor,required_advance_minor,status,accepted_by_user_id,accepted_at,created_by_user_id,created_at) VALUES ('quote_gate',?,'prj_gate',1,'Accepted quote',1000,500,'ACCEPTED',?,1,?,1)`,[orgId,mainClientUser.id,managerUser.id]);
      await expect(activateProject(managerUser,"prj_gate",db)).rejects.toThrow(/required advance payment/);
      const gateReceipt=await FinanceService.reportReceipt(db,mainClientUser,{projectId:'prj_gate',amountMinor:500,receivedDate:'2026-11-24',paymentMethod:'BANK_TRANSFER'});
      await FinanceService.confirmReceipt(db,adminUser,{receiptId:gateReceipt.receiptId});
      const actRes=await activateProject(managerUser,"prj_gate",db);expect(actRes.status).toBe('ACTIVE');
      const activeProj = await queryFirst<any>(db, "SELECT status, activated_at FROM projects WHERE id = 'prj_gate'");
      expect(activeProj.status).toBe("ACTIVE");
      expect(activeProj.activated_at).toBeGreaterThan(0);
    });
  });
});
