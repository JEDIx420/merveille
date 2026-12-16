import { describe, expect, it } from "vitest";
import { portfolioOverview } from "@/shared/portfolio-overview";

const active = { status: "ACTIVE", task_count: 3, completed_count: 2 };
const today = "2026-12-29";

describe("Team portfolio", () => {
  it("uses the earliest confirmed deadline through the next seven business-calendar dates", () => {
    const rows = [
      { ...active, id: "late", next_deadline: "2026-12-28" },
      { ...active, id: "today", next_deadline: today },
      { ...active, id: "last", next_deadline: "2027-01-04" },
      { ...active, id: "later", next_deadline: "2027-01-05" },
      { ...active, id: "request", handoff_requested_date: "2026-12-27" },
    ];
    const { buckets, total, completed } = portfolioOverview(rows, () => true, today);
    expect(total).toBe(15);
    expect(completed).toBe(10);
    expect([...buckets.LATE]).toEqual(["late"]);
    expect([...buckets.WEEK]).toEqual(["today", "last"]);
    expect([...buckets.UNDATED]).toEqual(["request"]);
    expect(buckets.ALL.size).toBe(rows.length);
  });
  it("keeps shared and archived projects available without counting their operational data", () => {
    const rows = [
      { ...active, id: "guest", next_deadline: "2026-12-27" },
      { ...active, id: "archived", is_archived: 1, next_deadline: today },
      { ...active, id: "finished", completed_count: 3 },
      { id: "draft", status: "DRAFT", task_count: 0, completed_count: 0 },
      { id: "unknown", status: "ACTIVE" },
    ];
    const { buckets, total, completed } = portfolioOverview(rows, (p) => p.id !== "guest", today);
    expect(buckets.ALL.size).toBe(5);
    expect([...buckets.CLEAR]).toEqual(["finished", "draft"]);
    expect([...buckets.DRAFT]).toEqual(["draft"]);
    expect(buckets.LATE.size + buckets.WEEK.size + buckets.UNDATED.size).toBe(0);
    expect(total).toBe(3);
    expect(completed).toBe(3);
  });
});
