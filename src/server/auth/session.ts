import { UserPrincipal, UserRole } from "./principal";
import { validateAccessJwt, AccessJwtPayload } from "./jwt";
import { query, queryFirst } from "../db";
export interface ResolvedAuth {
  principal: UserPrincipal | null;
  status: "AUTHENTICATED" | "UNAUTHENTICATED" | "DISABLED" | "UNREGISTERED";
  error?: string;
  email?: string;
}
export function assertSameOrigin(request: Request, env: CloudflareEnv) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  const origin = request.headers.get("origin");

  if (!env.APP_ORIGIN || !origin || origin !== new URL(env.APP_ORIGIN).origin)
    throw new Error("CROSS_ORIGIN_DENIED");
  // OpenNext may normalize the internal Request URL; the configured browser Origin is authoritative.
}
export async function verifiedIdentity(
  request: Request,
  env: CloudflareEnv,
): Promise<AccessJwtPayload | null> {
  try {
    assertSameOrigin(request, env);
  } catch {
    return null;
  }
  const result = await validateAccessJwt(
    request.headers.get("cf-access-jwt-assertion"),
    env,
  );
  return result.valid && result.payload ? result.payload : null;
}
export async function getSessionPrincipal(
  request: Request,
  env: CloudflareEnv,
): Promise<ResolvedAuth> {
  const identity = await verifiedIdentity(request, env);
  if (!identity) return { principal: null, status: "UNAUTHENTICATED" };
  const result = await resolvePrincipal(env.DB, { identity });
  if (result.principal) result.principal.authenticatedAt = identity.iat * 1000;
  return result;
}
export async function loadPrincipalById(
  id: string,
  db: D1Database,
): Promise<ResolvedAuth> {
  return resolvePrincipal(db, { id });
}

interface AccessRow {
  id: string;
  email: string;
  display_name: string;
  status: string;
  org_id: string | null;
  global_roles: string;
  intake: number;
  project_id: string | null;
  project_role: UserRole;
  main_client_user_id: string | null;
  finance_access: number;
  finance_author: number;
  invoice_issue: number;
}

// One fresh D1 snapshot for the binding, account, organization and all grants.
// Only the small global role list is aggregated. Project memberships stay as
// rows to avoid multiplying grants or packing an entire portfolio into one cell.
async function resolvePrincipal(
  db: D1Database,
  source: { identity: AccessJwtPayload } | { id: string },
): Promise<ResolvedAuth> {
  const identity = "identity" in source ? source.identity : null;
  const lookup = identity
    ? `JOIN identities i ON i.user_id=u.id
       WHERE i.provider='cloudflare_access' AND i.issuer=? AND i.subject=?
         AND lower(i.email)=? AND lower(u.email)=lower(i.email)`
    : "WHERE u.id=?";
  const rows = await query<AccessRow>(
    db,
    `WITH actor AS MATERIALIZED (
       SELECT u.id, u.email, u.display_name, u.status,
         (SELECT m.org_id FROM organization_memberships m
          JOIN organizations o ON o.id=m.org_id AND o.status='ACTIVE'
          WHERE m.user_id=u.id AND m.is_active=1 LIMIT 1) AS org_id
       FROM users u ${lookup} LIMIT 1
     ), permissions AS MATERIALIZED (
       SELECT a.*,
         (SELECT json_group_array(role) FROM role_assignments
          WHERE user_id=a.id AND org_id=a.org_id AND revoked_at IS NULL AND scope='GLOBAL') AS global_roles,
         EXISTS(SELECT 1 FROM role_assignments
          WHERE user_id=a.id AND org_id=a.org_id AND scope='INTAKE' AND revoked_at IS NULL) AS intake
       FROM actor a
     )
     SELECT a.*, p.id AS project_id, m.project_role, p.main_client_user_id,
            m.finance_access, m.finance_author, m.invoice_issue
     FROM permissions a
     LEFT JOIN project_memberships m ON a.status='ACTIVE' AND m.user_id=a.id
       AND m.org_id=a.org_id AND m.is_active=1
     LEFT JOIN projects p ON p.id=m.project_id AND p.org_id=m.org_id`,
    "identity" in source
      ? [
          source.identity.iss,
          source.identity.sub,
          source.identity.email.trim().toLowerCase(),
        ]
      : [source.id],
  );
  const user = rows[0];
  if (!user || user.status !== "ACTIVE")
    return {
      principal: null,
      status: user?.status === "DISABLED" ? "DISABLED" : "UNREGISTERED",
    };
  if (!user.org_id) return { principal: null, status: "DISABLED" };
  const roles = (JSON.parse(user.global_roles) as UserRole[]).map((role) =>
    role === "STAFF" ? "TEAM_MEMBER" : role,
  );
  const members = rows.filter(
    (row): row is AccessRow & { project_id: string } => row.project_id !== null,
  );
  const grouped = new Map<string, any>();
  for (const m of members) {
    const current = grouped.get(m.project_id) ?? {
      projectId: m.project_id,
      projectRole: m.project_role,
      roles: [],
      financeAccess: false,
      financeAuthor: false,
      invoiceIssue: false,
      contractualAuthority: false,
    };
    current.roles.push(
      m.project_role === "STAFF" ? "TEAM_MEMBER" : m.project_role,
    );
    current.financeAccess ||= !!m.finance_access;
    current.financeAuthor ||= !!m.finance_author;
    current.invoiceIssue ||= !!m.invoice_issue;
    current.contractualAuthority ||=
      m.project_role === "MAIN_CLIENT" && m.main_client_user_id === user.id;
    grouped.set(m.project_id, current);
  }
  // role is retained for legacy presentation only; no default grants are created.
  return {
    principal: {
      id: user.id,
      email: user.email,
      name: user.display_name,
      orgId: user.org_id,
      roles,
      intakeAccess:
        !!user.intake ||
        roles.includes("TEAM_MEMBER") ||
        roles.includes("MANAGER"),
      role: roles[0] ?? members[0]?.project_role ?? "CLIENT_REP",
      projectMemberships: [...grouped.values()],
    },
    status: "AUTHENTICATED",
  };
}
/** Used by controlled recovery tooling, never as a request identity binding. */
export async function loadPrincipalByEmail(
  email: string,
  db: D1Database,
): Promise<ResolvedAuth> {
  const user = await queryFirst<any>(
    db,
    "SELECT id FROM users WHERE lower(email)=?",
    [email.toLowerCase().trim()],
  );
  return user
    ? loadPrincipalById(user.id, db)
    : { principal: null, status: "UNREGISTERED" };
}
