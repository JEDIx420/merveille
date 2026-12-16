"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowUpRight,
  ArrowRight,
  Clock3,
  CircleDashed,
  CircleAlert,
  Circle,
  CalendarDays,
  CircleHelp,
  Diamond,
  GitBranch,
  Flag,
  ChevronRight,
  UserRoundCheck,
  Milestone,
  RefreshCw,
  PanelsTopLeft,
  CalendarRange,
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
  scheduleKey,
  scheduleLabels,
  pastRequest,
  type ScheduleKey,
  type InsightTask,
  type InsightView,
} from "@/shared/work-insights";
import { InsightDashboard } from "./insight-dashboard";
import { useTaskPanel } from "./task-panel";
import { StudioSelect } from "./view-controls";
import styles from "./work-insights.module.css";

const WeekPlanner = dynamic(() => import("./week-planner").then(m => m.WeekPlanner), {
  loading: () => <LoadingState variant="dashboard" label="Preparing your week…" />,
});

type ScheduleFilter = ScheduleKey | "PAST" | "";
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
  const past = pastRequest(task, today);
  const Status = insight.pending
    ? Clock3
    : insight.overdue || task.status === "BLOCKED"
      ? CircleAlert
      : task.waitingDependencies
        ? CircleDashed
        : Circle;
  const pendingText =
    compact && !insight.review
      ? insight.reason
      : owner
        ? `Requested owner · ${owner}`
        : insight.review
          ? "Choose an owner"
          : "No owner proposed";
  return (
    <article className={styles.task}>
      <Status
        className={styles.signal}
        data-state={
          insight.pending ? "pending" : insight.overdue || task.status === "BLOCKED" ? "risk" : "open"
        }
        size={16}
        aria-hidden="true"
      />
      <div className={styles.taskMain}>
        <div className={styles.rowHead}>
          <button className={styles.taskTitle} onClick={() => panel.open({id:task.id,scope:task.scope})}>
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
            <span className={insight.overdue ? styles.late : past ? styles.expired : undefined}>
              {insight.dateRequested ? "Requested " : "Due "}
              {date}
              {past && " · Date passed"}
            </span>
          )}
          {!!task.unblocksCount && (
            <span>
              <GitBranch size={13} aria-hidden="true" />
              {task.unblocksCount} {task.unblocksCount === 1 ? "task depends" : "tasks depend"} on this
            </span>
          )}
        </div>
        {!insight.pending &&
          (compact || insight.overdue || task.status === "BLOCKED" || !!task.waitingDependencies) && (
            <p className={styles.nextStep}>{insight.reason}</p>
          )}
      </div>
      <button className={styles.taskAction} data-decision={!!insight.target} onClick={open}>
        <span className={insight.target ? undefined : compact ? styles.srOnly : styles.actionText}>
          {insight.action}
        </span>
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
    REVIEW[0] ||
    model.open[0];
  return (
    <>
      {next ? (
        <InsightRow compact task={next} today={today} />
      ) : (
        <p className={styles.calm}>
          No open tasks. <Link href="/waiting">Go to My Tasks</Link>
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
  const [planner, setPlanner] = useState(false);
  const [chosen, setLens] = useState<InsightView>();
  const [project, setProject] = useState("");
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [schedule, setSchedule] = useState<ScheduleFilter>("");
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
    const params = new URLSearchParams(window.location.search);
    const value = params.get("view");
    const segment = params.get("schedule");
    setPlanner(value === "PLANNER");
    if (
      segment &&
      ((segment === "PAST" && value === "REVIEW") ||
        (value === "ALL" && Object.hasOwn(scheduleLabels, segment)))
    )
      setSchedule(segment as ScheduleFilter);
    if (lenses.some((l) => l.id === value)) setLens(value as InsightView);
  }, []);
  const lens = chosen || (complete.views.ATTENTION.length ? "ATTENTION" : "ALL");
  useEffect(() => setVisible(20), [lens, project, search, day, schedule]);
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

  const choose = (view: InsightView, date = "", segment: ScheduleFilter = "") => {
    setSchedule(segment);
    setLens(view);
    setDay(date);
    const url = new URL(window.location.href);
    url.searchParams.set("view", view);
    if (segment) url.searchParams.set("schedule", segment);
    else url.searchParams.delete("schedule");
    window.history.replaceState(null, "", url);
  };
  function switchView(toPlanner: boolean) {
    setPlanner(toPlanner);
    if (!toPlanner) return choose(lens, day, schedule);
    const url = new URL(window.location.href);
    url.searchParams.set("view", "PLANNER");
    url.searchParams.delete("schedule");
    window.history.replaceState(null, "", url);
  }
  const filtered = model.views[lens].filter(
    (task) =>
      (!day || task.dueDate === day) &&
      (!schedule || (schedule === "PAST" ? pastRequest(task, today) : scheduleKey(task) === schedule)),
  );
  const expired = model.views.REVIEW.filter((task) => pastRequest(task, today)).length;
  const segmentTitle =
    schedule === "PAST" ? "Past requested dates" : schedule ? scheduleLabels[schedule] : "";
  const reset = () => {
    setProject("");
    setSearch("");
    choose("ALL");
  };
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
        description="Plan open tasks you own, create, follow or review."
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
      <div role="group" aria-label="Insight layout" className={styles.layoutSwitch} data-tour="planner-switch">
        <button aria-pressed={!planner} onClick={()=>switchView(false)}><PanelsTopLeft size={16} aria-hidden />Overview</button>
        <button aria-pressed={planner} onClick={()=>switchView(true)}><CalendarRange size={16} aria-hidden />Week planner</button>
      </div>
      {error && <ErrorState message={error} retry={reload} />}
      {loading ? (
        <LoadingState label="Preparing your work insights…" variant="dashboard" />
      ) : planner ? (
        !error && <WeekPlanner today={today} open={complete.open} projects={complete.projects} />
      ) : (
        !error && (
          <>
            {!!complete.open.length && (
              <InsightDashboard
                open={model.open}
                tasks={filtered}
                today={today}
                active={schedule === "PAST" ? "" : schedule}
                selection={JSON.stringify([lens, project, search, day, schedule])}
                reset={reset}
                filter={(key) => choose("ALL", "", schedule === key ? "" : key)}
              />
            )}
            <div
              className={styles.lenses}
              role="group"
              aria-label="Work insight views"
              data-tour="insight-views"
            >
              {lenses
                .filter((item) => !hiddenViews.includes(item))
                .map((item) => (
                  <button
                    key={item.id}
                    aria-pressed={lens === item.id && !schedule}
                    onClick={() => choose(item.id)}
                  >
                    {item.label}
                    {(lens === item.id || model.views[item.id].length !== model.open.length) && (
                      <span className={styles.count}>{model.views[item.id].length}</span>
                    )}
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
                  <option value="">More views</option>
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
                {(project || search || day || schedule) && (
                  <div className={styles.applied}>
                    <span aria-live="polite">
                      {filtered.length} {filtered.length === 1 ? "task" : "tasks"}{" "}
                      {day && `due ${formatBusinessDate(day)}`}
                      {segmentTitle && ` · ${segmentTitle}`}
                    </span>
                    <button
                      onClick={() => {
                        setProject("");
                        setSearch("");
                        choose(lens);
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
                  {!!model.views.REVIEW.length && (
                    <section className={styles.queue}>
                      <h2>
                        <UserRoundCheck size={17} aria-hidden="true" />
                        Assignment queue
                      </h2>
                      <p>
                        {expired
                          ? `${expired} requested ${expired === 1 ? "date has" : "dates have"} passed. Only confirmed deadlines count as overdue.`
                          : "A manager confirms the owner and deadline before a request enters the schedule."}
                      </p>
                      {!!expired && (
                        <button
                          className={styles.checkDates}
                          aria-pressed={schedule === "PAST"}
                          onClick={() => choose("REVIEW", "", schedule === "PAST" ? "" : "PAST")}
                        >
                          {schedule === "PAST" ? "See all requests" : "Check past dates"}
                          <ArrowRight size={14} aria-hidden="true" />
                        </button>
                      )}
                      <Link href="/help?article=assignment">How assignments work</Link>
                    </section>
                  )}
                  <section aria-label="My work by project">
                    <h2>
                      <Milestone size={16} aria-hidden="true" />
                      My work by project
                    </h2>

                    {model.projects.length > 1 && <p>Share of your open work</p>}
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
                        {model.projects.length > 1 && (
                          <span className={styles.share} aria-hidden="true">
                            <i style={{ width: `${(100 * group.tasks.length) / model.open.length}%` }} />
                          </span>
                        )}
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
