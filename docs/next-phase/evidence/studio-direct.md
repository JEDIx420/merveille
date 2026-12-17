# Studio delivery and optional stages · 17 December 2026

[Open Studio 2026.12.17.5](https://studio-merveille-web-staging.rhelo-bible.workers.dev/overview?release=20261217-5) · [Company installation](../../operations/company-install.md) · [Data transfer](../../operations/company-transfer.md)

## Scope

The owner retired commercial workflows and activation checks for Studio. This supersedes the earlier quotation, billing, clearance and activation guidance for Studio. Existing records, permissions, audit history and backups remain intact. The existing team deployment stays separate.

- Projects, including handovers and enquiry conversions, begin with no stages unless explicitly supplied. In Overview the assigned manager can add stages, edit them or clear an unused plan. Suggestions are opt-in. Completed, dated and linked work stays protected. Existing plans were left in place.
- An assigned manager activates a draft from Overview. Activation checks current access, state and revision. It records an event without creating an acceptance, posting a payment or changing a balance.
- For additional work, the main client reviews the requested scope and the assigned manager authorizes work. Drawing approvals, material decisions, publication controls and archive protections still apply.
- Studio omits commercial navigation, setup and cost controls. Old finance links return to Overview. The dedicated commercial APIs return HTTP 410. The Studio build uses `NEXT_PUBLIC_STUDIO_DELIVERY=direct`. Use `npm run build:studio` for the existing named preview and `npm run build:company` with generated company configs for a transfer. The original build retains historical capabilities.

## Checks

Application commit `3415c21` on `codex/studio-workspace` shipped as protected preview `8d0f832e-db36-4095-bd56-50570731f207`. Upload measured 1878.50 KiB compressed and Worker startup measured 199 ms. The original team address stayed at 100% on `364b339c-36d3-4b6f-8362-1516e9cd2d19`. No remote migration or live project edit ran.

- Typecheck and 429 tests passed. Local workerd passed 21 baseline checks and six checks with `CHECK_STUDIO_DELIVERY=1 npm run test:workerd`, including direct activation and stage persistence.
- The compiled Worker passed `node scripts/check-studio-delivery.mjs` with fictional records on desktop Chromium, iPhone-sized WebKit and Pixel-sized Chromium. Checks included server redirects, retired endpoints, blank creation, handover, manager activation, adding and clearing stages, client review and authorization. Also passed 152 phone route checks across light and dark, 26 launch scenarios, 58 loading checks and three PWA runs.
- All 32 signed-out checks reached Cloudflare Access. Signed-in Chrome showed the current release, empty plan, collapsed suggestions and one manually added stage at phone widths. The expanded menu omitted finance and the old finance URL returned to Home. The form was discarded.
- Physical installation, multi-person acceptance, sustained free capacity, company provisioning and populated restore remain unverified. Rehearse the data transfer privately. Source alone carries no database, file objects, identities or secrets.
