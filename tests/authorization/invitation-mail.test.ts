import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setupMigratedTestDb } from "../test-db";
import { inviteUser, manageInvitation } from "@/server/domain/identity/service";
import {
  drainInvitationMail,
  mailReceipt,
  invitationMailEnabled,
} from "@/server/auth/invitation-mail";
import type { UserPrincipal } from "@/server/auth/principal";

const org = "org_merveille_main";
const actor: UserPrincipal = {
  id: "usr_admin_001",
  orgId: org,
  roles: ["ADMIN"],
  role: "ADMIN",
  name: "Test",
  email: "user@example.invalid",
  projectMemberships: [],
  authenticatedAt: Date.now(),
};
const input = {
  displayName: "Invited person",
  email: "person@example.invalid",
  roles: ["ADMIN"] as ["ADMIN"],
  confirmElevation: true,
};
const origin = "https://office.example.invalid";
const config = {
  sender: "sender.fixture@gmail.com",
  origin,
  clientId: "fixture",
  clientSecret: "fixture",
  refreshToken: "fixture",
  encryptionKey: "21".repeat(32),
};
let env: CloudflareEnv;
let db: D1Database;
let message: string;
let sender: string;
let response: () => Promise<Response>;
let deliver: ReturnType<typeof vi.fn>;
let provider: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  db = await setupMigratedTestDb();
  env = {
    DB: db,
    APP_ORIGIN: origin,
    INVITATION_GMAIL: JSON.stringify(config),
  } as CloudflareEnv;
  sender = "senderfixture@gmail.com";
  response = async () => Response.json({ id: "accepted" });
  deliver = vi.fn(async (init: RequestInit) => {
    message = Buffer.from(
      JSON.parse(String(init.body)).raw,
      "base64url",
    ).toString();
    return response();
  });
  provider = vi.fn(async (url: string, init: RequestInit) => {
    if (url === "https://oauth2.googleapis.com/token")
      return Response.json({ access_token: "fixture-access" });
    if (url === "https://openidconnect.googleapis.com/v1/userinfo")
      return Response.json({ email: sender, email_verified: true });
    if (url === "https://gmail.googleapis.com/gmail/v1/users/me/messages/send")
      return deliver(init);
    throw new Error("unexpected provider");
  });
  vi.stubGlobal("fetch", provider);
});
afterEach(() => {
  vi.unstubAllGlobals();
});
const create = () => inviteUser(actor, input, db, env);
const ready = () =>
  db.exec(
    "UPDATE invitations SET admission_status='READY' WHERE status='PENDING'",
  );
