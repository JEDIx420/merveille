"use client";
import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter, usePathname } from "next/navigation";
import { Search, Folder, CircleCheck, CornerDownLeft } from "lucide-react";
import { Dialog, LoadingState } from "@/components/ui";
import { useSession } from "@/components/session";
import { canReadInternalNotes, hasCapability } from "@/server/auth/policy";
import { useTaskPanel } from "./task-panel";
import { findWork, type WorkResult } from "./search-model";
import styles from "./search.module.css";
export function QuickNavigation() {
  const [open, setOpen] = useState(false),
    [search, setSearch] = useState(""),
    [items, setItems] = useState<WorkResult[]>([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const results = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const { rows, count } = findWork(items, search);
  const { principal, readWorkspace } = useSession();
  const router = useRouter(),
    path = usePathname(),
    panel = useTaskPanel();
  const project = path.match(/^\/projects\/([^/]+)/)?.[1];
  const includeTasks = project
    ? canReadInternalNotes(principal, project)
    : hasCapability(principal, "ADMIN") ||
      hasCapability(principal, "OWNER") ||
      principal?.projectMemberships.some((m) =>
        canReadInternalNotes(principal, m.projectId),
      );
  useEffect(() => {
    const show = () => {
      setOpen(true);
      setSearch("");
      setActive(0);
    };
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        if (open) setOpen(false);
        else if (!document.querySelector("dialog[open]")) show();
      }
    };

    window.addEventListener("keydown", key);
    window.addEventListener("workspace:search", show);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("workspace:search", show);
    };
  }, [open]);
  useEffect(() => {
    if (!open) {
      setItems([]);
      setLoading(true);
      setError("");
      return;
    }
    let current = true;
    const controller = new AbortController();
    setLoading(true);
    setItems([]);
    setError("");
    Promise.allSettled([
      readWorkspace("/api/projects", controller.signal),
      includeTasks
        ? readWorkspace(
            project
              ? `/api/projects/${project}/tasks`
              : "/api/my-tasks?scope=MY_WORK",
            controller.signal,
          )
        : Promise.resolve({ items: [] }),
    ])
      .then(([projectRead, taskRead]) => {
        if (current) {
          const p = projectRead.status === "fulfilled" ? projectRead.value : {};
          const t = taskRead.status === "fulfilled" ? taskRead.value : {};
          if (
            projectRead.status === "rejected" ||
            taskRead.status === "rejected"
          )
            setError(
              `${projectRead.status === "rejected" ? "Project" : "Task"} results could not load. Reopen search to try again.`,
            );
          setItems([
            ...(p.projects || []).map((v: any) => ({
              id: v.id,
              name: v.name,
              detail: v.code || "Project",
              url: `/projects/${v.id}/overview`,
            })),
            ...(t.items || t.tasks || []).map((v: any) => ({
              id: v.id,
              name: v.title,
              detail:
                v.projectName ||
                (v.scope === "PERSONAL" ? "Private task" : "Task"),
              task: { id: v.id, scope: v.scope || "PROJECT" },
            })),
          ]);
        }
      })
      .catch((e: Error) => {
        if (current) setError(e.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [open, project, includeTasks, readWorkspace]);
  function choose(item: WorkResult) {
    setOpen(false);
    if (item.task) {
      const task = item.task;
      requestAnimationFrame(() => panel.open(task));
    } else router.push(item.url);
  }
  function highlight(index: number) {
    setActive(index);
    results.current
      ?.querySelectorAll("button")
      [index]?.scrollIntoView({ block: "nearest" });
  }
  return (
    <>
      <button
        className={styles.launch}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => {
          setOpen(true);
          setSearch("");
          setActive(0);
        }}
      >
        <Search size={16} aria-hidden="true" />
        <span>Find anything</span>
        <kbd>⌘ K</kbd>
      </button>
      {open &&
        createPortal(
          <Dialog title="Find your work" onClose={() => setOpen(false)}>
            <div className={styles.panel}>
              <div className={styles.field}>
                <Search size={18} aria-hidden="true" />
                <input
                  autoFocus
                  type="search"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Find projects and tasks"
                  placeholder={
                    includeTasks
                      ? "Search projects and tasks…"
                      : "Search projects…"
                  }
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setActive(0);
                    if (results.current) results.current.scrollTop = 0;
                  }}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setOpen(false);
                    }
                    if (!rows.length || loading) return;
                    if (e.key === "Enter") {
                      e.preventDefault();
                      choose(rows[active] || rows[0]);
                    }
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                      e.preventDefault();
                      highlight(
                        (active +
                          (e.key === "ArrowDown" ? 1 : -1) +
                          rows.length) %
                          rows.length,
                      );
                    }
                  }}
                />
              </div>
              <div className={styles.summary}>
                <span>
                  Your projects
                  {includeTasks &&
                    (project ? " and this project's tasks" : " and your tasks")}
                </span>
                {!loading && !!count && (
                  <span role="status">
                    {count > 12 ? "12 of " : ""}
                    {count} {count === 1 ? "result" : "results"}
                  </span>
                )}
              </div>
              {error && <p role="alert">{error}</p>}
              {loading ? (
                <LoadingState variant="list" label="Finding your work…" />
              ) : !count ? (
                !error && (
                  <div className={styles.empty} role="status">
                    <h3>
                      {search.trim() ? "No matches" : "No work to search yet"}
                    </h3>
                    {search.trim() && (
                      <p>Try a shorter name or a project code.</p>
                    )}
                  </div>
                )
              ) : (
                <div className={styles.list} ref={results}>
                  <span className="sr-only" aria-live="polite">
                    {rows[active]?.name} {rows[active]?.detail}
                  </span>
                  {rows.map((item, index) => {
                    const Icon = item.task ? CircleCheck : Folder;
                    return (
                      <div key={(item.task ? "task" : "project") + item.id}>
                        {(!index || !!rows[index - 1].task !== !!item.task) && (
                          <h3>{item.task ? "Tasks" : "Projects"}</h3>
                        )}
                        <button
                          className={styles.result}
                          data-current={active === index}
                          onFocus={() => setActive(index)}
                          onClick={() => choose(item)}
                        >
                          <span>
                            <Icon size={17} aria-hidden="true" />
                          </span>
                          <span>
                            {item.name}
                            <small>{item.detail}</small>
                          </span>
                          <CornerDownLeft size={15} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  );
}
