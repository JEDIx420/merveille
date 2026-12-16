import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { setupMigratedTestDb } from "../test-db";
import { NotificationService } from "@/server/notifications/service";
import { GET as inbox } from "@/app/api/notifications/route";
import { GET as news, POST as save } from "@/app/api/announcements/route";

const state = vi.hoisted(() => ({
  principal: { id: "test_recipient", orgId: "org_merveille_main", roles: ["ADMIN"], projectMemberships: [] },
  db: undefined as Awaited<ReturnType<typeof setupMigratedTestDb>> | undefined,
}));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: async () => ({ env: { DB: state.db } }),
}));
vi.mock("@/server/auth/session", () => ({
  getSessionPrincipal: async () => ({ principal: state.principal }),
}));

beforeEach(async () => {
  const db = (state.db = await setupMigratedTestDb());
  const { id, orgId } = state.principal;
  await db.batch([
    db
      .prepare(
        "INSERT INTO users(id,email,display_name,status,created_at) VALUES(?,'editor@example.invalid','Editor','ACTIVE',1)",
      )
      .bind(id),
    db
      .prepare(
        "INSERT INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES('editor',?,?,1,1)",
      )
      .bind(orgId, id),
    db
      .prepare(
        "INSERT INTO role_assignments(id,org_id,user_id,role,scope,granted_at) VALUES('editor',?,?,'ADMIN','GLOBAL',1)",
      )
      .bind(orgId, id),
  ]);
});
afterEach(() => vi.restoreAllMocks());

const feed = () => inbox(new NextRequest("http://localhost/api/notifications?view=inbox"));
const url = "http://localhost/api/announcements";
const submit = (body: unknown) => save(new NextRequest(url, { method: "POST", body: JSON.stringify(body) }));

describe("Inbox endpoints", () => {
  it("reads the daily feed independently of phone and delivery preferences", async () => {
    const prefs = vi.spyOn(NotificationService, "getPreferences").mockRejectedValue(new Error("Unavailable"));
    const response = await feed();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ ok: true, notifications: [] });
    expect(prefs).not.toHaveBeenCalled();
  });
  it("reports unavailable reads for retry without exposing internal errors or a false empty list", async () => {
    vi.spyOn(NotificationService, "listUserNotifications").mockRejectedValue(new Error("D1 internal error"));
    const response = await feed();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: expect.stringMatching(/^Inbox updates are temporarily unavailable/),
    });
  });
  it("preserves the team audience and retry key through the API, with no publisher grant for an admin", async () => {
    const draft = {
      title: "Office hours",
      bodyText: "Morning review",
      audienceType: "INTERNAL_TEAM",
      requestKey: "request-123",
    };
    expect((await submit({ ...draft, targetProjectIds: ["project"] })).status).toBe(422);
    const created = await submit(draft);
    expect(created.status).toBe(201);
    const { announcementId } = await created.json();
    const replay = await submit(draft);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ announcementId, replayed: true });
    expect((await submit({ action: "PUBLISH", announcementId })).status).toBe(403);
    const response = await news(new NextRequest(url));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await response.json()).announcements).toMatchObject([
      { id: announcementId, status: "DRAFT", audience_type: "INTERNAL_TEAM" },
    ]);
  });
});
