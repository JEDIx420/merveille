"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  CircleHelp,
  Diamond,
  GitBranch,
  Flag,
  ChevronRight,
  UserRoundCheck,
  Milestone,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import { Button, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui";
import { businessDateISO, formatBusinessDate } from "@/shared/config";
import {
  buildWorkInsights,
  decisionGroups,
  taskInsight,
  type InsightTask,
  type InsightView,
} from "@/shared/work-insights";
import { useTaskPanel } from "./task-panel";
import { StudioSelect } from "./view-controls";
import styles from "./work-insights.module.css";

const lenses: { id: InsightView; label: string }[] = [
  { id: "ATTENTION", label: "Needs attention" },
  { id: "OVERDUE", label: "Overdue" },
  { id: "REVIEW", label: "Assignment requests" },
  { id: "WEEK", label: "Next 7 days" },
  { id: "BLOCKED", label: "Blocked" },
  { id: "DEPENDENCIES", label: "Dependencies" },
  { id: "UNSCHEDULED", label: "No deadline" },
  { id: "ALL", label: "All open work" },
];
function useBriefing() {
  const { principal, readWorkspace } = useSession();
  const [tasks, setTasks] = useState<InsightTask[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const internal =
    !!principal &&
    (hasCapability(principal, "ADMIN") ||
      hasCapability(principal, "OWNER") ||
      principal.projectMemberships.some((m) =>
        (m.roles || [m.projectRole]).some((r) => ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r || "")),
      ));
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!principal) return;
    if (!internal) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    readWorkspace("/api/my-tasks?scope=MY_WORK", controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setTasks(data.items || []);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [principal?.id, internal, refresh, readWorkspace]);
  useEffect(() => {
    const update = () => setRefresh((n) => n + 1);
    window.addEventListener("workspace:changed", update);
    return () => window.removeEventListener("workspace:changed", update);
  }, []);
  return { tasks, internal, error, loading, reload: () => setRefresh((n) => n + 1) };
}
type Reporting = ReturnType<typeof buildWorkInsights>;
function InsightRow({
  task,
  today,
  compact = false,
}: {
  task: InsightTask;
  today: string;
  compact?: boolean;
}) {
  const panel = useTaskPanel();
  const insight = taskInsight(task, today);
  const open = () => panel.open({ id: task.id, scope: task.scope, target: insight.target });
  const date = insight.date ? formatBusinessDate(insight.date) : "";
  const owner = task.proposedAssigneeName;
  const pendingText = insight.review
    ? owner
      ? `Requested owner · ${owner}`
      : "Choose an owner"
    : compact
      ? insight.reason
      : !owner
        ? "No owner proposed"
        : owner === task.managerName
          ? "Manager requested as owner"
          : `${owner} requested`;
  return (
    <article className={styles.task}>
      <div className={styles.taskMain}>
        <div className={styles.rowHead}>
          <button className={styles.taskTitle} onClick={open}>
            {task.title}
          </button>
          <span>{task.scope === "PERSONAL" ? "Private task" : task.projectName || "Project"}</span>
          {task.parentTitle && !compact && <span>Subtask of {task.parentTitle}</span>}
        </div>
        {!compact && insight.description && <p className={styles.description}>{insight.description}</p>}
        <div className={styles.metadata}>
          {task.isMilestone && (
            <span>
              <Diamond size={13} aria-hidden="true" />
              Milestone
            </span>
          )}
          {["HIGH", "URGENT"].includes(task.priority || "") && (
            <span>
              <Flag size={13} aria-hidden="true" />
              {task.priority === "URGENT" ? "Urgent" : "High priority"}
            </span>
          )}
          <span>{insight.pending ? pendingText : insight.person}</span>
          {date && (
            <span className={insight.overdue ? styles.late : undefined}>
              {insight.dateRequested ? "Requested " : "Due "}
              {date}
            </span>
          )}
          {!!task.unblocksCount && (
            <span>
              <GitBranch size={13} aria-hidden="true" />
              Unblocks {task.unblocksCount} {task.unblocksCount === 1 ? "task" : "tasks"}
            </span>
          )}
        </div>
        {!insight.pending &&
          (insight.overdue || task.status === "BLOCKED" || !!task.waitingDependencies) && (
            <p className={styles.nextStep}>{insight.reason}</p>
          )}
      </div>
      <button className={styles.taskAction} onClick={open}>
        {!compact || insight.review ? (
          insight.action
        ) : (
          <span className={styles.srOnly}>{insight.action}</span>
        )}
        <ChevronRight size={15} aria-hidden="true" />
      </button>
    </article>
  );
}

