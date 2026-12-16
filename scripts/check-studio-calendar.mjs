/** Fictional local browser QA. No connection to a hosted app, production records, or company users. */
import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://127.0.0.1:3071";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const out = process.env.BROWSER_OUTPUT || ".private/studio-calendar";
await fs.mkdir(out, { recursive: true });
const principal = {
  id: "local-user",
  name: "Fictional manager",
  role: "ADMIN",
  email: "tester@example.invalid",
  roles: ["ADMIN"],
  orgId: "local",
  projectMemberships: [],
};
const report = {
  reportingBasis: "Local",
  currency: "INR",
  period: { startDate: "2026-01-01", endDate: "2026-12-31" },
  invoicedAmountMinor: 0,
  moneyReceivedMinor: 0,
  directExpensesMinor: 0,
  consultantFeesMinor: 0,
  salariesMinor: 0,
  operatingProfitMinor: 0,
};
const browser = await chromium.launch();
try {
  for (const [theme, width] of [
    ["dark", 1440],
    ["light", 390],
    ["dark", 320],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 320 ? 667 : 900 },
      reducedMotion: "reduce",
      hasTouch: width < 700,
    });
    const writes = [],
      errors = [];
    page.setDefaultTimeout(6500);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text().slice(0, 350));
    });
    await page.addInitScript(
      (theme) =>
        localStorage.setItem("merveille-appearance", JSON.stringify({ theme, celebrations: "off" })),
      theme,
    );
    await page.route("**/api/**", async (r) => {
      const path = new URL(r.request().url()).pathname;
      if (r.request().method() !== "GET") writes.push(path);
      const data = {
        "/api/session": { principal },
        "/api/preferences/appearance": { theme, celebrations: "off" },
        "/api/celebrations": { events: [] },
        "/api/people": {
          people: [
            {
              id: principal.id,
              name: principal.name,
              status: "ACTIVE",
              projects: [{ project_role: "MANAGER" }],
            },
          ],
        },
        "/api/projects": { projects: [] },
        "/api/my-tasks": { items: [], internalProjects: [], teamMembers: [] },
        "/api/workspace": { view: "LIST", favorites: [] },
        "/api/leads": { leads: [] },
        "/api/finance/reports": { report, commercialMode: "LEGACY_PORTAL" },
        "/api/finance/payroll": { payroll: [] },
        "/api/finance/periods": { periods: [] },
        "/api/finance/expenses": { expenses: [] },
      }[path] || { ok: true };
      await r.fulfill({ json: data });
    });
    const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" });
    const menu = page.locator("[data-calendar-menu]");
    const snap = async (name) => {
      await menu.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const box = await menu.boundingBox();
      await page.screenshot({ path: out + "/" + name + "-" + width + ".png" });
      assert.ok(
        box &&
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= width + 1 &&
          box.y + box.height <= page.viewportSize().height + 1,
        name + " outside viewport at " + width,
      );
      assert.ok(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      assert.equal(
        await page
          .locator("input[type=date],input[type=time],input[type=month],input[type=datetime-local]")
          .count(),
        0,
      );
    };
    try {
      await page.goto(base + "/waiting");
      await button("Add task").click();
      await page.getByLabel("Task name", { exact: true }).fill("Coordinate kitchen millwork");
      const due = page.getByLabel("New task due date", { exact: true });
      await due.fill("2027-02-29");
      assert.ok(await button("Create task").isDisabled());
      await due.fill("2028-02-28");
      assert.ok(await button("Create task").isEnabled());
      await due.click();
      await snap("task");
      await menu.locator("button[tabindex='0']").waitFor();
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
      await menu.waitFor({ state: "hidden" });
      assert.equal(await due.inputValue(), "2028-02-29");
      await due.press("ArrowDown");
      await button("Next month").click();
      await button("March 2028").click();
      await button("April 2028").click();
      await button(/10 April 2028/).click();
      assert.equal(await due.inputValue(), "2028-04-10");
      await due.click();
      await menu.waitFor();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
      assert.ok(await due.evaluate((node) => document.activeElement === node));
      await due.click();
      await menu.getByRole("button", { name: "Clear", exact: true }).click();
      assert.equal(await due.inputValue(), "");
      await page.goto(base + "/enquiries");
      await button(/Quick Lead/i).click();
      const lead = page.getByLabel("Follow-up date", { exact: true });
      await lead.click();
      await snap("nested");
      await menu.getByRole("button", { name: "Today" }).click();
      assert.ok(/^\d{4}-\d\d-\d\d$/.test(await lead.inputValue()));
      const time = page.getByLabel("Follow-up time", { exact: true });
      await time.click();
      await snap("time");
      await button("Hour 14").click();
      await button("Minute 37").click();
      await button("Set time").click();
      assert.equal(await time.inputValue(), "14:37");
      await time.click();
      await menu.waitFor();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
      assert.ok(await lead.isVisible());
      await page.goto(base + "/finance");
      await button("Payroll").click();
      await button("Record payroll").first().click();
      const month = page.getByLabel("Payroll month", { exact: true });
      await month.fill("2026-12");
      await month.click();
      await snap("month");
      await button("Next year").click();
      await button("April 2027").click();
      assert.equal(await month.inputValue(), "2027-04");
      assert.deepEqual(writes, []);
      assert.deepEqual(errors, []);
      console.log("Calendar checks passed", width, theme);
    } catch (e) {
      await page.screenshot({ path: out + "/failed-" + width + ".png" });
      console.error({ errors, writes });
      throw e;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
