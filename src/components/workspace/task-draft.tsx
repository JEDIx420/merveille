"use client";
import { createContext, useContext, useEffect, useState } from "react";

export type TaskDraft = {
  title: string;
  project: string;
  priority: string;
  assignee: string;
  personChanged: boolean;
  due: string;
  description: string;
  checklist: string;
  template: string;
  selectedLabels: string[];
  // Preserve the idempotency key while retrying an interrupted save.
  submission: { key: string; fingerprint: string };
};

const DraftContext = createContext<Map<string, TaskDraft> | null>(null);

// Mounted only in the signed-in layout and keyed by organisation and user.
// Never serialise private drafts into the URL or persistent browser storage.
export function TaskDraftProvider({ children }: { children: React.ReactNode }) {
  const [drafts] = useState(() => new Map<string, TaskDraft>());
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!drafts.size) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drafts]);
  return (
    <DraftContext.Provider value={drafts}>{children}</DraftContext.Provider>
  );
}

export function useTaskDrafts() {
  return useContext(DraftContext);
}
