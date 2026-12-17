import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  validateCompany,
  companyConfigs,
  runCompanyConfig,
  verifyCompany,
  companyIdentityTarget,
} from "../../scripts/company-config.mjs";

const install = {
  accountId: "a".repeat(32),
  prefix: "example-company",
  origin: "https://example-company-web.fictional.workers.dev",
  databaseId: "aa123456-aaaa-4aaa-baaa-123456789abc",
  issuer: "https://fictional-team.cloudflareaccess.com",
  audience: "b".repeat(64),
  appId: "bb123456-aaaa-4aaa-baaa-123456789abc",
  policyId: "cc123456-aaaa-4aaa-baaa-123456789abc",
  otpIdpId: "dd123456-aaaa-4aaa-baaa-123456789abc",
  googleIdpId: "",
};
const googleIdpId = "ee123456-aaaa-4aaa-baaa-123456789abc";
const source = JSON.parse(await fs.readFile(new URL("../../wrangler.jsonc", import.meta.url), "utf8"));

describe("standalone company configs", () => {
  it("keeps both Workers on one explicit D1 and policy with private bucket bindings, isolated queues and disabled providers", () => {
    const c = validateCompany(install, source);
    const config = companyConfigs(c);
    const web = config["web.wrangler.jsonc"],
      jobs = config["jobs.wrangler.jsonc"];
    for (const worker of [web, jobs]) {
      expect(worker.account_id).toBe(install.accountId);
      expect(worker).not.toHaveProperty("env");
      expect(worker.preview_urls).toBe(false);
      expect(worker.secrets.required).toEqual(["ACCESS_API_TOKEN"]);
      expect(worker.vars).toMatchObject({
        APP_ORIGIN: install.origin,
        ACCESS_AUDIENCE: install.audience,
        ACCESS_IDP_ID: install.otpIdpId,
        ACCESS_POLICY_ID: install.policyId,
        ACCESS_APP_ID: install.appId,
        ACCESS_ACCOUNT_ID: install.accountId,
        AUTOMATIONS_ENABLED: "false",
        WHATSAPP_MODE: "disabled",
      });
      expect(worker.vars).not.toHaveProperty("ACCESS_API_TOKEN");
      expect(worker.vars).not.toHaveProperty("ACCESS_GOOGLE_IDP_ID");
      expect(worker.d1_databases).toEqual([
        {
          binding: "DB",
          database_id: install.databaseId,
          database_name: "example-company-data",
          migrations_dir: "../../migrations",
        },
      ]);
    }
    expect(web.vars).toMatchObject({
      APP_ENV: "production",
      APP_ORIGIN: install.origin,
      ACCESS_ISSUER: install.issuer,
      ACCESS_AUDIENCE: install.audience,
      GEMINI_FREE_VERIFIED: "false",
    });
    expect(web.workers_dev).toBe(true);
    expect(web).not.toHaveProperty("routes");
    expect(web.r2_buckets).toEqual([
      { binding: "PROJECT_FILES", bucket_name: "example-company-files" },
      { binding: "BACKUP_FILES", bucket_name: "example-company-backups" },
    ]);
    expect(jobs.define["process.env.NEXT_PUBLIC_STUDIO_DELIVERY"]).toBe('"direct"');
    expect(jobs.workers_dev).toBe(false);
    expect(jobs).not.toHaveProperty("routes");
    expect(jobs.triggers.crons).toEqual(["*/15 * * * *"]);
    expect(jobs.queues.producers[0].queue).toBe(jobs.queues.consumers[0].queue);
    expect(jobs.queues.consumers[0].dead_letter_queue).toBe("example-company-notifications-dead");
  });

  it("uses only a single custom domain and conveys both Access methods when Google is configured", () => {
    const c = validateCompany(
      { ...install, origin: "https://portal.fictional-designs.studio", googleIdpId },
      source,
    );
    const config = companyConfigs(c);
    const web = config["web.wrangler.jsonc"];
    expect(web.workers_dev).toBe(false);
    expect(web.routes).toEqual([{ pattern: "portal.fictional-designs.studio", custom_domain: true }]);
    for (const worker of Object.values(config)) {
      expect(worker.vars.ACCESS_GOOGLE_IDP_ID).toBe(googleIdpId);
      expect(worker.vars.ACCESS_IDP_ID).toBe(install.otpIdpId);
    }
  });

  it("rejects original resources, placeholder IDs, malformed URLs and unexpected secrets or feature switches", () => {
    const stage = source.env.staging;
    for (const patch of [
      { accountId: source.account_id },
      { issuer: stage.vars.ACCESS_ISSUER },
      { appId: stage.vars.ACCESS_APP_ID },
      { policyId: stage.vars.ACCESS_POLICY_ID },
      { otpIdpId: stage.vars.ACCESS_IDP_ID },
      { googleIdpId: stage.vars.ACCESS_IDP_ID },
      { audience: stage.vars.ACCESS_AUDIENCE },
      { databaseId: source.d1_databases[0].database_id },
      { databaseId: stage.d1_databases[0].database_id },
      { origin: stage.vars.APP_ORIGIN.replace(stage.name, "example-company-web") },
      { googleIdpId: install.otpIdpId },
      { prefix: "../wrong" },
      { origin: install.origin + "/" },
      { origin: "https://u:p@portal.company.studio" },
      { origin: "http://portal.company.studio" },
      { origin: "https://*.company.studio" },
      { origin: "https://worker.wrong.workers.dev" },
      { origin: "https://company.invalid" },
      { origin: "https://localhost:4000" },
      { origin: "https://127.0.0.1" },
      { issuer: "https://team.cloudflareaccess.com.evil" },
      { audience: "" },
      { databaseId: "TBD" },
      { ACCESS_API_TOKEN: "private-value" },
      { WHATSAPP_MODE: "live" },
      { AUTOMATIONS_ENABLED: "true" },
    ])
      expect(() => validateCompany({ ...install, ...patch }, source)).toThrow(/Company install/);
  });
});

