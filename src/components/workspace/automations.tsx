"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  Eye,
  LockKeyhole,
  Play,
  Plus,
} from "lucide-react";
import {
  Button,
  Dialog,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  readResponse,
  useFeedback,
} from "@/components/ui";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import { formatBusinessDate, formatBusinessTimestamp } from "@/shared/config";
import { type RuleDefinition } from "@/shared/studio/definitions";
import {
  dueLabel,
  manualEligible,
  privateTemplates,
  projectTemplates,
  studioExamples,
  type RoutineTemplate,
} from "./routine-templates";
import {
  Outcomes,
  RuleEditor,
  type Member,
  type Simulation,
} from "./rule-editor";
import { TaskLink } from "./task-panel";
import styles from "./workspace.module.css";
import s from "./automations.module.css";

type Rule = {
  id: string;
  name: string;
  state: string;
  revision: number;
  definition: RuleDefinition;
  published_revision: number | null;
  liveSentence: string | null;
  next_run_at: number | null;
};
type Run = {
  id: string;
  rule_id: string;
  status: string;
  created_at: number;
  detail: string;
  source_key: string;
};
type Library = {
  rules: Rule[];
  runs: Run[];
  executionEnabled: boolean;
  aiDraftingEnabled: boolean;
  manualRoutinesEnabled?: boolean;
};
type Receipt = { tasks: { id: string; title: string; dueDate: string }[] };
const runStatus = (status: string) =>
  (
    ({
      OK: "Completed",
      BLOCKED: "Blocked",
      FAILED: "Needs attention",
      PENDING: "Queued",
    }) as Record<string, string>
  )[status] || status.toLowerCase();
const blank = (): RuleDefinition => ({
  version: 1,
  trigger: "WEEKLY",
  weekday: 1,
  hour: 9,
  condition: {},
  actions: [{ type: "CREATE_TASK", title: "", dueDays: 0 }],
});

function Templates({
  templates,
  choose,
  compact = false,
}: {
  templates: RoutineTemplate[];
  choose: (template: RoutineTemplate) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? s.compact : s.library}>
      {templates.map((t) => (
        <button key={t.id} onClick={() => choose(t)} type="button">
          <t.icon size={20} strokeWidth={1.65} aria-hidden />
          <span>
            <strong>{t.name}</strong>
            <small>{t.description}</small>
          </span>
          <ChevronRight size={15} aria-hidden />
        </button>
      ))}
    </div>
  );
}

