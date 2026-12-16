"use client";
import { Tag } from "lucide-react";
import { ToolPopover } from "./view-controls";
import flow from "./task-flow.module.css";
import { useState, useEffect } from "react";
import { Button, readResponse } from "@/components/ui";
import { labels } from "@/shared/studio/definitions";
import type { CategoryColor } from "@/shared/project-category";
import styles from "./workspace.module.css";
export function Avatar({ name }: { name: string }) {
  const color = Array.from(name).reduce((n, c) => n + c.charCodeAt(0), 0) % 4;
  return (
    <span className={styles.avatar} data-color={color} aria-hidden="true">
      {name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((n) => n[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
export function StudioTaskControls({
  id,
  scope,
  editable,
  stored,
  onDirty,
}: {
  id: string;
  scope: "PROJECT" | "PERSONAL";
  editable: boolean;
  stored?: string | null;
  onDirty: (dirty: boolean) => void;
}) {
  // Project detail includes labels. Private detail uses the scoped Studio read. Keep this draft in the
  // panel if the user dismisses the popover to read the rest of the task.
  const [loaded, setLoaded] = useState<string[] | null>(null);
  const [retry, setRetry] = useState(0);
  const current: string[] =
    stored === undefined ? loaded || [] : JSON.parse(stored || "[]");
  const loading = stored === undefined && !loaded;
  useEffect(() => {
    if (stored !== undefined) return;
    const controller = new AbortController();
    setError("");
    fetch(`/api/studio?taskId=${encodeURIComponent(id)}&scope=${scope}`, {
      signal: controller.signal,
    })
      .then(readResponse)
      .then((data) => setLoaded(data.labels || []))
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [id, scope, stored, retry]);
  const [draft, setDraft] = useState<string[] | null>(null),
    [open, setOpen] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const selected = draft ?? current;
  function cancel() {
    setDraft(null);
    setOpen(false);
    setError("");
    onDirty(false);
  }
  async function save() {
    if (!editable || !draft || busy) return;
    setBusy(true);
    setError("");
    try {
      await readResponse(
        await fetch("/api/studio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taskId: id, scope, labels: draft }),
        }),
      );
      setLoaded(draft);
      cancel();
      window.dispatchEvent(new Event("workspace:changed"));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (loading)
    return error ? (
      <div role="alert">
        {error}{" "}
        <button onClick={() => setRetry((value) => value + 1)}>
          Retry labels
        </button>
      </div>
    ) : (
      <span className={flow.privacy}>Loading labels…</span>
    );
  return (
    <div className={flow.labels}>
      {editable ? (
        <ToolPopover
          label="Labels"
          description="Task labels"
          icon={<Tag size={14} aria-hidden="true" />}
          open={open}
          onOpenChange={setOpen}
        >
          <fieldset className={flow.labelOptions} disabled={busy}>
            <legend>Choose task labels</legend>
            {labels.map((l) => (
              <label className={styles.check} key={l}>
                <input
                  type="checkbox"
                  checked={selected.includes(l)}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...selected, l]
                      : selected.filter((v) => v !== l);
                    const changed =
                      current.length !== next.length ||
                      next.some((label) => !current.includes(label));
                    setDraft(changed ? next : null);
                    onDirty(changed);
                  }}
                />
                {l}
              </label>
            ))}
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <div className={styles.inline}>
            <Button disabled={busy || !draft} onClick={save}>
              {busy ? "Saving…" : "Save labels"}
            </Button>
            <button disabled={busy} onClick={cancel}>
              Cancel
            </button>
          </div>
        </ToolPopover>
      ) : (
        <span className={flow.privacy}>
          <Tag size={14} aria-hidden="true" />
          Labels
        </span>
      )}
      {selected.map((label) => (
        <span key={label} className={styles.projectChip}>
          {label}
        </span>
      ))}
      {draft && <small>Unsaved</small>}
      {!editable && (
        <small>{!current.length && "None · "}Read-only for this task</small>
      )}
    </div>
  );
}
export function projectTone(name: string, tone?: CategoryColor) {
  // Keep the original four defaults stable for projects without a personal category.
  const defaults = ["lavender", "sky", "teal", "coral"] as const;
  return tone ?? defaults[Array.from(name).reduce((n, c) => n + c.charCodeAt(0), 0) % defaults.length];
}
export function ProjectMark({ name, tone }: { name: string; tone?: CategoryColor }) {
  return (
    <span className={styles.projectMark} data-project-tone={projectTone(name, tone)} aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d="M4 20V8l8-4 8 4v12H4Z M4 12l8-4 8 4 M12 8v12 M8 14v6 M16 14v6" />
      </svg>
    </span>
  );
}
