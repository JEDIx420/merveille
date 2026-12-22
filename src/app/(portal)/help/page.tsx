"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { chapterFor, tourRoutes } from "@/features/guides/tours";
import {
  LayoutDashboard,
  ListTodo,
  FolderOpen,
  Inbox,
  ChartNoAxesCombined,
  Zap,
  ListRestart,
  CircleUser,
  Archive,
  Users,
  Trash2,
  MessageCircleQuestion,
  Compass,
  Play,
  Search,
  X,
  ChevronRight,
  CircleHelp,
  Check,
  Clock3,
  SlidersHorizontal,
} from "lucide-react";
import { useSession } from "@/components/session";
import {
  helpArticles,
  helpCategories,
  searchHelp,
  type HelpArticle,
  type HelpAudience,
  type HelpCategory,
} from "@/shared/help";
import { StudioSelect } from "@/components/workspace/view-controls";
import styles from "./page.module.css";

const symbols: Record<string, typeof LayoutDashboard> = {
  "/overview": LayoutDashboard,
  "/waiting": ListTodo,
  "/projects": FolderOpen,
  "/notifications": Inbox,
  "/insights": ChartNoAxesCombined,
  "/automations": Zap,
  "/waiting/automations": ListRestart,
  "/profile": CircleUser,
  "/archive": Archive,
  "/trash": Trash2,
  "/people": Users,
};
const audienceOptions: HelpAudience[] = [
  "Team",
  "Managers",
  "Clients",
  "Consultants",
  "Administrators",
  "Owners",
  "Lead intake",
];
export default function HelpCentre() {
  const { principal } = useSession();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<HelpCategory | undefined>();
  const [audience, setAudience] = useState<HelpAudience | undefined>();
  const [selected, setSelected] = useState("first-day");
  const [expanded, setExpanded] = useState(false);
  const routes = principal ? tourRoutes(principal) : [];
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const results = useMemo(
    () => searchHelp(query, category, audience),
    [query, category, audience],
  );
  const article =
    helpArticles.find((a) => a.id === selected) || helpArticles[0];
  const searching = !!query.trim() || !!category || !!audience;
  const roles = principal?.roles || [];
  const memberships = principal?.projectMemberships || [];
  const allowedAudience = new Set<HelpAudience>(["Everyone"]);
  if (roles.includes("ADMIN")) allowedAudience.add("Administrators");
  if (roles.includes("OWNER")) allowedAudience.add("Owners");
  if (
    roles.some((r) => ["ADMIN", "OWNER"].includes(r)) ||
    principal?.intakeAccess
  )
    allowedAudience.add("Lead intake");
  if (
    roles.some((r) => ["ADMIN", "OWNER"].includes(r)) ||
    memberships.some((m) =>
      (m.roles || [m.projectRole]).some((r) =>
        ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r || ""),
      ),
    )
  )
    allowedAudience.add("Team");
  if (memberships.some((m) => (m.roles || [m.projectRole]).includes("MANAGER")))
    allowedAudience.add("Managers");
  if (
    memberships.some((m) => (m.roles || [m.projectRole]).includes("CONSULTANT"))
  )
    allowedAudience.add("Consultants");
  if (
    memberships.some((m) =>
      (m.roles || [m.projectRole]).some((r) =>
        ["MAIN_CLIENT", "CLIENT_REP"].includes(r || ""),
      ),
    )
  )
    allowedAudience.add("Clients");
  const canUseAction = article.audience.some((a) => allowedAudience.has(a));
  useEffect(() => {
    const sync = () => {
      const url = new URL(window.location.href);
      const id = url.hash.slice(1) || url.searchParams.get("article") || "";
      if (helpArticles.some((a) => a.id === id)) {
        setSelected(id);
        requestAnimationFrame(() =>
          heading.current?.scrollIntoView({ block: "start" }),
        );
      } else if (id === "guided-tours")
        document.getElementById(id)?.scrollIntoView();
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);
  function openArticle(id: string) {
    setSelected(id);
    setCopied(false);
    setCopyError("");
    window.history.pushState(null, "", `/help#${id}`);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "start", behavior: "auto" });
    });
  }
  function clear() {
    setQuery("");
    setCategory(undefined);
    setAudience(undefined);
  }
  return (
    <div className={styles.help}>
      <header className={styles.hero}>
        <div className={styles.titleRow}>
          <div>
            <h1>Help & guides</h1>
            <p>Take a guided tour or find the steps for a specific task.</p>
          </div>
          <button
            type="button"
            className={styles.ask}
            onClick={() => window.dispatchEvent(new Event("workspace:ask"))}
          >
            <MessageCircleQuestion size={17} aria-hidden />
            Ask a question
          </button>
        </div>
        <svg
          className={styles.drafting}
          viewBox="0 0 280 158"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          aria-hidden
        >
          <path
            opacity=".28"
            d="M8 121h269M4 43h232M50 20v128M159 0v158M230 16v127M70 144 257 11M53 24h205M18 92h226M106 13v130"
          />
          <circle cx="159" cy="82" r="61" strokeDasharray="2 3" />
          <circle cx="159" cy="82" r="52" />
          <circle cx="159" cy="82" r="46" opacity=".5" />
          <path
            d="m179 42-12 44-29 36 13-44z"
            fill="currentColor"
            fillOpacity=".24"
          />
          <path d="m179 42-12 44-16-8z" fill="currentColor" />
          <circle cx="159" cy="82" r="5" fill="var(--ui-surface)" />
          <path d="M41 107h56L41 52zm8-8h28L49 72zM155 19h8m-4-4v8m-4 121h8m-4-4v8m-67-66h8m-4-4v8m122-4h8m-4-4v8M41 115v12m56-12v12m-60-3 8-7m48 7 8-7" />
        </svg>
        <div className={styles.searchWrap}>
          <Search size={20} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search help articles"
            placeholder="Try “assign a task”, “deliverable revision” or “restore”…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              aria-label="Clear help search"
              onClick={() => setQuery("")}
            >
              <X size={17} />
            </button>
          )}
        </div>
        <div className={styles.popular}>
          <span>Quick answers</span>
          {(allowedAudience.has("Team")
            ? [
                ["announcements", "Team announcements"],
                ["assignment", "Awaiting confirmation"],
                ["trash", "Restore a task"],
              ]
            : [
                ["drawings", "Deliverable revisions"],
                ["files", "Download a file"],
                ["access", "Sign in"],
              ]
          ).map(([id, label]) => (
            <button key={id} onClick={() => openArticle(id)}>
              {label}
            </button>
          ))}
        </div>
      </header>
      {principal && !searching && (
        <section
          className={styles.tours}
          id="guided-tours"
          data-tour="tours"
          aria-label="Guided tours"
        >
          <header>
            <h2>Guided tours</h2>
            {routes.length > 6 && (
              <button
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "Show fewer" : "All " + routes.length + " tours"}
                <ChevronRight size={14} aria-hidden />
              </button>
            )}
          </header>
          <div className={styles.tourGrid}>
            {routes.slice(0, expanded ? routes.length : 6).map((route) => {
              const chapter = chapterFor(route, principal),
                Icon = symbols[route] || Compass;
              const content = (
                <>
                  <Icon size={19} aria-hidden />
                  <span>{chapter.title}</span>
                  <Play size={13} aria-hidden />
                </>
              );
              const label = "Tour " + chapter.title;
              return route === "/help" ? (
                <button
                  key={route}
                  aria-label={label}
                  onClick={() =>
                    window.dispatchEvent(new Event("workspace:tour"))
                  }
                >
                  {content}
                </button>
              ) : (
                <Link
                  href={route + "?tour=start"}
                  prefetch={false}
                  key={route}
                  aria-label={label}
                >
                  {content}
                </Link>
              );
            })}
          </div>
          <p>
            Already inside a project? Choose <b>Tour</b> at the top of any page to explore its tools.
          </p>
        </section>
      )}
      <div className={styles.filters}>
        <div className={styles.categories} aria-label="Help categories">
          <button
            aria-pressed={!category}
            onClick={() => setCategory(undefined)}
          >
            All guides
          </button>
          {helpCategories.map((c) => (
            <button
              key={c}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <label className={styles.audience}>
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>Guides for</span>
          <StudioSelect
            aria-label="Help guide audience"
            value={audience || ""}
            onChange={(e) =>
              setAudience(
                (e.target.value || undefined) as HelpAudience | undefined,
              )
            }
          >
            <option value="">Everyone</option>
            {audienceOptions.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </StudioSelect>
        </label>
      </div>
      <div className={styles.library}>
        <aside className={styles.index} aria-label="Help article index">
          <div className={styles.indexHeading}>
            <h2>{searching ? "Matching guides" : "Browse the field guide"}</h2>
            <span role="status">
              {results.length} {results.length === 1 ? "guide" : "guides"}
            </span>
          </div>
          <div className={styles.articleList}>
            {results.map((a) => (
              <button
                key={a.id}
                aria-current={a.id === selected ? "page" : undefined}
                onClick={() => openArticle(a.id)}
              >
                <span className={styles.articleCategory}>{a.category}</span>
                <strong>{a.title}</strong>
                <span>{a.summary}</span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            ))}
          </div>
          {results.length === 0 && (
            <div className={styles.empty}>
              <CircleHelp size={24} aria-hidden="true" />
              <h3>No matching guide yet</h3>
              <p>
                Try a shorter phrase such as “assign”, “delete” or “deliverable”.
                You can also clear the filters and browse.
              </p>
              <button onClick={clear}>Clear search and filters</button>
            </div>
          )}
          <p className={styles.indexNote}>
            These guides explain the workspace. They never change your identity
            or permissions.
          </p>
        </aside>
        <article
          className={styles.article}
          aria-label="Selected help article"
          id={selected}
        >
          <header className={styles.articleHeader}>
            <span className={styles.articleCategory}>{article.category}</span>
            <h2 ref={heading} tabIndex={-1}>
              {article.title}
            </h2>
            <p>{article.summary}</p>
            <div className={styles.articleMeta}>
              <span>
                <Clock3 size={14} aria-hidden="true" />
                {Math.max(
                  2,
                  Math.ceil(
                    article.sections
                      .flatMap((s) => [
                        s.text || "",
                        s.tip || "",
                        ...(s.steps || []),
                      ])
                      .join(" ")
                      .split(/\s+/).length / 170,
                  ),
                )}{" "}
                min read
              </span>
              <span>{article.audience.join(", ")}</span>
              <button
                type="button"
                onClick={async () => {
                  setCopyError("");
                  try {
                    await navigator.clipboard.writeText(
                      `${window.location.origin}/help#${article.id}`,
                    );
                    setCopied(true);
                  } catch {
                    setCopyError(
                      "Select and copy the address in your browser to share this guide.",
                    );
                  }
                }}
              >
                {copied ? (
                  <>
                    <Check size={13} aria-hidden="true" />
                    Link copied
                  </>
                ) : (
                  "Copy guide link"
                )}
              </button>
            </div>
            {copyError && (
              <p role="status" className={styles.copyError}>
                {copyError}
              </p>
            )}
          </header>
          <div className={styles.articleBody}>
            {article.sections.map((s) => (
              <section key={s.title}>
                <h3>{s.title}</h3>
                {s.text && <p>{s.text}</p>}
                {s.steps && (
                  <ol>
                    {s.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                )}
                {s.tip && (
                  <div className={styles.tip}>
                    <CircleHelp size={17} aria-hidden="true" />
                    <p>{s.tip}</p>
                  </div>
                )}
              </section>
            ))}
          </div>
          {article.action && canUseAction && (
            <div className={styles.action}>
              <Link href={article.action.href}>
                {article.action.label}
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
              <span>Your existing permissions apply.</span>
            </div>
          )}
          <footer className={styles.related}>
            <h3>Keep going</h3>
            {article.related
              .map((id) => helpArticles.find((a) => a.id === id))
              .filter((a): a is HelpArticle => !!a)
              .map((a) => (
                <button key={a.id} onClick={() => openArticle(a.id)}>
                  <span>{a.title}</span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              ))}
            <div className={styles.support}>
              <CircleHelp size={18} aria-hidden="true" />
              <p>
                Still blocked? Ask your project manager about the item or an
                administrator about access. Include the screen, item name and
                visible error. Keep sign-in codes and private files out of
                public messages.
              </p>
            </div>
          </footer>
        </article>
      </div>
    </div>
  );
}
