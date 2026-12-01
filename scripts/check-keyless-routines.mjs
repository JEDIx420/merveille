/** Compiled UI + canonical D1 services. Fictional identities are localhost-only. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const base = process.env.BASE_URL || "http://localhost:3021";
const bridge = process.env.SERVICE_BRIDGE || "http://localhost:3035";
for (const value of [base, bridge]) {
  const u = new URL(value);
  if (u.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(u.hostname))
    throw new Error("Fictional routines journey requires localhost");
}
const out = process.env.BROWSER_OUTPUT || ".private/keyless-routines-browser";
await fs.mkdir(out, { recursive: true });
async function api(actor, path, body, method = body ? "POST" : "GET") {
  const response = await fetch(bridge, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actor, path, body, method }),
  });
  return { status: response.status, data: await response.json() };
}
const results = [], errors = [], runRequests = [];
function check(name, value = true) {
  assert.ok(value, name);
  results.push({ name, passed: true });
  console.log(name);
}
assert.equal((await api("manager", "/seed", {})).status, 200);
assert.equal((await api("manager", "/seed-routines", {})).status, 200);
const browser = await chromium.launch({ headless: true });
let manager, loseNextRunResponse = false, providerRequests = 0;
async function pageFor(actor, theme = "dark", width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, colorScheme: theme });
  await context.addInitScript((theme) => localStorage.setItem("merveille-appearance", JSON.stringify({ theme, celebrations: "off" })), theme);
  await api(actor, "/api/preferences/appearance", { theme, celebrations: "off" }, "PUT");
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/api/**", async (route) => {
    const request = route.request(), u = new URL(request.url());
    const body = request.postData() ? request.postDataJSON() : undefined;
    if (u.pathname === "/api/automation-drafts") providerRequests++;
    const response = await api(actor, u.pathname + u.search, body, request.method());
    if (u.pathname === "/api/automations" && body?.operation === "run_now") {
      runRequests.push(body);
      if (loseNextRunResponse && response.status === 200) {
        loseNextRunResponse = false;
        await route.fulfill({ status: 503, json: { error: "Fictional lost response. Retry this preview safely." } });
        return;
      }
    }
    await route.fulfill({ status: response.status, json: response.data });
  });
  return page;
}
const routineName = "Fictional keyless site review";
const taskTitle = "Review fictional courtyard measurements";
const savedRules = () => api("manager", "/api/automations");
const privateTasks = async () => (await api("manager", "/api/my-tasks")).data.items.filter((item) => item.scope === "PERSONAL" && item.title === taskTitle);
const cardFor = (page) => page.locator("article").filter({ has: page.getByRole("heading", { name: routineName, exact: true }) });

try {
  manager = await pageFor("manager");
  await manager.goto(base + "/waiting/automations");
  await manager.getByText("No AI key needed", { exact: true }).waitFor();
  await manager.getByRole("button", { name: "Create rule", exact: true }).click();
  await manager.getByRole("button", { name: /^Weekly site review/ }).click();
  let dialog = manager.getByRole("dialog", { name: "Create a rule", exact: true });
  await dialog.getByLabel("Rule name", { exact: true }).fill(routineName);
  await dialog.getByLabel("Task title", { exact: true }).fill(taskTitle);
  await dialog.getByLabel("Due in days", { exact: true }).fill("2");
  check("Keyless builder keeps scheduled publication unavailable", await dialog.getByRole("button", { name: "Publish rule", exact: true }).isDisabled());
  await dialog.getByRole("button", { name: "Test rule", exact: true }).click();
  await dialog.getByText("Preview: 1 matching samples", { exact: true }).waitFor();
  check("Canonical simulation creates neither a rule nor a private task", (await savedRules()).data.rules.length === 0 && (await privateTasks()).length === 0);
  await dialog.getByRole("button", { name: "Save draft", exact: true }).click();
  await cardFor(manager).getByText("Ready to run manually", { exact: true }).waitFor();
  let persisted = (await savedRules()).data;
  let rule = persisted.rules.find((row) => row.name === routineName);
  check("Save persists the exact private task routine without AI", rule?.definition.actions[0].title === taskTitle && rule.definition.actions[0].dueDays === 2 && rule.owner_id === "journey_manager" && rule.project_id === null);
  check("Save never publishes or schedules the rule", rule.state === "DRAFT" && rule.published_revision === null && rule.next_run_at === null && persisted.runs.length === 0);
  await manager.reload();
  await cardFor(manager).getByRole("button", { name: "Run now", exact: true }).waitFor();
  check("Saved routine survives a full page reload");
  await cardFor(manager).getByRole("button", { name: "Edit", exact: true }).click();
  dialog = manager.getByRole("dialog", { name: "Edit rule", exact: true });
  check("Reloaded builder retains title and due offset", await dialog.getByLabel("Task title", { exact: true }).inputValue() === taskTitle && await dialog.getByLabel("Due in days", { exact: true }).inputValue() === "2");
  await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();

  await cardFor(manager).getByRole("button", { name: "Run now", exact: true }).click();
  dialog = manager.getByRole("dialog", { name: "Create private tasks now?", exact: true });
  await dialog.getByText(taskTitle, { exact: true }).waitFor();
  check("Run now previews the precise count and task before any effect", (await dialog.innerText()).includes("creates 1 private task") && (await dialog.locator("ol li").count()) === 1 && /Due \d/.test(await dialog.innerText()) && (await privateTasks()).length === 0);
  await manager.screenshot({ path: `${out}/dark-run-preview.png`, fullPage: true, animations: "disabled" });
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  check("Cancel leaves tasks and activity unchanged", (await privateTasks()).length === 0 && (await savedRules()).data.runs.length === 0);
  await cardFor(manager).getByRole("button", { name: "Run now", exact: true }).click();
  dialog = manager.getByRole("dialog", { name: "Create private tasks now?", exact: true });
  loseNextRunResponse = true;
  await dialog.getByRole("button", { name: "Create private tasks", exact: true }).click();
  await dialog.getByRole("alert").filter({ hasText: "Fictional lost response" }).waitFor();
  check("A lost response leaves the same preview available for retry", await dialog.getByRole("button", { name: "Create private tasks", exact: true }).isEnabled() && (await privateTasks()).length === 1);
  await dialog.getByRole("button", { name: "Create private tasks", exact: true }).click();
  const result = manager.getByRole("status", { name: "Manual routine result", exact: true });
  await result.getByText("1 private task created", { exact: true }).waitFor();
  check("Retry reuses the original request key", runRequests.length === 2 && runRequests[0].requestKey === runRequests[1].requestKey);
  const created = await privateTasks();
  persisted = (await savedRules()).data;
  const run = persisted.runs.find((row) => row.rule_id === rule.id);
  check("Canonical retry creates exactly one task and one successful receipt", created.length === 1 && persisted.runs.filter((row) => row.rule_id === rule.id).length === 1 && run.status === "OK");
  const taskDetail = (await api("manager", `/api/workspace?personalTaskId=${encodeURIComponent(created[0].id)}`)).data;
  check("Manual task uses the real private owner and open task state", created[0].status === "TODO" && taskDetail.task.owner_user_id === "journey_manager");
  check("Run receipt records manual execution without scheduled activation", run.source_key.startsWith("manual:") && run.detail.includes("No schedule was enabled") && persisted.rules[0].state === "DRAFT" && persisted.rules[0].next_run_at === null);
  check("Result links to the canonical private task", (await result.getByRole("link").getAttribute("href")) === `/waiting?personalTaskId=${encodeURIComponent(created[0].id)}`);
  await result.getByRole("link").click();
  dialog = manager.getByRole("dialog", { name: taskTitle, exact: true });
  await dialog.waitFor();
  await dialog.locator("p").filter({ hasText: `Created from your routine “${routineName}”.` }).waitFor();
  check("Receipt link opens the saved task with its routine context");
  await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
  await manager.reload();
  await manager.getByRole("heading", { name: "Recent activity", exact: true }).waitFor();
  await manager.getByText("Manual run: created 1 private task. No schedule was enabled.", { exact: true }).waitFor();
  check("Successful activity survives page reload and names its mode", await manager.getByText(/Run now · Completed/).isVisible());
  await manager.screenshot({ path: `${out}/dark-saved-activity.png`, fullPage: true, animations: "disabled" });

  await cardFor(manager).getByRole("button", { name: "Pause", exact: true }).click();
  await cardFor(manager).getByText("Paused", { exact: true }).waitFor();
  check("Pause removes Run now while preserving the existing task", await cardFor(manager).getByRole("button", { name: "Run now", exact: true }).count() === 0 && (await privateTasks()).length === 1);
  await manager.reload();
  await cardFor(manager).getByRole("button", { name: "Edit & resume", exact: true }).waitFor();
  rule = (await savedRules()).data.rules.find((row) => row.name === routineName);
  check("Paused state persists after reload", rule.state === "PAUSED");
  const blocked = await api("manager", "/api/automations", { operation: "run_now", id: rule.id, expectedRevision: rule.revision, requestKey: "fictional_paused_attempt" });
  check("Canonical paused guard prevents a forged manual execution", blocked.status === 403 && (await privateTasks()).length === 1);
  await cardFor(manager).getByRole("button", { name: "Edit & resume", exact: true }).click();
  dialog = manager.getByRole("dialog", { name: "Edit rule", exact: true });
  await dialog.getByRole("button", { name: "Save & resume manual use", exact: true }).click();
  await cardFor(manager).getByRole("button", { name: "Run now", exact: true }).waitFor();
  check("Explicit resume restores manual use without making a schedule", (await savedRules()).data.rules[0].state === "DRAFT" && (await savedRules()).data.rules[0].published_revision === null);

  await manager.getByRole("button", { name: "Create rule", exact: true }).click();
  dialog = manager.getByRole("dialog", { name: "Create a rule", exact: true });
  await dialog.getByRole("button", { name: "Describe a rule", exact: true }).click();
  await dialog.getByRole("heading", { name: "AI drafting is optional", exact: true }).waitFor();
  check("Disconnected Gemini shows the working keyless path", await dialog.getByLabel("Text sent to Gemini", { exact: true }).count() === 0 && await dialog.getByRole("button", { name: "Continue without AI", exact: true }).isVisible());
  await dialog.getByRole("button", { name: "Continue without AI", exact: true }).click();
  check("Continue without AI opens an editable builder", await dialog.getByLabel("Rule name", { exact: true }).isVisible());
  await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();

  const staff = await pageFor("staff", "light", 390);
  await staff.goto(base + "/waiting/automations");
  await staff.getByRole("button", { name: "Create rule", exact: true }).waitFor();
  check("Another member cannot see the private rule or run history", await cardFor(staff).count() === 0 && (await api("staff", "/api/automations")).data.runs.length === 0);
  check("Another member cannot open the created private task", (await api("staff", `/api/workspace?personalTaskId=${encodeURIComponent(created[0].id)}`)).status === 403);
  check("The keyless journey makes no AI drafting requests", providerRequests === 0);
  check("Light mobile routines fit the viewport", await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await staff.screenshot({ path: `${out}/light-mobile-routines.png`, fullPage: true, animations: "disabled" });
  check("No browser runtime errors", errors.length === 0);
  await fs.writeFile(`${out}/results.json`, JSON.stringify({ base, bridge, checks: results.length, results }, null, 2));
  console.log(`${results.length} keyless routine browser checks passed`);
} catch (error) {
  if (manager) await manager.screenshot({ path: `${out}/failure.png`, fullPage: true }).catch(() => {});
  await fs.writeFile(`${out}/failure.json`, JSON.stringify({ error: String(error), errors, results }, null, 2));
  throw error;
} finally {
  await browser.close();
}
