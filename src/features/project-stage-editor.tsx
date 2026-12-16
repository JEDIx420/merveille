"use client";
import { useState } from "react";
import { ArrowUp, ArrowDown, Plus, Trash2, Check } from "lucide-react";
import { Button, Dialog, Field, readResponse } from "@/components/ui";
import { StudioSelect } from "@/components/workspace/view-controls";
import {
  currentStage,
  PROJECT_STAGES,
  MAX_PROJECT_STAGES,
  stageKey,
  stageNamesError,
  type ProjectStage,
} from "@/shared/project-onboarding";
import styles from "./project-stage-editor.module.css";

interface Row {
  key: string;
  name: string;
  id?: string;
  revision?: number;
  status?: ProjectStage["status"];
}

type Plan = { rows: Row[]; current: string };
const suggested = (): Plan => ({
  rows: PROJECT_STAGES.map((name) => ({ key: name, name })),
  current: PROJECT_STAGES[0],
});

function Editor({
  initial,
  label,
  close,
  save,
}: {
  initial: Plan;
  label: string;
  close: () => void;
  save: (plan: Plan) => Promise<void>;
}) {
  const [rows, setRows] = useState(initial.rows);
  const [current, setCurrent] = useState(initial.current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const names = rows.map((row) => row.name.trim());
  const invalid = stageNamesError(names);
  const suggestions = PROJECT_STAGES.filter(
    (name) => !names.some((item) => stageKey(item) === stageKey(name)),
  );
  function add(name = "", reset = false) {
    const key = crypto.randomUUID();
    setRows([...(reset ? [] : rows), { key, name }]);
    if (reset || !current) setCurrent(key);
    setError("");
    requestAnimationFrame(() => document.getElementById(key)?.focus());
  }
  function move(index: number, delta: number) {
    const copy = [...rows];
    copy.splice(index + delta, 0, ...copy.splice(index, 1));
    setRows(copy);
  }
  function remove(key: string) {
    const next = rows.filter((row) => row.key !== key);
    setRows(next);
    if (key === current) setCurrent(next.find((row) => row.status !== "COMPLETED")?.key || "");
  }
  return (
    <Dialog
      title="Edit project stages"
      onClose={() => {
        if (!busy) close();
      }}
    >
      <fieldset
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
        }}
        className={styles.editor}
        disabled={busy}
      >
        <p>
          Arrange the stages in order. Clients can see the stage names. Tasks stay private to your team.
        </p>
        <div className={styles.rows}>
          {rows.map((row, i) => {
            const done = row.status === "COMPLETED";
            return (
              <div key={row.key} className={styles.line} data-current={row.key === current}>
                <span>{done ? <Check size={15} aria-label="Completed" /> : i + 1}</span>
                <input
                  id={row.key}
                  aria-label={`Stage ${i + 1} name`}
                  value={row.name}
                  maxLength={80}
                  readOnly={done}
                  placeholder="Name this stage"
                  onChange={(e) =>
                    setRows(
                      rows.map((item) => (item === row ? { ...item, name: e.target.value } : item)),
                    )
                  }
                />
                <div>
                  <button
                    type="button"
                    disabled={i === 0}
                    aria-label={`Move stage ${i + 1} up`}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={i === rows.length - 1}
                    aria-label={`Move stage ${i + 1} down`}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={done || row.status === "IN_PROGRESS"}
                    aria-label={`Remove stage ${i + 1}`}
                    onClick={() => remove(row.key)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className={styles.buttons}>
          <Button
            type="button"
            secondary
            disabled={rows.length >= MAX_PROJECT_STAGES}
            onClick={() => add()}
          >
            <Plus size={15} />
            Add stage
          </Button>
          {!initial.rows.some((r) => r.id) && (
            <button type="button" className={styles.link} onClick={() => add("", true)}>
              Start from scratch
            </button>
          )}
        </div>
        {suggestions.length > 0 && rows.length < MAX_PROJECT_STAGES && (
          <details>
            <summary>Suggested stages</summary>
            {suggestions.map((name) => (
              <button className={styles.link} type="button" key={name} onClick={() => add(name)}>
                <Plus size={14} />
                {name}
              </button>
            ))}
          </details>
        )}
        <Field label="Current stage">
          <StudioSelect
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            disabled={busy || !rows.length}
          >
            {!current && <option value="">Choose an open stage</option>}
            {rows.map((row, i) => (
              <option key={row.key} value={row.key} disabled={row.status === "COMPLETED"}>
                {row.name.trim() || "Stage " + (i + 1)}
              </option>
            ))}
          </StudioSelect>
        </Field>
        <p>Choosing the current stage leaves earlier work and approvals unchanged.</p>
        {(error || invalid) && (
          <div className={styles.error} role="alert">
            {invalid || error}
          </div>
        )}
        <div className={styles.actions}>
          <Button type="button" secondary onClick={close}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={busy || !!invalid || !current}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await save({ rows: rows.map((row) => ({ ...row, name: row.name.trim() })), current });
                close();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Could not save stages.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : label}
          </Button>
        </div>
      </fieldset>
    </Dialog>
  );
}

export function SetupStages() {
  const [plan, setPlan] = useState(suggested);
  const [edit, setEdit] = useState(false);
  return (
    <div className={styles.setup}>
      {plan.rows.map((row) => (
        <input type="hidden" name="stageNames" value={row.name} key={row.key} />
      ))}
      <Field label="Current stage">
        <StudioSelect
          name="stage"
          value={plan.rows.find((row) => row.key === plan.current)?.name}
          onChange={(e) =>
            setPlan({ ...plan, current: plan.rows.find((row) => row.name === e.target.value)!.key })
          }
        >
          {plan.rows.map((row) => (
            <option key={row.key} value={row.name}>
              {row.name}
            </option>
          ))}
        </StudioSelect>
      </Field>
      <button data-tour="customize-stages" className={styles.link} type="button" onClick={() => setEdit(true)}>
        Customize stages ({plan.rows.length})
      </button>
      {edit && (
        <Editor
          initial={plan}
          label="Use stages"
          close={() => setEdit(false)}
          save={async (next) => setPlan(next)}
        />
      )}
    </div>
  );
}

export function EditStages({
  stages,
  project,
  onSaved,
}: {
  stages: ProjectStage[];
  project: { id: string; stage: string; revision: number };
  onSaved: () => Promise<void>;
}) {
  const [edit, setEdit] = useState(false);
  return (
    <>
      <Button type="button" secondary onClick={() => setEdit(true)}>
        Edit stages
      </Button>
      {edit && (
        <Editor
          initial={{
            rows: stages.map((s) => ({ ...s, key: s.id })),
            current: currentStage(stages, project.stage)?.id || "",
          }}
          close={() => setEdit(false)}
          label="Save stages"
          save={async ({ rows, current }) => {
            await readResponse(
              await fetch("/api/projects/" + encodeURIComponent(project.id), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "SAVE_STAGES",
                  expectedRevision: project.revision,
                  stages: rows.map(({ id, name, revision }) => ({ id, name, revision })),
                  currentIndex: rows.findIndex((row) => row.key === current),
                }),
              }),
            );
            window.dispatchEvent(new Event("workspace:changed"));
            await onSaved();
          }}
        />
      )}
    </>
  );
}
