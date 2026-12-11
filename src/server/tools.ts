import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Config } from "../config.js";
import type { StockClient } from "../stock/client.js";
import type { TokenManager } from "../auth/token-manager.js";
import type { LicenseType } from "../stock/types.js";
import { formatSearchResults, formatLicenseInfo } from "./format.js";

const LICENSE_VALUES = ["Standard", "Extended", "Standard_M"] as const;

function text(s: string) {
  return { content: [{ type: "text" as const, text: s }] };
}

function errorText(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return { content: [{ type: "text" as const, text: `Error: ${msg}` }], isError: true };
}

export function registerTools(
  server: McpServer,
  deps: { config: Config; client: StockClient; tokenManager: TokenManager }
): void {
  const { config, client, tokenManager } = deps;

  server.registerTool(
    "adobe_stock_search",
    {
      title: "Search Adobe Stock",
      description: "Search Adobe Stock images by keyword. Returns asset ids, titles, dimensions, and preview URLs.",
      inputSchema: {
        query: z.string().describe("Search keywords"),
        limit: z.number().int().min(1).max(64).optional().describe("Number of results (default 10)"),
        offset: z.number().int().min(0).optional().describe("Result offset for paging"),
        orientation: z.enum(["horizontal", "vertical", "square"]).optional(),
        content_type: z.enum(["photo", "illustration", "all"]).optional(),
      },
    },
    async (args) => {
      try {
        const results = await client.search({
          query: args.query,
          limit: args.limit,
          offset: args.offset,
          orientation: args.orientation,
          contentType: args.content_type,
        });
        return text(formatSearchResults(results));
      } catch (e) {
        return errorText(e);
      }
    }
  );

  server.registerTool(
    "adobe_stock_login",
    {
      title: "Log in to Adobe Stock",
      description: "Run the one-time browser OAuth login so licensing and downloads can use your Adobe account.",
      inputSchema: {},
    },
    async () => {
      try {
        await tokenManager.login();
        return text("Adobe Stock login complete. You can now license and download assets.");
      } catch (e) {
        return errorText(e);
      }
    }
  );

  server.registerTool(
    "adobe_stock_license_info",
    {
      title: "Check Adobe Stock license quota",
      description: "Check remaining license quota and whether an asset is already licensed. Safe pre-check before spending a credit.",
      inputSchema: {
        content_id: z.number().int().describe("The Adobe Stock asset id"),
        license: z.enum(LICENSE_VALUES).optional().describe("License type (default Standard)"),
      },
    },
    async (args) => {
      try {
        const license = (args.license ?? config.defaultLicense) as LicenseType;
        const info = await client.licenseInfo(args.content_id, license);
        return text(formatLicenseInfo(info));
      } catch (e) {
        return errorText(e);
      }
    }
  );

  server.registerTool(
    "adobe_stock_license",
    {
      title: "License an Adobe Stock asset",
      description: "License (purchase) an Adobe Stock asset. This spends a credit/money and REQUIRES confirm=true.",
      inputSchema: {
        content_id: z.number().int().describe("The Adobe Stock asset id"),
        license: z.enum(LICENSE_VALUES).optional().describe("License type (default Standard)"),
        confirm: z.boolean().describe("Must be true to actually spend a credit."),
      },
    },
    async (args) => {
      try {
        if (args.confirm !== true) {
          return text(
            "Refused: licensing spends a credit/money. Call again with confirm=true to proceed. " +
              "Tip: run adobe_stock_license_info first to check your quota."
          );
        }
        const license = (args.license ?? config.defaultLicense) as LicenseType;
        const res = await client.license(args.content_id, license, false);
        return text(
          `Licensed asset ${res.contentId} as ${res.license}. Purchase state: ${res.purchaseState}. ` +
            `Use adobe_stock_download to save the file.`
        );
      } catch (e) {
        return errorText(e);
      }
    }
  );

  server.registerTool(
    "adobe_stock_download",
    {
      title: "Download a licensed Adobe Stock asset",
      description: "Download a licensed asset's full-resolution file to disk. Returns the saved file path.",
      inputSchema: {
        content_id: z.number().int().describe("The Adobe Stock asset id"),
        license: z.enum(LICENSE_VALUES).optional().describe("License type (default Standard)"),
        download_dir: z.string().optional().describe("Directory to save into (default configured download dir)"),
      },
    },
    async (args) => {
      try {
        const license = (args.license ?? config.defaultLicense) as LicenseType;
        const dir = args.download_dir ?? config.downloadDir;
        const path = await client.download(args.content_id, license, dir);
        return text(`Downloaded asset ${args.content_id} to: ${path}`);
      } catch (e) {
        return errorText(e);
      }
    }
  );
}
