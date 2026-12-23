# Sales and delivery · 23 December 2026

Release 2026.12.23.2 runs source `b090b13` on the independent personal Worker. **Leads & deals** appears after Projects for authorized users. Search includes source and email. The Deals view groups discussion, proposal and won work. Only an active administrator can link a won deal to an eligible project in the same workspace. The link changes neither project state nor membership. Intake alone does not expose project identifiers.

The [local CLI and MCP server](../../vegam-agents.md) uses the current user's Access session and existing server permissions. Seven read actions are available by default. Five write actions require explicit opt-in. No new public endpoint or unattended login was enabled.

## Checks

- TypeScript, 460 tests and the OpenNext build passed. Local workerd passed 22 standard checks and seven direct-delivery checks.
- Chromium and WebKit exercised 24 screen and viewport combinations, ten role checks, installation and recovery, and four deal walkthroughs with isolated fixtures. Disabling speculative detail navigation reduced requests to deal detail pages from 59 to 8 in the same four walkthroughs. These are test request counts, not latency measurements.
- The official Python MCP client negotiated stdio, listed both tool sets and checked rejection of invalid calls. Route tests used disposable identities and SQLite. A live CLI or MCP login was not tested.
- The web Worker shipped at 1,883.27 KiB compressed with 160 ms startup and 100% traffic. Thirteen signed-out paths required Access. An existing signed-in tab picked up the new release, loaded the private pipeline, filtered deals and opened a linked active project and current stage.
- The initial owner-requested data import used domain validation and an authenticated operator, guarded against a changed owner or nonempty tables. Live counts, assignments and the deal link were verified. Private input and verification artifacts are excluded from source control. No contacts were invited or messaged. No changes to the company fork, jobs, plans or Access policies. Physical devices, multi-person acceptance and populated recovery are still separate checks.

# vegam.work · 23 December 2026

Release 2026.12.23.1 uses commit `6ad55de` on `codex/white-label`. The existing personal address and installed app ID remain stable. The wordmark, V-shaped check, app icons, loading and recovery screens, Home and Inbox illustrations and invitation template share the new brand. The dedicated Access application and the single workspace now display vegam.work. The workspace update matched one active organization by its previous name and left its ID intact.

## Verification

- TypeScript and 447 Vitest tests passed. Local workerd passed 22 core checks and seven direct-workspace checks.
- The OpenNext build ran locally in Wrangler. Chromium and WebKit passed 24 page and viewport combinations from 320 to 1280 pixels, ten mobile role checks, install and reconnection checks and 26 launch and recovery scenarios.
- Cloudflare reports both personal Workers at 100% on the release. Web compressed to 1,878.92 KiB with 145 ms startup. Jobs compressed to 25.19 KiB with 3 ms startup. These are deployment measurements. They do not establish per-request latency or workload capacity.
- All eleven tested signed-out paths redirected to the expected Access application. The login page displayed vegam.work and retained email-code sign-in. The existing authenticated Chrome tab updated automatically to the new release on return. The live logo and install label rendered, and the published Apple touch icon matched the generated file byte for byte.

The company installation, sign-in policies, domain configuration, plans and storage bindings stayed separate and unchanged. Mail delivery remains off. Physical-device installation, multi-person UAT, populated recovery and multi-tenant capacity still require separate verification.

# White-label branch · 22 December 2026

Release 2026.12.22.2 branches from `217a757` on `codex/white-label`. Plylane was the initial working identity. The separate company fork remains on its own Studio line. Keep the two releases independent.

## Scope and recovery

The personal deployment uses a fresh D1 with migrations through 0035 and a new pair of private R2 buckets. Only the existing verified administrator identity and grant were carried into a new organization. Initial bootstrap remains closed. Initial checks found one active administrator, one identity and no projects, files, tasks or invites. The previous workspace and private files are retained separately for recovery, including historical financial and audit records. Do not switch the live bindings back to them as a code rollback.

Templates, project marks, Home, Inbox, the client view and install artwork now use a general project vocabulary and abstract artwork. Existing workflow codes, permissions, persisted identifiers and release gates stay compatible. Stages are optional. Provider execution, outbound invitations and automatic WhatsApp remain off. The visual identity and install assets are configured at build time. Account-wide branding, DNS, plans and the company deployment are outside this release.

## Validation

The local test suite covers access, domain, template and delivery behavior. The compiled Worker browser suite uses fictional sessions for the empty workspace and failure recovery. Physical-device acceptance, multi-person UAT, full populated recovery and a commercial multi-tenant capacity review remain open.

## Hosted check

The personal web and jobs Workers serve commit `a977305` from this branch. The web Worker compressed to 1,859.22 KiB with 286 ms startup and jobs to 25.13 KiB with 3 ms startup. Both reference the fresh database. The project file and backup bindings point to separate new private buckets. Preview URLs remain off. Startup measurements do not measure application request latency or prove multi-tenant capacity.

The authenticated People screen showed one active admin, no outstanding invitations and a successful sign-in policy refresh. The dedicated Access policy contained only the retained address and required One-time PIN. Home showed no projects or tasks. The new project form offered the retained account as manager without requiring stages. No test project was created on the hosted workspace.

Eleven unauthenticated paths per installation redirected to their own expected Access issuer and audience. The company sign-in retained its original brand, Google and email-code choices. Its tracked branch was still at `217a757`. This was a read-only check.

## Reproducible checks

- TypeScript, 447 Vitest tests across 64 files, 22 local workerd checks and the compiled OpenNext build passed.
- The empty workspace rendered in 12 page and viewport combinations covering desktop Chromium, phone Chromium and phone WebKit. The launch checks covered 26 simulated scenarios across two mobile profiles.
- The PWA checks covered icon dimensions, installability, offline fallback, reconnect, standalone mode and touch navigation. The public Apple icon matched the generated image byte for byte.
- The handoff checker verifies documentation separately from application behavior.
