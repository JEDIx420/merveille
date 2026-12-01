"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { Dialog, LoadingState } from "@/components/ui";
import { useSession } from "@/components/session";
import { canReadInternalNotes } from "@/server/auth/policy";
import { useTaskPanel } from "./task-panel";
import { Avatar } from "./studio-controls";
import styles from "./workspace.module.css";
export function QuickNavigation() {
  const [open, setOpen] = useState(false),
    [search, setSearch] = useState(""),
    [items, setItems] = useState<any[]>([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const { principal, readWorkspace } = useSession();
  const router = useRouter(),
    path = usePathname(),
    panel = useTaskPanel();
  const project = path.match(/^\/projects\/([^/]+)/)?.[1];
  const includeTasks = !project || canReadInternalNotes(principal, project);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const show = () => { setOpen(true); setSearch(""); };
    window.addEventListener("keydown", key);
    window.addEventListener("workspace:search", show);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("workspace:search", show);
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    let current = true;
    const controller = new AbortController();
    setLoading(true);
    setItems([]);
    setError("");
    Promise.allSettled([
      readWorkspace("/api/projects", controller.signal),
      includeTasks ? readWorkspace(project ? `/api/projects/${project}/tasks` : "/api/my-tasks?scope=MY_WORK", controller.signal) : Promise.resolve({ items: [] }),
    ])
      .then(([projectRead, taskRead]) => {
        if (current) {
          const p = projectRead.status === "fulfilled" ? projectRead.value : {};
          const t = taskRead.status === "fulfilled" ? taskRead.value : {};
          if (projectRead.status === "rejected" || taskRead.status === "rejected")
            setError(`${projectRead.status === "rejected" ? "Project" : "Task"} results could not load. Reopen search to try again; any available results are shown below.`);
          setItems([
            ...(p.projects || []).map((v: any) => ({
              id: v.id,
              name: v.name,
              detail: v.code,
              url: `/projects/${v.id}/overview`,
            })),
            ...(t.items || t.tasks || []).map((v: any) => ({
              id: v.id,
              name: v.title,
              detail: v.projectName || "Task",
              task: { id: v.id, scope: v.scope || "PROJECT" },
            })),
          ]);
        }
      })
      .catch((e: Error) => {
        if (current) setError(e.message);
      }).finally(() => { if (current) setLoading(false); });
    return () => {
      current = false;
      controller.abort();
    };
  }, [open, project, includeTasks, readWorkspace]);
  return (
    <>
      <button
        className={styles.chip}
        onClick={() => {
          setOpen(true);
          setSearch("");
          setError("");
        }}
      >
        <Search size={16} />
        <span>Find anything</span>
        <kbd>⌘ K</kbd>
      </button>
      {open && createPortal(
        <Dialog title="Find your work" onClose={() => setOpen(false)}>
          <div className={styles.stack}>
            <input
              autoFocus
              type="search"
              aria-label="Find projects and tasks"
              placeholder="Search projects and tasks…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                }
              }}
            />
            <small className={styles.muted}>
              Your permitted projects{includeTasks && <> and{" "}{project
                ? "this project's tasks"
                : "your tasks"}</>}
              .
            </small>
            {loading && <LoadingState variant="list" label="Finding your work…" />}
            {!loading && items
              .filter((v) =>
                `${v.name} ${v.detail}`
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .slice(0, 12)
              .map((v) => (
                <button
                  key={(v.task ? "task" : "project") + v.id}
                  className={styles.searchResult}
                  onClick={() => {
                    setOpen(false);
                    if (v.task) setTimeout(() => panel.open(v.task), 0);
                    else router.push(v.url);
                  }}
                >
                  <Avatar name={v.name} />
                  <span>
                    {v.name}
                    <small>{v.detail}</small>
                  </span>
                </button>
              ))}
            {error && <p role="alert">{error}</p>}
          </div>
        </Dialog>, document.body
      )}
    </>
  );
}
