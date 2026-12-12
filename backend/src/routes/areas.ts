// Owner: B. POST /api/areas: rank every Austin tract for this business.
// Also holds POST /api/site/fit (handler in fit.ts), since it uses the same scoring weights.
import { Router } from "express";
import type { AreaFeatures, AreaRecommendation, AreasResponse, BusinessProfile, FitScore } from "../../../shared/types.js";
import { askStructured, withFallback } from "../ai/claude.js";
import { readProfile } from "../ai/request.js";
import { SummariesOutput } from "../ai/schemas.js";
import { handle } from "../lib/http.js";
import { loadAreas, loadCandidateSites } from "../scoring/data.js";
import { areaFactors, areaStats } from "../scoring/factors.js";
import { combine, templateSummary } from "../scoring/score.js";
import { fitHandler } from "./fit.js";

export const areasRouter = Router();

const SUMMARY_SYSTEM = `You write one or two short sentences per area explaining why it does or doesn't suit someone's planned business in Austin.
Use only the facts given. Mention the strongest reason first and one caution if there is a weak factor. Plain language, no jargon, no hype, no numbers that aren't in the facts.`;

async function summarize(profile: BusinessProfile, ranked: { area: AreaFeatures; fit: Omit<FitScore, "summary"> }[]) {
  const facts = ranked.map(({ area, fit }) => ({
    id: area.areaId,
    name: area.name,
    score: fit.total,
    factors: fit.factors.map((f) => `${f.label}: ${f.score}/100 (${f.rawValue})`),
  }));
  const prompt = `Business: ${profile.businessLabel} (${profile.businessType}, price point ${"$".repeat(profile.pricePoint)}, ${profile.hours.replace("_", " ")} hours).\n\nAreas:\n${JSON.stringify(facts, null, 1)}\n\nReturn one summary per area id.`;
  return withFallback(
    async () => {
      const out = await askStructured({ task: "area-summaries", schema: SummariesOutput, system: SUMMARY_SYSTEM, prompt, effort: "low", maxTokens: 4000 });
      return new Map(out.summaries.map((s) => [s.id, s.summary]));
    },
    () => new Map<string, string>(),
  );
}

function cityAverage(areas: AreaFeatures[]): AreasResponse["cityAverage"] {
  const weighted = (pick: (a: AreaFeatures) => number | null) => {
    let sum = 0;
    let weight = 0;
    for (const a of areas) {
      const v = pick(a);
      const w = a.population ?? 0;
      if (v !== null && w > 0) {
        sum += v * w;
        weight += w;
      }
    }
    return weight ? sum / weight : null;
  };
  const persons = weighted((a) => a.crimePer1k?.persons ?? null);
  const property = weighted((a) => a.crimePer1k?.property ?? null);
  const society = weighted((a) => a.crimePer1k?.society ?? null);
  const round = (n: number | null, d = 1) => (n === null ? null : Number(n.toFixed(d)));
  return {
    medianIncomeUSD: round(weighted((a) => a.medianIncomeUSD), 0),
    crimePer1k: persons !== null && property !== null && society !== null ? { persons: round(persons)!, property: round(property)!, society: round(society)! } : null,
    complaints311Per1k: round(weighted((a) => a.complaints311Per1k)),
    avgRentPerSqftUSD: round(weighted((a) => a.avgRentPerSqftUSD), 2),
  };
}

areasRouter.post(
  "/areas",
  handle(async (req, res) => {
    const profile = readProfile(req);
    const limit = Math.min(20, Math.max(1, Number(req.body?.limit) || 5));

    const { areas, sample } = await loadAreas();
    const stats = areaStats(areas);
    const scored = areas
      .map((area) => ({ area, fit: combine(profile, areaFactors(area, stats, profile, sample)) }))
      .sort((a, b) => b.fit.total - a.fit.total);

    const top = scored.slice(0, limit);
    const [summaries, candidates] = await Promise.all([summarize(profile, top), loadCandidateSites()]);

    const recommendations: AreaRecommendation[] = top.map(({ area, fit }, i) => ({
      rank: i + 1,
      area,
      fit: { ...fit, summary: summaries.get(area.areaId) ?? templateSummary(fit) },
      candidateSites: candidates[area.areaId] ?? [],
    }));

    const body: AreasResponse = {
      top: recommendations,
      scores: scored.map(({ area, fit }) => ({
        areaId: area.areaId,
        total: fit.total,
        name: area.name,
        centroid: area.centroid,
        factors: Object.fromEntries(fit.factors.map((f) => [f.factor, f.score])),
      })),
      cityAverage: cityAverage(areas),
    };
    if (sample) res.setHeader("X-Sample-Data", "area-features");
    res.json(body);
  }),
);

// POST /api/site/fit  SiteFitRequest → SiteFitResponse
areasRouter.post("/site/fit", fitHandler);
