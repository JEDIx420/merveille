/** Local touch parity and keyboard simulations, never connected to a workspace. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { mockStudio, person, project } from "./studio-fixture.mjs";

const base = process.env.BASE_URL || "http://127.0.0.1:8818";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+\/?$/);
const out = process.env.BROWSER_OUTPUT || ".private/mobile/shell";
await fs.mkdir(out, { recursive: true });

const button = (p, name) => p.getByRole("button", { name, exact: true });
async function check(engine) {
  const browser = await engine.launch();
  const errors = [];
  try {
    for (const role of [
      "ADMIN",
      "TEAM_MEMBER",
      "MAIN_CLIENT",
      "CLIENT_REP",
      "CONSULTANT",
    ]) {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        serviceWorkers: "block",
        colorScheme: "dark",
      });
      page.setDefaultTimeout(15000);
      page.on("pageerror", (e) => errors.push(e.message));
      const shot = (key) =>
        page.screenshot({
          path: out + "/" + engine.name() + "-" + role + "-" + key + ".png",
          animations: "disabled",
        });
      const staff = role === "ADMIN" || role === "TEAM_MEMBER";
      const principal =
        role === "ADMIN"
          ? person
          : {
              ...person,
              role,
              roles: [],
              intakeAccess: false,
              projectMemberships: [
                { projectId: project.id, roles: [role], projectRole: role },
              ],
            };
      await mockStudio(page, "dark", "full");
      await page.route("**/api/session", (r) =>
        r.fulfill({ json: { principal } }),
      );
      await page.goto(base + (staff ? "/overview" : "/notifications"));
      const sidebar = page.locator("#studio-navigation");
      const shortcuts = page.getByRole("navigation", { name: "Quick access" });
      await shortcuts.waitFor();
      const hrefs = (locator) =>
        locator.evaluateAll((links) =>
          links.map((l) => l.getAttribute("href")),
        );
      const mobile = await hrefs(shortcuts.locator("a"));
      assert.deepEqual(
        mobile,
        staff
          ? ["/overview", "/waiting", "/notifications", "/projects"]
          : role === "CONSULTANT"
            ? ["/projects", "/reviews", "/notifications", "/archive"]
            : ["/projects", "/notifications", "/archive"],
      );
      assert.equal(await button(page.locator("[data-mobile-bar]"), "Create").count(), staff ? 1 : 0);
      await button(page, "Open navigation").tap();
      await button(sidebar, "Close menu").waitFor();
      const drawer = await hrefs(sidebar.locator("a"));
      assert.equal(drawer.includes("/people"), role === "ADMIN");
      assert.equal(drawer.filter((href) => href === "/enquiries").length, role === "ADMIN" ? 1 : 0);
      assert.equal(await sidebar.locator('nav[aria-label="Main"] a[href="/enquiries"]').count(), role === "ADMIN" ? 1 : 0);
      await sidebar.locator('nav a[aria-current="page"]').tap();
      await sidebar.waitFor({ state: "hidden" });
      // Both the exposed backdrop and the X must dismiss the drawer. A
      // second tap while it slides away should land on the dock below.
      for (const close of ["Close navigation", "Close menu"]) {
        const destination = close === "Close navigation"
          ? "/projects"
          : staff ? "/overview" : "/notifications";
        const target = shortcuts.locator('a[href="' + destination + '"]');
        const box = await target.boundingBox();
        assert.ok(box);
        await button(page, "Open navigation").tap();
        await button(page, close).tap();
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForURL(base + destination);
        await shortcuts.locator('a[aria-current][href="' + destination + '"]').waitFor();
        await sidebar.waitFor({ state: "hidden" });
        assert.equal(new URL(page.url()).pathname, destination);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await sidebar.waitFor();
      assert.deepEqual(await hrefs(sidebar.locator("a")), drawer);
      await shortcuts.waitFor({ state: "hidden" });
      await page.setViewportSize({ width: 844, height: 390 });
      await shortcuts.waitFor();
      await shot("landscape");
      assert.ok(
        await shortcuts.evaluate(
          (el) =>
            el.getBoundingClientRect().bottom <= innerHeight + 1 &&
            document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (role === "ADMIN") {
        await page.setViewportSize({ width: 375, height: 667 });
        await button(page, "Tour").tap();
        await page.getByRole("heading", { name: "Your shortcuts" }).waitFor();
        await shot("tour");
        await button(page, "Next").tap();
        await page
          .getByRole("heading", { name: "Find the rest of the workspace" })
          .waitFor();
        await button(page, "End tour").tap();
        await button(page, "Ask help").tap();
        const input = page.getByLabel("Ask a question", { exact: true });
        await input.tap();
        await input.fill("How do I share a project with a client?");
        // Headless browsers have no software keyboard. Reproduce a panned
        // visual viewport in this isolated page, leaving layout size intact.
        await page.evaluate(() => {
          Object.defineProperties(visualViewport, {
            height: { configurable: true, value: 334 },
            offsetTop: { configurable: true, value: 42 },
          });
          visualViewport.dispatchEvent(new Event("resize"));
        });
        await shortcuts.waitFor({ state: "hidden" });
        await shot("keyboard");
        const box = await input.boundingBox();
        assert.ok(
          box && box.y >= 42 && box.y + box.height <= 376,
          JSON.stringify(box),
        );
        await button(page, "Ask question").tap();
        await page
          .getByRole("log")
          .getByText("How do I share a project with a client?", { exact: true })
          .waitFor();
        await page
          .getByRole("log")
          .getByText(/Choose Share with client/)
          .waitFor();
        const startsInView = await page
          .getByRole("log")
          .getByText(/Choose Share with client/)
          .evaluate((answer) => {
            const clip = answer
              .closest('[role="log"]')
              .parentElement.getBoundingClientRect();
            const top = answer.getBoundingClientRect().top;
            return top >= clip.top - 1 && top < clip.bottom - 16;
          });
        assert.ok(
          startsInView,
          "The first line of a long answer should be visible",
        );
        await shot("answer");
        await page.evaluate(() => {
          delete visualViewport.height;
          delete visualViewport.offsetTop;
          visualViewport.dispatchEvent(new Event("resize"));
        });
        await button(page, "Close help").tap();
        await shortcuts.waitFor();
      }
      console.log(engine.name(), role, "pass");
      await page.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
for (const engine of [chromium, webkit]) await check(engine);
