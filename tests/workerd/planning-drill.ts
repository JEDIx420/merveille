import type { UserPrincipal } from '../../src/server/auth/principal';
import { getProjectPlanning, updateTaskPlanning } from '../../src/server/domain/tasks/planning';
import { completeTask, getTask, startTask } from '../../src/server/domain/tasks/service';
/** Real workerd/D1 transactions, isolated fictional records, never deployed. */
export async function planningDrill(db:D1Database, manager:UserPrincipal, staff:UserPrincipal, projectId:string, passed:string[]) {
 const check=(v:unknown,m:string)=>{if(!v)throw new Error(m);};
 const reject=async(fn:()=>Promise<unknown>,m:string)=>{let denied=false;try{await fn();}catch{denied=true;}check(denied,m);};
 const ids=['plan_a','plan_b','plan_c','plan_x','plan_y'];
 for(const id of ids)await db.prepare("INSERT INTO tasks(id,org_id,project_id,title,status,creator_user_id,assignee_user_id,effective_due_date,created_at) VALUES(?,?,?,?,'TODO',?,?,'2026-12-10',1)").bind(id,manager.orgId,projectId,'Fictional dependency '+id,manager.id,staff.id).run();
 const command=async(taskId:string,action:string,extra:any={})=>{const t=await db.prepare('SELECT revision FROM tasks WHERE id=? AND org_id=?').bind(taskId,manager.orgId).first<any>();return updateTaskPlanning(db,manager,projectId,{taskId,expectedRevision:t.revision,action,...extra});};
 await command('plan_b','ADD_DEPENDENCY',{predecessorId:'plan_a'});
 await command('plan_c','ADD_DEPENDENCY',{predecessorId:'plan_b'});
 await reject(()=>command('plan_a','ADD_DEPENDENCY',{predecessorId:'plan_c'}),'D1 accepted cyclic dependencies');
 check((await getProjectPlanning(db,staff,projectId)).tasks.find(t=>t.id==='plan_a')?.unblocks_count===1,'D1 planning missed concrete bottleneck');
 await reject(()=>startTask(staff,'plan_b',db),'D1 started work with unfinished prerequisite');
 await reject(()=>completeTask(staff,'plan_b',{},db),'D1 completed work with unfinished prerequisite');
 await reject(()=>db.prepare("UPDATE tasks SET status='COMPLETED' WHERE id='plan_b' AND org_id=?").bind(manager.orgId).run(),'Database did not protect older build task completion');
 check((await getTask(staff,'plan_b',db)).task.status==='TODO','Failed prerequisite command partially changed status');
 await completeTask(staff,'plan_a',{},db);await startTask(staff,'plan_b',db);await completeTask(staff,'plan_b',{},db);
 await command('plan_c','SET_PLAN',{startDate:null,isMilestone:true});
 check((await getTask(manager,'plan_c',db)).task.effective_due_date==='2026-12-10','Milestone silently rewrote official deadline');
 const concurrent=await Promise.allSettled([
  command('plan_x','ADD_DEPENDENCY',{predecessorId:'plan_y'}),
  command('plan_y','ADD_DEPENDENCY',{predecessorId:'plan_x'})
 ]);
 check(concurrent.filter(r=>r.status==='fulfilled').length===1,'Opposite concurrent D1 links did not admit exactly one command');
 const count=await db.prepare("SELECT COUNT(*) n FROM task_dependencies WHERE org_id=? AND project_id=? AND task_id IN('plan_x','plan_y')").bind(manager.orgId,projectId).first<any>();
 check(count.n===1,'D1 committed a cycle across concurrent planning transactions');
 await reject(()=>updateTaskPlanning(db,staff,projectId,{taskId:'plan_x',action:'SET_PLAN',expectedRevision:1,startDate:null,isMilestone:true}),'Staff gained manager planning authority');
 passed.push('Manager task planning in actual D1: persistent prerequisites, finish-to-start database guard, milestone deadline preservation and atomic concurrent cycle prevention');
}
