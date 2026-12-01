import { AuthorizationError } from "@/server/auth/policy";
import type { UserPrincipal } from "@/server/auth/principal";
/** The unique request row is committed in the same D1 batch as the task and its children. */
export async function creationRequest(
  db: D1Database,
  actor: UserPrincipal,
  input: { requestKey?: string },
  scope: string,
) {
  if (!input.requestKey) return null;
  if (
    typeof input.requestKey !== "string" ||
    !/^[\w-]{8,100}$/.test(input.requestKey)
  )
    throw new AuthorizationError(
      "Invalid creation reference.",
      "INVALID_INPUT",
    );
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify({ scope, ...input })),
  );
  const fingerprint = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  async function replay() {
    const row = await db
      .prepare(
        "SELECT * FROM task_creation_requests WHERE org_id=? AND actor_id=? AND request_key=?",
      )
      .bind(actor.orgId, actor.id, input.requestKey!)
      .first<any>();
    if (row && row.fingerprint !== fingerprint)
      throw new AuthorizationError(
        "This creation reference was used for different details.",
        "CONFLICT",
      );
    return row?.task_id as string | undefined;
  }
  return {
    replay,
    insert: (id: string) =>
      db
        .prepare("INSERT INTO task_creation_requests VALUES(?,?,?,?,?,?)")
        .bind(actor.orgId, actor.id, input.requestKey!, fingerprint, id, scope),
  };
}
