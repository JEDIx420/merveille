import { chooseOption } from "./studio-picker.mjs";
/** Browser → isolated workerd service bridge → real migrated D1. No hosted fixture identities. */
import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://localhost:3021",
  bridge = "http://localhost:3035";
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(base))
  throw new Error("Local fixture use only");
const out = ".private/task-journey-browser";
await fs.mkdir(out, { recursive: true });
async function api(actor, path, body, method = body ? "POST" : "GET") {
  const r = await fetch(bridge, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actor, path, body, method }),
  });
  return { status: r.status, data: await r.json() };
}
await api("manager", "/seed", {});
for (const actor of ["manager", "staff", "admin", "client"])
  await api(
    actor,
    "/api/preferences/appearance",
    { theme: "dark", celebrations: "off" },
    "PUT",
  );
const browser = await chromium.launch({ headless: true });
const results = [];
const contexts = [];
const check = (name, v = true) => {
  assert.ok(v, name);
  results.push({ name, passed: true });
  console.log(name);
};
async function pageFor(actor, theme = "dark", width = 1440) {
  const c = await browser.newContext({
    viewport: { width, height: 1000 },
    colorScheme: theme,
  });
  contexts.push(c);
  await c.addInitScript(
    (theme) =>
      localStorage.setItem(
        "merveille-appearance",
        JSON.stringify({ theme, celebrations: "off" }),
      ),
    theme,
  );
  const p = await c.newPage();
  p.on("pageerror", (e) => {
    throw e;
  });
  let failPeople = false,
    failCreate = false,
    failComplete = false;
  await p.route("**/api/**", async (r) => {
    const url = new URL(r.request().url());
    const method = r.request().method();
    const body = r.request().postDataJSON() || {};
    if (url.pathname.endsWith("/participants") && failPeople) {
      return r.fulfill({
        status: 503,
        json: { error: "People temporarily unavailable" },
      });
    }
    if (url.pathname.endsWith("/tasks") && method === "POST" && failCreate) {
      failCreate = false;
      return r.fulfill({
        status: 503,
        json: { error: "Creation temporarily unavailable" },
      });
    }
    if (
      url.pathname.startsWith("/api/tasks/") &&
      body.action === "COMPLETE" &&
      failComplete
    ) {
      failComplete = false;
      return r.fulfill({
        status: 409,
        json: { error: "Task was modified concurrently. Refresh and retry." },
      });
    }
    const response = await api(
      actor,
      url.pathname + url.search,
      { ...body, theme },
      method,
    );
    return r.fulfill({ status: response.status, json: response.data });
  });
  return {
    p,
    setFailPeople: (v) => (failPeople = v),
    setFailCreate: (v) => (failCreate = v),
    setFailComplete: (v) => (failComplete = v),
  };
}
try {
  const manager = await pageFor("manager"),
    m = manager.p;
  await m.goto(base + "/projects/journey_project/tasks");
  await m.getByRole("button", { name: "Add task", exact: true }).click();
  await chooseOption(m
    .getByLabel("New task assignee", { exact: true }), "journey_staff");
  await m.getByLabel("New task due date", { exact: true }).fill("2026-12-04");
  await m.getByLabel("Task name", { exact: true }).fill("Coordinate courtyard");
  await m.getByRole("button", { name: "More options", exact: true }).click();
  await m
    .getByLabel("New task checklist", { exact: true })
    .fill("Check dimensions\nConfirm openings");
  await m.getByLabel("Architecture", { exact: true }).check();
  await m
    .getByRole("button", { name: "Close More options", exact: true })
    .click();
  await m.getByRole("button", { name: "Create task", exact: true }).click();
  await m
    .getByRole("button", { name: "Coordinate courtyard", exact: true })
    .waitFor();
  let rows = (await api("manager", "/checks")).data.tasks;
  let task = rows.find((t) => t.title === "Coordinate courtyard");
  check(
    "manager creates official assignee and due date",
    task.assignee_user_id === "journey_staff" &&
      task.effective_due_date === "2026-12-04",
  );
  check(
    "checklist persisted through canonical service",
    (await api("manager", `/api/tasks/${task.id}`)).data.checklists.length ===
      2,
  );
  await m.goto(base + "/waiting");
  await m
    .getByRole("button", { name: "Coordinate courtyard", exact: true })
    .waitFor();
  check("creator sees work assigned to somebody else");
  await chooseOption(m.getByLabel("My work scope", { exact: true }), "ASSIGNED");
  await m.getByText("No tasks in this view", { exact: true }).waitFor();
  check("assigned scope excludes work assigned to colleagues");
  const staff = await pageFor("staff"),
    s = staff.p;
  await s.goto(base + "/waiting");
  await s
    .getByRole("button", { name: "Complete Coordinate courtyard", exact: true })
    .evaluate((el) => {
      el.click();
      el.click();
    });
  await s
    .getByRole("button", { name: "Reopen Coordinate courtyard", exact: true })
    .waitFor();
  check(
    "completion circle completes without opening a dialog",
    (await s.getByRole("dialog").count()) === 0,
  );
  rows = (await api("manager", "/checks")).data.tasks;
  check(
    "completion persisted with one audit event",
    rows.find((t) => t.id === task.id).completion_events === 1,
  );
  const admin = await pageFor("admin"),
    a = admin.p;
  admin.setFailPeople(true);
  await a.goto(base + "/projects/journey_project/tasks");
  await a.getByRole("button", { name: "Add task", exact: true }).click();
  await a.getByRole("button", { name: "Retry people", exact: true }).waitFor();
  check("participant failure has explicit retry");
  admin.setFailPeople(false);
  await a.getByRole("button", { name: "Retry people", exact: true }).click();
  await chooseOption(a
    .getByLabel("Suggested assignee", { exact: true }), "journey_staff");
  await a.getByLabel("New task due date", { exact: true }).fill("2026-12-05");
  await a.getByLabel("Task name", { exact: true }).fill("Review site proposal");
  admin.setFailCreate(true);
  await a.getByRole("button", { name: "Request assignment", exact: true }).click();
  await a
    .getByRole("alert")
    .filter({ hasText: "Creation temporarily unavailable" })
    .waitFor();
  check(
    "failed creation preserves draft",
    (await a.getByLabel("Task name", { exact: true }).inputValue()) ===
      "Review site proposal",
  );
  await a.getByRole("button", { name: "Request assignment", exact: true }).click();
  await a
    .getByRole("button", { name: "Review site proposal", exact: true })
    .waitFor();
  rows = (await api("manager", "/checks")).data.tasks;
  const proposal = rows.find((t) => t.title === "Review site proposal");
  check(
    "ADMIN without manager grant creates a suggestion",
    proposal.assignee_user_id === null &&
      proposal.proposed_assignee_user_id === "journey_staff" &&
      proposal.status === "PENDING_ASSIGNMENT",
  );
  await a.goto(base + "/waiting");
  await a
    .getByRole("button", { name: "Review site proposal", exact: true })
    .waitFor();
  await chooseOption(a.getByLabel("My work scope", { exact: true }), "CREATED");
  await a
    .getByRole("button", { name: "Review site proposal", exact: true })
    .waitFor();
  check("created-by-me includes pending proposal");
  check(
    "pending tasks do not masquerade as completion controls",
    (await a
      .getByRole("button", {
        name: "Complete Review site proposal",
        exact: true,
      })
      .count()) === 0,
  );
  await m.goto(base + "/projects/journey_project/tasks");
  await m.getByRole("button", { name: "Add task", exact: true }).click();
  await m
    .getByRole("button", { name: "Review site proposal", exact: true })
    .click();
  await m.getByRole("dialog").getByRole("button", {name:"Review assignment",exact:true}).click();
  await m.getByLabel("Assign to", { exact: true }).waitFor();
  await m.getByRole("button", { name: "Save change", exact: true }).click();
  await s.reload();
  await s
    .getByRole("button", { name: "Complete Review site proposal", exact: true })
    .waitFor();
  check("manager confirmation makes task appear for assignee");
  await api("manager", `/api/tasks/${proposal.id}`, {
    action: "ASSIGN",
    assigneeUserId: "journey_staff",
    dueDate: "2026-12-05",
    expectedRevision: 2,
  });
  await s
    .getByRole("button", { name: "Complete Review site proposal", exact: true })
    .click();
  await s
    .getByRole("alert")
    .filter({ hasText: "modified concurrently" })
    .waitFor();
  await s
    .getByRole("button", { name: "Complete Review site proposal", exact: true })
    .waitFor();
  check("failed completion rolls back and preserves task");
  await s
    .getByRole("button", { name: "Complete Review site proposal", exact: true })
    .click();
  await s
    .getByRole("button", { name: "Reopen Review site proposal", exact: true })
    .waitFor();
  check(
    "retry completion succeeds without dialog",
    (await s.getByRole("dialog").count()) === 0,
  );
  await s.getByRole("button", { name: "Add task", exact: true }).click();
  await s.getByLabel("Task name", { exact: true }).fill("Private sketch notes");
  await s.getByRole("button", { name: "Create task", exact: true }).click();
  await s
    .getByRole("button", { name: "Complete Private sketch notes", exact: true })
    .click();
  await s
    .getByRole("button", { name: "Reopen Private sketch notes", exact: true })
    .click();
  await s
    .getByRole("button", { name: "Complete Private sketch notes", exact: true })
    .waitFor();
  check("private tasks create, complete and reopen inline");
  check(
    "private task stays out of manager scope",
    !(await api("manager", "/api/my-tasks")).data.items.some(
      (t) => t.title === "Private sketch notes",
    ),
  );
  const parent = (
    await api("manager", "/api/projects/journey_project/tasks", {
      title: "Review package",
      proposedAssigneeId: "journey_staff",
    })
  ).data;
  await api("manager", "/api/projects/journey_project/tasks", {
    title: "Check section",
    parentTaskId: parent.id,
    proposedAssigneeId: "journey_staff",
  });
  await s.reload();
  await s
    .getByRole("button", { name: "Complete Review package", exact: true })
    .click();
  await s.getByRole("alert").filter({ hasText: "all subtasks" }).waitFor();
  check(
    "unfinished subtasks block completion with an actionable error",
    (await api("staff", `/api/tasks/${parent.id}`)).data.task.status === "TODO",
  );
  for (const theme of ["dark", "light"])
    for (const width of [1440, 768, 390]) {
      const review = await pageFor("admin", theme, width),
        p = review.p;
      await p.goto(base + "/projects/journey_project/tasks");
      await p.getByRole("button", { name: "Add task", exact: true }).click();
      await p.getByLabel("Suggested assignee", { exact: true }).waitFor();
      await p.waitForFunction(() => {
        const select = document.querySelector(
          '[data-studio-select][aria-label="Suggested assignee"]',
        );
        return select && !select.disabled;
      });
      await p.evaluate(() => document.fonts.ready);
      check(
        `${theme} composer at ${width} has no page overflow`,
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await p.screenshot({
        path: `${out}/${theme}-composer-${width}.png`,
        fullPage: true,
      });
      await p.goto(base + "/waiting");
      await p
        .getByRole("button", { name: "Review site proposal", exact: true })
        .waitFor();
      check(`${theme} created work at ${width} remains visible`);
      await p.screenshot({
        path: `${out}/${theme}-my-work-${width}.png`,
        fullPage: true,
      });
    }
  const client = await api("client", `/api/tasks/${task.id}`);
  check("external identity cannot access task history", client.status === 403);
  await api("manager", "/revoke", {});
  check(
    "membership revocation removes shared work",
    (await api("staff", "/api/my-tasks")).data.items.every(
      (t) => t.scope === "PERSONAL",
    ),
  );
  await api("manager", "/no-people", {});
  await a.goto(base + "/projects/journey_project/tasks");
  await a.getByRole("button", { name: "Add task", exact: true }).click();
  await a.getByText("No eligible project members.", { exact: false }).waitFor();
  check("no eligible members is explained without an empty popup");
  await fs.writeFile(out + "/results.json", JSON.stringify(results, null, 2));
  console.log(
    JSON.stringify({
      passed: results.length,
      failures: 0,
      backend: "real canonical services in workerd and migrated local D1",
    }),
  );
} catch (e) {
  for (const [i, c] of contexts.entries())
    for (const p of c.pages()) {
      await p.screenshot({ path: `${out}/failure-${i}.png`, fullPage: true });
      await fs.writeFile(
        `${out}/failure-${i}.txt`,
        await p.locator("body").innerText(),
      );
    }
  throw e;
} finally {
  await browser.close();
}
