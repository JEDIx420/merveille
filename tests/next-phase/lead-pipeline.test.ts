import { describe, expect, it } from "vitest";
import type { UserPrincipal } from "@/server/auth/principal";
import { canViewLeadPipeline, isDeal, isUnlinkedWonDeal, pipelineStage } from "@/shared/lead-pipeline";
import { tourRoutes } from "@/features/guides/tours";

const user: UserPrincipal = {
  id: "test", name: "Test", email: "test@example.invalid", orgId: "test",
  role: "MANAGER", roles: [], projectMemberships: [],
};

describe("Private lead pipeline", () => {
  it("uses current intake and global grants independently of assigned projects", () => {
    for (const principal of [user, ...["MANAGER", "TEAM_MEMBER", "CONSULTANT", "CLIENT_REP", "MAIN_CLIENT"].map(
      (projectRole) => ({ ...user, projectMemberships: [{ projectId: "p", projectRole }] }),
    )]) {
      expect(canViewLeadPipeline(principal)).toBe(false);
      expect(tourRoutes(principal)).not.toContain("/enquiries");
    }
    const allowed: UserPrincipal[] = [
      { ...user, intakeAccess: true }, { ...user, roles: ["ADMIN"] }, { ...user, roles: ["OWNER"] },
    ];
    for (const principal of allowed) {
      expect(canViewLeadPipeline(principal)).toBe(true);
      expect(tourRoutes(principal)).toContain("/enquiries");
    }
    expect(canViewLeadPipeline(null)).toBe(false);
  });

  it("groups active negotiations and won work, including linked and converted historical leads", () => {
    for (const lead_stage of ["NEW", "CONTACTED", "DISCUSSION", "PROPOSAL", "WON", "LOST", "ON_HOLD"]) {
      const lead = { lead_stage, status: "OPEN" };
      expect(isDeal(lead)).toBe(["DISCUSSION", "PROPOSAL", "WON"].includes(lead_stage));
      expect(isUnlinkedWonDeal(lead)).toBe(lead_stage === "WON");
      for (const status of ["LOST", "DECLINED", "TRASHED", "ON_HOLD"]) {
        expect(isDeal({ lead_stage, status })).toBe(false);
        expect(isUnlinkedWonDeal({ lead_stage, status })).toBe(false);
      }
      for (const linked of [{ ...lead, status: "CONVERTED" }, { ...lead, linked_project_id: "project" }, { ...lead, project_linked: true }]) {
        expect(isDeal(linked)).toBe(true);
        expect(pipelineStage(linked)).toBe("WON");
        expect(isUnlinkedWonDeal(linked)).toBe(false);
      }
    }
  });
});
