import { BRAND_CONFIG } from "../../shared/config";
import { Buffer } from "node:buffer";

type MailEnv = {
  DB: D1Database;
  APP_ORIGIN?: string;
  INVITATION_RESEND?: string;
};
type Config = {
  sender: string;
  origin: string;
  apiKey: string;
  replyTo?: string;
  encryptionKey: string;
};
type Receipt = { invitationId: string; expiresAt: number };
type Status = "QUEUED" | "SENDING" | "SENT" | "FAILED" | "UNKNOWN";

function mailbox(address: string) {
  return (
    address.length <= 254 &&
    /^[a-z0-9_+.'%-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(address)
  );
}
function settings(
  env: Pick<MailEnv, "APP_ORIGIN" | "INVITATION_RESEND">,
): Config | undefined {
  if (!env.INVITATION_RESEND) return;
  try {
    const c: Config = JSON.parse(env.INVITATION_RESEND);
    if (
      c.origin &&
      c.origin === env.APP_ORIGIN &&
      new URL(c.origin).origin === c.origin &&
      c.origin.startsWith("https://") &&
      mailbox(c.sender) &&
      !/@(gmail\.com|resend\.dev)$/i.test(c.sender) &&
      (!c.replyTo || mailbox(c.replyTo)) &&
      /^re_[A-Za-z0-9_-]{16,}$/.test(c.apiKey) &&
      /^[a-f0-9]{64}$/.test(c.encryptionKey)
    )
      return c;
  } catch {
    /* Manual delivery stays available if configuration is invalid. */
  }
}
export function invitationMailEnabled(env: MailEnv) {
  return !!settings(env);
}

function context(
  c: Config,
  id: string,
  org: string,
  email: string,
  expiry: number,
) {
  return new TextEncoder().encode(
    JSON.stringify([c.origin, c.sender, org, id, email, expiry]),
  );
}
function key(c: Config) {
  return crypto.subtle.importKey(
    "raw",
    Buffer.from(c.encryptionKey, "hex"),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}

// The bearer link exists only in the sender's memory and the invitation receipt.
// Keep an encrypted, version-bound envelope only while the mail is pending.
export async function mailStatement(
  db: D1Database,
  env: MailEnv | undefined,
  org: string,
  id: string,
  email: string,
  expiresAt: number,
  token: string,
) {
  const config = env && settings(env);
  if (!config) return [];
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: context(config, id, org, email, expiresAt),
    },
    await key(config),
    new TextEncoder().encode(token),
  );
  const envelope = Buffer.concat([iv, new Uint8Array(bytes)]).toString(
    "base64",
  );
  return [
    db
      .prepare(
        "INSERT INTO invitation_mail(invitation_id,expires_at,envelope,status,next_attempt_at) VALUES(?,?,?,'QUEUED',?)",
      )
      .bind(id, expiresAt, envelope, Date.now()),
  ];
}

function message(c: Config, email: string, token: string, expiry: number) {
  const link = c.origin + "/invite/accept#token=" + token;
  const expires = new Date(expiry).toUTCString();
  const instructions =
    "Sign in with " + email + " and choose Accept invitation.";
  const privacy =
    "This link works once and expires on " + expires + ". Keep it private.";
  const help =
    "If the link is missing after sign-in, reopen this email in the same browser and use the link again.";
  const ignore =
    "If you did not expect this invitation, you can ignore this email.";
  const subject = "Your " + BRAND_CONFIG.companyName + " invitation";
  // The address is validated, the origin is canonical HTTPS, and tokens are hexadecimal.
  return {
    from: BRAND_CONFIG.companyName + " <" + c.sender + ">",
    to: [email],
    reply_to: c.replyTo || undefined,
    subject,
    text: [
      "You’re invited to " + BRAND_CONFIG.companyName + ".",
      instructions,
      link,
      privacy,
      help,
      ignore,
    ].join("\n\n"),
    html: `<div style="max-width:520px;margin:auto;background:${BRAND_CONFIG.canvas};color:#fafafa;padding:32px;font:16px/1.55 Arial,sans-serif;border-radius:18px">
      <strong style="color:${BRAND_CONFIG.primary}">${BRAND_CONFIG.companyName}</strong>
      <h1 style="font-size:26px;line-height:1.25">Join your workspace</h1>
      <p>${instructions}</p>
      <p style="margin:30px 0"><a style="display:inline-block;padding:12px 22px;background:${BRAND_CONFIG.primary};color:${BRAND_CONFIG.canvas};border-radius:28px;text-decoration:none;font-weight:bold" href="${link}">Open invitation</a></p>
      <p>${privacy}</p><p style="font-size:14px;color:#ddd">${help}</p>
      <p style="font-size:13px;color:#bbb">${ignore}</p></div>`,
  };
}

