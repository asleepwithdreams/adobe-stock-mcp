import { describe, it, expect } from "vitest";
import {
  requireInt,
  requireIntInRange,
  requireIsoDate,
  requirePlainObject,
  requireSafeQueueId,
} from "./validate.js";

describe("requireInt", () => {
  it("accepts a real integer number", () => {
    expect(requireInt(5, "x")).toBe(5);
  });

  it("rejects a numeric string rather than coercing it", () => {
    expect(() => requireInt("5", "x")).toThrow(/x/);
  });

  it("rejects a float", () => {
    expect(() => requireInt(5.5, "x")).toThrow(/x/);
  });

  it("rejects null and undefined", () => {
    expect(() => requireInt(null, "x")).toThrow(/x/);
    expect(() => requireInt(undefined, "x")).toThrow(/x/);
  });
});

describe("requireIntInRange", () => {
  it("accepts a value inside the range", () => {
    expect(requireIntInRange(28, "x", 1, 28)).toBe(28);
  });

  it("rejects a value above the range", () => {
    expect(() => requireIntInRange(29, "x", 1, 28)).toThrow(/x/);
  });

  it("rejects a value below the range", () => {
    expect(() => requireIntInRange(0, "x", 1, 28)).toThrow(/x/);
  });
});

describe("requireIsoDate", () => {
  it("accepts a valid ISO date string", () => {
    expect(requireIsoDate("2026-08-01T00:00:00Z", "x")).toBe("2026-08-01T00:00:00Z");
  });

  it("rejects a non-date string", () => {
    expect(() => requireIsoDate("not-a-date", "x")).toThrow(/x/);
  });

  it("rejects a non-string value", () => {
    expect(() => requireIsoDate(12345, "x")).toThrow(/x/);
  });
});

describe("requirePlainObject", () => {
  it("accepts a plain object", () => {
    expect(requirePlainObject({ a: 1 }, "x")).toEqual({ a: 1 });
  });

  it("rejects an array", () => {
    expect(() => requirePlainObject([1, 2], "x")).toThrow(/x/);
  });

  it("rejects null", () => {
    expect(() => requirePlainObject(null, "x")).toThrow(/x/);
  });

  it("rejects a primitive", () => {
    expect(() => requirePlainObject("nope", "x")).toThrow(/x/);
  });
});

describe("requireSafeQueueId", () => {
  it("accepts single safe path segments", () => {
    expect(requireSafeQueueId("2026-08")).toBe("2026-08");
    expect(requireSafeQueueId("q_1.final")).toBe("q_1.final");
    expect(requireSafeQueueId("q")).toBe("q");
  });

  it("rejects path traversal and separator characters", () => {
    for (const bad of ["../../tmp/pwn", "../x", "a/b", "a\\b", "..", ".hidden", "2026..08", "", "a b", "a".repeat(65)]) {
      expect(() => requireSafeQueueId(bad)).toThrow(/queueId/);
    }
  });
});
