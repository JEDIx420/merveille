"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileCheck2,
  ArrowRight,
  Bookmark,
  Megaphone,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { CompanyAnnouncements } from "@/features/company-announcements";
import { LoadingState, ErrorState, readResponse } from "@/components/ui";
import { TaskLink } from "@/components/workspace/task-panel";
import { StudioSelect } from "@/components/workspace/view-controls";
import { formatBusinessDate, formatBusinessTimestamp } from "@/shared/config";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import type { InboxNotification as Notice } from "@/shared/inbox";
import {
  ClearDesk,
  StudioPost,
  InboxFilters,
  labels,
  orderUpdates,
  useBookmarks,
  type Order,
  type Urgency,
} from "./inbox-tools";
import styles from "./inbox.module.css";

const safePath = (s?: string) =>
  !!s && s.startsWith("/") && !s.startsWith("//") && !s.includes("\\");
const stateName = (s?: string) =>
  (
    ({
      TODO: "To do",
      IN_PROGRESS: "In progress",
      BLOCKED: "Blocked",
      IN_REVIEW: "In review",
      CONSULTANT_APPROVED: "Ready for release",
      RELEASED: "Released",
      PENDING: "Pending",
      ISSUED: "Issued",
      PENDING_ASSIGNMENT: "Awaiting confirmation",
    }) as Record<string, string>
  )[s || ""] || (s || "").toLowerCase().replaceAll("_", " ");
const icons = {
  OVERDUE: Clock3,
  TODAY: CalendarDays,
  REVIEW: FileCheck2,
  INFO: Bell,
};
function projectKey(n: Notice) {
  const c = n.context;
  return c?.projectName
    ? [c.projectCode, c.projectName].filter(Boolean).join(" / ")
    : "";
}

function NotificationDetails({
  notice: n,
  busy,
  onRead,
  saved,
  onSave,
}: {
  notice: Notice;
  busy: boolean;
  onRead: () => void;
  saved: boolean;
  onSave: () => void;
}) {
  const c = n.context,
    target = c?.targetUrl || n.target_url;
  const urgency = c?.urgency || "INFO",
    Icon = icons[urgency];
  return (
    <article className={styles.item} aria-label={c?.title || n.title}>
      <div className={styles.meta}>
        <span className={styles.tag} data-urgency={urgency}>
          <Icon size={15} aria-hidden="true" />
          {labels[urgency]}
        </span>
        {projectKey(n) && <span>{projectKey(n)}</span>}
      </div>
      <h2>{c?.title || n.title}</h2>
      <p className={styles.summary}>{c?.summary || n.body_text}</p>
      {c && (
        <div className={styles.properties}>
          {c.assigneeName && (
            <span>
              <span className={styles.avatar} aria-hidden="true">
                {c.assigneeName
                  .split(/\s+/)
                  .map((s) => s[0])
                  .slice(0, 2)
                  .join("")}
              </span>
              {c.assigneeName}
            </span>
          )}
          {c.proposedAssigneeName && (
            <span>Requested owner · {c.proposedAssigneeName}</span>
          )}
          {c.dueDate && <span>Due {formatBusinessDate(c.dueDate)}</span>}
          {c.proposedDueDate && (
            <span>Requested date {formatBusinessDate(c.proposedDueDate)}</span>
          )}
          {c.status && <span>{stateName(c.status)}</span>}
        </div>
      )}
      <div className={styles.actions}>
        {safePath(target) && (
          <TaskLink className={styles.open} href={target!}>
            {c?.actionLabel || "Open item"}
            <ArrowUpRight size={15} aria-hidden="true" />
          </TaskLink>
        )}
        {!n.is_read ? (
          <button
            type="button"
            className={styles.read}
            disabled={busy}
            onClick={onRead}
          >
            <Check size={15} aria-hidden="true" />
            Mark read
          </button>
        ) : (
          <span className={styles.readDone}>
            <CheckCheck size={15} aria-hidden="true" />
            Read
          </span>
        )}
        <button
          type="button"
          aria-label={saved ? "Remove from saved" : "Save update"}
          aria-pressed={saved}
          className={styles.bookmark}
          onClick={onSave}
          title="Saved in this browser"
        >
          <Bookmark
            size={16}
            fill={saved ? "currentColor" : "none"}
            aria-hidden
          />
          {saved ? "Saved" : "Save"}
        </button>
      </div>
      <div className={styles.timestamp}>
        {Number.isFinite(n.created_at) && (
          <time dateTime={new Date(n.created_at).toISOString()}>
            Latest reminder {formatBusinessTimestamp(n.created_at)}
          </time>
        )}
        {n.occurrenceCount > 1 && (
          <span>{n.occurrenceCount} reminders combined</span>
        )}
      </div>
    </article>
  );
}

