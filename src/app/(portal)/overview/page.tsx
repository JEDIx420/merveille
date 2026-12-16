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
import { Pavilion } from "./pavilion";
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
        <StudioElevation />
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
          <Pavilion />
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
                description="Open Projects to start your first draft or see work shared with you."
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

/** Original elevation motif. No project files or inferred progress. */
function StudioElevation() {
  return (
    <svg
      viewBox="0 0 370 74"
      width="370"
      height="74"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth=".85"
    >
      <defs>
        <linearGradient id="studio-roof" x1="0" x2="1" y1="0" y2="0">
          <stop stopColor="var(--orchard)" />
          <stop offset=".46" stopColor="var(--citrine)" />
          <stop offset="1" stopColor="var(--dusk)" />
        </linearGradient>
      </defs>
      <path
        opacity=".45"
        d="M0 65H370M26 69h308M62 7v65m88-70v70m75-67v67m61-47v47M41 32h284M108 11h186M96 39h216M36 14h61m-44-3v7m-3-2 6-5m101 0 6-5m-3-3v10"
      />
      <path d="M43 65V34h92V14h100v20h61v31M32 34h109v-4H32zM122 14h126v-4H122zM187 34h123v-4H187zM141 34h46v31h-46zM130 65v-8h57m-63 8v-4h63M52 38h59v23H52zM76 38v23m16 0V38m19 0h15v27M144 17h41v13h-41zm20 0v13m28 0V14m-42 51V41h19v16M200 65V39h76v26m-54 0V39m4 0v26m22 0V39m3 0v26m32-26v26M40 65h274" />
      <path
        className={styles.roof}
        stroke="url(#studio-roof)"
        strokeWidth="1.9"
        strokeLinecap="round"
        pathLength="1"
        d="M32 30H135V14H122V10H248V14H235V30H310"
      />
      <path
        opacity=".75"
        stroke="var(--citrine)"
        strokeWidth="2"
        d="M196 17v11m5 0V17m5 0v11m5 0V17m5 0v11m5 0V17m5 0v11m5 0V17M116 38v24m5-24v24"
      />
      <path d="M326 65V41m-6 8 6 9 8-14m-9 10c-13 5-20-3-16-11-6-6-3-15 4-17-1-11 15-17 22-7 8-3 15 8 11 14 9 9-1 20-10 18-3 5-8 6-11 3ZM25 65V51m-1 7c-10 2-13-5-10-10-2-7 8-11 12-7 11-1 14 14 3 16l-4 2" />
    </svg>
  );
}
