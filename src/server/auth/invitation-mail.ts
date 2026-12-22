import { Buffer } from "node:buffer";

type MailEnv = {
  DB: D1Database;
  APP_ORIGIN?: string;
  INVITATION_GMAIL?: string;
};
type Config = {
  sender: string;
  origin: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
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
  env: Pick<MailEnv, "APP_ORIGIN" | "INVITATION_GMAIL">,
): Config | undefined {
  if (!env.INVITATION_GMAIL) return;
  try {
    const c: Config = JSON.parse(env.INVITATION_GMAIL);
    if (
      c.origin &&
      c.origin === env.APP_ORIGIN &&
      new URL(c.origin).origin === c.origin &&
      c.origin.startsWith("https://") &&
      mailbox(c.sender) &&
      /@gmail\.com$/i.test(c.sender) &&
      c.clientId &&
      c.clientSecret &&
      c.refreshToken &&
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

async function authenticate(c: Config) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    redirect: "error",
    method: "POST",
    signal: AbortSignal.timeout(5000),
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: c.clientId,
      client_secret: c.clientSecret,
      refresh_token: c.refreshToken,
    }),
  });
  if (!res.ok) throw new Error("Sender unavailable");
  const { access_token } = await res.json<{ access_token?: string }>();
  if (!access_token) throw new Error("Sender unavailable");
  const authorization = "Bearer " + access_token;
  const account = await fetch(
    "https://openidconnect.googleapis.com/v1/userinfo",
    {
      redirect: "error",
      headers: { authorization },
      signal: AbortSignal.timeout(5000),
    },
  );
  if (!account.ok) throw new Error("Sender unavailable");
  const identity = await account.json<{
    email?: string;
    email_verified?: boolean;
  }>();
  // Dots are equivalent only for the gmail.com sending mailbox. Recipient matching stays exact.
  const senderId = (s: string) => s.toLowerCase().replace(/\.(?=[^@]*@)/g, "");
  if (
    identity.email_verified !== true ||
    !identity.email ||
    senderId(identity.email) !== senderId(c.sender)
  )
    throw new Error("Sender mismatch");
  return authorization;
}

function message(c: Config, email: string, token: string, expiry: number) {
  const body = [
    "You are invited to Merveille Designs.",
    "",
    "Open this single-use invitation in your browser.",
    c.origin + "/invite/accept#token=" + token,
    "",
    "Sign in with " + email + " and select Accept invitation.",
    "If the browser asks for the original invitation, copy the entire link above, including the part after #.",
    "This link expires on " + new Date(expiry).toUTCString() + ".",
    "Keep this invitation private. If you did not expect it, you can ignore this email.",
  ].join("\r\n");
  return Buffer.from(
    [
      "From: Merveille Designs <" + c.sender + ">",
      "To: " + email,
      "Subject: Your Merveille Designs invitation",
      "Date: " + new Date().toUTCString(),
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: base64",
      "",
      Buffer.from(body)
        .toString("base64")
        .match(/.{1,76}/g)!
        .join("\r\n"),
    ].join("\r\n"),
  ).toString("base64url");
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
    const raw = message(config, target.email, token, expiresAt);
    result = retry;
    const authorization = await authenticate(config);
    // Recheck after provider calls. A superseded, expired or revoked invitation cannot be dispatched.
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
    const sent = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: { authorization, "Content-Type": "application/json" },
        body: JSON.stringify({ raw }),
      },
    );
    if (sent.ok) {
      if ((await sent.json<{ id?: string }>()).id) result = "SENT";
    } else if (sent.status === 429) result = retry;
    else if (sent.status >= 400 && sent.status < 500) result = "FAILED";
  } catch {
    /* Never log the provider response, OAuth material, address or link. */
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