function Today({ model, today }: { model: Reporting; today: string }) {
  const { OVERDUE, REVIEW, WEEK, ATTENTION } = model.views;
  const reviews = REVIEW.filter((t) => t.allowedActions?.assign);
  const waiting = REVIEW.length - reviews.length;
  const next =
    ATTENTION.find((t) => t.status !== "PENDING_ASSIGNMENT" || t.allowedActions?.assign) ||
    WEEK[0] ||
    REVIEW[0];
  return (
    <>
      {next ? (
        <InsightRow compact task={next} today={today} />
      ) : (
        <p className={styles.calm}>
          {model.open.length ? "No deadlines in the next seven days." : "No open tasks."}{" "}
          <Link href="/waiting">Go to My Tasks</Link>
        </p>
      )}
      {next && (
        <div className={styles.briefLinks}>
          {!!OVERDUE.length && (
            <Link className={styles.late} href="/insights?view=OVERDUE">
              {OVERDUE.length} overdue
            </Link>
          )}
          {!!reviews.length && <Link href="/insights?view=REVIEW">{reviews.length} to assign</Link>}
          {!!waiting && <Link href="/insights?view=REVIEW">{waiting} awaiting confirmation</Link>}
          {!!WEEK.length && <Link href="/insights?view=WEEK">{WEEK.length} due in 7 days</Link>}
          {!!model.views.DEPENDENCIES.length && (
            <Link href="/insights?view=DEPENDENCIES">See dependencies</Link>
          )}
        </div>
      )}
    </>
  );
}

