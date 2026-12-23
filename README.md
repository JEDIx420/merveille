# vegam.work

<img src="public/app/mark-192.png" alt="vegam.work" width="72">

vegam.work brings leads, deals, projects, tasks and client updates into one workspace. This branch is the independent white-label development line in `JEDIx420/merveille`. Start on `codex/white-label`. The historical company code remains on its own release line. Work on the Merveille brand belongs in the company fork. Never sync these two branches as a deployment step.

## Workflows and integrations

Use **Leads & deals** to track follow-ups and connect won deals to delivery projects. See [the CLI and MCP guide](docs/vegam-agents.md) to connect local tools to the same workspace. Run `npm run vegam -- help` for available commands. Agent writes require explicit opt-in and the signed-in user’s permissions.

## Branding

Edit [the identity file](brand/identity.json), the [symbol](brand/mark.svg) and [cover artwork](brand/flow.svg). Run `npm run brand` to render the icons, manifest and recovery screen. The tile color fills the Android maskable margin. Keep the app ID and start URL stable across rebrands. Commit the generated assets with the brand source. The light theme uses the ink token. The dark theme uses primary and secondary accents. Check contrast and reduced motion in both themes. The Apple icon comes from this branch’s public assets because iOS may request it outside a signed-in browser. Configure that URL and the Access application label separately when changing the host.

## Development

Use Node 22 or newer and `npm ci`. Run `npm run typecheck`, `npm test`, `npm run test:workerd` and `npm run build:studio`. Use `npx wrangler dev --local --port 8818` for a local preview of the compiled Worker. Run `npm run test:brand:browser`, `npm run test:launch:browser` and `npm run test:pwa:browser` against loopback with Playwright Chromium and WebKit installed. Fixture identities stay on loopback.

## Deployment boundary

Only the existing personal staging hostname is in scope for this branch. Keep the staging web and jobs Workers on the same dedicated database and the web Worker on its dedicated private buckets. Keep the exact-email policy, signed identities and independent administrator and project roles. Do not reuse the previous database or copy a company installation configuration into this branch. Company and unconfigured production npm deployment commands are disabled here.

This is a single-organization installation. Before onboarding unrelated organizations, implement and test organization selection, tenant-specific membership and admission, scoped jobs and private storage, export and recovery boundaries, and per-organization usage limits. In particular, the current admission reconciliation writes one dedicated allowlist. Running it once per organization against a shared policy would overwrite other organizations’ access.

See [the branch handoff](docs/next-phase/evidence/white-label.md) and [project instructions](AGENTS.md). Earlier practice-specific specifications and artwork are historical references and are excluded from the shipped app.
