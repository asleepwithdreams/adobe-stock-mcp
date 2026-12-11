import type { Config } from "../config.js";

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
}

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

export function buildAuthorizeUrl(config: Config, state: string): string {
  const url = new URL(config.imsAuthorizeUrl);
  url.searchParams.set("client_id", config.apiKey);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("scope", config.scopes);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  return url.toString();
}

async function postToken(
  config: Config,
  params: Record<string, string>,
  fetchImpl: typeof fetch
): Promise<TokenResponse> {
  if (!config.clientSecret) {
    throw new AuthError(
      "ADOBE_CLIENT_SECRET is required for licensing/login. Set it in the environment or .env file."
    );
  }
  const body = new URLSearchParams({
    client_id: config.apiKey,
    client_secret: config.clientSecret,
    ...params,
  });
  const res = await fetchImpl(config.imsTokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new AuthError(`Adobe IMS token request failed (${res.status}): ${detail}`);
  }
  return (await res.json()) as TokenResponse;
}

export async function exchangeCode(
  config: Config,
  code: string,
  fetchImpl: typeof fetch = fetch
): Promise<TokenResponse> {
  return postToken(
    config,
    { grant_type: "authorization_code", code, redirect_uri: config.redirectUri },
    fetchImpl
  );
}

export async function refreshAccessToken(
  config: Config,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<TokenResponse> {
  return postToken(config, { grant_type: "refresh_token", refresh_token: refreshToken }, fetchImpl);
}
