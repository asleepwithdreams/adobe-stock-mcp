import { describe, it, expect } from "vitest";
import {
  statusCommand,
  balanceCommand,
  shortlistCommand,
  approveCommand,
  recordCommand,
  dispatchTopup,
  isTopupCommand,
  type TopupIO,
} from "./commands.js";

const D = (s: string) => new Date(s);

function memoryIO(files: Record<string, string> = {}): TopupIO & { files: Record<string, string> } {
  const store = { ...files };
  return {
    files: store,
    readFile: (p) => (p in store ? store[p] : null),
    writeFile: (p, c) => {
      store[p] = c;
    },
    paths: {
      config: "stock.config.json",
      ledger: ".stock-ledger.json",
      queueDir: (q) => `.stock-queue/${q}`,
    },
  };
}

const ledgerJson = (credits: number, observedAt: string) =>
  JSON.stringify({ version: 1, balance: { credits, observedAt, source: "manual" }, licenses: [] });

const ledgerWithAsset = (credits: number, observedAt: string, assetId: number) =>
  JSON.stringify({
    version: 1,
    balance: { credits, observedAt, source: "manual" },
    licenses: [
      {
        assetId,
        title: "Owned",
        license: "Standard",
        creditCost: 1,
        licensedAt: observedAt,
        source: "connector",
      },
    ],
  });

const candidatesJson = JSON.stringify({
  queueId: "2026-08",
  generatedAt: "2026-08-01T00:00:00Z",
  candidates: [
    { assetId: 222, title: "One", thumbnailUrl: "https://x.test/1.jpg" },
    { assetId: 333, title: "Two", thumbnailUrl: "https://x.test/2.jpg" },
  ],
});

const candidatesWithPremiumJson = JSON.stringify({
  queueId: "2026-08",
  generatedAt: "2026-08-01T00:00:00Z",
  candidates: [
    { assetId: 222, title: "One", thumbnailUrl: "https://x.test/1.jpg", premiumLevel: 3 },
    { assetId: 333, title: "Two", thumbnailUrl: "https://x.test/2.jpg" },
  ],
});

describe("statusCommand", () => {
  it("explains how to seed the ledger when no balance is recorded", () => {
    const result = statusCommand(memoryIO(), D("2026-08-01T00:00:00Z"));
    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).toMatch(/npm run balance/);
  });

  it("reports balance and credits at risk", () => {
    const io = memoryIO({ ".stock-ledger.json": ledgerJson(117, "2026-08-06T00:00:00Z") });
    const result = statusCommand(io, D("2026-08-06T00:00:00Z"));
    const text = result.lines.join("\n");
    expect(text).toContain("117");
    expect(text).toMatch(/7 .*at risk/i);
  });

  it("warns when the balance observation is stale", () => {
    const io = memoryIO({ ".stock-ledger.json": ledgerJson(107, "2026-06-01T00:00:00Z") });
    const result = statusCommand(io, D("2026-08-01T00:00:00Z"));
    expect(result.lines.join("\n")).toMatch(/stale|61 days/i);
  });

  it("forecasts the first future allocation at risk when nothing is at risk yet", () => {
    // 107 now correctly reports 0 at the very next allocation, but the Sep 5
    // allocation after that destroys 7 — the forecast should surface it instead
    // of printing a bare "Nothing at risk."
    const io = memoryIO({ ".stock-ledger.json": ledgerJson(107, "2026-07-31T00:00:00Z") });
    const result = statusCommand(io, D("2026-08-01T00:00:00Z"));
    const text = result.lines.join("\n");
    expect(text).toContain("7");
    expect(text).toContain("2026-09-05");
    expect(text).not.toMatch(/nothing at risk/i);
  });

  it("still prints 'Nothing at risk' when no allocation in the horizon destroys credits", () => {
    const io = memoryIO({ ".stock-ledger.json": ledgerJson(50, "2026-07-31T00:00:00Z") });
    const result = statusCommand(io, D("2026-08-01T00:00:00Z"));
    expect(result.lines.join("\n")).toMatch(/nothing at risk/i);
  });
});

