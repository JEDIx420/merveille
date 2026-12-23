import { intakeRequest, visibleProjectLink } from "./intake";
import { isUnlinkedWonDeal, LINKABLE_PROJECT_STATUSES } from "@/shared/lead-pipeline";
/**
 * Enquiry and Feasibility Study domain service for Merveille Designs.
 * Handles initial intake, feasibility evaluations, and stage progression.
 */

import { UserPrincipal, hasCapability } from "@/server/auth/principal";
import { AuthorizationError } from "@/server/auth/policy";
import { query, queryFirst, execute } from "@/server/db";
import { recordAuditEvent } from "../identity/service";
import { FinanceService } from "../finance/service";
import { atomicGuard } from "../../db/atomic";

export interface CreateEnquiryInput {
  requestKey?: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  siteLocation: string;
  requirementsText?: string;
  leadManagerId?: string;
}

export interface FeasibilityStudyInput {
  observations: string;
  siteConstraints?: string;
  recommendations: string;
}

export interface CloseEnquiryInput {
  status: "LOST" | "DECLINED";
  reason: string;
}

export interface ConvertEnquiryInput {
  projectCode: string;
  projectName: string;
  mainClientUserId: string;
  managerUserId: string;
}

export async function createEnquiry(
  actor: UserPrincipal,
  input: CreateEnquiryInput,
  db: D1Database,
) {
  // Only internal staff, manager, owner, or admin can record enquiries
  if (
    !hasCapability(actor, "ADMIN") &&
    !hasCapability(actor, "OWNER") &&
    !actor.intakeAccess
  ) {
    throw new AuthorizationError(
      "Only team members can record new enquiries.",
      "FORBIDDEN",
    );
  }

  if (!input.contactName?.trim() || !input.contactEmail?.trim() || !input.siteLocation?.trim())
    throw new AuthorizationError("Enter the name, email and location.", "INVALID_INPUT");
  const owner = input.leadManagerId || actor.id;
  if (owner !== actor.id && !await db.prepare(`SELECT 1 FROM users u JOIN organization_memberships m ON m.user_id=u.id
    WHERE u.id=? AND m.org_id=? AND m.is_active=1 AND u.status='ACTIVE'`).bind(owner,actor.orgId).first())
    throw new AuthorizationError("Choose an active team member.", "INVALID_INPUT");
  const fields = [input.contactName.trim(), input.contactEmail.toLowerCase().trim(),
    input.contactPhone || null, input.siteLocation.trim(), input.requirementsText || null, owner];
  const {id,commit} = await intakeRequest(actor,"ENQUIRY_CREATED",input.requestKey,fields);
  await commit(db,[db.prepare(`INSERT INTO enquiries
    (id,org_id,contact_name,contact_email,contact_phone,site_location,requirements_text,lead_manager_id,status,revision,created_at)
    VALUES (?,?,?,?,?,?,?,?,'OPEN',1,?)`).bind(id,actor.orgId,...fields,Date.now())],
    {contactName:input.contactName,contactEmail:input.contactEmail,siteLocation:input.siteLocation},
    "New client enquiry received");

  return { id, status: "OPEN" };
}

