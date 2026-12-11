import type { Ledger, LicenseRecord, BalanceObservation } from "./types.js";
import { requireInt, requireIsoDate, requirePlainObject } from "./validate.js";

export const EMPTY_LEDGER: Ledger = { version: 1, balance: null, licenses: [] };

export function parseLedger(json: string | null): Ledger {
  if (json === null) return structuredClone(EMPTY_LEDGER);
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json) as Record<string, unknown>;
  } catch {
    throw new Error(".stock-ledger.json is not valid JSON");
  }

  const licensesRaw = raw.licenses;
  if (licensesRaw !== undefined && !Array.isArray(licensesRaw)) {
    throw new Error("ledger.licenses must be an array");
  }
  const licenses: LicenseRecord[] = ((licensesRaw as unknown[] | undefined) ?? []).map((entry, i) => {
    const obj = requirePlainObject(entry, `ledger.licenses[${i}]`);
    requireInt(obj.assetId, `ledger.licenses[${i}].assetId`);
    const creditCost = requireInt(obj.creditCost, `ledger.licenses[${i}].creditCost`);
    // A negative cost is added as a positive delta by projectedBalance's
    // balance + delta arithmetic, inflating the balance — the same
    // inflation class as an omitted cost. Never let a hand-edited ledger
    // smuggle one in.
    if (creditCost < 0) {
      throw new Error(`ledger.licenses[${i}].creditCost must not be negative, got ${creditCost}`);
    }
    requireIsoDate(obj.licensedAt, `ledger.licenses[${i}].licensedAt`);
    return entry as LicenseRecord;
  });

  let balance: BalanceObservation | null = null;
  if (raw.balance !== undefined && raw.balance !== null) {
    const b = requirePlainObject(raw.balance, "ledger.balance");
    requireInt(b.credits, "ledger.balance.credits");
    requireIsoDate(b.observedAt, "ledger.balance.observedAt");
    balance = raw.balance as BalanceObservation;
  }

  return { version: 1, balance, licenses };
}

export function serializeLedger(ledger: Ledger): string {
  return JSON.stringify(ledger, null, 2) + "\n";
}

/** Idempotent: appending an asset id that is already present is a no-op. */
export function appendLicense(ledger: Ledger, record: LicenseRecord): Ledger {
  if (ledger.licenses.some((l) => l.assetId === record.assetId)) return ledger;
  return { ...ledger, licenses: [...ledger.licenses, record] };
}

export function setBalance(ledger: Ledger, obs: BalanceObservation): Ledger {
  return { ...ledger, balance: obs };
}

export function ownedAssetIds(ledger: Ledger): Set<number> {
  return new Set(ledger.licenses.map((l) => l.assetId));
}
