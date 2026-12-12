// Owner: B. How much each factor matters, per business type, adjusted by the profile.
import type { BusinessProfile, BusinessType, Factor } from "../../../shared/types.js";

type Weights = Partial<Record<Factor, number>>;

/** Base weights. They don't need to sum to 1; they're normalized over the factors we have data for. */
const BASE: Record<BusinessType, Weights> = {
  cafe:       { daytime_workers: 20, residents: 8,  income_fit: 10, foot_traffic_estimate: 17, competition_gap: 13, safety: 6,  parking: 6,  rent_affordability: 10, closure_rate: 6, growth: 4, zoning: 8 },
  restaurant: { daytime_workers: 14, residents: 12, income_fit: 12, foot_traffic_estimate: 14, competition_gap: 12, safety: 8,  parking: 10, rent_affordability: 10, closure_rate: 8, growth: 5, zoning: 8 },
  bar:        { daytime_workers: 4,  residents: 10, income_fit: 10, foot_traffic_estimate: 18, competition_gap: 10, safety: 16, parking: 6,  rent_affordability: 10, closure_rate: 8, growth: 4, zoning: 10 },
  food_truck: { daytime_workers: 18, residents: 8,  income_fit: 8,  foot_traffic_estimate: 22, competition_gap: 14, safety: 8,  parking: 4,  rent_affordability: 6,  closure_rate: 4, growth: 4, zoning: 6 },
  salon:      { daytime_workers: 8,  residents: 18, income_fit: 16, foot_traffic_estimate: 6,  competition_gap: 12, safety: 8,  parking: 16, rent_affordability: 10, closure_rate: 6, growth: 6, zoning: 6 },
  retail:     { daytime_workers: 14, residents: 12, income_fit: 15, foot_traffic_estimate: 18, competition_gap: 10, safety: 8,  parking: 8,  rent_affordability: 10, closure_rate: 6, growth: 4, zoning: 6 },
  fitness:    { daytime_workers: 10, residents: 20, income_fit: 14, foot_traffic_estimate: 6,  competition_gap: 12, safety: 8,  parking: 14, rent_affordability: 10, closure_rate: 6, growth: 8, zoning: 6 },
  other:      { daytime_workers: 12, residents: 12, income_fit: 12, foot_traffic_estimate: 12, competition_gap: 10, safety: 10, parking: 10, rent_affordability: 12, closure_rate: 6, growth: 6, zoning: 8 },
};

/** Profile-specific multipliers. */
function adjust(w: Weights, p: BusinessProfile): Weights {
  const out = { ...w };
  const mul = (f: Factor, by: number) => {
    if (out[f] !== undefined) out[f] = out[f]! * by;
  };
  if (p.hours === "late_night") { mul("safety", 1.4); mul("daytime_workers", 0.5); }
  if (p.hours === "evening") mul("safety", 1.3);
  if (p.customers.includes("office_workers")) mul("daytime_workers", 1.5);
  // Students walk to places near campus and nightlife; tract size (residents) matters less.
  if (p.customers.includes("students")) { mul("foot_traffic_estimate", 2); mul("residents", 0.5); }
  if (p.customers.includes("families")) { mul("residents", 1.4); mul("parking", 1.3); }
  if (p.customers.includes("tourists")) mul("foot_traffic_estimate", 1.4);
  if (p.customers.includes("residents")) mul("residents", 1.4);
  if (p.mustHaves.includes("parking")) mul("parking", 2);
  if (p.mustHaves.includes("near_transit")) mul("foot_traffic_estimate", 1.3);
  if (p.maxMonthlyRentUSD !== null) mul("rent_affordability", 1.5);
  return out;
}

/** Weights for the given profile, normalized to sum to 1 over `available` factors. */
export function weightsFor(profile: BusinessProfile, available: Factor[]): Map<Factor, number> {
  const w = adjust(BASE[profile.businessType], profile);
  const raw = available.map((f) => [f, w[f] ?? 0] as const).filter(([, v]) => v > 0);
  const sum = raw.reduce((s, [, v]) => s + v, 0);
  return new Map(raw.map(([f, v]) => [f, sum > 0 ? v / sum : 0]));
}
