import { publicError, errorStatus } from "@/server/http/errors";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getSessionPrincipal } from "@/server/auth/session";
import { mailReceipt } from "@/server/auth/invitation-mail";
import { manageInvitation } from "@/server/domain/identity/service";
import {
  invitationReadiness,
  syncInvitationAccess,
} from "@/server/auth/invitation-sync";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { env } = await getCloudflareContext({ async: true });
  const { principal } = await getSessionPrincipal(request, env);
  if (!principal)
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  try {
    const { id } = await params;
    const body = (await request.json()) as any;
    const result = await manageInvitation(
      principal,
      id,
      body.action,
      env.DB,
      env,
    );
    const headers = { "Cache-Control": "private, no-store" };
    if (result.status === "REVOKED") {
      const sync = await syncInvitationAccess(request, env, principal);
      return Response.json(
        { ...result, admissionStatus: sync.status },
        { headers },
      );
    }
    const admissionStatus = await invitationReadiness(
      request,
      env,
      principal,
      result,
    );
    const mail = await mailReceipt(
      env,
      principal.orgId,
      result,
      admissionStatus,
    );
    return Response.json({ ...result, admissionStatus, ...mail }, { headers });
  } catch (err: any) {
    return Response.json(
      {
        error: err.code
          ? publicError(err)
          : "The invitation could not be changed.",
      },
      { status: errorStatus(err) },
    );
  }
}
