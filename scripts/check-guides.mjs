/** Isolated Playwright journey. All API traffic goes to the local D1 test worker. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const base = process.env.BASE_URL || "http://localhost:3021";
const bridge = process.env.TEST_BRIDGE || "http://localhost:3035";
const out = ".private/guide-browser";
for (const url of [base, bridge])
  assert.match(url, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
await fs.mkdir(out, { recursive: true });
const checks = [],
  writes = [];
function check(name, value = true) {
  assert.ok(value, name);
  checks.push(name);
  console.log(name);
}
async function api(actor, path, body, method = body ? "POST" : "GET") {
  const response = await fetch(bridge, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actor, path, body, method }),
  });
  return { status: response.status, data: await response.json() };
}
for (const path of ["/seed", "/seed-announcements"])
  assert.equal((await api("admin", path, {})).status, 200);
const browser = await chromium.launch({ headless: true });
const errors = [];
let active;
const button = (p, name) => p.getByRole("button", { name, exact: true });
const heading = (p, name) => p.getByRole("heading", { name, exact: true });
async function pageFor(actor, width = 1440) {
  // Keep background acknowledgement of earlier fixture events out of this
  // no-write journey. All requests made from the page are still checked.
  const appearance = { theme: width < 700 ? "light" : "dark", celebrations: "off" };
  assert.equal((await api(actor, "/api/preferences/appearance", appearance, "PUT")).status, 200);
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    colorScheme: width < 700 ? "light" : "dark",
  });
  const p = await context.newPage();
  active = p;
  p.setDefaultTimeout(12000);
  p.on("pageerror", (err) => errors.push(err.message));
  await p.route("**/api/**", async (route) => {
    const r = route.request(),
      url = new URL(r.url());
    if (r.method() !== "GET") writes.push(url.pathname);
    const response = await api(
      actor,
      url.pathname + url.search,
      r.postDataJSON() || {},
      r.method(),
    );
    await route.fulfill({ status: response.status, json: response.data });
  });
  return p;
}
const snap = async (p, name) => {
  await p.screenshot({
    path: out + "/" + name + ".png",
    animations: "disabled",
  });
};
async function openPeople(p, mobile) {
  const sidebar = p.locator("#studio-navigation");
  const people = sidebar
    .getByRole("navigation", { name: "Main", exact: true })
    .getByRole("link", { name: "People & access", exact: true });
  if (mobile) await button(p, "Open navigation").click();
  await people.waitFor();
  const device = mobile ? "Phone" : "Desktop";
  check(
    device + " shows one administrator link outside Workspace tools",
    (await sidebar.locator('a[href="/people"]').count()) === 1 &&
      (await sidebar.locator("details[open]").count()) === 0,
  );
  await people.click();
  await heading(p, "People & access").waitFor();
  if (mobile) {
    await button(p, "Open navigation").click();
    await people.waitFor();
  }
  check(
    device + " highlights People & access without expanding Workspace tools",
    (await people.getAttribute("aria-current")) === "page" &&
      (await sidebar.locator("details[open]").count()) === 0,
  );
  await snap(p, "people-navigation-" + device);
  if (mobile) await button(p, "Close menu").click();
}
async function fromHeader(p, name) {
  const trigger = button(p, "Tour");
  const before = p.url();
  await trigger.click();
  await tour(p, name);
  check(
    name + " stays on this page with keyboard focus restored",
    before === p.url() &&
      (await trigger.evaluate((el) => document.activeElement === el)),
  );
}
async function tour(p, name) {
  const dialog = p.getByRole("dialog", { name: "Guided tour" });
  await dialog.getByRole("heading").waitFor();
  const steps = [];
  for (let n = 0; n < 14; n++) {
    const h = await dialog.getByRole("heading").innerText();
    steps.push(h);
    if (n === 0) {
      const article = dialog.getByRole("link", { name: "Read guide" });
      assert.match(await article.getAttribute("href"), /^\/help#[a-z-]+$/);
      await p.keyboard.press("ArrowRight");
      await dialog
        .getByRole("heading", { name: h, exact: true })
        .waitFor({ state: "detached" });
      await p.keyboard.press("ArrowLeft");
      await dialog.getByRole("heading", { name: h, exact: true }).waitFor();
    }
    if (n === 1) {
      await snap(p, name + "-tour");
      await button(dialog, "Back").click();
      assert.equal(await dialog.getByRole("heading").innerText(), steps[0]);
      await button(dialog, "Next").click();
    }
    const target = await dialog.getByRole("heading").boundingBox();
    assert.ok(
      target &&
        target.x >= 0 &&
        target.y >= 0 &&
        target.x + target.width <= p.viewportSize().width,
    );
    if (await button(dialog, "Finish").count()) {
      await button(dialog, "Finish").click();
      break;
    }
    await button(dialog, "Next").click();
  }
  await dialog.waitFor({ state: "detached" });
  if (name === "Profile") {
    assert.ok(steps.includes("Adjust feedback"));
    assert.ok(steps.includes("Choose a theme"));
  }
  check(name + " tour · " + steps.join(" / "), steps.length >= 3);
}
try {
  const inbox = await pageFor("admin", 1470);
  await inbox.goto(base + "/notifications");
  await heading(inbox, "You're up to date").waitFor();
  await inbox.evaluate(() => document.fonts.ready);
  for (const width of [1470, 1280, 1024, 768, 390, 320]) {
    await inbox.setViewportSize({ width, height: 801 });
    const bar = inbox.getByRole("group", { name: "Inbox views" });
    const title = heading(inbox, "Inbox");
    await title.waitFor();
    const search = await inbox
      .getByLabel("Search Inbox", { exact: true })
      .boundingBox();
    const views = await bar.boundingBox();
    check(
      "Inbox row spacing at " + width,
      views.y - search.y - search.height >= 8,
    );
    check(
      "No toolbar or tab collisions at " + width,
      await inbox.evaluate(() => {
        function clear(selector) {
          const rects = [...document.querySelectorAll(selector)]
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width);
          return rects.every(
            (a, i) =>
              a.right <= innerWidth + 1 &&
              a.left >= -1 &&
              rects
                .slice(i + 1)
                .every(
                  (b) =>
                    a.bottom <= b.top + 1 ||
                    b.bottom <= a.top + 1 ||
                    a.right <= b.left + 1 ||
                    b.right <= a.left + 1,
                ),
          );
        }
        return (
          document.documentElement.scrollWidth <= innerWidth + 1 &&
          clear("header button,header summary,header a,header input") &&
          clear('[aria-label="Inbox views"] button')
        );
      }),
    );
    await snap(inbox, "inbox-" + width);
    if ([1470, 320].includes(width)) await fromHeader(inbox, "Inbox-" + width);
    await button(inbox, "Create").click();
    const launch = inbox.getByRole("link", {
      name: "Team announcement",
      exact: true,
    });
    await launch.waitFor();
    const box = await launch.boundingBox();
    check(
      "Announcement reachable at " + width,
      box.x >= 0 && box.x + box.width <= width && box.y + box.height < 801,
    );
    if (width === 1470 || width === 320) await snap(inbox, "create-" + width);
    await inbox.keyboard.press("Escape");
    await launch.waitFor({ state: "hidden" });
    await button(inbox, "Filter Inbox").click();
    await inbox.getByLabel("Inbox project", { exact: true }).waitFor();
    await button(inbox, "Done").click();
  }
  await inbox.setViewportSize({ width: 1470, height: 801 });
  await inbox.evaluate(() => (document.body.style.zoom = "2"));
  check(
    "Zoomed Inbox keeps search, tabs and Create in bounds",
    await inbox.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth + 1 &&
        [
          ...document.querySelectorAll(
            'header button,[aria-label="Inbox views"] button,header input',
          ),
        ].every((el) => el.getBoundingClientRect().right <= innerWidth + 1),
    ),
  );
  await snap(inbox, "inbox-zoom");
  await inbox.evaluate(() => (document.body.style.zoom = ""));
  await button(inbox, "Create").click();
  await inbox.getByRole("link", { name: "Task", exact: true }).click();
  const composer = inbox.getByPlaceholder("What needs to be done?");
  await composer.fill("Fictional drawing review");
  await button(inbox, "Create").click();
  await inbox.getByRole("link", { name: "Task", exact: true }).click();
  check(
    "Create Task preserves the existing task composer",
    (await composer.inputValue()) === "Fictional drawing review",
  );
  await inbox.context().close();
  const p = await pageFor("admin", 1440);
  await p.goto(base + "/overview");
  await openPeople(p, false);
  await p.goto(base + "/help", { timeout: 60000 });
  await p.getByRole("region", { name: "Guided tours" }).waitFor();
  await snap(p, "help");
  await button(p, "Ask help").click();
  const ask = p.getByRole("dialog", { name: "Ask help" });
  const question = ask.getByLabel("Ask a question", { exact: true });
  await question.fill("How do I post without a project?");
  await question.press("Enter");
  await ask.getByText(/Team only/).waitFor();
  await snap(p, "answer");
  check(
    "Announcement answer explains the audience",
    await ask.getByText(/publisher/i).isVisible(),
  );
  await question.fill("xyzzy quux");
  await button(ask, "Ask question").click();
  await ask.getByText(/reliable answer/).waitFor();
  await p.keyboard.press("Escape");
  check(
    "Help returns keyboard focus",
    await button(p, "Ask help").evaluate((el) => el === document.activeElement),
  );
  await button(p, "Ask help").click();
  check(
    "Conversation stays local and clears on close",
    !(await ask.getByText(/quux/).count()),
  );
  await ask.getByText(/How do I post a team announcement/).click();
  await ask.getByRole("link", { name: "Share a team announcement" }).click();
  await heading(p, "Share a team announcement").waitFor();
  check("The chat opens its full article", p.url().endsWith("#announcements"));
  for (const name of [
    "Home",
    "My Tasks",
    "Projects",
    "Inbox",
    "Work insights",
    "Automations",
    "Profile",
    "My routines",
    "Trash",
  ]) {
    await p.goto(base + "/help");
    if (["Profile", "My routines", "Trash"].includes(name)) {
      await p.getByRole("button", { name: /^All \d+ tours$/ }).click();
    }
    await p.getByRole("link", { name: "Tour " + name, exact: true }).click();
    await tour(p, name);
  }
  await p.goto(base + "/help");
  await p.getByRole("button", { name: /^All \d+ tours$/ }).click();
  await button(p, "Tour Help & guides").click();
  await tour(p, "Help");
  await p.goto(base + "/overview");
  await p.getByRole("link", { name: "New team announcement" }).click();
  const draft = p.getByRole("dialog", { name: "Prepare company announcement" });
  await draft.waitFor();
  check(
    "Home opens a team draft without selecting a project",
    await draft.getByRole("radio", { name: /^Team only/ }).isChecked(),
  );
  await snap(p, "team");
  await draft.getByLabel("Title", { exact: true }).fill("Sample team message");
  await button(draft, "Close dialog").click();
  await button(p, "Create").click();
  await p.getByRole("link", { name: "Team announcement", exact: true }).click();
  check(
    "Reopening preserves unsaved work",
    (await draft.getByLabel("Title", { exact: true }).inputValue()) ===
      "Sample team message",
  );
  await button(draft, "Close dialog").click();
  await p.goto(base + "/projects/journey_project/tasks");
  const more = button(p, "More");
  await more.click();
  await p.getByRole("link", { name: "Permits", exact: true }).waitFor();
  await snap(p, "more");
  await p.keyboard.press("Escape");
  await p
    .locator('[data-tour="project-more"]:focus')
    .waitFor({ timeout: 2500 });
  check(
    "Project More returns focus",
    await more.evaluate((el) => el === document.activeElement),
  );
  await fromHeader(p, "project-tasks");
  await button(p, "Ask help").click();
  await button(ask, "Tour this page").click();
  await tour(p, "project");
  await p.goto(base + "/projects/journey_project/timeline?tour=start");
  await tour(p, "timeline");
  const small = await pageFor("client", 390);
  await small.goto(base + "/help");
  await small.getByRole("region", { name: "Guided tours" }).waitFor();
  check(
    "Client navigation excludes People & access even when the drawer is closed",
    !(await small.locator('#studio-navigation a[href="/people"]').count()),
  );
  check(
    "Client tour list omits team-only workflows",
    !(await small
      .getByRole("link", {
        name: /Tour (My Tasks|Automations|Work insights|People)/,
      })
      .count()),
  );
  await snap(small, "client-help");
  await fromHeader(small, "client-help");
  await small.getByRole("link", { name: "Tour Inbox" }).click();
  await tour(small, "client-inbox");
  check(
    "Client Inbox cannot draft a company announcement",
    !(await button(small, "Create").count()),
  );
  await button(small, "Ask help").click();
  await small.getByLabel("Ask a question").fill("Where are my drawings?");
  await small.keyboard.press("Enter");
  await small.getByRole("log").getByRole("link").waitFor();
  await snap(small, "client-answer");
  await small.keyboard.press("Escape");
  active = p;
  await p.setViewportSize({ width: 375, height: 710 });
  await p.goto(base + "/waiting");
  await fromHeader(p, "phone-tasks");
  await openPeople(p, true);
  await p.goto(base + "/notifications");
  await button(p, "Create").click();
  await p.getByRole("link", { name: "Team announcement", exact: true }).click();
  await draft.waitFor();
  check(
    "Mobile announcement dialog fits",
    await draft.evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  const saveButton = await button(draft, "Save draft").boundingBox();
  check("Mobile actions fit at rest", saveButton.y + saveButton.height <= 710);
  await snap(p, "phone-team");
  await button(draft, "Close dialog").click();
  await button(p, "Prepare announcement").click();
  check(
    "Closing a blank team message resets the audience",
    !(await draft.getByRole("radio", { name: /^Team only/ }).isChecked()),
  );
  await draft.getByRole("radio", { name: /^Team only/ }).check();
  await draft.getByLabel("Title", { exact: true }).fill("Fictional site walk");
  await draft
    .getByLabel("Announcement", { exact: true })
    .fill("Meet at the courtyard on Thursday.");
  await button(draft, "Preview").click();
  const preview = draft.getByRole("article", { name: "Announcement preview" });
  await preview.getByText("Meet at the courtyard on Thursday.").waitFor();
  check(
    "Team preview shows scope and message",
    (await preview.innerText()).includes("Team only"),
  );
  await snap(p, "team-preview");
  await button(draft, "Edit message").click();
  check(
    "Preview returns to the intact draft",
    (await draft.getByLabel("Title", { exact: true }).inputValue()) ===
      "Fictional site walk",
  );
  if (writes.length) console.log(writes);
  check(
    "No workflow writes from tours, guide answers or unsaved drafts",
    writes.length === 0,
  );
  check("No browser exceptions", errors.length === 0);
  console.log("Passed", checks.length);
} catch (e) {
  await active.screenshot({ path: out + "/failure.png" }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}
