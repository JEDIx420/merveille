// Isolated browser fixtures. No requests to hosted APIs, real records or credentials.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { mockStudio, person } from "./studio-fixture.mjs";

const base = process.env.BASE_URL || "http://127.0.0.1:8818";
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const out = process.env.DEAL_SHOTS_DIR || ".private/check-deals";
await fs.mkdir(out, { recursive: true });

const cases = [
  [chromium, 1600, 1000, "wide"],
  [webkit, 390, 844, "tall"],
  [chromium, 360, 800],
  [webkit, 320, 640],
];
for (const [engine, width, height, shot] of cases) {
  const browser = await engine.launch();
  try {
    const mobile = width < 700;
    const theme = shot ? "dark" : "light";
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
      serviceWorkers: "block", colorScheme: theme, reducedMotion: "reduce",
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    const detailRequests = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/enquiries/lead_")) detailRequests.push(path);
    });
    page.on("pageerror", (err) => errors.push(err.message));
    const leads = [
      ["Cobalt & Co.", "PROPOSAL", "Campaign launch across three markets", "Intro sent", "Review media plan"],
      ["Linden Homes", "DISCUSSION", "A new booking flow for site visits", "Referral", "Confirm the brief"],
      ["Fieldwork Studio", "WON", "Spring collection rollout", "Accepted"],
      ["Orchard Supply", "DISCUSSION", "Retail partner onboarding", "Intro sent", "Review store list"],
      ["Juniper Trails", "PROPOSAL", "Seasonal campaign for group tours", "Referral", "Share project scope"],
      ["Northline Labs", "NEW", "Bring support and product teams together", "Accepted"],
      ["Atlas Freight", "DISCUSSION", "Coordinate fleet dispatch", "Referral"],
      ["Ember Goods", "PROPOSAL", "Online store redesign", "Accepted"],
      ["Tailwind Press", "WON", "Quarterly editorial calendar", "Accepted"],
      ["Opal Coffee", "PROPOSAL", "New packaging and retail displays", "Shortlisted"],
      ["Luma Sports", "NEW", "Partner campaign", "Invite sent"],
    ].map(([contact_name, lead_stage, requirements_text, source_label, next_action_text], i) => ({
      id: "lead_" + i, contact_name, lead_stage, requirements_text, source_label, next_action_text,
      revision: 1, status: i === 5 ? "CONVERTED" : "OPEN", linked_project_id: i === 5 ? "pilot" : null,
      owner_name: i % 2 ? "Sam Lee" : "Mia Roy", created_at: Date.now(),
    }));
    if (!shot) {
      leads[0].contact_name = "VeryLongCompany".repeat(7);
      leads[0].source_label = "OutreachSource".repeat(8);
    }
    const project = { id: "proj_1", name: "Spring launch", code: "SP01", status: "ACTIVE", is_archived: 0 };
    const won = leads[2];
    const writes = [];
    let principal = person;
    await mockStudio(page, theme, "off");
    await page.route("**/api/session", (route) => route.fulfill({ json: { principal } }));
    await page.route("**/api/leads?*", (route) => route.fulfill({ json: { leads } }));
    await page.route("**/api/projects", (route) => route.fulfill({ json: { projects: [
      project, { ...project, id: "hidden", is_archived: 1, name: "Archived" },
    ] } }));
    await page.route("**/api/enquiries/" + won.id, (route) => {
      const request = route.request();
      if (request.method() === "POST") {
        writes.push(request.postDataJSON());
        won.linked_project_id = project.id;
        won.revision++;
      }
      return route.fulfill({ json: { ok: true, enquiry: won, studies: [] } });
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const checkWidth = async () => assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      "horizontal overflow at " + width,
    );
    await page.goto(base + "/enquiries");
    const main = page.getByRole("navigation", { name: "Main", exact: true });
    await button("Deals").waitFor();
    if (mobile) await button("Open navigation").tap();
    const entry = main.getByRole("link", { name: "Leads & deals" });
    await entry.waitFor();
    assert.equal(await entry.getAttribute("aria-current"), "page");
    if (mobile) await button("Close menu").tap();
    await page.getByText("Luma Sports", { exact: true }).waitFor();
    await button("Deals").click();
    await page.getByText("7 open · 3 won", { exact: true }).waitFor();
    assert.equal(await page.getByText("Luma Sports", { exact: true }).count(), 0);
    await page.getByText("Intro sent", { exact: true }).first().waitFor();
    await checkWidth();
    async function capture() {
      if (!shot) return;
      await page.mouse.move(2, 2);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: out + "/deals-" + shot + ".png", animations: "disabled", style: "nextjs-portal{display:none!important}" });
    }
    if (mobile) await capture();
    await page.getByRole("tab", { name: "Board" }).click();
    await page.getByRole("heading", { name: /Won 3/ }).waitFor();
    await page.getByText("Intro sent", { exact: true }).first().waitFor();
    await checkWidth();
    if (!mobile) await capture();
    // Loading the board must not fetch a detail page for every visible card.
    assert.deepEqual(detailRequests, []);
    await page.getByRole("link", { name: won.contact_name, exact: true }).click();
    await button("Link existing project").click();
    await page.getByLabel("Existing project", { exact: true }).click();
    assert.equal(await page.getByRole("option", { name: /Archived/ }).count(), 0);
    await page.getByRole("option", { name: /Spring launch/ }).click();
    assert.equal(writes.length, 0);
    await checkWidth();
    await button("Confirm link").click();
    await page.getByText("Project linked.", { exact: true }).waitFor();
    assert.deepEqual(writes, [{ action: "LINK_PROJECT", projectId: project.id, revision: 1 }]);
    assert.equal(await page.getByRole("link", { name: /Open project/ }).getAttribute("href"), "/projects/proj_1/overview");
    await checkWidth();
    principal = { ...person, roles: [], projectMemberships: [], intakeAccess: true };
    await page.reload();
    await page.getByRole("heading", { name: won.contact_name }).waitFor();
    assert.equal(await page.getByRole("link", { name: /Open project/ }).count(), 0);
    assert.equal(await button("Link existing project").count(), 0);
    await page.goto(base + "/enquiries");
    await button("Deals").waitFor();
    principal = { ...principal, intakeAccess: false };
    await page.reload();
    await page.getByText(/Ask an administrator for lead intake access/).waitFor();
    assert.equal(await button("Deals").count(), 0);
    assert.deepEqual(errors, []);
    console.log(engine.name(), width, "navigation, deals, linked project, intake and denied access passed");
  } finally {
    await browser.close();
  }
}
