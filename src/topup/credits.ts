import type { Ledger, TopupConfig } from "./types.js";

const MS_PER_DAY = 86_400_000;

/** The next allocation at or after `from`, at UTC midnight on the allocation day. */
export function nextAllocation(from: Date, allocationDayOfMonth: number): Date {
  const candidate = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), allocationDayOfMonth, 0, 0, 0, 0)
  );
  if (candidate.getTime() >= from.getTime()) return candidate;
  return new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, allocationDayOfMonth, 0, 0, 0, 0)
  );
}

/** How many allocation days fall in the half-open interval (from, to]. */
export function allocationsCrossed(from: Date, to: Date, allocationDayOfMonth: number): number {
  let count = 0;
  let cursor = nextAllocation(from, allocationDayOfMonth);
  // nextAllocation is inclusive of `from`; the interval is exclusive, so skip an exact match.
  if (cursor.getTime() === from.getTime()) {
    cursor = nextAllocation(new Date(from.getTime() + 1), allocationDayOfMonth);
  }
  while (cursor.getTime() <= to.getTime()) {
    count++;
    cursor = nextAllocation(new Date(cursor.getTime() + 1), allocationDayOfMonth);
  }
  return count;
}

export function creditsSpentSince(ledger: Ledger, since: string): number {
  const cutoff = new Date(since).getTime();
  return ledger.licenses
    .filter((l) => new Date(l.licensedAt).getTime() > cutoff)
    .reduce((sum, l) => sum + l.creditCost, 0);
}

/** Every allocation date in the half-open interval (from, to]. */
export function allocationDates(from: Date, to: Date, allocationDayOfMonth: number): Date[] {
  const dates: Date[] = [];
  let cursor = nextAllocation(new Date(from.getTime() + 1), allocationDayOfMonth);
  while (cursor.getTime() <= to.getTime()) {
    dates.push(cursor);
    cursor = nextAllocation(new Date(cursor.getTime() + 1), allocationDayOfMonth);
  }
  return dates;
}

/**
 * Simulates the account forward event by event. The cap applies at EVERY
 * allocation, and credits it destroys are gone for good — summing first and
 * clamping once at the end would let a later spend silently refund them.
 */
export function projectedBalance(ledger: Ledger, config: TopupConfig, now: Date): number | null {
  const observed = ledger.balance;
  if (!observed) return null;
  const from = new Date(observed.observedAt);

  const events: Array<{ at: number; delta: number }> = [
    ...allocationDates(from, now, config.plan.allocationDayOfMonth).map((d) => ({
      at: d.getTime(),
      delta: config.plan.monthlyAllowance,
    })),
    ...ledger.licenses
      .filter((l) => new Date(l.licensedAt).getTime() > from.getTime())
      .map((l) => ({ at: new Date(l.licensedAt).getTime(), delta: -l.creditCost })),
  ];
  // On a tie the allocation applies first: credits are granted, then spent.
  events.sort((a, b) => a.at - b.at || b.delta - a.delta);

  let balance = observed.credits;
  for (const { delta } of events) {
    balance = delta > 0
      ? Math.min(config.plan.rolloverCap, balance + delta)
      : Math.max(0, balance + delta);
  }
  return balance;
}

/** Credits destroyed by the next allocation, because the cap clamps the total. */
export function creditsAtRisk(ledger: Ledger, config: TopupConfig, now: Date): number | null {
  const projected = projectedBalance(ledger, config, now);
  if (projected === null) return null;
  const atAllocation = projected + config.plan.monthlyAllowance;
  return Math.max(0, atAllocation - config.plan.rolloverCap);
}

export interface RiskForecast {
  /** The first allocation at which credits are destroyed. */
  date: Date;
  /** Credits destroyed at that allocation. */
  lost: number;
  /** How many allocations away it is: 1 = the next one. */
  allocationsAway: number;
  /** Credits destroyed at each allocation after that one, once the balance sits at the cap. */
  recurring: number;
}

/**
 * Looks past the single next allocation creditsAtRisk checks, scanning up to
 * config.forecastMonths allocations for the first one that destroys credits.
 * Assumes no further spending — it answers "what happens if I do nothing."
 */
export function forecastRisk(ledger: Ledger, config: TopupConfig, now: Date): RiskForecast | null {
  const projected = projectedBalance(ledger, config, now);
  if (projected === null) return null;

  let balance = projected;
  let allocationDate = nextAllocation(now, config.plan.allocationDayOfMonth);

  for (let allocationsAway = 1; allocationsAway <= config.forecastMonths; allocationsAway++) {
    const lost = Math.max(0, balance + config.plan.monthlyAllowance - config.plan.rolloverCap);
    balance = Math.min(config.plan.rolloverCap, balance + config.plan.monthlyAllowance);
    if (lost > 0) {
      return {
        date: allocationDate,
        lost,
        allocationsAway,
        recurring: balance === config.plan.rolloverCap ? config.plan.monthlyAllowance : 0,
      };
    }
    allocationDate = nextAllocation(new Date(allocationDate.getTime() + 1), config.plan.allocationDayOfMonth);
  }
  return null;
}

export function balanceStalenessDays(ledger: Ledger, now: Date): number | null {
  if (!ledger.balance) return null;
  const elapsed = now.getTime() - new Date(ledger.balance.observedAt).getTime();
  return Math.floor(elapsed / MS_PER_DAY);
}
