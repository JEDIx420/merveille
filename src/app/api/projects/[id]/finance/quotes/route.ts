import { errorStatus, publicError } from "@/server/http/errors";
import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getSessionPrincipal } from "@/server/auth/session";
import { FinanceService } from "@/server/domain/finance/service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = await getSessionPrincipal(request, env);
  const { id: projectId } = await params;

  if (!auth.principal) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const quotations = await FinanceService.listQuotations(
      env.DB,
      auth.principal,
      projectId,
    );
    return NextResponse.json(
      { ok: true, quotations },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: publicError(err), code: err.code || "BAD_REQUEST" },
      { status: errorStatus(err) },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = await getSessionPrincipal(request, env);
  const { id: projectId } = await params;

  if (!auth.principal) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as any;
    const action = body.action || "CREATE";

    if (action === "ACCEPT") {
      const result = await FinanceService.acceptQuotation(
        env.DB,
        auth.principal,
        body.quotationId,
      );
      return NextResponse.json({ ok: true, ...result });
    } else {
      const result = await FinanceService.createQuotation(
        env.DB,
        auth.principal,
        {
          projectId,
          title: body.title,
          currency: body.currency,
          requiredAdvanceMinor: body.requiredAdvanceMinor,
          items: body.items,
        },
      );
      return NextResponse.json({ ok: true, ...result }, { status: 201 });
    }
  } catch (err: any) {
    const status =
      err.code === "FORBIDDEN" || err.code === "CROSS_PROJECT_DENIED"
        ? 403
        : 400;
    return NextResponse.json(
      { error: publicError(err), code: err.code || "BAD_REQUEST" },
      { status },
    );
  }
}