describe("balanceCommand", () => {
  it("writes the observation into the ledger", () => {
    const io = memoryIO();
    const result = balanceCommand(io, 107, D("2026-07-31T18:00:00Z"));
    expect(result.code).toBe(0);
    expect(JSON.parse(io.files[".stock-ledger.json"]).balance.credits).toBe(107);
  });

  it("rejects a negative balance", () => {
    const result = balanceCommand(memoryIO(), -1, D("2026-07-31T18:00:00Z"));
    expect(result.code).toBe(2);
  });
});

describe("shortlistCommand", () => {
  it("renders html from candidates", () => {
    const io = memoryIO({ ".stock-queue/2026-08/candidates.json": candidatesJson });
    const result = shortlistCommand(io, "2026-08");
    expect(result.code).toBe(0);
    expect(io.files[".stock-queue/2026-08/shortlist.html"]).toContain("222");
  });

  it("exits 2 and names the expected path when candidates are missing", () => {
    const result = shortlistCommand(memoryIO(), "2026-08");
    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toContain(".stock-queue/2026-08/candidates.json");
  });
});

describe("approveCommand", () => {
  it("writes approved picks", () => {
    const io = memoryIO({ ".stock-queue/2026-08/candidates.json": candidatesJson });
    const result = approveCommand(io, "2026-08", [222], D("2026-08-02T00:00:00Z"));
    expect(result.code).toBe(0);
    expect(JSON.parse(io.files[".stock-queue/2026-08/approved.json"]).picks).toEqual([222]);
  });

  it("de-duplicates a repeated explicit pick instead of approving it twice", () => {
    // --picks 5,5 used to be assigned verbatim, printing "Approved 2 assets:
    // 5, 5" and telling the agent to license the same asset twice.
    const io = memoryIO({ ".stock-queue/2026-08/candidates.json": candidatesJson });
    const result = approveCommand(io, "2026-08", [222, 222], D("2026-08-02T00:00:00Z"));
    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).toContain("Approved 1 assets: 222");
    expect(JSON.parse(io.files[".stock-queue/2026-08/approved.json"]).picks).toEqual([222]);
  });

  it("rejects a pick that is not among the candidates", () => {
    const io = memoryIO({ ".stock-queue/2026-08/candidates.json": candidatesJson });
    const result = approveCommand(io, "2026-08", [999], D("2026-08-02T00:00:00Z"));
    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toContain("999");
  });

  it("requires picks in shortlist mode", () => {
    const io = memoryIO({ ".stock-queue/2026-08/candidates.json": candidatesJson });
    const result = approveCommand(io, "2026-08", null, D("2026-08-02T00:00:00Z"));
    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toMatch(/--picks/);
  });

  it("auto mode selects up to maxPerRun without picks", () => {
    const io = memoryIO({
      "stock.config.json": JSON.stringify({ mode: "auto", maxPerRun: 1 }),
      ".stock-ledger.json": ledgerJson(120, "2026-09-06T00:00:00Z"),
      ".stock-queue/2026-08/candidates.json": candidatesJson,
    });
    const result = approveCommand(io, "2026-08", null, D("2026-09-06T00:00:00Z"));
    expect(result.code).toBe(0);
    expect(JSON.parse(io.files[".stock-queue/2026-08/approved.json"]).picks).toEqual([222]);
  });

  it("auto mode never spends below the reserve floor", () => {
    const io = memoryIO({
      // Balance sits at the cap so 10 are at risk, but the reserve floor is 115,
      // leaving only 5 spendable.
      "stock.config.json": JSON.stringify({ mode: "auto", reserveFloor: 115, maxPerRun: 10 }),
      ".stock-ledger.json": ledgerJson(120, "2026-09-06T00:00:00Z"),
      ".stock-queue/2026-08/candidates.json": candidatesJson,
    });
    const result = approveCommand(io, "2026-08", null, D("2026-09-06T00:00:00Z"));
    expect(result.code).toBe(0);
    // Only 2 candidates exist, and 5 is the spendable budget, so both are taken.
    expect(JSON.parse(io.files[".stock-queue/2026-08/approved.json"]).picks).toEqual([222, 333]);
  });

  it("auto mode approves nothing when the reserve floor is already reached", () => {
    const io = memoryIO({
      "stock.config.json": JSON.stringify({ mode: "auto", reserveFloor: 120 }),
      ".stock-ledger.json": ledgerJson(120, "2026-09-06T00:00:00Z"),
      ".stock-queue/2026-08/candidates.json": candidatesJson,
    });
    const result = approveCommand(io, "2026-08", null, D("2026-09-06T00:00:00Z"));
    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).toMatch(/reserve floor/i);
  });

  it("auto mode does nothing when no credits are at risk", () => {
    const io = memoryIO({
      "stock.config.json": JSON.stringify({ mode: "auto" }),
      ".stock-ledger.json": ledgerJson(50, "2026-08-06T00:00:00Z"),
      ".stock-queue/2026-08/candidates.json": candidatesJson,
    });
    const result = approveCommand(io, "2026-08", null, D("2026-08-06T00:00:00Z"));
    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).toMatch(/nothing at risk|no credits at risk/i);
  });

  it("rejects a pick that is already licensed", () => {
    const io = memoryIO({
      ".stock-ledger.json": ledgerWithAsset(107, "2026-08-01T00:00:00Z", 222),
      ".stock-queue/2026-08/candidates.json": candidatesJson,
    });
    const result = approveCommand(io, "2026-08", [222], D("2026-08-02T00:00:00Z"));
    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toMatch(/222/);
  });

  it("auto mode never selects an asset that is already licensed", () => {
    const io = memoryIO({
      "stock.config.json": JSON.stringify({ mode: "auto", maxPerRun: 10, reserveFloor: 0 }),
      ".stock-ledger.json": ledgerWithAsset(120, "2026-09-06T00:00:00Z", 222),
      ".stock-queue/2026-08/candidates.json": candidatesJson,
    });
    const result = approveCommand(io, "2026-08", null, D("2026-09-06T00:00:00Z"));
    expect(result.code).toBe(0);
    const picks = JSON.parse(io.files[".stock-queue/2026-08/approved.json"]).picks;
    expect(picks).not.toContain(222);
    expect(picks).toEqual([333]);
  });

  it("preserves recorded ids when a queue is approved again", () => {
    const io = memoryIO({
      ".stock-queue/2026-08/candidates.json": candidatesJson,
      ".stock-queue/2026-08/approved.json": JSON.stringify({
        queueId: "2026-08",
        approvedAt: "2026-08-02T00:00:00Z",
        picks: [222],
        recorded: [222],
      }),
    });
    approveCommand(io, "2026-08", [333], D("2026-08-03T00:00:00Z"));
    expect(JSON.parse(io.files[".stock-queue/2026-08/approved.json"]).recorded).toEqual([222]);
  });

  it("refuses to approve again (explicit picks) when a prior approval is not yet recorded", () => {
    // B2: approved.json.recorded is the only signal that a previous approval's
    // licenses were actually taken and recorded. If it's still empty, re-approving
    // would tell the agent to license 222 a second time.
    const io = memoryIO({
      ".stock-queue/2026-08/candidates.json": candidatesJson,
      ".stock-queue/2026-08/approved.json": JSON.stringify({
        queueId: "2026-08",
        approvedAt: "2026-08-02T00:00:00Z",
        picks: [222],
        recorded: [],
      }),
    });
    const result = approveCommand(io, "2026-08", [333], D("2026-08-03T00:00:00Z"));
    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toContain("222");
    expect(result.lines.join("\n")).toMatch(/record/i);
    // Must refuse before writing a new approval over the pending one.
    expect(JSON.parse(io.files[".stock-queue/2026-08/approved.json"]).picks).toEqual([222]);
  });

  it("refuses to approve again (auto mode) when a prior approval is not yet recorded", () => {
    const io = memoryIO({
      "stock.config.json": JSON.stringify({ mode: "auto", maxPerRun: 10, reserveFloor: 0 }),
      ".stock-ledger.json": ledgerJson(120, "2026-09-06T00:00:00Z"),
      ".stock-queue/2026-08/candidates.json": candidatesJson,
      ".stock-queue/2026-08/approved.json": JSON.stringify({
        queueId: "2026-08",
        approvedAt: "2026-08-02T00:00:00Z",
        picks: [222],
        recorded: [],
      }),
    });
    const result = approveCommand(io, "2026-08", null, D("2026-09-06T00:00:00Z"));
    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toContain("222");
  });

  it("auto mode excludes premium candidates from the asset-count budget slice", () => {
    // B3: budget is a CREDIT count but kept.slice(0, budget) treats it as an
    // ASSET count. A premium candidate can cost more than one credit, so it
    // must be excluded rather than silently blowing through the reserve floor.
    const io = memoryIO({
      "stock.config.json": JSON.stringify({ mode: "auto", maxPerRun: 10, reserveFloor: 0 }),
      ".stock-ledger.json": ledgerJson(120, "2026-09-06T00:00:00Z"),
      ".stock-queue/2026-08/candidates.json": candidatesWithPremiumJson,
    });
    const result = approveCommand(io, "2026-08", null, D("2026-09-06T00:00:00Z"));
    expect(result.code).toBe(0);
    const picks = JSON.parse(io.files[".stock-queue/2026-08/approved.json"]).picks;
    expect(picks).toEqual([333]);
    expect(result.lines.join("\n")).toMatch(/premium/i);
    expect(result.lines.join("\n")).toMatch(/one credit per asset/i);
  });

  it("rejects a candidate with a non-integer assetId (B4)", () => {
    // candidates.json is written by an external agent; a string assetId must
    // fail loudly rather than silently missing the owned-asset Set<number> guard.
    const io = memoryIO({
      ".stock-queue/2026-08/candidates.json": JSON.stringify({
        candidates: [{ assetId: "299481227", title: "Bad", thumbnailUrl: "https://x.test/1.jpg" }],
      }),
    });
    const result = dispatchTopup({ kind: "approve", queueId: "2026-08", picks: null }, io, D("2026-08-02T00:00:00Z"));
    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toMatch(/assetId/);
  });
});

