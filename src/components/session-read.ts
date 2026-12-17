import type { UserPrincipal } from "@/server/auth/principal";

export type SessionIssue = "connection" | "signed-out" | "disabled" | "unregistered";
type SessionResult = {
  principal: UserPrincipal | null;
  issue?: SessionIssue;
  release?: string | null;
};

// Only this idempotent read is retried. A sign-in redirect must be opened
// by a top-level navigation, never followed as a cross-origin API request.
async function checkSession(signal: AbortSignal): Promise<SessionResult> {
  const response = await fetch("/api/session", {
    cache: "no-store", redirect: "manual", signal,
  });
  if (response.type === "opaqueredirect" || response.status === 403)
    return { principal: null, issue: "signed-out" };
  if (response.status === 401) {
    const { status } = (await response.json().catch(() => null) as { status?: string } | null) ?? {};
    const issue = status === "DISABLED" ? "disabled" :
      status === "UNREGISTERED" ? "unregistered" : "signed-out";
    return { principal: null, issue };
  }
  if (!response.ok) {
    if (response.status >= 500 || response.status === 408) throw new Error("Unavailable");
    return { principal: null, issue: "connection" };
  }
  if (!response.headers.get("content-type")?.includes("application/json"))
    return { principal: null, issue: "signed-out" };
  const { principal } = await response.json() as { principal: UserPrincipal | null };
  if (principal === null) return { principal: null, issue: "signed-out" };
  if (!principal?.id || !Array.isArray(principal.projectMemberships))
    throw new Error("Incomplete workspace response");
  return { principal, release: response.headers.get("X-Studio-Build") };
}

export async function readSession(signal: AbortSignal): Promise<SessionResult> {
  // Include the response body in the deadline. Phones sometimes leave a
  // request pending indefinitely when transitioning between Wi-Fi and LTE.
  for (const budget of [5500, 9000]) {
    if (signal.aborted) break;
    const attempt = new AbortController();
    const abort = () => attempt.abort();
    signal.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(abort, budget);
    try {
      return await checkSession(attempt.signal);
    } catch {
      if (signal.aborted || !navigator.onLine || budget === 9000) break;
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
    }
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  return { principal: null, issue: "connection" };
}
