"use client";
import { useEffect, useState, useRef } from "react";
import { ContactRound, LockKeyhole, Plus, Users } from "lucide-react";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import {
  Button,
  Dialog,
  Field,
  ErrorState,
  EmptyState,
  LoadingState,
  ui,
  readResponse,
  useFeedback,
} from "@/components/ui";
import { formatBusinessDate } from "@/shared/config";
import styles from "./company-announcements.module.css";

type Announcement = {
  id: string;
  title: string;
  body_text: string;
  status: "DRAFT" | "PUBLISHED" | "RETRACTED";
  audience_type:
    | "INTERNAL_TEAM"
    | "SELECTED_PROJECTS"
    | "SELECTED_CLIENTS"
    | "ALL_CLIENTS";
  created_at: number;
  published_at?: number;
  project_names?: string;
  target_count?: number;
};
type Project = { id: string; name: string };

function audience(item: Announcement) {
  if (item.audience_type === "INTERNAL_TEAM") return "Team only";
  if (item.audience_type === "ALL_CLIENTS") return "All active clients";
  if (item.audience_type === "SELECTED_CLIENTS") return "Selected clients";
  if (item.audience_type !== "SELECTED_PROJECTS") return "Unknown audience";
  const count = item.target_count;
  if (!count) return "Project announcement";
  return `${count} ${count === 1 ? "project" : "projects"}${item.project_names ? " · " + item.project_names : ""}`;
}

