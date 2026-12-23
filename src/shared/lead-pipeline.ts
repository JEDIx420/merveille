import { hasCapability, type UserPrincipal } from "@/server/auth/principal";

// Intake is its own grant and does not require an existing project.
export function canViewLeadPipeline(user: UserPrincipal | null) {
  return hasCapability(user, "ADMIN") || hasCapability(user, "OWNER") || !!user?.intakeAccess;
}

export const DEAL_STAGES = ["DISCUSSION", "PROPOSAL", "WON"] as const;
export const LINKABLE_PROJECT_STATUSES = ["DRAFT", "ACTIVE", "PAUSED", "COMPLETED"];

// Legacy enquiry actions can close or convert work independently of lead_stage.
interface PipelineEntry {
  lead_stage: string | null;
  status: string;
  linked_project_id?: string | null;
  project_linked?: boolean;
}

export function hasLinkedProject(lead: PipelineEntry) {
  return !!lead.linked_project_id || !!lead.project_linked || lead.status === "CONVERTED";
}

export function pipelineStage(lead: PipelineEntry) {
  if (hasLinkedProject(lead)) return "WON";
  if (lead.status === "LOST" || lead.status === "DECLINED") return "LOST";
  if (lead.status === "ON_HOLD") return "ON_HOLD";
  return lead.lead_stage || "NEW";
}

export function isDeal(lead: PipelineEntry) {
  return lead.status !== "TRASHED" && DEAL_STAGES.some((stage) => stage === pipelineStage(lead));
}

export function isUnlinkedWonDeal(lead: PipelineEntry) {
  return !hasLinkedProject(lead) && lead.lead_stage === "WON" &&
    ["OPEN", "REQUIREMENTS_REVIEW", "FEASIBILITY_REVIEW", "QUOTE_PREPARATION"].includes(lead.status);
}
