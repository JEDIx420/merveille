import { chooseOption } from "./studio-picker.mjs";
/** Interactive UI checks with fictional, localhost-only API responses. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
const base = process.env.BASE_URL || "http://localhost:3021";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+\/?$/.test(base))
  throw new Error("This check only supports localhost.");
const out = process.env.BROWSER_OUTPUT || ".private/studio-refresh";
await fs.mkdir(out, { recursive: true });
const project = {
  id: "local_courtyard",
  code: "A-14",
  name: "Courtyard House",
  status: "ACTIVE",
  stage: "Design Development",
  is_archived: 0,
};
const person = {
  id: "local_lead",
  orgId: "local_org",
  name: "Mia Roy",
  email: "mia@example.invalid",
  role: "MANAGER",
  roles: ["ADMIN"],
  intakeAccess: true,
  projectMemberships: [
    { projectId: project.id, projectRole: "MANAGER", roles: ["MANAGER"] },
  ],
};
const actions = {
  start: true,
  complete: true,
  assign: true,
  deadline: true,
  edit: true,
  trash: true,
};
const date = new Date().toISOString().slice(0, 10);
const titles = [
  "Review site survey",
  "Review stair detail",
  "Check tile samples",
  "Coordinate roof levels",
  "Walk the site",
  "Check glazing schedule",
  "Set out kitchen",
  "Collect site photos",
  "Draft client update",
  "Check HVAC route",
  "Compare atrium finishes",
  "Review entrance lighting",
];
const projects = [
  project,
  ...Array.from({ length: 15 }, (_, i) => ({
    ...project,
    id: "other_" + i,
    name: "Review site survey " + i,
  })),
];
const errors = [],
  results = [];
const browser = await chromium.launch({ headless: true });
const btn = (within, name) => within.getByRole("button", { name, exact: true });
function check(name, pass, details) {
  console.log(name, details || "");
  assert.ok(pass, name);
  results.push({ name, pass: true, details });
}
async function run(width, height, theme) {
  const tag = theme + "-" + width,
    mobile = width < 700,
    motion = theme === "dark" ? "full" : mobile ? "off" : "reduced",
    deviceReduced = width === 1366 && theme === "dark",
    expectSlide = motion === "full" && !deviceReduced;
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: theme,
    hasTouch: mobile,
    reducedMotion: deviceReduced ? "reduce" : "no-preference",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  let savedViews = [];
  const labels = {},
    items = [
      ...titles,
      ...Array.from({ length: 25 }, (_, i) => "Permit drawing " + (i + 1)),
    ].map((title, i) => ({
      title,
      id: "task_" + i,
      projectId: project.id,
      projectName: project.name,
      scope: "PROJECT",
      assigneeId: person.id,
      assigneeName: person.name,
      dueDate: date,
      priority: i < titles.length ? "MEDIUM" : "HIGH",
      status: "TODO",
      revision: 1,
      allowedActions:
        i === titles.length + 1
          ? { ...actions, complete: false, trash: false }
          : actions,
    }));
  const projectTask = (t) => ({
    ...t,
    project_id: project.id,
    effective_due_date: t.dueDate,
    assignee_name: t.assigneeName,
    assignee_user_id: t.assigneeId,
    studio_labels: JSON.stringify(labels[t.id] || []),
  });
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    let data = { ok: true };
    if (path === "/api/session") data = { principal: person };
    else if (path === "/api/preferences/appearance")
      data = { theme, celebrations: motion };
    else if (path === "/api/celebrations") data = { events: [] };
    else if (path === "/api/workspace") data = { view: "LIST", favorites: [] };
    else if (path === "/api/projects") data = { projects };
    else if (path === "/api/my-tasks")
      data = {
        items: items.map((t) => ({ ...t, labels: labels[t.id] || [] })),
        teamMembers: [],
        internalProjects: [project],
      };
    else if (path === "/api/projects/" + project.id)
      data = { project, stages: [] };
    else if (path.endsWith("/participants"))
      data = { participants: [{ ...person, roles: ["MANAGER"] }] };
    else if (path.endsWith("/files")) data = { files: [] };
    else if (path.endsWith("/tasks")) data = { tasks: items.map(projectTask) };
    else if (path.endsWith("/planning"))
      data = {
        tasks: items.map(projectTask),
        dependencies: [],
        canManage: true,
        archived: false,
      };
    else if (path.startsWith("/api/tasks/")) {
      const task = items.find((t) => t.id === path.split("/").pop());
      data = {
        task: projectTask(task),
        allowedActions: actions,
        comments: [],
        checklists: [],
        subtasks: [],
      };
    } else if (path === "/api/studio") {
      const patch = request.postDataJSON();
      if (patch?.labels) labels[patch.taskId] = patch.labels;
      if (patch?.settings?.views) savedViews = patch.settings.views;
      data = { views: savedViews, labels: [] };
    }
    await route.fulfill({ json: data });
  });
  const rows = page.locator("[data-child]");
  const capture = async (suffix) =>
    page.screenshot({
      path: out + "/" + tag + "-" + suffix + ".png",
      animations: "disabled",
    });
  try {
    for (const [key, path] of [
      ["home", "/overview"],
      ["my-tasks", "/waiting"],
      ["project-tasks", "/projects/" + project.id + "/tasks"],
    ]) {
      await page.goto(base + path);
      await rows.nth(key === "home" ? 5 : 11).waitFor();
      await page.evaluate(() => document.fonts.ready);
      await capture(key);
      check(tag+" "+key+" uses only app-owned dropdowns", (await page.locator("select,datalist").count())===0);
      if (key === "home") {
        const cards = await page.locator('[data-tour="brief"] > section, [data-tour="recent"]').evaluateAll(
          nodes => nodes.map(card => {
            const {top, bottom, left, width} = card.getBoundingClientRect();
            return {top, bottom, left, width, heading: card.querySelector('h2').getBoundingClientRect().top};
          }),
        );
        const [a,b] = cards;
        check(tag + " Home cards align", cards.length === 2 &&
          Math.abs(a.width - b.width) <= 1 && (a.left === b.left
            ? b.top > a.bottom
            : ["top", "bottom", "heading"].every(prop => Math.abs(a[prop] - b[prop]) <= 1)), cards);
      }
      // Check text itself. The grid boxes can be perfectly aligned while the
      // text inside a single flex cell is stuck to its top edge.
      const headers = await page
        .locator('[data-tour="task-list"]')
        .evaluate((list) => {
          const header = list.firstElementChild;
          const bounds = header.getBoundingClientRect();
          const offsets = {};
          for (const cell of header.querySelectorAll(":scope > span")) {
            const label = cell.textContent.trim();
            if (!label || !cell.getClientRects().length) continue;
            const text = document
              .createTreeWalker(cell, NodeFilter.SHOW_TEXT)
              .nextNode();
            const range = document.createRange();
            range.selectNodeContents(text);
            const glyphs = range.getBoundingClientRect();
            offsets[label] =
              (glyphs.top + glyphs.bottom - bounds.top - bounds.bottom) / 2;
          }
          return offsets;
        });
      const values = Object.values(headers);
      check(
        tag + " " + key + " task header text centered and aligned",
        mobile
          ? values.length === 0
          : ["Task name", "Assignee", "Due date", "Priority", "Status"].every(
              (label) => Math.abs(headers[label]) <= 1.5,
            ) && Math.max(...values) - Math.min(...values) <= 1,
        headers,
      );
      if (key === "home") continue;
      const stats = await rows.evaluateAll((rows) => ({
        title: Math.round(
          rows[0]
            .querySelector(
              "button[aria-description],button[aria-label='Review site survey']",
            )
            .getBoundingClientRect().top,
        ),
        count: rows.filter(
          (row) => row.getBoundingClientRect().bottom <= innerHeight,
        ).length,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }));
      check(
        tag + " " + key + " first row and readable density",
        stats.title <= (mobile ? 280 : 250) &&
          stats.count >= (mobile ? 4 : 6) &&
          stats.overflow <= 1,
        stats,
      );
      check(
        tag + " " + key + " composer only opens on demand",
        !(await page.getByLabel("Task name", { exact: true }).count()),
      );
    }
    const switcher = page.getByRole("combobox", { name: "Switch project" });
    if (mobile) await switcher.tap();
    else await switcher.press("Enter");
    const switchList = page.getByRole("listbox", {name:"Switch project options"});
    await switchList.waitFor();
    await capture("project-picker");
    check(tag+" project picker fits the viewport",await switchList.evaluate(list=>{
      const rect=list.getBoundingClientRect();
      return rect.left>=0 && rect.right<=innerWidth && rect.top>=0 && rect.bottom<=innerHeight;
    }));
    const find = page.getByLabel("Search Switch project", {exact:true});
    await find.fill("survey 14");
    check(tag+" long menus search by project name",(await switchList.getByRole("option").count())===1);
    await page.keyboard.press("Escape");
    await switchList.waitFor({state:"hidden"});
    check(tag+" Escape returns focus without switching",await switcher.evaluate(el=>el===document.activeElement)&&page.url().endsWith("/tasks"));
    await btn(page, "Display").click();
    const grouping=page.getByLabel("Group tasks",{exact:true});
    await grouping.click();
    await page.getByRole("listbox").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("listbox").waitFor({state:"hidden"});
    check(tag+" Escape leaves parent menu open",await grouping.isVisible()&&await grouping.evaluate(el=>el===document.activeElement));
    await btn(page, "Close Display").click();
    await page.goto(base + "/waiting");
    await rows.nth(11).waitFor();
    if (!mobile) {
      const main = page.locator("#main-content");
      const before = await main.boundingBox();
      await btn(page, "Hide sidebar").click();
      await btn(page, "Show sidebar").waitFor();
      await page.waitForFunction(
        (left) =>
          document.getElementById("main-content").getBoundingClientRect().left <
          left - 80,
        before.x,
      );
      check(
        tag + " sidebar collapses",
        await btn(page, "Show sidebar").isVisible(),
      );
      await page.reload();
      await btn(page, "Show sidebar").click();
      await btn(page, "Hide sidebar").waitFor();
      check(
        tag + " collapsed setting survives reload and can be restored",
        await btn(page, "Hide sidebar").isVisible(),
      );
    }
    const trigger = btn(page, titles[0]),
      panel = page.getByRole("dialog", { name: titles[0], exact: true });
    const labelButton = btn(panel, "Labels"),
      menu = page.getByRole("dialog", { name: "Task labels", exact: true });
    await page.evaluate(() => {
      window.drawerMotion = [];
      document.addEventListener("animationstart", (event) => {
        if (event.target.tagName !== "DIALOG" || event.pseudoElement) return;
        const animation = event.target.getAnimations().find(a => a.animationName === event.animationName);
        const frames = animation?.effect?.getKeyframes() || [];
        if (frames.some(f => f.transform?.includes("100%"))) window.drawerMotion.push(event.animationName);
      });
    });
    await trigger.click();
    if (mobile) await labelButton.tap();
    else await labelButton.click();
    await menu.waitFor();
    check(
      tag + " labels popover sits above the modal",
      await menu.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return (
          el.closest("dialog")?.open &&
          el.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            ),
          )
        );
      }),
    );
    await capture("labels");
    await page.keyboard.press("Tab");
    check(
      tag + " keyboard stays in the labels menu",
      await menu.evaluate((el) => el.contains(document.activeElement)),
    );
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "Labels",
    );
    check(
      tag + " Escape closes only the menu and returns focus",
      await panel.isVisible(),
    );
    await labelButton.click();
    await menu
      .getByRole("checkbox", { name: "Architecture", exact: true })
      .check();
    await btn(menu, "Save labels").click();
    await menu.waitFor({ state: "hidden" });
    await rows.first().getByText("Architecture", { exact: true }).waitFor();
    await panel.getByLabel("Comment", { exact: true }).fill("A local draft");
    await btn(panel, "Close dialog").click();
    await btn(
      page.getByRole("dialog", { name: "Confirm action" }),
      "Cancel",
    ).click();
    check(
      tag + " cancel discard keeps comment",
      (await panel.getByLabel("Comment", { exact: true }).inputValue()) ===
        "A local draft",
    );
    await panel.getByLabel("Comment", { exact: true }).fill("");
    await btn(panel, "Close dialog").click();
    await panel.waitFor({ state: "hidden" });
    await page.waitForFunction(
      (title) => document.activeElement?.getAttribute("aria-label") === title,
      titles[0],
    );
    check(tag + " task closes to the selected row", await trigger.isVisible());
    const slides = await page.evaluate(() => window.drawerMotion);
    check(tag + " panel entrance and exit honor app and system motion",
      expectSlide ? slides.length === 2 && slides[0] !== slides[1] : slides.length === 0,
      { motion, deviceReduced, slides });
    await page.reload();
    await rows.first().getByText("Architecture", { exact: true }).waitFor();
    check(
      tag + " saved label reloads from the fixture",
      labels[items[0].id]?.[0] === "Architecture",
    );
    await page.keyboard.press("Control+k");
    const search = page.getByRole("dialog", {
        name: "Find your work",
        exact: true,
      }),
      query = search.getByLabel("Find projects and tasks");
    await query.fill("nonexistent");
    await search.getByRole("heading", { name: "No matches" }).waitFor();
    check(
      tag + " search explains an empty result",
      await search
        .getByText("Try a shorter name or a project code.")
        .isVisible(),
    );
    await query.fill(titles[0]);
    check(
      tag + " exact task outranks 15 partial project matches",
      await search
        .locator("[data-current=true]")
        .getByText(titles[0], { exact: false })
        .isVisible(),
    );
    await query.fill("Check");
    await query.press("ArrowDown");
    const selected = await search.locator("[data-current=true]").innerText();
    check(
      tag + " arrow key changes the active search result",
      selected.includes(titles[5]),
    );
    await capture("search");
    await query.press("Enter");
    await page.getByRole("dialog", { name: titles[5], exact: true }).waitFor();
    check(tag + " Enter opens the active result", !(await search.isVisible()));
    await btn(
      page.getByRole("dialog", { name: titles[5], exact: true }),
      "Close dialog",
    ).click();
    if (!mobile) {
      const field = (name) => page.getByLabel(name, { exact: true });
      const go = async (name, path) => {
        await page.getByRole("link", { name, exact: true }).click();
        await page.waitForURL(base + path);
      };
      await btn(page, "Add task").click();
      await field("Task name").fill("Unsubmitted site notes");
      await chooseOption(field("New task project"), project.id);
      await chooseOption(field("New task assignee"), person.id);
      await field("New task due date").fill("2026-12-20");
      await btn(page, "More options").click();
      await field("New task description").fill("Keep this tab open");
      await page.keyboard.press("Escape");
      await go("Projects", "/projects");
      await go("My Tasks", "/waiting");
      await field("Task name").waitFor();
      await field("New task assignee").getByText(person.name,{ exact: false }).waitFor();
      check(
        tag + " navigation restores draft and owner",
        (await field("Task name").inputValue()) === "Unsubmitted site notes" &&
          (await field("New task project").getAttribute("value")) === project.id &&
          (await field("New task assignee").getAttribute("value")) === person.id &&
          (await field("New task due date").inputValue()) === "2026-12-20",
      );
      await btn(page, "More options").click();
      check(
        tag + " draft includes optional fields",
        (await field("New task description").inputValue()) ===
          "Keep this tab open",
      );
      await page.keyboard.press("Escape");
      check(
        tag + " private draft absent from web storage",
        await page.evaluate(
          () =>
            ![localStorage, sessionStorage].some((store) =>
              JSON.stringify(store).includes("Unsubmitted site notes"),
            ),
        ),
      );
      await btn(page, "Close task editor").click();
      await btn(
        page.getByRole("dialog", { name: "Confirm action" }),
        "Cancel",
      ).click();
      check(
        tag + " Stay keeps draft",
        (await field("Task name").inputValue()) === "Unsubmitted site notes",
      );
      await btn(page, "Close task editor").click();
      await btn(
        page.getByRole("dialog", { name: "Confirm action" }),
        "Confirm",
      ).click();
      await field("Task name").waitFor({ state: "hidden" });
      await btn(page, "Add task").click();
      check(
        tag + " explicit discard removes draft",
        (await field("Task name").inputValue()) === "" &&
          (await field("New task project").getAttribute("value")) === "",
      );
      await btn(page, "Close task editor").click();
      await btn(page, "Sort by task name").press("Enter");
      check(
        tag + " header sorts ascending",
        (await rows.first().textContent()).includes("Check glazing schedule"),
      );
      await btn(page, "Sort by task name").click();
      check(
        tag + " header reverses sort",
        (await rows.first().textContent()).includes("Walk the site"),
      );
      await btn(page, "Group by").click();
      await btn(
        page.getByRole("dialog", { name: "Group by" }),
        "Project",
      ).click();
      await btn(page, "Collapse all").click();
      check(
        tag + " collapsed sections retain controls",
        (await rows.count()) === 0,
      );
      await btn(page, "Expand all").click();
      check(
        tag + " expanded sections restore tasks",
        (await rows.count()) === 37,
      );
      await btn(page, "Sort by due date").click();
      await btn(page, "Display").click();
      await chooseOption(field("Group tasks"), "PRIORITY");
      await btn(page, "Close Display").click();
      await page.getByRole("dialog", { name: "Display" }).waitFor({state:"hidden"});
      await btn(page, "Saved views").click();
      await field("Save view as").fill("By priority");
      await btn(page, "Save view").click();
      await page.getByRole("dialog", { name: "Saved views" }).waitFor({state:"hidden"});
      await btn(page, "By priority").waitFor();
      await page.reload();
      await btn(page, "By priority").click();
      const medium = page.getByRole("button", { name: /^medium\s*12$/i }),
        high = page.getByRole("button", { name: /^high\s*25$/i });
      await medium.waitFor();
      check(
        tag + " saved view reopens as a tab",
        savedViews.length === 1 &&
          savedViews[0].pinned &&
          savedViews[0].group === "PRIORITY",
      );
      await capture("pinned");
      await btn(page, "Sort by priority").click();
      await btn(page, "Sort by priority").click();
      await btn(page, "Saved views").click();
      await btn(page, "Update “By priority”").click();
      await page.getByRole("dialog", { name: "Saved views" }).waitFor({state:"hidden"});
      await btn(page, "Default list").click();
      await btn(page, "By priority").click();
      await medium.waitFor();
      check(
        tag + " updated view retains sort direction",
        savedViews[0].reverse &&
          (await rows.first().textContent()).includes("Review site survey"),
      );
      await btn(page, "Sort by due date").click();
      await medium.click();
      await btn(page, "Select tasks").click();
      await field("Select visible tasks").check();
      check(
        tag + " selection targets the first twenty expanded tasks only",
        (await rows.count()) === 25 &&
          (await rows.locator('input[type="checkbox"]:checked').count()) ===
            20 &&
          (await field("Select task Permit drawing 20").isChecked()) &&
          !(await field("Select task Permit drawing 21").isChecked()),
      );
      check(
        tag + " bulk controls respect mixed permissions",
        (await btn(page, "Complete selected").isDisabled()) &&
          (await btn(page, "Move selected to Trash").isDisabled()),
      );
      await field("Select task Permit drawing 2").uncheck();
      check(
        tag + " removing restricted task re-enables actions",
        (await btn(page, "Complete selected").isEnabled()) &&
          (await btn(page, "Move selected to Trash").isEnabled()),
      );
      await high.click();
      check(
        tag + " collapsing the selected group clears bulk actions",
        !(await btn(page, "Complete selected").count()),
      );
      await high.click();
      await btn(page, "Done").click();
    }
    if (mobile) {
      const more = page.getByLabel("More task filters", { exact: true });
      await chooseOption(more, "COMPLETED");
      check(
        tag + " narrow filter changes the list",
        (await rows.count()) === 0,
      );
      await btn(page, "All").click();
      await rows.first().waitFor();
    }
    const tab = (name) => page.getByRole("tab", { name, exact: true });
    await tab("Board").click();
    await tab("Board").press("ArrowLeft");
    check(
      tag + " arrow keys switch task views",
      (await tab("List").getAttribute("aria-selected")) === "true",
    );
  } catch (e) {
    await capture("failure");
    await fs.writeFile(
      out + "/" + tag + "-failure.txt",
      (await page.locator("body").innerText()) +
        "\nFocus: " +
        (await page.evaluate(() =>
          document.activeElement?.outerHTML.slice(0, 300),
        )),
    );
    throw e;
  } finally {
    await context.close();
  }
}
try {
  for (const args of [
    [1470, 745, "dark"],
    [1366, 768, "dark"],
    [390, 844, "dark"],
    [1366, 768, "light"],
    [390, 844, "light"],
  ])
    await run(...args);
  check("No JavaScript errors", errors.length === 0, errors);
} finally {
  await fs.writeFile(
    out + "/results.json",
    JSON.stringify({ results, errors }, null, 2),
  );
  await browser.close();
}
