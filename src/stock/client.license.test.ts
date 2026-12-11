// src/stock/client.license.test.ts
import { describe, it, expect, vi, afterEach } from "vitest";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

let dirs: string[] = [];
afterEach(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); dirs = []; });
function tmp(): string { const d = mkdtempSync(join(tmpdir(), "asmcp-dl-")); dirs.push(d); return d; }

describe("StockClient.licenseInfo", () => {
  it("calls Member/Profile with Authorization and maps quota/state", async () => {
    const fetchImpl = vi.fn(async (url: any, init: any) => {
      const u = new URL(String(url));
      expect(u.pathname).toBe("/Rest/Libraries/1/Member/Profile");
      expect(u.searchParams.get("content_id")).toBe("42");
      expect(u.searchParams.get("license")).toBe("Standard");
      expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer TOK");
      return jsonResponse({
        available_entitlement: { quota: 7 },
        purchase_options: { state: "possible", purchased: "not_purchased" },
      });
    });
    const client = new StockClient(config, async () => "TOK", fetchImpl as unknown as typeof fetch);
    const info = await client.licenseInfo(42, "Standard");
    expect(info).toMatchObject({ contentId: 42, license: "Standard", quota: 7, purchasePossible: true, isLicensed: false });
  });

  it("throws StockApiError on failure", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: "forbidden" }, false, 403));
    const client = new StockClient(config, async () => "TOK", fetchImpl as unknown as typeof fetch);
    await expect(client.licenseInfo(42, "Standard")).rejects.toBeInstanceOf(StockApiError);
  });
});

describe("StockClient.license", () => {
  it("POSTs Content/License and returns the download URL", async () => {
    const fetchImpl = vi.fn(async (url: any, init: any) => {
      const u = new URL(String(url));
      expect(u.pathname).toBe("/Rest/Libraries/1/Content/License");
      expect(u.searchParams.get("content_id")).toBe("42");
      expect(u.searchParams.get("license")).toBe("Standard");
      expect(u.searchParams.get("license_again")).toBe("false");
      expect(init.method).toBe("POST");
      return jsonResponse({ contents: { "42": { purchase_details: { state: "purchased", url: "https://dl.example/42" } } } });
    });
    const client = new StockClient(config, async () => "TOK", fetchImpl as unknown as typeof fetch);
    const res = await client.license(42, "Standard", false);
    expect(res).toMatchObject({ contentId: 42, license: "Standard", purchaseState: "purchased", downloadUrl: "https://dl.example/42" });
  });

  it("throws StockApiError on failure", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: "no quota" }, false, 403));
    const client = new StockClient(config, async () => "TOK", fetchImpl as unknown as typeof fetch);
    await expect(client.license(42, "Standard", false)).rejects.toBeInstanceOf(StockApiError);
  });
});

describe("StockClient.contentInfo", () => {
  it("maps state:purchased to isLicensed:true", async () => {
    const fetchImpl = vi.fn(async (url: any, _init: any) => {
      const u = new URL(String(url));
      expect(u.pathname).toBe("/Rest/Libraries/1/Content/Info");
      expect(u.searchParams.get("content_id")).toBe("42");
      expect(u.searchParams.get("license")).toBe("Standard");
      return jsonResponse({ contents: { "42": { purchase_details: { state: "purchased" } } } });
    });
    const client = new StockClient(config, async () => "TOK", fetchImpl as unknown as typeof fetch);
    const info = await client.contentInfo(42, "Standard");
    expect(info.isLicensed).toBe(true);
    expect(info.purchaseState).toBe("purchased");
    expect(info.contentId).toBe(42);
    expect(info.license).toBe("Standard");
  });

  it("throws StockApiError on non-ok response", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: "forbidden" }, false, 403));
    const client = new StockClient(config, async () => "TOK", fetchImpl as unknown as typeof fetch);
    await expect(client.contentInfo(42, "Standard")).rejects.toBeInstanceOf(StockApiError);
  });
});

describe("StockClient.download", () => {
  it("licenses idempotently, fetches the URL, and writes the file", async () => {
    const fileBytes = new Uint8Array([1, 2, 3, 4]);
    const fetchImpl = vi.fn(async (url: any, init: any) => {
      const s = String(url);
      if (s.includes("/Content/Info")) {
        // Confirm asset is already licensed before fetching URL
        return jsonResponse({ contents: { "42": { purchase_details: { state: "purchased" } } } });
      }
      if (s.includes("/Content/License")) {
        const u = new URL(s);
        expect(u.searchParams.get("license_again")).toBe("false");
        return jsonResponse({ contents: { "42": { purchase_details: { state: "purchased", url: "https://dl.example/42.jpg" } } } });
      }
      // the download URL fetch
      expect(s).toBe("https://dl.example/42.jpg");
      expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer TOK");
      return { ok: true, status: 200, arrayBuffer: async () => fileBytes.buffer, headers: new Map([["content-type", "image/jpeg"]]) } as unknown as Response;
    });
    const client = new StockClient(config, async () => "TOK", fetchImpl as unknown as typeof fetch);
    const dir = tmp();
    const path = await client.download(42, "Standard", dir);
    expect(path).toBe(join(dir, "adobe-stock-42.jpg"));
    expect(new Uint8Array(readFileSync(path)).length).toBe(4);
  });

  it("download refuses and does not license an unlicensed asset", async () => {
    const calledUrls: string[] = [];
    const fetchImpl = vi.fn(async (url: any, _init: any) => {
      const s = String(url);
      calledUrls.push(s);
      if (s.includes("/Content/Info")) {
        return jsonResponse({ contents: { "42": { purchase_details: { state: "not_purchased" } } } });
      }
      throw new Error(`Unexpected fetch call: ${s}`);
    });
    const client = new StockClient(config, async () => "TOK", fetchImpl as unknown as typeof fetch);
    const dir = tmp();
    await expect(client.download(42, "Standard", dir)).rejects.toBeInstanceOf(StockApiError);
    expect(calledUrls.some(u => u.includes("/Content/License"))).toBe(false);
  });

  it("strips parameters from Content-Type when inferring file extension", async () => {
    const fileBytes = new Uint8Array([9, 8, 7]);
    const fetchImpl = vi.fn(async (url: any) => {
      const s = String(url);
      if (s.includes("/Content/Info")) {
        return jsonResponse({ contents: { "99": { purchase_details: { state: "purchased" } } } });
      }
      if (s.includes("/Content/License")) {
        return jsonResponse({ contents: { "99": { purchase_details: { state: "purchased", url: "https://dl.example/download" } } } });
      }
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => fileBytes.buffer,
        headers: new Map([["content-type", "IMAGE/PNG; charset=utf-8"]]),
      } as unknown as Response;
    });
    const client = new StockClient(config, async () => "TOK", fetchImpl as unknown as typeof fetch);
    const dir = tmp();
    const path = await client.download(99, "Standard", dir);
    expect(path).toBe(join(dir, "adobe-stock-99.png"));
  });
});
