/** Offline only. Build independent, explicit Wrangler targets from non-secret company IDs. */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
export const companyDir = path.join(root, ".private", "company");
export const companyWeb = path.join(companyDir, "web.wrangler.jsonc");
const inputName = "install.json";
const template = {
  accountId: "",
  prefix: "merveille",
  origin: "",
  databaseId: "",
  issuer: "",
  audience: "",
  appId: "",
  policyId: "",
  otpIdpId: "",
  googleIdpId: "",
};
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const serialize = (data) => JSON.stringify(data, null, 2) + "\n";

function names(prefix) {
  return {
    web: prefix + "-web",
    jobs: prefix + "-jobs",
    database: prefix + "-data",
    files: prefix + "-files",
    backups: prefix + "-backups",
    queue: prefix + "-notifications",
    deadLetter: prefix + "-notifications-dead",
  };
}

function invalid(message) {
  throw new Error("Company install: " + message);
}

function hostname(origin) {
  let url;
  try {
    url = new URL(origin);
  } catch {
    invalid("origin must be an exact HTTPS origin.");
  }
  const host = url.hostname;
  const levels = host.split(".");
  if (
    url.protocol !== "https:" ||
    origin !== "https://" + host ||
    host.length > 253 ||
    levels.length < 2 ||
    !levels.every((part) => label.test(part)) ||
    !/^[a-z]{2,63}$/.test(levels.at(-1)) ||
    /(^|\.)(?:localhost|local|invalid|example|test|example\.(?:org|net|com)|cloudflareaccess\.com)$/.test(
      host,
    )
  )
    invalid(
      "use a real lowercase HTTPS origin without credentials, wildcard, port, path or trailing slash.",
    );
  return host;
}

// Source resources are used strictly as a denylist. Never spread an environment's config.
export function validateCompany(value, source) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !Object.hasOwn(template, key))
  )
    invalid(
      "unexpected settings. Use only the fields in install.json. Secrets belong in platform storage.",
    );
  const c = { ...template, ...value };
  for (const [key, field] of Object.entries(c)) {
    if (typeof field !== "string" || field.trim() !== field || (key !== "googleIdpId" && !field))
      invalid("missing or invalid " + key + ".");
  }
  if (
    !/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(c.prefix) ||
    /(^|-)(staging|local|preview)(-|$)/.test(c.prefix)
  )
    invalid(
      "prefix must be 3–32 lowercase letters, digits or internal hyphens, starting with a letter. Use a company prefix.",
    );
  if (!/^[a-f0-9]{32}$/.test(c.accountId)) invalid("accountId needs 32 lowercase hex characters.");
  if (!/^[a-f0-9]{64}$/.test(c.audience)) invalid("audience must be the Access application AUD tag.");
  if (!/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/.test(c.issuer))
    invalid("issuer must be the exact https://TEAM.cloudflareaccess.com URL.");
  const ids = [c.databaseId, c.appId, c.policyId, c.otpIdpId, c.googleIdpId].filter(Boolean);
  if (
    !ids.every((id) => uuid.test(id)) ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !/[1-9a-f]/.test(id)) ||
    /^0+$/.test(c.accountId) ||
    /^0+$/.test(c.audience)
  )
    invalid("use distinct, non-placeholder D1 and Access UUIDs, account ID and AUD.");
  const host = hostname(c.origin);
  if (host === "workers.dev" || host.endsWith(".workers.dev")) {
    const parts = host.split(".");
    if (parts.length !== 4 || parts[0] !== names(c.prefix).web)
      invalid("workers.dev must use https://" + names(c.prefix).web + ".ACCOUNT-SUBDOMAIN.workers.dev.");
  }
  const stage = source.env?.staging;
  const reserved = new Set([
    source.account_id,
    stage?.account_id,
    ...Object.values(stage?.vars || {}),
    ...[source, stage].flatMap((config) => config?.d1_databases?.map((d) => d.database_id) || []),
  ]);
  const stageHost = stage?.vars?.APP_ORIGIN ? new URL(stage.vars.APP_ORIGIN).hostname : "";
  if (
    [...ids, c.accountId, c.issuer, c.audience, c.origin].some((id) => reserved.has(id)) ||
    (stageHost.endsWith(".workers.dev") && host.endsWith(stageHost.slice(stageHost.indexOf("."))))
  )
    invalid(
      "replace the original account, D1, Access identifiers and hostname with company-owned resources.",
    );
  return c;
}

