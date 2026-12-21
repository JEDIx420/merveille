import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { setupMigratedTestDb } from "../test-db";
import { NotificationService } from "@/server/notifications/service";
import { validateAccessJwt } from "@/server/auth/jwt";
import {
  getSessionPrincipal,
  loadPrincipalById,
  assertSameOrigin,
} from "@/server/auth/session";
import {
  inviteUser,
  acceptInvitation,
  manageInvitation,
  disableUser,
  updateGrants,
  digestToken,
} from "@/server/domain/identity/service";
import {
  canPublishProjectUpdates,
  canViewFinancials,
  canViewPayrollAndProfit,
  canViewIndividualPerformance,
  canAcceptContractualDecisions,
} from "@/server/auth/policy";
import { hasCapability, UserPrincipal } from "@/server/auth/principal";
const issuer = "https://merveille-tests.cloudflareaccess.com";
const admin: UserPrincipal = {
  id: "usr_admin_001",
  email: "admin@example.test",
  name: "Admin",
  role: "ADMIN",
  roles: ["ADMIN"],
  orgId: "org_merveille_main",
  projectMemberships: [],
  authenticatedAt: Date.now(),
};
const identity = (email: string, sub = "subject") => ({
  email,
  sub,
  iss: issuer,
  aud: ["aud"],
  iat: Math.floor(Date.now() / 1000),
  nbf: 0,
  exp: Math.floor(Date.now() / 1000) + 3600,
  type: "app",
});
const raw = (url: string) => url.split("#token=")[1];
describe("Real identities and independent capabilities", () => {
  let db: D1Database;
  let env: CloudflareEnv;
  beforeEach(async () => {
    db = await setupMigratedTestDb();
    env = {
      DB: db,
      PROJECT_FILES: {} as any,
      APP_ENV: "local",
      APP_ORIGIN: "http://localhost:8787",
      ACCESS_ISSUER: issuer,
      ACCESS_AUDIENCE: "aud",
      BUSINESS_TIMEZONE: "Asia/Kolkata",
      WHATSAPP_MODE: "fake",
    };
    await db.exec(
      "INSERT INTO projects(id,org_id,code,name,created_at) VALUES('p1','org_merveille_main','P1','Fictional house',1),('p2','org_merveille_main','P2','Fictional office',1)",
    );
  });
  afterEach(() => vi.unstubAllGlobals());
  it("uses the recipient index and reads the Inbox in display order", async () => {
    const statements = vi.spyOn(db, "prepare");
    await NotificationService.listUserNotifications(db, admin);
    const sql = statements.mock.calls[0][0];
    statements.mockRestore();
    const plan = await db.prepare("EXPLAIN QUERY PLAN " + sql)
      .bind(admin.id, admin.orgId).all<{detail: string}>();
    const detail = plan.results.map(row => row.detail).join("\n");
    expect(detail).toContain("workspace_inbox");
    expect(detail).not.toContain("TEMP B-TREE");
  });
  it("explains expired admin approval and never creates an elevated invitation", async () => {
    const input = { email: "new@example.test", displayName: "Example", roles: ["ADMIN" as const] };
    const stale = { ...admin, authenticatedAt: Date.now() - 16 * 60_000 };
    await expect(inviteUser(stale, { ...input, confirmElevation: true }, db))
      .rejects.toThrow(/sign back in.*15 minutes/i);
    await expect(inviteUser({ ...admin, authenticatedAt: Date.now() }, input, db))
      .rejects.toThrow(/Confirm the administrator/);
    expect(await db.prepare("SELECT id FROM invitations WHERE email=?").bind(input.email).first()).toBeNull();
  });
  it("AC-008 verifies rotating JWKS signatures, issuer/audience/expiry and human identity", async () => {
    const keys = await generateKeyPair("RS256");
    const jwk = await exportJWK(keys.publicKey);
    jwk.kid = "rotation-1";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ keys: [jwk] })),
    );
    const sign = (claims: any) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: "RS256", kid: "rotation-1" })
        .sign(keys.privateKey);
    const good = await sign(identity("person@example.test"));
    expect((await validateAccessJwt(good, env)).valid).toBe(true);
    await db.exec(`
      INSERT INTO users(id,email,display_name,status,created_at) VALUES('bound','person@example.test','Person','ACTIVE',1);
      INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES('bound','org_merveille_main','bound',1,1);
      INSERT INTO identities(id,user_id,provider,issuer,subject,email,created_at)
        VALUES('bound','bound','cloudflare_access','${issuer}','subject','person@example.test',1);
    `);
    const session = (token: string) => getSessionPrincipal(
      new Request("https://example.test/api/session", { headers: {"cf-access-jwt-assertion": token} }), env);
    await db.exec("INSERT INTO role_assignments(id,org_id,user_id,role,scope,granted_at) VALUES('grant','org_merveille_main','bound','OWNER','GLOBAL',1)");
    const statements = vi.spyOn(db, "prepare");
    const bound = await session(good);
    expect(bound.principal).toMatchObject({ id: "bound", roles: ["OWNER"] });
    expect(statements).toHaveBeenCalledTimes(1);
    const sql = statements.mock.calls[0][0];
    statements.mockRestore();
    const plan = await db.prepare("EXPLAIN QUERY PLAN " + sql)
      .bind(issuer, "subject", "person@example.test").all<{detail: string}>();
    const detail = plan.results.map(row => row.detail).join("\n");
    for (const index of ["workspace_active_org", "workspace_active_roles", "workspace_active_projects"])
      expect(detail).toContain(index);
    await db.exec("UPDATE role_assignments SET revoked_at=2 WHERE id='grant'");
    expect((await session(good)).principal?.roles).toEqual([]);
    await db.exec("UPDATE organization_memberships SET is_active=0 WHERE user_id='bound'");
    expect(await session(good)).toEqual({ status: "DISABLED", principal: null });
    await db.exec("UPDATE organization_memberships SET is_active=1 WHERE user_id='bound'");
    expect((await session(await sign(identity("other@example.test")))).principal).toBeNull();
    expect((await session(await sign(identity("person@example.test", "unbound")))).principal).toBeNull();
    const parts = good.split(".");
    parts[1] = Buffer.from(
      JSON.stringify(identity("forged@example.test")),
    ).toString("base64url");
    expect((await validateAccessJwt(parts.join("."), env)).valid).toBe(false);
    for (const patch of [
      { aud: ["wrong"] },
      { iss: "https://evil.example" },
      { exp: 1 },
      { iat: Math.floor(Date.now()/1000)+3600 },
      { email: "" },
      { type: "service" },
      { sub: "" },
    ])
      expect(
        (
          await validateAccessJwt(
            await sign({ ...identity("p@example.test"), ...patch }),
            env,
          )
        ).valid,
      ).toBe(false);
  });
  it("deployed synthetic headers and cookies never authenticate, even with legacy flag", async () => {
    const result = await getSessionPrincipal(
      new Request("http://localhost:8787/api/session", {
        headers: {
          "x-merveille-synthetic-principal": "admin",
          cookie: "merveille_synthetic_principal=admin",
        },
      }),
      { ...env, ALLOW_SYNTHETIC_AUTH: "true" } as any,
    );
    expect(result.principal).toBeNull();
  });
  it("AC-001 matching Google identity consumes a digest-only invitation once; wrong account fails", async () => {
    const inv = await inviteUser(
      admin,
      {
        email: " invited@example.test ",
        displayName: "Invited",
        projects: [
          {
            projectId: "p1",
            roles: ["MAIN_CLIENT"],
            contractualAuthority: true,
          },
        ],
      },
      db,
    );
    const token = raw(inv.invitationUrl);
    const stored = await db
      .prepare("SELECT token FROM invitations WHERE id=?")
      .bind(inv.invitationId)
      .first<any>();
    expect(stored.token).toBe(await digestToken(token));
    expect(stored.token).not.toBe(token);
    await expect(
      acceptInvitation(token, identity("wrong@example.test"), db),
    ).rejects.toMatchObject({ code: "WRONG_ACCOUNT" });
    await expect(
      acceptInvitation(token, identity("invited@example.test"), db),
    ).rejects.toThrow(/awaiting access setup/);
    await expect(manageInvitation(admin, inv.invitationId, "READY", db)).rejects.toThrow("Unsupported action");
    // Simulate provider confirmation only in this isolated database.
    await db.prepare("UPDATE invitations SET admission_status='READY' WHERE id=?").bind(inv.invitationId).run();
    const user = await acceptInvitation(
      token,
      identity("invited@example.test"),
      db,
    );
    const p = (await loadPrincipalById(user.userId, db)).principal!;
    // The link deadline does not expire the accepted account or its ongoing grants.
    await db.prepare("UPDATE invitations SET expires_at=1 WHERE id=?").bind(inv.invitationId).run();
    const continuing = (await loadPrincipalById(user.userId, db)).principal!;
    expect(continuing.id).toBe(user.userId);
    expect(canAcceptContractualDecisions(continuing, "p1")).toBe(true);
    expect(canAcceptContractualDecisions(p, "p1")).toBe(true);
    expect(canAcceptContractualDecisions(p, "p2")).toBe(false);
    await expect(
      acceptInvitation(token, identity("invited@example.test"), db),
    ).rejects.toThrow(/already used/);
  });
  it("AC-002/003 scopes manager and representative grants per project; ADMIN and OWNER remain independent", () => {
    const p = {
      ...admin,
      roles: ["ADMIN", "OWNER"] as any,
      projectMemberships: [
        { projectId: "p1", roles: ["MANAGER"] as any },
        { projectId: "p2", roles: ["CLIENT_REP"] as any },
      ],
    };
    expect(canPublishProjectUpdates(p, "p1")).toBe(true);
    expect(canPublishProjectUpdates(p, "p2")).toBe(false);
    expect(canPublishProjectUpdates(admin, "p1")).toBe(false);
    expect(canViewPayrollAndProfit(admin)).toBe(true);
    expect(canViewIndividualPerformance(admin)).toBe(false);
    expect(canViewIndividualPerformance(p)).toBe(true);
    const rep = { ...p, roles: [], role: "CLIENT_REP" as const };
    expect(canViewFinancials(rep, "p2", "CLIENT_COMMERCIAL")).toBe(false);
    expect(hasCapability(rep, "TEAM_MEMBER", "p2")).toBe(false);
  });
  it("AC-006 current membership, status and identity binding are mandatory; missing roles do not become staff", async () => {
    await db.exec(
      "INSERT INTO users(id,email,display_name,status,created_at) VALUES('u','u@example.test','U','ACTIVE',1)",
    );
    expect((await loadPrincipalById("u", db)).principal).toBeNull();
    await db.exec(
      "INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES('m','org_merveille_main','u',1,1)",
    );
    const p = (await loadPrincipalById("u", db)).principal!;
    expect(p.roles).toEqual([]);
    expect(hasCapability(p, "TEAM_MEMBER", "p1")).toBe(false);
    await db.exec(
      "UPDATE organization_memberships SET is_active=0 WHERE user_id='u'",
    );
    expect((await loadPrincipalById("u", db)).principal).toBeNull();
  });
  it("last-admin protection is evaluated inside the atomic mutation", async () => {
    await expect(disableUser(admin, admin.id, "test", db)).rejects.toMatchObject({code:"LAST_ADMIN_CONFLICT"});
    expect((await loadPrincipalById(admin.id, db)).principal).not.toBeNull();
    await expect(
      updateGrants(
        admin,
        admin.id,
        { roles: [], projects: [], reason: "test" },
        db,
      ),
    ).rejects.toMatchObject({code:"LAST_ADMIN_CONFLICT"});
    expect((await loadPrincipalById(admin.id, db)).principal?.roles).toContain(
      "ADMIN",
    );
  });
  it("bootstrap accepts one exact authenticated identity and cannot be prepared twice", async () => {
    const token = "a".repeat(64),
      hash = await digestToken(token),
      now = Date.now();
    await db
      .prepare(
        "INSERT INTO bootstrap_setup(id,email,token_digest,invitation_id,operator_id,expires_at,admission_status,created_at) VALUES(1,?,?,?,?,?,'READY',?)",
      )
      .bind(
        "jay@example.test",
        hash,
        "boot-inv",
        "operator",
        now + 3600000,
        now,
      )
      .run();
    const outcomes = await Promise.allSettled([
      acceptInvitation(token, identity("jay@example.test", "jay"), db),
      acceptInvitation(token, identity("jay@example.test", "jay"), db),
    ]);
    expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const state = await db
      .prepare("SELECT consumed_at FROM bootstrap_state")
      .first<any>();
    expect(state.consumed_at).toBeTruthy();
    const roles = await db
      .prepare(
        "SELECT role FROM role_assignments WHERE user_id IN(SELECT id FROM users WHERE email='jay@example.test')",
      )
      .all();
    expect(roles.results.map((r: any) => r.role)).toEqual(["ADMIN"]);
  });
  it("rejects cross-origin mutations and validates canonical host", () => {
    expect(() =>
      assertSameOrigin(
        new Request("http://localhost:8787/api/people", {
          method: "POST",
          headers: { origin: "https://evil.example" },
        }),
        env,
      ),
    ).toThrow();
    expect(() =>
      assertSameOrigin(
        new Request("http://localhost:8787/api/people", {
          method: "POST",
          headers: { origin: env.APP_ORIGIN },
        }),
        env,
      ),
    ).not.toThrow();
  });
  it("contractual authority can be preserved and deliberately removed without changing prior decisions", async () => {
    const inv = await inviteUser(
      admin,
      {
        email: "authority@example.test",
        displayName: "Authority",
        projects: [
          {
            projectId: "p1",
            roles: ["MAIN_CLIENT"],
            contractualAuthority: true,
          },
        ],
      },
      db,
    );
    await expect(manageInvitation(admin, inv.invitationId, "READY", db)).rejects.toThrow("Unsupported action");
    // Simulate provider confirmation only in this isolated database.
    await db.prepare("UPDATE invitations SET admission_status='READY' WHERE id=?").bind(inv.invitationId).run();
    const accepted = await acceptInvitation(
      raw(inv.invitationUrl),
      identity("authority@example.test"),
      db,
    );
    await updateGrants(
      admin,
      accepted.userId,
      {
        roles: [],
        projects: [
          {
            projectId: "p1",
            roles: ["MAIN_CLIENT"],
            contractualAuthority: true,
          },
        ],
        reason: "Preserve explicit authority",
      },
      db,
    );
    expect(
      canAcceptContractualDecisions(
        (await loadPrincipalById(accepted.userId, db)).principal,
        "p1",
      ),
    ).toBe(true);
    await updateGrants(
      admin,
      accepted.userId,
      {
        roles: [],
        projects: [{ projectId: "p1", roles: ["CLIENT_REP"] }],
        reason: "Remove contractual authority",
      },
      db,
    );
    expect(
      canAcceptContractualDecisions(
        (await loadPrincipalById(accepted.userId, db)).principal,
        "p1",
      ),
    ).toBe(false);
    expect(
      (
        await db
          .prepare("SELECT main_client_user_id FROM projects WHERE id='p1'")
          .first<any>()
      ).main_client_user_id,
    ).toBeNull();
  });

  it("operator linking requires an explicit active legacy record and preserves all existing grants", async () => {
    await db.exec(
      "INSERT INTO users(id,email,display_name,status,created_at) VALUES('legacy','legacy@example.test','Legacy fictional person','ACTIVE',1); INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES('legacy','org_merveille_main','legacy',1,1); INSERT INTO role_assignments(id,org_id,user_id,role,scope,granted_at) VALUES('legacy','org_merveille_main','legacy','OWNER','GLOBAL',1)",
    );
    const insert = (key: string, email: string, subject: string) =>
      db
        .prepare(
          "INSERT INTO identity_recovery_requests(id,user_id,issuer,old_subject,new_subject,email,reason,created_at) VALUES(?,'legacy',?,'',?,?,'Operator verified exact Google identity',1)",
        )
        .bind(key, issuer, subject, email)
        .run();
    await expect(
      insert("wrong", "wrong@example.test", "subject"),
    ).rejects.toThrow();
    await insert("link", "legacy@example.test", "legacy-subject");
    expect(
      (
        await db
          .prepare("SELECT subject FROM identities WHERE user_id='legacy'")
          .first<any>()
      ).subject,
    ).toBe("legacy-subject");
    expect((await loadPrincipalById("legacy", db)).principal?.roles).toEqual([
      "OWNER",
    ]);
    await expect(
      insert("again", "legacy@example.test", "different-subject"),
    ).rejects.toThrow();
    expect(
      (
        await db
          .prepare("SELECT action FROM audit_events WHERE entity_id='legacy'")
          .first<any>()
      ).action,
    ).toBe("IDENTITY_LINKED");
  });
});
