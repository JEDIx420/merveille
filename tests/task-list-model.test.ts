import { describe, expect, it } from "vitest";
import {
  taskComparator,
  taskGroup,
  assignmentLine,
  matchesTaskFilter,
  visibleGroupTasks,
} from "../src/components/workspace/task-list-model";

describe("Task list", () => {
  it("sorts natural titles, visible people and status in either direction, blanks last", () => {
    const tasks = [
      {
        title: "Sheet 10",
        status: "TODO",
        assigneeName: "Mia",
        dueDate: "2026-12-21",
        priority: "LOW",
      },
      {
        title: "Sheet 2",
        status: "PENDING_ASSIGNMENT",
        proposedAssigneeId: "a",
        proposedAssigneeName: "Arun",
        proposedDueDate: "2026-12-17",
        priority: "URGENT",
      },
      { title: "Sheet 3", status: "COMPLETED" },
    ];
    const ordered = (key: string, reverse = false) =>
      [...tasks].sort(taskComparator(key, reverse)).map((t) => t.title);
    expect(ordered("TITLE")).toEqual(["Sheet 2", "Sheet 3", "Sheet 10"]);
    expect(ordered("STATUS", true)).toEqual(["Sheet 10", "Sheet 3", "Sheet 2"]);
    expect(ordered("PRIORITY", true)).toEqual([
      "Sheet 10",
      "Sheet 3",
      "Sheet 2",
    ]);
    for (const key of ["ASSIGNEE", "DUE"]) {
      expect(ordered(key)).toEqual(["Sheet 2", "Sheet 10", "Sheet 3"]);
      expect(ordered(key, true)).toEqual(["Sheet 10", "Sheet 2", "Sheet 3"]);
    }
  });
  it("groups by project identity and keeps proposed dates out of overdue work", () => {
    const task = {
      status: "PENDING_ASSIGNMENT",
      proposedDueDate: "2026-12-10",
      projectName: "Studio",
    };
    const today = "2026-12-16";
    expect(taskGroup(task, "DUE", today)).toBe("Requested dates");
    expect(taskGroup({ ...task, dueDate: "2026-12-10" }, "DUE", today)).toBe(
      "Overdue",
    );
    const keys = [undefined, "private", "another"].map((projectId) =>
      taskGroup({ ...task, projectId }, "PROJECT", today),
    );
    expect(new Set(keys).size).toBe(3);
  });
  it("selects only expanded groups in rendered order before applying the 20 item cap", () => {
    const groups = new Map([
      ["High", [0, 1]],
      ["Medium", Array.from({ length: 25 }, (_, i) => i + 10)],
      ["Low", Array.from({ length: 25 }, (_, i) => i + 50)],
    ]);
    const first = visibleGroupTasks(groups, ["Medium"]).slice(0, 20);
    expect(first).toHaveLength(20);
    expect(first.slice(0, 3)).toEqual([0, 1, 50]);
    expect(first.at(-1)).toBe(67);
    expect(visibleGroupTasks(groups, [...groups.keys()])).toEqual([]);
  });
  it("separates undated, requested, today and future deadlines", () => {
    const today = "2026-12-15";
    const request = {
      status: "PENDING_ASSIGNMENT",
      proposedDueDate: "2026-12-16",
    };
    for (const filter of ["OVERDUE", "TODAY", "UPCOMING"]) {
      expect(matchesTaskFilter(request, filter, today)).toBe(false);
      expect(matchesTaskFilter({ status: "TODO" }, filter, today)).toBe(false);
    }
    expect(matchesTaskFilter(request, "REVIEW", today)).toBe(false);
    expect(
      matchesTaskFilter(
        { ...request, allowedActions: { assign: true } },
        "REVIEW",
        today,
      ),
    ).toBe(true);
    expect(
      matchesTaskFilter({ status: "TODO", dueDate: today }, "UPCOMING", today),
    ).toBe(false);
    expect(
      matchesTaskFilter({ status: "TODO", dueDate: today }, "TODAY", today),
    ).toBe(true);
    expect(
      matchesTaskFilter(
        { status: "TODO", dueDate: "2026-12-16" },
        "UPCOMING",
        today,
      ),
    ).toBe(true);
    expect(
      matchesTaskFilter(
        { status: "COMPLETED", dueDate: "2026-12-16" },
        "UPCOMING",
        today,
      ),
    ).toBe(false);
    expect(matchesTaskFilter({ status: "CANCELLED" }, "OPEN", today)).toBe(
      false,
    );
    expect(matchesTaskFilter(request, "OPEN", today)).toBe(true);
  });
  it("explains pending ownership once, without implying an official assignment", () => {
    const task = {
      status: "PENDING_ASSIGNMENT",
      managerName: "Mira",
      proposedDueDate: "2026-12-18",
    };
    expect(assignmentLine(task)).toBe(
      "Mira needs to choose an owner. Requested for 18 Dec 2026.",
    );
    expect(assignmentLine({ ...task, proposedAssigneeName: "Mira" })).toBe(
      "Awaiting Mira’s confirmation for 18 Dec 2026.",
    );
    expect(assignmentLine({ ...task, proposedAssigneeName: "Arun" })).toBe(
      "Arun requested for 18 Dec 2026. Mira to confirm.",
    );
    expect(assignmentLine({ ...task, status: "TODO" })).toBe("");
  });
});
