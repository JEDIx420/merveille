"use client";
import { StudioDate } from "@/components/ui/studio-date";
import { createContext, useContext, useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Dialog,
  Button,
  Field,
  LoadingState,
  ErrorState,
  readResponse,
  useFeedback,
} from "@/components/ui";
import { businessDateISO, formatBusinessDate, formatBusinessTimestamp } from "@/shared/config";
import styles from "./workspace.module.css";
import flow from "./task-flow.module.css";
import drawer from "./task-drawer.module.css";
import { assignmentLine } from "./task-list-model";
import {
  Clock3,
  Circle,
  CircleCheck,
  LockKeyhole,
  Ellipsis,
  Trash2,
  Link2,
  FolderOpen,
  ArrowLeft,
  CalendarDays,
  Flag,
  MessageCircle,
  UserRound,
} from "lucide-react";
import { TaskComposer } from "./task-composer";
import { StudioSelect, ToolPopover } from "./view-controls";
import { TaskDraftProvider } from "./task-draft";
import { StudioTaskControls } from "./studio-controls";
import { TaskPlanningPanel } from "./task-planning";
import { useAppearance } from "@/components/experience/provider";
import { useSession } from "@/components/session";
import { canReadInternalNotes, hasCapability } from "@/server/auth/policy";
export type TaskRef = {
  id: string;
  scope: "PROJECT" | "PERSONAL";
  target?: string;
};
const PanelContext = createContext<{
  open: (t: TaskRef) => void;
  selectedId: string | null;
}>({ open: (_t: TaskRef) => {}, selectedId: null });
export const useTaskPanel = () => useContext(PanelContext);
export function taskReference(href: string): TaskRef | null {
  try {
    const u = new URL(href, "https://workspace.invalid");
    const id =
      u.searchParams.get("taskId") || u.searchParams.get("personalTaskId");
    return id
      ? {
          id,
          scope: u.searchParams.has("personalTaskId") ? "PERSONAL" : "PROJECT",
          ...(u.searchParams.get("action") === "assign" ? {target: "ASSIGN"} : {}),
        }
      : null;
  } catch {
    return null;
  }
}
export function TaskLink({
  href,
  children,
  className,
  beforeOpen,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  beforeOpen?: () => boolean | Promise<boolean>;
}) {
  const panel = useTaskPanel();
  const task = taskReference(href);
  return (
    <Link
      href={href}
      className={className}
      onClick={async (e) => {
        if (
          task &&
          e.button === 0 &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.shiftKey &&
          !e.altKey
        ) {
          e.preventDefault();
          if (beforeOpen && !(await beforeOpen())) return;
          panel.open(task);
        }
      }}
    >
      {children}
    </Link>
  );
}
export function TaskPanelProvider({ children }: { children: React.ReactNode }) {
  const { principal } = useSession();
  const [selected, setSelected] = useState<TaskRef | null>(null);
  const guard = useRef<(() => Promise<boolean>) | null>(null);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(""), 3200);
    return () => clearTimeout(timer);
  }, [status]);
  async function open(task: TaskRef) {
    if (guard.current && !(await guard.current())) return;
    setStatus("");
    setSelected(task);
  }
  return (
    <PanelContext.Provider value={{ open, selectedId: selected?.id || null }}>
      <TaskDraftProvider key={`${principal?.orgId}:${principal?.id}`}>
        {children}
      </TaskDraftProvider>
      {selected && (
        <TaskPanel
          key={selected.scope + selected.id}
          selected={selected}
          guard={guard}
          close={(message) => {
            setSelected(null);
            if (message) setStatus(message);
          }}
          onMoved={(id) => setSelected({ id, scope: "PROJECT" })}
        />
      )}
      {status && (
        <div role="status" className={flow.confirmation}>
          {status}
        </div>
      )}
    </PanelContext.Provider>
  );
}
function TaskPanel({
  selected,
  guard,
  close: dismiss,
  onMoved,
}: {
  selected: TaskRef;
  guard: React.RefObject<(() => Promise<boolean>) | null>;
  close: (message?: string) => void;
  onMoved: (id: string) => void;
}) {
  const [leaving, setLeaving] = useState(false);
  const exitTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(exitTimer.current), []);
  function close(message?: string) {
    if (leaving || exitTimer.current !== undefined) return;
    if (document.documentElement.dataset.motion !== "full" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dismiss(message);
      return;
    }
    setLeaving(true);
    // Keep the modal and its focus boundary mounted until the slide finishes.
    exitTimer.current = window.setTimeout(() => dismiss(message), 205);
  }
  const [data, setData] = useState<any>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [action, setAction] = useState(selected.target || ""),
    [text, setText] = useState(""),
    [date, setDate] = useState(""),
    [person, setPerson] = useState("");
  const [comment, setComment] = useState(""),
    [check, setCheck] = useState(""),
    [attachment, setAttachment] = useState("");
  const [participants, setParticipants] = useState<any[] | null>(null),
    [files, setFiles] = useState<any[]>([]),
    [projects, setProjects] = useState<
      { id: string; name: string; code: string }[] | null
    >(null),
    [project, setProject] = useState("");
  const panel = useTaskPanel();
  const [copyStatus, setCopyStatus] = useState("");
  const [childDirty, setChildDirty] = useState(false);
  const [planningDirty, setPlanningDirty] = useState(false);
  const [labelsDirty, setLabelsDirty] = useState(false);
  const [details, setDetails] = useState<{
    title: string;
    description: string;
    date: string;
  } | null>(null);
  const [actionDirty, setActionDirty] = useState(false);
  const actionForm = useRef<HTMLFormElement>(null);
  const commentBox = useRef<HTMLTextAreaElement>(null);
  const { principal, readWorkspace } = useSession();
  const feedback = useFeedback();
  const { celebrateTask } = useAppearance();
  const dirty = !!(
    text.trim() ||
    comment.trim() ||
    check.trim() ||
    attachment ||
    project ||
    childDirty ||
    planningDirty ||
    actionDirty ||
    labelsDirty ||
    details
  );
  async function canLeave() {
    return (
      !busy && !leaving &&
      (!dirty || (await feedback.confirm("Discard unsaved task changes?")))
    );
  }
  useEffect(() => {
    guard.current = canLeave;
    return () => {
      guard.current = null;
    };
  });
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function requestClose() {
    if (!(await canLeave())) return false;
    close();
    return true;
  }
  const personal = selected.scope === "PERSONAL";
  const requestId = useRef(0);
  const assignmentLoaded = useRef(false);
  const panelChange = useRef(new Event("workspace:changed"));
  async function load() {
    const n = ++requestId.current;
    try {
      const d = await readWorkspace(
        personal
          ? `/api/workspace?personalTaskId=${encodeURIComponent(selected.id)}`
          : `/api/tasks/${encodeURIComponent(selected.id)}`,
      );
      if (n !== requestId.current) return;
      setData(d);
      setError("");
      if (selected.target && !assignmentLoaded.current) {
        if (selected.target === "ASSIGN" && d.allowedActions?.assign) {
          setPerson(d.task.proposed_assignee_user_id || d.task.assignee_user_id || "");
          setDate(d.task.proposed_due_date || d.task.effective_due_date || "");
        } else if (!personal) {
          const keys: Record<string,string> = {FOLLOW_UP:"followUp", CHANGE_DEADLINE:"deadline",WITHDRAW_REQUEST:"withdrawRequest"};
          if (!d.allowedActions?.[keys[selected.target] || selected.target.toLowerCase()]) setAction("");
        }
        assignmentLoaded.current = true;
      }
      if (personal && d.task.status !== "PROMOTED") {
        const result = await readWorkspace("/api/my-tasks?scope=MY_WORK");
        if (n === requestId.current) setProjects(result.internalProjects || []);
      } else if (d.allowedActions?.edit) {
        await Promise.all([
          d.allowedActions.assign &&
            readWorkspace(
              `/api/projects/${d.task.project_id}/participants`,
            ).then((p) => {
              if (n !== requestId.current) return;
              setParticipants(
                (p.participants || []).filter((m: any) =>
                  m.roles?.some((r: string) =>
                    ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r),
                  ),
                ),
              );
            }),
          readWorkspace(`/api/projects/${d.task.project_id}/files`).then(
            (f) => {
              if (n === requestId.current) setFiles(f.files || []);
            },
          ),
        ]);
      }
    } catch (e: any) {
      if (n === requestId.current) setError(e.message);
    }
  }
  useEffect(() => {
    load();
    const refresh = (event: Event) => {
      if (event !== panelChange.current) void load();
    };
    window.addEventListener("workspace:changed", refresh);
    return () => {
      window.removeEventListener("workspace:changed", refresh);
      requestId.current++;
    };
  }, []);
  async function mutate(url: string, payload: any) {
    setBusy(true);
    setError("");
    try {
      const result = await readResponse(
        await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
      if (
        payload.action === "COMPLETE" ||
        payload.patch?.status === "COMPLETED"
      ) {
        const id = payload.personalTaskId || url.split("/").pop();
        const completed =
          id === data.task.id
            ? data.task
            : data.subtasks?.find((item: any) => item.id === id);
        if (completed && completed.status !== "COMPLETED")
          celebrateTask({
            id: completed.id,
            title: completed.title,
            scope: selected.scope,
          });
      }
      window.dispatchEvent(panelChange.current);
      if (result.projectTaskId && payload.action === "promote")
        onMoved(result.projectTaskId);
      else if (url !== "/api/tasks/trash" && !["CANCEL", "WITHDRAW_REQUEST"].includes(payload.action))
        await load();
      return true;
    } catch (e: any) {
      await load();
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const t = data?.task;
  const allowed = data?.allowedActions || {};
  const pending = t?.status === "PENDING_ASSIGNMENT";
  const remindedToday = pending && data?.events?.some((event: any) =>
    event.event_type === "TASK_FOLLOWED_UP" &&
    businessDateISO(new Date(event.created_at)) === businessDateISO(),
  );
  const canFollowUp = pending && allowed.followUp && !remindedToday;
  const openChildren = data?.subtasks?.some((child:any) => !["COMPLETED","CANCELLED"].includes(child.status));
  const canWithdraw = pending && allowed.withdrawRequest && !openChildren;
  const due = t?.effective_due_date || t?.due_date;
  const writable = personal ? t?.status !== "PROMOTED" : allowed.edit;
  const options =
    personal && !writable
      ? []
      : personal
        ? [
            ["TODO", "To do"],
            ["IN_PROGRESS", "In progress"],
            ["BLOCKED", "Blocked"],
            ["COMPLETED", "Complete"],
            ["CANCELLED", "Cancel task"],
          ]
        : [
            ...(canFollowUp ? [["FOLLOW_UP", "Follow up"]] : []),
            ...(canWithdraw ? [["WITHDRAW_REQUEST", "Withdraw request"]] : []),
            ...(allowed.start ? [["START", "Start work"]] : []),
            ...(allowed.complete ? [["COMPLETE", "Complete task"]] : []),
            ...(allowed.block ? [["BLOCK", "Block task"]] : []),
            ...(allowed.reopen ? [["REOPEN", "Reopen task"]] : []),
            ...(allowed.assign ? [["ASSIGN", "Assign task"]] : []),
            ...(allowed.deadline
              ? [["CHANGE_DEADLINE", "Change deadline"]]
              : []),
            ...(allowed.cancel ? [["CANCEL", "Cancel task"]] : []),
          ];
  function editDetails(field: "title" | "description" | "date", value: string) {
    const original = {
      title: t.title,
      description: t.description || "",
      date: t.due_date || "",
    };
    const next = { ...(details || original), [field]: value };
    setDetails(
      next.title === original.title &&
        next.description === original.description &&
        next.date === original.date
        ? null
        : next,
    );
  }
  async function selectAction(next: string) {
    if (busy) return false;
    if (action === next) return true;
    if (
      (actionDirty || text.trim()) &&
      !(await feedback.confirm("Discard unsaved changes to this action?"))
    )
      return false;
    setText("");
    setAction(next);
    setActionDirty(false);
    if (next === "ASSIGN") {
      setPerson(t.proposed_assignee_user_id || t.assignee_user_id || "");
      setDate(t.proposed_due_date || t.effective_due_date || "");
    } else
      setDate(next === "CHANGE_DEADLINE" ? t.effective_due_date || "" : "");
    return true;
  }
  const complete = personal ? "COMPLETED" : "COMPLETE";
  const canComplete = !pending && !["COMPLETED", "CANCELLED"].includes(t?.status)
    && options.some(([id]) => id === complete);
  async function reviewCompletion() {
    if (!canComplete || !(await selectAction(complete))) return;
    // Keep the canonical form, optional note and revision check. Only Save
    // change submits the selected transition.
    requestAnimationFrame(() => {
      actionForm.current?.focus({ preventScroll: true });
      actionForm.current?.scrollIntoView({ block: "center" });
    });
  }
  async function saveAction(e: React.FormEvent) {
    e.preventDefault();
    if (busy || leaving || !options.some(([id]) => id === action)) return;
    if (action === "WITHDRAW_REQUEST" && !await feedback.confirm(
      "Withdraw this request? It will move to Cancelled. The team can still see its history.",
    )) return;
    const endsTask = ["WITHDRAW_REQUEST", "CANCEL", "CANCELLED", "COMPLETE", "COMPLETED"].includes(
      action,
    );
    if (
      endsTask &&
      childDirty &&
      !(await feedback.confirm(
        "Discard the unfinished subtask draft and continue?",
      ))
    )
      return;
    if (
      ["CANCEL", "WITHDRAW_REQUEST"].includes(action) &&
      (comment || check || attachment || labelsDirty || planningDirty) &&
      !(await feedback.confirm(
        "Continue and discard other unsaved changes?",
      ))
    )
      return;
    const ok = personal
      ? await mutate("/api/my-tasks", {
          action: "update",
          personalTaskId: t.id,
          patch: { status: action, expectedRevision: t.revision },
        })
      : await mutate(`/api/tasks/${t.id}`, {
          action,
          expectedRevision: t.revision,
          reason: text,
          completionNote: text,
          category: "CORRECTION_DEFECT",
          assigneeUserId: person,
          dueDate: date,
        });
    if (ok) {
      if (endsTask) setChildDirty(false);
      if (action === "CANCEL" || action === "WITHDRAW_REQUEST") {
        close(action === "CANCEL" ? "Task cancelled. Its history is saved." : "Request withdrawn. Its history is saved in Cancelled.");
        return;
      }
      setAction("");
      setActionDirty(false);
      setText("");
    }
  }
  async function add(kind: "comment" | "checklist", value: string) {
    if (!value.trim()) return;
    const ok = await mutate(
      personal ? "/api/workspace" : `/api/tasks/${t.id}`,
      personal
        ? { action: kind, personalTaskId: t.id, text: value }
        : {
            action: kind === "comment" ? "ADD_COMMENT" : "ADD_CHECKLIST",
            commentText: value,
            label: value,
            title: value,
            attachmentFileId: attachment || undefined,
          },
    );
    if (ok) {
      if (kind === "comment") {
        setComment("");
        setAttachment("");
      } else setCheck("");
    }
  }
  return (
    <Dialog title={t?.title || "Task details"} onClose={requestClose} side
      className={[
        drawer.panel,
        leaving && drawer.exiting,
        t?.title?.length > 48 && drawer.longTitle,
      ].filter(Boolean).join(" ")}>
      {!data ? (
        error ? (
          <ErrorState
            message={error}
            retry={() => {
              setError("");
              load();
            }}
          />
        ) : (
          <LoadingState label="Opening task…" variant="detail" />
        )
      ) : (
        <div className={`${styles.detail} ${flow.inspector} ${drawer.content}`}>
          <div className={`${flow.context} ${drawer.tools}`}>
            {t.parent_task_id && (
              <button
                className={styles.parentBack}
                onClick={() =>
                  panel.open({ id: t.parent_task_id, scope: selected.scope })
                }
              >
                <ArrowLeft size={14} aria-hidden="true" /> Back to parent task
              </button>
            )}
            {!personal && t.project_name && (
              <span className={`${flow.location} ${drawer.project}`}>
                <FolderOpen size={16} aria-hidden="true" />
                <span>Project</span>
                <strong>{t.project_name}</strong>
                {t.project_code && <span>{t.project_code}</span>}
              </span>
            )}
            {personal && writable && (
              <span className={flow.privacy}>
                <LockKeyhole size={14} aria-hidden="true" />
                Only you can see this task
              </span>
            )}
            {personal && t.status === "PROMOTED" && (
              <span className={flow.location}>
                Moved to a project. Your original notes stay private.
                {t.promoted_project_task_id && (
                  <Button
                    secondary
                    onClick={() =>
                      panel.open({
                        id: t.promoted_project_task_id,
                        scope: "PROJECT",
                      })
                    }
                  >
                    Open shared task
                  </Button>
                )}
              </span>
            )}
            {canComplete && (
              <button type="button" className={drawer.complete} disabled={busy} onClick={reviewCompletion}>
                <CircleCheck size={18} aria-hidden />
                Mark complete
              </button>
            )}
            {writable && (
              <button
                type="button"
                className={drawer.comment}
                disabled={busy}
                onClick={() => {
                  commentBox.current?.focus({ preventScroll: true });
                  commentBox.current?.scrollIntoView({block: "center"});
                }}
              >
                <MessageCircle size={17} aria-hidden />
                Comment
              </button>
            )}
            {(personal
              ? t.status !== "PROMOTED"
              : t.project_id || allowed.trash) && (
              <ToolPopover
                label="Task actions"
                icon={<Ellipsis size={16} aria-hidden="true" />}
                onOpenChange={() => setCopyStatus("")}
              >
                <div className={flow.actionMenu}>
                  {(personal || t.project_id) && (
                    <button
                      type="button"
                      onClick={async () => {
                        const url = new URL(
                          personal
                            ? "/waiting"
                            : "/projects/" +
                              encodeURIComponent(t.project_id) +
                              "/tasks",
                          window.location.origin,
                        );
                        url.searchParams.set(
                          personal ? "personalTaskId" : "taskId",
                          selected.id,
                        );
                        try {
                          await navigator.clipboard.writeText(url.href);
                          setCopyStatus(
                            personal
                              ? "Link copied. This task stays private."
                              : "Link copied. Project access is still required.",
                          );
                        } catch {
                          setCopyStatus(
                            "Your browser blocked clipboard access.",
                          );
                        }
                      }}
                    >
                      <Link2 size={15} aria-hidden="true" />
                      Copy task link
                    </button>
                  )}
                  {(personal || allowed.trash) && (
                    <button
                      type="button"
                      className={flow.trash}
                      disabled={busy}
                      onClick={async () => {
                        if (
                          !(await canLeave()) ||
                          !(await feedback.confirm(
                            `Move this task${data.subtasks?.length ? ` and ${data.subtasks.length} subtasks` : ""} to Trash? You can restore it later.`,
                          ))
                        )
                          return;
                        if (
                          await mutate("/api/tasks/trash", {
                            id: t.id,
                            scope: selected.scope,
                            expectedRevision: t.revision,
                          })
                        )
                          close();
                      }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      Move to Trash
                    </button>
                  )}
                  {copyStatus && <p role="status">{copyStatus}</p>}
                </div>
              </ToolPopover>
            )}
          </div>
          {personal && writable && (
            <form
              className={flow.destination}
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy || !projects?.some((p) => p.id === project)) return;
                if (
                  (comment ||
                    check ||
                    details ||
                    labelsDirty ||
                    childDirty ||
                    actionDirty ||
                    text.trim()) &&
                  !(await feedback.confirm(
                    "Discard unsaved edits and move the saved task to this project?",
                  ))
                )
                  return;
                await mutate("/api/my-tasks", {
                  action: "promote",
                  personalTaskId: t.id,
                  expectedRevision: t.revision,
                  projectId: project,
                });
              }}
            >
              <label>
                Project
                <StudioSelect
                  aria-label="Target project"
                  disabled={busy || !projects?.length}
                  value={project}
                  onChange={(e) => setProject(e.target.value)}
                >
                  <option value="">
                    {!projects
                      ? error
                        ? "Projects unavailable"
                        : "Loading projects…"
                      : projects.length
                        ? "Private · Choose a project to share"
                        : "Private · No available projects"}
                  </option>
                  {projects?.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name} · {p.code}
                    </option>
                  ))}
                </StudioSelect>
              </label>
              {!projects && error && (
                <Button secondary type="button" disabled={busy} onClick={load}>
                  Retry projects
                </Button>
              )}
              {project && projects?.some((p) => p.id === project) && (
                <>
                  <Button type="submit" disabled={busy}>
                    Move to project
                  </Button>
                  <p>
                    {["COMPLETED", "CANCELLED"].includes(t.status) &&
                      "Creates an open task for the team. "}
                    Shares the saved title, description, priority and date with
                    the project team. Comments, labels, checklist and subtasks
                    stay private.{" "}
                    {hasCapability(principal, "MANAGER", project)
                      ? "You can assign the task after moving it."
                      : "A manager confirms the person and date."}
                  </p>
                </>
              )}
            </form>
          )}
          {pending ? (
            <section className={drawer.request} aria-label="Assignment request">
              <h3><Clock3 size={16} aria-hidden="true" />
                {allowed.assign ? "Confirm owner and deadline" : "Awaiting assignment"}
              </h3>
              <p>{assignmentLine({
                status: t.status,
                managerName: t.manager_name,
                proposedAssigneeName: t.proposed_assignee_name,
                proposedDueDate: t.proposed_due_date,
                dueDate: due,
              })}</p>
              <small>{t.proposed_due_date && t.proposed_due_date < businessDateISO()
                ? "The requested date has passed. "
                : ""}
                {allowed.assign
                  ? "Choose an owner and date to add this task to the schedule."
                  : "Work can start once a project manager confirms the assignment."}</small>
              {remindedToday && <p role="status">A reminder was added to the manager’s Inbox today.</p>}
              <div className={drawer.decisions}>
                {allowed.assign && action !== "ASSIGN" &&
                  <Button type="button" disabled={busy} onClick={() => selectAction("ASSIGN")}>Review assignment</Button>}
                {canFollowUp && action !== "FOLLOW_UP" &&
                  <Button type="button" disabled={busy} onClick={() => selectAction("FOLLOW_UP")}>Follow up</Button>}
                {canWithdraw && action !== "WITHDRAW_REQUEST" &&
                  <Button secondary type="button" disabled={busy} onClick={() => selectAction("WITHDRAW_REQUEST")}>Withdraw request</Button>}
              </div>
              {allowed.withdrawRequest && openChildren && <small>Finish or cancel open subtasks before withdrawing this request.</small>}
            </section>
          ) : (
            <dl className={`${styles.facts} ${flow.meta} ${drawer.facts}`}>
              {!personal && (
                <div>
                  <dt><UserRound size={16} aria-hidden />Assignee</dt>
                  <dd>{t.assignee_name || "No owner"}</dd>
                </div>
              )}
              <div>
                <dt><CalendarDays size={16} aria-hidden />Due date</dt>
                <dd>{due ? formatBusinessDate(due) : "No date"}</dd>
              </div>
              <div>
                <dt>
                  {t.status === "COMPLETED" ? <CircleCheck size={16} aria-hidden /> : <Circle size={15} aria-hidden />}
                  Status
                </dt>
                <dd>
                  {t.status === "TODO"
                    ? "To do"
                    : t.status
                        .replaceAll("_", " ")
                        .toLowerCase()
                        .replace(/^./, (c: string) => c.toUpperCase())}
                </dd>
              </div>
              <div>
                <dt data-level={t.priority}><Flag size={15} aria-hidden />Priority</dt>
                <dd>{t.priority?.toLowerCase() || "medium"}</dd>
              </div>
            </dl>
          )}
          {t.description && <p className={flow.description}>{t.description}</p>}
          <StudioTaskControls
            id={selected.id}
            scope={selected.scope}
            editable={
              personal ? writable : !!allowed.assign || !!allowed.reopen
            }
            stored={t.studio_labels}
            onDirty={setLabelsDirty}
          />
          {pending && t.priority && (
            <span className={flow.priority} data-priority={t.priority}>
              {t.priority.toLowerCase()} priority
            </span>
          )}
          {error && (
            <div role="alert" className={styles.error}>
              {error}
              <p>
                Your draft is kept. Review the task details before retrying.
              </p>
            </div>
          )}
          {options.length > 0 && (!pending || allowed.assign || action) && (
            <form onSubmit={saveAction} ref={actionForm} tabIndex={-1} className={`${styles.stack} ${drawer.action}`}>
              {(!pending || allowed.assign) && <Field label="Move to or update">
                <StudioSelect
                  disabled={busy}
                  value={action}
                  onChange={(e) => selectAction(e.target.value)}
                  required
                >
                  <option value="">Choose an action…</option>
                  {options.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </StudioSelect>
              </Field>}
              {action && options.some(([id]) => id === action) && (
                <>
                  {action === "FOLLOW_UP" && <p className={drawer.hint}>
                    Add a reminder to {t.manager_name || "the project manager"}’s Inbox to confirm the owner and deadline. You can send one reminder per day.
                  </p>}
                  {!personal &&
                    [
                      "COMPLETE",
                      "BLOCK",
                      "REOPEN",
                      "CHANGE_DEADLINE",
                      "WITHDRAW_REQUEST",
                      "CANCEL",
                    ].includes(action) && (
                      <Field
                        label={
                          action === "COMPLETE"
                            ? "Completion note (optional)"
                            : action === "WITHDRAW_REQUEST" ? "Reason for withdrawal" : "Reason"
                        }
                      >
                        <textarea
                          disabled={busy}
                          value={text}
                          onChange={(e) => setText(e.target.value)}
                          required={action !== "COMPLETE"}
                          maxLength={["CANCEL","WITHDRAW_REQUEST"].includes(action) ? 1000 : undefined}
                          rows={2}
                        />
                      </Field>
                    )}
                  {!personal &&
                    action === "ASSIGN" &&
                    !participants &&
                    (error ? (
                      <Button type="button" secondary onClick={load}>
                        Retry people
                      </Button>
                    ) : (
                      <LoadingState label="Loading people…" variant="detail" />
                    ))}
                  {!personal && action === "ASSIGN" && participants && (
                    <Field label="Assign to">
                      <StudioSelect
                        required
                        disabled={busy}
                        value={person}
                        onChange={(e) => {
                          setPerson(e.target.value);
                          setActionDirty(true);
                        }}
                      >
                        <option value="">
                          {participants.length
                            ? "Choose person"
                            : "No eligible people"}
                        </option>
                        {participants.map((p) => (
                          <option value={p.id} key={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </StudioSelect>
                    </Field>
                  )}
                  {!personal &&
                    ["ASSIGN", "CHANGE_DEADLINE"].includes(action) && (
                      <Field label="Due date">
                        <StudioDate
                          type="date"
                          required
                          disabled={busy}
                          value={date}
                          onValueChange={(dateValue) => {
                            setDate(dateValue);
                            setActionDirty(true);
                          }}
                        />
                      </Field>
                    )}
                  <Button
                    type="submit"
                    disabled={
                      busy ||
                      (["CANCEL","WITHDRAW_REQUEST"].includes(action) && !text.trim()) ||
                      (action === "ASSIGN" &&
                        !participants?.some((p) => p.id === person))
                    }
                  >
                    {busy
                      ? "Saving…"
                      : action === "FOLLOW_UP" ? "Send reminder"
                      : action === "WITHDRAW_REQUEST" ? "Withdraw request"
                      : action === "CANCEL" || action === "CANCELLED"
                        ? "Cancel task"
                        : "Save change"}
                  </Button>
                  {pending && !allowed.assign &&
                    <Button secondary type="button" disabled={busy} onClick={() => selectAction("")}>Back</Button>}
                </>
              )}
            </form>
          )}
          {!personal && canReadInternalNotes(principal, t.project_id) && (
            <TaskPlanningPanel
              projectId={t.project_id}
              taskId={t.id}
              onChanged={load}
              onNavigate={requestClose}
              onDirty={setPlanningDirty}
            />
          )}
          {personal && writable && (
            <details>
              <summary>Edit details</summary>
              <form
                className={styles.stack}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!details) return;
                  const saved = await mutate("/api/my-tasks", {
                    action: "update",
                    personalTaskId: t.id,
                    patch: {
                      title: details.title,
                      description: details.description,
                      dueDate: details.date || null,
                      expectedRevision: t.revision,
                    },
                  });
                  if (saved) setDetails(null);
                }}
              >
                <Field label="Task name">
                  <input
                    name="title"
                    disabled={busy}
                    value={details?.title ?? t.title}
                    onChange={(e) => editDetails("title", e.target.value)}
                    required
                    maxLength={300}
                  />
                </Field>
                <Field label="Description">
                  <textarea
                    name="description"
                    disabled={busy}
                    value={details?.description ?? t.description ?? ""}
                    onChange={(e) => editDetails("description", e.target.value)}
                  />
                </Field>
                <Field label="Due date">
                  <StudioDate
                    name="date"
                    type="date"
                    disabled={busy}
                    value={details?.date ?? t.due_date ?? ""}
                    onValueChange={(dateValue) => editDetails("date", dateValue)}
                  />
                </Field>
                <Button disabled={busy || !details}>Save details</Button>
              </form>
            </details>
          )}
          {(writable || !!data.checklists?.length) && (
            <details
              className={flow.checklist}
              open={!!data.checklists?.length || !!check}
            >
              <summary>Checklist</summary>
              <div className={styles.stack}>
                {(data.checklists || []).map((c: any) => (
                  <label className={styles.check} key={c.id}>
                    <input
                      type="checkbox"
                      checked={!!c.is_completed}
                      disabled={busy || !writable}
                      onChange={(e) =>
                        mutate(
                          personal ? "/api/workspace" : `/api/tasks/${t.id}`,
                          personal
                            ? {
                                action: "toggle",
                                personalTaskId: t.id,
                                itemId: c.id,
                                completed: e.target.checked,
                              }
                            : {
                                action: "TOGGLE_CHECKLIST",
                                itemId: c.id,
                                isCompleted: e.target.checked,
                              },
                        )
                      }
                    />
                    <span>{c.label}</span>
                  </label>
                ))}
                {writable && (
                  <form
                    className={styles.inline}
                    onSubmit={(e) => {
                      e.preventDefault();
                      add("checklist", check);
                    }}
                  >
                    <input
                      aria-label="New checklist item"
                      placeholder="Add checklist item"
                      disabled={busy}
                      value={check}
                      onChange={(e) => setCheck(e.target.value)}
                      maxLength={300}
                    />
                    <Button secondary disabled={busy || !check.trim()}>
                      Add
                    </Button>
                  </form>
                )}
              </div>
            </details>
          )}
          {!t.parent_task_id &&
            (!!data.subtasks?.length ||
              (writable && !["COMPLETED", "CANCELLED"].includes(t.status))) && (
              <section className={styles.stack}>
                <h3>Subtasks</h3>
                {!!data.subtasks?.length && (
                  <small>
                    {
                      data.subtasks.filter((c: any) => c.status === "COMPLETED")
                        .length
                    }{" "}
                    of {data.subtasks.length} complete
                  </small>
                )}
                {data.subtasks?.map((c: any) => (
                  <div key={c.id} className={styles.subtaskRow}>
                    <button
                      className={`${styles.completeCircle} ${flow.complete}`}
                      aria-label={`Complete ${c.title}`}
                      disabled={
                        busy ||
                        !writable ||
                        c.status === "COMPLETED" ||
                        c.status === "CANCELLED" ||
                        !(personal || c.allowedActions?.complete)
                      }
                      onClick={() =>
                        mutate(
                          personal ? "/api/my-tasks" : `/api/tasks/${c.id}`,
                          personal
                            ? {
                                action: "update",
                                personalTaskId: c.id,
                                patch: {
                                  status: "COMPLETED",
                                  expectedRevision: c.revision,
                                },
                              }
                            : {
                                action: "COMPLETE",
                                expectedRevision: c.revision,
                              },
                        )
                      }
                    >
                      {c.status === "COMPLETED" ? (
                        <CircleCheck size={18} />
                      ) : c.status === "PENDING_ASSIGNMENT" ? (
                        <Clock3 size={18} />
                      ) : (
                        <Circle size={18} />
                      )}
                    </button>
                    <TaskLink
                      href={
                        personal
                          ? `/waiting?personalTaskId=${c.id}`
                          : `/projects/${t.project_id}/tasks?taskId=${c.id}`
                      }
                    >
                      {c.title}
                    </TaskLink>
                    <small>
                      {personal
                        ? "You"
                        : c.assignee_name ||
                          (c.proposed_assignee_name
                            ? `${c.proposed_assignee_name} · requested`
                            : "No person selected")}{" "}
                      ·{" "}
                      {c.effective_due_date || c.due_date
                        ? formatBusinessDate(c.effective_due_date || c.due_date)
                        : c.proposed_due_date
                          ? formatBusinessDate(c.proposed_due_date) +
                            " · requested"
                          : "No date"}
                    </small>
                  </div>
                ))}
                {!t.parent_task_id &&
                  writable &&
                  !["COMPLETED", "CANCELLED"].includes(t.status) && (
                    <TaskComposer
                      projectId={personal ? undefined : t.project_id}
                      parentTaskId={t.id}
                      onDirty={setChildDirty}
                      defaultAssignee={t.assignee_user_id}
                      onCreated={() => load()}
                    />
                  )}
              </section>
            )}
          {(writable || !!data.comments?.length) && (
            <section className={styles.stack}>
              <h3>Comments</h3>
              {data.comments?.map((c: any) => (
                <article key={c.id} className={styles.comment}>
                  <strong>{c.author_name || "You"}</strong>
                  <p>{c.comment_text || c.body_text}</p>
                  {c.attachment_file_id && (
                    <Link href={`/api/files/${c.attachment_file_id}/download`}>
                      {c.attachment_name || "Attachment"}
                    </Link>
                  )}
                  <small className={styles.muted}>
                    {formatBusinessTimestamp(c.created_at)}
                  </small>
                </article>
              ))}
              {writable && (
                <form
                  className={styles.stack}
                  onSubmit={(e) => {
                    e.preventDefault();
                    add("comment", comment);
                  }}
                >
                  <textarea
                    ref={commentBox}
                    aria-label="Comment"
                    placeholder="Write a comment…"
                    disabled={busy}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    maxLength={5000}
                    rows={3}
                  />
                  {!personal && files.length > 0 && (
                    <details>
                      <summary>Attach a project file</summary>
                      <StudioSelect
                        aria-label="Comment attachment"
                        disabled={busy}
                        value={attachment}
                        onChange={(e) => setAttachment(e.target.value)}
                      >
                        <option value="">No attachment</option>
                        {files.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.file_name}
                          </option>
                        ))}
                      </StudioSelect>
                    </details>
                  )}
                  <Button secondary disabled={busy || !comment.trim()}>
                    Add comment
                  </Button>
                </form>
              )}
            </section>
          )}
          {!personal && (
            <details>
              <summary>Activity history</summary>
              <div className={styles.stack}>
                {data.events?.map((e: any) => (
                  <p key={e.id}>
                    <strong>{e.actor_name}</strong>{" "}
                    {e.event_type
                      .replaceAll("TASK_", "")
                      .replaceAll("_", " ")
                      .toLowerCase()}
                    <br />
                    <small>
                      {e.reason} · {formatBusinessTimestamp(e.created_at)}
                    </small>
                  </p>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </Dialog>
  );
}
