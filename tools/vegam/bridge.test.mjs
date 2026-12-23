import { describe, it, expect, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { NextRequest } from "next/server";
import { setupMigratedTestDb } from "../../tests/test-db";
import * as leads from "@/app/api/leads/route";
import * as tasks from "@/app/api/my-tasks/route";
import * as task from "@/app/api/tasks/[id]/route";
import * as projects from "@/app/api/projects/route";
import * as project from "@/app/api/projects/[id]/route";
import * as projectTasks from "@/app/api/projects/[id]/tasks/route";
import * as session from "@/app/api/session/route";
import { conversation } from "./mcp.mjs";
import { origin, workspace } from "./workspace.mjs";

// Invoke actual handlers and migrated SQLite. Only this test replaces the
// external Access and Worker edges with an isolated, fictional account.
let db;
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: { DB: db } }) }));
vi.mock("@/shared/studio-delivery", () => ({ directDelivery: true }));
vi.mock("@/server/auth/session", async importActual => {
  const { loadPrincipalById } = await importActual();
  return { getSessionPrincipal: () => loadPrincipalById("tester", db) };
});

const authorize = async () => "fixture";
async function send(url, options) {
  const req = new NextRequest(url, options);
  expect(req.nextUrl.origin).toBe(origin);
  expect(req.headers.get("cf-access-token")).toBe("fixture");
  expect(req.headers.has("cf-access-jwt-assertion")).toBe(false);
  if (req.method === "POST") expect(req.headers.get("origin")).toBe(origin);
  expect(options.redirect).toBe("manual");
  const [, , name, id, child] = req.nextUrl.pathname.split("/");
  const route = name === "projects" && id ? (child ? projectTasks : project) :
    { leads, projects, session, tasks: task, "my-tasks": tasks }[name];
  return route[req.method](req, { params: Promise.resolve({ id }) });
}

function protocol(client) {
  const handle = conversation(client);
  return (method, params, id) => handle(JSON.stringify({ jsonrpc: "2.0", id, method, params }));
}

