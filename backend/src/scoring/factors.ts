// Owner: B. Computes factor scores from data. Pure functions, no I/O.
// Every factor returns null when its data is missing; weights renormalize over the rest.
import type {
  AreaContext,
  AreaFeatures,
  BusinessProfile,
  Site,
  SiteCompetition,
  SiteHistory,
  Source,
} from "../../../shared/types.js";
import { AREA_FACTOR_SOURCES, SOURCES } from "./sources.js";
import { type FactorInput, clamp, percentile, vsAverage } from "./score.js";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const usd = (n: number) => `$${fmt(n)}`;

const TYPE_NOUN: Record<string, string> = {
  cafe: "cafés",
  restaurant: "restaurants",
  bar: "bars",
  food_truck: "food trucks",
  salon: "salons",
  retail: "shops",
  fitness: "gyms",
  other: "similar businesses",
};

/** Median household income band that suits each price point. */
const INCOME_BAND: Record<1 | 2 | 3, [number, number]> = {
  1: [35_000, 95_000],
  2: [60_000, 140_000],
  3: [100_000, 250_000],
};

export function incomeFitScore(income: number, pricePoint: 1 | 2 | 3): number {
  const [lo, hi] = INCOME_BAND[pricePoint];
  if (income >= lo && income <= hi) return 90;
  const gap = income < lo ? (lo - income) / lo : (income - hi) / hi;
  return clamp(90 - gap * 150);
}

/** 0–100 for monthly rent against budget; 70+ means within budget. */
export function rentScore(perSqftYear: number, profile: BusinessProfile): { score: number; raw: string; over: number } {
  const monthly = (perSqftYear * profile.sqft) / 12;
  const raw = `$${perSqftYear.toFixed(2)}/sq ft/yr ≈ ${usd(monthly)}/month for ${fmt(profile.sqft)} sq ft`;
  const budget = profile.maxMonthlyRentUSD;
  if (!budget) return { score: clamp(100 - (perSqftYear - 15) * 2.5), raw, over: 0 };
  const over = (monthly - budget) / budget;
  const score = over <= 0 ? 70 + 30 * Math.min(1, -over) : clamp(70 - 140 * over);
  return { score, raw: `${raw} (budget ${usd(budget)})`, over };
}

// ─────────────────────────────────────────────────────────────────────────────
// Areas: scored against every other area (percentiles) and the city average.
// ─────────────────────────────────────────────────────────────────────────────

export interface AreaStats {
  workers: number[];
  population: number[];
  growth: number[];
  transit: number[];
  /** Food and drink places per tract: a proxy for how busy an area is. */
  activity: number[];
  age: number[];
  competitorsPer1k: (type: string) => number[];
  cityCrimeIndex: number;
  cityClosureRate: number;
}

const crimeIndex = (c: NonNullable<AreaFeatures["crimePer1k"]>) => c.persons * 2 + c.property;
const nums = (xs: (number | null)[]) => xs.filter((x): x is number => x !== null);

function competitorsPer1k(a: AreaFeatures, type: string): number | null {
  const n = a.competitorCounts[type as keyof typeof a.competitorCounts];
  const people = (a.population ?? 0) + (a.daytimeWorkers ?? 0);
  return n === undefined || people === 0 ? null : (n / people) * 1000;
}

const activityOf = (a: AreaFeatures) => Object.values(a.competitorCounts).reduce((s, n) => s + (n ?? 0), 0);

export function areaStats(areas: AreaFeatures[]): AreaStats {
  const withCrime = areas.filter((a) => a.crimePer1k && a.population);
  const pop = withCrime.reduce((s, a) => s + (a.population ?? 0), 0);
  const cityCrimeIndex = pop
    ? withCrime.reduce((s, a) => s + crimeIndex(a.crimePer1k!) * (a.population ?? 0), 0) / pop
    : 0;
  const closed = areas.reduce((s, a) => s + (a.closures12mo ?? 0), 0);
  const opened = areas.reduce((s, a) => s + (a.openings12mo ?? 0), 0);
  return {
    workers: nums(areas.map((a) => a.daytimeWorkers)),
    population: nums(areas.map((a) => a.population)),
    growth: nums(areas.map((a) => a.populationGrowthPct)),
    transit: nums(areas.map((a) => a.transitStops)),
    activity: areas.map(activityOf),
    age: nums(areas.map((a) => a.medianAge)),
    competitorsPer1k: (type) => nums(areas.map((a) => competitorsPer1k(a, type))),
    cityCrimeIndex,
    cityClosureRate: closed + opened ? closed / (closed + opened) : 0,
  };
}

