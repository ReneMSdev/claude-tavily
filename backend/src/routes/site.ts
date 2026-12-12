// Owner: A (Data). See docs/PLAN.md §3 and §5.
import { Router } from "express";
import type { CandidateSite } from "../../../shared/types.js";
import { HttpError, handle, requireQuery } from "../lib/http.js";
import { notImplemented } from "../mock.js";
import { loadCandidateSites } from "../scoring/data.js";

export const siteRouter = Router();

// GET /api/site?address=&type=  → Site
siteRouter.get("/site", notImplemented("GET /api/site"));
// GET /api/site/history?address=  → SiteHistory
siteRouter.get("/site/history", notImplemented("GET /api/site/history"));
// GET /api/site/area?address=  → AreaContext
siteRouter.get("/site/area", notImplemented("GET /api/site/area"));
// GET /api/site/competition?address=&type=  → SiteCompetition
siteRouter.get("/site/competition", notImplemented("GET /api/site/competition"));

// GET /api/site/candidates/counts  → { [areaId]: number }
// How many candidate addresses each tract has (from data/candidate-sites.json).
siteRouter.get(
  "/site/candidates/counts",
  handle(async (_req, res) => {
    const all = await loadCandidateSites();
    res.json(Object.fromEntries(Object.entries(all).map(([id, sites]) => [id, sites.length])));
  }),
);

// GET /api/site/candidates?area=<tract GEOID>  → CandidateSite[]
// Recently vacated storefronts in one tract, newest first. Built by scripts/build-candidate-sites.ts.
siteRouter.get(
  "/site/candidates",
  handle(async (req, res) => {
    const area = requireQuery(req, "area", 20);
    if (!/^\d{11}$/.test(area)) throw new HttpError(400, "'area' must be an 11-digit census tract GEOID.");
    const sites: CandidateSite[] = (await loadCandidateSites())[area] ?? [];
    res.json(sites);
  }),
);
