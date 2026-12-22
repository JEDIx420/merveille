"use client";
import { ProjectUpload } from "@/components/project-upload";
import { StudioSelect } from "@/components/workspace/view-controls";
import studio from "@/components/workspace/workspace.module.css";
import { FileText, LayoutGrid, List } from "lucide-react";
import { cx } from "@/components/utilities";
import { use, useState, useEffect, useRef } from "react";
import SheetViewer from "./sheet-viewer";
import styles from "./sheets.module.css";
import { useProject } from "@/components/project-context";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import {
  PageHeader,
  Button,
  Field,
  Badge,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  readResponse,
  useFeedback,
  ui,
} from "@/components/ui";
import { formatBusinessDate } from "@/shared/config";
import { ManualWhatsAppShare } from "@/components/manual-whatsapp-share";
// Keep persisted category codes stable for the review and release workflow.
const workstreams: Record<string, string> = {
  ARCHITECTURAL: "Design", STRUCTURAL: "Engineering", MEP: "Operations",
  LANDSCAPE: "Strategy", INTERIOR: "Content", CIVIL: "General",
};
const disciplines = [
  "ARCHITECTURAL",
  "STRUCTURAL",
  "MEP",
  "LANDSCAPE",
  "INTERIOR",
  "CIVIL",
];
export default function Drawings({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { principal } = useSession();
  const project = useProject();
  const readOnly = project?.is_archived === 1 || project?.status === "ARCHIVED";
  const feedback = useFeedback();
  const request = useRef<AbortController | null>(null);
  const [opening, setOpening] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [registerView, setRegisterView] = useState("CARDS");
  const [drawings, setDrawings] = useState<any[]>([]);
  const [detail, setDetail] = useState<any>(null);
  const [versionId, setVersionId] = useState("");
  const [selected, setSelected] = useState("");
  const [files, setFiles] = useState<any[]>([]);
  const [participants, setParticipants] = useState<any[]>([]);
  const [discipline, setDiscipline] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<"drawing" | "revision" | "review" | null>(
    null,
  );
  const emptyForm = {
    number: "",
    title: "",
    discipline: "ARCHITECTURAL",
    versionLabel: "",
    fileId: "",
    note: "",
    reviewers: [] as string[],
    decision: "APPROVED",
    reason: "",
  };
  const [form, setForm] = useState(emptyForm);
  const manager = !readOnly && hasCapability(principal, "MANAGER", id);
  const author =
    !readOnly && (manager || hasCapability(principal, "TEAM_MEMBER", id));
  const consultant = !readOnly && hasCapability(principal, "CONSULTANT", id);
  function field(key: string, value: any) {
    setForm((f) => ({ ...f, [key]: value }));
  }
  async function load(signal?: AbortSignal) {
    setLoading(true);
    setError("");
    try {
      const data = await readResponse(
        await fetch(`/api/projects/${id}/drawings?discipline=${discipline}`, {
          signal,
        }),
      );
      if (!signal?.aborted) setDrawings(data.drawings || []);
    } catch (e: any) {
      if (!signal?.aborted) setError(e.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [id, discipline]);

  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    if (search.has("versionId") || search.has("version")) {
      const query = new URLSearchParams();
      for (const name of ["versionId", "drawingId", "version"]) {
        if (search.has(name)) query.set(name, search.get(name)!);
      }
      openDrawing("", "", query);
    }
    return () => request.current?.abort();
  }, [id]);

  function setLink(next: string) {
    const url = new URL(window.location.href);
    url.searchParams.delete("drawingId");
    url.searchParams.delete("version");
    if (next) url.searchParams.set("versionId", next);
    else url.searchParams.delete("versionId");
    window.history.replaceState(null, "", url);
  }

  function closeSheet() {
    if (busy) return;
    request.current?.abort();
    setSelected("");
    setLink("");
    setDetail(null);
    setError("");
    setLinkError("");
    setOpening(false);
  }

  async function openDrawing(
    drawingId: string,
    preferred = "",
    link?: URLSearchParams,
  ) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSelected(drawingId);
    setOpening(true);
    setDetail(null);
    setError("");
    setLinkError("");
    try {
      const endpoint = link
        ? `/api/projects/${id}/drawings?${link}`
        : `/api/drawings/${encodeURIComponent(drawingId)}`;
      const data = await readResponse(
        await fetch(endpoint, { signal: controller.signal }),
      );
      if (controller.signal.aborted) return;
      const target = link ? data.versionId : preferred;
      const versions = data.versions || [];
      if (
        !data.drawing ||
        (data.drawing.project_id && data.drawing.project_id !== id) ||
        (drawingId && data.drawing.id !== drawingId) ||
        (link &&
          (!target ||
            (link.has("versionId") && link.get("versionId") !== target))) ||
        (target && !versions.some((v: any) => v.id === target))
      ) {
        throw new Error(
          "This revision is unavailable. Return to the register for the current release.",
        );
      }
      const current = data.drawing.current_released_version_id;
      const forReview = versions.find(
        (v: any) =>
          (consultant &&
            v.status === "IN_REVIEW" &&
            v.reviews?.some(
              (r: any) =>
                r.consultant_user_id === principal?.id &&
                r.status === "PENDING",
            )) ||
          (manager && v.status === "CONSULTANT_APPROVED"),
      );
      const next =
        target ||
        forReview?.id ||
        versions.find((v: any) => v.id === current)?.id ||
        versions[0]?.id ||
        "";
      setSelected(data.drawing.id);
      setDetail(data);
      setVersionId(next);
      setLink(next);
    } catch (e: any) {
      if (controller.signal.aborted) return;
      setSelected("");
      setLinkError(e.message);
    } finally {
      if (!controller.signal.aborted) setOpening(false);
    }
  }
  async function prepareRevision() {
    setError("");
    setBusy(true);
    try {
      const [f, p] = await Promise.all([
        fetch(`/api/projects/${id}/files`).then(readResponse),
        fetch(`/api/projects/${id}/participants`).then(readResponse),
      ]);
      setFiles(f.files || []);
      setParticipants(
        (p.participants || []).filter((p: any) =>
          p.roles?.includes("CONSULTANT"),
        ),
      );
      setForm(emptyForm);
      setModal("revision");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function mutate(url: string, payload: any, success: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await readResponse(
        await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
      setNotice(success);
      setModal(null);
      await load();
      if (selected) {
        if (payload.action === "WITHDRAW") {
          setSelected("");
          setLink("");
          setDetail(null);
        } else {
          await openDrawing(
            selected,
            payload.action === "CREATE_VERSION" ? result.id : versionId,
          );
        }
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const version = detail?.versions?.find((v: any) => v.id === versionId);
  const drawing = detail?.drawing || drawings.find((d) => d.id === selected);
  const current = detail?.versions.find(
    (v: any) => v.id === drawing?.current_released_version_id,
  );
  const assignedReview = version?.reviews?.find(
    (r: any) =>
      r.consultant_user_id === principal?.id && r.status === "PENDING",
  );
  return (
    <div className={`${ui.page} ${styles.register}`}>
      <PageHeader
        title="Deliverables"
        actions={
          author && (
            <Button
              onClick={() => {
                setForm(emptyForm);
                setError("");
                setModal("drawing");
              }}
            >
              Add deliverable
            </Button>
          )
        }
      />
      {author && <p className="text-muted">Open a deliverable and choose Add revision to upload a file. For a new deliverable, save its name and number first.</p>}
      {error && !selected && !modal && (
        <ErrorState message={error} retry={() => load()} />
      )}
      {linkError && (
        <ErrorState
          message={linkError}
          retry={() => window.location.reload()}
        />
      )}
      {opening && !selected && (
        <LoadingState label="Opening deliverable revision…" />
      )}
      {notice && !selected && (
        <p role="status" className={cx("status-note")}>
          {notice}
        </p>
      )}
      <div className={styles.filters}>
        <label>
          Workstream
          <StudioSelect
            value={discipline}
            onChange={(e) => setDiscipline(e.target.value)}
          >
            <option value="ALL">All workstreams</option>
            {disciplines.map((d) => (
              <option key={d} value={d}>
                {workstreams[d]}
              </option>
            ))}
          </StudioSelect>
        </label>
        <div className={studio.tabs} aria-label="Deliverable view">
          <button
            aria-pressed={registerView === "CARDS"}
            onClick={() => setRegisterView("CARDS")}
          >
            <LayoutGrid size={15} />
            Cards
          </button>
          <button
            aria-pressed={registerView === "LIST"}
            onClick={() => setRegisterView("LIST")}
          >
            <List size={15} />
            List
          </button>
        </div>
      </div>
      {loading ? (
        <LoadingState label="Loading deliverable register…" variant="cards" />
      ) : drawings.length && registerView === "CARDS" ? (
        <div className={studio.drawingGrid}>
          {drawings.map((d) => (
            <button
              key={d.id}
              aria-label={`Open deliverable ${d.title}`}
              className={studio.drawingCard}
              onClick={() => {
                setNotice("");
                openDrawing(d.id);
              }}
            >
              <div className={studio.drawingThumbnail}>
                {d.current_file_id &&
                d.mime_type?.startsWith("image/") &&
                !d.is_withdrawn ? (
                  <img
                    alt={`Current release: ${d.title}`}
                    src={`/api/files/${encodeURIComponent(d.current_file_id)}/download?preview=true`}
                    loading="lazy"
                  />
                ) : (
                  <>
                    <FileText size={38} strokeWidth={1} />
                    <span>
                      {d.current_version_label
                        ? `Revision ${d.current_version_label}`
                        : "Awaiting first release"}
                    </span>
                  </>
                )}
              </div>
              <div className={studio.drawingCaption}>
                <small>
                  {d.drawing_number} · {workstreams[d.discipline]}
                </small>
                <strong>{d.title}</strong>
                <span>
                  {d.is_withdrawn ? (
                    <Badge>WITHDRAWN</Badge>
                  ) : d.current_version_label ? (
                    <Badge>RELEASED</Badge>
                  ) : (
                    <span className={studio.muted}>Not released</span>
                  )}
                </span>
              </div>
            </button>
          ))}
        </div>
      ) : drawings.length ? (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Deliverable</th>
                <th>Workstream</th>
                <th>Current release</th>
                <th>Last released</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {drawings.map((d) => (
                <tr key={d.id}>
                  <td>
                    <strong>{d.title}</strong>
                    <small>{d.drawing_number}</small>
                  </td>
                  <td>{workstreams[d.discipline]}</td>
                  <td>
                    {d.is_withdrawn ? (
                      <Badge>WITHDRAWN</Badge>
                    ) : d.current_version_label ? (
                      <Badge>{`Revision ${d.current_version_label}`}</Badge>
                    ) : (
                      "Not released"
                    )}
                  </td>
                  <td>
                    {d.released_at ? formatBusinessDate(d.released_at) : "—"}
                  </td>
                  <td>
                    <Button
                      secondary
                      onClick={() => {
                        setNotice("");
                        openDrawing(d.id);
                      }}
                    >
                      Open deliverable
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        !error && (
          <div className={ui.panel}>
            <EmptyState
              title="No deliverables in this view"
              description={
                author
                  ? "Add a deliverable to start its revision and review history."
                  : consultant
                    ? "Released deliverables and revisions assigned to you for review will appear here."
                    : "Plans appear here once your project manager releases them."
              }
            />
          </div>
        )
      )}
      {selected && (
        <Dialog
          title={drawing?.title || "Deliverable details"}
          onClose={closeSheet}
        >
          <div className={styles.revision}>
            <strong>{drawing?.drawing_number}</strong>
            {version && (
              <label>
                Revision
                <StudioSelect
                  value={versionId}
                  disabled={busy}
                  onChange={(e) => {
                    setVersionId(e.target.value);
                    setLink(e.target.value);
                    setNotice("");
                    setError("");
                  }}
                >
                  {detail.versions.map((v: any) => (
                    <option value={v.id} key={v.id}>
                      {v.version_label} ·{" "}
                      {v.status.replaceAll("_", " ").toLowerCase()}
                    </option>
                  ))}
                </StudioSelect>
              </label>
            )}
            {detail && (
              <span className={styles.meta}>
                {current
                  ? `Current release · ${current.version_label}`
                  : drawing.current_released_version_id
                    ? "Current release on file"
                    : "No current release"}
              </span>
            )}
            {author && detail && (
              <Button secondary disabled={busy} onClick={prepareRevision}>
                Add revision
              </Button>
            )}
          </div>
          {error && !modal && <ErrorState message={error} />}
          {notice && (
            <p role="status" className={ui.successNotice}>
              {notice}
            </p>
          )}
          {!detail ? (
            <LoadingState label="Loading revisions…" />
          ) : !version ? (
            <EmptyState
              title="No revisions yet"
              description="Choose Add revision to upload a deliverable and select its reviewers."
            />
          ) : (
            <SheetViewer
              key={version.id}
              sheet={version}
              versions={detail.versions}
              currentId={drawing?.current_released_version_id}
            >
              <h3>Revision {version.version_label} details</h3>
              <p className={ui.meta}>
                Prepared {formatBusinessDate(version.created_at)}
                {version.author_name ? ` by ${version.author_name}` : ""}
              </p>
              {version.submission_note && <p>{version.submission_note}</p>}
              {version.status === "SUPERSEDED" && (
                <p className={cx("status-note")}>
                  Previous release — use the current deliverable for ongoing work.
                </p>
              )}
              {version.status === "WITHDRAWN" && (
                <p role="status">Withdrawn. Do not use this sheet for work.</p>
              )}
              {version.reviews?.length > 0 && (
                <>
                  <h4>Required reviews</h4>
                  {version.reviews.map((r: any) => (
                    <div className={styles.review} key={r.id}>
                      <strong>
                        {r.consultant_name ||
                          r.reviewer_name ||
                          "Assigned consultant"}
                      </strong>
                      <Badge>{r.status}</Badge>
                      {r.decision_reason && (
                        <p className={ui.meta}>{r.decision_reason}</p>
                      )}
                    </div>
                  ))}
                </>
              )}
              <div className={ui.actions}>
                {author && version.status === "DRAFT" && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      mutate(
                        `/api/drawings/versions/${version.id}`,
                        { action: "SUBMIT_REVIEW" },
                        "Revision submitted for consultant review.",
                      )
                    }
                  >
                    Submit revision {version.version_label}
                  </Button>
                )}
                {consultant &&
                  assignedReview &&
                  version.status === "IN_REVIEW" && (
                    <Button
                      onClick={() => {
                        setForm(emptyForm);
                        setError("");
                        setModal("review");
                      }}
                    >
                      Review revision {version.version_label}
                    </Button>
                  )}
                {manager && version.status === "CONSULTANT_APPROVED" && (
                  <Button
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await feedback.confirm(
                          `Release revision ${version.version_label} to the client?${current ? ` Revision ${current.version_label} will become a previous release.` : ""}`,
                        )
                      )
                        mutate(
                          `/api/drawings/versions/${version.id}`,
                          {
                            action: "RELEASE",
                            expectedCurrentVersionId:
                              drawing?.current_released_version_id ?? null,
                          },
                          "Deliverable revision released to the client.",
                        );
                    }}
                  >
                    Release to client
                  </Button>
                )}
                {manager && current?.id === version.id && (
                  <Button
                    secondary
                    disabled={busy}
                    onClick={async () => {
                      const reason = await feedback.prompt(
                        `Explain why revision ${version.version_label} must be withdrawn. An older revision will not be released automatically.`,
                      );
                      if (reason)
                        mutate(
                          `/api/drawings/${selected}`,
                          {
                            action: "WITHDRAW",
                            expectedCurrentVersionId: version.id,
                            reason,
                          },
                          "Current deliverable withdrawn.",
                        );
                    }}
                  >
                    Withdraw release
                  </Button>
                )}
                {version.status === "RELEASED" &&
                  current?.id === version.id &&
                  !readOnly &&
                  version.released_at && (
                    <ManualWhatsAppShare
                      isPublishedOrReleased={version.status === "RELEASED"}
                      input={{
                        kind: "DRAWING_RELEASE",
                        projectName: project?.name || "Project",
                        title:
                          `${drawing?.drawing_number || ""} ${drawing?.title || ""}`.trim(),
                        revisionLabel: version.version_label,
                        releasedAt: version.released_at,
                        authenticatedPath: `/projects/${project.id}/drawings?versionId=${encodeURIComponent(version.id)}`,
                      }}
                    />
                  )}
              </div>
            </SheetViewer>
          )}
        </Dialog>
      )}
      {modal && (
        <Dialog
          title={
            modal === "drawing"
              ? "Add deliverable"
              : modal === "revision"
                ? "Add revision"
                : `Review revision ${version?.version_label}`
          }
          onClose={() => {
            if (!busy) {
              setError("");
              setModal(null);
            }
          }}
        >
          <form
            className={ui.form}
            onSubmit={(e) => {
              e.preventDefault();
              if (modal === "drawing")
                mutate(
                  `/api/projects/${id}/drawings`,
                  {
                    drawingNumber: form.number,
                    title: form.title,
                    discipline: form.discipline,
                  },
                  "Deliverable added.",
                );
              if (modal === "revision")
                mutate(
                  `/api/drawings/${selected}`,
                  {
                    action: "CREATE_VERSION",
                    versionLabel: form.versionLabel,
                    fileId: form.fileId,
                    submissionNote: form.note,
                    requiredConsultantIds: form.reviewers,
                  },
                  "Revision saved as a draft.",
                );
              if (modal === "review")
                mutate(
                  `/api/drawings/versions/${version.id}`,
                  {
                    action: "CONSULTANT_DECISION",
                    decision: form.decision,
                    reason: form.reason,
                  },
                  "Your decision was recorded for this revision.",
                );
            }}
          >
            {error && <ErrorState message={error} />}{" "}
            {modal === "drawing" ? (
              <>
                <Field label="Deliverable number">
                  <input
                    required
                    value={form.number}
                    onChange={(e) => field("number", e.target.value)}
                  />
                </Field>
                <Field label="Title">
                  <input
                    required
                    value={form.title}
                    onChange={(e) => field("title", e.target.value)}
                  />
                </Field>
                <Field label="Workstream">
                  <StudioSelect
                    value={form.discipline}
                    onChange={(e) => field("discipline", e.target.value)}
                  >
                    {disciplines.map((d) => (
                      <option key={d} value={d}>{workstreams[d]}</option>
                    ))}
                  </StudioSelect>
                </Field>
              </>
            ) : modal === "revision" ? (
              <>
                <Field label="Revision label">
                  <input
                    required
                    value={form.versionLabel}
                    placeholder="e.g. C"
                    onChange={(e) => field("versionLabel", e.target.value)}
                  />
                </Field>
                <ProjectUpload projectId={id} purpose="drawing" busy={busy} setBusy={setBusy}
                  onReady={(fileId, file_name) => {
                    setFiles(items => [{id: fileId, file_name}, ...items]);
                    field("fileId", fileId);
                  }} />
                <Field
                  label="Completed project file"
                  help="Use the new upload or choose an existing file."
                >
                  <StudioSelect
                    required
                    value={form.fileId}
                    onChange={(e) => field("fileId", e.target.value)}
                  >
                    <option value="">Select a file</option>
                    {files.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.file_name}
                      </option>
                    ))}
                  </StudioSelect>
                </Field>
                <fieldset>
                  <legend>Required consultants</legend>
                  {participants.length ? (
                    participants.map((p) => (
                      <label className={ui.checkbox} key={p.id}>
                        <input
                          type="checkbox"
                          checked={form.reviewers.includes(p.id)}
                          onChange={(e) =>
                            field(
                              "reviewers",
                              e.target.checked
                                ? [...form.reviewers, p.id]
                                : form.reviewers.filter((id) => id !== p.id),
                            )
                          }
                        />
                        {p.name}
                      </label>
                    ))
                  ) : (
                    <p>
                      No consultants are assigned to this project. Ask an
                      administrator to assign a reviewer.
                    </p>
                  )}
                </fieldset>
                <Field label="Revision notes">
                  <textarea
                    rows={3}
                    value={form.note}
                    onChange={(e) => field("note", e.target.value)}
                  />
                </Field>
              </>
            ) : (
              <>
                <Field label="Decision">
                  <StudioSelect
                    value={form.decision}
                    onChange={(e) => field("decision", e.target.value)}
                  >
                    <option value="APPROVED">Approve this revision</option>
                    <option value="CHANGES_REQUESTED">Request changes</option>
                    <option value="REJECTED">Reject revision</option>
                  </StudioSelect>
                </Field>
                <Field label="Decision notes">
                  <textarea
                    required
                    value={form.reason}
                    rows={4}
                    onChange={(e) => field("reason", e.target.value)}
                  />
                </Field>
              </>
            )}
            <div className={ui.actions}>
              <Button type="submit" disabled={busy}>
                {busy
                  ? "Saving…"
                  : modal === "review"
                    ? `Record decision for revision ${version.version_label}`
                    : "Save"}
              </Button>
              <Button
                secondary
                type="button"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setModal(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
