import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("keeps previews independent and resumes the next artwork across a reload", async () => {
  const state = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => state.get(key) ?? null,
    setItem: (key: string, value: string) => state.set(key, value),
  });
  const initial = await import("@/components/experience/fold-sequence");
  expect(initial.nextCreation()).toBe("plane");
  expect(initial.nextPreview()).toBe("jade");
  expect(initial.nextCompletion()).toBe("jade");
  vi.resetModules();
  const resumed = await import("@/components/experience/fold-sequence");
  expect(resumed.nextCreation()).toBe("dart");
  expect(Array.from({ length: 4 }, () => resumed.nextCompletion())).toEqual([
    "saffron",
    "butterfly",
    "sail",
    "jade",
  ]);
  expect([...state.values()].every((v) => /^[0-3]$/.test(v))).toBe(true);
});

it("rotates locally if storage is full", async () => {
  vi.stubGlobal("sessionStorage", {
    getItem: () => null,
    setItem: () => {
      throw new Error("storage unavailable");
    },
  });
  const { nextCreation } = await import(
    "@/components/experience/fold-sequence"
  );
  expect([nextCreation(), nextCreation(), nextCreation()]).toEqual([
    "plane",
    "dart",
    "plane",
  ]);
});