export function WorkBriefing({ compact = false }: { compact?: boolean }) {
  const { tasks, internal, error, loading, reload } = useBriefing();
  const today = businessDateISO();
  const [lens, setLens] = useState<InsightView>("ATTENTION");
  const [project, setProject] = useState("");
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [visible, setVisible] = useState(20);
  const complete = useMemo(() => buildWorkInsights(tasks, today), [tasks, today]);
  const model = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!project && !query) return complete;
    return buildWorkInsights(
      complete.open.filter(
        (task) =>
          (!project || (task.projectId || "PERSONAL") === project) &&
          (!query ||
            [
              task.title,
              task.description,
              task.projectName,
              task.projectCode,
              task.managerName,
              task.assigneeName,
              task.proposedAssigneeName,
            ]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
              .includes(query)),
      ),
      today,
    );
  }, [complete, today, project, search]);
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("view");
    if (lenses.some((l) => l.id === value)) setLens(value as InsightView);
  }, []);
  useEffect(() => setVisible(20), [lens, project, search, day]);
  if (!internal && !loading)
    return compact ? null : (
      <div className={styles.page}>
        <EmptyState
          title="Your project workspace"
          description="Your available projects and decisions are in Projects."
        />
        <Link href="/projects">Open Projects</Link>
      </div>
    );
  if (compact)
    return (
      <section className={styles.brief} aria-label="Your work briefing">
        <div className={styles.briefHeading}>
          <h2>Your work briefing</h2>
          <Link href="/insights">
            Work insights
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : loading ? (
          <LoadingState label="Preparing your briefing…" variant="list" />
        ) : (
          <Today model={complete} today={today} />
        )}
      </section>
    );

  const choose = (view: InsightView, date = "") => {
    setLens(view);
    setDay(date);
    const url = new URL(window.location.href);
    url.searchParams.set("view", view);
    window.history.replaceState(window.history.state, "", url);
  };
  const filtered = model.views[lens].filter((task) => !day || task.dueDate === day);
  const groups = decisionGroups(filtered, today);
  const peak = model.days.reduce((a, b) => (b.tasks.length > a.tasks.length ? b : a));
  const blockers = model.open
    .filter((t) => t.unblocksCount)
    .sort((a, b) => (b.unblocksCount || 0) - (a.unblocksCount || 0));
  const hiddenViews = lenses.filter(
    (item) => !["ATTENTION", "ALL", lens].includes(item.id) && !model.views[item.id].length,
  );
  let shown = 0;
  return (
    <div className={styles.page}>
      <PageHeader
        title="Work insights"
        description="Open tasks you own, create, follow or review."
        actions={
          <div className={styles.headerActions}>
            <Link href="/help?article=work-insights">
              <CircleHelp size={16} aria-hidden="true" />
              How this works
            </Link>
            <Button secondary onClick={reload} disabled={loading}>
              <RefreshCw size={15} aria-hidden="true" />
              Refresh
            </Button>
          </div>
        }
      />
      {error && <ErrorState message={error} retry={reload} />}
      {loading ? (
        <LoadingState label="Preparing your work insights…" variant="dashboard" />
      ) : (
        !error && (
          <>
            <div className={styles.lenses} role="group" aria-label="Work insight views">
              {lenses
                .filter((item) => !hiddenViews.includes(item))
                .map((item) => (
                  <button key={item.id} aria-pressed={lens === item.id} onClick={() => choose(item.id)}>
                    {item.label}
                    <span className={styles.count}>{model.views[item.id].length}</span>
                  </button>
                ))}
              {!!hiddenViews.length && (
                <StudioSelect
                  aria-label="More insight views"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) choose(e.target.value as InsightView);
                  }}
                >
                  <option value="">More</option>
                  {hiddenViews.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label} (0)
                    </option>
                  ))}
                </StudioSelect>
              )}
            </div>
            <div className={styles.layout}>
              <section className={styles.work} aria-label="Actionable work">
                <div className={styles.filters}>
                  <label className={styles.search}>
                    <Search size={16} aria-hidden="true" />
                    <input
                      type="search"
                      name="insights-search"
                      autoComplete="off"
                      aria-label="Search work insights"
                      placeholder="Search tasks or people…"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </label>
                  <StudioSelect
                    aria-label="Filter insights by project"
                    value={project}
                    onChange={(event) => setProject(event.target.value)}
                  >
                    <option value="">All my projects</option>
                    {complete.projects.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </StudioSelect>
                </div>
                {(project || search || day) && (
                  <div className={styles.applied}>
                    <span aria-live="polite">
                      {filtered.length} {filtered.length === 1 ? "task" : "tasks"}{" "}
                      {day && `due ${formatBusinessDate(day)}`}
                    </span>
                    <button
                      onClick={() => {
                        setProject("");
                        setSearch("");
                        setDay("");
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                      Clear filters
                    </button>
                  </div>
                )}
                {groups.map((group) => {
                  if (shown >= visible) return null;
                  const rows = group.tasks.slice(0, visible - shown);
                  shown += rows.length;
                  return (
                    <section key={group.key} className={styles.group}>
                      <div className={styles.groupHead}>
                        <h2>{group.title}</h2>
                        <span className={styles.count}>{group.tasks.length}</span>
                        {!!group.needsOwner && (
                          <span className={styles.missing}>
                            {group.needsOwner} {group.needsOwner === 1 ? "needs" : "need"} an owner
                          </span>
                        )}
                      </div>
                      {rows.map((task) => (
                        <InsightRow key={task.scope + task.id} task={task} today={today} />
                      ))}
                    </section>
                  );
                })}
                {filtered.length > visible && (
                  <Button secondary onClick={() => setVisible((n) => n + 20)}>
                    Show 20 more tasks
                  </Button>
                )}
                {!filtered.length && (
                  <EmptyState
                    title="No tasks in this view"
                    description={
                      complete.open.length
                        ? "Choose another view or clear your filters to see the rest of your work."
                        : "Create a task in My Tasks, or open a project to start shared work."
                    }
                  />
                )}
                <Link className={styles.allTasks} href="/waiting">
                  Open My Tasks
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              </section>
              {!!model.open.length && (
                <aside className={styles.side}>
                  {blockers.length > 0 && (
                    <section aria-label="Dependency bottlenecks">
                      <h2>
                        <GitBranch size={16} aria-hidden="true" />
                        Work that unlocks progress
                      </h2>
                      {blockers.slice(0, 4).map((t) => (
                        <Link
                          className={styles.project}
                          key={t.id}
                          href={`/projects/${t.projectId}/timeline`}
                        >
                          <span className={styles.projectName}>
                            {t.title}
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </span>
                          <span>
                            {t.unblocksCount} {t.unblocksCount === 1 ? "task depends" : "tasks depend"}{" "}
                            on this · View timeline
                          </span>
                        </Link>
                      ))}
                    </section>
                  )}
                  {peak.tasks.length > 0 && (
                    <section aria-label="Seven-day deadline outlook">
                      <h2>
                        <CalendarDays size={16} aria-hidden="true" />
                        Your next 7 days
                      </h2>
                      <p>
                        {peak.tasks.length > 1
                          ? `${peak.tasks.length} confirmed deadlines fall on ${formatBusinessDate(peak.date)}.`
                          : "Select a day to see confirmed deadlines."}
                      </p>
                      <div className={styles.days}>
                        {model.days.map(({ date, tasks: due }) => (
                          <button
                            key={date}
                            aria-label={`${formatBusinessDate(date)}: ${due.length} tasks`}
                            aria-pressed={day === date}
                            disabled={!due.length}
                            onClick={() => choose("WEEK", day === date ? "" : date)}
                          >
                            <span>
                              {date === today
                                ? "Today"
                                : new Intl.DateTimeFormat("en-IN", {
                                    weekday: "short",
                                    timeZone: "Asia/Kolkata",
                                  }).format(new Date(date))}
                            </span>
                            <span
                              className={styles.dayBar}
                              style={{ height: `${(56 * due.length) / peak.tasks.length}px` }}
                            />
                            <strong>{due.length}</strong>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                  {peak.tasks.length === 0 && !!model.views.REVIEW.length && (
                    <section>
                      <h2>
                        <UserRoundCheck size={17} aria-hidden="true" />
                        Assignment queue
                      </h2>
                      <p>
                        {model.views.REVIEW.length}{" "}
                        {model.views.REVIEW.length === 1 ? "request needs" : "requests need"}{" "}
                        confirmation. Requested dates stay outside the schedule until a manager assigns
                        the work.
                      </p>
                      <Link href="/help?article=assignment">How assignments work</Link>
                    </section>
                  )}
                  <section aria-label="My work by project">
                    <h2>
                      <Milestone size={16} aria-hidden="true" />
                      My work by project
                    </h2>
                    {model.projects.map((group) => (
                      <button
                        key={group.id}
                        className={styles.project}
                        aria-pressed={project === group.id}
                        onClick={() => {
                          setProject(project === group.id ? "" : group.id);
                          choose("ALL");
                        }}
                      >
                        <span className={styles.projectName}>
                          {group.name}
                          <ChevronRight size={14} aria-hidden="true" />
                        </span>
                        <span>
                          {group.tasks.length} open{group.overdue ? ` · ${group.overdue} overdue` : ""}
                          {group.blocked ? ` · ${group.blocked} blocked` : ""}
                          {group.pending ? ` · ${group.pending} awaiting assignment` : ""}
                        </span>
                      </button>
                    ))}
                  </section>
                </aside>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
