"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FileCheck2 } from "lucide-react";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  readResponse,
  ui,
} from "@/components/ui";
import type { WaitingItem } from "@/server/domain/dashboard/service";
import { formatBusinessDate } from "@/shared/config";
import styles from "./reviews.module.css";

export default function Reviews() {
  const [rows, setRows] = useState<WaitingItem[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setRows(null);
    fetch("/api/dashboard/waiting", { signal: controller.signal })
      .then(readResponse)
      .then(({ items }: { items: WaitingItem[] }) => {
        if (!controller.signal.aborted) {
          setRows(
            items.filter(
              (item) =>
                item.entityType === "DRAWING_REVIEW" ||
                item.entityType === "DRAWING_RELEASE",
            ),
          );
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className={ui.page}>
      <PageHeader
        title="Reviews"
        description="Deliverable revisions waiting for your decision."
        actions={<Link href="/help#drawings">How reviews work</Link>}
      />
      {error ? (
        <ErrorState message={error} retry={() => setAttempt((n) => n + 1)} />
      ) : rows === null ? (
        <LoadingState label="Loading your reviews…" />
      ) : !rows.length ? (
        <EmptyState
          title="No deliverables waiting for you"
          description="New review and release requests will appear here."
          action={
            <Link className="btn-secondary" href="/projects">
              Browse projects
            </Link>
          }
        />
      ) : (
        <ul className={styles.list}>
          {rows.map((item) => (
            <li key={item.id}>
              <Link href={item.link}>
                <FileCheck2 size={20} aria-hidden="true" />
                <span>
                  <small>
                    {item.projectCode} · {item.projectName}
                  </small>
                  <strong>{item.title}</strong>
                  <small>Requested {formatBusinessDate(item.createdAt)}</small>
                </span>
                <span className={styles.action}>
                  {item.entityType === "DRAWING_RELEASE"
                    ? "Review for release"
                    : "Review deliverable"}
                  <ArrowUpRight size={16} aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
