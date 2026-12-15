import { describe, expect, it } from "vitest";
import {
  schedule,
  timeScale,
  type Edge,
  type PlanTask,
} from "@/components/workspace/task-planning.model";
import {
  buildWorkInsights,
  decisionGroups,
  taskInsight,
  type InsightTask,
} from "@/shared/work-insights";

const today = "2026-12-15";
function task(id: string, patch: Partial<PlanTask> = {}): PlanTask {
  return {
    id,
    title: id,
    status: "TODO",
    is_milestone: 0,
    planned_start_date: null,
    effective_due_date: null,
    proposed_due_date: null,
    assignee_name: null,
    proposed_assignee_name: null,
    revision: 1,
    waiting_count: 0,
    unblocks_count: 0,
    ...patch,
  };
}
function edge(from: string, to: string, patch: Partial<Edge> = {}): Edge {
  return {
    id: from + "-" + to,
    depends_on_task_id: from,
    task_id: to,
    predecessor_title: from,
    task_title: to,
    predecessor_status: "TODO",
    task_trashed: null,
    predecessor_trashed: null,
    ...patch,
  };
}
const graph = (tasks: PlanTask[], dependencies: Edge[]) =>
  schedule({ tasks, dependencies, truncated: false, archived: false, canManage: false });

describe("Timeline decisions", () => {
  it("ignores unconfirmed dates and avoids empty tracks", () => {
    const request = task("request", {
      status: "PENDING_ASSIGNMENT",
      proposed_due_date: "2026-11-01",
      proposed_assignee_name: "Fictional architect",
    });
    expect(timeScale([request, task("no date")], today)).toBeNull();
    expect(timeScale([request, task("deadline", { effective_due_date: today })], today)).toMatchObject({
      first: today,
      last: today,
      today: 50,
      ticks: [],
    });
  });
  it("marks confirmed dates from the start of the project and clips today outside the range", () => {
    const dated = task("measure", { planned_start_date: "2026-12-01", effective_due_date: today });
    expect(timeScale([dated], "2027-01-01")).toMatchObject({
      today: null,
      ticks: ["2026-12-08", today],
    });
  });
  it("finds transitive prerequisites in order and flags only real date clashes", () => {
    const tasks = [
      task("a", { effective_due_date: today }),
      task("b", { planned_start_date: "2026-12-14", effective_due_date: "2026-12-16" }),
      task("c", { is_milestone: 1, effective_due_date: "2026-12-16" }),
    ];
    const model = graph(tasks, [edge("a", "b"), edge("b", "c")]);
    expect(model.chain("c").map((e) => e.id)).toEqual(["a-b", "b-c"]);
    expect([...model.conflicts]).toEqual(["a-b"]);
    expect(model.after.get("a")?.map((e) => e.task_id)).toEqual(["b"]);
  });
  it("preserves both paths through a shared prerequisite without repeating its dependencies", () => {
    const tasks = ["z", "a", "b", "c", "d"].map((id) => task(id));
    const model = graph(tasks, [
      edge("z", "a"),
      edge("a", "b"),
      edge("a", "c"),
      edge("b", "d"),
      edge("c", "d"),
    ]);
    expect(model.chain("d").map((e) => e.id)).toEqual(["z-a", "a-b", "b-d", "a-c", "c-d"]);
  });
  it("keeps cancelled and removed links for review without false date conflicts or closed downstream work", () => {
    const tasks = [
      task("a", { status: "CANCELLED", effective_due_date: today }),
      task("b", { effective_due_date: "2026-12-14" }),
      task("c", { status: "COMPLETED" }),
    ];
    const model = graph(tasks, [
      edge("a", "b", { predecessor_status: "CANCELLED" }),
      edge("removed", "b", { predecessor_trashed: 1 }),
      edge("c", "b", { predecessor_status: "COMPLETED" }),
      edge("b", "c"),
    ]);
    expect(model.chain("b").map((e) => e.id)).toEqual(["a-b", "removed-b"]);
    expect(model.conflicts.size).toBe(0);
    expect(model.after.size).toBe(0);
  });
});

describe("Work insights decisions", () => {
  const request: InsightTask = {
    id: "request",
    title: "Confirm measured sections",
    scope: "PROJECT",
    projectId: "courtyard",
    managerName: "Mira",
    status: "PENDING_ASSIGNMENT",
  };
  it("summarizes pending requests once per project and separates manager actions", () => {
    const groups = decisionGroups(
      [
        request,
        { ...request, id: "2", proposedAssigneeName: "Nia" },
        { ...request, id: "3", allowedActions: { assign: true } },
        { ...request, id: "4", projectId: "library" },
      ],
      today,
    );
    expect(groups.map((g) => [g.title, g.tasks.length, g.needsOwner])).toEqual([
      ["Waiting for Mira", 2, 1],
      ["Confirm assignments", 1, 1],
      ["Waiting for Mira", 1, 1],
    ]);
    expect(taskInsight({ ...request, proposedAssigneeName: "Mira" }, today).reason).toBe(
      "Awaiting confirmation from Mira.",
    );
  });
  it("shows a single decision for a task with multiple risks and ignores converted private tasks", () => {
    const model = buildWorkInsights(
      [
        { ...request, status: "BLOCKED", waitingDependencies: 1, dueDate: "2026-12-01" },
        { ...request, id: "2", scope: "PERSONAL", status: "PROMOTED" },
      ],
      today,
    );
    expect(decisionGroups(model.open, today).map((g) => g.title)).toEqual(["Overdue"]);
  });
});
