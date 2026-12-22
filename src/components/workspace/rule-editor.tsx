import { StudioSelect } from "@/components/workspace/view-controls";
import {
  Bell,
  CalendarDays,
  Circle,
  CircleCheck,
  Clock3,
  Eye,
  Play,
  Plus,
  Tag,
  X,
} from "lucide-react";
import { useState } from "react";
import { Button, Field } from "@/components/ui";
import { labels, type RuleDefinition } from "@/shared/studio/definitions";
import { describeAction, dueLabel, triggerLabel } from "./routine-templates";
import s from "./automations.module.css";

type Action = RuleDefinition["actions"][number];
export type Member = { id: string; name: string };
export type Simulation = { matches: { key: string; title: string }[] };

export function Outcomes({
  definition,
  manual,
  members,
  project,
  preview = false,
  simulation,
}: {
  definition: RuleDefinition;
  manual: boolean;
  members: Member[];
  project: boolean;
  preview?: boolean;
  simulation?: Simulation | null;
}) {
  const count = simulation?.matches.length ?? 0;
  const weekly = definition.trigger === "WEEKLY";
  const sampleWindow =
    definition.trigger === "DRAWING_RELEASED" ||
    definition.trigger === "TASK_COMPLETED";
  const Trigger = manual ? Play : weekly ? CalendarDays : Clock3;
  return (
    <div className={s.flow}>
      {simulation && (
        <div className={s.testResult}>
          <CircleCheck size={16} aria-hidden />
          <div>
            <strong>
              {manual
                ? "Ready to try"
                : weekly
                  ? "Schedule checked"
                  : count
                    ? count +
                      (count === 1 ? " sample match" : " sample matches")
                    : "No matching work"}
            </strong>
            <p>
              {manual
                ? "These are the due dates if you run it today."
                : weekly
                  ? "This is what one run would do."
                  : count === 0
                    ? "Try a different event or remove a label filter."
                    : "This is what would happen for each match."}{" "}
              Nothing changed.
            </p>
          </div>
        </div>
      )}
      <div className={s.flowStart}>
        <Trigger size={14} aria-hidden />
        <strong>{manual ? "Private tasks" : triggerLabel(definition)}</strong>
      </div>
      {simulation && !weekly && count > 0 && (
        <div className={s.matches}>
          <p>
            Up to three examples
            {sampleWindow ? " from the past seven days" : ""}
          </p>
          {simulation.matches.map((match) => (
            <div key={match.key}>{match.title}</div>
          ))}
        </div>
      )}
      <ol>
        {definition.actions.map((a, i) => {
          const Icon =
            a.type === "REMIND" ? Bell : a.type === "LABEL" ? Tag : Circle;
          return (
            <li key={i}>
              <Icon size={14} aria-hidden />
              <span>
                {a.type === "LABEL" ? a.label : a.title.trim() || "Add a title"}
              </span>
              <small>
                {manual && preview
                  ? dueLabel(a.dueDays)
                  : describeAction(a, members, project)}
              </small>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function RuleEditor({
  definition,
  update,
  members,
  project,
  manual,
  enabled,
  participantError,
}: {
  definition: RuleDefinition;
  update: (d: RuleDefinition) => void;
  members: Member[];
  project: boolean;
  manual: boolean;
  enabled: boolean;
  participantError: string;
}) {
  const weekly = definition.trigger === "WEEKLY";
  const [showOptions, setShowOptions] = useState(false);
  const simple = manual && !enabled && !showOptions;
  const taskEvent = !weekly && definition.trigger !== "DRAWING_RELEASED";
  const hasLabel = definition.actions.some((a) => a.type === "LABEL");
  const setAction = (index: number, action: Action) =>
    update({
      ...definition,
      actions: definition.actions.map((a, i) => (i === index ? action : a)),
    });
  const newAction = (type: Action["type"]): Action =>
    type === "LABEL"
      ? { type, label: "Needs attention", title: "Add task label", dueDays: 0 }
      : { type, title: "", dueDays: 0 };
  const schedule = (
    <div className={s.fields}>
      <Field label="Day">
        <StudioSelect
          value={definition.weekday}
          onChange={(e) =>
            update({ ...definition, weekday: Number(e.target.value) })
          }
        >
          {[
            "Sunday",
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
          ].map((day, i) => (
            <option value={i} key={day}>
              {day}
            </option>
          ))}
        </StudioSelect>
      </Field>
      <Field label="Time (IST)">
        <StudioSelect
          value={definition.hour}
          onChange={(e) =>
            update({ ...definition, hour: Number(e.target.value) })
          }
        >
          {Array.from({ length: 24 }, (_, i) => (
            <option value={i} key={i}>
              {String(i).padStart(2, "0")}:00
            </option>
          ))}
        </StudioSelect>
      </Field>
    </div>
  );
  return (
    <>
      {manual && !enabled && showOptions && (
        <button
          type="button"
          className={s.link}
          onClick={() => setShowOptions(false)}
          aria-expanded
        >
          Hide event options
        </button>
      )}
      {!simple && (
        <div className={s.trigger}>
          <Field label="When">
            <StudioSelect
              value={definition.trigger}
              onChange={(e) => {
                const trigger = e.target.value as RuleDefinition["trigger"];
                update({
                  ...definition,
                  trigger,
                  condition:
                    trigger === "WEEKLY" || trigger === "DRAWING_RELEASED"
                      ? {}
                      : definition.condition,
                });
              }}
            >
              <option value="WEEKLY" disabled={hasLabel}>
                {project || enabled ? "Every week" : "Weekly routine"}
              </option>
              <option value="TASK_COMPLETED">A task is completed</option>
              <option value="DUE_SOON">A task is due in two days</option>
              <option value="OVERDUE">A task is overdue</option>
              {project && (
                <option value="DRAWING_RELEASED" disabled={hasLabel}>
                  A deliverable is released
                </option>
              )}
            </StudioSelect>
          </Field>
          {hasLabel && (
            <p>
              Change or remove the label action to use a different kind of
              event.
            </p>
          )}
          {weekly &&
            (manual && !enabled ? (
              <details>
                <summary>Weekly schedule · Off</summary>
                <p>
                  Save a preferred time for later. Only Run now creates these
                  tasks.
                </p>
                {schedule}
              </details>
            ) : (
              schedule
            ))}
          {taskEvent && (
            <Field label="Only tasks with label">
              <StudioSelect
                value={definition.condition.label || ""}
                onChange={(e) =>
                  update({
                    ...definition,
                    condition: e.target.value ? { label: e.target.value } : {},
                  })
                }
              >
                <option value="">Any label</option>
                {labels.map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </StudioSelect>
            </Field>
          )}
        </div>
      )}
      {definition.actions.map((a, i) => (
        <fieldset key={i} className={s.action}>
          <legend>
            {simple ? "Task" : "Action"} {i + 1}
          </legend>
          <div className={simple ? s.taskLine : s.fields}>
            {!simple && (
              <Field label="Action">
                <StudioSelect
                  value={a.type}
                  onChange={(e) => {
                    const type = e.target.value as Action["type"];
                    const next = newAction(type);
                    if (type !== "LABEL" && a.type !== "LABEL") {
                      next.title = a.title;
                      next.assigneeId = a.assigneeId;
                    }
                    setAction(i, next);
                  }}
                >
                  <option value="CREATE_TASK">Create a task</option>
                  <option value="REMIND">Send an internal reminder</option>
                  {taskEvent && <option value="LABEL">Add a task label</option>}
                </StudioSelect>
              </Field>
            )}
            {a.type === "LABEL" ? (
              <Field label="Label">
                <StudioSelect
                  value={a.label}
                  onChange={(e) =>
                    setAction(i, { ...a, label: e.target.value })
                  }
                >
                  {labels.map((label) => (
                    <option key={label}>{label}</option>
                  ))}
                </StudioSelect>
              </Field>
            ) : (
              <Field
                label={a.type === "REMIND" ? "Reminder text" : "Task title"}
              >
                <textarea
                  rows={1}
                  maxLength={300}
                  value={a.title}
                  placeholder={
                    a.type === "REMIND"
                      ? "Write a short reminder"
                      : "Name the task"
                  }
                  onChange={(e) =>
                    setAction(i, { ...a, title: e.target.value })
                  }
                />
              </Field>
            )}
            {project && a.type !== "LABEL" && (
              <Field label={a.type === "CREATE_TASK" ? "Assign to" : "Notify"}>
                <StudioSelect
                  value={a.assigneeId || ""}
                  onChange={(e) =>
                    setAction(i, {
                      ...a,
                      assigneeId: e.target.value || undefined,
                    })
                  }
                >
                  <option value="">
                    {a.type === "CREATE_TASK"
                      ? "Choose a person"
                      : "Task owner or rule author"}
                  </option>
                  {a.assigneeId &&
                    !members.some((m) => m.id === a.assigneeId) && (
                      <option value={a.assigneeId} disabled>
                        Check project member
                      </option>
                    )}
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </StudioSelect>
              </Field>
            )}
            {a.type === "CREATE_TASK" && (
              <Field label="Due in days">
                <input
                  type="number"
                  min={0}
                  max={90}
                  step={1}
                  value={Number.isFinite(a.dueDays) ? a.dueDays : ""}
                  onChange={(e) =>
                    setAction(i, { ...a, dueDays: e.target.valueAsNumber })
                  }
                />
              </Field>
            )}
          </div>
          <div className={s.taskFoot}>
            {a.type === "CREATE_TASK" && !project && (
              <span className={s.hint}>
                {manual
                  ? dueLabel(a.dueDays) + " if run today"
                  : "0 means the same day"}
              </span>
            )}
            {definition.actions.length > 1 && (
              <button
                type="button"
                className={s.remove}
                onClick={() =>
                  update({
                    ...definition,
                    actions: definition.actions.filter((_, j) => j !== i),
                  })
                }
                aria-label={
                  "Remove " + (simple ? "task " : "action ") + (i + 1)
                }
              >
                <X aria-hidden size={14} />
                Remove
              </button>
            )}
          </div>
        </fieldset>
      ))}
      {participantError && (
        <p role="alert" className={s.hint}>
          {participantError}
        </p>
      )}
      {definition.actions.length < 3 && (
        <Button
          secondary
          type="button"
          className={s.add}
          onClick={() =>
            update({
              ...definition,
              actions: [
                ...definition.actions,
                newAction(manual || project ? "CREATE_TASK" : "REMIND"),
              ],
            })
          }
        >
          <Plus size={15} aria-hidden />
          {simple ? "Add task" : "Add action"}
        </Button>
      )}
      {simple && (
        <button
          type="button"
          className={s.link}
          onClick={() => setShowOptions(true)}
          aria-expanded={false}
        >
          Show event and reminder options
        </button>
      )}
      {!manual && !enabled && (
        <p className={s.modeInfo}>
          <Eye size={16} aria-hidden />
          {project
            ? "Save for team review. Scheduling is off, so this rule can only be tested."
            : "Save and test this draft. To use Run now, choose Weekly routine and make every action a task."}
        </p>
      )}
    </>
  );
}
