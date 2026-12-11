import { describe, it, expect } from "vitest";
import { dedupeCandidates, titleSimilarity } from "./dedupe.js";
import type { Candidate, Ledger } from "./types.js";

const owned: Ledger = {
  version: 1,
  balance: null,
  licenses: [
    {
      assetId: 111,
      title: "Mountain sunrise over lake",
      license: "Standard",
      creditCost: 1,
      licensedAt: "2026-07-01T00:00:00Z",
      source: "connector",
    },
  ],
};

const candidate = (assetId: number, title: string, creatorName?: string): Candidate => ({
  assetId,
  title,
  thumbnailUrl: `https://example.test/${assetId}.jpg`,
  creatorName,
});

describe("titleSimilarity", () => {
  it("is 1 for identical titles ignoring case", () => {
    expect(titleSimilarity("Mountain Sunrise", "mountain sunrise")).toBe(1);
  });

  it("is 0 for titles with no shared words", () => {
    expect(titleSimilarity("red car", "blue house")).toBe(0);
  });

  it("is between 0 and 1 for partial overlap", () => {
    const score = titleSimilarity("mountain sunrise over lake", "mountain sunrise at dawn");
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThan(1);
  });
});

describe("dedupeCandidates", () => {
  it("excludes candidates already in the ledger", () => {
    const result = dedupeCandidates([candidate(111, "Mountain sunrise over lake")], owned);
    expect(result.kept).toHaveLength(0);
    expect(result.excluded).toHaveLength(1);
    expect(result.excluded[0].reason).toBe("owned");
  });

  it("keeps unrelated candidates untouched", () => {
    const result = dedupeCandidates([candidate(222, "City street at night")], owned);
    expect(result.kept).toHaveLength(1);
    expect(result.kept[0].softDuplicateOf).toBeUndefined();
  });

  it("flags a soft duplicate by same creator and similar title", () => {
    const withCreator: Ledger = {
      version: 1,
      balance: null,
      licenses: [{ ...owned.licenses[0], creatorName: "denis_333" }],
    };
    const result = dedupeCandidates(
      [candidate(333, "Mountain sunrise over the lake", "denis_333")],
      withCreator
    );
    expect(result.kept).toHaveLength(1);
    expect(result.kept[0].softDuplicateOf).toBe(111);
  });

  it("does not flag a similar title from a different creator", () => {
    const withCreator: Ledger = {
      version: 1,
      balance: null,
      licenses: [{ ...owned.licenses[0], creatorName: "denis_333" }],
    };
    const result = dedupeCandidates(
      [candidate(444, "Mountain sunrise over the lake", "someone_else")],
      withCreator
    );
    expect(result.kept[0].softDuplicateOf).toBeUndefined();
  });

  it("preserves input order of kept candidates", () => {
    const result = dedupeCandidates(
      [candidate(222, "A"), candidate(333, "B"), candidate(444, "C")],
      owned
    );
    expect(result.kept.map((c) => c.assetId)).toEqual([222, 333, 444]);
  });

  it("handles an empty candidate list", () => {
    const result = dedupeCandidates([], owned);
    expect(result.kept).toEqual([]);
    expect(result.excluded).toEqual([]);
  });

  it("does not flag a same-creator candidate whose title is dissimilar", () => {
    const withCreator: Ledger = {
      version: 1,
      balance: null,
      licenses: [{ ...owned.licenses[0], creatorName: "denis_333" }],
    };
    const result = dedupeCandidates(
      [candidate(555, "Neon diner counter at midnight", "denis_333")],
      withCreator
    );
    expect(result.kept).toHaveLength(1);
    expect(result.kept[0].softDuplicateOf).toBeUndefined();
  });

  it("does not flag when the ledger entry has no creator recorded", () => {
    // owned.licenses[0] has no creatorName, so even an identical title must not flag.
    const result = dedupeCandidates(
      [candidate(666, "Mountain sunrise over lake", "denis_333")],
      owned
    );
    expect(result.kept[0].softDuplicateOf).toBeUndefined();
  });
});
