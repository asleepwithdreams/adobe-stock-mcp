import { describe, it, expect } from "vitest";
import { loadTopupConfig, DEFAULT_CONFIG } from "./config.js";

describe("loadTopupConfig", () => {
  it("returns defaults when there is no config file", () => {
    expect(loadTopupConfig(null)).toEqual(DEFAULT_CONFIG);
  });

  it("merges partial config over defaults", () => {
    const cfg = loadTopupConfig(JSON.stringify({ mode: "auto", maxPerRun: 3 }));
    expect(cfg.mode).toBe("auto");
    expect(cfg.maxPerRun).toBe(3);
    expect(cfg.plan.rolloverCap).toBe(120);
  });

  it("merges a partial plan block without dropping sibling fields", () => {
    const cfg = loadTopupConfig(JSON.stringify({ plan: { monthlyAllowance: 40 } }));
    expect(cfg.plan.monthlyAllowance).toBe(40);
    expect(cfg.plan.rolloverCap).toBe(120);
    expect(cfg.plan.allocationDayOfMonth).toBe(5);
  });

  it("rejects an unknown mode", () => {
    expect(() => loadTopupConfig(JSON.stringify({ mode: "sometimes" }))).toThrow(/mode/);
  });

  it("rejects malformed JSON with a helpful message", () => {
    expect(() => loadTopupConfig("{not json")).toThrow(/stock\.config\.json/);
  });

  it("defaults match the documented plan", () => {
    expect(DEFAULT_CONFIG.plan).toEqual({
      monthlyAllowance: 10,
      rolloverCap: 120,
      allocationDayOfMonth: 5,
    });
    expect(DEFAULT_CONFIG.mode).toBe("shortlist");
  });

  it("rejects a non-integer reserveFloor", () => {
    expect(() => loadTopupConfig(JSON.stringify({ reserveFloor: "twenty" }))).toThrow(/reserveFloor/);
  });

  it("rejects a non-integer maxPerRun", () => {
    expect(() => loadTopupConfig(JSON.stringify({ maxPerRun: 3.5 }))).toThrow(/maxPerRun/);
  });

  it("rejects a non-integer riskWindowDays", () => {
    expect(() => loadTopupConfig(JSON.stringify({ riskWindowDays: "7" }))).toThrow(/riskWindowDays/);
  });

  it("rejects a plan that is not an object", () => {
    expect(() => loadTopupConfig(JSON.stringify({ plan: "nope" }))).toThrow(/plan/);
  });

  it("rejects an allocationDayOfMonth above 28, which would overflow Date.UTC into the next month", () => {
    expect(() => loadTopupConfig(JSON.stringify({ plan: { allocationDayOfMonth: 29 } }))).toThrow(
      /allocationDayOfMonth/
    );
  });

  it("rejects an allocationDayOfMonth below 1", () => {
    expect(() => loadTopupConfig(JSON.stringify({ plan: { allocationDayOfMonth: 0 } }))).toThrow(
      /allocationDayOfMonth/
    );
  });

  it("accepts an allocationDayOfMonth of exactly 28", () => {
    const cfg = loadTopupConfig(JSON.stringify({ plan: { allocationDayOfMonth: 28 } }));
    expect(cfg.plan.allocationDayOfMonth).toBe(28);
  });

  it("rejects a non-integer plan.monthlyAllowance (quoted-number JSON mistake)", () => {
    expect(() => loadTopupConfig(JSON.stringify({ plan: { monthlyAllowance: "10" } }))).toThrow(/monthlyAllowance/);
  });

  it("rejects a non-integer plan.rolloverCap", () => {
    expect(() => loadTopupConfig(JSON.stringify({ plan: { rolloverCap: "120" } }))).toThrow(/rolloverCap/);
  });

  it("rejects themes that is a bare string instead of an array", () => {
    expect(() => loadTopupConfig(JSON.stringify({ themes: "landscape" }))).toThrow(/themes/);
  });

  it("rejects a themes array containing a non-string element", () => {
    expect(() => loadTopupConfig(JSON.stringify({ themes: ["ok", 5] }))).toThrow(/themes/);
  });

  it("does not share the default themes array between calls", () => {
    const a = loadTopupConfig(JSON.stringify({ mode: "auto" }));
    a.themes.push("leaked");
    const b = loadTopupConfig(JSON.stringify({ mode: "auto" }));
    expect(b.themes).toEqual([]);
    expect(DEFAULT_CONFIG.themes).toEqual([]);
  });
});
