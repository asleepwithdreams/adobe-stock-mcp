import { loadTopupConfig } from "./config.js";
import { parseLedger, serializeLedger, appendLicense, setBalance } from "./ledger.js";
import { projectedBalance, creditsAtRisk, balanceStalenessDays, nextAllocation, forecastRisk } from "./credits.js";
import { dedupeCandidates } from "./dedupe.js";
import { renderShortlist } from "./shortlist.js";
import { requireInt, requireSafeQueueId } from "./validate.js";
import type { Candidate, Approval } from "./types.js";

const STALE_AFTER_DAYS = 30;

export interface TopupIO {
  readFile(path: string): string | null;
  writeFile(path: string, content: string): void;
  paths: { config: string; ledger: string; queueDir(queueId: string): string };
}

export interface CommandResult {
  code: number;
  lines: string[];
}

function readJson<T>(io: TopupIO, path: string, label: string): T | null {
  const raw = io.readFile(path);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`${label} is not valid JSON: ${path}`);
  }
}

function loadAll(io: TopupIO) {
  return {
    config: loadTopupConfig(io.readFile(io.paths.config)),
    ledger: parseLedger(io.readFile(io.paths.ledger)),
  };
}

function readCandidates(io: TopupIO, queueId: string): Candidate[] | null {
  const path = `${io.paths.queueDir(queueId)}/candidates.json`;
  const parsed = readJson<{ candidates?: Candidate[] }>(io, path, "candidates.json");
  if (parsed === null) return null;
  const candidates = parsed.candidates ?? [];
  // B4: candidates.json is written by an external agent. A string assetId
  // would make Set<number>.has(...) silently miss the owned-asset guard and,
  // in auto mode, flow straight through to approval and a double charge.
  candidates.forEach((c, i) => requireInt(c.assetId, `candidates[${i}].assetId`));
  return candidates;
}

export function statusCommand(io: TopupIO, now: Date): CommandResult {
  const { config, ledger } = loadAll(io);
  if (!ledger.balance) {
    return {
      code: 0,
      lines: [
        "No credit balance recorded yet.",
        "Check your balance at https://stock.adobe.com (profile menu), then run:",
        "  npm run balance -- <credits>",
      ],
    };
  }

  const projected = projectedBalance(ledger, config, now)!;
  const atRisk = creditsAtRisk(ledger, config, now)!;
  const stale = balanceStalenessDays(ledger, now)!;
  const allocation = nextAllocation(now, config.plan.allocationDayOfMonth);
  const daysToAllocation = Math.ceil((allocation.getTime() - now.getTime()) / 86_400_000);

  const lines = [
    `Balance: ${projected} of ${config.plan.rolloverCap} credits (mode: ${config.mode})`,
    `Last confirmed ${stale} days ago${stale > STALE_AFTER_DAYS ? " — stale, re-check and run `npm run balance`" : ""}`,
    `Next allocation: ${allocation.toISOString().slice(0, 10)} (+${config.plan.monthlyAllowance} credits, in ${daysToAllocation} days)`,
  ];

  if (atRisk === 0) {
    const forecast = forecastRisk(ledger, config, now);
    if (forecast) {
      const forecastDate = forecast.date.toISOString().slice(0, 10);
      lines.push(
        `Forecast: ${forecast.lost} credits will be destroyed on ${forecastDate} ` +
          `(${forecast.allocationsAway} allocations away), then ${forecast.recurring} per month after that.`
      );
    } else {
      lines.push("Nothing at risk.");
    }
  } else if (daysToAllocation <= config.riskWindowDays) {
    lines.push(`URGENT: ${atRisk} credits will be lost in ${daysToAllocation} days.`);
  } else {
    lines.push(`Upcoming: ${atRisk} credits at risk at the next allocation.`);
  }

  return { code: 0, lines };
}

export function balanceCommand(io: TopupIO, credits: number, now: Date): CommandResult {
  if (!Number.isInteger(credits) || credits < 0) {
    return { code: 2, lines: [`Balance must be a whole number of credits, got "${credits}"`] };
  }
  const ledger = parseLedger(io.readFile(io.paths.ledger));
  const updated = setBalance(ledger, {
    credits,
    observedAt: now.toISOString(),
    source: "manual",
  });
  io.writeFile(io.paths.ledger, serializeLedger(updated));
  return { code: 0, lines: [`Recorded balance: ${credits} credits.`] };
}

