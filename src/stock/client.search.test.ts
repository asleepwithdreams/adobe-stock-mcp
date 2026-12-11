// src/stock/client.search.test.ts
import { describe, it, expect, vi } from "vitest";
import { StockClient } from "./client.js";
import { StockApiError } from "./types.js";
import type { Config } from "../config.js";

const config = {
  apiKey: "key123",
  productName: "AdobeStockMCP/1.0",
  stockBaseUrl: "https://stock.adobe.io",
} as Config;

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body, text: async () => JSON.stringify(body) } as Response;
}

describe("StockClient.search", () => {
  it("builds the search URL with params and headers, maps results", async () => {
    const fetchImpl = vi.fn(async (url: any, init: any) => {
      const u = new URL(String(url));
      expect(u.origin + u.pathname).toBe("https://stock.adobe.io/Rest/Media/1/Search/Files");
      expect(u.searchParams.get("search_parameters[words]")).toBe("red car");
      expect(u.searchParams.get("search_parameters[limit]")).toBe("5");
      expect(u.searchParams.get("search_parameters[filters][content_type:photo]")).toBe("1");
      expect((init.headers as Record<string, string>)["x-api-key"]).toBe("key123");
      expect((init.headers as Record<string, string>)["x-product"]).toBe("AdobeStockMCP/1.0");
      return jsonResponse({
        files: [
          { id: 42, title: "Red car", thumbnail_url: "t.jpg", comp_url: "c.jpg", width: 4000, height: 3000, creator_name: "Jo", premium_level_id: 1, is_licensed: "" },
        ],
      });
    });
    const client = new StockClient(config, async () => "unused", fetchImpl as unknown as typeof fetch);
    const results = await client.search({ query: "red car", limit: 5, contentType: "photo" });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ id: 42, title: "Red car", thumbnailUrl: "t.jpg", previewUrl: "c.jpg", width: 4000, height: 3000, creatorName: "Jo", premiumLevel: 1, isLicensed: false });
  });

  it("applies default limit and offset when omitted", async () => {
    const fetchImpl = vi.fn(async (url: any) => {
      const u = new URL(String(url));
      expect(u.searchParams.get("search_parameters[limit]")).toBe("10");
      expect(u.searchParams.get("search_parameters[offset]")).toBe("0");
      return jsonResponse({ files: [] });
    });
    const client = new StockClient(config, async () => "unused", fetchImpl as unknown as typeof fetch);
    await client.search({ query: "x" });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("throws StockApiError on a non-ok response", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: "bad key" }, false, 401));
    const client = new StockClient(config, async () => "unused", fetchImpl as unknown as typeof fetch);
    const err = await client.search({ query: "x" }).catch((e) => e);
    expect(err).toBeInstanceOf(StockApiError);
    expect(err.status).toBe(401);
    expect(err.message).toContain("401");
  });
});
