// src/auth/ims.test.ts
import { describe, it, expect, vi } from "vitest";
import { buildAuthorizeUrl, exchangeCode, refreshAccessToken, AuthError } from "./ims.js";
import type { Config } from "../config.js";

const config = {
  apiKey: "client123",
  clientSecret: "secret456",
  scopes: "openid,AdobeID,offline_access",
  redirectUri: "http://localhost:8723/callback",
  imsAuthorizeUrl: "https://ims-na1.adobelogin.com/ims/authorize/v2",
  imsTokenUrl: "https://ims-na1.adobelogin.com/ims/token/v3",
} as Config;

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

describe("buildAuthorizeUrl", () => {
  it("includes client_id, redirect_uri, scope, response_type=code, and state", () => {
    const url = new URL(buildAuthorizeUrl(config, "xyz"));
    expect(url.origin + url.pathname).toBe("https://ims-na1.adobelogin.com/ims/authorize/v2");
    expect(url.searchParams.get("client_id")).toBe("client123");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:8723/callback");
    expect(url.searchParams.get("scope")).toBe("openid,AdobeID,offline_access");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toBe("xyz");
  });
});

describe("exchangeCode", () => {
  it("POSTs grant_type=authorization_code and returns tokens", async () => {
    const fetchImpl = vi.fn(async (_url, init) => {
      const headers = (init as RequestInit).headers as Record<string, string>;
      expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
      const body = new URLSearchParams(String((init as RequestInit).body));
      expect(body.get("grant_type")).toBe("authorization_code");
      expect(body.get("code")).toBe("the-code");
      expect(body.get("client_id")).toBe("client123");
      expect(body.get("client_secret")).toBe("secret456");
      expect(body.get("redirect_uri")).toBe("http://localhost:8723/callback");
      return jsonResponse({ access_token: "AT", refresh_token: "RT", expires_in: 86400, token_type: "bearer" });
    });
    const res = await exchangeCode(config, "the-code", fetchImpl as unknown as typeof fetch);
    expect(res.access_token).toBe("AT");
    expect(res.refresh_token).toBe("RT");
  });

  it("throws AuthError on non-ok response", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: "invalid_grant" }, false, 400));
    await expect(exchangeCode(config, "bad", fetchImpl as unknown as typeof fetch)).rejects.toBeInstanceOf(AuthError);
  });

  it("throws AuthError when clientSecret is missing without calling fetch", async () => {
    const noSecretConfig = { ...config, clientSecret: undefined } as Config;
    const fetchImpl = vi.fn(async () => jsonResponse({ access_token: "AT" }));
    await expect(
      exchangeCode(noSecretConfig, "the-code", fetchImpl as unknown as typeof fetch)
    ).rejects.toBeInstanceOf(AuthError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("refreshAccessToken", () => {
  it("POSTs grant_type=refresh_token", async () => {
    const fetchImpl = vi.fn(async (_url, init) => {
      const body = new URLSearchParams(String((init as RequestInit).body));
      expect(body.get("grant_type")).toBe("refresh_token");
      expect(body.get("refresh_token")).toBe("RT");
      expect(body.get("client_id")).toBe("client123");
      expect(body.get("client_secret")).toBe("secret456");
      return jsonResponse({ access_token: "AT2", expires_in: 86400, token_type: "bearer" });
    });
    const res = await refreshAccessToken(config, "RT", fetchImpl as unknown as typeof fetch);
    expect(res.access_token).toBe("AT2");
  });
});
