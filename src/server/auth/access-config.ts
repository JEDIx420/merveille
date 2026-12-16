/** Shared by the invitation worker and the read-only company setup check. */
type AccessTarget = {
  appId: string;
  audience: string;
  origin: string;
  policyId: string;
  otpIdpId: string;
  googleIdpId?: string;
};

type AccessApp = {
  id?: string;
  type?: string;
  aud?: string;
  domain?: string;
  destinations?: { type: string; uri: string }[];
  self_hosted_domains?: string[];
  policies?: { id: string }[];
  allowed_idps?: string[];
  auto_redirect_to_identity?: boolean;
  allow_authenticate_via_warp?: boolean;
  options_preflight_bypass?: boolean;
};

type AccessPolicy = {
  id?: string;
  decision?: string;
  app_count?: number;
  include?: { email?: { email?: string } }[];
  require?: { login_method?: { id?: string } }[];
};

export function matchesApplication(app: AccessApp, c: AccessTarget) {
  const providers = [c.otpIdpId, c.googleIdpId].filter(
    (id): id is string => !!id,
  );
  const domain = new URL(c.origin).hostname;
  return (
    app.id === c.appId &&
    app.type === "self_hosted" &&
    app.aud === c.audience &&
    !!c.audience &&
    app.domain === domain &&
    (!app.destinations?.length ||
      app.destinations.every((d) => d.type === "public" && d.uri === domain)) &&
    (!app.self_hosted_domains?.length ||
      app.self_hosted_domains.every((d) => d === domain)) &&
    app.policies?.length === 1 &&
    app.policies[0].id === c.policyId &&
    app.allowed_idps?.length === providers.length &&
    new Set(providers).size === providers.length &&
    providers.every((id) => app.allowed_idps!.includes(id)) &&
    !app.allow_authenticate_via_warp &&
    !app.options_preflight_bypass &&
    (!c.googleIdpId || !app.auto_redirect_to_identity)
  );
}

export function matchesPolicy(policy: AccessPolicy, c: AccessTarget) {
  // Login methods on one policy's Require list are ANDed. The application
  // selects the two alternatives. Include remains a list of exact emails.
  const methods = (policy.require ?? []).filter((r) => "login_method" in r);
  return (
    policy.id === c.policyId &&
    policy.decision === "allow" &&
    policy.app_count === 1 &&
    !!policy.include?.length &&
    policy.include.every(
      (rule) =>
        Object.keys(rule).length === 1 &&
        typeof rule.email?.email === "string" &&
        /^[^@*\s]+@[^@*\s]+\.[^@*\s]+$/.test(rule.email.email),
    ) &&
    (c.googleIdpId
      ? methods.length === 0
      : methods.length === 1 && methods[0].login_method?.id === c.otpIdpId)
  );
}
