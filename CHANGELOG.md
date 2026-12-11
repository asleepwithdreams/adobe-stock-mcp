# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
