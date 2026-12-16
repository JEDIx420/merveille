import { publicError, errorStatus } from "@/server/http/errors";
import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getSessionPrincipal } from "@/server/auth/session";
import { AccountingService } from "@/server/domain/accounting/service";
import { getCommercialMode } from "@/server/domain/finance/external-clearance";
import { businessDateISO } from "@/shared/config";

export async function GET(request: NextRequest) {
  const { env } = await getCloudflareContext({ async: true });
  const auth = await getSessionPrincipal(request, env);

  if (!auth.principal) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const projectId = searchParams.get("projectId") || undefined;
  const currency = searchParams.get("currency") || "INR";
  const year = businessDateISO().slice(0, 4);
  const startDate = searchParams.get("startDate") || `${year}-01-01`;
  const endDate = searchParams.get("endDate") || `${year}-12-31`;

  try {
    const report = await AccountingService.getFinancialReport(
      env.DB,
      auth.principal,
      {
        projectId,
        currency,
        periodStartDate: startDate,
        periodEndDate: endDate,
      },
    );
    const commercialMode = await getCommercialMode(
      env.DB,
      auth.principal.orgId,
    );
    return NextResponse.json(
      { ok: true, report, commercialMode },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: publicError(err), code: err.code || "BAD_REQUEST" },
      { status: errorStatus(err) },
    );
  }
}
