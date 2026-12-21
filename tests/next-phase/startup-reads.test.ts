import { afterEach, describe, expect, it, vi } from "vitest";
import { createWorkspaceReader, readWorkspaceJSON } from "@/components/workspace-read";

afterEach(() => vi.useRealTimers());

describe("bounded private workspace reads", () => {
  it("does not start an unobserved request for an already-cancelled consumer", async () => {
    const fetcher = vi.fn(async () => { throw new Error("Connection failed"); });
    const reader = createWorkspaceReader(fetcher as typeof fetch);
    const cancelled = new AbortController();
    cancelled.abort();
    await expect(reader.read("one", "/api/my-tasks", cancelled.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("shares simultaneous reads only, and isolates identities", async () => {
    let finish!: (r: Response) => void;
    const fetcher = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
    const reader = createWorkspaceReader(fetcher as typeof fetch);
    const first = reader.read("org:one", "/api/my-tasks?scope=MY_WORK");
    const second = reader.read("org:one", "/api/my-tasks?scope=MY_WORK");
    expect(fetcher).toHaveBeenCalledTimes(1);
    finish(Response.json({ items: [{ title: "Fictional private work" }] }));
    expect(await first).toEqual(await second);
    fetcher.mockImplementation(async () => Response.json({ items: [] }));
    await reader.read("org:one", "/api/my-tasks?scope=MY_WORK");
    await reader.read("org:two", "/api/my-tasks?scope=MY_WORK");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("one unmounted consumer does not cancel another consumer", async () => {
    let finish!: (r: Response) => void;
    const fetcher = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
    const reader = createWorkspaceReader(fetcher as typeof fetch);
    const cancelled = new AbortController();
    const first = reader.read("one", "/api/my-tasks", cancelled.signal);
    const other = reader.read("one", "/api/my-tasks");
    cancelled.abort();
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    finish(Response.json({ items: [] }));
    expect(await other).toEqual({ items: [] });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("a workspace mutation invalidates pending sharing without reusing stale results", async () => {
    const finishes: ((r: Response) => void)[] = [];
    const fetcher = vi.fn(() => new Promise<Response>(resolve => { finishes.push(resolve); }));
    const reader = createWorkspaceReader(fetcher as typeof fetch);
    const before = reader.read("one", "/api/my-tasks");
    reader.clear();
    const after = reader.read("one", "/api/my-tasks");
    finishes[0](Response.json({ revision: 1 }));
    await before;
    const parallel = reader.read("one", "/api/my-tasks");
    expect(fetcher).toHaveBeenCalledTimes(2);
    finishes[1](Response.json({ revision: 2 }));
    expect(await after).toEqual({ revision: 2 });
    expect(await parallel).toEqual({ revision: 2 });
  });
  it("times out even a stalled response body and allows a fresh retry", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => new Response(new ReadableStream({ start() {} }), { headers: { "Content-Type": "application/json" } }));
    const read = readWorkspaceJSON("/api/session", undefined, 15000, fetcher as typeof fetch);
    const rejected = expect(read).rejects.toThrow("Loading took longer than expected");
    await vi.advanceTimersByTimeAsync(15000);
    await rejected;
    expect(await readWorkspaceJSON("/api/session", undefined, 15000, (async () => Response.json({ principal: null })) as typeof fetch)).toEqual({ principal: null });
  });
});

describe("workspace navigation", () => {
  const url = "/api/notifications?view=inbox";
  it("starts both Inbox reads on navigation and hands a fast result to its destination once", async () => {
    vi.useFakeTimers();
    let revision = 0;
    const fetcher = vi.fn(async () => Response.json({ revision: ++revision }));
    const reader = createWorkspaceReader(fetcher as typeof fetch);
    reader.navigate("org:one", "/notifications", true);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(100);
    const read = (user: string, path: string) => reader.read(user, url, undefined, path);
    expect(await read("org:two", "/notifications")).toEqual({ revision: 3 });
    expect(await read("org:one", "/other")).toEqual({ revision: 4 });
    expect(await read("org:one", "/notifications")).toEqual({ revision: 1 });
    expect(await read("org:one", "/notifications")).toEqual({ revision: 5 });
    reader.clear();
  });
  it.each(["mutation", "back", "changed destination", "expired", "error"])("discards a completed navigation read after %s", async (reason) => {
    vi.useFakeTimers();
    let attempt = 0;
    const reader = createWorkspaceReader(async () => {
      if (++attempt === 1 && reason === "error") throw new Error("offline");
      return Response.json({ attempt });
    });
    reader.navigate("org:one", "/notifications", true);
    await vi.advanceTimersByTimeAsync(reason === "expired" ? 3000 : 50);
    if (reason === "mutation") reader.clear();
    if (reason === "back") reader.cancelNavigation();
    if (reason === "changed destination") reader.navigate("org:one", "/archive", false);
    expect(await reader.read("org:one", url, undefined, "/notifications")).toEqual({ attempt: 3 });
    reader.clear();
  });
});
