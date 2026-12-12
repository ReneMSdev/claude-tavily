// Owner: B. POST /api/plan: permits, costs, timeline and tips.
//
// Permits come from data/permits/<type>.json. If that file is missing, it's built
// once from official sites (Tavily + Claude) and saved so the team can review it.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import type {
  BusinessProfile,
  BusinessType,
  CostEstimate,
  CostLine,
  PermitStep,
  Plan,
  Range,
  Source,
  Tip,
} from "../../../shared/types.js";
import { AiUnavailable, askStructured, withFallback } from "../ai/claude.js";
import { readAddress, readProfile } from "../ai/request.js";
import { CostEstimatesOutput, PermitsOutput, TipsOutput, WeekEstimatesOutput } from "../ai/schemas.js";
import { OFFICIAL_DOMAINS, webExtract, webSearch } from "../ai/tavily.js";
import { HttpError, handle } from "../lib/http.js";
import { loadRent, permitsPath } from "../scoring/data.js";
import type { SiteInputs } from "../scoring/factors.js";
import { loadSiteInputs } from "../scoring/site-inputs.js";

export const planRouter = Router();

type OnlyIf = "always" | "alcohol" | "food" | "signage" | "change_of_use" | "construction" | "music";
type CatalogStep = PermitStep & { onlyIf: OnlyIf };
interface PermitCatalog {
  businessType: BusinessType;
  generatedAt: string;
  reviewed: boolean; // set to true by hand after a person checks the file
  /** True once missing durations have been filled with typical estimates. */
  weeksFilled?: boolean;
  steps: CatalogStep[];
}

const FOOD_TYPES: BusinessType[] = ["cafe", "restaurant", "bar", "food_truck"];
const today = () => new Date().toISOString().slice(0, 10);
const DISCLAIMER =
  "This plan is a starting point built from public sources and estimates. Fees, steps and timelines change; confirm each one with the agency before you apply or sign a lease.";

// ─────────────────────────────────────────────────────────────────────────────
// Permit catalog
// ─────────────────────────────────────────────────────────────────────────────

const PERMITS_SYSTEM = `You list the permits, licenses and registrations needed to open a business in Austin, Texas (City of Austin, Travis County, State of Texas, federal).

Rules:
- Use only the official pages provided. Every step needs a sourceUrl from those pages.
- Fees and timelines: only when a page states them; otherwise null. Don't estimate.
- Include steps that apply only sometimes, and set onlyIf: "alcohol" (TABC permits), "food" (food handling, health permits), "signage", "change_of_use" (certificate of occupancy when the space was used differently before), "construction" (building permits for remodeling), "music" (sound permits), otherwise "always".
- dependsOn lists the ids of steps that must be done first.
- plainLanguage explains the step to a first-time business owner at an 8th-grade reading level.`;

async function buildCatalog(type: BusinessType): Promise<PermitCatalog> {
  const label = type.replace("_", " ");
  const queries = [
    `how to open a ${label} in Austin Texas permits licenses`,
    `Austin ${label} health permit certificate of occupancy`,
    `Texas sales and use tax permit assumed name certificate Travis County`,
    ...(FOOD_TYPES.includes(type) ? ["TABC mixed beverage beer wine permit application Texas"] : []),
  ];
  const hits = (await Promise.all(queries.map((q) => webSearch(q, { domains: OFFICIAL_DOMAINS, maxResults: 5 })))).flat();
  const urls = [...new Set(hits.map((h) => h.url))].slice(0, 12);
  const pages = await webExtract(urls, 5000);
  if (pages.length === 0) throw new HttpError(502, "Couldn't read any official permit pages.");

  const out = await askStructured({
    task: "permits",
    schema: PermitsOutput,
    system: PERMITS_SYSTEM,
    prompt: `Business type: ${label}\n\n${pages.map((p) => `<page url="${p.url}" title="${p.title.replace(/"/g, "'")}">\n${p.text}\n</page>`).join("\n\n")}`,
    effort: "medium",
    maxTokens: 12000,
  });

  const byUrl = new Map(pages.map((p) => [p.url, p]));
  const steps = out.steps.filter((s) => byUrl.has(s.sourceUrl));
  const ids = new Set(steps.map((s) => s.id));
  const range = (min: number | null, max: number | null): Range | null =>
    min === null && max === null ? null : { min: min ?? max!, max: max ?? min! };

  return {
    businessType: type,
    generatedAt: today(),
    reviewed: false,
    steps: steps.map((s) => ({
      id: s.id,
      title: s.title,
      agency: s.agency,
      agencyName: s.agencyName,
      phase: Math.min(4, Math.max(1, Math.round(s.phase))) as PermitStep["phase"],
      feeUSD: range(s.feeMinUSD, s.feeMaxUSD),
      weeks: range(s.weeksMin, s.weeksMax),
      dependsOn: s.dependsOn.filter((d) => ids.has(d) && d !== s.id),
      documents: s.documents,
      plainLanguage: s.plainLanguage,
      required: s.onlyIf === "always",
      onlyIf: s.onlyIf,
      source: { label: byUrl.get(s.sourceUrl)!.title, url: s.sourceUrl, kind: "web", retrievedAt: today() } satisfies Source,
    })),
  };
}

