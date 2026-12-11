import { readFileSync, existsSync } from "node:fs";

/**
 * Minimal .env parser. Deliberately zero-dependency: the project ships with
 * only the MCP SDK and zod, and a KEY=VALUE reader does not justify adding to
 * that. Supports comments, blank lines, an optional `export ` prefix, and
 * single- or double-quoted values.
 */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const withoutExport = line.startsWith("export ") ? line.slice("export ".length) : line;
    const eq = withoutExport.indexOf("=");
    if (eq < 0) continue;

    const key = withoutExport.slice(0, eq).trim();
    if (!key) continue;

    let value = withoutExport.slice(eq + 1).trim();
    const quoted =
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")));
    if (quoted) value = value.slice(1, -1);

    out[key] = value;
  }
  return out;
}

/** Fills in only variables that are not already set, so the real environment always wins. */
export function applyEnv(values: Record<string, string>, env: NodeJS.ProcessEnv = process.env): void {
  for (const [key, value] of Object.entries(values)) {
    if (env[key] === undefined) env[key] = value;
  }
}

/** Loads `path` if it exists. A missing file is not an error. */
export function loadEnvFile(path: string, env: NodeJS.ProcessEnv = process.env): void {
  if (!existsSync(path)) return;
  applyEnv(parseEnvFile(readFileSync(path, "utf8")), env);
}
