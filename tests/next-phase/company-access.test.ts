import { afterEach, expect, it, vi } from "vitest";
import { setupMigratedTestDb } from "../test-db";
import { reconcileAccessAdmission } from "@/server/auth/admission";
import { checkAccess } from "../../scripts/company-access.mjs";
import { matchesApplication, matchesPolicy } from "@/server/auth/access-config";
afterEach(() => vi.unstubAllGlobals());

const c = {
  accountId: "a".repeat(32),
  appId: "app",
  audience: "b".repeat(64),
  policyId: "policy",
  issuer: "https://sample.cloudflareaccess.com",
  origin: "https://work.example.org",
  otpIdpId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  googleIdpId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
};
const app = {
  id: c.appId,
  type: "self_hosted",
  aud: c.audience,
  domain: "work.example.org",
  policies: [{ id: c.policyId }],
  allowed_idps: [c.otpIdpId, c.googleIdpId],
  auto_redirect_to_identity: false,
};
const policy = {
  id: c.policyId,
  decision: "allow",
  app_count: 1,
  include: [{ email: { email: "one@example.invalid" } }],
  require: [{ auth_method: { auth_method: "mfa" } }],
  exclude: [{ ip: { ip: "192.0.2.0/24" } }],
};
const api = (result: unknown) => Response.json({ success: true, result });
it("reads only the destination configuration and distinguishes the providers", async () => {
  const read = vi.fn(async (url: string, opts: any) => {
    expect(opts.method).toBe("GET");
    expect(opts.redirect).toBe("error");
    const id = url.split("/").at(-1);
    return api(
      id === "organizations"
        ? { auth_domain: "sample.cloudflareaccess.com" }
        : id === "app"
          ? app
          : id === "policy"
            ? policy
            : { id, type: id === c.googleIdpId ? "google" : "onetimepin" },
    );
  });
  expect(await checkAccess(c, "fixture", read)).toBe("Google and email code");
  expect(read).toHaveBeenCalledTimes(5);
  await expect(checkAccess(c, "", read)).rejects.toThrow("read-only");
  expect(
    matchesApplication(
      { ...app, allowed_idps: [c.otpIdpId] },
      { ...c, googleIdpId: "" },
    ),
  ).toBe(true);
  expect(
    matchesPolicy(
      { ...policy, require: [{ login_method: { id: c.otpIdpId } }] },
      { ...c, googleIdpId: "" },
    ),
  ).toBe(true);
});
it("rejects alternate hosts, unbounded providers, extra policies and non-address grants", () => {
  for (const patch of [
    { domain: "other.test" },
    { type: "saas" },
    { aud: "other" },
    { policies: [...app.policies, { id: "other" }] },
    { destinations: [{ type: "public", uri: "*.example.org" }] },
    { allowed_idps: [] },
    { allowed_idps: [...app.allowed_idps, "other"] },
    { auto_redirect_to_identity: true },
    { allow_authenticate_via_warp: true },
  ])
    expect(matchesApplication({ ...app, ...patch }, c)).toBe(false);
  for (const include of [
    [],
    [{ everyone: {} }],
    [{ email: { email: "*@example.org" } }],
  ])
    expect(matchesPolicy({ ...policy, include }, c)).toBe(false);
});
it("only reconciles exact invites when both methods are explicitly available, preserving MFA and exclusions", async () => {
  const DB = await setupMigratedTestDb();
  const org = "org_merveille_main";
  await DB.prepare(
    "INSERT INTO invitations(id,org_id,email,display_name,intended_role,token,status,expires_at,created_by,created_at,admission_status) VALUES('i',?,'new@example.invalid','Person','EXPLICIT','test','PENDING',?,'usr_admin_001',?,'PENDING_SETUP')",
  )
    .bind(org, Date.now() + 600000, Date.now())
    .run();
  const env = {
    DB,
    ACCESS_ACCOUNT_ID: c.accountId,
    ACCESS_API_TOKEN: "fixture",
    ACCESS_APP_ID: c.appId,
    ACCESS_POLICY_ID: c.policyId,
    ACCESS_AUDIENCE: c.audience,
    APP_ORIGIN: c.origin,
    ACCESS_IDP_ID: c.otpIdpId,
    ACCESS_GOOGLE_IDP_ID: c.googleIdpId,
  };
  const writes: any[] = [];
  let drift = true,
    locked = true;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, opts: any) => {
      if (opts.method === "PUT") {
        writes.push(JSON.parse(opts.body));
        return api({});
      }
      if (url.endsWith("/apps/app"))
        return api(drift ? { ...app, allowed_idps: [] } : app);
      return api(
        locked
          ? { ...policy, require: [{ login_method: { id: c.otpIdpId } }] }
          : policy,
      );
    }),
  );
  expect(
    (
      await reconcileAccessAdmission(
        { ...env, ACCESS_GOOGLE_IDP_ID: c.otpIdpId },
        org,
      )
    ).status,
  ).toBe("PENDING_SETUP");
  expect((await reconcileAccessAdmission(env, org)).status).toBe("RETRY");
  locked = false;
  expect((await reconcileAccessAdmission(env, org)).status).toBe("RETRY");
  expect(writes).toHaveLength(0);
  expect(
    (
      await DB.prepare(
        "SELECT admission_status FROM invitations WHERE id='i'",
      ).first<any>()
    ).admission_status,
  ).toBe("PENDING_SETUP");
  drift = false;
  expect((await reconcileAccessAdmission(env, org)).status).toBe("READY");
  expect(writes).toMatchObject([
    {
      include: [{ email: { email: "new@example.invalid" } }],
      require: policy.require,
      exclude: policy.exclude,
    },
  ]);
});

it("relinks an exact active identity once on the destination with a durable audit and no new grants", async () => {
  const db = await setupMigratedTestDb();
  await db.exec(`
    INSERT INTO users(id,email,display_name,status,created_at) VALUES ('transfer','person@example.invalid','Test','ACTIVE',1);
    INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES ('transfer','org_merveille_main','transfer',1,1);
    INSERT INTO identities(id,user_id,provider,issuer,subject,email,created_at) VALUES ('transfer','transfer','cloudflare_access','source','old','person@example.invalid',1);
  `);
  const relink = (subject = "old", email = "person@example.invalid") =>
    db
      .prepare(
        "INSERT INTO company_identity_transfers VALUES(?, 'transfer', 'source', ?, 'destination', 'new', ?, 'Approved handoff', 2)",
      )
      .bind(crypto.randomUUID(), subject, email)
      .run();
  await expect(relink("incorrect")).rejects.toThrow();
  await expect(relink("old", "someone@example.invalid")).rejects.toThrow();
  await db.exec(
    "UPDATE organization_memberships SET is_active=0 WHERE user_id='transfer'",
  );
  await expect(relink()).rejects.toThrow();
  await db.exec(
    "UPDATE organization_memberships SET is_active=1 WHERE user_id='transfer'",
  );
  await relink();
  await expect(relink()).rejects.toThrow();
  expect(
    await db
      .prepare("SELECT issuer,subject FROM identities WHERE user_id='transfer'")
      .first(),
  ).toMatchObject({ issuer: "destination", subject: "new" });
  expect(
    (
      await db
        .prepare("SELECT action FROM audit_events WHERE entity_id='transfer'")
        .all()
    ).results,
  ).toEqual([{ action: "IDENTITY_TRANSFERRED" }]);
  expect(
    (
      await db
        .prepare("SELECT role FROM role_assignments WHERE user_id='transfer'")
        .all()
    ).results,
  ).toEqual([]);
});
