import { homedir } from "node:os";
import { join } from "node:path";

export interface Config {
  apiKey: string;
  clientSecret?: string;
  scopes: string;
  productName: string;
  downloadDir: string;
  redirectPort: number;
  defaultLicense: string;
  redirectUri: string;
  imsAuthorizeUrl: string;
  imsTokenUrl: string;
  stockBaseUrl: string;
  tokenStorePath: string;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const apiKey = env.ADOBE_API_KEY?.trim();
  if (!apiKey) {
    throw new ConfigError(
      "ADOBE_API_KEY is required (your Adobe Developer Console Client ID). Set it in the environment or a .env file."
    );
  }

  const baseDir = join(homedir(), ".adobe-stock-mcp");
  const parsedPort = Number(env.ADOBE_OAUTH_REDIRECT_PORT ?? "8723");
  const redirectPort = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 8723;

  return {
    apiKey,
    clientSecret: env.ADOBE_CLIENT_SECRET?.trim() || undefined,
    scopes: env.ADOBE_OAUTH_SCOPES?.trim() || "openid,AdobeID,offline_access",
    productName: env.ADOBE_PRODUCT_NAME?.trim() || "AdobeStockMCP/1.0",
    downloadDir: env.ADOBE_STOCK_DOWNLOAD_DIR?.trim() || join(baseDir, "downloads"),
    redirectPort,
    defaultLicense: env.ADOBE_STOCK_DEFAULT_LICENSE?.trim() || "Standard",
    redirectUri: `http://localhost:${redirectPort}/callback`,
    imsAuthorizeUrl: "https://ims-na1.adobelogin.com/ims/authorize/v2",
    imsTokenUrl: "https://ims-na1.adobelogin.com/ims/token/v3",
    stockBaseUrl: "https://stock.adobe.io",
    tokenStorePath: join(baseDir, "tokens.json"),
  };
}
