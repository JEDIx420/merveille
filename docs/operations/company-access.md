# Company sign-in

Cloudflare Access displays the login choices before a request reaches Merveille. A visitor sees **Google** and **One-time PIN** there when both are enabled. Selecting Google uses the invited address and the company's Access session. The portal never handles a Google password or requests a mailbox scope. Keep email codes available to invited clients and consultants.

## First configure email codes

1. In the company’s Zero Trust account, record the team domain and enable [One-time PIN](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/).
2. Create a **self-hosted** application covering the exact web hostname and all paths, including /api and /invite. Use one hostname per application. Explicitly select the OTP provider. Disable WARP authentication shortcuts, preflight bypass and automatic IdP redirection. Confirm no other application takes precedence for a path on this host. Protect workers.dev through Cloudflare’s Worker Access integration if using that address. Use a company domain if full coverage cannot be verified.
3. Attach a single dedicated reusable **Allow** policy. Set Include to the individually verified administrator email only for a new installation, or the reviewed initial transfer address for a restore. Set Require to the OTP login method. Never grant Everyone, an entire email domain, a provider or a bypass. Preserve any additional company restrictions. See [how rules combine](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/).
4. In the [company settings](company-install.md), enter the exact origin, issuer including https, application AUD, application ID, policy ID and OTP provider ID. Leave `googleIdpId` empty for email alone. These are identifiers only. Never place a password, OAuth secret or API token here.

## Add Google when the owner is ready

1. Follow [Cloudflare’s Google provider setup](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/google/). In a company-owned Google Cloud project, create a web OAuth client. Use the **Access team domain** as the JavaScript origin and `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback` for the redirect. The project website domain is a separate setting. Test users and the consent audience must cover the people who will actually sign in, including invited outsiders if appropriate.
2. Enter the client ID and secret only in the company’s Zero Trust Google provider. Run the provider test. Select **Google** (standard Google, type google) and **One-time PIN** explicitly in the Access app. Turn off automatic redirection so a choice appears. Keep a working administrator session and test email-code fallback in another browser.
3. During the switch, pause scheduled admission reconciliation and invitation edits. With exactly these two providers selected on the app, remove only the OTP-only login-method requirement from the dedicated policy. Leave its exact-email Include list, exclusions and extra requirements intact. Two required methods would demand both on one login. Adding providers as separate Include rules would expand admission. The sync rejects a conflicting configuration instead of removing restrictions.
4. Add the Google provider UUID to `googleIdpId` and regenerate **both** Worker configurations. Run the check below, then release both Workers during the same window. An old email-only jobs Worker would restore the OTP restriction on its next run. To revert, pause sync, restore the OTP-only policy and provider selection, clear the Google ID and regenerate and deploy both configs before resuming.

## Verify privately

Use a short-lived operator token restricted to reading the intended account’s Zero Trust organization, Access apps, policies and identity providers. Supply it as `CLOUDFLARE_API_TOKEN` using the operator’s secret manager. Run on Node 24. The CLI sends only GET requests and never prints policy addresses, credential values or provider responses.

```sh
npm run company:config -- generate
npm run company:access
```

Check the [application](https://developers.cloudflare.com/api/zero-trust/access/applications/methods/get/), [team domain](https://developers.cloudflare.com/api/zero-trust/organization/methods/get/) and [providers](https://developers.cloudflare.com/api/zero-trust/identity-providers/methods/get/) privately if the check fails. Check the roster manually even after a pass. Use a **different**, tightly scoped company Worker secret named `ACCESS_API_TOKEN` for dedicated policy read/write and application read. Limit administration of this account. Account-scoped policy permissions can reach more resources than the intended policy.

Test both methods with the same invited account, an unrelated account, an expired invitation, a suspended account and a signed-out private URL. Confirm the same user, roles and projects after switching methods. Access assertions must match the configured issuer, audience, signed subject and the stored email. A changed subject needs verified [identity recovery](company-transfer.md). Never grant a second membership as a shortcut. After one scheduled sync, repeat both methods and check a second invited identity. Roll back if any expected restriction changes.
