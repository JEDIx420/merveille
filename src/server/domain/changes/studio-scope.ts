import { hasCapability, type UserPrincipal } from "@/server/auth/principal";
import { AuthorizationError, canAcceptContractualDecisions } from "@/server/auth/policy";
import { atomicGuard } from "@/server/db/atomic";
import { FinanceService } from "../finance/service";
import { directDelivery } from "@/shared/studio-delivery";

// Only the named client decides the scope. Cost and payment history are
// deliberately untouched, including for requests from older installations.
const transitions = {
  request_review: { from: ["REQUESTED", "ESTIMATING", "AWAITING_CLIENT"], to: "SCOPE_REVIEW", client: false },
  accept_scope: { from: ["SCOPE_REVIEW"], to: "SCOPE_ACCEPTED", client: true },
  decline_scope: { from: ["SCOPE_REVIEW"], to: "DECLINED", client: true },
  authorize: { from: ["SCOPE_ACCEPTED", "ACCEPTED_AWAITING_PAYMENT", "PAYMENT_CONFIRMED"], to: "AUTHORIZED", client: false },
  start_work: { from: ["AUTHORIZED"], to: "IN_PROGRESS", client: false },
  complete_work: { from: ["IN_PROGRESS"], to: "COMPLETED", client: false },
};

export async function advanceStudioScope(
  db: D1Database, actor: UserPrincipal, project: string,
  input: {action: string; changeRequestId: string; versionNumber: number; expectedStatus: string},
) {
  if (!directDelivery || !Object.hasOwn(transitions, input.action))
    throw new AuthorizationError("This workflow is unavailable.", "FORBIDDEN");
  const step = transitions[input.action as keyof typeof transitions];
  const member = input.action === "start_work" && hasCapability(actor, "TEAM_MEMBER", project);
  const role = step.client ? "MAIN_CLIENT" : member ? "TEAM_MEMBER" : "MANAGER";
  if (!(step.client ? canAcceptContractualDecisions(actor, project) : hasCapability(actor, role, project)))
    throw new AuthorizationError("This decision requires the assigned project role.", "FORBIDDEN");
  if (!step.from.includes(input.expectedStatus) || !Number.isInteger(input.versionNumber) ||
      typeof input.changeRequestId !== "string")
    throw new AuthorizationError("Review the current request before continuing.", "CONCURRENCY_CONFLICT");
  const id = input.changeRequestId;
  const guard = `EXISTS(SELECT 1 FROM change_requests cr JOIN projects p ON p.id=cr.project_id AND p.org_id=cr.org_id
    JOIN project_memberships m ON m.project_id=p.id AND m.org_id=p.org_id
    WHERE cr.id=? AND cr.org_id=? AND cr.project_id=? AND cr.status=? AND cr.current_version_number=?
    AND p.is_archived=0 AND m.is_active=1 AND m.user_id=? AND m.project_role=?
    AND (m.project_role != 'MAIN_CLIENT' OR p.main_client_user_id=m.user_id)
    AND (cr.status NOT IN ('ACCEPTED_AWAITING_PAYMENT','PAYMENT_CONFIRMED') OR EXISTS(
      SELECT 1 FROM change_request_versions v WHERE v.change_request_id=cr.id AND v.version_number=cr.current_version_number
      AND v.status='ACCEPTED' AND v.accepted_by_user_id IS NOT NULL)))`;
  await FinanceService.commit(db, [
    FinanceService.activeGuard(db, actor),
    atomicGuard(db, guard, [id, actor.orgId, project, input.expectedStatus, input.versionNumber, actor.id, role]),
    db.prepare("UPDATE change_requests SET status=?,updated_at=? WHERE id=? AND project_id=? AND org_id=?")
      .bind(step.to, Date.now(), id, project, actor.orgId),
    FinanceService.audit(db, actor, "CHANGE_REQUEST", id, "SCOPE_" + input.action.toUpperCase(),
      { project, version: input.versionNumber, from: input.expectedStatus, to: step.to }),
  ]);
  return {id, status: step.to};
}
