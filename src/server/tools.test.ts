import { describe, it, expect, vi } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { formatSearchResults, formatLicenseInfo } from "./format.js";
import { registerTools } from "./tools.js";
import type { Config } from "../config.js";
import type { StockClient } from "../stock/client.js";
import type { TokenManager } from "../auth/token-manager.js";

describe("formatSearchResults", () => {
  it("renders each asset's id, title and dimensions", () => {
    const out = formatSearchResults([
      { id: 42, title: "Red car", width: 4000, height: 3000, premiumLevel: 1, previewUrl: "c.jpg" },
    ]);
    expect(out).toContain("42");
    expect(out).toContain("Red car");
    expect(out).toContain("4000");
  });

  it("handles an empty result set", () => {
    expect(formatSearchResults([])).toMatch(/no results/i);
  });
});

describe("formatLicenseInfo", () => {
  it("shows quota and whether already licensed", () => {
    const out = formatLicenseInfo({ contentId: 42, license: "Standard", quota: 7, purchaseState: "possible", purchasePossible: true, isLicensed: false });
    expect(out).toContain("7");
    expect(out).toContain("Standard");
  });
});

describe("adobe_stock_license confirm guard (end-to-end)", () => {
  async function setup() {
    const config = { defaultLicense: "Standard", downloadDir: "/tmp" } as unknown as Config;
    const license = vi.fn().mockResolvedValue({
      contentId: 42,
      license: "Standard",
      purchaseState: "purchased",
      downloadUrl: "u",
    });
    const client = { license } as unknown as StockClient;
    const tokenManager = {} as unknown as TokenManager;

    const server = new McpServer({ name: "test", version: "0" });
    registerTools(server, { config, client, tokenManager });

    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    await server.connect(serverT);
    const mcpClient = new Client({ name: "test-client", version: "0" });
    await mcpClient.connect(clientT);

    return { mcpClient, license };
  }

  function firstText(res: any): string {
    return res.content[0].text as string;
  }

  it("refuses to license without confirm=true and does NOT call the client", async () => {
    const { mcpClient, license } = await setup();
    const res = await mcpClient.callTool({
      name: "adobe_stock_license",
      arguments: { content_id: 42, confirm: false },
    });
    expect(license).not.toHaveBeenCalled();
    expect(firstText(res)).toContain("Refused");
  });

  it("licenses when confirm=true and forwards the call to the client", async () => {
    const { mcpClient, license } = await setup();
    const res = await mcpClient.callTool({
      name: "adobe_stock_license",
      arguments: { content_id: 42, confirm: true },
    });
    expect(license).toHaveBeenCalledWith(42, "Standard", false);
    expect(firstText(res)).toContain("Licensed asset 42");
  });
});