const WEEKS_SYSTEM = `You estimate typical processing times for business permits and registrations in Austin, Texas.
For each step, give the usual range in weeks from applying to having it, as a first-time owner would experience it. Use 0 for things done online the same day.
Return null for both numbers if you don't have a reasonable basis. These are shown to users as estimates.`;

/**
 * Official pages rarely state processing times. Fill the missing ones once with
 * typical estimates (marked weeksEstimated), and save them in the catalog file.
 */
async function fillWeekEstimates(catalog: PermitCatalog): Promise<PermitCatalog> {
  if (catalog.weeksFilled || catalog.steps.every((s) => s.weeks)) return catalog;
  const missing = catalog.steps.filter((s) => !s.weeks);
  const out = await withFallback(
    () =>
      askStructured({
        task: "permit-weeks",
        schema: WeekEstimatesOutput,
        system: WEEKS_SYSTEM,
        prompt: missing.map((s) => `- id: ${s.id} | ${s.title} | ${s.agencyName}`).join("\n"),
        effort: "low",
        maxTokens: 3000,
      }),
    () => null,
  );
  if (!out) return catalog; // AI unavailable: keep unknowns, try again next time
  const byId = new Map(out.estimates.map((e) => [e.id, e]));
  const filled: PermitCatalog = {
    ...catalog,
    weeksFilled: true,
    steps: catalog.steps.map((s) => {
      const e = byId.get(s.id);
      if (s.weeks || !e || (e.weeksMin === null && e.weeksMax === null)) return s;
      const lo = Math.max(0, e.weeksMin ?? e.weeksMax!);
      const hi = Math.max(lo, e.weeksMax ?? lo);
      return { ...s, weeks: { min: lo, max: hi }, weeksEstimated: true };
    }),
  };
  await writeFile(permitsPath(catalog.businessType), JSON.stringify(filled, null, 2));
  return filled;
}

