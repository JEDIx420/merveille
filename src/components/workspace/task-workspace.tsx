"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  PhoneTaskSheet,
  usePhoneTasks,
  type SheetTitle,
} from "./phone-task-sheet";
import { ScrollStrip } from "@/components/ui/scroll-strip";
import {
  Button,
  LoadingState,
  EmptyState,
  readResponse,
  useFeedback,
} from "@/components/ui";
import { useSession } from "@/components/session";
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
  Plus,
  X,
  ListFilter,
  Bookmark,
  Search,
  SquareCheck,
  Circle,
  CircleCheck,
  Clock3,
  Pencil,
  LockKeyhole,
  CornerDownRight,
  Diamond,
  GitBranch,
  Pin,
  Trash2,
  UserRound,
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Layers,
  Check,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import {
  matchesTaskFilter,
  visibleGroupTasks,
  taskComparator,
  taskGroup,
  sortColumns,
} from "./task-list-model";
import { StudioBoard } from "./studio-board";
import { StudioSelect, ToolPopover } from "./view-controls";
import { Avatar } from "./studio-controls";
import { TaskComposer } from "./task-composer";
import { useTaskDrafts, type TaskDraft } from "./task-draft";
import { InlineTask } from "./inline-task";
import { useAppearance } from "@/components/experience/provider";
import { labels } from "@/shared/studio/definitions";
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
  waitingDependencies?: number;
  unblocksCount?: number;
  isMilestone?: boolean;
  assigneeId?: string;
  labels?: string[];
  allowedActions?: Record<string, boolean>;
};
const standardList = {
  view: "LIST",
  filter: "ALL",
  group: "NONE",
  sort: "DUE",
  search: "",
  density: "COMFORTABLE",
};
const columns = [
  ["PENDING_ASSIGNMENT", "Pending assignment"],
  ["TODO", "To do"],
  ["IN_PROGRESS", "In progress"],
  ["BLOCKED", "Blocked"],
  ["COMPLETED", "Completed"],
];
type WorkspaceProps = {
  projectId?: string;
  compact?: boolean;
  readOnly?: boolean;
};
export function TaskWorkspace(props: WorkspaceProps) {
  const draftKey = props.projectId
    ? "project:" + props.projectId
    : props.compact
      ? "home"
      : "my-tasks";
  return <TaskSurface {...props} key={draftKey} draftKey={draftKey} />;
}

