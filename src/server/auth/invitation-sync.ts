import { AuthorizationError } from "./policy";
import { hasCapability, type UserPrincipal } from "./principal";
import { reconcileAccessAdmission } from "./admission";
import { queryFirst } from "@/server/db";

// A Studio preview shares the staging Access application, issuer and D1.
// Policy credentials stay solely on the established web/jobs Workers.
// This binding has a single fixed destination, never a caller-provided URL.
const staging = "https://merveille-web-staging.rhelo-bible.workers.dev";
const studio = "https://studio-merveille-web-staging.rhelo-bible.workers.dev";
const retry = { status: "RETRY", processed: 0 };

export async function syncInvitationAccess(
  request: Request, env: CloudflareEnv, admin: UserPrincipal,
) {
  if (!hasCapability(admin, "ADMIN"))
    throw new AuthorizationError("Administrator access is required.", "ADMIN_REQUIRED");
  if (!env.STUDIO_ADMISSION)
    return reconcileAccessAdmission(env, admin.orgId);

  // Session resolution has already verified the incoming JWT and Origin.
  // The bound Worker independently verifies the same administrator. Never
  // forward cookies, request bodies, invitation details, or redirects.
  const jwt = request.headers.get("cf-access-jwt-assertion");
  if (env.APP_ENV !== "staging" || env.APP_ORIGIN !== studio ||
      request.method !== "POST" || request.headers.get("origin") !== studio || !jwt)
    return retry;
  try {
    const response = await env.STUDIO_ADMISSION.fetch(staging + "/api/people/admission", {
      method: "POST",
      headers: { origin: staging, "cf-access-jwt-assertion": jwt },
      redirect: "manual",
      signal: AbortSignal.timeout(35000),
    });
    if (!response.ok) return retry;
    const result = await response.json<{status?: string; processed?: number}>();
    if (result.status === "PENDING_SETUP") return {status: "PENDING_SETUP", processed: 0};
    if (result.status !== "READY" || !Number.isSafeInteger(result.processed) || !result.processed || result.processed < 1)
      return retry;
    return {status: "READY", processed: result.processed};
  } catch {
    // A failed service call must never prompt a second invitation creation.
    return retry;
  }
}

export async function invitationReadiness(
  request: Request, env: CloudflareEnv, admin: UserPrincipal,
  receipt: { invitationId: string; expiresAt: number },
) {
  const sync = await syncInvitationAccess(request, env, admin);
  if (sync.status !== "READY") return sync.status;
  // A successful org snapshot can race another invitation, reissue, revoke
  // or acceptance. Only the still-current, admitted invitation can be copied.
  try {
    const confirmed = await queryFirst(env.DB,
      `SELECT 1 FROM invitations WHERE org_id=? AND id=? AND status='PENDING'
       AND expires_at=? AND expires_at>? AND admission_status='READY'`,
      [admin.orgId, receipt.invitationId, receipt.expiresAt, Date.now()]);
    return confirmed ? "READY" : "RETRY";
  } catch {
    return "RETRY";
  }
}
