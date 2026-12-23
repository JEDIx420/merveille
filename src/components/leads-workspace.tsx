"use client";
import { Columns3, Download, FolderOpen, Forward, List, Search, Trash2, Upload } from "lucide-react";
import styles from "./leads-workspace.module.css";
import { StudioDate } from "@/components/ui/studio-date";

import { StudioSelect } from "@/components/workspace/view-controls";
import { useRef, useState, useEffect } from "react";
import { useSession } from "./session";
import { submitIntake } from "./submit-intake";
import { hasCapability } from "@/server/auth/principal";
import { canAccessProject } from "@/server/auth/policy";
import { useFeedback } from "./ui";
import Link from "next/link";
import {
  Button,
  Badge,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  readResponse,
} from "@/components/ui";
import {
  parseSpreadsheetBytes,
  suggestLeadColumnMapping,
  WorkbookParseResult,
} from "@/shared/spreadsheet";
import { formatBusinessDate } from "@/shared/config";
import { canViewLeadPipeline, hasLinkedProject, isDeal, pipelineStage, DEAL_STAGES } from "@/shared/lead-pipeline";

interface LeadRow {
  revision: number;
  lead_manager_id?: string;
  status: string;
  id: string;
  contact_name: string;
  contact_phone: string | null;
  contact_email: string | null;
  requirements_text: string | null;
  lead_stage: string | null;
  source_label?: string | null;
  next_followup_id: string | null;
  next_action_text: string | null;
  next_due_date: string | null;
  next_due_time: string | null;
  owner_name?: string | null;
  lost_reason?: string | null;
  linked_project_id?: string | null;
  project_linked?: boolean;
  created_at: number;
}

const LEAD_STAGES = [
  "NEW",
  "CONTACTED",
  "DISCUSSION",
  "PROPOSAL",
  "ON_HOLD",
  "WON",
  "LOST",
] as const;

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function LeadsWorkspace() {
  const { principal } = useSession();
  if (!canViewLeadPipeline(principal)) {
    return <ErrorState message="Ask an administrator for lead intake access to open this workspace." />;
  }
  return <LeadPipeline />;
}

