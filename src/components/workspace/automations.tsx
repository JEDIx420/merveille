"use client";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  Field,
  Dialog,
  readResponse,
  LoadingState,
  PageHeader,
} from "@/components/ui";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import {
  RuleDefinition,
  ruleTemplates,
  ruleSentence,
  labels,
} from "@/shared/studio/definitions";
import styles from "./workspace.module.css";
import routine from "./automations.module.css";
import { Play, Workflow, Check, Clock3 } from "lucide-react";
import { TaskLink } from "./task-panel";
import { businessDateISO, formatBusinessDate, formatBusinessTimestamp } from "@/shared/config";
const runStatus = (status: string) =>
  ({OK:"Completed", BLOCKED:"Blocked", FAILED:"Needs attention", PENDING:"Queued"} as Record<string,string>)[status] || status.toLowerCase();
export function Automations({ projectId }: { projectId?: string }) {
  const { principal } = useSession();
  const manager = !projectId || hasCapability(principal, "MANAGER", projectId);
  const [data, setData] = useState<any>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [open, setOpen] = useState(false),
    [editing, setEditing] = useState<any>(null),
    [name, setName] = useState(""),
    [definition, setDefinition] = useState<RuleDefinition>(
      structuredClone(ruleTemplates[0].definition),
    ),
    [simulation, setSimulation] = useState<any>(null),
    [members, setMembers] = useState<any[]>([]),
    [mode, setMode] = useState("TEMPLATE"),
    [prompt, setPrompt] = useState(""),
    [generic, setGeneric] = useState(false);
  const [runTarget, setRunTarget] = useState<any>(null), [runReceipt, setRunReceipt] = useState<any>(null);
  const manualRequest = useRef("");
  const submittingManual = useRef(false);
  const manualReady = (row: any) => !projectId && row.state !== "PAUSED" && row.definition.trigger === "WEEKLY" && row.definition.actions.every((a: any) => a.type === "CREATE_TASK" && (!a.assigneeId || a.assigneeId === principal?.id));
  function prepareRun(row: any) {
    manualRequest.current = crypto.randomUUID();
    setRunTarget(row); setError("");
  }
  async function runNow() {
    if (!runTarget || submittingManual.current) return;
    submittingManual.current = true; setBusy(true); setError("");
    try {
      const receipt = await readResponse(await fetch("/api/automations", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({operation:"run_now",id:runTarget.id,expectedRevision:runTarget.revision,requestKey:manualRequest.current}),
      }));
      setRunReceipt(receipt); setRunTarget(null); manualRequest.current = "";
      window.dispatchEvent(new Event("workspace:changed"));
      await load();
    } catch(e: any) { setError(e.message); }
    finally { submittingManual.current=false; setBusy(false); }
  }
  async function load() {
    try {
      setData(
        await readResponse(
          await fetch(
            `/api/automations${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ""}`,
          ),
        ),
      );
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
    if (projectId)
      fetch(`/api/projects/${projectId}/participants`)
        .then(readResponse)
        .then((d) =>
          setMembers(
            (d.participants || []).filter((m: any) =>
              m.roles?.some((r: string) =>
                ["MANAGER", "STAFF", "TEAM_MEMBER"].includes(r),
              ),
            ),
          ),
        )
        .catch(() => {});
  }, [projectId]);
  function update(d: RuleDefinition) {
    setDefinition(d);
    setSimulation(null);
  }
  async function command(operation: string, row?: any) {
    setBusy(true);
    setError("");
    try {
      const d = await readResponse(
        await fetch("/api/automations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            operation,
            projectId,
            ...(row || editing
              ? {
                  id: (row || editing).id,
                  expectedRevision: (row || editing).revision,
                }
              : {}),
            name,
            definition,
          }),
        }),
      );
      if (operation === "simulate") setSimulation(d);
      else {
        setOpen(false);
        await load();
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function edit(row?: any) {
    setMode(row ? "BUILD" : "TEMPLATE");
    setEditing(row || null);
    setName(row?.name || "");
    setDefinition(
      structuredClone(row?.definition || ruleTemplates[0].definition),
    );
    setSimulation(null);
    setOpen(true);
    setError("");
  }
  async function generate() {
    setBusy(true);
    try {
      const d = await readResponse(
        await fetch("/api/automation-drafts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt, genericOnly: generic }),
        }),
      );
      update(d.definition);
      setMode("BUILD");
      setError("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.workspace}>
      <PageHeader title="Automations" description={projectId ? "Project rules · Draft and test" : "My routines · Private to you"} actions={<Button onClick={() => edit()}>Create rule</Button>} />
      <div className={routine.intro}>
        <Workflow size={23} aria-hidden="true" />
        <div><strong>No AI key needed</strong><p>{projectId ? "Choose a template, select a teammate and test it against project work." : "Save a weekly task template and choose Run now whenever you need those tasks."}</p></div>
      </div>
      {runReceipt && <section className={routine.receipt} aria-label="Manual routine result" role="status"><strong><Check size={17} aria-hidden="true" />{runReceipt.tasks.length} private {runReceipt.tasks.length===1?"task created":"tasks created"}</strong><p>{runReceipt.notice}</p><div>{runReceipt.tasks.map((t:any)=><TaskLink key={t.id} href={`/waiting?personalTaskId=${encodeURIComponent(t.id)}`}>{t.title} · {formatBusinessDate(t.dueDate)}</TaskLink>)}</div><button type="button" onClick={()=>setRunReceipt(null)}>Dismiss result</button></section>}
      {error && !open && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {data && !data.executionEnabled && (
        <p className={styles.notice}>
          {projectId ? "Testing previews the result. Project rules do not run automatically." : "Only Run now creates tasks. Schedules and automatic triggers are off."}
        </p>
      )}
      {!data && !error ? (
        <LoadingState />
      ) : data?.rules.length ? (
        <div className={styles.stack}>
          {data.rules.map((r: any) => {
            const latest = data.runs?.find((run: any) => run.rule_id === r.id);
            return (
            <article className={styles.ruleCard} key={r.id}>
              <div>
                <div className={routine.cardHeading}><h3>{r.name}</h3><span className={routine.badge}>{r.state === "PAUSED" ? "Paused" : manualReady(r) ? "Ready to run manually" : r.state === "ACTIVE" ? (data.executionEnabled ? "Scheduled" : "Schedule off") : "Draft"}</span></div>
                <p>
                  {r.state === "ACTIVE" && r.published_revision !== r.revision
                    ? `Live: ${r.liveSentence}`
                    : r.sentence}
                </p>
                {r.published_revision &&
                  r.published_revision !== r.revision && (
                    <p className={styles.muted}>Draft: {r.sentence}</p>
                  )}
                <small className={styles.muted}>
                  Revision {r.revision}
                  {r.published_revision
                    ? ` · live v${r.published_revision}`
                    : ""}
                  {data.executionEnabled && r.next_run_at
                    ? ` · next ${new Date(r.next_run_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST`
                    : ""}
                </small>
                {latest && <div className={routine.latest}><Clock3 size={14} aria-hidden="true" />
                  Last run · {formatBusinessTimestamp(latest.created_at)} · {runStatus(latest.status)}
                </div>}
              </div>
              <div className={styles.inline}>
                {manualReady(r) && <Button disabled={busy} onClick={()=>prepareRun(r)}><Play size={14} aria-hidden="true" />Run now</Button>}
                <Button secondary onClick={() => edit(r)}>
                  {r.state === "PAUSED" && !projectId ? "Edit & resume" : "Edit"}
                </Button>
                {manager && (r.state === "ACTIVE" || (!projectId && r.state === "DRAFT")) && (
                  <Button
                    secondary
                    disabled={busy}
                    onClick={() => command("pause", r)}
                  >
                    Pause
                  </Button>
                )}
              </div>
            </article>
          );})}
        </div>
      ) : (
        <div className={styles.ruleCard}>
          <div>
            <h2>Start with one useful routine</h2>
            <p className={styles.muted}>
              {projectId ? "Start with a reminder or coordination handoff. Your manager controls scheduled publication." : "Save a site-review routine and create its private tasks with Run now. Templates and the builder work without AI."}
            </p>
          </div>
        </div>
      )}
      {data?.runs.length > 0 && (
        <div className={styles.stack}>
          <h2>Recent activity</h2>
          {data.runs.map((r: any) => (
            <div key={r.id} className={styles.ruleCard}>
              <div>
                <strong>
                  {data.rules.find((v: any) => v.id === r.rule_id)?.name}
                </strong>
                <p>{r.detail}</p>
                <small>
                  {formatBusinessTimestamp(r.created_at)} · {r.source_key?.startsWith("manual:") ? "Run now · " : ""}
                  {runStatus(r.status)}
                </small>
              </div>
            </div>
          ))}
        </div>
      )}
      {runTarget && <Dialog title="Create private tasks now?" onClose={()=>{if(!busy)setRunTarget(null);}}><div className={routine.preview}><p>This runs <strong>{runTarget.name}</strong> once for you. It creates {runTarget.definition.actions.length} private {runTarget.definition.actions.length===1?"task":"tasks"} and leaves the weekly schedule off.</p><ol>{runTarget.definition.actions.map((a:any,i:number)=>{const d=new Date(`${businessDateISO()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+a.dueDays);return <li key={i}><strong>{a.title}</strong><span>Due {formatBusinessDate(d)}</span></li>;})}</ol>{error&&<p role="alert" className={styles.error}>{error}</p>}<div className={styles.inline}><Button disabled={busy} onClick={runNow}>{busy?"Creating tasks…":"Create private tasks"}</Button><Button secondary disabled={busy} onClick={()=>setRunTarget(null)}>Cancel</Button></div></div></Dialog>}
      {open && (
        <Dialog
          title={editing ? "Edit rule" : "Create a rule"}
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <div className={styles.stack}>
            <div className={styles.tabs}>
              {[
                ["TEMPLATE", "Use a template"],
                ["AI", "Describe a rule"],
                ["BUILD", "Build a rule"],
              ].map(([v, l]) => (
                <button
                  aria-pressed={mode === v}
                  key={v}
                  onClick={() => setMode(v)}
                >
                  {l}
                </button>
              ))}
            </div>
            {mode === "TEMPLATE" && (
              <div className={styles.templateGrid}>
                {ruleTemplates.filter(t=>projectId || t.definition.trigger!=="DRAWING_RELEASED").map((t) => (
                  <button
                    key={t.name}
                    className={styles.templateCard}
                    onClick={() => {
                      setName(t.name);
                      update(structuredClone(t.definition));
                      setMode("BUILD");
                    }}
                  >
                    <strong>{t.name}</strong>
                    <span>{ruleSentence(t.definition)}</span>
                  </button>
                ))}
              </div>
            )}
            {mode === "AI" && !data?.aiDraftingEnabled ? <div className={routine.aiOptional}><Clock3 size={21} aria-hidden="true" /><h2>AI drafting is optional</h2><p>Gemini is not connected yet. Templates and the builder create real saved rules today. Private weekly task routines can also be run manually.</p><Button onClick={()=>setMode("BUILD")}>Continue without AI</Button></div> : mode === "AI" ? (
              <>
                <p className={styles.muted}>
                  Describe a generic workflow. Do not include actual names,
                  company details, addresses, task text or documents. Choose
                  real people and projects in the builder afterward.
                </p>
                <Field label="Text sent to Gemini">
                  <textarea
                    maxLength={1000}
                    value={prompt}
                    onChange={(e) => {
                      setPrompt(e.target.value);
                      setGeneric(false);
                    }}
                    placeholder="Every Monday, create a site review task due in two days."
                  />
                </Field>
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={generic}
                    onChange={(e) => setGeneric(e.target.checked)}
                  />
                  I reviewed this text; it contains only a generic workflow.
                </label>
                <Button
                  disabled={busy || !generic || !prompt.trim()}
                  onClick={generate}
                >
                  Generate draft
                </Button>
              </>
            ) : mode==="BUILD" ? (
              <>
                <Field label="Rule name">
                  <input
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <Field label="When">
                  <select
                    value={definition.trigger}
                    onChange={(e) =>
                      update({
                        ...definition,
                        trigger: e.target.value as RuleDefinition["trigger"],
                      })
                    }
                  >
                    {[
                      ["WEEKLY", "Every week"],
                      ["TASK_COMPLETED", "A task is completed"],
                      ["DUE_SOON", "A task is due in two days"],
                      ["OVERDUE", "A task becomes overdue"],
                      ...(projectId
                        ? [["DRAWING_RELEASED", "A drawing is released"]]
                        : []),
                    ].map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </Field>
                {definition.trigger === "WEEKLY" && (
                  <div className={styles.inline}>
                    <Field label="Day">
                      <select
                        value={definition.weekday}
                        onChange={(e) =>
                          update({
                            ...definition,
                            weekday: Number(e.target.value),
                          })
                        }
                      >
                        {[
                          "Sunday",
                          "Monday",
                          "Tuesday",
                          "Wednesday",
                          "Thursday",
                          "Friday",
                          "Saturday",
                        ].map((d, i) => (
                          <option key={d} value={i}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Hour (IST)">
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={definition.hour}
                        onChange={(e) =>
                          update({
                            ...definition,
                            hour: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                  </div>
                )}
                {!["WEEKLY", "DRAWING_RELEASED"].includes(
                  definition.trigger,
                ) && (
                  <Field label="Only tasks with label">
                    <select
                      value={definition.condition.label || ""}
                      onChange={(e) =>
                        update({
                          ...definition,
                          condition: e.target.value
                            ? { label: e.target.value }
                            : {},
                        })
                      }
                    >
                      <option value="">Any label</option>
                      {labels.map((l) => (
                        <option key={l}>{l}</option>
                      ))}
                    </select>
                  </Field>
                )}
                {definition.actions.map((a, i) => (
                  <fieldset key={i} className={styles.actionGroup}>
                    <legend>Then {i + 1}</legend>
                    <Field label="Action">
                      <select
                        value={a.type}
                        onChange={(e) =>
                          update({
                            ...definition,
                            actions: definition.actions.map((v, j) =>
                              j === i
                                ? {
                                    ...v,
                                    type: e.target.value as typeof a.type,
                                  }
                                : v,
                            ),
                          })
                        }
                      >
                        <option value="CREATE_TASK">Create a task</option>
                        <option value="REMIND">
                          Send an internal reminder
                        </option>
                        {!["WEEKLY", "DRAWING_RELEASED"].includes(
                          definition.trigger,
                        ) && <option value="LABEL">Add a task label</option>}
                      </select>
                    </Field>
                    <Field
                      label={
                        a.type === "REMIND" ? "Reminder text" : "Task title"
                      }
                    >
                      <input
                        maxLength={300}
                        value={a.title}
                        onChange={(e) =>
                          update({
                            ...definition,
                            actions: definition.actions.map((v, j) =>
                              j === i ? { ...v, title: e.target.value } : v,
                            ),
                          })
                        }
                      />
                    </Field>
                    {projectId && a.type !== "LABEL" && (
                      <Field
                        label={
                          a.type === "CREATE_TASK" ? "Assign to" : "Notify"
                        }
                      >
                        <select
                          value={a.assigneeId || ""}
                          onChange={(e) =>
                            update({
                              ...definition,
                              actions: definition.actions.map((v, j) =>
                                j === i
                                  ? {
                                      ...v,
                                      assigneeId: e.target.value || undefined,
                                    }
                                  : v,
                              ),
                            })
                          }
                        >
                          <option value="">
                            {a.type === "CREATE_TASK"
                              ? "Choose a person"
                              : "Task assignee, or rule author"}
                          </option>
                          {members.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                    {a.type === "CREATE_TASK" && (
                      <Field label="Due in days">
                        <input
                          type="number"
                          min={0}
                          max={90}
                          value={a.dueDays}
                          onChange={(e) =>
                            update({
                              ...definition,
                              actions: definition.actions.map((v, j) =>
                                j === i
                                  ? { ...v, dueDays: Number(e.target.value) }
                                  : v,
                              ),
                            })
                          }
                        />
                      </Field>
                    )}
                    {a.type === "LABEL" && (
                      <Field label="Label">
                        <select
                          value={a.label || ""}
                          onChange={(e) =>
                            update({
                              ...definition,
                              actions: definition.actions.map((v, j) =>
                                j === i ? { ...v, label: e.target.value } : v,
                              ),
                            })
                          }
                        >
                          <option value="">Choose label</option>
                          {labels.map((l) => (
                            <option key={l}>{l}</option>
                          ))}
                        </select>
                      </Field>
                    )}
                    {definition.actions.length > 1 && (
                      <Button
                        secondary
                        onClick={() =>
                          update({
                            ...definition,
                            actions: definition.actions.filter(
                              (_, j) => j !== i,
                            ),
                          })
                        }
                      >
                        Remove action
                      </Button>
                    )}
                  </fieldset>
                ))}
                {definition.actions.length < 3 && (
                  <Button
                    secondary
                    onClick={() =>
                      update({
                        ...definition,
                        actions: [
                          ...definition.actions,
                          {
                            type: "REMIND",
                            title: "Follow up on this task",
                            dueDays: 0,
                          },
                        ],
                      })
                    }
                  >
                    Add action
                  </Button>
                )}
                <p className={styles.notice}>{ruleSentence(definition)}</p>
                {simulation && (
                  <div role="status" className={styles.notice}>
                    <strong>
                      Preview: {simulation.matches.length} matching samples
                    </strong>
                    {simulation.matches.map((m: any) => (
                      <p key={m.key}>{m.title}</p>
                    ))}
                    <p>{simulation.notice}</p>
                  </div>
                )}
                <div className={styles.inline}>
                  <Button
                    secondary
                    disabled={busy}
                    onClick={() => command("simulate")}
                  >
                    Test rule
                  </Button>
                  <Button
                    secondary
                    disabled={busy || !name.trim()}
                    onClick={() => command("save")}
                  >
                    {editing?.state === "PAUSED" && !projectId ? "Save & resume manual use" : "Save draft"}
                  </Button>
                  {manager && (
                    <Button
                      disabled={busy || !simulation || !data?.executionEnabled}
                      onClick={() => command("publish")}
                    >
                      Publish rule
                    </Button>
                  )}
                </div>
                <p className={styles.muted}>
                  {projectId
                    ? "Project managers publish routine actions. Approvals and publication remain human decisions."
                    : "Only your private tasks and reminders are affected."}{" "}
                  {data?.executionEnabled ? "Schedules are checked every 15 minutes." : "Saving a draft never starts a background schedule."}
                </p>
              </>
            ) : null}
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
          </div>
        </Dialog>
      )}
    </section>
  );
}
