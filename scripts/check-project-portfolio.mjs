import { chooseOption } from "./studio-picker.mjs";
/** Isolated local Playwright → workerd → migrated D1. No hosted users or writes. */
import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";

const base = process.env.BASE_URL || "http://localhost:3021";
const bridge = process.env.PORTFOLIO_BRIDGE || "http://localhost:3035";
for (const url of [base, bridge])
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url))
    throw new Error("Only localhost fixtures are supported");
const out = process.env.BROWSER_OUTPUT || ".private/portfolio-browser";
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
  const summary = page.getByRole("region", { name: "Portfolio overview" });
  const quick = (name) => summary.getByRole("button", {name});
  await quick(/No open tasks.*1/).click();
  check("A project with no work appears in No open tasks",
    await page.locator("article").count() === 1);
  await quick(/All projects/).click();
  await button("Add category to Courtyard House").click();
  await page.getByLabel("Category name").fill("Residential");
  const palette = page.getByRole("dialog", { name: "Project category" });
  const swatches = palette.getByRole("radio");
  check("All sixteen named choices are available", await swatches.count() === 16);
  await page.getByRole("radio", { name: "Coral" }).check();
  await page.screenshot({ path: out + "/palette.png", animations: "disabled" });
  await button("Save category").click();
  await button("Edit category for Courtyard House, Residential").waitFor();
  await page.reload();
  await button("Edit category for Courtyard House, Residential").waitFor();
  check(
    "Category survives page reload and changes the project mark",
    (await page.locator('article span[aria-hidden="true"][data-project-tone="coral"]').count()) === 1,
  );
  for (const actor of ["manager", "client"]) {
    const { projects } = await api(actor, "/api/projects");
    check(
      actor + " cannot read someone else's category",
      projects.length === 1 && !("category" in projects[0]),
    );
  }
  await button("Filters").click();
  await chooseOption(page
    .getByLabel("Project category", { exact: true }), "residential");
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
  const history = progress.getByRole("group", { name: "Choose a week" });
  check("History starts with eight real weekly buckets", (await history.getByRole("button").count()) === 8);
  await button("4 weeks").click();
  check("The four-week view shows the latest four buckets", (await history.getByRole("button").count()) === 4);
  await history.getByRole("button").last().click();
  check("Choosing a week reveals its exact interval and event count", await progress.getByText(/ – .* · 1 completion$/).isVisible());
  await button("8 weeks").click();
  check("Changing range clears the selected week", (await history.getByRole("button", {pressed:true}).count())===0);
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
  await palette.getByRole("radio", { name: "Coral" }).press("ArrowLeft");
  check("Arrow keys change both selection and live project mark",
    await palette.getByRole("radio", {name:"Orchard"}).isChecked()
    && await palette.locator('span[aria-hidden="true"][data-project-tone="orchard"]').isVisible());
  await page.screenshot({ path: out + "/editor.png", animations:"disabled" });
  await button("Save category").click();
  await palette.waitFor({state:"hidden"});
  await page.reload();
  await button("Edit category for Courtyard House, Residential").waitFor();
  check("Recoloring an existing category survives reload",
    await page.locator('article button[data-project-tone="orchard"]').isVisible());
  await page.goto(base + "/overview");
  await progress.waitFor();
  await page.screenshot({path:out+"/mobile-home.png", animations:"disabled"});
  await page.getByText(/Residential · JOURNEY/).waitFor();
  check("Home uses the saved color",
    await page.locator('a span[data-project-tone="orchard"]').isVisible());
  await page.goto(base + "/projects");
  await button("Edit category for Courtyard House, Residential").click();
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
    (await track.getAttribute("value")) === id,
  );
  await chooseOption(track, draftId);
  await progress.getByText(/No tasks to count/).waitFor();
  check("The selected draft shows its own empty state");
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto(base + "/projects");
  await button("List").click();
  await page.locator("article").first().getByText("Alpine Pavilion").waitFor();
  await button("Filters").click();
  await chooseOption(page.getByLabel("Sort projects"), "category");
  await page.keyboard.press("Escape");
  await page.locator("article").first().getByText("Courtyard House").waitFor();
  check("Sorting by category changes the list order");
  await button("Edit category for Alpine Pavilion, Studios").click();
  await button("Homes").click();
  await button("Save category").click();
  await button("Edit category for Alpine Pavilion, Homes").waitFor();
  check(
    "Choosing an existing category also reuses its color",
    (await page.locator('article span[aria-hidden="true"][data-project-tone="sky"]').count()) === 2,
  );
  await button("Edit category for Alpine Pavilion, Homes").click();
  await palette.getByRole("radio", {name:"Dusk"}).check();
  await button("Save category").click();
  await palette.waitFor({state:"hidden"});
  check("A shared name does not recolor a second project",
    await page.locator('article button[data-project-tone="dusk"]').count() === 1
    && await page.locator('article button[data-project-tone="sky"]').count() === 1);
  check("Portfolio progress counts project tasks across the visible team projects",
    await summary.getByText("1 of 2 tasks complete", {exact:true}).isVisible());
  await quick(/Setup pending.*1/).click();
  check("Setup pending isolates the new draft",
    await page.locator("article").count()===1 && (await page.locator("article").innerText()).includes("Alpine Pavilion"));
  await quick(/No deadline.*1/).click();
  check("No deadline isolates open work without a confirmed date",
    await page.locator("article").count()===1 && (await page.locator("article").innerText()).includes("Courtyard House"));
  await button("Cards").click();
  check("Changing project layout retains the active portfolio filter",await page.locator("article").count()===1);
  await button("Clear filters").click();
  await button("Filters").click();
  await chooseOption(page.getByLabel("Project stage"), {label:"Design Development"});
  await page.keyboard.press("Escape");
  check("The stage filter narrows both the roll-up and project cards",
    await quick(/All projects.*1/).isVisible() && await page.locator("article").count()===1);
  await button("Clear filters").click();
  await api("admin", "/api/projects/"+id+"/tasks", {
    title:"Review an earlier date", proposedAssigneeId:"journey_staff", proposedDueDate:"2020-01-01",
  });
  await page.reload();
  await quick(/No deadline.*1/).waitFor();
  check("An old requested date leaves the overdue count at zero",await quick(/Overdue.*0/).isDisabled());
  await api("manager", "/api/projects/"+id+"/tasks", {
    title:"Confirm cladding thickness", proposedAssigneeId:"journey_staff", proposedDueDate:"2020-01-01",
  });
  await page.reload();
  await quick(/Overdue.*1/).waitFor();
  await page.screenshot({path:out+"/team-overview.png",fullPage:true,animations:"disabled"});
  await quick(/Overdue.*1/).click();
  check("Overdue finds the project with a confirmed past deadline",
    await page.locator("article").count()===1 && (await page.locator("article").innerText()).includes("Overdue since"));
  await page.setViewportSize({width:390,height:844});
  await button("Board").click();
  check("Phone portfolio filters retain their state without horizontal overflow",
    await page.locator("article").count()===1 && await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.screenshot({path:out+"/team-phone.png",fullPage:true,animations:"disabled"});
  check("No browser errors", errors.length === 0);
  await fs.writeFile(
    out + "/results.json",
    JSON.stringify({ passed: results.length, results }, null, 2),
  );
} finally {
  await browser.close();
}
