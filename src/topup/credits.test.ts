import { describe, it, expect } from "vitest";
import {
  nextAllocation,
  allocationsCrossed,
  creditsSpentSince,
  projectedBalance,
  creditsAtRisk,
  forecastRisk,
  balanceStalenessDays,
} from "./credits.js";
import { DEFAULT_CONFIG } from "./config.js";
import { EMPTY_LEDGER } from "./ledger.js";
import type { Ledger } from "./types.js";

const D = (s: string) => new Date(s);

function ledgerWith(credits: number, observedAt: string, spends: Array<[number, string]> = []): Ledger {
  return {
    version: 1,
    balance: { credits, observedAt, source: "manual" },
    licenses: spends.map(([cost, at], i) => ({
      assetId: 1000 + i,
      title: `asset ${i}`,
      license: "Standard",
      creditCost: cost,
      licensedAt: at,
      source: "connector" as const,
    })),
  };
}

describe("nextAllocation", () => {
  it("returns this month's day when it is still ahead", () => {
    expect(nextAllocation(D("2026-08-01T00:00:00Z"), 5).toISOString()).toBe("2026-08-05T00:00:00.000Z");
  });

  it("rolls to next month once the day has passed", () => {
    expect(nextAllocation(D("2026-08-06T00:00:00Z"), 5).toISOString()).toBe("2026-09-05T00:00:00.000Z");
  });

  it("treats the allocation day itself as still ahead", () => {
    expect(nextAllocation(D("2026-08-05T00:00:00Z"), 5).toISOString()).toBe("2026-08-05T00:00:00.000Z");
  });

  it("rolls across a year boundary", () => {
    expect(nextAllocation(D("2026-12-31T00:00:00Z"), 5).toISOString()).toBe("2027-01-05T00:00:00.000Z");
  });
});

describe("allocationsCrossed", () => {
  it("counts zero when no allocation day falls in the interval", () => {
    expect(allocationsCrossed(D("2026-08-06T00:00:00Z"), D("2026-08-20T00:00:00Z"), 5)).toBe(0);
  });

  it("counts one crossing", () => {
    expect(allocationsCrossed(D("2026-07-31T00:00:00Z"), D("2026-08-06T00:00:00Z"), 5)).toBe(1);
  });

  it("counts several months", () => {
    expect(allocationsCrossed(D("2026-07-31T00:00:00Z"), D("2026-10-06T00:00:00Z"), 5)).toBe(3);
  });
});

describe("creditsSpentSince", () => {
  it("sums only records after the observation", () => {
    const ledger = ledgerWith(107, "2026-08-01T00:00:00Z", [
      [1, "2026-07-15T00:00:00Z"],
      [2, "2026-08-10T00:00:00Z"],
      [3, "2026-08-20T00:00:00Z"],
    ]);
    expect(creditsSpentSince(ledger, "2026-08-01T00:00:00Z")).toBe(5);
  });

  it("ignores free assets, which cost zero", () => {
    const ledger = ledgerWith(107, "2026-08-01T00:00:00Z", [[0, "2026-08-10T00:00:00Z"]]);
    expect(creditsSpentSince(ledger, "2026-08-01T00:00:00Z")).toBe(0);
  });
});

describe("projectedBalance", () => {
  it("returns null without a balance observation", () => {
    expect(projectedBalance(EMPTY_LEDGER, DEFAULT_CONFIG, D("2026-08-01T00:00:00Z"))).toBeNull();
  });

  it("returns the observed balance when nothing has changed", () => {
    const ledger = ledgerWith(107, "2026-07-31T00:00:00Z");
    expect(projectedBalance(ledger, DEFAULT_CONFIG, D("2026-08-01T00:00:00Z"))).toBe(107);
  });

  it("adds an allocation once the day passes", () => {
    const ledger = ledgerWith(107, "2026-07-31T00:00:00Z");
    expect(projectedBalance(ledger, DEFAULT_CONFIG, D("2026-08-06T00:00:00Z"))).toBe(117);
  });

  it("clamps at the rollover cap", () => {
    const ledger = ledgerWith(107, "2026-07-31T00:00:00Z");
    expect(projectedBalance(ledger, DEFAULT_CONFIG, D("2026-09-06T00:00:00Z"))).toBe(120);
  });

  it("subtracts spending", () => {
    const ledger = ledgerWith(107, "2026-07-31T00:00:00Z", [[7, "2026-08-01T00:00:00Z"]]);
    expect(projectedBalance(ledger, DEFAULT_CONFIG, D("2026-08-02T00:00:00Z"))).toBe(100);
  });

  it("clamps at every allocation, not once at the end", () => {
    // Jul 6: 115. Aug 5: 125 → capped to 120, destroying 5. Aug 10: spend 15 → 105.
    // Sep 5: 115. Summing first and clamping once would wrongly report 120.
    const ledger = ledgerWith(115, "2026-07-06T00:00:00Z", [[15, "2026-08-10T00:00:00Z"]]);
    expect(projectedBalance(ledger, DEFAULT_CONFIG, D("2026-09-06T00:00:00Z"))).toBe(115);
  });

  it("never projects below zero", () => {
    const ledger = ledgerWith(5, "2026-07-06T00:00:00Z", [[10, "2026-07-10T00:00:00Z"]]);
    expect(projectedBalance(ledger, DEFAULT_CONFIG, D("2026-07-11T00:00:00Z"))).toBe(0);
  });

  it("applies an allocation before a spend that shares its timestamp", () => {
    // Balance 118 with a 10-credit allocation and a 3-credit spend both on Sep 5:
    // allocate first → capped at 120, then spend → 117.
    const ledger = ledgerWith(118, "2026-08-06T00:00:00Z", [[3, "2026-09-05T00:00:00Z"]]);
    expect(projectedBalance(ledger, DEFAULT_CONFIG, D("2026-09-06T00:00:00Z"))).toBe(117);
  });
});

