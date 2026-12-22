import brand from "../../brand/identity.json";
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
  sender: "team@notify.example.invalid",
  origin,
  apiKey: "re_" + "x".repeat(32),
  replyTo: "studio@example.invalid",
  encryptionKey: "21".repeat(32),
};
let env: CloudflareEnv;
let db: D1Database;
let message: string;
let response: () => Promise<Response>;
let deliver: ReturnType<typeof vi.fn>;
let provider: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  db = await setupMigratedTestDb();
  env = {
    DB: db,
    APP_ORIGIN: origin,
    INVITATION_RESEND: JSON.stringify(config),
  } as CloudflareEnv;
  response = async () => Response.json({ id: "accepted" });
  deliver = vi.fn(async (init: RequestInit) => {
    message = String(init.body);
    return response();
  });
  provider = vi.fn(async (url: string, init: RequestInit) => {
    if (url === "https://api.resend.com/emails" && init.method === "POST")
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
  const payload = JSON.parse(message);
  expect(payload).toMatchObject({
    from: brand.name + " <" + config.sender + ">",
    to: [input.email],
    reply_to: config.replyTo,
  });
  expect(payload.text).toContain(origin + r.invitationUrl);
  expect(payload.html).toContain('href="' + origin + r.invitationUrl + '"');
  expect(deliver.mock.calls[0][0].headers).toMatchObject({
    Authorization: "Bearer " + config.apiKey,
    "Idempotency-Key": "invitation/" + r.invitationId + "/" + r.expiresAt,
  });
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
  const manual = { ...env, INVITATION_RESEND: undefined };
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
it("discards queued mail on revocation before sending", async () => {
  const r = await create();
  await ready();
  await manageInvitation(actor, r.invitationId, "REVOKE", db, env);
  await drainInvitationMail(env, org);
  expect(await state()).toBeNull();
  expect(provider).not.toHaveBeenCalled();
});
it("fails closed on invalid sender config or sender rejection", async () => {
  for (const patch of [
    { sender: "no-reply@resend.dev" },
    { sender: "fake@gmail.com" },
    { replyTo: "x@example.invalid\r\nBcc: y@example.invalid" },
    { apiKey: "" },
  ]) {
    expect(
      invitationMailEnabled({
        ...env,
        INVITATION_RESEND: JSON.stringify({ ...config, ...patch }),
      }),
    ).toBe(false);
  }
  response = async () => new Response(null, { status: 403 });
  await create();
  await ready();
  await drainInvitationMail(env, org);
  expect(await state()).toMatchObject({ status: "FAILED", envelope: null });
});
it("bounds throttled sends and keeps the same idempotency key and payload", async () => {
  response = async () => new Response(null, { status: 429 });
  await create();
  await ready();
  for (let i = 0; i < 4; i++) {
    await db.exec("UPDATE invitation_mail SET next_attempt_at=0");
    await drainInvitationMail(env, org);
  }
  expect(deliver).toHaveBeenCalledTimes(3);
  expect(
    new Set(deliver.mock.calls.map(([req]) => req.headers["Idempotency-Key"]))
      .size,
  ).toBe(1);
  expect(new Set(deliver.mock.calls.map(([req]) => req.body)).size).toBe(1);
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
it("rejects a changed recipient before contacting Resend", async () => {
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
