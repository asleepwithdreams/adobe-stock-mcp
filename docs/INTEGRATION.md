# Integration guide

How to consume this MCP server from another AI project. Written to be read in one pass — if you
are an agent, everything you need to call these tools correctly is on this page, including
argument types, preconditions, costs, and failure modes.

## What this is

A stdio MCP server exposing five tools over the Adobe Stock REST API. It is a thin, tested
wrapper: it does not cache, queue, or transform assets. One process per client; no network
listener; no shared state beyond a token file on disk.

- **Transport:** stdio only. There is no HTTP/SSE transport — a consumer must be able to spawn a
  local process.
- **Server identity:** name `adobe-stock-mcp`, version `0.1.0`.
- **Runtime:** Node.js 20+.
- **Entry point:** `dist/index.js` (run `npm run build` first).

## Credentials and current status

**The server cannot authenticate without an Adobe Stock API key, and one probably cannot be
issued for your account.** Adobe restricted the API in November 2024:

> "Beginning in November, 2024, the Stock API will only be available to Stock for Enterprise customers."

Two gates apply:

1. **Stock for Enterprise entitlement.** Creative Cloud and Personal Stock plans do not qualify.
   Without it, "Adobe Stock" does not appear in the Add-an-API list in the Developer Console.
2. **OAuth User credential approval.** This server uses OAuth User authentication (browser login,
   acting as a specific user). Adobe requires separate approval for that credential type *even for
   Enterprise customers*: "Approval is not required for Stock for Enterprise customers unless you
   need to create an OAuth User authentication credential."

Paths forward:

| Path | Gets you | Notes |
|---|---|---|
| Adobe Affiliate Program | Search API only | `search` works; `license`/`download` never will |
| Adobe Prerelease program | Full API including OAuth User | Application + survey; approvals prioritized to active non-trial Stock plans |
| Stock for Enterprise | Entitlement, then still apply for OAuth User | Enterprise contract via Adobe sales |

**If you are running inside Claude,** the Adobe connector already provides Stock search, licensing,
and full-resolution download with no API key and no Console setup. Prefer it. This server exists
for standalone or non-Claude use once credentials are obtainable.

### Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `ADOBE_API_KEY` | yes | — | Developer Console Client ID |
| `ADOBE_CLIENT_SECRET` | for licensing/login | — | Client Secret; search works without it |
| `ADOBE_OAUTH_SCOPES` | no | `openid,AdobeID,offline_access` | Must include `offline_access` for refresh tokens |
| `ADOBE_PRODUCT_NAME` | no | `AdobeStockMCP/1.0` | Sent as the `x-product` header |
| `ADOBE_STOCK_DOWNLOAD_DIR` | no | `~/.adobe-stock-mcp/downloads` | Where downloads are written |
| `ADOBE_OAUTH_REDIRECT_PORT` | no | `8723` | Must match the redirect URI registered with Adobe |
| `ADOBE_STOCK_DEFAULT_LICENSE` | no | `Standard` | One of `Standard`, `Extended`, `Standard_M` |

A `.env` file in the working directory is loaded automatically. **Variables already present in the
environment are never overwritten**, so credentials passed inline by an MCP client take precedence.

An invalid port falls back to `8723` rather than failing. A missing `ADOBE_API_KEY` throws a
`ConfigError` at startup with an actionable message.

## Client configuration

### Claude Code

```bash
claude mcp add adobe-stock -- node /absolute/path/to/adobe-stock-mcp/dist/index.js
```

Or in `.mcp.json`:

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

### Claude Desktop

Same JSON, in `claude_desktop_config.json`.

### Cursor / Windsurf / other MCP clients

Any client that can spawn a stdio MCP server works. Supply `command: node`, `args:
["<abs-path>/dist/index.js"]`, and the environment variables above. Use an **absolute** path —
the server does not resolve relative paths against the client's working directory.

### Verifying a connection

The server writes `adobe-stock-mcp server connected (stdio)` to **stderr** on startup. That line is
not an error. All protocol traffic is on stdout; never write to stdout in a wrapper.

## Tool reference

All tools return a single text content block. Errors return text prefixed `Error: ` with
`isError: true` — the process does not crash and the connection stays open.

---

### `adobe_stock_search`

Search Adobe Stock images by keyword.

| arg | type | required | default |
|---|---|---|---|
| `query` | string | yes | — |
| `limit` | integer 1–64 | no | 10 |
| `offset` | integer ≥ 0 | no | 0 |
| `orientation` | `"horizontal"` \| `"vertical"` \| `"square"` | no | unset |
| `content_type` | `"photo"` \| `"illustration"` \| `"all"` | no | unset |

- **Cost:** free. **Auth:** API key only — no OAuth login needed.
- **Returns:** one line per asset, `• id <id>: <title> — <width>x<height> [premium level N]`,
  with an indented `preview: <url>` line when a preview exists. Empty results return
  `No results found.`
