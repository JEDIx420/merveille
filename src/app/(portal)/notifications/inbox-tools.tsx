import * as Popover from "@radix-ui/react-popover";
import { Check, ListFilter, X } from "lucide-react";
import { useEffect, useState } from "react";
import { StudioSelect } from "@/components/workspace/view-controls";
import type { InboxNotification } from "@/shared/inbox";
import { Pavilion } from "../overview/pavilion";
import styles from "./inbox.module.css";

export const labels = {
  OVERDUE: "Overdue",
  TODAY: "Due today",
  REVIEW: "Review needed",
  INFO: "Update",
};
export type Urgency = keyof typeof labels;
export type Order = "latest" | "oldest" | "priority";
const rank = { OVERDUE: 0, TODAY: 1, REVIEW: 2, INFO: 3 };
export function orderUpdates(
  a: InboxNotification,
  b: InboxNotification,
  order: Order,
) {
  if (order === "oldest") return a.created_at - b.created_at;
  if (order === "priority") {
    const difference =
      rank[a.context?.urgency || "INFO"] - rank[b.context?.urgency || "INFO"];
    if (difference) return difference;
  }
  return b.created_at - a.created_at;
}

// Only opaque references live on this device. Render exclusively from the current server response.
function reference(n: InboxNotification) {
  return JSON.stringify(
    n.source_entity_id && n.source_entity_type
      ? [n.source_entity_type, n.source_entity_id]
      : [n.id],
  );
}
export function useBookmarks(scope: string) {
  const key = "merveille:inbox:v1:" + scope;
  const [record, setRecord] = useState({ key: "", ids: new Set<string>() });
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    function sync() {
      try {
        const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
        if (Array.isArray(value))
          setRecord({
            key,
            ids: new Set(value.filter((id) => typeof id === "string")),
          });
        setTemporary(false);
      } catch {
        setTemporary(true);
      }
    }
    sync();
    const changed = (e: StorageEvent) => {
      if (!e.key || e.key === key) sync();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [key]);
  function saved(n: InboxNotification) {
    return record.key === key && record.ids.has(reference(n));
  }
  function toggle(n: InboxNotification) {
    const ids = new Set(record.key === key ? record.ids : []);
    if (saved(n)) ids.delete(reference(n));
    else ids.add(reference(n));
    setRecord({ key, ids });
    try {
      localStorage.setItem(key, JSON.stringify(Array.from(ids)));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }
  return { saved, toggle, temporary };
}

export function InboxFilters({
  project,
  projects,
  setProject,
  urgency,
  setUrgency,
  order,
  setOrder,
  reset,
}: {
  project: string;
  projects: string[];
  setProject: (value: string) => void;
  urgency: Urgency | "";
  setUrgency: (value: Urgency | "") => void;
  order: Order;
  setOrder: (value: Order) => void;
  reset: () => void;
}) {
  const count =
    Number(!!urgency) + Number(!!project) + Number(order !== "latest");
  return (
    <Popover.Root>
      <Popover.Trigger
        className={styles.filterButton}
        aria-label="Filter Inbox"
        data-active={!!count}
      >
        <ListFilter size={16} aria-hidden /> <span>Filter</span>
        {!!count && <b>{count}</b>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={styles.popover}
          align="end"
          sideOffset={8}
          collisionPadding={10}
          aria-label="Filter updates"
        >
          <div>
            <strong>Filter updates</strong>
            <Popover.Close aria-label="Close filters">
              <X size={16} />
            </Popover.Close>
          </div>
          <div role="group" aria-label="Type of update">
            {(["", ...Object.keys(labels)] as (Urgency | "")[]).map((type) => (
              <button
                type="button"
                aria-pressed={type === urgency}
                key={type}
                onClick={() => setUrgency(type)}
              >
                {type ? labels[type] : "All types"}
                {type === urgency && <Check size={15} aria-hidden />}
              </button>
            ))}
          </div>
          <StudioSelect
            caption="Project"
            aria-label="Inbox project"
            value={project}
            onChange={(e) => setProject(e.target.value)}
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p}>{p}</option>
            ))}
            {project && !projects.includes(project) && (
              <option>{project}</option>
            )}
          </StudioSelect>
          <StudioSelect
            caption="Order"
            aria-label="Order updates"
            value={order}
            onChange={(e) => setOrder(e.target.value as Order)}
          >
            <option value="latest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="priority">Urgent first</option>
          </StudioSelect>
          <div>
            <button type="button" onClick={reset} disabled={!count}>
              Reset filters
            </button>
            <Popover.Close className="btn-primary">Done</Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// A sealed envelope on the studio drafting grid.
