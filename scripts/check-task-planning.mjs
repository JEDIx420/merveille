/** Browser -> canonical project-planning/task services -> isolated local workerd D1. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const base=process.env.BASE_URL||'http://localhost:3021',bridge=process.env.SERVICE_BRIDGE||'http://localhost:3035';
for(const value of [base,bridge]){const u=new URL(value);if(u.protocol!=='http:'||!['localhost','127.0.0.1'].includes(u.hostname))throw new Error('Fictional planning journey requires localhost');}
const out=process.env.BROWSER_OUTPUT||'.private/task-planning-browser';await fs.mkdir(out,{recursive:true});
async function api(actor,path,body,method=body?'POST':'GET'){const r=await fetch(bridge,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({actor,path,body,method})});return{status:r.status,data:await r.json()};}
const results=[],errors=[],contexts=[];
const check=(name,v=true)=>{assert.ok(v,name);results.push({name,passed:true});console.log(name);};
const plan=async()=>(await api('manager','/api/projects/journey_project/planning')).data;
async function until(fn){for(let i=0;i<50;i++){if(await fn())return;await new Promise(r=>setTimeout(r,100));}throw new Error('Canonical planning state did not settle');}
const browser=await chromium.launch({headless:true});
async function pageFor(actor,theme='dark',width=1440){const c=await browser.newContext({viewport:{width,height:1000},colorScheme:theme});contexts.push(c);await c.addInitScript(theme=>localStorage.setItem('merveille-appearance',JSON.stringify({theme,celebrations:'off'})),theme);await api(actor,'/api/preferences/appearance',{theme,celebrations:'off'},'PUT');const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.route('**/api/**',async r=>{const u=new URL(r.request().url()),body=r.request().postData()?r.request().postDataJSON():undefined;const response=await api(actor,u.pathname+u.search,body,r.request().method());await r.fulfill({status:response.status,json:response.data});});return p;}
try{
 assert.equal((await api('manager','/seed',{})).status,200);
 const seeded=await api('manager','/seed-planning',{});assert.equal(seeded.status,200);const[a,b,c]=seeded.data.tasks;
 const manager=await pageFor('manager');
 const tasksURL=base+'/projects/journey_project/tasks';
 await manager.goto(tasksURL);await manager.getByRole('button',{name:'Coordinate sections',exact:true}).click();
 let dialog=manager.getByRole('dialog',{name:'Coordinate sections',exact:true});let planning=dialog.getByRole('region',{name:'Task dependencies and milestone',exact:true});
 await planning.getByRole('link',{name:'Measure courtyard',exact:true}).waitFor();
 await planning.getByText(/Start and Complete are unavailable: 1 prerequisite task is unfinished/).waitFor();
 check('Task panel names the actual prerequisite and explains why completion is unavailable');
 await planning.getByLabel('Planned task start',{exact:true}).fill('2026-12-06');await planning.getByRole('button',{name:'Save planning',exact:true}).click();
 await until(async()=>(await plan()).tasks.find(t=>t.id===b.id)?.planned_start_date==='2026-12-06');
 await planning.getByRole('button',{name:'Remove prerequisite Measure courtyard',exact:true}).click();
 await planning.getByText('No prerequisites.',{exact:true}).waitFor();
 await planning.getByLabel('Prerequisite task',{exact:true}).selectOption(a.id);await planning.getByRole('button',{name:'Add prerequisite',exact:true}).click();
 await planning.getByRole('link',{name:'Measure courtyard',exact:true}).waitFor();
 check('Manager adds and removes real dependency links through browser controls');
 await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await manager.reload();
 await manager.getByRole('button',{name:'Coordinate sections',exact:true}).click();dialog=manager.getByRole('dialog',{name:'Coordinate sections',exact:true});planning=dialog.getByRole('region',{name:'Task dependencies and milestone',exact:true});
 await planning.getByRole('link',{name:'Measure courtyard',exact:true}).waitFor();
 assert.equal(await planning.getByLabel('Planned task start',{exact:true}).inputValue(),'2026-12-06');
 check('Planned start and prerequisite persist across a full browser reload');
 await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
 check('Blocked completion circle is disabled',await manager.getByRole('button',{name:'Complete Coordinate sections',exact:true}).isDisabled());
 check('Canonical completion refuses unfinished prerequisite',(await api('staff',`/api/tasks/${b.id}`,{action:'COMPLETE'})).data.code==='UNFINISHED_DEPENDENCIES');
 await manager.getByRole('button',{name:'Measure courtyard',exact:true}).click();dialog=manager.getByRole('dialog',{name:'Measure courtyard',exact:true});planning=dialog.getByRole('region',{name:'Task dependencies and milestone',exact:true});
 await planning.getByLabel('Prerequisite task',{exact:true}).selectOption(c.id);await planning.getByRole('button',{name:'Add prerequisite',exact:true}).click();
 await planning.getByRole('alert').filter({hasText:'cycle'}).waitFor();
 check('A cyclic browser edit shows a useful error and commits no extra edge',(await plan()).dependencies.length===2);
 await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
 await manager.getByRole('button',{name:'Issue GFC milestone',exact:true}).click();dialog=manager.getByRole('dialog',{name:'Issue GFC milestone',exact:true});planning=dialog.getByRole('region',{name:'Task dependencies and milestone',exact:true});
 await planning.getByLabel('Mark task as milestone',{exact:true}).uncheck();await planning.getByRole('button',{name:'Save planning',exact:true}).click();await until(async()=>!(await plan()).tasks.find(t=>t.id===c.id)?.is_milestone);
 await planning.getByLabel('Mark task as milestone',{exact:true}).check();await planning.getByRole('button',{name:'Save planning',exact:true}).click();await until(async()=>!!(await plan()).tasks.find(t=>t.id===c.id)?.is_milestone);
 check('Milestone browser edits preserve the official manager deadline',(await plan()).tasks.find(t=>t.id===c.id)?.effective_due_date==='2026-12-10');
 await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
 await manager.goto(base+'/projects/journey_project/timeline');await manager.getByRole('heading',{name:'Timeline & dependencies',exact:true}).waitFor();await manager.getByText('Waiting for 1 prerequisite',{exact:true}).first().waitFor();
 check('Timeline shows named bottlenecks and confirmed schedule',await manager.getByRole('heading',{name:'Work that unlocks the next step',exact:true}).isVisible());
 await manager.screenshot({path:out+'/dark-timeline.png',fullPage:true,animations:'disabled'});
 await manager.getByRole('link',{name:'Planning guide',exact:true}).click();await manager.getByRole('heading',{name:'Plan dependencies, milestones and a project timeline',exact:true}).waitFor();
 check('Planning guide opens the relevant help article');
 await manager.goto(base+'/insights?view=DEPENDENCIES');await manager.getByRole('region',{name:'Dependency bottlenecks',exact:true}).waitFor();
 check('Work insights exposes concrete unlocks beyond reminder counts',(await manager.getByRole('region',{name:'Dependency bottlenecks',exact:true}).innerText()).includes('Measure courtyard'));
 await manager.screenshot({path:out+'/dark-insights.png',fullPage:true,animations:'disabled'});
 const staff=await pageFor('staff');await staff.goto(tasksURL);await staff.getByRole('button',{name:'Coordinate sections',exact:true}).click();dialog=staff.getByRole('dialog',{name:'Coordinate sections',exact:true});planning=dialog.getByRole('region',{name:'Task dependencies and milestone',exact:true});await planning.getByRole('link',{name:'Measure courtyard',exact:true}).waitFor();
 check('Staff sees named prerequisites without manager edit controls',(await planning.getByLabel('Prerequisite task',{exact:true}).count())===0&&(await planning.getByRole('button',{name:'Save planning',exact:true}).count())===0);
 await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
 check('Staff cannot complete a dependent task prematurely',await staff.getByRole('button',{name:'Complete Coordinate sections',exact:true}).isDisabled());
 await staff.getByRole('button',{name:'Complete Measure courtyard',exact:true}).click();await staff.getByRole('button',{name:'Reopen Measure courtyard',exact:true}).waitFor();
 await until(async()=>await staff.getByRole('button',{name:'Complete Coordinate sections',exact:true}).isEnabled());
 check('Actual predecessor completion unlocks the dependent circle without opening a task dialog',(await staff.getByRole('dialog').count())===0);
 await staff.getByRole('button',{name:'Complete Coordinate sections',exact:true}).click();await staff.getByRole('button',{name:'Reopen Coordinate sections',exact:true}).waitFor();
 check('Dependent completion persists in canonical D1',(await api('staff',`/api/tasks/${b.id}`)).data.task.status==='COMPLETED');
 check('Client cannot read internal planning',(await api('client','/api/projects/journey_project/planning')).status===403);
 const client=await pageFor('client');await client.goto(base+'/projects/journey_project/timeline');await client.getByRole('alert').waitFor();check('Direct client timeline navigation reveals no internal task names',!(await client.locator('body').innerText()).includes('Issue GFC milestone'));
 for(const theme of ['dark','light']){const mobile=await pageFor('manager',theme,390);await mobile.goto(base+'/projects/journey_project/timeline');await mobile.getByRole('heading',{name:'Timeline & dependencies',exact:true}).waitFor();await mobile.getByRole('button',{name:/Issue GFC milestone/}).first().waitFor();check(`${theme} mobile timeline fits without horizontal overflow`,await mobile.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await mobile.screenshot({path:`${out}/${theme}-mobile-timeline.png`,fullPage:true,animations:'disabled'});}
 check('Planning journey has no uncaught browser errors',errors.length===0);
 await fs.writeFile(out+'/results.json',JSON.stringify({results,errors},null,2));console.log(JSON.stringify({passed:results.length,backend:'real canonical services in workerd and migrated local D1'}));
}catch(e){for(const[i,c]of contexts.entries())for(const p of c.pages()){await p.screenshot({path:`${out}/failure-${i}.png`,fullPage:true});await fs.writeFile(`${out}/failure-${i}.txt`,await p.locator('body').innerText());}throw e;}finally{await browser.close();}
