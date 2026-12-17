export const PROJECT_STAGES = [
  "Schematic Design",
  "Design Development",
  "Statutory & Permit Drawings",
  "Tender Documentation & GFC",
  "Site Execution & Supervision",
  "Handover & Project Closeout",
] as const;

export const MAX_PROJECT_STAGES = 40;
export const stageKey = (name: string) =>
  name
    .trim()
    .replace(/[_\s]+/g, " ")
    .trim()
    .toLowerCase();
export function stageNamesError(names: readonly string[]) {
  if (names.length > MAX_PROJECT_STAGES)
    return `Choose up to ${MAX_PROJECT_STAGES} project stages.`;
  if (
    names.some(
      (name) =>
        typeof name !== "string" ||
        !stageKey(name) ||
        name.trim().length > 80 ||
        /[\u0000-\u001f\u007f]/.test(name),
    )
  )
    return "Give every stage a name of up to 80 characters.";
  if (new Set(names.map(stageKey)).size !== names.length) return "Use a different name for each stage.";
  return "";
}

export interface ProjectStage {
  id: string;
  stage_order: number;
  name: string;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED";
  revision: number;
  planned_start_date?: string | null;
  planned_completion_date: string | null;
  actual_completion_date: string | null;
}

export function currentStage(stages: ProjectStage[], reported: string) {
  const selected = stages.find((stage) => stageKey(stage.name) === stageKey(reported || ""));
  if (selected) return selected.status === "COMPLETED" ? undefined : selected;
  return (
    stages.find((stage) => stage.status === "IN_PROGRESS") ??
    stages.find((stage) => stage.status !== "COMPLETED")
  );
}
