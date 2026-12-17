import { businessDateISO } from "@/shared/config";
import type { InboxContext } from "@/shared/inbox";
import { queryFirst } from "@/server/db";

const line = (value: unknown, fallback: string) =>
  typeof value === "string" && value.trim()
    ? value.replace(/\s+/g, " ").trim().slice(0, 220)
    : fallback;
const urgency = (date?: string | null): InboxContext["urgency"] =>
  date && date < businessDateISO()
    ? "OVERDUE"
    : date === businessDateISO()
      ? "TODAY"
      : "INFO";

function taskNextStep(task: any): string {
  const followUp = task.assignee_name
    ? `Check progress with ${task.assignee_name}.`
    : "Ask the project manager to confirm who can take the next step.";
  if (task.status === "BLOCKED") return `This task is blocked. ${followUp}`;
  const today = businessDateISO();
  const days = task.effective_due_date
    ? Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${task.effective_due_date}T00:00:00Z`)) / 86400000)
    : NaN;
  if (days > 0) return `${days} ${days === 1 ? "day" : "days"} overdue. ${followUp}`;
  if (task.effective_due_date === today) return `Due today. ${followUp}`;
  return followUp;
}

/** Called only after current recipient, membership and source-state eligibility. */
export async function currentInboxContext(db: D1Database, n: any): Promise<InboxContext | null> {
  const base = {
    kind: n.source_entity_type,
    title: n.title,
    summary: line(n.body_text, "Open this item to review its current details."),
    actionLabel: "Open item",
    targetUrl: n.target_url,
    urgency: "INFO" as InboxContext["urgency"],
  };
  if (n.source_entity_type === "ASSIGNMENT_REQUEST") {
    const t = await queryFirst<any>(db,
      `SELECT t.title,p.name AS project_name,p.code AS project_code,u.display_name AS creator_name
       FROM tasks t JOIN projects p ON p.id=t.project_id AND p.org_id=t.org_id
       JOIN users u ON u.id=t.creator_user_id
       WHERE t.id=? AND t.org_id=? AND t.project_id=? AND p.manager_user_id=? AND p.is_archived=0
         AND t.status='PENDING_ASSIGNMENT' AND t.trashed_at IS NULL AND t.assignee_user_id IS NULL`,
      [n.source_entity_id,n.org_id,n.project_id,n.user_id]);
    if (!t) return null;
    return { ...base, title:t.title, projectName:t.project_name,projectCode:t.project_code,
      summary:`${t.creator_name} asked you to confirm the owner and deadline.`,
      actionLabel:"Review assignment", urgency:"REVIEW",
      targetUrl:`/projects/${encodeURIComponent(n.project_id)}/tasks?taskId=${encodeURIComponent(n.source_entity_id)}&action=assign` };
  }
  if (n.source_entity_type === "TASK") {
    const t = await queryFirst<any>(db,
      `SELECT t.title,t.description,t.blocker_reason,t.status,t.effective_due_date,u.display_name AS assignee_name,p.name AS project_name,p.code AS project_code
       FROM tasks t JOIN projects p ON p.id=t.project_id AND p.org_id=t.org_id
       LEFT JOIN users u ON u.id=t.assignee_user_id
       WHERE t.id=? AND t.org_id=? AND t.project_id=? AND t.trashed_at IS NULL`,
      [n.source_entity_id,n.org_id,n.project_id]);
    if (!t) return null;
    return { ...base, title:t.title,
      summary:line(t.status === "BLOCKED" ? t.blocker_reason || t.description : t.description, taskNextStep(t)),
      projectName:t.project_name,projectCode:t.project_code,assigneeName:t.assignee_name || "No person assigned",
      dueDate:t.effective_due_date || undefined,status:t.status,
      actionLabel:"Open task",targetUrl:`/projects/${encodeURIComponent(n.project_id)}/tasks?taskId=${encodeURIComponent(n.source_entity_id)}`,
      urgency:urgency(t.effective_due_date) };
  }
  if (["DRAWING","DRAWING_RELEASE"].includes(n.source_entity_type)) {
    const v = await queryFirst<any>(db,
      `SELECT d.title,d.drawing_number,v.version_label,v.status,v.submission_note,p.name AS project_name,p.code AS project_code
       FROM drawing_versions v JOIN drawings d ON d.id=v.drawing_id JOIN projects p ON p.id=d.project_id
       WHERE v.id=? AND d.org_id=? AND d.project_id=? AND d.is_withdrawn=0`,
      [n.source_entity_id,n.org_id,n.project_id]);
    if (!v) return null;
    return { ...base,title:`${v.title} · ${v.version_label}`,summary: n.source_entity_type === "DRAWING_RELEASE"
      ? `Consultant approvals are complete for ${v.drawing_number}. The assigned manager can review this exact version for release.`
      : line(v.submission_note,`Review ${v.drawing_number}, version ${v.version_label}, and record your decision on this exact version.`),
      projectName:v.project_name,projectCode:v.project_code,status:v.status,actionLabel:n.source_entity_type === "DRAWING_RELEASE"?"Review for release":"Review drawing",
      targetUrl:`/projects/${encodeURIComponent(n.project_id)}/drawings?versionId=${encodeURIComponent(n.source_entity_id)}`,urgency:"REVIEW" };
  }
  if (n.source_entity_type === "INVOICE") {
    const i = await queryFirst<any>(db,
      `SELECT i.invoice_number,i.due_date,i.status,p.name AS project_name,p.code AS project_code FROM invoices i JOIN projects p ON p.id=i.project_id WHERE i.id=? AND i.org_id=? AND i.project_id=?`,
      [n.source_entity_id,n.org_id,n.project_id]);
    if (!i) return null;
    return {...base,title:i.invoice_number || "Issued invoice",summary:"Review the outstanding payment in your authorized project commercial history.",projectName:i.project_name,projectCode:i.project_code,dueDate:i.due_date || undefined,status:i.status,actionLabel:"View commercial history",targetUrl:`/projects/${encodeURIComponent(n.project_id)}/finance`,urgency:urgency(i.due_date)};
  }
  if (["LEAD_FOLLOWUP","LEAD_NEEDS_ATTENTION"].includes(n.source_entity_type)) {
    const followup = n.source_entity_type === "LEAD_FOLLOWUP";
    const e = await queryFirst<any>(db,followup
      ? `SELECT e.id,e.contact_name,e.requirements_text,e.lead_stage,f.action_text,f.due_date,u.display_name AS owner_name FROM lead_followups f JOIN enquiries e ON e.id=f.enquiry_id AND e.status<>'TRASHED' LEFT JOIN users u ON u.id=f.owner_user_id WHERE f.id=? AND f.org_id=?`
      : `SELECT e.id,e.contact_name,e.requirements_text,e.lead_stage,u.display_name AS owner_name FROM enquiries e LEFT JOIN users u ON u.id=e.lead_manager_id WHERE e.status<>'TRASHED' AND e.id=? AND e.org_id=?`,
      [n.source_entity_id,n.org_id]);
    if (!e) return null;
    return {...base,title:followup?`${e.contact_name} · Follow-up`:e.contact_name,summary:line(e.action_text || e.requirements_text,"Choose a next action and follow-up date for this lead."),assigneeName:e.owner_name || undefined,dueDate:e.due_date || undefined,status:e.lead_stage,actionLabel:"Open lead",targetUrl:`/enquiries/${encodeURIComponent(e.id)}`,urgency:followup?urgency(e.due_date):"REVIEW"};
  }
  if (n.source_entity_type === "AUTOMATION") {
    const s = await queryFirst<any>(db,"SELECT task_id,drawing_version_id FROM automation_notification_sources WHERE notification_id=?",[n.id]);
    if (s?.task_id) {
      const t = await queryFirst<any>(db,n.project_id
        ? `SELECT t.title,t.description,t.status,t.effective_due_date AS due_date,u.display_name AS owner_name,
                  t.proposed_due_date,suggested.display_name AS proposed_owner,p.name AS project_name,p.code AS project_code
           FROM tasks t JOIN projects p ON p.id=t.project_id AND p.org_id=t.org_id
           LEFT JOIN users u ON u.id=t.assignee_user_id
           LEFT JOIN users suggested ON suggested.id=t.proposed_assignee_user_id
           WHERE t.id=? AND t.org_id=? AND t.project_id=? AND t.trashed_at IS NULL`
        : `SELECT t.title,t.description,t.status,t.due_date,u.display_name AS owner_name FROM personal_tasks t JOIN users u ON u.id=t.owner_user_id WHERE t.id=? AND t.org_id=? AND t.owner_user_id=? AND t.trashed_at IS NULL`,
        [s.task_id,n.org_id,n.project_id || n.user_id]);
      if (!t) return null;
      const pending = t.status === "PENDING_ASSIGNMENT";
      return {
        ...base, title:t.title, summary:line(t.description,n.body_text), status:t.status,
        projectName:t.project_name, projectCode:t.project_code,
        assigneeName:pending ? undefined : t.owner_name || undefined,
        dueDate:pending ? undefined : t.due_date || undefined,
        proposedAssigneeName:pending ? t.proposed_owner || undefined : undefined,
        proposedDueDate:pending ? t.proposed_due_date || undefined : undefined,
        actionLabel:"Open task",
        targetUrl:n.project_id ? `/projects/${encodeURIComponent(n.project_id)}/tasks?taskId=${encodeURIComponent(s.task_id)}` : `/waiting?personalTaskId=${encodeURIComponent(s.task_id)}`,
        urgency:pending ? "REVIEW" : t.status === "COMPLETED" ? "INFO" : urgency(t.due_date),
      };
    }
    if (s?.drawing_version_id)
      return currentInboxContext(db,{...n,source_entity_type:"DRAWING",source_entity_id:s.drawing_version_id}).then(c=>c?{...c,kind:"AUTOMATION",summary:"Open the released drawing version to view the current published information.",actionLabel:"View released drawing",urgency:"INFO"}:null);
    // Rules without a linked work source retain their bounded, authored message.
    return { ...base,targetUrl:n.project_id?`/projects/${encodeURIComponent(n.project_id)}/automations`:"/automations" };
  }
  return null;
}
