import type { D1Database } from "@cloudflare/workers-types";
import {
  AuthorizationError,
  assertProjectAccess,
  canManageCompanyAnnouncements,
  hasCapability,
} from "../../auth/policy";
import type { UserPrincipal } from "../../auth/principal";
import { atomicGuard } from "../../db/atomic";

export interface CreateAnnouncementParams {
  title: string;
  bodyText: string;
  audienceType: "INTERNAL_TEAM" | "SELECTED_PROJECTS" | "SELECTED_CLIENTS" | "ALL_CLIENTS";
  targetProjectIds?: string[];
  targetClientUserIds?: string[];
  requestKey?: string;
}

// A company publisher is a separate global grant. Neither managing a single
// project nor being an administrator is sufficient to publish a notice.
function authorGuard(db: D1Database, p: UserPrincipal, publishing: boolean) {
  return atomicGuard(
    db,
    `EXISTS (
    SELECT 1 FROM role_assignments r
    JOIN users u ON u.id=r.user_id AND u.status='ACTIVE'
    JOIN organizations o ON o.id=r.org_id AND o.status='ACTIVE'
    JOIN organization_memberships m ON m.org_id=r.org_id AND m.user_id=u.id AND m.is_active=1
    WHERE r.user_id=? AND r.org_id=? AND r.revoked_at IS NULL AND r.scope='GLOBAL'
    AND r.role IN (${publishing ? "'MANAGER'" : "'MANAGER','ADMIN'"})
  )`,
    [p.id, p.orgId],
  );
}

// Verify the actual stored targets in the transaction. This also prevents
// publishing an old draft whose only eligible project has been archived.
function draftGuard(db: D1Database, id: string, p: UserPrincipal) {
  return atomicGuard(
    db,
    `EXISTS (
    SELECT 1 FROM company_announcements a
    WHERE a.id=? AND a.org_id=? AND a.status='DRAFT' AND a.retracted_at IS NULL AND (
      (a.audience_type IN ('INTERNAL_TEAM','ALL_CLIENTS') AND NOT EXISTS (
        SELECT 1 FROM announcement_audiences t WHERE t.announcement_id=a.id
      )) OR (
        EXISTS (SELECT 1 FROM announcement_audiences t WHERE t.announcement_id=a.id)
        AND NOT EXISTS (
          SELECT 1 FROM announcement_audiences t WHERE t.announcement_id=a.id AND NOT (
            (a.audience_type='SELECTED_PROJECTS' AND t.client_user_id IS NULL AND EXISTS (
              SELECT 1 FROM projects pr WHERE pr.org_id=a.org_id AND pr.id=t.project_id AND pr.is_archived=0
            )) OR (a.audience_type='SELECTED_CLIENTS' AND t.project_id IS NULL AND EXISTS (
              SELECT 1 FROM project_memberships pm JOIN projects pr ON pr.id=pm.project_id AND pr.org_id=pm.org_id
              JOIN organization_memberships om ON om.org_id=pm.org_id AND om.user_id=pm.user_id
              JOIN users u ON u.id=om.user_id
              WHERE pm.org_id=a.org_id AND pm.user_id=t.client_user_id AND pm.project_role IN ('MAIN_CLIENT','CLIENT_REP')
                AND pm.is_active=1 AND pr.is_archived=0 AND om.is_active=1 AND u.status='ACTIVE'
            ))
          )
        )
      )
    )
  )`,
    [id, p.orgId],
  );
}

function invalid(message: string): never {
  throw new AuthorizationError(message, "INVALID_INPUT");
}

function targets(value: unknown, required: boolean) {
  if (value === undefined && !required) return [];
  if (
    !Array.isArray(value) ||
    required !== !!value.length ||
    value.length > 100 ||
    value.some((id) => typeof id !== "string" || !id.trim() || id.length > 180)
  ) {
    invalid("Choose the audience again. Select up to 100 destinations of one type.");
  }
  return [...new Set<string>(value)].sort();
}

function explainChange(error: unknown): never {
  if (error instanceof Error && /CHECK constraint failed/.test(error.message))
    throw new AuthorizationError(
      "Access or audience changed. Refresh and check the audience before retrying.",
      "CONFLICT",
    );
  throw error;
}

