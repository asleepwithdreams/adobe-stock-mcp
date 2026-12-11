import { mkdirSync, writeFileSync } from "node:fs";
import { join, extname } from "node:path";
import type { Config } from "../config.js";
import {
  StockApiError,
  type SearchParams,
  type StockAsset,
  type LicenseType,
  type LicenseInfo,
  type LicenseResult,
  type ContentInfo,
} from "./types.js";

const RESULT_COLUMNS = [
  "id",
  "title",
  "thumbnail_url",
  "thumbnail_500_url",
  "comp_url",
  "width",
  "height",
  "creator_name",
  "premium_level_id",
  "is_licensed",
];

interface AdobeSearchFileWire {
  id: number;
  title?: string;
  thumbnail_url?: string;
  thumbnail_500_url?: string;
  comp_url?: string;
  width?: number;
  height?: number;
  creator_name?: string;
  premium_level_id?: number;
  is_licensed?: string | boolean;
}

interface AdobeSearchResponseWire {
  files?: AdobeSearchFileWire[];
}

interface AdobeMemberProfileWire {
  available_entitlement?: { quota?: number };
  purchase_options?: { state?: string; purchased?: string };
}

interface AdobePurchaseDetailsWire {
  state?: string;
  url?: string;
}

interface AdobeContentsResponseWire {
  contents?: Record<string, { purchase_details?: AdobePurchaseDetailsWire }>;
}

export class StockClient {
  constructor(
    private config: Config,
    private getToken: () => Promise<string>,
    private fetchImpl: typeof fetch = fetch
  ) {}

  private baseHeaders(): Record<string, string> {
    return { "x-api-key": this.config.apiKey, "x-product": this.config.productName };
  }

