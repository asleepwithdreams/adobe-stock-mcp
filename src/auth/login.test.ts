import { describe, it, expect } from "vitest";
import { parseCallback } from "./login.js";
import { AuthError } from "./ims.js";

describe("parseCallback", () => {
  it("extracts the code when state matches", () => {
    const res = parseCallback("/callback?code=abc123&state=st", "st");
    expect(res.code).toBe("abc123");
  });

  it("throws on state mismatch", () => {
    expect(() => parseCallback("/callback?code=abc&state=WRONG", "st")).toThrow(AuthError);
  });

  it("throws when Adobe returns an error param", () => {
    expect(() => parseCallback("/callback?error=access_denied&state=st", "st")).toThrow(AuthError);
  });

  it("throws when code is missing", () => {
    expect(() => parseCallback("/callback?state=st", "st")).toThrow(AuthError);
  });
});
