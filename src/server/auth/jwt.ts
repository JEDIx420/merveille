import { createRemoteJWKSet, jwtVerify, jwksCache, type JWKSCacheInput } from "jose";

// Only trusted public certificate data is reusable across requests. Resolvers,
// pending network I/O, JWTs and authorization results stay request-local.
const publicCertificates = new Map<string, JWKSCacheInput>();
function accessKeys(issuer: string) {
  const saved = publicCertificates.get(issuer);
  const snapshot: JWKSCacheInput = saved ? { ...saved } : {};
  const keys = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`), {
    [jwksCache]: snapshot,
    timeoutDuration: 5000,
    cooldownDuration: 30000,
    cacheMaxAge: 600000,
  });
  return { keys, remember: () => {
    if (!snapshot.jwks || !snapshot.uat) return;
    if (!publicCertificates.has(issuer) && publicCertificates.size >= 4)
      publicCertificates.delete(publicCertificates.keys().next().value!);
    const previous = publicCertificates.get(issuer);
    if (!previous?.uat || snapshot.uat >= previous.uat)
      publicCertificates.set(issuer, snapshot);
  } };
}
export interface AccessJwtPayload {
  aud: string[];
  email: string;
  sub: string;
  iss: string;
  iat: number;
  nbf: number;
  exp: number;
  type: string;
}
export interface AccessJwtValidationResult {
  valid: boolean;
  payload?: AccessJwtPayload;
  error?: string;
}
export async function validateAccessJwt(
  jwt: string | null | undefined,
  env: CloudflareEnv,
): Promise<AccessJwtValidationResult> {
  try {
    const issuer = env.ACCESS_ISSUER?.replace(/\/+$/, "");
    if (
      !issuer ||
      !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
      !env.ACCESS_AUDIENCE ||
      env.ACCESS_AUDIENCE.includes("__REPLACE")
    )
      throw new Error("Identity provider setup is incomplete.");
    if (!jwt) throw new Error("Sign in with your invited email account.");
    const certificates = accessKeys(issuer);
    const { payload } = await jwtVerify(jwt, certificates.keys, {
      issuer,
      audience: env.ACCESS_AUDIENCE,
      algorithms: ["RS256"],
      requiredClaims: ["sub", "email", "exp", "iat", "iss", "aud"],
      clockTolerance: 30,
    }).finally(certificates.remember);
    if (
      typeof payload.iat !== "number" ||
      payload.iat > Math.floor(Date.now() / 1000) + 30 ||
      typeof payload.exp !== "number" ||
      payload.exp <= payload.iat
    )
      throw new Error("Invalid identity issue time.");
    if (
      payload.type !== "app" ||
      typeof payload.email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email) ||
      typeof payload.sub !== "string" ||
      !payload.sub.trim()
    )
      throw new Error("A human identity is required.");
    return { valid: true, payload: payload as unknown as AccessJwtPayload };
  } catch {
    return {
      valid: false,
      error:
        "Sign-in could not be verified. Contact your administrator if access setup is pending.",
    };
  }
}
