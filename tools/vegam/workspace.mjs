// Local client only. Cloudflare Access and the existing request handlers remain
// the authorities for identity, membership, assignment and project state.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const origin = "https://merveille-web-staging.rhelo-bible.workers.dev";
const execute = promisify(execFile);
const signIn = "Run node tools/vegam/index.mjs login with your invited account.";

export class ClientError extends Error {}
export function message(error) {
  return error instanceof ClientError ? error.message : "Unexpected workspace response.";
}

async function access(args, timeout) {
  try {
    const result = await execute("cloudflared", ["access", ...args, "--app", origin], {
      timeout, maxBuffer: 65536, windowsHide: true,
    });
    return result.stdout.trim();
  } catch (err) {
    // Never propagate child output. It can include a JWT or an authentication URL.
    throw new ClientError(err.code === "ENOENT" ? "Install cloudflared and add it to PATH." : signIn);
  }
}

export async function login() {
  await access(["login", "--quiet"], 180000);
}

async function token() {
  const result = await access(["token"], 15000);
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(result)) throw new ClientError(signIn);
  return result;
}

async function request(path, body, jwt, send) {
  const headers = { Accept: "application/json", "cf-access-token": jwt };
  const options = { headers, method: "GET", redirect: "manual", signal: AbortSignal.timeout(20000) };
  if (body) {
    headers.Origin = origin;
    headers["Content-Type"] = "application/json";
    options.method = "POST";
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await send(origin + "/api/" + path, options);
  } catch {
    throw new ClientError(body
      ? "Write outcome unknown. Check the workspace before retrying and reuse the original requestKey for a create."
      : "The workspace could not be reached.");
  }
  if (response.status === 401 || (response.status >= 300 && response.status < 400)) {
    throw new ClientError(signIn);
  }
  if (!response.ok) {
    const why = {
      400: "Check the supplied fields.",
      403: "Access or action denied. Check your account and permissions.",
      404: "Record unavailable.",
      409: "Record or request conflict. Read the current state before continuing.",
      422: "The workspace rejected these fields.",
      429: "Rate limited. Try later.",
    };
    throw new ClientError("HTTP " + response.status + ". " + (why[response.status] ?? "Check the workspace before retrying."));
  }
  if (!/^application\/json\b/i.test(response.headers.get("content-type") ?? "")) throw new ClientError(signIn);
  const data = await response.json();
  if (path === "session" ? !data.principal?.id : data.ok !== true) throw new ClientError("Workspace response was unsuccessful.");
  return data;
}

const string = (maxLength, pattern) => ({ type: "string", minLength: 1, maxLength, ...(pattern && { pattern }) });
const choice = (...values) => ({ type: "string", enum: values });
const integer = (minimum, maximum = 2147483647) => ({ type: "integer", minimum, maximum });
const id = string(150, "^[a-zA-Z0-9_-]+$");
const date = { ...string(10, "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"), description: "Calendar date, YYYY-MM-DD." };
const requestKey = {
  ...string(36, "^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$"),
  description: "Fresh UUID per creation. Reuse that UUID only for retries of the exact same submission.",
};
const page = { limit: integer(1, 100), offset: integer(0) };
const taskState = { taskId: id, expectedRevision: integer(1) };
const activeStages = ["NEW", "CONTACTED", "DISCUSSION", "PROPOSAL", "ON_HOLD"];

// Select explicitly rather than returning private contact details, profile
// email, onboarding notes, comments, internal event logs or full DB rows.
function fields(record, names) {
  return Object.fromEntries(names.split(" ").filter(k => Object.hasOwn(record, k)).map(k => [k, record[k]]));
}
const project = "id name code status stage revision manager_name task_count completed_count next_deadline";
const task = "id title status priority revision project_id assignee_name effective_due_date proposed_due_date isOverdue";
const lead = "id contact_name lead_stage status linked_project_id owner_name next_followup_id next_action_text next_due_date next_due_time revision";
function list(rows, keys, { offset = 0, limit = 25 }) {
  return { total: rows.length, offset, items: rows.slice(offset, offset + limit).map(row => fields(row, keys)) };
}
function search(path, filters) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== undefined));
  return params.size ? path + "?" + params : path;
}

function tool(description, properties, required, run, write = false) {
  return { description, inputSchema: { type: "object", properties, required, additionalProperties: false }, run, write };
}

