export type TopupMode = "shortlist" | "auto";

export interface PlanConfig {
  monthlyAllowance: number;
  rolloverCap: number;
  allocationDayOfMonth: number;
}

export interface TopupConfig {
  plan: PlanConfig;
  mode: TopupMode;
  reserveFloor: number;
  maxPerRun: number;
  riskWindowDays: number;
  /** How many future allocations forecastRisk scans for the first one that destroys credits. */
  forecastMonths: number;
  themes: string[];
}

export interface LicenseRecord {
  assetId: number;
  title: string;
  license: string;
  creditCost: number;
  licensedAt: string;
  source: "connector" | "api";
  /** Captured so dedupe can spot same-creator near-duplicates later. */
  creatorName?: string;
  queueId?: string;
}

export interface BalanceObservation {
  credits: number;
  observedAt: string;
  source: "manual" | "browser";
}

export interface Ledger {
  version: 1;
  balance: BalanceObservation | null;
  licenses: LicenseRecord[];
}

export interface Candidate {
  assetId: number;
  title: string;
  thumbnailUrl: string;
  width?: number;
  height?: number;
  creatorName?: string;
  premiumLevel?: number;
  matchedTheme?: string;
}

export interface Approval {
  queueId: string;
  approvedAt: string;
  picks: number[];
  recorded: number[];
}
