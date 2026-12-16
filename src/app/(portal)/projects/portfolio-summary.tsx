import { useState } from "react";
import {
  ChevronDown,
  CalendarClock,
  CalendarOff,
  CircleCheck,
  ClockAlert,
  FolderOpen,
  DraftingCompass,
} from "lucide-react";
import {
  portfolioLabels,
  type PortfolioFilter,
  type portfolioOverview,
} from "@/shared/portfolio-overview";
import styles from "./portfolio-summary.module.css";

const icons = {
  ALL: FolderOpen,
  LATE: ClockAlert,
  WEEK: CalendarClock,
  UNDATED: CalendarOff,
  CLEAR: CircleCheck,
  DRAFT: DraftingCompass,
};

export function PortfolioSummary({
  summary,
  totals,
  active,
  select,
}: {
  summary: ReturnType<typeof portfolioOverview>;
  totals: Pick<ReturnType<typeof portfolioOverview>, "completed" | "total">;
  active: PortfolioFilter;
  select: (key: PortfolioFilter) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { buckets, team } = summary;
  const { completed, total } = totals;
  return (
    <section className={styles.summary} aria-label="Portfolio overview" data-tour="portfolio-summary" data-expanded={expanded}>
      <button className={styles.disclosure} aria-controls="portfolio-totals" type="button"
        aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <FolderOpen size={19} aria-hidden />
        <span>{active === "ALL" ? "Team portfolio" : portfolioLabels[active]}</span>
        <strong>{buckets[active].size}</strong>
        <ChevronDown size={17} aria-hidden />
      </button>
      <div className={styles.heading}>
        <h2>Team portfolio</h2>
        {total > 0 && (
          <div className={styles.progress}>
            <span>
              {completed} of {total} tasks complete
            </span>
            <progress aria-label="Team task completion" value={completed} max={total} />
          </div>
        )}
      </div>
      <div
        id="portfolio-totals"
        className={styles.buttons}
        role="group"
        aria-label="Filter projects by next deadline or setup"
      >
        {(Object.keys(portfolioLabels) as PortfolioFilter[]).map((key) => {
          const Icon = icons[key];
          const count = buckets[key].size;
          return (
            <button
              type="button"
              key={key}
              data-view={key}
              disabled={key !== "ALL" && key !== active && count === 0}
              aria-pressed={key === active}
              onClick={() => select(key === active ? "ALL" : key)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{portfolioLabels[key]}</span>
              <strong>{count}</strong>
            </button>
          );
        })}
      </div>
      {team !== buckets.ALL.size && (
        <p>Task counts exclude archived projects and projects you view as a guest.</p>
      )}
    </section>
  );
}
