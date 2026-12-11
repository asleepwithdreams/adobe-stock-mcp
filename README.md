# Adobe Stock MCP

[![CI](https://github.com/asleepwithdreams/adobe-stock-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/asleepwithdreams/adobe-stock-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](package.json)

A local TypeScript **credit-expiry ledger** and **stdio MCP server + CLI** for Adobe Stock workflows — built with strict money-safety guards, zero-credential offline testability (227 Vitest tests), and full CI verification.

---

## What Works Today

This repository has two decoupled halves with different credential requirements:

| Subsystem | Works today? | Requirements |
|---|---|---|
| **Credit top-up & ledger CLI** — `stock-status`, `balance`, `shortlist`, `approve`, `record` | ✅ Yes, fully offline | Node.js 20+ only. No API key, no login, no network. |
| **MCP server & API CLI** — 5 MCP tools (`adobe_stock_*`) + `search`, `info`, `login`, `license`, `download` | ⚠️ Code-complete & tested against mocks; blocked on Adobe entitlement | An Adobe Stock API key (restricted to **Stock for Enterprise** since Nov 2024 — see [The Credential Gate](#the-credential-gate)). |

**Practical workflow today:** Use the offline credit ledger and shortlist review loop here alongside Claude's built-in Adobe connector (which needs no API key) for search and user-approved licensing. When Enterprise credentials are available, the standalone stdio MCP server works out of the box.

---

## Architecture

```mermaid
flowchart LR
  subgraph Offline["Offline Credit Top-Up & Ledger (No Credentials)"]
    CLI1["CLI: stock-status / balance / shortlist / approve / record"]
    Topup["src/topup/ (pure domain + validators)"]
    State[("Local Gitignored State\nstock.config.json\n.stock-ledger.json\n.stock-queue/")]
    CLI1 --> Topup --> State
  end

  subgraph MCP["Standalone MCP Server & API CLI (Enterprise Credentials)"]
    Client["MCP Client (stdio) or CLI"]
    Server["src/server/ (5 Zod-validated tools)"]
    Auth["src/auth/ (IMS OAuth 2.0 + 0600 token store)"]
    Stock["src/stock/ (typed REST client + safety guards)"]
    Adobe[("Adobe Stock REST API\n& Adobe IMS")]
    Client --> Server --> Stock
    Stock --> Auth --> Adobe
    Stock --> Adobe
  end
```

---

## 2-Minute Local Setup

Try the credit-expiry ledger and test suite immediately — **no Adobe API keys required**:

```bash
git clone https://github.com/asleepwithdreams/adobe-stock-mcp.git
cd adobe-stock-mcp
npm ci
npm run build
npm test
```

Initialize your local (gitignored) plan config and check your credit expiry forecast:

```bash
cp stock.config.example.json stock.config.json
npm run balance -- 107
npm run stock-status
```

Only create `.env` if you have an Adobe Stock for Enterprise API key:

```bash
cp .env.example .env      # fill in ADOBE_API_KEY and ADOBE_CLIENT_SECRET
```

`.env` is loaded from the current working directory; variables already present in the environment always take precedence.

---

## Key Engineering Decisions

- **Defense-in-depth money safety:** Adobe's `Content/License` endpoint charges a credit on an unlicensed asset *even when `license_again=false`*. To eliminate accidental charges, `adobe_stock_license` requires explicit `confirm: true` (`--confirm` in CLI), `StockClient.download()` performs a mandatory read-only `Content/Info` ownership check before ever calling `Content/License`, and `record` rejects bare `--asset <id>` arguments so paid licenses are never silently recorded as `0` credits.
- **Chronological balance simulation & fail-loud validation:** Rollover caps (12× monthly allowance) clamp monthly allocations sequentially rather than in aggregate, so `src/topup/credits.ts` simulates allocations chronologically and forecasts multi-month expiry risk. All human- or agent-edited JSON files and `queueId` path segments are validated strictly at the boundary (`src/topup/validate.ts`), and `renderShortlist()` enforces HTML escaping plus an `http:`/`https:` scheme allowlist.
- **Zero-network deterministic testability:** HTTP calls (`fetchImpl`), clock reads (`now`), OAuth hooks (`TokenManagerDeps`), and file I/O (`TopupIO`) are injected at module boundaries, allowing all 227 tests to verify real error paths, concurrency coalescing, and security invariants in under 1 second with zero live credentials.
- **Transparent handling of Adobe's API restriction:** Rather than pretending personal accounts can mint Stock API keys after Adobe's November 2024 policy change, the repo cleanly separates the immediately useful offline credit ledger from the Enterprise-gated MCP transport and documents the exact entitlement paths upfront.

---

## Commands

### Credit Tracking — Works Offline, No Credentials

| Command | Purpose |
|---|---|
| `npm run stock-status` | Balance, staleness, next allocation, credits at risk, or multi-month forecast |
| `npm run balance -- <credits>` | Record an observed balance from stock.adobe.com |
| `npm run shortlist -- <queueId>` | Render `candidates.json` into a self-contained HTML contact sheet (`shortlist.html`) |
| `npm run approve -- <queueId> [--picks 1,2,3]` | Record approved picks; prints IDs to license (blocks duplicate unrecorded approvals) |
| `npm run record -- --queue <id> --asset <id>:<cost> …` | Write licensed assets into the ledger (explicit cost required) |

Local state files (`.stock-ledger.json`, `stock.config.json`, `.stock-queue/`) are **gitignored** so personal purchase history and search themes stay on your machine.

> **Run top-up commands from this project directory.** State files resolve against the nearest ancestor containing a `package.json`.

Full workflow, worked example, and config reference: [docs/CREDITS.md](docs/CREDITS.md).

### Search / License / Download — Requires Enterprise API Key

| MCP Tool | CLI | Purpose | Cost |
|---|---|---|---|
| `adobe_stock_search` | `npm run search -- "<query>"` | Search images by keyword | free |
| `adobe_stock_login` | `npm run login` | One-time browser OAuth login | free |
| `adobe_stock_license_info` | `npm run info -- <id>` | Check quota / whether already licensed | free |
| `adobe_stock_license` | `npm run license -- <id> --confirm` | License an asset | **spends a credit** |
| `adobe_stock_download` | `npm run download -- <id>` | Save a licensed asset's full-res file | free |

Tool contracts, error semantics, and OAuth token lifecycle: [docs/INTEGRATION.md](docs/INTEGRATION.md). CLI flags and exit codes: [docs/CLI.md](docs/CLI.md).

---

## The Credential Gate

The MCP server and `search`/`info`/`license`/`download` CLI commands require an Adobe Stock API key, which Adobe restricted in November 2024 ([Adobe Stock API docs](https://developer.adobe.com/stock/docs/getting-started/)):

> "Beginning in November, 2024, the Stock API will only be available to Stock for Enterprise customers."

Two separate gates apply:

1. **Stock for Enterprise entitlement:** Creative Cloud and Personal Stock plans cannot add the Adobe Stock API in the Adobe Developer Console.
2. **OAuth User credential approval:** Browser-based OAuth User credentials require separate approval through Adobe's Prerelease program even for Enterprise customers.

| Path Forward | Access Granted |
|---|---|
| Adobe Affiliate Program | Search API only (`license`/`download` unavailable) |
| Adobe Prerelease Program | Full API including OAuth User (application + survey required) |
| Stock for Enterprise | API entitlement, plus separate OAuth User approval |

Because live API calls are blocked without an Enterprise entitlement, `src/stock/` and `src/auth/` are verified against mocked HTTP/OAuth tests only — treat your first live run against Adobe's endpoints as an integration check.

---

## MCP Client Setup

Requires working Enterprise credentials (run `npm run build` first; entry point is `dist/index.js`):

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

Use an **absolute** path. Transport is `stdio` only; on startup the server writes `adobe-stock-mcp server connected (stdio)` to `stderr`.

---

## Documentation Map

| Document | Purpose |
|---|---|
| [AGENTS.md](AGENTS.md) | Repo invariants, money-safety rules, mocked-test policy, and PR verification gates |
| [docs/INTEGRATION.md](docs/INTEGRATION.md) | MCP tool contracts: arg types, costs, returns, errors, auth lifecycle |
| [docs/CLI.md](docs/CLI.md) | Every CLI command, flag, exit code, and troubleshooting entry |
| [docs/CREDITS.md](docs/CREDITS.md) | Why credits expire, the top-up loop, file formats, config reference |
| [docs/DEFERRED.md](docs/DEFERRED.md) | Remaining known limitations and unstarted milestones |
| [.claude/skills/stock-topup/SKILL.md](.claude/skills/stock-topup/SKILL.md) | Agent-executable credit top-up procedure |
| [SECURITY.md](SECURITY.md) | Vulnerability reporting and security design principles |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branching, Conventional Commits, and local verification checklist |
| [CHANGELOG.md](CHANGELOG.md) | Release history |

## Project Layout

```text
src/auth/      OAuth: IMS calls, browser login, token storage (0600), and refresh coalescing
src/stock/     Typed Adobe Stock REST client (search, license info, license, download)
src/server/    Stdio MCP server: 5 Zod-validated tools and output formatting
src/topup/     Credit ledger, chronological forecasting, dedupe, shortlist HTML, validators
src/cli.ts     CLI argument parsing and command dispatch
docs/          Integration guide, CLI reference, credit workflow, deferred items
```

## License

MIT — see [LICENSE](LICENSE).