function LeadPipeline() {
  const requestKey = useRef("");
  const latestRead = useRef(0);
  const {principal} = useSession();
  const feedback = useFeedback();
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [view, setView] = useState<"LIST" | "BOARD">("LIST");
  const [filter, setFilter] = useState<
    "ALL" | "DEALS" | "FOLLOWUPS_DUE" | "OVERDUE" | "NEEDS_ATTENTION" | "TRASH"
  >("ALL");
  const [query, setQuery] = useState("");
  const dealsOnly = filter === "DEALS";
  const serverFilter = dealsOnly ? "ALL" : filter;
  const visibleLeads = dealsOnly ? leads.filter(isDeal) : leads;
  const wonCount = dealsOnly ? visibleLeads.filter((lead) => pipelineStage(lead) === "WON").length : 0;
  const visibleStages = dealsOnly ? DEAL_STAGES : LEAD_STAGES;

  // Quick Lead Modal
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [requirement, setRequirement] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [stage, setStage] = useState<string>("NEW");
  const [nextAction, setNextAction] = useState("");
  const [nextActionDate, setNextActionDate] = useState("");
  const [nextActionTime, setNextActionTime] = useState("");
  const [ambiguousNotes, setAmbiguousNotes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // Follow-up Modal
  const [followupLead, setFollowupLead] = useState<LeadRow | null>(null);
  const [fuText, setFuText] = useState("");
  const [fuDate, setFuDate] = useState("");
  const [fuTime, setFuTime] = useState("");

  // Lost Reason Modal
  const [lostLead, setLostLead] = useState<LeadRow | null>(null);
  const [lostReason, setLostReason] = useState("");

  // Spreadsheet Import Modal
  const [showImport, setShowImport] = useState(false);
  const [importFileName, setImportFileName] = useState("");
  const [importFileBytes, setImportFileBytes] = useState(0);
  const [importFileSha256, setImportFileSha256] = useState("");
  const [parsedBook, setParsedBook] = useState<WorkbookParseResult | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [previewSummary, setPreviewSummary] = useState<any | null>(null);
  const [importResult, setImportResult] = useState<any | null>(null);
  const [importing, setImporting] = useState(false);

  async function loadLeads() {
    const read = ++latestRead.current;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ filter: serverFilter });
      if (query.trim()) params.set("q", query.trim());
      const res = await fetch(`/api/leads?${params.toString()}`);
      const json: any = await readResponse(res);
      if (!res.ok) throw new Error(json.error || "Failed to load leads");
      if (read === latestRead.current) setLeads(json.leads || []);
    } catch (e: any) {
      if (read !== latestRead.current) return;
      setLeads([]);
      setError(e.message);
    } finally {
      if (read === latestRead.current) setLoading(false);
    }
  }

  useEffect(() => {
    loadLeads();
  }, [serverFilter]);

  async function handleCreateLead(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await submitIntake("/api/leads",requestKey,{
        name,requirement,phone:phone || undefined,email:email || undefined,stage,
        nextAction:nextAction || undefined,nextActionDate:nextActionDate || undefined,
        nextActionTime:nextActionTime || undefined,
      });
      setShowCreate(false);
      setName("");
      setRequirement("");
      setPhone("");
      setEmail("");
      setStage("NEW");
      setNextAction("");
      setNextActionDate("");
      setNextActionTime("");
      setAmbiguousNotes([]);
      setNotice("Lead saved.");
      if (dealsOnly && !DEAL_STAGES.some((s) => s === stage)) setFilter("ALL");
      await loadLeads();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  function sourceLabel(lead: LeadRow) {
    if (!lead.source_label) return null;
    return <span className={styles.source}>{lead.source_label}</span>;
  }

  function projectLink(lead: LeadRow) {
    if (!lead.linked_project_id || !canAccessProject(principal, lead.linked_project_id)) return null;
    return <Link prefetch={false} href={`/projects/${encodeURIComponent(lead.linked_project_id)}/overview`} className={styles.projectLink}>
      <FolderOpen size={16} aria-hidden="true" /> Open project
    </Link>;
  }

  function trashButton(lead:LeadRow) {
    if (hasLinkedProject(lead) || lead.lead_stage === "WON" ||
      !(hasCapability(principal,"ADMIN") || hasCapability(principal,"OWNER") || principal?.id === lead.lead_manager_id)) return null;
    const restore = lead.status === "TRASHED";
    return <button type="button" className={restore ? "btn-secondary" : styles.trash}
      aria-label={restore ? "Restore" : "Move to Trash"}
      title={restore ? "Restore" : "Move to Trash"} disabled={saving} onClick={async () => {
      if (!restore && !await feedback.confirm("Move " + lead.contact_name + " to Trash? This hides the lead and pauses reminders until restored.")) return;
      setSaving(true);
      setError("");
      try {
        await readResponse(await fetch("/api/leads",{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({action: restore ? "restore":"trash",leadId:lead.id,revision:lead.revision})
        }));
        setNotice(restore ? "Lead restored." : "Lead moved to Trash. You can restore it there.");
        await loadLeads();
      } catch(err:any) { setError(err.message); }
      finally { setSaving(false); }
    }}>{restore ? "Restore" : <Trash2 size={16} aria-hidden="true" />}</button>;
  }

  async function handleStageChange(lead: LeadRow, nextStage: string) {
    if (nextStage === "LOST") {
      setLostLead(lead);
      setLostReason("");
      return;
    }
    setError("");
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "stage",
          leadId: lead.id,
          stage: nextStage,
        }),
      });
      const json: any = await readResponse(res);
      if (!res.ok) throw new Error(json.error || "Could not update stage");
      await loadLeads();
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleConfirmLost(e: React.FormEvent) {
    e.preventDefault();
    if (!lostLead) return;
    setError("");
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "stage",
          leadId: lostLead.id,
          stage: "LOST",
          reason: lostReason,
        }),
      });
      const json: any = await readResponse(res);
      if (!res.ok) throw new Error(json.error || "Could not mark lead lost");
      setLostLead(null);
      await loadLeads();
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleAddFollowup(e: React.FormEvent) {
    e.preventDefault();
    if (!followupLead) return;
    setError("");
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_followup",
          leadId: followupLead.id,
          actionText: fuText,
          dueDate: fuDate || undefined,
          dueTime: fuTime || undefined,
        }),
      });
      const json: any = await readResponse(res);
      if (!res.ok) throw new Error(json.error || "Could not save follow-up");
      setFollowupLead(null);
      setFuText("");
      setFuDate("");
      setFuTime("");
      await loadLeads();
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleCompleteFollowup(followupId: string) {
    setError("");
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "complete_followup", followupId }),
      });
      const json: any = await readResponse(res);
      if (!res.ok) throw new Error(json.error || "Could not complete follow-up");
      await loadLeads();
    } catch (e: any) {
      setError(e.message);
    }
  }

  function buildMappedRows(book: WorkbookParseResult, colMap: Record<string, string>) {
    const sheet = book.sheets[0];
    if (!sheet) return [];
    const revMap: Record<string, string> = {};
    for (const [field, header] of Object.entries(colMap)) {
      if (header) revMap[field] = header;
    }
    return sheet.rows.map((r) => ({
      rowNumber: r.rowNumber,
      name: revMap.name ? r.cells[revMap.name]?.raw || "" : "",
      phone: revMap.phone ? r.cells[revMap.phone]?.raw || "" : "",
      email: revMap.email ? r.cells[revMap.email]?.raw || "" : "",
      requirement: revMap.requirement ? r.cells[revMap.requirement]?.raw || "" : "",
      stage: revMap.stage ? r.cells[revMap.stage]?.raw || "" : "",
      nextAction: revMap.nextAction ? r.cells[revMap.nextAction]?.raw || "" : "",
      dueDate: revMap.nextActionDate ? r.cells[revMap.nextActionDate]?.raw || "" : "",
      dueTime: revMap.nextActionTime ? r.cells[revMap.nextActionTime]?.raw || "" : "",
    }));
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setPreviewSummary(null);
    setImportResult(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const hash = await sha256Hex(bytes);
      const book = parseSpreadsheetBytes(file.name, bytes, 2000);
      const sheet = book.sheets[0];
      if (!sheet) throw new Error("No readable worksheet found in file.");
      const suggested = suggestLeadColumnMapping(sheet.headers);
      setImportFileName(file.name);
      setImportFileBytes(bytes.byteLength);
      setImportFileSha256(hash);
      setParsedBook(book);
      setMapping(suggested);
    } catch (err: any) {
      setError(err.message || "Could not parse spreadsheet.");
    }
  }

  async function handlePreviewImport() {
    if (!parsedBook) return;
    setImporting(true);
    setError("");
    try {
      const mapped = buildMappedRows(parsedBook, mapping);
      const res = await fetch("/api/leads/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "preview",
          rows: mapped,
          defaultRequirementNote: "Imported lead",
        }),
      });
      const json: any = await readResponse(res);
      if (!res.ok) throw new Error(json.error || "Preview failed");
      const items: any[] = json.items || [];
      setPreviewSummary({
        newCount: items.filter((i) => i.decision === "CREATE").length,
        duplicateCount: items.filter((i) => i.decision === "POSSIBLE_DUPLICATE").length,
        invalidCount: items.filter((i) => i.decision === "REJECT" || i.decision === "SKIP").length,
      });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  async function handleConfirmImport() {
    if (!parsedBook) return;
    setImporting(true);
    setError("");
    try {
      const mapped = buildMappedRows(parsedBook, mapping);
      const batchId = `imp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const chunkSize = 50;
      let totalInserted = 0;
      let totalUpdated = 0;
      let totalSkipped = 0;
      for (let i = 0; i < mapped.length; i += chunkSize) {
        const chunk = mapped.slice(i, i + chunkSize);
        const res = await fetch("/api/leads/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "confirm",
            batchId,
            fileName: importFileName,
            fileSha256: importFileSha256,
            fileBytes: i === 0 ? importFileBytes : 0,
            mapping,
            rows: chunk,
            defaultRequirementNote: "Imported lead",
          }),
        });
        const json: any = await readResponse(res);
        if (!res.ok) throw new Error(json.error || "Import failed");
        totalInserted += json.created ?? 0;
        totalUpdated += json.updated ?? 0;
        totalSkipped += (json.skipped ?? 0) + (json.rejected ?? 0);
      }
      setImportResult({ batchId, insertedCount: totalInserted, updatedCount: totalUpdated, skippedCount: totalSkipped });
      await loadLeads();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  async function handleUndoImport() {
    if (!importResult?.batchId) return;
    setImporting(true);
    setError("");
    try {
      const res = await fetch("/api/leads/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "undo", batchId: importResult.batchId }),
      });
      const json: any = await readResponse(res);
      if (!res.ok) throw new Error(json.error || "Undo failed");
      setImportResult(null);
      setPreviewSummary(null);
      setNotice(`Undid import batch (${json.reverted ?? 0} leads reverted, ${json.preservedConflicts ?? 0} modified leads preserved).`);
      await loadLeads();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <PageHeader
        title="Leads & deals"
        description="Track enquiries, follow-ups and won business."
        actions={
          <div className={styles.actions}>
            <Button type="button" onClick={() => setShowCreate(true)}>
              + Quick Lead
            </Button>
            <Button type="button" secondary aria-label="Import Spreadsheet" title="Import Spreadsheet" onClick={() => setShowImport(true)}>
              <Upload size={16} aria-hidden="true" /><span>Import Spreadsheet</span>
            </Button>
            <a
              href="/api/leads?format=csv"
              className="btn-secondary"
              aria-label="Export CSV" title="Export CSV"
            >
              <Download size={16} aria-hidden="true" /><span>Export CSV</span>
            </a>
          </div>
        }
      />

      {error && (
        <div role="alert" className="card" style={{ borderColor: "var(--ui-danger)", color: "var(--ui-danger)" }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="card" style={{ borderColor: "var(--ui-success)", color: "var(--ui-success)" }}>
          {notice}
        </div>
      )}

      <div className={styles.toolbar}>
        <div role="group" aria-label="Filter leads" className={styles.filters}>
          {(
            [
              ["ALL", "All"],
              ["DEALS", "Deals"],
              ["FOLLOWUPS_DUE", "Follow-ups due"],
              ["OVERDUE", "Overdue"],
              ["NEEDS_ATTENTION", "Needs attention"],
              ["TRASH", "Trash"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              data-tour={key === "DEALS" ? "deals" : undefined}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className={styles.controls}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadLeads();
            }}
            className={styles.search}
          >
            <input
              type="search"
              placeholder="Name, email, source…"
              aria-label="Search leads"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="submit" aria-label="Search" title="Search">
              <Search size={17} aria-hidden="true" />
            </button>
          </form>

          <div role="tablist" aria-label="Leads view mode" className={styles.views}>
            {(["LIST", "BOARD"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={view === m}
                onClick={() => setView(m)}
                aria-label={m === "LIST" ? "List" : "Board"}
                title={m === "LIST" ? "List" : "Board"}
              >
                {m === "LIST" ? <List size={17} aria-hidden="true" /> : <Columns3 size={17} aria-hidden="true" />}
                <span>{m === "LIST" ? "List" : "Board"}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {dealsOnly && !loading && visibleLeads.length > 0 && (
        <p role="status" className="text-muted">
          {visibleLeads.length - wonCount} open · {wonCount} won
        </p>
      )}
      {loading ? (
        <LoadingState label="Loading leads…" />
      ) : visibleLeads.length === 0 ? (
        <EmptyState
          title={dealsOnly ? "No deals match this view" : "No leads match this view"}
          description={dealsOnly ? "Choose All to see every lead. Deals includes Discussion, Proposal and Won." :
            filter === "TRASH" ? "Removed leads appear here until restored." : "Add a lead or import an Excel/CSV sheet."}
        />
      ) : view === "LIST" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
          {visibleLeads.map((lead) => (
            <div key={lead.id} className="card" style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem", alignItems: "center" }}>
              <div style={{ minWidth: 0, flex: "1 1 300px", overflowWrap: "anywhere" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                  {lead.status === "TRASHED" ? <strong>{lead.contact_name}</strong> :
                    <Link prefetch={false} href={`/enquiries/${lead.id}`} className={styles.name}>{lead.contact_name}</Link>}
                  <Badge>{pipelineStage(lead)}</Badge>
                  {sourceLabel(lead)}
                </div>
                <p className="text-muted" style={{ fontSize: "var(--type-body)", marginTop: "0.25rem" }}>
                  {lead.requirements_text || "No requirement note"}
                </p>
                <div className="text-muted" style={{ fontSize: "var(--type-caption)", marginTop: "0.25rem" }}>
                  {[lead.contact_phone, lead.contact_email, lead.owner_name ? `Owner: ${lead.owner_name}` : null]
                    .filter(Boolean)
                    .join(" • ")}
                </div>
                {lead.status !== "TRASHED" && lead.next_action_text && (
                  <div style={{ fontSize: "var(--type-small)", marginTop: "0.3rem" }}>
                    Next: <strong>{lead.next_action_text}</strong>
                    {lead.next_due_date ? ` (${formatBusinessDate(lead.next_due_date)}${lead.next_due_time ? ` ${lead.next_due_time}` : ""})` : ""}
                  </div>
                )}
              </div>

              <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center" }}>
                {lead.status !== "TRASHED" && <>
                {!hasLinkedProject(lead) && <StudioSelect
                  aria-label={`Stage for ${lead.contact_name}`}
                  value={pipelineStage(lead)}
                  onChange={(e) => handleStageChange(lead, e.target.value)}
                  style={{ padding: "0.3rem 0.5rem", fontSize: "var(--type-small)", borderRadius: "6px", border: "1px solid var(--ui-divider)", background: "var(--ui-surface)", color: "var(--ui-text)" }}
                >
                  {LEAD_STAGES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </StudioSelect>}
                {projectLink(lead)}
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: "0.3rem 0.6rem", fontSize: "var(--type-caption)" }}
                  onClick={() => setFollowupLead(lead)}
                >
                  Follow-up
                </button>
                {lead.next_followup_id && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: "0.3rem 0.6rem", fontSize: "var(--type-caption)" }}
                    onClick={() => handleCompleteFollowup(lead.next_followup_id!)}
                  >
                    Done
                  </button>
                )}
                <Link prefetch={false} href={`/enquiries/${lead.id}`} className="btn-secondary" style={{ padding: "0.3rem 0.6rem", fontSize: "var(--type-caption)" }}>
                  Open
                </Link>
                </>}
                {trashButton(lead)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.board}>
          {visibleStages.map((stage) => {
            const cards = visibleLeads.filter((lead) => pipelineStage(lead) === stage);
            return (
              <section key={stage} className={styles.column} data-stage={stage}>
                <h2 className={styles.stageTitle}>
                  {stage.charAt(0) + stage.slice(1).toLowerCase().replaceAll("_", " ")}
                  <span>{cards.length}</span>
                </h2>
                {cards.map((lead) => (
                  <article key={lead.id} className={styles.boardCard}>
                    <div className={styles.cardHeader}>
                      {lead.status === "TRASHED" ? <strong>{lead.contact_name}</strong> :
                        <Link prefetch={false} href={`/enquiries/${lead.id}`} className={styles.name}>{lead.contact_name}</Link>}
                      {trashButton(lead)}
                    </div>
                    {sourceLabel(lead)}
                    <p>{lead.requirements_text || "No requirement note"}</p>
                    {lead.status !== "TRASHED" && lead.next_action_text && (
                      <div className={styles.next}>
                        <Forward size={16} aria-hidden="true" />
                        <span>{lead.next_action_text}{lead.next_due_date ? ` · ${formatBusinessDate(lead.next_due_date)}` : ""}</span>
                      </div>
                    )}
                    {projectLink(lead)}
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      )}

      {/* Quick Lead Modal */}
      {showCreate && (
        <Dialog title="Quick Lead" onClose={() => setShowCreate(false)}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="text-muted" style={{ fontSize: "var(--type-small)" }}>
                Enter a contact name and requirement. You can add a follow-up now or later.
              </span>

            </div>

            {ambiguousNotes.length > 0 && (
              <div style={{ fontSize: "var(--type-small)", color: "var(--ui-warning)" }}>
                Please verify: {ambiguousNotes.join(", ")}
              </div>
            )}

            {error && <p role="alert">{error} <a href="/enquiries" target="_blank" rel="noopener">Check Leads in another tab</a></p>}
            {name.trim() && leads.some(l => l.status !== "TRASHED" && l.contact_name.trim().toLowerCase() === name.trim().toLowerCase()) &&
              <p role="status">A lead with this name is already in this view. Check it before creating another.</p>}
            <form onSubmit={handleCreateLead} style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
              <input
                type="text"
                required
                placeholder="Client / Contact Name *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{ padding: "0.45rem 0.65rem", borderRadius: "6px", border: "1px solid var(--ui-divider)" }}
              />
              <textarea
                required
                rows={3}
                placeholder="Requirement / Scope *"
                value={requirement}
                onChange={(e) => setRequirement(e.target.value)}
                style={{ padding: "0.45rem 0.65rem", borderRadius: "6px", border: "1px solid var(--ui-divider)" }}
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                <input
                  type="text"
                  placeholder="Phone (optional)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  style={{ padding: "0.45rem 0.65rem", borderRadius: "6px", border: "1px solid var(--ui-divider)" }}
                />
                <input
                  type="email"
                  placeholder="Email (optional)"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  style={{ padding: "0.45rem 0.65rem", borderRadius: "6px", border: "1px solid var(--ui-divider)" }}
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                <StudioSelect
                  aria-label="Initial stage"
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                  style={{ padding: "0.45rem 0.65rem", borderRadius: "6px", border: "1px solid var(--ui-divider)" }}
                >
                  {LEAD_STAGES.filter((s) => s !== "LOST").map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </StudioSelect>
                <input
                  type="text"
                  placeholder="Next follow-up action"
                  value={nextAction}
                  onChange={(e) => setNextAction(e.target.value)}
                  style={{ padding: "0.45rem 0.65rem", borderRadius: "6px", border: "1px solid var(--ui-divider)" }}
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                <StudioDate
                  type="date"
                  aria-label="Follow-up date"
                  value={nextActionDate}
                  onValueChange={setNextActionDate}
                />
                <StudioDate
                  type="time"
                  aria-label="Follow-up time"
                  value={nextActionTime}
                  onValueChange={setNextActionTime}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
                <Button type="button" secondary onClick={() => setShowCreate(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? "Saving…" : "Save Lead"}
                </Button>
              </div>
            </form>
          </div>
        </Dialog>
      )}

      {/* Follow-up Modal */}
      {followupLead && (
        <Dialog title={`Follow-up: ${followupLead.contact_name}`} onClose={() => setFollowupLead(null)}>
          <form onSubmit={handleAddFollowup} style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>

            </div>
            <input
              type="text"
              required
              placeholder="Next action (e.g. Call back about the concept)"
              value={fuText}
              onChange={(e) => setFuText(e.target.value)}
              style={{ padding: "0.45rem 0.65rem", borderRadius: "6px", border: "1px solid var(--ui-divider)" }}
            />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
              <StudioDate
                type="date"
                aria-label="Due date"
                value={fuDate}
                onValueChange={setFuDate}
              />
              <StudioDate
                type="time"
                aria-label="Due time"
                value={fuTime}
                onValueChange={setFuTime}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <Button type="button" secondary onClick={() => setFollowupLead(null)}>Cancel</Button>
              <Button type="submit">Save Follow-up</Button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Lost Reason Modal */}
      {lostLead && (
        <Dialog title={`Mark ${lostLead.contact_name} as Lost`} onClose={() => setLostLead(null)}>
          <form onSubmit={handleConfirmLost} style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            <input
              type="text"
              required
              placeholder="Reason for marking Lost *"
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              style={{ padding: "0.45rem 0.65rem", borderRadius: "6px", border: "1px solid var(--ui-divider)" }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <Button type="button" secondary onClick={() => setLostLead(null)}>Cancel</Button>
              <Button type="submit">Confirm Lost</Button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Spreadsheet Import Modal */}
      {showImport && (
        <Dialog title="Import Leads (.xlsx, .xls, .csv)" onClose={() => setShowImport(false)}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileSelect} />

            {parsedBook && parsedBook.sheets[0] && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                <div className="text-muted" style={{ fontSize: "var(--type-small)" }}>
                  Parsed {parsedBook.sheets[0].rows.length} rows from <strong>{importFileName}</strong>. Verify column mapping:
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.4rem" }}>
                  {(["name", "phone", "email", "requirement", "stage", "nextAction", "nextActionDate"] as const).map((field) => (
                    <label key={field} style={{ fontSize: "var(--type-caption)", display: "flex", flexDirection: "column", gap: "0.2rem" }}>
                      <span>{field}</span>
                      <StudioSelect
                        value={mapping[field] || ""}
                        onChange={(e) => setMapping((m) => ({ ...m, [field]: e.target.value }))}
                        style={{ padding: "0.3rem", borderRadius: "4px", border: "1px solid var(--ui-divider)" }}
                      >
                        <option value="">(Unmapped)</option>
                        {parsedBook.sheets[0].headers.map((h) => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </StudioSelect>
                    </label>
                  ))}
                </div>
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  <Button type="button" secondary onClick={handlePreviewImport} disabled={importing}>
                    Preview Import
                  </Button>
                  {previewSummary && !importResult && (
                    <Button type="button" onClick={handleConfirmImport} disabled={importing}>
                      {importing ? "Importing…" : `Confirm Import (${parsedBook.sheets[0].rows.length} rows)`}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {previewSummary && !importResult && (
              <div style={{ fontSize: "var(--type-small)", padding: "0.5rem", borderRadius: "6px", border: "1px solid var(--ui-divider)" }}>
                Preview: {previewSummary.newCount ?? 0} new, {previewSummary.duplicateCount ?? 0} duplicates/updates, {previewSummary.invalidCount ?? 0} invalid.
              </div>
            )}

            {importResult && (
              <div style={{ fontSize: "var(--type-body)", padding: "0.65rem", borderRadius: "6px", border: "1px solid var(--ui-success)" }}>
                <div>
                  Imported: {importResult.insertedCount} added, {importResult.updatedCount} updated, {importResult.skippedCount} skipped.
                </div>
                <div style={{ marginTop: "0.45rem" }}>
                  <Button type="button" secondary onClick={handleUndoImport} disabled={importing}>
                    Undo Import Batch
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
