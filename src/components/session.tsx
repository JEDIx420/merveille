"use client";
import { createContext, useContext, useEffect, useState, useRef, useCallback } from "react";
import type { UserPrincipal } from "@/server/auth/principal";
import { createWorkspaceReader, readWorkspaceJSON } from "./workspace-read";
const Context = createContext<{
  principal: UserPrincipal | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  readWorkspace: (url: string, signal?: AbortSignal) => Promise<any>;
}>({ principal: null, loading: true, error: "", refresh: async () => {}, readWorkspace: (url, signal) => readWorkspaceJSON(url, signal) });
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [principal, setPrincipal] = useState<UserPrincipal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reader] = useState(() => createWorkspaceReader());
  const current = useRef<AbortController | null>(null);
  const readWorkspace = useCallback((url: string, signal?: AbortSignal) => {
    if (!principal) return Promise.reject(new Error("Sign in to load your workspace."));
    return reader.read(`${principal.orgId}:${principal.id}`, url, signal);
  }, [reader, principal?.orgId, principal?.id]);
  const refresh = useCallback(async () => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    reader.clear();
    try {
      const d = await readWorkspaceJSON("/api/session", controller.signal);
      if (controller.signal.aborted) return;
      setPrincipal(d.principal);
      setError("");
    } catch (e: any) {
      if (controller.signal.aborted) return;
      setPrincipal(null);
      setError(e.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [reader]);
  useEffect(() => {
    void refresh();
    const changed = () => reader.clear();
    window.addEventListener("workspace:changed", changed, true);
    return () => {
      current.current?.abort();
      reader.clear();
      window.removeEventListener("workspace:changed", changed, true);
    };
  }, [refresh, reader]);
  return (
    <Context.Provider value={{ principal, loading, error, refresh, readWorkspace }}>
      {children}
    </Context.Provider>
  );
}
export const useSession = () => useContext(Context);
