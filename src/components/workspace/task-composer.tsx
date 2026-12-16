"use client";
import { StudioDate } from "@/components/ui/studio-date";
import { calendarError } from "@/shared/calendar";
import { useEffect, useId, useRef, useState } from "react";
import { Button, readResponse } from "@/components/ui";
import { useProject } from "@/components/project-context";
import { useSession } from "@/components/session";
import { nextCreation, type CreationFold } from "@/components/experience/fold-sequence";
import { PaperFlight } from "@/components/experience/paper-flight";
import { useAppearance } from "@/components/experience/provider";
import { businessDateISO, formatBusinessDate } from "@/shared/config";
import { hasCapability } from "@/server/auth/principal";
import {
  ChevronDown,
  CircleDashed,
  CircleCheck,
  LockKeyhole,
  UsersRound,
  Check,
  Plus,
} from "lucide-react";
import { StudioSelect } from "./view-controls";
import { taskTemplates, labels } from "@/shared/studio/definitions";
import type { TaskRef } from "./task-panel";
import type { TaskDraft } from "./task-draft";
import styles from "./task-composer.module.css";

export function TaskComposer({
  projectId,
  stageId,
  parentTaskId,
  defaultAssignee,
  initial,
  onDraft,
  onCreated,
  onDirty,
}: {
  projectId?: string;
  stageId?: string;
  parentTaskId?: string;
  defaultAssignee?: string;
  initial?: TaskDraft;
  onDraft?: (draft: TaskDraft | null) => void;
  onCreated: (task: TaskRef) => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const dateField = useRef<HTMLInputElement>(null);
  const addAnother = useRef<HTMLButtonElement>(null);
  const receiptLine = useRef<HTMLParagraphElement>(null);
  const optionsButton = useRef<HTMLButtonElement>(null);
  const detailsId = useId();
  function closeOptions() {
    setExpanded(false);
    optionsButton.current?.focus();
  }
  const { appearance, celebrating, canLaunchPlane } = useAppearance();
  const [launch, setLaunch] = useState<CreationFold | null>(null);
  useEffect(() => {
    if (celebrating || appearance.celebrations !== "full") setLaunch(null);
  }, [celebrating, appearance.celebrations]);
  const [receipt, setReceipt] = useState(
    initial ? "Draft restored in this tab." : "",
  );
  const [priority, setPriority] = useState(initial?.priority || "MEDIUM");
  const contextProject = useRef(projectId || initial?.project || "");
  const { principal, readWorkspace } = useSession();
  const currentProject = useProject();
  const [loadingProjects, setLoadingProjects] = useState(
    !projectId && !parentTaskId,
  );
  const [projectError, setProjectError] = useState("");
  const [projectRetry, setProjectRetry] = useState(0);
  const [project, setProject] = useState(projectId || initial?.project || ""),
    [projects, setProjects] = useState<any[]>([]);
  const [people, setPeople] = useState<any[]>([]),
    [peopleError, setPeopleError] = useState(""),
    [loadingPeople, setLoadingPeople] = useState(false);
  const [title, setTitle] = useState(initial?.title || ""),
    [assignee, setAssignee] = useState(initial?.assignee || ""),
    [due, setDue] = useState(initial?.due || "");
  const [description, setDescription] = useState(initial?.description || ""),
    [checklist, setChecklist] = useState(initial?.checklist || ""),
    [template, setTemplate] = useState(initial?.template || ""),
    [selectedLabels, setLabels] = useState<string[]>(
      initial?.selectedLabels || [],
    );
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [retryPeople, setRetryPeople] = useState(0);
  const submitting = useRef(false),
    submission = useRef(initial?.submission || { key: "", fingerprint: "" });
  const input = useRef<HTMLInputElement>(null);
  const [personChanged, setPersonChanged] = useState(
    initial?.personChanged || false,
  );
  const dirty = !!(
    title.trim() ||
    description.trim() ||
    checklist.trim() ||
    due ||
    template ||
    selectedLabels.length ||
    personChanged ||
    priority !== "MEDIUM"
  );
  useEffect(() => {
    if (!parentTaskId) input.current?.focus();
  }, [parentTaskId]);
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  useEffect(() => {
    onDraft?.(
      dirty
        ? {
            title,
            project,
            priority,
            assignee,
            personChanged,
            due,
            description,
            checklist,
            template,
            selectedLabels,
            submission: submission.current,
          }
        : null,
    );
  }, [
    dirty,
    title,
    project,
    priority,
    assignee,
    personChanged,
    due,
    description,
    checklist,
    template,
    selectedLabels,
    onDraft,
  ]);
  const manager = !!project && hasCapability(principal, "MANAGER", project);
  useEffect(() => {
    const controller = new AbortController();
    if (principal && !projectId && !parentTaskId) {
      setLoadingProjects(true);
      setProjectError("");
      readWorkspace("/api/my-tasks?scope=MY_WORK", controller.signal)
        .then((d) => setProjects(d.internalProjects || []))
        .catch((e) => {
          if (!controller.signal.aborted) setProjectError(e.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoadingProjects(false);
        });
    }
    return () => controller.abort();
  }, [projectId, parentTaskId, principal, readWorkspace, projectRetry]);
  useEffect(() => {
    let cancelled = false;
    setPeople([]);
    if (contextProject.current !== project || !assignee)
      setAssignee(manager ? defaultAssignee || "" : "");
    contextProject.current = project;
    setPeopleError("");
    if (!project) {
      setLoadingPeople(false);
      return;
    }
    setLoadingPeople(true);
    readWorkspace(`/api/projects/${project}/participants`)
      .then((d) => {
        if (!cancelled)
          setPeople(
            (d.participants || []).filter((p: any) =>
              p.roles?.some((r: string) =>
                ["MANAGER", "TEAM_MEMBER", "STAFF"].includes(r),
              ),
            ),
          );
      })
      .catch((e) => {
        if (!cancelled) setPeopleError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingPeople(false);
      });
    return () => {
      cancelled = true;
    };
  }, [project, manager, defaultAssignee, retryPeople, readWorkspace]);
  const unavailableProject =
    !!project && !projectId && !projects.some((p) => p.id === project);
  const unavailablePerson =
    !!project && !!assignee && !people.some((p) => p.id === assignee);
  const invalidSelection = unavailableProject || unavailablePerson;
  const selectedTemplate = taskTemplates.find((item) => item.name === template);
  const checklistItems = checklist.split("\n").filter((v) => v.trim());
  const additionalDetails = [
    priority !== "MEDIUM" &&
      priority[0] + priority.slice(1).toLowerCase() + " priority",
    description.trim() && "Description",
    template,
    checklistItems.length &&
      checklistItems.length +
        " checklist item" +
        (checklistItems.length === 1 ? "" : "s"),
    ...(!project || manager ? selectedLabels : []),
  ].filter(Boolean);
  const badDate = !!calendarError("date", due);
  const disabled = busy || invalidSelection || !title.trim() || badDate;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (badDate) {
      dateField.current?.focus();
      return;
    }
    if (submitting.current || disabled) return;
    const again =
      !!addAnother.current &&
      (e.nativeEvent as SubmitEvent).submitter === addAnother.current;
    submitting.current = true;
    setBusy(true);
    setError("");
    const payload = {
      title,
      priority,
      description,
      checklist: checklistItems,
      labels: project && !manager ? [] : selectedLabels,
      template: template || undefined,
      parentTaskId,
      ...(project
        ? {
            stageId: projectId && manager ? stageId : undefined,
            proposedAssigneeId: assignee || undefined,
            proposedDueDate: due || undefined,
          }
        : { dueDate: due || undefined }),
    };
    const next = JSON.stringify({ project, ...payload });
    if (!submission.current.key || next !== submission.current.fingerprint) {
      submission.current.key = crypto.randomUUID();
      submission.current.fingerprint = next;
    }
    try {
      const d = await readResponse(
        await fetch(
          project ? `/api/projects/${project}/tasks` : "/api/my-tasks",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...payload,
              requestKey: submission.current.key,
            }),
          },
        ),
      );
      setLaunch(canLaunchPlane() ? nextCreation() : null);
      setReceipt(
        (d.status || d.task?.status) === "PENDING_ASSIGNMENT"
          ? `${title} · Requested for ${people.find((p) => p.id === assignee)?.name || "manager assignment"}${due ? ` · ${formatBusinessDate(due)}` : ""}. Awaiting manager confirmation.`
          : `${title} · Created${assignee ? ` for ${people.find((p) => p.id === assignee)?.name || "selected person"}` : ""}.`,
      );
      setExpanded(false);
      // Rapid entry keeps only the chosen project. Standard creation retains
      // the last person for users assigning consecutive work to one teammate.
      if (again) setAssignee("");
      requestAnimationFrame(() => {
        if (again) input.current?.focus();
        const line = receiptLine.current;
        if (!line) return;
        // Submitting a tall form can leave its confirmation above the sticky
        // header, or below the visible area when the keyboard stays open.
        const { top, bottom } = line.getBoundingClientRect();
        const origin = window.visualViewport?.offsetTop || 0;
        const height = window.visualViewport?.height || window.innerHeight;
        if (top < origin + 72 || bottom > origin + height - 80) {
          line.scrollIntoView({ block: "start", behavior: "instant" });
        }
      });
      setTitle("");
      setPersonChanged(false);
      setPriority("MEDIUM");
      setDue("");
      setDescription("");
      setChecklist("");
      setTemplate("");
      setLabels([]);
      submission.current.key = "";
      window.dispatchEvent(new Event("workspace:changed"));
      onCreated({
        id: d.id || d.task?.id,
        scope: project ? "PROJECT" : "PERSONAL",
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      data-tour="task-compose"
      noValidate
      onKeyDown={(event) => {
        if (
          addAnother.current &&
          event.key === "Enter" &&
          (event.metaKey || event.ctrlKey) &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
          if (!event.repeat && !disabled)
            event.currentTarget.requestSubmit(addAnother.current);
          return;
        }
        if (event.key === "Escape" && expanded && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          closeOptions();
        }
      }}
      className={styles.composer}
      aria-label={parentTaskId ? "Create subtask" : "Create task"}
    >
      {receipt && (
        <p ref={receiptLine} role="status" className={styles.receipt}>
          {launch && <PaperFlight fold={launch} />}
          <CircleCheck size={15} aria-hidden="true" />
          {receipt}
        </p>
      )}
      <fieldset disabled={busy}>
        <div className={styles.titleLine}>
          <CircleDashed size={18} aria-hidden="true" />
          <input
            ref={input}
            className={styles.title}
            aria-label={parentTaskId ? "New subtask" : "Task name"}
            placeholder={
              parentTaskId ? "Add a subtask…" : "What needs to be done?"
            }
            value={title}
            onChange={(e) => {
              setReceipt("");
              setTitle(e.target.value);
            }}
            aria-required="true"
            maxLength={300}
          />
          <span className={styles.visibility}>
            {project ? (
              <UsersRound size={14} aria-hidden="true" />
            ) : (
              <LockKeyhole size={13} aria-hidden="true" />
            )}
            {project ? "Project team" : "Only you"}
          </span>
        </div>
        <div
          className={styles.row}
          data-project={!!project}
          data-fixed={!!(projectId || parentTaskId)}
        >
          {!projectId && !parentTaskId && (
            <label className={styles.project}>
              Project
              <StudioSelect
                aria-label="New task project"
                aria-busy={loadingProjects}
                disabled={loadingProjects}
                value={project}
                onChange={(e) => {
                  setPersonChanged(false);
                  setAssignee("");
                  setProject(e.target.value);
                }}
              >
                <option value="">
                  {loadingProjects ? "Loading projects…" : "Private · Only me"}
                </option>
                {unavailableProject && (
                  <option value={project} disabled>
                    {loadingProjects
                      ? "Checking project…"
                      : "Project unavailable"}
                  </option>
                )}
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.code}
                  </option>
                ))}
              </StudioSelect>
            </label>
          )}
          {project && (
            <label>
              {manager ? "Assignee" : "Suggested assignee"}
              <StudioSelect
                aria-label={
                  manager ? "New task assignee" : "Suggested assignee"
                }
                value={assignee}
                onChange={(e) => {
                  setAssignee(e.target.value);
                  setPersonChanged(true);
                }}
                disabled={loadingPeople || !!peopleError}
              >
                <option value="">
                  {loadingPeople
                    ? "Loading people…"
                    : manager
                      ? "Choose a person"
                      : "Ask manager to choose"}
                </option>
                {unavailablePerson && (
                  <option value={assignee} disabled>
                    {loadingPeople
                      ? "Checking person…"
                      : "Choose another person"}
                  </option>
                )}
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </StudioSelect>
            </label>
          )}
          <div className={styles.date}>
            <label>
              {project && !manager ? "Suggested due date" : "Due date"}
              <StudioDate
                aria-label="New task due date"
                ref={dateField}
                type="date"
                value={due}
                aria-invalid={badDate}
                aria-describedby={
                  badDate ? detailsId + "-date-error" : undefined
                }
                onValueChange={setDue}
              />
            </label>
            <div className={styles.shortcuts}>
              {[0, 1].map((days) => {
                const date = businessDateISO(
                  new Date(Date.now() + days * 86400000),
                );
                const label = days ? "Tomorrow" : "Today";
                return (
                  <button
                    type="button"
                    key={label}
                    aria-label={"Set due date to " + label.toLowerCase()}
                    title={formatBusinessDate(date)}
                    aria-pressed={date === due}
                    onClick={() => {
                      setDue(date);
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              ref={optionsButton}
              className={styles.toggle}
              aria-label="More options"
              aria-controls={detailsId}
              aria-expanded={expanded}
              data-state={expanded ? "open" : "closed"}
              onClick={() => setExpanded(!expanded)}
            >
              More options <ChevronDown size={14} aria-hidden="true" />
            </button>
            <Button type="submit" disabled={disabled}>
              <Plus size={15} aria-hidden="true" />
              {busy
                ? "Creating…"
                : parentTaskId
                  ? "Add subtask"
                  : project && !manager
                    ? "Request assignment"
                    : "Create task"}
            </Button>
          </div>
        </div>
        {badDate && (
          <p role="alert" id={detailsId + "-date-error"}>
            Enter a complete date or clear the date field.
          </p>
        )}
        {!expanded && !!additionalDetails.length && (
          <button
            type="button"
            className={styles.detailSummary}
            onClick={() => setExpanded(true)}
          >
            {additionalDetails.join(" · ")}
          </button>
        )}
        {expanded && (
          <div className={styles.options} id={detailsId}>
            <label>
              Template
              <StudioSelect
                aria-label="Task template"
                value={template}
                onChange={(e) => {
                  const next = taskTemplates.find(
                    (t) => t.name === e.target.value,
                  );
                  if (!title.trim() || title === selectedTemplate?.title)
                    setTitle(next?.title || "");
                  setTemplate(e.target.value);
                  setReceipt("");
                }}
              >
                <option value="">Blank task</option>
                {taskTemplates.map((t) => (
                  <option key={t.name}>{t.name}</option>
                ))}
              </StudioSelect>
            </label>
            <label>
              Priority
              <StudioSelect
                aria-label="New task priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                {["LOW", "MEDIUM", "HIGH", "URGENT"].map((p) => (
                  <option key={p} value={p}>
                    {p[0] + p.slice(1).toLowerCase()}
                  </option>
                ))}
              </StudioSelect>
            </label>
            {selectedTemplate && (
              <div className={styles.preview}>
                <strong>Included in this checklist</strong>
                <ul>
                  {selectedTemplate.checklist.map((step) => (
                    <li key={step}>
                      <Check size={13} aria-hidden="true" />
                      {step}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <label>
              Description
              <textarea
                aria-label="New task description"
                placeholder="Add context or a link…"
                rows={3}
                maxLength={10000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label>
              Checklist
              <textarea
                aria-label="New task checklist"
                rows={3}
                placeholder={
                  template
                    ? "Add extra items, one per line"
                    : "One item per line"
                }
                value={checklist}
                onChange={(e) => setChecklist(e.target.value)}
              />
            </label>
            {(!project || manager) && (
              <fieldset className={styles.labels}>
                <legend>Labels</legend>
                {labels.map((l) => (
                  <label className={styles.label} key={l}>
                    <input
                      type="checkbox"
                      checked={selectedLabels.includes(l)}
                      onChange={(e) =>
                        setLabels(
                          e.target.checked
                            ? [...selectedLabels, l]
                            : selectedLabels.filter((v) => v !== l),
                        )
                      }
                    />
                    {l}
                  </label>
                ))}
              </fieldset>
            )}
            <button
              className={styles.done}
              type="button"
              aria-label="Close More options"
              onClick={closeOptions}
            >
              <Check size={15} aria-hidden="true" />
              Hide details
            </button>
          </div>
        )}
        <div className={styles.footer}>
          <small className={styles.hint}>
            {projectId && currentProject?.name && !parentTaskId && (
              <strong>{currentProject.name} · </strong>
            )}
            {project
              ? manager
                ? assignee
                  ? "The selected person will be assigned directly."
                  : "Choose a person to assign now, or leave the task for manager review."
                : "Your project manager will confirm the person and due date."
              : parentTaskId
                ? "This subtask stays private with its parent."
                : loadingProjects || projectError
                  ? "Only you can see this task."
                  : projects.length
                    ? "Choose a project to share this task with the team."
                    : "Only you can see this task. You need access to an active project to share work."}
          </small>
          {!parentTaskId && (
            <button
              type="submit"
              className={styles.again}
              ref={addAnother}
              data-tour="task-another"
              disabled={disabled}
              aria-keyshortcuts="Control+Enter Meta+Enter"
              title="Start another task with the same project (Ctrl or ⌘ + Enter)"
            >
              {project && !manager
                ? "Request & add another"
                : "Create & add another"}
              <kbd aria-hidden="true">Ctrl / ⌘ ↵</kbd>
            </button>
          )}
        </div>
        {projectError && (
          <p role="alert">
            Projects could not load.{" "}
            <button type="button" onClick={() => setProjectRetry((v) => v + 1)}>
              Retry projects
            </button>
          </p>
        )}
        {unavailableProject && !loadingProjects && !projectError && (
          <p role="alert">
            This project is no longer available. Choose another project or keep
            this task private.
          </p>
        )}
        {project && !loadingPeople && !peopleError && !people.length && (
          <small className={styles.hint}>
            No eligible project members. Create an unassigned task for manager
            review.
          </small>
        )}
        {peopleError && (
          <p role="alert">
            Could not load project members.{" "}
            <button type="button" onClick={() => setRetryPeople((v) => v + 1)}>
              Retry people
            </button>
          </p>
        )}
        {error && <p role="alert">{error} Your draft is kept.</p>}
      </fieldset>
    </form>
  );
}