export async function recordFeasibilityStudy(
  actor: UserPrincipal,
  enquiryId: string,
  input: FeasibilityStudyInput,
  db: D1Database,
) {
  if (
    !hasCapability(actor, "ADMIN") &&
    !hasCapability(actor, "OWNER") &&
    !actor.intakeAccess
  ) {
    throw new AuthorizationError(
      "Only design staff can record feasibility studies.",
      "FORBIDDEN",
    );
  }

  const enquiry = await queryFirst<{
    id: string;
    org_id: string;
    status: string;
  }>(db, "SELECT id, org_id, status FROM enquiries WHERE status <> 'TRASHED' AND id = ?", [enquiryId]);

  if (!enquiry || enquiry.org_id !== actor.orgId) {
    throw new AuthorizationError("Enquiry not found.", "NOT_FOUND");
  }

  const studyId = `feas_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const now = Date.now();

  await execute(
    db,
    `INSERT INTO feasibility_studies (id, enquiry_id, observations, site_constraints, recommendations, reviewer_id, status, revision, created_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED', 1, ?, ?)`,
    [
      studyId,
      enquiryId,
      input.observations,
      input.siteConstraints || null,
      input.recommendations,
      actor.id,
      now,
      now,
    ],
  );

  await execute(
    db,
    "UPDATE enquiries SET status = 'FEASIBILITY_REVIEW', revision = revision + 1 WHERE id = ? AND status <> 'TRASHED'",
    [enquiryId],
  );

  await recordAuditEvent(db, {
    orgId: enquiry.org_id,
    actorId: actor.id,
    entityType: "ENQUIRY",
    entityId: enquiryId,
    action: "FEASIBILITY_STUDY_RECORDED",
    newState: { studyId, recommendations: input.recommendations },
  });

  return { studyId, enquiryId, status: "FEASIBILITY_REVIEW" };
}

/**
 * Close an enquiry without creating an active project.
 */
export async function closeEnquiry(
  actor: UserPrincipal,
  enquiryId: string,
  input: CloseEnquiryInput,
  db: D1Database,
) {
  if (
    !hasCapability(actor, "ADMIN") &&
    !hasCapability(actor, "OWNER") &&
    !actor.intakeAccess
  ) {
    throw new AuthorizationError(
      "Only practice managers or administrators can close enquiries.",
      "FORBIDDEN",
    );
  }

  const enquiry = await queryFirst<{
    id: string;
    org_id: string;
    status: string;
    linked_project_id: string | null;
  }>(
    db,
    "SELECT id, org_id, status, linked_project_id FROM enquiries WHERE status <> 'TRASHED' AND id = ?",
    [enquiryId],
  );

  if (!enquiry || enquiry.org_id !== actor.orgId) {
    throw new AuthorizationError("Enquiry not found.", "NOT_FOUND");
  }

  if (!["LOST", "DECLINED"].includes(input.status)) {
    throw new AuthorizationError("Choose Lost or Declined.", "INVALID_INPUT");
  }
  const closed = await execute(
    db,
    `UPDATE enquiries SET status = ?, decline_reason = ?, revision = revision + 1
     WHERE id = ? AND org_id = ? AND status NOT IN ('TRASHED','CONVERTED') AND linked_project_id IS NULL`,
    [input.status, input.reason, enquiryId, actor.orgId],
  );
  if (!closed.meta.changes)
    throw new AuthorizationError("This lead has changed or is linked to a project.", "CONFLICT");

  await recordAuditEvent(db, {
    orgId: enquiry.org_id,
    actorId: actor.id,
    entityType: "ENQUIRY",
    entityId: enquiryId,
    action: input.status === "LOST" ? "ENQUIRY_LOST" : "ENQUIRY_DECLINED",
    oldState: { status: enquiry.status },
    newState: { status: input.status, declineReason: input.reason },
    reason: input.reason,
  });

  return {
    enquiryId,
    status: input.status,
    reason: input.reason,
    hasActiveProject: false,
  };
}

