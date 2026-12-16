/** Isolated local Playwright → workerd → migrated D1. No hosted users or writes. */
import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";

const base = process.env.BASE_URL || "http://localhost:3021";
const bridge = process.env.PORTFOLIO_BRIDGE || "http://localhost:3035";
for (const url of [base, bridge])
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url))
    throw new Error("Only localhost fixtures are supported");
const out = ".private/portfolio-browser";
await fs.mkdir(out, { recursive: true });
const id = "journey_project";
const title = "Review courtyard planting";
const results = [];
const errors = [];
const check = (name, passed = true) => {
  assert.ok(passed, name);
  results.push(name);
  console.log(name);
};
async function api(actor, path, body, method = body ? "POST" : "GET") {
  const res = await fetch(bridge, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ actor, path, body, method }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${path} failed: ${data.error}`);
  return data;
}

await api("manager", "/seed", {});
const update = { action: "project-category", projectId: id };
await api("staff", "/api/workspace", { ...update, category: null });
await api(
  "staff",
  "/api/preferences/appearance",
  { theme: "dark", celebrations: "off" },
  "PUT",
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  let fail = false;
  let draftId;
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (fail && url.pathname.endsWith("/progress")) {
      fail = false;
      await route.fulfill({
        status: 503,
        json: { error: "Progress temporarily unavailable" },
      });
      return;
    }
    if (draftId && url.pathname === "/api/projects")
      url.searchParams.set("portfolioDraft", draftId);
    const data = await api(
      draftId ? "admin" : "staff",
      url.pathname + url.search,
      req.postDataJSON() || {},
      req.method(),
    );
    await route.fulfill({ json: data });
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const progress = page.getByRole("region", {
    name: "Project progress",
    exact: true,
  });
  await page.goto(base + "/overview");
  await progress.getByText(/No tasks to count/).waitFor();
  check(
    "An empty project explains the count instead of showing a zero dashboard",
  );
  await page.goto(base + "/projects");
  await button("Add category to Courtyard House").click();
  await page.getByLabel("Category name").fill("Residential");
  await page.getByRole("radio", { name: "Coral" }).check();
  await button("Save category").click();
  await button("Edit category for Courtyard House, Residential").waitFor();
  await page.reload();
  await button("Edit category for Courtyard House, Residential").waitFor();
  check(
    "Category survives page reload and changes the project mark",
    (await page.locator('article [data-color="3"]').count()) === 1,
  );
  for (const actor of ["manager", "client"]) {
    const { projects } = await api(actor, "/api/projects");
    check(
      actor + " cannot read someone else's category",
      projects.length === 1 && !("category" in projects[0]),
    );
  }
  await button("Filters").click();
  await page
    .getByLabel("Project category", { exact: true })
    .selectOption("residential");
  await page.keyboard.press("Escape");
  await button("Clear filters").waitFor();
  check("Category filter can be applied and cleared");
  await button("Clear filters").click();
  await page.getByLabel("Search projects").fill("residential");
  await button("Edit category for Courtyard House, Residential").waitFor();
  check("Category names are searchable");
  await page.screenshot({ path: out + "/projects.png", fullPage: true });
  await api("manager", "/api/projects/" + id + "/tasks", {
    title,
    proposedAssigneeId: "journey_staff",
  });
  await page.goto(base + "/overview");
  await progress.getByText("0%", { exact: true }).waitFor();
  await page.getByText(/Residential · JOURNEY/).waitFor();
  check("Home shows the saved category and counts a new task");
  await button("Complete " + title).click();
  await progress.getByText("100%", { exact: true }).waitFor();
  await page.getByText("1/1 done", { exact: true }).waitFor();
  check("One click refreshes both Home counts and the selected project");
  await api("manager", "/api/projects/" + id + "/tasks", {
    title: "Revise planting plan",
    proposedAssigneeId: "journey_staff",
  });
  await button("Refresh project progress").click();
  await progress.getByText("50%", { exact: true }).waitFor();
  check("Refresh sees new work added by the project manager");
  await page.screenshot({ path: out + "/home.png", fullPage: true });
  fail = true;
  await button("Refresh project progress").click();
  await page.getByText("Progress temporarily unavailable").waitFor();
  await page.getByRole("button", { name: /retry|try again/i }).click();
  await progress.getByText("50%", { exact: true }).waitFor();
  check("Progress recovers from a failed read");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/projects/" + id + "/progress");
  await progress.getByText("50%", { exact: true }).waitFor();
  check(
    "Project progress agrees with Home at phone width",
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.goto(base + "/projects");
  await button("Edit category for Courtyard House, Residential").click();
  check(
    "Category editor fits on a phone",
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.screenshot({ path: out + "/editor.png" });
  await button("Remove category").click();
  await button("Add category to Courtyard House").waitFor();
  check(
    "Removing the category changes only that preference",
    !("category" in (await api("staff", "/api/projects")).projects[0]),
  );
  // A new draft used to mask the progress of older projects on Home.
  const draft = await api("admin", "/api/projects", {
    name: "Alpine Pavilion",
    managerUserId: "journey_manager",
    requestKey: "portfolio-home-draft",
  });
  draftId = draft.projectId;
  assert.ok(draftId);
  await api("admin", "/api/workspace", {
    ...update,
    projectId: draftId,
    category: { name: "Studios", color: "teal" },
  });
  await api("admin", "/api/workspace", {
    ...update,
    category: { name: "Homes", color: "sky" },
  });
  await page.goto(base + "/overview");
  await progress.getByText("50%", { exact: true }).waitFor();
  const track = page.getByRole("combobox", { name: "Track project" });
  check(
    "A new empty draft does not hide existing work",
    (await track.inputValue()) === id,
  );
  await track.selectOption(draftId);
  await progress.getByText(/No tasks to count/).waitFor();
  check("The selected draft shows its own empty state");
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto(base + "/projects");
  await button("List").click();
  await page.locator("article").first().getByText("Alpine Pavilion").waitFor();
  await button("Filters").click();
  await page.getByLabel("Sort projects").selectOption("category");
  await page.keyboard.press("Escape");
  await page.locator("article").first().getByText("Courtyard House").waitFor();
  check("Sorting by category changes the list order");
  await button("Edit category for Alpine Pavilion, Studios").click();
  await button("Homes").click();
  await button("Save category").click();
  await button("Edit category for Alpine Pavilion, Homes").waitFor();
  check(
    "Choosing an existing category also reuses its color",
    (await page.locator('article [data-color="1"]').count()) === 2,
  );
  check("No browser errors", errors.length === 0);
  await fs.writeFile(
    out + "/results.json",
    JSON.stringify({ passed: results.length, results }, null, 2),
  );
} finally {
  await browser.close();
}