const state = () => db.prepare("SELECT * FROM invitation_mail").first<any>();
it("waits for sign-in readiness, sends one exact link and erases the queued envelope", async () => {
  const r = await create();
  expect(r.deliveryStatus).toBe("QUEUED");
  const token = r.invitationUrl.split("=")[1];
  const row = await state();
  expect(row.envelope).toBeTruthy();
  expect(JSON.stringify(row)).not.toContain(token);
  await drainInvitationMail(env, org);
  await mailReceipt(env, org, r, "READY");
  expect(provider).not.toHaveBeenCalled();
  await ready();
  await Promise.all([
    mailReceipt(env, org, r, "READY"),
    drainInvitationMail(env, org),
  ]);
  expect(await mailReceipt(env, org, r, "READY")).toEqual({
    deliveryStatus: "SENT",
  });
  expect(deliver).toHaveBeenCalledOnce();
  const [headers, body] = message.split("\r\n\r\n");
  expect(headers).toContain("From: Merveille Designs <" + config.sender + ">");
  expect(headers).toContain("To: " + input.email + "\r\n");
  expect(Buffer.from(body, "base64").toString()).toContain(
    origin + r.invitationUrl,
  );
  expect(await state()).toMatchObject({ status: "SENT", envelope: null });
});
it("admits a consultant without an elevated sign-in and does not queue a denied admin request", async () => {
  const existing = { ...actor, authenticatedAt: 1 };
  await expect(inviteUser(existing, input, db, env)).rejects.toMatchObject({
    code: "RECENT_AUTH_REQUIRED",
  });
  expect(await state()).toBeNull();
  await db.exec(
    "INSERT INTO projects(id,org_id,code,name,status,created_at) VALUES('p','org_merveille_main','P','Example','DRAFT',1)",
  );
  await inviteUser(
    existing,
    {
      email: input.email,
      displayName: input.displayName,
      projects: [{ projectId: "p", roles: ["CONSULTANT"] }],
    },
    db,
    env,
  );
  await ready();
  await drainInvitationMail(env, org);
  expect(deliver).toHaveBeenCalledOnce();
});
it("does not activate old links retroactively or send to a different org", async () => {
  const manual = { ...env, INVITATION_GMAIL: undefined };
  expect(
    invitationMailEnabled({ ...env, APP_ORIGIN: "https://other.invalid" }),
  ).toBe(false);
  const receipt = await inviteUser(actor, input, db, manual);
  expect(receipt.deliveryStatus).toBe("COPY_LINK");
  await ready();
  await drainInvitationMail(env, org);
  expect(await state()).toBeNull();
  const next = await manageInvitation(
    actor,
    receipt.invitationId,
    "REISSUE",
    db,
    env,
  );
  await ready();
  await mailReceipt(env, "other", next, "READY");
  await mailReceipt(env, org, receipt, "READY");
  expect(provider).not.toHaveBeenCalled();
  await drainInvitationMail(env, org);
  expect(deliver).toHaveBeenCalledOnce();
});
it("discards queued mail on revoke and cancels when revoked during Gmail authentication", async () => {
  const r = await create();
  await ready();
  provider.mockImplementationOnce(async () => {
    await manageInvitation(actor, r.invitationId, "REVOKE", db, env);
    return Response.json({ access_token: "fixture-access" });
  });
  await drainInvitationMail(env, org);
  expect(await state()).toBeNull();
  expect(deliver).not.toHaveBeenCalled();
});
it("blocks a mismatched Gmail account and bounds pre-send retries", async () => {
  sender = "other@gmail.com";
  await create();
  await ready();
  for (let i = 0; i < 4; i++) {
    await db.exec("UPDATE invitation_mail SET next_attempt_at=0");
    await drainInvitationMail(env, org);
  }
  expect(deliver).not.toHaveBeenCalled();
  expect(await state()).toMatchObject({
    attempts: 3,
    status: "FAILED",
    envelope: null,
  });
});
it("never automatically resends after an uncertain acknowledgement", async () => {
  response = async () => {
    throw new Error("connection lost");
  };
  await create();
  await ready();
  await drainInvitationMail(env, org);
  await drainInvitationMail(env, org);
  expect(await state()).toMatchObject({ status: "UNKNOWN", envelope: null });
  expect(deliver).toHaveBeenCalledOnce();
});
it("rejects a changed recipient before contacting Gmail", async () => {
  await create();
  await db.exec("UPDATE invitations SET email='different@example.invalid'");
  await ready();
  await drainInvitationMail(env, org);
  expect(provider).not.toHaveBeenCalled();
});
it("does not send expired, accepted, or tampered invitations", async () => {
  await create();
  await ready();
  await db.exec("UPDATE invitation_mail SET envelope='broken'");
  await drainInvitationMail(env, org);
  expect(await state()).toMatchObject({ status: "FAILED", envelope: null });
  await db.exec("UPDATE invitations SET status='ACCEPTED'");
  expect(await state()).toBeNull();
  await create();
  await ready();
  await db.exec("UPDATE invitations SET expires_at=1 WHERE status='PENDING'");
  await drainInvitationMail(env, org);
  expect(provider).not.toHaveBeenCalled();
});
