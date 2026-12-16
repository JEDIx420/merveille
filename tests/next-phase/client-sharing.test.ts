import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { setupMigratedTestDb } from "../test-db";
import { GET } from "@/app/api/projects/[id]/participants/route";
import { POST } from "@/app/api/people/route";
import {
  projectClients,
  projectOverviewUrl,
  clientInvitation,
} from "@/shared/client-sharing";

const state = vi.hoisted(() => ({
  principal: {
    id: "admin",
    orgId: "org_merveille_main",
    roles: ["ADMIN"],
    projectMemberships: [] as { projectId: string; roles: string[] }[],
  },
  db: undefined as Awaited<ReturnType<typeof setupMigratedTestDb>> | undefined,
}));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: async () => ({ env: { DB: state.db } }),
}));
vi.mock("@/server/auth/session", () => ({
  getSessionPrincipal: async () => ({ principal: state.principal }),
}));
vi.mock("@/server/auth/admission", () => ({
  reconcileAccessAdmission: async () => ({ status: "PENDING_SETUP" }),
}));

const id = "courtyard";
const org = state.principal.orgId;
const roster = () =>
  GET(new Request("http://localhost/api/projects/courtyard/participants"), {
    params: Promise.resolve({ id }),
  });
const invite = () =>
  POST(
    new NextRequest("http://localhost/api/people", {
      method: "POST",
      body: JSON.stringify(
        clientInvitation(id, " Another client ", " person@example.invalid "),
      ),
    }),
  );

beforeEach(async () => {
  const db = (state.db = await setupMigratedTestDb());
  state.principal = {
    id: "admin",
    orgId: org,
    roles: ["ADMIN"],
    projectMemberships: [],
  };
  await db
    .prepare(
      "INSERT INTO projects(id,org_id,code,name,status,created_at) VALUES(?,?,'A05','House','DRAFT',1)",
    )
    .bind(id, org)
    .run();
  for (const [name, role] of [
    ["admin", "ADMIN"],
    ["main", "MAIN_CLIENT"],
    ["rep", "CLIENT_REP"],
    ["inactive", "CLIENT_REP"],
    ["manager", "MANAGER"],
    ["consultant", "CONSULTANT"],
  ]) {
    await db
      .prepare(
        "INSERT INTO users(id,email,display_name,status,created_at) VALUES(?,?,?,'ACTIVE',1)",
      )
      .bind(name, name + "@example.invalid", name)
      .run();
    await db
      .prepare(
        "INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES(?,?,?,?,1)",
      )
      .bind(name, org, name, Number(name !== "inactive"))
      .run();
    if (role !== "ADMIN")
      await db
        .prepare(
          "INSERT INTO project_memberships(id,org_id,project_id,user_id,project_role,is_active,assigned_at) VALUES(?,?,?,?,?,1,1)",
        )
        .bind(name, org, id, name, role)
        .run();
  }
  await db
    .prepare(
      "INSERT INTO role_assignments(id,org_id,user_id,role,scope,granted_at) VALUES('admin',?,'admin','ADMIN','GLOBAL',1)",
    )
    .bind(org)
    .run();
});

it("offers a canonical signed-in destination and only active clients from the authorized roster", async () => {
  expect(
    projectOverviewUrl(
      "https://studio.example.invalid/projects/secret?private=1#notes",
      id,
    ),
  ).toBe("https://studio.example.invalid/projects/courtyard/overview");
  const response = await roster();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const clients = projectClients((await response.json()).participants);
  expect(clients.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
    { id: "main", name: "main", role: "Main client" },
    { id: "rep", name: "rep", role: "Client representative" },
  ]);
  state.principal = {
    id: "main",
    orgId: org,
    roles: [],
    projectMemberships: [{ projectId: id, roles: ["MAIN_CLIENT"] }],
  };
  expect((await roster()).status).toBe(403);
  state.principal.projectMemberships = [
    { projectId: "other", roles: ["MANAGER"] },
  ];
  expect((await roster()).status).toBe(403);
});

it("limits the administrator invitation on a draft project and preserves manual delivery", async () => {
  const response = await invite();
  expect(response.status).toBe(201);
  const result = await response.json();
  expect(result.deliveryStatus).toBe("COPY_LINK");
  expect(result.admissionStatus).toBe("PENDING_SETUP");
  expect(result.invitationUrl).toMatch(/^\/invite\/accept#token=[a-f0-9]{64}$/);
  const row = await state
    .db!.prepare(
      "SELECT grants_json FROM invitations WHERE status='PENDING' AND email='person@example.invalid'",
    )
    .first<{ grants_json: string }>();
  expect(JSON.parse(row!.grants_json)).toEqual({
    roles: [],
    projects: [
      {
        projectId: id,
        roles: ["CLIENT_REP"],
        contractualAuthority: false,
        financeAccess: false,
        financeAuthor: false,
        invoiceIssue: false,
      },
    ],
  });
  state.principal = {
    id: "manager",
    orgId: org,
    roles: [],
    projectMemberships: [{ projectId: id, roles: ["MANAGER"] }],
  };
  expect((await roster()).status).toBe(200);
  expect((await invite()).status).toBe(403);
});
