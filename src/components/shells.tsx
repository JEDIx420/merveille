"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import * as Popover from "@radix-ui/react-popover";
import { StudioSelect } from "./workspace/view-controls";
import { usePathname, useRouter } from "next/navigation";
import {
  House,
  LogOut,
  PanelLeft,
  Trash2,
  FolderOpen,
  ListTodo,
  Archive,
  Wallet,
  Users,
  ChartNoAxesCombined,
  Inbox,
  Menu,
  X,
  Building2,
  CalendarRange,
  DraftingCompass,
  Megaphone,
  Zap,
  ChevronDown,
  BookOpen,
  MessageCircleQuestion,
  CircleCheck,
  Files,
  HardHat,
  SwatchBook,
  ScrollText,
  ListChecks,
  Check,
  Search,
} from "lucide-react";
import { BRAND_CONFIG } from "@/shared/config";
import { hasCapability } from "@/server/auth/principal";
import { useSession } from "./session";
import {
  Button,
  LoadingState,
  WorkspaceSkeleton,
  ErrorState,
  FeedbackProvider,
  Badge,
} from "./ui";
import styles from "./shell.module.css";
import { Avatar, ProjectMark } from "./workspace/studio-controls";
import { CreateMenu } from "./workspace/create-menu";
import { ClientShare } from "./workspace/client-share";
import { QuickNavigation } from "./workspace/quick-navigation";
import { AppearanceControl } from "./experience/controls";
import { TaskPanelProvider } from "./workspace/task-panel";
import { FavoriteProjects } from "./workspace/favorites";
import { ProjectContext } from "./project-context";
const GuidePanel = dynamic(() => import("@/features/guides/guide-panel"), {
  ssr: false,
});
const sectionIcons: Record<string, typeof Files> = {
  timeline: CalendarRange,
  progress: ChartNoAxesCombined,
  drawings: DraftingCompass,
  updates: Megaphone,
  automations: Zap,
  tasks: ListTodo,
  snags: HardHat,
  finance: Wallet,
  selections: SwatchBook,
  permits: ScrollText,
  changes: ListChecks,
  documents: Files,
};
function Brand() {
  return (
    <>
      <img src={BRAND_CONFIG.logoPath} width={34} height={34} alt="" />
      <strong>Merveille Designs</strong>
    </>
  );
}
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.auth}>
      <header className={styles.authHeader}>
        <img src={BRAND_CONFIG.logoPath} width={34} height={34} alt="" />
        <strong>Merveille Designs</strong>
        <AppearanceControl />
      </header>
      <main className={styles.authBody}>{children}</main>
    </div>
  );
}
export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { principal, loading, error, refresh } = useSession();
  const [open, setOpen] = useState(false);
  const guidePath = useRef(path);
  const [guide, setGuide] = useState<"ask" | "tour" | null>(null);
  useEffect(() => {
    if (!principal) return;
    if (guidePath.current !== path) {
      setGuide(null);
      guidePath.current = path;
    }
    const ask = () => setGuide("ask");
    const tour = () => setGuide("tour");
    const url = new URL(location.href);
    const start = url.searchParams.get("tour") === "start";
    if (start) {
      url.searchParams.delete("tour");
      window.history.replaceState(window.history.state, "", url);
      tour();
    }
    window.addEventListener("workspace:ask", ask);
    window.addEventListener("workspace:tour", tour);
    return () => {
      window.removeEventListener("workspace:ask", ask);
      window.removeEventListener("workspace:tour", tour);
    };
  }, [path, principal?.id]);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("merveille-sidebar") === "closed");
    } catch {}
    const desktop = matchMedia("(min-width:1024px)");
    const close = () => setOpen(false);
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);
  const drawer = useRef<HTMLElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setOpen(false);
  }, [path]);
  useEffect(() => {
    if (!open) return;
    const first = drawer.current?.querySelector<HTMLElement>("button");
    first?.focus();
    const handle = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        setOpen(false);
        requestAnimationFrame(() => menu.current?.focus());
      }
      if (e.key === "Tab") {
        const targets = Array.from(
          drawer.current?.querySelectorAll<HTMLElement>("a,button,summary") ||
            [],
        ).filter((item) => item.getClientRects().length > 0);
        const first = targets[0],
          last = targets[targets.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  }, [open]);
  if (loading)
    return (
      <WorkspaceSkeleton
        variant={
          path === "/overview"
            ? "dashboard"
            : path === "/notifications"
              ? "inbox"
              : path.startsWith("/projects/")
                ? "project"
                : "list"
        }
      />
    );
  if (!principal)
    return (
      <AuthShell>
        <h1>Sign in to continue</h1>
        <p>
          Your session is unavailable or has expired. Sign in with your invited
          email account.
        </p>
        <a className="btn-primary" href="/api/auth/login?returnTo=/overview">
          Continue securely
        </a>
        {error && !/session|Unauthorized/i.test(error) && <p>{error}</p>}
        {error && (
          <Button secondary onClick={() => void refresh()}>
            Try loading again
          </Button>
        )}
      </AuthShell>
    );
  const roles = principal.roles || [];
  const internal =
    roles.some((r) => ["ADMIN", "OWNER"].includes(r)) ||
    principal.projectMemberships.some((m) =>
      (m.roles || [m.projectRole]).some((r) =>
        ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r || ""),
      ),
    );
  const isConsultant =
    !internal &&
    principal.projectMemberships.some((m) =>
      (m.roles || [m.projectRole]).includes("CONSULTANT"),
    );

  const links: [string, string, any][] = internal
    ? [
        ["/overview", "Home", House],
        ["/notifications", "Inbox", Inbox],
        ["/waiting", "My Tasks", ListTodo],
        ["/projects", "Projects", FolderOpen],
      ]
    : isConsultant
      ? [
          ["/projects", "Assigned Projects", FolderOpen],
          ["/reviews", "Reviews", ListTodo],
          ["/notifications", "Inbox", Inbox],
          ["/archive", "Archive", Archive],
        ]
      : [
          ["/projects", "My Projects", FolderOpen],
          ["/notifications", "Inbox", Inbox],
          ["/archive", "Archive", Archive],
        ];

  if (
    internal &&
    (principal.intakeAccess ||
      hasCapability(principal, "ADMIN") ||
      hasCapability(principal, "OWNER"))
  )
    links.push(["/enquiries", "Leads", Building2]);
  if (internal) links.push(["/archive", "Archive", Archive]);
  if (hasCapability(principal, "ADMIN"))
    links.push(["/people", "People & access", Users]);
  if (hasCapability(principal, "OWNER"))
    links.push(["/performance", "Performance", ChartNoAxesCombined]);
  if (hasCapability(principal, "ADMIN") || hasCapability(principal, "OWNER"))
    links.push(["/finance", "Commercial History", Wallet]);
  const tour = (
    <button
      type="button"
      className={styles.tour}
      title="Take a tour of this page"
      aria-haspopup="dialog"
      onClick={() => setGuide("tour")}
    >
      <CircleCheck size={17} aria-hidden />
      Tour
    </button>
  );
  return (
    <FeedbackProvider>
      <TaskPanelProvider>
        <div className={styles.workspace} data-collapsed={collapsed}>
          <a href="#main-content" className={styles.skip}>
            Skip to content
          </a>
          {open && (
            <button
              className={styles.scrim}
              onClick={() => setOpen(false)}
              aria-label="Close navigation"
            />
          )}
          <aside
            ref={drawer}
            id="studio-navigation"
            className={[styles.sidebar, open ? styles.open : ""].join(" ")}
            aria-label="Workspace navigation"
          >
            <div className={styles.brandRow}>
              <Link
                href={internal ? "/overview" : "/projects"}
                className={styles.identity}
              >
                <Brand />
              </Link>
              <button
                className={styles.closeDrawer}
                aria-label="Close menu"
                onClick={() => {
                  setOpen(false);
                  requestAnimationFrame(() => menu.current?.focus());
                }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <button
              className={styles.mobileSearch}
              onClick={() => {
                setOpen(false);
                window.dispatchEvent(new Event("workspace:search"));
              }}
            >
              <Search size={18} aria-hidden="true" />
              Find anything
            </button>
            <nav className={styles.nav}>
              {links.slice(0, 4).map(([href, label, Icon]) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={
                    (path === href || path.startsWith(href + "/")) &&
                    !(href === "/waiting" && path === "/waiting/automations")
                      ? "page"
                      : undefined
                  }
                >
                  <Icon aria-hidden="true" />
                  {label}
                </Link>
              ))}
              {internal && (
                <Link
                  href="/insights"
                  aria-current={path === "/insights" ? "page" : undefined}
                >
                  <ChartNoAxesCombined aria-hidden="true" />
                  Work insights
                </Link>
              )}
              {internal && (
                <Link
                  href="/automations"
                  aria-current={
                    path === "/automations" || path === "/waiting/automations"
                      ? "page"
                      : undefined
                  }
                >
                  <Zap aria-hidden="true" />
                  Automations
                </Link>
              )}
            </nav>
            {links.length > 4 && (
              <details
                className={styles.workspaceTools}
                open={
                  links
                    .slice(4)
                    .some(
                      ([route]) =>
                        path === route || path.startsWith(route + "/"),
                    ) || path === "/trash"
                }
              >
                <summary>
                  <ChevronDown size={14} aria-hidden="true" />
                  Workspace tools
                </summary>
                <nav className={styles.nav}>
                  {links.slice(4).map(([href, label, Icon]) => (
                    <Link
                      href={href}
                      key={href}
                      aria-current={
                        path === href || path.startsWith(href + "/")
                          ? "page"
                          : undefined
                      }
                    >
                      <Icon aria-hidden="true" />
                      {label}
                    </Link>
                  ))}
                  <Link
                    href="/trash"
                    aria-current={path === "/trash" ? "page" : undefined}
                  >
                    <Trash2 aria-hidden="true" />
                    Trash
                  </Link>
                </nav>
              </details>
            )}
            <FavoriteProjects />
            <Link
              href="/help"
              className={styles.helpLink}
              aria-current={path === "/help" ? "page" : undefined}
            >
              <BookOpen size={17} aria-hidden="true" />
              Help & guides
            </Link>
            <div className={styles.account}>
              <Link
                href="/profile"
                aria-current={path === "/profile" ? "page" : undefined}
                title={principal.email}
              >
                <Avatar name={principal.name} />
                <span>
                  <strong>{principal.name}</strong>
                  <small>Profile & preferences</small>
                </span>
              </Link>
              <a href="/api/auth/logout" aria-label="Sign out" title="Sign out">
                <LogOut size={17} aria-hidden="true" />
              </a>
            </div>
          </aside>
          <div className={styles.body} inert={open}>
            <div className={styles.mobileBar}>
              <Link
                className={styles.mobileBrand}
                aria-label="Merveille Designs"
                href={internal ? "/overview" : "/projects"}
              >
                <img
                  src={BRAND_CONFIG.logoPath}
                  width={34}
                  height={34}
                  alt=""
                />
                <span>Merveille Designs</span>
              </Link>
              <div className={styles.mobileActions}>
                <CreateMenu internal={internal} />
                {tour}
                <button
                  type="button"
                  aria-label="Ask help"
                  data-tour="ask"
                  onClick={() => setGuide("ask")}
                >
                  <MessageCircleQuestion size={19} aria-hidden />
                </button>
                <button
                  aria-label="Search workspace"
                  onClick={() =>
                    window.dispatchEvent(new Event("workspace:search"))
                  }
                >
                  <Search size={19} aria-hidden="true" />
                </button>
                <AppearanceControl />
                <Link
                  href="/notifications"
                  className="btn-secondary"
                  aria-label="Notifications"
                >
                  <Inbox size={20} aria-hidden="true" />
                </Link>
                <button
                  ref={menu}
                  className="btn-secondary"
                  onClick={() => setOpen(!open)}
                  aria-expanded={open}
                  aria-label={open ? "Close navigation" : "Open navigation"}
                >
                  {open ? <X size={20} /> : <Menu size={20} />}
                </button>
              </div>
            </div>
            <header className={styles.topbar}>
              <button
                type="button"
                aria-label={collapsed ? "Show sidebar" : "Hide sidebar"}
                aria-controls="studio-navigation"
                aria-expanded={!collapsed}
                className={styles.toggle}
                onClick={() => {
                  setCollapsed(!collapsed);
                  try {
                    localStorage.setItem(
                      "merveille-sidebar",
                      collapsed ? "open" : "closed",
                    );
                  } catch {}
                }}
              >
                <PanelLeft size={18} aria-hidden="true" />
              </button>
              <CreateMenu internal={internal} />
              <QuickNavigation />
              <div className={styles.desktopActions}>
                <AppearanceControl />
                {tour}
                <button
                  type="button"
                  data-tour="ask"
                  className={styles.ask}
                  onClick={() => setGuide("ask")}
                >
                  <MessageCircleQuestion size={16} aria-hidden />
                  Ask help
                </button>
              </div>
            </header>
            <main className={styles.content} id="main-content">
              <div key={path} className={styles.route}>
                {children}
              </div>
            </main>
          </div>
        </div>
        {guide && (
          <GuidePanel
            key={principal.id + guide}
            mode={guide}
            user={principal}
            path={path}
            onClose={() => setGuide(null)}
            onTour={() => setGuide("tour")}
          />
        )}
      </TaskPanelProvider>
    </FeedbackProvider>
  );
}
export function ProjectShell({
  projectId,
  children,
}: {
  projectId: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const { principal, readWorkspace } = useSession();
  const [project, setProject] = useState<any>(null);
  const [attempt, retry] = useState(0);
  const [projects, setProjects] = useState<any[]>([]);
  const [error, setError] = useState("");
  const tabs = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState<string[]>([]);
  useLayoutEffect(() => {
    const strip = tabs.current;
    const nav = strip?.parentElement;
    const more = strip?.nextElementSibling;
    if (!strip || !nav || !more) return;
    const links = Array.from(strip.querySelectorAll("a"));
    // Keep the current primary section in view. Move only complete links to
    // More, measuring real text widths again when the font or sidebar changes.
    const fit = () => {
      const gap = parseFloat(getComputedStyle(strip).columnGap);
      let space =
        nav.clientWidth -
        more.getBoundingClientRect().width -
        parseFloat(getComputedStyle(nav).columnGap) +
        gap;
      const active = links.find((link) => link.hasAttribute("aria-current"));
      if (active) space -= active.getBoundingClientRect().width + gap;
      const hidden: string[] = [];
      for (const link of links) {
        if (link === active) continue;
        space -= link.getBoundingClientRect().width + gap;
        if (space < 0) hidden.push(link.dataset.section!);
      }
      setOverflow((previous) =>
        previous.join() === hidden.join() ? previous : hidden,
      );
    };
    fit();
    const observer = new ResizeObserver(fit);
    for (const element of [nav, more, ...links]) observer.observe(element);
    return () => observer.disconnect();
  }, [path, principal, project, error]);

  useEffect(() => {
    setProject(null);
    setError("");
    const controller = new AbortController();
    readWorkspace(`/api/projects/${projectId}`, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted)
          setProject({ ...d.project, stages: d.stages ?? [] });
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    readWorkspace("/api/projects", controller.signal)
      .then((d) => setProjects(d.projects || []))
      .catch(() => {});
    return () => controller.abort();
  }, [projectId, readWorkspace, attempt]);
  useEffect(() => {
    const updateHeader = (event: Event) => {
      const next = (event as CustomEvent).detail;
      if (next?.id === projectId)
        setProject((current: any) =>
          current?.id === projectId
            ? {
                ...current,
                stage: next.stage ?? current.stage,
                status: next.status ?? current.status,
              }
            : current,
        );
    };
    window.addEventListener("merveille:project-updated", updateHeader);
    return () =>
      window.removeEventListener("merveille:project-updated", updateHeader);
  }, [projectId]);
  if (!principal) return null;
  if (error)
    return <ErrorState message={error} retry={() => retry((n) => n + 1)} />;
  if (!project || project.id !== projectId)
    return <LoadingState label="Loading project…" variant="project" />;
  const grant = principal.projectMemberships.find(
    (m) => m.projectId === projectId,
  );
  const roles = grant?.roles || [grant?.projectRole];
  const internal =
    hasCapability(principal, "ADMIN") ||
    hasCapability(principal, "OWNER") ||
    roles.some((r) => ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r || ""));
  const finance =
    hasCapability(principal, "ADMIN") ||
    hasCapability(principal, "OWNER") ||
    grant?.financeAccess ||
    roles.some((r) =>
      ["MANAGER", "CONSULTANT", "MAIN_CLIENT"].includes(r || ""),
    );
  const clientView =
    !internal && roles.some((r) => r === "MAIN_CLIENT" || r === "CLIENT_REP");
  const sections = [
    ["overview", "Overview"],
    ["drawings", "Drawings"],
    ["updates", "Updates"],
    ["documents", "Documents"],
    ["permits", "Permits"],
    ["selections", clientView ? "Materials" : "Materials & references"],
    ["changes", "Changes"],
    ["snags", "Site issues"],
  ];
  if (internal) sections.splice(1, 0, ["tasks", "Tasks"]);
  if (internal)
    sections.splice(2, 0, ["progress", "Progress"], ["timeline", "Timeline"]);
  if (internal) sections.push(["automations", "Automations"]);
  if (finance) sections.splice(5, 0, ["finance", "Finance"]);
  const primary = [
    "overview",
    "tasks",
    "drawings",
    "updates",
    "progress",
    "timeline",
    "automations",
  ];
  if (clientView) primary.push("selections");
  return (
    <ProjectContext.Provider value={project}>
      <section className={styles.project}>
        <div className={styles.projectIdentity}>
          {clientView && path.endsWith("/overview") ? (
            <Link className={styles.backToLibrary} href="/projects">
              <ChevronDown size={15} aria-hidden />
              My Projects
            </Link>
          ) : (
            <div className={styles.projectTitle}>
              <ProjectMark name={projectId} tone={projects.find((p) => p.id === projectId)?.category?.color} />
              <div>
                <h2>
                  <span className={styles.projectCode}>{project.code}</span>{" "}
                  {project.name}
                </h2>
                <div className={styles.stage}>
                  {project.stage?.replaceAll("_", " ")}{" "}
                  <Badge>{project.status}</Badge>
                </div>
              </div>
            </div>
          )}
          {projects.length > 1 && (
            <label className={styles.projectSelect}>
              <span className="sr-only">Switch project</span>
              <StudioSelect
                aria-label="Switch project"
                title={project.name}
                value={projectId}
                onChange={(e) =>
                  router.push(`/projects/${e.target.value}/overview`)
                }
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </StudioSelect>
            </label>
          )}
          {internal && <ClientShare project={project} />}
        </div>
        {project.is_archived === 1 && (
          <div className={styles.archive}>
            Archived project — records are available to view and download.
            Project work is read-only.
          </div>
        )}
        <nav className={styles.projectNav} aria-label="Project sections">
          <div className={styles.projectTabs} ref={tabs}>
            {sections
              .filter(([slug]) => primary.includes(slug))
              .map(([slug, label]) => (
                <Link
                  href={`/projects/${projectId}/${slug}`}
                  key={slug}
                  data-section={slug}
                  data-overflow={overflow.includes(slug)}
                  aria-current={path.endsWith("/" + slug) ? "page" : undefined}
                >
                  {label}
                </Link>
              ))}
          </div>
          <Popover.Root key={path}>
            <Popover.Trigger className={styles.more} data-tour="project-more">
              {sections.some(
                ([slug]) =>
                  !primary.includes(slug) && path.endsWith("/" + slug),
              ) && <span className={styles.activeDot} />}
              More <ChevronDown size={14} aria-hidden />
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                className={styles.moreList}
                aria-label="More project sections"
                align="end"
                sideOffset={7}
                collisionPadding={12}
              >
                <strong>Project resources</strong>
                {sections
                  .filter(
                    ([slug]) => !primary.includes(slug) || overflow.includes(slug),
                  )
                  .map(([slug, label]) => {
                    const Icon = sectionIcons[slug] || Files;
                    const current = path.endsWith("/" + slug);
                    return (
                      <Popover.Close asChild key={slug}>
                        <Link
                          aria-current={current ? "page" : undefined}
                          href={`/projects/${projectId}/${slug}`}
                        >
                          <Icon size={16} aria-hidden />{" "}
                          {slug === "finance" ? "Commercial history" : label}
                          {current && <Check size={14} aria-hidden />}
                        </Link>
                      </Popover.Close>
                    );
                  })}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </nav>
      </section>
      {children}
    </ProjectContext.Provider>
  );
}
