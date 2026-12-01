import { NotificationService } from "../../src/server/notifications/service";
import type { UserPrincipal } from "../../src/server/auth/principal";
/** Disposable fixture only. The product never exposes these state mutations. */
export async function inboxDrill(db:D1Database,admin:UserPrincipal,manager:UserPrincipal,staff:UserPrincipal,project:string,passed:string[]) {
 const check=(condition:unknown,message:string)=>{if(!condition)throw new Error(message);};
 const task="workerd_inbox_task";
 await db.prepare("INSERT INTO tasks(id,org_id,project_id,title,description,status,creator_user_id,assignee_user_id,effective_due_date,created_at) VALUES(?,?,?,'Fictional section review','Compare the measured site section.','TODO',?,?,'2020-01-01',1)").bind(task,admin.orgId,project,manager.id,staff.id).run();
 for(const [id,time] of [["workerd_inbox_old",1],["workerd_inbox_new",2]] as const)
  await db.prepare("INSERT INTO notifications(id,org_id,user_id,project_id,source_entity_type,source_entity_id,dedupe_key,channel,title,body_text,target_url,status,created_at) VALUES(?,?,?,?,'TASK',?,?,'PORTAL','Overdue work needs attention','Unresolved item','/projects/ignored/tasks','DELIVERED',?)").bind(id,admin.orgId,admin.id,project,task,id,time).run();
 const row=(await NotificationService.listUserNotifications(db,admin)).find(n=>n.source_entity_id===task);
 check(row?.occurrenceCount===2 && row.context.title==="Fictional section review" && row.context.summary==="Compare the measured site section." && row.context.assigneeName===staff.name && row.context.targetUrl.endsWith(`?taskId=${task}`),"Inbox lost current task context or exact target in workerd");
 await NotificationService.markNotificationRead(db,admin,row!.id);
 check((await db.prepare("SELECT COUNT(*) n FROM notifications WHERE source_entity_id=? AND is_read=1").bind(task).first<any>())?.n===2,"Grouped Inbox read did not update represented reminders in workerd");
 check((await db.prepare("SELECT status FROM tasks WHERE id=?").bind(task).first<any>())?.status==="TODO","Reading Inbox completed a task");
 await db.prepare("UPDATE tasks SET effective_due_date='9999-01-01' WHERE id=?").bind(task).run();
 check(!(await NotificationService.listUserNotifications(db,admin)).some(n=>n.source_entity_id===task),"Rescheduled task retained overdue Inbox reminder");
 const scaleStatements:D1PreparedStatement[]=[];
 for(let index=0;index<60;index++){
  const id=`workerd_inbox_scale_${index}`;
  scaleStatements.push(db.prepare("INSERT INTO tasks(id,org_id,project_id,title,status,creator_user_id,assignee_user_id,effective_due_date,created_at) VALUES(?,?,?,?,'TODO',?,?,'2020-01-01',1)").bind(id,admin.orgId,project,`Fictional scale review ${index}`,manager.id,staff.id));
  scaleStatements.push(db.prepare("INSERT INTO notifications(id,org_id,user_id,project_id,source_entity_type,source_entity_id,dedupe_key,channel,title,body_text,status,created_at) VALUES(?,?,?,?,'TASK',?,?,'PORTAL','Overdue work needs attention','Unresolved item','DELIVERED',1)").bind(`n_${id}`,admin.orgId,admin.id,project,id,id));
 }
 await db.batch(scaleStatements);
 let batches=0;
 const measured=new Proxy(db,{get(target,key){
  if(key==="batch")return (statements:D1PreparedStatement[])=>{batches++;return target.batch(statements);};
  const value=Reflect.get(target,key);return typeof value==="function"?value.bind(target):value;
 }});
 const scaled=await NotificationService.listUserNotifications(measured,admin);
 check(scaled.filter(n=>n.source_entity_id.startsWith("workerd_inbox_scale_")).length===60,"Batched Inbox hydration lost work items in actual D1");
 check(batches+1<=10,`Inbox exceeded bounded query envelope: ${batches+1} read invocations`);
 passed.push("Inbox: current task title/summary/owner and exact target, grouped read without task mutation, stale deadline suppression; 60 distinct obligations within 10 D1 read invocations in workerd");
}
