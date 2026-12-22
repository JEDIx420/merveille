import { hasCapability, type UserPrincipal } from "@/server/auth/principal";
import { AuthorizationError } from "@/server/auth/policy";
import { FinanceService } from "../finance/service";
import { atomicGuard } from "@/server/db/atomic";
import { projectStageNames } from "./stages";
export async function createProjectDraft(
  actor: UserPrincipal,
  input: any,
  db: D1Database,
) {
  if (!hasCapability(actor, "ADMIN"))
    throw new AuthorizationError(
      "An administrator creates projects and selects their manager.",
      "FORBIDDEN",
    );
  if (
    typeof input.name !== "string" ||
    !input.name.trim() ||
    input.name.length > 160 ||
    typeof input.managerUserId !== "string" ||
    !input.managerUserId ||
    typeof input.requestKey !== "string" ||
    !/^[\w-]{8,100}$/.test(input.requestKey)
  )
    throw new AuthorizationError(
      "Enter a project name and choose its manager.",
      "INVALID_INPUT",
    );
  const stageNames = projectStageNames(input.stageNames ?? (input.stage ? [input.stage] : []));
  const name = input.name.trim(),
    stage = input.stage || stageNames[0] || "",
    site = input.siteLocation || "";
  if (
    (stageNames.length ? !stageNames.includes(stage) : stage !== "") ||
    typeof site !== "string" ||
    site.length > 250
  )
    throw new AuthorizationError(
      "Choose a valid stage and location.",
      "INVALID_INPUT",
    );
  const fingerprint = JSON.stringify({
    name,
    manager: input.managerUserId,
    stage,
    site,
    ...(input.stageNames !== undefined ? {stageNames} : {}),
  });
  const replay = async () => {
    const row = await db
      .prepare(
        "SELECT project_id,fingerprint FROM project_draft_requests WHERE org_id=? AND actor_id=? AND request_key=?",
      )
      .bind(actor.orgId, actor.id, input.requestKey)
      .first<any>();
    if (row && row.fingerprint !== fingerprint)
      throw new AuthorizationError(
        "This request reference was used for different details.",
        "CONFLICT",
      );
    return row?.project_id;
  };
  const prior = await replay();
  if (prior) return { projectId: prior, status: "DRAFT", replayed: true };
  const id = crypto.randomUUID(),
    code = `PRJ-${id.slice(0, 8).toUpperCase()}`,
    now = Date.now();
  const plan = [
    FinanceService.activeGuard(db, actor),
    atomicGuard(
      db,
      "EXISTS(SELECT 1 FROM role_assignments WHERE org_id=? AND user_id=? AND role='ADMIN' AND scope='GLOBAL' AND revoked_at IS NULL)",
      [actor.orgId, actor.id],
    ),
    atomicGuard(
      db,
      "EXISTS(SELECT 1 FROM users u JOIN organization_memberships m ON m.user_id=u.id WHERE u.id=? AND u.status='ACTIVE' AND m.org_id=? AND m.is_active=1)",
      [input.managerUserId, actor.orgId],
    ),
  ];
  plan.push(
    db
      .prepare(
        "INSERT INTO projects(id,org_id,code,name,site_location,stage,status,manager_user_id,created_at) VALUES(?,?,?,?,?,?,'DRAFT',?,?)",
      )
      .bind(id, actor.orgId, code, name, site, stage, input.managerUserId, now),
  );
  for (const [i, s] of stageNames.entries())
    plan.push(
      db
        .prepare(
          "INSERT INTO project_stages(id,project_id,stage_order,name,status,revision) VALUES(?,?,?,?,'PENDING',1)",
        )
        .bind(crypto.randomUUID(), id, i + 1, s),
    );
  plan.push(
    db
      .prepare(
        "INSERT INTO project_memberships(id,org_id,project_id,user_id,project_role,is_active,assigned_at) VALUES(?,?,?,?,'MANAGER',1,?)",
      )
      .bind(crypto.randomUUID(), actor.orgId, id, input.managerUserId, now),
  );
  plan.push(
    db
      .prepare("INSERT INTO project_draft_requests VALUES(?,?,?,?,?)")
      .bind(actor.orgId, actor.id, input.requestKey, fingerprint, id),
  );
  plan.push(
    FinanceService.audit(db, actor, "PROJECT", id, "PROJECT_DRAFT_CREATED", {
      name,
      code,
      stage,
      managerUserId: input.managerUserId,
      status: "DRAFT",
    }),
  );
  try {
    await FinanceService.commit(db, plan);
  } catch (e) {
    const prior = await replay();
    if (prior) return { projectId: prior, status: "DRAFT", replayed: true };
    throw e;
  }
  return { projectId: id, status: "DRAFT", replayed: false };
}
