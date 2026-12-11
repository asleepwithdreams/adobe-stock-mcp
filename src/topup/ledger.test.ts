import { describe, it, expect } from "vitest";
import {
  parseLedger,
  serializeLedger,
  appendLicense,
  setBalance,
  ownedAssetIds,
  EMPTY_LEDGER,
} from "./ledger.js";
import type { LicenseRecord } from "./types.js";

const record: LicenseRecord = {
  assetId: 68166086,
  title: "Mountain sunrise",
  license: "Standard",
  creditCost: 0,
  licensedAt: "2026-07-31T18:02:00.000Z",
  source: "connector",
};

describe("parseLedger", () => {
  it("returns an empty ledger when the file is missing", () => {
    expect(parseLedger(null)).toEqual(EMPTY_LEDGER);
  });

  it("round-trips through serialize", () => {
    const ledger = appendLicense(EMPTY_LEDGER, record);
    expect(parseLedger(serializeLedger(ledger))).toEqual(ledger);
  });

  it("throws a clear error on malformed JSON", () => {
    expect(() => parseLedger("{broken")).toThrow(/stock-ledger/);
  });

  it("rejects a license entry with a string assetId instead of coercing it (B4)", () => {
    // If candidates.json ever emits a string id and it makes it into the ledger,
    // Set<number>.has(string) silently misses the owned-asset guard downstream.
    const json = JSON.stringify({
      version: 1,
      balance: null,
      licenses: [
        {
          assetId: "299481227",
          title: "Bad",
          license: "Standard",
          creditCost: 1,
          licensedAt: "2026-08-01T00:00:00Z",
          source: "connector",
        },
      ],
    });
    expect(() => parseLedger(json)).toThrow(/assetId/);
  });

  it("rejects a license entry with a non-integer creditCost", () => {
    const json = JSON.stringify({
      version: 1,
      balance: null,
      licenses: [
        {
          assetId: 222,
          title: "Bad",
          license: "Standard",
          creditCost: "1",
          licensedAt: "2026-08-01T00:00:00Z",
          source: "connector",
        },
      ],
    });
    expect(() => parseLedger(json)).toThrow(/creditCost/);
  });

  it("rejects a license entry with a negative creditCost", () => {
    // A negative cost is treated as a positive delta by projectedBalance's
    // balance + delta arithmetic, inflating the balance — the same inflation
    // class as the omitted-cost bug. A hand-edited ledger must not be able to
    // smuggle one in.
    const json = JSON.stringify({
      version: 1,
      balance: null,
      licenses: [
        {
          assetId: 222,
          title: "Bad",
          license: "Standard",
          creditCost: -1,
          licensedAt: "2026-08-01T00:00:00Z",
          source: "connector",
        },
      ],
    });
    expect(() => parseLedger(json)).toThrow(/creditCost/);
  });

  it("rejects a license entry with a malformed licensedAt date", () => {
    const json = JSON.stringify({
      version: 1,
      balance: null,
      licenses: [
        {
          assetId: 222,
          title: "Bad",
          license: "Standard",
          creditCost: 1,
          licensedAt: "not-a-date",
          source: "connector",
        },
      ],
    });
    expect(() => parseLedger(json)).toThrow(/licensedAt/);
  });

  it("rejects a balance with a non-integer credits", () => {
    const json = JSON.stringify({
      version: 1,
      balance: { credits: "107", observedAt: "2026-08-01T00:00:00Z", source: "manual" },
      licenses: [],
    });
    expect(() => parseLedger(json)).toThrow(/credits/);
  });

  it("rejects a malformed balance.observedAt rather than silently mis-projecting (Finding 3/4)", () => {
    // An unparseable observedAt used to yield NaN, which made allocationDates
    // return [] and the spend filter match nothing — projectedBalance then
    // returned the raw observed credits, presented as authoritative, with every
    // allocation and spend silently dropped.
    const json = JSON.stringify({
      version: 1,
      balance: { credits: 107, observedAt: "not-a-date", source: "manual" },
      licenses: [],
    });
    expect(() => parseLedger(json)).toThrow(/observedAt/);
  });

  it("rejects licenses that is present but not an array", () => {
    const json = JSON.stringify({ version: 1, balance: null, licenses: "nope" });
    expect(() => parseLedger(json)).toThrow(/licenses/);
  });
});

describe("appendLicense", () => {
  it("adds a record", () => {
    const ledger = appendLicense(EMPTY_LEDGER, record);
    expect(ledger.licenses).toHaveLength(1);
    expect(ledger.licenses[0].assetId).toBe(68166086);
  });

  it("is idempotent for the same asset id", () => {
    const once = appendLicense(EMPTY_LEDGER, record);
    const twice = appendLicense(once, record);
    expect(twice.licenses).toHaveLength(1);
  });

  it("does not mutate the input ledger", () => {
    appendLicense(EMPTY_LEDGER, record);
    expect(EMPTY_LEDGER.licenses).toHaveLength(0);
  });
});

describe("setBalance", () => {
  it("records an observation", () => {
    const ledger = setBalance(EMPTY_LEDGER, {
      credits: 107,
      observedAt: "2026-07-31T18:00:00.000Z",
      source: "manual",
    });
    expect(ledger.balance?.credits).toBe(107);
  });

  it("replaces a previous observation", () => {
    const a = setBalance(EMPTY_LEDGER, { credits: 107, observedAt: "2026-07-01T00:00:00.000Z", source: "manual" });
    const b = setBalance(a, { credits: 99, observedAt: "2026-08-01T00:00:00.000Z", source: "manual" });
    expect(b.balance?.credits).toBe(99);
  });

  it("does not mutate the input ledger", () => {
    const before = { version: 1 as const, balance: null, licenses: [] };
    setBalance(before, { credits: 107, observedAt: "2026-07-31T18:00:00.000Z", source: "manual" });
    expect(before.balance).toBeNull();
  });
});

describe("ownedAssetIds", () => {
  it("returns the set of licensed ids", () => {
    const ledger = appendLicense(EMPTY_LEDGER, record);
    expect(ownedAssetIds(ledger).has(68166086)).toBe(true);
    expect(ownedAssetIds(ledger).has(1)).toBe(false);
  });
});
