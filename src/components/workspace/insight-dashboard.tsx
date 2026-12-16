import { useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Compass, ChartPie } from "lucide-react";
import { formatBusinessDate } from "@/shared/config";
import {
  scheduleCounts,
  scheduleLabels,
  pastRequest,
  taskInsight,
  type ScheduleKey,
  type InsightTask,
} from "@/shared/work-insights";
import { useTaskPanel } from "./task-panel";
import { WorkDial } from "./work-dial";
import styles from "./insight-dashboard.module.css";

const tones = {
  DATED: "var(--studio-teal)",
  UNDATED: "var(--ui-text-muted)",
  PROPOSED: "var(--studio-sky)",
  MISSING: "var(--ui-warning)",
};
function Schedule({
  open,
  active,
  filter,
}: {
  open: InsightTask[];
  active: string;
  filter: (key: ScheduleKey) => void;
}) {
  const [hover, setHover] = useState("");
  const counts = scheduleCounts(open);
  const segments = (Object.keys(scheduleLabels) as ScheduleKey[]).map((key) => ({
    key,
    count: counts[key],
    color: tones[key],
  }));
  return (
    <section aria-label="Schedule breakdown" data-tour="schedule" className={styles.schedule}>
      <h2>
        <ChartPie size={16} aria-hidden="true" />
        Schedule breakdown
      </h2>
      <div className={styles.breakdown}>
        <WorkDial select={filter} segments={segments} active={hover || active}>
          <strong>{open.length}</strong>open<span> {open.length === 1 ? "task" : "tasks"}</span>
        </WorkDial>
        <div className={styles.legend}>
          {segments.map(({ key, count, color }) => (
            <button
              key={key}
              onPointerEnter={() => count && setHover(key)}
              onPointerLeave={() => setHover("")}
              onFocus={() => setHover(key)}
              onBlur={() => setHover("")}
              disabled={!count && active !== key}
              aria-pressed={active === key}
              onClick={() => filter(key)}
            >
              <i style={{ background: color }} aria-hidden="true" />
              {scheduleLabels[key]}
              <strong>{count}</strong>
              <ChevronRight size={13} aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function recommendation(task: InsightTask, today: string) {
  const detail = taskInsight(task, today);
  const manager = task.managerName || "the project manager";
  if (detail.pending && !detail.review && task.reminderToday)
    return `A reminder is in ${manager}’s Inbox today. You can check the request or add a comment.`;
  if (pastRequest(task, today)) {
    const date = formatBusinessDate(task.proposedDueDate!);
    return detail.review
      ? `The requested date of ${date} has passed. Confirm the owner and choose a new date.`
      : `The requested date of ${date} has passed. Ask ${manager} to confirm a new date and owner.`;
  }
  if (detail.pending) {
    if (detail.review) return detail.reason;
    return task.proposedAssigneeName
      ? task.proposedAssigneeName === manager
        ? `Ask ${manager} to confirm the assignment before planning around this task.`
        : `${task.proposedAssigneeName} is the suggested owner. Follow up with ${manager} to confirm.`
      : `Ask ${manager} to choose an owner and set a deadline.`;
  }
  if (task.unblocksCount && !task.waitingDependencies && task.status !== "BLOCKED")
    return `${detail.overdue ? "Past due. " : ""}${task.unblocksCount} ${task.unblocksCount === 1 ? "other task depends" : "other tasks depend"} on this. Check the remaining work before the handoff.`;
  if (
    !task.waitingDependencies &&
    task.status !== "BLOCKED" &&
    task.scope === "PROJECT" &&
    task.assigneeName &&
    task.assigneeName !== "Unassigned" &&
    !task.allowedActions?.complete
  ) {
    if (detail.overdue)
      return `Due ${formatBusinessDate(task.dueDate!)}. Ask ${task.assigneeName} for a progress update and revised timing.`;
    if (task.dueDate)
      return `Due ${formatBusinessDate(task.dueDate)}. Check with ${task.assigneeName} about anything they need before then.`;
  }
  if (task.dueDate && task.dueDate > today && !task.waitingDependencies && task.status !== "BLOCKED")
    return `Due ${formatBusinessDate(task.dueDate)}. Check what remains and plan a start before then.`;
  return detail.reason;
}

function NextStep({ tasks, today, reset }: { tasks: InsightTask[]; today: string; reset: () => void }) {
  const panel = useTaskPanel();
  const [position, setPosition] = useState(0);
  const index = Math.min(position, tasks.length - 1);
  const task = tasks[index];
  const detail = task && taskInsight(task, today);
  const step = (delta: number) => setPosition((index + delta + tasks.length) % tasks.length);
  return (
    <section aria-label="Where to start" data-tour="next-step" className={styles.focus}>
      <svg
        className={styles.drawing}
        viewBox="0 0 160 124"
        fill="none"
        stroke="currentColor"
        aria-hidden="true"
      >
        <circle cx="103" cy="87" r="73" strokeDasharray=".9 4.83" strokeWidth="5" />
        <circle cx="103" cy="87" r="65" />
        <circle cx="103" cy="87" r="49" strokeDasharray="3 3" />
        <path d="M103 0v124M0 87h160M34 18l106 106M34 24v-6h6M40 124L160 4M74 124l48-94 5 94M80 109l46-17M94 87h18M103 78v18" />
        <path d="m100 81 22-51-12 54-7 3z" fill="currentColor" stroke="none" />
      </svg>
      <div className={styles.head}>
        <h2>
          <Compass size={17} aria-hidden="true" />
          Where to start
        </h2>
        {tasks.length > 1 && (
          <div className={styles.navigation}>
            <button aria-label="Previous task suggestion" onClick={() => step(-1)}>
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span>
              {index + 1} of {tasks.length}
            </span>
            <button aria-label="Next task suggestion" onClick={() => step(1)}>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      {task ? (
        <div className={styles.step}>
          <div aria-live="polite" aria-atomic="true">
            <div key={task.scope + task.id}>
              <h3>{task.title}</h3>
              <p>{recommendation(task, today)}</p>
            </div>
          </div>
          <div className={styles.action}>
            <button
              onClick={() => panel.open({ id: task.id, scope: task.scope, target: detail.target })}
            >
              {detail.review ? "Review request" : detail.target ? detail.action : detail.pending ? "Open request" : "View task"}
              <ArrowRight size={15} aria-hidden="true" />
            </button>
            <span>{task.scope === "PERSONAL" ? "Private task" : task.projectName}</span>
          </div>
        </div>
      ) : (
        <div className={styles.step}>
          <p>There’s nothing to check in this view. See all open work to choose a different task.</p>
          <div className={styles.action}>
            <button onClick={reset}>
              See all open work <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function InsightDashboard({
  open,
  tasks,
  active,
  filter,
  reset,
  today,
  selection,
}: {
  open: InsightTask[];
  tasks: InsightTask[];
  active: string;
  filter: (key: ScheduleKey) => void;
  reset: () => void;
  today: string;
  selection: string;
}) {
  return (
    <div className={styles.dashboard}>
      <Schedule open={open} active={active} filter={filter} />
      <NextStep key={selection} tasks={tasks} today={today} reset={reset} />
    </div>
  );
}
