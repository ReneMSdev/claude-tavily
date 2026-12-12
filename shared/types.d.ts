/**
 * Shared data model for the site recommendation app.
 *
 * Single source of truth for every API request and response. Both workspaces
 * import it with type-only imports:
 *   backend:  import type { BusinessProfile } from "../../shared/types.js";
 *   frontend: import type { BusinessProfile } from "../../shared/types";
 *
 * This is a .d.ts file on purpose: types only, no runtime code, so it works with
 * the backend's rootDir and with Next.js without any build changes.
 *
 * Rules (see docs/PLAN.md, "Changing the shared types"):
 * - Additive changes only: add new optional fields, don't rename or remove.
 * - Change this file in its own small PR, and tell the team.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Common building blocks
// ─────────────────────────────────────────────────────────────────────────────

/** Date as "YYYY-MM-DD". */
export type ISODate = string;

export interface LatLng {
  lat: number;
  lng: number;
}

/** Where a fact came from. Every fact shown in the UI links to at least one. */
export interface Source {
  label: string; // e.g. "Texas Comptroller sales tax permits"
  url: string; // page or API URL a person can open
  kind: "open_data" | "api" | "web" | "estimate";
  retrievedAt: ISODate;
}

/**
 * A value plus its provenance. `status` tells the UI how to render it:
 * - "ok": show the value
 * - "partial": show the value with the note (e.g. "ZIP code level only")
 * - "unavailable": show the note instead (e.g. "Not public in Texas")
 */
export interface Sourced<T> {
  value: T | null;
  status: "ok" | "partial" | "unavailable";
  sources: Source[];
  note?: string;
}

/** A min–max range, used for costs and durations. */
export interface Range {
  min: number;
  max: number;
}

