import type { UserPrincipal } from "@/server/auth/principal";
import { hasCapability } from "@/server/auth/principal";
import { AuthorizationError, canReadInternalNotes } from "@/server/auth/policy";
import { query, queryFirst } from "@/server/db";
import { isBusinessDate } from "@/shared/validation";

export const unresolvedDependencySQL = (alias = "t") => `(SELECT COUNT(*) FROM task_dependencies dep JOIN tasks predecessor ON predecessor.id=dep.depends_on_task_id AND predecessor.org_id=dep.org_id AND predecessor.project_id=dep.project_id WHERE dep.task_id=${alias}.id AND dep.org_id=${alias}.org_id AND dep.project_id=${alias}.project_id AND (predecessor.status!='COMPLETED' OR predecessor.trashed_at IS NOT NULL))`;
export const blocksTaskSQL = (alias = "t") => `(SELECT COUNT(*) FROM task_dependencies dep JOIN tasks downstream ON downstream.id=dep.task_id AND downstream.org_id=dep.org_id AND downstream.project_id=dep.project_id WHERE dep.depends_on_task_id=${alias}.id AND dep.org_id=${alias}.org_id AND dep.project_id=${alias}.project_id AND downstream.trashed_at IS NULL AND downstream.status NOT IN ('COMPLETED','CANCELLED'))`;
/** Atomic guard fragment, including removed/cancelled predecessors until a manager removes the link. */
export const dependenciesResolvedSQL = (alias = "t") => `NOT EXISTS(SELECT 1 FROM task_dependencies dep JOIN tasks predecessor ON predecessor.id=dep.depends_on_task_id AND predecessor.org_id=dep.org_id AND predecessor.project_id=dep.project_id WHERE dep.task_id=${alias}.id AND dep.org_id=${alias}.org_id AND dep.project_id=${alias}.project_id AND (predecessor.status!='COMPLETED' OR predecessor.trashed_at IS NOT NULL))`;
export async function assertDependenciesResolved(db:D1Database,task:{id:string;org_id:string;project_id:string}) {
 const open=await queryFirst<{n:number}>(db,`SELECT COUNT(*) n FROM task_dependencies d JOIN tasks p ON p.id=d.depends_on_task_id AND p.org_id=d.org_id AND p.project_id=d.project_id WHERE d.task_id=? AND d.org_id=? AND d.project_id=? AND (p.status!='COMPLETED' OR p.trashed_at IS NOT NULL)`,[task.id,task.org_id,task.project_id]);
 if(open?.n)throw new AuthorizationError("Finish the prerequisite tasks first. Open Dependencies to see what this task is waiting for.","UNFINISHED_DEPENDENCIES");
}
async function access(db:D1Database,p:UserPrincipal,projectId:string,manage=false) {
 if(!canReadInternalNotes(p,projectId) || (manage&&!hasCapability(p,"MANAGER",projectId)))throw new AuthorizationError("Task planning is internal project work. Only project managers can change it.");
 const row=await queryFirst<any>(db,`SELECT pr.stage,pr.is_archived,EXISTS(SELECT 1 FROM project_memberships pm WHERE pm.org_id=pr.org_id AND pm.project_id=pr.id AND pm.user_id=? AND pm.is_active=1 AND pm.project_role='MANAGER') AS manager FROM projects pr JOIN organization_memberships om ON om.org_id=pr.org_id AND om.user_id=? AND om.is_active=1 JOIN users u ON u.id=om.user_id AND u.status='ACTIVE' WHERE pr.id=? AND pr.org_id=? AND (EXISTS(SELECT 1 FROM project_memberships pm WHERE pm.org_id=pr.org_id AND pm.project_id=pr.id AND pm.user_id=om.user_id AND pm.is_active=1 AND pm.project_role IN('MANAGER','TEAM_MEMBER','STAFF')) OR EXISTS(SELECT 1 FROM role_assignments r WHERE r.org_id=pr.org_id AND r.user_id=om.user_id AND r.scope='GLOBAL' AND r.revoked_at IS NULL AND r.role IN('ADMIN','OWNER')))`,[p.id,p.id,projectId,p.orgId]);
 if(!row)throw new AuthorizationError("This project is no longer available.");
 if(manage&&(!row.manager||row.is_archived))throw new AuthorizationError("Only a current project manager can change planning in an active project.");
 return row;
}
export async function getProjectPlanning(db:D1Database,p:UserPrincipal,projectId:string) {
 const permission=await access(db,p,projectId);
 const [rows,dependencies,stages]=await Promise.all([
 query<any>(db,`SELECT t.id,t.stage_id,t.title,t.description,t.status,t.priority,t.revision,t.parent_task_id,t.planned_start_date,t.is_milestone,t.effective_due_date,t.proposed_due_date,u.display_name AS assignee_name,suggested.display_name AS proposed_assignee_name,${unresolvedDependencySQL()} AS waiting_count,${blocksTaskSQL()} AS unblocks_count FROM tasks t LEFT JOIN users u ON u.id=t.assignee_user_id LEFT JOIN users suggested ON suggested.id=t.proposed_assignee_user_id WHERE t.org_id=? AND t.project_id=? AND t.trashed_at IS NULL ORDER BY t.effective_due_date IS NULL,t.effective_due_date,t.created_at LIMIT 201`,[p.orgId,projectId]),
 query<any>(db,`SELECT d.id,d.task_id,d.depends_on_task_id,CASE WHEN p.trashed_at IS NOT NULL THEN 'Removed prerequisite' ELSE p.title END AS predecessor_title,p.status AS predecessor_status,p.trashed_at AS predecessor_trashed,t.title AS task_title,t.trashed_at AS task_trashed FROM task_dependencies d JOIN tasks t ON t.id=d.task_id AND t.org_id=d.org_id JOIN tasks p ON p.id=d.depends_on_task_id AND p.org_id=d.org_id WHERE d.org_id=? AND d.project_id=? AND t.trashed_at IS NULL ORDER BY d.created_at LIMIT 200`,[p.orgId,projectId]),
 query(db,"SELECT id,name,status,stage_order,planned_completion_date,actual_completion_date,revision FROM project_stages WHERE project_id=? ORDER BY stage_order",[projectId])]);
 return {stages,currentStage:permission.stage,tasks:rows.slice(0,200).map(t=>({...t,description:t.description?.slice(0,360)||null})),dependencies,truncated:rows.length>200,canManage:!!permission.manager&&!permission.is_archived,archived:!!permission.is_archived};
}
export async function updateTaskPlanning(db:D1Database,p:UserPrincipal,projectId:string,input:any) {
 await access(db,p,projectId,true);
 if(!input||!['SET_STAGE','SET_PLAN','ADD_DEPENDENCY','REMOVE_DEPENDENCY'].includes(input.action)||typeof input.taskId!=='string'||!Number.isInteger(input.expectedRevision))throw new AuthorizationError("Choose a task and refresh its planning before saving.","INVALID_INPUT");
 const task=await queryFirst<any>(db,"SELECT * FROM tasks WHERE id=? AND org_id=? AND project_id=? AND trashed_at IS NULL",[input.taskId,p.orgId,projectId]);
 if(!task)throw new AuthorizationError("Task not found.","NOT_FOUND");
 if(task.revision!==input.expectedRevision)throw new AuthorizationError("Task changed. Refresh before saving planning.","CONCURRENCY_CONFLICT");
 if(['COMPLETED','CANCELLED'].includes(task.status))throw new AuthorizationError("Completed or cancelled work is read-only in planning.","INVALID_STATE");
 const guard=crypto.randomUUID(),now=Date.now(),plan:D1PreparedStatement[]=[];
 plan.push(db.prepare(`INSERT INTO command_assertions(id,ok) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM tasks t JOIN projects pr ON pr.id=t.project_id AND pr.org_id=t.org_id JOIN organization_memberships om ON om.org_id=t.org_id AND om.user_id=? AND om.is_active=1 JOIN users u ON u.id=om.user_id AND u.status='ACTIVE' JOIN project_memberships pm ON pm.org_id=t.org_id AND pm.project_id=t.project_id AND pm.user_id=om.user_id AND pm.is_active=1 AND pm.project_role='MANAGER' WHERE t.id=? AND t.org_id=? AND t.project_id=? AND t.revision=? AND t.trashed_at IS NULL AND pr.is_archived=0 AND t.status NOT IN('COMPLETED','CANCELLED')) THEN 1 ELSE 0 END`).bind(guard,p.id,task.id,p.orgId,projectId,task.revision));
 let detail:string;
 if(input.action==='SET_STAGE') {
   if(input.stageId !== null) {
     const open = "SELECT 1 FROM project_stages WHERE id=? AND project_id=? AND status!='COMPLETED'";
     if(typeof input.stageId !== "string" || !await queryFirst(db,open,[input.stageId,projectId]))
       throw new AuthorizationError("Choose an open stage in this project.","INVALID_INPUT");
     plan.push(db.prepare(`INSERT INTO command_assertions(id,ok) VALUES(?,EXISTS(${open}))`).bind(crypto.randomUUID(),input.stageId,projectId));
   }
   if(task.stage_id === input.stageId) return {taskId:task.id,revision:task.revision,unchanged:true};
   plan.push(db.prepare("UPDATE tasks SET stage_id=?,revision=revision+1 WHERE id=? AND org_id=? AND project_id=?").bind(input.stageId,task.id,p.orgId,projectId));
   detail=JSON.stringify({previousStageId:task.stage_id,stageId:input.stageId});
 } else if(input.action==='SET_PLAN') {
  if(typeof input.isMilestone!=='boolean'||(input.startDate!==null&&input.startDate!==''&&!isBusinessDate(input.startDate)))throw new AuthorizationError("Choose a valid planned start date and milestone setting.","INVALID_INPUT");
  const start=input.startDate||null;
  if(start&&task.effective_due_date&&start>task.effective_due_date)throw new AuthorizationError("Planned start must be on or before the confirmed deadline.","INVALID_INPUT");
  if(input.isMilestone&&!task.effective_due_date)throw new AuthorizationError("Confirm an official deadline before marking this task as a milestone.","INVALID_INPUT");
  plan.push(db.prepare("UPDATE tasks SET planned_start_date=?,is_milestone=?,revision=revision+1 WHERE id=? AND org_id=? AND project_id=?").bind(input.isMilestone?null:start,input.isMilestone?1:0,task.id,p.orgId,projectId));
  detail=JSON.stringify({plannedStart:start,milestone:input.isMilestone});
 } else {
  if(typeof input.predecessorId!=='string'||input.predecessorId===task.id)throw new AuthorizationError("Choose another task from this project.","INVALID_INPUT");
  const predecessor=await queryFirst<any>(db,"SELECT id FROM tasks WHERE id=? AND org_id=? AND project_id=?",[input.predecessorId,p.orgId,projectId]);
  if(!predecessor)throw new AuthorizationError("The prerequisite must belong to this project.","INVALID_INPUT");
  if(input.action==='ADD_DEPENDENCY') {
   const existing=await queryFirst(db,"SELECT id FROM task_dependencies WHERE task_id=? AND depends_on_task_id=? AND org_id=? AND project_id=?",[task.id,input.predecessorId,p.orgId,projectId]);
   if(existing)return {taskId:task.id,revision:task.revision,unchanged:true};
   plan.push(db.prepare("INSERT INTO task_dependencies(id,org_id,project_id,task_id,depends_on_task_id,created_by_user_id,created_at) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),p.orgId,projectId,task.id,input.predecessorId,p.id,now));
  } else plan.push(db.prepare("DELETE FROM task_dependencies WHERE org_id=? AND project_id=? AND task_id=? AND depends_on_task_id=?").bind(p.orgId,projectId,task.id,input.predecessorId));
  plan.push(db.prepare("UPDATE tasks SET revision=revision+1 WHERE id=? AND org_id=? AND project_id=?").bind(task.id,p.orgId,projectId));
  detail=JSON.stringify({predecessorId:input.predecessorId});
 }
 plan.push(db.prepare("INSERT INTO task_events(id,task_id,actor_id,event_type,new_state,reason,created_at) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),task.id,p.id,input.action==='SET_STAGE'?'TASK_STAGE_CHANGED':input.action==='SET_PLAN'?'TASK_PLAN_UPDATED':input.action==='ADD_DEPENDENCY'?'TASK_DEPENDENCY_ADDED':'TASK_DEPENDENCY_REMOVED',detail,'Manager updated project planning',now));
 plan.push(db.prepare("DELETE FROM command_assertions WHERE id=?").bind(guard));
 try {await db.batch(plan);}catch(e:any){if(/cycle/i.test(e.message))throw new AuthorizationError("That link would create a dependency cycle.","DEPENDENCY_CYCLE");if(/Parent and child/.test(e.message))throw new AuthorizationError("Parent and child tasks already have a completion order. Link independent tasks instead.","INVALID_INPUT");if(/limit reached/.test(e.message))throw new AuthorizationError("Use at most 10 prerequisites per task and 200 links per project.","LIMIT_REACHED");throw e;}
 return {taskId:task.id,revision:task.revision+1};
}
