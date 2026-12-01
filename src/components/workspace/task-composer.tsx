"use client";
import { useEffect, useRef, useState } from "react";
import { Button, readResponse } from "@/components/ui";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import { StudioSelect, ToolPopover } from "./view-controls";
import { taskTemplates, labels } from "@/shared/studio/definitions";
import type { TaskRef } from "./task-panel";
import styles from "./task-composer.module.css";

export function TaskComposer({
  projectId,
  parentTaskId,
  defaultAssignee,
  onCreated,
  onDirty,
}: {
  projectId?: string;
  parentTaskId?: string;
  defaultAssignee?: string;
  onCreated: (task: TaskRef) => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const [receipt, setReceipt] = useState("");
  const [priority, setPriority] = useState("MEDIUM");
  const contextProject = useRef(projectId || "");
  const { principal, readWorkspace } = useSession();
  const [project, setProject] = useState(projectId || ""),
    [projects, setProjects] = useState<any[]>([]);
  const [people, setPeople] = useState<any[]>([]),
    [peopleError, setPeopleError] = useState(""),
    [loadingPeople, setLoadingPeople] = useState(false);
  const [title, setTitle] = useState(""),
    [assignee, setAssignee] = useState(""),
    [due, setDue] = useState("");
  const [description, setDescription] = useState(""),
    [checklist, setChecklist] = useState(""),
    [template, setTemplate] = useState(""),
    [selectedLabels, setLabels] = useState<string[]>([]);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [retryPeople, setRetryPeople] = useState(0);
  const submitting = useRef(false),
    requestKey = useRef(""),
    fingerprint = useRef("");
  useEffect(() => {
    onDirty?.(
      !!(
        title.trim() ||
        description.trim() ||
        checklist.trim() ||
        due ||
        template ||
        selectedLabels.length
      ),
    );
  }, [title, description, checklist, due, template, selectedLabels, onDirty]);
  const manager = !!project && hasCapability(principal, "MANAGER", project);
  useEffect(() => {
    const controller = new AbortController();
    if (principal && !projectId && !parentTaskId)
      readWorkspace("/api/my-tasks?scope=MY_WORK", controller.signal)
        .then((d) => setProjects(d.internalProjects || []))
        .catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [projectId, parentTaskId, readWorkspace]);
  useEffect(() => {
    let cancelled = false;
    setPeople([]);
    if (contextProject.current !== project || !assignee)
      setAssignee(manager ? defaultAssignee || "" : "");
    contextProject.current = project;
    setPeopleError("");
    if (!project) return;
    setLoadingPeople(true);
    fetch(`/api/projects/${project}/participants`)
      .then(readResponse)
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
  }, [project, manager, defaultAssignee, retryPeople]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    const payload = {
      title,
      priority,
      description,
      checklist: checklist.split("\n").filter((v) => v.trim()),
      labels: selectedLabels,
      template: template || undefined,
      parentTaskId,
      ...(project
        ? {
            proposedAssigneeId: assignee || undefined,
            proposedDueDate: due || undefined,
          }
        : { dueDate: due || undefined }),
    };
    const next = JSON.stringify({ project, ...payload });
    if (!requestKey.current || next !== fingerprint.current) {
      requestKey.current = crypto.randomUUID();
      fingerprint.current = next;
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
              requestKey: requestKey.current,
            }),
          },
        ),
      );
      setReceipt(
        (d.status || d.task?.status) === "PENDING_ASSIGNMENT"
          ? `${title} · Requested for ${people.find((p) => p.id === assignee)?.name || "manager assignment"}${due ? ` · ${due}` : ""}. Awaiting manager confirmation.`
          : `${title} · Created${assignee ? ` for ${people.find((p) => p.id === assignee)?.name || "selected person"}` : ""}.`,
      );
      setTitle("");
      setPriority("MEDIUM");
      setDue("");
      setDescription("");
      setChecklist("");
      setTemplate("");
      setLabels([]);
      // Keep the person for consecutive tasks in the same project.
      requestKey.current = "";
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
      className={styles.composer}
      aria-label={parentTaskId ? "Create subtask" : "Create task"}
    >
      {receipt && (
        <p
          role="status"
          style={{
            fontSize: "var(--type-caption)",
            color: "var(--ui-success)",
            margin: "0 0 8px",
          }}
        >
          {receipt}
        </p>
      )}
      <fieldset disabled={busy}>
        <input
          className={styles.title}
          aria-label={parentTaskId ? "New subtask" : "Task name"}
          placeholder={
            parentTaskId ? "Add a subtask…" : "What needs to be done?"
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={300}
        />
        <div className={styles.row}>
          {!projectId && !parentTaskId && (
            <label>
              Project
              <StudioSelect
                aria-label="New task project"
                value={project}
                onChange={(e) => setProject(e.target.value)}
              >
                <option value="">Private · Only me</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </StudioSelect>
            </label>
          )}
          <label>
            {project && !manager ? "Suggested assignee" : "Assignee"}
            {project ? (
              <StudioSelect
                aria-label={
                  manager ? "New task assignee" : "Suggested assignee"
                }
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                disabled={loadingPeople || !!peopleError}
              >
                <option value="">
                  {loadingPeople ? "Loading people…" : "Unassigned"}
                </option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </StudioSelect>
            ) : (
              <span className={styles.private}>You · Private task</span>
            )}
          </label>
          <label>
            {project && !manager ? "Suggested due date" : "Due date"}
            <input
              aria-label="New task due date"
              type="date"
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </label>
          <ToolPopover label="More options">
            <div className={styles.options}>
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
              <label>
                Description
                <textarea
                  aria-label="New task description"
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
                  placeholder="One item per line"
                  value={checklist}
                  onChange={(e) => setChecklist(e.target.value)}
                />
              </label>
              <label>
                Template
                <StudioSelect
                  aria-label="Task template"
                  value={template}
                  onChange={(e) => {
                    setTemplate(e.target.value);
                    if (!title)
                      setTitle(
                        taskTemplates.find((t) => t.name === e.target.value)
                          ?.title || "",
                      );
                  }}
                >
                  <option value="">Blank task</option>
                  {taskTemplates.map((t) => (
                    <option key={t.name}>{t.name}</option>
                  ))}
                </StudioSelect>
              </label>
              {(!project || manager) && (
                <fieldset>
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
            </div>
          </ToolPopover>
          <Button type="submit" disabled={busy || !title.trim()}>
            {busy
              ? "Creating…"
              : parentTaskId
                ? "Add subtask"
                : project && !manager
                  ? "Request assignment"
                  : "Create task"}
          </Button>
        </div>
        <small className={styles.hint}>
          {project
            ? manager
              ? "Shared with the project team."
              : "Shared with the project team. Your manager confirms assignment and deadline."
            : "Only you can see this task."}
        </small>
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