- **Note:** the returned URLs are watermarked previews/thumbnails, not licensed files.

---

### `adobe_stock_login`

Runs the one-time browser OAuth login.

| arg | type |
|---|---|
| *(none)* | — |

- **Cost:** free. **Auth:** establishes it.
- **Side effects:** opens a browser, binds a loopback listener on `ADOBE_OAUTH_REDIRECT_PORT`
  (default 8723) to catch the redirect, then writes a refresh token to
  `~/.adobe-stock-mcp/tokens.json` with mode `0600`.
- **Not usually needed explicitly** — licensing and downloading trigger login automatically when
  no valid token exists.
- **Requires** `ADOBE_CLIENT_SECRET`.

---

### `adobe_stock_license_info`

Check quota and whether an asset is already licensed. The safe pre-check before spending anything.

| arg | type | required | default |
|---|---|---|---|
| `content_id` | integer | yes | — |
| `license` | `"Standard"` \| `"Extended"` \| `"Standard_M"` | no | `Standard` |

- **Cost:** free. **Auth:** OAuth login required.
- **Returns:** four lines — license type, `Already licensed: yes|no`, `Remaining quota: <n>`, and
  `Purchase state: <state> (purchase possible|NOT possible)`.
- **Call this before `adobe_stock_license`** to avoid a surprise charge.

---

### `adobe_stock_license`

**Spends a credit or money.** Licenses (purchases) an asset.

| arg | type | required | default |
|---|---|---|---|
| `content_id` | integer | yes | — |
| `confirm` | boolean | yes | — |
| `license` | `"Standard"` \| `"Extended"` \| `"Standard_M"` | no | `Standard` |

- **Cost:** one credit, or free for free-tier assets. **Auth:** OAuth login required.
- **Guard:** with `confirm` absent or `false`, returns a refusal string and spends nothing. It is
  safe to call speculatively to see the guard fire.
- **Returns:** `Licensed asset <id> as <license>. Purchase state: <state>.`
- **Do not call this without an explicit human decision.** Cost is real and not refundable by
  re-calling.

---

### `adobe_stock_download`

Saves a licensed asset's full-resolution file to disk.

| arg | type | required | default |
|---|---|---|---|
| `content_id` | integer | yes | — |
| `license` | `"Standard"` \| `"Extended"` \| `"Standard_M"` | no | `Standard` |
| `download_dir` | string | no | `ADOBE_STOCK_DOWNLOAD_DIR` |

- **Cost:** free. **Auth:** OAuth login required.
- **Guard:** refuses assets that are not already licensed. It calls read-only `Content/Info` first
  and throws rather than licensing, because Adobe's `Content/License` endpoint charges a credit on
  an unlicensed asset *even with* `license_again=false`. **This tool can never spend money.**
- **Returns:** `Downloaded asset <id> to: <path>`.
- **File naming:** `adobe-stock-<id><ext>`, extension from the response `Content-Type` (falling
  back to the URL path, then `.jpg`). The directory is created if missing.

## Recommended call sequence

```
adobe_stock_search      → pick an id
adobe_stock_license_info → confirm quota and current license state
adobe_stock_license      → only after a human says yes (confirm: true)
adobe_stock_download     → save the file
```

## Error semantics

| Message | Meaning | Fix |
|---|---|---|
| `ADOBE_API_KEY is required` | No credentials configured | Set env vars or create `.env` |
| `Adobe Stock search failed (403): ErrInvalidAPIKey` | Key rejected | Key is wrong or lacks Stock entitlement |
| `Asset <id> is not licensed yet (state: …)` | `download` guard fired | License it first, deliberately |
| `No download URL returned for asset <id>` | Licensed but no URL | Check purchase state via `license_info` |
| `Refused: licensing spends a credit…` | `confirm` was not `true` | Re-call with `confirm: true` after human approval |
| `ADOBE_CLIENT_SECRET is required for licensing/login` | Secret missing | Add it; search alone does not need it |

## Auth and token lifecycle

OAuth authorization-code flow against Adobe IMS (`ims-na1.adobelogin.com`). The refresh token is
stored at `~/.adobe-stock-mcp/tokens.json` (mode `0600`, directory `0700`) and reused. Access
tokens are refreshed on demand, and concurrent refreshes are collapsed into one request.

Refresh tokens expire after roughly 14 days of disuse; after that the next licensing or download
call triggers a fresh browser login.

To reset auth entirely, delete `~/.adobe-stock-mcp/tokens.json`.

## Limits

- No HTTP/SSE transport — local stdio only.
- No batch licensing, no video/audio/template assets (images only).
- No caching; every search is a live API call.
- `search` returns at most 64 results per call; page with `offset`.
