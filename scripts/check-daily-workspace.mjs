import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.BASE_URL || "http://localhost:3021",
  bridge = "http://localhost:3035",
  out = ".private/daily-browser";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base))
  throw new Error("Browser fixtures require localhost");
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
const browser = await chromium.launch({ headless: true }),
  results = [];
const check = (name, value = true) => {
  assert.ok(value, name);
  results.push({ name, passed: true });
  console.log(name);
};
async function pageFor(actor, theme = "dark", width = 1440) {
  const c = await browser.newContext({
    viewport: { width, height: 1000 },
    colorScheme: theme,
  });
  const p = await c.newPage();
  p.on("pageerror", (e) => {
    throw e;
  });
  await api(
    actor,
    "/api/preferences/appearance",
    { theme, celebrations: "full" },
    "PUT",
  );
  await p.route("**/api/**", async (r) => {
    const u = new URL(r.request().url());
    const d = await api(
      actor,
      u.pathname + u.search,
      r.request().postDataJSON() || {},
      r.request().method(),
    );
    await r.fulfill({ status: d.status, json: d.data });
  });
  return p;
}
try {
  const m = await pageFor("manager");
  await m.goto(base + "/waiting");
  await m.getByRole("button", { name: "Add task", exact: true }).click();
  const title = m.getByLabel("Task name", { exact: true });
  await title.press("Enter");
  check(
    "Empty task titles keep focus without a native validation tooltip",
    (await title.evaluate(
      (input) =>
        input === document.activeElement &&
        !input.validationMessage &&
        input.getAttribute("aria-required") === "true",
    )) &&
      (await m
        .getByRole("button", { name: "Create task", exact: true })
        .isDisabled()),
  );
  await m.getByRole("button", { name: "Set due date to tomorrow" }).click();
  const tomorrow = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kolkata",
  }).format(Date.now() + 86400000);
  check(
    "Tomorrow uses the studio calendar",
    (await m.getByLabel("New task due date", { exact: true }).inputValue()) ===
      tomorrow,
  );
  await m.getByRole("button", { name: "More options", exact: true }).click();
  await m
    .getByLabel("Task template", { exact: true })
    .selectOption("Site visit");
  check(
    "Template title and real checklist are previewed in the task editor",
    (await title.inputValue()) === "Weekly site review" &&
      (await m
        .getByText("Review site observations", { exact: true })
        .isVisible()),
  );
  await title.fill("Daily project task");
  await m.getByLabel("Task template", { exact: true }).selectOption("");
  check(
    "Changing the template keeps a custom title",
    (await title.inputValue()) === "Daily project task",
  );
  await m
    .getByRole("button", { name: "Close More options", exact: true })
    .click();
  const picker = m.getByLabel("New task project", { exact: true });
  if (
    await picker.evaluate(
      (el) => getComputedStyle(el).appearance === "base-select",
    )
  ) {
    await picker.click();
    await m.locator("select:open").waitFor();
    await m.keyboard.press("Escape");
    await m.locator("select:open").waitFor({ state: "hidden" });
    check(
      "Escape only closes the open project picker",
      (await title.isVisible()) &&
        !(await m.locator("dialog[open]").count()) &&
        (await title.inputValue()) === "Daily project task",
    );
  }
  await m
    .getByLabel("New task project", { exact: true })
    .selectOption("journey_project");
  await m
    .getByLabel("New task assignee", { exact: true })
    .selectOption("journey_staff");
  await m.getByLabel("Task name", { exact: true }).fill("Daily project task");
  await m.getByLabel("New task due date", { exact: true }).fill("2026-12-05");
  await m.getByRole("button", { name: "Create task", exact: true }).click();
  await m
    .getByRole("button", { name: "Daily project task", exact: true })
    .waitFor();
  check(
    "My Tasks creates a canonical assigned project task",
    (await api("staff", "/api/my-tasks")).data.items.some(
      (t) => t.title === "Daily project task" && t.scope === "PROJECT",
    ),
  );
  check(
    "Project choice remains selected after creation",
    (await m.getByLabel("New task project", { exact: true }).inputValue()) ===
      "journey_project",
  );
  const editLabel = "Edit assignee for Daily project task";
  await m.getByRole("button", { name: editLabel, exact: true }).click();
  const menu = m.getByRole("dialog", { name: editLabel, exact: true });
  await menu.getByLabel("Priority", { exact: true }).selectOption("HIGH");
  await menu.getByRole("button", { name: "Save change", exact: true }).click();
  await menu.waitFor({ state: "hidden" });
  check(
    "Manager can change priority in the assignment menu without losing the assignee",
    (await api("manager", "/checks")).data.tasks.some(
      (t) =>
        t.title === "Daily project task" &&
        t.priority === "HIGH" &&
        t.assignee_user_id === "journey_staff",
    ),
  );
  await m
    .getByRole("button", { name: "Daily project task", exact: true })
    .click();
  const dialog = m.getByRole("dialog");
  await dialog.getByText("Courtyard House", { exact: true }).waitFor();
  check("Task details identify the current project");
  await dialog.getByLabel("New subtask", { exact: true }).fill("Daily child");
  await dialog
    .getByLabel("New task due date", { exact: true })
    .fill("2026-12-05");
  await dialog
    .getByRole("button", { name: "More options", exact: true })
    .click();
  await m
    .getByLabel("New task description", { exact: true })
    .fill("Review the courtyard dimensions");
  await m.keyboard.press("Escape");
  await m.waitForFunction(
    () => document.activeElement?.getAttribute("data-state") === "closed",
  );
  check(
    "Optional subtask fields work inside the modal and Escape restores focus",
    await dialog
      .getByRole("button", { name: "More options", exact: true })
      .evaluate((el) => el === document.activeElement),
  );
  await dialog
    .getByRole("button", { name: "Add subtask", exact: true })
    .click();
  await dialog
    .getByRole("link", { name: "Daily child", exact: true })
    .waitFor();
  check(
    "Subtask default assignment is visible and persisted",
    (await api("manager", "/checks")).data.tasks.some(
      (t) =>
        t.title === "Daily child" && t.assignee_user_id === "journey_staff",
    ),
  );
  await dialog
    .getByRole("button", { name: "Complete Daily child", exact: true })
    .click();
  await dialog.getByText("1 of 1 complete", { exact: true }).waitFor();
  check("Child completes directly and parent progress refreshes");
  await dialog.locator("[data-celebration]").waitFor();
  check(
    "The completed child is celebrated inside the active dialog",
    (await dialog.locator("[data-celebration]").innerText()).includes(
      "Daily child",
    ),
  );
  await m.screenshot({ path: out + "/subtask-completion.png" });
  await dialog
    .getByRole("button", { name: "Close dialog", exact: true })
    .click();
  await m
    .getByRole("button", { name: "Complete Daily project task", exact: true })
    .click();
  await m
    .getByRole("button", { name: "Reopen Daily project task", exact: true })
    .waitFor();
  check("Parent completion stays one click after child completion");
  for (const e of (await api("staff", "/api/celebrations")).data.events)
    await api("staff", "/api/celebrations/claim", { id: e.id });
  await m.goto(base + "/projects/journey_project/tasks");
  await m.getByRole("button", { name: "Daily child", exact: true }).waitFor();
  check(
    "Project list places children beneath their parent",
    await m.evaluate(() => {
      const parent = document.querySelector(
        'button[aria-label="Daily project task"]',
      );
      const child = document.querySelector('button[aria-label="Daily child"]');
      return !!(
        parent.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING
      );
    }),
  );
  await m.getByRole("tab", { name: "Board", exact: true }).click();
  const parentCard = m.locator("article").filter({
    has: m.getByRole("button", { name: "Daily project task", exact: true }),
  });
  await parentCard
    .getByRole("button", { name: "Daily child", exact: true })
    .waitFor();
  check("Board keeps child work within its parent card");
  await parentCard
    .getByRole("button", { name: "Daily child", exact: true })
    .click();
  await m
    .getByRole("button", { name: "Back to parent task", exact: true })
    .click();
  await m
    .getByRole("dialog", { name: "Daily project task", exact: true })
    .waitFor();
  check("Opening a child includes a direct return to its parent");
  await m.getByRole("button", { name: "Close dialog", exact: true }).click();
  await api("manager", "/api/my-tasks", {
    title: "Duplicate site survey",
    priority: "URGENT",
    checklist: ["Private note"],
  });
  await m.goto(base + "/waiting");
  await m.getByRole("tab", { name: "List", exact: true }).click();
  await m
    .getByRole("button", { name: "Duplicate site survey", exact: true })
    .click();
  await dialog
    .getByLabel("Target project", { exact: true })
    .selectOption("journey_project");
  await dialog.getByText(/checklist and subtasks stay private/).waitFor();
  await dialog
    .getByRole("button", { name: "Move to project", exact: true })
    .click();
  await dialog.getByText("Courtyard House", { exact: true }).waitFor();
  const moved = (await api("manager", "/checks")).data.tasks.filter(
    (t) => t.title === "Duplicate site survey",
  );
  check(
    "Moving a private task opens one shared task with the project visible",
    moved.length === 1 &&
      moved[0].status === "PENDING_ASSIGNMENT" &&
      !(await dialog.getByText("Private note", { exact: true }).count()),
  );
  await dialog
    .getByLabel("Move to or update", { exact: true })
    .selectOption("CANCEL");
  await dialog.getByLabel("Reason", { exact: true }).fill("Duplicate request");
  await dialog
    .getByRole("button", { name: "Cancel task", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await m
    .getByText("Task cancelled. Its history is saved.", { exact: true })
    .waitFor();
  const cancelled = (await api("manager", "/api/tasks/" + moved[0].id)).data;
  check(
    "A manager cancels unassigned work and preserves the reason",
    cancelled.task.status === "CANCELLED" &&
      cancelled.events.some(
        (e) =>
          e.event_type === "TASK_CANCELLED" && e.reason === "Duplicate request",
      ),
  );
  const s = await pageFor("staff");
  await s.goto(base + "/waiting");
  await s.getByRole("button", { name: "Add task", exact: true }).click();
  await s.getByLabel("Task name", { exact: true }).fill("Private daily task");
  await s.getByRole("button", { name: "Create task", exact: true }).click();
  await s
    .getByRole("button", { name: "Complete Private daily task", exact: true })
    .click();
  await s.locator("[data-celebration]").waitFor();
  check(
    "Actual private completion produces a rendered celebration through persisted event and claim",
    await s
      .locator("[data-celebration]")
      .innerText()
      .then((t) => t.includes("Task completed")),
  );
  await s.screenshot({ path: out + "/private-completion.png" });
  const privateEvents = (await api("staff", "/api/celebrations")).data.events;
  check(
    "Rendered private completion event is consumed",
    !privateEvents.some((e) => e.projectName === "Private task"),
  );
  await s.locator("canvas").waitFor({ timeout: 1600 });
  check(
    "First full-motion completion renders animated particle pixels",
    await s.locator("canvas").evaluate((c) => {
      const data = c
        .getContext("2d")
        .getImageData(0, 0, c.width, c.height).data;
      return data.some((v, i) => i % 4 === 3 && v > 0);
    }),
  );
  check(
    "The completion accent stays anchored to its confirmation",
    await s.locator("[data-celebration] canvas").evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const mark = el.parentElement.getBoundingClientRect();
      return (
        rect.width <= 140 &&
        Math.abs(rect.left + rect.width / 2 - (mark.left + mark.width / 2)) <
          1 &&
        getComputedStyle(el).pointerEvents === "none"
      );
    }),
  );
  await s.screenshot({ path: out + "/actual-particles.png" });
  await s
    .getByRole("button", { name: "Private daily task", exact: true })
    .click();
  await s
    .getByRole("dialog")
    .getByText("Task actions", { exact: true })
    .click();
  await s.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (url) => {
          window.copied = url;
        },
      },
    }),
  );
  await s.getByRole("button", { name: "Copy task link", exact: true }).click();
  await s
    .getByText("Link copied. This task stays private.", { exact: true })
    .waitFor();
  check(
    "Private task link only contains its task ID",
    await s.evaluate(() => {
      const link = new URL(window.copied);
      return (
        link.pathname === "/waiting" &&
        !!link.searchParams.get("personalTaskId") &&
        [...link.searchParams.keys()].length === 1
      );
    }),
  );
  await s.getByRole("button", { name: "Move to Trash", exact: true }).click();
  // Repository confirmation dialog uses the shared accessible feedback provider.
  await s.getByRole("button", { name: "Confirm", exact: true }).click();
  // The menu and task panel can both be present during the exit animation.
  for (const name of ["Task actions", "Private daily task"]) {
    await s.getByRole("dialog", { name, exact: true }).waitFor({ state: "hidden" });
  }
  await s.getByRole("dialog").waitFor({ state: "hidden" });
  check(
    "Task can move to recoverable Trash",
    !(await api("staff", "/api/my-tasks")).data.items.some(
      (t) => t.title === "Private daily task",
    ),
  );
  await s.goto(base + "/trash");
  await s.getByRole("button", { name: "Restore", exact: true }).click();
  await s.getByText("No tasks in Trash.", { exact: true }).waitFor();
  check(
    "Trash restores original task state",
    (await api("staff", "/api/my-tasks")).data.items.some(
      (t) => t.title === "Private daily task" && t.status === "COMPLETED",
    ),
  );
  await s.goto(base + "/profile");
  await s
    .getByLabel("Display name", { exact: true })
    .fill("Fictional designer");
  await s.getByRole("button", { name: "Save profile", exact: true }).click();
  await s.getByText("Profile saved", { exact: true }).waitFor();
  await s.reload();
  await s.waitForFunction(
    () =>
      document.querySelector('input[maxlength="100"]')?.value ===
      "Fictional designer",
  );
  check(
    "Profile name survives reload",
    (await s.getByLabel("Display name", { exact: true }).inputValue()) ===
      "Fictional designer",
  );
  await s.getByLabel("Celebrations", { exact: true }).selectOption("off");
  await s.goto(base + "/waiting");
  await s.getByRole("button", { name: "Add task", exact: true }).click();
  await s.getByLabel("Task name", { exact: true }).fill("Silent private task");
  await s.getByRole("button", { name: "Create task", exact: true }).click();
  await s
    .getByRole("button", { name: "Complete Silent private task", exact: true })
    .click();
  await s
    .getByRole("button", { name: "Reopen Silent private task", exact: true })
    .waitFor();
  await s.waitForTimeout(1100);
  check(
    "Off completes real work without consuming or displaying a celebration",
    (await s.locator("[data-celebration],canvas").count()) === 0 &&
      (await api("staff", "/api/celebrations")).data.events.length === 0,
  );
  await s.goto(base + "/profile");
  await s.getByLabel("Celebrations", { exact: true }).selectOption("reduced");
  await s.goto(base + "/waiting");
  await s.getByRole("button", { name: "Add task", exact: true }).click();
  await s.getByLabel("Task name", { exact: true }).fill("Quiet private task");
  await s.getByRole("button", { name: "Create task", exact: true }).click();
  await s
    .getByRole("button", { name: "Complete Quiet private task", exact: true })
    .click();
  await s.locator("[data-celebration]").waitFor();
  check(
    "Reduced real completion renders a quiet confirmation without particles",
    (await s.locator("canvas").count()) === 0,
  );
  for (const actor of ["manager", "admin"]) {
    const p = await pageFor(actor);
    await p.goto(base + "/waiting");
    await p.getByRole("button", { name: "Add task", exact: true }).click();
    const title = "Check gate " + actor;
    const taskName = p.getByLabel("Task name", { exact: true });
    const member = p.getByLabel(
      actor === "manager" ? "New task assignee" : "Suggested assignee",
      { exact: true },
    );
    const project = p.getByLabel("New task project", { exact: true });
    const date = p.getByLabel("New task due date", { exact: true });
    await taskName.fill(title);
    await project.selectOption("journey_project");
    await member.selectOption("journey_staff");
    await date.fill("2026-12-20");
    if (actor === "manager") {
      await taskName.press("Control+Enter");
      await p.keyboard.press("Control+Enter");
    } else {
      await p
        .getByRole("button", { name: "Request & add another", exact: true })
        .click();
    }
    await p.waitForFunction(
      () =>
        document.activeElement?.getAttribute("aria-label") === "Task name" &&
        !document.activeElement.value,
    );
    const tasks = (await api("manager", "/checks")).data.tasks.filter(
      (t) => t.title === title,
    );
    check(
      actor +
        " rapid entry creates only one task using role-specific authority",
      tasks.length === 1 &&
        (actor === "manager"
          ? tasks[0].assignee_user_id === "journey_staff"
          : tasks[0].status === "PENDING_ASSIGNMENT" &&
            !tasks[0].assignee_user_id &&
            tasks[0].proposed_assignee_user_id === "journey_staff"),
    );
    check(
      actor + " rapid entry keeps the project and starts a fresh draft",
      (await taskName.inputValue()) === "" &&
        (await member.inputValue()) === "" &&
        (await date.inputValue()) === "" &&
        (await project.inputValue()) === "journey_project" &&
        (await taskName.evaluate((el) => document.activeElement === el)),
    );
    await p.context().close();
  }
  const a = await pageFor("admin");
  await a.goto(base + "/projects/new");
  await a.getByLabel("Project name", { exact: true }).fill("Daily new studio");
  await a
    .getByLabel("Project manager", { exact: true })
    .selectOption("journey_manager");
  await a.getByRole("button", { name: "Create project", exact: true }).click();
  await a.waitForURL(/\/projects\/[^/]+\/tasks/);
  check(
    "Two-field project creation opens Tasks with setup still pending",
    (await api("admin", "/draft-checks")).data.projects.some(
      (p) =>
        p.status === "DRAFT" &&
        !p.main_client_user_id &&
        p.manager_user_id === "journey_manager",
    ),
  );
  for (const theme of ["dark", "light"])
    for (const width of [1440, 768, 390]) {
      const p = await pageFor("manager", theme, width);
      await p.goto(base + "/waiting");
      await p.getByRole("button", { name: "Add task", exact: true }).click();
      await p.getByLabel("New task project", { exact: true }).waitFor();
      await p.evaluate(() => document.fonts.ready);
      check(
        `${theme} ${width} composer has no page overflow`,
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await p
        .getByRole("button", { name: "More options", exact: true })
        .click();
      await p.getByLabel("New task description", { exact: true }).waitFor();
      check(
        `${theme} ${width} optional fields are bounded`,
        await p.getByLabel("New task description", { exact: true }).isVisible(),
      );
      await p.waitForTimeout(250);
      await p.screenshot({ path: `${out}/${theme}-${width}.png` });
      await p
        .getByRole("button", { name: "Close More options", exact: true })
        .click();
    }
  await fs.writeFile(out + "/results.json", JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ passed: results.length }));
} catch (e) {
  for (const [i, c] of browser.contexts().entries())
    for (const p of c.pages()) {
      await p.screenshot({ path: `${out}/failure-${i}.png` }).catch(() => {});
      await fs
        .writeFile(
          `${out}/failure-${i}.txt`,
          await p.locator("body").innerText(),
        )
        .catch(() => {});
    }
  throw e;
} finally {
  await browser.close();
}
