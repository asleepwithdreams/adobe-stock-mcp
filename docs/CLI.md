# CLI reference

Run Adobe Stock operations directly from this folder — no MCP client involved.

## Setup

```bash
npm install
npm run build
cp .env.example .env      # fill in ADOBE_API_KEY and ADOBE_CLIENT_SECRET
```

`.env` is read from the current working directory. Real environment variables take precedence
over the file.

> **Heads up:** the credentials above are only needed by the four Adobe API commands — `search`,
> `info`, `license`, `download`. The credit commands (`stock-status`, `balance`, `shortlist`,
> `approve`, `record`) work today with no `.env` at all, as do `--help` and argument validation.
>
> An API key currently requires a Stock for Enterprise entitlement, so the four API commands cannot
> authenticate yet. Everything documented for them is correct and tested against mocks; it just
> needs a valid key. See [INTEGRATION.md](INTEGRATION.md#credentials-and-current-status).

## Commands

| Command | What it does | Cost |
|---|---|---|
| `npm run search -- "<query>"` | Search images; prints ids, titles, dimensions, preview URLs | free |
| `npm run info -- <id>` | Quota, and whether the asset is already licensed | free |
| `npm run login` | One-time browser OAuth login | free |
| `npm run license -- <id> --confirm` | Licenses the asset | **spends a credit** |
| `npm run download -- <id>` | Saves the full-resolution file | free |
| `npm run stock-status` | Balance, staleness, next allocation, credits at risk (or a forecast), mode | free |
| `npm run balance -- <credits>` | Record an observed credit balance from the Adobe website | free |
| `npm run shortlist -- <queueId>` | Render a queue's `candidates.json` into contact-sheet HTML for review | free |
| `npm run approve -- <queueId> [--picks a,b,c]` | Record approved picks from a queue; prints ids to license | free |
| `npm run record -- --queue <id> --asset <id>:<cost> …` | Write licensed assets into the credit ledger | free |

The last five are the [credit top-up](CREDITS.md) commands — they never call the Adobe API
themselves; they track and forecast plan credits so nothing rolls off the cap unused. See
[CREDITS.md](CREDITS.md) for the full workflow.

The `--` is required by npm: everything after it is passed to the command rather than to npm.

If you install globally (`npm link`), the same commands are available as
`adobe-stock search "…"` without the `--`.

> **Heads up:** the [top-up](CREDITS.md) commands (`stock-status`, `balance`, `shortlist`,
> `approve`, `record`) resolve their state files — `.stock-ledger.json`, `stock.config.json`,
> `.stock-queue/` — against the nearest ancestor directory containing a `package.json`, starting
> from the current working directory. Run a globally-linked `adobe-stock record …` from inside a
> *different* npm project and it will happily create a new ledger there; the real ledger for this
> project never sees the purchase. Run top-up commands from this project's directory (or a
> subdirectory of it), not from wherever `adobe-stock` happens to be on your `PATH`.

## Flags

**search**

| Flag | Values | Default |
|---|---|---|
| `--limit` | 1–64 | 10 |
| `--offset` | integer ≥ 0 | 0 |
| `--orientation` | `horizontal`, `vertical`, `square` | unset |
| `--content-type` | `photo`, `illustration`, `all` | unset |

**info / license / download**

| Flag | Values | Default |
|---|---|---|
| `--license` | `Standard`, `Extended`, `Standard_M` | `Standard` |
| `--confirm` | (license only) required to spend | off |
| `--dir` | (download only) target directory | `~/.adobe-stock-mcp/downloads` |

**stock-status / balance / shortlist**

Take no flags. `balance` and `shortlist` each take one required positional argument
(`<credits>` and `<queue-id>` respectively).

**approve**

| Flag | Values | Default |
|---|---|---|
| `--picks` | comma-separated asset ids, e.g. `1,2,3` | unset |

`<queue-id>` is a required positional argument. `--picks` is required in `shortlist` mode;
omit it in `auto` mode and `approve` selects candidates itself.

**record**

| Flag | Values | Default |
|---|---|---|
| `--queue` | queue id | required |
| `--asset` | `<id>:<cost>`, repeatable | required, at least one |

`--asset` must be given as `<id>:<cost>` — a bare id (`--asset 222`) or a trailing colon with
no cost (`--asset 222:`) is rejected. This is deliberate: an omitted cost must never default to
`0`, since that would record a real license as free. Use `--asset 222:0` for a genuinely
free-tier asset. `--asset` may repeat to record several assets in one call.

Both `--flag value` and `--flag=value` work.

## Examples

```bash
# Find something
npm run search -- "mountain sunrise" --limit 5 --orientation horizontal

# Check before spending
npm run info -- 68166086

# License it (this costs money — nothing happens without --confirm)
npm run license -- 68166086 --confirm

# Save the file somewhere specific
npm run download -- 68166086 --dir ~/Downloads
```

## Safety

`license` refuses without `--confirm` and makes no network call:

```
$ npm run license -- 42
Refused: licensing spends a credit. Re-run with --confirm to proceed.
Tip: `info 42` first to check quota and whether it is already licensed.
```

`download` never licenses anything. If the asset is not already licensed it fails rather than
buying it — Adobe charges a credit on an unlicensed asset even when asked not to re-license.

## Exit codes

| Code | Meaning |
|---|---|
| `0` | Success |
| `1` | Runtime failure (API error, network, auth) |
| `2` | Usage error, missing configuration, or a refused license |

Useful in scripts: `2` means "you asked wrong", `1` means "it tried and failed".

## Troubleshooting

**`ADOBE_API_KEY is required`** — no `.env` and no environment variables. Run
`cp .env.example .env` and fill it in.

**`403 ErrInvalidAPIKey`** — the key reached Adobe and was rejected. Either it is wrong or the
account lacks the Stock API entitlement.

**Login opens a browser but never completes** — port 8723 is in use or the redirect URI registered
in the Adobe Developer Console does not match. Set `ADOBE_OAUTH_REDIRECT_PORT` and register the
matching `http://localhost:<port>/callback`.

**Asked to log in again after a couple of weeks** — expected. Adobe refresh tokens expire after
roughly 14 days of disuse.

To reset authentication, delete `~/.adobe-stock-mcp/tokens.json`.
