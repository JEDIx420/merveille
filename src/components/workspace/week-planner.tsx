"use client";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  ArrowRight,
  CircleAlert,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Diamond,
  Folder,
  LockKeyhole,
  UserRoundPlus,
  X,
} from "lucide-react";
import { useSession } from "@/components/session";
import { Dialog } from "@/components/ui";
import { addCalendarDays, taskInsight, type InsightTask } from "@/shared/work-insights";
import { formatBusinessDate } from "@/shared/config";
import { weekPlan, compareWeek, type PlannerGroup } from "@/shared/week-planner";
import { useTaskPanel } from "./task-panel";
import { StudioSelect } from "./view-controls";
import { Avatar } from "./studio-controls";
import s from "./week-planner.module.css";

const dayLabel = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: "short" });
const monthLabel = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "short", day: "numeric" });
const countText = (n: number, noun = "task") => n + " " + noun + (n === 1 ? "" : "s");
const projectLabel = (task: InsightTask) =>
  task.scope === "PERSONAL" ? "Private task" : task.projectName || "Project";
const taskKey = (task: InsightTask) => task.scope + task.id;
function rangeTitle(from: string, to: string) {
  return (
    (from.slice(0, 4) !== to.slice(0, 4)
      ? formatBusinessDate(from)
      : from.slice(5, 7) !== to.slice(5, 7)
        ? monthLabel.format(new Date(from))
        : Number(from.slice(-2))) +
    " – " +
    formatBusinessDate(to)
  );
}

const queues = {
  week: "Due in the selected week",
  overlaps: "Same-day deadlines",
  requests: "Assignment requests",
  undated: "No deadline",
  overdue: "Overdue",
};
type Queue = keyof typeof queues;
type Chosen = { queue: Queue } | { key: string; day: number };

function Compare({
  task,
  open,
  today,
  start,
  viewer,
  close,
  inspect,
}: {
  task: InsightTask;
  open: InsightTask[];
  today: string;
  start: string;
  viewer: string;
  close: () => void;
  inspect: (t: InsightTask) => void;
}) {
  const min = task.plannedStartDate && task.plannedStartDate > today ? task.plannedStartDate : today;
  const pending = task.status === "PENDING_ASSIGNMENT";
  const existing = pending ? task.proposedDueDate : task.dueDate;
  const initial = start >= min ? start : min;
  const [date, setDate] = useState(
    existing && existing >= initial && existing <= addCalendarDays(initial, 6) ? existing : initial,
  );
  const [first, setFirst] = useState(initial);
  const suggestedDate = useRef<HTMLButtonElement>(null);
  function move(days: number) {
    const target = addCalendarDays(first, days);
    const next = target < min ? min : target;
    setFirst(next);
    setDate(next);
  }
  const { entries, lightest } = useMemo(
    () =>
      compareWeek(
        open,
        task,
        Array.from({ length: 7 }, (_, i) => addCalendarDays(first, i)),
        viewer,
      ),
    [open, task, first, viewer],
  );
  const { person, samePerson, sameProject, other, count } = entries.find((entry) => entry.date === date)!;
  const owner = pending ? "Requested owner" : "Owner";
  const compared = person ? "for " + (person === "You" ? "you" : person) : "in this project";
  return (
    <Dialog title="Try a date" onClose={close}>
      <div className={s.compare}>
        <section>
          <p>{projectLabel(task)}</p>
          <h3>{task.title}</h3>
          <p>
            {person ? owner + " · " + person : "No owner selected"}
            {task.plannedStartDate && " · Starts " + formatBusinessDate(task.plannedStartDate)}
            {existing && (pending ? " · Requested " : " · Due ") + formatBusinessDate(existing)}
          </p>
        </section>
        <div className={s.dateControls}>
          <button
            type="button"
            aria-label="Previous seven dates"
            disabled={first === min}
            onClick={() => move(-7)}
          >
            <ChevronLeft size={17} />
          </button>
          <strong>{rangeTitle(first, entries[6].date)}</strong>
          <button type="button" aria-label="Next seven dates" onClick={() => move(7)}>
            <ChevronRight size={17} />
          </button>
        </div>
        <div className={s.compareDays}>
          {entries.map(({ date: d, other }) => (
            <button
              key={d}
              type="button"
              ref={lightest.date === d ? suggestedDate : null}
              aria-pressed={date === d}
              aria-label={formatBusinessDate(d) + ", " + countText(other.length, "other deadline")}
              onClick={() => setDate(d)}
            >
              {dayLabel.format(new Date(d))}
              <b>{Number(d.slice(-2))}</b>
              <span aria-hidden data-load={Math.min(2, other.length)}>
                {other.length || "–"}
              </span>
            </button>
          ))}
        </div>
        <section className={s.comparison} aria-live="polite">
          <strong>
            {countText(other.length, "other deadline")} on {monthLabel.format(new Date(date))}
          </strong>
          <p>
            {person && samePerson.length + " " + compared}
            {task.scope === "PROJECT" && (person ? " · " : "") + sameProject.length + " in this project"}
          </p>
          {count > lightest.count && (
            <button
              className={s.suggest}
              onClick={() => {
                setDate(lightest.date);
                suggestedDate.current?.focus();
              }}
            >
              Compare {monthLabel.format(new Date(lightest.date))} ·{" "}
              {countText(lightest.count, "other deadline")} {compared}
              <ArrowRight size={15} aria-hidden />
            </button>
          )}
          {other.map((t) => (
            <button key={taskKey(t)} onClick={() => inspect(t)}>
              <span>
                {t.title}
                <small>
                  {projectLabel(t)} · {t.assigneeName || "No owner"}
                </small>
              </span>
              <ChevronRight size={15} aria-hidden />
            </button>
          ))}
        </section>
        <footer>
          <p>Based on your open work across projects. Only edits in the task can change a date.</p>
          <button onClick={() => inspect(task)} className={s.primary}>
            Open task <ArrowRight size={15} aria-hidden />
          </button>
        </footer>
      </div>
    </Dialog>
  );
}

