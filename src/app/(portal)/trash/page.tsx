"use client";
import { useEffect, useState } from "react";
import { Button, PageHeader, readResponse, ui } from "@/components/ui";
export default function Trash() {
  const [items, setItems] = useState<any[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  const load = () =>
    fetch("/api/tasks/trash")
      .then(readResponse)
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);
  return (
    <div className={ui.page}>
      <PageHeader
        title="Trash"
        description="Restore removed tasks with their original details. Nothing is permanently deleted."
      />
      {error && <p role="alert">{error}</p>}
      {!items.length && <p data-tour="empty-trash">No tasks in Trash.</p>}
      {items.map((t) => (
        <article key={t.scope + t.id} className={ui.panel}>
          <strong>{t.title}</strong>
          <p>
            {t.projectName || "Private · Only me"}
            {t.parent_task_id ? " · Subtask (restore its parent first)" : ""}
          </p>
          <Button
            secondary
            disabled={!!busy}
            onClick={async () => {
              setBusy(t.id);
              setError("");
              try {
                await readResponse(
                  await fetch("/api/tasks/trash", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      id: t.id,
                      scope: t.scope,
                      restore: true,
                      expectedRevision: t.revision,
                    }),
                  }),
                );
                await load();
                window.dispatchEvent(new Event("workspace:changed"));
              } catch (e: any) {
                setError(e.message);
              } finally {
                setBusy("");
              }
            }}
          >
            Restore
          </Button>
        </article>
      ))}
    </div>
  );
}
