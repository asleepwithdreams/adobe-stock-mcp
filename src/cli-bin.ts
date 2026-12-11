#!/usr/bin/env node
import { join, dirname } from "node:path";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { loadConfig, ConfigError } from "./config.js";
import { loadEnvFile } from "./env.js";
import { TokenManager } from "./auth/token-manager.js";
import { StockClient } from "./stock/client.js";
import { parseArgs, runCli, USAGE } from "./cli.js";
import { dispatchTopup, isTopupCommand, type TopupIO } from "./topup/commands.js";
import { findProjectRoot } from "./project-root.js";

const out = (line: string) => process.stdout.write(line + "\n");
const err = (line: string) => process.stderr.write(line + "\n");

// package.json declares a `bin`, and docs/CLI.md tells users to `npm link`
// and run `adobe-stock` globally. Bare relative paths resolve against
// whatever process.cwd() happens to be, so from any other directory the
// ledger reads as empty and every owned asset gets offered again. Anchor
// top-up paths to the nearest ancestor with a package.json instead.
const projectRoot = findProjectRoot(process.cwd());

const topupIO: TopupIO = {
  readFile: (p) => (existsSync(p) ? readFileSync(p, "utf8") : null),
  writeFile: (p, c) => {
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, c);
  },
  paths: {
    config: join(projectRoot, "stock.config.json"),
    ledger: join(projectRoot, ".stock-ledger.json"),
    queueDir: (q) => join(projectRoot, ".stock-queue", q),
  },
};

async function main(): Promise<number> {
  const parsed = parseArgs(process.argv.slice(2));

  // Usage output must work without credentials, so handle it before loading config.
  if (parsed.kind === "help") {
    out(USAGE);
    return 0;
  }
  if (parsed.kind === "error") {
    err(parsed.message);
    err("");
    err(USAGE);
    return 2;
  }

  // Top-up commands only touch the local filesystem, so they must work without
  // Adobe credentials — handle them before loading .env/config.
  if (isTopupCommand(parsed)) {
    const result = dispatchTopup(parsed, topupIO, new Date());
    for (const line of result.lines) (result.code === 0 ? out : err)(line);
    return result.code;
  }

  loadEnvFile(join(process.cwd(), ".env"));

  let config;
  try {
    config = loadConfig();
  } catch (e) {
    if (e instanceof ConfigError) {
      err(e.message);
      err("");
      err("Copy .env.example to .env and fill in your Adobe credentials:");
      err("  cp .env.example .env");
      err("");
      err("Note: the Adobe Stock API currently requires a Stock for Enterprise");
      err("entitlement. See docs/INTEGRATION.md for the current status.");
      return 2;
    }
    throw e;
  }

  const tokenManager = new TokenManager(config);
  const client = new StockClient(config, () => tokenManager.getAccessToken());
  return runCli(parsed, { client, tokenManager, config, out, err });
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    err(`Fatal: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
