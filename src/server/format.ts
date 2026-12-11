import type { StockAsset, LicenseInfo } from "../stock/types.js";

export function formatSearchResults(assets: StockAsset[]): string {
  if (assets.length === 0) return "No results found.";
  return assets
    .map((a) => {
      const dims = a.width && a.height ? ` — ${a.width}x${a.height}` : "";
      const premium = a.premiumLevel ? ` [premium level ${a.premiumLevel}]` : "";
      const preview = a.previewUrl ? `\n   preview: ${a.previewUrl}` : "";
      return `• id ${a.id}: ${a.title}${dims}${premium}${preview}`;
    })
    .join("\n");
}

export function formatLicenseInfo(info: LicenseInfo): string {
  const quota = info.quota !== undefined ? `${info.quota}` : "unknown";
  return [
    `Asset ${info.contentId} — license type: ${info.license}`,
    `Already licensed: ${info.isLicensed ? "yes" : "no"}`,
    `Remaining quota: ${quota}`,
    `Purchase state: ${info.purchaseState} (purchase ${info.purchasePossible ? "possible" : "NOT possible"})`,
  ].join("\n");
}
