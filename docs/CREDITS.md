# Stock credits

Adobe Stock plan credits roll over month to month, but only up to a cap. Once
the cap is reached, each new monthly allocation silently destroys the oldest
credits instead of adding to the balance. This feature exists to spend credits
that would otherwise be lost — it finds candidate assets, lets you review and
approve them, and licenses the ones you pick.

## Why credits expire

- Plan: Adobe Stock, **10 assets/month**, rollover included.
- Rollover cap is **12× the monthly entitlement** — **120** for this plan.
- "Unused quota expires one year after it was issued."
- "Once you reach your maximum rollover amount each month, when you get each
  month's allocation, the oldest plan credits will expire."

Worked example from the verified position — 107 credits, cap 120, 10/month:
the next allocation takes it to 117 (nothing lost yet). The one after that would
reach 127, destroying **7 credits** — but that's two allocations away, not the
next one, so `stock-status` reports it as a forecast rather than immediate risk:

```
$ npm run stock-status
Balance: 107 of 120 credits (mode: shortlist)
Last confirmed 0 days ago
Next allocation: 2026-08-05 (+10 credits, in 4 days)
Forecast: 7 credits will be destroyed on 2026-09-05 (2 allocations away), then 10 per month after that.
```

## Commands

| Command | Purpose |
|---|---|
| `npm run stock-status` | Balance, staleness, next allocation, credits at risk (or a forecast), mode |
| `npm run balance -- 107` | Record an observed balance from the Adobe website |
| `npm run shortlist -- <queueId>` | Render `candidates.json` into contact-sheet HTML |
| `npm run approve -- <queueId> [--picks a,b,c]` | Record approved picks; print ids to license. `--picks` is required in `shortlist` mode and omitted in `auto` mode |
| `npm run record -- --queue <id> --asset <id>:<cost> …` | Write licensed assets into the ledger. The cost is required — there is no bare `<id>` or `<id>:` form |

`stock-status` is a first-class command, not a step inside the top-up flow — it
answers "am I about to lose credits?" on its own.

## Configuration

`stock.config.json` (project root, gitignored — local to your machine). A fresh clone has no such
file — copy `stock.config.example.json` (repo root) to get started; it lists every field at its
default:

```json
{
  "plan": { "monthlyAllowance": 10, "rolloverCap": 120, "allocationDayOfMonth": 5 },
  "mode": "shortlist",
  "reserveFloor": 20,
  "maxPerRun": 10,
  "riskWindowDays": 7,
  "forecastMonths": 3,
  "themes": ["landscape photography", "small business teams"]
}
```

`mode` is `"shortlist"` or `"auto"`. Both are user-initiated; `auto` only skips
the HTML review step. Missing file falls back to these values as defaults.

`riskWindowDays` controls when at-risk credits are reported as *actionable*:
`stock-status` reports risk as urgent when the next allocation falls within this
many days, and as merely upcoming otherwise. `forecastMonths` controls how many
allocations ahead `stock-status` looks for the forecast line when nothing is
destroyed at the *next* allocation — see Commands above. `themes` seeds Claude's
search queries and is the only place themes are configured — the ledger does not
store them. `queueId` is a free-form identifier chosen when a run starts;
`YYYY-MM` is the convention. It is used only as a directory name, so it must be
filesystem-safe.

## The top-up loop

1. Run `npm run stock-status`. If nothing is at risk and there is no near-term
   forecast, stop here.
2. Claude reads `themes` from `stock.config.json`, searches Adobe Stock through
   the Adobe connector, and writes `.stock-queue/<queueId>/candidates.json`,
   deduped and ranked best-first:

   ```json
   {
     "queueId": "2026-08",
     "generatedAt": "2026-08-01T09:00:00Z",
     "candidates": [
       {
         "assetId": 299481227,
         "title": "Team reviewing plans on site",
         "thumbnailUrl": "https://t3.ftcdn.net/jpg/…",
         "width": 6000,
         "height": 4000,
         "creatorName": "denis_333",
         "premiumLevel": 1,
         "matchedTheme": "small business teams"
       }
     ]
   }
   ```

3. Run `npm run shortlist -- <queueId>` to render the candidates into
   `shortlist.html`.
4. Open `shortlist.html` and tick the boxes for the assets you want.
5. Run `npm run approve -- <queueId> --picks <ids>` (the page fills in the exact
   command as you tick boxes). In `auto` mode this step runs without `--picks`.
   `approve` refuses if a previous approval on this queue still has picks that
   were never recorded (see Modes below).
