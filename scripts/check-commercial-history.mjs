import { chooseOption } from "./studio-picker.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const env = process.env.BASE_URL || "http://localhost:3071";
assert.match(env, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const out = process.env.BROWSER_OUTPUT || ".private/commercial-history";
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1390, height: 920 } });

const diary = [],
  posts = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(6500);
let role = "ADMIN",
  mode = "LEGACY_PORTAL",
  fail = "",
  theme = "dark";
const report = {
  reportingBasis: "Issued Invoices & Incurred Costs (Accrual Basis)",
  currency: "INR",
  period: { startDate: "2026-01-01", endDate: "2026-12-31" },
  invoicedAmountMinor: 15120000,
  moneyReceivedMinor: 9800000,
  directExpensesMinor: 1111000,
  consultantFeesMinor: 3020000,
  salariesMinor: 2250000,
  operatingProfitMinor: 8739000,
};
const expenses = [
  {
    category: "Site travel",
    incurred_date: "2026-03-20",
    status: "APPROVED",
    description: "Workshop visit",
    amount_minor: 75000,
    id: "expense_1",
    project_name: "Alpine Studio",
    submitter_name: "Fictional manager",
    currency: "INR",
  },
  {
    category: "Lighting",
    incurred_date: "2026-01-25",
    status: "SUBMITTED",
    description: "Sample lights",
    amount_minor: 123000,
    id: "expense_2",
    submitter_name: "Fictional manager",
    currency: "INR",
  },
];
const bills = [
  {
    id: "bill_1",
    consultant_name: "Fictional consultant",
    status: "POSTED",
    project_name: "Alpine Studio",
    discipline: "Structural",
    bill_date: "2026-05-17",
    amount_minor: 562100,
    bill_reference: "ST-001",
    currency: "INR",
  },
];
const payroll = [
  {
    id: "pr_1",
    employee_name: "Fictional architect",
    period_month: "2026-05",
    gross_salary_minor: 1234567,
    status: "POSTED",
  },
];
const periods = [
  {
    period_label: "November 2026",
    id: "period_1",
    start_date: "2026-11-01",
    end_date: "2026-11-30",
    is_closed: false,
  },
];
await page.route("**/api/**", async (route) => {
  const req = route.request(),
    p = new URL(req.url()).pathname;
  diary.push(p);
  if (p === fail) {
    return route.fulfill({
      status: 503,
      json: { error: "Temporary read failure" },
    });
  }
  if (req.method() === "POST") {
    posts.push([p, req.postDataJSON()]);
    return route.fulfill({ json: { ok: true } });
  }
  const data =
    {
      "/api/session": {
        principal: {
          id: "fictional-" + role,
          orgId: "demo",
          name: "Fictional tester",
          email: "test@example.invalid",
          role,
          roles: [role],
          projectMemberships: [],
        },
      },
      "/api/preferences/appearance": { theme, celebrations: "off" },
      "/api/celebrations": { events: [] },
      "/api/finance/reports": { report, commercialMode: mode },
      "/api/finance/expenses": { expenses },
      "/api/finance/consultants": { bills },
      "/api/finance/payroll": { payroll },
      "/api/finance/periods": { periods },
      "/api/projects": {
        projects: [
          { id: "p", name: "Alpine Studio" },
          { id: "z", name: "No consultants" },
        ],
      },
      "/api/projects/p/participants": {
        participants: [
          { id: "c", roles: ["CONSULTANT"], name: "Fictional consultant" },
        ],
      },
      "/api/projects/z/participants": { participants: [] },
      "/api/people": {
        people: [
          {
            id: "arch",
            name: "Fictional architect",
            status: "ACTIVE",
            projects: [{ project_role: "TEAM_MEMBER" }],
          },
        ],
      },
    }[p] || {};
  return route.fulfill({ json: data });
});
const button = (name) => page.getByRole("button", { name, exact: true }),
  pick = (name) => page.getByLabel(name, { exact: true }),
  by = (name) => page.getByText(name, { exact: true });
const start = async () => {
  await page.goto(env + "/finance");
  await by("Issued invoices").waitFor();
};
const check = (s, ok = true) => {
  assert.ok(ok, s);
  console.log("ok", s);
};
const fit = async () =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const screen = async (name) =>
  page.screenshot({ path: out + "/finance-" + name + ".png", fullPage: true });