export async function createCompanyAnnouncement(
  db: D1Database,
  p: UserPrincipal,
  params: CreateAnnouncementParams,
) {
  if (!canManageCompanyAnnouncements(p))
    throw new AuthorizationError("You need company announcement access to prepare a draft.");
  const { title, bodyText, audienceType, requestKey } = params;
  if (
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 160 ||
    typeof bodyText !== "string" ||
    !bodyText.trim() ||
    bodyText.length > 5000
  )
    invalid("Enter a title up to 160 characters and an announcement up to 5,000 characters.");
  if (!["INTERNAL_TEAM", "SELECTED_PROJECTS", "SELECTED_CLIENTS", "ALL_CLIENTS"].includes(audienceType))
    invalid("Choose who should see this announcement.");
  const projects = targets(params.targetProjectIds, audienceType === "SELECTED_PROJECTS");
  for (const id of projects) assertProjectAccess(p, id);
  const clients = targets(params.targetClientUserIds, audienceType === "SELECTED_CLIENTS");
  if (requestKey !== undefined && (typeof requestKey !== "string" || !/^[\w-]{8,100}$/.test(requestKey)))
    invalid("Refresh and try saving the draft again.");

  // Same actor, same contents and same browser request recover the same draft
  // after a lost response. A later intentional repeat has a new request key.
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(
      JSON.stringify([
        p.orgId,
        p.id,
        requestKey ?? crypto.randomUUID(),
        title.trim(),
        bodyText.trim(),
        audienceType,
        projects,
        clients,
      ]),
    ),
  );
  const id = "ann_" + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const now = Date.now();
  const plan = [
    authorGuard(db, p, false),
    db
      .prepare(
        `INSERT INTO company_announcements
      (id,org_id,title,body_text,author_id,audience_type,status,created_at)
      VALUES(?,?,?,?,?,?,'DRAFT',?)`,
      )
      .bind(id, p.orgId, title.trim(), bodyText.trim(), p.id, audienceType, now),
  ];
  if (projects.length || clients.length) {
    if (projects.length) {
      // A company publisher can prepare project news only within their own
      // project access. Recheck that access in case it changed since sign-in.
      plan.push(
        atomicGuard(
          db,
          `EXISTS (
        SELECT 1 FROM role_assignments WHERE org_id=? AND user_id=?
          AND scope='GLOBAL' AND revoked_at IS NULL AND role IN ('ADMIN','OWNER')
      ) OR NOT EXISTS (
        SELECT 1 FROM json_each(?) choices WHERE NOT EXISTS (
          SELECT 1 FROM project_memberships pm
          WHERE pm.org_id=? AND pm.user_id=? AND pm.project_id=choices.value AND pm.is_active=1
        )
      )`,
          [p.orgId, p.id, JSON.stringify(projects), p.orgId, p.id],
        ),
      );
    }
    plan.push(
      db
        .prepare(
          `INSERT INTO announcement_audiences
       (id,announcement_id,${projects.length ? "project_id" : "client_user_id"},created_at)
       SELECT ? || key, ?, value, ? FROM json_each(?)`,
        )
        .bind(id + "_", id, now, JSON.stringify(projects.length ? projects : clients)),
    );
  }
  plan.push(draftGuard(db, id, p));
  try {
    await db.batch(plan);
  } catch (error) {
    if (
      requestKey &&
      error instanceof Error &&
      /UNIQUE constraint failed: company_announcements.id/.test(error.message)
    ) {
      const prior = await db
        .prepare("SELECT status FROM company_announcements WHERE id=? AND org_id=? AND author_id=?")
        .bind(id, p.orgId, p.id)
        .first<{ status: string }>();
      if (prior) return { announcementId: id, status: prior.status, replayed: true };
    }
    explainChange(error);
  }
  return { announcementId: id, status: "DRAFT" };
}

export async function publishCompanyAnnouncement(db: D1Database, p: UserPrincipal, id: string) {
  if (!hasCapability(p, "MANAGER"))
    throw new AuthorizationError("Only a designated company publisher can publish announcements.");
  if (typeof id !== "string" || !id.trim()) invalid("Choose an announcement.");
  const status = async () =>
    (
      await db
        .prepare("SELECT status FROM company_announcements WHERE id=? AND org_id=? AND retracted_at IS NULL")
        .bind(id, p.orgId)
        .first<{ status: string }>()
    )?.status;
  const current = await status();
  if (!current) throw new AuthorizationError("Announcement not found.", "NOT_FOUND");
  if (current === "PUBLISHED") return { announcementId: id, status: current };
  if (current !== "DRAFT")
    throw new AuthorizationError("This announcement cannot be published.", "INVALID_STATE");
  const now = Date.now();
  try {
    await db.batch([
      authorGuard(db, p, true),
      draftGuard(db, id, p),
      db
        .prepare(
          "UPDATE company_announcements SET status='PUBLISHED',published_at=?,published_by_user_id=? WHERE id=? AND org_id=? AND status='DRAFT'",
        )
        .bind(now, p.id, id, p.orgId),
      db
        .prepare(
          `INSERT INTO audit_events(id,org_id,actor_id,entity_type,entity_id,action,created_at)
        VALUES(?,?,?,'ANNOUNCEMENT',?,'ANNOUNCEMENT_PUBLISHED',?)`,
        )
        .bind(crypto.randomUUID(), p.orgId, p.id, id, now),
    ]);
  } catch (error) {
    if ((await status()) !== "PUBLISHED") explainChange(error);
  }
  return { announcementId: id, status: "PUBLISHED" };
}

