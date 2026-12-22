"use client";
import { directDelivery } from "@/shared/studio-delivery";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, MapPin, Pause, Play } from "lucide-react";
import { useSession } from "@/components/session";
import { canViewFinancials } from "@/server/auth/policy";
import { hasCapability } from "@/server/auth/principal";
import {
  Badge,
  Button,
  Dialog,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  readResponse,
  ui,
  useFeedback,
} from "@/components/ui";
import { businessDateISO, formatBusinessDate } from "@/shared/config";
import { EditStages } from "./project-stage-editor";
import { currentStage, type ProjectStage as Stage } from "@/shared/project-onboarding";
import layout from "./internal-project-overview.module.css";

interface Overview {
  project: {
    id: string;
    name: string;
    status: string;
    is_archived: number;
    stage: string;
    revision: number;
    pause_reason?: string;
    site_location?: string;
    manager_name?: string;
    main_client_name?: string;
  };
  setup?: { mode: string; acceptedVersion: number | null; cleared: number };
  onboarding?: object;
  draftSetup?: boolean;
  stages: Stage[];
  members: { id: string; project_role: string; display_name: string }[];
  events: {
    id: string;
    event_type: string;
    reason: string | null;
    created_at: number;
    actor_name: string | null;
  }[];
}

const humanize = (value: string) =>
  value
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

function setupStep(setup: Overview["setup"]) {
  if (!setup)
    return "The assigned manager can activate delivery after client acceptance and commercial clearance.";
  if (!setup.acceptedVersion)
    return "The main client needs to accept the quotation before delivery can begin.";
  const version = "quotation v" + setup.acceptedVersion;
  if (setup.mode !== "EXTERNAL")
    return (
      "The client accepted " +
      version +
      ". Activation checks the required advance against confirmed receipts."
    );
  return setup.cleared
    ? "The client accepted " +
        version +
        " and an administrator confirmed clearance. The manager can activate delivery."
    : "An administrator needs to confirm external clearance for the accepted " +
        version +
        ".";
}