6. Claude licenses each approved pick through the Adobe connector.
7. Claude records the results with `npm run record -- --queue <queueId> --asset
   <id>:<cost> …`. The cost is required for every asset.
8. Run `npm run stock-status` again to see the new position.

## Files

- **`.stock-ledger.json`** (project root, gitignored — local to your machine) — the running record
  of everything ever licensed through this tool, plus the last observed credit balance:

  ```json
  {
    "version": 1,
    "balance": { "credits": 107, "observedAt": "2026-07-31T18:02:00Z", "source": "manual" },
    "licenses": [
      {
        "assetId": 68166086,
        "title": "Mountain sunrise",
        "license": "Standard",
        "creditCost": 1,
        "licensedAt": "2026-07-31T18:02:00Z",
        "source": "connector",
        "queueId": "2026-08"
      }
    ]
  }
  ```

  `creditCost` is whatever the license response actually reported — usually
  `1` for a Standard asset, but `0` for a genuinely free-tier asset. Never
  write `0` for a paid license; that's exactly the omitted-cost mistake this
  field exists to prevent (see `record` above).

- **`.stock-queue/<queueId>/candidates.json`** — the ranked candidate assets
  Claude found for a given run, written before review.
- **`.stock-queue/<queueId>/shortlist.html`** — a self-contained, checkbox-driven
  contact sheet rendered from `candidates.json` for human review.
- **`.stock-queue/<queueId>/approved.json`** — the picks approved for a run, and
  which of them have been recorded so far (making `record` idempotent across
  re-runs).

`.stock-queue/`, `.stock-ledger.json`, and `stock.config.json` are all gitignored so personal
purchase history, credit balances, and search themes stay local to your machine (back up
`.stock-ledger.json` outside the public repo if you want durable off-machine history).

Both files are validated on load: a malformed `assetId`, `creditCost`, or
`observedAt` is rejected loudly instead of being silently coerced and
mis-projecting the balance. If you hand-edit `.stock-ledger.json`, keep
`assetId` and `creditCost` as integers and `observedAt`/`licensedAt` as valid
timestamps, or the next command that reads the ledger will error out.

## Modes

- **`shortlist`** (default) — Claude writes candidates, you review
  `shortlist.html` and tick the ones you want, then run `approve` with
  `--picks`.
- **`auto`** — still started by you, but skips the HTML review step: `approve`
  selects candidates itself, respecting two guardrails:
  - `reserveFloor` — never lets the projected balance drop below this many
    credits.
  - `maxPerRun` — never licenses more than this many assets in one run.

  Auto mode's budget is a credit count, but it assumes **one credit per
  asset** — it has no way to guess premium pricing. Candidates with
  `premiumLevel` greater than 1 are excluded from auto-selection entirely, and
  `approve` reports how many were skipped so you can review them manually via
  `shortlist` instead.

Both modes are user-initiated. Nothing in this feature runs unattended.

`approve` also refuses to run at all — in either mode — if a previous
`approve` on the same `queueId` produced picks that were never passed to
`record`. Re-approving in that state could tell you (or an agent) to license
the same assets a second time. Run `record` for the pending ids first, or, if
those licenses were genuinely never taken, delete the queue's
`.stock-queue/<queueId>/approved.json` and re-run `approve`.

**This guard is queue-scoped.** It only checks the current queue's own
`approved.json`, so it catches a stalled queue only if you re-approve *that
same* `queueId`. If an asset was approved and licensed but `record` was never
run, and the next top-up starts a brand-new `queueId`, nothing will notice —
`.stock-ledger.json` is the only record that survives across queues, and it
was never updated. The remedy is procedural, not a guard: always run `record`
immediately after licensing, in the same run, before moving on.

## Limitations

- **Balance is projected, not read.** It drifts if assets are licensed outside
  this tool. `stock-status` always shows how old the last confirmed figure is.
- **The one-year-from-issue expiry cannot be computed.** Issue dates for existing
  credits are not exposed anywhere, so only cap-overflow is predictable.
- **Dedupe is metadata-only.** It catches exact repurchases, not visually similar
  alternates.
- **Two steps need Claude.** Searching and licensing cannot run from the repo
  until Adobe credentials exist.
