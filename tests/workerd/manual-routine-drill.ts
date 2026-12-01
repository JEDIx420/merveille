import type { UserPrincipal } from "../../src/server/auth/principal";
import { saveRule, listRules } from "../../src/server/automations/service";
import { runPersonalRoutineNow } from "../../src/server/automations/manual";
import { ruleTemplates } from "../../src/shared/studio/definitions";

export async function manualRoutineDrill(db:D1Database, owner:UserPrincipal, other:UserPrincipal, passed:string[]) {
 const check=(yes:unknown,message:string)=>{if(!yes)throw new Error(message);};
 const saved=await saveRule(db,owner,{operation:"save",name:"Fictional manual prep",definition:structuredClone(ruleTemplates[0].definition)},false) as {id:string;revision:number};
 const b={id:saved.id,expectedRevision:saved.revision,requestKey:"workerd_manual_routine_0001"};
 const [first,retry]=await Promise.all([runPersonalRoutineNow(db,owner,b),runPersonalRoutineNow(db,owner,b)]);
 check(first.runId===retry.runId,"Concurrent manual request duplicated its run");
 const effects=await db.prepare("SELECT entity_id FROM automation_effects WHERE run_id=?").bind(first.runId).all();check(effects.results.length===1,"Manual routine produced duplicate effects");
 const task=await db.prepare("SELECT owner_user_id,title,status FROM personal_tasks WHERE id=?").bind(first.tasks[0].id).first<any>();check(task?.owner_user_id===owner.id&&task.status==="TODO","Manual run did not create canonical private work");
 const state=await db.prepare("SELECT state,published_revision,next_run_at FROM automation_rules WHERE id=?").bind(saved.id).first<any>();check(state.state==="DRAFT"&&state.published_revision===null&&state.next_run_at===null,"Manual command activated background scheduling");
 let denied=false;try{await runPersonalRoutineNow(db,other,b);}catch{denied=true;}check(denied,"Other identity ran a private routine");
 check((await listRules(db,owner,null)).runs.some((r:any)=>r.id===first.runId&&r.detail.includes("No schedule")),"Manual history receipt missing");
 await saveRule(db,owner,{operation:"pause",id:saved.id,expectedRevision:1},false);
 let paused=false;try{await runPersonalRoutineNow(db,owner,{...b,expectedRevision:2,requestKey:"workerd_manual_routine_0002"});}catch{paused=true;}check(paused,"Paused manual routine accepted another run");
 passed.push("Manual routines: no-AI save/reload, concurrent idempotent private task effects/history, foreign-owner refusal, no scheduled activation and pause in real D1");
}
