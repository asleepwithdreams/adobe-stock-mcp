# Security Policy

## Reporting a Vulnerability

Please **do not** report security vulnerabilities, credential leaks, or money-safety bypasses through public GitHub issues.

Instead, report them privately via [GitHub Security Advisories](https://github.com/asleepwithdreams/adobe-stock-mcp/security/advisories/new) on this repository. Include:

- A clear description of the issue and affected file(s)
- Reproduction steps or a minimal proof of concept
- Any suggested mitigation

You can expect an initial acknowledgment within 3 business days.

## Security & Money-Safety Design Principles

This repository interacts with paid Adobe Stock licensing workflows and OAuth credentials. Contributions must preserve these invariants:

1. **No silent spending:** Licensing operations (`adobe_stock_license` / `license --confirm`) must always require explicit confirmation. `download` must refuse unlicensed assets via a read-only `Content/Info` pre-check before touching `Content/License`.
2. **Local-only credential storage:** OAuth refresh tokens are stored locally at `~/.adobe-stock-mcp/tokens.json` with restrictive permissions (`0600` file, `0700` directory) and must never be logged or written into the repository.
3. **No secrets or personal state in git:** `.env*`, `.stock-ledger.json`, `stock.config.json`, and `.stock-queue/` are gitignored and must never be committed.
4. **Loopback OAuth binding:** The local OAuth callback server binds strictly to loopback (`127.0.0.1` / `localhost`) and validates CSRF `state`.
