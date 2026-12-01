import {beforeEach,describe,it,expect} from "vitest";
import {setupMigratedTestDb} from "../test-db";
import type {UserPrincipal} from "@/server/auth/principal";
import {getProjectPlanning,updateTaskPlanning} from "@/server/domain/tasks/planning";
import {getTask,startTask,completeTask,changeTaskDeadline,assignTask} from "@/server/domain/tasks/service";
const org='org_merveille_main',project='planning_project';
function person(id:string,role:any):UserPrincipal{return{id,email:`${id}@example.invalid`,name:id,orgId:org,role,roles:role==='ADMIN'?['ADMIN']:[],projectMemberships:role==='ADMIN'?[]:[{projectId:project,projectRole:role,roles:[role]}]};}
const manager=person('planning_manager','MANAGER'),staff=person('planning_staff','TEAM_MEMBER'),client=person('planning_client','MAIN_CLIENT'),admin=person('planning_admin','ADMIN');
let db:D1Database;
async function command(taskId:string,action:string,extra:any={}){const t=await db.prepare('SELECT revision FROM tasks WHERE id=?').bind(taskId).first<any>();return updateTaskPlanning(db,manager,project,{taskId,action,expectedRevision:t.revision,...extra});}
beforeEach(async()=>{db=await setupMigratedTestDb();for(const p of [manager,staff,client,admin]){await db.prepare("INSERT INTO users(id,email,display_name,status,created_at) VALUES(?,?,?,'ACTIVE',1)").bind(p.id,p.email,p.name).run();await db.prepare("INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES(?,?,?,1,1)").bind('om_'+p.id,org,p.id).run();}
 await db.prepare("INSERT INTO role_assignments(id,org_id,user_id,role,scope,granted_at) VALUES('planning_admin_role',?,?,'ADMIN','GLOBAL',1)").bind(org,admin.id).run();
 await db.prepare("INSERT INTO projects(id,org_id,code,name,status,manager_user_id,created_at) VALUES(?,?,'PLAN','Fictional planning studio','ACTIVE',?,1)").bind(project,org,manager.id).run();for(const p of [manager,staff,client])await db.prepare("INSERT INTO project_memberships(id,org_id,project_id,user_id,project_role,is_active,assigned_at) VALUES(?,?,?,?,?,1,1)").bind('pm_'+p.id,org,project,p.id,p.role).run();for(const id of ['a','b','c'])await db.prepare("INSERT INTO tasks(id,org_id,project_id,title,status,creator_user_id,assignee_user_id,effective_due_date,created_at) VALUES(?,?,?,?,'TODO',?,?,'2026-12-10',1)").bind(id,org,project,'Fictional task '+id,manager.id,staff.id).run();});
