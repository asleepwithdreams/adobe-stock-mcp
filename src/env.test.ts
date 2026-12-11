import { describe, it, expect } from "vitest";
import { parseEnvFile, applyEnv } from "./env.js";

describe("parseEnvFile", () => {
  it("parses simple KEY=VALUE pairs", () => {
    expect(parseEnvFile("ADOBE_API_KEY=abc123\nADOBE_CLIENT_SECRET=shh")).toEqual({
      ADOBE_API_KEY: "abc123",
      ADOBE_CLIENT_SECRET: "shh",
    });
  });

  it("ignores blank lines and comments", () => {
    expect(parseEnvFile("# a comment\n\nA=1\n   # indented comment\nB=2\n")).toEqual({ A: "1", B: "2" });
  });

  it("strips surrounding quotes", () => {
    expect(parseEnvFile(`A="quoted"\nB='single'`)).toEqual({ A: "quoted", B: "single" });
  });

  it("keeps '=' that appear inside the value", () => {
    expect(parseEnvFile("TOKEN=a=b=c")).toEqual({ TOKEN: "a=b=c" });
  });

  it("tolerates an 'export ' prefix and surrounding whitespace", () => {
    expect(parseEnvFile("export A = 1 ")).toEqual({ A: "1" });
  });

  it("skips lines with no '='", () => {
    expect(parseEnvFile("garbage\nA=1")).toEqual({ A: "1" });
  });

  it("returns an empty object for empty input", () => {
    expect(parseEnvFile("")).toEqual({});
  });
});

describe("applyEnv", () => {
  it("sets values that are not already present", () => {
    const env: NodeJS.ProcessEnv = {};
    applyEnv({ A: "1" }, env);
    expect(env.A).toBe("1");
  });

  it("never overrides a variable already set in the environment", () => {
    const env: NodeJS.ProcessEnv = { A: "from-shell" };
    applyEnv({ A: "from-file" }, env);
    expect(env.A).toBe("from-shell");
  });
});
