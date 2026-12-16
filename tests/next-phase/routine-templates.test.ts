import { describe, expect, it } from "vitest";
import {
  dueLabel,
  manualEligible,
  privateStarters,
  privateTemplates,
  projectTemplates,
  studioExamples,
} from "../../src/components/workspace/routine-templates";
import { validateRule } from "../../src/shared/studio/definitions";

describe("Reusable routine templates", () => {
  it("keeps each starter editable using the canonical rule schema", () => {
    for (const group of [privateTemplates, projectTemplates]) {
      expect(new Set(group.map((t) => t.id)).size).toBe(group.length);
      for (const t of group)
        expect(validateRule(t.definition)).toEqual(t.definition);
    }
    expect(
      privateTemplates.some((t) => t.definition.trigger === "DRAWING_RELEASED"),
    ).toBe(false);
  });

  it("previews only private task sets as runnable and excludes events or another person", () => {
    for (const t of [...privateStarters, ...studioExamples]) {
      expect(manualEligible(t.definition)).toBe(true);
      expect(t.definition.actions.every((a) => !a.assigneeId)).toBe(true);
    }
    for (const t of privateTemplates.filter(
      (t) => t.definition.trigger !== "WEEKLY",
    )) {
      expect(manualEligible(t.definition)).toBe(false);
    }
    const revised = structuredClone(studioExamples[0].definition);
    revised.actions[0].assigneeId = "someone-else";
    expect(manualEligible(revised, "me")).toBe(false);
    delete revised.actions[0].assigneeId;
    revised.actions[1].type = "REMIND";
    expect(manualEligible(revised, "me")).toBe(false);
  });

  it("shows exactly the practice day and due offset at the IST year boundary", () => {
    const now = new Date("2026-12-31T18:35:00Z");
    expect(dueLabel(0, now)).toBe("Due 1 Jan 2027");
    expect(dueLabel(2, now)).toBe("Due 3 Jan 2027");
    for (const days of [Number.NaN, -1, 0.5, 91])
      expect(dueLabel(days, now)).toMatch(/Choose/);
  });
});
