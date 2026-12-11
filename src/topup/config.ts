import type { TopupConfig } from "./types.js";
import { requireInt, requireIntInRange, requirePlainObject, requireStringArray } from "./validate.js";

export const DEFAULT_CONFIG: TopupConfig = {
  plan: { monthlyAllowance: 10, rolloverCap: 120, allocationDayOfMonth: 5 },
  mode: "shortlist",
  reserveFloor: 20,
  maxPerRun: 10,
  riskWindowDays: 7,
  forecastMonths: 3,
  themes: [],
};

export function loadTopupConfig(json: string | null): TopupConfig {
  if (json === null) return structuredClone(DEFAULT_CONFIG);

  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json) as Record<string, unknown>;
  } catch {
    throw new Error("stock.config.json is not valid JSON");
  }

  const mode = (raw.mode as string) ?? DEFAULT_CONFIG.mode;
  if (mode !== "shortlist" && mode !== "auto") {
    throw new Error(`mode must be "shortlist" or "auto", got "${mode}"`);
  }

  const planRaw = raw.plan !== undefined ? requirePlainObject(raw.plan, "plan") : {};
  if (planRaw.monthlyAllowance !== undefined) {
    requireInt(planRaw.monthlyAllowance, "plan.monthlyAllowance");
  }
  if (planRaw.rolloverCap !== undefined) {
    requireInt(planRaw.rolloverCap, "plan.rolloverCap");
  }
  if (planRaw.allocationDayOfMonth !== undefined) {
    requireIntInRange(planRaw.allocationDayOfMonth, "plan.allocationDayOfMonth", 1, 28);
  }
  const plan = { ...DEFAULT_CONFIG.plan, ...(planRaw as Partial<TopupConfig["plan"]>) };

  return {
    plan,
    mode,
    reserveFloor:
      raw.reserveFloor !== undefined ? requireInt(raw.reserveFloor, "reserveFloor") : DEFAULT_CONFIG.reserveFloor,
    maxPerRun: raw.maxPerRun !== undefined ? requireInt(raw.maxPerRun, "maxPerRun") : DEFAULT_CONFIG.maxPerRun,
    riskWindowDays:
      raw.riskWindowDays !== undefined
        ? requireInt(raw.riskWindowDays, "riskWindowDays")
        : DEFAULT_CONFIG.riskWindowDays,
    forecastMonths:
      raw.forecastMonths !== undefined
        ? requireIntInRange(raw.forecastMonths, "forecastMonths", 1, 24)
        : DEFAULT_CONFIG.forecastMonths,
    themes: raw.themes !== undefined ? requireStringArray(raw.themes, "themes") : [...DEFAULT_CONFIG.themes],
  };
}
