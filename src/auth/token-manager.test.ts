// src/auth/token-manager.test.ts
import { describe, it, expect, vi } from "vitest";
import { TokenManager } from "./token-manager.js";
import type { Config } from "../config.js";
import type { StoredTokens } from "./token-store.js";

const config = { tokenStorePath: "/tmp/x/tokens.json" } as Config;
const NOW = 1_000_000_000_000;

function mk(deps: Partial<NonNullable<ConstructorParameters<typeof TokenManager>[1]>> & {
  stored?: StoredTokens | null;
}) {
  let saved: StoredTokens | null = deps.stored ?? null;
  const writeTokens = vi.fn((_p: string, t: StoredTokens) => {
    saved = t;
  });
  const readTokens = vi.fn(() => saved);
  const tm = new TokenManager(config, {
    readTokens,
    writeTokens,
    now: () => NOW,
    refresh: deps.refresh,
    login: deps.login,
  });
  return { tm, writeTokens, readTokens, getSaved: () => saved };
}

describe("TokenManager.getAccessToken", () => {
  it("returns the cached token when it is still valid", async () => {
    const { tm } = mk({ stored: { accessToken: "valid", refreshToken: "r", expiresAt: NOW + 3600_000 } });
    expect(await tm.getAccessToken()).toBe("valid");
  });

  it("refreshes when the cached token is expired and a refresh token exists", async () => {
    const refresh = vi.fn(async () => ({ access_token: "fresh", refresh_token: "r2", expires_in: 86400, token_type: "bearer" }));
    const { tm, getSaved } = mk({
      stored: { accessToken: "old", refreshToken: "r", expiresAt: NOW - 1000 },
      refresh,
    });
    expect(await tm.getAccessToken()).toBe("fresh");
    expect(refresh).toHaveBeenCalledWith(config, "r", expect.anything());
    expect(getSaved()?.accessToken).toBe("fresh");
    expect(getSaved()?.refreshToken).toBe("r2");
  });

  it("retains the previous refresh token when refresh response omits refresh_token", async () => {
    const refresh = vi.fn(async () => ({ access_token: "fresh-no-rt", expires_in: 86400, token_type: "bearer" }));
    const { tm, getSaved } = mk({
      stored: { accessToken: "old", refreshToken: "r-original", expiresAt: NOW - 1000 },
      refresh,
    });
    expect(await tm.getAccessToken()).toBe("fresh-no-rt");
    expect(getSaved()?.accessToken).toBe("fresh-no-rt");
    expect(getSaved()?.refreshToken).toBe("r-original");
  });

  it("logs in when there are no stored tokens", async () => {
    const login = vi.fn(async () => ({ access_token: "li", refresh_token: "lr", expires_in: 86400, token_type: "bearer" }));
    const { tm, getSaved } = mk({ stored: null, login });
    expect(await tm.getAccessToken()).toBe("li");
    expect(login).toHaveBeenCalled();
    expect(getSaved()?.accessToken).toBe("li");
  });

  it("falls back to login when refresh fails", async () => {
    const refresh = vi.fn(async () => { throw new Error("expired refresh"); });
    const login = vi.fn(async () => ({ access_token: "li2", refresh_token: "lr2", expires_in: 86400, token_type: "bearer" }));
    const { tm } = mk({
      stored: { accessToken: "old", refreshToken: "r", expiresAt: NOW - 1000 },
      refresh,
      login,
    });
    expect(await tm.getAccessToken()).toBe("li2");
    expect(login).toHaveBeenCalled();
  });

  it("concurrent calls result in login being called exactly once", async () => {
    let loginCount = 0;
    const login = vi.fn(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      loginCount++;
      return { access_token: `token-${loginCount}`, refresh_token: "lr", expires_in: 86400, token_type: "bearer" };
    });
    const { tm } = mk({ stored: null, login });
    const [t1, t2] = await Promise.all([tm.getAccessToken(), tm.getAccessToken()]);
    expect(login).toHaveBeenCalledTimes(1);
    expect(t1).toBe(t2);
    expect(t1).toBe("token-1");
  });
});
