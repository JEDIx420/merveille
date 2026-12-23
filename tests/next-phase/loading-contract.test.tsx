import brand from "../../brand/identity.json";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Skeleton, WorkspaceSkeleton } from "../../src/components/ui/skeleton";

describe("honest accessible loading scaffolds", () => {
  it("announces one loading status and hides decorative chart shapes", () => {
    const html = renderToStaticMarkup(<Skeleton variant="chart" label="Loading progress…" />);
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Loading progress…"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain("% complete");
  });
  it("session scaffolding contains only original brand, no identity or actionable permission UI", () => {
    const html = renderToStaticMarkup(<WorkspaceSkeleton />);
    expect(html.replace(/<[^>]*>/g, "")).toContain(brand.name);
    expect(html).toContain("/app/symbol.svg");
    expect(html).not.toMatch(/<a\b|<button\b|<input\b|Sign out|@|Initial administrator/);
    expect(html).toContain('aria-label="Opening your workspace…"');
  });
});
