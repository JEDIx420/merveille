// Runs only against a local build. All identities, confirmations and Resend/Access outcomes are fictional.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.BASE_URL || "http://127.0.0.1:8799";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const output = ".private/mail-screens";
await fs.mkdir(output, { recursive: true });
for (const [engine, width] of [
  [webkit, 390],
  [chromium, 412],
]) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let actor = "admin";
    let signedIn = 1;
    let currentEmail = "";
    let next = "SENT";
    const posts = [];
    await page.route("**/api/**", async (route) => {
      const req = route.request();
      const u = new URL(req.url());
      let data = { ok: true };
      if (u.pathname === "/api/auth/logout") {
        assert.equal(u.search, "?resume=invitation");
        signedIn = Date.now();
        return route.fulfill({
          contentType: "text/html",
          body: '<meta http-equiv="refresh" content="0;url=/people?resume=invitation">',
        });
      }
      if (u.pathname === "/api/session")
        data = {
          principal: {
            id: actor,
            orgId: "org",
            name: "Admin",
            roles: ["ADMIN"],
            projectMemberships: [],
            authenticatedAt: signedIn,
          },
        };
      if (u.pathname === "/api/preferences/appearance")
        data = { theme: "dark", celebrations: "off" };
      if (u.pathname === "/api/people") {
        data = {
          people: [],
          projects: [],
          invitations: [],
          automaticEmail: true,
        };
        if (req.method() === "POST") {
          const post = req.postDataJSON();
          posts.push(post);
          assert.equal(post.email, currentEmail);
          assert.deepEqual(post.roles, ["ADMIN"]);
          assert.equal(post.confirmElevation, true);
          data = {
            invitationId: "sample",
            expiresAt: Date.now() + 86400_000,
            admissionStatus: "READY",
            invitationUrl: "/invite/accept#token=" + "b".repeat(64),
            deliveryStatus: next,
          };
        }
      }
      return route.fulfill({ json: data });
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const field = page.getByLabel("Exact email address", { exact: true });
    const elevated = page.getByLabel(/I confirm this elevated/);
    const submit = button("Create employee invitation");
    async function create() {
      await button("Add employee").click();
      await page
        .getByLabel("Full name", { exact: true })
        .fill("Example colleague");
      currentEmail = "person@example.invalid";
      await field.fill(currentEmail);
      await page.getByLabel(/Administrator — people/).check();
    }
    async function capture(name) {
      const dialog = page.getByRole("dialog");
      assert.ok(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      await page.screenshot({
        path: output + "/" + width + "-" + name + ".png",
        animations: "disabled",
      });
    }
    try {
      await page.goto(base + "/people");
      await create();
      const verify = button("Verify and resume invitation");
      await verify.scrollIntoViewIfNeeded();
      await capture("verify");
      assert.equal(await submit.count(), 0);
      await verify.click();
      await page.getByText(/Invitation draft restored/).waitFor();
      assert.equal(await field.inputValue(), currentEmail);
      assert.equal(await elevated.isChecked(), false);
      assert.equal(posts.length, 0);
      await elevated.check();
      await submit.click();
      await page.getByText("Invitation emailed", { exact: true }).waitFor();
      assert.equal(await button("Copy invitation link").count(), 0);
      await capture("sent");
      await button("Close dialog").click();
      next = "UNKNOWN";
      await create();
      await elevated.check();
      await submit.click();
      await page.getByText(/Resend did not confirm/).waitFor();
      await button("Copy invitation link").waitFor();
      await capture("uncertain");
      signedIn = 1;
      await page.goto(base + "/people");
      await create();
      actor = "other-admin";
      await verify.click();
      await page.waitForURL(base + "/people?resume=invitation");
      await button("Add employee").waitFor();
      assert.equal(await field.count(), 0);
      assert.equal(posts.length, 2);
      assert.deepEqual(errors, []);
      console.log(
        "Passed fresh verification, draft isolation, Resend acceptance and uncertainty",
        engine.name(),
        width,
      );
    } catch (e) {
      await page.screenshot({ path: output + "/failure.png" });
      throw e;
    }
  } finally {
    await browser.close();
  }
}
