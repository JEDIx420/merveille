import { getCloudflareContext } from "@opennextjs/cloudflare";
export async function GET(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  if (!env.APP_ORIGIN)
    return new Response("Sign-out setup pending", { status: 503 });
  const logout = new URL("/cdn-cgi/access/logout", env.APP_ORIGIN);
  // Never pass through a caller-supplied redirect or any draft fields.
  if (
    request &&
    new URL(request.url).searchParams.get("resume") === "invitation"
  ) {
    logout.searchParams.set(
      "returnTo",
      new URL("/people?resume=invitation", env.APP_ORIGIN).href,
    );
  }
  return Response.redirect(logout.href, 303);
}
