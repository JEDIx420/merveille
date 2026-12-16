import { describe, expect, it } from "vitest";
import { calendarDays, calendarError, calendarKey, dateOffset, monthOffset } from "../../src/shared/calendar";

describe("studio calendar keys", () => {
  it("accepts only real days and unambiguous local date, month and time values", () => {
    expect(calendarError("date", "")).toBe("");
    expect(calendarError("date", "2028-02-29")).toBe("");
    for (const day of ["2026-02-29", "2028-04-31", "2028-1-30", "0000-01-01"]) {
      expect(calendarError("date", day)).toContain("YYYY-MM-DD");
    }
    expect(calendarError("month", "2028-12")).toBe("");
    expect(calendarError("month", "2028-13")).toContain("YYYY-MM");
    for (const time of ["00:00", "23:59"]) expect(calendarError("time", time)).toBe("");
    for (const time of ["24:00", "12:60", "8:30"]) expect(calendarError("time", time)).toContain("HH:mm");
    expect(calendarError("datetime-local", "2028-02-29T23:59")).toBe("");
    for (const value of ["2028-02-29T23:59Z", "2026-02-29T12:00", "2028-02-29T24:00"]) {
      expect(calendarError("datetime-local", value)).toContain("YYYY-MM-DDTHH:mm");
    }
  });

  it("enforces inclusive limits across local calendar fields", () => {
    const bounds = ["2026-12-30", "2027-01-01"] as const;
    for (const day of bounds) expect(calendarError("date", day, ...bounds)).toBe("");
    expect(calendarError("date", "2026-12-29", ...bounds)).toContain("2026-12-30 or later");
    expect(calendarError("date", "2027-01-02", ...bounds)).toContain("2027-01-01 or earlier");
    expect(calendarError("time", "15:01", undefined, "15:00")).toContain("15:00 or earlier");
    expect(calendarError("month", "2026-12", "2027-01")).toContain("2027-01 or later");
  });

  it("fills six Monday-first rows including adjacent month days", () => {
    const grid = calendarDays("2026-03-14");
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe("2026-02-23");
    expect(grid[6]).toBe("2026-03-01");
    expect(grid[41]).toBe("2026-04-05");
    expect(calendarDays("2026-06-20")[0]).toBe("2026-06-01");
  });

  it("clamps month ends, preserves leap days and crosses year boundaries", () => {
    expect(dateOffset("2026-12-31", 1)).toBe("2027-01-01");
    expect(monthOffset("2028-01-31", 1)).toBe("2028-02-29");
    expect(monthOffset("2026-03-31", -1)).toBe("2026-02-28");
    expect(monthOffset("2028-02-29", 12)).toBe("2029-02-28");
    expect(monthOffset("2026-01-31", -1)).toBe("2025-12-31");
  });

  it("navigates days by week, month and year with the keyboard", () => {
    const move = (key: string, shift = false) => calendarKey("2028-02-29", key, shift, false);
    expect(move("Home")).toBe("2028-02-28");
    expect(move("End")).toBe("2028-03-05");
    expect(move("ArrowLeft")).toBe("2028-02-28");
    expect(move("ArrowRight")).toBe("2028-03-01");
    expect(move("ArrowUp")).toBe("2028-02-22");
    expect(move("ArrowDown")).toBe("2028-03-07");
    expect(move("PageUp")).toBe("2028-01-29");
    expect(move("PageDown", true)).toBe("2029-02-28");
    expect(move("Enter")).toBeNull();
  });

  it("navigates a three-column month grid one row or year at a time", () => {
    const move = (key: string) => calendarKey("2026-11-01", key, false, true);
    expect(move("Home")).toBe("2026-01-01");
    expect(move("End")).toBe("2026-12-01");
    expect(move("ArrowUp")).toBe("2026-08-01");
    expect(move("ArrowDown")).toBe("2027-02-01");
    expect(move("PageUp")).toBe("2025-11-01");
  });
});
