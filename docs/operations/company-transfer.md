# Move an existing studio to a company account

**Status** — Prepared for a technical operator. A copy needs both account owners, approval of the records to move, an agreed write freeze and a private rehearsal. The protected Studio preview and team UAT can use the same storage. Verify the authoritative database and both buckets before copying anything. A clean [company installation](company-install.md) is preferable when testing records are disposable. Keep the old site and its records intact until acceptance.

## Source code and ownership

The current GitHub repository is public. Keep sensitive files and commercial changes private. Create an **empty private** repository in the company’s organization. Import the reviewed source ZIP into an empty directory without its history. Check its SHA-256 against the supplied digest. The included wrangler.jsonc is historical configuration for the original developer environment. Use the generated company configs exclusively.

```sh
git init -b main
git add .
git diff --cached --stat
git commit -m "Import reviewed Merveille Studio release"
git remote add origin "${COMPANY_PRIVATE_GIT_URL:?Use the reviewed private destination}"
git push -u origin main
```

First review the staged paths and secrets scan privately. Keep administrative recovery with the company, restrict production branches and deployments, and give operators only necessary rights. Start with manual releases using the lockfile, Node 24 and a reviewed commit. Keep the developer's account and GitHub secrets separate. Do not connect the public repository to live company deployments. Use reviewed pull requests for later application updates.

## Cutover with data

1. Configure and rehearse the new **empty** targets following [company install](company-install.md). Use a different empty D1 for the actual import. Prepare [Access](company-access.md) before the web Worker. Verify Free capacity for the entire account, including reads, writes, backups and both copies. Hold if any allowance would be exceeded. Avoid migrating unapproved pilot records.
2. Finish open uploads, review remaining invitations and revoke obsolete ones through authorized controls, close out pending deliveries and inspect outbox state. Pause all writers including preview URLs, old and new jobs, queues and automation. Take a recent backup and record the source version and freeze time. Keep both sites inaccessible to normal users throughout verification. Never use a hosted preview to experiment with a live restore.
3. The commands below illustrate the **operator-only** copy from existing staging. Run in the original operator checkout with separate credentials for each account. Use encrypted local storage and umask 077. Confirm source ID and plan before export. Verify the company ID again after switching credentials. A SQL dump contains private records and invitation material. Never commit it or pipe it to chat. [D1 import and export](https://developers.cloudflare.com/d1/best-practices/import-export-data/).

```sh
umask 077
DIR=.private/company/transfer
WEB=.private/company/web.wrangler.jsonc
mkdir "$DIR"
# Source credentials, frozen DB
npx wrangler d1 export DB --remote --env staging --output "$DIR/source.sql"
# Switch to destination credentials and confirm the empty database ID privately.
npm run company:config -- verify &&
npx wrangler d1 execute DB --remote --config "$WEB" --file "$DIR/source.sql" &&
npx wrangler d1 export DB --remote --config "$WEB" --output "$DIR/destination.sql"
```

4. Copy **both** private buckets into empty private R2 Standard buckets. Configure [rclone](https://developers.cloudflare.com/r2/examples/rclone/) profiles named source and company, each with separate bucket-scoped credentials. The source should be read-only. Set SOURCE_FILES, SOURCE_BACKUPS and PREFIX from the reviewed names. Keep logs containing keys private. Reconcile counts and compare [actual bytes](https://rclone.org/commands/rclone_check/) on both sides. Avoid sync or delete. This verification consumes requests and bandwidth.

```sh
set -e
rclone copy "source:${SOURCE_FILES:?}" "company:${PREFIX:?}-files" --immutable
rclone copy "source:${SOURCE_BACKUPS:?}" "company:$PREFIX-backups" --immutable
rclone check "source:$SOURCE_FILES" "company:$PREFIX-files" --download
rclone check "source:$SOURCE_BACKUPS" "company:$PREFIX-backups" --download
rclone lsjson "company:$PREFIX-files" --recursive --files-only > "$DIR/files.json"
npm run company:verify-copy
```

5. The offline check uses Python 3 and SQLite on a trusted workstation. It compares both **pre-upgrade** dumps, all user schema definitions, row hashes regardless of order, bootstrap history, foreign keys and READY file sizes against the private destination inventory. Keep enough memory for each SQL dump and its in-memory database. A mismatch or unsupported dump means hold. Verify the D1 migration ledger separately against the source. If the ledger is absent, stop and reconcile migration history before applying upgrades. Never replay the initial schema into populated tables. Apply outstanding destination migrations including 0033, and deploy the protected web Worker. Keep jobs paused.
6. **Restore sign-in without changing roles.** Never bootstrap again. Review active accounts one at a time. A prior Access team's subject cannot authenticate at the new issuer. Use an exact address in the destination Access policy. A trusted infrastructure operator privately verifies the person and obtains a fresh destination Access application assertion under the existing recovery procedure. Never ask a user to send a session cookie or token in a message. Put `userId`, `email`, `expectedOldIssuer`, `expectedOldSubject`, `issuer`, `audience`, `assertion`, `reason` and boolean `confirmCompanyTransfer` set to true in a mode-600 temporary private JSON file. Run `node scripts/recover-identity.mjs company .private/company/recovery.json`. Remove the temporary input securely. The script checks the new signature, audience, email and freshness. A single D1 trigger verifies the expected old link and active membership, updates it, then writes audit evidence. It creates no role. Stale retries, conflicts and suspended accounts fail. Retain the locked historical identities of inactive users. Replace pending invitations through approved invitation controls. Respect grants and recheck old sessions and private files.
7. Rehearse sign-in and logout, private file downloads with checksums, client publication boundaries, task updates and the first invitation reconciliation. Confirm no old reminders, approvals or financial events replay. Start only the destination jobs after these checks. Repoint the application domain only after validation and owner approval. A later domain switch requires matching Access coverage, origin and AUD in both configs. Verify the old workers.dev route is disabled or still protected. Recheck links and both sign-in methods.
8. Before any destination writes, rollback means keeping the destination closed and resuming the original site and jobs. After a write, freeze both, compare audit events and reconcile changes under owner review first. Keep the former system intact and private for the agreed retention period. A code rollback cannot recover records. See [backup and recovery](backup-and-recovery.md) for the independent restore drill.