export function companyConfigs(c) {
  const n = names(c.prefix);
  const host = hostname(c.origin);
  const workersDev = host.endsWith(".workers.dev");
  const common = {
    $schema: "../../node_modules/wrangler/config-schema.json",
    account_id: c.accountId,
    compatibility_date: "2026-11-24",
    compatibility_flags: ["nodejs_compat"],
    workers_dev: false,
    preview_urls: false,
    secrets: { required: ["ACCESS_API_TOKEN"] },
    d1_databases: [
      {
        binding: "DB",
        database_name: n.database,
        database_id: c.databaseId,
        migrations_dir: "../../migrations",
      },
    ],
  };
  const admission = {
    APP_ORIGIN: c.origin,
    ACCESS_ISSUER: c.issuer,
    ACCESS_AUDIENCE: c.audience,
    ACCESS_ACCOUNT_ID: c.accountId,
    ACCESS_APP_ID: c.appId,
    ACCESS_POLICY_ID: c.policyId,
    ACCESS_IDP_ID: c.otpIdpId,
    ...(c.googleIdpId ? { ACCESS_GOOGLE_IDP_ID: c.googleIdpId } : {}),
    WHATSAPP_MODE: "disabled",
    AUTOMATIONS_ENABLED: "false",
  };
  return {
    "web.wrangler.jsonc": {
      ...common,
      name: n.web,
      main: "../../.open-next/worker.js",
      assets: { directory: "../../.open-next/assets", binding: "ASSETS" },
      workers_dev: workersDev,
      ...(workersDev ? {} : { routes: [{ pattern: host, custom_domain: true }] }),
      vars: {
        ...admission,
        APP_ENV: "production",
        BUSINESS_TIMEZONE: "Asia/Kolkata",
        GEMINI_FREE_VERIFIED: "false",
      },
      r2_buckets: [
        { binding: "PROJECT_FILES", bucket_name: n.files },
        { binding: "BACKUP_FILES", bucket_name: n.backups },
      ],
    },
    "jobs.wrangler.jsonc": {
      ...common,
      name: n.jobs,
      // Match the Studio web build so the company scanner skips invoice reminders.
      define: { "process.env.NEXT_PUBLIC_STUDIO_DELIVERY": '"direct"' },
      main: "../../workers/jobs/index.ts",
      vars: admission,
      queues: {
        producers: [{ binding: "JOB_QUEUE", queue: n.queue }],
        consumers: [
          { queue: n.queue, max_batch_size: 10, max_retries: 5, dead_letter_queue: n.deadLetter },
        ],
      },
      triggers: { crons: ["*/15 * * * *"] },
    },
  };
}

async function readInput(dir) {
  let raw;
  try {
    raw = await fs.readFile(path.join(dir, inputName), "utf8");
  } catch {
    invalid("cannot read .private/company/install.json. Run init and complete the settings.");
  }
  try {
    return JSON.parse(raw);
  } catch {
    invalid("install.json must contain valid JSON.");
  }
}

export async function loadCompany(dir = companyDir) {
  const source = JSON.parse(await fs.readFile(path.join(root, "wrangler.jsonc"), "utf8"));
  const config = validateCompany(await readInput(dir), source);
  for (const key of ["CLOUDFLARE_ACCOUNT_ID", "CF_ACCOUNT_ID"]) {
    if (process.env[key] && process.env[key] !== config.accountId)
      invalid(key + " points at a different account.");
  }
  return config;
}

export async function verifyCompany(dir = companyDir) {
  const config = await loadCompany(dir);
  for (const [file, expected] of Object.entries(companyConfigs(config))) {
    const target = path.join(dir, file);
    const actual = await fs.readFile(target, "utf8").catch(() => null);
    if (actual !== serialize(expected) || !(await fs.lstat(target)).isFile())
      invalid(file + " is missing or changed. Review install.json, then run generate again.");
  }
  return config;
}

// These checks must run before asking an identity provider for keys or running Wrangler.
export async function companyIdentityTarget(operation, input, dir = companyDir) {
  const c = await verifyCompany(dir);
  if (operation === "bootstrap") {
    if (input.origin !== c.origin || input.accessAdmissionConfirmed !== true)
      invalid("the company origin must match and the exact sign-in address must be admitted first.");
  } else if (operation !== "recovery" || input.issuer !== c.issuer || input.audience !== c.audience) {
    invalid("the assertion must be for the company Access issuer and audience.");
  }
  return ["--config", path.join(dir, "web.wrangler.jsonc")];
}

export async function runCompanyConfig(command, dir = companyDir) {
  if (command === "init") {
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    await fs
      .writeFile(path.join(dir, inputName), serialize(template), { mode: 0o600, flag: "wx" })
      .catch((e) => {
        if (e.code === "EEXIST") invalid("install.json already exists. Edit it directly.");
        throw e;
      });
    return template;
  }
  if (command === "verify") return verifyCompany(dir);
  if (command !== "check" && command !== "generate")
    invalid("usage: node scripts/company-config.mjs init|check|generate|verify");
  const config = await loadCompany(dir);
  if (command === "generate") {
    for (const [name, value] of Object.entries(companyConfigs(config))) {
      const target = path.join(dir, name);
      const staging = target + "." + process.pid + ".tmp";
      await fs.writeFile(staging, serialize(value), { mode: 0o600, flag: "wx" });
      await fs.rename(staging, target);
    }
    return verifyCompany(dir);
  }
  return config;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const command = process.argv.length === 3 ? process.argv[2] : "";
    const config = await runCompanyConfig(command);
    const n = names(config.prefix);
    console.log(
      {
        init: "Created .private/company/install.json. Enter company settings. Do not add secrets.",
        check: "Company settings passed offline checks.",
        generate: "Generated and checked .private/company/web.wrangler.jsonc and jobs.wrangler.jsonc.",
        verify: "Both generated configurations match the company settings.",
      }[command],
    );
    console.log(
      "Workers:",
      n.web,
      n.jobs,
      "\nD1:",
      n.database,
      "\nPrivate R2:",
      n.files,
      n.backups,
      "\nQueues:",
      n.queue,
      n.deadLetter,
    );
    console.log("Offline only. No resources, permissions, account limits or deployment verified.");
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
