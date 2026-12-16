import { chooseOption } from "./studio-picker.mjs";
/** Fictional fixtures for localhost browser checks only. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
const base = process.env.BASE_URL || "http://127.0.0.1:3071";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+\/?$/);
const out = process.env.BROWSER_OUTPUT || ".private/week-planner";
await fs.mkdir(out, { recursive: true });
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
const due = (offset) => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
const names = ["Asha Roy", "Leo Chen", "Grace James", "Samir Rao"];
const projects = ["Courtyard House", "Orchid Offices", "Riverside Retreat"];
const principal = {
  id: "user1",
  name: names[1],
  email: "designer@example.invalid",
  orgId: "org",
  roles: [],
  projectMemberships: projects.map((_, id) => ({
    projectId: "p" + id,
    projectRole: "TEAM_MEMBER",
    roles: ["TEAM_MEMBER"],
  })),
};
function task(id, title, owner, project, offset, props = {}) {
  return {
    id,
    title,
    priority: "MEDIUM",
    status: "TODO",
    scope: "PROJECT",
    assigneeName: names[owner],
    assigneeId: "user" + owner,
    projectId: "p" + project,
    projectName: projects[project],
    dueDate: offset === null ? null : due(offset),
    ...props,
  };
}
const requests = [
  task("request1", "Choose the entrance finish", 0, 0, null, {
    status: "PENDING_ASSIGNMENT",
    assigneeName: null,
    assigneeId: null,
    proposedDueDate: due(-1),
    proposedAssigneeName: names[0],
    proposedAssigneeId: "user0",
    managerName: "Mira Patel",
  }),
  task("request2", "Confirm stair details", 1, 1, null, {
    status: "PENDING_ASSIGNMENT",
    assigneeName: null,
    assigneeId: null,
    managerName: "Mira Patel",
  }),
];
const sample = [
  ...requests,
  task("t1", "Coordinate courtyard elevations", 0, 0, 0),
  task("t2", "Check site dimensions", 0, 1, 0, { isMilestone: true }),
  task("t3", "Submit landscape palette", 0, 1, 1),
  task("t4", "Present concept options", 1, 0, 2),
  task("t5", "Verify sample boards", 2, 2, 3),
  task("t6", "Issue joinery package", 0, 0, 4),
  task("t7", "Review lighting schedule", 3, 1, 2),
  task("t8", "Align material codes", 3, 1, 4),
  task("t9", "Prepare meeting notes", 1, 0, 5, {
    scope: "PERSONAL",
    assigneeId: null,
    projectId: null,
    projectName: "Personal (Private)",
  }),
  task("t10", "Book site survey", 2, 1, 4),
  task("t11", "Review electrical layout", 1, 2, -2),
  task("t12", "Discuss finishes", 1, 2, null),
  task("t13", "Client walk-through", 2, 2, 9),
  task("t14", "Record sign-off", 2, 2, 4),
  task("t15", "Install signage", 1, 2, 0, { status: "COMPLETED" }),
];
const browser = await chromium.launch();
try {
  for (const [theme, width] of [
    ["dark", 1440],
    ["light", 390],
    ["dark", 320],
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(6000);
    const errors = [],
      writes = [],
      reads = [];
    let current = sample, external = false;
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (event) => {
      if (event.type() === "error") errors.push(event.text().slice(0, 500));
    });
    await page.addInitScript(
      (t) =>
        localStorage.setItem("merveille-appearance", JSON.stringify({ theme: t, celebrations: "off" })),
      theme,
    );
    await page.route("**/api/**", async (r) => {
      const url = new URL(r.request().url());
      const path = url.pathname;
      if (r.request().method() !== "GET") writes.push(path);
      let data = { ok: true };
      if (path === "/api/session") data = {
        principal: external ? {
          ...principal, id: "client", role: "MAIN_CLIENT",
          projectMemberships: [{ projectId: "p0", projectRole: "MAIN_CLIENT", roles: ["MAIN_CLIENT"] }],
        } : principal,
      };
      if (path === "/api/preferences/appearance") data = { theme, celebrations: "off" };
      if (path === "/api/my-tasks") {
        reads.push(url.search);
        data = { items: current };
      }
      if (path === "/api/celebrations") data = { events: [] };
      if (path === "/api/projects") data = { projects: [] };
      if (path === "/api/projects/p0/planning")
        data = { tasks: [], dependencies: [], canManage: false, archived: false, truncated: false };
      if (path === "/api/projects/p0/files") data = { files: [] };
      if (path === "/api/projects/p0/participants") data = { participants: [] };
      if (path === "/api/workspace") data = { view: "LIST", favorites: [] };
      if (path === "/api/tasks/t1")
        data = {
          task: {
            id: "t1",
            project_id: "p0",
            title: sample[2].title,
            description: "Measure the screen against the survey.",
            status: "TODO",
            priority: "MEDIUM",
            effective_due_date: today,
            revision: 1,
            assignee_name: names[0],
          },
          allowedActions: {},
          checklists: [],
          comments: [],
          subtasks: [],
          events: [],
        };
      await r.fulfill({ json: data });
    });
    const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" });
    const snap = async (label) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: out + "/" + label + "-" + width + ".png", fullPage: true });
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll("dialog[open]")].every((d) => d.scrollWidth <= d.clientWidth + 1),
        ),
        label + " overflows at " + width,
      );
    };
    try {
      await page.goto(base + "/insights");
      await button("Week planner").click();
      await page.getByRole("heading", { name: "11 deadlines" }).waitFor();
      const switchBox = await page.getByRole("group", { name: "Insight layout" }).boundingBox();
      const weekBox = await button("Previous week").boundingBox();
      assert.ok(
        weekBox.y - switchBox.y - switchBox.height >= 12,
        "Keep week controls separated from the switch",
      );
      assert.match(page.url(), /view=PLANNER/);
      await snap("week");
      await button(/^Asha Roy, .*2 deadlines$/).click();
      const queue = page.getByRole("region", { name: "Planner tasks" });
      assert.equal(await queue.getByRole("article").count(), 2);
      await button("Try a date").first().click();
      const modal = page.getByRole("dialog", { name: "Try a date" });
      await modal.getByText(/^1 other deadline on/).waitFor();
      await snap("compare");
      await button(/^Compare .*0 other deadlines for Asha Roy/).click();
      await modal.getByText(/^0 other deadlines on/).waitFor();
      await button("Next seven dates").click();
      await modal.getByText(/^0 other deadlines on/).waitFor();
      await button("Previous seven dates").click();
      await page.keyboard.press("Escape");
      await modal.waitFor({ state: "hidden" });
      await button("Coordinate courtyard elevations").click();
      const detail = page.getByRole("dialog", { name: sample[2].title });
      await detail.waitFor();
      await detail.getByText(/Open the project Timeline/).waitFor();
      await page.keyboard.press("Escape");
      await detail.waitFor({ state: "hidden" });
      await chooseOption(page.getByLabel("Group deadlines by"), "project");
      await button(/^Orchid Offices, .*1 deadline$/)
        .first()
        .waitFor();
      await button(/^Same-day deadlines/).click();
      assert.equal(await queue.getByRole("article").count(), 2);
      await chooseOption(page.getByLabel("Planner project"), "p2");
      await button("Next week").click();
      await button("Client walk-through").waitFor();
      await button("Today").click();
      await button(/^Overdue/).click();
      await button("Review electrical layout").waitFor();
      await button(/^No deadline/).click();
      await button("Discuss finishes").waitFor();
      current = requests;
      await page.reload();
      await button("Choose the entrance finish").waitFor();
      await page.getByText("1 needs an owner").waitFor();
      assert.equal(await button("Review assignment").count(), 0);
      await snap("requests");
      await button("Try a date").first().click();
      await modal.getByText(/^0 other deadlines on/).waitFor();
      await page.keyboard.press("Escape");
      await button("Overview").click();
      assert.doesNotMatch(page.url(), /view=PLANNER/);
      assert.ok(reads.length && reads.every((q) => q === "?scope=MY_WORK"));
      external = true;
      const before = reads.length;
      await page.goto(base + "/insights?view=PLANNER");
      await page.getByText("Your available projects and decisions are in Projects.").waitFor();
      assert.equal(await button("Week planner").count(), 0);
      assert.equal(reads.length, before);
      assert.deepEqual(writes, []);
      assert.deepEqual(errors, []);
      console.log("Week planner passed", theme, width);
    } catch (e) {
      await page.screenshot({ path: out + "/failed.png", fullPage: true });
      console.log({ errors, writes, reads });
      throw e;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
