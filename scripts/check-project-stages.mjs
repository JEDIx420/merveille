import { chooseOption } from "./studio-picker.mjs";
/** Browser -> canonical project-planning/task services -> isolated local workerd D1. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.BASE_URL || "http://localhost:3021",
  bridge = process.env.SERVICE_BRIDGE || "http://localhost:3035";
for (const value of [base, bridge]) {
  const u = new URL(value);
  if (u.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(u.hostname))
    throw new Error("Fictional planning journey requires localhost");
}
const out = process.env.BROWSER_OUTPUT || ".private/project-stages-browser";
await fs.mkdir(out, { recursive: true });
async function api(actor, path, body, method = body ? "POST" : "GET") {
  const r = await fetch(bridge, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actor, path, body, method }),
  });
  return { status: r.status, data: await r.json() };
}
const results = [],
  errors = [],
  contexts = [];
const check = (name, v = true) => {
  assert.ok(v, name);
  results.push({ name, passed: true });
  console.log(name);
};
const plan = async () => (await api("manager", "/api/projects/journey_project/planning")).data;
async function until(fn) {
  for (let i = 0; i < 50; i++) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Canonical planning state did not settle");
}
const browser = await chromium.launch({ headless: true });
async function pageFor(actor, theme = "dark", width = 1440) {
  const c = await browser.newContext({ viewport: { width, height: 1000 }, colorScheme: theme });
  contexts.push(c);
  await c.addInitScript(
    (theme) =>
      localStorage.setItem("merveille-appearance", JSON.stringify({ theme, celebrations: "off" })),
    theme,
  );
  await api(actor, "/api/preferences/appearance", { theme, celebrations: "off" }, "PUT");
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/**", async (r) => {
    const u = new URL(r.request().url()),
      body = r.request().postData() ? r.request().postDataJSON() : undefined;
    const response = await api(actor, u.pathname + u.search, body, r.request().method());
    await r.fulfill({ status: response.status, json: response.data });
  });
  return p;
}
try {
  assert.equal((await api("manager", "/seed", {})).status, 200);
  const manager = await pageFor("manager");
  manager.setDefaultTimeout(6000);
  const path = "/api/projects/journey_project";
  const current = await api("manager", path);
  assert.equal(current.status, 200);
  const seed = await api("manager", path, {
    action: "SAVE_STAGES",
    expectedRevision: current.data.project.revision,
    currentIndex: 0,
    stages: [{ name: "Site survey" }, { name: "Detailing" }],
  });
  assert.equal(seed.status, 200, JSON.stringify(seed.data));
  await manager.goto(base + "/projects/journey_project/overview#project-stages");
  await manager.getByRole("button", { name: "Edit stages" }).click();
  const dialog = manager.getByRole("dialog", { name: "Edit project stages" });
  await dialog.getByRole("button", { name: "Add stage", exact: true }).click();
  await dialog.getByLabel("Stage 3 name").fill("Client walkthrough");
  await dialog.getByLabel("Move stage 3 up").click();
  await chooseOption(dialog.getByLabel("Current stage", { exact: true }), {
    label: "Client walkthrough",
  });
  await manager.screenshot({ path: out + "/stage-editor.png" });
  await dialog.getByRole("button", { name: "Save stages" }).click();
  await manager.getByText("Project stages updated.", { exact: true }).first().waitFor();
  const loaded = await plan();
  assert.equal(loaded.currentStage, "Client walkthrough");
  assert.deepEqual(
    loaded.stages.map((s) => s.name),
    ["Site survey", "Client walkthrough", "Detailing"],
  );
  check(
    "Custom order and current stage persisted without completing other stages",
    loaded.stages.every((s) => s.status === "PENDING"),
  );
  await manager.getByRole("link", { name: "Tasks by stage" }).click();
  await manager.getByRole("button", { name: "Add task to Site survey" }).click();
  const compose = manager.getByRole("dialog", { name: "Add task · Site survey" });
  await compose.getByLabel("Task name", { exact: true }).fill("Check bench dimensions");
  await compose.getByRole("button", { name: "Create task", exact: true }).click();
  await until(async () => (await plan()).tasks.some((t) => t.stage_id === loaded.stages[0].id));
  await compose.getByRole("button", { name: "Close dialog" }).click();
  await chooseOption(manager.getByLabel("Move Check bench dimensions to stage"), { label: "Detailing" });
  await until(async () => (await plan()).tasks.some((t) => t.stage_id === loaded.stages[2].id));
  await manager.reload();
  await manager
    .getByRole("region", { name: "Detailing", exact: true })
    .getByRole("button", { name: "Check bench dimensions", exact: true })
    .waitFor();
  check("Manager creates and moves a task between project stages, retained after reload");
  for (const width of [1440, 390, 320]) {
    await manager.setViewportSize({ width, height: 960 });
    const region = manager.getByRole("region", { name: "Tasks by stage", exact: true });
    await region.waitFor();
    await manager.screenshot({ path: out + "/stages-" + width + ".png", fullPage: true });
    check(
      "No horizontal overflow at " + width,
      await region.evaluate(
        (e) =>
          e.scrollWidth <= e.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
  }
  const staff = await pageFor("staff", "light", 390);
  await staff.goto(manager.url());
  await staff.getByRole("button", { name: "Check bench dimensions", exact: true }).waitFor();
  check(
    "Team sees task, manager controls absent",
    !(await staff.getByLabel("Move Check bench dimensions to stage").count()) &&
      !(await staff.getByRole("button", { name: "Add task to Site survey" }).count()),
  );
  check(
    "Client cannot read internal stages and task plan",
    (await api("client", path + "/planning")).status === 403,
  );
  assert.deepEqual(errors, []);
} catch (e) {
  await contexts[0]?.pages()[0]?.screenshot({ path: out + "/error.png", fullPage: true });
  throw e;
} finally {
  await browser.close();
}
