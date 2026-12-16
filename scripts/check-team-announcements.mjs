/** Isolated Playwright journey. All API traffic goes to the local D1 test worker. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const base = process.env.BASE_URL || "http://localhost:3021";
const bridge = process.env.TEST_BRIDGE || "http://localhost:3035";
const out = ".private/team-announcements-browser";
for (const url of [base, bridge]) assert.match(url, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
await fs.mkdir(out, { recursive: true });
const checks = [];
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
for (const path of ["/seed", "/seed-announcements"]) assert.equal((await api("admin", path, {})).status, 200);
const browser = await chromium.launch({ headless: true });
const errors = [];
let active;
const news = "/api/announcements";
const title = "Design studio lunch";
const text = "Meet in the library after the morning review.";
const openAnnouncements = async (p) => {
  await p.getByRole("button", { name: /^Announcements/ }).click();
  await p.getByRole("heading", { name: "Company announcements" }).waitFor();
};
const button = (p, name) => p.getByRole("button", { name, exact: true });
const heading = (p, name) => p.getByRole("heading", { name, exact: true });
async function pageFor(actor, width = 1440) {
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
    const response = await api(actor, url.pathname + url.search, r.postDataJSON() || {}, r.method());
    await route.fulfill({ status: response.status, json: response.data });
  });
  return p;
}
try {
  const editor = await pageFor("admin");
  let failNotifications;
  await editor.route(
    "**/api/notifications?view=inbox",
    (route) =>
      new Promise((resolve) => {
        failNotifications = async () => {
          await route.fulfill({
            status: 503,
            json: { error: "Inbox unavailable. Retry after reconnecting." },
          });
          resolve();
        };
      }),
    { times: 1 },
  );
  await editor.goto(base + "/notifications", { timeout: 60000 });
  await editor.getByRole("status", { name: "Loading Inbox…" }).waitFor();
  check(
    "Pending reads show a skeleton without an invented unread count",
    (await button(editor, "Unread").isVisible()) && !(await button(editor, "Unread (0)").count()),
  );
  await openAnnouncements(editor);
  await heading(editor, "No announcements yet").waitFor();
  check("Announcements load independently of delayed reminders");
  await button(editor, "Unread").click();
  await failNotifications();
  await editor.getByText("Inbox unavailable. Retry after reconnecting.", { exact: true }).waitFor();
  check(
    "Failed reminder reads offer retry without a false empty state",
    (await button(editor, "Try again").isVisible()) && !(await heading(editor, "You're up to date").count()),
  );
  await button(editor, "Try again").click();
  await editor.getByRole("button", { name: /^Unread \(\d+\)/ }).waitFor();
  check(
    "Retry replaces the failed state with the actual unread count",
    (await editor.getByText("Inbox unavailable. Retry after reconnecting.", { exact: true }).count()) === 0,
  );
  await openAnnouncements(editor);
  await button(editor, "Prepare announcement").click();
  const dialog = editor.getByRole("dialog", { name: "Prepare company announcement" });
  await dialog.getByLabel("Title", { exact: true }).fill(title);
  await dialog.getByLabel("Announcement", { exact: true }).fill(text);
  check("Saving requires a deliberate audience", await button(dialog, "Save draft").isDisabled());
  await editor.route(
    "**/api/projects",
    (r) => r.fulfill({ status: 503, json: { error: "Projects unavailable." } }),
    { times: 1 },
  );
  await dialog.getByRole("radio", { name: /^Selected projects/ }).check();
  await button(dialog, "Retry projects").waitFor();
  await dialog.getByRole("radio", { name: /^Team only/ }).check();
  check(
    "Team-only drafting works even when the project list fails",
    await button(dialog, "Save draft").isEnabled(),
  );
  await editor.screenshot({ path: out + "/team-only-form.png", animations: "disabled" });
  await button(dialog, "Save draft").click();
  await heading(editor, title).waitFor();
  check(
    "Saving as administrator keeps the draft private and publishing unavailable",
    !(await button(editor, "Publish announcement").count()) &&
      !(await api("staff", news)).data.announcements.length,
  );
  const drafts = (await api("admin", news)).data.announcements;
  check(
    "Team draft contains no project or client targets",
    drafts[0].audience_type === "INTERNAL_TEAM" && drafts[0].target_count === 0,
  );
  const publish = { action: "PUBLISH", announcementId: drafts[0].id };
  check(
    "Project manager without separate company grant cannot publish",
    (await api("manager", news, publish)).status === 403,
  );
  const publisher = await pageFor("publisher");
  await publisher.goto(base + "/notifications");
  await openAnnouncements(publisher);
  await button(publisher, "Publish announcement").click();
  const confirm = publisher.getByRole("dialog", { name: "Confirm action" });
  await confirm.getByText(/internal teammates only/).waitFor();
  await button(confirm, "Cancel").click();
  check(
    "Cancelling review leaves the announcement private",
    !(await api("staff", news)).data.announcements.length,
  );
  await button(publisher, "Publish announcement").click();
  await button(confirm, "Confirm").click();
  await publisher.getByText("Published to Team only.", { exact: true }).waitFor();
  check("A delegated publisher with no projects can approve a team notice");
  const staff = await pageFor("staff", 390);
  await staff.goto(base + "/notifications");
  await openAnnouncements(staff);
  await heading(staff, title).waitFor();
  check(
    "A teammate reads the notice on a narrow screen",
    (await staff.getByText(text, { exact: true }).isVisible()) &&
      (await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth)),
  );
  await staff.screenshot({ path: out + "/team-announcement-mobile.png", animations: "disabled" });
  await staff.reload();
  await openAnnouncements(staff);
  await heading(staff, title).waitFor();
  check(
    "The published announcement survives reload without duplicate cards",
    (await heading(staff, title).count()) === 1,
  );
  const client = await pageFor("client", 390);
  await client.goto(base + "/notifications");
  await openAnnouncements(client);
  await heading(client, "No announcements yet").waitFor();
  check(
    "External project members have no access to team notices or drafting",
    !(await heading(client, title).count()) &&
      !(await button(client, "Prepare announcement").count()) &&
      !(await api("client", news)).data.announcements.length,
  );
  await api("admin", "/revoke", {});
  await button(staff, "Refresh Inbox").click();
  await heading(staff, "No announcements yet").waitFor();
  check(
    "Refreshing after losing internal access removes prior content",
    !(await heading(staff, title).count()),
  );
  await editor.setViewportSize({ width: 390, height: 844 });
  active = editor;
  await button(editor, "Prepare announcement").click();
  await dialog.getByRole("radio", { name: /^Selected projects/ }).check();
  await dialog.getByRole("checkbox", { name: "Courtyard House" }).check();
  await dialog.getByLabel("Title", { exact: true }).fill("Courtyard model review");
  await dialog.getByLabel("Announcement", { exact: true }).fill("The model will be on display next week.");
  check(
    "Selected projects names external recipients before a draft is saved",
    (await dialog.getByText(/Includes clients and consultants/).isVisible()) &&
      (await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)),
  );
  await button(dialog, "Save draft").click();
  await heading(editor, "Courtyard model review").waitFor();
  const project = (await api("admin", news)).data.announcements.find(
    (a) => a.audience_type === "SELECTED_PROJECTS",
  );
  check(
    "A selected project draft retains its exact audience",
    project?.target_count === 1 && project.project_names === "Courtyard House",
  );
  await Promise.all(
    [0, 1].map(async () =>
      assert.equal(
        (await api("publisher", news, { action: "PUBLISH", announcementId: project.id })).status,
        200,
      ),
    ),
  );
  await button(client, "Refresh Inbox").click();
  await heading(client, "Courtyard model review").waitFor();
  check(
    "Concurrent publish retries show one project notice and no team content to clients",
    (await heading(client, "Courtyard model review").count()) === 1 &&
      !(await heading(client, title).count()),
  );
  const delayed = await pageFor("admin");
  await delayed.clock.install();
  await delayed.route("**/api/announcements", () => {}, { times: 1 });
  await delayed.route("**/api/notifications?view=inbox", () => {}, { times: 1 });
  await delayed.goto(base + "/notifications");
  await delayed.getByRole("status", { name: "Loading Inbox…" }).waitFor();
  await openAnnouncements(delayed);
  await delayed.getByRole("status", { name: "Loading announcements…" }).waitFor();
  await delayed.clock.fastForward(16000);
  await delayed.getByText(/Loading took longer than expected/).waitFor();
  check(
    "An unresponsive announcement read exits the skeleton and can be retried",
    await button(delayed, "Try again").isVisible(),
  );
  await button(delayed, "Try again").click();
  await heading(delayed, title).waitFor();
  await button(delayed, "Unread").click();
  await delayed.getByText(/Loading took longer than expected/).waitFor();
  await button(delayed, "Try again").click();
  await delayed.getByRole("button", { name: /^Unread \(\d+\)/ }).waitFor();
  check(
    "A stalled task read times out independently and recovers on retry",
    !(await delayed.getByText(/Loading took longer than expected/).count()),
  );
  check("No browser exceptions", errors.length === 0);
  await fs.writeFile(out + "/results.json", JSON.stringify({ checks, errors }, null, 2));
  console.log(JSON.stringify({ passed: checks.length, backend: "isolated workerd and migrated local D1" }));
} catch (error) {
  if (active) await active.screenshot({ path: out + "/failure.png", fullPage: true, animations: "disabled" });
  throw error;
} finally {
  await browser.close();
}
