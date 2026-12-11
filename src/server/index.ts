import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { join } from "node:path";
import { loadConfig } from "../config.js";
import { loadEnvFile } from "../env.js";
import { TokenManager } from "../auth/token-manager.js";
import { StockClient } from "../stock/client.js";
import { registerTools } from "./tools.js";

export async function main(): Promise<void> {
  // Variables already in the environment (e.g. from an MCP client's config) win.
  loadEnvFile(join(process.cwd(), ".env"));
  const config = loadConfig();
  const tokenManager = new TokenManager(config);
  const client = new StockClient(config, () => tokenManager.getAccessToken());

  const server = new McpServer({ name: "adobe-stock-mcp", version: "0.1.0" });
  registerTools(server, { config, client, tokenManager });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write("adobe-stock-mcp server connected (stdio)\n");
}
