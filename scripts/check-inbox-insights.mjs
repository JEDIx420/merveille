import { chooseOption } from "./studio-picker.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.BASE_URL || "http://localhost:3021", bridge="http://localhost:3035", out=".private/inbox-insights-browser";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base)) throw new Error("Browser fixtures require localhost");
await fs.mkdir(out,{recursive:true});
const results=[];const check=(name,value=true)=>{assert.ok(value,name);results.push({name,passed:true});console.log(name);};
async function api(actor,path,body,method=body?"POST":"GET") {const r=await fetch(bridge,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({actor,path,body,method})});return {status:r.status,data:await r.json()};}
await api("manager","/seed",{});
const seeded=await api("manager","/seed-inbox",{multiple:true});
assert.equal(seeded.status,200);
const seed=seeded.data;
const browser=await chromium.launch({headless:true});
async function pageFor(actor,theme="dark",width=1440) {
 const c=await browser.newContext({viewport:{width,height:1000},colorScheme:theme});
 await c.addInitScript(theme=>localStorage.setItem("merveille-appearance",JSON.stringify({theme,celebrations:"off"})),theme);
 const p=await c.newPage();p.on("pageerror",e=>{throw e;});
 await api(actor,"/api/preferences/appearance",{theme,celebrations:"off"},"PUT");
 await p.route("**/api/**",async r=>{const u=new URL(r.request().url());const d=await api(actor,u.pathname+u.search,r.request().postDataJSON()||{},r.request().method());await r.fulfill({status:d.status,json:d.data});});return p;
}
try {
 const a=await pageFor("admin");await a.goto(base+"/notifications");
 await a.getByRole("heading",{name:"Resolve courtyard dimensions",exact:true}).waitFor();
 const notice=a.getByRole("article",{name:"Resolve courtyard dimensions",exact:true});
 const text=await notice.innerText();
 check("Historical generic reminders resolve the current canonical task name and summary",text.includes("Check the west courtyard measurements")&&!text.includes("administrative follow-up"));
 check("Notification includes actual project, person, due date and current state",text.includes("Courtyard House")&&text.includes("Fictional staff")&&text.includes("Due ")&&text.includes("To do"));
 check("Repeated daily reminders appear as one actionable item",await notice.count()===1&&text.includes("3 reminders combined"));
 const updates=a.getByRole("group",{name:"Inbox updates"});
 const buttons=updates.getByRole("button");
 check("Two distinct tasks have two selectable updates",await buttons.count()===2);
 const button = name => a.getByRole("button",{name,exact:true});
 await button("Save update").click();
 await a.reload();
 await button("Saved").click();
 await notice.waitFor();
 check("A saved group survives reload without marking read", await updates.count()===0 && (await api("admin","/api/notifications")).data.notifications.every(n=>!n.is_read));
 await button("Remove from saved").click();
 await a.getByRole("heading",{name:"No saved updates"}).waitFor();
 await a.getByRole("button",{name:/^Unread \(/}).click();
 await button("Filter Inbox").click();
 await chooseOption(a.getByLabel("Order updates",{exact:true}), "oldest");
 await chooseOption(a.getByLabel("Inbox project",{exact:true}), {index:1});
 await button("Review needed").click();
 await button("Done").click();
 await a.getByRole("heading",{name:"No matching updates"}).waitFor();
 await button("Clear filters").click();
 check("Filtering by type, project and order can be cleared", await buttons.count()===2);
 await buttons.first().press("ArrowDown");
 const entry=a.getByRole("article",{name:"Check entrance levels",exact:true});
 await entry.getByText("Verify the ramp slope against the survey.",{exact:true}).waitFor();
 check("Inbox keyboard navigation selects and focuses the matching entry without marking it read",
  await buttons.last().getAttribute("aria-pressed")==="true" &&
  await buttons.last().evaluate(el=>document.activeElement===el) &&
  (await api("admin","/api/notifications")).data.notifications.every(n=>!n.is_read));
 await buttons.last().press("ArrowUp");await notice.waitFor();
 await a.screenshot({path:out+"/inbox-split-dark.png",fullPage:true,animations:"disabled"});
 await a.getByLabel("Search Inbox",{exact:true}).fill("west courtyard");check("Inbox search includes one-line task context",await notice.isVisible());
 await a.getByLabel("Search Inbox",{exact:true}).fill("no-such-task");await a.getByRole("heading",{name:"No matching updates",exact:true}).waitFor();check("Inbox search has an honest empty state");
 await a.getByRole("button",{name:"Clear filters",exact:true}).click();
 await buttons.last().click();
 await entry.getByRole("button",{name:"Mark read",exact:true}).click();
 await notice.waitFor();
 await a.getByText("1 item marked read.",{exact:true}).waitFor();
 check("Reading the selected update moves to the remaining grouped task and leaves its reminders unread",
  await updates.count()===0 && (await api("admin","/api/notifications")).data.notifications.filter(n=>!n.is_read).length===1);
 await a.getByRole("link",{name:"Open task",exact:true}).click();await a.getByRole("dialog",{name:"Resolve courtyard dimensions",exact:true}).waitFor();
 check("Inbox opens the exact task directly in the canonical panel");await a.getByRole("button",{name:"Close dialog",exact:true}).click();
 await a.screenshot({path:out+"/inbox-dark.png",fullPage:true,animations:"disabled"});
 await a.getByRole("button",{name:"Mark shown read",exact:true}).click();await a.getByRole("heading",{name:"You're up to date",exact:true}).waitFor();
 check("Read action clears the grouped reminders without completing the task",(await api("admin","/api/notifications")).data.notifications.every(n=>n.is_read)&& (await api("manager","/api/tasks/"+seed.taskId)).data.task.status==="TODO");
 await a.reload();await a.getByRole("heading",{name:"You're up to date",exact:true}).waitFor();check("Grouped read state persists after reload");
 await a.getByRole("button",{name:"All activity",exact:true}).click();await a.getByRole("heading",{name:"Resolve courtyard dimensions",exact:true}).waitFor();check("Read reminders remain available in All activity");
 const req=(await api("admin","/api/projects/journey_project/tasks",{title:"Prepare courtyard review",description:"Confirm the drawing owner before the next design review.",proposedAssigneeId:"journey_staff",proposedDueDate:seed.due,priority:"HIGH",requestKey:"inbox-insights-request"})).data;
 const m=await pageFor("manager");await m.goto(base+"/insights");await m.getByRole("heading",{name:"Work insights",exact:true}).waitFor();await m.getByRole("button",{name:"Prepare courtyard review",exact:true}).waitFor();
 check("Manager insight names the requested task with useful one-line context",await m.getByText("Confirm the drawing owner before the next design review.",{exact:true}).isVisible());
 check("Manager decisions replace a blank deadline chart for genuinely unscheduled work",
  await m.getByRole("heading",{name:"Confirm assignments",exact:true}).isVisible() &&
  await m.getByRole("heading",{name:"Assignment queue",exact:true}).isVisible() &&
  await m.getByRole("region",{name:"Seven-day deadline outlook"}).count()===0);
 await chooseOption(m.getByLabel("More insight views"), "WEEK");
 await m.getByRole("heading",{name:"No tasks in this view",exact:true}).waitFor();
 check("Empty views remain accessible and the chosen view is addressable",new URL(m.url()).searchParams.get("view")==="WEEK");
 await m.getByRole("button",{name:/^Assignment requests/}).click();check("Assignment lens retains the requested work and manager next step",await m.getByRole("button",{name:"Review assignment",exact:true}).isVisible());
 await m.getByRole("button",{name:"Review assignment",exact:true}).click();await m.getByRole("dialog").waitFor();await m.getByRole("dialog").getByLabel("Assign to",{exact:true}).waitFor();
 check("Insight action opens actual prefilled manager confirmation",await m.getByRole("dialog").getByLabel("Assign to",{exact:true}).getAttribute("value")==="journey_staff");await m.getByRole("button",{name:"Close dialog",exact:true}).click();
 const s=await pageFor("staff");await s.goto(base+"/insights");await s.getByRole("button",{name:"Resolve courtyard dimensions",exact:true}).waitFor();
 check("Recipient insights show overdue assigned work with a concrete next step",await s.getByRole("article").filter({hasText:"Resolve courtyard dimensions"}).getByText(/days overdue\. Update progress/).isVisible());
 await s.getByRole("button",{name:/^Overdue/}).click();check("Overdue insight is named and filters out unconfirmed assignment dates",await s.getByRole("button",{name:"Resolve courtyard dimensions",exact:true}).isVisible()&&await s.getByRole("button",{name:"Prepare courtyard review",exact:true}).count()===0);
 await s.getByRole("button",{name:/^All open work/}).click();await s.getByLabel("Search work insights",{exact:true}).fill("drawing owner");await s.getByRole("button",{name:"Prepare courtyard review",exact:true}).waitFor();check("Insight search finds actual task description");
 check("A recipient sees who must confirm, without manager-only controls",
  await s.getByRole("heading",{name:/^Waiting for Fictional manager/}).isVisible() &&
  await s.getByRole("button",{name:"Review assignment",exact:true}).count()===0);
 await s.getByLabel("Search work insights",{exact:true}).fill("");await s.screenshot({path:out+"/insights-dark.png",fullPage:true,animations:"disabled"});
 for(const title of ["Prepare material list","Send samples for review"]){
  assert.equal((await api("manager","/api/projects/journey_project/tasks",{title,proposedAssigneeId:"journey_staff",proposedDueDate:seed.today})).status,200);
 }
 await s.getByRole("button",{name:"Refresh",exact:true}).click();
 const outlook=s.getByRole("region",{name:"Seven-day deadline outlook"});
 await outlook.getByText(/2 confirmed deadlines fall on/).waitFor();
 await outlook.getByRole("button",{name:/: 2 tasks$/}).click();
 const work=s.getByRole("region",{name:"Actionable work"});
 check("The peak day opens exactly its confirmed tasks, excluding overdue work and proposals",
  await work.getByRole("article").count()===2 &&
  await work.getByRole("button",{name:"Prepare material list",exact:true}).isVisible() &&
  await work.getByRole("button",{name:"Send samples for review",exact:true}).isVisible());
 await s.getByRole("region",{name:"My work by project"}).getByRole("button",{name:/Courtyard House/}).click();
 await work.getByRole("button",{name:"Resolve courtyard dimensions",exact:true}).waitFor();
 check("Project drilldown clears a selected day and includes the rest of the open project work",
  await work.getByLabel("Filter insights by project").getAttribute("value")==="journey_project" &&
  await work.getByRole("button",{name:"Prepare courtyard review",exact:true}).isVisible());
 await s.screenshot({path:out+"/insights-calendar.png",fullPage:true,animations:"disabled"});
 // Reproduce an inbox-independent queue with a single manager and no confirmed dates.
 for (const title of ["Review kitchen elevations", "Confirm the paving layout"]) {
   assert.equal((await api("admin", "/api/projects/journey_project/tasks", { title })).status, 200);
 }
 await a.goto(base+"/insights?view=ALL");
 const schedule=a.getByRole("region",{name:"Schedule breakdown"});
 const next=a.getByRole("region",{name:"Where to start"});
 const list=a.getByRole("region",{name:"Actionable work"});
 await schedule.getByRole("button",{name:/No owner proposed.*2/}).waitFor();
 check("Three requests, two missing owners and no confirmed dates have distinct counts",
   await schedule.getByRole("button",{name:/Confirmed dates.*0/}).isDisabled() &&
   await schedule.getByRole("button",{name:/Owner requested.*1/}).isVisible() &&
   await list.getByRole("article").count()===3);
 check("A past proposal gets a concrete follow-up and never grants manager actions",
   (await next.innerText()).includes("has passed. Ask Fictional manager") &&
   await next.getByRole("button",{name:"Review request"}).count()===0);
 await a.screenshot({path:out+"/insights-requests.png",fullPage:true,animations:"disabled"});
 await next.getByRole("button",{name:"Next task suggestion"}).click();
 check("The next suggestion advances to another decision", (await next.innerText()).includes("choose an owner"));
 await next.getByRole("button",{name:"Previous task suggestion"}).click();
 await next.getByRole("button",{name:"Follow up",exact:true}).click();
 await a.getByRole("dialog",{name:"Prepare courtyard review"}).waitFor();
 check("Suggestions open the canonical task panel");
 const creatorPanel = a.getByRole("dialog",{name:"Prepare courtyard review"});
 await creatorPanel.getByRole("button",{name:"Send reminder"}).click();
 await creatorPanel.getByText("A reminder was added to the manager’s Inbox today.").waitFor();
 check("Creator sends one internal reminder without gaining assignment or completion rights",
   await creatorPanel.getByRole("button",{name:/Send reminder|Review assignment|Complete task/}).count() === 0);
 await a.screenshot({path:out+"/creator-reminder.png"});
 await m.goto(base+"/notifications");
 await m.getByRole("link",{name:"Review assignment"}).click();
 await m.getByRole("dialog").getByLabel("Assign to",{exact:true}).waitFor();
 check("The current manager can review directly from their Inbox");
 await m.getByRole("button",{name:"Close dialog",exact:true}).click();
 await a.getByRole("button",{name:"Close dialog",exact:true}).click();
 await schedule.getByRole("button",{name:/No owner proposed/}).click();
 check("The missing-owner segment isolates only those requests",
   await list.getByRole("article").count()===2 &&
   await list.getByRole("button",{name:"Prepare courtyard review"}).count()===0);
 await a.reload();
 await schedule.getByRole("button",{name:/No owner proposed/,pressed:true}).waitFor();
 check("A schedule drilldown survives reload",await list.getByRole("article").count()===2);
 await a.getByRole("button",{name:"Check past dates"}).click();
 check("Checking past requests finds only unconfirmed dates that have passed",
   await list.getByRole("article").count()===1 &&
   await list.getByRole("button",{name:"Prepare courtyard review"}).isVisible());
 await a.getByRole("button",{name:/^All open work/}).click();
 check("Returning to all work clears the schedule drilldown",await list.getByRole("article").count()===3);
 await list.getByRole("button",{name:"Review kitchen elevations",exact:true}).click();
 const withdrawal=a.getByRole("dialog",{name:"Review kitchen elevations"});
 await withdrawal.getByRole("button",{name:"Withdraw request"}).click();
 await withdrawal.getByLabel("Reason for withdrawal").fill("The layout changed");
 await withdrawal.getByRole("button",{name:"Withdraw request"}).click();
 const confirmation = a.getByRole("dialog",{name:"Confirm action"});
 await confirmation.getByRole("button",{name:"Cancel",exact:true}).click();
 check("Cancelling withdrawal preserves the reason",await withdrawal.getByLabel("Reason for withdrawal").inputValue()==="The layout changed");
 await withdrawal.getByRole("button",{name:"Withdraw request"}).click();
 await confirmation.getByRole("button",{name:"Confirm",exact:true}).click();
 await withdrawal.waitFor({state:"hidden"});
 await list.getByRole("button",{name:"Confirm the paving layout",exact:true}).waitFor();
 await list.getByRole("button",{name:"Review kitchen elevations",exact:true}).waitFor({state:"hidden"});
 check("Withdrawing one request leaves the remaining open work intact",await list.getByRole("article").count()===2);
 const dated=s.getByRole("article").filter({hasText:"Prepare material list"});
 await dated.getByRole("button",{name:"Complete task",exact:true}).click();
 const complete=s.getByRole("dialog",{name:"Prepare material list"});
 await complete.getByLabel("Completion note (optional)").fill("Ready to issue");
 await complete.getByRole("button",{name:"Save change",exact:true}).click();
 await complete.getByText("Completed",{exact:true}).first().waitFor();
 check("The assigned person can complete from Work insights");
 await complete.getByRole("button",{name:"Close dialog"}).click();
 const cl=await pageFor("client");await cl.goto(base+"/insights");await cl.getByRole("heading",{name:"Your project workspace",exact:true}).waitFor();check("Client direct navigation does not show internal work insights",await cl.getByRole("button",{name:"Resolve courtyard dimensions",exact:true}).count()===0);
 await a.goto(base+"/help?article=assignment");await a.getByRole("searchbox").waitFor();
 check("Help guide cards do not overlap",await a.getByRole("complementary",{name:"Help article index"}).locator("button").evaluateAll(nodes=>nodes.every((el,i)=>i===0||el.getBoundingClientRect().top>=nodes[i-1].getBoundingClientRect().bottom-1)));
 check("Contextual Help opens directly from an article URL",await a.getByRole("heading",{name:/assignment/i}).count()>0);
 const search=a.getByRole("searchbox");await search.fill("subtasks");await a.getByText("Use subtasks and checklists",{exact:true}).first().waitFor();check("Help search returns a relevant practical guide");
 await search.fill("xyz-no-help-result");await a.getByRole("heading",{name:/No.*(guides|results|articles|match)/i}).waitFor();check("Help search has a useful empty state");await search.fill("");
 await a.goto(base+"/help?article=inbox");await a.getByRole("heading",{name:/Inbox/}).waitFor();await a.screenshot({path:out+"/help-dark.png",fullPage:true,animations:"disabled"});
 for(const theme of ["dark","light"]){const p=await pageFor("admin",theme,390);for(const path of ["/notifications","/insights","/help?article=assignment","/waiting"]){await p.goto(base+path);await p.getByRole("heading",{level:1}).waitFor();await p.waitForTimeout(300);if(path==="/notifications"){await p.getByRole("button",{name:"All activity",exact:true}).click();await p.getByRole("heading",{name:"Resolve courtyard dimensions",exact:true}).waitFor();check(`${theme} mobile Inbox preserves the named task and context`,await p.getByRole('article').getByText("Check the west courtyard measurements against the latest structural plan.",{exact:true}).isVisible());
  const picker=p.getByLabel("Choose an update",{exact:true});
  await chooseOption(picker, {index:1});
  await p.getByRole("heading",{name:"Check entrance levels",exact:true}).waitFor();
  check(`${theme} mobile Inbox picker opens the second update with its actual context`,
    await p.getByRole("article").getByText("Verify the ramp slope against the survey.",{exact:true}).isVisible());
  await chooseOption(picker, {index:0});
 }if(path.startsWith("/help"))check(`${theme} mobile Help guide cards do not overlap`,await p.getByRole("complementary",{name:"Help article index"}).locator("button").evaluateAll(nodes=>nodes.every((el,i)=>i===0||el.getBoundingClientRect().top>=nodes[i-1].getBoundingClientRect().bottom-1)));check(`${theme} mobile ${path} uses readable input sizes`,await p.locator("input,select,textarea").evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length).every(el=>parseFloat(getComputedStyle(el).fontSize)>=16)));check(`${theme} mobile ${path} has no horizontal overflow`,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.screenshot({path:out+`/${theme}-${path.split('?')[0].slice(1)}-390.png`,fullPage:true,animations:"disabled"});}await p.context().close();}
 console.log(JSON.stringify({passed:results.length}));
} finally {await fs.writeFile(out+"/results.json",JSON.stringify(results,null,2));await browser.close();}
