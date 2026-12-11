import { mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { dirname } from "node:path";

export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch milliseconds
}

export function readTokens(path: string): StoredTokens | null {
  try {
    const raw = readFileSync(path, "utf8");
    const parsed = JSON.parse(raw) as StoredTokens;
    if (typeof parsed.accessToken !== "string" || typeof parsed.expiresAt !== "number") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeTokens(path: string, tokens: StoredTokens): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  chmodSync(dirname(path), 0o700);
  writeFileSync(path, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  // Ensure mode even if the file already existed with different perms.
  chmodSync(path, 0o600);
}
