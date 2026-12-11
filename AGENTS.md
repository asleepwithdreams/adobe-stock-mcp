# AGENTS.md

Operational guardrails and architecture invariants for AI coding agents and human contributors working in `adobe-stock-mcp`.

## Architecture Boundaries

- `src/auth/` — Adobe IMS OAuth 2.0 browser flow, loopback redirect server, token refresh coalescing, and `0600` local token storage.
- `src/stock/` — Typed Adobe Stock REST API client (`search`, `licenseInfo`, `contentInfo`, `license`, `download`). Accepts an injected `fetchImpl` so all tests run offline.
- `src/server/` — Local stdio MCP server exposing 5 tools (`adobe_stock_*`) with Zod input schemas and error-safe text formatting.
- `src/topup/` — Pure, credential-free credit ledger, chronological rollover-cap forecast, deduplication, HTML shortlist renderer, and command handlers using injected `TopupIO`.
- `src/cli.ts` / `src/cli-bin.ts` — Argument parser and dispatcher shared by both API and credit-tracking subcommands.

Keep these layers decoupled: `src/topup/` must never import `src/auth/`, `src/stock/`, or make network calls.

## Non-Negotiable Invariants

1. **No silent spending:**
   - `adobe_stock_license` and CLI `license` MUST refuse unless `confirm: true` / `--confirm` is explicitly passed.
   - `StockClient.download()` MUST call read-only `Content/Info` first and refuse unlicensed assets before ever calling `Content/License`.
   - `record` MUST require explicit `--asset <id>:<cost>` pairs; never default an omitted cost to `0`.
   - `approve` MUST refuse to re-approve a queue that still has unrecorded picks in `approved.json`.
2. **Validate all external boundaries:**
   - Every `queueId` entering filesystem commands MUST pass `requireSafeQueueId()` (single safe path segment, no `/` or `..`).
   - Every HTML attribute/text value in `renderShortlist()` MUST be HTML-escaped, and `thumbnailUrl` MUST pass `sanitizeThumbnailUrl()` (`http:` / `https:` allowlist only).
   - Data read from `.stock-ledger.json`, `stock.config.json`, or `candidates.json` MUST be validated loudly via `src/topup/validate.ts`.
3. **Strict typing:**
   - No `any` in production source files (`@typescript-eslint/no-explicit-any: "error"`). Define explicit wire-format interfaces or Zod schemas for external JSON.
4. **No secrets or personal state in git:**
   - Never commit `.env*` (other than `.env.example`), `.stock-ledger.json`, `stock.config.json`, `.stock-queue/`, or local machine paths (`/Users/...`).
5. **Mocked-tests-only policy:**
   - All unit tests MUST run deterministically offline with zero live Adobe credentials by injecting `fetchImpl`, `TopupIO`, `now`, or `TokenManagerDeps`.
   - Every bug fix or security hardening change MUST include a targeted Vitest regression test.

## PR Verification Gate

Before committing or opening a pull request, run and confirm all four checks pass with zero errors and zero warnings:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Use feature branches, [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `test:`, `ci:`, `docs:`, `refactor:`), and fill out `.github/pull_request_template.md` ("Why / What / How Verified"). Never push directly to `main`.
