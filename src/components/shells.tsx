"use client";
import { directDelivery } from "@/shared/studio-delivery";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import * as Popover from "@radix-ui/react-popover";
import { StudioSelect } from "./workspace/view-controls";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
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
  ContactRound,
  CalendarRange,
  FileCheck2,
  Megaphone,
  Zap,
  ChevronDown,
  BookOpen,
  MessageCircleQuestion,
  CircleCheck,
  Files,
  CircleDot,
  SwatchBook,
  ScrollText,
  ListChecks,
  Check,
  Search,
} from "lucide-react";
import { STUDIO_RELEASE } from "@/shared/studio-release";
import { BRAND_CONFIG } from "@/shared/config";
import { hasCapability } from "@/server/auth/principal";
import { useSession } from "./session";
import {
  Button,
  LoadingState,
  WorkspaceSkeleton,
  LaunchRecovery,
  ErrorState,
  FeedbackProvider,
  Badge,
} from "./ui";
import styles from "./shell.module.css";
import { Avatar, ProjectMark, projectTone } from "./workspace/studio-controls";
import cover from "./project-cover.module.css";
import { InstallStudio } from "./studio-app";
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
  drawings: FileCheck2,
  updates: Megaphone,
  automations: Zap,
  tasks: ListTodo,
  snags: CircleDot,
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
      <strong>{BRAND_CONFIG.companyName}</strong>
    </>
  );
}
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.auth}>
      <header className={styles.authHeader}>
        <img src={BRAND_CONFIG.logoPath} width={34} height={34} alt="" />
        <strong>{BRAND_CONFIG.companyName}</strong>
        <AppearanceControl />
      </header>
      <main className={styles.authBody}>{children}</main>
    </div>
  );
}
export function AppShell({ children }: { children: React.ReactNode }) {
  const { principal } = useSession();
  // A resumed standalone window might now belong to a different identity
  // or have different grants. Discard the old UI before showing that scope.
  const scope = principal && JSON.stringify([
    principal.orgId, principal.id, principal.roles, principal.intakeAccess, principal.projectMemberships,
  ]);
  return <Workspace key={scope}>{children}</Workspace>;
}

