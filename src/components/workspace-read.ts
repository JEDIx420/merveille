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

/** Share only simultaneous GETs within one mounted session; retain no response cache. */
export function createWorkspaceReader(fetcher: typeof fetch = fetch, timeoutMs = 15000) {
  const pending = new Map<string, Promise<any>>();
  return {
    clear: () => pending.clear(),
    read(identity: string, url: string, signal?: AbortSignal): Promise<any> {
      if (signal?.aborted) return Promise.reject(new DOMException("Read cancelled", "AbortError"));
      const key = `${identity}:${url}`;
      let request = pending.get(key);
      if (!request) {
        request = readWorkspaceJSON(url, undefined, timeoutMs, fetcher).finally(() => {
          if (pending.get(key) === request) pending.delete(key);
        });
        pending.set(key, request);
      }
      if (!signal) return request;
      // One consumer leaving must not cancel another consumer's shared read.
      return new Promise((resolve, reject) => {
        const abort = () => reject(new DOMException("Read cancelled", "AbortError"));
        if (signal.aborted) { abort(); return; }
        signal.addEventListener("abort", abort, { once: true });
        request!.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
      });
    },
  };
}