export function shortlistCommand(io: TopupIO, queueId: string): CommandResult {
  requireSafeQueueId(queueId);
  const candidates = readCandidates(io, queueId);
  if (candidates === null) {
    return {
      code: 2,
      lines: [`No candidates found at ${io.paths.queueDir(queueId)}/candidates.json`],
    };
  }
  if (candidates.length === 0) {
    return {
      code: 2,
      lines: [`${io.paths.queueDir(queueId)}/candidates.json contains no candidates.`],
    };
  }
  const { ledger } = loadAll(io);
  const { kept, excluded } = dedupeCandidates(candidates, ledger);
  if (kept.length === 0) {
    return { code: 2, lines: ["Every candidate is already licensed; nothing to shortlist."] };
  }
  const path = `${io.paths.queueDir(queueId)}/shortlist.html`;
  io.writeFile(path, renderShortlist(kept, queueId));
  const lines = [`Wrote ${kept.length} candidates to ${path}`];
  if (excluded.length > 0) lines.push(`Skipped ${excluded.length} already owned.`);
  return { code: 0, lines };
}

export function approveCommand(
  io: TopupIO,
  queueId: string,
  picks: number[] | null,
  now: Date
): CommandResult {
  requireSafeQueueId(queueId);
  const candidates = readCandidates(io, queueId);
  if (candidates === null) {
    return {
      code: 2,
      lines: [`No candidates found at ${io.paths.queueDir(queueId)}/candidates.json`],
    };
  }
  const { config, ledger } = loadAll(io);
  const valid = new Set(candidates.map((c) => c.assetId));

  // B2: approved.json.recorded is the only signal that a previous approval's
  // licenses were actually taken and recorded. If the queue was approved
  // before and some of those picks were never recorded, refuse to approve
  // again — otherwise a re-run silently tells the agent to license them a
  // second time, and appendLicense's idempotency means a later `record` for
  // the first license would just no-op instead of surfacing the mistake.
  const approvalPath = `${io.paths.queueDir(queueId)}/approved.json`;
  const existing = readJson<Approval>(io, approvalPath, "approved.json");
  if (existing) {
    const pending = existing.picks.filter((id) => !existing.recorded.includes(id));
    if (pending.length > 0) {
      return {
        code: 2,
        lines: [
          `Not yet recorded from a previous approval: ${pending.join(", ")}`,
          `Run \`record\` for these first, or delete ${approvalPath} if those licenses were never taken.`,
        ],
      };
    }
  }

  let selected: number[];
  let skippedPremium = 0;
  const isAuto = picks === null;
  if (picks === null) {
    if (config.mode !== "auto") {
      return { code: 2, lines: ["--picks is required in shortlist mode."] };
    }
    const atRisk = creditsAtRisk(ledger, config, now) ?? 0;
    if (atRisk === 0) {
      return { code: 0, lines: ["No credits at risk; nothing to approve."] };
    }
    // Never spend below the reserve floor, even if more credits are at risk.
    const projected = projectedBalance(ledger, config, now) ?? 0;
    const spendable = Math.max(0, projected - config.reserveFloor);
    const budget = Math.min(atRisk, config.maxPerRun, spendable);
    if (budget === 0) {
      return { code: 0, lines: [`Reserve floor of ${config.reserveFloor} reached; nothing approved.`] };
    }
    const { kept } = dedupeCandidates(candidates, ledger);
    // B3: budget is a CREDIT count, but slicing kept[] treats it as an ASSET
    // count. Premium/Extended assets can cost more than one credit each, so
    // N assets could cost far more than N credits and blow through the
    // reserve floor. Auto mode only knows how to assume 1 credit per asset,
    // so it must exclude anything priced above the standard tier rather than
    // guess at premium pricing.
    const standardOnly = kept.filter((c) => (c.premiumLevel ?? 1) <= 1);
    skippedPremium = kept.length - standardOnly.length;
    selected = standardOnly.slice(0, budget).map((c) => c.assetId);
  } else {
    // De-duplicate explicit picks (e.g. `--picks 5,5`) before validation, so a
    // repeated id is approved once instead of telling the agent to license it
    // twice. First-seen order is preserved.
    const deduped = [...new Set(picks)];
    const unknown = deduped.filter((p) => !valid.has(p));
    if (unknown.length > 0) {
      return { code: 2, lines: [`Not in this queue's candidates: ${unknown.join(", ")}`] };
    }
    const owned = deduped.filter((p) => ledger.licenses.some((l) => l.assetId === p));
    if (owned.length > 0) {
      return { code: 2, lines: [`Already licensed: ${owned.join(", ")}`] };
    }
    selected = deduped;
  }

  const approval: Approval = {
    queueId,
    approvedAt: now.toISOString(),
    picks: selected,
    recorded: existing?.recorded ?? [],
  };
  io.writeFile(approvalPath, JSON.stringify(approval, null, 2) + "\n");
  const lines = [
    `Approved ${selected.length} assets: ${selected.join(", ")}`,
    "License these via the Adobe connector, then run:",
    `  npm run record -- --queue ${queueId} --asset <id>:<cost>`,
  ];
  if (isAuto) {
    lines.push(
      `Auto mode assumes one credit per asset; skipped ${skippedPremium} premium candidate(s). ` +
        "Review the shortlist for anything priced above Standard."
    );
  }
  return { code: 0, lines };
}

