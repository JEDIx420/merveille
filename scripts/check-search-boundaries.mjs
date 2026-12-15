/** Canonical local identity/project reads; never injects a hosted identity. */
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.BASE_URL || "http://localhost:3021", bridge = "http://localhost:3035", out = ".private/search-boundaries-browser";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base)) throw new Error("Browser fixtures require localhost");
await fs.mkdir(out, { recursive: true });
const results = [], errors = [];
const check = (name, value = true) => { assert.ok(value, name); results.push({ name, passed: true }); };
async function api(actor, path, body, method = body ? "POST" : "GET") {
  const r = await fetch(bridge, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ actor, path, body, method }) });
  return { status: r.status, data: await r.json() };
}
await api("manager", "/seed", {});
const browser = await chromium.launch({ headless: true });
try {
  for (const actor of ["client", "staff"]) {
    const projects = (await api(actor, "/api/projects")).data.projects;
    const project = projects.find(p => p.id === "journey_project");
    assert.ok(project);
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(e.message));
    let searching = false, internalTaskReads = 0;
    await page.route("**/api/**", async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname + url.search;
      if (searching && url.pathname === `/api/projects/${project.id}/tasks`) {
        internalTaskReads++;
        return route.fulfill({ status: actor === "client" ? 403 : 503, json: { error: "Task results temporarily unavailable" } });
      }
      const response = await api(actor, path, req.postDataJSON() || {}, req.method());
      return route.fulfill({ status: response.status, json: response.data });
    });
    await page.goto(`${base}/projects/${project.id}/${actor === "client" ? "overview" : "tasks"}`);
    if (actor === "staff") await page.getByRole("heading", { name: "No tasks in this view", exact: true }).waitFor();
    await page.getByRole("button", { name: /^Find anything/ }).filter({ visible: true }).waitFor().catch(async error => {
      await fs.writeFile(`${out}/${actor}-failure.txt`, await page.locator("body").innerText());
      await page.screenshot({ path: `${out}/${actor}-failure.png`, fullPage: true });
      throw error;
    });
    searching = true;
    await page.getByRole("button", { name: /^Find anything/ }).filter({ visible: true }).click();
    const dialog = page.getByRole("dialog", { name: "Find your work", exact: true });
    await dialog.getByRole("button", { name: new RegExp(project.name) }).waitFor();
    check(`${actor}: permitted project results remain usable`);
    if (actor === "client") {
      check("Client project search skips the internal task endpoint", internalTaskReads === 0);
      check("Client search does not promise internal project tasks", !(await dialog.innerText()).includes("this project's tasks"));
    } else {
      check("Failed task search preserves available projects and explains the partial result", internalTaskReads === 1 && await dialog.getByRole("alert").isVisible());
    }
    await page.keyboard.press("Escape");
    check(`${actor}: search closes without navigation or mutation`, await dialog.count() === 0);
    await context.close();
  }
  check("Search boundary checks have no JavaScript errors", errors.length === 0);
  console.log(JSON.stringify({ passed: results.length }));
} finally {
  await browser.close();
  await fs.writeFile(`${out}/results.json`, JSON.stringify({ results, errors }, null, 2));
}
