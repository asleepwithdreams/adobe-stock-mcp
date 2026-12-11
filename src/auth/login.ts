import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { platform } from "node:os";
import type { Config } from "../config.js";
import { AuthError, buildAuthorizeUrl, exchangeCode, type TokenResponse } from "./ims.js";

export function parseCallback(reqUrl: string, expectedState: string): { code: string } {
  const url = new URL(reqUrl, "http://localhost");
  const error = url.searchParams.get("error");
  if (error) {
    const desc = url.searchParams.get("error_description") ?? "";
    throw new AuthError(`Adobe login failed: ${error} ${desc}`.trim());
  }
  if (url.searchParams.get("state") !== expectedState) {
    throw new AuthError("OAuth state mismatch — possible CSRF or stale login attempt.");
  }
  const code = url.searchParams.get("code");
  if (!code) {
    throw new AuthError("Adobe login callback did not include an authorization code.");
  }
  return { code };
}

function defaultOpenBrowser(url: string): void {
  const cmd =
    platform() === "darwin" ? "open" : platform() === "win32" ? "cmd" : "xdg-open";
  const args = platform() === "win32" ? ["/c", "start", "", url] : [url];
  spawn(cmd, args, { stdio: "ignore", detached: true }).unref();
}

export async function interactiveLogin(
  config: Config,
  deps: { openBrowser?: (url: string) => void; fetchImpl?: typeof fetch } = {}
): Promise<TokenResponse> {
  const openBrowser = deps.openBrowser ?? defaultOpenBrowser;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const state = randomBytes(16).toString("hex");

  return new Promise<TokenResponse>((resolve, reject) => {
    let handled = false;
    const server = createServer(async (req, res) => {
      if (!req.url || !req.url.startsWith("/callback")) {
        res.writeHead(404).end("Not found");
        return;
      }
      if (handled) {
        res.writeHead(200).end();
        return;
      }
      handled = true;
      try {
        const { code } = parseCallback(req.url, state);
        const tokens = await exchangeCode(config, code, fetchImpl);
        res.writeHead(200, { "Content-Type": "text/html" }).end(
          "<html><body><h2>Adobe Stock login complete.</h2>You can close this tab and return to your terminal.</body></html>"
        );
        clearTimeout(timer);
        server.close();
        resolve(tokens);
      } catch (err) {
        res.writeHead(400, { "Content-Type": "text/html" }).end(
          "<html><body><h2>Login failed.</h2>Check the terminal for details.</body></html>"
        );
        clearTimeout(timer);
        server.close();
        reject(err);
      }
    });

    server.on("error", reject);
    server.listen(config.redirectPort, "127.0.0.1", () => {
      const authUrl = buildAuthorizeUrl(config, state);
      openBrowser(authUrl);
      // Surface the URL on stderr so a headless user can open it manually.
      process.stderr.write(`\nIf your browser did not open, visit:\n${authUrl}\n\n`);
    });

    // Safety timeout: abandon login after 5 minutes. Cleared on either resolution path.
    const timer = setTimeout(() => {
      server.close();
      reject(new AuthError("Adobe login timed out after 5 minutes."));
    }, 5 * 60 * 1000).unref();
  });
}
