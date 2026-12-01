"use client";
import { createContext, useContext, useEffect, useState } from "react";
import type { UserPrincipal } from "@/server/auth/principal";
import { readResponse } from "./ui";
const Context = createContext<{
  principal: UserPrincipal | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
}>({ principal: null, loading: true, error: "", refresh: async () => {} });
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [principal, setPrincipal] = useState<UserPrincipal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function refresh() {
    try {
      const d = await readResponse(
        await fetch("/api/session", { cache: "no-store" }),
      );
      setPrincipal(d.principal);
      setError("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <Context.Provider value={{ principal, loading, error, refresh }}>
      {children}
    </Context.Provider>
  );
}
export const useSession = () => useContext(Context);
