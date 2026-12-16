import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { setupMigratedTestDb } from "../test-db";
import { GET } from "@/app/api/projects/[id]/participants/route";
import { POST } from "@/app/api/people/route";
import { POST as manage } from "@/app/api/invitations/[id]/route";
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
  binding: undefined as {fetch: ReturnType<typeof vi.fn>} | undefined,
  db: undefined as Awaited<ReturnType<typeof setupMigratedTestDb>> | undefined,
}));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: async () => ({ env: {
    DB: state.db,
    APP_ENV: "staging",
    APP_ORIGIN: "https://studio-merveille-web-staging.rhelo-bible.workers.dev",
    STUDIO_ADMISSION: state.binding,
  } }),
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
  state.binding = undefined;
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

const studioOrigin = "https://studio-merveille-web-staging.rhelo-bible.workers.dev";
function change(id: string, action: string, origin = studioOrigin) {
  return manage(new Request(studioOrigin + "/api/invitations/" + id, {
    method: "POST",
    headers: { origin, "cf-access-jwt-assertion": "fixture", cookie: "private=never-forward" },
    body: JSON.stringify({ action }),
  }), { params: Promise.resolve({ id }) });
}

it("only trusts a verified admission for this invitation and keeps its link on retry", async () => {
  const { invitationId, expiresAt } = await (await invite()).json();
  const db = state.db!;
  const row = () => db.prepare("SELECT token,admission_status FROM invitations WHERE id=?")
    .bind(invitationId).first<{token:string; admission_status:string}>();
  const original = await row();
  const service = vi.fn(async () => Response.json({status:"READY",processed:1}));
  state.binding = {fetch: service};
  const refresh = () => change(invitationId, "REFRESH_ACCESS");
  expect((await change(invitationId, "READY")).ok).toBe(false);
  await change(invitationId, "REFRESH_ACCESS", "https://other.invalid");
  expect(service).not.toHaveBeenCalled();
  expect((await (await refresh()).json()).admissionStatus).toBe("RETRY");
  expect(service).toHaveBeenCalledWith(
    "https://merveille-web-staging.rhelo-bible.workers.dev/api/people/admission",
    {method:"POST", redirect:"manual", signal:expect.anything(),
     headers:{origin:"https://merveille-web-staging.rhelo-bible.workers.dev","cf-access-jwt-assertion":"fixture"}},
  );
  expect(await row()).toEqual(original);
  await db.prepare("UPDATE invitations SET admission_status='READY' WHERE id=?").bind(invitationId).run();
  service.mockRejectedValueOnce(new Error("offline"));
  expect((await (await refresh()).json()).admissionStatus).toBe("RETRY");
  expect(await (await refresh()).json()).toEqual({
    invitationId, expiresAt, status:"PENDING", admissionStatus:"READY",
  });
  expect((await row())?.token).toBe(original?.token);
  await change(invitationId, "REVOKE");
  service.mockClear();
  expect((await refresh()).ok).toBe(false);
  expect(service).not.toHaveBeenCalled();
  const newReceipt = await (await change(invitationId, "REISSUE")).json();
  expect(newReceipt.invitationId).toBe(invitationId);
  expect(newReceipt.expiresAt).toBeGreaterThan(expiresAt);
  expect(newReceipt.admissionStatus).toBe("RETRY");
  expect((await row())?.token).not.toBe(original?.token);
  const jobs = await db.prepare("SELECT desired_state FROM access_admission_jobs ORDER BY rowid").all();
  expect(jobs.results.map(r=>r.desired_state)).toEqual(["ALLOW","REVOKE","ALLOW"]);
});

it("rejects stale or non-admin refresh attempts before contacting the policy service", async () => {
  const { invitationId } = await (await invite()).json();
  const service = vi.fn();
  state.binding = {fetch:service};
  state.principal.roles = ["OWNER"];
  expect((await change(invitationId, "REFRESH_ACCESS")).status).toBe(403);
  state.principal.roles = ["ADMIN"];
  await state.db!.prepare("UPDATE invitations SET expires_at=1 WHERE id=?").bind(invitationId).run();
  expect((await change(invitationId, "REFRESH_ACCESS")).ok).toBe(false);
  await state.db!.prepare("UPDATE invitations SET status='ACCEPTED' WHERE id=?").bind(invitationId).run();
  expect((await change(invitationId, "REISSUE")).ok).toBe(false);
  expect(service).not.toHaveBeenCalled();
});
