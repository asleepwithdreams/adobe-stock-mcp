import { join, dirname, resolve } from "node:path";
import { existsSync } from "node:fs";

/**
 * Walk up from `startDir` to the nearest ancestor directory containing a
 * package.json — that's the project the user actually set up — falling
 * back to `startDir` itself if none is found before reaching the filesystem
 * root. Used to anchor top-up file paths so they don't silently resolve
 * against whatever directory a globally-linked `adobe-stock` happens to be
 * run from.
 */
export function findProjectRoot(startDir: string): string {
  let dir = resolve(startDir);
  while (true) {
    if (existsSync(join(dir, "package.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return resolve(startDir);
    dir = parent;
  }
}
