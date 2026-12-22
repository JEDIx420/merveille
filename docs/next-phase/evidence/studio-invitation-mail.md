# Studio invitation delivery · 22 December 2026

Studio 2026.12.22.1 on `codex/studio-workspace` is locally verified. Production rollout, sender domain verification, hosted sign-in return and actual recipient delivery remain open. The previous release created a private link for manual sharing. Cloudflare login codes and signing in with Google did not send that link.

## Behavior

An existing administrator creates or intentionally reissues an invitation. Elevated permissions still require explicit confirmation and a recent verified sign-in. The 15 minutes are measured **since** sign-in. The administrator can verify immediately and return to a one-use draft in the same tab and workspace for ten minutes. A draft contains no token or confirmation. Resuming never submits it.

When the company sender is configured, creation saves the invitation and an encrypted delivery record in one D1 batch. The web Worker attempts delivery once Access confirms the exact invitation is ready. The existing jobs schedule handles pending admission and bounded retries, up to two messages per run per workspace. A per-version Resend idempotency key stays constant on throttled retries. Sending stops on an uncertain acknowledgement. The UI distinguishes acceptance by Resend from a queued, uncertain or failed send. Expiry, replacement, acceptance and revocation invalidate pending delivery. Unconfigured installations retain manual delivery. No old invitations are mailed automatically.

## Local evidence

| Check | Observed result |
| --- | --- |
| Type check and unit tests | 446 tests in 64 files passed. Nine mail cases used migrated SQLite and simulated Resend responses. |
| Local workerd | 22 standard and 7 direct Studio checks passed, including D1 creation of an encrypted delivery record and disposal on acceptance. |
| Company build and Wrangler dry runs | OpenNext completed. Compressed web bundle 1,877.88 KiB and jobs bundle 25.06 KiB. |
| Local Worker HTTP | 20 private-route checks passed with no authenticated writes. |
| Sender setup | A local rehearsal used simulated Resend responses and separate recipients. No workspace identity or permissions are created by the transport check. |
| Browser UI | Desktop and 375 px readiness and retry checks, link cleanup, malformed and recovery cases passed. WebKit 390 px and Chromium 412 px passed draft restoration, identity isolation and simulated Resend success and uncertainty. Local browser checks used fictional identities and fixture endpoints. |

Run [company setup](../../operations/company-install.md) before the [device walkthrough](../../../walkthrough.md). Verify both delivery tests separately, then test a real administrator-approved invitation and exact-identity acceptance. Check provider limits, Worker CPU and scheduled retry behavior on the company Free installation. Physical devices, team acceptance, real backup and populated recovery remain outstanding. No test requires new workspace permissions for the operator.

## Original staging restored · 22 December 2026

The original staging web Worker now serves the direct Studio build from `8342d94` at 100% traffic. The named Preview remains offline. The company installation, jobs, Access rules, user grants and mail configuration were unchanged.

- Verified the existing active administrator, identity issuer, membership and email allowlist. The dashboard showed 2,456 of 100,000 daily requests before release. No new subscriptions or services were enabled.
- Saved a private D1 export and recovery bookmark. Rehearsed 0033–0035 on the export. SQLite integrity and foreign keys passed, and existing user, role, invitation, project and audit counts were preserved. Applied the three migrations to staging and verified none remained.
- OpenNext and the Wrangler dry run succeeded. The compressed Worker was 1,887.38 KiB with 190 ms reported startup. The active version retained the expected D1, private buckets, Access settings and secret binding.
- Two paths initially returned 404 during route propagation. After retrying, all 12 signed-out page, API and PWA checks redirected to the expected Access team. Chrome displayed the email-code sign-in screen. The retired Preview returned 404. A new authenticated session and actual mail delivery remain untested.
