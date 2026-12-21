# Studio navigation and access · 21 December 2026

Studio 2026.12.21.1 uses source `fac44a4` on `codex/studio-workspace`. The live company web Worker was updated in place. Earlier staging URLs are historical. Company identifiers, private configuration, access credentials and browser captures stay out of this evidence.

## Changes

- The request still verifies the signed Cloudflare identity. A single D1 statement reads the binding, active account and organisation, role grants, intake and active project memberships. Every request rechecks access. Session resolution previously used three separate queries followed by a three-statement batch.
- Migration 0034 adds four partial indexes to narrow current-user lookups and read the newest portal notifications in order. It makes no record changes.
- My Tasks starts independent project and personal reads together with eligible team and project lookups. Team membership must match the active organisation.
- A committed sidebar or dock navigation starts the corresponding reads while Next loads the destination. A result can be claimed once by that recipient, organisation, destination and URL within 2.5 seconds. Session changes, workspace mutations and history navigation discard the handoff. No shared cache, background hover reads or offline data were added.
- The access form explains the fresh sign-in window before an administrator confirms elevated access. The server still requires both confirmation and a sign-in within 15 minutes. An expired request creates no invitation.

## Checks

| Environment | Observed result |
| --- | --- |
| Local | TypeScript and 437 tests passed, including signed identity changes, index plans, expiration, cancellation and request isolation. |
| Local workerd | 21 standard and 6 direct Studio checks passed across separate runs. All 34 migrations applied to the disposable database. |
| Company OpenNext build | Build and dry run succeeded. The local Worker passed 20 private HTTP checks. |
| Local browsers | 64 loading checks with fictional API responses including a held route, plus 65 Inbox and Insights checks with the localhost service bridge. Additional desktop Chromium, 390px WebKit and 412px Chromium navigation runs saw one request per tested primary source. |
| Hosted | Migration 0034 was the only pending migration and none remained afterward. The web Worker served 100% of traffic, compressed size 1,884.79 KiB and reported startup 266 ms. Existing secret, database, both private buckets and configuration matched. No jobs change. All 12 signed-out page, API and PWA probes reached Access. Two retired staging addresses returned 404. |
| Signed-in Chrome | An open tab switched to the new release automatically after returning to it. The profile greeting persisted and the People form warned about stale sign-in before submission. The temporary release credential was revoked and failed re-verification. |

## Click to visible content

Observed through the same desktop Chrome accessibility interface. The first Inbox visit began from Profile before the release and People after it. The second visit began from My Tasks in both runs. The figures include automation overhead.

| Destination | Before | After |
| --- | ---: | ---: |
| Inbox, first visit | 1,616 ms | 958 ms |
| My Tasks | 1,944 ms | 967 ms |
| Inbox, repeat | 1,607 ms | 1,011 ms |
| Home | 2,643 ms | 1,308 ms |

The workspace had little data. These samples do not measure peak traffic, populated-workspace performance, physical phones or a latency guarantee. The reported 4–5 second delay did not recur during these checks. The owner's independent Google sign-in, multi-person acceptance and populated recovery remain separate. No paid service or fallback was enabled.
