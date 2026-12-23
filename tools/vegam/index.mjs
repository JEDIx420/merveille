#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { ClientError, login, message, workspace } from "./workspace.mjs";
import { serve } from "./mcp.mjs";

const usage = `vegam.work
  node tools/vegam/index.mjs login
  node tools/vegam/index.mjs key
  node tools/vegam/index.mjs tools [--write]
  node tools/vegam/index.mjs mcp [--write]
  node tools/vegam/index.mjs <tool> [--write] [JSON | -]

Use - to read a JSON object from stdin. Writes are off by default.
Run tools to see the full input schemas. See docs/vegam-agents.md.`;

async function readArgs(value) {
  if (value === undefined) return {};
  if (value === "-") {
    value = "";
    process.stdin.setEncoding("utf8");
    for await (const chunk of process.stdin) {
      value += chunk;
      if (value.length > 65536) throw new ClientError("Input too large.");
    }
  }
  try {
    return JSON.parse(value);
  } catch {
    throw new ClientError("Expected one JSON object or - for stdin.");
  }
}

async function main([command = "help", ...args]) {
  const write = args[0] === "--write";
  if (write) args.shift();
  const client = workspace({ write });
  if (command === "help" || command === "--help") {
    console.log(usage);
    for (const tool of workspace({ write: true }).tools) console.log("  " + tool.name + (tool.annotations.readOnlyHint ? "" : " --write"));
    return;
  }
  if (args.length > 1 || (args.length && ["login", "key", "mcp", "tools"].includes(command))) throw new ClientError(usage);
  if (command === "key") return console.log(randomUUID());
  if (command === "mcp") return serve(client);
  if (command === "tools") return console.log(JSON.stringify(client.tools, null, 2));
  if (command === "login") {
    await login();
    command = "whoami";
  }
  const result = await client.call(command, await readArgs(args[0]));
  console.log(JSON.stringify(result, null, 2));
}

main(process.argv.slice(2)).catch(error => {
  process.stderr.write(message(error) + "\n");
  process.exitCode = 1;
});
