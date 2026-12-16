/** Infrastructure-authenticated recovery. No password or public recovery endpoint. */
import fs from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createRemoteJWKSet, jwtVerify } from "jose";
import path from "node:path";
import { companyDir, companyIdentityTarget } from "./company-config.mjs";
const [environment, inputFile] = process.argv.slice(2);
if (
  !["local", "staging", "production", "company"].includes(environment) ||
  !inputFile
)
  throw new Error(
    "Usage: node scripts/recover-identity.mjs <local|staging|production|company> <private input JSON>",
  );
let input;
try {
  input = JSON.parse(await fs.readFile(inputFile, "utf8"));
} catch {
  throw new Error("Supply a readable, valid private recovery JSON file.");
}
const company = environment === "company";
const target = company
  ? await companyIdentityTarget("recovery", input)
  : environment === "local"
    ? []
    : ["--env", environment];
if (
  !input.reason?.trim() ||
  !input.userId ||
  (!input.expectedOldSubject && input.linkUnbound !== true) ||
  !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(input.issuer) ||
  !input.audience
)
  throw new Error(
    "Supply verified recovery evidence and expected previous binding in private input.",
  );
const transfer = Object.hasOwn(input, "expectedOldIssuer");
if (
  transfer &&
  (!company ||
    input.linkUnbound ||
    input.expectedOldIssuer === input.issuer ||
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(
      input.expectedOldIssuer,
    ) ||
    input.confirmCompanyTransfer !== true)
)
  throw new Error(
    "Cross-account recovery requires an explicit verified company transfer.",
  );
const { payload } = await jwtVerify(
  input.assertion,
  createRemoteJWKSet(new URL(`${input.issuer}/cdn-cgi/access/certs`)),
  {
    issuer: input.issuer,
    audience: input.audience,
    algorithms: ["RS256"],
    requiredClaims: ["sub", "email", "exp", "iat"],
  },
);
if (
  payload.type !== "app" ||
  typeof payload.sub !== "string" ||
  !payload.sub.trim() ||
  typeof payload.email !== "string" ||
  typeof payload.iat !== "number" ||
  typeof payload.exp !== "number" ||
  payload.exp <= payload.iat ||
  String(payload.email).toLowerCase().trim() !==
    input.email?.toLowerCase().trim() ||
  Date.now() / 1000 - Number(payload.iat) > 900 ||
  Number(payload.iat) > Date.now() / 1000 + 30
)
  throw new Error(
    "A fresh exact-account verified Cloudflare Access identity is required.",
  );
const q = (v) => `'${String(v).replaceAll("'", "''")}'`;
// The migration trigger updates only an explicitly operator-verified binding, atomically with audit.
const statement = transfer
  ? `INSERT INTO company_identity_transfers(id,user_id,old_issuer,old_subject,new_issuer,new_subject,email,reason,created_at)
     VALUES(${q(crypto.randomUUID())},${q(input.userId)},${q(input.expectedOldIssuer)},${q(input.expectedOldSubject)},${q(input.issuer)},${q(payload.sub)},${q(input.email.toLowerCase().trim())},${q(input.reason)},${Date.now()});`
  : `INSERT INTO identity_recovery_requests(id,user_id,issuer,old_subject,new_subject,email,reason,created_at) VALUES(${q(crypto.randomUUID())},${q(input.userId)},${q(input.issuer)},${q(input.linkUnbound === true ? "" : input.expectedOldSubject)},${q(payload.sub)},${q(input.email.toLowerCase().trim())},${q(input.reason)},${Date.now()});`;
const dir = company ? companyDir : ".private";
await fs.mkdir(dir, { recursive: true, mode: 0o700 });
const file = path.join(dir, "recovery.sql");
await fs.writeFile(file, statement, { mode: 0o600, flag: "wx" });
const result = spawnSync(
  "npx",
  [
    "wrangler",
    "d1",
    "execute",
    "DB",
    environment === "local" ? "--local" : "--remote",
    ...target,
    "--file",
    file,
  ],
  { encoding: "utf8" },
);
await fs.unlink(file);
if (result.status !== 0) {
  console.error("Recovery failed. Review infrastructure logs privately.");
  process.exit(1);
}
console.log(
  "Identity binding recovered and audited. Capabilities and suspensions were preserved. Revoke old Access sessions before reopening access.",
);
