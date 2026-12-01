"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Bell, Check, CheckCheck, Clock3, Search } from "lucide-react";
import { CompanyAnnouncements } from "@/features/company-announcements";
import { PageHeader, LoadingState, EmptyState, ErrorState, readResponse } from "@/components/ui";
import { TaskLink } from "@/components/workspace/task-panel";
import { StudioSelect } from "@/components/workspace/view-controls";
import { formatBusinessDate, formatBusinessTimestamp } from "@/shared/config";
import styles from "./inbox.module.css";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";

import type { InboxNotification as Notice } from "@/shared/inbox";
const safePath = (s?: string) => !!s && s.startsWith("/") && !s.startsWith("//") && !s.includes("\\");
const stateName = (s?: string) => ({TODO:"To do",IN_PROGRESS:"In progress",BLOCKED:"Blocked",IN_REVIEW:"In review",CONSULTANT_APPROVED:"Ready for release",RELEASED:"Released",PENDING:"Pending",ISSUED:"Issued"} as Record<string,string>)[s || ""] || (s || "").toLowerCase().replaceAll("_", " ");
function stamp(value: number) {
  return Number.isFinite(value) ? formatBusinessTimestamp(value) : "";
}
export default function Inbox() {
  const { principal } = useSession();
  const internal = !!principal && (hasCapability(principal,"ADMIN") || hasCapability(principal,"OWNER") || principal.projectMemberships.some(m => (m.roles || [m.projectRole]).some(r => ["MANAGER","TEAM_MEMBER","STAFF"].includes(r || ""))));
  const workHref = internal ? "/insights" : "/projects";
  const [items, setItems] = useState<Notice[]>([]), [loading, setLoading] = useState(true),
    [error, setError] = useState(""), [filter, setFilter] = useState("UNREAD"),
    [search, setSearch] = useState(""), [project, setProject] = useState(""),
    [busy, setBusy] = useState(false), [feedback, setFeedback] = useState("");
  async function load() {
    try {
      const d = await readResponse(await fetch("/api/notifications"));
      setItems(d.notifications || []); setError("");
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    load();
    const refresh = () => { void load(); };
    window.addEventListener("workspace:changed", refresh);
    return () => window.removeEventListener("workspace:changed", refresh);
  }, []);
  async function read(ids: string[]) {
    if (busy) return;
    setBusy(true); setFeedback(""); setError("");
    let done = 0;
    try {
      // Keep a single request bounded; each group rechecks current eligibility on the server.
      for (const id of ids.slice(0, 20)) {
        await readResponse(await fetch("/api/notifications", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "mark_read", notificationId: id }),
        }));
        done++;
        setItems(old => old.map(n => n.id === id ? { ...n, is_read: 1 } : n));
      }
      setFeedback(`${done} ${done === 1 ? "item marked" : "items marked"} read. The work itself stays open.`);
    } catch (e: any) {
      setError(`${done ? `${done} items marked read. ` : ""}${e.message}`);
    } finally { setBusy(false); }
  }
  const projects = useMemo(() => [...new Set(items.map(n => n.context?.projectName).filter(Boolean))].sort() as string[], [items]);
  const visible = items.filter(n => {
    const c = n.context;
    return (filter === "ALL" || (filter === "ACTION" ? c && c.urgency !== "INFO" : !n.is_read))
      && (!project || c?.projectName === project)
      && (!search.trim() || [c?.title, c?.summary, c?.projectName, c?.projectCode, c?.assigneeName, n.title, n.body_text].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  });
  const unread = items.filter(n => !n.is_read).length;
  const actionable = items.filter(n => n.context && n.context.urgency !== "INFO").length;
  const unreadShown = visible.filter(n => !n.is_read).slice(0, 20);
  return (
    <div className={styles.inbox}>
      <PageHeader title="Inbox" description="The work, the context, and what to do next."
        actions={<Link className={styles.helpLink} href="/help?article=inbox">How Inbox works <ArrowUpRight size={15} aria-hidden="true" /></Link>} />
      <div className={styles.brief}>
        <span className={styles.briefIcon}><Bell size={19} aria-hidden="true" /></span>
        <div><strong>{loading ? "Gathering your updates…" : actionable ? `${actionable} ${actionable === 1 ? "item needs" : "items need"} attention` : "Room to focus"}</strong>
          <p>{loading ? "Checking current project activity." : "Repeated reminders are grouped by item. Opening one takes you straight to the work."}</p></div>
        <Link href={workHref} className={styles.briefLink}>{internal ? "Work insights" : "Your projects"} <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </div>
      <div className={styles.toolbar}>
        <div className={styles.tabs} aria-label="Inbox views">
          {[["UNREAD", `Unread (${unread})`], ["ACTION", "Needs action"], ["ALL", "All activity"]].map(([key, label]) =>
            <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}
        </div>
        <div className={styles.filters}>
          <label className={styles.search}><Search size={16} aria-hidden="true" /><input type="search" name="inbox-search" autoComplete="off" aria-label="Search Inbox" placeholder="Find a task or project…" value={search} onChange={e => setSearch(e.target.value)} /></label>
          <StudioSelect aria-label="Inbox project" value={project} onChange={e => setProject(e.target.value)}><option value="">All projects</option>{projects.map(p => <option key={p}>{p}</option>)}</StudioSelect>
        </div>
      </div>
      <div className={styles.listHeading}><span aria-live="polite">{loading ? "" : `${visible.length} ${visible.length === 1 ? "item" : "items"}`}</span>
        {!!unreadShown.length && <button type="button" className={styles.markAll} disabled={busy} onClick={() => read(unreadShown.map(n => n.id))}><CheckCheck size={16} aria-hidden="true" />{busy ? "Marking read…" : `Mark shown read${unreadShown.length === 20 ? " (20)" : ""}`}</button>}
      </div>
      {feedback && <p role="status" className={styles.feedback}><Check size={16} aria-hidden="true" />{feedback}</p>}
      {error && <ErrorState message={error} retry={load} />}
      {loading ? <LoadingState label="Loading Inbox…" variant="inbox" /> : visible.length ? <div className={styles.list}>{visible.map(n => {
        const c = n.context, target = c?.targetUrl || n.target_url;
        const urgency = c?.urgency || "INFO";
        const label = urgency === "OVERDUE" ? "Overdue" : urgency === "TODAY" ? "Due today" : urgency === "REVIEW" ? "Review needed" : "Update";
        return <article key={n.id} className={`${styles.item} ${!n.is_read ? styles.unread : ""}`} aria-label={c?.title || n.title}>
          <div className={styles.itemIcon} data-urgency={urgency}><Clock3 size={19} aria-hidden="true" /></div>
          <div className={styles.itemContent}>
            <div className={styles.meta}><span className={styles.tag} data-urgency={urgency}>{label}</span>{c?.projectName && <span>{c.projectCode ? `${c.projectCode} / ` : ""}{c.projectName}</span>}{!n.is_read && <span className={styles.newDot} aria-label="Unread" />}</div>
            <h2>{c?.title || n.title}</h2>
            <p className={styles.summary}>{c?.summary || n.body_text}</p>
            <div className={styles.properties}>
              {c?.assigneeName && <span><span className={styles.avatar} aria-hidden="true">{c.assigneeName.split(/\s+/).map(s => s[0]).slice(0,2).join("")}</span>{c.assigneeName}</span>}
              {c?.dueDate && <span>Due {formatBusinessDate(c.dueDate)}</span>}
              {c?.status && <span>{stateName(c.status)}</span>}
            </div>
            <div className={styles.timestamp}><time dateTime={new Date(n.created_at).toISOString()}>Latest reminder {stamp(n.created_at)}</time>{(n.occurrenceCount || 1) > 1 && <span>{n.occurrenceCount} reminders combined</span>}</div>
          </div>
          <div className={styles.actions}>
            {safePath(target) && <TaskLink className={styles.open} href={target!}>{c?.actionLabel || "Open item"}<ArrowUpRight size={15} aria-hidden="true" /></TaskLink>}
            {!n.is_read ? <button type="button" className={styles.read} disabled={busy} title={`Mark ${c?.title || n.title} read`} onClick={() => read([n.id])}><Check size={15} aria-hidden="true" />Mark read</button> : <span className={styles.readDone}><CheckCheck size={15} aria-hidden="true" />Read</span>}
          </div>
        </article>;
      })}</div> : <EmptyState title={search || project ? "No matching updates" : filter === "UNREAD" ? "You're up to date" : "No items in this view"} description={search || project ? "Try another task name or clear the project filter." : (internal ? "See Work insights for open work and assignment requests, even when there are no new reminders." : "Open your projects to see the latest released work and decisions available to you.")} action={<Link className="btn-secondary" href={workHref}>{internal ? "Open Work insights" : "Open your projects"}</Link>} />}
      <footer className={styles.footer}><p>Marking a reminder read doesn’t complete its task.</p><Link href="/help?article=assignment">Waiting for an assignment? Get the next step</Link></footer>
      <details className={styles.announcements}><summary>Company announcements</summary><CompanyAnnouncements /></details>
    </div>
  );
}
