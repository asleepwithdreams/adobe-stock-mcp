# Deferred work

Everything known-but-not-done, as of 2026-08-01 (merge commit `5b5a3d8`). Nothing
here blocks using what is built. Recorded so it does not have to be rediscovered.

Status at the time of writing: 221 tests passing, build clean, local and GitHub
in sync, no open PRs or issues.

---

## 1. Blocked on Adobe, not on us

**Live end-to-end verification against the real Adobe Stock API.** Carried over
from the original connector plan (Task 11) and still not possible.

The Stock API has required a **Stock for Enterprise** entitlement since November
2024. This account has a Personal plan, so no API key can be issued, and the
OAuth User credential this server uses needs separate approval even for
Enterprise customers. Consequently `src/stock/`, `src/auth/`, and the five MCP
tools have never run against the live API — they are covered by mocked tests
only.

Nothing in the repo can fix this. Unblocking requires one of: joining the Adobe
Affiliate Program (search only), acceptance into the Adobe Prerelease program, or
buying Stock for Enterprise. See
[INTEGRATION.md](INTEGRATION.md#credentials-and-current-status).

**Meanwhile:** the Adobe connector inside Claude does search, license, and
download today with no API key, which is why the top-up workflow routes those two
steps through Claude rather than through this code.

---

## 2. Known limitations — deliberate, documented, revisit if they start to hurt

**The approved-but-unrecorded guard is queue-scoped.** `approve` refuses to
re-approve picks that were approved but never recorded — but only within the same
`queueId`. An asset approved and licensed under `2026-08` that never reaches
`record` is invisible to a run under `2026-09`, because the ledger is the only
cross-queue record. Closing this needs a directory-listing capability on the
`TopupIO` interface so `approve` can scan sibling queues. **Mitigation today:**
run `record` immediately after licensing.

**Auto mode assumes one credit per asset.** Its budget is a credit count used to
slice a candidate list. Rather than mis-spend, it excludes candidates with
`premiumLevel` above 1. If Extended or premium licensing becomes routine, carry a
per-candidate cost through `approve` instead.

**The balance is projected, not read.** No available API exposes quota, so the
figure comes from `npm run balance` and is projected forward. It drifts if assets
are licensed outside this tool. `stock-status` always shows how stale the last
confirmed figure is.

**The one-year-from-issue expiry cannot be computed.** Adobe expires unused quota
a year after it was issued, but issue dates are not exposed anywhere. Only
cap-overflow is predictable, which is what `forecastRisk` reports.

**Dedupe is metadata-only.** It catches exact repurchases by `assetId`, and warns
on same-creator similar-title matches. Visually near-identical alternates from
different creators pass through. Perceptual matching would mean downloading and
hashing every owned asset.

---

## 3. Minor code findings — raised in review, judged non-blocking

Each was assessed during the whole-branch reviews and consciously deferred.

| Area | Finding |
|---|---|
| `src/topup/credits.ts` | `allocationsCrossed` and `creditsSpentSince` are exported and tested but have no production callers since the balance became a chronological simulation. Remove or keep as reporting helpers. |
| `src/topup/credits.ts` | `forecastRisk` seeds its date from `nextAllocation(now)`, which at exactly the allocation instant (UTC midnight on the allocation day) names a date already applied to the projection. Unreachable today because the forecast only prints when `creditsAtRisk` is 0, which forces `allocationsAway >= 2`. |
| `src/topup/commands.ts` | `dispatchTopup`'s catch is unconditional, so a genuine programming error (`TypeError`, etc.) presents identically to a user-input mistake, with no stack. Consider narrowing, or dumping the stack behind an env var. |
| `src/topup/commands.ts` | Auto mode ignores `softDuplicateOf`. The near-duplicate warning is rendered for a human on the contact sheet but discarded in the auto path. |
| `src/topup/shortlist.ts` | No scheme allowlist on `thumbnailUrl`. A `javascript:` or `data:` URL renders as-is in an `img src`. Not executable in image context, so defense-in-depth only. |
| `src/topup/shortlist.ts` | `assetId` and `softDuplicateOf` are interpolated without escaping, relying on the compile-time `number` type. Safe now that both parse boundaries validate with `requireInt`; revisit if a new ingestion path appears. |
| `src/cli-bin.ts` | Top-up state resolves against the nearest ancestor containing a `package.json`. A globally-linked `adobe-stock record` run from a *different* npm project writes a new ledger there and the real one never sees the purchase. Documented in [CLI.md](CLI.md); a `--project` flag or an env override would close it. |
| `src/topup/commands.ts` | `queueId` is not validated as a path segment, so `shortlist -- ../../tmp/x` writes outside `.stock-queue/`. User-supplied, so low severity. |
| `src/config.ts` | A non-numeric `ADOBE_OAUTH_REDIRECT_PORT` yields `NaN`, producing `localhost:NaN` in the redirect URI. Pre-dates this work. |
| `src/auth/token-manager.ts` | The "refresh response omits `refresh_token` → keep the previous one" path is correct but untested. |
| `src/stock/client.ts` | Download extension mapping misses `Content-Type` values carrying a charset (`image/jpeg;charset=…`), falling back to `.jpg`. Harmless in practice. |

---

## 4. Milestones not started

**The post-selection pipeline.** Explicitly deferred during brainstorming. Once
an image is chosen, everything after it is still manual: downloading, renaming,
resizing, converting to web formats, generating `srcset`, writing alt text, and
placing files into a project. This was the largest single source of tedium
originally described, and none of it is built.

**Better discovery.** Two of the three pain points identified — finding the right
image, and doing it at volume across many slots — were scoped out when the credit
work took priority. Only the third, knowing what you already own, was built. A
design conversation was started and not finished; the open question was whether
the difficulty is generic search results, not seeing enough candidates at once,
judging fit against a page's palette, or holding a consistent style across a set.

**A quota-reading path.** If Adobe access ever materialises,
`adobe_stock_license_info` already returns real quota, which would replace the
manual `balance` command and eliminate projection drift entirely.

**Cross-queue reconciliation.** The `TopupIO` interface change described in
section 2, which would also enable a `reconcile` command that reports approvals
never recorded.