describe("dispatchTopup", () => {
  it("routes each command kind to its handler", () => {
    const io = memoryIO({ ".stock-ledger.json": ledgerJson(107, "2026-07-31T00:00:00Z") });
    expect(dispatchTopup({ kind: "stock-status" }, io, D("2026-08-01T00:00:00Z")).lines.join()).toContain("107");
    expect(dispatchTopup({ kind: "balance", credits: 99 }, io, D("2026-08-01T00:00:00Z")).code).toBe(0);
    expect(JSON.parse(io.files[".stock-ledger.json"]).balance.credits).toBe(99);
  });

  it("reports malformed candidate JSON as a usage error", () => {
    const io = memoryIO({ ".stock-queue/2026-08/candidates.json": "{not json" });
    const result = dispatchTopup({ kind: "shortlist", queueId: "2026-08" }, io, D("2026-08-02T00:00:00Z"));
    expect(result.code).toBe(2);
    expect(result.lines.join("\n")).toMatch(/candidates\.json/);
  });
});

describe("isTopupCommand", () => {
  it("recognises the five top-up kinds and rejects others", () => {
    for (const kind of ["stock-status", "balance", "shortlist", "approve", "record"]) {
      expect(isTopupCommand({ kind })).toBe(true);
    }
    expect(isTopupCommand({ kind: "search" })).toBe(false);
    expect(isTopupCommand({ kind: "help" })).toBe(false);
  });
});

