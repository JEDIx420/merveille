import { afterEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { validateAccessJwt } from "@/server/auth/jwt";

afterEach(() => vi.unstubAllGlobals());
describe("request-local verification with reusable public certificates", () => {
  it("avoids repeated certificate fetches but verifies every signature, audience and identity", async () => {
    const issuer = "https://cert-cache-tests.cloudflareaccess.com";
    const pair = await generateKeyPair("RS256");
    const jwk = { ...await exportJWK(pair.publicKey), kid: "one" };
    const get = vi.fn(async () => Response.json({ keys: [jwk] }));
    vi.stubGlobal("fetch", get);
    const env = { ACCESS_ISSUER: issuer, ACCESS_AUDIENCE: "aud" } as CloudflareEnv;
    const claims = { email: "fictional@example.test", sub: "one", iss: issuer, aud: "aud", type: "app", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 };
    const sign = (data = claims) => new SignJWT(data).setProtectedHeader({ alg: "RS256", kid: "one" }).sign(pair.privateKey);
    const good = await sign();
    expect((await validateAccessJwt(good, env)).valid).toBe(true);
    expect((await validateAccessJwt(good, env)).valid).toBe(true);
    expect(get).toHaveBeenCalledTimes(1);
    expect((await validateAccessJwt(await sign({ ...claims, aud: "other" }), env)).valid).toBe(false);
    const parts = good.split(".");
    parts[1] = Buffer.from(JSON.stringify({ ...claims, sub: "forged" })).toString("base64url");
    expect((await validateAccessJwt(parts.join("."), env)).valid).toBe(false);
    expect((await validateAccessJwt(good, { ...env, ACCESS_ISSUER: "https://another-cert-tests.cloudflareaccess.com" })).valid).toBe(false);
    expect(get).toHaveBeenCalledTimes(2);
  });
  it("refreshes after key rotation and fails closed on an unknown key during cooldown", async () => {
    const issuer = "https://rotation-cache-tests.cloudflareaccess.com";
    const first = await generateKeyPair("RS256"), next = await generateKeyPair("RS256");
    const oldKey = { ...await exportJWK(first.publicKey), kid: "old" };
    const newKey = { ...await exportJWK(next.publicKey), kid: "new" };
    const get = vi.fn().mockResolvedValueOnce(Response.json({ keys: [oldKey] })).mockImplementation(async () => Response.json({ keys: [newKey] }));
    vi.stubGlobal("fetch", get);
    const env = { ACCESS_ISSUER: issuer, ACCESS_AUDIENCE: "aud" } as CloudflareEnv;
    const claims = { email: "fictional@example.test", sub: "one", iss: issuer, aud: "aud", type: "app", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 };
    const oldJwt = await new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "old" }).sign(first.privateKey);
    const newJwt = await new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "new" }).sign(next.privateKey);
    expect((await validateAccessJwt(oldJwt, env)).valid).toBe(true);
    expect((await validateAccessJwt(newJwt, env)).valid).toBe(false);
    expect(get).toHaveBeenCalledTimes(1);
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 31000);
    try {
      expect((await validateAccessJwt(newJwt, env)).valid).toBe(true);
      expect(get).toHaveBeenCalledTimes(2);
    } finally { clock.mockRestore(); }
  });
});