function EmptyWeek({
  next,
  previous,
  requests,
  undated,
  onMove,
}: {
  next: string;
  previous: string;
  requests: number;
  undated: number;
  onMove: (date: string) => void;
}) {
  return (
    <div className={s.empty}>
      <svg
        width="134"
        viewBox="0 0 148 104"
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
        aria-hidden
      >
        <path
          opacity=".3"
          d="m5 64 74 37 64-32M9 51l70 35 61-31M27 11v68M116 7v81M68 2v99"
          strokeDasharray="3 3"
        />
        <path fill="currentColor" fillOpacity=".08" d="M24 56 73 32l53 25-50 25z" />
        <path d="M24 56v7l52 26 50-25v-7m-50 25v7" />
        <path fill="var(--ui-surface)" d="M24 33 73 9l53 25-50 25z" />
        <path d="M24 33v5l52 26 50-25v-5m-50 25v5M41 25l52 25m-36-33 52 25M43 42l49-24M58 50l49-24" />
        <path strokeWidth="2" d="m66 33 5 5 11-10" />
      </svg>
      <div>
        <strong>No confirmed deadlines in these seven days</strong>
        <p>
          {requests
            ? "Requests stay separate until the project manager confirms the assignment."
            : undated
              ? "Try a date on an unscheduled task to compare deadlines."
              : "Look at another week to review scheduled work."}
        </p>
        {(next || previous) && (
          <button onClick={() => onMove(next || previous)}>
            Jump to {formatBusinessDate(next || previous)} <ArrowRight size={15} aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}

export function WeekPlanner({
  open,
  today,
  projects,
}: {
  open: InsightTask[];
  today: string;
  projects: { id: string; name: string }[];
}) {
  const { principal } = useSession();
  const viewer = principal!.id;
  const panel = useTaskPanel();
  const [start, setStart] = useState(today);
  const [group, setGroup] = useState<PlannerGroup>("person");
  const [project, setProject] = useState("");
  const [selection, setSelection] = useState<Chosen>();
  const [visible, setVisible] = useState(15);
  const [preview, setPreview] = useState<InsightTask>();
  const filtered = useMemo(
    () => (project ? open.filter((t) => (t.projectId || "PERSONAL") === project) : open),
    [project, open],
  );
  const plan = useMemo(
    () => weekPlan(filtered, today, start, group, viewer),
    [filtered, today, start, group, viewer],
  );
  const taskHeading = useRef<HTMLHeadingElement>(null);
  const buckets = plan.queues;
  const queuesOrder = Object.keys(queues) as Queue[];
  const fallback = queuesOrder.find((q) => buckets[q].length) || "week";
  const chosen = selection || { queue: fallback };
  const row = "key" in chosen ? plan.groups.find((r) => r.key === chosen.key) : null;
  const slot = "day" in chosen ? chosen.day : -1;
  const items = "queue" in chosen ? buckets[chosen.queue] : row?.cells[chosen.day] || [];
  const label =
    "queue" in chosen
      ? chosen.queue === "overlaps"
        ? "Same-day deadlines by " + group
        : queues[chosen.queue]
      : row?.name + " · " + formatBusinessDate(plan.dates[chosen.day]);
  const unclaimed = buckets.requests.filter((t) => !t.proposedAssigneeId).length;
  function select(s?: Chosen) {
    setVisible(15);
    setSelection(s);
  }
  function changeWeek(date: string) {
    setStart(date);
    select();
  }
  function inspect(task: InsightTask) {
    setPreview(undefined);
    panel.open({ id: task.id, scope: task.scope, target: taskInsight(task, today).review ? "ASSIGN" : undefined });
  }
  if (!open.length)
    return (
      <div className={s.blank}>
        <h2>Your week is clear</h2>
        <p>Open tasks appear here as you create, follow or review work.</p>
        <Link href="/waiting">Open My Tasks</Link>
      </div>
    );
  return (
    <div className={s.planner}>
      <div className={s.tools}>
        <div className={s.dateControls}>
          <button aria-label="Previous week" onClick={() => changeWeek(addCalendarDays(start, -7))}>
            <ChevronLeft size={16} />
          </button>
          <button aria-label="Next week" onClick={() => changeWeek(addCalendarDays(start, 7))}>
            <ChevronRight size={16} />
          </button>
          <strong aria-live="polite">{rangeTitle(start, plan.dates[6])}</strong>
          <button disabled={start === today} onClick={() => changeWeek(today)}>
            Today
          </button>
        </div>
        <div className={s.grouping}>
          <StudioSelect
            aria-label="Planner project"
            value={project}
            onChange={(e) => {
              setProject(e.target.value);
              select();
            }}
          >
            <option value="">All my projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </StudioSelect>
          <StudioSelect
            aria-label="Group deadlines by"
            value={group}
            onChange={(e) => {
              setGroup(e.target.value as PlannerGroup);
              select();
            }}
          >
            <option value="person">By person</option>
            <option value="project">By project</option>
          </StudioSelect>
        </div>
      </div>
      <section className={s.board} aria-label="Confirmed deadlines" data-tour="planner-grid">
        {!!plan.groups.length ? (
          <div className={s.matrix}>
            <div className={s.header}>
              <h2>{countText(buckets.week.length, "deadline")}</h2>
              {plan.dates.map((d) => (
                <div key={d} data-today={d === today}>
                  {dayLabel.format(new Date(d))}
                  <strong>{Number(d.slice(-2))}</strong>
                </div>
              ))}
            </div>
            {plan.groups.map((r) => (
              <div className={s.row} key={r.key}>
                <div className={s.rowLabel}>
                  {group === "person" ? (
                    <Avatar name={r.name} />
                  ) : r.key === "PERSONAL" ? (
                    <LockKeyhole size={15} />
                  ) : (
                    <Folder size={16} />
                  )}
                  <span>{r.name}</span>
                  <b>{r.tasks.length}</b>
                </div>
                {r.cells.map((cell, index) =>
                  cell.length ? (
                    <button
                      key={index}
                      aria-pressed={row === r && slot === index}
                      aria-label={
                        r.name +
                        ", " +
                        formatBusinessDate(plan.dates[index]) +
                        ", " +
                        countText(cell.length, "deadline")
                      }
                      title={cell
                        .slice(0, 5)
                        .map((t) => t.title)
                        .join("\n")}
                      data-load={Math.min(2, cell.length)}
                      onClick={() => {
                        const reset = row === r && slot === index;
                        select(reset ? { queue: "week" } : { key: r.key, day: index });
                        if (!reset && window.matchMedia("(max-width: 740px)").matches) {
                          requestAnimationFrame(() => {
                            taskHeading.current?.focus({ preventScroll: true });
                            const animate =
                              document.documentElement.dataset.motion === "full" &&
                              window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
                            taskHeading.current?.scrollIntoView({
                              block: "start",
                              behavior: animate ? "smooth" : "instant",
                            });
                          });
                        }
                      }}
                    >
                      {cell.length}
                    </button>
                  ) : (
                    <span key={index} data-today={plan.dates[index] === today} aria-hidden />
                  ),
                )}
              </div>
            ))}
          </div>
        ) : (
          <EmptyWeek
            next={plan.next}
            previous={plan.previous}
            requests={buckets.requests.length}
            undated={buckets.undated.length}
            onMove={changeWeek}
          />
        )}
        {!!plan.groups.length && (
          <footer className={s.legend}>
            <span>Select a number to see the tasks due that day. Only confirmed deadlines are shown.</span>
            <div>
              <i data-load="1" />
              One due <i data-load="2" />
              Two or more
            </div>
          </footer>
        )}
      </section>
      <section aria-label="Planner tasks" data-tour="planner-queue" className={s.tasks}>
        <div role="group" aria-label="Planner queues" className={s.queues}>
          {queuesOrder.map((q) => (
            <button
              key={q}
              disabled={!buckets[q].length}
              aria-pressed={"queue" in chosen && q === chosen.queue}
              onClick={() => select({ queue: q })}
            >
              {q === "week" ? "Selected week" : queues[q]}
              <b>{buckets[q].length}</b>
            </button>
          ))}
        </div>
        <div className={s.heading}>
          <h2 aria-live="polite" ref={taskHeading} tabIndex={-1}>
            {label}
            <small>{items.length}</small>
          </h2>
          {row && (
            <button onClick={() => select({ queue: "week" })}>
              Clear selection <X size={14} aria-hidden />
            </button>
          )}
          {"queue" in chosen && chosen.queue === "requests" && !!unclaimed && (
            <span>
              {unclaimed} {unclaimed === 1 ? "needs" : "need"} an owner
            </span>
          )}
        </div>
        {items.slice(0, visible).map((t) => {
          const detail = taskInsight(t, today);
          const date = detail.pending ? t.proposedDueDate : t.dueDate;
          const Icon = detail.pending
            ? UserRoundPlus
            : detail.overdue || t.waitingDependencies || t.status === "BLOCKED"
              ? CircleAlert
              : t.isMilestone
                ? Diamond
                : Clock3;
          return (
            <article className={s.task} key={taskKey(t)}>
              <Icon
                aria-hidden
                size={17}
                className={detail.pending ? s.pending : Icon === CircleAlert ? s.risk : s.normal}
              />
              <div className={s.name}>
                <button onClick={() => inspect(t)}>{t.title}</button>
                <p>
                  {projectLabel(t)}
                  {t.waitingDependencies
                    ? " · Waiting for prerequisites"
                    : t.status === "BLOCKED"
                      ? " · Blocked"
                      : t.isMilestone
                        ? " · Milestone"
                        : ""}
                </p>
              </div>
              <div className={s.owner}>
                <span>
                  {detail.pending
                    ? t.proposedAssigneeName
                      ? "Proposed · " + t.proposedAssigneeName
                      : "No owner proposed"
                    : t.assigneeName || "No owner"}
                </span>
                <p className={detail.overdue ? s.risk : date && date < today ? s.pending : undefined}>
                  {date
                    ? (detail.pending ? "Requested " : detail.overdue ? "Overdue · " : "Due ") +
                      formatBusinessDate(date)
                    : detail.pending
                      ? "Awaiting " + (t.managerName || "project manager")
                      : "No deadline"}
                </p>
              </div>
              <div className={s.actions}>
                <button onClick={() => setPreview(t)}>
                  <CalendarPlus size={15} aria-hidden />
                  Try a date
                </button>
                <button onClick={() => inspect(t)}>
                  {detail.review ? "Review assignment" : detail.pending ? "Open request" : "Open task"}
                  <ChevronRight size={15} aria-hidden />
                </button>
              </div>
            </article>
          );
        })}
        {!items.length && <p>No tasks due in the selected week.</p>}
        {items.length > visible && (
          <button className={s.show} onClick={() => setVisible((n) => n + 15)}>
            Show more
          </button>
        )}
      </section>
      {preview && (
        <Compare
          task={preview}
          open={open}
          today={today}
          start={start}
          viewer={viewer}
          close={() => setPreview(undefined)}
          inspect={inspect}
        />
      )}
    </div>
  );
}
