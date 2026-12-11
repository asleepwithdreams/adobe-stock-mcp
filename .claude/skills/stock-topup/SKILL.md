---
name: stock-topup
description: Use when Adobe Stock plan credits are close to the rollover cap and about to expire, or when the user asks to top up, spend, or check their Stock credits.
---

# Adobe Stock credit top-up

Plan credits roll over to a cap. At the cap, each new monthly allocation destroys
the oldest credits. This workflow spends credits that would otherwise be lost.

**Licensing spends real money. Never license without the user's explicit
go-ahead for that specific run.**

## Steps

1. Run `npm run stock-status`. Stop here only if it reports nothing at risk
   *and* shows no forecast line. If a forecast is shown (credits will be
   destroyed at a future allocation, just not the next one), tell the user how
   many credits are at stake and when, and ask whether they want to top up
   now.
2. Read `themes` from `stock.config.json` and note what the user is currently
   working on. Compose several distinct search queries — variety beats depth.
3. Search Adobe Stock with the Adobe connector (`asset_search`, `entityScope:
   "StockAsset"`). Gather roughly three times as many candidates as there are
   credits at risk.
4. Write `.stock-queue/<queueId>/candidates.json` in the shape documented in
   `docs/CREDITS.md`. Order the array best-first — that order is the ranking.
5. Run `npm run shortlist -- <queueId>` and tell the user the path to open.
6. Wait for the user to approve. They will run `npm run approve` themselves, or
   tell you which ids they want. If `approve` refuses because a previous
   approval on this queue still has picks that were never recorded, run
   `record` for those pending ids first — or, if those licenses were never
   actually taken, delete `.stock-queue/<queueId>/approved.json` and have the
   user re-approve.
7. After approval, license each pick with `asset_license_and_download_stock`,
   then record the results:
   `npm run record -- --queue <queueId> --asset <id>:<cost>`
   The cost is required for every `--asset` — there is no bare `<id>` or
   `<id>:` form. Use cost `0` for assets the response reports as free.
8. Re-run `npm run stock-status` and report the new position.

## Notes

- The balance is projected, not read. If it looks wrong, ask the user to check
  stock.adobe.com and run `npm run balance -- <credits>`.
- Never re-license something already in `.stock-ledger.json`; `approve` rejects
  it, but do not rely on that alone.
