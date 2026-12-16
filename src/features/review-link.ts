"use client";

import { useEffect, useRef, useState } from "react";

/** A link can point at a returned record. It cannot grant access or submit a decision. */
export function useReviewLink<T extends { id: string }>(
  param: "quote" | "item",
  items: T[],
  loading: boolean,
) {
  const [requested, setRequested] = useState<string | null>(null);
  const target = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  useEffect(() => {
    setRequested(new URLSearchParams(window.location.search).get(param));
  }, [param]);
  const found = items.some((item) => item.id === requested);
  useEffect(() => {
    if (!loading && found && target.current && !focused.current) {
      focused.current = true;
      target.current.focus({ preventScroll: true });
      target.current.scrollIntoView({ block: "center" });
    }
  }, [loading, found]);
  return {
    rows: requested ? items.filter((item) => item.id === requested) : items,
    expand:
      requested && (!found || items.length > 1)
        ? () => setRequested(null)
        : null,
    missing: !!requested && !loading && !found,
    props: (id: string) =>
      id === requested
        ? {
            ref: target,
            tabIndex: -1,
            role: "region",
            "aria-label": "Opened from your project",
            style: {
              borderRadius: "14px",
              outline: "2px solid var(--studio-teal)",
              outlineOffset: "2px",
              scrollMargin: "32px",
            },
          }
        : {},
  };
}
