/** Destination preflight. Never create a provider, alter a policy or print identities. */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyCompany } from "./company-config.mjs";
import {
  matchesApplication,
  matchesPolicy,
} from "../src/server/auth/access-config.ts";

export async function checkAccess(c, token, request = fetch) {
  if (!token)
    throw new Error(
      "Set a temporary read-only CLOUDFLARE_API_TOKEN in the operator environment.",
    );
  const base =
    "https://api.cloudflare.com/client/v4/accounts/" + c.accountId + "/access/";
  async function read(resource, label) {
    try {
      const r = await request(base + resource, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: { Authorization: "Bearer " + token },
      });
      if (r.ok) {
        const data = await r.json();
        if (data.success && data.result) return data.result;
      }
    } catch {
      /* Never include the request or response body in an error. */
    }
    throw new Error(
      "Cannot read " +
        label +
        ". Check the account, token permissions and connection.",
    );
  }
  const team = await read("organizations", "the Zero Trust organization");
  if ("https://" + team.auth_domain !== c.issuer)
    throw new Error(
      "The Access team domain differs from the configured issuer.",
    );
  if (
    !matchesApplication(
      await read("apps/" + c.appId, "the Access application"),
      c,
    )
  )
    throw new Error(
      "Check the exact hostname, AUD, sole policy and selected sign-in methods. Disable shortcuts.",
    );
  if (
    !matchesPolicy(
      await read("policies/" + c.policyId, "the dedicated policy"),
      c,
    )
  )
    throw new Error(
      "Check the dedicated Allow policy, exact email list and login-method requirements.",
    );
  for (const [id, type] of [
    [c.otpIdpId, "onetimepin"],
    [c.googleIdpId, "google"],
  ]) {
    if (!id) continue;
    const provider = await read("identity_providers/" + id, type);
    if (provider.id !== id || provider.type !== type)
      throw new Error("Unexpected provider. Check " + type + ".");
  }
  return c.googleIdpId ? "Google and email code" : "Email code";
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const c = await verifyCompany();
    const result = await checkAccess(c, process.env.CLOUDFLARE_API_TOKEN);
    console.log(
      result +
        " settings match Access. Check exact addresses privately and test real browser sign-in before launch.",
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
