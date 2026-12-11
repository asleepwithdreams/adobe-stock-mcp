## Why
<!-- What problem does this change solve, or what risk does it eliminate? -->

## What Changed
<!-- Concise bullet list of the key changes in this PR -->
-

## How Verified
<!-- Commands run and observed results (no live Adobe Stock credentials required) -->
- [ ] `npm run lint` passes cleanly
- [ ] `npm run typecheck` passes cleanly (source + tests)
- [ ] `npm test` passes cleanly (mocked HTTP / IO only)
- [ ] `npm run build` passes cleanly
- [ ] Checked `git diff` — no secrets, personal paths, `.stock-ledger.json`, or `stock.config.json` included

## Money-Safety & Security Check (if applicable)
- [ ] Licensing still requires explicit confirmation (`confirm: true` / `--confirm`)
- [ ] `download` still verifies ownership via read-only `Content/Info` before touching `Content/License`
- [ ] New external input boundaries are validated and covered by unit tests
