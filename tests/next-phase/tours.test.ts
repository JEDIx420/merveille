import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import type { UserPrincipal } from "@/server/auth/principal";
import { chapterFor, tourRoutes } from "@/features/guides/tours";
import { helpArticles } from "@/shared/help";

const full: UserPrincipal = {
  id: "fictional",
  orgId: "studio",
  email: "sample@example.invalid",
  name: "Sample",
  role: "ADMIN",
  roles: ["OWNER", "ADMIN"],
  projectMemberships: [{ projectId: "test", roles: ["CONSULTANT", "MANAGER"] }],
};
const pages = readdirSync("src/app/(portal)", {
  recursive: true,
  encoding: "utf8",
})
  .filter((path) => path.endsWith("/page.tsx"))
  .map((path) => "/" + path.replace("/page.tsx", "").replace("[id]", "test"));

it.each(pages)(
  "has a page-specific walkthrough and a valid written guide for %s",
  (path) => {
    const chapter = chapterFor(path, full);
    expect(["Workspace", "Workspace access"]).not.toContain(chapter.title);
    expect(chapter.steps.length).toBeGreaterThanOrEqual(2);
    expect(helpArticles.some((a) => a.id === chapter.guide)).toBe(true);
    const titles = chapter.steps.map(([, title]) => title);
    expect(new Set(titles).size).toEqual(titles.length);
  },
);
it("keeps client and team lessons separate across project memberships", () => {
  const client: UserPrincipal = {
    ...full,
    role: "CLIENT_REP",
    roles: [],
    projectMemberships: [{ projectId: "client", roles: ["CLIENT_REP"] }],
  };
  expect(tourRoutes(client)).not.toContain("/insights");
  expect(chapterFor("/performance", client).guide).toBe("access");
  expect(chapterFor("/people/test", client).guide).toBe("access");
  expect(chapterFor("/projects/client/overview", client).guide).toBe(
    "client-start",
  );
  client.projectMemberships.push({ projectId: "internal", roles: ["STAFF"] });
  expect(chapterFor("/projects/internal/tasks", client).guide).toBe(
    "assignment",
  );
  expect(chapterFor("/projects/client/tasks", client).guide).toBe("access");
  expect(chapterFor("/projects/client/overview", client).guide).toBe(
    "client-start",
  );
});
it("keeps administrator and owner lessons independent", () => {
  const admin: UserPrincipal = { ...full, roles: ["ADMIN"] };
  expect(tourRoutes(admin)).toContain("/people");
  expect(tourRoutes(admin)).not.toContain("/performance");
  expect(tourRoutes({ ...admin, roles: ["OWNER"] })).not.toContain("/people");
  expect(tourRoutes(full)).toContain("/performance");
});
