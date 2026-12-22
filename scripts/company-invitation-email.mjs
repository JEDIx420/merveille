// One-time setup for a company's own send-only Gmail connection.
// The consent response is handled on loopback. Sending test mail is opt-in.
import { randomBytes, createHash } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFile, lstat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { companyDir, verifyCompany } from "./company-config.mjs";

const scope = "https://www.googleapis.com/auth/gmail.send";
const nonce = () => randomBytes(32).toString("base64url");
const senderId = (value) => value.toLowerCase().replace(/\.(?=[^@]*@)/g, "");
function wrangler(target, args, input) {
  const profile = process.env.MERVEILLE_DEPLOY_PROFILE;
  const result = spawnSync(
    process.execPath,
    [
      "node_modules/wrangler/bin/wrangler.js",
      ...args,
      "--config",
      path.join(companyDir, target + ".wrangler.jsonc"),
      ...(profile ? ["--profile", profile] : []),
    ],
    { encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"] },
  );
  if (result.status !== 0)
    throw Error(
      "Cloudflare could not complete the " +
        target +
        " operation. Check company authorization.",
    );
  return result.stdout;
}

async function authorize(client, sender, persist) {
  const verifier = nonce();
  const state = nonce();
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const redirect = origin + "/";
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: redirect,
    state,
    prompt: "consent",
    login_hint: sender,
    access_type: persist ? "offline" : "online",
    response_type: "code",
    scope: "openid email " + scope,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  }).toString();
  let timer;
  try {
    const code = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error("Consent expired.")), 300_000);
      server.on("request", (req, res) => {
        if (!URL.canParse(req.url, origin)) {
          res.writeHead(400).end();
          return;
        }
        const incoming = new URL(req.url, origin);
        res.setHeader("cache-control", "no-store");
        res.setHeader("referrer-policy", "no-referrer");
        res.setHeader("content-type", "text/plain; charset=utf-8");
        if (
          req.method !== "GET" ||
          req.headers.host !== new URL(origin).host ||
          incoming.origin !== origin
        ) {
          res.writeHead(400).end();
          return;
        }
        if (incoming.pathname === "/connect") {
          res.writeHead(302, { location: url.href }).end();
          return;
        }
        if (
          incoming.pathname !== "/" ||
          incoming.searchParams.get("state") !== state
        ) {
          res.writeHead(404).end();
          return;
        }
        const value = incoming.searchParams.get("code");
        res.end(
          value
            ? "Google responded. You can close this tab. Check the setup status before inviting anyone."
            : "No permission granted.",
        );
        if (value) resolve(value);
        else reject(Error("Consent declined."));
      });
      console.log(
        "Open in the company browser to authorize the sender:",
        origin + "/connect",
      );
    });
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
      body: new URLSearchParams({
        client_id: client.client_id,
        client_secret: client.client_secret,
        redirect_uri: redirect,
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
      }),
    });
    if (!response.ok) throw Error("Google did not authorize this client.");
    const auth = await response.json();
    const granted = new Set((auth.scope || "").split(" "));
    if (
      (persist && !auth.refresh_token) ||
      !auth.access_token ||
      !granted.has(scope) ||
      [...granted].some(
        (s) =>
          ![
            "openid",
            "email",
            "https://www.googleapis.com/auth/userinfo.email",
            scope,
          ].includes(s),
      )
    )
      throw Error("Check send-only Gmail consent and offline access.");
    const user = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { authorization: "Bearer " + auth.access_token },
        redirect: "error",
        signal: AbortSignal.timeout(12_000),
      },
    );
    if (!user.ok) throw Error("Google could not verify the sender.");
    const identity = await user.json();
    if (
      identity.email_verified !== true ||
      !identity.email ||
      senderId(identity.email) !== senderId(sender)
    )
      throw Error("The verified sender does not match the requested mailbox.");
    return auth;
  } finally {
    clearTimeout(timer);
    server.close();
  }
}