describe("creditsAtRisk", () => {
  it("is zero when the next allocation stays under the cap", () => {
    const ledger = ledgerWith(107, "2026-07-31T00:00:00Z");
    expect(creditsAtRisk(ledger, DEFAULT_CONFIG, D("2026-08-01T00:00:00Z"))).toBe(0);
  });

  it("matches the worked example from the spec", () => {
    // 107 now; after the Aug 5 allocation 117; the Sep 5 allocation would reach
    // 127 against a cap of 120, so 7 credits are at risk.
    const ledger = ledgerWith(117, "2026-08-06T00:00:00Z");
    expect(creditsAtRisk(ledger, DEFAULT_CONFIG, D("2026-08-06T00:00:00Z"))).toBe(7);
  });

  it("is not overstated by a spend after an intermediate cap hit", () => {
    // Same fixture as the projectedBalance clamping test: true balance 115, so
    // 5 at risk. The single-end-clamp formula would wrongly report 10.
    const ledger = ledgerWith(115, "2026-07-06T00:00:00Z", [[15, "2026-08-10T00:00:00Z"]]);
    expect(creditsAtRisk(ledger, DEFAULT_CONFIG, D("2026-09-06T00:00:00Z"))).toBe(5);
  });

  it("is a full allowance once the balance sits at the cap", () => {
    const ledger = ledgerWith(120, "2026-09-06T00:00:00Z");
    expect(creditsAtRisk(ledger, DEFAULT_CONFIG, D("2026-09-06T00:00:00Z"))).toBe(10);
  });

  it("returns null without a balance observation", () => {
    expect(creditsAtRisk(EMPTY_LEDGER, DEFAULT_CONFIG, D("2026-08-01T00:00:00Z"))).toBeNull();
  });
});

describe("forecastRisk", () => {
  it("finds the first future allocation that destroys credits, past the very next one", () => {
    // 107 now; Aug 5 allocation -> 117 (nothing destroyed); Sep 5 allocation would
    // reach 127 against a cap of 120, so 7 are destroyed two allocations out.
    const ledger = ledgerWith(107, "2026-07-31T00:00:00Z");
    const forecast = forecastRisk(ledger, DEFAULT_CONFIG, D("2026-08-01T00:00:00Z"));
    expect(forecast).toEqual({
      date: D("2026-09-05T00:00:00Z"),
      lost: 7,
      allocationsAway: 2,
      recurring: 10,
    });
  });

  it("reports the very next allocation when the balance is already at the cap", () => {
    const ledger = ledgerWith(120, "2026-09-06T00:00:00Z");
    const forecast = forecastRisk(ledger, DEFAULT_CONFIG, D("2026-09-06T00:00:00Z"));
    expect(forecast).toEqual({
      date: D("2026-10-05T00:00:00Z"),
      lost: 10,
      allocationsAway: 1,
      recurring: 10,
    });
  });

  it("returns null when nothing is destroyed within the horizon", () => {
    const ledger = ledgerWith(50, "2026-07-31T00:00:00Z");
    expect(forecastRisk(ledger, DEFAULT_CONFIG, D("2026-08-01T00:00:00Z"))).toBeNull();
  });

  it("returns null when a shortened horizon cuts off before the loss", () => {
    // The 107 fixture's first loss lands two allocations out; forecastMonths: 1
    // only looks at the very next allocation, so it never sees it.
    const ledger = ledgerWith(107, "2026-07-31T00:00:00Z");
    const config = { ...DEFAULT_CONFIG, forecastMonths: 1 };
    expect(forecastRisk(ledger, config, D("2026-08-01T00:00:00Z"))).toBeNull();
  });

  it("returns null without a balance observation", () => {
    expect(forecastRisk(EMPTY_LEDGER, DEFAULT_CONFIG, D("2026-08-01T00:00:00Z"))).toBeNull();
  });
});

describe("balanceStalenessDays", () => {
  it("counts whole days since the observation", () => {
    const ledger = ledgerWith(107, "2026-07-01T00:00:00Z");
    expect(balanceStalenessDays(ledger, D("2026-07-13T00:00:00Z"))).toBe(12);
  });

  it("returns null without a balance observation", () => {
    expect(balanceStalenessDays(EMPTY_LEDGER, D("2026-07-13T00:00:00Z"))).toBeNull();
  });
});
