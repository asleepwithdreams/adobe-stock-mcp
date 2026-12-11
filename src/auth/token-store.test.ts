// src/auth/token-store.test.ts
import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readTokens, writeTokens } from "./token-store.js";

let dirs: string[] = [];
function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), "asmcp-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

describe("token store", () => {
  it("returns null when file does not exist", () => {
    expect(readTokens(join(tmp(), "nope", "tokens.json"))).toBeNull();
  });

  it("writes then reads tokens, creating parent dirs", () => {
    const path = join(tmp(), "nested", "tokens.json");
    const tokens = { accessToken: "a", refreshToken: "r", expiresAt: 123 };
    writeTokens(path, tokens);
    expect(readTokens(path)).toEqual(tokens);
  });

  it("writes the file with 0600 permissions", () => {
    const path = join(tmp(), "tokens.json");
    writeTokens(path, { accessToken: "a", expiresAt: 1 });
    const mode = statSync(path).mode & 0o777;
    expect(mode).toBe(0o600);
  });

  it("returns null on corrupt JSON", () => {
    const path = join(tmp(), "tokens.json");
    writeTokens(path, { accessToken: "a", expiresAt: 1 });
    // overwrite with garbage
    writeFileSync(path, "{not json");
    expect(readTokens(path)).toBeNull();
  });
});
