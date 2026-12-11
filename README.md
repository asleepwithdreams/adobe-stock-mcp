# Adobe Stock MCP

Tools for managing an Adobe Stock workflow: a **credit tracking system** that stops plan credits
from expiring unused, and an **MCP server + CLI** for searching, licensing, and downloading assets.

Node 20+. 221 unit tests passing (mocked HTTP/IO — no live API key required).

---

## What works right now

The repo has two halves with very different requirements. **Read this table before anything else.**

| Half | Works today? | Needs |
|---|---|---|
| **Credit tracking** — `stock-status`, `balance`, `shortlist`, `approve`, `record` | ✅ Yes, fully | Nothing. No API key, no login, no network. |
| **Search / license / download** — the 5 MCP tools and their CLI equivalents | ⚠️ Code-complete and tested, but cannot authenticate | An Adobe Stock API key, which requires a Stock for Enterprise entitlement — see [The credential gate](#the-credential-gate) |

**The practical consequence:** searching and licensing happen through **Claude's built-in Adobe
connector** (no API key needed), and this repo tracks the results. That combination is a complete,
working workflow today. The MCP server is the standalone path for when credentials exist.

---

## If you are an AI agent, start here

Route by what the user asked for:

| User says… | Do this |
|---|---|
| "Am I about to lose Stock credits?" / "check my credits" | `npm run stock-status` — free, instant, no credentials. |
| "Top up my credits" / "spend my credits before they expire" | Invoke the **`stock-topup` skill** (`.claude/skills/stock-topup/SKILL.md`). It drives the full loop. |
| "Find me an image of X" | Search with the Adobe connector (`asset_search`, `entityScope: "StockAsset"`). Do **not** reach for this repo's `search` command — it has no working API key. |
| "License this asset" | Adobe connector (`asset_license_and_download_stock`), **only after explicit user approval for that specific asset**. Then immediately `npm run record -- --queue <id> --asset <id>:<cost>`. |
| "I licensed something outside the tool" | `npm run record …` to log it, then `npm run balance -- <credits>` with the real figure from stock.adobe.com. |
| "Set this up as an MCP server" | See [MCP client setup](#mcp-client-setup) — and tell them about the credential gate first. |

**Three rules that matter more than anything else here:**

1. **Licensing spends real money and is not refundable.** Never license without the user's explicit
   go-ahead for that specific run. This applies to the connector too, not just this repo's tools.
2. **Always `record` immediately after licensing**, in the same run. The ledger is the only
   cross-queue memory; a license that is never recorded is invisible forever and the projected
   balance silently drifts wrong.
3. **`--asset <id>:<cost>` always needs the cost.** A bare `--asset 222` is rejected on purpose —
   defaulting to `0` would record a paid license as free. Use `:0` only for genuinely free-tier assets.

Full agent-facing detail: [docs/INTEGRATION.md](docs/INTEGRATION.md) (MCP tool contracts) and
[docs/CREDITS.md](docs/CREDITS.md) (the credit workflow).

---

## Quickstart

```bash
npm install
npm run build
npm test
```

That is enough to use the credit half. No `.env` required:

```bash
npm run stock-status
```

On a fresh clone with no recorded balance, that prints:

```
No credit balance recorded yet.
Check your balance at https://stock.adobe.com (profile menu), then run:
  npm run balance -- <credits>
```

Then copy the config template and set your real plan numbers:

```bash
cp stock.config.example.json stock.config.json
```

Only add credentials if you actually have an Adobe Stock API key:

```bash
cp .env.example .env      # fill in ADOBE_API_KEY and ADOBE_CLIENT_SECRET
```

`.env` is read from the working directory by both the server and the CLI. Variables already set in
the environment always win, so an MCP client passing credentials inline overrides the file.

---

## Commands

### Credit tracking — works today, no credentials

| Command | Purpose |
|---|---|
| `npm run stock-status` | Balance, how stale it is, next allocation, credits at risk or a forecast |
| `npm run balance -- <credits>` | Record a balance you read off stock.adobe.com |
| `npm run shortlist -- <queueId>` | Render `candidates.json` into a checkbox contact sheet (`shortlist.html`) |
| `npm run approve -- <queueId> [--picks 1,2,3]` | Record approved picks; prints the ids to license |
| `npm run record -- --queue <id> --asset <id>:<cost> …` | Write licensed assets into the ledger |

These never call the Adobe API. They read and write local state (all gitignored so personal
purchase history and themes stay on your machine): `.stock-ledger.json` (the durable record),
`stock.config.json` (plan settings), and `.stock-queue/` (per-run working files).

> **Run these from this project directory.** State files resolve against the nearest ancestor
> containing a `package.json`. A globally-linked `adobe-stock record …` run from a *different* npm
> project will create a new ledger there, and the real one never sees the purchase.

Why this exists: plan credits roll over only up to a cap (12× the monthly allowance). At the cap,
each new monthly allocation destroys the oldest credits instead of adding to the balance. Full
explanation, worked example, config reference, and the step-by-step loop: [docs/CREDITS.md](docs/CREDITS.md).

### Search / license / download — needs an API key

| MCP tool | CLI | Purpose | Cost |
|---|---|---|---|
| `adobe_stock_search` | `npm run search -- "<query>"` | Search images by keyword | free |
| `adobe_stock_login` | `npm run login` | One-time browser OAuth login | free |
| `adobe_stock_license_info` | `npm run info -- <id>` | Check quota / whether already licensed | free |
| `adobe_stock_license` | `npm run license -- <id> --confirm` | License an asset | **spends a credit** |
| `adobe_stock_download` | `npm run download -- <id>` | Save a licensed asset's full-res file | free |

Search needs only the API key. Licensing and downloading additionally require the OAuth login.
Argument types, return formats, error semantics, and the token lifecycle:
[docs/INTEGRATION.md](docs/INTEGRATION.md). CLI flags and exit codes: [docs/CLI.md](docs/CLI.md).

`--` is required by npm — everything after it goes to the command rather than to npm. Both
`--flag value` and `--flag=value` work.

---

## Safety model

Two guards exist because Adobe charges real money, and both are enforced in code and covered by
tests:

- **`adobe_stock_license` refuses unless `confirm: true`** (CLI: `--confirm`). Called without it,
  it returns a refusal, makes no network call, and spends nothing. Safe to call speculatively just
  to see the guard fire.
- **`adobe_stock_download` never licenses anything.** It checks read-only `Content/Info` first and
  refuses if the asset is not already licensed — because Adobe's `Content/License` endpoint charges
  a credit on an unlicensed asset *even with* `license_again=false`. This tool cannot spend money.

On the credit side, `approve` refuses to run if a previous approval on the same queue produced picks
that were never recorded — re-approving in that state could tell an agent to buy the same assets
twice. That guard is **queue-scoped**; it does not catch a stalled queue if the next run uses a new
`queueId`. Rule 2 above is the real protection.

---

## The credential gate

The MCP server and the `search`/`info`/`license`/`download` CLI commands cannot authenticate,
because no API key can be issued for a Personal or Creative Cloud plan.

Verified against [Adobe's docs](https://developer.adobe.com/stock/docs/getting-started/) on
**2026-08-04** — still current as of that date:

> "Beginning in November, 2024, the Stock API will only be available to Stock for Enterprise customers."

Two separate gates apply:

1. **Stock for Enterprise entitlement.** Without it, "Adobe Stock" does not appear in the
   Add-an-API list in the Developer Console at all.
2. **OAuth User credential approval.** This server uses OAuth User auth (browser login, acting as a
   specific user). Adobe requires separate Prerelease-program approval for that credential type
   *even for Enterprise customers*. Server-to-server credentials do not have this problem.

| Path forward | Gets you |
|---|---|
| Adobe Affiliate Program | Search API only — `license`/`download` never work |
| Adobe Prerelease program | Full API including OAuth User; application + survey, approvals prioritized to active non-trial plans |
| Stock for Enterprise | The entitlement, then still apply separately for OAuth User |

**This blocks nothing else.** The credit workflow above is unaffected, and search/license/download
work today through Claude's Adobe connector. Because these code paths have never run against the
live API, they are covered by mocked tests only — treat the first live run as unverified.

If credentials ever arrive: `adobe_stock_license_info` already returns real quota, which would
replace the manual `balance` command and eliminate projection drift entirely.

---

## MCP client setup

Requires working credentials — see above.

```bash
claude mcp add adobe-stock -- node /absolute/path/to/adobe-stock-mcp/dist/index.js
```

Or in `.mcp.json` / `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "adobe-stock": {
      "command": "node",
      "args": ["/absolute/path/to/adobe-stock-mcp/dist/index.js"],
      "env": {
        "ADOBE_API_KEY": "your_client_id",
        "ADOBE_CLIENT_SECRET": "your_client_secret"
      }
    }
  }
}
```

Use an **absolute** path — the server does not resolve relative paths against the client's working
directory. Transport is stdio only; there is no HTTP/SSE listener. On startup the server writes
`adobe-stock-mcp server connected (stdio)` to **stderr** — that line is not an error.

Run `npm run build` first; the entry point is `dist/index.js`.

---

## Documentation map

| Read | For |
|---|---|
| [docs/INTEGRATION.md](docs/INTEGRATION.md) | MCP tool contracts: arg types, costs, returns, errors, auth lifecycle |
| [docs/CLI.md](docs/CLI.md) | Every command, flag, exit code, and troubleshooting entry |
| [docs/CREDITS.md](docs/CREDITS.md) | Why credits expire, the top-up loop, file formats, config reference |
| [docs/DEFERRED.md](docs/DEFERRED.md) | Known limitations, deferred findings, unstarted milestones |
| [.claude/skills/stock-topup/SKILL.md](.claude/skills/stock-topup/SKILL.md) | The agent-executable top-up procedure |

## Project layout

```
src/auth/      OAuth: IMS calls, browser login, token storage and refresh
src/stock/     Adobe Stock REST client (search, license info, license, download)
src/server/    MCP server: registration of the 5 tools, output formatting
src/topup/     Credit ledger, forecasting, shortlist rendering, approval guards
src/cli.ts     CLI argument parsing and command dispatch
docs/          Integration guide, CLI reference, credit workflow, deferred work
```

## Requirements

- Node.js 20+ (developed on v22)
- For the credit half: nothing else
- For search/license/download: an Adobe Stock plan with quota, plus Developer Console credentials
  subject to the gate above

## License

MIT — see [LICENSE](LICENSE).
