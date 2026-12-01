import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getSessionPrincipal } from "@/server/auth/session";
import { updateOwnProfile } from "@/server/domain/identity/profile";
import { publicError, errorStatus } from "@/server/http/errors";
export async function PUT(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const { principal } = await getSessionPrincipal(request, env);
  if (!principal)
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  try {
    const body = (await request.json()) as { name: unknown };
    return Response.json(await updateOwnProfile(env.DB, principal, body.name));
  } catch (e) {
    return Response.json({ error: publicError(e) }, { status: errorStatus(e) });
  }
}