export function areaFactors(a: AreaFeatures, stats: AreaStats, p: BusinessProfile, sample = false): FactorInput[] {
  const out: FactorInput[] = [];
  const sources = (f: keyof typeof AREA_FACTOR_SOURCES): Source[] =>
    sample ? [SOURCES.sample()] : (AREA_FACTOR_SOURCES[f]?.() ?? []);

  if (a.daytimeWorkers !== null) {
    out.push({ factor: "daytime_workers", score: percentile(a.daytimeWorkers, stats.workers), rawValue: `${fmt(a.daytimeWorkers)} people work here`, sources: sources("daytime_workers") });
  }
  if (a.population !== null) {
    out.push({ factor: "residents", score: percentile(a.population, stats.population), rawValue: `${fmt(a.population)} residents`, sources: sources("residents") });
  }
  if (a.medianIncomeUSD !== null) {
    out.push({ factor: "income_fit", score: incomeFitScore(a.medianIncomeUSD, p.pricePoint), rawValue: `Median household income ${usd(a.medianIncomeUSD)}`, sources: sources("income_fit") });
  }
  {
    // Estimate only. Busy areas have many food and drink places; student areas skew young.
    const activity = activityOf(a);
    const students = p.customers.includes("students") && a.medianAge !== null;
    const parts = [
      a.daytimeWorkers !== null ? percentile(a.daytimeWorkers, stats.workers) : null,
      a.transitStops !== null ? percentile(a.transitStops, stats.transit) : null,
      stats.activity.length ? percentile(activity, stats.activity) : null,
      students ? 100 - percentile(a.medianAge!, stats.age) : null,
    ].filter((x): x is number => x !== null);
    if (parts.length) {
      const score = parts.reduce((s, x) => s + x, 0) / parts.length;
      const basis = [
        a.daytimeWorkers !== null ? `${fmt(a.daytimeWorkers)} workers` : null,
        a.transitStops !== null ? `${a.transitStops} transit stops` : null,
        `${activity} food and drink places`,
        students ? `median age ${a.medianAge}` : null,
      ].filter(Boolean).join(", ");
      out.push({ factor: "foot_traffic_estimate", score, rawValue: `Estimate from ${basis}`, sources: [...sources("foot_traffic_estimate"), SOURCES.inspections()] });
    }
  }
  const per1k = competitorsPer1k(a, p.businessType);
  if (per1k !== null && p.businessType !== "other") {
    const count = a.competitorCounts[p.businessType] ?? 0;
    const score = 100 - percentile(per1k, stats.competitorsPer1k(p.businessType));
    out.push({ factor: "competition_gap", score, rawValue: `${count} ${TYPE_NOUN[p.businessType]} in this area`, sources: sources("competition_gap") });
  }
  if (a.crimePer1k && stats.cityCrimeIndex > 0) {
    const score = vsAverage(crimeIndex(a.crimePer1k), stats.cityCrimeIndex, true);
    out.push({
      factor: "safety",
      score,
      rawValue: `${a.crimePer1k.persons.toFixed(1)} crimes against people and ${a.crimePer1k.property.toFixed(1)} property crimes per 1,000 residents a year`,
      sources: sources("safety"),
    });
  }
  if (a.avgRentPerSqftUSD !== null) {
    const r = rentScore(a.avgRentPerSqftUSD, p);
    out.push({ factor: "rent_affordability", score: r.score, rawValue: r.raw, sources: sources("rent_affordability") });
  }
  if (a.closures12mo !== null && a.openings12mo !== null && a.closures12mo + a.openings12mo > 0) {
    const rate = a.closures12mo / (a.closures12mo + a.openings12mo);
    out.push({ factor: "closure_rate", score: vsAverage(rate, stats.cityClosureRate, true), rawValue: `${a.closures12mo} closed, ${a.openings12mo} opened in the last 12 months`, sources: sources("closure_rate") });
  }
  if (a.populationGrowthPct !== null) {
    const g = a.populationGrowthPct;
    out.push({ factor: "growth", score: percentile(g, stats.growth), rawValue: `Population ${g >= 0 ? "+" : ""}${g.toFixed(1)}% over 5 years`, sources: sources("growth") });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// One address: built from the site report sections. Any section may be null.
// ─────────────────────────────────────────────────────────────────────────────

export interface SiteInputs {
  site: Site | null;
  history: SiteHistory | null;
  area: AreaContext | null;
  competition: SiteCompetition | null;
  /** The site's tract from data/areas.json, if available, for area-level factors. */
  tract: { features: AreaFeatures; stats: AreaStats; sample: boolean } | null;
}

export function siteFactors(inp: SiteInputs, p: BusinessProfile): FactorInput[] {
  // Start from the tract-level factors, then replace them with address-level data where we have it.
  const byFactor = new Map<string, FactorInput>();
  if (inp.tract) for (const f of areaFactors(inp.tract.features, inp.tract.stats, p, inp.tract.sample)) byFactor.set(f.factor, f);
  const put = (f: FactorInput) => byFactor.set(f.factor, f);

  // Zoning
  const z = inp.site?.zoning;
  if (z?.value && z.value.allowsUse !== "unknown") {
    const allows = z.value.allowsUse;
    const score = allows === "yes" ? 100 : allows === "conditional" ? 45 : 0;
    put({
      factor: "zoning",
      score,
      rawValue: `${z.value.code} (${z.value.baseZoneLabel}): ${allows === "yes" ? "allowed" : allows === "conditional" ? "allowed with conditions" : "not allowed"}`,
      sources: z.sources,
      flag: allows === "no" ? `Zoning ${z.value.baseZone} doesn't allow this use; a rezoning would be needed.` : allows === "conditional" ? `Zoning ${z.value.baseZone} allows this use only with conditions. Check before signing a lease.` : undefined,
    });
  }

  // Demographics from the site report when the tract wasn't found
  const demo = inp.area?.demographics.value;
  if (demo && !byFactor.has("income_fit")) {
    put({ factor: "income_fit", score: incomeFitScore(demo.medianIncomeUSD, p.pricePoint), rawValue: `Median household income ${usd(demo.medianIncomeUSD)}`, sources: inp.area!.demographics.sources });
  }

  // Competition within ½ mile
  const comp = inp.competition;
  if (comp && p.businessType !== "other") {
    const n = comp.counts.halfMile;
    let score = n === 0 ? 85 : n <= 2 ? 75 : n <= 5 ? 55 : n <= 9 ? 35 : 20;
    if (comp.gaps.length) score = clamp(score + 10);
    put({
      factor: "competition_gap",
      score,
      rawValue: `${n} ${TYPE_NOUN[p.businessType]} within ½ mile${comp.gaps.length ? `; gap: ${comp.gaps[0]}` : ""}`,
      sources: comp.competitors[0] ? [comp.competitors[0].source] : [SOURCES.places()],
      flag: n >= 10 ? `${n} ${TYPE_NOUN[p.businessType]} within ½ mile: a crowded market.` : undefined,
    });
  }

  // Safety, block group or ZIP level
  const crime = inp.area?.crime;
  if (crime?.value?.per1k) {
    const c = crime.value;
    const score = vsAverage(c.per1k!.persons * 2 + c.per1k!.property, c.cityPer1k.persons * 2 + c.cityPer1k.property, true);
    put({
      factor: "safety",
      score,
      rawValue: `${c.per1k!.persons.toFixed(1)} crimes against people and ${c.per1k!.property.toFixed(1)} property crimes per 1,000 (city: ${c.cityPer1k.persons.toFixed(1)} and ${c.cityPer1k.property.toFixed(1)}), ${c.unit === "zip" ? "ZIP code" : "block group"} level`,
      sources: crime.sources,
      flag: score < 30 && p.hours !== "day" ? "Crime here is well above the city average, which matters for evening hours." : undefined,
    });
  }

  // Parking
  const parking = inp.area?.parking;
  if (parking?.value) {
    const v = parking.value;
    const parkingComplaints = (inp.area?.complaints311.value ?? [])
      .filter((c) => /parking/i.test(c.type))
      .reduce((s, c) => s + c.count, 0);
    let score = 65;
    if (v.residentialPermitZone) score -= 20;
    if (v.paystations > 0) score -= 5; // paid parking exists: available, but costs customers
    if (parkingComplaints > 100) score -= 20;
    else if (parkingComplaints > 30) score -= 10;
    const parts = [
      v.paystations ? `${v.paystations} pay stations nearby` : "no paid parking nearby",
      v.residentialPermitZone ? "residential permit zone" : null,
      parkingComplaints ? `${parkingComplaints} parking complaints to 311 last year` : null,
    ].filter(Boolean);
    put({
      factor: "parking",
      score: clamp(score),
      rawValue: parts.join(", "),
      sources: parking.sources,
      flag: score < 40 && p.mustHaves.includes("parking") ? "Parking looks difficult here, and you listed it as a must-have." : undefined,
    });
  }

  // Foot traffic estimate
  const foot = inp.area?.footTraffic;
  if (foot?.value) {
    const score = { low: 30, medium: 60, high: 85 }[foot.value.level];
    put({ factor: "foot_traffic_estimate", score, rawValue: `Estimated ${foot.value.level}: ${foot.value.basis}`, sources: foot.sources });
  }

  // How long businesses last at this address
  const h = inp.history;
  if (h && h.tenancies.length) {
    const tenure = h.avgTenureYears;
    const score = tenure === null ? 60 : tenure >= 5 ? 85 : tenure >= 3 ? 65 : tenure >= 1.5 ? 45 : 25;
    put({
      factor: "closure_rate",
      score,
      rawValue: `${h.tenancies.length} businesses here on record, ${h.turnoverCount} closed${tenure !== null ? `; they lasted ${tenure.toFixed(1)} years on average` : ""}`,
      sources: h.tenancies.flatMap((t) => t.sources).slice(0, 3),
      flag: tenure !== null && tenure < 2 && h.turnoverCount >= 2 ? `High turnover: ${h.turnoverCount} businesses closed here, lasting ${tenure.toFixed(1)} years on average.` : undefined,
    });
  }

  // Rent
  const rent = inp.area?.rent;
  if (rent?.value) {
    const r = rentScore(rent.value.avgPerSqftUSD, p);
    put({
      factor: "rent_affordability",
      score: r.score,
      rawValue: `${r.raw}; ${rent.value.basis}`,
      sources: rent.sources,
      flag: r.over > 0.2 ? `Typical rent here is about ${Math.round(r.over * 100)}% over your budget.` : undefined,
    });
  }

  return [...byFactor.values()];
}
