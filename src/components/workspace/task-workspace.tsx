"use client";
import { useState, useEffect, useRef } from "react";
import {
  Button,
  LoadingState,
  EmptyState,
  readResponse,
  useFeedback,
} from "@/components/ui";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import { useTaskPanel, TaskRef } from "./task-panel";
import { businessDateISO, formatBusinessDate } from "@/shared/config";
import styles from "./workspace.module.css";
import flow from "./task-flow.module.css";
import { taskPresentation, priorityOrder } from "@/shared/task-presentation";
import { motion, MotionConfig, useReducedMotion } from "motion/react";
import {
  List,
  Columns3,
  CalendarDays,
  SlidersHorizontal,
  ChevronDown,
} from "lucide-react";
import { StudioBoard } from "./studio-board";
import { StudioSelect, ToolPopover } from "./view-controls";
import { Avatar } from "./studio-controls";
import { TaskComposer } from "./task-composer";
import { InlineTask } from "./inline-task";
import { useAppearance } from "@/components/experience/provider";
import { taskTemplates, labels } from "@/shared/studio/definitions";
type Item = TaskRef & {
  title: string;
  parentTaskId?: string;
  parentTitle?: string;
  projectId?: string;
  projectName?: string;
  projectCode?: string;
  status: string;
  priority?: string;
  proposedAssigneeId?: string;
  proposedAssigneeName?: string;
  proposedDueDate?: string;
  managerName?: string;
  dueDate: string | null;
  assigneeName?: string;
  revision: number;
  assigneeId?: string;
  labels?: string[];
  allowedActions?: Record<string, boolean>;
};
const columns = [
  ["PENDING_ASSIGNMENT", "Pending assignment"],
  ["TODO", "To do"],
  ["IN_PROGRESS", "In progress"],
  ["BLOCKED", "Blocked"],
  ["COMPLETED", "Completed"],
];
export function TaskWorkspace({
  projectId,
  compact = false,
  readOnly = false,
}: {
  projectId?: string;
  compact?: boolean;
  readOnly?: boolean;
}) {
  const panel = useTaskPanel();
  const feedback = useFeedback();
  const [priorityFilter, setPriorityFilter] = useState("");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const { principal, readWorkspace } = useSession();
  const [items, setItems] = useState<Item[]>([]),
    [members, setMembers] = useState<any[]>([]),
    [participants, setParticipants] = useState<any[]>([]);
  const [team, setTeam] = useState(""),
    [view, setView] = useState("LIST"),
    [filter, setFilter] = useState(compact ? "UPCOMING" : "ALL"),
    [search, setSearch] = useState(""),
    [projectFilter, setProjectFilter] = useState("");
  const [workScope, setWorkScope] = useState("MY_WORK");
  const [participantLoading, setParticipantLoading] = useState(false),
    [participantError, setParticipantError] = useState("");
  const [created, setCreated] = useState<TaskRef | null>(null),
    [notice, setNotice] = useState("");
  const pendingRef = useRef(new Set<string>());
  const [pending, setPending] = useState<string[]>([]);
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [labelFilter, setLabelFilter] = useState("");
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState(
      () => businessDateISO().slice(0, 7) + "-01",
    ),
    [span, setSpan] = useState("MONTH");
  const requestSeq = useRef(0);
  const participantSeq = useRef(0);
  const osReduce = useReducedMotion();
  const { appearance } = useAppearance();
  const reduce = osReduce || appearance.celebrations !== "full";
  const [group, setGroup] = useState("NONE"),
    [density, setDensity] = useState("COMFORTABLE"),
    [sort, setSort] = useState("DUE"),
    [savedViews, setSavedViews] = useState<any[]>([]),
    [viewName, setViewName] = useState("");
  async function saveView() {
    try {
      const next = [
        ...savedViews.filter((v) => v.name !== viewName),
        {
          name: viewName,
          view,
          group,
          density,
          sort,
          search,
          filter,
          labelFilter,
          projectFilter,
          assigneeFilter,
          workScope,
          priorityFilter,
        },
      ];
      await readResponse(
        await fetch("/api/studio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scope: projectId || "personal",
            settings: { views: next },
          }),
        }),
      );
      setSavedViews(next);
      setViewName("");
    } catch (e: any) {
      setError(e.message);
    }
  }
  useEffect(() => {
    if (!compact)
      fetch(`/api/studio?scope=${encodeURIComponent(projectId || "personal")}`)
        .then(readResponse)
        .then((d) => setSavedViews(d.views || []))
        .catch(() => {});
  }, [projectId, compact]);
  async function load() {
    const seq = ++requestSeq.current;
    try {
      const d = await readWorkspace(
          projectId
            ? `/api/projects/${projectId}/tasks`
            : team
              ? `/api/my-tasks?teamUserId=${encodeURIComponent(team)}`
              : `/api/my-tasks?scope=${workScope}`,
      );
      if (seq !== requestSeq.current) return;
      setItems(
        projectId
          ? (d.tasks || []).map((t: any) => ({
              id: t.id,
              scope: "PROJECT",
              title: t.title,
              parentTaskId: t.parent_task_id,
              parentTitle: t.parent_title,
              projectId,
              status: t.status,
              priority: t.priority,
              proposedAssigneeId: t.proposed_assignee_user_id,
              proposedAssigneeName: t.proposed_assignee_name,
              proposedDueDate: t.proposed_due_date,
              managerName: t.manager_name,
              dueDate: t.effective_due_date,
              isOverdue: t.isOverdue,
              assigneeName: t.assignee_name || "Unassigned",
              assigneeId: t.assignee_user_id,
              labels: JSON.parse(t.studio_labels || "[]"),
              revision: t.revision,
              allowedActions: t.allowedActions,
            }))
          : d.items || [],
      );
      if (!team) setMembers(d.teamMembers || []);
      setError("");
    } catch (e: any) {
      if (seq === requestSeq.current) setError(e.message);
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }
  useEffect(() => {
    setLoading(true);
    load();
    const changed = () => load();
    window.addEventListener("workspace:changed", changed);
    return () => {
      requestSeq.current++;
      window.removeEventListener("workspace:changed", changed);
    };
  }, [projectId, team, workScope, readWorkspace]);
  useEffect(() => {
    if (!compact)
      fetch("/api/workspace")
        .then(readResponse)
        .then((p) => setView(p.view || "LIST"))
        .catch(() => {});
    setParticipants([]);
    if (projectId && !readOnly) loadParticipants();
    return () => {
      participantSeq.current++;
    };
  }, [projectId, readOnly]);
  async function loadParticipants() {
    const seq = ++participantSeq.current;
    setParticipantLoading(true);
    setParticipantError("");
    try {
      const d = await readResponse(
        await fetch(`/api/projects/${projectId}/participants`),
      );
      if (seq !== participantSeq.current) return;
      setParticipants(
        (d.participants || []).filter((p: any) =>
          p.roles?.some((r: string) =>
            ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r),
          ),
        ),
      );
    } catch (e: any) {
      if (seq !== participantSeq.current) return;
      setParticipants([]);
      setParticipantError(e.message);
    } finally {
      if (seq === participantSeq.current) setParticipantLoading(false);
    }
  }
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const id = p.get(projectId ? "taskId" : "personalTaskId");
    if (id) panel.open({ id, scope: projectId ? "PROJECT" : "PERSONAL" });
  }, [projectId]);
  const today = businessDateISO();
  const filtered = items.filter((t) => {
    if (
      filter === "REVIEW" &&
      (t.status !== "PENDING_ASSIGNMENT" || !t.allowedActions?.assign)
    )
      return false;
    if (
      filter === "TODAY" &&
      (t.dueDate !== today || ["COMPLETED", "CANCELLED"].includes(t.status))
    )
      return false;
    const complete = t.status === "COMPLETED",
      cancel = t.status === "CANCELLED";
    if (filter === "COMPLETED" && !complete) return false;
    if (filter === "CANCELLED" && !cancel) return false;
    if (filter !== "CANCELLED" && cancel) return false;
    if (filter === "OVERDUE" && (complete || !t.dueDate || t.dueDate >= today))
      return false;
    if (
      filter === "UPCOMING" &&
      (complete || (!!t.dueDate && t.dueDate < today))
    )
      return false;
    return (
      (!priorityFilter || t.priority === priorityFilter) &&
      (!labelFilter || t.labels?.includes(labelFilter)) &&
      (!projectFilter || t.projectId === projectFilter) &&
      (!assigneeFilter || taskPresentation(t).person === assigneeFilter) &&
      (!search ||
        `${t.title} ${t.projectName || ""} ${taskPresentation(t).person}`
          .toLowerCase()
          .includes(search.toLowerCase()))
    );
  });
  filtered.sort((a, b) =>
    sort === "PRIORITY"
      ? (priorityOrder[a.priority || "MEDIUM"] ?? priorityOrder.MEDIUM) -
        (priorityOrder[b.priority || "MEDIUM"] ?? priorityOrder.MEDIUM)
      : sort === "TITLE"
        ? a.title.localeCompare(b.title)
        : (taskPresentation(a).date || "9999").localeCompare(
            taskPresentation(b).date || "9999",
          ),
  );
  const visible = compact ? filtered.slice(0, 6) : filtered;
  const rootOrder = new Map(filtered.map((t, index) => [t.id, index]));
  if (projectId && view === "LIST")
    visible.sort((a, b) => {
      const root = (t: Item) => t.parentTaskId || t.id;
      const aIndex = rootOrder.get(root(a)) ?? rootOrder.get(a.id) ?? 0,
        bIndex = rootOrder.get(root(b)) ?? rootOrder.get(b.id) ?? 0;
      return (
        aIndex - bIndex || Number(!!a.parentTaskId) - Number(!!b.parentTaskId)
      );
    });
  const groups = new Map<string, Item[]>();
  for (const t of visible) {
    const key =
      group === "STATUS"
        ? t.status.replaceAll("_", " ").toLowerCase()
        : group === "PRIORITY"
          ? (t.priority || "MEDIUM").toLowerCase()
          : group === "ASSIGNEE"
            ? taskPresentation(t).person
            : group === "DUE"
              ? taskPresentation(t).dateRequested
                ? "Requested dates"
                : t.dueDate
                  ? t.dueDate < today
                    ? "Overdue"
                    : t.dueDate === today
                      ? "Today"
                      : "Upcoming"
                  : "No due date"
              : "";
    groups.set(key, [...(groups.get(key) || []), t]);
  }
  async function directMove(t: Item, target: string) {
    const key = t.scope + t.id;
    if (pendingRef.current.has(key)) return;
    pendingRef.current.add(key);
    setPending([...pendingRef.current]);
    setError("");
    setCreated(null);
    setItems((current) =>
      current.map((x) =>
        x.id === t.id && x.scope === t.scope ? { ...x, status: target } : x,
      ),
    );
    try {
      await readResponse(
        await fetch(
          t.scope === "PERSONAL" ? "/api/my-tasks" : `/api/tasks/${t.id}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              t.scope === "PERSONAL"
                ? {
                    action: "update",
                    personalTaskId: t.id,
                    patch: { status: target, expectedRevision: t.revision },
                  }
                : { action: "COMPLETE", expectedRevision: t.revision },
            ),
          },
        ),
      );
      setNotice(
        target === "COMPLETED"
          ? appearance.celebrations === "off"
            ? `Completed: ${t.title}`
            : ""
          : `Reopened: ${t.title}`,
      );
      await load();
      window.dispatchEvent(new Event("workspace:changed"));
    } catch (e: any) {
      setItems((current) =>
        current.map((x) => (x.id === t.id && x.scope === t.scope ? t : x)),
      );
      await load();
      setError(`${t.title}: ${e.message}`);
    } finally {
      pendingRef.current.delete(key);
      setPending([...pendingRef.current]);
    }
  }
  function move(t: Item, target: string) {
    if (target === t.status || pendingRef.current.has(t.scope + t.id)) return;
    if (
      (target === "COMPLETED" && canMove(t, target)) ||
      (t.scope === "PERSONAL" && target === "TODO" && t.status === "COMPLETED")
    ) {
      void directMove(t, target);
      return;
    }
    const a =
      target === "IN_PROGRESS"
        ? "START"
        : target === "COMPLETED"
          ? "COMPLETE"
          : target === "BLOCKED"
            ? "BLOCK"
            : target === "TODO"
              ? "REOPEN"
              : "";
    if (t.scope === "PERSONAL") {
      panel.open({ ...t, target });
      return;
    }
    if (a && t.allowedActions?.[a.toLowerCase()])
      panel.open({ ...t, target: a });
    else
      setError(
        "This move needs a different action or project manager. Open the task to see available actions.",
      );
  }
  function canMove(t: Item, target: string) {
    if (pending.includes(t.scope + t.id)) return false;
    if (t.scope === "PERSONAL") return t.status !== "CANCELLED";
    const k =
      target === "IN_PROGRESS"
        ? "start"
        : target === "COMPLETED"
          ? "complete"
          : target === "BLOCKED"
            ? "block"
            : target === "TODO"
              ? "reopen"
              : "";
    return !!t.allowedActions?.[k];
  }
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  const open = (t: Item) => panel.open(t);
  const dayCursor = new Date(cursor + "T00:00:00Z");
  const start = new Date(dayCursor);
  if (span === "MONTH") start.setUTCDate(1);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const days = Array.from({ length: span === "WEEK" ? 7 : 42 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
  function advance(n: number) {
    const d = new Date(cursor + "T00:00:00Z");
    if (span === "WEEK") d.setUTCDate(d.getUTCDate() + n * 7);
    else {
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + n);
    }
    setCursor(d.toISOString().slice(0, 10));
  }
  useEffect(() => {
    setSelected([]);
    setSelecting(false);
  }, [
    search,
    filter,
    priorityFilter,
    group,
    workScope,
    team,
    projectFilter,
    assigneeFilter,
    labelFilter,
  ]);
  const total = items.filter((t) => t.status !== "CANCELLED").length;
  const completed = items.filter((t) => t.status === "COMPLETED").length;
  const reviewCount = items.filter(
    (t) => t.status === "PENDING_ASSIGNMENT" && t.allowedActions?.assign,
  ).length;
  const canTrash = (t: Item) =>
    t.scope === "PERSONAL" || !!t.allowedActions?.trash;
  const selectedTasks = filtered.filter((t) =>
    selected.includes(t.scope + t.id),
  );
  async function bulk(action: "COMPLETE" | "TRASH") {
    if (bulkBusy || !selectedTasks.length || selectedTasks.length > 20) return;
    if (
      action === "TRASH" &&
      !(await feedback.confirm(
        `Move ${selectedTasks.length} selected tasks and their subtasks to Trash? You can restore them later.`,
      ))
    )
      return;
    setBulkBusy(true);
    setError("");
    const failures: string[] = [],
      succeeded: string[] = [];
    // Each independent guarded request keeps Free runtime bounded and reports partial failure honestly.
    const operations =
      action === "TRASH"
        ? selectedTasks.filter(
            (t) =>
              !t.parentTaskId ||
              !selectedTasks.some(
                (p) => p.id === t.parentTaskId && p.scope === t.scope,
              ),
          )
        : [...selectedTasks].sort(
            (a, b) => Number(!!b.parentTaskId) - Number(!!a.parentTaskId),
          );
    for (const t of operations) {
      try {
        const url =
          action === "TRASH"
            ? "/api/tasks/trash"
            : t.scope === "PERSONAL"
              ? "/api/my-tasks"
              : `/api/tasks/${t.id}`;
        const body =
          action === "TRASH"
            ? { id: t.id, scope: t.scope, expectedRevision: t.revision }
            : t.scope === "PERSONAL"
              ? {
                  action: "update",
                  personalTaskId: t.id,
                  patch: { status: "COMPLETED", expectedRevision: t.revision },
                }
              : { action: "COMPLETE", expectedRevision: t.revision };
        await readResponse(
          await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
        );
        succeeded.push(t.scope + t.id);
        if (action === "TRASH")
          succeeded.push(
            ...selectedTasks
              .filter((c) => c.parentTaskId === t.id && c.scope === t.scope)
              .map((c) => c.scope + c.id),
          );
      } catch (e: any) {
        failures.push(`${t.title}: ${e.message}`);
      }
    }
    setSelected((current) => current.filter((id) => !succeeded.includes(id)));
    await load();
    window.dispatchEvent(new Event("workspace:changed"));
    if (failures.length)
      setError(`${succeeded.length} updated. ${failures.join("; ")}`);
    else if (action === "TRASH" || appearance.celebrations === "off")
      setNotice(
        `${succeeded.length} tasks ${action === "TRASH" ? "moved to Trash" : "completed"}.`,
      );
    setBulkBusy(false);
  }
  useEffect(() => {
    if (compact || readOnly) return;
    const key = (e: KeyboardEvent) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        document.querySelector("dialog[open]") ||
        (e.target as HTMLElement)?.closest(
          "input,textarea,select,[contenteditable=true]",
        )
      )
        return;
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        document
          .querySelector<HTMLInputElement>('input[aria-label="Task name"]')
          ?.focus();
      }
      if (e.key === "/") {
        e.preventDefault();
        document
          .querySelector<HTMLInputElement>('input[aria-label="Search tasks"]')
          ?.focus();
      }
      if (e.key === "Escape") {
        setSelected([]);
        setSelecting(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [compact, readOnly]);
  return (
    <MotionConfig reducedMotion={reduce ? "always" : "user"}>
      <section
        className={[
          styles.workspace,
          density === "COMPACT" ? styles.compact : "",
        ].join(" ")}
        aria-label={projectId ? "Project tasks" : "My tasks"}
      >
        <div className={styles.toolbar}>
          {compact ? (
            <h2>My tasks</h2>
          ) : (
            <div className={flow.heading}>
              <h1>{projectId ? "Tasks" : "My Tasks"}</h1>
              <div className={flow.summary}>
                <progress
                  aria-label="Task completion progress"
                  value={completed}
                  max={total || 1}
                />
                <span>
                  {completed} of {total} complete
                </span>
                <span className={flow.shortcuts}>N new task · / search</span>
              </div>
            </div>
          )}
          {!compact && (
            <div className={styles.tabs} role="tablist" aria-label="Task view">
              {["LIST", "BOARD", "CALENDAR"].map((v) => (
                <button
                  type="button"
                  role="tab"
                  tabIndex={view === v ? 0 : -1}
                  onKeyDown={(e) => {
                    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
                      e.preventDefault();
                      const tabs = Array.from(
                        e.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>(
                          "button",
                        ),
                      );
                      const index = tabs.indexOf(e.currentTarget);
                      const next =
                        tabs[
                          (index +
                            (e.key === "ArrowRight" ? 1 : tabs.length - 1)) %
                            tabs.length
                        ];
                      next.focus();
                      next.click();
                    }
                  }}
                  key={v}
                  aria-selected={view === v}
                  onClick={() => {
                    setView(v);
                    setSelected([]);
                    setSelecting(false);
                    fetch("/api/workspace", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ view: v }),
                    }).catch(() => {});
                  }}
                >
                  {v === "LIST" ? (
                    <List size={15} />
                  ) : v === "BOARD" ? (
                    <Columns3 size={15} />
                  ) : (
                    <CalendarDays size={15} />
                  )}{" "}
                  {v[0] + v.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          )}
        </div>
        {!projectId && !compact && (
          <label className={styles.workScope}>
            Show{" "}
            <StudioSelect
              aria-label="My work scope"
              value={workScope}
              onChange={(e) => {
                setWorkScope(e.target.value);
                setTeam("");
                setProjectFilter("");
                setAssigneeFilter("");
                setLabelFilter("");
                setPriorityFilter("");
              }}
            >
              <option value="MY_WORK">My work</option>
              <option value="ASSIGNED">Assigned to me</option>
              <option value="CREATED">Created by me</option>
              <option value="FOLLOWING">Following</option>
            </StudioSelect>
            <span>
              {workScope === "MY_WORK"
                ? "Private tasks and project work you create, follow or own."
                : workScope === "CREATED"
                  ? "Tasks you created, including those awaiting assignment."
                  : workScope === "ASSIGNED"
                    ? "Tasks assigned to you and your private tasks."
                    : "Project tasks you explicitly follow."}
            </span>
          </label>
        )}
        <div className={styles.toolbar}>
          <div className={styles.tabs} aria-label="Task filters">
            {(compact
              ? ["UPCOMING", "OVERDUE", "COMPLETED"]
              : [
                  "ALL",
                  "TODAY",
                  "UPCOMING",
                  "OVERDUE",
                  ...(reviewCount ? ["REVIEW"] : []),
                  "COMPLETED",
                  "CANCELLED",
                ]
            ).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={f === filter}
                onClick={() => setFilter(f)}
              >
                {f === "REVIEW"
                  ? `Needs review (${reviewCount})`
                  : f[0] + f.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
          {!compact && (
            <div className={styles.inline}>
              <input
                type="search"
                aria-label="Search tasks"
                placeholder="Find a task…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <ToolPopover
                label={`Filters${[team, projectFilter, assigneeFilter, labelFilter, priorityFilter].filter(Boolean).length ? ` (${[team, projectFilter, assigneeFilter, labelFilter, priorityFilter].filter(Boolean).length})` : ""}`}
              >
                {members.length > 0 && !projectId && (
                  <StudioSelect
                    aria-label="Tasks for"
                    value={team}
                    onChange={(e) => setTeam(e.target.value)}
                  >
                    <option value="">My tasks</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </StudioSelect>
                )}
                {projectId && (
                  <StudioSelect
                    aria-label="Filter by assignee"
                    value={assigneeFilter}
                    onChange={(e) => setAssigneeFilter(e.target.value)}
                  >
                    <option value="">Everyone</option>
                    {Array.from(
                      new Set(items.map((t) => taskPresentation(t).person)),
                    ).map((name) => (
                      <option value={name} key={name}>
                        {name}
                      </option>
                    ))}
                  </StudioSelect>
                )}
                {!projectId && (
                  <StudioSelect
                    aria-label="Filter by project"
                    value={projectFilter}
                    onChange={(e) => setProjectFilter(e.target.value)}
                  >
                    <option value="">All projects</option>
                    {Array.from(
                      new Map(
                        items
                          .filter((t) => t.projectId)
                          .map((t) => [t.projectId, t]),
                      ).values(),
                    ).map((t) => (
                      <option key={t.projectId} value={t.projectId}>
                        {t.projectName}
                      </option>
                    ))}
                  </StudioSelect>
                )}
                <StudioSelect
                  aria-label="Filter task priority"
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                >
                  <option value="">All priorities</option>
                  {["URGENT", "HIGH", "MEDIUM", "LOW"].map((p) => (
                    <option key={p} value={p}>
                      {p[0] + p.slice(1).toLowerCase()}
                    </option>
                  ))}
                </StudioSelect>
                <StudioSelect
                  aria-label="Filter task labels"
                  value={labelFilter}
                  onChange={(e) => setLabelFilter(e.target.value)}
                >
                  <option value="">All labels</option>
                  {labels.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </StudioSelect>
                <button
                  className={styles.chip}
                  onClick={() => {
                    setTeam("");
                    setProjectFilter("");
                    setAssigneeFilter("");
                    setLabelFilter("");
                    setPriorityFilter("");
                  }}
                >
                  Clear filters
                </button>
              </ToolPopover>
            </div>
          )}
        </div>
        {!compact && (
          <>
            {[
              team,
              projectFilter,
              assigneeFilter,
              labelFilter,
              priorityFilter,
            ].some(Boolean) && (
              <div className={styles.activeFilters}>
                <span>
                  {[
                    team &&
                      (members.find((m) => m.id === team)?.name ||
                        "Team tasks"),
                    projectFilter &&
                      (items.find((t) => t.projectId === projectFilter)
                        ?.projectName ||
                        "Selected project"),
                    assigneeFilter,
                    labelFilter,
                    priorityFilter &&
                      `${priorityFilter.toLowerCase()} priority`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <button
                  onClick={() => {
                    setTeam("");
                    setProjectFilter("");
                    setAssigneeFilter("");
                    setLabelFilter("");
                    setPriorityFilter("");
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
            <div className={styles.viewTools} data-expanded="true">
              <ToolPopover label="Display">
                <div className={flow.display}>
                  <StudioSelect
                    aria-label="Group tasks"
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                  >
                    {[
                      ["NONE", "Group: None"],
                      ["STATUS", "Group: Status"],
                      ["ASSIGNEE", "Group: Assignee"],
                      ["DUE", "Group: Due date"],
                      ["PRIORITY", "Group: Priority"],
                    ].map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </StudioSelect>
                  <StudioSelect
                    aria-label="Sort tasks"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="DUE">Sort: Due date</option>
                    <option value="TITLE">Sort: Task name</option>
                    <option value="PRIORITY">Sort: Priority</option>
                  </StudioSelect>

                  <label>
                    Row density
                    <StudioSelect
                      aria-label="Task density"
                      value={density}
                      onChange={(e) => setDensity(e.target.value)}
                    >
                      <option value="COMFORTABLE">Comfortable</option>
                      <option value="COMPACT">Compact</option>
                    </StudioSelect>
                  </label>
                </div>
              </ToolPopover>
              <ToolPopover label="Saved views">
                <div className={styles.stack}>
                  {savedViews.map((v) => (
                    <button
                      className={styles.chip}
                      key={v.name}
                      onClick={() => {
                        setWorkScope(v.workScope || "MY_WORK");
                        setView(v.view);
                        setGroup(v.group);
                        setDensity(v.density);
                        setSort(v.sort);
                        setSearch(v.search);
                        setFilter(v.filter);
                        setLabelFilter(v.labelFilter || "");
                        setPriorityFilter(v.priorityFilter || "");
                        setProjectFilter(v.projectFilter || "");
                        setAssigneeFilter(v.assigneeFilter || "");
                      }}
                    >
                      {v.name}
                    </button>
                  ))}
                  <div className={styles.inline}>
                    <input
                      aria-label="Save view as"
                      placeholder="Name this view"
                      maxLength={40}
                      value={viewName}
                      onChange={(e) => setViewName(e.target.value)}
                    />
                    <Button
                      secondary
                      disabled={!viewName.trim() || savedViews.length >= 10}
                      onClick={saveView}
                    >
                      Save view
                    </Button>
                  </div>
                </div>
              </ToolPopover>
            </div>
          </>
        )}
        {!team && !readOnly && (
          <TaskComposer
            projectId={projectId}
            onCreated={(task) => {
              setCreated(task);
              setNotice("");
              setFilter("ALL");
              setSearch("");
              setProjectFilter("");
              setWorkScope("MY_WORK");
            }}
          />
        )}
        {notice && (
          <div
            role="status"
            className={styles.taskNotice}
            data-kind={notice.includes("Awaiting") ? "pending" : "success"}
          >
            {notice}
            {created?.id && (
              <button onClick={() => panel.open(created)}>Open task</button>
            )}
            <button
              aria-label="Dismiss task notification"
              onClick={() => {
                setNotice("");
                setCreated(null);
              }}
            >
              Dismiss
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className={styles.error}>
            {error}
            <Button secondary onClick={load}>
              Reload tasks
            </Button>
          </div>
        )}
        {!compact && view === "LIST" && !readOnly && !!visible.length && (
          <div className={selected.length ? flow.bulk : flow.selectionBar}>
            {!selecting ? (
              <button onClick={() => setSelecting(true)}>Select tasks</button>
            ) : (
              <label>
                <input
                  type="checkbox"
                  aria-label="Select visible tasks"
                  className={flow.selection}
                  title="Select up to 20 filtered tasks"
                  checked={
                    !!visible.length &&
                    visible
                      .slice(0, 20)
                      .every((t) => selected.includes(t.scope + t.id))
                  }
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? visible.slice(0, 20).map((t) => t.scope + t.id)
                        : [],
                    )
                  }
                />
                Select up to 20 tasks
              </label>
            )}
            <span>
              {selectedTasks.length
                ? `${selectedTasks.length} selected`
                : `${visible.length} tasks`}
            </span>
            {!!selectedTasks.length && (
              <>
                <Button
                  secondary
                  disabled={
                    bulkBusy ||
                    !selectedTasks.every(
                      (t) =>
                        t.status !== "COMPLETED" && canMove(t, "COMPLETED"),
                    )
                  }
                  onClick={() => bulk("COMPLETE")}
                >
                  Complete selected
                </Button>
                <Button
                  secondary
                  disabled={bulkBusy || !selectedTasks.every(canTrash)}
                  onClick={() => bulk("TRASH")}
                >
                  Move selected to Trash
                </Button>
                <button
                  onClick={() => {
                    setSelected([]);
                    setSelecting(false);
                  }}
                >
                  Done
                </button>
              </>
            )}
          </div>
        )}
        {loading ? (
          <LoadingState label="Loading tasks…" />
        ) : view === "CALENDAR" && !compact ? (
          <>
            <div className={styles.toolbar}>
              <div className={styles.inline}>
                <Button
                  secondary
                  onClick={() => advance(-1)}
                  aria-label="Previous period"
                >
                  ‹
                </Button>
                <strong>
                  {new Date(cursor + "T00:00:00Z").toLocaleDateString("en-IN", {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </strong>
                <Button
                  secondary
                  onClick={() => advance(1)}
                  aria-label="Next period"
                >
                  ›
                </Button>
                <Button secondary onClick={() => setCursor(today)}>
                  Today
                </Button>
              </div>
              <StudioSelect
                aria-label="Calendar range"
                value={span}
                onChange={(e) => {
                  setSpan(e.target.value);
                  setCursor(today);
                }}
              >
                <option value="MONTH">Month</option>
                <option value="WEEK">Week</option>
              </StudioSelect>
            </div>
            <div className={styles.calendar}>
              <div className={styles.calendarGrid}>
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <span className={styles.weekLabel} key={d}>
                    {d}
                  </span>
                ))}
                {days.map((d) => (
                  <div
                    key={d}
                    className={[
                      styles.day,
                      d === today ? styles.today : "",
                      span === "MONTH" && d.slice(0, 7) !== cursor.slice(0, 7)
                        ? styles.outside
                        : "",
                    ].join(" ")}
                  >
                    <strong>{Number(d.slice(-2))}</strong>
                    {visible
                      .filter((t) => taskPresentation(t).date === d)
                      .map((t) => (
                        <button
                          key={t.id}
                          title={
                            taskPresentation(t).dateRequested
                              ? "Requested date · awaiting manager confirmation"
                              : undefined
                          }
                          onClick={() => open(t)}
                        >
                          {t.title}
                        </button>
                      ))}
                  </div>
                ))}
              </div>
            </div>
            <p className={styles.muted}>
              {filtered.filter((t) => !taskPresentation(t).date).length} tasks
              without a date. Switch to List to see them.
            </p>
          </>
        ) : !visible.length ? (
          <EmptyState
            title="No tasks in this view"
            description="Add a task or choose a different filter."
          />
        ) : view === "BOARD" && !compact ? (
          <StudioBoard
            items={visible}
            columns={(filter === "CANCELLED"
              ? [["CANCELLED", "Cancelled"]]
              : columns
            ).filter(
              ([key]) =>
                key !== "PENDING_ASSIGNMENT" ||
                visible.some((t) => t.status === key),
            )}
            readOnly={readOnly}
            canMove={canMove}
            move={move}
            open={open}
          />
        ) : (
          <div>
            {Array.from(groups, ([heading, tasks]) => (
              <section key={heading}>
                {heading && (
                  <button
                    className={flow.group}
                    aria-expanded={!collapsed.includes(heading)}
                    onClick={() =>
                      setCollapsed((c) =>
                        c.includes(heading)
                          ? c.filter((h) => h !== heading)
                          : [...c, heading],
                      )
                    }
                  >
                    <ChevronDown size={14} />
                    {heading}
                    <span>{tasks.length}</span>
                  </button>
                )}
                {!collapsed.includes(heading) && (
                  <div className={styles.list}>
                    <div className={styles.listHeader}>
                      <span />
                      <span>Task name</span>
                      <span>Assignee</span>
                      <span>Due date</span>
                      <span>Status</span>
                    </div>
                    {tasks.map((t) => (
                      <motion.div
                        layout={!reduce}
                        transition={{ layout: { duration: 0.22 } }}
                        className={styles.row}
                        data-child={!!t.parentTaskId}
                        data-selected={
                          panel.selectedId === t.id ||
                          selected.includes(t.scope + t.id)
                        }
                        key={t.scope + t.id}
                      >
                        {t.status === "PENDING_ASSIGNMENT" ? (
                          <span
                            className={styles.pendingAssignment}
                            role="img"
                            aria-label="Awaiting manager assignment"
                          >
                            ◷
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={styles.completeCircle}
                            aria-label={`${t.status === "COMPLETED" ? "Reopen" : "Complete"} ${t.title}`}
                            disabled={
                              readOnly ||
                              pending.includes(t.scope + t.id) ||
                              !canMove(
                                t,
                                t.status === "COMPLETED" ? "TODO" : "COMPLETED",
                              )
                            }
                            aria-busy={pending.includes(t.scope + t.id)}
                            onClick={() =>
                              move(
                                t,
                                t.status === "COMPLETED" ? "TODO" : "COMPLETED",
                              )
                            }
                          >
                            {t.status === "COMPLETED" ? "✓" : "○"}
                          </button>
                        )}
                        <div className={styles.titleCell}>
                          {!compact && !readOnly && selecting && (
                            <input
                              className={flow.selection}
                              type="checkbox"
                              aria-label={`Select task ${t.title}`}
                              title={`Select ${t.title}`}
                              checked={selected.includes(t.scope + t.id)}
                              disabled={bulkBusy}
                              onChange={(e) =>
                                setSelected((c) =>
                                  e.target.checked
                                    ? c.length < 20
                                      ? [...c, t.scope + t.id]
                                      : c
                                    : c.filter((id) => id !== t.scope + t.id),
                                )
                              }
                            />
                          )}
                          <button
                            className={[
                              styles.taskTitle,
                              t.status === "COMPLETED" ? styles.done : "",
                            ].join(" ")}
                            aria-label={t.title}
                            aria-description={
                              t.projectName ||
                              (!projectId ? "Private task" : undefined)
                            }
                            onClick={() => open(t)}
                          >
                            {t.title}
                            <small>
                              {t.parentTaskId
                                ? `↳ ${t.parentTitle || items.find((p) => p.id === t.parentTaskId)?.title || "Subtask"}`
                                : t.projectName ||
                                  (!projectId ? "Only me" : "")}
                            </small>
                            {t.priority && t.priority !== "MEDIUM" && (
                              <span
                                className={flow.priority}
                                data-priority={t.priority}
                              >
                                {t.priority.toLowerCase()}
                              </span>
                            )}
                            {t.labels?.map((l) => (
                              <span className={styles.projectChip} key={l}>
                                {l}
                              </span>
                            ))}
                          </button>
                          <InlineTask task={t} field="title">
                            <span aria-hidden="true">✎</span>
                          </InlineTask>
                        </div>
                        <span className={styles.assignee}>
                          <InlineTask
                            task={t}
                            field="assignee"
                            members={participants}
                          >
                            <span className={flow.identity}>
                              <Avatar name={taskPresentation(t).person} />
                              <span>
                                {taskPresentation(t).person}
                                {t.status === "PENDING_ASSIGNMENT" && (
                                  <small className={flow.hint}>
                                    Requested · awaiting manager
                                  </small>
                                )}
                              </span>
                            </span>
                          </InlineTask>
                        </span>
                        <span
                          className={
                            t.dueDate &&
                            t.dueDate < today &&
                            !["COMPLETED", "CANCELLED"].includes(t.status)
                              ? styles.overdue
                              : styles.muted
                          }
                        >
                          <InlineTask task={t} field="due">
                            {taskPresentation(t).date
                              ? formatBusinessDate(taskPresentation(t).date!)
                              : "No date"}
                            {taskPresentation(t).dateRequested && (
                              <small className={flow.hint}>
                                Requested date
                              </small>
                            )}
                          </InlineTask>
                        </span>
                        <span
                          className={[styles.muted, styles.status].join(" ")}
                        >
                          {taskPresentation(t).status}
                          {t.status === "PENDING_ASSIGNMENT" && (
                            <small className={flow.hint}>
                              {t.managerName
                                ? `Review: ${t.managerName}`
                                : "Project manager review"}
                            </small>
                          )}
                          {t.status === "PENDING_ASSIGNMENT" &&
                            t.allowedActions?.assign && (
                              <button
                                className={flow.review}
                                onClick={() =>
                                  panel.open({ ...t, target: "ASSIGN" })
                                }
                              >
                                Review assignment
                              </button>
                            )}
                        </span>
                      </motion.div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
        {compact && filtered.length > 6 && (
          <a href="/waiting">View all {filtered.length} tasks</a>
        )}
      </section>
    </MotionConfig>
  );
}
