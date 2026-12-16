# Studio invitation repair · 16 December 2026

## Why the email never arrived

Studio used staging data and the same Access application. Staging web and jobs had the dedicated Access credential. The named Studio preview had no secrets. Both reported invitations showed pending setup and zero attempts, and both had subsequently been revoked. A link could be copied even though the address had never been added to the sign-in policy. [Cloudflare sends an email code only to an allowed address](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/). [Preview secrets do not inherit production configuration](https://developers.cloudflare.com/workers/previews/configuration/).

## Operating the repaired flow

1. Administrators open **People & access** directly under Automations in the desktop or mobile menu. Check the exact address, project and role. For a new representative, **Share with client** in a project limits the invitation to that project. Do not add staff privileges for client viewing.
2. Wait for **Ready to share**. Copy the private link or use **Show private link** on the receipt. The administrator delivers it privately. Cloudflare sends the sign-in code when the recipient requests one. Creating the invitation does not send mail.
3. **Retry sign-in setup** preserves the original link. A revoked link stays disabled. **Reissue** requires confirmation, replaces the old link and keeps the original grants. Use a new invitation when the scope is different. If the recipient is already a user, review that person’s existing access.
4. Open the link in a separate browser profile if the device is already signed in as another person. Use the exact invited mailbox, enter the latest code, then select **Accept invitation**. If the login redirect discarded the link fragment, reopen the original link or paste it in the same workspace’s recovery form. Only the single-use digest and the matching verified identity can activate the invitation.

## Deployment scope

Only the named, protected Studio preview uses the staging web service binding. A validated administrator request calls the fixed admission endpoint through the binding. Staging verifies the signed assertion independently and reconciles the dedicated exact-email policy from D1. No arbitrary target, cookie, email list or invitation payload is forwarded. No manual ready override remains in Studio. The specific invitation must still be pending, unexpired and ready after the sync. Reissue and revocation queue their intended changes. Acceptance rechecks the token digest in the database transaction.

A separate company installation supplies its own dedicated policy credentials on its web and jobs Workers as described in [company setup](../../operations/company-install.md). It must not use the Studio binding. Keep the named Studio preview on the same protected Access audience and staging database as long as this connection is used. Changing the staging service, namespace or policy requires another review.

## Browser findings and follow-up

One explicitly approved test address had a revoked invitation for a client representative on one project. In the administrator's Chrome session, reissuing that invitation produced Ready to share. The isolated browser could not read the Chrome clipboard. After adding manual selection and reissuing the same invitation, the private link opened in the separate browser. A fresh sign-in code arrived in the intended Outlook inbox. Cloudflare accepted that code and returned to Accept invitation without requiring the recovery form. Open workspace led to one project. The profile matched the invited mailbox, the session survived a reload, and People & access showed Accepted. The client grant remains active. No other invitation was reissued. The second mailbox remains untested and its link stays revoked.

The representative saw unnecessary team controls on Updates even though the server restricts those operations. Studio now uses the same project permissions as the service for draft and note controls, and limits review actions to the assigned manager. Drawings describes released plans to clients. Document operations, changes and site issues also follow the viewer's grants. The server rejects a private site comment from a person without permission before saving it. No project content was created or changed in the hosted check.

## Verification

- TypeScript, 422 tests across 62 files and all 19 workerd groups passed. The final OpenNext build completed and the Wrangler dry run measured 1,860.09 KiB gzip.
- The invitation release passed 26 compiled checks using local fixtures and simulated browser responses. The Studio workspace check timed out once while closing a task drawer under parallel load. An isolated rerun passed all 298 assertions.
- The follow-up release reran ten relevant groups on the local Worker. Both themes covered 145 route and viewport combinations each without reported overflow, browser errors or contrast failures. Other groups covered private HTTP, client sharing, invitation acceptance and recovery, invitation readiness, onboarding, commercial history, client space and guides. The client checks covered main client, representative and archived access. All 64 guide checks passed.
- Real Outlook code delivery and acceptance were verified on the protected Studio preview at source `488e7d5`. The deployment shared the staging D1 and Access policy. The original UAT allocation stayed at `364b339c-36d3-4b6f-8362-1516e9cd2d19` with 100% traffic.
- The final [Studio preview](https://studio-merveille-web-staging.rhelo-bible.workers.dev/projects) uses source `47fd10c`, version `d7e4c131-3cd6-4d7e-8bac-166775b7a5cd`. All 20 signed-out routes across the alias and version redirected to Access. The same live representative account opened Overview, Drawings, Updates, Materials, Documents, Permits, Changes and Site issues. Updates no longer offered staff drafting or private notes. The project had no published updates or released drawings. Populated cases used local fixtures. The administrator saw People & access above the collapsed Workspace tools, one accepted invitation and one still revoked.
- Multi-person acceptance, company setup, live Google sign-in, migration, populated recovery and measured Free capacity remain open. No paid plan, new mail provider or automatic invitation sender was enabled.
