import { expect, it } from "vitest";
import {
  findWork,
  narrowWork,
  type WorkResult,
} from "../src/components/workspace/search-model";

const projects = Array.from({ length: 16 }, (_, i) => ({
  id: String(i),
  name: "Courtyard extension " + i,
  detail: "A-" + i,
  url: "/projects/" + i,
}));
const task: WorkResult = {
  id: "0",
  name: "Courtyard",
  detail: "Design",
  task: { id: "0", scope: "PROJECT" },
};
it("keeps a later exact task ahead of partial project matches", () => {
  const match = findWork([...projects, task], " courtyard ");
  expect(match.count).toBe(17);
  expect(match.rows).toHaveLength(12);
  expect(match.rows[0]).toEqual(task);
});
it("makes both task and project results reachable and ranks exact codes first", () => {
  expect(findWork([...projects, task], "").rows).toContain(task);
  expect(findWork(projects, "A-1").rows[0]).toEqual(projects[1]);
  expect(findWork(projects, "unmatched").count).toBe(0);
});

it("limits phone shortcuts to confirmed dates and owners in the current result set", () => {
  const today = "2026-12-16";
  const assigned = { ...task, status: "TODO", assigneeId: "one", dueDate: today };
  const late = { ...assigned, assigneeId: "two", dueDate: "2026-12-15" };
  const pending = { ...assigned, status: "PENDING_ASSIGNMENT" };
  const complete = { ...late, status: "COMPLETED" };
  const cancelled = { ...assigned, status: "CANCELLED" };
  const results = [...projects, assigned, late, pending, complete, cancelled];
  expect(narrowWork(results, "Projects", "one", today)).toEqual(projects);
  expect(narrowWork(results, "Tasks", "one", today)).toHaveLength(5);
  expect(narrowWork(results, "Assigned to me", "one", today)).toEqual([assigned]);
  expect(narrowWork(results, "Due today", "one", today)).toEqual([assigned]);
  expect(narrowWork(results, "Overdue", "one", today)).toEqual([late]);
  expect(narrowWork(results, "Completed", "one", today)).toEqual([complete]);
  expect(findWork(results, "", 24).rows).toHaveLength(results.length);
});
