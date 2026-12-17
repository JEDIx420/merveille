"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { ProjectMark } from "@/components/workspace/studio-controls";
import { ClientShare } from "@/components/workspace/client-share";
import { useProjectRefresh } from "@/components/workspace/progress";
import {
  ArrowUpRight,
  Star,
  Columns3,
  Layers,
  List,
  LayoutGrid,
  Tag,
  Search,
} from "lucide-react";
import { portfolioOverview, portfolioLabels, type PortfolioFilter } from "@/shared/portfolio-overview";
import { PortfolioSummary } from "./portfolio-summary";
import { PROJECT_STAGES } from "@/shared/project-onboarding";
import {
  StudioSelect,
  ToolPopover,
} from "@/components/workspace/view-controls";
import { useSession } from "@/components/session";
import { canReadInternalNotes, hasCapability } from "@/server/auth/policy";
import {
  PageHeader,
  LoadingState,
  ErrorState,
  EmptyState,
  readResponse,
} from "@/components/ui";
import { businessDateISO, formatBusinessDate } from "@/shared/config";
import styles from "@/components/workspace/workspace.module.css";
import portfolio from "./portfolio.module.css";
import {
  categoriesFor,
  categoryKey,
  CategoryEditor,
  type CategorizedProject,
} from "./category-editor";
import { ClientProjects, usesClientLibrary } from "@/features/client-projects";

export default function Projects() {
  const { principal } = useSession();
  if (!principal) return <LoadingState variant="cards" />;
  return usesClientLibrary(principal) ? <ClientProjects key={principal.id} /> : <ProjectPortfolio key={principal.id} />;
}