export function Automations({ projectId }: { projectId?: string }) {
  const { principal } = useSession();
  const feedback = useFeedback();
  const project = !!projectId;
  const manager = !project || hasCapability(principal, "MANAGER", projectId);
  const [data, setData] = useState<Library | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [open, setOpen] = useState(false),
    [editing, setEditing] = useState<Rule | null>(null),
    [name, setName] = useState(""),
    [definition, setDefinition] = useState<RuleDefinition>(blank),
    [simulation, setSimulation] = useState<Simulation | null>(null),
    [members, setMembers] = useState<Member[]>([]),
    [participantError, setParticipantError] = useState(""),
    [mode, setMode] = useState("TEMPLATE"),
    [prompt, setPrompt] = useState(""),
    [generic, setGeneric] = useState(false),
    [saved, setSaved] = useState(""),
    [dirty, setDirty] = useState(false);
  const [runTarget, setRunTarget] = useState<Rule | null>(null),
    [runReceipt, setRunReceipt] = useState<Receipt | null>(null);
  const manualRequest = useRef("");
  const submittingManual = useRef(false);
  const result = useRef<HTMLDivElement>(null);
  const receipt = useRef<HTMLElement>(null);
  const templates = project ? projectTemplates : privateTemplates;
  const isManual = (def: RuleDefinition) =>
    !project &&
    data?.manualRoutinesEnabled !== false &&
    manualEligible(def, principal?.id);
  const manual = isManual(definition);
  const enabled = !!data?.executionEnabled;
  const invalidAction = definition.actions.some(
    (a) =>
      !a.title.trim() ||
      !Number.isInteger(a.dueDays) ||
      a.dueDays < 0 ||
      a.dueDays > 90,
  );
  const needsPerson =
    project &&
    definition.actions.some((a) => a.type === "CREATE_TASK" && !a.assigneeId);
  function prepareRun(row: Rule) {
    manualRequest.current = crypto.randomUUID();
    setRunTarget(row);
    setError("");
    setSaved("");
  }
  async function runNow() {
    if (!runTarget || submittingManual.current) return;
    submittingManual.current = true;
    setBusy(true);
    setError("");
    try {
      const receipt = await readResponse(
        await fetch("/api/automations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            operation: "run_now",
            id: runTarget.id,
            expectedRevision: runTarget.revision,
            requestKey: manualRequest.current,
          }),
        }),
      );
      setRunReceipt(receipt);
      setRunTarget(null);
      manualRequest.current = "";
      window.dispatchEvent(new Event("workspace:changed"));
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      submittingManual.current = false;
      setBusy(false);
    }
  }
  async function load(signal?: AbortSignal) {
    try {
      const response = await readResponse(
        await fetch(
          `/api/automations${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ""}`,
          { signal },
        ),
      );
      if (signal?.aborted) return;
      setData(response);
      setError("");
    } catch (e: any) {
      if (!signal?.aborted) setError(e.message);
    }
  }
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    if (projectId) {
      fetch(`/api/projects/${projectId}/participants`, { signal: c.signal })
        .then(readResponse)
        .then((d) => {
          if (!c.signal.aborted)
            setMembers(
              (d.participants || []).filter((member: { roles: string[] }) =>
                member.roles?.some((role) =>
                  ["MANAGER", "STAFF", "TEAM_MEMBER"].includes(role),
                ),
              ),
            );
        })
        .catch(() => {
          if (!c.signal.aborted)
            setParticipantError(
              "Couldn’t load the project team. Reload this page before choosing an assignee.",
            );
        });
    } else {
      const url = new URL(window.location.href);
      const starter = privateTemplates.find(
        (t) => t.id === url.searchParams.get("template"),
      );
      if (starter) {
        edit(undefined, starter);
        url.searchParams.delete("template");
        window.history.replaceState(window.history.state, "", url);
      }
    }
    return () => c.abort();
  }, [projectId]);
  useEffect(() => {
    if (simulation) {
      result.current?.focus({ preventScroll: true });
      result.current?.scrollIntoView({ block: "center" });
    }
  }, [simulation]);
  useEffect(() => {
    if (runReceipt) receipt.current?.focus();
  }, [runReceipt]);

  function update(d: RuleDefinition) {
    setDefinition(d);
    setSimulation(null);
    setError("");
    setDirty(true);
  }
  async function command(
    operation: "save" | "pause" | "publish" | "simulate",
    row?: Rule,
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setSaved("");
    const target = row || editing;
    try {
      const d = await readResponse(
        await fetch("/api/automations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            operation,
            projectId,
            ...(target
              ? { id: target.id, expectedRevision: target.revision }
              : {}),
            ...(operation !== "pause" ? { name, definition } : {}),
          }),
        }),
      );
      if (operation === "simulate") setSimulation(d);
      else {
        setOpen(false);
        setDirty(false);
        if (operation === "save")
          setSaved(
            manual
              ? "Routine saved. Choose Run now to review the tasks before creating them."
              : "Draft saved. Test it at any time from Edit.",
          );
        await load();
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function edit(row?: Rule, starter?: RoutineTemplate, copy = false) {
    setMode(row || starter ? "BUILD" : "TEMPLATE");
    setEditing(copy ? null : row || null);
    setName(
      copy
        ? ("Copy of " + row?.name).slice(0, 100)
        : row?.name || starter?.name || "",
    );
    setDefinition(
      structuredClone(row?.definition || starter?.definition || blank()),
    );
    setSimulation(null);
    setOpen(true);
    setError("");
    setPrompt("");
    setGeneric(false);
    setSaved("");
    setDirty(false);
  }
  async function confirmDiscard() {
    return !dirty || (await feedback.confirm("Discard your unsaved changes?"));
  }
  async function selectTemplate(t: RoutineTemplate) {
    if (!(await confirmDiscard())) return;
    setMode("BUILD");
    setName(t.name);
    update(structuredClone(t.definition));
  }
  async function generate() {
    if (
      !data?.aiDraftingEnabled ||
      !generic ||
      busy ||
      !(await confirmDiscard())
    )
      return;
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
  const createLabel = project ? "Create rule" : "New routine";
  const editLabel = project ? "Edit rule" : "Edit routine";
  const saveLabel = manual
    ? editing?.state === "PAUSED"
      ? "Save & resume manual use"
      : "Save routine"
    : "Save draft";
  const canPublish = enabled && manager;
  const subtitle = project
    ? enabled
      ? "Test a handoff before the project manager publishes it."
      : "Try rules on project work and save drafts for team review. Automatic runs are off."
    : "Create up to three private tasks at once. Each run starts with your confirmation.";
  return (
    <section className={s.hub}>
      <Link href="/automations" className={s.back}>
        <ArrowLeft size={14} aria-hidden />
        Automations
      </Link>
      <PageHeader
        title={project ? "Project rules" : "My routines"}
        description={subtitle}
        actions={
          data && (
            <Button
              data-tour="create-rule"
              disabled={busy}
              onClick={() => edit()}
            >
              <Plus size={16} aria-hidden />
              {createLabel}
            </Button>
          )
        }
      />
      {runReceipt && (
        <section
          ref={receipt}
          tabIndex={-1}
          className={s.receipt}
          aria-label="Manual routine result"
          role="status"
        >
          <strong>
            <Check size={17} aria-hidden />
            {runReceipt.tasks.length} private{" "}
            {runReceipt.tasks.length === 1 ? "task created" : "tasks created"}
          </strong>
          <div>
            {runReceipt.tasks.map((t) => (
              <TaskLink
                key={t.id}
                href={`/waiting?personalTaskId=${encodeURIComponent(t.id)}`}
              >
                {t.title} · {formatBusinessDate(t.dueDate)}
                <ArrowUpRight size={14} aria-hidden />
              </TaskLink>
            ))}
          </div>
          <button type="button" onClick={() => setRunReceipt(null)}>
            Dismiss result
          </button>
        </section>
      )}
      {error && !open && !runTarget && (
        <ErrorState message={error} retry={() => load()} />
      )}
      {!data && !error && (
        <LoadingState label="Loading saved workflows…" variant="cards" />
      )}
      {data && (
        <>
          {saved && (
            <p className={s.saved} role="status">
              <Check size={16} aria-hidden />
              {saved}
            </p>
          )}
          {data.rules.length > 0 && (
            <section data-tour="saved-rules" className={s.group}>
              <h2>{project ? "Saved rules" : "Saved routines"}</h2>
              {data.rules.map((row) => {
                const latest = data.runs.find((run) => run.rule_id === row.id);
                const active = row.state === "ACTIVE" && enabled;
                const paused = row.state === "PAUSED";
                const ready = !paused && isManual(row.definition);
                const newerDraft =
                  row.published_revision &&
                  row.published_revision !== row.revision;
                return (
                  <article key={row.id} className={s.rule}>
                    <div className={s.row}>
                      <div className={s.title}>
                        <h3>{row.name}</h3>
                        <span data-ready={active || ready}>
                          {paused
                            ? "Paused"
                            : active
                              ? "Published"
                              : ready
                                ? "Ready to run"
                                : "Draft"}
                        </span>
                      </div>
                      <div className={s.actions}>
                        {ready && (
                          <Button
                            disabled={busy}
                            onClick={() => prepareRun(row)}
                          >
                            <Play size={14} aria-hidden />
                            Run now
                          </Button>
                        )}
                        <Button
                          secondary
                          disabled={busy}
                          onClick={() => edit(row)}
                        >
                          {paused && !project ? "Edit & resume" : "Edit"}
                        </Button>
                        <Button
                          secondary
                          disabled={busy}
                          onClick={() => edit(row, undefined, true)}
                        >
                          <Copy aria-hidden size={14} />
                          Duplicate
                        </Button>
                        {manager &&
                          (row.state === "ACTIVE" ||
                            (!project && row.state === "DRAFT")) && (
                            <Button
                              secondary
                              disabled={busy}
                              onClick={() => command("pause", row)}
                            >
                              Pause
                            </Button>
                          )}
                      </div>
                    </div>
                    {newerDraft && (
                      <p>
                        {active ? "Published" : "Last published"} v
                        {row.published_revision} · {row.liveSentence}
                      </p>
                    )}
                    {newerDraft && <strong>Current draft</strong>}
                    <Outcomes
                      definition={row.definition}
                      manual={isManual(row.definition) && !active}
                      members={members}
                      project={project}
                    />
                    <div className={s.meta}>
                      <span>Revision {row.revision}</span>
                      {active && row.next_run_at && (
                        <span>
                          Next run · {formatBusinessTimestamp(row.next_run_at)}{" "}
                          IST
                        </span>
                      )}
                      {latest && (
                        <span>
                          <Clock3 size={13} aria-hidden />
                          Last run ·{" "}
                          {formatBusinessTimestamp(latest.created_at)} ·{" "}
                          {runStatus(latest.status)}
                        </span>
                      )}
                      {!active && !ready && !paused && (
                        <span>Open Edit to test this draft</span>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          )}
          <section className={s.group} data-tour="rule-library">
            <div className={s.row}>
              <h2>
                {project ? "Project templates" : "Private task templates"}
              </h2>
              <button className={s.link} onClick={() => edit()} disabled={busy}>
                All templates
                <ChevronRight size={14} aria-hidden />
              </button>
            </div>
            <Templates
              compact
              templates={templates.slice(0, 3)}
              choose={(t) => edit(undefined, t)}
            />
          </section>
          {data.runs.length > 0 && (
            <section className={s.group}>
              <h2>Recent activity</h2>
              <div>
                {data.runs.map((run) => (
                  <div key={run.id} className={s.history}>
                    <Clock3 size={15} aria-hidden />
                    <div>
                      <strong>
                        {data.rules.find((v) => v.id === run.rule_id)?.name}
                      </strong>
                      <p>{run.detail}</p>
                    </div>
                    <div>
                      <strong>
                        {run.source_key?.startsWith("manual:")
                          ? "Run now · "
                          : ""}
                        {runStatus(run.status)}
                      </strong>
                      <p>{formatBusinessTimestamp(run.created_at)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      {runTarget && (
        <Dialog
          title="Create private tasks now?"
          onClose={() => {
            if (!busy) {
              setError("");
              setRunTarget(null);
            }
          }}
        >
          <div className={s.stack}>
            <p>
              Running <strong>{runTarget.name}</strong> once creates{" "}
              {runTarget.definition.actions.length} private{" "}
              {runTarget.definition.actions.length === 1 ? "task" : "tasks"} in
              My Tasks.
            </p>
            <ol className={s.confirm}>
              {runTarget.definition.actions.map((a, i) => (
                <li key={i}>
                  <strong>{a.title}</strong>
                  <span>{dueLabel(a.dueDays)}</span>
                </li>
              ))}
            </ol>
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <div className={s.actions}>
              <Button disabled={busy} onClick={runNow}>
                {busy ? "Creating tasks…" : "Create private tasks"}
              </Button>
              <Button
                secondary
                disabled={busy}
                onClick={() => {
                  setError("");
                  setRunTarget(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        </Dialog>
      )}
      {open && data && (
        <Dialog
          title={editing ? editLabel : createLabel}
          onClose={async () => {
            if (!busy && (await confirmDiscard())) {
              setError("");
              setOpen(false);
            }
          }}
        >
          <fieldset className={s.form} disabled={busy}>
            <div className={s.switcher}>
              <button
                type="button"
                aria-pressed={mode === "TEMPLATE"}
                onClick={() => setMode("TEMPLATE")}
              >
                Templates
              </button>
              <button
                type="button"
                aria-pressed={mode === "BUILD"}
                onClick={() => setMode("BUILD")}
              >
                {project ? "Build a rule" : "Build a routine"}
              </button>
              {data.aiDraftingEnabled && (
                <button
                  type="button"
                  aria-pressed={mode === "AI"}
                  onClick={() => setMode("AI")}
                >
                  Describe a rule
                </button>
              )}
            </div>
            {mode === "TEMPLATE" ? (
              <>
                <h3>
                  {project
                    ? "Test a project workflow"
                    : "Run a private task set"}
                </h3>
                <Templates
                  templates={
                    project
                      ? templates
                      : templates.filter(
                          (t) =>
                            !studioExamples.includes(t) &&
                            isManual(t.definition),
                        )
                  }
                  choose={selectTemplate}
                />
                {!project && (
                  <>
                    <h3>Studio examples</h3>
                    <Templates
                      templates={studioExamples}
                      choose={selectTemplate}
                    />
                    <h3>{enabled ? "Task events" : "Drafts for testing"}</h3>
                    {!enabled && (
                      <p className={s.hint}>
                        Explore what would happen when a task changes. Automatic
                        runs are off.
                      </p>
                    )}
                    <Templates
                      templates={templates.filter(
                        (t) => !isManual(t.definition),
                      )}
                      choose={selectTemplate}
                    />
                  </>
                )}
              </>
            ) : mode === "AI" && data.aiDraftingEnabled ? (
              <>
                <p className={s.hint}>
                  Describe a generic workflow. Leave out actual names, company
                  details, addresses, task text and documents. Select people in
                  the builder afterward.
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
                  I reviewed this text and it contains only a generic workflow.
                </label>
                <Button
                  disabled={busy || !generic || !prompt.trim()}
                  onClick={generate}
                >
                  Generate draft
                </Button>
              </>
            ) : (
              <>
                <Field label={project ? "Rule name" : "Routine name"}>
                  <input
                    maxLength={100}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setDirty(true);
                    }}
                    placeholder={
                      project
                        ? "e.g. Review after release"
                        : "e.g. Monday site visit"
                    }
                  />
                </Field>
                <RuleEditor
                  definition={definition}
                  update={update}
                  members={members}
                  project={project}
                  manual={manual}
                  enabled={enabled}
                  participantError={participantError}
                />
                <div
                  ref={result}
                  tabIndex={-1}
                  role="status"
                  className={s.result}
                >
                  {simulation && (
                    <Outcomes
                      definition={definition}
                      manual={manual}
                      members={members}
                      project={project}
                      preview
                      simulation={simulation}
                    />
                  )}
                </div>
                {needsPerson && (
                  <p className={s.hint}>
                    Choose someone for each task to test this rule. You can
                    still save a draft.
                  </p>
                )}
                {invalidAction && (
                  <p className={s.hint}>
                    Give each action a title and enter a whole number of days
                    from 0 to 90.
                  </p>
                )}
                {manual && (
                  <p className={s.modeInfo}>
                    <LockKeyhole size={15} aria-hidden />
                    Save first, then choose Run now to create the tasks. Only
                    you can see them.
                  </p>
                )}
                <div className={s.footer}>
                  <Button
                    secondary
                    disabled={busy || invalidAction || needsPerson}
                    onClick={() => command("simulate")}
                  >
                    <Eye size={15} aria-hidden />
                    {manual ? "Preview tasks" : "Test rule"}
                  </Button>
                  <Button
                    secondary={canPublish}
                    disabled={busy || invalidAction || !name.trim()}
                    onClick={() => command("save")}
                  >
                    {saveLabel}
                  </Button>
                  {canPublish && (
                    <Button
                      disabled={
                        busy ||
                        !name.trim() ||
                        !simulation ||
                        invalidAction ||
                        needsPerson
                      }
                      onClick={() => command("publish")}
                    >
                      Publish rule
                    </Button>
                  )}
                </div>
              </>
            )}
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
          </fieldset>
        </Dialog>
      )}
    </section>
  );
}
