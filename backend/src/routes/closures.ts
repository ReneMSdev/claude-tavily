// Owner: B. GET /api/site/closures?address=: why businesses here and nearby closed.
// Tavily finds local news coverage; Claude pulls out reasons with exact quotes;
// code drops any quote it can't find in the source page.
import { Router } from "express";
import type { ClosureReason, ReasonCategory, SiteClosures, SiteHistory, Source } from "../../../shared/types.js";
import { AiUnavailable, askStructured } from "../ai/claude.js";
import { AreaClosuresOutput, ClosureReasonsOutput } from "../ai/schemas.js";
import { NEWS_DOMAINS, type WebPage, webExtract, webSearch } from "../ai/tavily.js";
import { DAY_MS, cached } from "../lib/cache.js";
import { HttpError, handle, requireQuery, tryGetInternal } from "../lib/http.js";

export const closuresRouter = Router();

const MAX_BUSINESSES = 4;
const PAGES_PER_BUSINESS = 3;

const SYSTEM = `You read local news pages and find why specific businesses closed.

Rules:
- Use only the pages provided. Every reason must quote the page word for word (under 40 words) and give that page's URL.
- whoSaid: "owner" if the owner or staff said it, "news" if the reporter stated it, "customers" if it comes from customers or reviews.
- confidence: "stated" if the page says it directly, "implied" if it's strongly suggested, "speculation" if it's a guess by someone.
- Categories: rent_or_lease (rent increase, lease not renewed, landlord, sale of building), safety, parking_access, foot_traffic (slow sales, not enough customers), competition, construction (road or building work), health_violations, owner_personal (retirement, family, health, burnout, moving), pandemic, unknown.
- If the pages aren't about that business at that address, set foundCoverage false and return no reasons. Don't guess.`;

const AREA_SYSTEM = `You read local news pages and list businesses near a given street in Austin that closed, with the reasons given.
Same rules: only the pages provided, word-for-word quotes under 40 words, the page's URL for each reason. Skip businesses that are far from the street or still open. Return an empty list if there are none.`;

