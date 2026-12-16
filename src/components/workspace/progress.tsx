"use client";
import { useEffect, useState } from "react";
import { LoadingState, ErrorState } from "@/components/ui";
import Link from "next/link";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { WorkDial } from "./work-dial";
import { addCalendarDays } from "@/shared/work-insights";
import { readWorkspaceJSON } from "@/components/workspace-read";
import { formatBusinessDate } from "@/shared/config";
import styles from "./progress.module.css";

type Progress = {
  completed: number;
  open: number;
  overdue: number;
  total: number;
  percent: number;
  historyAvailable: boolean;
  weeks: { date: string; count: number }[];
};

/** Refresh after successful writes and when returning from another tab.
 * No polling or personal task data is needed for the project counts. */
export function useProjectRefresh() {
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const changed = () => refresh((value) => value + 1);
    const visible = () => {
      if (document.visibilityState === "visible") changed();
    };
    window.addEventListener("workspace:changed", changed);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("workspace:changed", changed);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  return { revision, reload: () => refresh((value) => value + 1) };
}

export function ProjectProgress({
  projectId,
  compact = false,
  onRefresh,
}: {
  projectId: string;
  compact?: boolean;
  onRefresh?: () => void;
}) {
  const [progress, setProgress] = useState<{
    project: string;
    data: Progress;
  }>();
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState(false);
  const { revision, reload } = useProjectRefresh();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setUpdating(true);
    setError("");
    readWorkspaceJSON(`/api/projects/${projectId}/progress`, signal)
      .then((data) => {
        if (!signal.aborted) setProgress({ project: projectId, data });
      })
      .catch((e) => {
        if (signal.aborted) return;
        setProgress(undefined);
        setError(e instanceof Error ? e.message : "Could not load project progress.");
      })
      .finally(() => {
        if (!signal.aborted) setUpdating(false);
      });
    return () => controller.abort();
  }, [projectId, revision]);
  function refresh() {
    reload();
    onRefresh?.();
  }
  if (error) return <ErrorState message={error} retry={refresh} />;
  if (progress?.project !== projectId) return <LoadingState label="Loading progress…" variant="chart" />;
  const { data } = progress;

  const Title = compact ? "h2" : "h1";
  return (
    <section
      className={styles.block}
      aria-label="Project progress"
      data-tour="project-progress"
      aria-busy={updating}
    >
      <div className={styles.heading}>
        <Title>Project progress</Title>
        <button
          type="button"
          aria-label="Refresh project progress"
          disabled={updating}
          onClick={refresh}
        >
          <RefreshCw size={14} aria-hidden="true" />
          {updating ? "Updating…" : "Refresh"}
        </button>
      </div>
      {data.total ? (
        <div className={styles.content}>
          <div className={styles.summary} aria-live="polite" aria-atomic="true">
            <WorkDial
              segments={[
                { key: "done", count: data.completed, color: "var(--studio-teal)" },
                { key: "open", count: data.open - data.overdue, color: "var(--ui-control-border)" },
                { key: "late", count: data.overdue, color: "var(--ui-danger)" },
              ]}
            >
              <strong>{data.percent}%</strong> complete
            </WorkDial>
            <dl>
              {[
                ["Completed", data.completed],
                ["Open", data.open],
                ["Overdue", data.overdue],
                ["Total tasks", data.total],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd data-late={label === "Overdue" && !!value}>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <History key={projectId} weeks={data.weeks} />
        </div>
      ) : (
        <p className={styles.empty} role="status">
          No tasks to count in this project yet. Add a task here or choose this project when creating one
          in My Tasks.
        </p>
      )}
      <div className={styles.footer}>
        <p>Includes project tasks and subtasks. Excludes private, cancelled and deleted tasks.</p>
        <Link className={styles.tasks} href={`/projects/${projectId}/tasks`}>
          View project tasks <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

function History({ weeks }: { weeks: Progress["weeks"] }) {
  const [range, setRange] = useState(8);
  const [active, setActive] = useState("");
  const visible = weeks.slice(-range);
  const selected = visible.find((w) => w.date === active);
  const max = Math.max(1, ...visible.map((w) => w.count));
  const total = visible.reduce((n, w) => n + w.count, 0);
  const interval = (date: string) =>
    `${formatBusinessDate(date)} – ${formatBusinessDate(addCalendarDays(date, 6))}`;
  const completed = (count: number) => `${count} ${count === 1 ? "completion" : "completions"}`;
  return (
    <section className={styles.history} aria-label="Completion history">
      <div className={styles.heading}>
        <h3>Weekly task completions</h3>
        <div role="group" aria-label="History range">
          {[4, 8].map((n) => (
            <button
              key={n}
              aria-pressed={range === n}
              onClick={() => {
                setActive("");
                setRange(n);
              }}
            >
              {n} weeks
            </button>
          ))}
        </div>
      </div>
      {total > 0 ? (
        <div
          className={styles.chart}
          role="group"
          aria-label="Choose a week"
          style={{ gridTemplateColumns: `repeat(${visible.length},minmax(0,1fr))` }}
        >
          {visible.map((w) => (
            <button
              key={w.date}
              aria-label={`${interval(w.date)}, ${completed(w.count)}`}
              aria-pressed={active === w.date}
              onClick={() => setActive(active === w.date ? "" : w.date)}
            >
              <strong>{w.count}</strong>
              <i style={{ height: `${(w.count / max) * 72}px` }} />
              <span>{formatBusinessDate(w.date).replace(/ \d{4}$/, "")}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className={styles.noHistory}>No completions recorded in the last {range} weeks.</p>
      )}
      {total > 0 && (
        <p aria-live="polite">
          {selected
            ? `${interval(selected.date)} · ${completed(selected.count)}`
            : `${completed(total)} in ${range} weeks. Reopened tasks count again when finished.`}
        </p>
      )}
    </section>
  );
}
