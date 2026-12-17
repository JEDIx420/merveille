"use client";
import { currentStage, type ProjectStage } from "@/shared/project-onboarding";
import { TaskComposer } from "./task-composer";
import { Dialog, useFeedback } from "@/components/ui";
import { StudioDate } from "@/components/ui/studio-date";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  ArrowRight,
  CalendarClock,
  ChevronDown,
  Diamond,
  GitBranch,
  Link2,
  X,
} from "lucide-react";
import { Button, ErrorState, LoadingState, readResponse } from "@/components/ui";
import { formatBusinessDate, businessDateISO } from "@/shared/config";
import { useSession } from "@/components/session";
import { TaskLink, useTaskPanel } from "./task-panel";
import { StudioSelect } from "./view-controls";
import styles from "./task-planning.module.css";
import { confirmed, schedule, timeScale, type Plan, type PlanTask } from "./task-planning.model";
function usePlanning(projectId: string) {
  const { readWorkspace } = useSession();
  const requestId = useRef(0);
  const [data, setData] = useState<Plan | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const request = ++requestId.current;
    try {
      const d = await readWorkspace(`/api/projects/${projectId}/planning`);
      if (request !== requestId.current) return;
      setData(d);
      setError("");
    } catch (e: any) {
      if (request === requestId.current) setError(e.message);
    }
  }, [projectId, readWorkspace]);
  useEffect(() => {
    setData(null);
    setError("");
    void load();
    const refresh = () => {
      void load();
    };
    window.addEventListener("workspace:changed", refresh);
    return () => {
      requestId.current++;
      window.removeEventListener("workspace:changed", refresh);
    };
  }, [load]);
  async function save(body: any) {
    setBusy(true);
    setError("");
    try {
      await fetch(`/api/projects/${projectId}/planning`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then(readResponse);
      await load();
      window.dispatchEvent(new Event("workspace:changed"));
      return true;
    } catch (e: any) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { data, error, busy, load, save };
}
function StagePicker({
  task,
  stages,
  busy,
  change,
  label = "Project stage",
}: {
  task: PlanTask;
  stages: ProjectStage[];
  busy: boolean;
  change: (id: string | null) => void;
  label?: string;
}) {
  return (
    <StudioSelect
      aria-label={label}
      value={task.stage_id || ""}
      disabled={busy}
      onChange={(e) => change(e.target.value || null)}
    >
      <option value="">No stage</option>
      {stages.map((s) => (
        <option key={s.id} value={s.id} disabled={s.status === "COMPLETED"}>
          {s.name}
        </option>
      ))}
    </StudioSelect>
  );
}

export function TaskPlanningPanel({
  projectId,
  taskId,
  onChanged,
  onNavigate,
  onDirty,
}: {
  projectId: string;
  taskId: string;
  onDirty?: (dirty: boolean) => void;
  onChanged?: () => void;
  onNavigate?: () => boolean | Promise<boolean>;
}) {
  const router = useRouter();
  const { data, error, busy, load, save } = usePlanning(projectId),
    [selected, setSelected] = useState(""),
    [startDraft, setStart] = useState<string | null>(null),
    [milestoneDraft, setMilestone] = useState<boolean | null>(null),
    [message, setMessage] = useState("");
  const task = data?.tasks.find((t) => t.id === taskId);
  const start = startDraft ?? task?.planned_start_date ?? "";
  const milestone = milestoneDraft ?? !!task?.is_milestone;
  const dirty =
    !!task &&
    (!!selected || start !== (task.planned_start_date || "") || milestone !== !!task.is_milestone);
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  if (!data)
    return error ? (
      <ErrorState message={error} retry={load} />
    ) : (
      <LoadingState label="Loading task planning…" variant="detail" />
    );
  if (!task)
    return <p className={styles.muted}>Open the project Timeline to inspect planning for this task.</p>;
  const before = data.dependencies.filter((d) => d.task_id === taskId),
    after = schedule(data).after.get(taskId) || [];
  const editable = !data.archived && data.canManage && !["COMPLETED", "CANCELLED"].includes(task.status);
  const update = async (body: any) => {
    setMessage("");
    if (await save({ taskId, expectedRevision: task.revision, ...body })) {
      setMessage("Planning updated.");
      if (body.action === "SET_PLAN") {
        setStart(null);
        setMilestone(null);
      }
      onChanged?.();
    }
    if (body.action === "ADD_DEPENDENCY") setSelected("");
  };
  return (
    <section className={styles.panel} aria-label="Task dependencies and milestone">
      <div className={styles.heading}>
        <h3>
          <GitBranch size={17} aria-hidden="true" />
          Dependencies & milestone
        </h3>
        <Link
          href={`/projects/${projectId}/timeline`}
          onClick={async (e) => {
            if (!onNavigate || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
              return;
            e.preventDefault();
            if (await onNavigate()) router.push(`/projects/${projectId}/timeline`);
          }}
        >
          Timeline
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
      {error && <ErrorState message={error} retry={load} />}{" "}
      {message && (
        <p className={styles.success} role="status">
          {message}
        </p>
      )}
      <p className={styles.muted}>
        {task.waiting_count > 0
          ? `Start and Complete are unavailable: ${task.waiting_count} prerequisite ${task.waiting_count === 1 ? "task is" : "tasks are"} unfinished. `
          : ""}
        {before.some((d) => d.predecessor_trashed || d.predecessor_status === "CANCELLED")
          ? "A manager needs to review cancelled or removed links."
          : ""}
      </p>
      {!!data.stages?.length && (
        <div className={styles.relationship}>
          <strong>Project stage</strong>
          {editable ? (
            <StagePicker
              task={task}
              stages={data.stages}
              busy={busy}
              change={(stageId) => void update({ action: "SET_STAGE", stageId })}
            />
          ) : (
            <span>{data.stages.find((s) => s.id === task.stage_id)?.name || "No stage"}</span>
          )}
        </div>
      )}
      <div className={styles.relationship}>
        <strong>Waiting for</strong>
        {before.length ? (
          before.map((d) => (
            <div className={styles.linkRow} key={d.id}>
              <Link2 size={14} aria-hidden="true" />
              {d.predecessor_trashed ? (
                <span>Removed prerequisite</span>
              ) : (
                <TaskLink href={`/projects/${projectId}/tasks?taskId=${d.depends_on_task_id}`}>
                  {d.predecessor_title}
                </TaskLink>
              )}
              <span className={styles.state}>
                {d.predecessor_trashed
                  ? "Review link"
                  : d.predecessor_status === "COMPLETED"
                    ? "Complete"
                    : "Not complete"}
              </span>
              {editable && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Remove prerequisite ${d.predecessor_title}`}
                  onClick={() =>
                    update({ action: "REMOVE_DEPENDENCY", predecessorId: d.depends_on_task_id })
                  }
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          ))
        ) : (
          <p className={styles.muted}>No prerequisites.</p>
        )}
      </div>
      {!!after.length && (
        <div className={styles.relationship}>
          <strong>Finishing this unblocks</strong>
          {after.map((d) => (
            <TaskLink key={d.id} href={`/projects/${projectId}/tasks?taskId=${d.task_id}`}>
              {d.task_title}
              <ArrowUpRight size={14} aria-hidden="true" />
            </TaskLink>
          ))}
        </div>
      )}
      {editable && (
        <form
          className={styles.add}
          onSubmit={(e) => {
            e.preventDefault();
            void update({ action: "ADD_DEPENDENCY", predecessorId: selected });
          }}
        >
          <StudioSelect
            aria-label="Prerequisite task"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            disabled={busy}
          >
            <option value="">Choose a prerequisite…</option>
            {data.tasks
              .filter(
                (t) =>
                  t.id !== taskId &&
                  t.status !== "CANCELLED" &&
                  !before.some((d) => d.depends_on_task_id === t.id),
              )
              .map((t) => (
                <option value={t.id} key={t.id}>
                  {t.title}
                </option>
              ))}
          </StudioSelect>
          <Button secondary disabled={busy || !selected}>
            Add prerequisite
          </Button>
        </form>
      )}
      {editable ? (
        <form
          className={styles.planForm}
          onSubmit={(e) => {
            e.preventDefault();
            void update({
              action: "SET_PLAN",
              startDate: milestone ? null : start || null,
              isMilestone: milestone,
            });
          }}
        >
          <label>
            Planned start
            <StudioDate
              aria-label="Planned task start"
              type="date"
              value={start}
              disabled={busy || milestone}
              onValueChange={setStart}
            />
          </label>
          <label className={styles.check}>
            <input
              aria-label="Mark task as milestone"
              type="checkbox"
              checked={milestone}
              disabled={busy}
              onChange={(e) => setMilestone(e.target.checked)}
            />
            <Diamond size={15} aria-hidden="true" />
            Milestone
          </label>
          <Button secondary disabled={busy}>
            Save planning
          </Button>
          <small>Official assignment and deadline remain separate manager actions.</small>
        </form>
      ) : (
        <p className={styles.muted}>
          {task.is_milestone ? "◆ Project milestone. " : ""}
          {task.planned_start_date
            ? `Planned start ${formatBusinessDate(task.planned_start_date)}. `
            : ""}
          {data.archived
            ? "Archived planning is read-only."
            : "The project manager controls dependencies, starts and milestones."}
        </p>
      )}
    </section>
  );
}

type Graph = ReturnType<typeof schedule>;
type Scale = ReturnType<typeof timeScale>;
function Track({ scale, task }: { scale: NonNullable<Scale>; task: PlanTask }) {
  const due = confirmed(task)!;
  const start =
    !task.is_milestone && task.planned_start_date && task.planned_start_date < due
      ? task.planned_start_date
      : due;
  const from = scale.pct(start);
  return (
    <div className={styles.track} aria-hidden="true">
      {scale.ticks.map((t) => (
        <i key={t} className={styles.tick} style={{ left: scale.pct(t) + "%" }} />
      ))}
      {scale.today !== null && <i className={styles.today} style={{ left: scale.today + "%" }} />}
      <span
        className={styles.bar}
        data-waiting={!!task.waiting_count}
        data-milestone={!!task.is_milestone}
        data-point={start === due}
        style={{ left: from + "%", width: start === due ? "10px" : `${scale.pct(due) - from}%` }}
      />
    </div>
  );
}

function PlannedRow({
  task,
  graph,
  scale,
  canManage,
}: {
  task: PlanTask;
  graph: Graph;
  scale: Scale;
  canManage: boolean;
}) {
  const panel = useTaskPanel();
  const [expanded, setExpanded] = useState(false);
  const due = confirmed(task);
  const pending = task.status === "PENDING_ASSIGNMENT";
  const prev = graph.before.get(task.id) || [],
    next = graph.after.get(task.id) || [];
  const chain = expanded ? graph.chain(task.id) : [];
  const conflicts = prev.filter((edge) => graph.conflicts.has(edge.id));
  const datesReversed = due && task.planned_start_date && due < task.planned_start_date;
  const jump = (id: string) => panel.open({ id, scope: "PROJECT" });
  return (
    <article className={styles.row}>
      <div className={styles.scheduled} data-dated={!!due}>
        <div>
          <button className={styles.taskTitle} onClick={() => jump(task.id)}>
            {task.is_milestone ? (
              <Diamond size={13} aria-hidden="true" />
            ) : (
              <span className={styles.taskDot} />
            )}
            {task.title}
          </button>
          <div className={styles.lines}>
            {!!task.is_milestone && <strong>Milestone</strong>}
            <span>
              {task.assignee_name ||
                (pending && task.proposed_assignee_name
                  ? task.proposed_assignee_name + " · Requested owner"
                  : "No owner selected")}
            </span>
            {task.planned_start_date && (
              <span>Planned start {formatBusinessDate(task.planned_start_date)}</span>
            )}
            {due ? (
              <span>Due {formatBusinessDate(due)}</span>
            ) : (
              pending &&
              task.proposed_due_date && (
                <span>Requested date {formatBusinessDate(task.proposed_due_date)}</span>
              )
            )}
          </div>
          {!!task.waiting_count && (
            <span className={styles.waiting}>
              Waiting for {task.waiting_count}{" "}
              {task.waiting_count === 1 ? "prerequisite" : "prerequisites"}
            </span>
          )}
        </div>
        {due && scale ? (
          <Track scale={scale} task={task} />
        ) : (
          <div className={styles.unscheduled}>
            <span aria-label={task.title + ": no confirmed schedule"}>Not scheduled</span>
            {pending && canManage ? (
              <button onClick={() => panel.open({ id: task.id, scope: "PROJECT", target: "ASSIGN" })}>
                Review assignment
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            ) : pending ? (
              "Manager to confirm"
            ) : canManage ? (
              "Set a deadline in the task"
            ) : (
              "Manager to schedule"
            )}
          </div>
        )}
      </div>
      {datesReversed && <p className={styles.conflict}>Planned start falls after this deadline.</p>}
      {conflicts.map((edge) => (
        <p key={edge.id} className={styles.conflict}>
          <button onClick={() => jump(edge.depends_on_task_id)}>{edge.predecessor_title}</button> is due{" "}
          {formatBusinessDate(confirmed(graph.byId.get(edge.depends_on_task_id)!)!)}, after this{" "}
          {task.planned_start_date ? "planned start" : "deadline"}.
        </p>
      ))}
      {(prev.length > 0 || next.length > 0) && (
        <div className={styles.inspect}>
          <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <GitBranch size={13} aria-hidden="true" />
            {expanded ? "Hide connections" : "Trace dependencies"}
            <ChevronDown size={14} aria-hidden="true" />
          </button>
          {expanded && (
            <ul>
              {[...chain, ...next].map((edge) => (
                <li key={edge.id}>
                  {edge.predecessor_trashed ? (
                    <span>Removed prerequisite</span>
                  ) : (
                    <button onClick={() => jump(edge.depends_on_task_id)}>
                      {edge.predecessor_title}
                    </button>
                  )}
                  <ArrowRight size={13} aria-label="required before" />
                  <button onClick={() => jump(edge.task_id)}>{edge.task_title}</button>
                  {edge.predecessor_trashed || edge.predecessor_status === "CANCELLED" ? (
                    <span>Manager review needed</span>
                  ) : (
                    graph.conflicts.has(edge.id) && <span>Date conflict</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
}

export function ProjectTimeline({ projectId }: { projectId: string }) {
  const { data, error, load, busy, save } = usePlanning(projectId);
  const [creating, setCreating] = useState<ProjectStage | null>(null);
  const feedback = useFeedback();
  const draft = useRef(false);
  const [result, setResult] = useState("");
  const panel = useTaskPanel();
  const [view, setView] = useState("SCHEDULE");
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") === "stages") setView("STAGES");
  }, [projectId]);
  if (!data)
    return error ? (
      <ErrorState message={error} retry={load} />
    ) : (
      <LoadingState label="Loading project timeline…" variant="chart" />
    );
  const graph = schedule(data);
  const today = businessDateISO();
  const scale = timeScale(graph.open, today);
  const options = [
    ["SCHEDULE", "Schedule"],
    ["STAGES", "By stage"],
    ["DEPENDENCIES", "Dependencies"],
    ["CONFLICTS", "Date conflicts"],
  ];
  const hasConflict = (task: PlanTask) =>
    (graph.before.get(task.id) || []).some((edge) => graph.conflicts.has(edge.id)) ||
    !!(task.planned_start_date && confirmed(task) && task.planned_start_date > confirmed(task)!);
  const conflictCount = graph.open.filter(hasConflict).length;
  const search = query.trim().toLowerCase();
  const stages = data.stages ?? [];
  const current = currentStage(stages, data.currentStage || "");
  const byStage = view === "STAGES";
  const manager = data.canManage && !data.archived;
  const names = new Map(stages.map((s) => [s.id, s.name]));
  const groups = [...stages, null];
  const shown = graph.open.filter(
    (t) =>
      [t.title, t.assignee_name, t.proposed_assignee_name, names.get(t.stage_id || "")]
        .join(" ")
        .toLowerCase()
        .includes(search) &&
      (view === "SCHEDULE" ||
        byStage ||
        (view === "CONFLICTS" ? hasConflict(t) : t.waiting_count > 0 || t.unblocks_count > 0)),
  );
  const scheduled = shown.filter(confirmed),
    undated = shown.filter((t) => !confirmed(t));
  const blockers = shown
    .filter((t) => t.unblocks_count > 0)
    .sort((a, b) => b.unblocks_count - a.unblocks_count);
  const row = (t: PlanTask) => (
    <PlannedRow
      key={t.id}
      task={t}
      graph={graph}
      scale={scale}
      canManage={data.canManage && !data.archived}
    />
  );
  return (
    <section className={styles.timeline} aria-label="Project planning timeline">
      <div className={styles.heading}>
        <h1>Timeline & dependencies</h1>
        <Link href="/help?article=dependencies">
          Planning guide
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </div>
      {error && <ErrorState message={error} retry={load} />}
      <div className={styles.toolbar} data-tour="timeline-stages">
        <div className={styles.tabs} data-tour="schedule-options">
          {options.map(([id, label]) => (
            <button
              key={id}
              aria-pressed={view === id}
              onClick={() => {
                setView(id);
                const url = new URL(window.location.href);
                if (id === "STAGES") url.searchParams.set("view", "stages");
                else url.searchParams.delete("view");
                window.history.replaceState(window.history.state, "", url);
              }}
            >
              {label}
              {id === "CONFLICTS" && conflictCount > 0 && <span>{conflictCount}</span>}
            </button>
          ))}
        </div>
        <input
          aria-label="Search project planning"
          name="plan-search"
          autoComplete="off"
          type="search"
          placeholder="Find a task or person…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {data.archived && <p className={styles.muted}>Archived project. Planning is read-only.</p>}
      {data.truncated && (
        <p className={styles.muted}>
          Showing the first 200 tasks. Open the task list for the full project.
        </p>
      )}
      {byStage && (
        <section className={styles.byStage} aria-label="Tasks by stage">
          <div className={styles.heading}>
            <p className={styles.muted}>
              {current
                ? "Current stage · " + current.name
                : stages.length
                  ? "No current stage"
                  : "No stages yet"}
            </p>
            <Link href={`/projects/${projectId}/overview#project-stages`}>
              {manager ? (stages.length ? "Edit stages" : "Add stages") : "Project stages"}
              <ArrowUpRight size={14} />
            </Link>
          </div>
          {result && (
            <div className={styles.success} role="status">
              {result}
            </div>
          )}
          {groups.map((stage) => {
            const tasks = shown.filter((t) =>
              stage ? t.stage_id === stage.id : !names.has(t.stage_id || ""),
            );
            if (!tasks.length && (!stage || search)) return null;
            const done = stage?.status === "COMPLETED";
            return (
              <section
                key={stage?.id || "unplanned"}
                className={styles.phase}
                data-current={stage?.id === current?.id && !!stage}
                aria-label={stage?.name || "No stage"}
              >
                <header>
                  <h2>
                    <span>{stage?.stage_order || "–"}</span>
                    {stage?.name || "No stage"}
                  </h2>
                  <small>
                    {done ? "Completed · " : stage && stage.id === current?.id ? "Current · " : ""}
                    {tasks.length} open
                  </small>
                  {manager && stage && !done && (
                    <button
                      type="button"
                      aria-label={"Add task to " + stage.name}
                      onClick={() => {
                        draft.current = false;
                        setCreating(stage);
                      }}
                    >
                      + Add task
                    </button>
                  )}
                </header>
                {tasks.length > 0 && scale && tasks.some(confirmed) && (
                  <div className={styles.axis}>
                    <span />
                    <div>
                      <span>{formatBusinessDate(scale.first)}</span>
                      {scale.today !== null && <span className={styles.current}>Today</span>}
                      {scale.last !== scale.first && <span>{formatBusinessDate(scale.last)}</span>}
                    </div>
                  </div>
                )}
                {tasks.map((t) => (
                  <div key={t.id}>
                    {row(t)}
                    {manager && !!stages.length && (
                      <div className={styles.move}>
                        <span>Move to stage</span>
                        <StagePicker
                          task={t}
                          stages={stages}
                          busy={busy}
                          label={"Move " + t.title + " to stage"}
                          change={async (stageId) => {
                            setResult("");
                            if (
                              await save({
                                action: "SET_STAGE",
                                taskId: t.id,
                                expectedRevision: t.revision,
                                stageId,
                              })
                            )
                              setResult(t.title + " · " + (names.get(stageId || "") || "No stage"));
                          }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </section>
            );
          })}
          {creating && (
            <Dialog
              title={"Add task · " + creating.name}
              onClose={async () => {
                if (!draft.current || (await feedback.confirm("Discard this task draft?")))
                  setCreating(null);
              }}
            >
              <TaskComposer
                projectId={projectId}
                stageId={creating.id}
                onDirty={(v) => {
                  draft.current = v;
                }}
                onCreated={() => {
                  draft.current = false;
                  setResult("Task added to " + creating.name + ".");
                  setQuery("");
                }}
              />
            </Dialog>
          )}
        </section>
      )}
      {!byStage && blockers.length > 0 && (
        <section className={styles.bottlenecks}>
          <h2>Work that unlocks the next step</h2>
          {blockers.slice(0, 3).map((t) => (
            <button key={t.id} onClick={() => panel.open({ id: t.id, scope: "PROJECT" })}>
              <span>{t.title}</span>
              <ArrowRight size={14} aria-hidden="true" />
              <span>
                {graph.after.get(t.id)?.[0].task_title || "Dependent work"}
                {t.unblocks_count > 1 && ` + ${t.unblocks_count - 1} more`}
              </span>
            </button>
          ))}
        </section>
      )}
      {!byStage && !!scheduled.length && scale && (
        <section className={styles.schedule}>
          <div className={styles.axis}>
            <h2>Confirmed deadlines</h2>
            <div>
              <span>{formatBusinessDate(scale.first)}</span>
              {scale.today !== null && <span className={styles.current}>Today</span>}
              {scale.first !== scale.last && <span>{formatBusinessDate(scale.last)}</span>}
            </div>
          </div>
          {scheduled.map(row)}
          <p className={styles.key}>
            Bars start on the planned date. A dot marks a deadline and a diamond marks a milestone. Dates
            never move automatically.
          </p>
        </section>
      )}
      {!byStage && !!undated.length && (
        <section className={styles.queue}>
          <h2>
            <CalendarClock size={16} aria-hidden="true" />
            Unscheduled work <span>{undated.length}</span>
          </h2>
          {undated.map(row)}
        </section>
      )}
      {(!byStage || search) && !shown.length && (
        <div className={styles.empty}>
          <h2>
            {search
              ? "No matching tasks"
              : view === "CONFLICTS"
                ? "No date conflicts found"
                : view === "DEPENDENCIES"
                  ? "No open tasks with dependencies"
                  : "No open tasks"}
          </h2>
          <p className={styles.muted}>
            {search
              ? "Try another name."
              : view === "CONFLICTS"
                ? "A conflict appears when an unfinished prerequisite is due after the next planned start or deadline."
                : "Open a task to see its planning details."}
          </p>
          {(search || view !== "SCHEDULE") && (
            <Button
              secondary
              onClick={() => {
                setQuery("");
                const url = new URL(window.location.href);
                url.searchParams.delete("view");
                window.history.replaceState(window.history.state, "", url);
                setView("SCHEDULE");
              }}
            >
              Show schedule
            </Button>
          )}
        </div>
      )}
      <Link className={styles.more} href={`/projects/${projectId}/tasks`}>
        Open task list
        <ArrowUpRight size={14} aria-hidden="true" />
      </Link>
    </section>
  );
}