function Workspace({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { principal, loading, issue, refresh, startNavigation } = useSession();
  useEffect(() => {
    window.dispatchEvent(new Event("studio:mounted"));
  }, []);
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
      <>
        <LaunchRecovery />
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
      </>
    );
  if (!principal) {
    const blocked = issue === "disabled" || issue === "unregistered";
    // This state only renders after the client session check. Keep deep
    // links local and do not copy invitation fragments into a query string.
    const destination = encodeURIComponent(location.pathname + location.search);
    return (
      <AuthShell>
        {issue === "connection" ? (
          <>
            <h1>Couldn’t connect to the workspace</h1>
            <p>Loading took longer than expected. Check your connection. We’ll try again when you’re back online.</p>
            <Button onClick={() => void refresh()}>Try loading again</Button>
          </>
        ) : blocked ? (
          <>
            <h1>{issue === "disabled" ? "Access is disabled" : "Invitation required"}</h1>
            <p>{issue === "disabled" ? "Contact your workspace administrator to restore access." :
              "Open your invitation link using the email address it was sent to. If you need a new link, ask your workspace administrator."}</p>
            <a className="btn-primary auth-action" href="/api/auth/logout">Sign out</a>
          </>
        ) : (
          <>
            <h1>Sign in to continue</h1>
            <p>Use the email address on your invitation. You’ll return to this page after sign-in.</p>
            <a className="btn-primary auth-action" href={"/api/auth/login?returnTo=" + destination}>
              Continue securely
            </a>
          </>
        )}
      </AuthShell>
    );
  }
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

  type SidebarLink = [href: string, label: string, icon: typeof LayoutDashboard];
  const primary: SidebarLink[] = internal
    ? [
        ["/overview", "Home", LayoutDashboard],
        ["/notifications", "Inbox", Inbox],
        ["/waiting", "My Tasks", ListTodo],
        ["/projects", "Projects", FolderOpen],
        ["/insights", "Work insights", ChartNoAxesCombined],
        ["/automations", "Automations", Zap],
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

  const admin = hasCapability(principal, "ADMIN");
  const owner = hasCapability(principal, "OWNER");
  if (admin) primary.push(["/people", "People & access", Users]);
  const tools: SidebarLink[] = [];
  if (internal) {
    if (principal.intakeAccess || admin || owner)
      tools.push(["/enquiries", "Leads", ContactRound]);
    tools.push(["/archive", "Archive", Archive]);
    if (owner) tools.push(["/performance", "Performance", ChartNoAxesCombined]);
    if (!directDelivery && (admin || owner)) tools.push(["/finance", "Commercial History", Wallet]);
    tools.push(["/trash", "Trash", Trash2]);
  }
  function isCurrent([href]: SidebarLink) {
    if (path === "/waiting/automations") return href === "/automations";
    return path === href || path.startsWith(href + "/");
  }
  // A closed drawer should not fetch every destination on mobile launch.
  function sidebarLink(item: SidebarLink) {
    const [href, label, Icon] = item;
    return (
      <Link key={href} href={href} prefetch={false} onNavigate={() => startNavigation(href, internal)}
        aria-current={isCurrent(item) ? "page" : undefined}>
        <Icon aria-hidden="true" />
        {label}
      </Link>
    );
  }
  // Derive shortcuts from the same scoped destinations as the full menu.
  const shortcuts = internal ? [primary[0], primary[2], primary[1], primary[3]] : primary;
  const dockLink = (item: SidebarLink) => {
    const [href, label, Icon] = item;
    return (
      <Link key={href} href={href} aria-current={isCurrent(item) ? "page" : undefined}
        aria-label={label} prefetch={false} onNavigate={() => startNavigation(href, internal)}>
        <Icon size={23} aria-hidden />
        {href === "/projects" ? "Projects" : label}
      </Link>
    );
  };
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
              onClick={() => {
                setOpen(false);
                requestAnimationFrame(() => menu.current?.focus());
              }}
              aria-label="Close navigation"
              tabIndex={-1}
            />
          )}
          <aside
            ref={drawer}
            id="studio-navigation"
            className={[styles.sidebar, open ? styles.open : ""].join(" ")}
            aria-label="Workspace navigation"
            onClick={(e) => {
              if (open && (e.target as Element).closest("a")) setOpen(false);
            }}
          >
            <div className={styles.brandRow}>
              <Link
                href={internal ? "/overview" : "/projects"} prefetch={false}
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
            <nav className={styles.nav} aria-label="Main">
              {primary.map(sidebarLink)}
            </nav>
            {tools.length > 0 && (
              <details
                className={styles.workspaceTools}
                open={tools.some(isCurrent)}
              >
                <summary>
                  <ChevronDown size={14} aria-hidden="true" />
                  Workspace tools
                </summary>
                <nav className={styles.nav} aria-label="Workspace tools">
                  {tools.map(sidebarLink)}
                </nav>
              </details>
            )}
            <FavoriteProjects />
            <Link
              href="/help" prefetch={false}
              className={styles.helpLink}
              aria-current={path === "/help" ? "page" : undefined}
            >
              <BookOpen size={17} aria-hidden="true" />
              Help & guides
            </Link>
            <InstallStudio className={styles.installLink} />
            <small className={styles.build}>{BRAND_CONFIG.companyName} · {STUDIO_RELEASE}</small>
            <div className={styles.account}>
              <Link
                href="/profile" prefetch={false}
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
            <header className={styles.mobileBar} data-mobile-bar>
              <button
                ref={menu}
                className={styles.menuButton}
                aria-label="Open navigation"
                data-tour="mobile-navigation"
                aria-controls="studio-navigation"
                aria-expanded={open}
                onClick={() => setOpen(true)}
              >
                <Menu size={21} aria-hidden />
              </button>
              <Link
                className={styles.mobileBrand}
                aria-label={BRAND_CONFIG.companyName}
                href={internal ? "/overview" : "/projects"} prefetch={false}
              >
                <img src={BRAND_CONFIG.logoPath} width={34} height={34} alt="" />
                <span>{BRAND_CONFIG.companyName}</span>
              </Link>
              <div className={styles.mobileActions}>
                <AppearanceControl compact />
                {tour}
                <button
                  type="button"
                  aria-label="Ask help"
                  data-tour="ask"
                  onClick={() => setGuide("ask")}
                >
                  <MessageCircleQuestion size={18} aria-hidden />
                  Ask help
                </button>
                <CreateMenu internal={internal} />
              </div>
            </header>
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
            <nav aria-label="Quick access" className={styles.dock} data-tour="quick-access">
              {shortcuts.map(dockLink)}
              <button type="button" aria-label="Search workspace" aria-haspopup="dialog"
                onClick={() => window.dispatchEvent(new Event("workspace:search"))}>
                <Search size={23} aria-hidden /> Search
              </button>
            </nav>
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
    ["drawings", "Deliverables"],
    ["updates", "Updates"],
    ["documents", "Documents"],
    ["permits", "Approvals"],
    ["selections", clientView ? "Selections" : "Selections & references"],
    ["changes", "Changes"],
    ["snags", "Issues"],
  ];
  if (internal) sections.splice(1, 0, ["tasks", "Tasks"]);
  if (internal)
    sections.splice(2, 0, ["progress", "Progress"], ["timeline", "Timeline"]);
  if (internal) sections.push(["automations", "Automations"]);
  if (!directDelivery && finance) sections.splice(5, 0, ["finance", "Finance"]);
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
  const tone = projectTone(projectId, projects.find((p) => p.id === projectId)?.category?.color);
  return (
    <ProjectContext.Provider value={project}>
      <section className={`${styles.project} ${cover.project}`}>
        <div className={`${styles.projectIdentity} ${cover.identity}`} data-project-tone={tone}>
          {clientView && path.endsWith("/overview") ? (
            <Link className={styles.backToLibrary} href="/projects">
              <ChevronDown size={15} aria-hidden />
              My Projects
            </Link>
          ) : (
            <>
              <Link className={cover.back} href="/projects" aria-label="Back to projects">
                <ChevronDown size={22} aria-hidden />
                <span>Projects</span>
              </Link>
              <div className={`${styles.projectTitle} ${cover.title}`}>
                <ProjectMark name={projectId} tone={tone} />
                <div>
                  <h2>
                    <span className={styles.projectCode}>{project.code}</span>{" "}
                    {project.name}
                  </h2>
                  <div className={`${styles.stage} ${cover.stage}`}>
                    <span className={cover.code}>{project.code}</span>
                    {project.stage?.replaceAll("_", " ")}{" "}
                    <Badge>{project.status}</Badge>
                  </div>
                </div>
              </div>
              <svg aria-hidden="true" viewBox="0 0 180 98" className={cover.plan} fill="none" stroke="currentColor">
                <path d="M0 85 152 9l72 36M46 98 173 34l58 29M90 98l111-56M55 34l124 62M35 57l130 65M146 2v66l-76 38" strokeWidth=".7" />
                <path d="M36 96V72l53-27 45 23v24l-46 23zM89 45v24L36 96m53-27 45 23M36 72l52 26 46-30m-46 30v17M123 62V37l37-19 50 25v23l-37 20-39-19M123 37l49 25 38-19m-38 19 1 24m-13-68v25l-25 13" strokeWidth="1.4" />
              </svg>
            </>
          )}
          {projects.length > 1 && (
            <label className={`${styles.projectSelect} ${cover.picker}`}>
              <span className={styles.switchLabel} aria-hidden="true">Switch<span className={cover.longLabel}>&nbsp;project</span></span>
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
        <nav className={`${styles.projectNav} ${cover.sections}`} aria-label="Project sections">
          <div className={styles.projectTabs} ref={tabs}>
            {/* Measuring the tab strip briefly exposes even off-screen links.
                Load only the selected section on constrained connections. */}
            {sections
              .filter(([slug]) => primary.includes(slug))
              .map(([slug, label]) => (
                <Link
                  prefetch={false}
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
                          prefetch={false}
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