const building = new Map<BusinessType, Promise<PermitCatalog>>();
async function getCatalog(type: BusinessType): Promise<PermitCatalog> {
  try {
    const saved = JSON.parse(await readFile(permitsPath(type), "utf8")) as PermitCatalog;
    return await fillWeekEstimates(saved);
  } catch (err) {
    if (!(err instanceof SyntaxError) && (err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    // Not built yet. Build once, even if several requests arrive together.
  }
  let pending = building.get(type);
  if (!pending) {
    pending = buildCatalog(type).then(async (catalog) => {
      await mkdir(path.dirname(permitsPath(type)), { recursive: true });
      await writeFile(permitsPath(type), JSON.stringify(catalog, null, 2));
      console.log(`Saved data/permits/${type}.json. Review it and set "reviewed": true.`);
      return fillWeekEstimates(catalog);
    });
    building.set(type, pending);
    pending.catch(() => building.delete(type));
  }
  return pending;
}

/** Pick the steps that apply to this profile and address, and say why. */
function selectSteps(catalog: PermitCatalog, p: BusinessProfile, site: SiteInputs | null): PermitStep[] {
  const last = site?.history?.tenancies.at(-1);
  const useChanged = !site?.history || !last || last.businessType !== p.businessType;
  const why: Record<OnlyIf, string | null> = {
    always: null,
    alcohol: p.alcohol ? "You plan to sell alcohol" : null,
    food: FOOD_TYPES.includes(p.businessType) ? "You'll prepare or serve food or drinks" : null,
    signage: "If you put up an outdoor sign",
    change_of_use: useChanged
      ? last
        ? `The last business here (${last.name}) was a different kind of business`
        : "The space's previous use isn't known; check whether it matches yours"
      : null,
    construction: "If you remodel the space",
    music: p.businessType === "bar" || p.hours === "late_night" ? "If you'll have live or amplified music" : null,
  };
  const steps: PermitStep[] = catalog.steps
    .filter((s) => s.onlyIf === "always" || why[s.onlyIf] !== null)
    // A BYOB permit is for places that don't sell alcohol; drop it when the owner will sell.
    .filter((s) => !(p.alcohol && /\bBYOB\b|bring your own/i.test(`${s.id} ${s.title}`)))
    .map(({ onlyIf, ...s }) => (onlyIf === "always" ? s : { ...s, appliesBecause: why[onlyIf]! }));

  const zoning = site?.site?.zoning;
  if (zoning?.value && (zoning.value.allowsUse === "no" || zoning.value.allowsUse === "conditional")) {
    steps.unshift({
      id: "zoning-approval",
      title: zoning.value.allowsUse === "no" ? "Rezoning" : "Conditional use approval",
      agency: "city",
      agencyName: "City of Austin Planning Department",
      phase: 2,
      feeUSD: null,
      weeks: null,
      dependsOn: [],
      documents: [],
      plainLanguage:
        zoning.value.allowsUse === "no"
          ? `This address is zoned ${zoning.value.code}, which doesn't allow this kind of business. Changing it takes a public process and can take months, so many owners pick another space.`
          : `This address is zoned ${zoning.value.code}. Your business is allowed only with the city's approval. Ask the city before you sign a lease.`,
      appliesBecause: `Zoning ${zoning.value.baseZone}`,
      required: true,
      source: zoning.sources[0] ?? { label: "Austin zoning", url: "https://data.austintexas.gov/d/nbzi-qabm", kind: "open_data", retrievedAt: today() },
    });
  }
  // Drop links to steps that didn't make the cut.
  const kept = new Set(steps.map((s) => s.id));
  return steps.map((s) => ({ ...s, dependsOn: s.dependsOn.filter((d) => kept.has(d)) }));
}

/** Longest path through the dependency graph, using each step's weeks. */
function timeline(steps: PermitStep[]): Plan["timeline"] {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const memo = new Map<string, { min: number; max: number; path: string[] }>();
  const visit = (id: string, seen: Set<string>): { min: number; max: number; path: string[] } => {
    const hit = memo.get(id);
    if (hit) return hit;
    const s = byId.get(id)!;
    let best = { min: 0, max: 0, path: [] as string[] };
    for (const d of s.dependsOn) {
      if (!byId.has(d) || seen.has(d)) continue;
      const r = visit(d, new Set([...seen, d]));
      if (r.max > best.max) best = r;
    }
    const own = s.weeks ?? { min: 0, max: 0 };
    const result = { min: best.min + own.min, max: best.max + own.max, path: [...best.path, id] };
    memo.set(id, result);
    return result;
  };
  let longest = { min: 0, max: 0, path: [] as string[] };
  for (const s of steps) {
    const r = visit(s.id, new Set([s.id]));
    if (r.max > longest.max) longest = r;
  }
  return { totalWeeks: { min: Math.round(longest.min), max: Math.round(longest.max) }, criticalPath: longest.path };
}

// ─────────────────────────────────────────────────────────────────────────────
// Costs
// ─────────────────────────────────────────────────────────────────────────────

const COST_SYSTEM = `You estimate opening and monthly costs for an independent, single-location small business in Austin, Texas, as ranges in US dollars.
Rent and permit fees are calculated separately; don't include them.
Startup lines: build-out, equipment, furniture and fixtures, initial inventory, legal and accounting, opening marketing. Monthly lines: payroll, utilities, insurance, supplies and inventory, marketing, software and fees.

Scale everything to the stated square footage and service style. Start by deciding the size of the operation (seats or stations, staff on payroll, typical monthly revenue for a business this size in Austin), and keep every line consistent with it:
- payroll = the staff count you assumed × Austin wages for those roles; say the headcount in its basis
- supplies and inventory track monthly revenue (for food businesses, food and drink costs are usually about 28–35% of sales)
- monthly costs together, plus rent, should be plausible for that revenue
Give a one-line basis for each line. Leave out lines that don't apply.`;

async function buildCosts(p: BusinessProfile, steps: PermitStep[], site: SiteInputs | null): Promise<CostEstimate> {
  const startup: CostLine[] = [];
  const monthly: CostLine[] = [];

  // Rent: the site's rent if known, else the citywide broker range.
  const siteRent = site?.area?.rent;
  const rentData = await loadRent();
  let perSqft: Range | null = null;
  let rentBasis = "";
  let rentSource: Source | undefined;
  if (siteRent?.value) {
    perSqft = { min: siteRent.value.avgPerSqftUSD, max: siteRent.value.avgPerSqftUSD };
    rentBasis = siteRent.value.basis;
    rentSource = siteRent.sources[0];
  } else if (rentData) {
    perSqft = { min: rentData.citywide.minPerSqftUSD, max: rentData.citywide.maxPerSqftUSD };
    rentBasis = rentData.citywide.basis;
    rentSource = rentData.citywide.sources[0];
  }
  if (perSqft) {
    const rent = { min: Math.round((perSqft.min * p.sqft) / 12), max: Math.round((perSqft.max * p.sqft) / 12) };
    const rate = perSqft.min === perSqft.max ? `$${perSqft.min.toFixed(2)}` : `$${perSqft.min.toFixed(2)}–${perSqft.max.toFixed(2)}`;
    monthly.push({ label: `Rent (${p.sqft.toLocaleString("en-US")} sq ft × ${rate}/sq ft/yr)`, amountUSD: rent, basis: rentBasis, kind: "data", source: rentSource });
    startup.push({ label: "Security deposit (about 2 months' rent)", amountUSD: { min: rent.min * 2, max: rent.max * 2 }, basis: "Typical for commercial leases; varies by landlord", kind: "estimate" });
  }

  // Permit fees we have numbers for.
  const withFee = steps.filter((s) => s.feeUSD);
  if (withFee.length) {
    startup.push({
      label: "Permit and license fees",
      amountUSD: { min: withFee.reduce((t, s) => t + s.feeUSD!.min, 0), max: withFee.reduce((t, s) => t + s.feeUSD!.max, 0) },
      basis: `Sum of published fees for ${withFee.length} of ${steps.length} steps; the rest don't list a fee`,
      kind: "data",
      source: withFee[0]!.source,
    });
  }

  // Everything else is an estimate from Claude.
  await withFallback(
    async () => {
      const out = await askStructured({
        task: "costs",
        schema: CostEstimatesOutput,
        system: COST_SYSTEM,
        prompt: `Business: ${p.businessLabel} (${p.businessType}), ${p.sqft} sq ft, price point ${"$".repeat(p.pricePoint)}, ${p.hours.replace("_", " ")} hours, alcohol: ${p.alcohol ? "yes" : "no"}.${p.startupBudgetUSD ? ` Owner's startup budget: $${p.startupBudgetUSD}.` : ""}`,
        effort: "medium",
        maxTokens: 4000,
      });
      const line = (l: { label: string; minUSD: number; maxUSD: number; basis: string }): CostLine => ({
        label: l.label,
        amountUSD: { min: Math.round(Math.min(l.minUSD, l.maxUSD)), max: Math.round(Math.max(l.minUSD, l.maxUSD)) },
        basis: l.basis,
        kind: "estimate",
      });
      startup.push(...out.startup.map(line));
      monthly.push(...out.monthly.map(line));
    },
    () => undefined,
  );

  const total = (lines: CostLine[]): Range => ({
    min: lines.reduce((t, l) => t + l.amountUSD.min, 0),
    max: lines.reduce((t, l) => t + l.amountUSD.max, 0),
  });
  return { startup, monthly, startupTotal: total(startup), monthlyTotal: total(monthly) };
}

// ─────────────────────────────────────────────────────────────────────────────
// Tips
// ─────────────────────────────────────────────────────────────────────────────

const TIPS_SYSTEM = `You give 3 to 5 specific, practical tips for standing out with a planned business at an Austin location.
Every tip must rest on a specific fact from the input, quoted in "evidence". No generic advice ("provide great service"). Plain language.`;

function siteFacts(site: SiteInputs | null): string[] {
  if (!site) return [];
  const facts: string[] = [];
  const c = site.competition;
  if (c) {
    facts.push(`Competitors within ½ mile: ${c.counts.halfMile}; within 1 mile: ${c.counts.mile}.`);
    facts.push(...c.gaps.map((g) => `Gap: ${g}`));
    for (const x of c.competitors.slice(0, 6)) {
      facts.push(`${x.name}: ${Math.round(x.distanceM)} m away, rating ${x.rating ?? "n/a"} (${x.reviewCount ?? 0} reviews), ${x.openLate ? "open late" : "closes early"}${x.reviewThemes.length ? `, reviews mention ${x.reviewThemes.map((t) => `${t.theme} (${t.mentions})`).join(", ")}` : ""}.`);
    }
  }
  const h = site.history;
  if (h?.tenancies.length) facts.push(`Past businesses here: ${h.tenancies.map((t) => `${t.name} ${t.start ?? "?"}–${t.end ?? "now"}`).join("; ")}.`);
  const a = site.area;
  if (a?.footTraffic.value) facts.push(`Foot traffic estimate: ${a.footTraffic.value.level} (${a.footTraffic.value.basis}).`);
  if (a?.complaints311.value?.length) facts.push(`Top 311 complaints nearby: ${a.complaints311.value.slice(0, 3).map((x) => `${x.type} (${x.count})`).join(", ")}.`);
  return facts;
}

async function buildTips(p: BusinessProfile, site: SiteInputs | null): Promise<Tip[]> {
  const facts = siteFacts(site);
  const fallback = (): Tip[] =>
    (site?.competition?.gaps ?? []).map((g) => ({ title: "Fill the gap", detail: g, evidence: g, source: site?.competition?.competitors[0]?.source }));
  if (facts.length === 0) return fallback();
  return withFallback(
    async () => {
      const out = await askStructured({
        task: "tips",
        schema: TipsOutput,
        system: TIPS_SYSTEM,
        prompt: `Business: ${p.businessLabel} (${p.businessType}), price point ${"$".repeat(p.pricePoint)}, ${p.hours.replace("_", " ")} hours, customers: ${p.customers.join(", ") || "not specified"}.\n\nFacts:\n${facts.map((f) => `- ${f}`).join("\n")}`,
        effort: "medium",
        maxTokens: 3000,
      });
      return out.tips.slice(0, 5);
    },
    fallback,
  );
}

// ─────────────────────────────────────────────────────────────────────────────

planRouter.post(
  "/plan",
  handle(async (req, res) => {
    const profile = readProfile(req);
    const address = readAddress(req, false);

    const [catalog, site] = await Promise.all([
      getCatalog(profile.businessType).catch((err) => {
        if (err instanceof AiUnavailable) throw new HttpError(503, `Can't build the permit list right now: ${err.message}`);
        throw err;
      }),
      address ? loadSiteInputs(address, profile) : Promise.resolve(null),
    ]);

    const permits = selectSteps(catalog, profile, site);
    const [costs, tips] = await Promise.all([buildCosts(profile, permits, site), buildTips(profile, site)]);
    const body: Plan = { permits, costs, timeline: timeline(permits), tips, disclaimer: DISCLAIMER };
    if (!catalog.reviewed) res.setHeader("X-Permits-Reviewed", "false");
    res.json(body);
  }),
);
