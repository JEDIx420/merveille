import { it, expect } from "vitest";
import { taskPresentation } from "@/shared/task-presentation";
it("shows the requested person and date without calling them official", () => {
  expect(
    taskPresentation({
      status: "PENDING_ASSIGNMENT",
      assigneeName: "Unassigned",
      proposedAssigneeName: "Fictional designer",
      proposedAssigneeId: "staff",
      proposedDueDate: "2026-12-08",
    }),
  ).toEqual({
    requested: true,
    person: "Fictional designer",
    date: "2026-12-08",
    dateRequested: true,
    status: "Awaiting confirmation",
  });
});
it("reserves the no-person state for a request with no selected recipient", () => {
  expect(
    taskPresentation({
      status: "PENDING_ASSIGNMENT",
      assigneeName: "Unassigned",
    }),
  ).toMatchObject({
    person: "No person selected",
    status: "Needs a person",
    dateRequested: false,
  });
});
it("official data takes precedence and stale proposals never show on active tasks", () => {
  expect(
    taskPresentation({
      status: "TODO",
      assigneeName: "Official person",
      dueDate: "2026-12-09",
      proposedAssigneeName: "Old person",
      proposedDueDate: "2026-12-08",
    }),
  ).toMatchObject({
    person: "Official person",
    date: "2026-12-09",
    requested: false,
    dateRequested: false,
    status: "To do",
  });
});
