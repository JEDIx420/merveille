import { describe, expect, it } from "vitest";
import { addCalendarDays, buildWorkInsights, pastRequest, scheduleCounts, taskInsight, type InsightTask } from "@/shared/work-insights";
const task = (id: string, patch: Partial<InsightTask> = {}): InsightTask => ({ id, scope: "PROJECT", title: id, status: "TODO", projectId: "p1", projectName: "Fictional project", dueDate: null, assigneeName: "Fictional designer", ...patch });
describe("actionable work briefing", () => {
  it("names prerequisite decisions and surfaces unlocks separately from reminder states",()=>{
    const prerequisite=task("Survey",{unblocksCount:2}),waiting=task("Coordinate",{waitingDependencies:1});
    const report=buildWorkInsights([prerequisite,waiting,task("Closed",{status:"COMPLETED",unblocksCount:3})],"2026-12-01");
    expect(report.views.DEPENDENCIES.map(t=>t.id).sort()).toEqual(["Coordinate","Survey"]);
    expect(report.views.ATTENTION).toHaveLength(2);
    expect(taskInsight(waiting,"2026-12-01")).toMatchObject({action:"Review prerequisites",reason:"Waiting for 1 prerequisite task. Open dependencies to inspect the order of work."});
  });
  it("does not count requested dates as confirmed overdue work or weekly commitments", () => {
    const request = task("request", { status: "PENDING_ASSIGNMENT", assigneeName: "Unassigned", dueDate: null, proposedDueDate: "2026-11-28", proposedAssigneeName: "Requested designer", proposedAssigneeId: "u2", managerName: "Manager" });
    const report = buildWorkInsights([request], "2026-12-01");
    expect(report.views.OVERDUE).toEqual([]);
    expect(report.views.WEEK).toEqual([]);
    expect(report.views.UNSCHEDULED).toEqual([]);
    expect(report.views.REVIEW).toEqual([request]);
    expect(taskInsight(request, "2026-12-01")).toMatchObject({ person: "Requested designer", dateRequested: true, action: "Open task", reason: "Waiting for Manager to confirm Requested designer." });
  });
  it("keeps completed/cancelled work out of action counts and computes calendar dates across year boundaries", () => {
    const report = buildWorkInsights([task("old", { status: "COMPLETED", dueDate: "2026-11-01" }), task("cancelled", { status: "CANCELLED" }), task("late", { dueDate: "2026-11-30" }), task("today", { dueDate: "2026-12-01" }), task("last", { dueDate: "2026-12-07" }), task("after", { dueDate: "2026-12-08" })], "2026-12-01");
    expect(report.open).toHaveLength(4);
    expect(report.views.OVERDUE.map(t => t.id)).toEqual(["late"]);
    expect(report.views.WEEK.map(t => t.id)).toEqual(["today", "last"]);
    expect(report.days[0].tasks.map(t => t.id)).toEqual(["today"]);
    expect(report.days[6].tasks.map(t => t.id)).toEqual(["last"]);
    expect(addCalendarDays("2026-12-29", 6)).toBe("2027-01-04");
  });
  it("offers assignment review only from authoritative allowedActions and keeps private work separate", () => {
    const request = task("request", { status: "PENDING_ASSIGNMENT", assigneeName: "Unassigned", allowedActions: { assign: true }, proposedAssigneeName: "Designer", proposedAssigneeId: "u2" });
    const report = buildWorkInsights([request, task("private", { scope: "PERSONAL", projectId: null, projectName: "Personal (Private)" })], "2026-12-01");
    expect(taskInsight(request, "2026-12-01")).toMatchObject({ action: "Review assignment", target: "ASSIGN", reason: "Confirm Designer and a deadline before work starts." });
    expect(report.projects.map(p => [p.id, p.tasks.length])).toEqual([["p1", 1], ["PERSONAL", 1]]);
    expect(report.projects.reduce((n, p) => n + p.tasks.length, 0)).toBe(report.open.length);
  });
  it("orders concrete urgent work before upcoming work and preserves meaningful descriptions", () => {
    const overdue = task("late", { dueDate: "2026-11-29", description: "Review\n the material sample. " });
    const report = buildWorkInsights([task("upcoming", { dueDate: "2026-12-02", priority: "URGENT" }), task("blocked", { status: "BLOCKED" }), overdue], "2026-12-01");
    expect(report.open.map(t => t.id)).toEqual(["late", "blocked", "upcoming"]);
    expect(taskInsight(overdue, "2026-12-01")).toMatchObject({ daysLate: 2, description: "Review the material sample.", reason: "2 days overdue. Update progress or discuss the deadline." });
    expect(taskInsight(task("blocked", { status: "BLOCKED", blockerReason: "Waiting for\n site measurements" }), "2026-12-01").reason).toBe("Blocked: Waiting for site measurements");
  });
});

