/** Operator-only, never a web endpoint. Input file must be private and ignored. */
import fs from "node:fs/promises";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { companyDir, companyIdentityTarget } from "./company-config.mjs";
const [environment, inputFile] = process.argv.slice(2);
if (
  !["local", "staging", "production", "company"].includes(environment) ||
  !inputFile
) {
  throw new Error(
    "Usage: node scripts/bootstrap-admin.mjs <local|staging|production|company> <private JSON file>",
  );
}
const company = environment === "company";
let input;
try {
  input = JSON.parse(await fs.readFile(inputFile, "utf8"));
} catch {
  throw new Error("Supply a readable, valid private bootstrap JSON file.");
}
const target = company
  ? await companyIdentityTarget("bootstrap", input)
  : environment === "local"
    ? []
    : ["--env", environment];
const email = input.email?.trim().toLowerCase();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? ""))
  throw new Error("Supply the exact invited email privately.");
const raw = crypto.randomBytes(32).toString("hex"),
  hash = crypto.createHash("sha256").update(raw).digest("hex"),
  now = Date.now(),
  inv = crypto.randomUUID(),
  operator = crypto.randomUUID();
const quote = (v) => `'${String(v).replaceAll("'", "''")}'`;
if (!input.origin || !/^https?:\/\//.test(input.origin))
  throw new Error("Supply the canonical review origin.");
const sql = `INSERT INTO bootstrap_setup(id,email,token_digest,invitation_id,operator_id,expires_at,admission_status,created_at) VALUES(1,${quote(email)},'${hash}','${inv}','${operator}',${now + 72 * 3600000},${input.accessAdmissionConfirmed === true ? "'READY'" : "'PENDING_SETUP'"},${now});`;

const dir = company ? companyDir : ".private";
await fs.mkdir(dir, { recursive: true, mode: 0o700 });
const file = path.join(dir, "bootstrap.sql");
await fs.writeFile(file, sql, { mode: 0o600, flag: "wx" });
// Execute supports SQL transaction files. Never put private email/token on command arguments or stdout.
const args = [
  "wrangler",
  "d1",
  "execute",
  "DB",
  environment === "local" ? "--local" : "--remote",
  ...target,
  "--file",
  file,
];
const result = spawnSync("npx", args, { encoding: "utf8" });
await fs.unlink(file);
if (result.status !== 0) {
  console.error(
    "Bootstrap failed. Inspect private infrastructure logs; no invitation link was produced.",
  );
  process.exit(1);
}
await fs.writeFile(
  path.join(dir, "bootstrap-link.txt"),
  `${input.origin}/invite/accept#token=${raw}\n`,
  { mode: 0o600 },
);
console.log(
  "Bootstrap created. Read the private link in " +
    (company ? ".private/company" : ".private") +
    "/bootstrap-link.txt. Admission must be confirmed before acceptance.",
);
