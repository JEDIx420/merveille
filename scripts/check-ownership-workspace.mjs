import { chooseOption } from "./studio-picker.mjs";
/** Local browser → canonical services in disposable workerd/D1. Never uses a hosted identity. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const base = process.env.BASE_URL || "http://localhost:3021";
const bridge = "http://localhost:3035";
const out = ".private/ownership-browser";
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(base)) throw new Error("Fictional browser identities are local-only.");
await fs.mkdir(out, { recursive: true });
async function api(actor, path, body, method = body ? "POST" : "GET") {
  const response = await fetch(bridge, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actor, path, body, method }),
  });
  return { status: response.status, data: await response.json() };
}
function check(name, value = true, evidence) {
  assert.ok(value, name);
  results.push({ name, passed: true, ...(evidence === undefined ? {} : { evidence }) });
  console.log(name);
}
function row(page, title) {
  return page.locator("[data-child]").filter({ has: page.getByRole("button", { name: title, exact: true }) });
}
const browser = await chromium.launch({ headless: true });
const results = [], errors = [], contexts = [];
async function pageFor(actor, { theme = "dark", width = 1440, level = "off", reducedMotion = "no-preference" } = {}) {
  const response = await api(actor, "/api/preferences/appearance", { theme, celebrations: level }, "PUT");
  assert.equal(response.status, 200, "appearance writes use the real local service");
  const context = await browser.newContext({ viewport: { width, height: 1000 }, colorScheme: theme, reducedMotion });
  contexts.push(context);
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/**", async route => {
    const request = route.request(), url = new URL(request.url());
    const response = await api(actor, url.pathname + url.search, request.postDataJSON() || {}, request.method());
    await route.fulfill({ status: response.status, json: response.data });
  });
  return page;
}
async function waitForMotion(page, level) {
  await page.waitForFunction(value => document.documentElement.dataset.motion === value, level);
}
async function openDisplay(page) {
  await page.getByRole("button", { name: "Display", exact: true }).click();
  await page.getByLabel("Group tasks", { exact: true }).waitFor();
}
async function closeDisplay(page) {
  await page.getByRole("button", { name: "Close Display", exact: true }).click();
  await page.getByLabel("Group tasks", { exact: true }).waitFor({ state: "hidden" });
}
try {
  assert.equal((await api("manager", "/seed", {})).status, 200);
  // Keep every screenshot fictional, including the requested recipient's visible name.
  assert.equal((await api("staff", "/api/profile", { name: "Julia Fictional" }, "PUT")).status, 200);
  const a = await pageFor("admin"), title = "Review courtyard ownership";
  await a.goto(base + "/waiting");
  await a.getByRole("button", { name: "Add task", exact: true }).click();
  await chooseOption(a.getByLabel("New task project", { exact: true }), "journey_project");
  await chooseOption(a.getByLabel("Suggested assignee", { exact: true }), "journey_staff");
  await a.getByLabel("Task name", { exact: true }).fill(title);
  await a.getByLabel("New task due date", { exact: true }).fill("2026-12-08");
  await a.getByRole("button", { name: "More options", exact: true }).click();
  await chooseOption(a.getByLabel("New task priority", { exact: true }), "HIGH");
  await a.getByRole("button", { name: "Close More options", exact: true }).click();
  await a.getByRole("button", { name: "Request assignment", exact: true }).click();
  await row(a, title).waitFor();
  const created = (await api("admin", "/checks")).data.tasks.find(task => task.title === title);
  check("ADMIN request preserves selected person, date and High priority in canonical D1", !!created && created.assignee_user_id === null && created.proposed_assignee_user_id === "journey_staff" && created.proposed_due_date === "2026-12-08" && created.priority === "HIGH");
  const requestedText = await row(a, title).innerText();
  check("Creator row shows requested person and date without generic Unassigned", requestedText.includes("Julia Fictional") && requestedText.includes("8 Dec 2026") && requestedText.includes("Awaiting confirmation") && !/\bunassigned\b/i.test(requestedText));
  check("Creation receipt explains manager confirmation", (await a.getByRole("status").allTextContents()).some(text => text.includes("Requested for Julia Fictional") && text.includes("Awaiting manager confirmation")));
  check("Consecutive task creation retains selected person", await a.getByLabel("Suggested assignee", { exact: true }).getAttribute("value") === "journey_staff");
  await a.reload();
  await row(a, title).waitFor();
  check("Requested ownership survives a browser reload", (await row(a, title).innerText()).includes("Julia Fictional"));
  check("Ordinary task rows hide bulk-selection checkboxes until Select tasks is chosen", await a.getByLabel(`Select task ${title}`, {exact:true}).count() === 0);
  await a.screenshot({ path: out + "/request-visible-dark.png", fullPage: true });

  const s = await pageFor("staff");
  await s.goto(base + "/waiting");
  await row(s, title).waitFor();
  check("Requested recipient sees incoming work in My work", (await row(s, title).innerText()).includes("Awaiting confirmation"));
  check("Incoming request cannot be completed before manager confirmation", await s.getByRole("button", { name: `Complete ${title}`, exact: true }).count() === 0);
  check("Requested recipient does not receive official Assigned scope early", !(await api("staff", "/api/my-tasks?scope=ASSIGNED")).data.items.some(task => task.id === created.id));

  const denied = await api("admin", `/api/tasks/${created.id}`, {action:"ASSIGN",assigneeUserId:"journey_staff",dueDate:"2026-12-08",expectedRevision:created.revision});
  check("ADMIN-only account cannot silently confirm its own assignment request", denied.status===403 && (await api("admin", `/api/tasks/${created.id}`)).data.task.status==="PENDING_ASSIGNMENT");
  const m = await pageFor("manager");
  await m.goto(base + "/waiting");
  await m.getByRole("button", { name: /^Needs review \(/ }).click();
  await row(m, title).waitFor();
  check("Manager Review queue includes work proposed by somebody else", (await row(m, title).innerText()).includes("Julia Fictional"));
  await row(m, title).getByRole("button", { name: "Review assignment", exact: true }).click();
  const dialog = m.getByRole("dialog", { name: title, exact: true });
  await dialog.getByLabel("Assign to", { exact: true }).waitFor();
  const actionForm = dialog.locator("form").filter({ has: m.getByLabel("Move to or update", { exact: true }) });
  check("Manager review is prefilled with the originally requested person and date", await dialog.getByLabel("Assign to", { exact: true }).getAttribute("value") === "journey_staff" && await actionForm.getByLabel("Due date", { exact: true }).inputValue() === "2026-12-08");
  await dialog.getByRole("button", { name: "Save change", exact: true }).click();
  await dialog.getByLabel("Assign to", { exact: true }).waitFor({ state: "hidden" });
  const confirmed = (await api("manager", `/api/tasks/${created.id}`)).data.task;
  check("Manager confirmation produces official assignment without discarding priority", confirmed.assignee_user_id === "journey_staff" && confirmed.effective_due_date === "2026-12-08" && confirmed.priority === "HIGH" && confirmed.status === "TODO");
  await dialog.getByRole("button", { name: "Close dialog", exact: true }).click();
  await a.reload();
  await row(a, title).waitFor();
  const officialText = await row(a, title).innerText();
  check("Creator sees official ownership after reload", officialText.includes("Julia Fictional") && officialText.includes("To do") && !officialText.includes("Awaiting confirmation"));
  await s.reload();
  await s.getByRole("button", { name: `Complete ${title}`, exact: true }).waitFor();
  check("Official assignee can complete the task after confirmation", await s.getByRole("button", { name: `Complete ${title}`, exact: true }).isEnabled());

  // Seed only extra work through the same canonical service; no direct database mutation.
  await api("admin", "/api/my-tasks", { title: "Low priority review", priority: "LOW" });
  await api("admin", "/api/my-tasks", { title: "Urgent drawing follow-up", priority: "URGENT" });
  await a.reload();
  await row(a, "Urgent drawing follow-up").waitFor();
  await a.getByRole("button", { name: /^Filters(?: \(\d+\))?$/ }).click();
  await chooseOption(a.getByLabel("Filter task priority", { exact: true }), "HIGH");
  await a.keyboard.press("Escape");
  await row(a, "Low priority review").waitFor({ state: "hidden" });
  check("Priority filtering narrows the visible canonical work", await row(a, title).isVisible() && await row(a, "Urgent drawing follow-up").count() === 0);
  // Clear through the explicit filter surface so this also checks the filter control remains reachable.
  await a.getByRole("button", { name: /^Filters(?: \(\d+\))?$/ }).click();
  await chooseOption(a.getByLabel("Filter task priority", { exact: true }), "");
  await a.keyboard.press("Escape");
  await openDisplay(a);
  await chooseOption(a.getByLabel("Sort tasks", { exact: true }), "PRIORITY");
  await closeDisplay(a);
  await row(a, "Low priority review").waitFor();
  const ordered = await a.locator('[data-child] button[aria-description]').allTextContents();
  check("Display sorts Urgent ahead of High and Low", ordered.findIndex(text => text.includes("Urgent drawing follow-up")) < ordered.findIndex(text => text.includes(title)) && ordered.findIndex(text => text.includes(title)) < ordered.findIndex(text => text.includes("Low priority review")));
  await openDisplay(a);
  await chooseOption(a.getByLabel("Group tasks", { exact: true }), "PRIORITY");
  await closeDisplay(a);
  const highGroup = a.getByRole("button", { name: /^high\s*1$/i });
  await highGroup.click();
  await row(a, title).waitFor({ state: "hidden" });
  check("Groups collapse without changing task state", await highGroup.getAttribute("aria-expanded") === "false" && (await api("admin", `/api/tasks/${created.id}`)).data.task.status === "TODO");
  await highGroup.click();
  await row(a, title).waitFor();
  await a.screenshot({ path: out + "/priority-groups-dark.png", fullPage: true });
  await openDisplay(a);
  await chooseOption(a.getByLabel("Group tasks", { exact: true }), "NONE");
  await closeDisplay(a);

  if (await a.getByRole("button",{name:"Select tasks",exact:true}).count()) await a.getByRole("button",{name:"Select tasks",exact:true}).click();
  await a.getByLabel("Select task Low priority review", { exact: true }).check();
  await a.getByLabel("Search tasks", {exact:true}).fill("Review courtyard ownership");
  await row(a,"Low priority review").waitFor({state:"hidden"});
  await a.getByRole("button",{name:"Complete selected",exact:true}).waitFor({state:"hidden"});
  await a.getByLabel("Search tasks",{exact:true}).fill("");
  await row(a,"Low priority review").waitFor();
  await a.getByRole("button",{name:"Select tasks",exact:true}).click();
  await a.waitForFunction(() => !document.querySelector('input[aria-label="Select task Low priority review"]')?.checked);
  check("Filtering away a selected task clears selection and cannot bulk-complete hidden work", !await a.getByLabel("Select task Low priority review",{exact:true}).isChecked() && await a.getByRole("button",{name:"Complete selected",exact:true}).count()===0);
  await a.getByLabel("Select task Low priority review", { exact: true }).check();
  await a.getByLabel("Select task Urgent drawing follow-up", { exact: true }).check();
  await a.getByRole("button", { name: "Complete selected", exact: true }).click();
  await a.getByRole("button", { name: "Reopen Low priority review", exact: true }).waitFor();
  await a.getByRole("button", { name: "Reopen Urgent drawing follow-up", exact: true }).waitFor();
  const privateRows = (await api("admin", "/api/my-tasks")).data.items;
  check("Multi-select completes both owned private tasks through guarded services", ["Low priority review", "Urgent drawing follow-up"].every(title => privateRows.some(task => task.title === title && task.status === "COMPLETED")));
  if (await a.getByRole("button",{name:"Select tasks",exact:true}).count()) await a.getByRole("button",{name:"Select tasks",exact:true}).click();
  await a.getByLabel("Select task Low priority review", { exact: true }).check();
  await a.getByLabel("Select task Urgent drawing follow-up", { exact: true }).check();
  await a.getByRole("button", { name: "Move selected to Trash", exact: true }).click();
  await a.getByRole("button", { name: "Confirm", exact: true }).click();
  await row(a, "Low priority review").waitFor({ state: "hidden" });
  check("Multi-select Trash removes both owned tasks from active work", (await api("admin", "/api/tasks/trash")).data.items.length === 2 && !(await api("admin", "/api/my-tasks")).data.items.some(task => ["Low priority review", "Urgent drawing follow-up"].includes(task.title)));
  await a.goto(base + "/trash");
  for (const name of ["Low priority review", "Urgent drawing follow-up"]) {
    const item = a.locator("article").filter({ has: a.getByText(name, { exact: true }) });
    await item.getByRole("button", { name: "Restore", exact: true }).click();
    await item.waitFor({ state: "hidden" });
  }
  const restoredRows = (await api("admin", "/api/my-tasks")).data.items;
  check("Bulk-removed tasks restore with their original completed state", ["Low priority review", "Urgent drawing follow-up"].every(title => restoredRows.find(task => task.title === title)?.status === "COMPLETED") && (await api("admin", "/api/tasks/trash")).data.items.length === 0);

  await a.goto(base + "/waiting");
  await a.getByRole("heading", { name: "My Tasks", exact: true }).click();
  await a.keyboard.press("n");
  check("N focuses task creation when outside an editor", await a.getByLabel("Task name", { exact: true }).evaluate(input => input === document.activeElement));
  await a.getByLabel("Search tasks", { exact: true }).fill("word");
  await a.keyboard.press("n");
  check("N stays literal while typing in search", await a.getByLabel("Search tasks", { exact: true }).inputValue() === "wordn");
  await a.getByLabel("Search tasks", { exact: true }).fill("");
  await a.getByRole("heading", { name: "My Tasks", exact: true }).click();
  await a.keyboard.press("/");
  check("Slash focuses task search outside editors", await a.getByLabel("Search tasks", { exact: true }).evaluate(input => input === document.activeElement));

  for (const level of ["full", "reduced", "off"]) {
    const p = await pageFor("manager", { level });
    await p.goto(base + "/waiting");
    await waitForMotion(p, level);
    await p.getByRole("button", { name: "Add task", exact: true }).click();
    const durations = await p.getByLabel("Task name", { exact: true }).evaluate(input => getComputedStyle(input).transitionDuration.split(",").map(value => parseFloat(value) * (value.trim().endsWith("ms") ? 1 : 1000)));
    check(`${level} interface motion matches its persisted preference`, level === "full" ? durations.some(ms => ms > 20) : durations.every(ms => ms <= 1), { transitionMs: durations });
  }
  const reducedDevice = await pageFor("manager", { level: "full", reducedMotion: "reduce" });
  await reducedDevice.goto(base + "/waiting");
  await waitForMotion(reducedDevice, "full");
  await reducedDevice.getByRole("button", { name: "Add task", exact: true }).click();
  check("Device reduced motion overrides Full visual effects", await reducedDevice.getByLabel("Task name", { exact: true }).evaluate(input => getComputedStyle(input).transitionDuration.split(",").every(value => parseFloat(value) === 0)));
  for (const theme of ["dark", "light"]) for (const width of [1440, 390]) {
    const p = await pageFor("staff", { theme, width, level: "off" });
    await p.goto(base + "/waiting");
    await row(p, title).waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.waitForFunction(value => document.documentElement.dataset.theme === value, theme);
    await p.waitForFunction(() => document.getAnimations().every(animation => animation.playState !== "running"));
    const canvasColor=await p.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    const expectedCanvas = width < 1024
      ? { light: "rgb(247, 247, 249)", dark: "rgb(25, 25, 27)" }
      : { light: "rgb(255, 255, 255)", dark: "rgb(25, 25, 25)" };
    check(`${theme} final canvas uses the intended theme at ${width}`, canvasColor === expectedCanvas[theme], {canvasColor});
    const textColors = await p.evaluate(() => ({html:getComputedStyle(document.documentElement).color, body:getComputedStyle(document.body).color, heading:getComputedStyle(document.querySelector("h1")).color}));
    check(`${theme} heading and inherited text use readable theme colors at ${width}`, textColors.heading === (theme === "light" ? "rgb(32, 32, 33)" : "rgb(245, 245, 245)") && textColors.html===textColors.body && textColors.body===textColors.heading, textColors);
    if (width===390) check(`${theme} mobile rows retain visible person and task state`, await row(p,title).getByText("Julia Fictional",{exact:true}).isVisible() && await row(p,title).getByText("To do",{exact:true}).isVisible());
    check(`${theme} ownership workspace at ${width} has no page overflow`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await p.screenshot({ path: `${out}/${theme}-ownership-${width}.png`, fullPage: true });
  }
  check("No browser JavaScript errors across ownership journeys", errors.length === 0, errors);
  await fs.writeFile(out + "/results.json", JSON.stringify({ backend: "canonical services in disposable local workerd/D1", results, errors }, null, 2));
  console.log(JSON.stringify({ passed: results.length, failures: 0 }));
} catch (error) {
  for (const [i, context] of contexts.entries()) for (const page of context.pages()) {
    await page.screenshot({ path: `${out}/failure-${i}.png`, fullPage: true }).catch(() => {});
    await fs.writeFile(`${out}/failure-${i}.txt`, await page.locator("body").innerText()).catch(() => {});
  }
  await fs.writeFile(out + "/failed-results.json", JSON.stringify({ results, errors, failure: String(error) }, null, 2));
  throw error;
} finally { await browser.close(); }
