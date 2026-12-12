// Owner: B. POST /api/profile: the user's sentence → BusinessProfile.
import { Router } from "express";
import type { BusinessProfile, ProfileResponse } from "../../../shared/types.js";
import { AiUnavailable, askStructured } from "../ai/claude.js";
import { ProfileOutput } from "../ai/schemas.js";
import { HttpError, handle } from "../lib/http.js";

export const profileRouter = Router();

const TYPICAL_SQFT: Record<BusinessProfile["businessType"], number> = {
  cafe: 1200,
  restaurant: 2500,
  bar: 2000,
  food_truck: 150,
  salon: 1000,
  retail: 1500,
  fitness: 3000,
  other: 1500,
};

const SYSTEM = `You turn a short description of a business someone wants to open in Austin, Texas into structured fields.

Rules:
- Read only what the description says or clearly implies. Don't invent preferences.
- When a field isn't stated, use a sensible default and list it in "assumptions" in plain words, e.g. "Assumed $$ (mid-range prices) because none were mentioned."
- Defaults: pricePoint 2; hours "day" for cafés, salons, retail and fitness, "evening" for restaurants, "late_night" for bars; sqft a typical size for the business type; empty lists when nothing is mentioned; null budgets when not stated.
- Monthly rent and budgets are in US dollars. "8k" means 8000.
- businessType "other" only when nothing else fits.
- Set alcohol true only if the description mentions alcohol, beer, wine, cocktails or a bar.`;

profileRouter.post(
  "/api/profile",
  handle(async (req, res) => {
    const description = typeof req.body?.description === "string" ? req.body.description.trim() : "";
    if (description.length < 3) throw new HttpError(400, "Describe your business in a sentence.");
    if (description.length > 1000) throw new HttpError(400, "Description is too long (max 1,000 characters).");

    let out;
    try {
      out = await askStructured({ task: "profile", schema: ProfileOutput, system: SYSTEM, prompt: description, effort: "low", maxTokens: 4000 });
    } catch (err) {
      if (err instanceof AiUnavailable) throw new HttpError(503, `Can't read the description right now: ${err.message}`);
      throw err;
    }

    const pricePoint = Math.min(3, Math.max(1, Math.round(out.pricePoint))) as 1 | 2 | 3;
    const sqft = out.sqft > 0 && out.sqft < 100_000 ? Math.round(out.sqft) : TYPICAL_SQFT[out.businessType];
    const profile: BusinessProfile = {
      description,
      businessType: out.businessType,
      businessLabel: out.businessLabel.slice(0, 120),
      pricePoint,
      sqft,
      startupBudgetUSD: out.startupBudgetUSD !== null && out.startupBudgetUSD > 0 ? Math.round(out.startupBudgetUSD) : null,
      maxMonthlyRentUSD: out.maxMonthlyRentUSD !== null && out.maxMonthlyRentUSD > 0 ? Math.round(out.maxMonthlyRentUSD) : null,
      alcohol: out.alcohol,
      hours: out.hours,
      customers: [...new Set(out.customers)],
      mustHaves: [...new Set(out.mustHaves)],
      preferredAreas: out.preferredAreas.slice(0, 10),
    };
    const body: ProfileResponse = { profile, assumptions: out.assumptions };
    res.json(body);
  }),
);
