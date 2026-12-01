import type { UserPrincipal } from "@/server/auth/principal";
import { AuthorizationError } from "@/server/auth/policy";
import { FinanceService } from "../finance/service";
export async function updateOwnProfile(
  db: D1Database,
  actor: UserPrincipal,
  value: unknown,
) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > 100 ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    throw new AuthorizationError(
      "Enter a name between 1 and 100 characters.",
      "INVALID_INPUT",
    );
  const name = value.trim();
  await FinanceService.commit(db, [
    FinanceService.activeGuard(db, actor),
    db
      .prepare("UPDATE users SET display_name=? WHERE id=? AND status='ACTIVE'")
      .bind(name, actor.id),
    FinanceService.audit(db, actor, "USER", actor.id, "PROFILE_NAME_UPDATED", {
      displayName: name,
    }),
  ]);
  return { name };
}
