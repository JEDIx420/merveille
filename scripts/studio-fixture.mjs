/** Fictional browser fixtures for isolated localhost UI checks. */
export const project = {
  id: "local_courtyard",
  code: "A-14",
  name: "Courtyard House",
  status: "ACTIVE",
  stage: "Design Development",
  is_archived: 0,
};
export const person = {
  id: "local_lead",
  orgId: "local_org",
  name: "Mia Roy",
  email: "mia@example.invalid",
  role: "MANAGER",
  roles: ["ADMIN"],
  intakeAccess: true,
  projectMemberships: [
    { projectId: project.id, projectRole: "MANAGER", roles: ["MANAGER"] },
  ],
};
const actions = {
  start: true,
  complete: true,
  assign: true,
  deadline: true,
  edit: true,
  trash: true,
};
const date = new Date().toISOString().slice(0, 10);
export const titles = [
  "Review site survey",
  "Review stair detail",
  "Check tile samples",
  "Coordinate roof levels",
  "Walk the site",
  "Check glazing schedule",
  "Set out kitchen",
  "Collect site photos",
  "Draft client update",
  "Check HVAC route",
  "Compare atrium finishes",
  "Review entrance lighting",
];
const projects = [
  project,
  ...Array.from({ length: 15 }, (_, i) => ({
    ...project,
    id: "other_" + i,
    name: "Review site survey " + i,
  })),
];

export async function mockStudio(page, theme, motion) {
  const savedViews = [];
  const labels = {},
    items = [
      ...titles,
      ...Array.from({ length: 25 }, (_, i) => "Permit drawing " + (i + 1)),
    ].map((title, i) => ({
      title,
      id: "task_" + i,
      projectId: project.id,
      projectName: project.name,
      scope: "PROJECT",
      assigneeId: person.id,
      assigneeName: person.name,
      dueDate: date,
      priority: i < titles.length ? "MEDIUM" : "HIGH",
      status: "TODO",
      revision: 1,
      allowedActions:
        i === titles.length + 1
          ? { ...actions, complete: false, trash: false }
          : actions,
    }));
  const projectTask = (t) => ({
    ...t,
    project_id: project.id,
    effective_due_date: t.dueDate,
    assignee_name: t.assigneeName,
    assignee_user_id: t.assigneeId,
    studio_labels: JSON.stringify(labels[t.id] || []),
  });
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    let data = { ok: true };
    if (path === "/api/session") data = { principal: person };
    else if (path === "/api/preferences/appearance")
      data = { theme, celebrations: motion };
    else if (path === "/api/celebrations") data = { events: [] };
    else if (path === "/api/workspace") data = { view: "LIST", favorites: [] };
    else if (path === "/api/notifications") data = { notifications: [] };
    else if (path === "/api/projects") data = { projects };
    else if (path === "/api/my-tasks")
      data = {
        items: items.map((t) => ({ ...t, labels: labels[t.id] || [] })),
        teamMembers: [],
        internalProjects: [project],
      };
    else if (/^\/api\/projects\/[^/]+$/.test(path))
      data = {
        project: projects.find((p) => path === "/api/projects/" + p.id),
        stages: [],
      };
    else if (path.endsWith("/participants"))
      data = { participants: [{ ...person, roles: ["MANAGER"] }] };
    else if (path.endsWith("/files")) data = { files: [] };
    else if (path.endsWith("/tasks")) data = { tasks: items.map(projectTask) };
    else if (path.endsWith("/planning"))
      data = {
        tasks: items.map(projectTask),
        dependencies: [],
        canManage: true,
        archived: false,
      };
    else if (path.startsWith("/api/tasks/")) {
      const task = items.find((t) => t.id === path.split("/").pop());
      data = {
        task: projectTask(task),
        allowedActions: actions,
        comments: [],
        checklists: [],
        subtasks: [],
      };
    } else if (path === "/api/studio") {
      const patch = request.postDataJSON();
      if (patch?.labels) labels[patch.taskId] = patch.labels;
      if (patch?.settings?.views)
        savedViews.splice(0, savedViews.length, ...patch.settings.views);
      data = { views: savedViews, labels: [] };
    }
    await route.fulfill({ json: data });
  });
  return { labels, items, savedViews };
}
