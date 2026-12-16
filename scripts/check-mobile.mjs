/** Local, fixture-only touch regression. The API never talks to an account. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { mockStudio, project, titles } from "./studio-fixture.mjs";

const base = process.env.BASE_URL || "http://localhost:8818";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+\/?$/.test(base))
  throw new Error("This check only supports localhost.");
const out = process.env.BROWSER_OUTPUT || ".private/mobile/device";
await fs.mkdir(out, { recursive: true });
const results = [];
const role = (within, type, name) =>
  within.getByRole(type, { name, exact: true });
const button = (within, name) => role(within, "button", name);
const link = (within, name) => role(within, "link", name);

async function checkDevice(browser, width, height, theme, reduce) {
  const name = [
    browser.browserType().name(),
    width,
    theme,
    reduce ? "reduced" : "full",
  ].join("-");
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    reducedMotion: reduce ? "reduce" : "no-preference",
    colorScheme: theme,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const report = { name, screens: [], errors: [] };
  results.push(report);
  page.on("pageerror", (error) => report.errors.push(error.message));
  const shot = (key) =>
    page.screenshot({
      path: out + "/" + name + "-" + key + ".png",
      animations: "disabled",
    });
  const capture = async (key, popup) => {
    if (popup) await popup.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await shot(key);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    );
    report.screens.push({ key, overflow });
    assert.ok(overflow <= 1, key + " has horizontal overflow " + overflow);
    assert.equal(
      await page.locator("select:visible,datalist:visible").count(),
      0,
      key,
    );
    if (popup) {
      const box = await popup.boundingBox();
      assert.ok(
        box &&
          box.x >= -1 &&
          box.y >= -1 &&
          box.x + box.width <= width + 1 &&
          box.y + box.height <= height + 1,
        key + " outside viewport " + JSON.stringify(box),
      );
      assert.ok(
        await popup.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        key + " has clipped content",
      );
    }
  };
  const dock = role(page, "navigation", "Quick access");
  const checkNav = async (active) => {
    await dock.waitFor();
    assert.equal(
      await link(dock, active).getAttribute("aria-current"),
      "page",
      active,
    );
    const links = ["Home", "Inbox", "My Tasks", "Projects"].map((text) =>
      link(dock, text),
    );
    for (const target of [...links, button(dock, "Search workspace"), button(page.locator("[data-mobile-bar]"), "Create")]) {
      const hit = await target.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return {
          label: el.getAttribute("aria-label"),
          width,
          height,
          visible: el.contains(
            document.elementFromPoint(x + width / 2, y + height / 2),
          ),
        };
      });
      assert.ok(
        hit.visible && hit.width >= 44 && hit.height >= 44,
        "Dock control is obscured or too small " + JSON.stringify(hit),
      );
    }
  };
  const go = async (text, path) => {
    await link(dock, text).tap();
    await page.waitForURL(new URL(path, base).href);
    await checkNav(text);
  };
  try {
    await mockStudio(page, theme, "full");
    await page.goto(new URL("/overview", base).href);
    await page.locator("[data-child]").nth(5).waitFor();
    await page.locator('html[data-theme="' + theme + '"]').waitFor();
    await checkNav("Home");
    await capture("home");

    await button(page, "Open navigation").tap();
    const drawer = page.locator("#studio-navigation");
    const people = link(drawer, "People & access");
    await people.waitFor();
    assert.equal(await people.getAttribute("href"), "/people");
    await capture("navigation", drawer);
    await button(drawer, "Close menu").tap();
    await button(page.locator("[data-mobile-bar]"), "Create").tap();
    const create = role(page, "dialog", "Create in Merveille");
    for (const option of ["Project", "Task", "Team announcement"])
      await link(create, option).waitFor();
    await capture("create", create);
    await link(create, "Task").tap();
    await page.getByLabel("Task name", { exact: true }).waitFor();
    await capture("composer");
    await button(page, "Close task editor").tap();
    await checkNav("My Tasks");
    const task = button(page, titles[0]);
    await task.waitFor();
    await capture("my-tasks");
    await task.tap();
    const detail = role(page, "dialog", titles[0]);
    await button(detail, "Labels").waitFor();
    await capture("task", detail);
    await button(detail, "Close dialog").tap();
    await detail.waitFor({ state: "hidden" });

    await go("Inbox", "/notifications");
    await role(page, "heading", "Inbox").waitFor();
    await capture("inbox");
    await go("Projects", "/projects");
    const card = link(page.locator("#main-content"), project.name);
    await card.waitFor();
    const portfolio = button(page, "Team portfolio 16");
    if (width <= 700) {
      await portfolio.tap();
      await page.getByRole("button", { name: /^All projects 16/ }).waitFor();
      await portfolio.tap();
    }
    await capture("projects");
    for (const mode of ["List", "Cards"]) {
      const pick = button(page, mode);
      await pick.tap();
      assert.equal(await pick.getAttribute("aria-pressed"), "true");
      await capture("projects-" + mode);
    }
    await card.tap();
    await page.waitForURL(
      new URL("/projects/" + project.id + "/tasks", base).href,
    );
    await task.waitFor();
    await capture("project-tasks");
    const sections = role(page, "navigation", "Project sections");
    assert.equal(
      await link(sections, "Tasks").getAttribute("aria-current"),
      "page",
    );
    const more = button(sections, "More");
    await more.tap();
    const resources = role(page, "dialog", "More project sections");
    await link(resources, "Documents").waitFor();
    await capture("resources", resources);
    for (const label of [
      "Overview",
      "Progress",
      "Timeline",
      "Drawings",
      "Updates",
      "Automations",
    ])
      assert.ok(
        (await link(sections, label).isVisible()) ||
          (await link(resources, label).isVisible()),
        label,
      );
    await more.tap();
    await resources.waitFor({ state: "hidden" });

    const picker = role(page, "combobox", "Switch project");
    await picker.tap();
    const options = role(page, "listbox", "Switch project options");
    await options.waitFor();
    await page
      .getByLabel("Search Switch project", { exact: true })
      .fill("survey 14");
    assert.equal(await options.getByRole("option").count(), 1);
    await capture("switch", options);
    await options.getByRole("option").tap();
    await options.waitFor({ state: "hidden" });
    await page.waitForURL(new URL("/projects/other_14/overview", base).href);
    await role(page, "heading", "Overview").waitFor();
    assert.equal(
      await link(sections, "Overview").getAttribute("aria-current"),
      "page",
    );
    await capture("switched");
    await picker.tap();
    await role(options, "option", project.name).tap();
    await page.waitForURL(
      new URL("/projects/" + project.id + "/overview", base).href,
    );
    await link(sections, "Tasks").tap();
    await task.waitFor();
    await button(page, "Share with client").tap();
    const share = role(page, "dialog", "Share with client");
    await button(share, "Invite client").waitFor();
    await capture("share", share);
    await button(share, "Close dialog").tap();
    await share.waitFor({ state: "hidden" });
    await go("Home", "/overview");
    await page.locator("[data-child]").nth(5).waitFor();
    console.log(name, report.screens.length, "screens", report.errors);
  } catch (error) {
    report.errors.push(String(error));
    console.error(name, report.screens.at(-1)?.key, String(error));
    await shot("failure").catch(() => {});
  } finally {
    await context.close();
  }
}

async function run(engine) {
  const browser = await engine.launch();
  try {
    for (const [width, height, theme, reduce] of [
      [390, 844, "dark", false],
      [320, 568, "light", true],
      [768, 1024, "dark", true],
      [390, 844, "light", false],
      [320, 568, "dark", false],
      [768, 1024, "light", false],
    ]) {
      await checkDevice(browser, width, height, theme, reduce);
    }
  } finally {
    await browser.close();
  }
}
try {
  await Promise.all([run(chromium), run(webkit)]);
} finally {
  await fs.writeFile(out + "/results.json", JSON.stringify(results, null, 2));
}
assert.equal(
  results.filter((r) => r.errors.length).length,
  0,
  "Mobile checks failed.",
);