export function ClearDesk() {
  return (
    <svg
      className={styles.art}
      viewBox="0 0 240 146"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <defs>
        <pattern
          id="draftGrid"
          x="0"
          y="0"
          width="10"
          height="10"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="5" cy="5" r=".8" fill="currentColor" opacity=".42" />
        </pattern>
        <linearGradient id="paper" x2=".85" y2="1">
          <stop stopColor="var(--ui-surface-raised)" />
          <stop offset="1" stopColor="var(--ui-surface)" />
        </linearGradient>
      </defs>
      <rect
        x="14"
        y="20"
        width="210"
        height="100"
        rx="45"
        fill="url(#draftGrid)"
      />
      <g stroke="currentColor" strokeWidth=".75" opacity=".55">
        <path
          d="M23 115h195M38 121h50m78 0h28M69 26v104M170 23v107M39 56h155"
          strokeDasharray="3 4"
        />
        <path d="M62 115h116M70 111l-4 8m106-8-4 8" />
      </g>
      <g stroke="currentColor" strokeWidth="1.6">
        <path
          fill="var(--ui-surface-subtle)"
          d="M69 57l45-33q6-5 12 0l44 33v55H69Z"
        />
        <g transform="rotate(-10 116 68)">
          <rect
            x="84"
            y="27"
            width="74"
            height="69"
            rx="5"
            fill="url(#paper)"
          />
          <path d="M96 43h25m-25 8h49m-49 8h43m-43 8h33" opacity=".7" />
          <path d="M138 37v7m-3-3h6" stroke="var(--ui-warning)" />
        </g>
        <path
          fill="url(#paper)"
          d="M69 57l51 32 50-32v49q0 9-9 9H78q-9 0-9-9Z"
        />
        <path
          fill="var(--ui-surface-subtle)"
          d="M71 111l43-31q6-4 12 0l42 31q-2 4-8 4H79q-6 0-8-4Z"
        />
        <path d="M75 106l31-22m29 0 30 22" opacity=".4" />
      </g>
      <circle
        cx="164"
        cy="103"
        r="19"
        fill="var(--studio-teal)"
        stroke="var(--ui-surface)"
        strokeWidth="4"
      />
      <path d="M156 103l5 5 11-12" stroke="var(--ui-surface)" strokeWidth="3" />
      <path
        d="M45 56q0-10-9-10 9 0 9-10 0 10 9 10-9 0-9 10Zm147-15q0-8-7-8 7 0 7-8 0 8 7 8-7 0-7 8Z"
        stroke="var(--studio-teal)"
        strokeWidth="1.5"
      />
      <path
        d="M51 88h9m-4.5-4.5v9M189 65h10m-5-5v10"
        stroke="var(--ui-warning)"
        strokeWidth="2"
      />
    </svg>
  );
}

// An architectural print peeking out of an envelope on small screens.
export function StudioPost() {
  return (
    <svg
      viewBox="0 0 240 192"
      aria-hidden="true"
      className={styles.post}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <clipPath id="studio-print">
          <rect x="8" y="8" width="144" height="78" rx="3" />
        </clipPath>
        <linearGradient id="studio-fold" x1=".25" y1="0" x2=".75" y2="1">
          <stop stopColor="#bbefdb" />
          <stop offset="1" stopColor="#80cbb7" />
        </linearGradient>
      </defs>
      <ellipse cx="120" cy="174" rx="74" ry="5" fill="#0b302d" opacity=".16" />
      <g stroke="#173b37" strokeWidth="1.5">
        <path d="M38 84l75-55q7-5 14 0l75 55v70q0 10-10 10H48q-10 0-10-10Z" fill="#41756d" />
        <g className={styles.print}>
          <g transform="translate(32 23) rotate(-8 80 50)">
            <rect width="160" height="112" rx="8" fill="#fff9e9" />
            <g clipPath="url(#studio-print)" stroke="none">
              <rect x="8" y="8" width="144" height="78" fill="#c9e6f0" />
              <Pavilion postcard />
            </g>
          </g>
        </g>
        <path d="m38 84 82 48 82-48v70q0 10-10 10H48q-10 0-10-10Z" fill="#6db5a4" />
        <path d="m39 159 74-49q7-5 14 0l74 49q-2 5-9 5H48q-7 0-9-5Z" fill="url(#studio-fold)" />
        <g className={styles.seal}>
          <circle cx="120" cy="125" r="18" fill="#ffd484" />
          <path d="m112 125 6 6 10-12" strokeWidth="3.4" />
        </g>
      </g>
      <g className={styles.stars}>
        <path d="M6 43q11 0 11-13 0 13 11 13-11 0-11 13 0-13-11-13ZM203 57q11 0 11-13 0 13 11 13-11 0-11 13 0-13-11-13Z" fill="var(--ui-warning)" />
        <path d="M213 96h11m-5.5-5.5v11M17 117h10m-5-5v10" stroke="var(--studio-teal)" strokeWidth="2" />
      </g>
    </svg>
  );
}