async function dispatch(
  env: MailEnv,
  config: Config,
  org: string,
  receipt: Receipt,
): Promise<Status | undefined> {
  const { invitationId, expiresAt } = receipt;
  const db = env.DB;
  const version = [invitationId, expiresAt, org];
  const current = `invitation_id=? AND expires_at=? AND EXISTS (
    SELECT 1 FROM invitations i WHERE i.id=invitation_mail.invitation_id
      AND i.org_id=? AND i.expires_at=invitation_mail.expires_at
      AND i.expires_at>? AND i.status='PENDING' AND i.admission_status='READY')`;
  const now = Date.now();
  const row = await db
    .prepare(
      `UPDATE invitation_mail SET status='SENDING',attempts=attempts+1,next_attempt_at=?
    WHERE ${current} AND status='QUEUED' AND next_attempt_at<=?
    RETURNING envelope,attempts`,
    )
    .bind(now + 120000, ...version, now, now)
    .first<{ envelope: string; attempts: number }>();
  if (!row) {
    return (
      await db
        .prepare(`SELECT status FROM invitation_mail WHERE ${current}`)
        .bind(...version, Date.now())
        .first<{ status: Status }>()
    )?.status;
  }

  const retry = row.attempts < 3 ? "QUEUED" : "FAILED";
  let result: Status = "FAILED";
  try {
    const target = await db
      .prepare(
        "SELECT email FROM invitations WHERE id=? AND expires_at=? AND org_id=?",
      )
      .bind(...version)
      .first<{ email: string }>();
    if (!target || !mailbox(target.email)) throw new Error("Invalid recipient");
    const bytes = Buffer.from(row.envelope, "base64");
    const data = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytes.subarray(0, 12),
        additionalData: context(
          config,
          invitationId,
          org,
          target.email,
          expiresAt,
        ),
      },
      await key(config),
      bytes.subarray(12),
    );
    const token = new TextDecoder().decode(data);
    if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Invalid link");
    const payload = message(config, target.email, token, expiresAt);
    result = retry;
    // Recheck the version after decryption in case the invitation changed.
    const active = await db
      .prepare(
        `SELECT 1 FROM invitation_mail WHERE ${current}
      AND envelope=? AND status='SENDING'`,
      )
      .bind(...version, Date.now(), row.envelope)
      .first();
    if (!active) return;
    // Once the request leaves the Worker, ambiguous failures must not generate duplicate mail.
    result = "UNKNOWN";
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: "Bearer " + config.apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "invitation/" + invitationId + "/" + expiresAt,
      },
      body: JSON.stringify(payload),
    });
    if (sent.ok) {
      if ((await sent.json<{ id?: string }>()).id) result = "SENT";
    } else if (sent.status === 429) result = retry;
    else if (sent.status >= 400 && sent.status < 500) result = "FAILED";
  } catch {
    /* Never log the provider response, API keys, address or link. */
  }
  const recorded = await db
    .prepare(
      `UPDATE invitation_mail SET status=?,next_attempt_at=?,
    envelope=CASE WHEN ?='QUEUED' THEN envelope ELSE NULL END
    WHERE invitation_id=? AND expires_at=? AND status='SENDING' AND envelope=?`,
    )
    .bind(
      result,
      Date.now() + 60000 * row.attempts,
      result,
      invitationId,
      expiresAt,
      row.envelope,
    )
    .run();
  return recorded.meta.changes ? result : undefined;
}

export async function mailReceipt(
  env: MailEnv,
  org: string,
  receipt: Receipt,
  admission: string,
) {
  const config = settings(env);
  if (!config) return {};
  if (admission !== "READY") return {};
  try {
    const status = await dispatch(env, config, org, receipt);
    return status ? { deliveryStatus: status } : {};
  } catch {
    // Saving the invitation succeeded. Do not invite a second time on an ambiguous response.
    return { deliveryStatus: "UNKNOWN" };
  }
}

// Use the existing scheduled Worker. Keep the work per tick bounded.
export async function drainInvitationMail(env: MailEnv, org: string) {
  const config = settings(env);
  if (!config) return;
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM invitation_mail WHERE expires_at<=?").bind(now),
    env.DB.prepare(
      "UPDATE invitation_mail SET status='UNKNOWN',envelope=NULL WHERE status='SENDING' AND next_attempt_at<=?",
    ).bind(now),
  ]);
  const due = await env.DB.prepare(
    `SELECT i.id AS invitationId,i.expires_at AS expiresAt
    FROM invitation_mail m JOIN invitations i ON m.invitation_id=i.id AND i.expires_at=m.expires_at
    WHERE m.status='QUEUED' AND m.next_attempt_at<=? AND i.org_id=? AND i.admission_status='READY'
      AND i.status='PENDING' AND i.expires_at>? ORDER BY m.next_attempt_at LIMIT 2`,
  )
    .bind(now, org, now)
    .all<Receipt>();
  for (const receipt of due.results) await dispatch(env, config, org, receipt);
}
