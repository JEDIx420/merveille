/** Local browser fixtures only. No real addresses, tokens, policy updates or emails. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3089";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const out = process.env.BROWSER_OUTPUT || ".private/invite-ui";
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];

async function check(width) {
  const page = await browser.newPage({ viewport: { width, height: 850 } });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  const principal = {
    id: "admin",
    orgId: "office",
    roles: ["ADMIN"],
    name: "Example Admin",
    projectMemberships: [],
  };
  const sample = {
    id: "sample",
    display_name: "Example client",
    email: "client@example.invalid",
    expires_at: Date.now() + 72 * 3600000,
    status: "PENDING",
    admission_status: "PENDING_SETUP",
  };
  const revoked = {
    ...sample,
    id: "revoked",
    status: "REVOKED",
    email: "revoked@example.invalid",
  };
  const expired = {
    ...sample,
    id: "expired",
    expires_at: Date.now() - 60000,
    email: "expired@example.invalid",
  };
  const project = { id: "courtyard", name: "Fictional Courtyard" };
  const invitations = [revoked, expired];
  const actions = [];
  const url = (c) => "/invite/accept#token=" + c.repeat(64);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (s) => {
          window.invitationCopy = s;
        },
      },
    }),
  );
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let data = { ok: true };
    if (path === "/api/session") data = { principal };
    if (path === "/api/preferences/appearance")
      data = { theme: width < 400 ? "light" : "dark", celebrations: "off" };
    if (path === "/api/people") {
      if (req.method() === "POST") {
        actions.push("INVITE");
        assert.deepEqual(req.postDataJSON().projects[0].roles, ["CLIENT_REP"]);
        invitations.unshift(sample);
        data = {
          invitationId: sample.id,
          invitationUrl: url("a"),
          admissionStatus: "PENDING_SETUP",
          expiresAt: sample.expires_at,
        };
      } else {
        data = {
          projects: [project],
          people: [
            {
              ...principal,
              email: "admin@example.invalid",
              projects: [],
              status: "ACTIVE",
            },
          ],
          invitations,
        };
      }
    }
    if (path.startsWith("/api/invitations/")) {
      const { action } = req.postDataJSON();
      actions.push(action);
      const inv = invitations.find(
        (item) => path === "/api/invitations/" + item.id,
      );
      if (action === "REISSUE") {
        inv.status = "PENDING";
        inv.expires_at = Date.now() + 72 * 3600000;
      }
      inv.admission_status = "READY";
      data = {
        admissionStatus: inv.admission_status,
        invitationId: inv.id,
        expiresAt: inv.expires_at,
        ...(action === "REISSUE" ? { invitationUrl: url("b") } : {}),
      };
    }
    await route.fulfill({ json: data });
  });

  const button = (name, area = page) =>
    area.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog", { name: "Invitation created" });
  async function screen(id) {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      id + " page overflow",
    );
    if (await dialog.isVisible())
      assert.ok(
        await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
        id + " dialog overflow",
      );
    await page.screenshot({
      animations: "disabled",
      path: out + "/people-" + width + "-" + id + ".png",
    });
  }
  await page.goto(base + "/people");
  await page.getByText("Revoked", { exact: true }).waitFor();
  await page.getByText("Expired", { exact: true }).waitFor();
  assert.equal(await button("Retry sign-in setup").count(), 0);
  assert.equal(await button("Confirm access setup").count(), 0);
  await button("Invite client or consultant").click();
  await page.getByLabel("Full name", { exact: true }).fill(sample.display_name);
  await page
    .getByLabel("Exact email address", { exact: true })
    .fill(sample.email);
  await page.getByLabel(project.name, { exact: true }).check();
  await page.getByLabel("Client representative", { exact: true }).check();
  await button("Create invitation").click();
  await dialog.getByText("Sign-in pending").waitFor();
  assert.equal(await button("Copy invitation link").count(), 0);
  assert.equal(await button("Show private link", dialog).count(), 0);
  await screen("pending");
  await button("Retry sign-in setup", dialog).click();
  await dialog.getByText("Ready to share").waitFor();
  await button("Show private link", dialog).click();
  const manual = dialog.getByLabel("Copy this private link manually");
  assert.equal(await manual.inputValue(), base + url("a"));
  await screen("manual");
  await button("Hide private link", dialog).click();
  assert.equal(await manual.count(), 0);
  await screen("ready");
  await button("Copy invitation link").click();
  assert.equal(
    await page.evaluate(() => window.invitationCopy),
    base + url("a"),
  );
  await button("Close dialog", dialog).click();
  await button("Check sign-in").click();
  await page.getByText(/They can reopen their original link/).waitFor();
  await screen("list");
  const revokedRow = page
    .getByText(revoked.email, { exact: true })
    .locator("../..");
  await button("Reissue", revokedRow).click();
  await page.getByText(/previously revoked permissions/).waitFor();
  await button("Cancel").click();
  assert.deepEqual(actions, ["INVITE", "REFRESH_ACCESS", "REFRESH_ACCESS"]);
  await button("Reissue", revokedRow).click();
  await button("Confirm").click();
  await dialog.getByText(revoked.email, { exact: true }).waitFor();
  await button("Copy invitation link").click();
  assert.equal(
    await page.evaluate(() => window.invitationCopy),
    base + url("b"),
  );
  assert.deepEqual(actions, [
    "INVITE",
    "REFRESH_ACCESS",
    "REFRESH_ACCESS",
    "REISSUE",
  ]);
  await page.close();
  console.log(
    "Passed People invitation readiness, retry, revoked and expired states, deliberate reissue",
    width,
  );
}
try {
  for (const width of [1440, 375]) await check(width);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