describe("recordCommand", () => {
  it("appends licensed assets to the ledger", () => {
    const io = memoryIO({
      ".stock-queue/2026-08/candidates.json": candidatesJson,
      ".stock-queue/2026-08/approved.json": JSON.stringify({
        queueId: "2026-08",
        approvedAt: "2026-08-02T00:00:00Z",
        picks: [222],
        recorded: [],
      }),
    });
    const result = recordCommand(io, "2026-08", [{ assetId: 222, cost: 1 }], D("2026-08-03T00:00:00Z"));
    expect(result.code).toBe(0);
    const ledger = JSON.parse(io.files[".stock-ledger.json"]);
    expect(ledger.licenses[0].assetId).toBe(222);
    expect(ledger.licenses[0].creditCost).toBe(1);
  });

  it("is idempotent when the same asset is recorded twice", () => {
    const io = memoryIO({
      ".stock-queue/2026-08/candidates.json": candidatesJson,
      ".stock-queue/2026-08/approved.json": JSON.stringify({
        queueId: "2026-08",
        approvedAt: "2026-08-02T00:00:00Z",
        picks: [222],
        recorded: [],
      }),
    });
    recordCommand(io, "2026-08", [{ assetId: 222, cost: 1 }], D("2026-08-03T00:00:00Z"));
    recordCommand(io, "2026-08", [{ assetId: 222, cost: 1 }], D("2026-08-04T00:00:00Z"));
    expect(JSON.parse(io.files[".stock-ledger.json"]).licenses).toHaveLength(1);
  });

  it("records to the ledger even when approved.json is malformed, and warns", () => {
    // A real charge may already have happened by the time record runs; aborting
    // here would leave the ledger permanently out of sync with reality. .stock-queue/
    // is gitignored and ephemeral, so tolerate it and just skip the recorded-ids merge.
    const io = memoryIO({
      ".stock-queue/2026-08/candidates.json": candidatesJson,
      ".stock-queue/2026-08/approved.json": "{not json",
    });
    const result = recordCommand(io, "2026-08", [{ assetId: 222, cost: 1 }], D("2026-08-03T00:00:00Z"));
    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).toMatch(/approved\.json/);
    const ledger = JSON.parse(io.files[".stock-ledger.json"]);
    expect(ledger.licenses[0].assetId).toBe(222);
    // The malformed file itself is left untouched, not overwritten.
    expect(io.files[".stock-queue/2026-08/approved.json"]).toBe("{not json");
  });

  it("records to the ledger even when candidates.json is malformed, falling back to a placeholder title", () => {
    const io = memoryIO({
      ".stock-queue/2026-08/candidates.json": "{not json",
    });
    const result = recordCommand(io, "2026-08", [{ assetId: 222, cost: 1 }], D("2026-08-03T00:00:00Z"));
    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).toMatch(/candidates\.json/);
    const ledger = JSON.parse(io.files[".stock-ledger.json"]);
    expect(ledger.licenses[0].assetId).toBe(222);
    expect(ledger.licenses[0].title).toBe("asset 222");
  });

  it("warns, but still records, an asset id that was never approved (Finding 8)", () => {
    const io = memoryIO({
      ".stock-queue/2026-08/candidates.json": candidatesJson,
      ".stock-queue/2026-08/approved.json": JSON.stringify({
        queueId: "2026-08",
        approvedAt: "2026-08-02T00:00:00Z",
        picks: [222],
        recorded: [],
      }),
    });
    const result = recordCommand(io, "2026-08", [{ assetId: 333, cost: 1 }], D("2026-08-03T00:00:00Z"));
    expect(result.code).toBe(0);
    expect(result.lines.join("\n")).toContain("333");
    const ledger = JSON.parse(io.files[".stock-ledger.json"]);
    expect(ledger.licenses[0].assetId).toBe(333);
  });

  it("reports appended and skipped counts separately, not the input count", () => {
    const io = memoryIO({
      ".stock-queue/2026-08/candidates.json": candidatesJson,
      ".stock-queue/2026-08/approved.json": JSON.stringify({
        queueId: "2026-08",
        approvedAt: "2026-08-02T00:00:00Z",
        picks: [222],
        recorded: [],
      }),
    });
    recordCommand(io, "2026-08", [{ assetId: 222, cost: 1 }], D("2026-08-03T00:00:00Z"));
    const result = recordCommand(io, "2026-08", [{ assetId: 222, cost: 1 }], D("2026-08-04T00:00:00Z"));
    expect(result.code).toBe(0);
    const text = result.lines.join("\n");
    expect(text).toMatch(/recorded 0/i);
    expect(text).toMatch(/skipped 1/i);
  });
});

describe("queueId path traversal protection", () => {
  it("rejects traversal queueIds across shortlist, approve, and record without writing files", () => {
    const io = memoryIO();
    const now = D("2026-08-03T00:00:00Z");

    const shortlistRes = dispatchTopup({ kind: "shortlist", queueId: "../../tmp/pwn" }, io, now);
    const approveRes = dispatchTopup({ kind: "approve", queueId: "../escape", picks: [1] }, io, now);
    const recordRes = dispatchTopup(
      { kind: "record", queueId: "a/b", assets: [{ assetId: 1, cost: 1 }] },
      io,
      now
    );

    for (const res of [shortlistRes, approveRes, recordRes]) {
      expect(res.code).toBe(2);
      expect(res.lines.join("\n")).toMatch(/queueId/);
    }
    expect(Object.keys(io.files)).toEqual([]);
  });
});
