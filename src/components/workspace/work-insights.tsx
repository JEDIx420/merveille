"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, CircleHelp, Diamond, GitBranch, Flag, ListFilter, RefreshCw, Search, X } from "lucide-react";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import { Button, EmptyState, ErrorState, LoadingState, PageHeader, readResponse } from "@/components/ui";
import { businessDateISO, formatBusinessDate } from "@/shared/config";
import { buildWorkInsights, taskInsight, type InsightTask, type InsightView } from "@/shared/work-insights";
import { useTaskPanel } from "./task-panel";
import { StudioSelect } from "./view-controls";
import styles from "./work-insights.module.css";

const lenses: { id: InsightView; label: string }[] = [
  { id: "ATTENTION", label: "Needs attention" },
  { id: "OVERDUE", label: "Overdue" },
  { id: "REVIEW", label: "Assignment requests" },
  { id: "WEEK", label: "Next 7 days" },
  { id: "BLOCKED", label: "Blocked" },
  { id: "DEPENDENCIES", label: "Dependencies" },
  { id: "UNSCHEDULED", label: "No deadline" },
  { id: "ALL", label: "All open work" },
];
function useBriefing() {
  const { principal, readWorkspace } = useSession();
  const [tasks, setTasks] = useState<InsightTask[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const internal = !!principal && (hasCapability(principal, "ADMIN") || hasCapability(principal, "OWNER") || principal.projectMemberships.some(m => (m.roles || [m.projectRole]).some(r => ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r || ""))));
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!principal) return;
    if (!internal) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    readWorkspace("/api/my-tasks?scope=MY_WORK", controller.signal)
      .then(data => { if (!controller.signal.aborted) { setTasks(data.items || []); setError(""); } })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [principal?.id, internal, refresh, readWorkspace]);
  useEffect(() => {
    const update = () => setRefresh(n => n + 1);
    window.addEventListener("workspace:changed", update);
    return () => window.removeEventListener("workspace:changed", update);
  }, []);
  return { tasks, internal, error, loading, reload: () => setRefresh(n => n + 1) };
}
function InsightRow({ task, today }: { task: InsightTask; today: string }) {
  const panel = useTaskPanel();
  const insight = taskInsight(task, today);
  return <article className={styles.task} data-tone={insight.overdue ? "late" : insight.pending ? "review" : task.status === "BLOCKED" ? "blocked" : "normal"}>
    <div className={styles.taskMain}>
      <div className={styles.taskContext}><span>{task.scope === "PERSONAL" ? "Private task" : task.projectName || "Project"}</span>{task.parentTitle && <span>Subtask of {task.parentTitle}</span>}</div>
      <button className={styles.taskTitle} onClick={() => panel.open({ id: task.id, scope: task.scope })}>{task.title}<ArrowUpRight size={16} aria-hidden="true" /></button>
      {insight.description && <p className={styles.description}>{insight.description}</p>}
      <p className={styles.nextStep}>{insight.reason}</p>
      <div className={styles.metadata}>
        <span>{insight.person}{insight.pending && insight.person !== "No person selected" ? " · requested" : ""}</span>
        <span className={insight.overdue ? styles.late : undefined}>{insight.date ? `${insight.dateRequested ? "Requested " : "Due "}${formatBusinessDate(insight.date)}` : "No confirmed date"}</span>
        <span className={styles.status}>{insight.status}</span>
        {task.isMilestone && <span className={styles.priority}><Diamond size={12} aria-hidden="true"/>Milestone</span>}
        {!!task.unblocksCount && <span className={styles.priority}>Unblocks {task.unblocksCount} {task.unblocksCount === 1 ? "task" : "tasks"}</span>}
        {["HIGH", "URGENT"].includes(task.priority || "") && <span className={styles.priority}><Flag size={12} aria-hidden="true" />{task.priority === "URGENT" ? "Urgent" : "High priority"}</span>}
      </div>
    </div>
    <button className={styles.taskAction} onClick={() => panel.open({ id: task.id, scope: task.scope, target: insight.target })}>{insight.action}<ArrowUpRight size={15} aria-hidden="true" /></button>
  </article>;
}

