import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = "http://localhost:3021", bridge="http://localhost:3035", out=".private/inbox-insights-browser";
await fs.mkdir(out,{recursive:true});
const results=[];const check=(name,value=true)=>{assert.ok(value,name);results.push({name,passed:true});console.log(name);};
async function api(actor,path,body,method=body?"POST":"GET") {const r=await fetch(bridge,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({actor,path,body,method})});return {status:r.status,data:await r.json()};}
await api("manager","/seed",{});
const seed=(await api("manager","/seed-inbox",{})).data;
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
 await a.getByLabel("Search Inbox",{exact:true}).fill("west courtyard");check("Inbox search includes one-line task context",await notice.isVisible());
 await a.getByLabel("Search Inbox",{exact:true}).fill("no-such-task");await a.getByRole("heading",{name:"No matching updates",exact:true}).waitFor();check("Inbox search has an honest empty state");
 await a.getByLabel("Search Inbox",{exact:true}).fill("");
 await a.getByRole("link",{name:"Open task",exact:true}).click();await a.getByRole("dialog",{name:"Resolve courtyard dimensions",exact:true}).waitFor();
 check("Inbox opens the exact task directly in the canonical panel");await a.getByRole("button",{name:"Close dialog",exact:true}).click();
 await a.screenshot({path:out+"/inbox-dark.png",fullPage:true,animations:"disabled"});
 await a.getByRole("button",{name:"Mark shown read",exact:true}).click();await a.getByRole("heading",{name:"You're up to date",exact:true}).waitFor();
 check("Read action clears the grouped reminders without completing the task",(await api("admin","/api/notifications")).data.notifications.every(n=>n.is_read)&& (await api("manager","/api/tasks/"+seed.taskId)).data.task.status==="TODO");
 await a.reload();await a.getByRole("heading",{name:"You're up to date",exact:true}).waitFor();check("Grouped read state persists after reload");
 await a.getByRole("button",{name:"All activity",exact:true}).click();await a.getByRole("heading",{name:"Resolve courtyard dimensions",exact:true}).waitFor();check("Read reminders remain available in All activity");
 const req=(await api("admin","/api/projects/journey_project/tasks",{title:"Prepare courtyard review",description:"Confirm the drawing owner before the next design review.",proposedAssigneeId:"journey_staff",proposedDueDate:"2026-12-08",priority:"HIGH",requestKey:"inbox-insights-request"})).data;
 const m=await pageFor("manager");await m.goto(base+"/insights");await m.getByRole("heading",{name:"Work insights",exact:true}).waitFor();await m.getByRole("button",{name:"Prepare courtyard review",exact:true}).waitFor();
 check("Manager insight names the requested task with useful one-line context",await m.getByText("Confirm the drawing owner before the next design review.",{exact:true}).isVisible());
 await m.getByRole("button",{name:/^Assignment requests/}).click();check("Assignment lens retains the requested work and manager next step",await m.getByRole("button",{name:"Review assignment",exact:true}).isVisible());
 await m.getByRole("button",{name:"Review assignment",exact:true}).click();await m.getByRole("dialog").waitFor();await m.getByRole("dialog").getByLabel("Assign to",{exact:true}).waitFor();
 check("Insight action opens actual prefilled manager confirmation",await m.getByRole("dialog").getByLabel("Assign to",{exact:true}).inputValue()==="journey_staff");await m.getByRole("button",{name:"Close dialog",exact:true}).click();
 const s=await pageFor("staff");await s.goto(base+"/insights");await s.getByRole("button",{name:"Resolve courtyard dimensions",exact:true}).waitFor();
 check("Recipient insights show overdue assigned work with a concrete next step",await s.getByText(/days overdue\. Update progress/).isVisible());
 await s.getByRole("button",{name:/^Overdue/}).click();check("Overdue insight is named and filters out unconfirmed assignment dates",await s.getByRole("button",{name:"Resolve courtyard dimensions",exact:true}).isVisible()&&await s.getByRole("button",{name:"Prepare courtyard review",exact:true}).count()===0);
 await s.getByRole("button",{name:/^All open work/}).click();await s.getByLabel("Search work insights",{exact:true}).fill("drawing owner");await s.getByRole("button",{name:"Prepare courtyard review",exact:true}).waitFor();check("Insight search finds actual task description");
 await s.getByLabel("Search work insights",{exact:true}).fill("");await s.screenshot({path:out+"/insights-dark.png",fullPage:true,animations:"disabled"});
 const cl=await pageFor("client");await cl.goto(base+"/insights");await cl.getByRole("heading",{name:"Your project workspace",exact:true}).waitFor();check("Client direct navigation does not show internal work insights",await cl.getByRole("button",{name:"Resolve courtyard dimensions",exact:true}).count()===0);
 await a.goto(base+"/help?article=assignment");await a.getByRole("searchbox").waitFor();
 check("Help guide cards do not overlap",await a.getByRole("complementary",{name:"Help article index"}).locator("button").evaluateAll(nodes=>nodes.every((el,i)=>i===0||el.getBoundingClientRect().top>=nodes[i-1].getBoundingClientRect().bottom-1)));
 check("Contextual Help opens directly from an article URL",await a.getByRole("heading",{name:/assignment/i}).count()>0);
 const search=a.getByRole("searchbox");await search.fill("subtasks");await a.getByText("Use subtasks and checklists",{exact:true}).first().waitFor();check("Help search returns a relevant practical guide");
 await search.fill("xyz-no-help-result");await a.getByRole("heading",{name:/No.*(guides|results|articles|match)/i}).waitFor();check("Help search has a useful empty state");await search.fill("");
 await a.goto(base+"/help?article=inbox");await a.getByRole("heading",{name:/Inbox/}).waitFor();await a.screenshot({path:out+"/help-dark.png",fullPage:true,animations:"disabled"});
 for(const theme of ["dark","light"]){const p=await pageFor("admin",theme,390);for(const path of ["/notifications","/insights","/help?article=assignment","/waiting"]){await p.goto(base+path);await p.getByRole("heading",{level:1}).waitFor();await p.waitForTimeout(300);if(path==="/notifications"){await p.getByRole("button",{name:"All activity",exact:true}).click();await p.getByRole("heading",{name:"Resolve courtyard dimensions",exact:true}).waitFor();check(`${theme} mobile Inbox preserves the named task and context`,await p.getByText("Check the west courtyard measurements against the latest structural plan.",{exact:true}).isVisible());}if(path.startsWith("/help"))check(`${theme} mobile Help guide cards do not overlap`,await p.getByRole("complementary",{name:"Help article index"}).locator("button").evaluateAll(nodes=>nodes.every((el,i)=>i===0||el.getBoundingClientRect().top>=nodes[i-1].getBoundingClientRect().bottom-1)));check(`${theme} mobile ${path} uses readable input sizes`,await p.locator("input,select,textarea").evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length).every(el=>parseFloat(getComputedStyle(el).fontSize)>=16)));check(`${theme} mobile ${path} has no horizontal overflow`,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.screenshot({path:out+`/${theme}-${path.split('?')[0].slice(1)}-390.png`,fullPage:true,animations:"disabled"});}await p.context().close();}
 console.log(JSON.stringify({passed:results.length}));
} finally {await fs.writeFile(out+"/results.json",JSON.stringify(results,null,2));await browser.close();}
