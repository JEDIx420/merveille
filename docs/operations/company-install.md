# Install Merveille in Julia’s Cloudflare account

**Studio 2026.12.17.5** · Start with the [reviewed Studio branch](https://github.com/JEDIx420/merveille/tree/codex/studio-workspace). Use `npm run build:company` below for optional stages, direct manager activation and local artwork. Regenerate the company configs so the notification Worker also omits invoice reminders. The preview uses its own icon host. Keep that host out of the company build. See [the transfer guide](company-transfer.md) before moving any records.

**For the technical operator.** Use the reviewed application checkout and lockfile from the company’s private GitHub repository. Julia will use the portal in a browser after setup. Day one is for account setup and rehearsal. Day two is for a controlled cutover if the checks below pass. Keep the existing site available until the company verifies the replacement.

**Choose the data path first.** A clean install starts with a fresh, empty company database. If the company needs existing records, agree on the migration, freeze window, file verification and recovery point before starting. Follow the [source and data transfer procedure](company-transfer.md). A Git clone transfers neither D1 rows nor R2 files. Never bootstrap an administrator on a restored database.

## 1. Prepare the private settings

Use the company account and a clean checkout with Node 24. Clear inherited deployment variables and local credentials from any previous installation. Run from the repository root.

```sh
npm ci
node scripts/company-config.mjs init
```

The command creates `.private/company/install.json` once and prints the resource names. Keep the file private and untracked. It contains identifiers only. The tool never contacts Cloudflare, registers a domain, buys a plan or provisions a resource.

In Julia’s account, check available [Free capacity](../next-phase/01-scope-and-free-tier-baseline.md) and create the following resources only within the approved budget. The default prefix is `merveille`. If you change it, replace that prefix in **every** name.

| Resource | Default name | What to check |
| --- | --- | --- |
| Workers | `merveille-web`, `merveille-jobs` | Choose unused names. Deployment creates the Workers. Only web has an ingress address. |
| D1 | `merveille-data` | Both Workers must point to this same company database. |
| R2 Standard | `merveille-files`, `merveille-backups` | Separate private buckets. Disable public development URLs and custom domains. Verify both with the dashboard. |
| Queues | `merveille-notifications`, `merveille-notifications-dead` | Create both queues. Leave the consumer for the jobs deployment. |

Use [company Access setup](company-access.md) to protect the whole web hostname before opening it. Allow the approved first administrator’s exact email through a dedicated policy. Keep email codes enabled. Optional Google sign-in uses the same protected Access application.

Complete the generated file using identifiers from this account.

| Field | Value |
| --- | --- |
| `prefix` | 3–32 lowercase letters, digits and internal hyphens, starting with a letter. |
| `accountId`, `databaseId` | Company Cloudflare account ID and the new D1 UUID. |
| `origin` | The exact HTTPS address, no trailing slash. Use a company host in an active Cloudflare zone or `https://merveille-web.ACCOUNT-SUBDOMAIN.workers.dev` with the real lowercase company subdomain and chosen Worker name. |
| `issuer`, `audience` | Exact `https://TEAM.cloudflareaccess.com` issuer and the application’s 64-character AUD tag. |
| `appId`, `policyId` | Access application UUID and its dedicated, reusable, exact-email allow policy UUID. |
| `otpIdpId`, `googleIdpId` | Access provider UUIDs. Enter the email-code provider. Leave Google empty unless configured and verified. |

```sh
node scripts/company-config.mjs check
node scripts/company-config.mjs generate
node scripts/company-config.mjs verify
```

Check catches malformed settings and reuse of the original staging resources. Generate writes two independent configs under `.private/company/`. Verify fails if either file is missing or differs from those settings. Edit only `install.json`, then regenerate and recheck. The web config uses a single [custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) or an Access-protected [workers.dev address](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). Both Workers disable preview URLs, scheduled automation execution and WhatsApp API delivery. No AI provider is needed.

## 2. Rehearse locally

The following commands use only the generated configs. The first two lines define shell variables used below. Repeat them in a new terminal. Never add `--env` or use the repository’s existing staging or production scripts for the company installation.

```sh
WEB=.private/company/web.wrangler.jsonc
JOBS=.private/company/jobs.wrangler.jsonc
npm run typecheck
npm test
npm run build:company
npx wrangler deploy --dry-run --config "$WEB"
npx wrangler deploy --dry-run --config "$JOBS"
npx wrangler d1 migrations apply DB --local --config "$WEB" --persist-to .private/company/rehearsal
```

Review both bundles, asset counts, bindings, host and queue names. The jobs Worker uses one Cron trigger every 15 minutes, batches of up to 10 messages and five retries before dead-letter handling. This schedule processes invitation reconciliation and notifications. **It does not schedule backups.** Arrange a separate monitored recovery process.

## 3. Deploy only after the company checks pass

These commands change the selected company account. Confirm its ID with `npx wrangler whoami --config "$WEB"`, check the D1 UUID and resource names in the dashboard, and perform the [Access checks](company-access.md). A matching local file cannot prove resource ownership, a private bucket policy, Access admission or free capacity. Stop if any target differs. Switching on a Workers custom domain changes live routing and DNS. Use a dedicated unused hostname until the planned cutover.

For the first upload, supply the new policy-scoped `ACCESS_API_TOKEN` as a [Worker secret](https://developers.cloudflare.com/workers/configuration/secrets/) to **both** Workers. Use a private, mode-0600 JSON file supplied by the company secret manager, outside the repository, containing only the key `ACCESS_API_TOKEN` and its value. Set `COMPANY_SECRETS_FILE` to the file’s path. Keep the deployment credential separate. Never put a token in a shell argument or Git.

For an **empty company database** apply [D1 migrations](https://developers.cloudflare.com/d1/cli-commands/) first. For transferred records follow the agreed restore and migration order instead. Keep jobs off during restore and until invitation identities and notifications are reconciled.

```sh
node scripts/company-config.mjs verify &&
npx wrangler d1 migrations apply DB --remote --config "$WEB" &&
npx wrangler d1 migrations list DB --remote --config "$WEB" &&
npx wrangler deploy --config "$WEB" --secrets-file "${COMPANY_SECRETS_FILE:?Set the protected file path}"
```

Check the hostname in a signed-out browser. Verify Access challenges both a page and an API route, rejects an uninvited address and accepts only the approved identity.

For an empty installation, prepare `.private/company/bootstrap.json` with `email` set to the privately approved first administrator, `origin` exactly matching the settings, and `accessAdmissionConfirmed` set to boolean `true` only after checking admission. Run once.

```sh
node scripts/bootstrap-admin.mjs company .private/company/bootstrap.json
```

Give the intended person private access to the link in `.private/company/bootstrap-link.txt`. It expires in 72 hours. The person must accept as themselves. The initial invitation grants ADMIN only. Add a second individually approved administrator for continuity. Remove the invitation link and bootstrap input after acceptance.

For a restored installation, the operator can run `node scripts/recover-identity.mjs company .private/company/recovery.json` only for an explicitly approved [identity recovery](real-account-handoff.md). It requires the company issuer, AUD, fresh signed assertion, exact email, user ID, reason and expected prior subject, or explicit `linkUnbound` for an eligible unbound account. It cannot silently move an identity across issuers or reactivate a suspended user. Reconcile restored identities privately before opening the site.

After verifying the current users and pending work, start the jobs Worker.

```sh
node scripts/company-config.mjs verify &&
npx wrangler deploy --config "$JOBS" --secrets-file "${COMPANY_SECRETS_FILE:?Set the protected file path}"
```

Remove the temporary secret file. After the initial secret upload, subsequent code deployments can use the same verified configs and existing Worker secrets. Rotate through the approved secret manager.

## 4. Accept or hold

- Test with separately invited identities and fictional records. Verify invitation, acceptance, suspension, denied private downloads, manager actions and client-visible publications. Confirm no public preview or jobs route.
- Observe successful Cron runs and queue processing, then measure actual CPU, failures and daily account use under representative load. [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) allows 10 ms CPU per HTTP request or Cron invocation. Check [D1](https://developers.cloudflare.com/d1/platform/pricing/), [Queues](https://developers.cloudflare.com/queues/platform/pricing/) and [R2](https://developers.cloudflare.com/r2/pricing/) across the entire account. R2 Standard’s 10 GB-month allowance includes backups and rotation overlap. Metered usage can exceed the allowance. Stop before overage.
- Restore populated records and actual file bytes into isolation. Compare checksums, permissions and history. Record deployment versions, migration state, recovery point and organizational acceptance privately.
- If a check fails, hold cutover. Preserve the old installation and reconcile any divergent writes before redirecting users. A Worker rollback does not undo D1 changes or recover lost objects.

## Connect invitation email on Studio 2026.12.22.1

For an existing company installation, verify both generated configurations, the authenticated company account, the recovery point and the pending migrations. Apply migration `0035_invitation_mail.sql` before updating the web and jobs Workers with their existing bindings and secrets. Do not repeat bootstrap or import old invitations. No sender is enabled by the migration alone.

1. In the company’s Resend account, [verify a dedicated sending subdomain](https://resend.com/docs/dashboard/domains/introduction) with the DNS owner. Add only the indicated DKIM, SPF and bounce MX records for that subdomain. Keep inbound mail, open tracking and click tracking off. Leave the root website, nameservers and inbox records unchanged. Stay on Free. Use a [sending-only key](https://resend.com/docs/dashboard/api-keys/introduction) restricted to this one domain. Keep it in company secret storage.
2. Set `MERVEILLE_MAIL_SENDER` to an address on the verified domain. Optionally set `MERVEILLE_MAIL_REPLY_TO` to the company mailbox. Set `MERVEILLE_DEPLOY_PROFILE` when using a named Wrangler profile and confirm the company account. Pipe the key from secret storage to the commands below on standard input. Keep it out of arguments and logs.
3. For a transport test, set `MERVEILLE_TEST_RECIPIENTS` privately to one or two approved addresses separated by a comma. Run `node scripts/company-invitation-email.mjs --test-delivery` with the key on stdin. Each recipient gets a separate message with no invitation or permissions. Check delivery in Resend before repeating. Clear the recipient variable.
4. For initial connection, run `node scripts/company-invitation-email.mjs --install` with the restricted key on stdin. This installs a consistent `INVITATION_RESEND` [Worker secret](https://developers.cloudflare.com/workers/configuration/secrets/) on jobs first and web second. It includes an independent random encryption key. The script refuses to replace existing credentials. If setup stops after jobs only, verify web is still disconnected and there is no pending mail before removing the partial jobs secret and repeating setup.
5. Verify a newly approved invitation with a consenting recipient. Check the company hostname, expiry, login, acceptance, assigned permissions and rejection of reuse. A Resend message ID indicates provider acceptance. Check inbox delivery separately. Monitor quotas and failures. To pause new automatic delivery, disable the web sender first. Drain outstanding mail or revoke pending invitations deliberately before rotating encryption keys.

Cloudflare login codes and Google sign-in are independent of invitation email. No Gmail API or change to Access, billing or WhatsApp is required.
