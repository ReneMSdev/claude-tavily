// Owner: B. Turns factor scores into a FitScore. Pure functions, no I/O.
import type { BusinessProfile, Factor, FactorScore, FitScore, Source } from "../../../shared/types.js";
import { weightsFor } from "./weights.js";

/** A factor before weighting. */
export interface FactorInput {
  factor: Factor;
  score: number; // 0–100
  rawValue: string;
  sources: Source[];
  /** Shown as a red flag when present. */
  flag?: string;
}

export const FACTOR_LABELS: Record<Factor, string> = {
  daytime_workers: "Daytime workers",
  residents: "Residents nearby",
  income_fit: "Income fit",
  foot_traffic_estimate: "Foot traffic (estimate)",
  competition_gap: "Room vs. competitors",
  safety: "Safety",
  parking: "Parking",
  rent_affordability: "Rent vs. budget",
  closure_rate: "Business survival",
  growth: "Growth",
  zoning: "Zoning",
};

export const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

/** Percentile rank of `value` within `all`, 0–100. */
export function percentile(value: number, all: number[]): number {
  if (all.length <= 1) return 50;
  const below = all.filter((v) => v < value).length;
  const equal = all.filter((v) => v === value).length;
  return clamp(((below + equal / 2) / all.length) * 100);
}

/** 50 at the city average; lower-is-better maps 0 → 100 and 2× average → 0. */
export function vsAverage(value: number, average: number, lowerIsBetter: boolean): number {
  if (average <= 0) return 50;
  const r = value / average;
  return clamp(lowerIsBetter ? 100 - 50 * r : 50 * r);
}

export function direction(score: number): FactorScore["direction"] {
  return score >= 65 ? "good" : score <= 40 ? "bad" : "neutral";
}

export function combine(profile: BusinessProfile, inputs: FactorInput[]): Omit<FitScore, "summary"> {
  const weights = weightsFor(profile, inputs.map((i) => i.factor));
  const factors: FactorScore[] = inputs
    .filter((i) => weights.has(i.factor))
    .map((i) => ({
      factor: i.factor,
      label: FACTOR_LABELS[i.factor],
      score: Math.round(i.score),
      weight: Number((weights.get(i.factor) ?? 0).toFixed(3)),
      rawValue: i.rawValue,
      direction: direction(i.score),
      sources: i.sources,
    }))
    .sort((a, b) => b.weight - a.weight);
  const total = Math.round(factors.reduce((s, f) => s + f.score * f.weight, 0));
  const redFlags = inputs.flatMap((i) => (i.flag ? [i.flag] : []));
  return { total, factors, redFlags };
}

/** Summary used when Claude is unavailable. */
export function templateSummary(fit: Omit<FitScore, "summary">): string {
  const byImpact = [...fit.factors].sort((a, b) => b.score * b.weight - a.score * a.weight);
  const best = byImpact.slice(0, 2).map((f) => `${f.label.toLowerCase()} (${f.rawValue})`);
  const worst = [...fit.factors].sort((a, b) => a.score - b.score)[0];
  const parts = [`Fit ${fit.total}/100.`];
  if (best.length) parts.push(`Strongest: ${best.join("; ")}.`);
  if (worst && worst.score < 50) parts.push(`Weakest: ${worst.label.toLowerCase()} (${worst.rawValue}).`);
  return parts.join(" ");
}