try {
  await start();
  check(
    "No payroll lookup before the admin opens the payroll tab",
    !diary.includes("/api/finance/payroll"),
  );
  await screen("overview");
  await by("Accounting periods").click();
  await button("Close period").click();
  await chooseOption(pick("Open accounting period"), "period_1");
  await button("Review period closure").click();
  await page.getByText(/Close November 2026/).waitFor();
  await button("Confirm").click();
  await by("Accounting period closed.").waitFor();
  check(
    "Closing is specific and confirmed",
    posts.at(-1)[1].periodId === "period_1",
  );
  await button("Expenses").click();
  await chooseOption(pick("Filter by expense heading"), "Lighting");
  await by("Sample lights").waitFor();
  check("Filters by heading", (await by("Workshop visit").count()) === 0);
  await button("Record expense").click();
  const dialog = page.getByRole("dialog", { name: "Record expense" });
  await pick("Project (optional)").click();
  await page.getByRole("option",{name:"Alpine Studio",exact:true}).waitFor();
  await page.keyboard.press("Escape");
  await pick("Expense heading").click();
  await page.getByRole("listbox").waitFor();
  check(
    "Suggested prior headings available",
    (await page.getByRole("option").count()) === 2,
  );
  await page.keyboard.press("Escape");
  await dialog
    .getByLabel("Expense heading", { exact: true })
    .fill("   Furniture    ");
  await pick("Description").fill("  Sample chairs  ");
  await pick("Amount (₹)").fill("803.77");
  await pick("Record date").fill("2026-05-01");
  await button("Save record").click();
  await by("Record submitted for approval.").waitFor();
  check(
    "Heading trimmed, overhead maintained, amount saved in paise",
    posts.at(-1)[1].category === "Furniture" &&
      !("projectId" in posts.at(-1)[1]) &&
      posts.at(-1)[1].amountMinor === 80377,
  );
  await button("Approve").click();
  await button("Confirm").click();
  await by("Record approved.").waitFor();
  check(
    "Expense approval preserved",
    posts.at(-1)[1].expenseId === "expense_2",
  );
  await button("Consultant bills").click();
  await button("Record consultant bill").click();
  await chooseOption(pick("Project"), "p");
  await chooseOption(pick("Consultant"), "c");
  await chooseOption(pick("Project"), "z");
  await page.getByText(/no assigned consultants/).waitFor();
  check(
    "Changing project clears old consultant",
    await pick("Consultant").isDisabled(),
  );
  await button("Cancel").click();
  await button("Payroll").click();
  await by("Fictional architect").waitFor();
  check("Admin can see payroll");
  await page.setViewportSize({ width: 375, height: 812 });
  theme = "light";
  mode = "EXTERNAL";
  await start();
  check("Phone width has no overflow on summary", await fit());
  await screen("phone");
  for (const [tab, action] of [
    ["Expenses", "Record expense"],
    ["Consultant bills", "Record consultant bill"],
    ["Payroll", "Record payroll"],
  ]) {
    await button(tab).click();
    await by(
      "New entries are handled in the practice’s external system.",
    ).waitFor();
    check(
      tab + " is history only and fits on phone",
      !(await button(action).count()) && (await fit()),
    );
  }
  fail = "/api/finance/expenses";
  await button("Expenses").click();
  await by("Temporary read failure").waitFor();
  fail = "";
  await button("Try again").click();
  await by("Workshop visit").waitFor();
  check("Retry recovers from a failed request");
  role = "OWNER";
  diary.length = 0;
  await start();
  check(
    "Owner sees summary and makes no detail or payroll requests",
    !(await button("Payroll").count()) &&
      !(await by("Operating profit").count()) &&
      diary.filter(
        (p) => p.startsWith("/api/finance/") && p !== "/api/finance/reports",
      ).length === 0,
  );
  role = "MAIN_CLIENT";
  diary.length = 0;
  await page.goto(env + "/finance");
  await page.getByText(/Only administrators and owners/).waitFor();
  check(
    "Client never requests reports",
    !diary.includes("/api/finance/reports"),
  );
  check("No browser errors", !errors.length);
} catch (e) {
  await screen("error");
  console.log((await page.locator("body").innerText()).slice(-750), errors);
  throw e;
} finally {
  await browser.close();
}