// A separate message per address. Never send the login URL or any authority in a probe.
async function testDelivery(sender, recipients, accessToken) {
  for (const [index, recipient] of recipients.entries()) {
    const raw = Buffer.from(
      [
        "From: Merveille Designs <" + sender + ">",
        "To: " + recipient,
        "Subject: Merveille Studio email delivery test",
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=utf-8",
        "",
        "This is a delivery test for Merveille Studio invitation emails.",
        "No account was created and no access was granted. No action is needed.",
      ].join("\r\n"),
    ).toString("base64url");
    const result = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          authorization: "Bearer " + accessToken,
          "Content-Type": "application/json",
        },
        redirect: "error",
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ raw }),
      },
    ).catch(() => null);
    const accepted = result?.ok && (await result.json().catch(() => null))?.id;
    if (!accepted) {
      console.error(
        "Gmail did not confirm test " +
          (index + 1) +
          ". Check before retrying.",
      );
      process.exitCode = 1;
    } else console.log("Gmail accepted test " + (index + 1) + ".");
  }
}

async function connect() {
  const c = await verifyCompany();
  const mode = process.argv[2];
  if (process.argv.length > 3 || (mode && mode !== "--test-delivery"))
    throw Error("Expected no options or --test-delivery.");
  const recipients = mode
    ? (process.env.MERVEILLE_TEST_RECIPIENTS || "")
        .split(",")
        .map((s) => s.trim())
    : [];
  if (
    recipients.length > 2 ||
    new Set(recipients.map((s) => s.toLowerCase())).size !==
      recipients.length ||
    recipients.some(
      (s) =>
        s.length > 254 ||
        !/^[a-z0-9_+.'%-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(s),
    )
  )
    throw Error(
      "Set MERVEILLE_TEST_RECIPIENTS to one or two approved test mailboxes.",
    );
  const sender = process.env.MERVEILLE_GMAIL_SENDER || "";
  if (!/^[a-z0-9.]+@gmail\.com$/i.test(sender))
    throw Error("Set MERVEILLE_GMAIL_SENDER to the company mailbox.");
  const clientFile = path.join(companyDir, "invitation-desktop.json");
  const stat = await lstat(clientFile).catch(() => null);
  if (!stat?.isFile() || stat.mode & 0o077)
    throw Error("Supply a private (0600) invitation-desktop.json file.");
  const client = JSON.parse(await readFile(clientFile, "utf8")).installed;
  if (
    !client?.client_id?.endsWith(".apps.googleusercontent.com") ||
    !client.client_secret
  )
    throw Error("Use a dedicated Google Desktop app OAuth client.");
  if (mode === "--test-delivery") {
    const auth = await authorize(client, sender, false);
    await testDelivery(sender, recipients, auth.access_token);
    return;
  }
  for (const target of ["web", "jobs"]) {
    const secrets = JSON.parse(
      wrangler(target, ["secret", "list", "--format", "json"]),
    );
    if (
      !secrets.some((s) => s.name === "ACCESS_API_TOKEN") ||
      secrets.some((s) => s.name === "INVITATION_GMAIL")
    )
      throw Error(
        "Check " +
          target +
          " secrets. Initial setup cannot replace existing sender keys.",
      );
  }
  const auth = await authorize(client, sender, true);
  if (
    auth.refresh_token_expires_in &&
    Number(auth.refresh_token_expires_in) <= 604800
  )
    throw Error(
      "The grant is short-lived. Check Google publishing status before connecting.",
    );
  const config = JSON.stringify({
    origin: c.origin,
    sender,
    clientId: client.client_id,
    clientSecret: client.client_secret,
    refreshToken: auth.refresh_token,
    encryptionKey: randomBytes(32).toString("hex"),
  });
  // No web producer until both consumers can decrypt the same pending envelopes.
  for (const target of ["jobs", "web"]) {
    await verifyCompany();
    wrangler(target, ["secret", "put", "INVITATION_GMAIL"], config);
    console.log(target + " invitation secret installed.");
  }
}
connect().catch((error) => {
  console.error(
    error instanceof SyntaxError || error instanceof TypeError
      ? "Check the company configuration and provider connection."
      : error.message,
  );
  process.exitCode = 1;
});
