"use client";
import { useEffect, useState } from "react";
import { LoadingState, ErrorState } from "@/components/ui";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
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
        setError(
          e instanceof Error ? e.message : "Could not load project progress.",
        );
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
  if (progress?.project !== projectId)
    return <LoadingState label="Loading progress…" variant="chart" />;
  const { data } = progress;
  const max = Math.max(1, ...data.weeks.map((w) => w.count));
  const Title = compact ? "h2" : "h1";
  return (
    <section
      className={styles.block}
      aria-label="Project progress"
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
      <p className={styles.scope}>
        Counts this project’s tasks and subtasks. Private, cancelled and deleted
        tasks are excluded.
      </p>
      {data.total ? (
        <div className={styles.content}>
          <div className={styles.summary} aria-live="polite" aria-atomic="true">
            <div>
              <strong>{data.percent}%</strong> complete
            </div>
            <progress
              value={data.percent}
              max={100}
              aria-label="Tasks completed"
            />
            <dl>
              {(
                [
                  ["Completed", data.completed],
                  ["Open", data.open],
                  ["Overdue", data.overdue],
                  ["Total tasks", data.total],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd data-late={label === "Overdue" && value > 0}>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className={styles.history}>
            <h3>Weekly task completions</h3>
            <div
              className={styles.chart}
              role="img"
              aria-label={data.weeks
                .map((w) => `${w.date}: ${w.count} completions`)
                .join("; ")}
            >
              {data.weeks.map((w) => (
                <div key={w.date}>
                  <strong>{w.count}</strong>
                  <i style={{ height: `${(w.count / max) * 88}px` }} />
                  <span>
                    {formatBusinessDate(w.date).replace(/ 20\d\d/, "")}
                  </span>
                </div>
              ))}
            </div>
            <p>
              {data.historyAvailable
                ? "Last eight weeks. Tasks finished again after reopening count as another completion."
                : "No completions recorded in the last eight weeks."}
            </p>
          </div>
        </div>
      ) : (
        <p className={styles.empty} role="status">
          No tasks to count in this project yet. Add a task here or choose this
          project when creating one in My Tasks.
        </p>
      )}
      <Link className={styles.tasks} href={`/projects/${projectId}/tasks`}>
        View project tasks
      </Link>
    </section>
  );
}
