import { chooseOption } from "./studio-picker.mjs";
/** Isolated fictional browser harness. Never supplies an identity to a hosted deployment. */
import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://localhost:3021";
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(base))
  throw new Error("Fixture identity harness requires localhost");
const out = process.env.BROWSER_OUTPUT || "docs/next-phase/evidence/studio-ui";
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const theme of ["dark", "light"]) {
    const context = await browser.newContext({ colorScheme: theme });
    await context.addInitScript(
      (theme) =>
        localStorage.setItem(
          "merveille-appearance",
          JSON.stringify({ theme, celebrations: "off" }),
        ),
      theme,
    );
    let external = false;
    let observer = false,
      failDetail = false;
    let mode = "LIST",
      favorites = [],
      conflict = false,
      task = {
        id: "simple_task",
        project_id: "simple_project",
        title: "Coordinate courtyard plan",
        description: "Coordinate openings with the structural drawing.",
        status: "TODO",
        priority: "MEDIUM",
        effective_due_date: new Date().toISOString().slice(0, 10),
        revision: 1,
        assignee_name: "Fictional designer",
      };
    let studioViews = [],
      ruleRows = [],
      taskLabels = [];
    let notes = [],
      checks = [],
      notifications = [
        {
          id: "notification",
          title: "Courtyard plan assigned",
          body_text: "A new task is ready for you.",
          target_url: "/projects/simple_project/tasks?taskId=simple_task",
          created_at: Date.now(),
          is_read: 0,
        },
      ];
    const p = {
      id: "simple_project",
      code: "MD-TEST",
      name: "Courtyard House",
      stage: "Design Development",
      status: "ACTIVE",
      is_archived: 0,
      manager_name: "Fictional manager",
      member_names: ["Fictional manager", "Fictional designer"],
      task_count: 2,
      completed_count: 1,
    };
    let portfolio = [p];
    const principal = {
      id: "simple_person",
      name: "Fictional designer",
      email: "designer@example.invalid",
      orgId: "org_review",
      roles: ["ADMIN"],
      role: "MANAGER",
      intakeAccess: true,
      projectMemberships: [
        { projectId: p.id, projectRole: "MANAGER", roles: ["MANAGER"] },
      ],
    };
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/api/**", async (r) => {
      const u = new URL(r.request().url()),
        path = u.pathname,
        post = r.request().method() !== "GET";
      let b = {};
      try {
        b = r.request().postDataJSON() || {};
      } catch {}
      let d = { ok: true };
      const actions = {
        start: task.status === "TODO" || task.status === "BLOCKED",
        complete: ["TODO", "IN_PROGRESS", "BLOCKED"].includes(task.status),
        block: ["TODO", "IN_PROGRESS"].includes(task.status),
        reopen: task.status === "COMPLETED",
        assign: true,
        deadline: true,
        edit: true,
        cancel: true,
      };
      if (observer)
        for (const key of Object.keys(actions))
          if (key !== "edit") actions[key] = false;
      const item = {
        id: task.id,
        scope: "PROJECT",
        projectId: p.id,
        projectName: p.name,
        projectCode: p.code,
        title: task.title,
        status: task.status,
        priority: task.priority,
        dueDate: task.effective_due_date,
        revision: task.revision,
        assigneeName: "Fictional designer",
        allowedActions: actions,
        link: `/projects/${p.id}/tasks?taskId=${task.id}`,
      };
      if (path === "/api/session")
        d = {
          principal: external
            ? {
                ...principal,
                roles: [],
                role: "MAIN_CLIENT",
                intakeAccess: false,
                projectMemberships: [
                  {
                    projectId: p.id,
                    projectRole: "MAIN_CLIENT",
                    roles: ["MAIN_CLIENT"],
                  },
                ],
              }
            : principal,
        };
      else if (path === "/api/preferences/appearance")
        d = { theme, celebrations: "off" };
      else if (path === "/api/celebrations") d = { events: [] };
      else if (path === "/api/projects") d = { projects: portfolio };
      else if (path === `/api/projects/${p.id}/planning`) d = { tasks: [], dependencies: [], canManage: false, archived: false, truncated: false };
      else if (path === `/api/projects/${p.id}`) d = { project: p, stages: [] };
      else if (path === "/api/studio") {
        if (b.settings) studioViews = b.settings.views;
        if (b.labels) taskLabels = b.labels;
        d = { views: studioViews, labels: taskLabels };
      } else if (path === "/api/automations") {
        if (b.operation === "simulate")
          d = {
            matches: [{ key: "sample", title: "Fictional coordination task" }],
            notice: "Preview only. No records were changed.",
          };
        else {
          if (post)
            ruleRows = [
              {
                id: "rule",
                name: b.name,
                state: b.operation === "publish" ? "ACTIVE" : "DRAFT",
                revision: 1,
                definition: b.definition,
                sentence: "Every Monday, create a site review.",
              },
            ];
          d = { rules: ruleRows, runs: [], executionEnabled: true, aiDraftingEnabled: false };
        }
      } else if (path === "/api/automation-drafts")
        return r.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            error: "Use a template or the rule builder.",
          }),
        });
      else if (path === "/api/workspace") {
        if (post) {
          mode = b.view || mode;
          favorites = b.favorites || favorites;
        }
        d = { view: mode, favorites };
      } else if (path === "/api/my-tasks") {
        d = {
          items: [item],
          teamMembers: [{ id: "colleague", name: "Fictional colleague" }],
          internalProjects: [p],
        };
      } else if (path.endsWith("/progress"))
        d = {
          total: 2,
          completed: 1,
          open: 1,
          overdue: 0,
          percent: 50,
          weeks: Array.from({ length: 8 }, (_, i) => ({
            date: `2026-10-${String(i + 1).padStart(2, "0")}`,
            count: i % 3,
          })),
          historyAvailable: true,
        };
      else if (path.endsWith("/participants"))
        d = {
          participants: [
            { id: principal.id, name: principal.name, roles: ["MANAGER"] },
          ],
        };
      else if (path.endsWith("/files")) d = { files: [] };
      else if (path.endsWith("/tasks") && path.startsWith("/api/projects/")) {
        if (post) {
          task = { ...task, id: "new_task", title: b.title, revision: 1 };
        }
        d = { tasks: [{ ...task, isOverdue: false, allowedActions: actions }] };
      } else if (path.startsWith("/api/tasks/")) {
        if (!post && failDetail) {
          failDetail = false;
          return r.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({
              error: "Task details are temporarily unavailable.",
            }),
          });
        }
        if (post) {
          if (conflict) {
            conflict = false;
            return r.fulfill({
              status: 409,
              contentType: "application/json",
              body: JSON.stringify({
                error: "Task changed. Reload before saving.",
              }),
            });
          }
          if (b.action === "ADD_COMMENT")
            notes.push({
              id: "note",
              author_name: "Fictional designer",
              comment_text: b.commentText,
              created_at: Date.now(),
            });
          else if (b.action === "ADD_CHECKLIST")
            checks.push({ id: "check", label: b.label, is_completed: 0 });
          else if (b.action === "TOGGLE_CHECKLIST")
            checks[0].is_completed = b.isCompleted ? 1 : 0;
          else {
            task.status =
              {
                COMPLETE: "COMPLETED",
                START: "IN_PROGRESS",
                BLOCK: "BLOCKED",
                REOPEN: "TODO",
              }[b.action] || task.status;
            task.revision++;
          }
        }
        d = {
          task,
          allowedActions: actions,
          checklists: checks,
          comments: notes,
          subtasks: [],
          events: [],
        };
      } else if (path === "/api/dashboard/waiting") d = { items: [] };
      else if (path === "/api/notifications") {
        if (post) notifications[0].is_read = 1;
        d = { notifications };
      } else if (path.includes("announcements")) d = { announcements: [] };
      else if (path.endsWith("/drawings")) d = { drawings: [] };
      return r.fulfill({
        contentType: "application/json",
        body: JSON.stringify(d),
      });
    });
    async function buttonContrast(selector = "body") {
      return page.locator(selector).evaluate((root) => {
        const rgb = (value) => {
          // Computed color-mix() can return color(srgb ...) with channels in [0,1].
          const scale = value.startsWith("color(srgb ") ? 255 : 1;
          const n = value.match(/-?[\d.]+(?:e[+-]?\d+)?/gi)?.map(Number) || [0, 0, 0, 0];
          return [n[0] * scale, n[1] * scale, n[2] * scale, n[3] ?? 1];
        };
        const blend = (top, bottom) =>
          top.slice(0, 3).map((n, i) => n * top[3] + bottom[i] * (1 - top[3]));
        const luminance = (c) =>
          c
            .map((n) => n / 255)
            .map((n) =>
              n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4,
            )
            .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
        const failures = [];
        for (const button of root.querySelectorAll("button")) {
          if (
            !button.getClientRects().length ||
            button.disabled ||
            button.getAttribute("aria-disabled") === "true" ||
            !/[A-Za-z0-9]/.test(button.innerText)
          )
            continue;
          const nodes = [];
          for (let n = button; n; n = n.parentElement) nodes.unshift(n);
          let bg = [255, 255, 255];
          for (const n of nodes)
            bg = blend(rgb(getComputedStyle(n).backgroundColor), bg);
          const fg = blend(rgb(getComputedStyle(button).color), bg),
            a = luminance(fg),
            b = luminance(bg),
            ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          if (ratio < 4.5)
            failures.push({
              text: button.innerText.trim().slice(0, 80),
              ratio: Number(ratio.toFixed(2)),
            });
        }
        return failures;
      });
    }

    const check = async (name, condition = true) => {
      assert.ok(condition, name);
      results.push({ theme, case: name, passed: true });
    };
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [path, heading] of [
        ["/overview", "Hello, Fictional"],
        ["/waiting", "My Tasks"],
        ["/projects", "Projects"],
        ["/notifications", "Inbox"],
        ["/projects/simple_project/tasks", "Tasks"],
        ["/projects/simple_project/progress", "Project progress"],
      ]) {
        await page.goto(base + path);
        await page
          .getByRole("heading", { name: heading, exact: true })
          .waitFor();
        await page.evaluate(() => document.fonts.ready);
        await check(
          `${path} at ${width} contains no page overflow`,
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        await check(
          `${path} at ${width} has no voice controls`,
          (await page
            .getByRole("button", { name: /dictat|record voice/i })
            .count()) === 0,
        );
        await check(
          `${path} at ${width} has readable button text`,
          (await buttonContrast()).length === 0,
        );
        if (path === "/projects/simple_project/tasks") {
          const switchView = async (name) => {
            if (width <= 700)
              await page.getByRole("button", { name: "Manage view", exact: true }).click();
            await page.getByRole("tab", { name, exact: true }).click();
            if (width <= 700)
              await page.getByRole("dialog", { name: "Manage view" })
                .getByRole("button", { name: "Done" }).click();
          };
          await switchView("Board");
          await page
            .getByRole("button", { name: task.title, exact: true })
            .waitFor();
          await page.screenshot({
            path: `${out}/${theme}-board-${width}.png`,
            fullPage: true,
            animations: "disabled",
          });
          await switchView("Calendar");
          await page.getByLabel("Calendar range").waitFor();
          await check(
            `calendar has 42 day cells at ${width}`,
            (await page.locator('[class*="day_"]').count()) === 42,
          );
          await page.screenshot({
            path: `${out}/${theme}-calendar-${width}.png`,
            fullPage: true,
            animations: "disabled",
          });
          await switchView("List");
        }
        if (
          path === "/waiting" ||
          path === "/overview" ||
          path === "/projects" ||
          path === "/notifications" ||
          path.endsWith("/progress")
        )
          await page.screenshot({
            path: `${out}/${theme}-${path.replaceAll("/", "-")}-${width}.png`,
            fullPage: true,
            animations: "disabled",
          });
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + "/projects/simple_project/tasks");
    await page.getByRole("button", { name: task.title, exact: true }).waitFor();
    await page.getByRole("tab", { name: "Board", exact: true }).click();
    const handle = page.getByRole("button", {
      name: `Drag ${task.title}`,
      exact: true,
    });
    await handle.focus();
    await page.keyboard.press("Space");
    await page.locator('article[data-dragging="true"]').waitFor();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await page
      .locator('article[data-dragging="true"]')
      .waitFor({ state: "hidden" });
    await check(
      "keyboard drag can be cancelled without changing the task",
      task.status === "TODO" && (await page.getByRole("dialog").count()) === 0,
    );
    const hb = await handle.boundingBox(),
      db = await page
        .getByRole("region", { name: /^In progress · / })
        .boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2 + 12, hb.y + hb.height / 2, {
      steps: 3,
    });
    await page.waitForTimeout(120);
    await page.mouse.move(db.x + db.width / 2, db.y + 100, { steps: 15 });
    await page.mouse.up();
    await page.getByRole("dialog").waitFor();
    await page
      .getByRole("button", { name: "Save change", exact: true })
      .click();
    await page
      .getByRole("button", { name: /^(Save change|Saving…)$/ })
      .waitFor({ state: "hidden" });
    await check(
      "drag-and-drop uses reviewed domain transition",
      task.status === "IN_PROGRESS",
    );
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await page.getByRole("tab", { name: "Board", exact: true }).focus();
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(
      () =>
        document
          .querySelector('[role="tab"][aria-selected="true"]')
          ?.textContent?.trim() === "List",
    );
    await check(
      "view tabs support arrow-key navigation",
      (await page
        .getByRole("tab", { name: "List", exact: true })
        .getAttribute("aria-selected")) === "true",
    );
    await page.keyboard.press("ArrowRight");
    await page.getByRole("tab", { name: "Board", exact: true }).click();
    await chooseOption(page.getByLabel(`Move ${task.title}`), "COMPLETED");
    await page
      .getByRole("status")
      .filter({ hasText: `Completed: ${task.title}` })
      .waitFor();
    await check(
      "board completion needs no dialog",
      (await page.getByRole("dialog").count()) === 0,
    );
    await check(
      "board transition commits completion",
      task.status === "COMPLETED",
    );
    await page.getByRole("button", { name: task.title, exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await check(
      "task panel honors reduced motion",
      await page
        .getByRole("dialog")
        .evaluate((el) => getComputedStyle(el).animationName === "none"),
    );
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.getByRole("dialog").getByText("Checklist", {exact:true}).click();
    await page
      .getByLabel("New checklist item", { exact: true })
      .fill("Check sill dimensions");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Add", exact: true })
      .first()
      .click();
    await page.getByText("Check sill dimensions", { exact: true }).waitFor();
    await check("checklist appears in shared panel");
    await page
      .getByLabel("Comment", { exact: true })
      .fill("Ready for the next review.");
    await page
      .getByRole("button", { name: "Add comment", exact: true })
      .click();
    await page
      .getByText("Ready for the next review.", { exact: true })
      .waitFor();
    await check("comments persist after panel refresh");
    await chooseOption(page
      .getByLabel("Move to or update", { exact: true }), "REOPEN");
    await page
      .getByLabel("Reason", { exact: true })
      .fill("Need to coordinate north wall");
    conflict = true;
    await page
      .getByRole("button", { name: "Save change", exact: true })
      .click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Task changed. Reload before saving." })
      .waitFor();
    await check(
      "conflict retains user draft",
      (await page.getByLabel("Reason", { exact: true }).inputValue()) ===
        "Need to coordinate north wall",
    );
    await page.screenshot({
      path: `${out}/${theme}-task-panel.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await check(
      "Escape dismisses panel",
      (await page.getByRole("dialog").count()) === 0,
    );
    await page.goto(base + "/waiting");
    await page
      .getByRole("heading", { name: "My Tasks", exact: true })
      .waitFor();
    await page
      .locator('[role="tab"][aria-selected="true"]')
      .filter({ hasText: "Board" })
      .waitFor();
    await check(
      "board preference survives navigation",
      (await page
        .getByRole("tab", { name: "Board", exact: true })
        .getAttribute("aria-selected")) === "true",
    );
    const stages = [
      "Schematic Design",
      "Design Development",
      "Statutory & Permit Drawings",
      "Tender Documentation & GFC",
      "Site Execution & Supervision",
      "Handover & Project Closeout",
    ];
    portfolio = stages.map((stage, i) => ({
      ...p,
      id: i === 1 ? p.id : `portfolio_${i}`,
      name:
        i === 1
          ? p.name
          : `Fictional ${stage} residence with a long project title`,
      stage,
      status: i === 0 ? "DRAFT" : "ACTIVE",
    }));
    for (const width of [1440, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(base + "/projects");
      await page
        .getByRole("region", { name: "Projects by current stage" })
        .waitFor();
      for (const stage of stages)
        await check(
          `portfolio stage ${stage} at ${width}`,
          (await page
            .getByRole("region", { name: stage, exact: true })
            .count()) === 1,
        );
      await check(
        `portfolio board stays inside page at ${width}`,
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      const cardLayout = await page.locator("article").evaluateAll((cards) => {
        // The dock covers part of the viewport. Bring each card into the
        // reading area before hit-testing, including those below the fold.
        const initial = scrollY;
        const layout = cards.map((card) => {
          card.scrollIntoView({ block: "center", behavior: "instant" });
          const { x, top, bottom } = card.getBoundingClientRect();
          const target = document.elementFromPoint(x + 9, top + 9);
          const titleLink = card.querySelector('a[href*="/projects/"]:has(h2)');
          return {
            top: top + scrollY,
            bottom: bottom + scrollY,
            linked: !!titleLink && target?.closest("a") === titleLink,
          };
        });
        window.scrollTo({ top: initial, behavior: "instant" });
        return layout;
      });
      await check(`whole project cards open from their padding at ${width}`,
        cardLayout.length === 6 && cardLayout.every(r => r.linked));
      await check(`neighboring project cards share a baseline at ${width}`,
        cardLayout.every(a => cardLayout.every(b => Math.abs(a.top-b.top) > 1 || Math.abs(a.bottom-b.bottom) < 1)));
      await page.screenshot({
        path: `${out}/${theme}-portfolio-board-${width}.png`,
        fullPage: true,
        animations: "disabled",
      });
      await page.getByRole("button", { name: "Cards", exact: true }).click();
      await check(
        `six structured project cards at ${width}`,
        (await page.locator("article").count()) === 6,
      );
      await check(
        `cards have no page overflow at ${width}`,
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await page.screenshot({
        path: `${out}/${theme}-portfolio-cards-${width}.png`,
        fullPage: true,
        animations: "disabled",
      });
      await page.getByRole("button", { name: "List", exact: true }).click();
      await page.reload();
      await page
        .getByRole("button", { name: "List", exact: true, pressed: true })
        .waitFor();
      await check(
        `project view persists at ${width}`,
        (await page
          .getByRole("button", { name: "List", exact: true })
          .getAttribute("aria-pressed")) === "true",
      );
      await page.getByRole("button", { name: /^Filters/ }).click();
      await page.getByLabel("Include archived", { exact: true }).waitFor();
      const box = await page
        .getByLabel("Include archived", { exact: true })
        .boundingBox();
      await check(`archive checkbox is bounded at ${width}`, box.width <= 20);
      await page.keyboard.press("Escape");
      await page.waitForFunction(
        () => document.activeElement?.getAttribute("data-state") === "closed",
      );
      await check(
        `filter popover closes and restores focus at ${width}`,
        await page
          .getByRole("button", { name: /^Filters/ })
          .evaluate((e) => document.activeElement === e),
      );
      await page.getByRole("button", { name: "Board", exact: true }).click();
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + "/waiting");
    await page
      .getByRole("heading", { name: "My Tasks", exact: true })
      .waitFor();
    await page.evaluate(() => (document.body.style.zoom = "2"));
    await check(
      "task layout fits at 200 percent CSS zoom",
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: `${out}/${theme}-tasks-zoom200.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.evaluate(() => (document.body.style.zoom = ""));
    await page.goto(base + "/projects");
    await page.getByRole("link", { name: "Review stage", exact: true }).click();
    await page
      .getByRole("heading", {
        name: "Project stages",
        exact: true,
      })
      .waitFor();
    await check(
      "manager stage review opens the existing guarded overview",
      new URL(page.url()).hash === "#project-stages",
    );
    portfolio = [];
    await page.goto(base + "/projects");
    await page
      .getByRole("region", { name: "Projects by current stage" })
      .waitFor();
    await check(
      "empty portfolio does not impose suggested stages",
      await page.getByText("No projects available.", { exact: true }).isVisible()
        && await page.getByRole("region", { name: "Projects by current stage" })
          .getByRole("heading").count() === 0,
    );
    portfolio = [p];
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + "/automations");
    await page
      .getByRole("heading", { name: "Automations", exact: true })
      .waitFor();
    await page.getByRole("link", { name: /My routines/ }).waitFor();
    await page.getByRole("link", { name: /MD-TEST/ }).waitFor();
    await check("automation hub exposes personal and permitted project scopes");
    await check(
      "automations is a visible primary navigation link",
      await page
        .locator("aside nav")
        .first()
        .getByRole("link", { name: "Automations", exact: true })
        .isVisible(),
    );
    await page.screenshot({
      path: `${out}/${theme}-automation-hub.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.goto(base + "/projects");
    await page
      .getByRole("button", { name: "Favorite Courtyard House", exact: true })
      .click();
    await page.getByRole("navigation", { name: "Favorite projects" }).waitFor();
    await check("favorite appears in sidebar");
    await page.goto(base + "/notifications");
    await page.getByRole("button", { name: "Open item", exact: true }).count();
    await page.getByRole("link", { name: "Open item", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await check("Inbox opens same task panel");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Mark read", exact: true }).click();
    await page
      .getByRole("heading", { name: "You're up to date", exact: true })
      .waitFor();
    await check("mark read removes unread item");
    await page.goto(base + "/projects/simple_project/tasks");
    await page.getByRole("navigation", { name: "Project sections" })
      .getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("link", { name: "Permits", exact: true }).waitFor();
    await check("specialist routes retained under More");
    await page.goto(base + "/projects/simple_project/tasks");
    // Grouping applies to List. The previous part of this journey saved Board.
    await page.getByRole("tab", { name: "List", exact: true }).click();
    await page.getByRole("button", { name: "Display", exact: true }).click();
    await chooseOption(page.getByLabel("Group tasks", {exact:true}), "STATUS");
    await chooseOption(page
      .getByLabel("Task density", { exact: true }), "COMPACT");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Saved views", exact: true }).click();
    await page
      .getByLabel("Save view as", { exact: true })
      .fill("Coordination focus");
    await page.getByRole("button", { name: "Save view", exact: true }).click();
    await page
      .getByRole("group", { name: "Pinned views" })
      .getByRole("button", { name: "Coordination focus", exact: true })
      .waitFor();
    await check("named grouped view saved", studioViews[0].group === "STATUS");
    await page.goto(base + "/projects/simple_project/automations");
    await page
      .getByRole("button", { name: "Create rule", exact: true })
      .click();
    await page.getByRole("button", { name: /Weekly site review/ }).click();
    await chooseOption(page
      .getByLabel("Assign to", { exact: true }), principal.id);
    await page.getByRole("button", { name: "Test rule", exact: true }).click();
    await page.getByText("Schedule checked", { exact: true }).waitFor();
    await check(
      "simulation before publishing leaves rule list unchanged",
      ruleRows.length === 0,
    );
    await page
      .getByRole("button", { name: "Publish rule", exact: true })
      .click();
    await page.getByRole("heading", { name:"Weekly site review", exact: true }).waitFor();
    await check("reviewed rule publication", ruleRows[0].state === "ACTIVE");
    await page.screenshot({
      path: `${out}/${theme}-automations.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await check(
      "editing a saved rule opens its builder",
      (await page.getByLabel("Rule name", { exact: true }).inputValue()) ===
        "Weekly site review",
    );
    await page
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Create rule", exact: true })
      .click();
    await check(
      "disconnected provider leaves the manual builder available",
      await page.getByRole("button", { name: "Build a rule", exact: true }).isVisible() &&
        (await page.getByRole("button", { name: "Describe a rule", exact: true }).count()) === 0,
    );
    await check(
      "disconnected Gemini does not offer a failing provider request",
      (await page.getByLabel("Text sent to Gemini", { exact: true }).count()) === 0 &&
        (await page.getByRole("button", { name: "Generate draft", exact: true }).count()) === 0,
    );
    await page
      .getByRole("button", { name: "Build a rule", exact: true })
      .click();
    await check(
      "keyless continuation opens the manual builder",
      await page.getByLabel("Rule name", { exact: true }).isVisible(),
    );
    await page.screenshot({
      path: `${out}/${theme}-rule-builder.png`,
      fullPage: true,
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await page.goto(base + "/projects/simple_project/tasks");
    await page.getByRole("button", { name: "Find anything" }).click();
    await page
      .getByLabel("Find projects and tasks", { exact: true })
      .fill("courtyard");
    await page.getByRole("button", { name: /Coordinate courtyard/ }).first().waitFor();
    await check(
      "quick search uses authorized project/task results",
      (await page
        .getByRole("button", { name: /Coordinate courtyard/ })
        .count()) > 0,
    );
    await page.keyboard.press("Escape");
    await check(
      "quick search closes on Escape",
      (await page.getByRole("dialog").count()) === 0,
    );
    await page.getByRole("tab", { name: "List", exact: true }).click();
    await page.screenshot({
      path: `${out}/${theme}-list.png`,
      fullPage: true,
      animations: "disabled",
    });
    observer = true;
    await page.goto(base + "/projects/simple_project/tasks");
    await page.getByRole("heading", { name: "Tasks", exact: true }).waitFor();
    await page.getByRole("tab", { name: "Board", exact: true }).click();
    await page.getByRole("button", { name: task.title, exact: true }).waitFor();
    await check(
      "read-only status viewers have no redundant move control",
      (await page.getByLabel(`Move ${task.title}`, { exact: true }).count()) ===
        0,
    );
    await check(
      "read-only status cards cannot be dragged",
      (await page
        .getByRole("button", { name: `Drag ${task.title}`, exact: true })
        .count()) === 0,
    );
    failDetail = true;
    await page.getByRole("button", { name: task.title, exact: true }).click();
    const taskError = page.getByRole("dialog").getByRole("alert");
    await taskError.getByText("Task details are temporarily unavailable.").waitFor();
    await taskError.getByRole("button", { name: "Try again", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("heading", { name: task.title, exact: true })
      .waitFor();
    await check("task detail failure offers a working retry");
    await page
      .getByRole("button", { name: "Close dialog", exact: true })
      .click();
    external = true;
    await page.goto(base + "/projects");
    await page.getByRole("navigation", { name: "Favorite projects" }).waitFor();
    await check(
      "client favorites open authorized overview instead of internal tasks",
      (
        await page
          .getByRole("navigation", { name: "Favorite projects" })
          .locator("a")
          .getAttribute("href")
      ).endsWith("/overview"),
    );
    await check(
      "external navigation hides automation entry",
      (await page
        .locator("aside nav")
        .first()
        .getByRole("link", { name: "Automations", exact: true })
        .count()) === 0,
    );
    await page.goto(base + "/automations");
    await page
      .getByText("Automations are available to internal workspace members.", {
        exact: true,
      })
      .waitFor();
    await check(
      "external automation hub does not expose project scope links",
      (await page.getByRole("link", { name: /My routines/ }).count()) === 0,
    );
    await check("no page JavaScript errors", errors.length === 0);
    await context.close();
  }
  await fs.writeFile(`${out}/results.json`, JSON.stringify(results, null, 2));
  console.log(JSON.stringify({ passed: results.length, failures: 0 }));
} finally {
  await browser.close();
}
