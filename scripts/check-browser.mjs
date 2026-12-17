import { chooseOption } from "./studio-picker.mjs";
import { chromium, webkit, devices } from "playwright";
import fs from "node:fs";
const out = process.env.BROWSER_OUTPUT || new URL("../docs/evidence/remediation/ui", import.meta.url)
  .pathname + (process.env.BROWSER_THEME ? "/experience-"+process.env.BROWSER_THEME : "");
const base = process.env.BASE_URL || "http://localhost:3021";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base)) throw new Error("Browser fixtures require localhost");
fs.mkdirSync(out, { recursive: true });
const phone = process.env.BROWSER_PHONE;
if (phone && !["iphone", "android"].includes(phone)) throw new Error("Use iphone or android");
const profile = phone && devices[phone === "iphone" ? "iPhone 13" : "Pixel 7"];
const browser = await (phone === "iphone" ? webkit : chromium).launch({ headless: true });
const actions = [];
const project = {
  id: "prj_review",
  name: "Courtyard House",
  code: "MD-026",
  stage: "DESIGN_DEVELOPMENT",
  status: "ACTIVE",
  revision: 1,
  is_archived: 0,
  site_location: "Fictional site",
  quote_accepted_at: 1,
  advance_confirmed_at: 1,
};
const principal = {
  id: "review_manager",
  name: "Review manager",
  email: "review@example.invalid",
  roles: ["TEAM_MEMBER"],
  intakeAccess:true,
  role: "MANAGER",
  orgId: "org_review",
  projectMemberships: [
    {
      projectId: project.id,
      projectRole: "MANAGER",
      roles: ["MANAGER"],
      financeAccess: true,
      financeAuthor: true,
      invoiceIssue: true,
    },
  ],
};
const waiting = [
  {
    id: "one",
    entityType: "TASK",
    entityId: "task_review",
    projectId: project.id,
    projectName: project.name,
    title: "Coordinate structural set",
    description: "Confirm the revised lintel details.",
    requiredAction: "Open task",
    isOverdue: true,
    dueDate: "2026-11-23",
    link: "/projects/prj_review/tasks",
    urgency: "HIGH",
  },
  {
    id: "two",
    entityType: "DRAWING_RELEASE",
    entityId: "drawing_review",
    projectId: project.id,
    projectName: project.name,
    title: "Ground floor plan · revision C",
    description: "Consultant review complete.",
    requiredAction: "Release drawing",
    isOverdue: false,
    dueDate: null,
    link: "/projects/prj_review/drawings",
    urgency: "NORMAL",
  },
  {
    id: "three",
    entityType: "TASK",
    entityId: "task_future",
    projectId: project.id,
    projectName: project.name,
    title: "Review finish samples",
    description: "Site visit preparation.",
    requiredAction: "Open task",
    isOverdue: false,
    dueDate: "2026-11-28",
    link: "/projects/prj_review/tasks",
    urgency: "NORMAL",
  },
];
let mode = "manager",
  fail = false,
  interrupt = false,
  failSettlementOnce = false,
  longFilename=false;
const page = await browser.newPage(profile ? { ...profile, serviceWorkers: "block" } : {});
let appearance={theme:process.env.BROWSER_THEME||'dark',celebrations:'full'};
let celebrationEvents=[];const claimedCelebrations=new Set();
await page.addInitScript(v=>localStorage.setItem('merveille-appearance',JSON.stringify(v)),appearance);