function TaskSurface({
  projectId,
  compact = false,
  readOnly = false,
  draftKey,
}: WorkspaceProps & { draftKey: string }) {
  const narrow = usePhoneTasks();
  const phone = narrow && !compact;
  const [sheet, setSheet] = useState<SheetTitle | null>(null);
  const [nested, setNested] = useState(false);
  function openSheet(next: SheetTitle) {
    setNested(sheet === "Manage view");
    setSheet(next);
  }
  const panel = useTaskPanel();
  const feedback = useFeedback();
  const [priorityFilter, setPriorityFilter] = useState("");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const { readWorkspace } = useSession();
  const drafts = useTaskDrafts();
  const [composing, setComposing] = useState(() => !!drafts?.has(draftKey));
  const [composeDirty, setComposeDirty] = useState(composing);
  const keepDraft = useCallback(
    (draft: TaskDraft | null) => {
      if (draft) drafts?.set(draftKey, draft);
      else drafts?.delete(draftKey);
      setComposeDirty(!!draft);
    },
    [drafts, draftKey],
  );
  useEffect(() => {
    if (!phone || composing) setSheet(null);
  }, [phone, composing]);
  const addButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [savedMenu, setSavedMenu] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [viewError, setViewError] = useState("");
  const [savedReady, setSavedReady] = useState(false);
  const viewChanged = useRef(false);
  function startComposing() {
    if (team || readOnly) return;
    if (composing)
      document
        .querySelector<HTMLInputElement>('input[aria-label="Task name"]')
        ?.focus();
    else setComposing(true);
  }
  async function closeComposer() {
    if (composeDirty && !(await feedback.confirm("Discard this task draft?")))
      return;
    keepDraft(null);
    setComposing(false);
    addButton.current?.focus();
  }
  const [items, setItems] = useState<Item[]>([]),
    [members, setMembers] = useState<any[]>([]);
  const [team, setTeam] = useState(""),
    [view, setView] = useState("LIST"),
    [filter, setFilter] = useState(compact ? "OPEN" : "ALL"),
    [search, setSearch] = useState(""),
    [projectFilter, setProjectFilter] = useState("");
  const [workScope, setWorkScope] = useState("MY_WORK");
  const [notice, setNotice] = useState("");
  const pendingRef = useRef(new Set<string>());
  const [pending, setPending] = useState<string[]>([]);
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [labelFilter, setLabelFilter] = useState("");
  const [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const agendaHeading = useRef<HTMLDivElement>(null);
  const [agendaDate, setAgendaDate] = useState("");
  const [cursor, setCursor] = useState(
      () => businessDateISO().slice(0, 7) + "-01",
    ),
    [span, setSpan] = useState("MONTH");
  const requestSeq = useRef(0);

  const osReduce = useReducedMotion();
  const { appearance, celebrateTask } = useAppearance();
  const reduce = osReduce || appearance.celebrations !== "full";
  // Until a person chooses a grouping, the phone opens with useful sections.
  const phoneGroup = projectId ? "STATUS" : "DUE";
  const [groupChoice, setGroup] = useState<string | null>(null);
  const group = groupChoice ?? (phone ? phoneGroup : "NONE");
  const [density, setDensity] = useState("COMFORTABLE"),
    [sort, setSort] = useState("DUE"),
    [reverse, setReverse] = useState(false),
    [groupMenu, setGroupMenu] = useState(false),
    [chosenView, setChosenView] = useState(""),
    [savedViews, setSavedViews] = useState<any[]>([]),
    [viewName, setViewName] = useState("");
  const currentView = {
    view,
    group,
    density,
    sort,
    reverse,
    search,
    filter,
    labelFilter,
    projectFilter,
    assigneeFilter,
    workScope,
    priorityFilter,
  };
  const matchesView = (v: any) =>
    !team &&
    Object.entries(currentView).every(
      ([key, value]) =>
        (v[key] ??
          (key === "workScope"
            ? "MY_WORK"
            : key === "reverse"
              ? false
              : "")) === value,
    );
  const pinned = savedViews.filter((v) => v.pinned === true);
  const activeView = pinned.find(
    (v) => v.name === chosenView && matchesView(v),
  );
  const groupOptions = [
    ["NONE", "None"],
    ...(!projectId ? [["PROJECT", "Project"]] : []),
    ["STATUS", "Status"],
    ["ASSIGNEE", "Assignee"],
    ["DUE", "Due date"],
    ["PRIORITY", "Priority"],
  ];
  const order = sortColumns.find(([k]) => k === sort) || sortColumns[2];
  function chooseGroup(key: string) {
    setGroup(key);
    setCollapsed([]);
    setGroupMenu(false);
  }
  function applyView(v: any) {
    setChosenView(v.name || "");
    viewChanged.current = true;
    setTeam("");
    setWorkScope(v.workScope || "MY_WORK");
    setView(v.view);
    setGroup(v.group);
    setDensity(v.density);
    setSort(v.sort);
    setReverse(v.reverse === true);
    setSearch(v.search);
    setFilter(v.filter);
    setLabelFilter(v.labelFilter || "");
    setPriorityFilter(v.priorityFilter || "");
    setProjectFilter(v.projectFilter || "");
    setAssigneeFilter(v.assigneeFilter || "");
    setCollapsed([]);
    setSelected([]);
    setSelecting(false);
    setSavedMenu(false);
    setSheet(null);
  }
  async function persistViews(next: any[], activate?: string) {
    if (saveBusy || !savedReady) return;
    setSaveBusy(true);
    setViewError("");
    try {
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
      if (activate) setChosenView(activate);
      setViewName("");
      setSavedMenu(false);
      setSheet(null);
    } catch (e: any) {
      setViewError(e.message);
    } finally {
      setSaveBusy(false);
    }
  }
  useEffect(() => {
    if (compact) return;
    let active = true;
    setSavedReady(false);
    setSavedViews([]);
    readWorkspace(
      `/api/studio?scope=${encodeURIComponent(projectId || "personal")}`,
    )
      .then((d) => {
        if (active) {
          setSavedViews(d.views || []);
          setSavedReady(true);
          setViewError("");
        }
      })
      .catch((e) => {
        if (active) setViewError(e.message);
      });
    return () => {
      active = false;
    };
  }, [projectId, compact, readWorkspace]);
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
              waitingDependencies: t.unresolved_dependencies,
              unblocksCount: t.unblocks_count,
              isMilestone: !!t.is_milestone,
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
      if (seq === requestSeq.current) {
        setItems([]);
        setError(e.message);
      }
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
    if (compact) return;
    let active = true;
    viewChanged.current = false;
    readWorkspace("/api/workspace")
      .then((p) => {
        if (active && !viewChanged.current) setView(p.view || "LIST");
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [projectId, compact, readWorkspace]);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const id = p.get(projectId ? "taskId" : "personalTaskId");
    if (id) panel.open({ id, scope: projectId ? "PROJECT" : "PERSONAL" });
  }, [projectId]);
  const today = businessDateISO();
  const tomorrow = new Date(Date.parse(today) + 86400000)
    .toISOString()
    .slice(0, 10);
  function phoneDate(date: string) {
    if (date === today) return "Today";
    if (date === tomorrow) return "Tomorrow";
    const full = formatBusinessDate(date);
    return date.slice(0, 4) === today.slice(0, 4) ? full.slice(0, -5) : full;
  }
  const filtered = items.filter((t) => {
    if (!matchesTaskFilter(t, filter, today)) return false;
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
  filtered.sort(taskComparator(sort, reverse));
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
  const grouped = new Map<string, Item[]>();
  for (const t of visible) {
    const key = taskGroup(t, group, today);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(t);
  }
  // Keep section order and bulk selection aligned even with a different within-group sort.
  const groups =
    group === "PRIORITY"
      ? new Map(
          [...grouped].sort(
            ([a], [b]) =>
              (sort === "PRIORITY" && reverse ? -1 : 1) *
              (priorityOrder[a.toUpperCase()] - priorityOrder[b.toUpperCase()]),
          ),
        )
      : grouped;
  const folded =
    groups.size > 0 &&
    Array.from(groups.keys()).every((key) => collapsed.includes(key));
  async function directMove(t: Item, target: string) {
    const key = t.scope + t.id;
    if (pendingRef.current.has(key)) return;
    pendingRef.current.add(key);
    setPending([...pendingRef.current]);
    setError("");
    setNotice("");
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
      if (target === "COMPLETED") celebrateTask(t);
      setNotice(
        target === "COMPLETED"
          ? appearance.celebrations === "off"
            ? `Completed: ${t.title}`
            : ""
          : `Reopened: ${t.title}`,
      );
      window.dispatchEvent(new Event("workspace:changed"));
      await load();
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
    if (readOnly || pending.includes(t.scope + t.id) || target === t.status)
      return false;
    if (t.scope === "PERSONAL")
      return (
        t.status !== "CANCELLED" &&
        ["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"].includes(target)
      );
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
  const scheduled = new Map<string, Item[]>();
  if (view === "CALENDAR" && !compact) {
    for (const task of visible) {
      const date = taskPresentation(task).date;
      if (!date) continue;
      const entries = scheduled.get(date);
      if (entries) entries.push(task);
      else scheduled.set(date, [task]);
    }
  }
  const selectedDate =
    scheduled.has(agendaDate) && days.includes(agendaDate) ? agendaDate : "";
  function advance(n: number) {
    setAgendaDate("");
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
    view,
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
  const taskFilters = compact
    ? ["OPEN", "OVERDUE", "COMPLETED"]
    : [
        "ALL",
        "TODAY",
        "UPCOMING",
        "OVERDUE",
        ...(reviewCount || filter === "REVIEW" ? ["REVIEW"] : []),
        "COMPLETED",
        "CANCELLED",
      ];
  const filterLabel = (key: string) =>
    key === "REVIEW"
      ? "Needs review (" + reviewCount + ")"
      : key[0] + key.slice(1).toLowerCase();
  const activeFilters = [
    search && `“${search}”`,
    team && (members.find((m) => m.id === team)?.name || "Team tasks"),
    projectFilter &&
      (items.find((t) => t.projectId === projectFilter)?.projectName ||
        "Selected project"),
    assigneeFilter,
    labelFilter,
    priorityFilter && priorityFilter.toLowerCase() + " priority",
  ].filter(Boolean);
  function clearFilters() {
    setSearch("");
    setTeam("");
    setProjectFilter("");
    setAssigneeFilter("");
    setLabelFilter("");
    setPriorityFilter("");
  }
  const canTrash = (t: Item) =>
    t.scope === "PERSONAL" || !!t.allowedActions?.trash;
  const rendered = visibleGroupTasks(groups, collapsed);
  const selectedTasks = rendered.filter((t) =>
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
    if (action === "COMPLETE" && succeeded.length) {
      const last = operations.find((t) => t.scope + t.id === succeeded.at(-1));
      if (last) celebrateTask(last);
    }
    window.dispatchEvent(new Event("workspace:changed"));
    await load();
    if (failures.length)
      setError(`${succeeded.length} updated. ${failures.join("; ")}`);
    else if (action === "TRASH" || appearance.celebrations === "off")
      setNotice(
        `${succeeded.length} tasks ${action === "TRASH" ? "moved to Trash" : "completed"}.`,
      );
    setBulkBusy(false);
  }
  useEffect(() => {
    if (compact || projectId || readOnly) return;
    function createTask(event?: Event) {
      event?.preventDefault();
      setTeam("");
      setSelected([]);
      setSelecting(false);
      setComposing(true);
      // The composer handles focus on mount. Reuse its input if already open.
      document
        .querySelector<HTMLInputElement>(
          'form[aria-label="Create task"] input[aria-label="Task name"]',
        )
        ?.focus();
    }
    const url = new URL(window.location.href);
    if (url.searchParams.get("action") === "new-task") {
      url.searchParams.delete("action");
      window.history.replaceState(window.history.state, "", url);
      createTask();
    }
    window.addEventListener("workspace:new-task", createTask);
    return () => window.removeEventListener("workspace:new-task", createTask);
  }, [compact, projectId, readOnly]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        document.querySelector("[role=dialog][data-state=open], dialog[open]")
      )
        return;
      if (
        e.key === "Escape" &&
        composing &&
        !selecting &&
        (e.target as HTMLElement)?.closest('form[aria-label="Create task"]')
      ) {
        e.preventDefault();
        void closeComposer();
        return;
      }
      if (compact || readOnly) return;
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as HTMLElement)?.closest(
          "input,textarea,select,[contenteditable=true]",
        )
      )
        return;
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        startComposing();
      }
      if (e.key === "/") {
        e.preventDefault();
        if (phone) {
          openSheet("Filters");
          requestAnimationFrame(() => searchInput.current?.focus());
        } else searchInput.current?.focus();
      }
      if (e.key === "Escape") {
        setSelected([]);
        setSelecting(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [compact, readOnly, composing, team, composeDirty, selecting, phone]);
  function resetFilters() {
    clearFilters();
    setFilter("ALL");
    setWorkScope("MY_WORK");
  }
  const filterCount =
    activeFilters.length +
    Number(filter !== "ALL") +
    Number(workScope !== "MY_WORK");
  const filterName =
    filter !== "ALL"
      ? filterLabel(filter)
      : workScope === "ASSIGNED"
        ? "Assigned to me"
        : workScope === "CREATED"
          ? "Created by me"
          : workScope === "FOLLOWING"
            ? "Following"
            : "";
  const viewTitle = view[0] + view.slice(1).toLowerCase();
  const heading = compact ? (
    <h2>My tasks</h2>
  ) : (
    <div className={flow.heading}>
      <h1>{projectId ? "Tasks" : "My Tasks"}</h1>
      <div className={flow.summary}>
        <svg
          viewBox="0 0 24 24"
          role="progressbar"
          aria-label="Task completion progress"
          aria-valuenow={completed}
          aria-valuemax={total || 1}
          fill="none"
          strokeWidth={3}
        >
          <circle cx="12" cy="12" r="9" stroke="var(--ui-divider)" />
          <circle
            cx="12"
            cy="12"
            r="9"
            stroke="var(--ui-success)"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={100 - (completed * 100) / (total || 1)}
            transform="rotate(-90 12 12)"
          />
        </svg>
        <span>
          {completed} of {total} complete
        </span>
      </div>
    </div>
  );
  const tabs = (
    <div
      data-tour={phone ? undefined : "task-views"}
      className={flow.views}
      role="tablist"
      aria-label="Task view"
    >
      {["LIST", "BOARD", "CALENDAR"].map((v) => (
        <button
          type="button"
          role="tab"
          title={v[0] + v.slice(1).toLowerCase()}
          aria-label={v[0] + v.slice(1).toLowerCase()}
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
                  (index + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) %
                    tabs.length
                ];
              next.focus();
              next.click();
            }
          }}
          key={v}
          aria-selected={view === v}
          onClick={() => {
            viewChanged.current = true;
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
          <span>{v[0] + v.slice(1).toLowerCase()}</span>
        </button>
      ))}
    </div>
  );
  const add = (!team || composing) && !readOnly && (
    <button
      data-tour="task-add"
      ref={addButton}
      type="button"
      className={flow.add}
      aria-expanded={composing}
      aria-label={composing ? "Close task editor" : "Add task"}
      aria-keyshortcuts={compact ? undefined : "N"}
      title={
        composing ? "Close task editor" : compact ? "Add task" : "Add task (N)"
      }
      onClick={composing ? closeComposer : startComposing}
    >
      {composing ? (
        <X size={16} aria-hidden="true" />
      ) : (
        <Plus size={phone ? 25 : 16} aria-hidden="true" />
      )}
      <span>{composing ? "Close" : "Add task"}</span>
    </button>
  );
  const scope = !projectId && !compact && (
    <div className={flow.scope}>
      <StudioSelect
        aria-label="My work scope"
        value={workScope}
        title="My work includes private tasks and project work you create, follow, own or have been proposed for."
        onChange={(e) => {
          setWorkScope(e.target.value);
          clearFilters();
        }}
      >
        <option value="MY_WORK">My work</option>
        <option value="ASSIGNED">Assigned to me</option>
        <option value="CREATED">Created by me</option>
        <option value="FOLLOWING">Following</option>
      </StudioSelect>
    </div>
  );
  const find = (
    <label
      className={phone ? flow.phoneFind : flow.search}
      data-active={!!search}
      title={search || "Search tasks (/)"}
    >
      <Search size={16} aria-hidden="true" />
      <span className={flow.mobileCaption} aria-hidden="true">
        Search
      </span>
      <input
        ref={searchInput}
        enterKeyHint="search"
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        aria-keyshortcuts="/"
        autoComplete="off"
        name="task-search"
        maxLength={200}
        type="search"
        aria-label="Search tasks"
        placeholder="Find a task…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
    </label>
  );
  const filterButtons = taskFilters.map((f) => (
    <button
      key={f}
      type="button"
      aria-pressed={f === filter}
      onClick={() => setFilter(f)}
    >
      {filterLabel(f)}
    </button>
  ));
  const filterFields = (
    <>
      {members.length > 0 && !projectId && (
        <StudioSelect
          aria-label="Tasks for"
          caption="Tasks for"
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
          caption="Assignee"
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
          caption="Project"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
        >
          <option value="">All projects</option>
          {Array.from(
            new Map(
              items.filter((t) => t.projectId).map((t) => [t.projectId, t]),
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
        caption="Priority"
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
        caption="Label"
        value={labelFilter}
        onChange={(e) => setLabelFilter(e.target.value)}
      >
        <option value="">All labels</option>
        {labels.map((l) => (
          <option key={l}>{l}</option>
        ))}
      </StudioSelect>
      <div className={flow.filterFooter}>
        <span role="status">
          {loading
            ? "Updating…"
            : filtered.length +
              " matching " +
              (filtered.length === 1 ? "task" : "tasks")}
        </span>
        <button
          type="button"
          disabled={
            !activeFilters.length &&
            (!phone || (filter === "ALL" && workScope === "MY_WORK"))
          }
          onClick={phone ? resetFilters : clearFilters}
        >
          Clear filters
        </button>
      </div>
    </>
  );
  const sortFields = (
    <>
      {view === "LIST" && (
        <StudioSelect
          aria-label="Group tasks"
          caption="Group by"
          value={group}
          onChange={(e) => chooseGroup(e.target.value)}
        >
          {groupOptions.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </StudioSelect>
      )}
      <StudioSelect
        aria-label="Sort tasks"
        caption="Sort by"
        value={sort}
        onChange={(e) => {
          setSort(e.target.value);
          setReverse(false);
        }}
      >
        {sortColumns.map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </StudioSelect>
      <StudioSelect
        aria-label="Sort direction"
        caption="Order"
        value={reverse ? "reverse" : "default"}
        onChange={(e) => setReverse(e.target.value === "reverse")}
      >
        <option value="default">{order[2]}</option>
        <option value="reverse">{order[3]}</option>
      </StudioSelect>
    </>
  );
  const savedFields = (
    <div className={styles.stack}>
      {viewError && <p role="alert">{viewError}</p>}
      {!savedReady && !viewError && <p>Loading views…</p>}
      {savedReady && !savedViews.length && !team && (
        <p className={flow.viewHint}>
          Save your filters and layout as a tab. Only you can see it.
        </p>
      )}
      {savedViews.map((v) => (
        <div key={v.name} className={flow.saved}>
          <button className={styles.chip} onClick={() => applyView(v)}>
            {v.name}
          </button>
          <button
            title={v.pinned ? "Unpin view" : "Pin as tab"}
            aria-label={(v.pinned ? "Unpin " : "Pin ") + v.name}
            disabled={saveBusy}
            aria-pressed={v.pinned === true}
            onClick={() =>
              persistViews(
                savedViews.map((item) =>
                  item === v ? { ...v, pinned: !v.pinned } : item,
                ),
              )
            }
          >
            <Pin size={15} aria-hidden="true" />
          </button>
          <button
            title="Remove saved view"
            aria-label={"Remove " + v.name}
            disabled={saveBusy}
            onClick={async () => {
              if (
                await feedback.confirm(
                  `Remove the saved view “${v.name}”? Your tasks will stay in place.`,
                )
              )
                await persistViews(savedViews.filter((item) => item !== v));
            }}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      ))}
      {!team &&
        savedViews.some((v) => v.name === chosenView && !matchesView(v)) && (
          <Button
            secondary
            type="button"
            disabled={saveBusy}
            onClick={() =>
              persistViews(
                savedViews.map((v) =>
                  v.name === chosenView ? { ...v, ...currentView } : v,
                ),
              )
            }
          >
            Update “{chosenView}”
          </Button>
        )}
      {team ? (
        <p>Return to your tasks to save a view.</p>
      ) : (
        <form
          className={styles.stack}
          onSubmit={(e) => {
            e.preventDefault();
            const name = viewName.trim();
            if (
              !name ||
              savedViews.length >= 10 ||
              savedViews.some((v) => v.name === name)
            )
              return;
            void persistViews(
              [...savedViews, { name, ...currentView, pinned: true }],
              name,
            );
          }}
        >
          <input
            aria-label="Save view as"
            placeholder="Name this view…"
            autoComplete="off"
            maxLength={40}
            value={viewName}
            onChange={(e) => setViewName(e.target.value)}
          />
          {savedViews.some((v) => v.name === viewName.trim()) && (
            <small>Choose a different name.</small>
          )}
          {savedViews.length >= 10 && (
            <small>Remove a saved view to make room.</small>
          )}
          <Button
            secondary
            type="submit"
            disabled={
              !savedReady ||
              saveBusy ||
              !viewName.trim() ||
              savedViews.length >= 10 ||
              savedViews.some((v) => v.name === viewName.trim())
            }
          >
            Save view
          </Button>
        </form>
      )}
    </div>
  );
  const selectTasks = view === "LIST" &&
    !readOnly &&
    !!visible.length &&
    !selecting && (
      <button
        className={flow.selectToggle}
        title="Select tasks"
        aria-label="Select tasks"
        onClick={() => {
          setSheet(null);
          setSelecting(true);
          if (phone)
            requestAnimationFrame(() =>
              document
                .getElementById("task-selection")
                ?.scrollIntoView({ block: "center" }),
            );
        }}
      >
        <SquareCheck size={16} aria-hidden="true" />
        <span className={flow.mobileCaption} aria-hidden="true">
          Select{phone && " tasks"}
        </span>
      </button>
    );
  return (
    <MotionConfig reducedMotion={reduce ? "always" : "user"}>
      <section
        className={[
          styles.workspace,
          flow.surface,
          density === "COMPACT" ? styles.compact : "",
        ].join(" ")}
        data-home={compact}
        data-phone={phone}
        data-project={!!projectId}
        data-density={density}
        aria-label={projectId ? "Project tasks" : "My tasks"}
      >
        {phone ? (
          <>
            <div className={flow.phoneHeading}>
              {heading}
              {composing && add}
            </div>
            {!composing &&
              createPortal(
                <div
                  className={flow.phoneActions}
                  role="group"
                  aria-label="Task controls"
                  data-tour="task-tools"
                >
                  <button
                    type="button"
                    data-tour="task-filters"
                    data-active={filterCount > 0}
                    aria-label="Filters"
                    aria-haspopup="dialog"
                    onClick={() => openSheet("Filters")}
                  >
                    <SlidersHorizontal size={19} aria-hidden />
                    {filterCount > 0 && <small>{filterCount}</small>}
                  </button>
                  <button
                    type="button"
                    data-tour="task-views"
                    aria-label="Manage view"
                    aria-description={viewTitle}
                    aria-haspopup="dialog"
                    onClick={() => openSheet("Manage view")}
                  >
                    {viewTitle} <ChevronsUpDown size={17} aria-hidden />
                  </button>
                  {add}
                </div>,
                document.body,
              )}
            {sheet && (
              <PhoneTaskSheet
                title={sheet}
                onClose={() => setSheet(null)}
                onBack={nested ? () => openSheet("Manage view") : undefined}
                onReset={
                  sheet === "Filters"
                    ? resetFilters
                    : () => applyView({ ...standardList, group: phoneGroup })
                }
              >
                {sheet === "Filters" ? (
                  <>
                    {find}
                    <div
                      className={flow.phoneFilterOptions}
                      role="group"
                      aria-label="Task filters"
                    >
                      {filterButtons}
                    </div>
                    {scope && (
                      <div className={flow.phoneScope}>Show{scope}</div>
                    )}
                    {filterFields}
                  </>
                ) : sheet === "Saved views" ? (
                  savedFields
                ) : (
                  <>
                    {tabs}
                    {view === "LIST" && (
                      <button
                        type="button"
                        className={flow.sheetAction}
                        role="switch"
                        aria-checked={density === "COMPACT"}
                        onClick={() =>
                          setDensity(
                            density === "COMPACT" ? "COMFORTABLE" : "COMPACT",
                          )
                        }
                      >
                        <ChevronsDownUp size={18} aria-hidden /> Compact mode{" "}
                        <span className={flow.track} />
                      </button>
                    )}
                    <button
                      type="button"
                      className={flow.sheetAction}
                      onClick={() => openSheet("Filters")}
                    >
                      <ListFilter size={18} aria-hidden /> Filters{" "}
                      <span>{filterCount || ""}</span>
                      <ChevronRight size={16} aria-hidden />
                    </button>
                    {sortFields}
                    {view === "LIST" && group !== "NONE" && groups.size > 0 && (
                      <button
                        className={flow.sheetAction}
                        type="button"
                        disabled={bulkBusy}
                        onClick={() => {
                          setSelected([]);
                          setCollapsed(folded ? [] : Array.from(groups.keys()));
                          setSheet(null);
                        }}
                      >
                        <Layers size={18} aria-hidden />{" "}
                        {folded ? "Expand all" : "Collapse all"}
                      </button>
                    )}
                    <button
                      type="button"
                      className={flow.sheetAction}
                      onClick={() => openSheet("Saved views")}
                    >
                      <Bookmark size={18} aria-hidden /> Saved views{" "}
                      <span>{savedViews.length || ""}</span>
                      <ChevronRight size={16} aria-hidden />
                    </button>
                    {selectTasks}
                  </>
                )}
              </PhoneTaskSheet>
            )}
          </>
        ) : (
          <div className={flow.controls}>
            <div className={flow.header}>
              {heading}
              {!compact && tabs}
              {add}
            </div>
            <div className={flow.toolbar}>
              {scope}
              <ScrollStrip
                data-tour="task-filters"
                className={flow.filters}
                role="group"
                aria-label="Task filters"
              >
                {filterButtons}
                {!compact && (
                  <div className={flow.moreFilters}>
                    <StudioSelect
                      aria-label="More task filters"
                      value={
                        taskFilters.slice(2).includes(filter) ? filter : ""
                      }
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="" disabled>
                        More
                      </option>
                      {taskFilters.slice(2).map((f) => (
                        <option key={f} value={f}>
                          {filterLabel(f)}
                        </option>
                      ))}
                    </StudioSelect>
                  </div>
                )}
              </ScrollStrip>
              {!compact && (
                <div data-tour="task-tools" className={flow.tools}>
                  {find}
                  <ToolPopover
                    icon={<ListFilter size={16} aria-hidden="true" />}
                    shortLabel="Filters"
                    label={`Filters${activeFilters.length ? ` (${activeFilters.length})` : ""}`}
                  >
                    {filterFields}
                  </ToolPopover>
                  <ToolPopover
                    shortLabel="Display"
                    label="Display"
                    icon={<SlidersHorizontal size={16} aria-hidden="true" />}
                  >
                    {sortFields}
                    {view === "LIST" ? (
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
                    ) : (
                      <p className={flow.viewHint}>
                        {view === "BOARD"
                          ? "The board groups tasks by status."
                          : "The calendar groups tasks by date."}{" "}
                        Switch to List to group work differently.
                      </p>
                    )}
                  </ToolPopover>
                  <ToolPopover
                    shortLabel="Saved"
                    label="Saved views"
                    icon={<Bookmark size={16} aria-hidden="true" />}
                    open={savedMenu}
                    onOpenChange={setSavedMenu}
                  >
                    {savedFields}
                  </ToolPopover>
                  {selectTasks}
                </div>
              )}
              {compact && (
                <Link href="/waiting" className={flow.full}>
                  All tasks <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        )}
        {!compact && pinned.length > 0 && (
          <ScrollStrip
            className={flow.pinned}
            role="group"
            aria-label="Pinned views"
          >
            <button
              type="button"
              aria-pressed={!activeView && matchesView(standardList)}
              onClick={() => applyView(standardList)}
              title="Clear filters and return to the standard list"
            >
              Default list
            </button>
            {pinned.map((v) => {
              const Icon =
                v.view === "BOARD"
                  ? Columns3
                  : v.view === "CALENDAR"
                    ? CalendarDays
                    : List;
              return (
                <button
                  type="button"
                  key={v.name}
                  aria-pressed={activeView === v}
                  title={v.name}
                  onClick={() => applyView(v)}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{v.name}</span>
                </button>
              );
            })}
          </ScrollStrip>
        )}
        {(!!activeFilters.length || (phone && !!filterName)) && !compact && (
          <div className={styles.activeFilters}>
            <span>
              {[phone && filterName, ...activeFilters]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <button onClick={phone ? resetFilters : clearFilters}>
              Clear filters
            </button>
          </div>
        )}
        {composing && !readOnly && (
          <TaskComposer
            projectId={projectId}
            initial={drafts?.get(draftKey)}
            onDraft={keepDraft}
            onCreated={() => {
              keepDraft(null);
              setNotice("");
              setFilter(compact ? "OPEN" : "ALL");
              setSearch("");
              clearFilters();
              setCollapsed([]);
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
            <button
              aria-label="Dismiss task notification"
              onClick={() => {
                setNotice("");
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
        {!compact && view === "LIST" && !readOnly && selecting && (
          <div className={flow.bulk} id="task-selection">
            <label>
              <input
                type="checkbox"
                aria-label="Select visible tasks"
                className={flow.selection}
                disabled={bulkBusy || !rendered.length}
                title="Select up to 20 visible tasks"
                checked={
                  !!rendered.length &&
                  rendered
                    .slice(0, 20)
                    .every((t) => selected.includes(t.scope + t.id))
                }
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? rendered.slice(0, 20).map((t) => t.scope + t.id)
                      : [],
                  )
                }
              />
              Select up to 20 tasks
            </label>
            <span>
              {selectedTasks.length
                ? `${selectedTasks.length} selected`
                : `${rendered.length} visible`}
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
              </>
            )}
            <button
              disabled={bulkBusy}
              onClick={() => {
                setSelected([]);
                setSelecting(false);
              }}
            >
              Done
            </button>
          </div>
        )}
        {loading ? (
          <LoadingState label="Loading tasks…" />
        ) : view === "CALENDAR" && !compact ? (
          <>
            <div className={`${styles.toolbar} ${styles.period}`}>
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
                <Button
                  secondary
                  onClick={() => {
                    setAgendaDate("");
                    setCursor(today);
                  }}
                >
                  Today
                </Button>
              </div>
              <StudioSelect
                aria-label="Calendar range"
                value={span}
                onChange={(e) => {
                  setAgendaDate("");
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
                    {scheduled.has(d) && (
                      <button
                        className={styles.datePicker}
                        aria-label={`${formatBusinessDate(d)}, ${scheduled.get(d)?.length} task${scheduled.get(d)?.length === 1 ? "" : "s"}`}
                        aria-pressed={selectedDate === d}
                        onClick={() => {
                          if (selectedDate === d) {
                            setAgendaDate("");
                            return;
                          }
                          setAgendaDate(d);
                          requestAnimationFrame(() => {
                            agendaHeading.current?.scrollIntoView({
                              block: "center",
                              behavior: reduce ? "instant" : "smooth",
                            });
                          });
                        }}
                      >
                        {Number(d.slice(-2))}
                        <span>{scheduled.get(d)?.length}</span>
                      </button>
                    )}
                    {scheduled.get(d)?.map((t) => (
                      <button
                        key={t.id}
                        title={
                          taskPresentation(t).dateRequested
                            ? "Requested date · awaiting manager confirmation"
                            : t.title
                        }
                        onClick={() => open(t)}
                      >
                        {t.title}
                        {taskPresentation(t).dateRequested && (
                          <small className={flow.hint}>Requested</small>
                        )}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div className={flow.agenda} aria-label="Agenda">
              <div
                ref={agendaHeading}
                className={flow.agendaHeading}
                aria-live="polite"
              >
                <strong>
                  {selectedDate ? formatBusinessDate(selectedDate) : "Agenda"}
                </strong>
                {selectedDate && (
                  <button onClick={() => setAgendaDate("")}>All dates</button>
                )}
              </div>
              {!days.some((d) => scheduled.has(d)) && (
                <span className={flow.hint}>
                  No tasks scheduled for this period.
                </span>
              )}
              {(selectedDate ? [selectedDate] : days).map((d) =>
                scheduled.get(d)?.map((t) => (
                  <button key={t.id} onClick={() => open(t)}>
                    <span>
                      {formatBusinessDate(d)}
                      {taskPresentation(t).dateRequested && (
                        <small className={flow.hint}>Requested</small>
                      )}
                    </span>
                    <span>{t.title}</span>
                  </button>
                )),
              )}
            </div>
            {filtered.some((t) => !taskPresentation(t).date) && (
              <p className={styles.muted}>
                {filtered.filter((t) => !taskPresentation(t).date).length}{" "}
                without a date. Switch to List to see them.
              </p>
            )}
          </>
        ) : !visible.length ? (
          !error && (
            <EmptyState
              title={
                filter === "OVERDUE"
                  ? "No overdue tasks"
                  : filter === "TODAY"
                    ? "Nothing due today"
                    : "No tasks in this view"
              }
              description={
                readOnly || team
                  ? "Try a different filter."
                  : "Use Add task or choose another filter."
              }
            />
          )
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
          <div className={flow.list} data-tour="task-list">
            {group !== "NONE" && !phone && (
              <div className={flow.groupBar}>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => chooseGroup("NONE")}
                  title="Remove grouping"
                >
                  Grouped by{" "}
                  {groupOptions.find(([v]) => v === group)?.[1].toLowerCase()}{" "}
                  <X size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => {
                    setSelected([]);
                    setCollapsed(folded ? [] : Array.from(groups.keys()));
                  }}
                >
                  {folded ? (
                    <ChevronsUpDown size={14} />
                  ) : (
                    <ChevronsDownUp size={14} />
                  )}
                  {folded ? "Expand all" : "Collapse all"}
                </button>
              </div>
            )}
            <div className={flow.listHeader}>
              {compact ? (
                <span />
              ) : (
                <ToolPopover
                  icon={<Layers size={14} />}
                  label="Group by"
                  open={groupMenu}
                  onOpenChange={setGroupMenu}
                >
                  <div className={flow.actionMenu}>
                    {groupOptions.map(([key, label]) => (
                      <button
                        type="button"
                        key={key}
                        aria-pressed={group === key}
                        onClick={() => chooseGroup(key)}
                      >
                        {label}
                        {group === key && <Check size={15} />}
                      </button>
                    ))}
                  </div>
                </ToolPopover>
              )}
              {sortColumns.map(([key, label, normal, opposite]) => {
                const current = sort === key;
                const Icon = current
                  ? reverse
                    ? ArrowDown
                    : ArrowUp
                  : ArrowUpDown;
                return (
                  <span
                    key={key}
                    className={
                      key === "PRIORITY" ? flow.priorityColumn : undefined
                    }
                  >
                    {compact ? (
                      label
                    ) : (
                      <button
                        type="button"
                        className={flow.sort}
                        aria-label={"Sort by " + label.toLowerCase()}
                        aria-description={
                          current ? (reverse ? opposite : normal) : undefined
                        }
                        title={
                          label +
                          " · " +
                          (current && !reverse ? opposite : normal)
                        }
                        data-current={current}
                        onClick={() => {
                          setReverse(current && !reverse);
                          setSort(key);
                        }}
                      >
                        {label}
                        <Icon size={13} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
            {Array.from(groups, ([heading, tasks]) => {
              const label =
                group === "PROJECT"
                  ? tasks[0].projectId
                    ? [tasks[0].projectCode, tasks[0].projectName || "Project"]
                        .filter(Boolean)
                        .join(" · ")
                    : "Private tasks"
                  : heading.charAt(0).toUpperCase() + heading.slice(1);
              const complete = tasks.filter(
                (t) => t.status === "COMPLETED",
              ).length;
              return (
                <section key={heading}>
                  {heading && (
                    <button
                      className={flow.group}
                      data-priority={
                        group === "PRIORITY" ? heading.toUpperCase() : undefined
                      }
                      aria-label={label + " " + tasks.length}
                      aria-description={complete + " complete"}
                      aria-expanded={!collapsed.includes(heading)}
                      disabled={bulkBusy}
                      onClick={() => {
                        setSelected([]);
                        setCollapsed((c) =>
                          c.includes(heading)
                            ? c.filter((h) => h !== heading)
                            : [...c, heading],
                        );
                      }}
                    >
                      <ChevronDown size={14} />
                      {label}
                      <span>{tasks.length}</span>
                      {filter !== "CANCELLED" && (
                        <small>
                          <progress
                            max={tasks.length}
                            value={complete}
                            aria-hidden="true"
                          />
                          {complete} complete
                        </small>
                      )}
                    </button>
                  )}
                  {!collapsed.includes(heading) && (
                    <div>
                      {tasks.map((t) => {
                        const info = taskPresentation(t);
                        const done = t.status === "COMPLETED";
                        const completeTarget = done ? "TODO" : "COMPLETED";
                        const overdue =
                          t.dueDate &&
                          t.dueDate < today &&
                          !done &&
                          t.status !== "CANCELLED";
                        return (
                          <motion.div
                            layout={!reduce && !narrow}
                            transition={{ layout: { duration: 0.22 } }}
                            className={flow.row}
                            data-status={t.status}
                            data-editable={
                              !readOnly &&
                              (t.scope === "PERSONAL" ||
                                !!t.allowedActions?.assign)
                            }
                            data-child={!!t.parentTaskId}
                            data-selected={
                              panel.selectedId === t.id ||
                              selected.includes(t.scope + t.id)
                            }
                            key={t.scope + t.id}
                          >
                            {info.requested ? (
                              <span
                                className={flow.complete}
                                role="img"
                                aria-label="Awaiting manager assignment"
                              >
                                <Clock3 size={17} aria-hidden="true" />
                              </span>
                            ) : (
                              <button
                                type="button"
                                className={`${styles.completeCircle} ${flow.complete}`}
                                aria-label={`${done ? "Reopen" : "Complete"} ${t.title}`}
                                disabled={!canMove(t, completeTarget)}
                                title={
                                  t.waitingDependencies
                                    ? "Finish prerequisite tasks first"
                                    : undefined
                                }
                                aria-busy={pending.includes(t.scope + t.id)}
                                onClick={() => move(t, completeTarget)}
                              >
                                {done ? (
                                  <CircleCheck size={18} aria-hidden="true" />
                                ) : (
                                  <Circle size={17} aria-hidden="true" />
                                )}
                              </button>
                            )}
                            <div className={flow.titleCell}>
                              {!compact && !readOnly && selecting && (
                                <label className={flow.selectTask}>
                                  <input
                                    className={flow.selection}
                                    type="checkbox"
                                    aria-label={`Select task ${t.title}`}
                                    title={`Select ${t.title}`}
                                    checked={selected.includes(t.scope + t.id)}
                                    disabled={
                                      bulkBusy ||
                                      (selected.length >= 20 &&
                                        !selected.includes(t.scope + t.id))
                                    }
                                    onChange={(e) =>
                                      setSelected((c) =>
                                        e.target.checked
                                          ? c.length < 20
                                            ? [...c, t.scope + t.id]
                                            : c
                                          : c.filter(
                                              (id) => id !== t.scope + t.id,
                                            ),
                                      )
                                    }
                                  />
                                </label>
                              )}
                              <button
                                className={flow.taskTitle}
                                aria-label={t.title}
                                aria-description={
                                  t.projectName ||
                                  (!projectId ? "Private task" : undefined)
                                }
                                onClick={() => open(t)}
                              >
                                <span className={flow.name}>{t.title}</span>
                                <span className={flow.tags}>
                                  {t.parentTaskId && (
                                    <span>
                                      <CornerDownRight
                                        size={12}
                                        aria-hidden="true"
                                      />
                                      {t.parentTitle ||
                                        items.find(
                                          (p) => p.id === t.parentTaskId,
                                        )?.title ||
                                        "Subtask"}
                                    </span>
                                  )}
                                  {!projectId && (
                                    <span>
                                      {t.scope === "PERSONAL" ? (
                                        <>
                                          <LockKeyhole
                                            size={11}
                                            aria-hidden="true"
                                          />
                                          Only me
                                        </>
                                      ) : (
                                        t.projectName
                                      )}
                                    </span>
                                  )}
                                  {t.priority && (
                                    <span
                                      className={flow.priority}
                                      data-priority={t.priority}
                                    >
                                      {t.priority[0] +
                                        t.priority.slice(1).toLowerCase()}
                                    </span>
                                  )}
                                  {t.isMilestone && (
                                    <span>
                                      <Diamond size={12} aria-hidden="true" />
                                      Milestone
                                    </span>
                                  )}
                                  {!!t.waitingDependencies && !done && (
                                    <span>
                                      <GitBranch size={12} aria-hidden="true" />
                                      Waiting on {t.waitingDependencies}
                                    </span>
                                  )}
                                  {!!t.unblocksCount && !done && (
                                    <span>
                                      <GitBranch size={12} aria-hidden="true" />
                                      Unblocks {t.unblocksCount}
                                    </span>
                                  )}
                                  {t.labels?.map((l) => (
                                    <span
                                      className={styles.projectChip}
                                      key={l}
                                    >
                                      {l}
                                    </span>
                                  ))}
                                </span>
                              </button>
                              <InlineTask
                                task={t}
                                field="title"
                                readOnly={readOnly}
                              >
                                <Pencil size={13} aria-hidden="true" />
                              </InlineTask>
                            </div>
                            <span className={flow.assignee}>
                              <InlineTask
                                task={t}
                                field="assignee"
                                readOnly={readOnly}
                              >
                                <span className={flow.identity}>
                                  {info.person === "No person selected" ? (
                                    <UserRound size={16} aria-hidden="true" />
                                  ) : (
                                    <Avatar name={info.person} />
                                  )}
                                  <span>
                                    {info.person}
                                    {info.requested &&
                                      t.proposedAssigneeName && (
                                        <small className={flow.hint}>
                                          Requested
                                        </small>
                                      )}
                                  </span>
                                </span>
                              </InlineTask>
                            </span>
                            <span className={flow.due} data-overdue={!!overdue}>
                              <InlineTask
                                task={t}
                                field="due"
                                readOnly={readOnly}
                              >
                                {narrow && info.date ? (
                                  <time
                                    dateTime={info.date}
                                    title={formatBusinessDate(info.date)}
                                  >
                                    {phoneDate(info.date)}
                                  </time>
                                ) : info.date ? (
                                  formatBusinessDate(info.date)
                                ) : (
                                  "No date"
                                )}
                                {info.dateRequested && (
                                  <small className={flow.hint}>
                                    Requested date
                                  </small>
                                )}
                              </InlineTask>
                            </span>
                            <span className={flow.priorityColumn}>
                              <span
                                className={flow.priority}
                                data-priority={t.priority || "MEDIUM"}
                              >
                                {t.priority
                                  ? t.priority[0] +
                                    t.priority.slice(1).toLowerCase()
                                  : "Medium"}
                              </span>
                            </span>
                            <span className={flow.status}>
                              <span>
                                {info.status[0]?.toUpperCase() +
                                  info.status.slice(1)}
                              </span>
                              {info.requested &&
                                (t.allowedActions?.assign && !readOnly ? (
                                  <button
                                    className={flow.review}
                                    onClick={() =>
                                      panel.open({ ...t, target: "ASSIGN" })
                                    }
                                  >
                                    Review assignment
                                  </button>
                                ) : (
                                  <small className={flow.hint}>
                                    {t.managerName
                                      ? t.managerName + " to confirm"
                                      : "Manager to confirm"}
                                  </small>
                                ))}
                            </span>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </section>
    </MotionConfig>
  );
}