const post = async (payload: object) =>
  readResponse(
    await fetch("/api/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    }),
  );

function message(e: unknown) {
  if (e instanceof Error && e.name === "TimeoutError")
    return "The server took too long to respond. Check the announcement and try again.";
  return e instanceof Error
    ? e.message
    : "Could not load announcements. Try again.";
}

export function CompanyAnnouncements({
  active,
  teamRequest,
  onCount,
  refresh,
}: {
  active: boolean;
  teamRequest: number;
  onCount: (count: number | null) => void;
  refresh: number;
}) {
  const { principal, readWorkspace } = useSession();
  const feedback = useFeedback();
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [projectError, setProjectError] = useState("");
  const [projectReload, setProjectReload] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [scope, setScope] = useState<
    "" | "INTERNAL_TEAM" | "SELECTED_PROJECTS"
  >("");
  const [requestKey, setRequestKey] = useState("");
  const canPublish = hasCapability(principal, "MANAGER");
  const canPrepare = hasCapability(principal, "ADMIN") || canPublish;
  const openedRequest = useRef(0);
  useEffect(() => {
    if (
      !canPrepare ||
      !active ||
      !teamRequest ||
      teamRequest === openedRequest.current
    )
      return;
    openedRequest.current = teamRequest;
    // Resume unfinished work without silently changing a draft’s audience.
    if (!scope) setScope("INTERNAL_TEAM");
    if (!requestKey) setRequestKey(crypto.randomUUID());
    setError("");
    setNotice("");
    setShow(true);
  }, [active, canPrepare, teamRequest, scope, requestKey]);
  const teamOnly = scope === "INTERNAL_TEAM";
  const validSelection =
    teamOnly ||
    (scope === "SELECTED_PROJECTS" &&
      !!selected.length &&
      !!projects &&
      selected.every((id) => projects.some((p) => p.id === id)));

  useEffect(() => {
    const controller = new AbortController();
    setItems(null);
    onCount(null);
    setLoadError("");
    setError("");
    readWorkspace("/api/announcements", controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(data.announcements))
          throw new Error("Announcements were unavailable. Try again.");
        setItems(data.announcements);
        onCount(data.announcements.length);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setLoadError(message(e));
      });
    return () => controller.abort();
  }, [readWorkspace, reload, refresh, onCount]);

  // Team-only notices have no project dependency. Never block preparing one
  // because there are no projects or the project list is unavailable.
  useEffect(() => {
    if (!show || scope !== "SELECTED_PROJECTS") return;
    const controller = new AbortController();
    setProjectError("");
    setProjects(null);
    readWorkspace("/api/projects", controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(data.projects))
          throw new Error("Projects were unavailable. Try again.");
        const choices: Project[] = data.projects;
        setProjects(choices);
        setSelected((old) =>
          old.filter((id) => choices.some((p) => p.id === id)),
        );
      })
      .catch((e) => {
        if (!controller.signal.aborted) setProjectError(message(e));
      });
    return () => controller.abort();
  }, [show, scope, projectReload, readWorkspace]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !validSelection || !title.trim() || !body.trim()) return;
    setBusy(true);
    setError("");
    try {
      await post({
        action: "CREATE",
        title,
        bodyText: body,
        requestKey,
        audienceType: scope,
        ...(teamOnly ? {} : { targetProjectIds: selected }),
      });
      setShow(false);
      setPreview(false);
      setTitle("");
      setBody("");
      setSelected([]);
      setScope("");
      setRequestKey("");
      setNotice(
        canPublish
          ? "Draft saved. Check the audience before publishing."
          : "Draft saved for review by a company publisher.",
      );
      setReload((v) => v + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function publish(item: Announcement) {
    const description =
      item.audience_type === "INTERNAL_TEAM"
        ? "It will appear in the Inbox of current internal teammates only."
        : item.audience_type === "SELECTED_PROJECTS"
          ? "Members of the selected projects, including clients and consultants, will see it."
          : "Clients in the selected audience will see it.";
    if (
      busy ||
      !(await feedback.confirm(
        `Publish “${item.title}” to ${audience(item)}? ${description}`,
      ))
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await post({ action: "PUBLISH", announcementId: item.id });
      setNotice(`Published to ${audience(item)}.`);
      setReload((v) => v + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  if (!active) return null;
  return (
    <section className={styles.board}>
      <div className={styles.heading}>
        <h2>Company announcements</h2>
        {canPrepare && (
          <Button
            secondary
            disabled={busy || !items}
            onClick={() => {
              setError("");
              setNotice("");
              setShow(true);
              if (!requestKey) setRequestKey(crypto.randomUUID());
            }}
          >
            <Plus size={16} aria-hidden />
            {title || body || scope ? "Resume draft" : "Prepare announcement"}
          </Button>
        )}
      </div>
      {canPrepare && (
        <p className={styles.explain}>
          {canPublish
            ? "Review the audience and message on each draft before publishing."
            : "You can prepare drafts. A company publisher reviews them here and publishes them to the selected audience."}
        </p>
      )}
      {loadError && (
        <ErrorState message={loadError} retry={() => setReload((v) => v + 1)} />
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      {error && !show && <ErrorState message={error} />}
      {!items ? (
        !loadError && (
          <LoadingState label="Loading announcements…" variant="list" />
        )
      ) : items.length ? (
        items.map((item) => (
          <article className={styles.entry} key={item.id}>
            <div className={styles.meta}>
              {item.audience_type === "INTERNAL_TEAM" && (
                <LockKeyhole size={14} aria-hidden />
              )}
              <span>{audience(item)}</span>
              {canPrepare && (
                <strong data-state={item.status}>
                  {
                    {
                      DRAFT: "Draft",
                      PUBLISHED: "Published",
                      RETRACTED: "Withdrawn",
                    }[item.status]
                  }
                </strong>
              )}
              <span>
                {formatBusinessDate(item.published_at || item.created_at)}
              </span>
            </div>
            <h3>{item.title}</h3>
            <p>{item.body_text}</p>
            {canPublish && item.status === "DRAFT" && (
              <Button disabled={busy} onClick={() => publish(item)}>
                Publish announcement
              </Button>
            )}
          </article>
        ))
      ) : (
        <EmptyState
          title="No announcements yet"
          description={
            canPrepare
              ? "Prepare a draft for internal teammates or for selected projects."
              : "Company news shared with you will appear here."
          }
        />
      )}
      {show && (
        <Dialog
          title="Prepare company announcement"
          onClose={() => {
            if (!busy) {
              setError("");
              setShow(false);
              setPreview(false);
              if (!title.trim() && !body.trim() && !selected.length) {
                setScope("");
                setRequestKey("");
              }
            }
          }}
        >
          <form className={ui.form} onSubmit={save}>
            {error && <ErrorState message={error} />}
            {preview ? (
              <article
                className={styles.entry}
                aria-label="Announcement preview"
              >
                <div className={styles.meta}>
                  <strong data-state="DRAFT">Preview</strong>
                  {teamOnly
                    ? "Team only"
                    : "Selected projects · Includes clients and consultants"}
                </div>
                {!teamOnly && (
                  <p>
                    {projects
                      ?.filter((p) => selected.includes(p.id))
                      .map((p) => p.name)
                      .join(" · ")}
                  </p>
                )}
                <h3>{title.trim()}</h3>
                <p>{body.trim()}</p>
              </article>
            ) : (
              <>
                {scope === "SELECTED_PROJECTS" && (
                  <p className={styles.warning}>
                    This project audience includes clients and consultants.
                    Switch to Team only for an internal message.
                  </p>
                )}
                <fieldset className={styles.choices} disabled={busy}>
                  <legend>Who should see it?</legend>
                  <label>
                    <input
                      type="radio"
                      name="audience"
                      value="INTERNAL_TEAM"
                      checked={teamOnly}
                      onChange={() => {
                        setScope("INTERNAL_TEAM");
                        setSelected([]);
                      }}
                      required
                    />
                    <Users size={17} aria-hidden />
                    <span>
                      Team only
                      <small>
                        Everyone on your internal team. No project needed.
                      </small>
                    </span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="audience"
                      value="SELECTED_PROJECTS"
                      checked={scope === "SELECTED_PROJECTS"}
                      onChange={() => setScope("SELECTED_PROJECTS")}
                      required
                    />
                    <ContactRound size={17} aria-hidden />
                    <span>
                      Selected projects
                      <small>
                        Includes clients and consultants on those projects.
                      </small>
                    </span>
                  </label>
                </fieldset>
                {scope === "SELECTED_PROJECTS" && (
                  <fieldset className={styles.projects}>
                    <legend>Project audience</legend>
                    {projectError ? (
                      <div role="alert">
                        {projectError}{" "}
                        <Button
                          type="button"
                          secondary
                          onClick={() => setProjectReload((v) => v + 1)}
                        >
                          Retry projects
                        </Button>
                      </div>
                    ) : !projects ? (
                      <p role="status">Loading projects…</p>
                    ) : projects.length ? (
                      projects.map((p) => (
                        <label className={ui.checkbox} key={p.id}>
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={selected.includes(p.id)}
                            onChange={(e) =>
                              setSelected(
                                e.target.checked
                                  ? [...selected, p.id]
                                  : selected.filter((id) => id !== p.id),
                              )
                            }
                          />
                          {p.name}
                        </label>
                      ))
                    ) : (
                      <p>
                        No current projects available. Choose Team only to share
                        internally.
                      </p>
                    )}
                  </fieldset>
                )}
                <Field label="Title">
                  <input
                    required
                    disabled={busy}
                    placeholder="What should the team know?"
                    maxLength={160}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </Field>
                <Field label="Announcement">
                  <textarea
                    required
                    disabled={busy}
                    placeholder="Include the date and any action people should take."
                    maxLength={5000}
                    rows={3}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                </Field>
              </>
            )}
            <p className={styles.review}>
              <LockKeyhole size={16} aria-hidden />
              {canPublish
                ? "Save privately first. Publish from Announcements when ready."
                : "A company publisher reviews your draft before it goes live."}
            </p>
            <div className={styles.draftActions}>
              <Button
                secondary
                type="button"
                disabled={
                  busy ||
                  (!preview &&
                    (!validSelection || !title.trim() || !body.trim()))
                }
                onClick={() => setPreview(!preview)}
              >
                {preview ? "Edit message" : "Preview"}
              </Button>
              <Button
                disabled={
                  busy || !validSelection || !title.trim() || !body.trim()
                }
                type="submit"
              >
                {busy ? "Saving…" : "Save draft"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}