export default function ProjectOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { principal } = useSession();
  const feedback = useFeedback();
  const [data, setData] = useState<Overview>();
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [dialog, setDialog] = useState<"PAUSE" | "RESUME" | "archive" | "reopen" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const endpoint = "/api/projects/" + encodeURIComponent(id);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError("");
      try {
        const result: Overview = await readResponse(
          await fetch(endpoint + "?setup=true", { signal, cache: "no-store" }),
        );
        if (signal?.aborted) return;
        setData(result);
        window.dispatchEvent(
          new CustomEvent("merveille:project-updated", {
            detail: result.project,
          }),
        );
      } catch (err) {
        if (signal?.aborted) return;
        setData(undefined);
        setError(
          err instanceof Error ? err.message : "Could not load this project.",
        );
      }
    },
    [endpoint],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const ready = data?.project.id === id;
  useEffect(() => {
    if (ready && window.location.hash === "#project-stages")
      document
        .getElementById("project-stages")
        ?.scrollIntoView({ block: "start" });
  }, [ready]);

  async function save(
    action: "ACTIVATE" | "UPDATE_STAGE" | "PAUSE" | "RESUME" | "archive" | "reopen",
    message: string,
    stage?: Stage,
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await readResponse(
        await fetch(action === "archive" || action === "reopen" ? endpoint + "/archive" : endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            ...(action === "ACTIVATE" && { expectedRevision: data?.project.revision }),
            ...((action === "archive" || action === "reopen") && {
              idempotencyKey: crypto.randomUUID(), expectedRevision: data?.project.revision,
            }),
            ...(stage && {
              stageId: stage.id,
              status: "COMPLETED",
              expectedRevision: stage.revision,
              actualCompletionDate: businessDateISO(),
            }),
            ...(dialog && { reason: reason.trim() }),
          }),
        }),
      );
      setDialog(null);
      setReason("");
      setSuccess(message);
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save your changes.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!data || !ready)
    return error ? (
      <ErrorState message={error} retry={() => load()} />
    ) : (
      <LoadingState
        label="Loading project details and timeline…"
        variant="chart"
      />
    );

  const { project, stages = [], members = [], events = [], setup } = data;
  const archived = !!project.is_archived;
  const manager =
    !archived && principal && hasCapability(principal, "MANAGER", id);
  const archiveAction = archived ? "reopen" : "archive";
  const labels = { PAUSE: "Pause delivery", RESUME: "Resume delivery", archive: "Archive project", reopen: "Reopen project" };
  const grant = principal?.projectMemberships.find(m => m.projectId === id);
  const canSeeHistory = canViewFinancials(principal,id,"CLIENT_COMMERCIAL");
  const paused = project.status === "PAUSED";
  const draft = project.status === "DRAFT";
  const canActivate =
    directDelivery || (!!setup?.acceptedVersion && (setup.mode !== "EXTERNAL" || !!setup.cleared));
  const completed = stages.filter((s) => s.status === "COMPLETED").length;
  const currentId = currentStage(stages,project.stage)?.id;
  const close = () => {
    if (busy) return;
    setDialog(null);
    setReason("");
    setError("");
  };

  return (
    <div className={layout.overview}>
      <PageHeader
        title="Overview"
        description={
          project.site_location && (
            <span className={layout.location}>
              <MapPin size={15} aria-hidden />
              {project.site_location}
            </span>
          )
        }
        actions={
          <div className={layout.actions}>
            {archived && <Badge>Archived</Badge>}
            {hasCapability(principal, "MANAGER", id) && (
              <Button secondary disabled={busy} onClick={() => { setError(""); setDialog(archiveAction); }}>
                {labels[archiveAction]}
              </Button>
            )}
            {(data.onboarding || data.draftSetup) && (
              <Link href={"/projects/" + id + "/onboarding"}>
                Project setup
              </Link>
            )}
            {manager && (project.status === "ACTIVE" || paused) && (
              <Button
                secondary
                disabled={busy}
                onClick={() => {
                  setError("");
                  setDialog(paused ? "RESUME" : "PAUSE");
                }}
              >
                {paused ? (
                  <Play size={14} aria-hidden />
                ) : (
                  <Pause size={14} aria-hidden />
                )}
                {paused ? "Resume delivery" : "Pause delivery"}
              </Button>
            )}
          </div>
        }
      />
      {success && (
        <p role="status" className={layout.success}>
          {success}
        </p>
      )}
      {error && !dialog && <ErrorState message={error} retry={() => load()} />}
      {!archived && (draft || paused) && (
        <section className={layout.notice}>
          <div>
            <h2>
              {paused
                ? "Delivery paused"
                : directDelivery || (canActivate && setup?.mode === "EXTERNAL")
                  ? "Ready to activate"
                  : "Before delivery"}
            </h2>
            <p>
              {paused
                ? project.pause_reason ||
                  "Contact the assigned manager for the next step."
                : directDelivery
                  ? manager ? "Activate when your team is ready. You can add stages at any time."
                    : "The assigned project manager can activate this project."
                  : setupStep(setup)}
            </p>
          </div>
          {draft && (directDelivery ? manager : setup && canSeeHistory) && (
            <div className={layout.actions}>
              {!directDelivery && setup && <Link href={"/projects/" + id + "/finance"}>
                {grant?.financeAuthor && !setup.acceptedVersion ? "Prepare quotation" : "Commercial history"}
              </Link>}
              {manager && canActivate && (
                <Button
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await feedback.confirm(
                        "Activate delivery for " +
                          project.name +
                          (directDelivery ? "?" : "? The accepted quotation and commercial clearance will be checked again."),
                      )
                    )
                      await save("ACTIVATE", "Delivery activated.");
                  }}
                >
                  Activate project
                </Button>
              )}
            </div>
          )}
        </section>
      )}
      <div className={layout.columns}>
        <div>
          <section id="project-stages" data-tour="project-stages" className={layout.panel}>
            <header>
              <h2>Project stages</h2>
              <div className={layout.actions}>
                <Link href={`/projects/${id}/timeline?view=stages`}>Tasks by stage</Link>
                {manager && <EditStages stages={stages} project={project} onSaved={async()=>{setSuccess("Project stages updated.");await load();}}/>}
              </div>
              {stages.length > 0 && (
                <span>
                  {completed} of {stages.length} complete
                </span>
              )}
            </header>
            {!manager && !archived && <p>{project.manager_name || "The assigned manager"} can edit the sequence, change dates and mark stages complete.</p>}
            {!stages.length ? (
              <p>Stages are optional. Tasks can be created and completed without a stage.</p>
            ) : (
              <ol className={layout.stages}>
                {stages.map((stage) => {
                  const done = stage.status === "COMPLETED";
                  const current = !done && stage.id === currentId;
                  return (
                    <li
                      key={stage.id}
                      data-done={done}
                      aria-current={current ? "step" : undefined}
                    >
                      <span className={layout.order} aria-hidden>
                        {done ? <Check size={15} /> : stage.stage_order}
                      </span>
                      <div className={layout.stage}>
                        <strong>{stage.name}</strong>
                        <span>
                          {done
                            ? "Completed"
                            : current
                              ? "Current stage"
                              : humanize(stage.status)}
                          {done &&
                            stage.actual_completion_date &&
                            " · " +
                              formatBusinessDate(stage.actual_completion_date)}
                          {!done &&
                            stage.planned_completion_date &&
                            " · Due " +
                              formatBusinessDate(stage.planned_completion_date)}
                        </span>
                      </div>
                      {manager && current && (
                        <Button
                          secondary
                          disabled={busy}
                          onClick={async () => {
                            if (
                              await feedback.confirm(
                                "Mark " +
                                  stage.name +
                                  " complete today? This updates the project stage.",
                              )
                            )
                              await save(
                                "UPDATE_STAGE",
                                stage.name + " completed.",
                                stage,
                              );
                          }}
                        >
                          Mark completed
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
        <div className={layout.sidebar}>
          <section className={layout.panel}>
            <header>
              <h2>Project team</h2>
            </header>
            <ul>
              {members.map((member) => (
                <li key={member.id + member.project_role}>
                  <strong>{member.display_name}</strong>
                  <span>{humanize(member.project_role)}</span>
                </li>
              ))}
              {!members.length && (
                <li>
                  {project.manager_name || "No members listed"}
                  {project.manager_name && <span>Manager</span>}
                </li>
              )}
            </ul>
          </section>
          <section className={layout.panel}>
            <header>
              <h2>Activity</h2>
            </header>
            <p>The workspace records changes here automatically. To make a change, open the relevant project tab.</p>
            {!events.length ? (
              <p>No changes recorded.</p>
            ) : (
              <ol className={layout.events}>
                {events.map((event) => (
                  <li key={event.id}>
                    <strong>{humanize(event.event_type)}</strong>
                    {event.reason && <p>{event.reason}</p>}
                    <span>
                      {event.actor_name && event.actor_name + " · "}
                      {formatBusinessDate(event.created_at)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
      {dialog && (
        <Dialog
          title={labels[dialog]}
          onClose={close}
        >
          <form
            className={ui.form}
            onSubmit={(event) => {
              event.preventDefault();
              if (reason.trim())
                save(
                  dialog,
                  dialog === "archive" ? "Project archived." : dialog === "reopen" ? "Project reopened." :
                  dialog === "PAUSE" ? "Delivery paused." : "Delivery resumed.",
                );
            }}
          >
            <Field
              label={
                dialog === "archive" ? "Why are you archiving this project?" :
                dialog === "reopen" ? "Why are you reopening this project?" :
                dialog === "PAUSE"
                  ? "Why is delivery on hold?"
                  : "What changed so delivery can resume?"
              }
              help={dialog === "archive" ? "Work becomes read-only. Records and files stay available to authorized people. The manager can reopen the project." : "Your reason will appear in project activity."}
            >
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                disabled={busy}
              />
            </Field>
            {error && <ErrorState message={error} />}
            <div className={layout.actions}>
              <Button secondary type="button" onClick={close} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !reason.trim()}>
                {busy
                  ? "Saving…"
                  : labels[dialog]}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
