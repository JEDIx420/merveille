import { readResponse } from "./ui";

const slowMessage = "Loading took longer than expected. Check your connection and try again.";

/** A bounded read, including response-body parsing, with a useful retry error. */
export async function readWorkspaceJSON(url: string, signal?: AbortSignal, timeoutMs = 15000, fetcher: typeof fetch = fetch): Promise<any> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  let abort: () => void = () => {};
  const stopped = new Promise<never>((_, reject) => {
    abort = () => {
      controller.abort();
      reject(new DOMException("Read cancelled", "AbortError"));
    };
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(slowMessage));
    }, timeoutMs);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
  });
  try {
    return await Promise.race([
      fetcher(url, { cache: "no-store", signal: controller.signal }).then(readResponse),
      stopped,
    ]);
  } finally {
    clearTimeout(timer!);
    signal?.removeEventListener("abort", abort);
  }
}

// Only start reads the destination will immediately need. The project library
// differs by role, so only overlap the portfolio request for internal navigation.
function initialReads(path: string, internal: boolean): string[] {
  if (path === "/notifications") return ["/api/notifications?view=inbox", "/api/announcements"];
  if (!internal) return [];
  switch (path) {
    case "/waiting": return ["/api/my-tasks?scope=MY_WORK", "/api/workspace", "/api/studio?scope=personal"];
    case "/overview": return ["/api/projects", "/api/dashboard/waiting", "/api/my-tasks?scope=MY_WORK"];
    case "/projects": return ["/api/projects?includeArchived=false&handoff=true", "/api/workspace"];
    default: return [];
  }
}

/** Share live GETs only within one mounted session. */
export function createWorkspaceReader(fetcher: typeof fetch = fetch, timeoutMs = 15000) {
  const pending = new Map<string, Promise<any>>();
  // A fast API can finish before the route chunk mounts. Allow just the
  // destination's first read to claim that result, then discard it.
  const arrivals = new Map<string, Promise<any>>();
  let destination = "";
  let expiry: ReturnType<typeof setTimeout> | undefined;
  function cancelNavigation() {
    clearTimeout(expiry);
    arrivals.clear();
    destination = "";
  }
  function requestFor(key: string, url: string) {
    const running = pending.get(key);
    if (running) return running;
    const request = readWorkspaceJSON(url, undefined, timeoutMs, fetcher).finally(() => {
      if (pending.get(key) === request) pending.delete(key);
    });
    pending.set(key, request);
    return request;
  }
  return {
    clear() {
      cancelNavigation();
      pending.clear();
    },
    cancelNavigation,
    navigate(identity: string, path: string, internal: boolean) {
      cancelNavigation();
      destination = path;
      for (const url of initialReads(path, internal)) {
        const key = `${identity}:${url}`;
        const request = requestFor(key, url);
        arrivals.set(key, request);
        request.catch(() => {
          if (arrivals.get(key) === request) arrivals.delete(key);
        });
      }
      if (arrivals.size) expiry = setTimeout(cancelNavigation, 2500);
    },
    read(identity: string, url: string, signal?: AbortSignal, path?: string): Promise<any> {
      if (signal?.aborted) return Promise.reject(new DOMException("Read cancelled", "AbortError"));
      const key = `${identity}:${url}`;
      const arrival = path === destination && arrivals.get(key);
      if (arrival) arrivals.delete(key);
      const request = arrival || requestFor(key, url);
      if (!signal) return request;
      // One consumer leaving must not cancel another consumer's shared read.
      return new Promise((resolve, reject) => {
        const abort = () => reject(new DOMException("Read cancelled", "AbortError"));
        if (signal.aborted) { abort(); return; }
        signal.addEventListener("abort", abort, { once: true });
        request.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
      });
    },
  };
}
