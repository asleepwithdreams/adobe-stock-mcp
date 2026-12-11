import type { Config } from "./config.js";
import type { StockClient } from "./stock/client.js";
import type { TokenManager } from "./auth/token-manager.js";
import type { LicenseType } from "./stock/types.js";
import { formatSearchResults, formatLicenseInfo } from "./server/format.js";
import type { TopupCommand } from "./topup/commands.js";

const LICENSE_VALUES = ["Standard", "Extended", "Standard_M"] as const;
const ORIENTATIONS = ["horizontal", "vertical", "square"] as const;
const CONTENT_TYPES = ["photo", "illustration", "all"] as const;

type Orientation = (typeof ORIENTATIONS)[number];
type ContentType = (typeof CONTENT_TYPES)[number];

/** Flags that never take a value, so a following token stays a positional. */
const BOOLEAN_FLAGS = new Set(["confirm"]);

export type ParsedCommand =
  | { kind: "help" }
  | { kind: "error"; message: string }
  | {
      kind: "search";
      query: string;
      limit?: number;
      offset?: number;
      orientation?: Orientation;
      contentType?: ContentType;
    }
  | { kind: "info"; contentId: number; license?: LicenseType }
  | { kind: "login" }
  | { kind: "license"; contentId: number; confirm: boolean; license?: LicenseType }
  | { kind: "download"; contentId: number; dir?: string; license?: LicenseType }
  | TopupCommand;

export const USAGE = `adobe-stock — search, license, and download Adobe Stock assets

Usage:
  adobe-stock search <query> [--limit N] [--offset N] [--orientation horizontal|vertical|square]
                             [--content-type photo|illustration|all]
  adobe-stock info <asset-id> [--license Standard|Extended|Standard_M]
  adobe-stock login
  adobe-stock license <asset-id> --confirm [--license Standard|Extended|Standard_M]
  adobe-stock download <asset-id> [--dir PATH] [--license Standard|Extended|Standard_M]
  adobe-stock stock-status
  adobe-stock balance <credits>
  adobe-stock shortlist <queue-id>
  adobe-stock approve <queue-id> [--picks 1,2,3]
  adobe-stock record --queue <id> --asset <id>:<cost> …

Costs:
  search, info, login   free
  license               SPENDS a credit — requires --confirm
  download              free; refuses assets that are not already licensed

Via npm scripts:
  npm run search -- "mountain sunrise" --limit 5
  npm run license -- 68166086 --confirm`;

class ParseError extends Error {}

function tokenize(rest: string[]): {
  positionals: string[];
  flags: Map<string, string | boolean>;
  repeated: string[];
} {
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean>();
  const repeated: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const tok = rest[i];
    if (!tok.startsWith("--")) {
      positionals.push(tok);
      continue;
    }
    const body = tok.slice(2);
    if (body === "asset" || body.startsWith("asset=")) {
      const eqAt = body.indexOf("=");
      const value = eqAt >= 0 ? body.slice(eqAt + 1) : rest[++i];
      if (value === undefined || value.startsWith("--")) throw new ParseError("--asset requires a value");
      repeated.push(value);
      flags.set("asset", true);
      continue;
    }
    const eq = body.indexOf("=");
    if (eq >= 0) {
      flags.set(body.slice(0, eq), body.slice(eq + 1));
      continue;
    }
    const next = rest[i + 1];
    if (!BOOLEAN_FLAGS.has(body) && next !== undefined && !next.startsWith("--")) {
      flags.set(body, next);
      i++;
    } else {
      flags.set(body, true);
    }
  }
  return { positionals, flags, repeated };
}

function rejectUnknownFlags(flags: Map<string, string | boolean>, allowed: string[]): void {
  for (const key of flags.keys()) {
    if (!allowed.includes(key)) {
      throw new ParseError(`unknown flag: --${key}`);
    }
  }
}

function stringFlag(flags: Map<string, string | boolean>, name: string): string | undefined {
  const raw = flags.get(name);
  if (raw === undefined) return undefined;
  if (typeof raw !== "string") throw new ParseError(`--${name} requires a value`);
  return raw;
}