export function WorkBriefing({ compact = false }: { compact?: boolean }) {
  const { tasks, internal, error, loading, reload } = useBriefing();
  const today = businessDateISO();
  const model = useMemo(() => buildWorkInsights(tasks, today), [tasks, today]);
  const [lens, setLens] = useState<InsightView>("ATTENTION");
  const [project, setProject] = useState("");
  const [search, setSearch] = useState("");
  const [day, setDay] = useState("");
  const [visible, setVisible] = useState(20);
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("view");
    if (lenses.some(l => l.id === value)) setLens(value as InsightView);
  }, []);
  useEffect(() => setVisible(20), [lens, project, search, day]);
  const filtered = model.views[lens].filter(task => (!project || (task.projectId || "PERSONAL") === project)
    && (!day || task.dueDate === day)
    && (!search || [task.title, task.description, task.projectName, task.assigneeName, task.proposedAssigneeName].filter(Boolean).join(" ").toLowerCase().includes(search.toLowerCase())));
  if (!internal && !loading) return compact ? null : <div className={styles.page}><EmptyState title="Your project workspace" description="Your available projects and decisions are in Projects." /><Link href="/projects">Open Projects</Link></div>;
  if (compact) return <section className={styles.brief} aria-label="Your work briefing">
    <div className={styles.briefHeading}><div><h2>Your work briefing</h2><p>Know what needs a next step.</p></div><Link href="/insights">Open Work insights<ArrowUpRight size={16} aria-hidden="true" /></Link></div>
    {error ? <ErrorState message={error} retry={reload} /> : loading ? <LoadingState label="Preparing your briefing…" variant="list" /> : <>
      <div className={styles.briefLinks}>
        <Link href="/insights?view=OVERDUE"><span className={styles.late}>{model.views.OVERDUE.length}</span> overdue</Link>
        <Link href="/insights?view=REVIEW"><span>{model.views.REVIEW.length}</span> assignment requests</Link>
        <Link href="/insights?view=WEEK"><span>{model.views.WEEK.length}</span> due in 7 days</Link>
      </div>
      {model.views.ATTENTION[0] ? <InsightRow task={model.views.ATTENTION[0]} today={today} /> : <p className={styles.calm}>No overdue, blocked or pending requests in your work. <Link href="/insights?view=ALL">Review open tasks</Link></p>}
    </>}
  </section>;
  return <div className={styles.page}>
    <PageHeader title="Work insights" description="The work, the context and the next step." actions={<div className={styles.headerActions}><Link href="/help?article=work-insights"><CircleHelp size={16} aria-hidden="true" />How this works</Link><Button secondary onClick={reload} disabled={loading}><RefreshCw size={15} aria-hidden="true" />Refresh</Button></div>} />
    <p className={styles.scope}>Your private tasks and project work you own, create or follow, including assignment requests waiting for you. Project summaries below cover this work, not the whole team.</p>
    {error && <ErrorState message={error} retry={reload} />}
    {loading ? <LoadingState label="Preparing your work insights…" variant="dashboard" /> : !error && <>
      <div className={styles.lenses} aria-label="Work insight views">{lenses.map(item => <button key={item.id} aria-pressed={lens === item.id && !day} onClick={() => { setLens(item.id); setDay(""); }}><span>{item.label}</span><span className={styles.count}>{model.views[item.id].length}</span></button>)}</div>
      {model.open.some(t => t.unblocksCount) && <section className={styles.unlocks} aria-label="Dependency bottlenecks"><div><GitBranch size={18} aria-hidden="true"/><h2>Work that unlocks progress</h2></div><p>These tasks in your work are holding dependent project work. Finishing a prerequisite clears its dependency; other approvals and assignments still apply.</p>{model.open.filter(t=>t.unblocksCount).sort((a,b)=>(b.unblocksCount||0)-(a.unblocksCount||0)).slice(0,4).map(t=><div key={t.id}><InsightRow task={t} today={today}/>{t.projectId&&<Link href={`/projects/${t.projectId}/timeline`}>Inspect the project timeline<ArrowUpRight size={14} aria-hidden="true"/></Link>}</div>)}</section>}
      <div className={styles.layout}>
        <section className={styles.work} aria-label="Actionable work">
          <div className={styles.workHeading}><h2>{day ? `Due ${formatBusinessDate(day)}` : lenses.find(item => item.id === lens)?.label}</h2><span>{filtered.length} {filtered.length === 1 ? "task" : "tasks"}</span></div>
          <div className={styles.filters}>
            <label className={styles.search}><Search size={16} aria-hidden="true" /><input type="search" aria-label="Search work insights" placeholder="Search tasks, people or context…" value={search} onChange={event => setSearch(event.target.value)} /></label>
            <StudioSelect aria-label="Filter insights by project" value={project} onChange={event => setProject(event.target.value)}><option value="">All my projects</option>{model.projects.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</StudioSelect>
          </div>
          {(project || search || day) && <button className={styles.clear} onClick={() => { setProject(""); setSearch(""); setDay(""); }}><X size={13} aria-hidden="true" />Clear filters</button>}
          {filtered.length ? <><div className={styles.tasks}>{filtered.slice(0, visible).map(task => <InsightRow key={task.scope + task.id} task={task} today={today} />)}</div>{filtered.length > visible && <Button secondary onClick={() => setVisible(n => n + 20)}>Show 20 more tasks</Button>}</> : <EmptyState title="No tasks in this view" description={model.open.length ? "Choose another view or clear your filters to see the rest of your work." : "Create a task in My Tasks, or open a project to start shared work."} />}
          <Link className={styles.allTasks} href="/waiting"><ListFilter size={15} aria-hidden="true" />Plan and edit in My Tasks<ArrowUpRight size={15} aria-hidden="true" /></Link>
        </section>
        <aside className={styles.side}>
          <section className={styles.week} aria-label="Seven-day deadline outlook">
            <div className={styles.sideHeading}><CalendarDays size={17} aria-hidden="true" /><h2>Your next 7 days</h2></div>
            <p>Confirmed deadlines only. Select a day to see its tasks.</p>
            <div className={styles.days}>{model.days.map(({ date, tasks: due }) => <button key={date} aria-label={`${formatBusinessDate(date)}: ${due.length} tasks`} aria-pressed={day === date} onClick={() => { setLens("WEEK"); setDay(date); }}><span>{date === today ? "Today" : new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" }).format(new Date(date + "T12:00:00Z"))}</span><span className={styles.dayBar} style={{ height: `${Math.max(4, Math.min(64, due.length * 12))}px` }} /><strong>{due.length}</strong></button>)}</div>
          </section>
          <section className={styles.projectSection} aria-label="My work by project">
            <div className={styles.sideHeading}><h2>My work by project</h2></div>
            {!model.projects.length ? <p>No open work yet.</p> : model.projects.map(group => <button key={group.id} className={styles.project} aria-pressed={project === group.id} onClick={() => { setProject(group.id); setLens("ALL"); setDay(""); }}><span className={styles.projectName}>{group.name}<ArrowUpRight size={14} aria-hidden="true" /></span><span>{group.tasks.length} open{group.overdue ? ` · ${group.overdue} overdue` : ""}{group.blocked ? ` · ${group.blocked} blocked` : ""}{group.pending ? ` · ${group.pending} awaiting assignment` : ""}</span><span className={styles.projectBar} aria-hidden="true">{group.overdue > 0 && <i style={{ flex: group.overdue }} className={styles.overduePart} />}{group.pending > 0 && <i style={{ flex: group.pending }} className={styles.pendingPart} />}<i style={{ flex: Math.max(0, group.tasks.length - group.overdue - group.pending) }} /></span></button>)}
          </section>
          <div className={styles.guide}><CircleHelp size={18} aria-hidden="true" /><div><strong>A clear next step</strong><p>Assignment requests keep the selected person visible. The project manager confirms the official owner and deadline.</p><Link href="/help?article=assignment">Understand assignments</Link></div></div>
        </aside>
      </div>
    </>}
  </div>;
}