export default function Inbox() {
  const { principal, readWorkspace } = useSession();
  const internal =
    !!principal &&
    (hasCapability(principal, "ADMIN") ||
      hasCapability(principal, "OWNER") ||
      principal.projectMemberships.some((m) =>
        (m.roles || [m.projectRole]).some((r) =>
          ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r || ""),
        ),
      ));
  const [items, setItems] = useState<Notice[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [loadError, setLoadError] = useState(""),
    [announcementCount, setAnnouncementCount] = useState<number | null>(null),
    [filter, setFilter] = useState("UNREAD"),
    [search, setSearch] = useState(""),
    [project, setProject] = useState(""),
    [busy, setBusy] = useState(false),
    [feedback, setFeedback] = useState(""),
    [selected, setSelected] = useState(""),
    [refresh, setRefresh] = useState(0);
  const [urgency, setUrgency] = useState<Urgency | "">("");
  const [order, setOrder] = useState<Order>("latest");
  const { saved, toggle, temporary } = useBookmarks(
    JSON.stringify([principal?.orgId, principal?.id]),
  );
  function resetFilters() {
    setProject("");
    setUrgency("");
    setOrder("latest");
  }
  const canPrepare =
    hasCapability(principal, "ADMIN") || hasCapability(principal, "MANAGER");
  const [teamRequest, setTeamRequest] = useState(0);
  function newTeamAnnouncement(event?: Event) {
    event?.preventDefault();
    chooseView("ANNOUNCEMENTS");
    setTeamRequest((v) => v + 1);
  }
  useEffect(() => {
    if (!principal) return;
    const url = new URL(window.location.href);
    const action = url.searchParams.get("action");
    if (action !== "team-announcement" && action !== "announcements") return;
    if (action === "team-announcement" && canPrepare) newTeamAnnouncement();
    else chooseView("ANNOUNCEMENTS");
    url.searchParams.delete("action");
    window.history.replaceState(window.history.state, "", url);
  }, [principal, canPrepare]);
  useEffect(() => {
    if (!canPrepare) return;
    window.addEventListener("workspace:team-announcement", newTeamAnnouncement);
    return () =>
      window.removeEventListener(
        "workspace:team-announcement",
        newTeamAnnouncement,
      );
  }, [canPrepare]);
  const announcements = filter === "ANNOUNCEMENTS";
  const rail = useRef<HTMLDivElement>(null);
  const markFocus = useRef(false);
  const tab = useRef<HTMLButtonElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  function retry() {
    setFeedback("");
    setError("");
    setRefresh((v) => v + 1);
  }
  useEffect(() => {
    if (!principal) return;
    setLoading(true);
    setLoadError("");
    const controller = new AbortController();
    readWorkspace("/api/notifications?view=inbox", controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) {
          if (!Array.isArray(d.notifications))
            throw new Error("Inbox updates were unavailable. Try again.");
          setItems(d.notifications);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setItems([]);
          setLoadError(e.message || "Could not load Inbox. Try again.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    window.addEventListener("workspace:changed", retry);
    return () => {
      controller.abort();
      window.removeEventListener("workspace:changed", retry);
    };
  }, [readWorkspace, principal?.id, refresh]);

  const projects = useMemo(
    () => [...new Set(items.map(projectKey).filter(Boolean))].sort(),
    [items],
  );
  const needle = search.trim().toLowerCase();
  const visible = items
    .filter((n) => {
      const c = n.context;
      return (
        (filter === "ALL" ||
          (filter === "SAVED"
            ? saved(n)
            : filter === "ACTION"
              ? c && c.urgency !== "INFO"
              : !n.is_read)) &&
        (!urgency || (c?.urgency || "INFO") === urgency) &&
        (!project || projectKey(n) === project) &&
        (!needle ||
          [
            c?.title,
            c?.summary,
            c?.projectName,
            c?.projectCode,
            c?.assigneeName,
            c?.proposedAssigneeName,
            n.title,
            n.body_text,
          ]
            .join(" ")
            .toLowerCase()
            .includes(needle))
      );
    })
    .sort((a, b) => orderUpdates(a, b, order));
  const unread = items.filter((n) => !n.is_read).length;
  const unreadShown = visible.filter((n) => !n.is_read).slice(0, 20);
  const currentIndex = Math.max(0, visible.findIndex((n) => n.id === selected));
  const current = visible[currentIndex];
  const filtered = !!needle || !!project || !!urgency;

  useEffect(() => {
    if (busy || !markFocus.current) return;
    markFocus.current = false;
    const target =
      (rail.current?.offsetWidth
        ? rail.current.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
        : null) ||
      detail.current?.querySelector<HTMLElement>("a,button,select") ||
      tab.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [busy, current?.id]);

  async function read(ids: string[]) {
    if (busy) return;
    setBusy(true);
    setFeedback("");
    setError("");
    let done = 0;
    try {
      for (const id of ids) {
        await readResponse(
          await fetch("/api/notifications", {
            method: "POST",
            signal: AbortSignal.timeout(15000),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "mark_read", notificationId: id }),
          }),
        );
        done++;
        setItems((old) =>
          old.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)),
        );
      }
      setFeedback(
        `${done} ${done === 1 ? "item marked" : "items marked"} read.`,
      );
    } catch (e: any) {
      const reason =
        e.name === "TimeoutError"
          ? "The request took too long. Refresh to check read status."
          : e.message;
      setError(`${done ? done + " marked read. " : ""}${reason}`);
    } finally {
      if (
        filter === "UNREAD" &&
        current &&
        ids.slice(0, done).includes(current.id)
      ) {
        const index = visible.indexOf(current);
        const remaining = visible.filter(
          (n) => !ids.slice(0, done).includes(n.id),
        );
        setSelected(remaining[Math.min(index, remaining.length - 1)]?.id || "");
      }
      markFocus.current = true;
      setBusy(false);
    }
  }
  function chooseView(view: string) {
    setFeedback("");
    setFilter(view);
    setSelected("");
  }
  return (
    <div className={styles.inbox}>
      <header className={styles.title}>
        <h1>Inbox</h1>
        <div className={styles.filters}>
          {!announcements && (
            <>
              <label className={styles.search} data-tour="inbox-search">
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  name="inbox-search"
                  autoComplete="off"
                  aria-label="Search Inbox"
                  placeholder="Search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <InboxFilters
                {...{
                  project,
                  projects,
                  setProject,
                  urgency,
                  setUrgency,
                  order,
                  setOrder,
                }}
                reset={resetFilters}
              />
            </>
          )}
          <button
            className={styles.refresh}
            type="button"
            aria-label="Refresh Inbox"
            title="Refresh Inbox"
            disabled={busy || (!announcements && loading)}
            onClick={retry}
          >
            <RefreshCw size={15} aria-hidden />
          </button>
        </div>
      </header>
      <div role="group" className={styles.tabs} aria-label="Inbox views">
        {(
          [
            ["UNREAD", "Unread", loading || loadError ? null : unread, "Unread"],
            ["ACTION", "Needs action", null, "Action"],
            ["ALL", "All activity", null, "All"],
            ["SAVED", "Saved", null, "Saved"],
            ["ANNOUNCEMENTS", "Announcements", announcementCount || null, "News"],
          ] as const
        ).map(([key, label, total, short]) => (
          <button
            type="button"
            key={key}
            data-tour={
              key === "ANNOUNCEMENTS"
                ? "news"
                : key === "SAVED"
                  ? "saved-updates"
                  : undefined
            }
            ref={filter === key ? tab : undefined}
            aria-pressed={filter === key}
            aria-label={total === null ? label : label + " (" + total + ")"}
            onClick={() => chooseView(key)}
          >
            {key === "SAVED" && <Bookmark size={15} aria-hidden />}
            {key === "ANNOUNCEMENTS" && <Megaphone size={15} aria-hidden />}
            <span className={styles.fullLabel}>{label}</span>
            <span className={styles.shortLabel}>{short}</span>
            {total !== null && (
              <span className={styles.total} data-empty={total === 0}>
                {total}
              </span>
            )}
          </button>
        ))}
      </div>
      {!announcements && (project || urgency || order !== "latest") && (
        <div className={styles.tokens}>
          {project && (
            <button onClick={() => setProject("")}>
              {project}
              <X size={14} aria-hidden />
            </button>
          )}
          {urgency && (
            <button onClick={() => setUrgency("")}>
              {labels[urgency]}
              <X size={14} aria-hidden />
            </button>
          )}
          {order !== "latest" && (
            <button onClick={() => setOrder("latest")}>
              {order === "oldest" ? "Oldest first" : "Urgent first"}
              <X size={14} aria-hidden />
            </button>
          )}
        </div>
      )}
      {!announcements && (temporary || filter === "SAVED") && (
        <p role="status" className={styles.tip}>
          {temporary
            ? "Browser storage is unavailable. Saves last until you leave this page."
            : "Saved in this browser. You’ll see updates here while you still have access."}
        </p>
      )}
      <CompanyAnnouncements
        key={principal?.id}
        active={announcements}
        teamRequest={teamRequest}
        onCount={setAnnouncementCount}
        refresh={refresh}
      />
      {!announcements && feedback && (
        <p role="status" className={styles.feedback}>
          <Check size={16} aria-hidden="true" />
          {feedback}
        </p>
      )}
      {!announcements && (loadError || error) && (
        <ErrorState message={loadError || error} retry={retry} />
      )}
      {announcements || loadError ? null : loading ? (
        <LoadingState label="Loading Inbox…" variant="inbox" />
      ) : current ? (
        <>
          <div className={styles.listHeading}>
            <span aria-live="polite">
              {visible.length > 1 && (
                <span className={styles.position}>{currentIndex + 1} of </span>
              )}
              {visible.length} {visible.length === 1 ? "item" : "items"}
            </span>
            {!!unreadShown.length && (
              <button
                type="button"
                disabled={busy}
                onClick={() => read(unreadShown.map((n) => n.id))}
              >
                <CheckCheck size={16} aria-hidden="true" />
                {busy
                  ? "Marking read…"
                  : `Mark shown read${unreadShown.length === 20 ? " (20)" : ""}`}
              </button>
            )}
          </div>
          <div className={styles.reader} data-split={visible.length > 1}>
            {visible.length > 1 && (
              <div
                ref={rail}
                className={styles.rail}
                role="group"
                aria-label="Inbox updates"
              >
                {visible.map((n) => {
                  const c = n.context;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      aria-pressed={current.id === n.id}
                      aria-controls="inbox-details"
                      onClick={() => setSelected(n.id)}
                      onKeyDown={(e) => {
                        if (e.key !== "ArrowDown" && e.key !== "ArrowUp")
                          return;
                        e.preventDefault();
                        const next =
                          e.key === "ArrowDown"
                            ? e.currentTarget.nextElementSibling
                            : e.currentTarget.previousElementSibling;
                        if (next instanceof HTMLButtonElement) {
                          next.focus();
                          next.click();
                        }
                      }}
                    >
                      <span className={styles.meta}>
                        {!n.is_read && (
                          <span
                            className={styles.dot}
                            role="img"
                            aria-label="Unread"
                          />
                        )}
                        <span className={styles.tag} data-urgency={c?.urgency}>
                          {labels[c?.urgency || "INFO"]}
                        </span>
                        {c?.projectName}
                        {saved(n) && (
                          <Bookmark
                            aria-label="Saved"
                            size={13}
                            fill="currentColor"
                            className={styles.saved}
                          />
                        )}
                      </span>
                      <strong>{c?.title || n.title}</strong>
                      <span className={styles.line}>
                        {c?.summary || n.body_text}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <div
              className={styles.details}
              id="inbox-details"
              ref={detail}
              aria-live="polite"
            >
              {visible.length > 1 && (
                <div className={styles.mobilePicker}>
                  <button
                    type="button"
                    aria-label="Previous update"
                    disabled={busy || currentIndex === 0}
                    onClick={() => setSelected(visible[currentIndex - 1].id)}
                  >
                    <ChevronLeft size={18} aria-hidden />
                  </button>
                  <StudioSelect
                    aria-label="Choose an update"
                    value={current.id}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    {visible.map((n, index) => (
                      <option value={n.id} key={n.id}>
                        {index + 1}. {n.context?.title || n.title}
                        {n.context?.projectName &&
                          " · " + n.context.projectName}
                      </option>
                    ))}
                  </StudioSelect>
                  <button
                    type="button"
                    aria-label="Next update"
                    disabled={busy || currentIndex === visible.length - 1}
                    onClick={() => setSelected(visible[currentIndex + 1].id)}
                  >
                    <ChevronRight size={18} aria-hidden />
                  </button>
                </div>
              )}
              <NotificationDetails
                key={current.id}
                notice={current}
                saved={saved(current)}
                onSave={() => {
                  if (filter === "SAVED") {
                    const index = visible.indexOf(current);
                    setSelected(
                      (visible[index + 1] || visible[index - 1])?.id || "",
                    );
                    markFocus.current = true;
                  }
                  setFeedback("");
                  toggle(current);
                }}
                busy={busy}
                onRead={() => read([current.id])}
              />
            </div>
          </div>
          {!!unreadShown.length && (
            <p className={styles.tip}>
              Marking a reminder read keeps the task open.
            </p>
          )}
        </>
      ) : (
        !error && (
          <section className={styles.empty}>
            <ClearDesk />
            <StudioPost />
            <h2>
              {filtered
                ? "No matching updates"
                : filter === "UNREAD"
                  ? "You're up to date"
                  : filter === "SAVED"
                    ? "No saved updates"
                    : filter === "ACTION"
                      ? "Nothing needs action"
                      : "No activity yet"}
            </h2>
            <p>
              {filtered
                ? "Try a different search or clear your filters."
                : filter === "SAVED"
                  ? "Choose Save on an update to keep it here for later."
                  : filter === "ACTION"
                    ? "Overdue tasks, reviews and deadlines for today will appear here."
                    : "New task updates and reminders will appear here."}
            </p>
            {filtered ? (
              <button
                onClick={() => {
                  setSearch("");
                  resetFilters();
                }}
              >
                <X size={15} aria-hidden /> Clear filters
              </button>
            ) : items.length && filter !== "ALL" ? (
              <button onClick={() => chooseView("ALL")}>
                View all activity
                <ArrowRight size={15} aria-hidden />
              </button>
            ) : announcementCount ? (
              <button onClick={() => chooseView("ANNOUNCEMENTS")}>
                View announcements
                <ArrowRight size={15} aria-hidden />
              </button>
            ) : (
              <Link href={internal ? "/insights" : "/projects"}>
                {internal ? "Open Work insights" : "Open your projects"}
                <ArrowRight size={15} aria-hidden />
              </Link>
            )}
          </section>
        )
      )}
    </div>
  );
}
