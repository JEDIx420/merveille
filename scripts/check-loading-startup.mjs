/** Rendered delayed-response checks; fictional localhost fixtures never reach a hosted identity route. */
import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://localhost:3021";
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(base)) throw new Error("Loading fixtures require localhost");
const out = process.env.BROWSER_OUTPUT || ".private/loading-startup-browser";
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [], errors = [];
const check = (name, value = true) => { assert.ok(value, name); results.push({ name, passed: true }); console.log(name); };
const principal = {
  id: "loading_person", orgId: "loading_org", name: "Fictional designer", email: "loading@example.invalid", role: "MANAGER", roles: ["ADMIN"], intakeAccess: true,
  projectMemberships: [{ projectId: "loading_project", projectRole: "MANAGER", roles: ["MANAGER"] }],
};
const project = { id: "loading_project", code: "LOAD-TEST", name: "Fictional courtyard", stage: "Design Development", status: "ACTIVE", is_archived: 0, manager_name: principal.name, task_count: 1, completed_count: 0 };
const today = new Date().toISOString().slice(0,10);
const item = { id: "loading_task", scope: "PROJECT", projectId: project.id, projectName: project.name, projectCode: project.code, title: "Check courtyard coordination", description: "Compare the courtyard opening with the structural plan.", status: "TODO", priority: "MEDIUM", dueDate: today, assigneeId: principal.id, assigneeName: principal.name, revision: 1, allowedActions: { start: true, complete: true, assign: true, deadline: true, edit: true }, link: `/projects/${project.id}/tasks?taskId=loading_task` };
const progress = { total: 1, completed: 0, open: 1, overdue: 0, percent: 0, historyAvailable: true, weeks: Array.from({length:8}, (_, i) => ({date:`2026-11-${String(i+1).padStart(2,"0")}`,count:0})) };
function gates() {
  const held = { session: [], tasks: [], projects: [], progress: [] };
  const block = { session: true, tasks: true, projects: true, progress: true };
  return { held, block,
    hold: (key, route) => new Promise(resolve => held[key].push({ route, resolve })),
    async release(key, data) { block[key] = false; for (const pending of held[key].splice(0)) { try { await pending.route.fulfill({ json: data }); } catch {} finally { pending.resolve(); } } },
    async cleanup() { for (const key of Object.keys(held)) for (const pending of held[key].splice(0)) { try { await pending.route.abort(); } catch {} finally { pending.resolve(); } } },
  };
}
async function fixturePage({ theme = "dark", width = 1440, motion = "full", reducedMotion = "no-preference", clock = false, controller = gates() } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, colorScheme: theme, reducedMotion });
  await context.addInitScript(({theme,motion}) => localStorage.setItem("merveille-appearance", JSON.stringify({theme,celebrations:motion})), {theme,motion});
  const page = await context.newPage();
  if (clock) await page.clock.install();
  page.on("pageerror", error => errors.push(error.message));
  const requests = { session: 0, tasks: 0, projects: 0, progress: 0, inbox: 0, announcements: 0 };
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    let data = { ok: true };
    if (path === "/api/session") { requests.session++; if (controller.block.session) return controller.hold("session", route); data={principal}; }
    else if (path === "/api/my-tasks") { requests.tasks++; if (controller.block.tasks) return controller.hold("tasks", route); data={items:[item],internalProjects:[project],teamMembers:[]}; }
    else if (path === "/api/projects") { requests.projects++; if (controller.block.projects) return controller.hold("projects", route); data={projects:[project]}; }
    else if (path.endsWith("/progress")) { requests.progress++; if (controller.block.progress) return controller.hold("progress", route); data=progress; }
    else if (path === "/api/notifications" && url.search === "?view=inbox") { requests.inbox++; data={notifications:[]}; }
    else if (path === "/api/announcements") { requests.announcements++; data={announcements:[]}; }
    else if (path === "/api/preferences/appearance") data={theme,celebrations:motion};
    else if (path === "/api/celebrations") data={events:[]};
    else if (path === "/api/workspace") data={view:"LIST",favorites:[]};
    else if (path === "/api/dashboard/waiting") data={items:[]};
    else if (path === "/api/studio") data={views:[],labels:[]};
    else if (path === `/api/projects/${project.id}`) data={project,stages:[]};
    return route.fulfill({json:data});
  });
  return {page,context,requests,controller};
}
try {
  for (const config of [{theme:"dark",width:1440,motion:"full"},{theme:"light",width:390,motion:"off"},{theme:"dark",width:390,motion:"full",reducedMotion:"reduce"}]) {
    const {page,context,requests,controller}=await fixturePage(config);
    const tag=`${config.theme}-${config.width}-${config.reducedMotion||config.motion}`;
    try {
      await page.goto(base+"/overview");
      const shell=page.locator('[data-workspace-skeleton="true"]');await shell.waitFor();
      check(`${tag}: anonymous startup shows the workspace scaffold`,await shell.isVisible());
      check(`${tag}: startup contains no cached identity or interactive permission controls`,await page.getByText(principal.name,{exact:true}).count()===0 && await shell.locator("a,button,input,select").count()===0);
      check(`${tag}: startup has one accessible loading announcement`,await shell.getByRole("status",{name:"Opening your workspace…",exact:true}).count()===1);
      check(`${tag}: session scaffold fits the viewport`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      const shapes=shell.locator('[data-skeleton] > [aria-hidden="true"]');
      const animation=await shapes.evaluate(el=>({name:getComputedStyle(el).animationName,iterations:getComputedStyle(el).animationIterationCount}));
      check(`${tag}: loading motion honors the actual preference`,config.motion==="off"||config.reducedMotion==="reduce" ? animation.name==="none" : animation.name!=="none"&&animation.iterations==="2");
      await page.screenshot({path:`${out}/${tag}-session.png`,fullPage:true,animations:"disabled"});
      await controller.release("session",{principal});
      await page.getByRole("heading",{name:"Hello, Fictional",exact:true}).waitFor();
      await page.getByRole("status",{name:"Preparing your briefing…",exact:true}).waitFor();
      await page.getByRole("status",{name:"Loading tasks…",exact:true}).waitFor();
      check(`${tag}: Home keeps structure while list data waits`,await page.locator('[data-skeleton="list"]').count()>=2 && await page.getByRole("button",{name:item.title,exact:true}).count()===0);
      check(`${tag}: Home consumers share one concurrent MY_WORK network read`,requests.tasks===1);
      check(`${tag}: project cards use the shared loading language`,await page.locator('[data-skeleton="cards"]').isVisible());
      await controller.release("projects",{projects:[project]});
      await page.getByRole("status",{name:"Loading progress…",exact:true}).waitFor();
      check(`${tag}: the chart reserves a chart scaffold before its values arrive`,await page.locator('[data-skeleton="chart"]').isVisible());
      await page.screenshot({path:`${out}/${tag}-data.png`,fullPage:true,animations:"disabled"});
      await controller.release("tasks",{items:[item],internalProjects:[project],teamMembers:[]});
      await controller.release("progress",progress);
      await page.getByRole("button",{name:item.title,exact:true}).first().waitFor();
      await page.getByRole("region",{name:"Project progress",exact:true}).waitFor();
      check(`${tag}: real content replaces every scaffold`,await page.locator('[data-skeleton]').count()===0);
      check(`${tag}: Home completes with one shared MY_WORK request`,requests.tasks===1);
      check(`${tag}: loaded Home stays within the viewport`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      const type=await page.evaluate(()=>({title:getComputedStyle(document.querySelector('#main-content h1')).fontSize,body:getComputedStyle(document.body).fontSize,family:getComputedStyle(document.body).fontFamily}));
      const [titleSize, bodySize] = config.width === 390 ? ["29.64px", "15px"] : ["24px", "14px"];
      check(`${tag}: page and body type use the shared Inter hierarchy`,type.title===titleSize&&type.body===bodySize&&type.family.includes('Inter'));
      if(config.width<700) {
        await page.getByRole('button',{name:'Add task',exact:true}).click();
        const controls=await page.locator('input:not([type="checkbox"]):not([type="radio"]),select,textarea').evaluateAll(elements=>elements.filter(el=>el.getBoundingClientRect().width>0).map(el=>Number.parseFloat(getComputedStyle(el).fontSize)));
        check(`${tag}: visible mobile text controls remain at least sixteen pixels`,controls.length>0&&controls.every(size=>size>=16));
        const dateFits=await page.getByLabel('New task due date',{exact:true}).evaluate(el=>{const input=el.getBoundingClientRect(),label=el.closest('label').getBoundingClientRect();return input.left>=label.left-1&&input.right<=label.right+1;});
        check(`${tag}: the native date control stays inside its mobile layout cell`,dateFits);
      }
      await page.screenshot({path:`${out}/${tag}-loaded.png`,fullPage:true,animations:"disabled"});
      // Search must announce its own pending read, including when reopened after a result.
      for(const reopen of [false,true]) {
        controller.block.tasks=true;controller.block.projects=true;
        if(config.width<700&&!reopen) {
          await page.getByRole('button',{name:'Open navigation',exact:true}).click();
          await page.getByRole('button',{name:'Find anything',exact:true}).click();
        } else await page.keyboard.press('Control+k');
        const search=page.getByRole('dialog',{name:'Find your work',exact:true});
        await search.getByRole('status',{name:'Finding your work…',exact:true}).waitFor();
        check(`${tag}: ${reopen?'reopened':'initial'} search has a skeleton without stale results`,await search.locator('[data-skeleton="list"]').isVisible()&&await search.getByRole('button',{name:new RegExp(item.title)}).count()===0);
        if(!reopen) await page.screenshot({path:`${out}/${tag}-search.png`,fullPage:true,animations:'disabled'});
        await controller.release('tasks',{items:[item],internalProjects:[project],teamMembers:[]});
        await controller.release('projects',{projects:[project]});
        await search.getByRole('button',{name:new RegExp(item.title)}).waitFor();
        check(`${tag}: ${reopen?'reopened':'initial'} search replaces scaffolding with permitted results`,await search.locator('[data-skeleton]').count()===0);
        await page.keyboard.press('Escape');
        await search.waitFor({state:'hidden'});
      }

      // Hold the route (never the API) until both fast reads finish. A serial
      // page-then-data implementation will time out at this point.
      check(`${tag}: Inbox is not fetched by an idle sidebar or dock`, !requests.inbox && !requests.announcements);
      let releaseRoute;
      const routeReady = new Promise(resolve => { releaseRoute = resolve; });
      await page.route(base + "/notifications?**", async route => {
        await routeReady;
        await route.continue().catch(() => {});
      });
      try {
        const responses = ["/api/notifications?view=inbox", "/api/announcements"].map(endpoint =>
          page.waitForResponse(r => r.url() === base + endpoint, {timeout: 5000}).then(r => r.finished())
        );
        await Promise.all([...responses, page.getByRole("link", {name:"Inbox", exact:true}).first().click({noWaitAfter:true})]);
      } finally { releaseRoute(); }
      await page.getByRole("heading", {name:"You're up to date",exact:true}).waitFor();
      check(`${tag}: Inbox consumes one read per source across the route transition`, requests.inbox === 1 && requests.announcements === 1);
      await page.screenshot({path:`${out}/${tag}-inbox.png`, animations:"disabled"});
    } catch(error) {
      await page.screenshot({path:`${out}/${tag}-failure.png`,fullPage:true,animations:'disabled'});
      await fs.writeFile(`${out}/${tag}-failure.html`,await page.content());
      await fs.writeFile(`${out}/${tag}-failure-state.json`,JSON.stringify({message:error.message,requests,held:Object.fromEntries(Object.entries(controller.held).map(([key,value])=>[key,value.length])),dialogs:await page.locator('dialog').evaluateAll(dialogs=>dialogs.map(dialog=>({open:dialog.open,label:dialog.getAttribute('aria-label'),display:getComputedStyle(dialog).display,visibility:getComputedStyle(dialog).visibility,text:dialog.textContent})))},null,2));
      throw error;
    } finally { await controller.cleanup(); await context.close(); }
  }
  // Advance the browser's clock rather than adding a real fifteen-second test sleep.
  const timeout=await fixturePage({clock:true});
  try {
    timeout.controller.block.tasks=false;timeout.controller.block.projects=false;timeout.controller.block.progress=false;
    await timeout.page.goto(base+"/overview");await timeout.page.locator('[data-workspace-skeleton="true"]').waitFor();
    await timeout.page.waitForFunction(() => document.readyState === "complete");
    const retry = timeout.page.waitForRequest("**/api/session");
    await timeout.page.clock.fastForward(5600);
    await timeout.page.clock.fastForward(500);
    await retry;
    await timeout.page.clock.fastForward(9100);
    await timeout.page.getByRole("button",{name:"Try loading again",exact:true}).waitFor();
    check("An unresponsive session becomes a bounded retry state",await timeout.page.locator('[data-workspace-skeleton="true"]').count()===0 && await timeout.page.getByText(/Loading took longer than expected/).isVisible());
    timeout.controller.block.session=false;
    await timeout.page.getByRole("button",{name:"Try loading again",exact:true}).click();
    await timeout.page.getByRole("heading",{name:"Hello, Fictional",exact:true}).waitFor();
    await timeout.page.getByRole("button",{name:item.title,exact:true}).first().waitFor();
    check("One automatic retry, then a manual retry reaches working content",timeout.requests.session===3);
  } finally { await timeout.controller.cleanup();await timeout.context.close(); }
  check("No browser JavaScript errors during delayed, reduced-motion or retry journeys",errors.length===0);
  console.log(JSON.stringify({passed:results.length,failures:0,backend:"localhost-only fictional API fixtures; compiled Worker UI and actual session/read coalescer"}));
} finally { await fs.writeFile(`${out}/results.json`,JSON.stringify({results,errors},null,2));await browser.close(); }
