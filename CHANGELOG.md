# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-10

### Added
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) running lint, strict TypeScript typechecking (source + tests), Vitest suite, build check on Node 20 & 22, and full-history `gitleaks` secret scanning.
- ESLint flat config (`eslint.config.js` with `typescript-eslint`, enforcing zero `any` in production source) and `tsconfig.typecheck.json`.
- `AGENTS.md` and `CLAUDE.md` defining repository invariants, money-safety rules, mocked-test requirements, and PR verification gates.
- Mermaid architecture diagram, CI/license badges, 2-minute offline quickstart, and "Key Engineering Decisions" in `README.md`.
- 6 new regression unit tests (227 total) covering path-traversal validation, thumbnail URL scheme filtering, parameterized `Content-Type` headers, and OAuth refresh-token retention.

### Fixed
- **Security:** Enforced strict single-path-segment validation (`requireSafeQueueId`) on `queueId` across `shortlist`, `approve`, and `record` commands to block directory traversal.
- **Security:** Added `http:`/`https:` URL scheme allowlist (`sanitizeThumbnailUrl`) for `<img src>` attributes in generated `shortlist.html` contact sheets.
- Normalized `Content-Type` headers by stripping MIME parameters (e.g., `; charset=utf-8`) before inferring download file extensions in `StockClient.download`.
- Replaced remaining `any` casts in `StockClient` with explicit wire-format TypeScript interfaces.
- Synced `docs/DEFERRED.md` to remove resolved items.

## [0.1.0] - 2026-12-10

### Added
- **Credit top-up & ledger CLI** (works offline, zero credentials required):
  - `stock-status`: chronological balance projection, rollover-cap expiry risk, multi-month forecast, and staleness tracking.
  - `balance`: record observed Adobe Stock credit balance.
  - `shortlist`: render a self-contained HTML contact sheet with exact and soft-duplicate detection.
  - `approve`: queue-scoped approval workflow (`shortlist` and guarded `auto` modes) preventing duplicate approvals on unrecorded queues.
  - `record`: idempotent ledger recording requiring explicit `<id>:<cost>` entries.
- **Local stdio MCP server & CLI** for Adobe Stock REST API (code-complete and verified with mocked HTTP; requires Adobe Stock for Enterprise API credentials for live calls):
  - Five MCP tools: `adobe_stock_search`, `adobe_stock_login`, `adobe_stock_license_info`, `adobe_stock_license` (confirmation-gated), and `adobe_stock_download` (read-only ownership pre-check).
  - Adobe IMS OAuth 2.0 browser login, loopback callback server, token refresh coalescing, and `0600` local token storage.
- 221 Vitest unit tests covering auth, API client, MCP tool contracts, CLI parsing, credit math, deduplication, and money-safety guards.
- Open-source repository scaffolding (`LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`, PR/issue templates, and hardened `.gitignore`).