function intFlag(flags: Map<string, string | boolean>, name: string): number | undefined {
  const raw = stringFlag(flags, name);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n)) throw new ParseError(`--${name} must be a whole number, got "${raw}"`);
  return n;
}

function oneOf<T extends string>(
  flags: Map<string, string | boolean>,
  name: string,
  allowed: readonly T[]
): T | undefined {
  const raw = stringFlag(flags, name);
  if (raw === undefined) return undefined;
  if (!allowed.includes(raw as T)) {
    throw new ParseError(`--${name} must be one of: ${allowed.join(", ")} (got "${raw}")`);
  }
  return raw as T;
}

function intList(raw: string | undefined, name: string): number[] {
  if (raw === undefined) throw new ParseError(`--${name} requires a value`);
  return raw.split(",").map((part) => {
    const n = Number(part.trim());
    if (!Number.isInteger(n)) throw new ParseError(`--${name} must be whole numbers, got "${part}"`);
    return n;
  });
}

function assetId(positionals: string[], command: string): number {
  const raw = positionals[0];
  if (raw === undefined) throw new ParseError(`${command} requires an asset id`);
  const n = Number(raw);
  if (!Number.isInteger(n)) throw new ParseError(`asset id must be a whole number, got "${raw}"`);
  return n;
}

function parse(argv: string[]): ParsedCommand {
  if (argv.length === 0) return { kind: "help" };
  const [command, ...rest] = argv;
  if (command === "--help" || command === "-h" || command === "help") return { kind: "help" };

  const { positionals, flags, repeated } = tokenize(rest);

  switch (command) {
    case "search": {
      rejectUnknownFlags(flags, ["limit", "offset", "orientation", "content-type"]);
      const query = positionals.join(" ").trim();
      if (!query) throw new ParseError("search requires a query");
      return {
        kind: "search",
        query,
        limit: intFlag(flags, "limit"),
        offset: intFlag(flags, "offset"),
        orientation: oneOf(flags, "orientation", ORIENTATIONS),
        contentType: oneOf(flags, "content-type", CONTENT_TYPES),
      };
    }
    case "info": {
      rejectUnknownFlags(flags, ["license"]);
      return {
        kind: "info",
        contentId: assetId(positionals, "info"),
        license: oneOf(flags, "license", LICENSE_VALUES),
      };
    }
    case "login":
      rejectUnknownFlags(flags, []);
      return { kind: "login" };
    case "license": {
      rejectUnknownFlags(flags, ["license", "confirm"]);
      return {
        kind: "license",
        contentId: assetId(positionals, "license"),
        confirm: flags.get("confirm") === true,
        license: oneOf(flags, "license", LICENSE_VALUES),
      };
    }
    case "download": {
      rejectUnknownFlags(flags, ["license", "dir"]);
      return {
        kind: "download",
        contentId: assetId(positionals, "download"),
        dir: stringFlag(flags, "dir"),
        license: oneOf(flags, "license", LICENSE_VALUES),
      };
    }
    case "stock-status":
      rejectUnknownFlags(flags, []);
      return { kind: "stock-status" };
    case "balance": {
      rejectUnknownFlags(flags, []);
      const raw = positionals[0];
      if (raw === undefined) throw new ParseError("balance requires a credit count");
      const credits = Number(raw);
      if (!Number.isInteger(credits)) {
        throw new ParseError(`balance must be a whole number, got "${raw}"`);
      }
      return { kind: "balance", credits };
    }
    case "shortlist": {
      rejectUnknownFlags(flags, []);
      const queueId = positionals[0];
      if (queueId === undefined) throw new ParseError("shortlist requires a queue id");
      return { kind: "shortlist", queueId };
    }
    case "approve": {
      rejectUnknownFlags(flags, ["picks"]);
      const queueId = positionals[0];
      if (queueId === undefined) throw new ParseError("approve requires a queue id");
      const picksRaw = stringFlag(flags, "picks");
      return { kind: "approve", queueId, picks: picksRaw === undefined ? null : intList(picksRaw, "picks") };
    }
    case "record": {
      rejectUnknownFlags(flags, ["queue", "asset"]);
      const queueId = stringFlag(flags, "queue");
      if (queueId === undefined) throw new ParseError("record requires --queue");
      if (repeated.length === 0) throw new ParseError("record requires at least one --asset");
      const assets = repeated.map((entry) => {
        // Require the explicit <id>:<cost> form. An omitted cost must never
        // silently default to 0 — that would record a real license as free,
        // inflating the projected balance and, in auto mode, the spend budget.
        const colonAt = entry.indexOf(":");
        if (colonAt < 0 || colonAt === entry.length - 1) {
          throw new ParseError(`--asset requires the form <id>:<cost>, got "${entry}"`);
        }
        const idPart = entry.slice(0, colonAt);
        const costPart = entry.slice(colonAt + 1);
        const assetId = Number(idPart);
        const cost = Number(costPart);
        if (!Number.isInteger(assetId)) throw new ParseError(`--asset id must be a whole number, got "${idPart}"`);
        if (!Number.isInteger(cost)) throw new ParseError(`--asset cost must be a whole number, got "${costPart}"`);
        // A negative cost is added as a positive delta by projectedBalance's
        // balance + delta arithmetic, inflating the balance — the same
        // inflation class as the omitted-cost bug the <id>:<cost> form
        // already guards against.
        if (cost < 0) throw new ParseError(`--asset cost cannot be negative, got "${costPart}"`);
        return { assetId, cost };
      });
      return { kind: "record", queueId, assets };
    }
    default:
      throw new ParseError(`unknown command: ${command}`);
  }
}