// Link a won deal without creating a project, changing either status or granting access.
export async function linkDealToProject(
  actor: UserPrincipal,
  enquiryId: string,
  input: { projectId: string; revision: number },
  db: D1Database,
) {
  if (!hasCapability(actor, "ADMIN"))
    throw new AuthorizationError("Only administrators can link projects.", "ADMIN_REQUIRED");
  const { projectId, revision } = input;
  if (typeof projectId !== "string" || !projectId.trim() || !Number.isSafeInteger(revision) || revision < 1)
    throw new AuthorizationError("Select a project and reload the deal.", "INVALID_INPUT");

  // Re-check eligibility and the live administrator grant inside the write batch.
  const eligible = `
    FROM enquiries e
    JOIN projects p ON p.org_id=e.org_id AND p.id=?
    JOIN organizations o ON o.id=e.org_id AND o.status='ACTIVE'
    JOIN organization_memberships m ON m.org_id=o.id AND m.user_id=? AND m.is_active=1
    JOIN users u ON u.id=m.user_id AND u.status='ACTIVE'
    JOIN role_assignments r ON r.user_id=u.id AND r.org_id=o.id
      AND r.role='ADMIN' AND r.scope='GLOBAL' AND r.revoked_at IS NULL
    WHERE e.id=? AND e.org_id=? AND e.status<>'TRASHED'
      AND p.is_archived=0 AND p.status IN (${LINKABLE_PROJECT_STATUSES.map(() => "?").join(",")})`;
  const args = [projectId, actor.id, enquiryId, actor.orgId, ...LINKABLE_PROJECT_STATUSES];
  const deal = await queryFirst<{
    status: string; lead_stage: string | null; linked_project_id: string | null; revision: number;
  }>(db, `SELECT e.status,e.lead_stage,e.linked_project_id,e.revision ${eligible}`, args);
  if (!deal) throw new AuthorizationError("Deal or project unavailable.", "NOT_FOUND");
  if (deal.linked_project_id === projectId)
    return { enquiryId, projectId, replayed: true };
  if (deal.revision !== revision || !isUnlinkedWonDeal(deal))
    throw new AuthorizationError("Reload the deal. Only an unlinked Won deal can be linked.", "CONFLICT");

  await FinanceService.commit(db, [
    atomicGuard(db, `EXISTS(SELECT 1 ${eligible}
      AND e.status=? AND e.lead_stage='WON' AND e.revision=? AND e.linked_project_id IS NULL)`,
      [...args, deal.status, revision]),
    db.prepare("UPDATE enquiries SET linked_project_id=?, revision=revision+1 WHERE id=? AND org_id=?")
      .bind(projectId, enquiryId, actor.orgId),
    FinanceService.audit(db, actor, "ENQUIRY", enquiryId, "DEAL_PROJECT_LINKED", {
      projectId, revision: revision + 1,
    }),
  ]);
  return { enquiryId, projectId, replayed: false };
}

/**
 * Convert an enquiry into a project record without imposing a stage plan.
 */
