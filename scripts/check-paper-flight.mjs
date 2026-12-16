/** Local-only browser regression. No identities or task data leave the fixture. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
const base = process.env.BASE_URL || "http://127.0.0.1:3071";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const out = process.env.BROWSER_OUTPUT || ".private/motion";
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch();
const person = {
  id: "local",
  orgId: "sample",
  name: "Studio designer",
  roles: ["ADMIN"],
  projectMemberships: [],
};
const errors = [];
async function journey(width, theme, level = "full", reduce = false) {
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    reducedMotion: reduce ? "reduce" : "no-preference",
  });
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(30000);
  page.on("pageerror", (e) => errors.push(e.message));
  const task = (title, id) => ({
    id,
    scope: "PERSONAL",
    title,
    status: "TODO",
    priority: "MEDIUM",
    assigneeId: person.id,
    assigneeName: person.name,
    revision: 1,
  });
  const items = [
    task("Material board", "second"),
    task("Roof study", "third"),
    task("Lighting concept", "fourth"),
    task("Site inspection", "fifth"),
  ];
  const claims = [];
  const button = (name) => page.getByRole("button", { name, exact: true });
  const toast = page.locator("[data-celebration]");
  const flight = page.locator("[data-flight]");
  const animate = level === "full" && !reduce;
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    let data = { ok: true };
    if (path === "/api/session") data = { principal: person };
    if (path === "/api/preferences/appearance")
      data = { theme, celebrations: level };
    if (path === "/api/celebrations") data = { events: [] };
    if (path === "/api/celebrations/claim") {
      const { taskId } = req.postDataJSON();
      claims.push(taskId);
      data = {
        claimed:
          taskId !== "third" &&
          items.find((t) => t.id === taskId)?.status === "COMPLETED",
      };
    }
    if (path === "/api/studio") data = { views: [], labels: [] };
    if (path === "/api/workspace") data = { view: "LIST", favorites: [] };
    if (path === "/api/projects") data = { projects: [] };
    if (path === "/api/my-tasks") {
      if (req.method() === "POST") {
        const b = req.postDataJSON();
        if (b.action === "update")
          items.find((t) => t.id === b.personalTaskId).status = b.patch.status;
        else {
          const id = items.some((t) => t.id === "first") ? "sixth" : "first";
          items.unshift(task(b.title, id));
          data = { id, status: "TODO" };
        }
      } else data = { items, teamMembers: [], internalProjects: [] };
    }
    await route.fulfill({ json: data });
  });
  async function checkFlight(fold, suffix = "") {
    const selector = '[data-flight="' + fold + '"]';
    const locator = page.locator(selector);
    await page.waitForFunction(
      (s) => Number(document.querySelector(s)?.style.opacity) > 0.98,
      selector,
    );
    const mid = () => locator.locator("[data-model]").getAttribute("transform");
    const first = await mid();
    await page.waitForTimeout(310);
    assert.notEqual(await mid(), first);
    const bounds = await locator.boundingBox();
    assert(
      bounds.width > 200 &&
        bounds.y >= -1 &&
        bounds.y + bounds.height <= page.viewportSize().height + 1 &&
        bounds.x >= -1 &&
        bounds.x + bounds.width <= width + 1,
      JSON.stringify(bounds),
    );
    assert.equal(
      await locator.evaluate((s) => getComputedStyle(s).pointerEvents),
      "none",
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: out + "/" + width + "-" + fold + suffix + ".png",
    });
    await locator.waitFor({ state: "hidden" });
  }
  try {
    await page.goto(base + "/waiting", { timeout: 30000 });
    await button("Add task").click();
    await page.getByLabel("Task name", { exact: true }).fill("Courtyard model");
    await button("Create task").click();
    await button("Complete Courtyard model").waitFor();
    if (animate) await checkFlight("plane");
    else assert.equal(await flight.count(), 0);
    await button("Complete Courtyard model").click();
    if (level === "off") {
      await page
        .getByRole("status")
        .filter({ hasText: "Completed: Courtyard model" })
        .waitFor();
      assert.equal(await toast.count(), 0);
      assert.deepEqual(claims, []);
    } else {
      await toast.getByText("Task completed", { exact: true }).waitFor();
      assert.deepEqual(claims, ["first"]);
      if (width < 1024) {
        const bar = await page.getByRole("navigation", {name: "Quick access"}).boundingBox();
        const confirmation = await toast.boundingBox();
        assert.ok(bar && confirmation && confirmation.y + confirmation.height < bar.y,
          "Completion confirmation must leave mobile navigation accessible");
      }
      if (animate) {
        await checkFlight("jade");
        await button("Complete Material board").click();
        await checkFlight("saffron");
        await toast.waitFor({ state: "hidden" });
        await Promise.all([
          page.waitForResponse((r) =>
            r.url().endsWith("/api/celebrations/claim"),
          ),
          button("Complete Roof study").click(),
        ]);
        await page.waitForTimeout(200);
        assert.deepEqual(claims, ["first", "second", "third"]);
        assert.equal(await toast.count(), 0);
        await page
          .getByLabel("Appearance", { exact: true })
          .filter({ visible: true })
          .click();
        await button("Preview task completion").click();
        await page.locator('[data-flight="jade"]').waitFor();
        await button("Dismiss celebration").click();
        assert.equal(await toast.count(), 0);
        assert.deepEqual(claims, ["first", "second", "third"]);
        // A declined claim and preview leave the next completed task intact.
        // Both rotations survive refresh independently, with no business data.
        await page.reload({ waitUntil: "domcontentloaded" });
        await button("Add task").click();
        await page
          .getByLabel("Task name", { exact: true })
          .fill("Elevation revision");
        await button("Create task").click();
        await checkFlight("dart");
        await button("Complete Lighting concept").click();
        await checkFlight("butterfly");
        await button("Complete Site inspection").click();
        await checkFlight("sail");
        await button("Complete Elevation revision").click();
        await checkFlight("jade", "-repeat");
        assert.deepEqual(claims, [
          "first",
          "second",
          "third",
          "fourth",
          "fifth",
          "sixth",
        ]);
      } else
        assert.equal(
          await page
            .locator("[data-celebration] :is(canvas,[data-flight])")
            .count(),
          0,
        );
    }
    console.log("Passed", width, theme, level, reduce ? "OS reduce" : "");
  } catch (e) {
    console.error(
      (await page.locator("body").innerText()).slice(0, 1100),
      errors,
    );
    throw e;
  } finally {
    await page.close();
  }
}
try {
  await journey(1440, "dark");
  await journey(390, "light");
  await journey(320, "dark", "reduced");
  await journey(820, "light", "full", true);
  await journey(1280, "dark", "off");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
