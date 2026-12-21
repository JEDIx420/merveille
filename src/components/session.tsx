"use client";
import { createContext, useContext, useEffect, useState, useRef, useCallback } from "react";
import type { UserPrincipal } from "@/server/auth/principal";
import { createWorkspaceReader, readWorkspaceJSON } from "./workspace-read";
import { readSession, type SessionIssue } from "./session-read";
import { useStudioUpdate } from "./studio-update";
import { STUDIO_BUILD } from "@/shared/studio-release";

const Context = createContext<{
  principal: UserPrincipal | null;
  loading: boolean;
  issue?: SessionIssue;
  updateAvailable: boolean;
  refresh: () => Promise<void>;
  startNavigation: (path: string, internal: boolean) => void;
  readWorkspace: (url: string, signal?: AbortSignal) => Promise<any>;
}>({ principal: null, loading: true, updateAvailable: false, startNavigation: () => {}, refresh: async () => {}, readWorkspace: (url, signal) => readWorkspaceJSON(url, signal) });
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [principal, setPrincipal] = useState<UserPrincipal | null>(null);
  const [loading, setLoading] = useState(true);
  const [issue, setIssue] = useState<SessionIssue>();
  const [nextBuild, setNextBuild] = useState<string>();
  useStudioUpdate(principal && !issue ? nextBuild : undefined);
  const [reader] = useState(() => createWorkspaceReader());
  const current = useRef<AbortController | null>(null);
  const readWorkspace = useCallback((url: string, signal?: AbortSignal) => {
    if (!principal) return Promise.reject(new Error("Sign in to load your workspace."));
    return reader.read(`${principal.orgId}:${principal.id}`, url, signal, location.pathname);
  }, [reader, principal?.orgId, principal?.id]);
  const startNavigation = useCallback((path: string, internal: boolean) => {
    if (principal && path !== location.pathname && !current.current) {
      reader.navigate(`${principal.orgId}:${principal.id}`, path, internal);
    } else reader.cancelNavigation();
  }, [reader, principal?.orgId, principal?.id]);
  const refresh = useCallback(async () => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    reader.clear();
    const result = await readSession(controller.signal);
    if (controller.signal.aborted) return;
    current.current = null;
    // A broken connection must not throw away a form in an open workspace.
    // A denied session must always remove the previous person's workspace.
    if (result.issue !== "connection") {
      setPrincipal(known =>
        JSON.stringify(known) === JSON.stringify(result.principal) ? known : result.principal
      );
      setNextBuild(result.release && result.release !== STUDIO_BUILD ? result.release : undefined);
    }
    setIssue(result.issue);
    setLoading(false);
  }, [reader]);
  useEffect(() => {
    void refresh();
    let hiddenAt = 0;
    const changed = () => reader.clear();
    const resume = () => {
      if (navigator.onLine && !current.current) void refresh();
    };
    const visible = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt) {
        resume();
        hiddenAt = 0;
      }
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) resume();
    };
    const timer = window.setInterval(() => {
      if (!document.hidden) resume();
    }, 5 * 60_000);
    window.addEventListener("workspace:changed", changed, true);
    window.addEventListener("online", resume);
    window.addEventListener("popstate", reader.cancelNavigation);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pageshow", restored);
    return () => {
      window.clearInterval(timer);
      current.current?.abort();
      reader.clear();
      window.removeEventListener("workspace:changed", changed, true);
      window.removeEventListener("online", resume);
      window.removeEventListener("popstate", reader.cancelNavigation);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pageshow", restored);
    };
  }, [refresh, reader]);
  return (
    <Context.Provider value={{ principal, loading, issue, updateAvailable: !!nextBuild, refresh, readWorkspace, startNavigation }}>
      {children}
    </Context.Provider>
  );
}
export const useSession = () => useContext(Context);
