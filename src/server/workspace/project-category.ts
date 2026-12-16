import { AuthorizationError } from "@/server/auth/policy";
import { UserPrincipal } from "@/server/auth/principal";
import { assertTaskAccess } from "@/server/domain/tasks/service";
import { parseProjectCategory } from "@/shared/project-category";

/** Each project has an independent, private preference. Editing it never
 * overwrites another project's category or the user's saved task views. */
export async function saveProjectCategory(
  db: D1Database,
  actor: UserPrincipal,
  projectId: unknown,
  value: unknown,
) {
  if (typeof projectId !== "string" || !projectId || projectId.length > 200)
    throw new AuthorizationError("Choose a project.", "INVALID_INPUT");
  assertTaskAccess(actor, projectId);
  const category = parseProjectCategory(value);
  if (!category && value !== null)
    throw new AuthorizationError(
      "Choose a color and a category name of up to 40 characters.",
      "INVALID_INPUT",
    );
  const result = await db
    .prepare(
      `
    INSERT INTO studio_views (org_id,user_id,scope_key,settings_json,updated_at)
    SELECT p.org_id, om.user_id, 'project-category/' || p.id, ?, ?
    FROM projects p
    JOIN organization_memberships om ON om.org_id=p.org_id AND om.user_id=? AND om.is_active=1
    JOIN users u ON u.id=om.user_id AND u.status='ACTIVE'
    WHERE p.id=? AND p.org_id=? AND p.is_archived=0 AND (
      EXISTS (SELECT 1 FROM project_memberships m WHERE m.project_id=p.id AND m.org_id=p.org_id
        AND m.user_id=om.user_id AND m.is_active=1 AND m.project_role IN ('MANAGER','STAFF','TEAM_MEMBER'))
      OR EXISTS (SELECT 1 FROM role_assignments a WHERE a.user_id=om.user_id AND a.org_id=p.org_id
        AND a.scope='GLOBAL' AND a.revoked_at IS NULL AND a.role IN ('ADMIN','OWNER'))
    )
    ON CONFLICT(org_id,user_id,scope_key) DO UPDATE
    SET settings_json=excluded.settings_json,updated_at=excluded.updated_at
  `,
    )
    .bind(
      JSON.stringify(category),
      Date.now(),
      actor.id,
      projectId,
      actor.orgId,
    )
    .run();
  if (result.meta.changes !== 1)
    throw new AuthorizationError(
      "This project is unavailable or archived.",
      "FORBIDDEN",
    );
  return { category };
}