export function recordCommand(
  io: TopupIO,
  queueId: string,
  assets: Array<{ assetId: number; cost: number }>,
  now: Date
): CommandResult {
  requireSafeQueueId(queueId);
  // By the time record runs, a real charge may already have happened, so this
  // command must never abort on malformed ancillary files — that would leave
  // the ledger permanently out of sync with what was actually purchased.
  // candidates.json only supplies a display title (fall back to a placeholder)
  // and .stock-queue/ is gitignored and ephemeral (skip the recorded-ids merge).
  // Both cases still emit a warning so the mismatch isn't silent.
  const warnings: string[] = [];

  let candidates: Candidate[] = [];
  try {
    candidates = readCandidates(io, queueId) ?? [];
  } catch (e) {
    warnings.push(
      `Warning: candidates.json is malformed; using placeholder titles. (${e instanceof Error ? e.message : String(e)})`
    );
  }
  const byId = new Map(candidates.map((c) => [c.assetId, c]));

  const approvalPath = `${io.paths.queueDir(queueId)}/approved.json`;
  let approval: Approval | null = null;
  try {
    approval = readJson<Approval>(io, approvalPath, "approved.json");
  } catch (e) {
    warnings.push(
      `Warning: approved.json is malformed; skipping the recorded-ids merge. (${e instanceof Error ? e.message : String(e)})`
    );
  }

  // Finding 8: warn, but still record, an asset id absent from the approved
  // picks — rejecting would make a genuine purchase unrecordable, which is
  // worse than a typo.
  if (approval) {
    const notApproved = assets.map((a) => a.assetId).filter((id) => !approval!.picks.includes(id));
    if (notApproved.length > 0) {
      warnings.push(`Warning: recording assets not in the approved picks: ${notApproved.join(", ")}`);
    }
  }

  // Build the updated ledger in memory, tracking what appendLicense actually did.
  let ledger = parseLedger(io.readFile(io.paths.ledger));
  let appended = 0;
  let skipped = 0;
  for (const { assetId, cost } of assets) {
    const before = ledger.licenses.length;
    const candidate = byId.get(assetId);
    ledger = appendLicense(ledger, {
      assetId,
      title: candidate?.title ?? `asset ${assetId}`,
      license: "Standard",
      creditCost: cost,
      licensedAt: now.toISOString(),
      source: "connector",
      creatorName: candidate?.creatorName,
      queueId,
    });
    if (ledger.licenses.length > before) appended++;
    else skipped++;
  }

  // Only then perform the writes: ledger first, then the approval file if one existed
  io.writeFile(io.paths.ledger, serializeLedger(ledger));

  if (approval !== null) {
    const merged = new Set([...approval.recorded, ...assets.map((a) => a.assetId)]);
    approval.recorded = [...merged];
    io.writeFile(approvalPath, JSON.stringify(approval, null, 2) + "\n");
  }

  const summary =
    skipped > 0
      ? `Recorded ${appended} licensed asset(s); skipped ${skipped} already on the ledger.`
      : `Recorded ${appended} licensed asset(s).`;
  return { code: 0, lines: [summary, ...warnings] };
}

export type TopupCommand =
  | { kind: "stock-status" }
  | { kind: "balance"; credits: number }
  | { kind: "shortlist"; queueId: string }
  | { kind: "approve"; queueId: string; picks: number[] | null }
  | { kind: "record"; queueId: string; assets: Array<{ assetId: number; cost: number }> };

const TOPUP_KINDS = new Set(["stock-status", "balance", "shortlist", "approve", "record"]);

export function isTopupCommand(cmd: { kind: string }): cmd is TopupCommand {
  return TOPUP_KINDS.has(cmd.kind);
}

/** The single dispatch point for top-up commands; both CLI entry points call this. */
export function dispatchTopup(cmd: TopupCommand, io: TopupIO, now: Date): CommandResult {
  try {
    switch (cmd.kind) {
      case "stock-status":
        return statusCommand(io, now);
      case "balance":
        return balanceCommand(io, cmd.credits, now);
      case "shortlist":
        return shortlistCommand(io, cmd.queueId);
      case "approve":
        return approveCommand(io, cmd.queueId, cmd.picks, now);
      case "record":
        return recordCommand(io, cmd.queueId, cmd.assets, now);
    }
  } catch (e) {
    return { code: 2, lines: [e instanceof Error ? e.message : String(e)] };
  }
}
