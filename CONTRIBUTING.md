# Contributing to adobe-stock-mcp

Thanks for your interest in contributing! This repository follows a small, disciplined PR workflow designed for clarity and money-safety.

## Local Setup

```bash
npm ci
npm run build
npm test
```

No Adobe Stock API credentials are required to develop or run the full test suite — all HTTP and OAuth interactions are mocked in Vitest.

## Development Workflow

1. **Branch from `main`** using a descriptive name (`feat/...`, `fix/...`, `ci/...`, `docs/...`).
2. **Use [Conventional Commits](https://www.conventionalcommits.org/):**
   - `feat:` new capability
   - `fix:` bug or security fix
   - `test:` test-only additions or improvements
   - `ci:` GitHub Actions or tooling changes
   - `docs:` documentation updates
   - `refactor:` behavior-preserving code restructuring
3. **Keep PRs focused:** One logical change per PR. Fill out the PR template ("Why / What / How Verified").
4. **Never rely on live API credentials in tests:** All Adobe Stock API and Adobe IMS OAuth tests must inject mocked `fetch` / IO dependencies so tests run deterministically offline and in CI.
5. **Preserve money-safety invariants:**
   - Never allow licensing without explicit confirmation (`confirm: true` / `--confirm`).
   - Never allow `download` to trigger a charge on an unlicensed asset.
   - Never silently default omitted `--asset <id>:<cost>` values to `0`.

## Pre-PR Verification Checklist

Before opening a pull request, verify locally:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Also double-check `git status` and `git diff` to confirm no `.env`, `.stock-ledger.json`, `stock.config.json`, or personal file paths are staged.
