import { respondToOwnRequest } from "../../src/server/domain/tasks/request-actions";
import { getProjectPlanning, updateTaskPlanning } from "../../src/server/domain/tasks/planning";
import { listRules, saveRule } from "../../src/server/automations/service";
import { runPersonalRoutineNow } from "../../src/server/automations/manual";
import { DashboardService } from "../../src/server/domain/dashboard/service";
import { UpdatesService } from "../../src/server/domain/updates/service";
import { NotificationService } from "../../src/server/notifications/service";
import { businessDateISO } from "../../src/shared/config";
import { personalDetail, projectProgress } from "../../src/server/workspace/service";
import { saveProjectStages } from "../../src/server/domain/projects/stages";
import { listProjects, getProject } from "../../src/server/domain/projects/service";
import { saveProjectCategory } from "../../src/server/workspace/project-category";
import { listTrash, taskTrash } from "../../src/server/domain/tasks/trash";
import {
  listCelebrations,
  claimCelebration,
  claimTaskCompletion,
  getAppearance,
  setAppearance,
} from "../../src/server/experience/service";
import { updateOwnProfile } from "../../src/server/domain/identity/profile";
import { createProjectDraft } from "../../src/server/domain/projects/draft";
/** Disposable localhost-only service bridge for browser tests. Never a deployed identity route. */
import {
  createTask,
  listProjectTasks,
  getTask,
  assignTask,
  completeTask,
  cancelTask,
  reopenTask,
  startTask,
} from "../../src/server/domain/tasks/service";
import {
  getMyTasksUnified,
  createPersonalTask,
  listTaskDestinations,
  promotePersonalTaskToProject,
  updatePersonalTask,
  getPersonalTask,
} from "../../src/server/domain/tasks/personal-service";
import { canReadInternalNotes } from "../../src/server/auth/policy";
import type { UserPrincipal } from "../../src/server/auth/principal";
const org = "org_merveille_main",
  projectId = "journey_project";
