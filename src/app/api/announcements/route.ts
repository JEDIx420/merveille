import { publicError, errorStatus } from "@/server/http/errors";
import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getSessionPrincipal } from "@/server/auth/session";
import { UpdatesService } from "@/server/domain/updates/service";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = await getSessionPrincipal(request, env);

  if (!auth.principal) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  try {
    const announcements = await UpdatesService.listCompanyAnnouncements(env.DB, auth.principal);
    return NextResponse.json({ ok: true, announcements }, { headers });
  } catch (err: any) {
    return NextResponse.json(
      { error: publicError(err), code: err.code || "BAD_REQUEST" },
      { status: errorStatus(err), headers },
    );
  }
}

export async function POST(request: NextRequest) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = await getSessionPrincipal(request, env);

  if (!auth.principal) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  try {
    const body = (await request.json().catch(() => null)) as any;
    if (!body || typeof body !== "object" || Array.isArray(body))
      return NextResponse.json({ error: "Check your announcement and try again." }, { status: 400, headers });
    const action = body?.action ?? "CREATE";

    if (action === "CREATE") {
      const result = await UpdatesService.createCompanyAnnouncement(env.DB, auth.principal, {
        title: body.title,
        requestKey: body.requestKey,
        bodyText: body.bodyText,
        audienceType: body.audienceType,
        targetProjectIds: body.targetProjectIds,
        targetClientUserIds: body.targetClientUserIds,
      });
      return NextResponse.json({ ok: true, ...result }, { status: result.replayed ? 200 : 201, headers });
    } else if (action === "PUBLISH") {
      const result = await UpdatesService.publishCompanyAnnouncement(
        env.DB,
        auth.principal,
        body.announcementId,
      );
      return NextResponse.json({ ok: true, ...result }, { headers });
    } else {
      return NextResponse.json(
        { error: "Choose a supported announcement action." },
        { status: 400, headers },
      );
    }
  } catch (err: any) {
    return NextResponse.json(
      { error: publicError(err), code: err.code || "BAD_REQUEST" },
      { status: errorStatus(err), headers },
    );
  }
}