function ProjectPortfolio() {
  const { principal, readWorkspace } = useSession();
  const { revision, reload } = useProjectRefresh();
  const [projects, setProjects] = useState<any[]>([]),
    [favorites, setFavorites] = useState<string[]>([]),
    [view, setView] = useState("BOARD"),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("ALL"),
    [quickFilter,setQuickFilter] = useState<PortfolioFilter>("ALL"),
    [stageFilter,setStageFilter] = useState(""),
    [categoryFilter, setCategoryFilter] = useState(""),
    [sort, setSort] = useState("recent"),
    [editing, setEditing] = useState<CategorizedProject | null>(null),
    [archive, setArchive] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false);
  const canAdd =
    hasCapability(principal, "ADMIN") ||
    hasCapability(principal, "OWNER") ||
    principal?.intakeAccess;
  useEffect(() => {
    try {
      const saved = localStorage.getItem("merveille-project-view");
      if (["BOARD", "LIST", "CARDS"].includes(saved || "")) setView(saved!);
    } catch {}
  }, []);
  function changeView(next: string) {
    setView(next);
    try {
      localStorage.setItem("merveille-project-view", next);
    } catch {}
  }
  async function load(signal: AbortSignal) {
    try {
      const [p, pref] = await Promise.all([
        readWorkspace(`/api/projects?includeArchived=${archive}&handoff=true`, signal),
        readWorkspace("/api/workspace", signal),
      ]);
      if (signal?.aborted) return;
      setProjects(p.projects || []);
      setEditing((current) => current && (p.projects || []).some(
        (row: CategorizedProject & { is_archived?: number }) =>
          row.id === current.id && !row.is_archived && internal(row),
      ) ? current : null);
      setFavorites(pref.favorites || []);
      setError("");
    } catch (e: any) {
      if (signal?.aborted) return;
      setProjects([]);
      setEditing(null);
      setError(e.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [archive, revision, readWorkspace]);
  async function favorite(id: string) {
    setError("");
    setSaving(true);
    try {
      const next = favorites.includes(id)
        ? favorites.filter((x) => x !== id)
        : [...favorites, id];
      const d = await readResponse(
        await fetch("/api/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ favorites: next }),
        }),
      );
      setFavorites(d.favorites);
      window.dispatchEvent(new Event("workspace:preferences"));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  const categories = categoriesFor(projects);
  const category = categories.find((c) => categoryKey(c.name) === categoryFilter);
  const showTeam = projects.some(internal);
  const knownStages: readonly string[] = PROJECT_STAGES;
  const stageNames = new Set(projects.map(stageName));
  const stageOptions = [
    ...knownStages.filter(name => stageNames.has(name)),
    ...Array.from(stageNames).filter(name => !knownStages.includes(name)),
  ];
  const selectedStage = showTeam && stageOptions.includes(stageFilter) ? stageFilter : "";
  const quick = showTeam ? quickFilter : "ALL";
  const filterCount = Number(status !== "ALL") + Number(archive) + Number(!!category) + Number(!!selectedStage);
  const matches = projects.filter(
    (p) =>
      (!selectedStage || stageName(p) === selectedStage) &&
      (!category || categoryKey(p.category?.name || "") === categoryFilter) &&
      (status === "ALL" ||
        (status === "FAVORITES" && favorites.includes(p.id)) ||
        status === p.status) &&
      `${p.name} ${p.code} ${p.site_location || ""} ${stageName(p)} ${p.manager_name || ""} ${p.category?.name || ""}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const today = businessDateISO();
  const summary = portfolioOverview(matches, internal, today);
  const filtered = quick === "ALL" ? matches : matches.filter((p)=>summary.buckets[quick].has(p.id));
  const sortBy = !categories.length && sort === "category" ? "recent" : sort;
  if (sortBy !== "recent") {
    filtered.sort((a, b) => {
      if (sortBy === "category") {
        const order = Number(!a.category) - Number(!b.category)
          || (a.category?.name || "").localeCompare(b.category?.name || "");
        if (order) return order;
      }
      return a.name.localeCompare(b.name);
    });
  }
  function internal(p: { id: string }) {
    return canReadInternalNotes(principal, p.id);
  }
  function stageName(p: any): string {
    return (
      PROJECT_STAGES.find(
        (s) =>
          s.toUpperCase().replaceAll(" ", "_") ===
          p.stage?.toUpperCase().replaceAll(" ", "_"),
      ) ||
      p.stage ||
      "Stage not set"
    );
  }
  function projectCard(p: any) {
    return (
      <article
        key={p.id}
        data-tour="project-card"
        data-view={view}
        className={`${portfolio.card} ${view === "LIST" ? styles.portfolioRow : styles.portfolioCard}`}
      >
        <div className={`${styles.projectIdentity} ${portfolio.identity}`}>
          <ProjectMark name={p.id} tone={p.category?.color} />
          <div className={styles.projectHeading}>
            <span className={styles.muted}>{p.code}</span>
            <Link
              className={portfolio.openProject}
              href={`/projects/${p.id}/${internal(p) ? "tasks" : "overview"}`}
              title={p.name}
            >
              <h2>{p.name}</h2>
            </Link>
          </div>
          <button
            className={styles.favoriteButton}
            disabled={saving}
            aria-pressed={favorites.includes(p.id)}
            aria-label={`${favorites.includes(p.id) ? "Unfavorite" : "Favorite"} ${p.name}`}
            onClick={() => favorite(p.id)}
          >
            <Star
              size={17}
              aria-hidden="true"
              fill={favorites.includes(p.id) ? "currentColor" : "none"}
            />
          </button>
        </div>
        <div className={`${styles.projectBadges} ${portfolio.badges}`}>
          {internal(p) && (!p.is_archived ? (
            <button
              className={portfolio.category}
              data-tour="project-category"
              aria-label={`${p.category ? "Edit category for" : "Add category to"} ${p.name}${p.category ? ", " + p.category.name : ""}`}
              data-project-tone={p.category?.color}
              onClick={() => setEditing(p)}
              type="button"
            >
              <Tag aria-hidden size={13} />
              {p.category?.name || "Add category & color"}
            </button>
          ) : p.category && (
            <span className={portfolio.category} data-project-tone={p.category.color}>{p.category.name}</span>
          ))}
          {view !== "BOARD" && (
            <span className={styles.stageBadge}>{stageName(p)}</span>
          )}
          <span
            className={styles.statusBadge}
            data-status={p.is_archived ? "ARCHIVED" : p.status}
          >
            {p.is_archived
              ? "Archived"
              : p.status === "DRAFT"
                ? "Setup pending"
                : p.status?.toLowerCase()}
          </span>
        </div>
        {p.handoff_id && internal(p) && !p.is_archived ? (
          <div className={portfolio.handoff}>
            <span>Next handoff</span>
            <Link
              href={`/projects/${p.id}/tasks?taskId=${encodeURIComponent(p.handoff_id)}`}
            >
              {p.handoff_title} <ArrowUpRight size={13} aria-hidden />
            </Link>
            <span>
              {p.handoff_assignee ||
                (p.handoff_requested
                  ? `${p.handoff_requested} requested · ${p.manager_name || "Manager"} to confirm`
                  : p.manager_name
                    ? "Assignment by " + p.manager_name
                    : "Needs a manager")}
            </span>
          </div>
        ) : (
          <div className={`${styles.projectManager} ${portfolio.manager}`}>
            <span className={styles.muted}>Manager</span>
            <span>{p.manager_name || "No manager yet"}</span>
          </div>
        )}
        {p.task_count === 0 ? (
          <small className={styles.muted}>No project tasks yet</small>
        ) : p.task_count !== undefined && (
          <div className={styles.projectProgress}>
            <div className={styles.progressCaption}>
              <span>
                {p.completed_count || 0} of {p.task_count} tasks
              </span>
              <span>
                {Math.round(
                  (100 * (p.completed_count || 0)) / Math.max(1, p.task_count),
                )}
                %
              </span>
            </div>
            <progress
              aria-label={`${p.name} progress`}
              className={styles.progress}
              max={p.task_count || 1}
              value={p.completed_count || 0}
            />
            {!p.is_archived && (
              <small
                className={portfolio.date}
                data-late={!!p.next_deadline && p.next_deadline < today}
              >
                {p.next_deadline
                  ? `${p.next_deadline < today ? "Overdue since" : "Due"} ${formatBusinessDate(p.next_deadline)}`
                  : p.handoff_requested_date
                    ? `Requested date · ${formatBusinessDate(p.handoff_requested_date)}`
                    : p.task_count > p.completed_count
                      ? "No confirmed date"
                      : "No open tasks"}
              </small>
            )}
          </div>
        )}
        {internal(p) && (
          <div className={portfolio.shareActions}>
            <ClientShare project={p} compact />
            {hasCapability(principal, "MANAGER", p.id) && !p.is_archived && (
              <Link
                className={styles.reviewStage}
                href={`/projects/${p.id}/overview#project-stages`}
              >
                {p.stage ? "Review stage" : "Add stages"} <ArrowUpRight size={13} aria-hidden />
              </Link>
            )}
          </div>
        )}
      </article>
    );
  }
  // Stage order belongs to each project's plan. Group the portfolio by the
  // current stage without suggesting that every project follows the same steps.
  const byStage = new Map<string, typeof filtered>();
  for (const project of filtered) {
    const name = stageName(project);
    const rows = byStage.get(name);
    if (rows) rows.push(project);
    else byStage.set(name, [project]);
  }
  function lane(stage: string) {
    const rows = byStage.get(stage);
    if (!rows) return null;
    return (
      <section className={portfolio.stage} key={stage} aria-label={stage}>
        <header>
          <span className={portfolio.stageIcon}>
            <Layers size={16} aria-hidden />
          </span>
          <h2>{stage}</h2>
          <span className={portfolio.count}>{rows.length}</span>
        </header>
        <div className={portfolio.contents}>{rows.map(projectCard)}</div>
      </section>
    );
  }
  return (
    <div className={`${styles.workspace} ${portfolio.projects}`}>
      {editing && (
        <CategoryEditor
          project={editing}
          existing={categoriesFor(projects.filter((p) => p.id !== editing.id))}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            setProjects((current) =>
              current.map((p) => p.id === editing.id ? { ...p, category: next } : p),
            );
            setCategoryFilter("");
            setEditing(null);
          }}
        />
      )}
      <PageHeader
        title="Projects"
        actions={
          canAdd && (
            <Link className="btn-primary" href="/projects/new">
              Add project
            </Link>
          )
        }
      />
      {!loading && showTeam && (
        <PortfolioSummary summary={summary} totals={quick==="ALL" ? summary : portfolioOverview(filtered,internal,today)} active={quick} select={setQuickFilter} />
      )}
      <div className={`${styles.portfolioToolbar} ${portfolio.toolbar}`} data-tour="project-tools">
        <label className={styles.searchControl}>
          <Search size={16} aria-hidden="true" />
          <input
            aria-label="Search projects"
            type="search"
            placeholder="Find a project…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <ToolPopover
          label={`Filters${filterCount ? ` (${filterCount})` : ""}`}
        >
          {categories.length > 0 && (
            <label>
              Category
              <StudioSelect
                aria-label="Project category"
                value={category ? categoryFilter : ""}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c.name} value={categoryKey(c.name)}>{c.name}</option>
                ))}
              </StudioSelect>
            </label>
          )}
          <label>
            Sort projects
            <StudioSelect value={sortBy} onChange={(e) => setSort(e.target.value)}>
              <option value="recent">Newest first</option>
              <option value="name">Project name</option>
              {categories.length > 0 && <option value="category">Category</option>}
            </StudioSelect>
          </label>
          {showTeam && (
            <label>
              Project stage
              <StudioSelect value={selectedStage} onChange={(e)=>setStageFilter(e.target.value)}>
                <option value="">All stages</option>
                {stageOptions.map((stage)=><option key={stage} value={stage}>{stage}</option>)}
              </StudioSelect>
            </label>
          )}
          <label>Project status
          <StudioSelect
            aria-label="Project status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {["ALL", "FAVORITES", "DRAFT", "ACTIVE", "PAUSED", "COMPLETED"].map(
              (s) => (
                <option key={s} value={s}>
                  {s === "ALL"
                    ? "All projects"
                    : s === "DRAFT"
                      ? "Setup pending"
                      : s[0] + s.slice(1).toLowerCase()}
                </option>
              ),
            )}
          </StudioSelect>
          </label>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={archive}
              onChange={(e) => {
                setLoading(true);
                setArchive(e.target.checked);
              }}
            />
            Include archived
          </label>
        </ToolPopover>
        <div className={`${styles.viewSwitcher} ${portfolio.modes}`} aria-label="Project views">
          {[
            ["BOARD", "Board", Columns3],
            ["LIST", "List", List],
            ["CARDS", "Cards", LayoutGrid],
          ].map(([v, label, Icon]: any) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => changeView(v)}
            >
              <Icon size={15} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {(filterCount > 0 || search.trim() || quick !== "ALL") && (
        <div className={`${styles.activeFilters} ${portfolio.active}`}>
          <span aria-live="polite">
            {status !== "ALL"
              ? status === "DRAFT"
                ? "Setup pending"
                : status.toLowerCase()
              : "All statuses"}
            {quick !== "ALL" && ` · ${portfolioLabels[quick]}`}
            {selectedStage && ` · ${selectedStage}`}
            {archive && quick === "ALL" ? " · Including archived" : ""}
            {category ? " · " + category.name : ""}
            {" · " +
              filtered.length +
              " " +
              (filtered.length === 1 ? "project" : "projects")}
          </span>
          <button
            onClick={() => {
              setStatus("ALL");
              setStageFilter("");
              setQuickFilter("ALL");
              setCategoryFilter("");
              if (archive) setLoading(true);
              setArchive(false);
              setSearch("");
            }}
          >
            Clear filters
          </button>
        </div>
      )}
      {error && <ErrorState message={error} retry={reload} />}
      {loading ? (
        <LoadingState label="Loading projects…" variant="cards" />
      ) : error && !projects.length ? null : view === "BOARD" ? (
        <div
          className={portfolio.board}
          role="region"
          aria-label="Projects by current stage"
        >
          {byStage.size > 0 ? (
            <div className={portfolio.occupied}>{stageOptions.map(lane)}</div>
          ) : (
            <p role="status">
              {projects.length
                ? "No matches. Try a different view or clear your filters."
                : "No projects available."}
            </p>
          )}
        </div>
      ) : !filtered.length ? (
        <EmptyState
          title="No matching projects"
          description="Try another search or clear your filters."
        />
      ) : (
        <div
          className={
            view === "CARDS" ? styles.portfolioGrid : styles.portfolioList
          }
        >
          {filtered.map(projectCard)}
        </div>
      )}
    </div>
  );
}
