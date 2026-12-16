/** Local browser fixtures only. Invitations, roster reads and clipboard writes are intercepted. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3071";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const out = process.env.BROWSER_OUTPUT || ".private/sharing";
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const primary = {
  id: "house",
  name: "The Courtyard House and Garden Pavilion",
  code: "A-05",
  status: "DRAFT",
  stage: "CONCEPT",
  task_count: 0,
  completed_count: 0,
  is_archived: 0,
};
const secondary = {
  ...primary,
  id: "archive",
  name: "Atrium",
  code: "A-04",
  status: "ARCHIVED",
  is_archived: 1,
};
const participants = [
  { id: "studio", name: "Internal member", roles: ["TEAM_MEMBER"] },
  { id: "consult", name: "Outside adviser", roles: ["CONSULTANT"] },
  { id: "main", name: "Alex Client", roles: ["MAIN_CLIENT"] },
  { id: "rep", name: "Taylor Client", roles: ["CLIENT_REP"] },
];
const invitationUrl = "/invite/accept#token=" + "a".repeat(64);

async function check(width, role, view) {
  const page = await browser.newPage({ viewport: { width, height: 860 } });
  page.setDefaultTimeout(10000);
  page.setDefaultNavigationTimeout(30000);
  page.on("pageerror", (error) => errors.push(error.message));
  const principal = {
    id: "local",
    orgId: "fixture",
    name: "Studio member",
    roles: role === "ADMIN" ? ["ADMIN"] : [],
    projectMemberships: [primary, secondary].map((p) => ({
      projectId: p.id,
      roles: [role],
    })),
  };
  let roster = role === "ADMIN" ? [] : participants;
  let fail = false;
  let reads = 0;
  const invitations = [];
  const expiresAt = Date.now() + 72 * 3600 * 1000;
  const accessChecks = [];
  await page.addInitScript((view) => {
    localStorage.setItem("merveille-project-view", view);
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (s) => {
          if (window.denyCopy) throw Error("Clipboard blocked");
          window.copiedValue = s;
        },
      },
    });
  }, view);
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const project = path.includes("archive") ? secondary : primary;
    let data = { ok: true };
    if (path === "/api/session") data = { principal };
    if (path === "/api/preferences/appearance")
      data = { theme: width === 390 ? "light" : "dark", celebrations: "off" };
    if (path === "/api/celebrations") data = { events: [] };
    if (path === "/api/studio") data = { views: [], labels: [] };
    if (path === "/api/workspace") data = { view: "LIST", favorites: [] };
    if (path === "/api/projects") data = { projects: [primary, secondary] };
    if (path.startsWith("/api/projects/"))
      data = {
        project,
        stages: [],
        tasks: [],
        publishedUpdates: [],
        releasedDrawings: [],
      };
    if (path.endsWith("/participants")) {
      reads++;
      if (fail)
        return route.fulfill({
          status: 403,
          json: { error: "Client list unavailable" },
        });
      data = { participants: roster };
    }
    if (path === "/api/people" && req.method() === "POST") {
      invitations.push(req.postDataJSON());
      data = {
        invitationUrl,
        admissionStatus: width === 390 ? "PENDING_SETUP" : "READY",
        expiresAt,
        invitationId: "client-invite",
      };
    }
    if (path === "/api/invitations/client-invite" && req.method() === "POST") {
      accessChecks.push(req.postDataJSON());
      data = {
        invitationId: "client-invite",
        expiresAt,
        admissionStatus: accessChecks.length === 1 ? "RETRY" : "READY",
      };
    }
    await route.fulfill({ json: data });
  });
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog", { name: "Share with client" });
  const trigger = page.locator('[data-tour="client-share"]').first();
  async function screen(key) {
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      true,
      key + " overflows horizontally",
    );
    if (await dialog.isVisible())
      assert.equal(
        await dialog.evaluate((d) =>
          [d, ...d.querySelectorAll("div")].every(
            (n) => n.scrollWidth <= n.clientWidth + 1,
          ),
        ),
        true,
        "Dialog overflow " + key,
      );
    await page.screenshot({
      animations: "disabled",
      path: out + "/" + role + "-" + width + "-" + key + ".png",
    });
  }

  await page.goto(base + "/projects");
  await page.getByText(primary.name, { exact: true }).first().waitFor();
  if (["CLIENT_REP", "CONSULTANT"].includes(role)) {
    assert.equal(await trigger.count(), 0);
    await page.goto(base + "/projects/house/overview");
    await page.getByText("Latest update", { exact: true }).waitFor();
    assert.equal(await trigger.count(), 0);
    assert.equal(reads, 0);
  } else {
    await trigger.waitFor();
    assert.equal(reads, 0);
    await screen(view);
    await btn("Share with client · " + primary.name).click();
    await dialog.getByText(/A-05 · Setup pending/).waitFor();
    if (role === "ADMIN") {
      await dialog.getByText("No clients have access yet").waitFor();
      assert.equal(await btn("Copy project link").count(), 0);
      await screen("empty");
      await btn("Invite client").click();
      await page.getByLabel("Full name").fill("Example Client");
      await page.getByLabel("Client email").fill("client@example.invalid");
      await screen("invite");
      await btn("Create invitation").click();
      await dialog.getByText("Invitation created").waitFor();
      await dialog.getByText(/No invitation email was sent/).waitFor();
      if (width === 390) {
        await dialog.getByText("Sign-in pending").waitFor();
        assert.equal(await btn("Copy invitation link").count(), 0);
        await screen("pending");
        await btn("Retry sign-in setup").click();
        await dialog.getByText(/Sign-in is still unavailable/).waitFor();
        assert.equal(await btn("Copy invitation link").count(), 0);
        await btn("Retry sign-in setup").click();
        await dialog.getByText("Ready to share").waitFor();
        assert.deepEqual(accessChecks, [{ action: "REFRESH_ACCESS" }, { action: "REFRESH_ACCESS" }]);
      }
      await dialog.getByText(/Cloudflare sends a sign-in code/).waitFor();
      await screen("ready");
      await btn("Copy invitation link").click();
      assert.equal(
        await page.evaluate(() => window.copiedValue),
        base + invitationUrl,
      );
      assert.deepEqual(invitations, [
        {
          displayName: "Example Client",
          email: "client@example.invalid",
          roles: [],
          confirmElevation: false,
          projects: [
            {
              projectId: "house",
              roles: ["CLIENT_REP"],
              contractualAuthority: false,
              financeAccess: false,
              financeAuthor: false,
              invoiceIssue: false,
            },
          ],
        },
      ]);
    } else {
      await dialog.getByText(/Ask an administrator/).waitFor();
      assert.equal(await btn("Invite client").count(), 0);
      assert.equal(await dialog.getByRole("link").count(), 0);
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(
      () => document.activeElement?.dataset.tour === "client-share",
    );
    roster = participants;
    await page.goto(base + "/projects/house/tasks?internal=staff#notes");
    await btn("Share with client").waitFor();
    await screen("tasks");
    fail = true;
    await btn("Share with client").click();
    await dialog.getByText("Client list unavailable").waitFor();
    assert.equal(await btn("Copy project link").count(), 0);
    assert.equal(await btn("Invite client").count(), 0);
    fail = false;
    await btn("Try again").click();
    await dialog.getByText("Alex Client").waitFor();
    await dialog.getByText("Taylor Client").waitFor();
    assert.doesNotMatch(
      await dialog.innerText(),
      /Internal member|Outside adviser/,
    );
    await screen("roster");
    await btn("Copy project link").click();
    assert.equal(
      await page.evaluate(() => window.copiedValue),
      base + "/projects/house/overview",
    );
    await btn("Close dialog").click();
    await page.goto(base + "/projects/archive/tasks");
    await trigger.click();
    await dialog.getByText(/archive is read-only/).waitFor();
    assert.equal(await btn("Invite client").count(), 0);
    assert.equal(await dialog.getByRole("link").count(), 0);
    await page.evaluate(() => {
      window.denyCopy = true;
    });
    await btn("Copy project link").click();
    assert.equal(
      await page.getByLabel("Copy this private link manually").inputValue(),
      base + "/projects/archive/overview",
    );
    await screen("archive");
  }
  assert.equal(invitations.length, role === "ADMIN" ? 1 : 0);
  console.log("Passed", role, view, width);
  await page.close();
}

try {
  await check(1440, "ADMIN", "BOARD");
  await check(390, "ADMIN", "CARDS");
  await check(320, "MANAGER", "LIST");
  await check(1024, "TEAM_MEMBER", "LIST");
  await check(920, "CLIENT_REP", "BOARD");
  await check(960, "CONSULTANT", "BOARD");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
