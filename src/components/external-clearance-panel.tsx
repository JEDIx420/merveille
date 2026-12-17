"use client";

import { StudioSelect } from "@/components/workspace/view-controls";
import { useState, useEffect } from "react";
import { useSession } from "@/components/session";
import { hasCapability } from "@/server/auth/principal";
import { Button, Badge, readResponse } from "@/components/ui";

export function ExternalClearancePanel({ projectId, quotations, archived }: {
  projectId: string;
  quotations: {id: string; title: string; version_number: number; status: string}[];
  archived: boolean;
}) {
  const { principal } = useSession();
  const isAdmin = !archived && hasCapability(principal, "ADMIN");
  const accepted = quotations.filter(q => q.status === "ACCEPTED");
  const [mode, setMode] = useState<string>("EXTERNAL");
  const [clearances, setClearances] = useState<any[]>([]);
  const [entityType, setEntityType] = useState<"QUOTATION" | "CHANGE_REQUEST">("QUOTATION");
  const [entityId, setEntityId] = useState("");
  const [versionNumber, setVersionNumber] = useState("1");
  const [clearanceType, setClearanceType] = useState<"ADVANCE_RECEIVED" | "PAYMENT_CLEARED" | "WAIVED">("ADVANCE_RECEIVED");
  const [externalReference, setExternalReference] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const [clRes, modeRes] = await Promise.all([
        fetch(`/api/projects/${projectId}/clearance`),
        fetch("/api/admin/commercial-mode"),
      ]);
      if (clRes.ok) {
        const clJson: any = await readResponse(clRes);
        setClearances(clJson.clearances || []);
      }
      if (modeRes.ok) {
        const modeJson: any = await readResponse(modeRes);
        if (modeJson.commercialMode) setMode(modeJson.commercialMode);
      }
    } catch {
      // Non-fatal if user lacks access to admin mode endpoint
    }
  }

  useEffect(() => {
    load();
  }, [projectId]);

  async function handleRecord(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/projects/${projectId}/clearance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityType,
          entityId: entityId.trim(),
          versionNumber: Number(versionNumber) || 1,
          clearanceType,
          externalReference: externalReference.trim(),
          notes: notes.trim() || undefined,
        }),
      });
      const json: any = await readResponse(res);
      if (!res.ok) throw new Error(json.error || "Could not record clearance");
      setEntityId("");
      setExternalReference("");
      setNotes("");
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusAction(clearanceId: string, action: "CORRECTED" | "REVOKED") {
    setError("");
    try {
      const res = await fetch(`/api/projects/${projectId}/clearance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          clearanceId,
          reason: action === "REVOKED" ? "Revoked by administrator" : "Corrected by administrator",
        }),
      });
      const json: any = await readResponse(res);
      if (!res.ok) throw new Error(json.error || "Could not update clearance");
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <section className="card" style={{ marginBottom: "1rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
        <div>
          <h2 style={{ fontSize: "var(--type-section-title)", fontWeight: 600 }}>External Commercial Clearance</h2>
          <p className="text-muted" style={{ fontSize: "var(--type-small)" }}>
            Billing &amp; payments are managed outside the portal. Historical records remain read-only. Project activation and extra-work authorization require ADMIN-confirmed clearance tied to the accepted scope version.
          </p>
        </div>
        <Badge>{mode === "EXTERNAL" ? "External Billing Mode" : "Legacy Portal Mode"}</Badge>
      </div>

      {error && (
        <div role="alert" style={{ color: "var(--merveille-danger)", fontSize: "var(--type-body)" }}>
          {error}
        </div>
      )}

      {clearances.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
          {clearances.map((c) => (
            <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", padding: "0.45rem 0.65rem", borderRadius: "6px", border: "1px solid var(--merveille-border)", fontSize: "var(--type-small)" }}>
              <div>
                <strong>{c.entity_type}</strong> ({c.entity_id}) V{c.version_number} • {c.clearance_type} • Ref: <code>{c.external_reference}</code>
              </div>
              <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                <Badge>{c.status}</Badge>
                {isAdmin && c.status === "CONFIRMED" && (
                  <>
                    <button type="button" className="btn-secondary" style={{ padding: "0.2rem 0.5rem", fontSize: "var(--type-caption)" }} onClick={() => handleStatusAction(c.id, "CORRECTED")}>
                      Mark Corrected
                    </button>
                    <button type="button" className="btn-secondary" style={{ padding: "0.2rem 0.5rem", fontSize: "var(--type-caption)" }} onClick={() => handleStatusAction(c.id, "REVOKED")}>
                      Revoke
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {isAdmin && (
        <form onSubmit={handleRecord} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "0.5rem", alignItems: "end" }}>
          <StudioSelect aria-label="Scope entity type" value={entityType} onChange={(e) => { setEntityId(""); setVersionNumber("1"); setEntityType(e.target.value as any); }} style={{ padding: "0.4rem", borderRadius: "6px", border: "1px solid var(--merveille-border)" }}>
            <option value="QUOTATION">Quotation</option>
            <option value="CHANGE_REQUEST">Change Request</option>
          </StudioSelect>
          {entityType === "QUOTATION" ? (
            <StudioSelect required aria-label="Accepted quotation" value={entityId}
              onChange={e => {
                const quote = accepted.find(q => q.id === e.target.value);
                setEntityId(quote?.id || "");
                setVersionNumber(String(quote?.version_number || 1));
              }}>
              <option value="">{accepted.length ? "Select accepted quotation" : "Awaiting client acceptance"}</option>
              {accepted.map(q => <option key={q.id} value={q.id}>{q.title} · v{q.version_number}</option>)}
            </StudioSelect>
          ) : <>
            <input aria-label="Change request ID" required placeholder="Change request ID" value={entityId} onChange={e => setEntityId(e.target.value)} />
            <input aria-label="Change request version" type="number" min={1} required value={versionNumber} onChange={e => setVersionNumber(e.target.value)} />
          </>}
          <StudioSelect aria-label="Clearance type" value={clearanceType} onChange={(e) => setClearanceType(e.target.value as any)} style={{ padding: "0.4rem", borderRadius: "6px", border: "1px solid var(--merveille-border)" }}>
            <option value="ADVANCE_RECEIVED">Advance Received</option>
            <option value="PAYMENT_CLEARED">Payment Cleared</option>
            <option value="WAIVED">Waived</option>
          </StudioSelect>
          <input type="text" required placeholder="External Ref # *" value={externalReference} onChange={(e) => setExternalReference(e.target.value)} style={{ padding: "0.4rem", borderRadius: "6px", border: "1px solid var(--merveille-border)" }} />
          <Button type="submit" disabled={saving || !entityId}>
            {saving ? "Recording…" : "Confirm Clearance"}
          </Button>
        </form>
      )}
    </section>
  );
}