describe('Manager-controlled dependency planning',()=>{
 it('preserves the requested owner and date in planning without inventing a confirmed schedule',async()=>{
  await db.prepare("UPDATE tasks SET status='PENDING_ASSIGNMENT',assignee_user_id=NULL,effective_due_date=NULL,proposed_assignee_user_id=?,proposed_due_date='2026-12-12' WHERE id='b' AND org_id=?").bind(staff.id,org).run();
  const task=(await getProjectPlanning(db,manager,project)).tasks.find(t=>t.id==='b');
  expect(task).toMatchObject({status:'PENDING_ASSIGNMENT',assignee_name:null,proposed_assignee_name:staff.name,proposed_due_date:'2026-12-12',effective_due_date:null});
 });
 it('persists prerequisite links, exposes counts and blocks start/completion until real predecessor completion',async()=>{
  await command('b','ADD_DEPENDENCY',{predecessorId:'a'});const plan=await getProjectPlanning(db,staff,project);expect(plan.tasks.find(t=>t.id==='b').waiting_count).toBe(1);expect(plan.tasks.find(t=>t.id==='a').unblocks_count).toBe(1);expect((await getTask(staff,'b',db)).allowedActions.complete).toBe(false);
  await expect(startTask(staff,'b',db)).rejects.toMatchObject({code:'UNFINISHED_DEPENDENCIES'});await expect(completeTask(staff,'b',{},db)).rejects.toMatchObject({code:'UNFINISHED_DEPENDENCIES'});
  await completeTask(staff,'a',{},db);expect((await getTask(staff,'b',db)).allowedActions.start).toBe(true);await startTask(staff,'b',db);await completeTask(staff,'b',{},db);expect((await getTask(staff,'b',db)).task.status).toBe('COMPLETED');
 });
 it('rejects self, ancestor and cycle links without corrupting events or revisions',async()=>{
  await command('b','ADD_DEPENDENCY',{predecessorId:'a'});await command('c','ADD_DEPENDENCY',{predecessorId:'b'});await expect(command('a','ADD_DEPENDENCY',{predecessorId:'c'})).rejects.toMatchObject({code:'DEPENDENCY_CYCLE'});await expect(command('a','ADD_DEPENDENCY',{predecessorId:'a'})).rejects.toMatchObject({code:'INVALID_INPUT'});
  await db.prepare("UPDATE tasks SET parent_task_id='a' WHERE id='c'").run();await expect(command('c','ADD_DEPENDENCY',{predecessorId:'a'})).rejects.toThrow();expect((await db.prepare('SELECT revision FROM tasks WHERE id=\'a\'').first<any>()).revision).toBe(1);expect((await db.prepare("SELECT COUNT(*) n FROM task_dependencies").first<any>()).n).toBe(2);
 });
 it('preserves independent role authority, current membership, project scope and archive read-only behavior',async()=>{
  for(const p of [staff,client,admin])await expect(updateTaskPlanning(db,p,project,{taskId:'b',action:'ADD_DEPENDENCY',predecessorId:'a',expectedRevision:1})).rejects.toThrow();await expect(getProjectPlanning(db,client,project)).rejects.toThrow();expect((await getProjectPlanning(db,admin,project)).canManage).toBe(false);
  await db.prepare("INSERT INTO projects(id,org_id,code,name,status,created_at) VALUES('other_plan',?,'OTHER','Other studio','ACTIVE',1)").bind(org).run();await db.prepare("INSERT INTO tasks(id,org_id,project_id,title,status,creator_user_id,created_at) VALUES('other_task',?,'other_plan','Different project','TODO',?,1)").bind(org,manager.id).run();await expect(command('b','ADD_DEPENDENCY',{predecessorId:'other_task'})).rejects.toMatchObject({code:'INVALID_INPUT'});
  await db.prepare('UPDATE project_memberships SET is_active=0 WHERE user_id=?').bind(manager.id).run();await expect(command('b','ADD_DEPENDENCY',{predecessorId:'a'})).rejects.toThrow();await db.prepare('UPDATE project_memberships SET is_active=1 WHERE user_id=?').bind(manager.id).run();await db.prepare('UPDATE projects SET is_archived=1 WHERE id=?').bind(project).run();expect((await getProjectPlanning(db,manager,project)).canManage).toBe(false);await expect(command('b','ADD_DEPENDENCY',{predecessorId:'a'})).rejects.toThrow();
 });
 it('saves milestone/start planning without rewriting official deadlines and rejects stale or impossible schedules',async()=>{
  await command('a','SET_PLAN',{startDate:'2026-12-01',isMilestone:false});let t=(await getTask(manager,'a',db)).task;expect(t.planned_start_date).toBe('2026-12-01');expect(t.effective_due_date).toBe('2026-12-10');await expect(updateTaskPlanning(db,manager,project,{taskId:'a',action:'SET_PLAN',expectedRevision:1,startDate:null,isMilestone:true})).rejects.toMatchObject({code:'CONCURRENCY_CONFLICT'});
  await expect(command('a','SET_PLAN',{startDate:'2026-12-11',isMilestone:false})).rejects.toMatchObject({code:'INVALID_INPUT'});await command('a','SET_PLAN',{startDate:null,isMilestone:true});t=(await getTask(manager,'a',db)).task;expect(t.is_milestone).toBe(1);expect(t.planned_start_date).toBeNull();expect(t.effective_due_date).toBe('2026-12-10');await db.prepare("UPDATE tasks SET effective_due_date=NULL WHERE id='b'").run();await expect(command('b','SET_PLAN',{startDate:null,isMilestone:true})).rejects.toMatchObject({code:'INVALID_INPUT'});
 });
 it('keeps canonical deadline updates consistent with planned starts and enforces dependency completion in the database',async()=>{
  await command('b','SET_PLAN',{startDate:'2026-12-06',isMilestone:false});
  await expect(changeTaskDeadline(manager,'b',{dueDate:'2026-12-05',reason:'Earlier deadline'},db)).rejects.toMatchObject({code:'INVALID_INPUT'});
  await expect(assignTask(manager,'b',{assigneeUserId:staff.id,dueDate:'2026-12-05'},db)).rejects.toMatchObject({code:'INVALID_INPUT'});
  await command('b','ADD_DEPENDENCY',{predecessorId:'a'});
  await expect(db.prepare("UPDATE tasks SET status='COMPLETED' WHERE id='b' AND org_id=?").bind(org).run()).rejects.toThrow(/prerequisite/);
  expect((await getTask(staff,'b',db)).task.status).toBe('TODO');
 });
 it('does not silently satisfy a cancelled or removed prerequisite; manager removal restores eligibility',async()=>{
  await command('b','ADD_DEPENDENCY',{predecessorId:'a'});await db.prepare("UPDATE tasks SET status='CANCELLED' WHERE id='a'").run();await expect(startTask(staff,'b',db)).rejects.toMatchObject({code:'UNFINISHED_DEPENDENCIES'});await command('b','REMOVE_DEPENDENCY',{predecessorId:'a'});expect((await getTask(staff,'b',db)).allowedActions.complete).toBe(true);
 });
 it('rechecks prerequisites atomically when a new link appears between the read and completion batch',async()=>{
  let injected=false;const race=new Proxy(db,{get(target,key){if(key==='batch')return async(statements:D1PreparedStatement[])=>{if(!injected){injected=true;await target.prepare("INSERT INTO task_dependencies(id,org_id,project_id,task_id,depends_on_task_id,created_by_user_id,created_at) VALUES('racing_edge',?,?,'b','a',?,1)").bind(org,project,manager.id).run();}return target.batch(statements);};const v=Reflect.get(target,key);return typeof v==='function'?v.bind(target):v;}});
  await expect(completeTask(staff,'b',{},race)).rejects.toThrow();expect((await getTask(staff,'b',db)).task.status).toBe('TODO');expect((await db.prepare("SELECT COUNT(*) n FROM task_events WHERE task_id='b' AND event_type='TASK_COMPLETED'").first<any>()).n).toBe(0);
 });
});
