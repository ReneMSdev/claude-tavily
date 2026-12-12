// Owner: B. POST /api/site/fit: score one address for this business.
import { Router } from "express";
import type { BusinessProfile, FitScore, SiteFitResponse } from "../../../shared/types.js";
import { askStructured, withFallback } from "../ai/claude.js";
import { readAddress, readProfile } from "../ai/request.js";
import { SummariesOutput } from "../ai/schemas.js";
import { HttpError, handle } from "../lib/http.js";
import { loadSiteInputs } from "../scoring/site-inputs.js";
import { siteFactors } from "../scoring/factors.js";
import { combine, templateSummary } from "../scoring/score.js";

export const fitRouter = Router();

const SYSTEM = `You write a two-sentence verdict on whether an address suits someone's planned business in Austin.
Use only the facts given. Lead with the overall verdict and the strongest reason, then the most important caution. Plain language; no numbers that aren't in the facts.`;

export async function scoreSite(address: string, profile: BusinessProfile): Promise<FitScore> {
  const inputs = await loadSiteInputs(address, profile);
  const factors = siteFactors(inputs, profile);
  if (factors.length === 0) throw new HttpError(502, "No site data is available for this address yet.");
  const fit = combine(profile, factors);

  const prompt = `Business: ${profile.businessLabel} (${profile.businessType}).\nAddress: ${inputs.site?.address ?? address}\nOverall fit: ${fit.total}/100\nFactors:\n${fit.factors
    .map((f) => `- ${f.label}: ${f.score}/100, ${f.rawValue}`)
    .join("\n")}\nRed flags:\n${fit.redFlags.map((r) => `- ${r}`).join("\n") || "- none"}\n\nReturn one summary with id "site".`;
  const summary = await withFallback(
    async () => {
      const out = await askStructured({ task: "site-summary", schema: SummariesOutput, system: SYSTEM, prompt, effort: "low", maxTokens: 2000 });
      return out.summaries[0]?.summary ?? templateSummary(fit);
    },
    () => templateSummary(fit),
  );
  return { ...fit, summary };
}

fitRouter.post(
  "/api/site/fit",
  handle(async (req, res) => {
    const profile = readProfile(req);
    const address = readAddress(req, true)!;
    const body: SiteFitResponse = await scoreSite(address, profile);
    res.json(body);
  }),
);
