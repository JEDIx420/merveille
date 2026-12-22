# White-label branch · 22 December 2026

Release 2026.12.22.2 branches from `217a757` on `codex/white-label`. Plylane is the working identity. The separate company fork remains on its own Studio line. Keep the two releases independent.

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