describe("vegam CLI and local MCP", () => {
  it("can discover tools via real stdin and stdout with no cloudflared or credentials", () => {
    const cli = (...args) => spawnSync(process.execPath, ["tools/vegam/index.mjs", ...args], {
      encoding: "utf8", env: { PATH: "" },
      input: [
        "bad",
        '{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-11-25"}}',
        '{"jsonrpc":"2.0","method":"notifications/initialized"}',
        '{"jsonrpc":"2.0","id":"tools","method":"tools/list"}',
        '{"jsonrpc":"2.0","id":2,"method":"ping"}',
      ].join("\n") + "\n",
    });
    const proc = cli("mcp");
    expect(proc.status).toBe(0);
    expect(proc.stderr).toBe("");
    const rows = proc.stdout.trim().split("\n").map(row => JSON.parse(row));
    expect(rows).toHaveLength(4);
    expect(rows[0].error.code).toBe(-32700);
    expect(rows[1].result.protocolVersion).toBe("2025-11-25");
    expect(rows[2].id).toBe("tools");
    expect(rows[2].result.tools).toEqual(JSON.parse(cli("tools").stdout));
    expect(rows[2].result.tools.every(tool => tool.annotations.readOnlyHint)).toBe(true);
    expect(rows[3].result).toEqual({});
    expect(cli("create_task", "{}").status).toBe(1);
  });

  it("does not execute early requests, notifications, or disabled tools", async () => {
    const authorize = vi.fn();
    const rpc = protocol(workspace({ authorize }));
    const call = { name: "list_leads" };
    expect((await rpc("tools/call", call, 1)).error.code).toBe(-32002);
    await rpc("initialize", { protocolVersion: "2025-06-18" }, 2);
    await rpc("notifications/initialized");
    expect(await rpc("tools/call", call)).toBeUndefined();
    expect((await rpc("tools/call", { name: "create_lead", write: true }, 3)).error.code).toBe(-32602);
    expect(authorize).not.toHaveBeenCalled();
  });

  it("rejects unrecognized fields, path injection, invalid dates and missing write guards before accessing a session", async () => {
    const authorize = vi.fn();
    const client = workspace({ authorize, write: true });
    for (const [command, payload] of [
      ["get_task", { taskId: "../people" }],
      ["get_project", { projectId: "a?url=https://example.invalid" }],
      ["list_projects", { origin: "https://example.invalid" }],
      ["list_leads", { limit: 500 }],
      ["create_task", { title: "Needs a key" }],
      ["create_task", { title: "a", requestKey: crypto.randomUUID(), dueDate: "2027-02-29" }],
      ["create_lead", { name: "b", requirement: "c", requestKey: crypto.randomUUID(), action: "trash" }],
      ["complete_task", { taskId: "abc", expectedRevision: 0 }],
      ["toString", {}],
    ]) await expect(client.call(command, payload)).rejects.toThrow();
    expect(authorize).not.toHaveBeenCalled();
  });

  it("does not follow login redirects, surface raw errors or reissue failed requests", async () => {
    for (const send of [
      vi.fn(async () => Response.redirect("https://example.invalid/private")),
      vi.fn(async () => new Response("private", { status: 403 })),
      vi.fn(async () => { throw Error("private"); }),
    ]) {
      const rpc = protocol(workspace({ authorize, send, write: true }));
      await rpc("initialize", { protocolVersion: "2025-11-25" }, 1);
      await rpc("notifications/initialized");
      const { result } = await rpc("tools/call", { name: "list_leads", arguments: { query: "a&format=csv" } }, 2);
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result)).not.toContain("private");
      expect(send).toHaveBeenCalledOnce();
      expect(send.mock.calls[0][0]).toBe(origin + "/api/leads?q=a%26format%3Dcsv");
      expect(send.mock.calls[0][1].redirect).toBe("manual");
    }
  });

  it("uses the application routes for scoped reads, replay-safe creates, manager checks and current revisions", async () => {
    db = await setupMigratedTestDb();
    await db.exec(`
      INSERT INTO users(id,email,display_name,status,created_at)
        VALUES('tester','tester@example.invalid','Tester','ACTIVE',1);
      INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at)
        VALUES('t','org_merveille_main','tester',1,1);
      INSERT INTO role_assignments(id,org_id,user_id,role,scope,granted_at)
        VALUES('a','org_merveille_main','tester','ADMIN','GLOBAL',1);
    `);
    const client = workspace({ authorize, send, write: true });
    const rpc = protocol(client);
    await rpc("initialize", { protocolVersion: "2025-11-25" }, 1);
    await rpc("notifications/initialized");
    expect(await client.call("whoami")).toEqual({ id: "tester", name: "Tester" });
    const prospect = { requestKey: crypto.randomUUID(), name: "Orchard", requirement: "Demo",
      email: "example@example.invalid", stage: "DISCUSSION", nextAction: "Arrange demo", nextActionDate: "2027-03-21" };
    const { result } = await rpc("tools/call", { name: "create_lead", arguments: prospect }, 2);
    expect(JSON.parse(result.content[0].text)).toEqual(await client.call("create_lead", prospect));
    const pipeline = await client.call("list_leads", { query: "Orchard", stage: "DISCUSSION" });
    expect(pipeline.total).toBe(1);
    expect(pipeline.items[0].next_action_text).toBe("Arrange demo");
    expect(JSON.stringify(pipeline)).not.toContain("@");
    const draft = { requestKey: crypto.randomUUID(), name: "Spring" };
    const { projectId } = await client.call("create_project_draft", draft);
    expect((await client.call("create_project_draft", draft)).replayed).toBe(true);
    expect((await client.call("list_projects")).items[0].name).toBe("Spring");
    expect((await client.call("get_project", { projectId })).project.status).toBe("DRAFT");
    const personal = { requestKey: crypto.randomUUID(), title: "Plan", dueDate: "2027-03-21" };
    const self = await client.call("create_task", personal);
    expect((await client.call("create_task", personal)).id).toBe(self.id);
    expect((await client.call("list_tasks")).items[0].scope).toBe("PERSONAL");
    const { id: taskId } = await client.call("create_task", {
      projectId, title: "Draw", requestKey: crypto.randomUUID(), proposedAssigneeId: "tester", dueDate: "2027-03-21",
    });
    const [first] = (await client.call("list_project_tasks", { projectId })).items;
    expect(first).toMatchObject({ id: taskId, status: "TODO", effective_due_date: "2027-03-21" });
    await client.call("start_task", { taskId, expectedRevision: first.revision });
    const { task } = await client.call("get_task", { taskId });
    expect(task.status).toBe("IN_PROGRESS");
    await expect(client.call("complete_task", { taskId, expectedRevision: first.revision })).rejects.toThrow("409");
    expect((await client.call("complete_task", { taskId, expectedRevision: task.revision })).status).toBe("COMPLETED");
    await db.exec("UPDATE role_assignments SET revoked_at=2 WHERE id='a'");
    await expect(client.call("list_leads")).rejects.toThrow("403");
    await expect(client.call("create_project_draft", draft)).rejects.toThrow("403");
    await db.exec("UPDATE users SET status='DISABLED' WHERE id='tester'");
    await expect(client.call("list_tasks")).rejects.toThrow(/login/);
  });
});