describe("Planning by schedule", () => {
  const today = "2026-12-16";
  const pending = { status: "PENDING_ASSIGNMENT", managerName: "Fictional manager" };
  it("assigns each open task to exactly one segment without using proposed dates as deadlines", () => {
    const items = [
      task("request", { ...pending, proposedAssigneeName: "Designer", proposedDueDate: "2026-12-01" }),
      task("owner needed", pending),
      task("owner and date needed", pending),
      task("personal", { scope: "PERSONAL", projectId: null }),
      task("scheduled", { dueDate: today }),
      task("late", { dueDate: "2026-12-01" }),
      task("done", { status: "COMPLETED" }),
    ];
    const {open, views} = buildWorkInsights(items, today);
    expect(scheduleCounts(open)).toEqual({DATED: 2, UNDATED: 1, PROPOSED: 1, MISSING: 2});
    expect(views.OVERDUE.map(t=>t.id)).toEqual(["late"]);
    expect(views.WEEK.map(t=>t.id)).toEqual(["scheduled"]);
    expect(open.filter(t=>pastRequest(t,today)).map(t=>t.id)).toEqual(["request"]);
  });
  it("puts confirmed commitments before pending requests and surfaces missed proposals first among requests", () => {
    const old = task("late proposal", { ...pending, proposedDueDate: "2026-12-15" });
    const proposed = task("fresh proposal", { ...pending, proposedDueDate: today });
    const confirmed = task("confirmed", { dueDate: today });
    const report = buildWorkInsights([proposed,old,confirmed],today);
    expect(report.open).toEqual([confirmed,old,proposed]);
    expect(pastRequest(proposed,today)).toBe(false);
    expect(pastRequest({...old, status:"TODO"},today)).toBe(false);
  });
});

describe("Role-specific next steps", () => {
  const today = "2026-12-16";
  it("keeps manager review separate from the creator’s reminder", () => {
    const pending = {status:"PENDING_ASSIGNMENT", dueDate:null};
    expect(taskInsight(task("admin", {...pending, allowedActions:{followUp:true}}),today))
      .toMatchObject({action:"Follow up",target:"FOLLOW_UP"});
    expect(taskInsight(task("manager", {...pending, allowedActions:{assign:true, followUp:true}}),today))
      .toMatchObject({action:"Review assignment",target:"ASSIGN"});
    expect(taskInsight(task("observer", {...pending, allowedActions:{complete:true}}),today))
      .toMatchObject({action:"Open task",target:undefined});
  });
  it("offers the completion form for authorized work with no pending dependencies", () => {
    const active = {status:"TODO",allowedActions:{complete:true}};
    expect(taskInsight(task("assigned",active),today)).toMatchObject({action:"Complete task",target:"COMPLETE"});
    expect(taskInsight(task("private",{scope:"PERSONAL",status:"TODO"}),today)).toMatchObject({target:"COMPLETED"});
    expect(taskInsight(task("blocked",{...active,waitingDependencies:1}),today)).toMatchObject({action:"Review prerequisites",target:undefined});
    expect(taskInsight(task("viewer",{status:"TODO",allowedActions:{complete:false}}),today)).toMatchObject({action:"Open task",target:undefined});
  });
});