/** Error body for every non-2xx response. */
export interface ApiError {
  error: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Business profile (screen 1: Describe)
// ─────────────────────────────────────────────────────────────────────────────

export type BusinessType =
  | "cafe"
  | "restaurant"
  | "bar"
  | "food_truck"
  | "salon"
  | "retail"
  | "fitness"
  | "other";

export type Hours = "day" | "evening" | "late_night";

export type CustomerSegment =
  | "students"
  | "families"
  | "office_workers"
  | "tourists"
  | "nightlife"
  | "residents";

export type MustHave =
  | "parking"
  | "kitchen_hood"
  | "drive_thru"
  | "patio"
  | "ground_floor"
  | "near_transit";

export interface BusinessProfile {
  description: string; // the user's own sentence
  businessType: BusinessType;
  businessLabel: string; // human wording, e.g. "late-night taco spot"
  pricePoint: 1 | 2 | 3; // $, $$, $$$
  sqft: number;
  startupBudgetUSD: number | null;
  maxMonthlyRentUSD: number | null;
  alcohol: boolean;
  hours: Hours;
  customers: CustomerSegment[];
  mustHaves: MustHave[];
  preferredAreas: string[]; // free text, e.g. ["South Congress", "78704"]
}

/** POST /api/profile */
export interface ProfileRequest {
  description: string;
}
export interface ProfileResponse {
  profile: BusinessProfile;
  /** Things Claude had to guess, shown so the user can correct them. */
  assumptions: string[];
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Scoring (shared by areas and sites)
// ─────────────────────────────────────────────────────────────────────────────

export type Factor =
  | "daytime_workers"
  | "residents"
  | "income_fit"
  | "foot_traffic_estimate"
  | "competition_gap"
  | "safety"
  | "parking"
  | "rent_affordability"
  | "closure_rate"
  | "growth"
  | "zoning";

export interface FactorScore {
  factor: Factor;
  label: string; // "Daytime workers"
  score: number; // 0–100, higher is better for this business
  weight: number; // 0–1; weights in one FitScore sum to 1
  rawValue: string; // human-readable fact, e.g. "4,200 workers within ¼ mile"
  direction: "good" | "neutral" | "bad";
  sources: Source[];
}

export interface FitScore {
  total: number; // 0–100, weighted sum of factors (computed in code, never by Claude)
  factors: FactorScore[];
  redFlags: string[];
  summary: string; // one or two sentences written by Claude from the numbers
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Areas (screen 2: Where?)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Prepared ahead of time, one per Austin census tract, in data/areas.json.
 * Tract shapes live in frontend/public/austin-tracts.geojson, keyed by
 * GEOID (= areaId), so the API never sends geometry.
 */
export interface AreaFeatures {
  areaId: string; // census tract GEOID, e.g. "48453001310"
  name: string; // friendly name, e.g. "Bouldin / S Lamar"
  centroid: LatLng;
  population: number | null;
  medianIncomeUSD: number | null;
  medianAge: number | null;
  daytimeWorkers: number | null;
  populationGrowthPct: number | null;
  /** Crimes per 1,000 residents over the last 12 months (NIBRS categories). */
  crimePer1k: { persons: number; property: number; society: number } | null;
  closures12mo: number | null; // sales tax locations closed in the last 12 months
  openings12mo: number | null;
  complaints311Per1k: number | null;
  transitStops: number | null;
  competitorCounts: Partial<Record<BusinessType, number>>;
  avgRentPerSqftUSD: number | null; // submarket average, annual $/sq ft
}

export interface CandidateSite {
  address: string;
  location: LatLng;
  reason: "recently_vacated" | "for_lease_listing";
  lastBusiness?: string;
  vacatedOn?: ISODate;
  source: Source;
}

export interface AreaRecommendation {
  rank: number; // 1 = best
  area: AreaFeatures;
  fit: FitScore;
  candidateSites: CandidateSite[];
}

/** One tract's score for the map. */
export interface AreaScore {
  areaId: string;
  total: number;
  /** Optional, for map tooltips and the list of re-ranked areas. */
  name?: string;
  centroid?: LatLng;
  /**
   * Optional: each factor's 0–100 score for this tract (same scoring as `fit.factors`),
   * so the map can turn layers on and off and re-weight them without another request.
   */
  factors?: Partial<Record<Factor, number>>;
}

/** POST /api/areas */
export interface AreasRequest {
  profile: BusinessProfile;
  limit?: number; // default 5
}
export interface AreasResponse {
  top: AreaRecommendation[];
  /** Every tract's total score, used to color the map. */
  scores: AreaScore[];
  /** City-wide averages, so the UI can say "vs. city average". */
  cityAverage: Pick<
    AreaFeatures,
    "medianIncomeUSD" | "crimePer1k" | "complaints311Per1k" | "avgRentPerSqftUSD"
  >;
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Site report (screen 3). Each section is its own endpoint so the UI can
//    load sections in parallel and show each one as soon as it arrives.
// ─────────────────────────────────────────────────────────────────────────────

/** GET /api/site?address= : fast; geocoding + zoning. */
export interface Site {
  input: string; // what the user typed
  address: string; // normalized, e.g. "1722 S CONGRESS AVE, AUSTIN, TX 78704"
  location: LatLng;
  censusTract: string; // GEOID, same as AreaFeatures.areaId
  blockGroup: string;
  zoning: Sourced<Zoning>;
}

export interface Zoning {
  code: string; // full string, e.g. "CS-V-CO-ETOD-DBETOD-NP"
  baseZone: string; // "CS"
  baseZoneLabel: string; // "General Commercial Services"
  /** Filled only when the request includes `type`; otherwise "unknown". */
  allowsUse: "yes" | "conditional" | "no" | "unknown";
  note?: string; // e.g. "Conditional overlay: check the ordinance"
}

export type EvidenceKind =
  | "sales_tax"
  | "tabc"
  | "inspection"
  | "sign_permit"
  | "building_permit"
  | "news";

/** One business that occupied the address. */
export interface Tenancy {
  id: string; // stable within one response, used to join closure reasons
  name: string;
  businessType: BusinessType | null;
  start: ISODate | null;
  end: ISODate | null; // null = still open
  evidence: EvidenceKind[];
  alcoholRevenue: { totalUSD: number; months: number; monthlyAvgUSD: number } | null;
  sources: Source[];
}

/** GET /api/site/history?address= */
export interface SiteHistory {
  tenancies: Tenancy[]; // oldest first
  turnoverCount: number; // tenancies that ended
  avgTenureYears: number | null;
  /** Use changes from building permits, e.g. "Change of use from food prep to restaurant". */
  useChanges: { date: ISODate; description: string; source: Source }[];
  inspections: { date: ISODate; businessName: string; score: number }[];
  owner: Sourced<{ name: string; lastTransfer: ISODate | null }>;
  /** Always "unavailable" in Texas; shown so users know why. */
  salePrice: Sourced<number>;
}

export type ReasonCategory =
  | "rent_or_lease"
  | "safety"
  | "parking_access"
  | "foot_traffic"
  | "competition"
  | "construction"
  | "health_violations"
  | "owner_personal"
  | "pandemic"
  | "unknown";

export interface ClosureReason {
  category: ReasonCategory;
  whoSaid: "owner" | "news" | "customers" | "city_data";
  evidence: string; // exact quote or fact
  confidence: "stated" | "implied" | "speculation";
  source: Source;
}

/** GET /api/site/closures?address= : slow (Tavily + Claude), cached. */
export interface SiteClosures {
  /** Keyed by Tenancy.name (normalized, uppercase), so it can load before history does. */
  byBusiness: { businessName: string; reasons: ClosureReason[] }[];
  /** Closures within about ½ mile, grouped by reason. Feeds the "why places close here" chart. */
  areaPattern: { category: ReasonCategory; count: number }[];
  closuresConsidered: number;
}

export interface Competitor {
  id: string; // Google place id or our own id
  name: string;
  businessType: BusinessType;
  location: LatLng;
  distanceM: number;
  rating: number | null;
  reviewCount: number | null;
  priceLevel: 1 | 2 | 3 | 4 | null;
  openLate: boolean | null; // open after 10pm on any day
  status: "open" | "closed_permanently";
  alcoholRevenueMonthlyUSD: number | null; // liquor license holders only
  reviewThemes: {
    theme: "parking" | "safety" | "price" | "service" | "wait";
    mentions: number;
    quote?: string;
  }[];
  source: Source;
}

/** GET /api/site/competition?address=&type= */
export interface SiteCompetition {
  competitors: Competitor[]; // nearest first
  counts: { quarterMile: number; halfMile: number; mile: number };
  /** Plain-language gaps, e.g. "No café within ½ mile is open after 6pm". */
  gaps: string[];
}

export interface CrimeStats {
  unit: "block_group" | "zip"; // crime data has no coordinates
  unitId: string;
  last12mo: { persons: number; property: number; society: number };
  per1k: { persons: number; property: number; society: number } | null;
  cityPer1k: { persons: number; property: number; society: number };
  monthly: { month: string; total: number }[]; // "YYYY-MM", oldest first
}

/** GET /api/site/area?address= */
export interface AreaContext {
  demographics: Sourced<{ population: number; medianIncomeUSD: number; medianAge: number }>;
  daytimeWorkers: Sourced<number>;
  crime: Sourced<CrimeStats>;
  complaints311: Sourced<{ type: string; count: number }[]>; // last 12 months, 400 m
  codeViolations: Sourced<{ type: string; count: number }[]>; // since 2024, 400 m
  parking: Sourced<{
    zones: { type: string; timeLimit: string | null; hours: string | null }[];
    paystations: number;
    residentialPermitZone: boolean;
  }>;
  roadWork: Sourced<{ name: string; impact: string; start: ISODate; end: ISODate }[]>;
  footTraffic: Sourced<{
    level: "low" | "medium" | "high"; // our estimate, always labeled as one
    basis: string; // what the estimate was built from
    nearestCounter: { name: string; distanceM: number; dailyAvg: number } | null;
  }>;
  transitStops: Sourced<number>; // within 400 m
  rent: Sourced<{ avgPerSqftUSD: number; basis: string }>;
}

/** POST /api/site/fit */
export interface SiteFitRequest {
  profile: BusinessProfile;
  address: string;
}
export type SiteFitResponse = FitScore;

// ─────────────────────────────────────────────────────────────────────────────
// 5. Plan (screen 4: How)
// ─────────────────────────────────────────────────────────────────────────────

export interface PermitStep {
  id: string; // e.g. "sales-tax-permit"
  title: string;
  agency: "city" | "county" | "state" | "federal";
  agencyName: string; // "City of Austin Development Services"
  phase: 1 | 2 | 3 | 4; // 1 = register the business … 4 = final inspections
  feeUSD: Range | null;
  weeks: Range | null;
  /** True when `weeks` is a typical duration estimated by Claude, not stated by the agency. Show it as "about". */
  weeksEstimated?: boolean;
  dependsOn: string[]; // PermitStep ids
  documents: string[];
  plainLanguage: string; // 8th-grade reading level
  /** Present when this step is triggered by the address or profile, e.g. "Alcohol sales". */
  appliesBecause?: string;
  required: boolean;
  source: Source;
}

export interface CostLine {
  label: string; // "Rent (1,200 sq ft × $31/sq ft/yr)"
  amountUSD: Range;
  basis: string;
  kind: "data" | "estimate";
  source?: Source;
}

export interface CostEstimate {
  startup: CostLine[];
  monthly: CostLine[];
  startupTotal: Range;
  monthlyTotal: Range;
}

export interface Tip {
  title: string; // "Stay open late"
  detail: string;
  evidence: string; // "All 6 taco spots within ½ mile close by 10pm"
  source?: Source;
}

/** POST /api/plan */
export interface PlanRequest {
  profile: BusinessProfile;
  address?: string; // without one, the plan is generic for the business type
}
export interface Plan {
  permits: PermitStep[];
  costs: CostEstimate;
  timeline: { totalWeeks: Range; criticalPath: string[] }; // PermitStep ids
  tips: Tip[];
  disclaimer: string;
}
