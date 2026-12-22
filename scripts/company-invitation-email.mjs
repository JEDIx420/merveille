// Run only from a company checkout. Read the restricted Resend key from a secret manager on stdin.
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { companyDir, verifyCompany } from "./company-config.mjs";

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

function mailbox(s) {
  return (
    s &&
    s.length <= 254 &&
    /^[a-z0-9_+.'%-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(s)
  );
}

async function testDelivery(sender, replyTo, apiKey, recipients) {
  for (const [index, recipient] of recipients.entries()) {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "studio-test/" + randomUUID(),
      },
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        from: "Merveille Designs <" + sender + ">",
        to: [recipient],
        reply_to: replyTo,
        subject: "Merveille Studio email delivery test",
        text: "This is a delivery test for Merveille Studio invitation emails. No account was created and no access was granted. No action is needed.",
      }),
    }).catch(() => null);
    if (!result?.ok || !(await result.json().catch(() => null))?.id) {
      console.error(
        "Test " +
          (index + 1) +
          " unconfirmed (" +
          (result?.status || "timeout") +
          "). Check Resend before retrying.",
      );
      process.exitCode = 1;
    } else console.log("Resend accepted test " + (index + 1) + ".");
  }
}

async function connect() {
  const c = await verifyCompany();
  const mode = process.argv[2];
  if (
    process.argv.length !== 3 ||
    !["--test-delivery", "--install"].includes(mode)
  )
    throw Error("Choose --test-delivery or --install.");
  const recipients =
    mode === "--test-delivery"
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
  const sender = process.env.MERVEILLE_MAIL_SENDER;
  const replyTo = process.env.MERVEILLE_MAIL_REPLY_TO || undefined;
  if (
    !mailbox(sender) ||
    /@(gmail\.com|resend\.dev)$/i.test(sender) ||
    (replyTo && !mailbox(replyTo))
  )
    throw Error(
      "Set MERVEILLE_MAIL_SENDER on the verified domain and check the optional MERVEILLE_MAIL_REPLY_TO.",
    );
  if (process.stdin.isTTY)
    throw Error(
      "Pipe the sending key privately from the company secret manager.",
    );
  const apiKey = readFileSync(0, "utf8").trim();
  if (!/^re_[A-Za-z0-9_-]{16,}$/.test(apiKey))
    throw Error("Expected a Resend sending key.");
  if (mode === "--test-delivery")
    return testDelivery(sender, replyTo, apiKey, recipients);
  for (const target of ["web", "jobs"]) {
    const secrets = JSON.parse(
      wrangler(target, ["secret", "list", "--format", "json"]),
    );
    if (
      !secrets.some((s) => s.name === "ACCESS_API_TOKEN") ||
      secrets.some((s) => s.name === "INVITATION_RESEND")
    )
      throw Error(
        "Check " +
          target +
          " secrets. Initial setup cannot replace existing sender keys.",
      );
  }
  const config = JSON.stringify({
    origin: c.origin,
    sender,
    replyTo,
    apiKey,
    encryptionKey: randomBytes(32).toString("hex"),
  });
  for (const target of ["jobs", "web"]) {
    const current = await verifyCompany();
    if (JSON.stringify(current) !== JSON.stringify(c))
      throw Error("The company target changed.");
    wrangler(target, ["secret", "put", "INVITATION_RESEND"], config);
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