const tools = {
  whoami: tool("Check the current workspace identity.", {}, [],
    async api => fields((await api("session")).principal, "id name")),

  list_projects: tool("List visible unarchived projects and progress.", { query: string(200), ...page }, [],
    async (api, a) => list((await api(search("projects", { query: a.query }))).projects, project, a)),

  get_project: tool("Read a visible project, its stages and available members.", { projectId: id }, ["projectId"],
    async (api, { projectId }) => {
      const result = await api("projects/" + projectId);
      return {
        project: fields(result.project, project),
        stages: result.stages.map(row => fields(row, "id name status")),
        members: result.members.map(row => fields(row, "id display_name project_role")),
      };
    }),

  list_tasks: tool("List my work including my private tasks.", {
    scope: choice("MY_WORK", "ASSIGNED", "CREATED", "FOLLOWING"), ...page,
  }, [], async (api, a) => list((await api(search("my-tasks", { scope: a.scope }))).items,
    "id scope title status revision priority dueDate isOverdue projectName projectId assigneeName", a)),

  list_project_tasks: tool("List tasks for one accessible project.", {
    projectId: id, status: choice("PENDING_ASSIGNMENT", "TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED", "CANCELLED"), ...page,
  }, ["projectId"], async (api, a) => list(
    (await api(search("projects/" + a.projectId + "/tasks", { status: a.status }))).tasks, task, a)),

  get_task: tool("Read a project task, including the current revision and permitted actions.", { taskId: id }, ["taskId"],
    async (api, { taskId }) => {
      const result = await api("tasks/" + taskId);
      return { task: fields(result.task, task + " description"), allowedActions: result.allowedActions };
    }),

  list_leads: tool("Find internal leads, deal stages and upcoming follow-ups.", {
    query: string(200), stage: choice(...activeStages, "WON", "LOST"),
    filter: choice("ALL", "FOLLOWUPS_DUE", "OVERDUE", "NEEDS_ATTENTION"), ...page,
  }, [], async (api, a) => list(
    (await api(search("leads", { q: a.query, stage: a.stage, filter: a.filter }))).leads, lead, a)),

  create_project_draft: tool("Create a draft managed by the signed-in administrator. Does not activate it.",
    { requestKey, name: string(160) }, ["requestKey", "name"], async (api, a) => {
      const { principal } = await api("session");
      return fields(await api("projects", { ...a, mode: "DRAFT", managerUserId: principal.id }), "projectId status replayed");
    }, true),

  create_lead: tool("Create an internal lead. Include nextAction and nextActionDate to schedule a follow-up. No message is sent.", {
    requestKey, name: string(200), requirement: string(2000), stage: choice(...activeStages),
    email: string(254, "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$"), phone: string(40), sourceLabel: string(160),
    nextAction: string(500), nextActionDate: date, nextActionTime: string(5, "^([01][0-9]|2[0-3]):[0-5][0-9]$"),
  }, ["requestKey", "name", "requirement"], async (api, a) =>
    fields(await api("leads", a), "id stage followupId"), true),

  create_task: tool("Create a private task, or supply projectId for a project task. Only managers set official assignees and deadlines.", {
    requestKey, title: string(300), description: string(10000), priority: choice("LOW", "MEDIUM", "HIGH", "URGENT"),
    projectId: id, proposedAssigneeId: id, dueDate: date,
  }, ["requestKey", "title"], async (api, { projectId, proposedAssigneeId, dueDate, ...a }) => {
    if (projectId) return fields(await api("projects/" + projectId + "/tasks", {
      ...a, proposedAssigneeId, proposedDueDate: dueDate,
    }), "id status");
    return fields((await api("my-tasks", { ...a, dueDate })).task, "id status revision");
  }, true),

  start_task: tool("Start a project task at the reviewed revision.", taskState,
    ["taskId", "expectedRevision"], async (api, { taskId, expectedRevision }) =>
      fields(await api("tasks/" + taskId, { action: "START", expectedRevision }), "taskId status"), true),

  complete_task: tool("Complete a project task at the reviewed revision.", { ...taskState, completionNote: string(2000) },
    ["taskId", "expectedRevision"], async (api, { taskId, ...a }) =>
      fields(await api("tasks/" + taskId, { action: "COMPLETE", ...a }), "taskId status completedAt"), true),
};

function validate({ properties, required }, args) {
  if (!args || typeof args !== "object" || Array.isArray(args) ||
      Object.keys(args).some(key => !Object.hasOwn(properties, key))) throw new ClientError("Expected a JSON object with declared fields only.");
  for (const key of required) if (!Object.hasOwn(args, key)) throw new ClientError("Missing field: " + key);
  for (const [key, value] of Object.entries(args)) {
    const rule = properties[key];
    if (rule.type === "integer"
      ? !Number.isSafeInteger(value) || value < rule.minimum || value > rule.maximum
      : typeof value !== "string" || !value.trim() || value.length > rule.maxLength ||
        (rule.enum && !rule.enum.includes(value)) || (rule.pattern && !new RegExp(rule.pattern).test(value)) ||
        (rule === date && (!Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value))) {
      throw new ClientError("Invalid field: " + key);
    }
  }
  if ((args.nextActionDate && !args.nextAction) || (args.nextActionTime && !args.nextActionDate))
    throw new ClientError("A dated follow-up requires nextAction, and a timed one also needs nextActionDate.");
  if (args.proposedAssigneeId && !args.projectId) throw new ClientError("Private tasks cannot be assigned to another person.");
}

export function workspace({ write = false, authorize = token, send = fetch } = {}) {
  const enabled = Object.entries(tools).filter(([, tool]) => write || !tool.write);
  return {
    tools: enabled.map(([name, { description, inputSchema, write }]) => ({
      name, description, inputSchema, annotations: { readOnlyHint: !write },
    })),
    async call(name, args = {}) {
      const spec = enabled.find(([key]) => key === name)?.[1];
      if (!spec) throw new ClientError("Unknown or disabled tool. Writes require --write at launch.");
      validate(spec.inputSchema, args);
      const jwt = await authorize();
      return spec.run((path, body) => request(path, body, jwt, send), args);
    },
  };
}
