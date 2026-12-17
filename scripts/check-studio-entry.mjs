/** Touch interactions on a compiled loopback Worker using fictional API responses. */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, webkit, devices } from "playwright";
import { mockStudio, person, project } from "./studio-fixture.mjs";

const baseURL = process.env.BASE_URL || "http://127.0.0.1:8818";
assert.match(baseURL, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const output = process.env.BROWSER_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const path = "/projects/" + project.id + "/";
const projectApi = "/api" + path;
const sample = {
  id: "lead-a",
  contact_name: "Sample",
  revision: 1,
  status: "LOST",
  lead_stage: "LOST",
  lead_manager_id: person.id,
};
const observation = {
  id: "obs-a",
  sharing_status: "INTERNAL",
  observed_status_text: "Initial record",
  recorded_by_user_id: person.id,
  last_checked_date: "2026-12-10",
  source_description: "Manual check",
};
const drawing = {
  id: "drawing-a",
  title: "Plan",
  drawing_number: "01",
  discipline: "ARCHITECTURAL",
  project_id: project.id,
};
async function run(browserType, device, theme) {
  const browser = await browserType.launch();
  const page = await browser.newPage({
    ...devices[device],
    baseURL,
    serviceWorkers: "block",
  });
  const prefix = browserType.name() + "-" + theme;
  const button = (name) => page.getByRole("button", { name, exact: true });
  const shot = async (name) => {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      name + " overflow",
    );
    assert.equal(await page.locator("select:visible").count(), 0);
    if (output)
      await page.screenshot({
        path: output + "/" + prefix + "-" + name + ".png",
        scale: "css",
        animations: "disabled",
      });
  };
  const problems = [];
  page.on("pageerror", (err) => problems.push(err.message));
  page.setDefaultTimeout(12500);
  try {
    await mockStudio(page, theme, "full");
    let lead = { ...sample },
      archived = false,
      uploads = 0;
    const keys = [],
      records = [],
      parts = [];
    await page.route("**/api/**", (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        p = url.pathname;
      const json = (data) => route.fulfill({ json: data });
      if (p === "/api/session")
        return json({
          principal: {
            ...person,
            projectMemberships: [
              {
                ...person.projectMemberships[0],
                financeAuthor: true,
                financeAccess: true,
              },
            ],
          },
        });
      if (p === "/api/projects/" + project.id)
        return json({
          project: {
            ...project,
            revision: 1,
            is_archived: +archived,
            status: archived ? "ARCHIVED" : "ACTIVE",
          },
          stages: [],
        });
      if (p === projectApi + "archive") {
        const body = req.postDataJSON();
        if (body.reason === "Test archive" && body.expectedRevision === 1)
          archived = body.action === "archive";
        return json({ ok: true });
      }
      if (p === "/api/enquiries" && req.method() === "POST") {
        keys.push(req.postDataJSON().requestKey);
        if (keys.length === 1) return route.abort();
        return json({ ok: true, id: "lead-a" });
      }
      if (p === "/api/enquiries/lead-a")
        return json({
          enquiry: {
            ...lead,
            contact_name: "Saved enquiry",
            created_at: Date.now(),
          },
          studies: [],
        });
      if (p === "/api/people") return json({ people: [] });
      if (p === "/api/leads") {
        if (req.method() === "POST") {
          const body = req.postDataJSON();
          lead = {
            ...lead,
            status: body.action === "trash" ? "TRASHED" : "LOST",
            revision: lead.revision + 1,
          };
          return json({ ok: true });
        }
        return json({
          leads:
            (url.searchParams.get("filter") === "TRASH") ===
            (lead.status === "TRASHED")
              ? [lead]
              : [],
        });
      }
      if (p === projectApi + "permits") {
        if (req.method() === "POST") {
          records.push(req.postDataJSON());
          return json({ ok: true });
        }
        return json({
          permits: [
            {
              milestoneId: "test",
              milestoneType: "SANCTION",
              observations: [observation],
            },
          ],
        });
      }
      if (p === projectApi + "drawings") return json({ drawings: [drawing] });
      if (p === "/api/drawings/drawing-a")
        return json({ drawing, versions: [] });
      if (p === projectApi + "finance/quotes")
        return json({
          quotations: [
            {
              id: "a",
              version_number: 3,
              title: "Studio scope",
              status: "ACCEPTED",
              required_advance_minor: 200,
              total_amount_minor: 400,
              currency: "INR",
              items: [
                {
                  id: "1",
                  description: "Visit",
                  quantity: 1,
                  unit_rate_minor: 400,
                  amount_minor: 400,
                },
              ],
            },
          ],
        });
      if (p === "/api/files/init") {
        uploads++;
        return json({
          sessionId: "file" + uploads,
          chunkSize: 8 * 1024 * 1024,
        });
      }
      if (p === "/api/files/part") {
        parts.push(req.postDataBuffer().length);
        return json({ etag: "sample" });
      }
      if (p === "/api/files/complete")
        return json({ fileId: "ready" + uploads });
      return route.fallback();
    });
    const upload = async () =>
      page
        .locator('input[type="file"]')
        .setInputFiles({
          name: "Plan.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-1.4"),
        });
    // Project celebration reads run after the first idle period. Finish
    // the read before replacing the document, including on slower phones.
    const withCelebrationRead = async (action) => {
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => new URL(r.url()).pathname === "/api/celebrations" && r.ok(),
        ),
        action(),
      ]);
      assert.equal(await response.finished(), null);
    };
    const visitProject = (url) => withCelebrationRead(() => page.goto(url));
    await visitProject("/projects");
    const modes = page.locator('[aria-label="Project views"]');
    for (const mode of ["Board", "List", "Cards"]) {
      const tab = modes.getByRole("button", { name: mode, exact: true });
      await tab.tap();
      await page.waitForFunction(
        (value) =>
          Array.from(
            document.querySelectorAll(
              '[aria-label="Project views"] [aria-pressed=true]',
            ),
          ).some((el) => el.textContent.includes(value)),
        mode,
      );
      const fit = await tab.evaluate((el) => {
        const rect = el.getBoundingClientRect(),
          track = el.parentElement.getBoundingClientRect();
        return [
          rect.height,
          parseFloat(getComputedStyle(el).borderTopLeftRadius),
          rect.top - track.top,
          track.bottom - rect.bottom,
          rect.left - track.left,
          track.right - rect.right,
        ];
      });
      assert.ok(
        fit[0] >= 44 && fit[1] >= fit[0] / 2 && Math.min(...fit.slice(2)) >= 3,
        JSON.stringify(fit),
      );
      await shot(mode);
    }
    await page.waitForLoadState("networkidle");
    await page.goto("/enquiries/new");
    await page.locator("#contactName").fill("Example");
    await page.locator("#contactEmail").fill("case@example.invalid");
    await page.locator("#siteLocation").fill("Sample");
    await button("Record Enquiry").tap();
    await page.getByText(/Couldn’t confirm/).waitFor();
    await shot("retry");
    await button("Record Enquiry").tap();
    await page.waitForURL("**/enquiries/lead-a");
    await page.getByRole("heading", { name: "Saved enquiry" }).waitFor();
    assert.ok(keys[0] && keys.length === 2 && keys[0] === keys[1]);
    await page.waitForLoadState("networkidle");
    await page.goto("/enquiries");
    await button("Move to Trash").tap();
    await button("Confirm").tap();
    await page.getByText(/Lead moved to Trash/).waitFor();
    await button("Trash").tap();
    await button("Restore").tap();
    await page.getByText("Lead restored.").waitFor();
    await page.waitForLoadState("networkidle");
    await visitProject(path + "overview");
    await button("Archive project").tap();
    await page.locator("dialog textarea").fill("Test archive");
    await shot("archive");
    // Closing a dialog schedules another read after the save.
    await withCelebrationRead(() =>
      page.locator('dialog button[type="submit"]').tap(),
    );
    await button("Reopen project").waitFor();
    archived = false;
    await page.waitForLoadState("networkidle");
    await visitProject(path + "permits");
    await button("Edit entry").tap();
    await page.locator("#statusText").fill("Corrected entry");
    await upload();
    await button("Detach").waitFor();
    await shot("permit");
    await withCelebrationRead(() => button("Save correction").tap());
    await page.locator("dialog[open]").waitFor({ state: "hidden" });
    assert.equal(records[0].replaces, observation.id);
    assert.deepEqual(records[0].files, [
      { fileId: "ready1", isClientShared: false },
    ]);
    await page.waitForLoadState("networkidle");
    await visitProject(path + "drawings");
    await button("Open drawing Plan").evaluate((el) =>
      el.scrollIntoView({ block: "center" }),
    );
    await button("Open drawing Plan").tap();
    await button("Add revision").tap();
    await upload();
    await page.getByText("Plan.pdf", { exact: true }).first().waitFor();
    await shot("revision");
    assert.deepEqual(parts, [8, 8]);
    await page.waitForLoadState("networkidle");
    await visitProject(path + "finance");
    await button("Revise quotation").tap();
    assert.equal(
      await page.locator("dialog input").first().inputValue(),
      "Studio scope",
    );
    await shot("quote");
    assert.deepEqual(problems, []);
    console.log(
      prefix,
      "touch controls, lost response, lead recovery, archive, permit, drawing and quote passed",
    );
  } catch (error) {
    if (output)
      await page.screenshot({
        path: output + "/" + prefix + "-failure.png",
        scale: "css",
        animations: "disabled",
      });
    console.error(
      prefix,
      await page
        .locator("body")
        .innerText()
        .then((t) => t.slice(-500)),
    );
    throw error;
  } finally {
    await browser.close();
  }
}
await Promise.all([
  run(webkit, "iPhone 13", "dark"),
  run(chromium, "Pixel 7", "light"),
]);
