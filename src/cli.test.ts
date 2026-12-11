import { describe, it, expect, vi } from "vitest";
import { parseArgs, runCli, type CliDeps } from "./cli.js";
import type { Config } from "./config.js";
import type { StockClient } from "./stock/client.js";
import type { TokenManager } from "./auth/token-manager.js";

describe("parseArgs", () => {
  it("parses a bare search query", () => {
    expect(parseArgs(["search", "mountain sunrise"])).toEqual({
      kind: "search",
      query: "mountain sunrise",
    });
  });

  it("accepts flags in both --flag value and --flag=value form", () => {
    const spaced = parseArgs(["search", "cats", "--limit", "5"]);
    const equals = parseArgs(["search", "cats", "--limit=5"]);
    expect(spaced).toEqual(equals);
    expect(spaced).toMatchObject({ kind: "search", query: "cats", limit: 5 });
  });

  it("parses the remaining search filters", () => {
    expect(
      parseArgs(["search", "cars", "--offset", "20", "--orientation", "vertical", "--content-type", "photo"])
    ).toMatchObject({ kind: "search", offset: 20, orientation: "vertical", contentType: "photo" });
  });

  it("rejects a search with no query", () => {
    expect(parseArgs(["search"])).toMatchObject({ kind: "error" });
  });

  it("parses an asset id as a number", () => {
    expect(parseArgs(["info", "68166086"])).toEqual({ kind: "info", contentId: 68166086 });
  });

  it("rejects a non-numeric asset id", () => {
    expect(parseArgs(["info", "not-an-id"])).toMatchObject({ kind: "error" });
  });

  it("rejects an unknown license type", () => {
    expect(parseArgs(["info", "42", "--license", "Bogus"])).toMatchObject({ kind: "error" });
  });

  it("rejects an unknown orientation", () => {
    expect(parseArgs(["search", "x", "--orientation", "sideways"])).toMatchObject({ kind: "error" });
  });

  it("records --confirm on license", () => {
    expect(parseArgs(["license", "42", "--confirm"])).toEqual({
      kind: "license",
      contentId: 42,
      confirm: true,
    });
  });

  it("defaults license confirm to false", () => {
    expect(parseArgs(["license", "42"])).toMatchObject({ confirm: false });
  });

  it("parses download --dir", () => {
    expect(parseArgs(["download", "42", "--dir", "/tmp/out"])).toMatchObject({
      kind: "download",
      contentId: 42,
      dir: "/tmp/out",
    });
  });

  it("returns help for no arguments and for --help", () => {
    expect(parseArgs([])).toEqual({ kind: "help" });
    expect(parseArgs(["--help"])).toEqual({ kind: "help" });
  });

  it("rejects an unknown command", () => {
    expect(parseArgs(["frobnicate"])).toMatchObject({ kind: "error" });
  });

  it("rejects an unknown flag", () => {
    expect(parseArgs(["search", "x", "--nope", "1"])).toMatchObject({ kind: "error" });
  });

  it("parses stock-status", () => {
    expect(parseArgs(["stock-status"])).toEqual({ kind: "stock-status" });
  });

  it("parses balance with a credit count", () => {
    expect(parseArgs(["balance", "107"])).toEqual({ kind: "balance", credits: 107 });
  });

  it("rejects a non-numeric balance", () => {
    expect(parseArgs(["balance", "many"])).toMatchObject({ kind: "error" });
  });

  it("parses shortlist with a queue id", () => {
    expect(parseArgs(["shortlist", "2026-08"])).toEqual({ kind: "shortlist", queueId: "2026-08" });
  });

  it("parses approve with a comma-separated pick list", () => {
    expect(parseArgs(["approve", "2026-08", "--picks", "1,2,3"])).toEqual({
      kind: "approve",
      queueId: "2026-08",
      picks: [1, 2, 3],
    });
  });

  it("parses approve with no picks as null", () => {
    expect(parseArgs(["approve", "2026-08"])).toEqual({
      kind: "approve",
      queueId: "2026-08",
      picks: null,
    });
  });

  it("rejects a non-numeric pick", () => {
    expect(parseArgs(["approve", "2026-08", "--picks", "1,x"])).toMatchObject({ kind: "error" });
  });

  it("parses record assets as id:cost pairs", () => {
    expect(parseArgs(["record", "--queue", "2026-08", "--asset", "222:1", "--asset", "333:0"])).toEqual({
      kind: "record",
      queueId: "2026-08",
      assets: [
        { assetId: 222, cost: 1 },
        { assetId: 333, cost: 0 },
      ],
    });
  });

  it("rejects a record asset with no cost (bare id, no colon)", () => {
    expect(parseArgs(["record", "--queue", "2026-08", "--asset", "222"])).toMatchObject({
      kind: "error",
    });
  });

  it("rejects a record asset with an empty cost (trailing colon)", () => {
    expect(parseArgs(["record", "--queue", "2026-08", "--asset", "222:"])).toMatchObject({
      kind: "error",
    });
  });

  it("rejects a negative record asset cost", () => {
    // A negative cost is added as a positive delta by projectedBalance's
    // balance + delta arithmetic, inflating the balance — the same inflation
    // class as the omitted-cost bug that the <id>:<cost> form guards against.
    expect(parseArgs(["record", "--queue", "2026-08", "--asset", "222:-1"])).toMatchObject({
      kind: "error",
    });
  });

  it("rejects a record asset that is entirely empty (--asset=)", () => {
    expect(parseArgs(["record", "--queue", "2026-08", "--asset="])).toMatchObject({
      kind: "error",
    });
  });

  it("rejects --asset on a command that does not take it", () => {
    expect(parseArgs(["search", "cats", "--asset", "123"])).toMatchObject({ kind: "error" });
    expect(parseArgs(["info", "42", "--asset", "123"])).toMatchObject({ kind: "error" });
  });

  it("still accepts --asset on record", () => {
    expect(parseArgs(["record", "--queue", "2026-08", "--asset", "222:1"])).toMatchObject({
      kind: "record",
      assets: [{ assetId: 222, cost: 1 }],
    });
  });

  it("rejects --asset followed by another flag instead of a value", () => {
    expect(parseArgs(["record", "--queue", "2026-08", "--asset", "--picks"])).toMatchObject({
      kind: "error",
    });
  });

  it("rejects --asset as the final token with no value", () => {
    expect(parseArgs(["record", "--queue", "2026-08", "--asset"])).toMatchObject({ kind: "error" });
  });
});