async function visit(url) {
  // The celebration read is intentionally deferred past networkidle. Let
  // the phone fixture finish it before tearing down the entire document.
  const path = new URL(url).pathname;
  const expectsCelebrations = profile && (path === "/" ||
    /^\/(projects|overview|waiting|finance)(\/|$)/.test(path));
  const celebrations = expectsCelebrations && page.waitForResponse(
    r => new URL(r.url()).pathname === "/api/celebrations" && r.ok(),
    { timeout: 15000 },
  );
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
  } catch (e) {
    if (!String(e.message).includes("ERR_ABORTED")) throw e;
    await page.waitForTimeout(250);
    await page.goto(url, { waitUntil: "domcontentloaded" });
  }
  await page.waitForFunction(
    () =>
      document.querySelector("#main-content") || document.querySelector("h1"),
    {},
    { timeout: 10000 },
  );
  await page.evaluate(() => document.fonts.ready);
  if (profile) {
    if (celebrations) await (await celebrations).finished();
    await page.waitForLoadState("networkidle");
  }
}
async function buttonContrast(selector='body') {
  return page.locator(selector).evaluate(root=>{
    const rgb = (value) => {
          // Computed color-mix() can return color(srgb ...) with channels in [0,1].
          const scale = value.startsWith("color(srgb ") ? 255 : 1;
          const n = value.match(/-?[\d.]+(?:e[+-]?\d+)?/gi)?.map(Number) || [0, 0, 0, 0];
          return [n[0] * scale, n[1] * scale, n[2] * scale, n[3] ?? 1];
        };
        const blend=(top,bottom)=>top.slice(0,3).map((n,i)=>n*top[3]+bottom[i]*(1-top[3]));
    const luminance=c=>c.map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
    const failures=[];
    for(const button of root.querySelectorAll('button')) {
      if(!button.getClientRects().length||button.disabled||button.getAttribute('aria-disabled')==='true'||!/[A-Za-z0-9]/.test(button.innerText))continue;
      const nodes=[];for(let n=button;n;n=n.parentElement)nodes.unshift(n);
      let bg=[255,255,255];for(const n of nodes)bg=blend(rgb(getComputedStyle(n).backgroundColor),bg);
      const fg=blend(rgb(getComputedStyle(button).color),bg),a=luminance(fg),b=luminance(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      if(ratio<4.5)failures.push({text:button.innerText.trim().slice(0,80),ratio:Number(ratio.toFixed(2))});
    }
    return failures;
  });
}
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/api/**", async (route) => {
  const url = new URL(route.request().url());
  if(url.pathname==='/api/preferences/appearance') {
    if(route.request().method()==='PUT')appearance=route.request().postDataJSON();
    return route.fulfill({contentType:'application/json',body:JSON.stringify(appearance)});
  }
  if(url.pathname==='/api/celebrations')return route.fulfill({contentType:'application/json',body:JSON.stringify({events:celebrationEvents.filter(e=>!claimedCelebrations.has(e.id))})});
  if(url.pathname==='/api/celebrations/claim'){const {id}=route.request().postDataJSON();const claimed=!claimedCelebrations.has(id);claimedCelebrations.add(id);return route.fulfill({contentType:'application/json',body:JSON.stringify({claimed})});}
  if (route.request().method() === "POST") {
    const payload = route.request().postDataJSON();
    actions.push({ path: url.pathname, payload });
    if (payload.action === "REPORT" && failSettlementOnce) {
      failSettlementOnce = false;
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: "The payment could not be recorded. Try again.",
        }),
      });
    }
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        invitationUrl:
          "/invite/accept#token=browser-test-only-not-a-real-token",
      }),
    });
  }
  if (interrupt && url.pathname.endsWith("/tasks"))
    return route.abort("internetdisconnected");
  if (fail && url.pathname === "/api/projects")
    return route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        error: "The workspace is temporarily unavailable. Try again.",
      }),
    });
  let d = {
    ok: true,
    projects: [project],
    people: [
      {
        id: "review_manager",
        name: "Fictional team member",
        email: "person@example.invalid",
        status: "ACTIVE",
        roles: [],
        projects: [
          {
            project_id: project.id,
            project_role: "MANAGER",
            finance_access: 1,
            finance_author: 1,
            invoice_issue: 1,
          },
        ],
        createdAt: 1795521600000,
        accessHistory: [
          {
            id: "audit_fixture",
            action: "GRANTS_UPDATED",
            actor_name: "Fictional administrator",
            reason: "Assigned to the fictional review project",
            created_at: 1795521600000,
            new_state: JSON.stringify({
              roles: [],
              projects: [
                {
                  projectId: project.id,
                  roles: ["MANAGER"],
                  financeAccess: true,
                },
              ],
            }),
          },
        ],
      },
    ],
    invitations: [{ id: "accepted_fixture", display_name: "Fictional accepted member", email: "accepted@example.invalid", status: "ACCEPTED", expires_at: 1, accepted_at: 2 }],
    items: [],
    files: [],
    drawings: [],
    tasks: [],
    snags: [],
    changes: [],
    updates: [],
    milestones: [],
    quotations: [],
    schedules: [],
    invoices: [],
    receipts: [],
    references: [],
    selections: [],
    announcements: [],
    notifications: [],
    expenses: [],
    consultantBills: [],
    payroll: [],
    periods: [],
    participants: [],
    deliveryMode: "unavailable",
    preferences: { whatsapp_enabled: 0 },
  };
  if (url.pathname === "/api/session" && mode === "signed-out")
    return route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: "Sign in required" }),
    });
  if (url.pathname === "/api/session")
    d = {
      principal: ["admin", "archive-admin"].includes(mode)
        ? {
            ...principal,
            roles: ["ADMIN"],
            role: "ADMIN",
            name: "Review administrator",
            authenticatedAt: Date.now(),
          }
        : mode === "client"
          ? {
              ...principal,
              role: "MAIN_CLIENT",
              roles: [],
              intakeAccess: false,
              name: "Review client",
              projectMemberships: [
                {
                  projectId: project.id,
                  projectRole: "MAIN_CLIENT",
                  roles: ["MAIN_CLIENT"],
                  contractualAuthority: true,
                },
              ],
            }
          : principal,
    };
  if(url.pathname==='/api/enquiries/prj_review')d={enquiry:{id:'prj_review',contact_name:'Fictional enquiry contact',contact_email:'enquiry@example.invalid',contact_phone:null,site_location:'Fictional site',requirements_text:'A courtyard home with shared living spaces.',status:'NEW',created_at:1795521600000,revision:1},studies:[]};
  if(url.pathname==='/api/archive')d={projects:[]};
  if (url.pathname === "/api/dashboard/overview")
    d = {
      principal,
      waitingItems: waiting,
      activeProjects: [project],
      firmFinance: null,
    };
  if(url.pathname.endsWith("/progress")) d={total:0,completed:0,open:0,overdue:0,percent:0,weeks:[],historyAvailable:false};
  if (url.pathname === "/api/dashboard/waiting") d = { items: waiting };
  if (url.pathname === "/api/projects/prj_review/planning") d={tasks:[],dependencies:[],canManage:false,archived:false,truncated:false};
  if (url.pathname === "/api/projects/prj_review")
    d = {
      project:
        mode === "archive-admin"
          ? { ...project, is_archived: 1, status: "ARCHIVED" }
          : project,
      onboarding: mode==='admin'?{handover_notes:"Fictional handover record.",commercial_notes:"Fictional reconciliation notes."}:null,
      stages: [],
      members: [],
      events: [],
    };
  if (mode === "archive-admin" && url.pathname.endsWith("/finance/invoices"))
    d = {
      invoices: [
        {
          id: "invoice_existing",
          invoice_number: "MD-TEST-01",
          status: "ISSUED",
          outstanding_minor: 250000,
          allocated_minor: 0,
          total_minor: 250000,
          current_version_number: 1,
          versions: [],
        },
      ],
    };
  if (url.pathname.endsWith("/client-overview"))
    d = {
      project: {
        ...project,
        currentStageName: "Design development",
        nextMilestone: {
          name: "Finish sample review",
          targetDate: "2026-11-28",
        },
      },
      publishedUpdates: [
        {
          id: "update_review",
          title: "The next level of detail",
          body: "The structural layout is coordinated. We are refining the courtyard openings and reviewing finish samples before the next site meeting.",
          publishedAt: 1795521600000,
        },
      ],
      releasedDrawings: [
        {
          id: "drawing_review",
          drawingNumber: "A-101",
          title: "Ground floor plan",
          versionNumber: "C",
          fileId: "file_review",
          releasedAt: 1795521600000,
        },
      ],
      billingSummary: {
        totalInvoicedMinor: 25000000,
        totalPaidMinor: 15000000,
        outstandingBalanceMinor: 10000000,
        nextDueInvoice: {
          invoiceNumber: "MD-2026-026",
          balanceMinor: 10000000,
          dueDate: "2026-12-01",
        },
      },
      pendingDecisions: {
        quotations: [],
        changeRequests: [],
        materialSelections: [],
      },
    };
  if (url.pathname.endsWith("/drawings"))
    d = {
      drawings: [
        {
          id: "drawing_review",
          drawing_number: "A-101",
          title: "Ground floor plan",
          discipline: "ARCHITECTURAL",
          current_version_label: "B",
          current_released_version_id: "version_old",
          released_at: 1795521600000,
          is_withdrawn: 0,
        },
      ],
    };
  const linkedRevision = url.pathname === "/api/projects/prj_review/drawings" && url.searchParams.get("versionId");
  if (linkedRevision && !["version_review","version_old"].includes(linkedRevision))
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({error: "This revision is unavailable."}) });
  if (url.pathname === "/api/drawings/drawing_review" || linkedRevision)
    d = {
      drawing: {
        id: "drawing_review",
        drawing_number: "A-101",
        title: "Ground floor plan",
        current_released_version_id: "version_old",
      },
      versions: [
        {
          id: "version_review",
          version_label: "C",
          status: "CONSULTANT_APPROVED",
          file_id: "file_review",
          file_name: longFilename?"CourtyardHouseGroundFloorPlanRevisionCFullSizeApprovedIssuedForConstruction20261124.svg":"Ground-floor-plan.svg",
          mime_type: "image/svg+xml",
          created_at: 1795521600000,
          author_name: "Design team",
          submission_note:
            "Courtyard openings coordinated with the structural set.",
          reviews: [
            {
              id: "review_1",
              consultant_name: "Structural reviewer",
              consultant_user_id: "review_consultant",
              status: "APPROVED",
              decision_reason: "Coordinated lintel and column positions.",
            },
          ],
        },
      ],
    };
  if (linkedRevision) {
    d.versionId = linkedRevision;
    d.versions.push({
      id:"version_old", version_label:"B", status:"RELEASED",
      file_id:"file_old", file_name:"Ground-floor-plan-B.svg", mime_type:"image/svg+xml",
      created_at:1795381600000, released_at:1795491600000, reviews:[],
    });
  }
  if (url.pathname.startsWith("/api/files/file_old/"))
    return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="760" height="620" viewBox="0 0 760 620"><rect width="760" height="620" fill="#fff"/><path stroke="#344054" fill="none" stroke-width="3" d="M80 80h600v460H80z M80 230h230v310 M450 80v320h230 M310 400h370 M310 230h140 M310 80v100 M80 400h230"/><text x="80" y="585">A-101 · Revision B</text></svg>',
    });
  if (url.pathname.startsWith("/api/files/"))
    return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="760" height="620" viewBox="0 0 760 620"><rect width="760" height="620" fill="#fff"/><g stroke="#344054" fill="none" stroke-width="3"><path d="M80 80h600v460H80z M80 230h230v310 M450 80v320h230 M310 400h370 M310 230h140 M310 80v100 M80 400h230"/><rect x="335" y="255" width="90" height="115" stroke-width="1" stroke-dasharray="4 4"/></g><g fill="#667085" font-size="13" font-family="sans-serif"><text x="155" y="160">LIVING</text><text x="500" y="240">BEDROOM</text><text x="340" y="310">COURTYARD</text><text x="140" y="485">KITCHEN</text><text x="480" y="485">DINING</text><text x="80" y="585">A-101 · Ground floor plan · Review fixture</text></g></svg>',
    });
  return route.fulfill({
    contentType: "application/json",
    body: JSON.stringify(d),
  });
});
const results = [];
for (const size of profile ? [profile.viewport] : process.env.BROWSER_SCOPE === "actions"
  ? []
  : [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
  await page.setViewportSize(size);
  for (const path of [
    "/overview",
    "/projects",
    "/projects/new",
    "/projects/prj_review/onboarding",
    "/waiting",
    "/archive",
    "/enquiries",
    "/enquiries/new",
    "/enquiries/prj_review",
    "/finance",
    "/performance",
    "/notifications",
    "/insights",
    "/help",
    "/people",
    "/people/review_manager",
    "/projects/prj_review/overview",
    "/projects/prj_review/tasks",
    "/projects/prj_review/timeline",
    "/projects/prj_review/drawings",
    "/projects/prj_review/documents",
    "/projects/prj_review/updates",
    "/projects/prj_review/permits",
    "/projects/prj_review/finance",
    "/projects/prj_review/selections",
    "/projects/prj_review/changes",
    "/projects/prj_review/snags",
    "/reviews",
    "/settings/notifications",
    "/projects/prj_review/materials",
    "/",
    "/access-denied",
    "/missing-route",
  ].filter(
    (path) =>
      !process.env.BROWSER_ROUTES ||
      process.env.BROWSER_ROUTES.split(",").includes(path),
  )) {
    mode=path.startsWith('/people')||path==='/finance'||path==='/projects/new'||path.endsWith('/onboarding')?'admin':path==='/performance'?'owner':'manager';
    await visit(base + path);
    await page.waitForTimeout(100);
    console.log(size.width, path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth + 1,
    );
    const heading = await page
      .locator("h1")
      .first()
      .textContent()
      .catch(() => null);
    results.push({
      path,
      width: size.width,
      overflow,
      contrastFailures: await buttonContrast(),
      heading,
      healthyView: !!heading && heading !== 'Unable to open this page',
      fontLoaded: await page.evaluate(() =>
        document.fonts.check("400 15px Inter"),
      ),
      controlsReadable: await page.evaluate((minimum) =>
        Array.from(document.querySelectorAll("input,select,textarea"))
          .filter((el) => el.getClientRects().length)
          .every((el) => parseFloat(getComputedStyle(el).fontSize) >= minimum),
        size.width <= 700 ? 16 : 12,
      ),
    });
    if (path === "/overview")
      await page.screenshot({
        path: `${out}/overview-${size.width}.png`,
        fullPage: true,
      });
    if (path.endsWith("/drawings")) {
      await page.getByRole("button", { name: "Open drawing" }).click();
      await page.waitForTimeout(100);
      await page
        .locator("[class*=tableWrap]")
        .evaluateAll((nodes) => nodes.forEach((n) => (n.scrollLeft = 0)));
      await page.screenshot({
        path: `${out}/drawing-review-${size.width}.png`,
        fullPage: true,
      });
    }
  }
  mode = "client";
  await visit(base + "/projects/prj_review/overview");
  await page.waitForTimeout(100);
  results.push({case:"external client navigation",width:size.width,healthyView:await page.getByRole("link",{name:"Enquiries",exact:true}).count()===0});
  await page.screenshot({
    path: `${out}/client-home-${size.width}.png`,
    fullPage: true,
  });
  mode = "signed-out";
  for (const authPath of ["/login", "/invite/accept", "/login?setup=pending"]) {
    await visit(base + authPath);
    await page.waitForTimeout(100);
    results.push({
      path: authPath,
      width: size.width,
      overflow: await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      heading: await page.locator("h1").first().textContent(),
    });
    if (authPath.includes("setup=pending")) {
      await page
        .getByRole("heading", {
          name: "Sign-in is being prepared",
          exact: true,
        })
        .waitFor();
      results.push({
        case: "setup pending has no sign-in loop",
        width: size.width,
        visible:
          (await page
            .getByRole("link", { name: "Continue securely", exact: true })
            .count()) === 0,
      });
    }
    await page.screenshot({
      path: `${out}/${authPath === "/login" ? "login" : authPath.includes("setup=") ? "setup-pending" : "invitation"}-${size.width}.png`,
      fullPage: true,
    });
  }
  mode = "manager";
}
// Phone mode audits the route matrix. The following desktop actions
// switch viewport several times and are covered by the default run.
if (!profile) await desktopActions();
async function desktopActions() {
await page.setViewportSize({ width: 1440, height: 900 });
mode = "admin";
await visit(base + "/people/review_manager");
await page
  .getByRole("heading", { name: "Access history", exact: true })
  .waitFor();
await page
  .getByText("Assigned to the fictional review project", { exact: true })
  .waitFor();
results.push({
  case: "administrator access history",
  visible: await page
    .getByText("Assigned to the fictional review project", { exact: true })
    .isVisible(),
});
await page.screenshot({
  path: out + "/access-history-desktop.png",
  fullPage: true,
});
await visit(base + "/people");
await page.getByRole("button", { name: "Add employee", exact: true }).click();
await page
  .getByLabel("Full name", { exact: true })
  .fill("Fictional invited person");
await page
  .getByLabel("Exact email address", { exact: true })
  .fill("newperson@example.invalid");
await page
  .getByLabel("Administrator — people, receipts, payroll and profit", {
    exact: true,
  })
  .check();
await page.getByLabel(/I confirm this elevated access/).check();
await page
  .getByRole("button", { name: "Create employee invitation", exact: true })
  .click();
await page.getByText("Invitation created", { exact: true }).waitFor();
const invitation = actions.find((a) => a.path === "/api/people");
results.push({
  case: "administrator invitation form",
  visible:
    !!invitation &&
    invitation.payload.email === "newperson@example.invalid" &&
    invitation.payload.roles.includes("ADMIN") &&
    invitation.payload.projects.length === 0 &&
    invitation.payload.confirmElevation === true,
});
mode = "archive-admin";
await visit(base + "/projects/prj_review/finance");
await page.getByRole("button", { name: /Receipts & Payments/ }).click();
await page.getByRole("button", { name: /Record settlement payment/ }).click();
await chooseOption(page
  .getByLabel("Existing outstanding invoice", { exact: true }), "invoice_existing");
await page.getByLabel("Date received", { exact: true }).fill("2026-11-24");
await page.getByLabel("Amount Paid (₹)", { exact: true }).fill("100.00");
await page
  .getByLabel("UTR / Bank Reference Note", { exact: true })
  .fill("FICTIONAL-TRANSFER-REFERENCE");
failSettlementOnce = true;
await page.getByRole("button", { name: "Submit Report", exact: true }).click();
await page
  .getByRole("dialog")
  .getByRole("alert")
  .getByText("The payment could not be recorded. Try again.", { exact: true })
  .waitFor();
results.push({
  case: "failed settlement stays visible and preserves input",
  visible:
    (await page.getByRole("dialog").getByRole("alert").isVisible()) &&
    (await page.getByLabel("Amount Paid (₹)", { exact: true }).inputValue()) ===
      "100.00",
});
await page.getByRole("button", { name: "Submit Report", exact: true }).click();
await page.getByRole("dialog").waitFor({ state: "hidden" });
const settlement = actions.find((a) => a.payload.action === "REPORT");
const reportAttempts = actions.filter((a) => a.payload.action === "REPORT");
results.push({
  case: "settlement retry retains operation key",
  visible:
    reportAttempts.length === 2 &&
    reportAttempts[0].payload.idempotencyKey ===
      reportAttempts[1].payload.idempotencyKey,
});
results.push({
  case: "archived admin settlement form",
  visible:
    !!settlement &&
    settlement.payload.settlementInvoiceId === "invoice_existing" &&
    settlement.payload.amountMinor === 10000 &&
    settlement.payload.receivedDate === "2026-11-24" &&
    settlement.payload.paymentMethod === "NEFT" &&
    !!settlement.payload.idempotencyKey,
});
results.push({
  case: "archived authoring hidden",
  visible:
    (await page
      .getByRole("button", { name: "Prepare quotation", exact: true })
      .count()) === 0 &&
    (await page
      .getByRole("button", { name: "Create or revise schedule", exact: true })
      .count()) === 0,
});
mode = "manager";
const registerPath = base + "/projects/prj_review/drawings";
const beforeComparison = actions.length;
await visit(registerPath + "?versionId=withdrawn");
await page.getByRole("alert").filter({ hasText: "This revision is unavailable." }).waitFor();
results.push({ case:"stale drawing link does not open another revision", closed: await page.getByRole("dialog").count() === 0 });
await visit(registerPath + "?versionId=version_old");
const sheet = page.getByRole("dialog", {name:"Ground floor plan"});
await sheet.getByText("Revision B details", { exact:true }).waitFor();
results.push({case:"linked current release does not authorize another release", visible: (await sheet.getByRole("button",{name:"Release to client"}).count()) === 0});
await visit(registerPath + "?versionId=version_review");
await sheet.getByText("Revision C details", { exact:true }).waitFor();
await sheet.getByText("Current release · B", { exact:true }).waitFor();
await sheet.getByRole("button",{name:"Compare", exact:true}).click();
await sheet.getByRole("button",{name:"Zoom in", exact:true}).click();
const zoomed = sheet.locator('[data-magnified="true"]');
await page.waitForFunction(() => {
  const images = [...document.querySelectorAll('dialog [data-magnified="true"] img')];
  return images.length === 2 && images.every(image => image.complete && image.naturalWidth > 0);
});
await zoomed.first().evaluate(el => { el.scrollLeft=6; });
await page.waitForFunction(() => {
  const panes = [...document.querySelectorAll('dialog [data-magnified="true"]')];
  return panes.length === 2 && panes.every(pane => Math.abs(pane.scrollLeft-6) < 2);
});
results.push({
  case:"linked drawing comparison keeps C selected and pans both images at 125%",
  visible: await sheet.getByLabel("Compare with revision").getAttribute("value") === "version_old" &&
    new URL(page.url()).searchParams.get("versionId") === "version_review" &&
    await zoomed.evaluateAll(panes=>panes.every(pane=>pane.scrollWidth > pane.clientWidth)),
  contained: await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.querySelector(":scope > div").scrollWidth<=el.querySelector(":scope > div").clientWidth+1),
});
await page.screenshot({path:out+"/drawing-comparison.png",animations:"disabled"});
await sheet.getByRole("button",{name:"Fit to view"}).click();
await sheet.getByRole("button",{name:"End comparison"}).click();
await sheet.getByText("Revision C details",{exact:true}).waitFor();
await page.keyboard.press("Escape");
await sheet.waitFor({state:"hidden"});
results.push({
  case:"closing comparison clears the deep link without a decision",
  closed: !new URL(page.url()).searchParams.has("versionId") && actions.length===beforeComparison,
});
await visit(base + "/projects/prj_review/drawings");
await page.getByRole("button", { name: /^Open drawing/ }).click();
await page
  .getByRole("button", { name: "Release to client", exact: true })
  .click();
await page
  .getByRole("dialog")
  .getByRole("button", { name: "Confirm", exact: true })
  .click();
await page
  .getByText("Drawing revision released to the client.", { exact: true })
  .waitFor();
const release = actions.find((a) => a.payload.action === "RELEASE");
results.push({
  case: "exact drawing release form",
  visible:
    !!release &&
    release.path === "/api/drawings/versions/version_review" &&
    release.payload.expectedCurrentVersionId === "version_old",
});
await page.getByRole("button", { name: "Close dialog", exact: true }).click();
await page.getByRole("button", { name: "Add drawing", exact: true }).click();
const modal = page.getByRole("dialog");
await modal.waitFor({ state: "visible" });
await page.getByLabel("Drawing number", { exact: true }).fill("A-102");
await page.keyboard.press("Tab");
results.push({
  case: "dialog keyboard focus",
  contained: await page.evaluate(
    () => !!document.activeElement?.closest("dialog"),
  ),
});
await page.keyboard.press("Escape");
await page
  .waitForFunction(
    () =>
      Array.from(document.querySelectorAll("button")).some(
        (button) =>
          button.textContent.trim() === "Add drawing" &&
          button === document.activeElement,
      ),
    {},
    { timeout: 2000 },
  )
  .catch(() => {});
results.push({
  case: "dialog escape",
  closed: (await modal.count()) === 0,
  focusReturned: await page
    .getByRole("button", { name: "Add drawing", exact: true })
    .evaluate((e) => e === document.activeElement),
});
await page.setViewportSize({ width: 390, height: 844 });
await page
  .getByRole("button", { name: "Open navigation", exact: true })
  .click();
await page.keyboard.press("Escape");
results.push({
  case: "mobile drawer escape",
  collapsed:
    (await page
      .getByRole("button", { name: "Open navigation", exact: true })
      .getAttribute("aria-expanded")) === "false",
});
longFilename=true;
await visit(base+'/projects/prj_review/drawings');
await page.getByRole('button',{name:/^Open drawing/}).click();
await page.getByText('CourtyardHouseGroundFloorPlanRevisionCFullSizeApprovedIssuedForConstruction20261124.svg',{exact:true}).waitFor();
const downloadContained=await page.getByRole('link',{name:'Download',exact:true}).evaluate(el=>{const rect=el.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth});
results.push({case:'long drawing filename keeps download reachable',visible:downloadContained,overflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)});
await page.screenshot({path:out+'/drawing-long-name-390.png',fullPage:true});
longFilename=false;
fail = true;
await visit(base + "/overview");
await page
  .getByRole("alert")
  .filter({ hasText: "Something needs attention" })
  .waitFor({ state: "visible" });
results.push({
  case: "failed overview",
  visible: await page
    .getByRole("alert")
    .filter({ hasText: "Something needs attention" })
    .isVisible(),
  falseZero: await page.getByText("₹0.00", { exact: true }).count(),
});
await page.screenshot({
  path: `${out}/overview-error-mobile.png`,
  fullPage: true,
});
fail = false;
interrupt = true;
await visit(base + "/projects/prj_review/tasks");
await page.getByText(/Failed to fetch/).waitFor({ state: "visible" });
results.push({
  case: "interrupted tasks",
  visible: (await page.getByText(/Failed to fetch/).count()) > 0,
});
// Accepted link dates must not suggest that a live account is time-limited.
fail = false;
await visit(base + "/people");
await page.getByText("Invitation accepted · no scheduled access expiry. Manage access above.", {exact:true}).waitFor();
results.push({case:"accepted invitation has ongoing access copy", visible: await page.getByText("Invitation accepted · no scheduled access expiry. Manage access above.", {exact:true}).isVisible() && await page.getByText(/Link expires|Invitation link expires/i).count() === 0});
await page.emulateMedia({reducedMotion:"reduce"});
await page.getByRole("button", {name:"Add employee",exact:true}).click();
results.push({case:"reduced motion disables route and dialog animation", visible: await page.locator("dialog").evaluate(el=>getComputedStyle(el).animationName === "none") && await page.locator("main > div").evaluate(el=>getComputedStyle(el).animationName === "none")});
await page.getByRole("button", {name:"Close dialog",exact:true}).click();
await page.emulateMedia({reducedMotion:"no-preference"});
await page.setViewportSize({width:1440,height:900});
await visit(base+'/overview');
await page.waitForFunction(theme=>document.documentElement.dataset.theme===theme,appearance.theme);
results.push({case:'chosen theme applied',visible:await page.evaluate(theme=>document.documentElement.dataset.theme===theme,appearance.theme)});
await page.getByLabel('Appearance',{exact:true}).filter({visible:true}).click();
await page.screenshot({path:out+'/appearance-desktop.png',fullPage:false,animations:'disabled'});
await page.getByRole('radio',{name:'Light',exact:true}).check();
await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
await page.getByRole('radio',{name:'Dark',exact:true}).check();
await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
results.push({case:'theme control switches light and dark',visible:true});
await page.getByRole('radio',{name:'System',exact:true}).check();
await page.emulateMedia({colorScheme:'light'});await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
await page.emulateMedia({colorScheme:'dark'});await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
results.push({case:'system theme follows device changes',visible:true});
await page.getByRole('radio',{name:'Light',exact:true}).check();
await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
results.push({case:'appearance survives reload',visible:true});
await page.getByLabel('Appearance',{exact:true}).filter({visible:true}).click();
await page.getByRole('radio',{name:'Dark',exact:true}).check();

await page.getByText('Preview celebrations',{exact:true}).filter({visible:true}).click();
await page.getByRole('button',{name:'fireworks',exact:true}).click();
await page.waitForFunction(()=>!!document.querySelector('canvas[aria-hidden]'));
results.push({case:'lazy fireworks canvas renders',visible:true});
await page.getByRole('button',{name:'Dismiss celebration',exact:true}).focus();
await page.waitForTimeout(2400);
results.push({case:'focused celebration dismissal remains while particles stop',visible:await page.getByRole('button',{name:'Dismiss celebration',exact:true}).isVisible() && await page.locator('canvas[aria-hidden]').count()===0});
await page.getByRole('button',{name:'Dismiss celebration',exact:true}).click();
await page.waitForFunction(()=>!document.querySelector('canvas[aria-hidden]'));
await page.emulateMedia({reducedMotion:'reduce'});
await page.getByLabel('Appearance',{exact:true}).filter({visible:true}).click();
await page.getByRole('button',{name:'confetti',exact:true}).click();
results.push({case:'reduced motion avoids celebration canvas',visible:await page.locator('canvas[aria-hidden]').count()===0});
await page.getByRole('button',{name:'Dismiss celebration',exact:true}).click();
await page.emulateMedia({reducedMotion:'no-preference'});
celebrationEvents=[{id:'a'.repeat(32),kind:'invoice_settled',actorId:'review_manager',projectId:project.id,projectName:project.name,quiet:false}];
await visit(base+'/overview');
await page.getByText('Invoice fully paid',{exact:true}).waitFor();
await page.getByRole('button',{name:'Dismiss celebration',exact:true}).click();
celebrationEvents.push({id:'b'.repeat(32),kind:'task_completed',actorId:'review_manager',projectId:project.id,projectName:project.name,quiet:false});
await page.getByRole('link',{name:'My Tasks',exact:true}).click();await page.getByRole('heading',{name:'My Tasks',exact:true}).waitFor();
await page.getByRole('link',{name:'Home',exact:true}).click();await page.getByText('Task completed',{exact:true}).waitFor();
results.push({case:'particle cooldown uses quiet feedback for next success',visible:await page.locator('canvas[aria-hidden]').count()===0});
await page.getByRole('button',{name:'Dismiss celebration',exact:true}).click();
await visit(base+'/overview');await page.waitForTimeout(1000);
results.push({case:'consumed achievements do not replay on navigation',visible:await page.getByText('Invoice fully paid',{exact:true}).count()===0 && await page.getByText('Task completed',{exact:true}).count()===0});
await page.setViewportSize({width:390,height:844});
await page.getByLabel('Appearance',{exact:true}).filter({visible:true}).click();
results.push({case:'mobile appearance popover stays inside viewport',visible:await page.getByRole('heading',{name:'Make it yours',exact:true}).evaluate(el=>{const r=el.parentElement.getBoundingClientRect();return r.left>=15&&r.right<=innerWidth-15&&r.bottom<=innerHeight;})});
await page.getByRole('radio',{name:process.env.BROWSER_THEME==='light'?'Light':'Dark',exact:true}).check();
await page.screenshot({path:out+'/appearance-mobile.png',fullPage:false,animations:'disabled'});
// Reported regressions: legacy primary action, native tabs, and payment-dialog cancellation.
await page.setViewportSize({width:1440,height:900});mode='admin';
await visit(base+'/projects/prj_review/snags');
await page.getByRole('button',{name:'+ Report Site Issue',exact:true}).waitFor();
results.push({case:'site issue action and filters contrast',contrastFailures:await buttonContrast()});
await page.screenshot({path:out+'/site-issues-buttons.png',fullPage:false,animations:'disabled'});
await visit(base+'/projects/prj_review/finance');
await page.getByRole('button',{name:/Receipts & Payments/}).click();
await page.getByRole('button',{name:/Report payment/}).click();
await page.getByRole('dialog',{name:'Report external payment',exact:true}).waitFor();
results.push({case:'payment dialog buttons contrast',contrastFailures:await buttonContrast('dialog')});
await page.screenshot({path:out+'/payment-buttons.png',fullPage:true,animations:'disabled'});
await page.getByRole('button',{name:'Cancel',exact:true}).click();
}
fs.writeFileSync(
  out + (process.env.BROWSER_SCOPE === "actions" ? "/browser-results-actions.json" : "/browser-results.json"),
  JSON.stringify(
    {
      environment:
        base +
        "; isolated browser-only API fixtures; no authentication bypass in app",
      results,
      errors,
      actions,
    },
    null,
    2,
  ),
);
await browser.close();
if (
  results.some(
    (r) =>
      r.overflow ||
      r.contrastFailures?.length ||
      r.healthyView === false ||
      r.fontLoaded === false ||
      r.controlsReadable === false ||
      r.contained === false ||
      r.closed === false ||
      r.focusReturned === false ||
      r.collapsed === false ||
      r.visible === false ||
      r.falseZero > 0,
  ) ||
  errors.length
)
  process.exitCode = 1;
console.log(
  JSON.stringify({
    routes: results.length,
    overflow: results.filter((r) => r.overflow),
    errors,
    contrastFailures:results.filter(r=>r.contrastFailures?.length),
  }),
);
