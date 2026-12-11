import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findProjectRoot } from "./project-root.js";

describe("findProjectRoot", () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length) {
      rmSync(dirs.pop()!, { recursive: true, force: true });
    }
  });

  function tempDir(): string {
    const d = mkdtempSync(join(tmpdir(), "adobe-stock-root-"));
    dirs.push(d);
    return d;
  }

  it("returns the starting directory when it has a package.json", () => {
    const root = tempDir();
    writeFileSync(join(root, "package.json"), "{}");
    expect(findProjectRoot(root)).toBe(root);
  });

  it("walks up to the nearest ancestor with a package.json", () => {
    const root = tempDir();
    writeFileSync(join(root, "package.json"), "{}");
    const nested = join(root, ".stock-queue", "2026-08");
    mkdirSync(nested, { recursive: true });
    expect(findProjectRoot(nested)).toBe(root);
  });

  it("falls back to the starting directory when no ancestor has a package.json", () => {
    // No package.json anywhere in the temp dir's ancestor chain (verified: the
    // OS temp root and its parents don't have one in this environment).
    const root = tempDir();
    const nested = join(root, "a", "b");
    mkdirSync(nested, { recursive: true });
    expect(findProjectRoot(nested)).toBe(nested);
  });
});
