/**
 * Shared boundary validators for data that crosses a trust boundary: files
 * written by an external agent (candidates.json) or hand-edited by a human
 * (stock.config.json, .stock-ledger.json). Every validator throws a plain
 * Error naming the offending field so a malformed file fails loudly instead
 * of silently coercing into a wrong number, wrong date, or wrong shape.
 */

export function requireInt(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`${label} must be an integer, got ${JSON.stringify(value)}`);
  }
  return value;
}

export function requireIntInRange(value: unknown, label: string, min: number, max: number): number {
  const n = requireInt(value, label);
  if (n < min || n > max) {
    throw new Error(`${label} must be between ${min} and ${max}, got ${n}`);
  }
  return n;
}

export function requireIsoDate(value: unknown, label: string): string {
  if (typeof value !== "string") {
    throw new Error(`${label} must be an ISO date string, got ${JSON.stringify(value)}`);
  }
  if (Number.isNaN(new Date(value).getTime())) {
    throw new Error(`${label} must be a valid ISO date string, got ${JSON.stringify(value)}`);
  }
  return value;
}

export function requirePlainObject(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object, got ${JSON.stringify(value)}`);
  }
  return value as Record<string, unknown>;
}

export function requireStringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array of strings, got ${JSON.stringify(value)}`);
  }
  value.forEach((entry, i) => {
    if (typeof entry !== "string") {
      throw new Error(`${label}[${i}] must be a string, got ${JSON.stringify(entry)}`);
    }
  });
  return [...(value as string[])];
}

const SAFE_QUEUE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/**
 * Ensures a queue identifier is a single filesystem-safe path segment (no
 * slashes, drive letters, leading dots, or `..` traversal sequences).
 */
export function requireSafeQueueId(value: unknown, label = "queueId"): string {
  if (typeof value !== "string" || !SAFE_QUEUE_ID_RE.test(value) || value.includes("..")) {
    throw new Error(
      `${label} must be a safe path segment (letters, numbers, ".", "_", "-", 1–64 chars, no ".."), got ${JSON.stringify(value)}`
    );
  }
  return value;
}
