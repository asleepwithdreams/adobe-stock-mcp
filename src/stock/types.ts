export type LicenseType = "Standard" | "Extended" | "Standard_M";

export interface SearchParams {
  query: string;
  limit?: number;
  offset?: number;
  orientation?: "horizontal" | "vertical" | "square";
  contentType?: "photo" | "illustration" | "all";
}

export interface StockAsset {
  id: number;
  title: string;
  thumbnailUrl?: string;
  previewUrl?: string;
  width?: number;
  height?: number;
  creatorName?: string;
  premiumLevel?: number;
  isLicensed?: boolean;
}

export class StockApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "StockApiError";
    this.status = status;
  }
}

export interface LicenseInfo {
  contentId: number;
  license: LicenseType;
  isLicensed: boolean;
  purchaseState: string;
  quota?: number;
  purchasePossible: boolean;
}

export interface LicenseResult {
  contentId: number;
  license: LicenseType;
  purchaseState: string;
  downloadUrl?: string;
}

export interface ContentInfo {
  contentId: number;
  license: LicenseType;
  isLicensed: boolean;
  purchaseState: string;
}
