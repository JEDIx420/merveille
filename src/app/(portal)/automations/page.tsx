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
              Team examples
            </button>
          </header>
          <div role="group" aria-label="Choose a task set">
            {(examples ? studioExamples : privateStarters).map((t) => (
              <button
                key={t.id}
                onClick={() => setStarter(t)}
                aria-pressed={starter === t}
              >
                <t.icon size={38} strokeWidth={1.6} aria-hidden />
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
