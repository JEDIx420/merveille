"use client";

import { useEffect, useState } from "react";
import { Button, Dialog, readResponse } from "@/components/ui";
import { StudioSelect } from "@/components/workspace/view-controls";
import { LINKABLE_PROJECT_STATUSES } from "@/shared/lead-pipeline";

type Project = { id: string; name: string; code: string; status: string; is_archived: number };

export function LinkDealProject({
  deal, onClose, onLinked,
}: {
  deal: { id: string; contact_name: string; revision: number };
  onClose: () => void;
  onLinked: () => void;
}) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [projectId, setProjectId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const selected = projects?.find((project) => project.id === projectId);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/projects", { signal: controller.signal });
        const data = await readResponse(response);
        if (!response.ok) throw new Error(data.error || "Could not load projects.");
        setProjects(data.projects.filter((project: Project) =>
          !project.is_archived && LINKABLE_PROJECT_STATUSES.includes(project.status)));
      } catch (err) {
        if (!controller.signal.aborted)
          setError(err instanceof Error ? err.message : "Could not load projects.");
      }
    }
    load();
    return () => controller.abort();
  }, []);

  async function link() {
    if (!selected || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/enquiries/${encodeURIComponent(deal.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "LINK_PROJECT", projectId: selected.id, revision: deal.revision }),
      });
      const data = await readResponse(response);
      if (!response.ok) throw new Error(data.error || "Could not link the project.");
      onLinked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not link the project.");
      setSaving(false);
    }
  }

  return (
    <Dialog title="Link existing project" onClose={() => { if (!saving) onClose(); }}>
      <div style={{ display: "grid", gap: "1rem", overflowWrap: "anywhere" }}>
        {error && <p role="alert">{error}</p>}
        {!projects && !error && <p role="status">Loading projects…</p>}
        {projects?.length === 0 && <p>No projects are available to link. Check your active projects first.</p>}
        {!!projects?.length && <>
          <p>Choose the project for <strong>{deal.contact_name}</strong>. This keeps the deal private and leaves project access and status unchanged.</p>
          <StudioSelect aria-label="Existing project" value={projectId} disabled={saving}
            onChange={(event) => setProjectId(event.target.value)}>
            <option value="" disabled>Choose a project…</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>{project.code} · {project.name}</option>
            ))}
          </StudioSelect>
          {selected && <p role="status">Link <strong>{deal.contact_name}</strong> to <strong>{selected.name}</strong> ({selected.code})? This link is permanent.</p>}
          <div style={{ display: "flex", gap: "0.7rem", flexWrap: "wrap", justifyContent: "flex-end" }}>
            <Button secondary disabled={saving} onClick={onClose}>Cancel</Button>
            <Button disabled={saving || !selected} onClick={link}>{saving ? "Linking…" : "Confirm link"}</Button>
          </div>
        </>}
      </div>
    </Dialog>
  );
}
