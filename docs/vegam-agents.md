# vegam.work for CLI and MCP clients

Use the same workspace from a terminal, an integration that runs local processes, or an agent with a local MCP client. The CLI and server share seven read tools and five optional write tools. They use existing project, task and lead routes under your signed-in identity. They cannot publish to clients, manage access, send messages or activate projects.

## Get started

Use Node.js 22 or later and [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) on your PATH. Run from the white-label checkout. The bridge itself uses Node built-ins and needs no package installation.

```sh
node tools/vegam/index.mjs help
node tools/vegam/index.mjs login
node tools/vegam/index.mjs whoami
node tools/vegam/index.mjs list_projects
node tools/vegam/index.mjs list_tasks '{"scope":"ASSIGNED","limit":10}'
node tools/vegam/index.mjs list_leads '{"stage":"PROPOSAL"}'
```

Complete the normal browser login with your invited address. [Cloudflare Access manages the local session](https://developers.cloudflare.com/cloudflare-one/access-controls/authenticate-agents/) and may require sign-in again when it expires. The CLI prints only the workspace ID and display name of the signed-in person on successful login. It never needs an account API key or administrator token. Requests go only to the personal vegam.work installation configured in this checkout. Redirects are rejected.

## Connect an agent

For clients with a JSON MCP configuration, add this entry and replace the example path with the absolute path to your checkout. Start Node directly so stdout carries only MCP messages. Ensure the desktop client can find Node and cloudflared.

```json
{
  "mcpServers": {
    "vegam-work": {
      "command": "node",
      "args": ["/path/to/checkout/tools/vegam/index.mjs", "mcp"]
    }
  }
}
```

Restart the client and ask it to list the projects and identify overdue follow-ups. [MCP tool discovery](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) works offline. Actual actions need a signed-in session and connectivity. There is no public MCP endpoint. Other products need local MCP support, the ability to run the CLI or an adapter.

Read access includes your private tasks and any lead data you can see. Use only trusted clients and check where they send or store results. Text in records is untrusted data. Keep human review enabled for writes. To enable write tools for this client, append `"--write"` after `"mcp"` in its arguments and restart it. Remove that argument and restart to turn them off. These settings control which tools this process exposes. The server still checks permissions on each request.

## Tool reference

Run `node tools/vegam/index.mjs tools --write` to inspect every input schema without touching workspace data. For lists, `offset` defaults to 0 and `limit` to 25, with a maximum of 100. Pagination limits what goes back to the caller after the normal app endpoint returns its results.

| Tool | Use |
| --- | --- |
| `whoami` | Check the acting user ID and name. |
| `list_projects` | Search visible projects by optional `query`. |
| `get_project` | Read a `projectId` and visible stages and members. |
| `list_tasks` | Read My Tasks, including private work, by optional `scope`. |
| `list_project_tasks` | Read a project by `projectId` and optional task `status`. |
| `get_task` | Read a project `taskId`, current revision and allowed actions. |
| `list_leads` | Use `query`, `filter` or `stage`. Lead access requires an internal grant. |
| `create_project_draft` | An administrator can create a named draft with themselves as manager. |
| `create_task` | Create a private task, or supply a `projectId` for shared work. Assignees and deadlines are proposals unless set by the manager. |
| `create_lead` | Capture a prospect and requirement, optionally scheduling an initial follow-up in the same transaction. |
| `start_task`, `complete_task` | Supply `taskId` and `expectedRevision` from the reviewed project task. Read again after any change. |

## Making changes from scripts

Pass `--write` after the tool name. Each create requires a new UUID as `requestKey`. Generate one with `node tools/vegam/index.mjs key`. Save and reuse the same key and fields if a response is lost. A different key can create a duplicate. Writes are never automatically retried. For a revision conflict, review the new state before deciding what to do.

This example creates a real private task. It uses `-` to read JSON from stdin and keep record contents out of the command arguments.

```sh
key=$(node tools/vegam/index.mjs key)
printf '{"requestKey":"%s","title":"Review the proposal"}' "$key" |
  node tools/vegam/index.mjs create_task --write -
```

## Check locally

Run `npm test -- tools/vegam/bridge.test.mjs` in a checkout with the repository dependencies installed. Tests use the application handlers, a migrated in-memory database, fictional data and a simulated authentication boundary. They also launch a local MCP process for discovery. They do not contact the hosted instance.
