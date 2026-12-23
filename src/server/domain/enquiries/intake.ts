import type { UserPrincipal } from "@/server/auth/principal";
import { AuthorizationError, canAccessProject } from "@/server/auth/policy";

// A lead may be visible through intake alone. Never expose the project ID
// through that grant, even while showing that this deal has been won.
export function visibleProjectLink<T extends Record<string, unknown>>(actor: UserPrincipal, lead: T): T {
  const id = lead.linked_project_id;
  if (typeof id !== "string" || canAccessProject(actor, id)) return lead;
  return { ...lead, linked_project_id: null, project_linked: true };
}

async function digest(value: unknown) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}

// The request key remains in the form across connection failures. The audit
// record proves an identical request committed, even if its response was lost.
export async function intakeRequest(
  actor: UserPrincipal,
  action: "LEAD_CREATED" | "ENQUIRY_CREATED",
  key: string | undefined,
  fields: unknown[],
) {
  if (
    key !== undefined &&
    (typeof key !== "string" || !/^[a-f0-9-]{36}$/i.test(key))
  )
    throw new AuthorizationError("Invalid submission key.", "INVALID_INPUT");
  const id =
    "enq_" +
    (key
      ? await digest([actor.orgId, actor.id, action, key])
      : crypto.randomUUID());
  const auditId = "intake_" + (await digest([id, fields]));
  return {
    id,
    async commit(
      db: D1Database,
      statements: D1PreparedStatement[],
      state: object,
      reason?: string,
    ) {
      try {
        await db.batch([
          ...statements,
          db
            .prepare(
              `INSERT INTO audit_events
          (id,org_id,actor_id,entity_type,entity_id,action,scope,new_state,reason,created_at)
          VALUES(?,?,?,'ENQUIRY',?,?,'ORGANIZATION',?,?,?)`,
            )
            .bind(
              auditId,
              actor.orgId,
              actor.id,
              id,
              action,
              JSON.stringify(state),
              reason || null,
              Date.now(),
            ),
        ]);
      } catch (err) {
        if (!key) throw err;
        const prior = await db
          .prepare(
            `SELECT a.id,e.status FROM audit_events a JOIN enquiries e ON e.id=a.entity_id AND e.org_id=a.org_id
          WHERE a.entity_id=? AND a.org_id=? AND a.actor_id=? AND a.action=?`,
          )
          .bind(id, actor.orgId, actor.id, action)
          .first<{ id: string; status: string }>();
        if (!prior) throw err;
        if (prior.id !== auditId || prior.status === "TRASHED")
          throw new AuthorizationError(
            "This submission already exists. Check Leads and Trash before making changes.",
            "CONFLICT",
          );
      }
    },
  };
}
