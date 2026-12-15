import { expect, it } from "vitest";
import {
  findWork,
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
