import { publicError, errorStatus } from "@/server/http/errors";
import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getSessionPrincipal } from "@/server/auth/session";
import { listPeople, inviteUser } from "@/server/domain/identity/service";
import {
  invitationMailEnabled,
  mailReceipt,
} from "@/server/auth/invitation-mail";
import { invitationReadiness } from "@/server/auth/invitation-sync";

export async function GET(request: NextRequest) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = await getSessionPrincipal(request, env);

  if (!auth.principal) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const people = await listPeople(auth.principal, env.DB);
    const invitations = await env.DB.prepare(
      `SELECT i.id,i.display_name,i.email,i.status,i.expires_at,i.admission_status,m.status AS mail_status
        FROM invitations i LEFT JOIN invitation_mail m ON m.invitation_id=i.id AND m.expires_at=i.expires_at
        WHERE i.org_id=? ORDER BY i.created_at DESC`,
    )
      .bind(auth.principal.orgId)
      .all();
    const projects = await env.DB.prepare(
      "SELECT id,name FROM projects WHERE org_id=? ORDER BY name",
    )
      .bind(auth.principal.orgId)
      .all();
    return NextResponse.json(
      {
        ok: true,
        automaticEmail: invitationMailEnabled(env),
        people,
        invitations: invitations.results,
        projects: projects.results,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: publicError(err), code: err.code || "FORBIDDEN" },
      { status: errorStatus(err) },
    );
  }
}

export async function POST(request: NextRequest) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = await getSessionPrincipal(request, env);

  if (!auth.principal) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body: any = await request.json();
    const result = await inviteUser(
      auth.principal,
      {
        email: typeof body.email === "string" ? body.email : "",
        displayName: body.displayName || String(body.email ?? "").split("@")[0],
        roles: body.roles,
        projects: body.projects,
        confirmElevation: body.confirmElevation,
        role: body.role,
        projectId: body.projectId,
      },
      env.DB,
      env,
    );

    const admissionStatus = await invitationReadiness(
      request,
      env,
      auth.principal,
      result,
    );
    const mail = await mailReceipt(
      env,
      auth.principal.orgId,
      result,
      admissionStatus,
    );
    return NextResponse.json(
      { ok: true, ...result, admissionStatus, ...mail },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: publicError(err), code: err.code || "FORBIDDEN" },
      { status: errorStatus(err) },
    );
  }
}