const normalize = (s: string) =>
  s.toLowerCase().replace(/[‘’“”]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/** Keep a reason only if its URL is one we gave Claude and its quote appears on that page. */
function verify(reasons: { category: ReasonCategory; whoSaid: ClosureReason["whoSaid"]; evidence: string; confidence: ClosureReason["confidence"]; sourceUrl: string }[], pages: Map<string, WebPage>): ClosureReason[] {
  const today = new Date().toISOString().slice(0, 10);
  return reasons.flatMap((r) => {
    const page = pages.get(r.sourceUrl);
    if (!page) return [];
    const quote = normalize(r.evidence);
    const probe = quote.split(" ").slice(0, 8).join(" ");
    if (probe.length < 10 || !normalize(page.text).includes(probe)) return [];
    const source: Source = { label: page.title, url: page.url, kind: "web", retrievedAt: today };
    return [{ category: r.category, whoSaid: r.whoSaid, evidence: r.evidence, confidence: r.confidence, source }];
  });
}

/** Reasons we can state from city data alone: failed inspections near the end. */
function cityDataReasons(history: SiteHistory, name: string): ClosureReason[] {
  const inspections = history.inspections.filter((i) => i.businessName.toUpperCase() === name).sort((a, b) => a.date.localeCompare(b.date));
  const last = inspections.at(-1);
  if (!last || last.score >= 70) return [];
  return [
    {
      category: "health_violations",
      whoSaid: "city_data",
      evidence: `Last health inspection score: ${last.score}/100 on ${last.date} (below 70 fails).`,
      confidence: "implied",
      source: { label: "Austin food establishment inspection scores", url: "https://data.austintexas.gov/d/ecmv-9xxi", kind: "open_data", retrievedAt: new Date().toISOString().slice(0, 10) },
    },
  ];
}

/** "1500 S LAMAR BLVD, AUSTIN, TX" → "S Lamar Blvd" */
function streetOf(address: string): string {
  const first = address.split(",")[0] ?? address;
  return first.replace(/^\s*\d+[a-z]?\s+/i, "").replace(/\b(STE|SUITE|UNIT|#)\b.*$/i, "").trim();
}

async function findClosures(address: string): Promise<SiteClosures> {
  const history = await tryGetInternal<SiteHistory>(`/api/site/history?address=${encodeURIComponent(address)}`);
  const street = streetOf(address);

  const closed = (history?.tenancies ?? [])
    .filter((t) => t.end !== null)
    .sort((a, b) => (b.end ?? "").localeCompare(a.end ?? ""))
    .slice(0, MAX_BUSINESSES);

  // 1. Find coverage for each closed business, plus closures along the street.
  const [perBusiness, areaHits] = await Promise.all([
    Promise.all(
      closed.map(async (t) => {
        const hits = await webSearch(`"${t.name}" Austin ${street} closing closed`, { domains: NEWS_DOMAINS, maxResults: 5 });
        return { tenancy: t, urls: hits.slice(0, PAGES_PER_BUSINESS).map((h) => h.url) };
      }),
    ),
    webSearch(`restaurants bars shops closing ${street} Austin`, { domains: NEWS_DOMAINS, maxResults: 6 }),
  ]);

  // 2. Read the pages once.
  const allUrls = [...perBusiness.flatMap((b) => b.urls), ...areaHits.slice(0, 4).map((h) => h.url)];
  const pages = new Map((await webExtract(allUrls)).map((p) => [p.url, p]));
  const pageBlock = (urls: string[]) =>
    urls
      .map((u) => pages.get(u))
      .filter((p): p is WebPage => !!p)
      .map((p) => `<page url="${p.url}" title="${p.title.replace(/"/g, "'")}">\n${p.text}\n</page>`)
      .join("\n\n");

  // 3. Reasons for the businesses at this address.
  const byBusiness: SiteClosures["byBusiness"] = [];
  const businessPages = pageBlock(perBusiness.flatMap((b) => b.urls));
  let extracted = new Map<string, ClosureReason[]>();
  if (closed.length && businessPages) {
    const out = await askStructured({
      task: "closure-reasons",
      schema: ClosureReasonsOutput,
      system: SYSTEM,
      prompt: `Address: ${address}\nBusinesses that closed here: ${closed.map((t) => `${t.name} (closed ${t.end})`).join("; ")}\n\n${businessPages}`,
      effort: "low",
      maxTokens: 6000,
    });
    extracted = new Map(out.businesses.map((b) => [b.businessName.toUpperCase(), b.foundCoverage ? verify(b.reasons, pages) : []]));
  }
  for (const t of closed) {
    const name = t.name.toUpperCase();
    const reasons = [...(extracted.get(name) ?? []), ...(history ? cityDataReasons(history, name) : [])];
    byBusiness.push({ businessName: name, reasons });
  }

  // 4. The pattern along the street.
  const counts = new Map<ReasonCategory, number>();
  let considered = 0;
  const areaPages = pageBlock(areaHits.slice(0, 4).map((h) => h.url));
  const areaReasonSets: ReasonCategory[][] = byBusiness.map((b) => b.reasons.map((r) => r.category));
  if (areaPages) {
    const out = await askStructured({
      task: "area-closures",
      schema: AreaClosuresOutput,
      system: AREA_SYSTEM,
      prompt: `Street: ${street}, Austin, TX\n\n${areaPages}`,
      effort: "low",
      maxTokens: 6000,
    });
    const known = new Set(byBusiness.map((b) => b.businessName));
    for (const c of out.closures) {
      if (known.has(c.businessName.toUpperCase())) continue; // already counted above
      areaReasonSets.push(verify(c.reasons, pages).map((r) => r.category));
    }
  }
  for (const cats of areaReasonSets) {
    considered++;
    const unique = new Set(cats.length ? cats : (["unknown"] as ReasonCategory[]));
    for (const c of unique) counts.set(c, (counts.get(c) ?? 0) + 1);
  }

  return {
    byBusiness,
    areaPattern: [...counts.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
    closuresConsidered: considered,
  };
}

closuresRouter.get(
  "/api/site/closures",
  handle(async (req, res) => {
    const address = requireQuery(req, "address");
    try {
      const body: SiteClosures = await cached("closures", address.toUpperCase(), () => findClosures(address), 7 * DAY_MS);
      res.json(body);
    } catch (err) {
      if (err instanceof AiUnavailable) throw new HttpError(503, `Closure research is unavailable: ${err.message}`);
      throw err;
    }
  }),
);
