import { describe, it, expect } from "vitest";
import { weekPlan, compareDate, compareWeek } from "@/shared/week-planner";
import { buildWorkInsights, type InsightTask } from "@/shared/work-insights";
const today = "2026-12-29";
const item = (id: string, overrides: Partial<InsightTask> = {}): InsightTask => ({
  id,
  scope: "PROJECT",
  title: id,
  status: "TODO",
  projectId: "home",
  projectName: "Residence",
  assigneeId: "architect",
  assigneeName: "Asha",
  dueDate: today,
  ...overrides,
});
const request = item("proposal", {
  status: "PENDING_ASSIGNMENT",
  assigneeId: null,
  proposedAssigneeId: "architect",
  proposedAssigneeName: "Asha",
  proposedDueDate: today,
});
const personal = item("survey", { scope: "PERSONAL", assigneeId: undefined, projectId: null });
describe("Week planner", () => {
  it("counts a task on its confirmed deadline only and keeps pending, closed and undated work off the grid", () => {
    const last = item("schedule", { plannedStartDate: today, dueDate: "2027-01-04" });
    const undated = item("feedback", { dueDate: null });
    const late = item("signoff", { dueDate: "2026-12-17" });
    const open = buildWorkInsights(
      [
        request,
        undated,
        late,
        last,
        item("next", { dueDate: "2027-01-05" }),
        item("later", { dueDate: "2027-01-11" }),
        item("closed", { status: "CANCELLED" }),
        item("done", { status: "COMPLETED" }),
      ],
      today,
    ).open;
    const model = weekPlan(open, today, today, "person", "viewer");
    expect(model.queues).toEqual({
      week: [last],
      overdue: [late],
      undated: [undated],
      requests: [request],
      overlaps: [],
    });
    expect(model.groups[0].cells).toEqual([[], [], [], [], [], [], [last]]);
    expect(model.next).toBe("2027-01-05");
    expect(model.previous).toBe("2026-12-17");
  });
  it("uses identity for collisions, combines your own private and shared deadlines by person, and keeps private work in its own group by project", () => {
    const sameName = item("other", { assigneeId: "someoneElse" });
    const actual = item("survey");
    const tasks = [actual, sameName, personal];
    const byOwner = weekPlan(tasks, today, today, "person", "architect");
    expect(byOwner.groups.map((g) => g.name)).toEqual(["You", "Asha"]);
    expect(byOwner.queues.overlaps).toEqual([actual, personal]);
    const byProject = weekPlan(tasks, today, today, "project", "architect");
    expect(byProject.groups.map((g) => g.name)).toEqual(["Residence", "Private tasks"]);
    expect(byProject.queues.overlaps).toEqual([actual, sameName]);
  });
  it("compares a proposed date against other confirmed tasks without counting the task itself or writing a new date", () => {
    const actual = item("survey");
    const other = item("other", { projectId: "tower" });
    const open = [request, personal, actual, other];
    expect(compareDate(open, request, today, "viewer")).toEqual({
      person: "Asha",
      samePerson: [actual, other],
      sameProject: [actual],
      other: [personal, actual, other],
    });
    expect(compareDate(open, actual, today, "viewer").other).toEqual([personal, other]);
    expect(compareDate(open, request, "2027-03-10", "viewer").other).toEqual([]);
    expect(request.proposedDueDate).toBe(today);
  });
  it("prioritizes fewer overlaps for the proposed person before total deadlines and falls back to project for unowned requests", () => {
    const dates = [today, "2026-12-30", "2026-12-31"];
    const tasks = [
      item("survey", { projectId: "office" }),
      item("planning", { assigneeId: "designer", dueDate: dates[1] }),
      item("presentation", { assigneeId: "designer", dueDate: dates[1] }),
      item("sign-off", { assigneeId: "designer", dueDate: dates[2] }),
    ];
    expect(compareWeek(tasks, request, dates, "viewer").lightest.date).toBe(dates[2]);
    expect(
      compareWeek(tasks, { ...request, proposedAssigneeId: null }, dates, "viewer").lightest.date,
    ).toBe(today);
  });
});