  async search(params: SearchParams): Promise<StockAsset[]> {
    const url = new URL(`${this.config.stockBaseUrl}/Rest/Media/1/Search/Files`);
    url.searchParams.set("search_parameters[words]", params.query);
    url.searchParams.set("search_parameters[limit]", String(params.limit ?? 10));
    url.searchParams.set("search_parameters[offset]", String(params.offset ?? 0));
    if (params.orientation) {
      url.searchParams.set("search_parameters[orientation]", params.orientation);
    }
    if (params.contentType === "photo") {
      url.searchParams.set("search_parameters[filters][content_type:photo]", "1");
    } else if (params.contentType === "illustration") {
      url.searchParams.set("search_parameters[filters][content_type:illustration]", "1");
    }
    for (const col of RESULT_COLUMNS) {
      url.searchParams.append("result_columns[]", col);
    }

    const res = await this.fetchImpl(url.toString(), { headers: this.baseHeaders() });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new StockApiError(`Adobe Stock search failed (${res.status}): ${detail}`, res.status);
    }
    const data = (await res.json()) as AdobeSearchResponseWire;
    return (data.files ?? []).map((f) => ({
      id: f.id,
      title: f.title ?? "",
      thumbnailUrl: f.thumbnail_500_url ?? f.thumbnail_url,
      previewUrl: f.comp_url,
      width: f.width,
      height: f.height,
      creatorName: f.creator_name,
      premiumLevel: f.premium_level_id,
      isLicensed: Boolean(f.is_licensed),
    }));
  }

  private async authHeaders(): Promise<Record<string, string>> {
    const token = await this.getToken();
    return { ...this.baseHeaders(), Authorization: `Bearer ${token}` };
  }

  async licenseInfo(contentId: number, license: LicenseType): Promise<LicenseInfo> {
    const url = new URL(`${this.config.stockBaseUrl}/Rest/Libraries/1/Member/Profile`);
    url.searchParams.set("content_id", String(contentId));
    url.searchParams.set("license", license);
    const res = await this.fetchImpl(url.toString(), { headers: await this.authHeaders() });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new StockApiError(`Adobe Stock license info failed (${res.status}): ${detail}`, res.status);
    }
    const data = (await res.json()) as AdobeMemberProfileWire;
    const state: string = data?.purchase_options?.state ?? "unknown";
    const purchased: string = data?.purchase_options?.purchased ?? "";
    return {
      contentId,
      license,
      quota: data?.available_entitlement?.quota,
      purchaseState: state,
      purchasePossible: state === "possible" || state === "overage",
      isLicensed: purchased === "purchased",
    };
  }

  async license(contentId: number, license: LicenseType, licenseAgain = false): Promise<LicenseResult> {
    const url = new URL(`${this.config.stockBaseUrl}/Rest/Libraries/1/Content/License`);
    url.searchParams.set("content_id", String(contentId));
    url.searchParams.set("license", license);
    url.searchParams.set("license_again", String(licenseAgain));
    const res = await this.fetchImpl(url.toString(), { method: "POST", headers: await this.authHeaders() });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new StockApiError(`Adobe Stock license request failed (${res.status}): ${detail}`, res.status);
    }
    const data = (await res.json()) as AdobeContentsResponseWire;
    const entry = data?.contents?.[String(contentId)]?.purchase_details ?? {};
    return {
      contentId,
      license,
      purchaseState: entry.state ?? "unknown",
      downloadUrl: entry.url,
    };
  }

  async contentInfo(contentId: number, license: LicenseType): Promise<ContentInfo> {
    const url = new URL(`${this.config.stockBaseUrl}/Rest/Libraries/1/Content/Info`);
    url.searchParams.set("content_id", String(contentId));
    url.searchParams.set("license", license);
    const res = await this.fetchImpl(url.toString(), { headers: await this.authHeaders() });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new StockApiError(`Adobe Stock content info failed (${res.status}): ${detail}`, res.status);
    }
    const data = (await res.json()) as AdobeContentsResponseWire;
    const entry = data?.contents?.[String(contentId)]?.purchase_details ?? {};
    const purchaseState: string = entry.state ?? "unknown";
    const isLicensed = entry.state === "purchased";
    return { contentId, license, isLicensed, purchaseState };
  }

  async download(contentId: number, license: LicenseType, downloadDir: string): Promise<string> {
    // Safety check: refuse to call Content/License (which would spend a credit) unless
    // the asset is already owned. contentInfo hits Content/Info (read-only).
    const info = await this.contentInfo(contentId, license);
    if (!info.isLicensed) {
      throw new StockApiError(
        `Asset ${contentId} is not licensed yet (state: ${info.purchaseState}). License it first with adobe_stock_license (confirm=true) before downloading.`
      );
    }
    // Asset is confirmed owned; fetch the URL without re-charging.
    const lic = await this.license(contentId, license, false);
    if (!lic.downloadUrl) {
      throw new StockApiError(
        `No download URL returned for asset ${contentId}. Its purchase state is "${lic.purchaseState}". License it first.`
      );
    }
    const res = await this.fetchImpl(lic.downloadUrl, { headers: await this.authHeaders() });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new StockApiError(`Adobe Stock download failed (${res.status}): ${detail}`, res.status);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    // Prefer Content-Type media type (ignoring optional parameters like `; charset=utf-8`);
    // fall back to URL path extension; then .jpg.
    const ctRaw = typeof res.headers?.get === "function" ? res.headers.get("content-type") : undefined;
    const ct = ctRaw?.split(";")[0]?.trim().toLowerCase();
    const ctExtMap: Record<string, string> = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/gif": ".gif",
      "image/svg+xml": ".svg",
      "image/webp": ".webp",
    };
    const ext = (ct && ctExtMap[ct]) || extname(new URL(lic.downloadUrl).pathname) || ".jpg";
    mkdirSync(downloadDir, { recursive: true });
    const filePath = join(downloadDir, `adobe-stock-${contentId}${ext}`);
    writeFileSync(filePath, buf);
    return filePath;
  }
}
