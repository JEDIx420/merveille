import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getSessionPrincipal } from "@/server/auth/session";
import { listTrash, taskTrash } from "@/server/domain/tasks/trash";
import { publicError, errorStatus } from "@/server/http/errors";
async function handle(request: NextRequest) {
  const { env } = await getCloudflareContext({ async: true });
  const { principal } = await getSessionPrincipal(request, env);
  if (!principal)
    return NextResponse.json(
      { error: "Sign in to continue." },
      { status: 401 },
    );
  try {
    return NextResponse.json(
      request.method === "GET"
        ? { items: await listTrash(env.DB, principal) }
        : await taskTrash(env.DB, principal, await request.json()),
    );
  } catch (e) {
    return NextResponse.json(
      { error: publicError(e) },
      { status: errorStatus(e) },
    );
  }
}
export const GET = handle;
export const POST = handle;