function deps(overrides: Partial<Record<string, unknown>> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const client = {
    search: vi.fn().mockResolvedValue([]),
    licenseInfo: vi.fn().mockResolvedValue({
      contentId: 42,
      license: "Standard",
      quota: 7,
      purchaseState: "possible",
      purchasePossible: true,
      isLicensed: false,
    }),
    license: vi.fn().mockResolvedValue({
      contentId: 42,
      license: "Standard",
      purchaseState: "purchased",
      downloadUrl: "u",
    }),
    download: vi.fn().mockResolvedValue("/tmp/adobe-stock-42.jpg"),
    ...overrides,
  } as unknown as StockClient;
  const tokenManager = { login: vi.fn().mockResolvedValue(undefined) } as unknown as TokenManager;
  const config = { defaultLicense: "Standard", downloadDir: "/tmp" } as unknown as Config;
  const d: CliDeps = {
    client,
    tokenManager,
    config,
    out: (s) => out.push(s),
    err: (s) => err.push(s),
  };
  return { d, out, err, client, tokenManager };
}

describe("runCli", () => {
  it("refuses to license without --confirm and never calls the client", async () => {
    const { d, err, client } = deps();
    const code = await runCli({ kind: "license", contentId: 42, confirm: false }, d);
    expect(code).not.toBe(0);
    expect(client.license).not.toHaveBeenCalled();
    expect(err.join("\n")).toMatch(/--confirm/);
  });

  it("licenses when --confirm is given", async () => {
    const { d, client } = deps();
    const code = await runCli({ kind: "license", contentId: 42, confirm: true }, d);
    expect(code).toBe(0);
    expect(client.license).toHaveBeenCalledWith(42, "Standard", false);
  });

  it("runs a search and prints results", async () => {
    const { d, out, client } = deps();
    const code = await runCli({ kind: "search", query: "cats", limit: 3 }, d);
    expect(code).toBe(0);
    expect(client.search).toHaveBeenCalledWith(expect.objectContaining({ query: "cats", limit: 3 }));
    expect(out.length).toBeGreaterThan(0);
  });

  it("downloads into the configured directory by default", async () => {
    const { d, client } = deps();
    const code = await runCli({ kind: "download", contentId: 42 }, d);
    expect(code).toBe(0);
    expect(client.download).toHaveBeenCalledWith(42, "Standard", "/tmp");
  });

  it("reports client failures on stderr with a non-zero exit code", async () => {
    const { d, err } = deps({ search: vi.fn().mockRejectedValue(new Error("Adobe Stock search failed (401)")) });
    const code = await runCli({ kind: "search", query: "cats" }, d);
    expect(code).toBe(1);
    expect(err.join("\n")).toMatch(/401/);
  });

  it("prints the parse error and usage for an error command", async () => {
    const { d, err } = deps();
    const code = await runCli({ kind: "error", message: "unknown command: frobnicate" }, d);
    expect(code).toBe(2);
    expect(err.join("\n")).toMatch(/frobnicate/);
  });

  it("prints help listing every command", async () => {
    const { d, out } = deps();
    const code = await runCli({ kind: "help" }, d);
    expect(code).toBe(0);
    const text = out.join("\n");
    for (const cmd of ["search", "info", "login", "license", "download"]) {
      expect(text).toContain(cmd);
    }
  });
});
