"use client";
import { ProjectUpload } from "@/components/project-upload";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import { businessDateISO } from "@/shared/config";
import { StudioDate } from "@/components/ui/studio-date";
import { LoadingState } from "@/components/ui";
import { ProjectMutation } from "@/components/project-mutation";
import { cx } from "@/components/utilities";
import { Dialog, readResponse } from "@/components/ui";
import layout from "./page.module.css";
import { useFeedback } from "@/components/ui";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";

interface ObservationFile {
  id: string;
  file_name: string;
  size_bytes: number;
  mime_type: string;
  is_client_shared?: number;
}

interface PermitObservation {
  id: string;
  observed_status_text: string;
  decision_date?: string;
  last_checked_date: string;
  source_description: string;
  reference_url?: string;
  staff_notes?: string;
  sharing_status: string;
  recorded_by_name: string;
  recorded_by_user_id: string;
  shared_by_name?: string;
  shared_at?: number;
  created_at: number;
  files?: ObservationFile[];
}

interface PermitMilestone {
  milestoneId: string;
  milestoneType: "SANCTION" | "COMPLETION";
  applicationReference?: string;
  trackingLabel?: string;
  hasPublishedRecord?: boolean;
  statusText?: string;
  decisionDate?: string;
  lastCheckedDate?: string;
  recordedByName?: string;
  sourceDescription?: string;
  referenceUrl?: string;
  recordStatement?: string;
  disclaimer?: string;
  files?: ObservationFile[];
  observations?: PermitObservation[];
}