function person(key: string): UserPrincipal {
  const role =
    key === "manager" || key === "publisher"
      ? "MANAGER"
      : key === "admin"
        ? "ADMIN"
        : key === "client"
          ? "MAIN_CLIENT"
          : "TEAM_MEMBER";
  return {
    id: `journey_${key}`,
    name: `Fictional ${key}`,
    email: `${key}@example.invalid`,
    orgId: org,
    role,
    roles: role === "ADMIN" ? ["ADMIN"] : key === "publisher" ? ["MANAGER"] : [],
    projectMemberships:
      role === "ADMIN" || key === "publisher" ? [] : [{ projectId, projectRole: role, roles: [role] }],
  };
}
export default {
  async fetch(req: Request, env: { DB: D1Database }) {
    if (!["localhost", "127.0.0.1"].includes(new URL(req.url).hostname))
      return new Response("Local tests only", { status: 403 });
    const {
      actor = "manager",
      path,
      method = "GET",
      body = {},
    } = (await req.json()) as any;
    if (!["manager", "staff", "admin", "client", "publisher"].includes(actor))
      return new Response("Unknown fixture", { status: 400 });
    const p = person(actor),
      db = env.DB;
    const u = new URL(path, "http://localhost"),
      route = u.pathname;
    try {
      if (route === "/seed-announcements") {
        const publisher = person("publisher");
        await db.batch([
          db
            .prepare("DELETE FROM company_announcements WHERE org_id=? AND author_id='journey_admin'")
            .bind(org),
          db
            .prepare(
              "INSERT OR IGNORE INTO users(id,email,display_name,status,created_at) VALUES(?,?,?,'ACTIVE',1)",
            )
            .bind(publisher.id, publisher.email, publisher.name),
          db
            .prepare(
              "INSERT OR IGNORE INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES('publisher-org',?,?,1,1)",
            )
            .bind(org, publisher.id),
          db
            .prepare(
              "INSERT OR IGNORE INTO role_assignments(id,org_id,user_id,role,scope,granted_at) VALUES('publisher-grant',?,?,'MANAGER','GLOBAL',1)",
            )
            .bind(org, publisher.id),
        ]);
        return Response.json({ ok: true });
      }
      if (route === "/seed-routines") {
        // Repeatable fictional routines only; this bridge refuses non-local requests.
        const fixtureRules = "SELECT id FROM automation_rules WHERE project_id IS NULL AND owner_id IN ('journey_manager','journey_staff')";
        await db.batch([
          db.prepare(`DELETE FROM automation_effects WHERE run_id IN (SELECT id FROM automation_runs WHERE rule_id IN (${fixtureRules}))`),
          db.prepare(`DELETE FROM automation_runs WHERE rule_id IN (${fixtureRules})`),
          db.prepare(`DELETE FROM automation_notification_sources WHERE rule_id IN (${fixtureRules})`),
          db.prepare(`DELETE FROM automation_publications WHERE rule_id IN (${fixtureRules})`),
          db.prepare(`DELETE FROM automation_rules WHERE id IN (${fixtureRules})`),
        ]);
        return Response.json({ ok: true });
      }
      if (route === "/seed-planning") {
        const specs=[['Measure courtyard','Confirm the actual dimensions before coordination.','2026-12-04'],['Coordinate sections','Resolve the sections after the survey is complete.','2026-12-08'],['Issue GFC milestone','Publish the coordinated construction issue.','2026-12-10']];
        const tasks=[];
        for(const [title,description,due] of specs)tasks.push(await createTask(person("manager"),{projectId,title,description,proposedAssigneeId:"journey_staff",proposedDueDate:due},db));
        await updateTaskPlanning(db,person("manager"),projectId,{taskId:tasks[1].id,expectedRevision:1,action:'ADD_DEPENDENCY',predecessorId:tasks[0].id});
        await updateTaskPlanning(db,person("manager"),projectId,{taskId:tasks[2].id,expectedRevision:1,action:'ADD_DEPENDENCY',predecessorId:tasks[1].id});
        await updateTaskPlanning(db,person("manager"),projectId,{taskId:tasks[1].id,expectedRevision:2,action:'SET_PLAN',startDate:'2026-12-05',isMilestone:false});
        await updateTaskPlanning(db,person("manager"),projectId,{taskId:tasks[2].id,expectedRevision:2,action:'SET_PLAN',startDate:null,isMilestone:true});
        return Response.json({tasks});
      }
      if (route === "/seed-inbox") {
        await db.prepare("UPDATE users SET display_name='Fictional staff' WHERE id='journey_staff'").run();
        const today = businessDateISO();
        const past = new Date(today + "T00:00:00Z"); past.setUTCDate(past.getUTCDate() - 2);
        const due = past.toISOString().slice(0,10);
        await db.prepare("DELETE FROM notifications WHERE id LIKE 'inbox_journey_%'").run();
        const task = await createTask(person("manager"), {projectId, title:"Resolve courtyard dimensions", description:"Check the west courtyard measurements against the latest structural plan.", proposedAssigneeId:"journey_staff", proposedDueDate:due}, db);
        for (let i=0;i<3;i++) await db.prepare("INSERT INTO notifications(id,org_id,user_id,project_id,source_entity_type,source_entity_id,dedupe_key,channel,title,body_text,target_url,status,created_at) VALUES(?,?,?,?,'TASK',?,?,'PORTAL','Overdue work needs attention','An unresolved item requires administrative follow-up.',?,'DELIVERED',?)")
          .bind("inbox_journey_"+i,org,"journey_admin",projectId,task.id,"inbox_journey_"+i,`/projects/${projectId}/tasks`,Date.now()-i*86400000).run();
        if(body.multiple){
          const second=await createTask(person("manager"), {
            projectId, title:"Check entrance levels", description:"Verify the ramp slope against the survey.",
            proposedAssigneeId:"journey_staff", proposedDueDate:due,
          }, db);
          await db.prepare(`INSERT INTO notifications(id,org_id,user_id,project_id,source_entity_type,source_entity_id,dedupe_key,channel,title,body_text,target_url,status,created_at)
            SELECT 'inbox_journey_entry',org_id,user_id,project_id,source_entity_type,?,'inbox_journey_entry',channel,title,body_text,target_url,status,created_at-60000
            FROM notifications WHERE id='inbox_journey_0'`).bind(second.id).run();
        }
        return Response.json({taskId:task.id,due,today});
      }
      if (route === "/seed") {
        await db.prepare("DELETE FROM task_dependencies WHERE org_id=? AND project_id=?").bind(org,projectId).run();
        await db.prepare("DELETE FROM personal_celebration_events").run();
        await db.prepare("DELETE FROM task_creation_requests").run();
        await db.prepare("DELETE FROM appearance_preferences").run();
        await db.prepare("DELETE FROM personal_task_comments").run();
        await db.prepare("DELETE FROM personal_task_checklist_items").run();
        await db
          .prepare("DELETE FROM studio_task_labels WHERE task_scope='PERSONAL'")
          .run();
        await db.prepare("DELETE FROM personal_tasks").run();
        for (const table of [
          "task_checklist_items",
          "task_events",
          "task_comments",
          "task_collaborators",
        ]) {
          await db
            .prepare(
              `DELETE FROM ${table} WHERE task_id IN (SELECT id FROM tasks WHERE project_id=?)`,
            )
            .bind(projectId)
            .run();
        }
        await db
          .prepare(
            "DELETE FROM studio_task_labels WHERE task_id IN (SELECT id FROM tasks WHERE project_id=?)",
          )
          .bind(projectId)
          .run();
        await db
          .prepare("DELETE FROM tasks WHERE project_id=?")
          .bind(projectId)
          .run();
        // The planning journey customizes this fictional project's stage list.
        // Restore the original empty plan before any other journey runs.
        await db.prepare("DELETE FROM project_stages WHERE project_id=?").bind(projectId).run();
        await db.prepare("UPDATE projects SET stage='Design Development' WHERE id=?").bind(projectId).run();
        await db
          .prepare(
            "UPDATE project_memberships SET is_active=1 WHERE project_id=?",
          )
          .bind(projectId)
          .run();
        for (const key of ["manager", "staff", "admin", "client"]) {
          const user = person(key);
          await db
            .prepare(
              "INSERT OR IGNORE INTO users(id,email,display_name,status,created_at) VALUES(?,?,?,'ACTIVE',1)",
            )
            .bind(user.id, user.email, user.name)
            .run();
          await db
            .prepare(
              "INSERT OR IGNORE INTO organization_memberships(id,org_id,user_id,is_active,created_at) VALUES(?,?,?,1,1)",
            )
            .bind("om_" + user.id, org, user.id)
            .run();
        }
        await db
          .prepare(
            "INSERT OR IGNORE INTO projects(id,org_id,code,name,stage,status,created_at,manager_user_id) VALUES(?,?,'JOURNEY','Courtyard House','Design Development','ACTIVE',1,'journey_manager')",
          )
          .bind(projectId, org)
          .run();
        for (const key of ["manager", "staff", "client"]) {
          const user = person(key);
          await db
            .prepare(
              "INSERT OR IGNORE INTO project_memberships(id,org_id,project_id,user_id,project_role,is_active,assigned_at) VALUES(?,?,?,?,?,1,1)",
            )
            .bind("pm_" + user.id, org, projectId, user.id, user.role)
            .run();
        }
        await db
          .prepare(
            "INSERT OR IGNORE INTO role_assignments(id,org_id,user_id,role,scope,granted_at) VALUES('journey-admin-grant',?,'journey_admin','ADMIN','GLOBAL',1)",
          )
          .bind(org)
          .run();
        return Response.json({ ok: true });
      }
      let d: any = {};
      if (route === "/api/session")
        d = {
          principal: {
            ...p,
            name:
              (
                await db
                  .prepare("SELECT display_name FROM users WHERE id=?")
                  .bind(p.id)
                  .first<any>()
              )?.display_name || p.name,
          },
        };
      else if (route === "/api/profile")
        d = await updateOwnProfile(db, p, body.name);
      else if (route === "/api/people")
        d = {
          people: (
            await db
              .prepare(
                "SELECT id,display_name AS name,status FROM users WHERE id LIKE 'journey_%'",
              )
              .all()
          ).results,
        };
      else if (route === "/api/automations")
        d = method === "POST" ? body.operation === "run_now" ? await runPersonalRoutineNow(db,p,body) : await saveRule(db,p,body,false) : {...(await listRules(db,p,u.searchParams.get("projectId"))),executionEnabled:false,manualRoutinesEnabled:true,aiDraftingEnabled:false};
      else if (route === "/api/announcements")
        d =
          method !== "POST"
            ? { announcements: await UpdatesService.listCompanyAnnouncements(db, p) }
            : body.action === "PUBLISH"
              ? await UpdatesService.publishCompanyAnnouncement(db, p, body.announcementId)
              : await UpdatesService.createCompanyAnnouncement(db, p, body);
      else if (route === "/api/notifications")
        d = method === "POST" ? {result:await NotificationService.markNotificationRead(db,p,body.notificationId)} : {notifications:await NotificationService.listUserNotifications(db,p)};
      else if (route === "/api/tasks/trash")
        d =
          method === "GET"
            ? { items: await listTrash(db, p) }
            : await taskTrash(db, p, body);
      else if (route === "/api/preferences/appearance")
        d =
          method === "PUT"
            ? await setAppearance(db, p, body)
            : await getAppearance(db, p);
      else if (route === "/api/celebrations")
        d = {
          events: await listCelebrations(
            db,
            p,
            u.searchParams.get("projectId") || undefined,
          ),
        };
      else if (route === "/api/celebrations/claim")
        d = { claimed: body.taskId !== undefined
          ? await claimTaskCompletion(db, p, body.taskId, body.scope)
          : await claimCelebration(db, p, body.id) };
      else if (route === "/api/projects" && method === "POST")
        d = await createProjectDraft(p, body, db);
      else if (route === "/api/projects")
        d = {
          projects: (await listProjects(p, db, {
            includeHandoff: u.searchParams.get("handoff") === "true",
          })).filter((row) => row.id === projectId || row.id === u.searchParams.get("portfolioDraft")),
        };
      else if (/^\/api\/projects\/[^/]+\/progress$/.test(route))
        d = await projectProgress(db, p, route.split("/")[3]);
      else if (route === `/api/projects/${projectId}/client-overview`)
        d = await DashboardService.getClientProjectOverview(db, p, projectId);
      else if (route === `/api/projects/${projectId}`)
        d = method === "POST" && body.action === "SAVE_STAGES"
          ? await saveProjectStages(db,p,projectId,body)
          : await getProject(p,projectId,db);
      else if (route === `/api/projects/${projectId}/planning`)
        d=method==='POST'?await updateTaskPlanning(db,p,projectId,body):await getProjectPlanning(db,p,projectId);
      else if (route.endsWith("/participants")) {
        if (!canReadInternalNotes(p, projectId)) throw new Error("Forbidden");
        d = {
          participants: (
            await db
              .prepare(
                "SELECT u.id,u.display_name as name,m.project_role FROM project_memberships m JOIN users u ON u.id=m.user_id WHERE m.project_id=? AND m.is_active=1 AND u.status='ACTIVE' AND m.project_role IN ('MANAGER','STAFF','TEAM_MEMBER')",
              )
              .bind(projectId)
              .all<any>()
          ).results.map((u) => ({ ...u, roles: [u.project_role] })),
        };
      } else if (route === `/api/projects/${projectId}/tasks`)
        d =
          method === "POST"
            ? await createTask(p, { ...body, projectId }, db)
            : { tasks: await listProjectTasks(p, projectId, db) };
      else if (route === "/api/my-tasks") {
        if (method === "POST")
          d =
            body.action === "promote"
              ? await promotePersonalTaskToProject(p, body.personalTaskId, body, db)
              : body.action === "update"
              ? {
                  task: await updatePersonalTask(
                    p,
                    body.personalTaskId,
                    body.patch,
                    db,
                  ),
                }
              : { task: await createPersonalTask(p, body, db) };
        else
          d = {
            ...(await getMyTasksUnified(
              p,
              db,
              (u.searchParams.get("scope") || "MY_WORK") as any,
            )),
            teamMembers: [],
            internalProjects: await listTaskDestinations(p, db),
          };
      } else if (route.startsWith("/api/tasks/")) {
        const id = route.split("/").at(-1)!;
        if (method === "GET") d = await getTask(p, id, db);
        else if (["FOLLOW_UP","WITHDRAW_REQUEST"].includes(body.action))
          d = await respondToOwnRequest(db, p, id, body);
        else if (body.action === "COMPLETE")
          d = await completeTask(p, id, body, db);
        else if (body.action === "CANCEL")
          d = await cancelTask(p, id, body.reason, db, body.expectedRevision);
        else if (body.action === "ASSIGN")
          d = await assignTask(p, id, body, db);
        else if (body.action === "REOPEN")
          d = await reopenTask(p, id, body, db);
        else if (body.action === "START")
          d = await startTask(p, id, db, body.expectedRevision);
        else throw new Error("Unsupported test command");
      } else if (route === "/api/workspace" && method === "POST" && body.action === "project-category") {
        d = await saveProjectCategory(db, p, body.projectId, body.category);
      } else if (route === "/api/workspace") {
        d = u.searchParams.has("personalTaskId")
          ? await personalDetail(db, p, u.searchParams.get("personalTaskId")!)
          : { view: "LIST", favorites: [] };
      } else if (route === "/api/studio") d = { views: [], labels: [] };
      else if (route === "/draft-checks")
        d = {
          projects: (
            await db
              .prepare(
                "SELECT id,name,status,main_client_user_id,manager_user_id FROM projects WHERE name='Daily new studio'",
              )
              .all()
          ).results,
        };
      else if (route === "/checks")
        d = {
          tasks: (
            await db
              .prepare(
                "SELECT t.*, (SELECT COUNT(*) FROM task_events e WHERE e.task_id=t.id AND e.event_type='TASK_COMPLETED') AS completion_events FROM tasks t WHERE t.project_id=?",
              )
              .bind(projectId)
              .all()
          ).results,
        };
      else if (route === "/no-people") {
        await db
          .prepare(
            "UPDATE project_memberships SET is_active=0 WHERE project_id=? AND project_role IN ('MANAGER','TEAM_MEMBER','STAFF')",
          )
          .bind(projectId)
          .run();
        d = { ok: true };
      } else if (route === "/revoke") {
        await db
          .prepare(
            "UPDATE project_memberships SET is_active=0 WHERE user_id='journey_staff'",
          )
          .run();
        d = { ok: true };
      } else
        d = { files: [], announcements: [], notifications: [], events: [] };
      return Response.json(d);
    } catch (e: any) {
      return Response.json(
        { error: e.message, code: e.code || "ERROR" },
        { status: 403 },
      );
    }
  },
};
