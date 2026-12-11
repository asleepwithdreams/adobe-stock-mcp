// src/config.test.ts
import { describe, it, expect } from "vitest";
import { loadConfig, ConfigError } from "./config.js";
import { homedir } from "node:os";
import { join } from "node:path";

describe("loadConfig", () => {
  it("throws ConfigError when ADOBE_API_KEY is missing", () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
  });

  it("applies defaults and derives redirectUri from port", () => {
    const c = loadConfig({ ADOBE_API_KEY: "key123" });
    expect(c.apiKey).toBe("key123");
    expect(c.scopes).toBe("openid,AdobeID,offline_access");
    expect(c.productName).toBe("AdobeStockMCP/1.0");
    expect(c.defaultLicense).toBe("Standard");
    expect(c.redirectPort).toBe(8723);
    expect(c.redirectUri).toBe("http://localhost:8723/callback");
    expect(c.imsAuthorizeUrl).toBe("https://ims-na1.adobelogin.com/ims/authorize/v2");
    expect(c.imsTokenUrl).toBe("https://ims-na1.adobelogin.com/ims/token/v3");
    expect(c.stockBaseUrl).toBe("https://stock.adobe.io");
    expect(c.downloadDir).toBe(join(homedir(), ".adobe-stock-mcp", "downloads"));
    expect(c.tokenStorePath).toBe(join(homedir(), ".adobe-stock-mcp", "tokens.json"));
  });

  it("honors overrides", () => {
    const c = loadConfig({
      ADOBE_API_KEY: "k",
      ADOBE_CLIENT_SECRET: "s",
      ADOBE_OAUTH_SCOPES: "openid,offline_access",
      ADOBE_PRODUCT_NAME: "X/9",
      ADOBE_STOCK_DOWNLOAD_DIR: "/tmp/dl",
      ADOBE_OAUTH_REDIRECT_PORT: "9000",
      ADOBE_STOCK_DEFAULT_LICENSE: "Extended",
    });
    expect(c.clientSecret).toBe("s");
    expect(c.scopes).toBe("openid,offline_access");
    expect(c.productName).toBe("X/9");
    expect(c.downloadDir).toBe("/tmp/dl");
    expect(c.redirectPort).toBe(9000);
    expect(c.redirectUri).toBe("http://localhost:9000/callback");
    expect(c.defaultLicense).toBe("Extended");
  });

  it("falls back to port 8723 for non-numeric ADOBE_OAUTH_REDIRECT_PORT", () => {
    const c = loadConfig({ ADOBE_API_KEY: "k", ADOBE_OAUTH_REDIRECT_PORT: "not-a-number" });
    expect(c.redirectPort).toBe(8723);
    expect(c.redirectUri).toBe("http://localhost:8723/callback");
  });
});