export default function PermitsPage() {
  const feedback = useFeedback();
  const params = useParams();
  const projectId = params?.id as string;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [milestones, setMilestones] = useState<PermitMilestone[]>([]);

  const { principal } = useSession();
  const manager = hasCapability(principal, "MANAGER", projectId);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<PermitObservation>();
  const [uploads, setUploads] = useState<{fileId:string; name:string}[]>([]);
  const [formError, setFormError] = useState("");
  function begin(milestoneId:string, obs?:PermitObservation) {
    setEditing(obs);
    setSelectedMilestoneId(milestoneId);
    setUploads([]);
    setFormError("");
    setStatusText(obs?.observed_status_text || "");
    setCheckedDate(obs?.last_checked_date || businessDateISO());
    setDecisionDate(obs?.decision_date || "");
    setSourceDesc(obs?.source_description || "Staff manual check on K-SMART portal");
    setRefUrl(obs ? obs.reference_url || "" : "https://ksmart.kerala.gov.in");
    setStaffNotes(obs?.staff_notes || "");
    setShowAddObsModal(true);
  }

  async function remove(milestoneId:string, obs:PermitObservation) {
    if (busy || !await feedback.confirm(obs.sharing_status === "SHARED"
      ? "Withdraw this entry and its evidence from the client view? No previous status will be republished."
      : "Remove this entry from the active timeline? Its history will be retained.")) return;
    setBusy(true);
    try {
      await readResponse(await fetch(`/api/projects/${projectId}/permits`, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"REMOVE_OBSERVATION", milestoneId, observationId:obs.id})
      }));
      await fetchPermits();
    } catch (err:any) { feedback.notify(err.message); } finally { setBusy(false); }
  }

  // Modal states
  const [showAddObsModal, setShowAddObsModal] = useState(false);
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<string | null>(
    null,
  );

  // Form states
  const [statusText, setStatusText] = useState("");
  const [checkedDate, setCheckedDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [decisionDate, setDecisionDate] = useState("");
  const [sourceDesc, setSourceDesc] = useState(
    "Staff manual check on K-SMART portal",
  );
  const [refUrl, setRefUrl] = useState("https://ksmart.kerala.gov.in");
  const [staffNotes, setStaffNotes] = useState("");

  const fetchPermits = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/permits`);
      if (!res.ok) {
        const data = (await readResponse(res)) as any;
        throw new Error(data.error || "Failed to load permit records");
      }
      const data = (await readResponse(res)) as any;
      setMilestones(data.permits || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) {
      fetchPermits();
    }
  }, [projectId]);

  const handleRecordObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMilestoneId || busy) return;
    setBusy(true);
    setFormError("");

    try {
      const res = await fetch(`/api/projects/${projectId}/permits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RECORD_OBSERVATION",
          replaces: editing?.id,
          files: uploads.map(({fileId}) => ({fileId, isClientShared:false})),
          milestoneId: selectedMilestoneId,
          observedStatusText: statusText,
          lastCheckedDate: checkedDate,
          decisionDate: decisionDate || undefined,
          sourceDescription: sourceDesc,
          referenceUrl: refUrl || undefined,
          staffNotes: staffNotes || undefined,
        }),
      });

      if (!res.ok) {
        const data = (await readResponse(res)) as any;
        throw new Error(data.error || "Failed to record observation");
      }

      setShowAddObsModal(false);
      setSelectedMilestoneId(null);
      setStatusText("");
      setStaffNotes("");
      fetchPermits();
    } catch (err: any) {
      setFormError(err.message);
    } finally { setBusy(false); }
  };

  const handleSubmitForSharing = async (observationId: string) => {
    try {
      const res = await fetch(`/api/projects/${projectId}/permits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SUBMIT_SHARING", observationId }),
      });
      if (!res.ok) {
        const data = (await readResponse(res)) as any;
        throw new Error(data.error || "Failed to submit for sharing");
      }
      fetchPermits();
    } catch (err: any) {
      feedback.notify(err.message);
    }
  };

  const handleReviewSharing = async (
    observationId: string,
    decision: "APPROVE" | "RETURN",
  ) => {
    try {
      const res = await fetch(`/api/projects/${projectId}/permits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REVIEW_SHARING",
          observationId,
          decision,
        }),
      });
      if (!res.ok) {
        const data = (await readResponse(res)) as any;
        throw new Error(data.error || "Failed to process sharing decision");
      }
      fetchPermits();
    } catch (err: any) {
      feedback.notify(err.message);
    }
  };

  if (loading) {
    return (
      <div className={cx(["portal-container", layout.block1].join(" "))}>
        <LoadingState label="Loading K-SMART permit records…" variant="list" />
      </div>
    );
  }

  return (
    <div className={cx(["portal-container", layout.block2].join(" "))}>
      {/* Header */}
      <div className={cx(layout.block3)}>
        <a
          href={`/projects/${projectId}/overview`}
          className={cx(layout.block4)}
        >
          ← Back to Project Overview
        </a>
        <h1 className={cx(["text-display", layout.block5].join(" "))}>
          K-SMART Permit Records
        </h1>
        <p className={cx(["text-muted", layout.block6].join(" "))}>
          Sanction and completion permit observations recorded manually by the
          architectural team.
        </p>
      </div>

      {/* Disclaimers & Truthful Boundary Statement */}
      <div className={cx(layout.block7)}>
        <p className={cx(layout.block8)}>
          ℹ️ <strong>Practice Tracking Boundary:</strong> Merveille Designs
          tracks observations manually from K-SMART submissions and documents.
          The portal does not query, scrape, or integrate with government
          servers, nor does it certify the legal validity of permits.
        </p>
      </div>

      {error && <div className={cx(layout.block9)}>{error}</div>}

      {/* Milestones Grid */}
      <div className={cx(layout.block10)}>
        {milestones.map((milestone) => {
          const isSanction = milestone.milestoneType === "SANCTION";
          const title = isSanction
            ? "Sanction Permit (Building Permit)"
            : "Completion Certificate & Occupancy";
          const isInternal = Boolean(milestone.observations);

          return (
            <div key={milestone.milestoneId} className={cx(layout.block11)}>
              <div className={cx(layout.block12)}>
                <div>
                  <span className={cx(layout.block13)}>Milestone Group</span>
                  <h2 className={cx(layout.block14)}>{title}</h2>
                  {milestone.applicationReference && (
                    <p className={cx(["text-muted", layout.block15].join(" "))}>
                      Application Ref:{" "}
                      <strong>{milestone.applicationReference}</strong>
                    </p>
                  )}
                </div>

                {isInternal && (
                  <ProjectMutation>
                    <button
                      data-tour="permit-record"
                      onClick={() => begin(milestone.milestoneId)}
                      className={cx(["btn-primary", layout.block16].join(" "))}
                    >
                      + Record Status
                    </button>
                  </ProjectMutation>
                )}
              </div>

              {/* Client View (Published Observation) */}
              {!isInternal && (
                <div>
                  {milestone.hasPublishedRecord ? (
                    <div className={cx(layout.block17)}>
                      <div className={cx(layout.block18)}>
                        <span className={cx(layout.block19)}>
                          {milestone.statusText}
                        </span>
                        <span className={cx(layout.block20)}>
                          VERIFIED RECORD
                        </span>
                      </div>

                      <p className={cx(layout.block21)}>
                        {milestone.recordStatement}
                      </p>

                      {milestone.decisionDate && (
                        <p className={cx(layout.block22)}>
                          Order / Decision Date:{" "}
                          <strong>{milestone.decisionDate}</strong>
                        </p>
                      )}

                      {milestone.referenceUrl && (
                        <p className={cx(layout.block23)}>
                          <a
                            href={milestone.referenceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cx(layout.block24)}
                          >
                            Open K-SMART Portal Reference ↗
                          </a>
                        </p>
                      )}

                      {/* Client shared files */}
                      {milestone.files && milestone.files.length > 0 && (
                        <div className={cx(layout.block25)}>
                          <p className={cx(layout.block26)}>
                            Approved Supporting Documents
                          </p>
                          <div className={cx(layout.block27)}>
                            {milestone.files.map((file) => (
                              <div key={file.id} className={cx(layout.block28)}>
                                <a href={`/api/files/${file.id}/download`} download>{file.file_name}</a>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <p className={cx(layout.block29)}>
                        {milestone.disclaimer}
                      </p>
                    </div>
                  ) : (
                    <div className={cx(layout.block30)}>
                      <p
                        className={cx(["text-muted", layout.block31].join(" "))}
                      >
                        No published permit observations recorded yet.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Internal Timeline View */}
              {isInternal && milestone.observations && (
                <div className={cx(layout.block32)}>
                  <div className={cx(layout.block33)}>
                    Observation Timeline ({milestone.observations.filter(o => o.sharing_status !== "RETRACTED").length})
                  </div>

                  {milestone.observations.length === 0 ? (
                    <p className={cx(["text-muted", layout.block34].join(" "))}>
                      No observations recorded yet. Click &quot;Record
                      Status&quot; to log a check.
                    </p>
                  ) : (
                    milestone.observations.map((obs) => obs.sharing_status === "RETRACTED" ? (
                      <details key={obs.id} className={cx(layout.block35)}>
                        <summary>Removed entry · {obs.last_checked_date}</summary>
                        <p>{obs.observed_status_text} · {obs.recorded_by_name}</p>
                      </details>
                    ) : (
                      <div key={obs.id} className={cx(layout.block35)}>
                        <div className={cx(layout.block36)}>
                          <span className={cx(layout.block37)}>
                            {obs.observed_status_text}
                          </span>
                          <span
                            style={{
                              backgroundColor:
                                obs.sharing_status === "SHARED"
                                  ? "var(--ui-success-bg)"
                                  : obs.sharing_status ===
                                      "SUBMITTED_FOR_SHARING"
                                    ? "var(--ui-warning-bg)"
                                    : "var(--ui-surface-subtle)",
                              color:
                                obs.sharing_status === "SHARED"
                                  ? "var(--ui-success)"
                                  : obs.sharing_status ===
                                      "SUBMITTED_FOR_SHARING"
                                    ? "var(--ui-warning)"
                                    : "var(--ui-text-secondary)",
                            }}
                            className={cx(layout.block38)}
                          >
                            {obs.sharing_status}
                          </span>
                        </div>

                        <p className={cx(layout.block39)}>
                          Checked: <strong>{obs.last_checked_date}</strong> ·
                          Recorded by {obs.recorded_by_name}
                        </p>

                        {obs.staff_notes && (
                          <div className={cx(layout.block40)}>
                            🔒 <em>Internal Note:</em> {obs.staff_notes}
                          </div>
                        )}

                        {obs.files && obs.files.length > 0 && (
                          <div className={cx(layout.block41)}>
                            {obs.files.map((f) => (
                              <span
                                key={f.id}
                                style={{
                                  backgroundColor: f.is_client_shared
                                    ? "var(--ui-info-bg)"
                                    : "var(--ui-danger-bg)",
                                  color: f.is_client_shared
                                    ? "var(--ui-link)"
                                    : "var(--ui-danger)",
                                }}
                                className={cx(layout.block42)}
                              >
                                {f.is_client_shared
                                  ? "🌐 Client Shared"
                                  : "🔒 Internal Only"}
                                : <a href={`/api/files/${f.id}/download`} download>{f.file_name}</a>
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Manager sharing controls */}
                        <div className={cx(layout.block43)}>
                          {(manager || (principal?.id === obs.recorded_by_user_id && obs.sharing_status !== "SHARED")) && (
                            <ProjectMutation>
                              {obs.sharing_status !== "SHARED" && <button type="button" className="btn-secondary" disabled={busy} onClick={() => begin(milestone.milestoneId,obs)}>Edit entry</button>}
                              <button type="button" className="btn-secondary" disabled={busy} onClick={() => remove(milestone.milestoneId,obs)}>{obs.sharing_status === "SHARED" ? "Withdraw" : "Remove entry"}</button>
                            </ProjectMutation>
                          )}
                          {["INTERNAL","RETURNED"].includes(obs.sharing_status) && (
                            <ProjectMutation>
                              <button
                                onClick={() => handleSubmitForSharing(obs.id)}
                                className={cx(layout.block44)}
                              >
                                Submit for Client Sharing
                              </button>
                            </ProjectMutation>
                          )}
                          {manager && obs.sharing_status === "SUBMITTED_FOR_SHARING" && (
                            <>
                              <ProjectMutation>
                                <button
                                  onClick={() =>
                                    handleReviewSharing(obs.id, "APPROVE")
                                  }
                                  className={cx(layout.block45)}
                                >
                                  Approve & Publish
                                </button>
                              </ProjectMutation>
                              <ProjectMutation>
                                <button
                                  onClick={() =>
                                    handleReviewSharing(obs.id, "RETURN")
                                  }
                                  className={cx(layout.block46)}
                                >
                                  Keep Internal
                                </button>
                              </ProjectMutation>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Record Observation Modal */}
      {showAddObsModal && (
        <Dialog
          title={editing ? "Edit permit entry" : "Record K-SMART Status Observation"}
          onClose={() => { if (!busy) setShowAddObsModal(false); }}
        >
          <div className={cx(layout.block48)}>
            {editing && <p>This saves a corrected internal entry with the existing evidence. It needs a new review before sharing.</p>}
            <form onSubmit={handleRecordObservation}>
              <div className={cx(layout.block50)}>
                <label className={cx(layout.block51)} htmlFor="statusText">
                  Observed Status
                </label>
                <input
                  type="text"
                  required
                  value={statusText}
                  onChange={(e) => setStatusText(e.target.value)}
                  placeholder="e.g. Scrutiny in progress / Sanction Order Issued"
                  className={cx(layout.block52)}
                  id="statusText"
                />
              </div>

              <div className={cx(layout.block53)}>
                <div>
                  <label className={cx(layout.block54)} htmlFor="checkedDate">
                    Last Checked Date
                  </label>
                  <StudioDate
                    type="date"
                    required
                    value={checkedDate}
                    onValueChange={setCheckedDate}
                    className={cx(layout.block55)}
                    id="checkedDate"
                  />
                </div>
                <div>
                  <label className={cx(layout.block56)} htmlFor="decisionDate">
                    Order / Decision Date (Optional)
                  </label>
                  <StudioDate
                    type="date"
                    value={decisionDate}
                    onValueChange={setDecisionDate}
                    className={cx(layout.block57)}
                    id="decisionDate"
                  />
                </div>
              </div>

              <div className={cx(layout.block58)}>
                <label className={cx(layout.block59)} htmlFor="sourceDesc">
                  Source Description
                </label>
                <input
                  type="text"
                  required
                  value={sourceDesc}
                  onChange={(e) => setSourceDesc(e.target.value)}
                  className={cx(layout.block60)}
                  id="sourceDesc"
                />
              </div>

              <div className={cx(layout.block61)}>
                <label className={cx(layout.block62)} htmlFor="refUrl">
                  Reference URL (Optional)
                </label>
                <input
                  type="url"
                  value={refUrl}
                  onChange={(e) => setRefUrl(e.target.value)}
                  className={cx(layout.block63)}
                  id="refUrl"
                />
              </div>

              <div className={cx(layout.block64)}>
                <label className={cx(layout.block65)}>
                  Internal Staff Notes (Private)
                </label>
                <textarea
                  rows={3}
                  value={staffNotes}
                  onChange={(e) => setStaffNotes(e.target.value)}
                  placeholder="Private commentary for team members only..."
                  className={cx(layout.block66)}
                />
              </div>

              {uploads.length < 10 && <ProjectUpload projectId={projectId} purpose="permit" busy={busy} setBusy={setBusy}
                onReady={(fileId,name) => setUploads(items => [...items, {fileId,name}])} />}
              {uploads.map(f => <p key={f.fileId}>{f.name} <button type="button" className="btn-secondary" disabled={busy}
                onClick={() => setUploads(items => items.filter(item => item !== f))}>Detach</button></p>)}
              {formError && <p role="alert">{formError}</p>}
              <div className={cx(layout.block67)}>
                <button
                  type="button"
                  disabled={busy} onClick={() => setShowAddObsModal(false)}
                  className={cx(layout.block68)}
                >
                  Cancel
                </button>
                <button type="submit" disabled={busy} className={cx(layout.block69)}>
                  {busy ? "Saving…" : editing ? "Save correction" : "Record Observation"}
                </button>
              </div>
            </form>
          </div>
        </Dialog>
      )}
    </div>
  );
}
