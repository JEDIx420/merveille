# White-label branch · 22 December 2026

Release 2026.12.22.2 branches from `217a757` on `codex/white-label`. Plylane is the working identity. The separate company fork remains on its own Studio line. Keep the two releases independent.

## Scope and recovery

The personal deployment uses a fresh D1 with migrations through 0035 and a new pair of private R2 buckets. Only the existing verified administrator identity and grant were carried into a new organization. Initial bootstrap remains closed. Initial checks found one active administrator, one identity and no projects, files, tasks or invites. The previous workspace and private files are retained separately for recovery, including historical financial and audit records. Do not switch the live bindings back to them as a code rollback.

Templates, project marks, Home, Inbox, the client view and install artwork now use a general project vocabulary and abstract artwork. Existing workflow codes, permissions, persisted identifiers and release gates stay compatible. Stages are optional. Provider execution, outbound invitations and automatic WhatsApp remain off. The visual identity and install assets are configured at build time. Account-wide branding, DNS, plans and the company deployment are outside this release.

## Validation

The local test suite covers access, domain, template and delivery behavior. The compiled Worker browser suite uses fictional sessions for the empty workspace and failure recovery. Physical-device acceptance, multi-person UAT, full populated recovery and a commercial multi-tenant capacity review remain open.
