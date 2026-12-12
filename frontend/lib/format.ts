import type {
  BusinessProfile,
  BusinessType,
  CustomerSegment,
  Hours,
  MustHave,
  Range,
  ReasonCategory,
} from "../../shared/types";

export const BUSINESS_TYPES: Record<BusinessType, string> = {
  cafe: "Café",
  restaurant: "Restaurant",
  bar: "Bar",
  food_truck: "Food truck",
  salon: "Salon",
  retail: "Retail",
  fitness: "Fitness",
  other: "Other",
};

export const HOURS: Record<Hours, string> = {
  day: "Daytime",
  evening: "Evening",
  late_night: "Late night",
};

export const CUSTOMERS: Record<CustomerSegment, string> = {
  students: "Students",
  families: "Families",
  office_workers: "Office workers",
  tourists: "Tourists",
  nightlife: "Nightlife",
  residents: "Residents",
};

export const MUST_HAVES: Record<MustHave, string> = {
  parking: "Parking",
  kitchen_hood: "Kitchen hood",
  drive_thru: "Drive-thru",
  patio: "Patio",
  ground_floor: "Ground floor",
  near_transit: "Near transit",
};

export const REASONS: Record<ReasonCategory, string> = {
  rent_or_lease: "Rent or lease",
  safety: "Safety",
  parking_access: "Parking or access",
  foot_traffic: "Foot traffic",
  competition: "Competition",
  construction: "Construction",
  health_violations: "Health violations",
  owner_personal: "Owner's personal reasons",
  pandemic: "Pandemic",
  unknown: "Not reported",
};

export const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

/** $85k style, for big ranges. */
export function usdShort(n: number): string {
  if (Math.abs(n) >= 1_000_000) return "$" + (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 2).replace(/\.?0+$/, "") + "M";
  if (Math.abs(n) >= 1_000) return "$" + Math.round(n / 1_000) + "k";
  return usd(n);
}

export const usdRange = (r: Range) => (r.min === r.max ? usdShort(r.min) : `${usdShort(r.min)} – ${usdShort(r.max)}`);
export const numRange = (r: Range) => (r.min === r.max ? `${r.min}` : `${r.min} – ${r.max}`);

/** Meters to a readable distance in miles. */
export function miles(m: number): string {
  const mi = m / 1609.34;
  if (mi < 0.1) return `${Math.round(m * 3.281)} ft`;
  return `${mi.toFixed(mi < 1 ? 2 : 1)} mi`;
}

export const year = (iso: string | null) => (iso ? iso.slice(0, 4) : "now");

export const priceLabel = (p: number | null) => (p ? "$".repeat(p) : "—");

/** The chips shown in the profile bar, e.g. "Taco spot · $ · 1,200 sq ft". */
export function profileChips(p: BusinessProfile): string[] {
  const chips = [
    p.businessLabel || BUSINESS_TYPES[p.businessType],
    "$".repeat(p.pricePoint),
    `${p.sqft.toLocaleString("en-US")} sq ft`,
  ];
  if (p.maxMonthlyRentUSD) chips.push(`≤ ${usdShort(p.maxMonthlyRentUSD)}/mo`);
  if (p.startupBudgetUSD) chips.push(`${usdShort(p.startupBudgetUSD)} to start`);
  if (p.alcohol) chips.push("Alcohol");
  chips.push(HOURS[p.hours]);
  for (const c of p.customers) chips.push(CUSTOMERS[c]);
  for (const m of p.mustHaves) chips.push(MUST_HAVES[m]);
  return chips;
}