export async function convertEnquiryToProject(
  actor: UserPrincipal,
  enquiryId: string,
  input: ConvertEnquiryInput,
  db: D1Database,
) {
  if (!hasCapability(actor, "ADMIN"))
    throw new AuthorizationError(
      "An administrator must assign the project contacts and manager.",
      "ADMIN_REQUIRED",
    );

  const enquiry = await queryFirst<{
    id: string;
    org_id: string;
    contact_name: string;
    site_location: string;
    status: string;
  }>(db, "SELECT * FROM enquiries WHERE status <> 'TRASHED' AND id = ?", [enquiryId]);

  if (!enquiry || enquiry.org_id !== actor.orgId) {
    throw new AuthorizationError("Enquiry not found.", "NOT_FOUND");
  }

  const projectId = `prj_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const now = Date.now();

  for (const targetId of [input.mainClientUserId, input.managerUserId]) {
    const target = await queryFirst<any>(
      db,
      "SELECT u.id FROM users u JOIN organization_memberships m ON m.user_id=u.id WHERE u.id=? AND u.status='ACTIVE' AND m.org_id=? AND m.is_active=1",
      [targetId, actor.orgId],
    );
    if (!target)
      throw new AuthorizationError(
        "Choose active people from this organisation.",
        "INVALID_INPUT",
      );
  }
  const plan = [
    FinanceService.activeGuard(db, actor),
    atomicGuard(
      db,
      "EXISTS(SELECT 1 FROM enquiries WHERE id=? AND org_id=? AND status NOT IN ('CONVERTED','LOST','DECLINED','TRASHED') AND linked_project_id IS NULL)",
      [enquiryId, actor.orgId],
    ),
  ];
  // 1. Create Project in DRAFT status
  plan.push(
    db
      .prepare(
        `INSERT INTO projects (id, org_id, code, name, site_location, main_client_user_id, manager_user_id, stage, status, is_archived, revision, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '', 'DRAFT', 0, 1, ?)`,
      )
      .bind(
        ...[
          projectId,
          enquiry.org_id,
          input.projectCode,
          input.projectName,
          enquiry.site_location,
          input.mainClientUserId,
          input.managerUserId,
          now,
        ],
      ),
  );

  // 3. Bind Main Client and Manager to project memberships
  plan.push(
    db
      .prepare(
        `INSERT INTO project_memberships (id, org_id, project_id, user_id, project_role, is_active, assigned_at)
     VALUES (?, ?, ?, ?, 'MAIN_CLIENT', 1, ?)`,
      )
      .bind(
        ...[
          `pm_mc_${projectId}`,
          enquiry.org_id,
          projectId,
          input.mainClientUserId,
          now,
        ],
      ),
  );

  plan.push(
    db
      .prepare(
        `INSERT INTO project_memberships (id, org_id, project_id, user_id, project_role, is_active, assigned_at)
     VALUES (?, ?, ?, ?, 'MANAGER', 1, ?)`,
      )
      .bind(
        ...[
          `pm_mgr_${projectId}`,
          enquiry.org_id,
          projectId,
          input.managerUserId,
          now,
        ],
      ),
  );

  // 4. Update enquiry to CONVERTED
  plan.push(
    db
      .prepare(
        "UPDATE enquiries SET status = 'CONVERTED', linked_project_id = ?, revision = revision + 1 WHERE id = ? AND status <> 'TRASHED'",
      )
      .bind(...[projectId, enquiryId]),
  );

  plan.push(
    FinanceService.audit(
      db,
      actor,
      "ENQUIRY",
      enquiryId,
      "ENQUIRY_CONVERTED_TO_PROJECT",
      { projectId, projectCode: input.projectCode },
    ),
  );
  await FinanceService.commit(db, plan);

  return { projectId, projectCode: input.projectCode, status: "DRAFT" };
}

export async function listEnquiries(actor: UserPrincipal, db: D1Database) {
  if (
    !hasCapability(actor, "ADMIN") &&
    !hasCapability(actor, "OWNER") &&
    !actor.intakeAccess
  ) {
    throw new AuthorizationError(
      "Enquiries are internal practice records.",
      "FORBIDDEN",
    );
  }

  const rows = await query(
    db,
    "SELECT * FROM enquiries WHERE status <> 'TRASHED' AND org_id = ? ORDER BY created_at DESC",
    [actor.orgId],
  );
  return rows.map((row) => visibleProjectLink(actor, row));
}

export async function getEnquiry(
  actor: UserPrincipal,
  enquiryId: string,
  db: D1Database,
) {
  if (
    !hasCapability(actor, "ADMIN") &&
    !hasCapability(actor, "OWNER") &&
    !actor.intakeAccess
  ) {
    throw new AuthorizationError(
      "Enquiries are internal practice records.",
      "FORBIDDEN",
    );
  }

  const enquiry = await queryFirst(
    db,
    "SELECT * FROM enquiries WHERE status <> 'TRASHED' AND id = ? AND org_id = ?",
    [enquiryId, actor.orgId],
  );

  if (!enquiry || enquiry.org_id !== actor.orgId) {
    throw new AuthorizationError("Enquiry not found.", "NOT_FOUND");
  }

  const studies = await query(
    db,
    "SELECT * FROM feasibility_studies WHERE enquiry_id = ? ORDER BY created_at DESC",
    [enquiryId],
  );

  return { enquiry: visibleProjectLink(actor, enquiry), studies };
}