// Keep targeting in the read query. No copied notice bodies or notification
// records can outlive the recipient's active grants or leak across firms.
export async function listCompanyAnnouncements(db: D1Database, p: UserPrincipal) {
  const rows = await db
    .prepare(
      `WITH
    member AS (
      SELECT m.org_id, m.user_id FROM organization_memberships m
      JOIN organizations o ON o.id=m.org_id AND o.status='ACTIVE'
      JOIN users u ON u.id=m.user_id AND u.status='ACTIVE'
      WHERE m.org_id=? AND m.user_id=? AND m.is_active=1
    ),
    grants AS (
      SELECT r.role FROM role_assignments r JOIN member m ON m.org_id=r.org_id AND m.user_id=r.user_id
      WHERE r.scope='GLOBAL' AND r.revoked_at IS NULL
    ),
    assignments AS (
      SELECT pm.project_id,pm.project_role FROM project_memberships pm
      JOIN member m ON m.org_id=pm.org_id AND m.user_id=pm.user_id
      JOIN projects pr ON pr.id=pm.project_id AND pr.org_id=pm.org_id
      WHERE pm.is_active=1 AND pr.is_archived=0
    ),
    viewer AS (
      SELECT m.*,
        EXISTS(SELECT 1 FROM grants WHERE role IN ('ADMIN','MANAGER')) AS editor,
        EXISTS(SELECT 1 FROM grants WHERE role IN ('ADMIN','OWNER','MANAGER','TEAM_MEMBER','STAFF'))
          OR EXISTS(SELECT 1 FROM assignments WHERE project_role IN ('MANAGER','TEAM_MEMBER','STAFF')) AS internal,
        EXISTS(SELECT 1 FROM assignments WHERE project_role IN ('MAIN_CLIENT','CLIENT_REP')) AS client
      FROM member m
    )
    SELECT a.id,a.title,a.body_text,a.audience_type,a.status,a.created_at,a.published_at,
      CASE WHEN v.editor AND a.audience_type='SELECTED_PROJECTS' THEN (
        SELECT group_concat(pr.name, ', ') FROM announcement_audiences t
        JOIN projects pr ON pr.id=t.project_id AND pr.org_id=v.org_id
        WHERE t.announcement_id=a.id AND (EXISTS(SELECT 1 FROM grants WHERE role IN ('ADMIN','OWNER'))
          OR pr.id IN (SELECT project_id FROM assignments))
      ) END AS project_names,
      CASE WHEN v.editor THEN (SELECT COUNT(*) FROM announcement_audiences t WHERE t.announcement_id=a.id) END AS target_count
    FROM company_announcements a JOIN viewer v ON v.org_id=a.org_id
    WHERE v.editor OR (a.status='PUBLISHED' AND a.retracted_at IS NULL AND (
      (a.audience_type='INTERNAL_TEAM' AND v.internal)
      OR (a.audience_type='ALL_CLIENTS' AND v.client)
      OR (a.audience_type='SELECTED_CLIENTS' AND v.client AND EXISTS(
        SELECT 1 FROM announcement_audiences t WHERE t.announcement_id=a.id AND t.client_user_id=v.user_id
      ))
      OR (a.audience_type='SELECTED_PROJECTS' AND EXISTS(
        SELECT 1 FROM announcement_audiences t JOIN assignments pm ON pm.project_id=t.project_id WHERE t.announcement_id=a.id
      ))
    ))
    ORDER BY COALESCE(a.published_at,a.created_at) DESC,a.id DESC`,
    )
    .bind(p.orgId, p.id)
    .all();
  return rows.results || [];
}
