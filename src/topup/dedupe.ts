import type { Candidate, Ledger } from "./types.js";
import { ownedAssetIds } from "./ledger.js";

const SOFT_DUPLICATE_THRESHOLD = 0.6;

export interface DedupeResult {
  kept: Array<Candidate & { softDuplicateOf?: number }>;
  excluded: Array<{ candidate: Candidate; reason: "owned" }>;
}

function words(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
  );
}

/** Jaccard overlap of the title word sets, 0–1. */
export function titleSimilarity(a: string, b: string): number {
  const wa = words(a);
  const wb = words(b);
  if (wa.size === 0 && wb.size === 0) return 1;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  const union = wa.size + wb.size - shared;
  return union === 0 ? 0 : shared / union;
}

export function dedupeCandidates(candidates: Candidate[], ledger: Ledger): DedupeResult {
  const owned = ownedAssetIds(ledger);
  const result: DedupeResult = { kept: [], excluded: [] };

  for (const candidate of candidates) {
    if (owned.has(candidate.assetId)) {
      result.excluded.push({ candidate, reason: "owned" });
      continue;
    }
    const soft = ledger.licenses.find(
      (l) =>
        candidate.creatorName !== undefined &&
        l.creatorName !== undefined &&
        l.creatorName.toLowerCase() === candidate.creatorName.toLowerCase() &&
        titleSimilarity(l.title, candidate.title) >= SOFT_DUPLICATE_THRESHOLD
    );
    result.kept.push(soft ? { ...candidate, softDuplicateOf: soft.assetId } : { ...candidate });
  }

  return result;
}