/** Total: never throws. Invalid input becomes a `{ kind: "error" }` command. */
export function parseArgs(argv: string[]): ParsedCommand {
  try {
    return parse(argv);
  } catch (e) {
    return { kind: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

export interface CliDeps {
  client: StockClient;
  tokenManager: TokenManager;
  config: Config;
  out: (line: string) => void;
  err: (line: string) => void;
}

/**
 * Returns a process exit code: 0 ok, 1 runtime failure, 2 usage/refusal.
 * Top-up commands are excluded: cli-bin.ts intercepts and dispatches all five
 * top-up kinds before this is ever reached, so runCli only handles the
 * commands that talk to the Adobe Stock API.
 */
export async function runCli(cmd: Exclude<ParsedCommand, TopupCommand>, deps: CliDeps): Promise<number> {
  const { client, tokenManager, config, out, err } = deps;

  if (cmd.kind === "help") {
    out(USAGE);
    return 0;
  }
  if (cmd.kind === "error") {
    err(cmd.message);
    err("");
    err(USAGE);
    return 2;
  }
  // Mirrors the confirm guard on the adobe_stock_license MCP tool.
  if (cmd.kind === "license" && !cmd.confirm) {
    err("Refused: licensing spends a credit. Re-run with --confirm to proceed.");
    err(`Tip: \`info ${cmd.contentId}\` first to check quota and whether it is already licensed.`);
    return 2;
  }

  try {
    switch (cmd.kind) {
      case "search": {
        const results = await client.search({
          query: cmd.query,
          limit: cmd.limit,
          offset: cmd.offset,
          orientation: cmd.orientation,
          contentType: cmd.contentType,
        });
        out(formatSearchResults(results));
        return 0;
      }
      case "info": {
        const license = (cmd.license ?? config.defaultLicense) as LicenseType;
        out(formatLicenseInfo(await client.licenseInfo(cmd.contentId, license)));
        return 0;
      }
      case "login":
        await tokenManager.login();
        out("Adobe Stock login complete. You can now license and download assets.");
        return 0;
      case "license": {
        const license = (cmd.license ?? config.defaultLicense) as LicenseType;
        const res = await client.license(cmd.contentId, license, false);
        out(
          `Licensed asset ${res.contentId} as ${res.license}. Purchase state: ${res.purchaseState}. ` +
            `Run \`download ${res.contentId}\` to save the file.`
        );
        return 0;
      }
      case "download": {
        const license = (cmd.license ?? config.defaultLicense) as LicenseType;
        const path = await client.download(cmd.contentId, license, cmd.dir ?? config.downloadDir);
        out(`Downloaded asset ${cmd.contentId} to: ${path}`);
        return 0;
      }
    }
  } catch (e) {
    err(`Error: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}
