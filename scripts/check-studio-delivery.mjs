/** Exercise the compiled Studio Worker without live identities or writes. */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, webkit, devices } from "playwright";
import { mockStudio, person, project } from "./studio-fixture.mjs";
import { chooseOption } from "./studio-picker.mjs";

const baseURL = process.env.BASE_URL || "http://127.0.0.1:8818";
assert.match(baseURL, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const output = process.env.BROWSER_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const root = "/projects/" + project.id;
const retired = /commercial|quotations?|finance|billing|invoices?|payments?|clearance|estimate/i;
for (const endpoint of ["/finance", "/admin/commercial-mode", "/invoices/old", root + "/finance/quotes", root + "/clearance"]) {
  for (const method of ["GET", "POST"]) {
    const r = await fetch(baseURL + "/api" + endpoint, { method, redirect:"manual" });
    assert.equal(r.status, 410, endpoint);
  }
}
for (const path of ["", root]) {
  const r = await fetch(baseURL + path + "/finance", { redirect: "manual" });
  assert.equal(r.status, 307);
  assert.equal(new URL(r.headers.get("location")).pathname, path + "/overview");
}

async function run(engine, device, theme) {
  const browser = await engine.launch();
  const page = await browser.newPage({
    baseURL, ...(device ? devices[device] : {viewport:{width:1366,height:820}}), serviceWorkers:"block",
  });
  const profile = (device || "desktop").replaceAll(" ", "-");
  const button = name => page.getByRole("button", { name, exact:true });
  const errors = [], posts = [];
  const draft = {...project, status:"DRAFT", revision:1, stage:""};
  let stages = [], asClient = false;
  const change = { id:"extra",request_number:"CR-01",title:"Add storage",
    description:"Add a cabinet",status:"REQUESTED",source_type:"DISCUSSION",
    current_version_number:1,comments:[],created_at:Date.now() };
  const check = async (label) => {
    assert.doesNotMatch(await page.locator("body").innerText(), retired, label);
    assert.equal(await page.locator("select:visible").count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), label);
    if (output) await page.screenshot({ path:output+"/"+profile+"-"+label+".png",scale:"css",animations:"disabled" });
  };
  try {
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(8500);
    await mockStudio(page,theme,"off");
    await page.route("**/api/**", route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      const json = data => route.fulfill({json:data});
      if (retired.test(path)) errors.push(path);
      if (path === "/api/session" && asClient)
        return json({principal:{...person, id:"local_customer",role:"MAIN_CLIENT",roles:[],
          projectMemberships:[{projectId:project.id,projectRole:"MAIN_CLIENT",roles:["MAIN_CLIENT"],contractualAuthority:true}]}});
      if (path === "/api/changes/extra") return json({change});
      if (path === "/api"+root+"/changes") {
        if (req.method() === "POST") {
          const body = req.postDataJSON();
          posts.push(body);
          if (body.expectedStatus !== change.status || body.versionNumber !== 1) errors.push("stale change");
          change.status = {request_review:"SCOPE_REVIEW",accept_scope:"SCOPE_ACCEPTED",authorize:"AUTHORIZED"}[body.action];
        }
        return json({changes:[change]});
      }
      if (path === "/api/people") return json({people:[{ ...person, status:"ACTIVE" }]});
      if (path === "/api/projects" && req.method() === "POST") {
        posts.push(req.postDataJSON());
        return json({projectId:project.id});
      }
      if (path === "/api" + root) {
        if (req.method() === "POST") {
          const body = req.postDataJSON();
          posts.push(body);
          if (body.expectedRevision !== draft.revision) errors.push("stale revision");
          if (body.action === "ACTIVATE") draft.status = "ACTIVE";
          if (body.action === "SAVE_STAGES") {
            stages = body.stages.map((s,i)=>({...s,id:"stage-"+i,revision:1,status:"PENDING",stage_order:i+1}));
            draft.stage = stages[body.currentIndex]?.name || "";
          }
          draft.revision++;
        }
        return json({project:draft,stages,events:[],members:[]});
      }
      return route.fallback();
    });
    await page.goto("/projects/new");
    await button("Add stages").waitFor();
    await check("new");
    await page.getByText("Enquiries & existing project handover",{exact:true}).click();
    await button("Onboard existing project").click();
    await page.locator('input[name="code"]').waitFor();
    await check("handover");

    await page.goto("/projects/new");
    await page.locator('input[name="name"]').fill("Courtyard");
    await chooseOption(page.locator("form [data-studio-select]").first(), person.id);
    await button("Create project").click();
    await page.waitForURL("**/tasks");
    assert.deepEqual(posts[0].stageNames, []);
    assert.ok(!posts[0].stage);
    await page.goto(root + "/overview");
    await button("Activate project").waitFor();
    await check("draft");
    await button("Activate project").click();
    await button("Confirm").click();
    await button("Activate project").waitFor({state:"hidden"});
    assert.equal(posts.at(-1).action,"ACTIVATE");
    await button("Add stages").click();
    await button("Add stage").waitFor();
    assert.equal(await page.getByLabel(/Stage \d+ name/).count(),0);
    assert.equal(await page.getByText("Schematic Design",{exact:true}).isVisible(),false);
    await button("Add stage").click();
    await page.getByLabel("Stage 1 name").fill("Site walk");
    await check("custom");
    await button("Save stages").click();
    await button("Edit stages").click();
    assert.deepEqual(posts.at(-1).stages,[{name:"Site walk"}]);
    await button("Clear stages").click();
    await button("Save stages").click();
    await button("Add stages").waitFor();
    assert.deepEqual(posts.at(-1).stages,[]);
    assert.equal(posts.at(-1).currentIndex,-1);
    await check("empty");
    for (const [client, label, action] of [
      [false,"Request client review","request_review"],
      [true,"Accept scope","accept_scope"],
      [false,"Authorize work","authorize"],
    ]) {
      asClient = client;
      await page.goto(root + "/changes?change=extra");
      await button(label).waitFor();
      await check(action);
      await button(label).click();
      await button("Confirm").click();
      await button(label).waitFor({state:"hidden"});
      assert.equal(posts.at(-1).action, action);
    }
    await button("Start work").waitFor();
    await page.goto("/help");
    await page.getByText("Understand project setup and activation", {exact:true}).first().waitFor();
    await check("guides");
    assert.deepEqual(errors,[]);
    console.log(profile, "passed");
  } catch (error) {
    console.error(profile,errors,(await page.locator("body").innerText()).slice(-580));
    throw error;
  } finally { await browser.close(); }
}
await Promise.all([run(webkit,"iPhone 13","dark"),run(chromium,"Pixel 7","light"),run(chromium,null,"dark")]);
