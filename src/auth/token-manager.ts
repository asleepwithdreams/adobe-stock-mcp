import type { Config } from "../config.js";
import { readTokens as defaultReadTokens, writeTokens as defaultWriteTokens, type StoredTokens } from "./token-store.js";
import { refreshAccessToken, type TokenResponse } from "./ims.js";
import { interactiveLogin } from "./login.js";

const EXPIRY_SKEW_MS = 60_000;

interface TokenManagerDeps {
  readTokens?: (path: string) => StoredTokens | null;
  writeTokens?: (path: string, tokens: StoredTokens) => void;
  refresh?: (config: Config, refreshToken: string, fetchImpl?: typeof fetch) => Promise<TokenResponse>;
  login?: (config: Config) => Promise<TokenResponse>;
  now?: () => number;
  fetchImpl?: typeof fetch;
}

export class TokenManager {
  private readTokens: (path: string) => StoredTokens | null;
  private writeTokens: (path: string, tokens: StoredTokens) => void;
  private refresh: (config: Config, refreshToken: string, fetchImpl?: typeof fetch) => Promise<TokenResponse>;
  private login_: (config: Config) => Promise<TokenResponse>;
  private now: () => number;
  private fetchImpl: typeof fetch;
  private inFlight: Promise<string> | null = null;

  constructor(private config: Config, deps: TokenManagerDeps = {}) {
    this.readTokens = deps.readTokens ?? defaultReadTokens;
    this.writeTokens = deps.writeTokens ?? defaultWriteTokens;
    this.refresh = deps.refresh ?? refreshAccessToken;
    this.login_ = deps.login ?? ((c) => interactiveLogin(c));
    this.now = deps.now ?? Date.now;
    this.fetchImpl = deps.fetchImpl ?? fetch;
  }

  private persist(res: TokenResponse, previousRefresh?: string): StoredTokens {
    const tokens: StoredTokens = {
      accessToken: res.access_token,
      refreshToken: res.refresh_token ?? previousRefresh,
      expiresAt: this.now() + res.expires_in * 1000,
    };
    this.writeTokens(this.config.tokenStorePath, tokens);
    return tokens;
  }

  async getAccessToken(): Promise<string> {
    if (this.inFlight) return this.inFlight;
    this.inFlight = (async () => {
      const stored = this.readTokens(this.config.tokenStorePath);

      if (stored && stored.expiresAt - EXPIRY_SKEW_MS > this.now()) {
        return stored.accessToken;
      }

      if (stored?.refreshToken) {
        try {
          const res = await this.refresh(this.config, stored.refreshToken, this.fetchImpl);
          return this.persist(res, stored.refreshToken).accessToken;
        } catch {
          // Refresh token expired/revoked — fall through to interactive login.
        }
      }

      const res = await this.login_(this.config);
      return this.persist(res).accessToken;
    })();
    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }

  async login(): Promise<void> {
    const res = await this.login_(this.config);
    this.persist(res);
  }
}
