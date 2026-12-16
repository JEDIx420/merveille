"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronRight,
  LockKeyhole,
  FolderOpen,
  Circle,
  ArrowUpRight,
  Search,
} from "lucide-react";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import { canReadInternalNotes } from "@/server/auth/policy";
import {
  PageHeader,
  LoadingState,
  ErrorState,
  readResponse,
  ui,
} from "@/components/ui";
import {
  privateStarters,
  studioExamples,
  dueLabel,
} from "@/components/workspace/routine-templates";
import s from "@/components/workspace/automations.module.css";

type Project = {
  id: string;
  code: string;
  name: string;
  stage: string;
  is_archived: number;
};

function Sketch({ id }: { id: string }) {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {id === "courtyard-house" ? (
        <>
          <path d="M5 21 23 11l20 10-18 10z M5 21v8l20 10 18-10v-8M25 31v8" />
          <path d="m16 21 8-4 8 4-8 4z" fill="currentColor" fillOpacity=".25" />
          <path d="M11 24v8m6-5v8m14-7v8m6-11v7m-6-23 2-4M37 13l4-2M25 9l-2-5" />
        </>
      ) : id === "studio-interiors" ? (
        <>
          <path d="M6 14h36v22H6zM6 25h36M18 14v22m12-22v22" />
          <path
            d="M8 16h8v7H8zm12 11h8v7h-8zm12-11h8v7h-8z"
            fill="currentColor"
            fillOpacity=".25"
          />
          <path d="M21 22l6-5m-3 6 4-3M9 29l2 2 4-3m-6 5 4-2 2 2m18-5 5 5m1-5-6 5" />
        </>
      ) : id === "site-handover" ? (
        <>
          <path
            d="M8 9h27v31H8zM14 17h14m-14 5h11m-11 5h7M13 7h16v5H13z"
            fill="var(--ui-surface)"
          />
          <circle cx="34" cy="31" r="10" fill="var(--ui-surface)" />
          <path d="m29 31 3 3 6-6" />
        </>
      ) : id === "site-visit" ? (
        <>
          <path
            d="M3 31l20 11 22-12-20-11z"
            strokeDasharray="2 3"
            opacity=".55"
          />
          <path d="M7 18l14-8 11 6-14 8zM7 18v13l11 6V24m0 13 14-8V16" />
          <path
            d="M21 23v-5l8-4 12 6-8 4-12-6m20 2v10l-8 4V24m0 10-12-6v-5"
            fill="var(--ui-surface)"
          />
          <path
            d="M10 24l5 3v4l-5-3zm14-1 6 3v4l-6-3z"
            fill="currentColor"
            fillOpacity=".25"
          />
        </>
      ) : id === "drawing-package" ? (
        <>
          <path
            d="m4 19 19-11 21 11-19 11z"
            fill="currentColor"
            fillOpacity=".12"
          />
          <path d="m4 24 21 11 19-11M4 29l21 11 19-11" />
          <path d="m11 19 12-7 14 7-12 7zM17 16l14 7m-1-8-6 4m-3 2-3 2" />
        </>
      ) : (
        <>
          <path d="M8 26v9m12 0v7m19-18v8m-4-19V8m-20 8V9" opacity=".6" />
          <path
            d="m7 25 19-11 14 7-19 12z"
            fill="currentColor"
            fillOpacity=".12"
          />
          <path d="M7 25v3l14 8 19-12v-3M21 33v3M3 23v-7l8 4v2m0 9v8M3 23v11m0-11 4 2M28 15v-5l8-5v13M27 37l9-5v8m-9-3v7m-11-25V9l-7-4v9m7-5 7-4v10" />
          <path d="m15 24 7-4 5 3-7 4z" />
        </>
      )}
    </svg>
  );
}
export default function AutomationHub() {
  const { principal } = useSession();
  const [projects, setProjects] = useState<Project[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [starter, setStarter] = useState(privateStarters[0]);
  const examples = studioExamples.includes(starter);
  const internal =
    !!principal &&
    (hasCapability(principal, "ADMIN") ||
      hasCapability(principal, "OWNER") ||
      principal.projectMemberships.some((m) =>
        (m.roles || [m.projectRole]).some((r) =>
          ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r || ""),
        ),
      ));
  async function load() {
    setLoading(true);
    try {
      const d = await readResponse(await fetch("/api/projects"));
      setProjects(d.projects || []);
      setError("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (internal) load();
    else setLoading(false);
  }, [internal]);
  if (!internal)
    return (
      <div className={ui.page}>
        <PageHeader title="Automations" />
        <p>Automations are available to internal workspace members.</p>
      </div>
    );
  const permitted = projects.filter(
    (p) => !p.is_archived && canReadInternalNotes(principal, p.id),
  );
  const matches = permitted.filter((p) =>
    (p.code + " " + p.name).toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <div className={s.hub}>
      <PageHeader
        title="Automations"
        description="Pick a template and customise the tasks. Save it once to reuse it any time."
        actions={
          <Link
            data-tour="routines"
            className={ui.button}
            href="/waiting/automations"
          >
            <LockKeyhole size={15} aria-hidden />
            My routines
            <ArrowUpRight size={16} aria-hidden />
          </Link>
        }
      />
      <section
        data-tour="routine-templates"
        className={s.showcase}
        aria-label="Private task templates"
      >
        <div className={s.choices}>
          <header
            className={s.groups}
            role="group"
            aria-label="Template collection"
          >
            <button
              type="button"
              aria-pressed={!examples}
              onClick={() => setStarter(privateStarters[0])}
            >
              Everyday tasks
            </button>
            <button
              type="button"
              aria-pressed={examples}
              onClick={() => setStarter(studioExamples[0])}
            >
              Studio examples
            </button>
          </header>
          <div role="group" aria-label="Choose a task set">
            {(examples ? studioExamples : privateStarters).map((t) => (
              <button
                key={t.id}
                onClick={() => setStarter(t)}
                aria-pressed={starter === t}
              >
                <Sketch id={t.id} />
                <span>
                  <strong>{t.name}</strong>
                  <small>{t.description}</small>
                </span>
                <ChevronRight size={15} aria-hidden />
              </button>
            ))}
          </div>
        </div>
        <div className={s.sample}>
          <div className={s.sampleTop}>
            <span>
              <LockKeyhole size={14} aria-hidden />
              Only you
            </span>
            <span>If you run it today</span>
          </div>
          <div aria-live="polite" aria-atomic>
            <h3>{starter.name}</h3>
            <ul key={starter.id} className={s.sampleList}>
              {starter.definition.actions.map((a) => (
                <li key={a.title}>
                  <Circle aria-hidden size={15} />
                  <span>{a.title}</span>
                  <small>{dueLabel(a.dueDays)}</small>
                </li>
              ))}
            </ul>
          </div>
          <div className={s.sampleEnd}>
            <p>
              Edit the tasks and dates before you save. Choose{" "}
              <strong>Run now</strong> to create them.
            </p>
            <Link
              className={ui.button}
              href={"/waiting/automations?template=" + starter.id}
            >
              Use template
              <ArrowRight size={15} aria-hidden />
            </Link>
          </div>
        </div>
      </section>
      <section data-tour="project-rules" className={s.projectList}>
        <div className={s.row}>
          <div>
            <h2>Project rules</h2>
            <p>
              Try a handoff or a reminder against project work. Your team can
              review drafts. Tests leave tasks and inboxes unchanged.
            </p>
          </div>
          {permitted.length > 5 && (
            <label className={s.search}>
              <Search size={15} aria-hidden />
              <input
                type="search"
                aria-label="Find a project"
                placeholder="Find a project"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          )}
        </div>
        {loading ? (
          <LoadingState label="Loading projects…" variant="cards" />
        ) : error ? (
          <ErrorState message={error} retry={load} />
        ) : !permitted.length ? (
          <p>Project rules appear when you join an active project team.</p>
        ) : !matches.length ? (
          <p>
            No project matches your search.{" "}
            <button onClick={() => setSearch("")}>Clear search</button>
          </p>
        ) : (
          <div className={s.projects}>
            {matches.map((p) => (
              <Link key={p.id} href={`/projects/${p.id}/automations`}>
                <FolderOpen aria-hidden size={20} />
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {p.code} · {p.stage}
                  </small>
                </span>
                <span>Open rules</span>
                <ChevronRight aria-hidden size={16} />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
