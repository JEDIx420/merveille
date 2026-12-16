import type { ReactNode } from "react";
import styles from "./work-dial.module.css";

type Segment<Key extends string> = { key: Key; count: number; color: string };

/** Chart paired with accessible labels and controls. A proportional gap keeps small segments visible. */
export function WorkDial<Key extends string>({
  segments,
  active,
  children,
  select,
}: {
  segments: Segment<Key>[];
  select?: (key: Key) => void;
  active?: string;
  children: ReactNode;
}) {
  const filled = segments.filter((section) => section.count > 0);
  const total = filled.reduce((n, section) => n + section.count, 0);
  let offset = 0;
  return (
    <div className={styles.dial}>
      <svg aria-hidden="true" focusable="false" viewBox="0 0 120 120" fill="none" strokeWidth="9">
        <circle
          cx="60"
          cy="60"
          r="58"
          stroke="var(--ui-text-muted)"
          strokeWidth="3"
          strokeOpacity=".45"
          pathLength="60"
          strokeDasharray=".11 .89"
        />
        <circle cx="60" cy="60" r="48" stroke="var(--ui-divider)" />
        <g transform="rotate(-90 60 60)">
          {filled.map(({ key, count, color }) => {
            const portion = (count / total) * 100;
            const gap = filled.length > 1 ? Math.min(1.2, portion * 0.09) : 0;
            const start = offset;
            offset += portion;
            return (
              <circle
                key={key}
                onClick={select ? () => select(key) : undefined}
                style={select ? { cursor: "pointer" } : undefined}
                cx="60"
                cy="60"
                r="48"
                pathLength="100"
                stroke={color}
                opacity={active && active !== key ? 0.25 : 1}
                strokeDashoffset={-start - gap / 2}
                strokeDasharray={`${portion - gap} ${100 - portion + gap}`}
              />
            );
          })}
        </g>
      </svg>
      <div>{children}</div>
    </div>
  );
}
