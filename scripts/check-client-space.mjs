/** Fictional browser fixtures, never sent to a hosted origin. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";
const base = process.env.BASE_URL || "http://127.0.0.1:3071";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const dir = process.env.BROWSER_OUTPUT || ".private/dec16/client";
await fs.mkdir(dir, { recursive: true });
const art = await fs.readFile("public/courtyard-elevation.svg");
const browser = await chromium.launch();
const errors = [];
const project = {
  id: "demo",
  main_client_user_id: "c",
  code: "A-14",
  name: "Courtyard House",
  site_location: "The garden quarter",
  manager_name: "Asha Rao",
  status: "ACTIVE",
  stage: "Design development",
  is_archived: 0,
};
const stages = [
  "Site survey",
  "Design development",
  "Construction details",
  "Site handover",
].map((name, i) => ({
  name,
  id: "s" + i,
  status: ["COMPLETED", "IN_PROGRESS"][i] || "PLANNED",
  planned_completion_date: "2027-01-25",
}));
const shared = {
  title: "An opening for the morning light",
  id: "u1",
  publishedAt: Date.UTC(2026, 11, 11),
  body: "We moved the east window to frame the garden. The updated plans show the new opening and a deep ledge for plants.",
  attachments: ["a", "b"].map((fileId) => ({
    fileId,
    mimeType: "image/png",
    fileName: fileId + ".png",
  })),
};
const material = {
  id: "green",
  title: "Courtyard stone",
  question: "Which finish do you prefer?",
  status: "AWAITING_MAIN_CLIENT",
  options: [
    {
      id: "buff",version_number:1,
      option_label: "Honed stone",
      cost_implication_minor: 0,
      schedule_implication_days: 0,
    },
    {
      id: "sand",version_number:2,
      option_label: "Sandstone",
      cost_implication_minor: 120000,
      schedule_implication_days: 1,
    },
  ],
  optionsCount: 2,
  dueDate: "2026-12-21",
  suggestions: [],
};
const quote = {
  id: "quote2",
  title: "Garden studio",
  versionNumber: 2,
  version_number: 2,
  total_amount_minor: 2000000,
  required_advance_minor: 100000,
  status: "SENT",
  creator_name: "Asha",
};
const change = {
  id: "covered",
  title: "Covered walkway",
  versionNumber: 2,
  costMinor: 1200000,
  status: "AWAITING_CLIENT",
  source_type: "CLIENT",
  request_number: "C2",
  created_at: Date.now(),
  description: "Add a roof.",
  readiness: { readyToStart: false },
  current_version_number: 2,
  currentVersion: {
    version_number: 2,
    scope_summary: "Roof",
    currency: "INR",
    price_minor: 1200000,
    tax_minor: 0,
    total_minor: 1200000,
    required_prework_payment_minor: 0,
    allocated_payment_minor: 0,
    status: "ISSUED",
    schedule_impact_days: 2,
  },
  comments: [],
  versions: [],
};
const photoDemo = {
  project: { ...project, currentStageName: stages[1].name },
  publishedUpdates: [
    shared,
    { ...shared, id: "u2", title: "Garden study", attachments: [] },
  ],
  releasedDrawings: [
    {
      id: "sheet",
      title: "Ground floor plan",
      drawingNumber: "A-01",
      versionId: "v1",
      versionNumber: 1,
      fileId: "plan",
    },
  ],
  pendingDecisions: {
    materialSelections: [material],
    quotations: [quote],
    changeRequests: [change],
  },
  billingSummary: {
    totalPaidMinor: 100000,
    totalInvoicedMinor: 300000,
    outstandingBalanceMinor: 200000,
  },
};
const issue = {
  id: "issue",
  title: "Loose tile",
  status: "OPEN",
  created_at: Date.now(),
  events: [],
  comments: [],
};
try {
  for (const [theme, width, role, archived] of [
    ["light", 1440, "MAIN_CLIENT", false],
    ["dark", 390, "MAIN_CLIENT", false],
    ["dark", 1280, "CLIENT_REP", false],
    ["light", 390, "MAIN_CLIENT", true],
  ]) {
    const label = theme + width + role;
    const page = await browser.newPage({ viewport: { width, height: 920 } });
    page.setDefaultTimeout(10000);
    page.on("console", (msg) => {
      if (msg.type() === "error" && msg.text().includes("Error:"))
        console.log(msg.text().slice(0, 320));
    });
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message.slice(0, 300));
    });
    const user = {
      id: "c",
      name: "Maya Shah",
      orgId: "fiction",
      email: "client@example.invalid",
      role,
      roles: [],
      projectMemberships: [
        {
          projectId: project.id,
          roles: [role],
          projectRole: role,
          contractualAuthority: role === "MAIN_CLIENT",
        },
      ],
    };
    let failPermit = true;
    let favorites = [];
    const requests = [];
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      let json = { ok: true };
      if (path === "/api/session") json = { principal: user };
      else if (path === "/api/preferences/appearance")
        json = { theme, celebrations: "off" };
      else if (path === "/api/workspace") {
        if (route.request().method() === "POST")
          favorites = route.request().postDataJSON().favorites;
        json = { view: "LIST", favorites };
      } else if (path === "/api/projects") json = { projects: [project] };
      else if (path === "/api/projects/demo")
        json = {
          project: {
            ...project,
            is_archived: archived ? 1 : 0,
            status: archived ? "ARCHIVED" : "ACTIVE",
          },
          stages,
        };
      else if (path.endsWith("/client-overview")) json = photoDemo;
      else if (path.endsWith("/demo/updates"))
        json = { updates: [], internalNotes: [] };
      else if (path.endsWith("/demo/drawings")) json = { drawings: [] };
      else if (path.endsWith("/demo/snags")) json = { snags: [issue] };
      else if (path === "/api/snags/issue") json = { snag: issue };
      else if (path.endsWith("/demo/files"))
        json = {
          files: [{
            id: "brief", file_name: "Project brief.pdf", file_class: "PDF",
            reference_type: "GENERAL", is_referenced: 0, created_at: Date.now(),
            size_bytes: 1234,
          }],
        };
      else if (path.endsWith("/permits")) {
        if (failPermit) {
          failPermit = false;
          return route.fulfill({ status: 500, json: { error: "Retry" } });
        }
        json = {
          permits: [
            {
              milestoneId: "p",
              milestoneType: "SANCTION",
              hasPublishedRecord: true,
              statusText: "Application submitted",
            },
          ],
        };
      } else if (path.endsWith("/materials"))
        json = {
          references: [],
          selectionItems: [
            { ...material, id: "other", title: "Kitchen" },
            material,
          ],
        };
      else if (path.endsWith("/finance/quotes"))
        json = {
          quotations: [
            { ...quote, id: "other", title: "First proposal" },
            quote,
          ],
        };
      else if (path.endsWith("/demo/changes"))
        json = {
          changes: [{ ...change, id: "old", title: "Other estimate" }, change],
        };
      else if (path.startsWith("/api/changes/")) json = { change };
      else if (path.endsWith("/download"))
        return route.fulfill({ contentType: "image/svg+xml", body: art });
      await route.fulfill({ json });
    });
    const fit = async () =>
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "Horizontal overflow " + page.url(),
      );
    const shot = async (name) => {
      await fit();
      await page.screenshot({ path: dir + "/" + label + "-" + name + ".png" });
    };
    const open = async (text) =>
      page.getByText(text, { exact: true }).first().waitFor();
    try {
      await page.goto(base + "/projects");
      await open("Welcome, Maya");
      const star = page.getByRole("button", {
        name: "Favorite Courtyard House",
      });
      await star.click();
      await page
        .getByRole("button", {
          name: "Favorite Courtyard House",
          pressed: true,
        })
        .waitFor();
      assert.deepEqual(favorites, ["demo"]);
      await shot("projects");
      await page.getByRole("link", { name: /View project/ }).click();
      await open(shared.title);
      await open("Permit records could not load.");
      await page
        .getByRole("button", { name: /retry|try again/i })
        .first()
        .click();
      await open("Application submitted");
      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: "instant" }),
      );
      await shot("overview");
      assert.equal(
        await page.getByRole("region", { name: "For your review" }).count(),
        role === "MAIN_CLIENT" && !archived ? 1 : 0,
      );
      assert.equal(
        await page.getByText("View recorded amounts").count(),
        role === "MAIN_CLIENT" ? 1 : 0,
      );
      assert.equal(
        await page
          .getByRole("link", { name: /^Ground floor plan/ })
          .getAttribute("href"),
        "/projects/demo/drawings?drawingId=sheet&versionId=v1",
      );
      await page.getByText("All stages (4)").click();
      await open("Site handover");
      await page.getByText(/Earlier updates/).click();
      await open("Garden study");
      await page.getByRole("button", { name: /View photo 1/ }).click();
      await page.getByRole("button", { name: "Next photo" }).click();
      await openText(/2 of 2/);
      await page.keyboard.press("ArrowRight");
      await openText(/1 of 2/);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      if (role === "MAIN_CLIENT" && !archived) {
        for (const item of [material, quote, change]) {
          await page
            .getByRole("link", { name: new RegExp(item.title) })
            .click();
          if (item === change) {
            await openText(/C2/);
            assert(!requests.includes("/api/changes/old"));
            await page
              .getByRole("heading", { name: item.title, exact: true })
              .last()
              .waitFor();
            assert(requests.includes("/api/changes/covered"));
            assert.equal(await page.getByText(/Revise Scope/i).count(), 0);
          } else {
            const panel = page.getByRole("region", {
              name: "Opened from your project",
            });
            await panel.waitFor();
            assert((await panel.innerText()).includes(item.title));
            assert(await panel.evaluate((e) => e === document.activeElement));
          }
          await shot(item.id);
          if (item === material) {
            assert.equal(
              await page.getByText("Kitchen", { exact: true }).count(),
              0,
            );
            await page
              .getByRole("button", { name: "Choose a material" })
              .click();
            const dialog = page.getByRole("dialog");
            await dialog.getByRole("radio").last().check();
            assert(await dialog.getByRole("radio").last().isChecked());
            await dialog
              .getByRole("button", { name: "Cancel", exact: true })
              .click();
            await page
              .getByRole("button", { name: /Show all materials/ })
              .click();
            await open("Kitchen");
          } else if (item === quote) {
            assert.equal(
              await page
                .getByRole("button", { name: "Accept Proposal" })
                .count(),
              1,
            );
          } else {
            assert(
              await page
                .getByRole("region", { name: "Request details" })
                .evaluate((e) => e === document.activeElement),
            );
          }
          await page.goBack();
          await open(shared.title);
        }
        await page.goto(base + "/projects/demo/selections?item=unavailable");
        await openText(/no longer available/);
        assert.equal(await page.getByText(/Request Selection/).count(), 0);
      }
      await page.goto(base + "/projects/demo/updates");
      await open("No published updates yet.");
      assert.equal(await page.getByText(/Add Update|Private Note|Internal Notes/i).count(), 0);
      await shot("updates");
      await page.goto(base + "/projects/demo/drawings");
      await open("Plans appear here once your project manager releases them.");
      assert.equal(await page.getByText(/assigned review versions/i).count(), 0);
      await page.goto(base + "/projects/demo/documents");
      await open("Project brief.pdf");
      assert.equal(await page.getByRole("button", { name: "Delete" }).count(), 0);
      assert.equal(await page.getByText(/Mark Internal Practice Only/i).count(), 0);
      if (!archived) {
        await open("Upload File");
        await page.goto(base + "/projects/demo/snags");
        await open("Post Comment");
        assert.equal(await page.getByText(/Internal Practice Only/i).count(), 0);
      }
      assert(
        !requests.some(
          (path) => path.includes("my-tasks") || path.includes("/admin/"),
        ),
      );
      console.log(label, "passed");
    } catch (e) {
      console.error(
        label,
        (await page.locator("body").innerText()).slice(0, 900),
        requests.slice(-10),
      );
      await page.screenshot({ path: dir + "/error.png" });
      throw e;
    } finally {
      await page.close();
    }
    async function openText(re) {
      await page.getByText(re).first().waitFor();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
