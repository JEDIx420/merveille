"use client";
import { useEffect, useState } from "react";
import { LoadingState, ErrorState, readResponse } from "@/components/ui";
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

export function ProjectProgress({
  projectId,
  compact = false,
}: {
  projectId: string;
  compact?: boolean;
}) {
  const [progress, setProgress] = useState<{
    project: string;
    data: Progress;
  }>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let controller: AbortController | undefined;
    async function load() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      setError("");
      try {
        const data = await readResponse(
          await fetch(`/api/projects/${projectId}/progress`, { signal }),
        );
        if (!signal.aborted) setProgress({ project: projectId, data });
      } catch (e) {
        if (!signal.aborted)
          setError(
            e instanceof Error ? e.message : "Could not load project progress.",
          );
      }
    }
    load();
    window.addEventListener("workspace:changed", load);
    return () => {
      controller?.abort();
      window.removeEventListener("workspace:changed", load);
    };
  }, [projectId, attempt]);
  if (error)
    return <ErrorState message={error} retry={() => retry((n) => n + 1)} />;
  if (progress?.project !== projectId)
    return <LoadingState label="Loading progress…" variant="chart" />;
  const { data } = progress;
  const max = Math.max(1, ...data.weeks.map((w) => w.count));
  const Title = compact ? "h2" : "h1";
  return (
    <section className={styles.block} aria-label="Project progress">
      <Title>Project progress</Title>
      <div className={styles.content}>
        <div className={styles.summary}>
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
                <span>{formatBusinessDate(w.date).replace(/ 20\d\d/, "")}</span>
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
    </section>
  );
}
