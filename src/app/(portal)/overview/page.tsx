"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, ChevronRight, Megaphone } from "lucide-react";
import { useSession } from "@/components/session";
import { canReadInternalNotes, hasCapability } from "@/server/auth/policy";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { ProjectMark } from "@/components/workspace/studio-controls";
import { StudioSelect } from "@/components/workspace/view-controls";
import { TaskWorkspace } from "@/components/workspace/task-workspace";
import { TaskLink } from "@/components/workspace/task-panel";
import {
  ProjectProgress,
  useProjectRefresh,
} from "@/components/workspace/progress";
import type { ProjectCategory } from "@/shared/project-category";
import { WorkBriefing } from "@/components/workspace/work-insights";
import { formatBusinessDate } from "@/shared/config";
import { FlowArt } from "./flow-art";
import styles from "./home.module.css";

type Project = {
  id: string;
  name: string;
  code: string;
  stage?: string;
  task_count?: number;
  completed_count?: number;
  category?: ProjectCategory;
};
type Decision = {
  id: string;
  link: string;
  title: string;
  projectName?: string;
  projectCode?: string;
};

export default function Home() {
  const { principal, readWorkspace } = useSession();
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [tracking, setTracking] = useState("");
  const [error, setError] = useState("");
  const { revision, reload } = useProjectRefresh();
  const [loading, setLoading] = useState(true);
  const internal =
    principal &&
    (hasCapability(principal, "ADMIN") ||
      hasCapability(principal, "OWNER") ||
      principal.projectMemberships.some((m) =>
        (m.roles || [m.projectRole]).some((r) =>
          ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r || ""),
        ),
      ));
  useEffect(() => {
    if (!principal) return;
    if (!internal) {
      router.replace("/projects");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    const failed = (e: Error) => {
      if (!signal.aborted) setError(e.message);
    };
    readWorkspace("/api/projects", signal)
      .then((p) => {
        if (!signal.aborted) setProjects(p.projects || []);
      })
      .catch((e) => {
        if (!signal.aborted) setProjects([]);
        failed(e);
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    readWorkspace("/api/dashboard/waiting", signal)
      .then((w) => {
        if (!signal.aborted)
          setDecisions(
            (w.items || []).filter(
              (x: { entityType: string }) => !/TASK/.test(x.entityType),
            ),
          );
      })
      .catch((e) => {
        if (!signal.aborted) setDecisions([]);
        failed(e);
      });
    return () => controller.abort();
  }, [principal, internal, router, readWorkspace, revision]);

  if (!internal) return <LoadingState variant="dashboard" />;
  const canPrepare = hasCapability(principal, "ADMIN") || hasCapability(principal, "MANAGER");
  const available = projects.filter((p) =>
    canReadInternalNotes(principal, p.id),
  );
  const selected =
    available.find((p) => p.id === tracking) ??
    available.find((p) => p.task_count) ??
    available[0];
  return (
    <div className={styles.home}>
      <header className={styles.greeting}>
        <div>
          <h1>
            Hello{principal?.name ? ", " + principal.name.split(" ")[0] : ""}
          </h1>
          <p>{formatBusinessDate(new Date())}</p>
        </div>
        <FlowArt compact />
        <Link
          data-tour="announce"
          className={styles.announce}
          aria-label={canPrepare ? "New team announcement" : "Announcements"}
          href={canPrepare ? "/notifications?action=team-announcement" : "/notifications?action=announcements"}
        >
          <Megaphone size={16} aria-hidden />
          <span className={styles.longLabel}>
            {canPrepare ? "New team announcement" : "Announcements"}
          </span>
          <span className={styles.shortLabel}>
            {canPrepare ? "Announce" : "News"}
          </span>
        </Link>
      </header>
      {error && <ErrorState message={error} retry={reload} />}
      {decisions.length > 0 && (
        <section className={styles.decisions}>
          <h2>Needs your decision</h2>
          {decisions.slice(0, 4).map((d) => (
            <TaskLink key={d.id} href={d.link}>
              <span>
                {d.title}
                <small>{d.projectName || d.projectCode}</small>
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </TaskLink>
          ))}
        </section>
      )}
      <div className={styles.columns}>
        <div data-tour="brief" className={styles.focus}>
          <FlowArt />
          <WorkBriefing compact />
        </div>
        <section data-tour="recent" className={styles.recent}>
          <div className={styles.heading}>
            <h2>Recent projects</h2>
            <Link href="/projects">
              All projects <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
          {loading ? (
            <LoadingState label="Loading projects…" variant="cards" />
          ) : !projects.length ? (
            !error && (
              <EmptyState
                title="No projects yet"
                description="Projects you create or join will appear here."
                action={principal && (hasCapability(principal, "ADMIN") || hasCapability(principal, "OWNER") || principal.intakeAccess) ? (
                  <Link className="btn-primary" href="/projects/new">Create your first project</Link>
                ) : undefined}
              />
            )
          ) : (
            projects.slice(0, 3).map((p) => (
              <Link
                className={styles.project}
                href={`/projects/${p.id}/${canReadInternalNotes(principal, p.id) ? "tasks" : "overview"}`}
                key={p.id}
              >
                <ProjectMark name={p.id} tone={p.category?.color} />
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {[p.category?.name, p.code, p.stage?.replaceAll("_", " ")]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                {p.task_count !== undefined && (
                  <span className={styles.count}>
                    {p.task_count
                      ? `${p.completed_count || 0}/${p.task_count} done`
                      : "No tasks"}
                  </span>
                )}
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            ))
          )}
        </section>
      </div>
      <TaskWorkspace compact />
      {selected && (
        <section data-tour="progress" className={styles.progress}>
          <div className={styles.heading}>
            {available.length > 1 && (
              <label>
                Track project
                <StudioSelect
                  aria-label="Track project"
                  title={selected.name}
                  value={selected.id}
                  onChange={(e) => setTracking(e.target.value)}
                >
                  {available.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.task_count !== undefined
                        ? ` (${p.completed_count || 0}/${p.task_count})`
                        : ""}
                    </option>
                  ))}
                </StudioSelect>
              </label>
            )}
            <Link href={`/projects/${selected.id}/progress`}>
              {selected.name}
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <ProjectProgress
            key={selected.id}
            projectId={selected.id}
            onRefresh={reload}
            compact
          />
        </section>
      )}
    </div>
  );
}
