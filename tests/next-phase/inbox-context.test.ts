import {beforeEach,describe,it,expect,vi} from "vitest";
import {setupMigratedTestDb} from "../test-db";
import {NotificationService} from "@/server/notifications/service";
import type {UserPrincipal} from "@/server/auth/principal";

const org="org_merveille_main", project="inbox_context_project";
const principal=(id:string,role:any):UserPrincipal=>({id,email:`${id}@example.invalid`,name:id,orgId:org,role,roles:[role],projectMemberships:[]});
const admin=principal("inbox_admin","ADMIN"),staff=principal("inbox_staff","TEAM_MEMBER"),client=principal("inbox_client","MAIN_CLIENT"),manager=principal("inbox_manager","MANAGER");
let db:D1Database;
async function insertNotification(id:string,user=admin,created=100,type="TASK",entity="inbox_task") {
 await db.prepare("INSERT INTO notifications(id,org_id,user_id,project_id,source_entity_type,source_entity_id,dedupe_key,channel,title,body_text,target_url,status,created_at) VALUES(?,?,?,?,?,?,?,'PORTAL','Overdue work needs attention','An unresolved item requires administrative follow-up.','/projects/ignored/tasks','DELIVERED',?)")
 .bind(id,org,user.id,project,type,entity,id,created).run();
}
beforeEach(async()=>{
 db=await setupMigratedTestDb();
 for(const p of [admin,staff,client,manager]){
  await db.prepare("INSERT INTO users(id,email,display_name,status,created_at) VALUES(?,?,?,'ACTIVE',1)").bind(p.id,p.email,p.name).run();
  await db.prepare("INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES(?,?,?,1,1)").bind(`om_${p.id}`,org,p.id).run();
  await db.prepare("INSERT INTO role_assignments(id,org_id,user_id,role,scope,granted_at) VALUES(?,?,?,?,'GLOBAL',1)").bind(`ra_${p.id}`,org,p.id,p.role).run();
 }
 await db.prepare("INSERT INTO projects(id,org_id,code,name,status,manager_user_id,created_at) VALUES(?,?,'CTX','Fictional courtyard studio','ACTIVE',?,1)").bind(project,org,manager.id).run();
 for(const p of [staff,client,manager])await db.prepare("INSERT INTO project_memberships(id,org_id,project_id,user_id,project_role,is_active,assigned_at) VALUES(?,?,?,?,?,1,1)").bind(`pm_${p.id}`,org,project,p.id,p.role).run();
 await db.prepare("INSERT INTO tasks(id,org_id,project_id,title,description,status,creator_user_id,assignee_user_id,effective_due_date,created_at) VALUES('inbox_task',?,?,'Review courtyard sections','Compare revised section heights with the site survey.','TODO',?,?,'2020-01-01',1)").bind(org,project,manager.id,staff.id).run();
});
describe("Current, actionable Inbox context",()=>{
 it("labels an automation's proposed owner and date as requests without manufacturing a due reminder",async()=>{
  await db.prepare("INSERT INTO tasks(id,org_id,project_id,title,status,creator_user_id,proposed_assignee_user_id,proposed_due_date,created_at) VALUES('proposal',?,?,'Review soffit','PENDING_ASSIGNMENT',?,?,'2020-04-12',1)").bind(org,project,manager.id,staff.id).run();
  await db.prepare("INSERT INTO automation_rules(id,org_id,project_id,owner_id,name,draft_json,created_at,updated_at) VALUES('source',?,?,?,'Fictional rule','{}',1,1)").bind(org,project,manager.id).run();
  await db.prepare("INSERT INTO automation_publications VALUES('source',1,?,?,1)").bind(JSON.stringify({actions:[{}]}),manager.id).run();
  await db.prepare("INSERT INTO automation_runs(id,rule_id,revision,source_key,status,detail,created_at) VALUES('run','source',1,'proposal','SUCCESS','OK',1)").run();
  await insertNotification("new-task",manager,1,"AUTOMATION","source");
  await db.prepare("INSERT INTO automation_effects VALUES('run',0,'new-task',1)").run();
  await db.prepare("INSERT INTO automation_notification_sources VALUES('new-task','source','TASK_CREATED','proposal',NULL,?)").bind(manager.id).run();
  const [item]=await NotificationService.listUserNotifications(db,manager);
  expect(item.context).toMatchObject({title:"Review soffit",dueDate:undefined,assigneeName:undefined,proposedDueDate:"2020-04-12",proposedAssigneeName:staff.name,urgency:"REVIEW"});
  await db.prepare("UPDATE project_memberships SET is_active=0 WHERE user_id=?").bind(manager.id).run();
  expect(await NotificationService.listUserNotifications(db,manager)).toEqual([]);
 });
 it("repairs legacy generic escalations from current task data and groups daily repeats without deleting history",async()=>{
  for(const [id,time] of [["old",1],["new",2],["latest",3]] as const)await insertNotification(id,admin,time);
  await db.prepare("UPDATE notifications SET is_read=1 WHERE id='latest'").run();
  const rows=await NotificationService.listUserNotifications(db,admin);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({id:"latest",is_read:0,occurrenceCount:3,title:"Task overdue: Review courtyard sections",target_url:`/projects/${project}/tasks?taskId=inbox_task`});
  expect(rows[0].context).toMatchObject({kind:"TASK",title:"Review courtyard sections",summary:"Compare revised section heights with the site survey.",projectName:"Fictional courtyard studio",projectCode:"CTX",assigneeName:staff.name,dueDate:"2020-01-01",status:"TODO",actionLabel:"Open task",urgency:"OVERDUE"});
  expect((await db.prepare("SELECT COUNT(*) n FROM notifications").first<any>())?.n).toBe(3);
  await db.prepare("UPDATE tasks SET title='Revised courtyard task',description='Use the final survey.' WHERE id='inbox_task'").run();
  expect((await NotificationService.listUserNotifications(db,admin))[0].context).toMatchObject({title:"Revised courtyard task",summary:"Use the final survey."});
  await db.prepare("UPDATE tasks SET description=NULL WHERE id='inbox_task'").run();
  const fallback=(await NotificationService.listUserNotifications(db,admin))[0].context.summary;
  expect(fallback).toMatch(/^\d+ days overdue\. Check progress with inbox_staff\.$/);
  expect(fallback).not.toContain("Revised courtyard task");
 });
 it("marks the represented older reminders read together without completing work or reading other recipients/future rows",async()=>{
  await insertNotification("old",admin,1); await insertNotification("now",admin,2);await insertNotification("newer",admin,3);await insertNotification("staff",staff,1);
  await NotificationService.markNotificationRead(db,admin,"now");
  const rows=(await db.prepare("SELECT id,is_read FROM notifications ORDER BY id").all<any>()).results;
  expect(rows).toEqual([{id:"newer",is_read:0},{id:"now",is_read:1},{id:"old",is_read:1},{id:"staff",is_read:0}]);
  expect((await db.prepare("SELECT status FROM tasks WHERE id='inbox_task'").first<any>())?.status).toBe("TODO");
 });
 it("hides reminders after resolution, Trash, membership loss, future reschedule and archive",async()=>{
  await insertNotification("staff",staff);
  expect(await NotificationService.listUserNotifications(db,staff)).toHaveLength(1);
  for(const sql of [
   "UPDATE tasks SET status='COMPLETED' WHERE id='inbox_task'",
   "UPDATE tasks SET status='TODO',trashed_at=1 WHERE id='inbox_task'",
   "UPDATE tasks SET trashed_at=NULL,effective_due_date='9999-01-01' WHERE id='inbox_task'",
  ] as const){await db.prepare(sql).run();expect(await NotificationService.listUserNotifications(db,staff)).toHaveLength(0);}
  await db.prepare("UPDATE tasks SET effective_due_date='2020-01-01' WHERE id='inbox_task'").run();
  await db.prepare("UPDATE project_memberships SET is_active=0 WHERE user_id=?").bind(staff.id).run();
  expect(await NotificationService.listUserNotifications(db,staff)).toHaveLength(0);
  await insertNotification("admin");
  await db.prepare("UPDATE projects SET is_archived=1 WHERE id=?").bind(project).run();
  expect(await NotificationService.listUserNotifications(db,admin)).toHaveLength(0);
 });
 it("does not expose internal task context to a client, revoked recipient or cross-organisation source",async()=>{
  await insertNotification("client",client);expect(await NotificationService.listUserNotifications(db,client)).toHaveLength(0);
  await insertNotification("staff",staff);await db.prepare("UPDATE organization_memberships SET is_active=0 WHERE user_id=?").bind(staff.id).run();
  expect(await NotificationService.listUserNotifications(db,staff)).toHaveLength(0);
  await expect(NotificationService.markNotificationRead(db,staff,"staff")).rejects.toThrow("no longer available");
  await insertNotification("admin");await db.prepare("UPDATE notifications SET org_id='other_org' WHERE id='admin'").run().catch(()=>{});
  // A mismatched project always fails before source content is returned.
  await db.prepare("UPDATE notifications SET project_id=NULL WHERE id='admin'").run();
  expect(await NotificationService.listUserNotifications(db,admin)).toHaveLength(0);
 });
 it("does not let a revoked lead capability survive through a stored follow-up reminder",async()=>{
  await db.prepare("INSERT INTO enquiries(id,org_id,contact_name,requirements_text,status,lead_stage,lead_manager_id,created_at) VALUES('inbox_lead',?,'Fictional prospect','Courtyard extension','OPEN','NEW',?,1)").bind(org,staff.id).run();
  await db.prepare("INSERT INTO lead_followups(id,org_id,enquiry_id,owner_user_id,action_text,due_date,created_at) VALUES('inbox_followup',?,'inbox_lead',?,'Send measured plan','2020-01-01',1)").bind(org,staff.id).run();
  await insertNotification("lead",staff,1,"LEAD_FOLLOWUP","inbox_followup");
  expect((await NotificationService.listUserNotifications(db,staff))[0].context).toMatchObject({title:"Fictional prospect · Follow-up",summary:"Send measured plan",actionLabel:"Open lead"});
  await db.prepare("UPDATE role_assignments SET revoked_at=1 WHERE user_id=?").bind(staff.id).run();
  expect(await NotificationService.listUserNotifications(db,staff)).toHaveLength(0);
 });
 it("retains all current project roles instead of choosing the first membership",async()=>{
  await db.prepare("INSERT INTO project_memberships(id,org_id,project_id,user_id,project_role,is_active,assigned_at) VALUES('pm_client_internal',?,?,?,'TEAM_MEMBER',1,1)").bind(org,project,client.id).run();
  await db.prepare("UPDATE tasks SET assignee_user_id=? WHERE id='inbox_task'").bind(client.id).run();
  await insertNotification("multi",client);
  expect(await NotificationService.listUserNotifications(db,client)).toHaveLength(1);
 });
 it("shows the exact approved drawing waiting for its current manager and hides it after release or authority changes",async()=>{
  await db.prepare("INSERT INTO files(id,org_id,project_id,uploaded_by_user_id,file_class,file_name,mime_type,size_bytes,storage_key,status,created_at) VALUES('inbox_file',?,?,?,'DRAWING','fictional-section.pdf','application/pdf',10,'fictional/inbox.pdf','READY',1)").bind(org,project,staff.id).run();
  await db.prepare("INSERT INTO drawings(id,org_id,project_id,drawing_number,title,discipline,created_at) VALUES('inbox_drawing',?,?,'A-201','Courtyard section','ARCHITECTURAL',1)").bind(org,project).run();
  await db.prepare("INSERT INTO drawing_versions(id,drawing_id,version_label,file_id,author_user_id,status,created_at) VALUES('inbox_version','inbox_drawing','R2','inbox_file',?,'CONSULTANT_APPROVED',1)").bind(staff.id).run();
  await insertNotification("release",manager,1,"DRAWING_RELEASE","inbox_version");
  expect((await NotificationService.listUserNotifications(db,manager))[0].context).toMatchObject({title:"Courtyard section · R2",status:"CONSULTANT_APPROVED",actionLabel:"Review for release",urgency:"REVIEW",targetUrl:`/projects/${project}/drawings?versionId=inbox_version`});
  await db.prepare("UPDATE projects SET manager_user_id=? WHERE id=?").bind(staff.id,project).run();
  expect(await NotificationService.listUserNotifications(db,manager)).toHaveLength(0);
  await db.prepare("UPDATE projects SET manager_user_id=? WHERE id=?").bind(manager.id,project).run();
  await db.prepare("UPDATE drawing_versions SET status='RELEASED' WHERE id='inbox_version'").run();
  expect(await NotificationService.listUserNotifications(db,manager)).toHaveLength(0);
 });
 it("loads 80 distinct current tasks within the Free invocation query envelope using request-local SELECT batches",async()=>{
  for(let index=0;index<80;index++){
   const id=`inbox_load_${index}`;
   await db.prepare("INSERT INTO tasks(id,org_id,project_id,title,status,creator_user_id,assignee_user_id,effective_due_date,created_at) VALUES(?,?,?,?,'TODO',?,?,'2020-01-01',1)").bind(id,org,project,`Fictional review ${index}`,manager.id,staff.id).run();
   await insertNotification(`n_${index}`,admin,index+1,"TASK",id);
  }
  const batches=vi.spyOn(db,"batch");
  const rows=await NotificationService.listUserNotifications(db,admin);
  expect(rows).toHaveLength(80);
  // One initial notification query plus bounded read batches, independent of
  // the number of distinct task obligations. Auth session reads are separate.
  expect(batches.mock.calls.length+1).toBeLessThanOrEqual(10);
  const requests=batches.mock.calls.length+1;
  await db.prepare("UPDATE project_memberships SET is_active=0 WHERE user_id=?").bind(staff.id).run();
  await db.prepare("UPDATE role_assignments SET revoked_at=1 WHERE user_id=?").bind(admin.id).run();
  expect(await NotificationService.listUserNotifications(db,admin)).toHaveLength(0);
  expect(requests).toBeGreaterThan(1);
 });
 it("generates future escalations with descriptive text and exact task target",async()=>{
  await NotificationService.scanDueAndOverdueItems(db,org,new Date());
  const n=await db.prepare("SELECT title,body_text,target_url FROM notifications WHERE user_id=? AND source_entity_type='TASK'").bind(admin.id).first<any>();
  expect(n.title).not.toBe("Overdue work needs attention");expect(n.body_text).toContain("Review courtyard sections");expect(n.target_url).toContain("?taskId=inbox_task");
 });
});