describe("offline operator workflow", () => {
  let dir: string;
  beforeEach(async () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", undefined);
    vi.stubEnv("CF_ACCOUNT_ID", undefined);
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "merveille-test-"));
    await runCompanyConfig("init", dir);
    await fs.writeFile(path.join(dir, "install.json"), JSON.stringify(install));
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("protects existing input and detects modified, missing and stale outputs before use", async () => {
    await expect(runCompanyConfig("init", dir)).rejects.toThrow(/already exists/);
    await expect(runCompanyConfig("check", dir)).resolves.toEqual(install);
    await expect(verifyCompany(dir)).rejects.toThrow(/missing/);
    await runCompanyConfig("generate", dir);
    await expect(verifyCompany(dir)).resolves.toEqual(install);
    const file = path.join(dir, "jobs.wrangler.jsonc");
    if (process.platform !== "win32") expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
    await fs.writeFile(file, "{}");
    await expect(verifyCompany(dir)).rejects.toThrow(/jobs.wrangler/);
    await runCompanyConfig("generate", dir);
    await fs.writeFile(path.join(dir, "install.json"), JSON.stringify({ ...install, googleIdpId }));
    await expect(verifyCompany(dir)).rejects.toThrow(/web.wrangler/);
    await runCompanyConfig("generate", dir);
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", source.account_id);
    await expect(verifyCompany(dir)).rejects.toThrow(/different account/);
  });

  it("pins bootstrap and recovery to a verified company origin and Access audience", async () => {
    await runCompanyConfig("generate", dir);
    const bootstrap = { origin: install.origin, accessAdmissionConfirmed: true };
    const recovery = { issuer: install.issuer, audience: install.audience };
    const target = ["--config", path.join(dir, "web.wrangler.jsonc")];
    await expect(companyIdentityTarget("bootstrap", bootstrap, dir)).resolves.toEqual(target);
    await expect(companyIdentityTarget("recovery", recovery, dir)).resolves.toEqual(target);
    await expect(
      companyIdentityTarget("bootstrap", { ...bootstrap, origin: "https://wrong.invalid" }, dir),
    ).rejects.toThrow();
    await expect(
      companyIdentityTarget("bootstrap", { ...bootstrap, accessAdmissionConfirmed: false }, dir),
    ).rejects.toThrow();
    await expect(
      companyIdentityTarget(
        "recovery",
        { ...recovery, issuer: source.env.staging.vars.ACCESS_ISSUER },
        dir,
      ),
    ).rejects.toThrow();
    await expect(
      companyIdentityTarget(
        "recovery",
        { ...recovery, audience: source.env.staging.vars.ACCESS_AUDIENCE },
        dir,
      ),
    ).rejects.toThrow();
  });
});
